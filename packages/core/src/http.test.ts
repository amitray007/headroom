/* eslint-disable no-await-in-loop -- the steps of a test run in order */
import { describe, expect, test } from "bun:test";

import { classifyUnknown, ConnectorError } from "./connector.ts";
import { maxRedirects, retryAfterMs, throwForStatus, timeoutFetch } from "./http.ts";

const respond = (status: number, headers: Record<string, string> = {}) =>
  new Response("synthetic body", { status, headers });

function thrown(fn: () => void): ConnectorError {
  try {
    fn();
  } catch (error) {
    if (error instanceof ConnectorError) return error;
  }
  throw new Error("expected a ConnectorError");
}

/** A fetch that never answers but honours its abort signal, like the real one. */
const hung = (_input: string | URL | Request, init?: RequestInit) =>
  new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
  });

describe("timeoutFetch", () => {
  test("aborts a hung request and classifies it as a transient provider_unavailable", async () => {
    const error = await timeoutFetch(hung, 20)
      .call(null, "https://example.test")
      .catch((e) => e);
    expect(error).toBeInstanceOf(ConnectorError);
    expect(classifyUnknown(error)).toMatchObject({
      category: "provider_unavailable",
      class: "transient",
    });
  });

  test("passes a prompt response through and keeps the caller's signal working", async () => {
    const ok = timeoutFetch(() => Promise.resolve(respond(200)), 1000);
    expect((await ok("https://example.test")).status).toBe(200);
    const caller = new AbortController();
    const pending = timeoutFetch(hung, 5000)("https://example.test", { signal: caller.signal });
    caller.abort(new Error("caller gave up"));
    const error = await pending.catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(ConnectorError);
  });

  test("a bare timeout or abort error from any source classifies as transient", () => {
    expect(classifyUnknown(new DOMException("t", "TimeoutError"))).toMatchObject({
      category: "provider_unavailable",
      class: "transient",
    });
    expect(classifyUnknown(new DOMException("a", "AbortError")).class).toBe("transient");
  });
});

/** A scripted fetch: each call takes the next reply and records what it was sent. */
function scripted(replies: Response[]) {
  const calls: {
    url: string;
    method: string;
    headers: Headers;
    body: unknown;
    redirect: unknown;
  }[] = [];
  const fetchLike = (input: string | URL | Request, init?: RequestInit) => {
    calls.push({
      url: typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
      method: init?.method ?? "GET",
      headers: new Headers(init?.headers),
      body: init?.body ?? null,
      redirect: init?.redirect,
    });
    const reply = replies.shift();
    if (!reply) throw new Error("no reply scripted");
    return Promise.resolve(reply);
  };
  return { calls, fetchLike };
}

const redirect = (status: number, location: string) =>
  new Response(null, { status, headers: { location } });

const secretHeaders = {
  authorization: "Bearer synthetic",
  cookie: "sid=synthetic",
  "x-api-key": "synthetic",
  "x-xai-token-auth": "synthetic",
  "chatgpt-account-id": "synthetic",
  accept: "application/json",
};

describe("timeoutFetch redirects", () => {
  test("never lets fetch follow a redirect itself", async () => {
    const { calls, fetchLike } = scripted([respond(200)]);
    await timeoutFetch(fetchLike)("https://api.example.test/a", { headers: secretHeaders });
    expect(calls[0]?.redirect).toBe("manual");
  });

  test("a same-origin hop keeps every header", async () => {
    const { calls, fetchLike } = scripted([redirect(302, "/b"), respond(200)]);
    const response = await timeoutFetch(fetchLike)("https://api.example.test/a", {
      headers: secretHeaders,
    });
    expect(response.status).toBe(200);
    expect(calls[1]?.url).toBe("https://api.example.test/b");
    expect(calls[1]?.headers.get("authorization")).toBe("Bearer synthetic");
    expect(calls[1]?.headers.get("cookie")).toBe("sid=synthetic");
    expect(calls[1]?.headers.get("x-api-key")).toBe("synthetic");
  });

  test("a cross-origin hop drops credential headers and keeps the rest", async () => {
    const { calls, fetchLike } = scripted([
      redirect(307, "https://other.example.test/b"),
      respond(200),
    ]);
    await timeoutFetch(fetchLike)("https://api.example.test/a", { headers: secretHeaders });
    const sent = calls[1];
    expect(sent?.url).toBe("https://other.example.test/b");
    expect([...(sent?.headers.keys() ?? [])]).toEqual(["accept"]);
  });

  test("a different port or an http host on the same name counts as another origin", async () => {
    const { calls, fetchLike } = scripted([
      redirect(302, "https://api.example.test:8443/b"),
      respond(200),
    ]);
    await timeoutFetch(fetchLike)("https://api.example.test/a", { headers: secretHeaders });
    expect(calls[1]?.headers.has("authorization")).toBe(false);
  });

  test("a downgrade from https to http is refused before the second request", async () => {
    const { calls, fetchLike } = scripted([redirect(302, "http://api.example.test/b")]);
    const error = await timeoutFetch(fetchLike)("https://api.example.test/a", {
      headers: secretHeaders,
    }).catch((e) => e);
    expect(error).toBeInstanceOf(ConnectorError);
    expect(classifyUnknown(error).category).toBe("invalid_response");
    expect(calls).toHaveLength(1);
  });

  test("303 becomes a GET without a body or body headers", async () => {
    const { calls, fetchLike } = scripted([redirect(303, "/done"), respond(200)]);
    await timeoutFetch(fetchLike)("https://api.example.test/a", {
      method: "POST",
      body: "x=1",
      headers: { "content-type": "application/x-www-form-urlencoded", authorization: "Bearer s" },
    });
    expect(calls[1]).toMatchObject({ method: "GET", body: null });
    expect(calls[1]?.headers.has("content-type")).toBe(false);
    expect(calls[1]?.headers.get("authorization")).toBe("Bearer s");
  });

  test("301 and 302 turn a POST into a GET but leave a PUT alone", async () => {
    for (const status of [301, 302]) {
      const post = scripted([redirect(status, "/b"), respond(200)]);
      await timeoutFetch(post.fetchLike)("https://api.example.test/a", {
        method: "POST",
        body: "x=1",
      });
      expect(post.calls[1]).toMatchObject({ method: "GET", body: null });
      const put = scripted([redirect(status, "/b"), respond(200)]);
      await timeoutFetch(put.fetchLike)("https://api.example.test/a", {
        method: "PUT",
        body: "x=1",
      });
      expect(put.calls[1]).toMatchObject({ method: "PUT", body: "x=1" });
    }
  });

  test("307 and 308 keep the method and replay the body", async () => {
    for (const status of [307, 308]) {
      const { calls, fetchLike } = scripted([redirect(status, "/b"), respond(200)]);
      await timeoutFetch(fetchLike)("https://api.example.test/a", { method: "POST", body: "x=1" });
      expect(calls[1]).toMatchObject({ method: "POST", body: "x=1" });
    }
  });

  test("stops after five hops", async () => {
    const { calls, fetchLike } = scripted(Array.from({ length: 7 }, () => redirect(302, "/loop")));
    const error = await timeoutFetch(fetchLike)("https://api.example.test/a").catch((e) => e);
    expect(classifyUnknown(error).category).toBe("invalid_response");
    expect(calls).toHaveLength(maxRedirects + 1);
  });

  test("a redirect without a Location header is returned as is", async () => {
    const { fetchLike } = scripted([new Response(null, { status: 302 })]);
    expect((await timeoutFetch(fetchLike)("https://api.example.test/a")).status).toBe(302);
  });

  test("a caller that asks for manual redirects gets the raw 3xx", async () => {
    const { calls, fetchLike } = scripted([redirect(302, "/b")]);
    const response = await timeoutFetch(fetchLike)("https://api.example.test/a", {
      redirect: "manual",
    });
    expect(response.status).toBe(302);
    expect(calls).toHaveLength(1);
  });
});

describe("retryAfterMs", () => {
  const now = Date.parse("2026-10-04T12:00:00Z");

  test("is undefined when the header is missing, unreadable, zero or past", () => {
    expect(retryAfterMs(respond(429), now)).toBeUndefined();
    expect(retryAfterMs(respond(429, { "retry-after": "soon" }), now)).toBeUndefined();
    expect(retryAfterMs(respond(429, { "retry-after": "0" }), now)).toBeUndefined();
    const past = new Date(now - 10 * 60_000).toUTCString();
    expect(retryAfterMs(respond(429, { "retry-after": past }), now)).toBeUndefined();
  });

  test("honours delta-seconds and HTTP dates inside the clamp", () => {
    expect(retryAfterMs(respond(429, { "retry-after": "120" }), now)).toBe(120_000);
    const date = new Date(now + 5 * 60_000).toUTCString();
    expect(retryAfterMs(respond(429, { "retry-after": date }), now)).toBe(300_000);
  });

  test("clamps to one minute..one hour", () => {
    expect(retryAfterMs(respond(429, { "retry-after": "5" }), now)).toBe(60_000);
    expect(retryAfterMs(respond(429, { "retry-after": "86400" }), now)).toBe(3_600_000);
  });
});

describe("throwForStatus", () => {
  test("maps the status ladder", () => {
    expect(() => throwForStatus(respond(200), "x")).not.toThrow();
    expect(thrown(() => throwForStatus(respond(401), "x")).category).toBe(
      "authentication_required",
    );
    expect(thrown(() => throwForStatus(respond(403), "x")).category).toBe("permission_denied");
    expect(thrown(() => throwForStatus(respond(503), "x")).category).toBe("provider_unavailable");
    expect(thrown(() => throwForStatus(respond(418), "x")).category).toBe("invalid_response");
    const limited = thrown(() => throwForStatus(respond(429, { "retry-after": "120" }), "x"));
    expect(limited).toMatchObject({ category: "rate_limited", retryAfterMs: 120_000 });
  });

  test("a slow-down without a wait time carries none", () => {
    expect(thrown(() => throwForStatus(respond(429), "x")).retryAfterMs).toBeUndefined();
    const options = { forbiddenIsRateLimit: () => true };
    expect(thrown(() => throwForStatus(respond(403), "x", options)).retryAfterMs).toBeUndefined();
  });

  test("a 403 is a rate limit only when the hook says so", () => {
    const options = { forbiddenIsRateLimit: () => true };
    expect(thrown(() => throwForStatus(respond(403), "x", options)).category).toBe("rate_limited");
    expect(thrown(() => throwForStatus(respond(403), "x")).category).toBe("permission_denied");
  });

  test("the message never carries the response body", () => {
    expect(thrown(() => throwForStatus(respond(500), "usage")).message).not.toContain("synthetic");
  });
});
