import { describe, expect, test } from "bun:test";

import { createVercelConnector, type FetchLike } from "./index.ts";

function fakeFetch(handler: (url: string) => Response) {
  const calls: string[] = [];
  const call = (input: string | URL | Request) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    calls.push(url);
    return Promise.resolve(handler(url));
  };
  // Bun's `typeof fetch` also carries `preconnect`; the SDK never calls it.
  const impl: FetchLike = Object.assign(call, { preconnect: (): void => undefined });
  return { fetch: impl, calls };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const credential = { secret: { apiKey: "vck_synthetic" }, expiresAt: null };
const identity = {
  providerAccountId: "gateway-key:x",
  workspaceId: null,
  label: "x",
  assurance: "weak" as const,
};

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
    return undefined;
  } catch (error) {
    return error;
  }
}

describe("Vercel AI Gateway connector", () => {
  test("connect is a single api_key step that becomes a non-refreshable credential", async () => {
    const connector = createVercelConnector({ fetch: fakeFetch(() => json({})).fetch });
    const begun = await connector.beginConnect({ attemptId: "a", method: "api_key", expiresAt: 1 });
    expect(begun).toMatchObject({ status: "next_step", nextStep: { kind: "api_key" } });
    const credentials = await connector.submitInput(
      {},
      { kind: "api_key", values: { apiKey: " vck_x " } },
    );
    expect(credentials).toEqual({
      status: "credentials",
      credential: { secret: { apiKey: "vck_x" }, expiresAt: null },
    });
    expect(await connector.refresh(credential)).toEqual({ status: "not_refreshable" });
    expect(await connector.disconnect(credential)).toBe("local_only");
  });

  test("identity validates the key against credits and fingerprints it", async () => {
    const http = fakeFetch((url) =>
      url.includes("/credits") ? json({ balance: "12.50", total_used: "7.25" }) : json({}, 404),
    );
    const connector = createVercelConnector({ fetch: http.fetch });
    const id = await connector.identity(credential);
    expect(id.providerAccountId.startsWith("gateway-key:")).toBe(true);
    expect(id.providerAccountId).not.toContain("vck_synthetic");
    expect(http.calls[0]).toContain("/v1/credits");
  });

  test("collect records balance, total used and the spend report total", async () => {
    const http = fakeFetch((url) => {
      if (url.includes("/credits")) return json({ balance: "12.50", total_used: "7.25" });
      if (url.includes("/v1/report")) {
        return json({
          results: [
            { day: "2026-09-01", total_cost: 1.5 },
            { day: "2026-09-02", total_cost: 0.25 },
          ],
        });
      }
      return json({}, 404);
    });
    const connector = createVercelConnector({
      fetch: http.fetch,
      now: () => Date.parse("2026-10-01T00:00:00Z"),
      spendDays: 30,
    });
    const result = await connector.collect(credential, identity);
    expect(result.failures).toEqual([]);
    const byKey = Object.fromEntries(result.metrics.map((m) => [m.providerMetricKey, m]));
    expect(byKey["credits.balance"]).toMatchObject({
      valueText: "12.50",
      unit: "gateway_credits",
      interface: "official",
    });
    expect(byKey["credits.total_used"]).toMatchObject({ valueText: "7.25" });
    expect(byKey["spend.30d"]).toMatchObject({ valueText: "1.750000", unit: "USD", kind: "spend" });
    expect(byKey["spend.30d"]).not.toHaveProperty("windowEnd");
    const spendCall = http.calls.find((c) => c.includes("/v1/report"));
    expect(spendCall).toContain("start_date=2026-09-02");
    expect(spendCall).toContain("end_date=2026-10-01");
  });

  test("a forbidden spend report is a capability gap, not a reconnect; a bad key is definitive", async () => {
    const forbidden = createVercelConnector({
      fetch: fakeFetch((url) =>
        url.includes("/credits")
          ? json({ balance: "1", total_used: "0" })
          : json({ error: { message: "plan" } }, 403),
      ).fetch,
    });
    const result = await forbidden.collect(credential, identity);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]?.class).toBe("capability");
    expect(result.metrics.find((m) => m.providerMetricKey === "spend.30d")).toMatchObject({
      availability: "not_authorized",
    });

    const badKey = createVercelConnector({
      fetch: fakeFetch(() => json({ error: { message: "nope" } }, 401)).fetch,
    });
    const error = await rejection(badKey.collect(credential, identity));
    expect(badKey.classify(error)).toMatchObject({
      category: "authentication_required",
      class: "definitive",
    });
  });

  test("an outage hides nothing as not authorized: transient failures are temporarily unavailable, drift is unknown", async () => {
    const spendWith = async (spend: () => Response) => {
      const connector = createVercelConnector({
        fetch: fakeFetch((url) =>
          url.includes("/credits") ? json({ balance: "1", total_used: "0" }) : spend(),
        ).fetch,
      });
      const result = await connector.collect(credential, identity);
      return result.metrics.find((m) => m.providerMetricKey === "spend.30d");
    };
    expect(await spendWith(() => json({ error: { message: "down" } }, 503))).toMatchObject({
      availability: "temporarily_unavailable",
    });
    expect(await spendWith(() => json({ error: { message: "slow" } }, 429))).toMatchObject({
      availability: "temporarily_unavailable",
    });
    expect(await spendWith(() => json({ unexpected: true }))).toMatchObject({
      availability: "unknown",
    });
    const unreachable = createVercelConnector({
      fetch: Object.assign(
        (input: string | URL | Request) =>
          (typeof input === "string"
            ? input
            : input instanceof URL
              ? input.href
              : input.url
          ).includes("/credits")
            ? Promise.resolve(json({ balance: "1", total_used: "0" }))
            : Promise.reject(new Error("ECONNRESET")),
        { preconnect: (): void => undefined },
      ),
    });
    const result = await unreachable.collect(credential, identity);
    expect(result.metrics.find((m) => m.providerMetricKey === "spend.30d")).toMatchObject({
      availability: "temporarily_unavailable",
    });
  });

  /** A connector on a clock the test moves; `report` answers each spend query. */
  function clocked(report: () => Response) {
    const http = fakeFetch((url) =>
      url.includes("/credits") ? json({ balance: "1", total_used: "0" }) : report(),
    );
    let at = Date.parse("2026-10-01T00:00:00Z");
    const connector = createVercelConnector({ fetch: http.fetch, now: () => at });
    return {
      async readAfter(hours: number) {
        at += hours * 60 * 60_000;
        const result = await connector.collect(credential, identity);
        const spend = result.metrics.find((m) => m.providerMetricKey === "spend.30d");
        return { spend, failures: result.failures };
      },
      queries: () => http.calls.filter((url) => url.includes("/v1/report")).length,
      credits: () => http.calls.filter((url) => url.includes("/credits")).length,
    };
  }

  test("the paid spend report is queried at most once in 12 hours; credits every time", async () => {
    const reads = clocked(() => json({ results: [{ total_cost: 2 }] }));
    for (const hours of [0, 1, 10]) {
      // eslint-disable-next-line no-await-in-loop -- the clock advances between reads
      expect((await reads.readAfter(hours)).spend).toMatchObject({ valueText: "2.000000" });
    }
    expect(reads.queries()).toBe(1);
    expect(reads.credits()).toBe(3);
    await reads.readAfter(1);
    expect(reads.queries()).toBe(2);
  });

  test("a plan refusal is remembered for the same 12 hours", async () => {
    const reads = clocked(() => json({ error: { message: "plan" } }, 403));
    await reads.readAfter(0);
    const again = await reads.readAfter(1);
    expect(again.spend).toMatchObject({ availability: "not_authorized" });
    expect(again.failures).toHaveLength(1);
    expect(reads.queries()).toBe(1);
  });

  test("a temporary failure with no total is asked again after 1 hour, not 12", async () => {
    let down = true;
    const reads = clocked(() =>
      down ? json({ error: { message: "down" } }, 503) : json({ results: [{ total_cost: 2 }] }),
    );
    await reads.readAfter(0);
    down = false;
    const waiting = await reads.readAfter(0.5);
    expect(waiting.spend).toMatchObject({ availability: "temporarily_unavailable" });
    expect(waiting.failures).toHaveLength(1);
    expect((await reads.readAfter(0.5)).spend).toMatchObject({ valueText: "2.000000" });
    expect(reads.queries()).toBe(2);
  });

  test("a temporary failure keeps the last total, and marks it once it is over 24 hours old", async () => {
    let down = false;
    const reads = clocked(() =>
      down ? json({ error: { message: "down" } }, 503) : json({ results: [{ total_cost: 2 }] }),
    );
    await reads.readAfter(0);
    down = true;
    const during = await reads.readAfter(13);
    expect(during.spend).toMatchObject({ valueText: "2.000000", availability: "available" });
    expect(during.failures).toEqual([]);
    await reads.readAfter(1);
    expect(reads.queries()).toBe(3);
    const stale = await reads.readAfter(10.5);
    expect(stale.spend).toMatchObject({ valueText: "2.000000", availability: "available" });
    expect(stale.failures.map((f) => f.category)).toEqual(["provider_unavailable"]);
  });

  test("a rate limit carries no invented wait", async () => {
    const reads = clocked(() => json({ error: { message: "slow" } }, 429));
    const { failures } = await reads.readAfter(0);
    expect(failures[0]?.category).toBe("rate_limited");
    expect(failures[0]?.retryAfterMs).toBeUndefined();
  });

  test("drift in the credits response is invalid_response", async () => {
    const connector = createVercelConnector({
      fetch: fakeFetch(() => json({ balance: 12 })).fetch,
    });
    const error = await rejection(connector.collect(credential, identity));
    expect(connector.classify(error)).toMatchObject({ category: "invalid_response" });
  });
});
