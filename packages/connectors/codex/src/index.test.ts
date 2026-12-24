import { describe, expect, test } from "bun:test";

import { z } from "zod";

import { consumeResetCreditUrl, resetCreditsUrl, tokenUrl, usageUrl } from "./endpoints.ts";
import resetCreditsFixture from "./fixtures/reset-credits.json";
import usagePartial from "./fixtures/usage-partial.json";
import usageFixture from "./fixtures/usage.json";
import usageLiveShape from "./fixtures/usage-live-shape.json";
import usageNulls from "./fixtures/usage-nulls.json";
import { createCodexConnector, credentialFromAuthFile, parseDeviceStep } from "./index.ts";
import {
  accessToken,
  accountId,
  authFile,
  fakeFetch,
  FakeRunner,
  idToken,
  json,
  userId,
} from "./test-support.ts";

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
    return undefined;
  } catch (error) {
    return error;
  }
}

function usageConnector(status: number, body: unknown = {}, headers: Record<string, string> = {}) {
  return createCodexConnector({
    runner: new FakeRunner(),
    fetch: fakeFetch({ [usageUrl]: () => json(body, status, headers) }).fetch,
  });
}

function tokenConnector(response: () => Response | Promise<Response>) {
  return createCodexConnector({
    runner: new FakeRunner(),
    fetch: fakeFetch({ [tokenUrl]: response }).fetch,
  });
}

const identity = {
  providerAccountId: userId,
  workspaceId: accountId,
  label: "x",
  assurance: "strong" as const,
};

const deviceOutput = `
Follow these steps to sign in with ChatGPT using device code authorization:

1. Open this link in your browser and sign in to your account
   https://auth.openai.com/codex/device

2. Enter this one-time code (expires in 15 minutes)
   ABCD-EFGHJ
`;

describe("device output parsing", () => {
  test("finds the URL and code the CLI prints", () => {
    expect(parseDeviceStep(deviceOutput)).toEqual({
      url: "https://auth.openai.com/codex/device",
      code: "ABCD-EFGHJ",
    });
    expect(parseDeviceStep("Welcome to Codex")).toBeNull();
  });
});

describe("auth file", () => {
  test("accepts the CLI's auth.json and derives expiry and account id", () => {
    const credential = credentialFromAuthFile(authFile());
    expect(credential.expiresAt).toBe(1_700_003_600_000);
    expect(credential.secret).toMatchObject({ accountId, refreshToken: "refresh-synthetic" });
  });

  test("rejects non-JSON, API-key-only files and missing tokens", () => {
    expect(() => credentialFromAuthFile("not json")).toThrow(/not JSON/);
    expect(() => credentialFromAuthFile(JSON.stringify({ OPENAI_API_KEY: "sk-x" }))).toThrow(
      /auth\.json/,
    );
    expect(() =>
      credentialFromAuthFile(JSON.stringify({ tokens: { access_token: "a" } })),
    ).toThrow();
  });
});

describe("cli_login availability", () => {
  test("follows the configured binary and leaves import alone", () => {
    const missing = createCodexConnector({
      runner: new FakeRunner(),
      codexBinary: "/nonexistent/codex",
    });
    expect(missing.methodAvailability?.("cli_login")).toEqual({
      method: "cli_login",
      available: false,
      reason: "cli_not_installed",
      cli: "codex",
    });
    expect(missing.methodAvailability?.("import").available).toBe(true);
    const present = createCodexConnector({ runner: new FakeRunner(), codexBinary: "sh" });
    expect(present.methodAvailability?.("cli_login").available).toBe(true);
  });
});

describe("cli_login flow", () => {
  test("begin starts the CLI and returns the device code; poll waits, then yields credentials and cleans up", async () => {
    const runner = new FakeRunner();
    runner.output = deviceOutput;
    const connector = createCodexConnector({
      runner,
      fetch: fakeFetch({}).fetch,
      now: () => 1_700_000_000_000,
    });
    const begun = await connector.beginConnect({
      attemptId: "a1",
      method: "cli_login",
      expiresAt: 1_700_000_900_000,
    });
    expect(begun.status).toBe("next_step");
    if (begun.status !== "next_step") throw new Error("unreachable");
    expect(begun.nextStep).toMatchObject({ kind: "device_code", userCode: "ABCD-EFGHJ" });
    expect(runner.started).toEqual(["a1"]);

    const waiting = await connector.pollConnect(begun.privateState);
    expect(waiting.status).toBe("waiting");

    runner.credentials = authFile();
    const done = await connector.pollConnect(begun.privateState);
    expect(done.status).toBe("credentials");
    expect(runner.cleaned).toEqual(["a1"]);
  });

  test("a CLI that exits without credentials is a denied approval; a timeout is an expired approval", async () => {
    const runner = new FakeRunner();
    const connector = createCodexConnector({ runner, fetch: fakeFetch({}).fetch });
    runner.state = "exited";
    const exited = await connector.pollConnect({ attemptId: "a2" });
    expect(exited).toMatchObject({ status: "error", error: { category: "approval_denied" } });
    runner.state = "timed_out";
    const timedOut = await connector.pollConnect({ attemptId: "a3" });
    expect(timedOut).toMatchObject({ status: "error", error: { category: "approval_expired" } });
  });

  test("import: paste_file step, then a pasted auth.json becomes credentials", async () => {
    const connector = createCodexConnector({
      runner: new FakeRunner(),
      fetch: fakeFetch({}).fetch,
    });
    const begun = await connector.beginConnect({ attemptId: "a4", method: "import", expiresAt: 1 });
    expect(begun).toMatchObject({
      status: "next_step",
      nextStep: { kind: "paste_file", expectedFileName: "auth.json" },
    });
    expect(
      await connector.submitInput({ attemptId: "a4" }, { kind: "file", contents: authFile() }),
    ).toMatchObject({
      status: "credentials",
    });
    expect(
      await connector.submitInput({ attemptId: "a4" }, { kind: "file", contents: "nope" }),
    ).toMatchObject({
      status: "error",
      error: { category: "invalid_response", class: "capability" },
    });
  });
});

/** The label a collection returns when the usage route answers with this body. */
async function collectLabel(usage: unknown) {
  const http = fakeFetch({
    [usageUrl]: () => json(usage),
    [resetCreditsUrl]: () => json({ detail: "not found" }, 404),
  });
  const connector = createCodexConnector({ runner: new FakeRunner(), fetch: http.fetch });
  return (await connector.collect(credentialFromAuthFile(authFile()), identity)).label;
}

describe("identity and collection", () => {
  const credential = credentialFromAuthFile(authFile());
  /** A credential for one member of the synthetic Team workspace. */
  const member = (auth: Record<string, unknown>, sub?: string) => ({
    secret: {
      ...credential.secret,
      idToken: idToken({
        sub,
        "https://api.openai.com/auth": { chatgpt_account_id: accountId, ...auth },
      }),
    },
    expiresAt: null,
  });

  test("identity comes from the id token claims", async () => {
    const connector = createCodexConnector({
      runner: new FakeRunner(),
      fetch: fakeFetch({}).fetch,
    });
    expect(await connector.identity(credential)).toEqual({
      providerAccountId: userId,
      workspaceId: accountId,
      label: "owner@example.com (pro)",
      assurance: "strong",
    });
    const noAccount = {
      secret: {
        ...credential.secret,
        accountId: null,
        idToken: idToken({ "https://api.openai.com/auth": {} }),
      },
      expiresAt: null,
    };
    expect(String(await rejection(connector.identity(noAccount)))).toMatch(/account id/);
  });

  test("two members of one Team workspace get separate identities", async () => {
    const connector = createCodexConnector({
      runner: new FakeRunner(),
      fetch: fakeFetch({}).fetch,
    });
    const a = await connector.identity(member({ chatgpt_user_id: "user-a" }));
    const b = await connector.identity(member({ chatgpt_user_id: "user-b" }));
    expect([a.providerAccountId, a.workspaceId]).toEqual(["user-a", accountId]);
    expect([b.providerAccountId, b.workspaceId]).toEqual(["user-b", accountId]);
    // `chatgpt_user_id` wins, as in the official CLI; then `user_id`, then `sub`.
    expect(
      (await connector.identity(member({ chatgpt_user_id: "user-a", user_id: "other" }, "auth0|x")))
        .providerAccountId,
    ).toBe("user-a");
    expect(
      (await connector.identity(member({ user_id: "user-c" }, "auth0|x"))).providerAccountId,
    ).toBe("user-c");
    expect((await connector.identity(member({}, "auth0|d"))).providerAccountId).toBe("auth0|d");
    expect(String(await rejection(connector.identity(member({}))))).toMatch(/user id/);
  });

  test("upgradeIdentity moves a 0.1.8 workspace-only key to member and workspace", () => {
    const connector = createCodexConnector({
      runner: new FakeRunner(),
      fetch: fakeFetch({}).fetch,
    });
    const legacy = { ...identity, providerAccountId: accountId, workspaceId: null };
    expect(connector.upgradeIdentity?.(credential, legacy)).toEqual({
      providerAccountId: userId,
      workspaceId: accountId,
      label: "owner@example.com (pro)",
      assurance: "strong",
    });
    // Already current, or a stored key this credential does not belong to: no change.
    expect(connector.upgradeIdentity?.(credential, identity)).toBeNull();
    expect(
      connector.upgradeIdentity?.(credential, { ...legacy, providerAccountId: "acct_other" }),
    ).toBeNull();
  });

  test("collect maps windows, additional limits, credits and reset credits; sends the account header", async () => {
    const http = fakeFetch({
      [usageUrl]: () => json(usageFixture),
      [resetCreditsUrl]: () => json(resetCreditsFixture),
    });
    const connector = createCodexConnector({
      runner: new FakeRunner(),
      fetch: http.fetch,
      now: () => 1_700_000_000_000,
    });
    const result = await connector.collect(credential, await connector.identity(credential));
    expect(result.failures).toEqual([]);
    expect(http.calls).toEqual([usageUrl, resetCreditsUrl]);
    const byKey = Object.fromEntries(result.metrics.map((m) => [m.providerMetricKey, m]));
    expect(byKey["rate_limit.primary_window"]).toMatchObject({
      valueText: "23.5",
      scope: "window:18000s",
      resetsAt: 1_700_003_600_000,
    });
    expect(byKey["rate_limit.secondary_window"]).toMatchObject({
      valueText: "41",
      scope: "window:604800s",
    });
    expect(byKey["additional.GPT-5.3-Codex-Spark.primary_window"]).toMatchObject({
      valueText: "5",
    });
    expect(byKey["credits.balance"]).toMatchObject({
      valueText: "12.5",
      unit: "codex_credits",
      kind: "credits",
    });
    expect(byKey["reset_credits.available_count"]).toMatchObject({
      valueText: "2",
      kind: "reset_inventory",
    });
    expect(result.resetCredits).toEqual([
      {
        providerCreditId: "rc_1",
        eligible: true,
        usable: true,
        expiresAt: 1_702_592_000_000,
        rawLabel: "available",
      },
      {
        providerCreditId: "rc_2",
        eligible: false,
        usable: false,
        expiresAt: Date.parse("2026-12-31T00:00:00Z"),
        rawLabel: "cooldown",
      },
    ]);
  });

  test("the live response shape of 2026-10-01 parses: null secondary window and null additional limits", async () => {
    const http = fakeFetch({
      [usageUrl]: () => json(usageLiveShape),
      [resetCreditsUrl]: () => json({ detail: "not found" }, 404),
    });
    const connector = createCodexConnector({ runner: new FakeRunner(), fetch: http.fetch });
    const result = await connector.collect(credential, identity);
    const byKey = Object.fromEntries(result.metrics.map((m) => [m.providerMetricKey, m]));
    expect(byKey["rate_limit.primary_window"]).toMatchObject({
      valueText: "16",
      scope: "window:604800s",
      resetsAt: 1791441507000,
      availability: "available",
    });
    expect(Object.keys(byKey)).not.toContain("rate_limit.secondary_window");
    expect(byKey["credits.balance"]).toMatchObject({ valueText: "1234.5678", unlimited: false });
    expect(byKey["reset_credits.available_count"]).toMatchObject({ valueText: "3" });
    expect(result.failures).toHaveLength(1);
  });

  test("reset_after_seconds counts from the observation when reset_at is absent", async () => {
    const observed = 1_700_000_000_000;
    const http = fakeFetch({
      [usageUrl]: () =>
        json({
          rate_limit: {
            primary_window: {
              used_percent: 10,
              limit_window_seconds: 18_000,
              reset_after_seconds: 90,
            },
            secondary_window: { used_percent: 20, limit_window_seconds: 604_800 },
          },
        }),
      [resetCreditsUrl]: () => json({ detail: "not found" }, 404),
    });
    const connector = createCodexConnector({
      runner: new FakeRunner(),
      fetch: http.fetch,
      now: () => observed,
    });
    const result = await connector.collect(credential, identity);
    const byKey = Object.fromEntries(result.metrics.map((m) => [m.providerMetricKey, m]));
    expect(byKey["rate_limit.primary_window"]?.resetsAt).toBe(observed + 90_000);
    expect(byKey["rate_limit.secondary_window"]?.resetsAt).toBeNull();
  });

  test("null parts of the usage body read as missing, so the refresh still succeeds", async () => {
    const http = fakeFetch({
      [usageUrl]: () => json(usageNulls),
      [resetCreditsUrl]: () => json({ detail: "not found" }, 404),
    });
    const connector = createCodexConnector({ runner: new FakeRunner(), fetch: http.fetch });
    const result = await connector.collect(credential, await connector.identity(credential));
    const keys = result.metrics.map((m) => m.providerMetricKey);
    expect(keys).toEqual(["rate_limit.primary_window"]);
    expect(result.metrics[0]).toMatchObject({ valueText: "12", availability: "available" });
  });

  test("collect re-reads the plan from the usage body, so a changed subscription reaches the label", async () => {
    // The synthetic id token says "pro"; the usage body wins, and the token is the fallback.
    expect(await collectLabel(usageNulls)).toBe("owner@example.com (go)");
    expect(await collectLabel({ ...usageNulls, plan_type: null })).toBe("owner@example.com (pro)");
  });

  test("missing percentages are unknown, not zero; a failing reset-credits route is a capability failure", async () => {
    const http = fakeFetch({
      [usageUrl]: () => json(usagePartial),
      [resetCreditsUrl]: () => new Response("boom", { status: 500 }),
    });
    const connector = createCodexConnector({ runner: new FakeRunner(), fetch: http.fetch });
    const result = await connector.collect(credential, await connector.identity(credential));
    const primary = result.metrics.find((m) => m.providerMetricKey === "rate_limit.primary_window");
    expect(primary).toMatchObject({ valueText: null, availability: "unknown" });
    expect(result.metrics.find((m) => m.providerMetricKey === "credits.balance")).toMatchObject({
      availability: "unknown",
    });
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]?.class).toBe("transient");
  });

  test.each([{}, { plan_type: "pro", rateLimit: {} }])(
    "an empty or renamed usage reply %p is invalid_response",
    async (body) => {
      expect(
        await rejection(usageConnector(200, body).collect(credential, identity)),
      ).toMatchObject({ category: "invalid_response" });
    },
  );

  test("usage parts that are explicitly null are accepted", async () => {
    const result = await usageConnector(200, { rate_limit: null, credits: null }).collect(
      credential,
      identity,
    );
    expect(result.metrics).toEqual([]);
  });

  test("401 is authentication_required, 429 carries Retry-After, drift is invalid_response", async () => {
    expect(await rejection(usageConnector(401).collect(credential, identity))).toMatchObject({
      category: "authentication_required",
    });
    expect(
      await rejection(
        usageConnector(429, {}, { "retry-after": "300" }).collect(credential, identity),
      ),
    ).toMatchObject({
      category: "rate_limited",
      retryAfterMs: 300_000,
    });
    expect(
      await rejection(
        usageConnector(200, { rate_limit: "not an object" }).collect(credential, identity),
      ),
    ).toMatchObject({ category: "invalid_response" });
  });
});

const consume = {
  action: "consume_reset_credit" as const,
  creditId: "credit-synthetic",
  idempotencyKey: "action-row-id",
};

describe("refresh", () => {
  const credential = credentialFromAuthFile(authFile());

  test("a successful refresh rotates tokens and recomputes expiry", async () => {
    const connector = tokenConnector(() =>
      json({
        access_token: accessToken(1_700_007_200),
        refresh_token: "refresh-2",
        id_token: idToken(),
      }),
    );
    const result = await connector.refresh(credential);
    expect(result).toMatchObject({
      status: "refreshed",
      credential: {
        expiresAt: 1_700_007_200_000,
        secret: { refreshToken: "refresh-2", accountId },
      },
    });
  });

  test("invalid_grant and reused tokens are rejected; 5xx and network errors are transient", async () => {
    expect(
      await tokenConnector(() => json({ error: "invalid_grant" }, 400)).refresh(credential),
    ).toMatchObject({
      status: "rejected",
    });
    expect(
      await tokenConnector(() => json({ error: "refresh_token_reused" }, 403)).refresh(credential),
    ).toMatchObject({
      status: "rejected",
    });
    expect(await tokenConnector(() => json({}, 503)).refresh(credential)).toMatchObject({
      status: "transient",
    });
    expect(
      await tokenConnector(() => Promise.reject(new Error("ECONNRESET"))).refresh(credential),
    ).toMatchObject({
      status: "transient",
    });
  });

  test("rejection text is fixed wording: a provider error field never reaches the message", async () => {
    const known = await tokenConnector(() => json({ error: "invalid_grant" }, 400)).refresh(
      credential,
    );
    expect(known).toMatchObject({
      status: "rejected",
      error: { message: "refresh rejected: the refresh token is no longer valid" },
    });
    const unknown = await tokenConnector(() =>
      json({ error: "MARKER-synthetic", error_description: "MARKER-synthetic" }, 400),
    ).refresh(credential);
    expect(unknown).toMatchObject({
      status: "rejected",
      error: { message: "refresh rejected: 400" },
    });
    expect(JSON.stringify(unknown)).not.toContain("MARKER");
    const limited = await tokenConnector(() =>
      json({ error: "MARKER-synthetic" }, 429, { "retry-after": "120" }),
    ).refresh(credential);
    expect(limited).toMatchObject({ status: "transient", error: { retryAfterMs: 120_000 } });
  });

  test("consume follows the official request contract with desktop headers; 5xx and network loss are uncertain", async () => {
    let captured: { url: string; init: RequestInit | undefined } | null = null;
    let calls = 0;
    // Selected-credit wire contract: OpenAI codex-rs/backend-client/src/client/rate_limit_resets_tests.rs.
    const consumeRequest = z.strictObject({
      redeem_request_id: z.literal("action-row-id"),
      credit_id: z.literal("credit-synthetic"),
    });
    const connector = createCodexConnector({
      runner: new FakeRunner(),
      fetch: (url, init) => {
        calls += 1;
        captured = { url, init };
        const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : null;
        return Promise.resolve(
          consumeRequest.safeParse(body).success
            ? json({ code: "reset", windows_reset: 2 })
            : json({ error: "invalid consume request" }, 400),
        );
      },
    });
    const request = consume;
    const ok = await connector.performAction!(credential, request);
    expect(calls).toBe(1);
    expect(ok).toEqual({
      status: "succeeded",
      providerReference: "credit-synthetic",
      detail: "windows reset",
    });
    const sent = z
      .object({
        url: z.literal(consumeResetCreditUrl),
        init: z.object({
          method: z.literal("POST"),
          headers: z.record(z.string(), z.string()),
          body: z.string(),
        }),
      })
      .parse(captured);
    expect(JSON.parse(sent.init.body)).toEqual({
      credit_id: "credit-synthetic",
      redeem_request_id: "action-row-id",
    });
    expect(sent.init.headers["originator"]).toBe("Codex Desktop");
    expect(sent.init.headers["chatgpt-account-id"]).toBe(accountId);
    expect(sent.init.headers["content-type"]).toBe("application/json");

    const forbidden = createCodexConnector({
      runner: new FakeRunner(),
      fetch: fakeFetch({ [consumeResetCreditUrl]: () => json({}, 403) }).fetch,
    });
    expect(await forbidden.performAction!(credential, request)).toMatchObject({
      status: "failed",
      error: { category: "permission_denied" },
    });
    const flaky = createCodexConnector({
      runner: new FakeRunner(),
      fetch: fakeFetch({ [consumeResetCreditUrl]: () => json({}, 502) }).fetch,
    });
    expect(await flaky.performAction!(credential, request)).toMatchObject({ status: "uncertain" });
    const offline = createCodexConnector({
      runner: new FakeRunner(),
      fetch: () => Promise.reject(new Error("socket hang up")),
    });
    expect(await offline.performAction!(credential, request)).toMatchObject({
      status: "uncertain",
    });
  });

  test.each([
    ["already_redeemed", "succeeded"],
    ["nothing_to_reset", "failed"],
    ["no_credit", "failed"],
    ["something_new", "uncertain"],
    [undefined, "uncertain"],
  ])("a consume reply with code %p is %s", async (code, status) => {
    const connector = createCodexConnector({
      runner: new FakeRunner(),
      fetch: fakeFetch({ [consumeResetCreditUrl]: () => json({ code }) }).fetch,
    });
    expect(await connector.performAction!(credential, consume)).toMatchObject({ status });
  });

  test("a redirected consume is not followed and proves nothing", async () => {
    let sent: RequestInit | undefined;
    const connector = createCodexConnector({
      runner: new FakeRunner(),
      fetch: (_url, init) => {
        sent = init;
        return Promise.resolve(new Response(null, { status: 302, headers: { location: "/x" } }));
      },
    });
    expect(await connector.performAction!(credential, consume)).toMatchObject({
      status: "uncertain",
    });
    expect(sent?.redirect).toBe("manual");
  });

  test("disconnect is local only", async () => {
    const connector = createCodexConnector({
      runner: new FakeRunner(),
      fetch: fakeFetch({}).fetch,
    });
    expect(await connector.disconnect(credential)).toBe("local_only");
  });
});
