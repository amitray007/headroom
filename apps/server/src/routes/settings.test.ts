import { describe, expect, test } from "bun:test";

import { createApp } from "../app.ts";
import { jsonPost, signedIn, testContext, url } from "../test-helpers.ts";

async function harness() {
  const ctx = testContext();
  const app = createApp(ctx);
  const cookie = await signedIn(ctx, app);
  const patch = (body: unknown) =>
    app.request(url(ctx, "/api/settings"), { ...jsonPost(ctx, body, { cookie }), method: "PATCH" });
  return { ctx, app, cookie, patch };
}

describe("settings history retention", () => {
  test("defaults to 90 days and accepts each allowed value", async () => {
    const h = await harness();
    expect(h.ctx.settings.get().historyRetentionDays).toBe(90);
    for (const days of [30, 180, 365, 90] as const) {
      // eslint-disable-next-line no-await-in-loop -- each save must land before the next one
      const response = await h.patch({ historyRetentionDays: days });
      expect(response.status).toBe(200);
      expect(h.ctx.settings.get().historyRetentionDays).toBe(days);
    }
  });

  test("rejects other values", async () => {
    const h = await harness();
    const full = h.ctx.settings.get();
    const bodies = [
      { historyRetentionDays: 45 },
      { historyRetentionDays: 0 },
      { historyRetentionDays: "90" },
    ];
    const responses = await Promise.all(bodies.map(async (body) => h.patch(body)));
    expect(responses.map((r) => r.status)).toEqual([400, 400, 400]);
    expect(h.ctx.settings.get()).toEqual(full);
  });
});

describe("PATCH /api/settings", () => {
  test("changes only the keys it carries", async () => {
    const h = await harness();
    await h.patch({
      accountActions: false,
      providers: { claude: { hideZeroBalance: true } },
      notifications: { resetLeadDays: 7, kinds: { running_low: false } },
    });
    const before = h.ctx.settings.get();
    const response = await h.patch({
      limitsView: "left",
      providers: { codex: { hideZeroBalance: true } },
      notifications: { kinds: { disconnected: false } },
    });
    const after = {
      ...before,
      limitsView: "left",
      providers: { claude: { hideZeroBalance: true }, codex: { hideZeroBalance: true } },
      notifications: {
        ...before.notifications,
        kinds: { ...before.notifications.kinds, disconnected: false },
      },
    };
    expect(await response.json()).toEqual({ settings: after });
    expect(after.notifications).toMatchObject({
      resetLeadDays: 7,
      kinds: { running_low: false },
    });
  });

  test("a whole document sent with PUT by an old page is refused", async () => {
    const h = await harness();
    const stale = { ...h.ctx.settings.get(), accountActions: true };
    const response = await h.app.request(url(h.ctx, "/api/settings"), {
      ...jsonPost(h.ctx, stale, { cookie: h.cookie }),
      method: "PUT",
    });
    expect(response.status).toBe(404);
    expect(h.ctx.settings.get().accountActions).toBe(false);
  });
});
