/* eslint-disable no-await-in-loop -- the steps of a test run in order */
import { describe, expect, test } from "bun:test";

import { z } from "zod";

import type { NotificationEvent } from "@headroom/core/contracts";

import { testContext } from "../test-helpers.ts";
import { maxSendsPerPass, retryDelayMs } from "./dispatcher.ts";
import type { Fetch } from "./http.ts";
import { bodyText, syntheticEvent } from "./fixtures.ts";

const token = "123456:SYNTHETIC-token-value-0123456789abcdef";
const minute = 60_000;
const t0 = 1_790_000_000_000;

function setup(options: { events?: NotificationEvent[]; env?: Record<string, string> } = {}) {
  const sent: { url: string; body: string }[] = [];
  let status = 200;
  let respondBody: unknown = { ok: true, result: {} };
  let timeOut = false;
  const fetchFn: Fetch = async (url, init) => {
    sent.push({ url, body: bodyText(init) });
    if (timeOut) throw Object.assign(new Error("timed out"), { name: "TimeoutError" });
    return new Response(JSON.stringify(respondBody), { status });
  };
  let events = options.events ?? [syntheticEvent()];
  const ctx = testContext(options.env ?? {}, { fetch: fetchFn, derive: () => events });
  const connection = ctx.connections.create({
    provider: "claude",
    identity: {
      providerAccountId: "acct-1",
      workspaceId: null,
      label: "owner@example.com (Max)",
      assurance: "strong",
    },
    scope: "individual",
    authMethod: "import",
    interface: "private",
    connectorVersion: "fake-1",
  });
  const channel = ctx.channels.create(
    "telegram",
    { botToken: token, chatId: "-100" },
    { includeIdentity: false, label: "@synthetic_bot" },
  );
  return {
    ctx,
    channel,
    connection,
    sent,
    setStatus: (next: number, body: unknown = { ok: false }) => {
      status = next;
      respondBody = body;
    },
    setEvents: (next: NotificationEvent[]) => {
      events = next;
    },
    setTimeOut: (next: boolean) => {
      timeOut = next;
    },
  };
}

/** A Refresh Failed event for an account whose last success was at `since`. */
const failed = (connectionId: string, since: number) =>
  syntheticEvent({
    id: `${connectionId}:refresh_failed::${since}`,
    kind: "refresh_failed",
    connection: { id: connectionId, name: "Personal", plan: null },
  });

describe("NotificationDispatcher", () => {
  test("passes the Wallet's top-ups to the derivation", async () => {
    const seen: unknown[] = [];
    const ctx = testContext(
      {},
      {
        fetch: () => Promise.resolve(new Response("{}")),
        derive: (_connections, _settings, _now, topUps) => {
          seen.push(topUps);
          return [];
        },
      },
    );
    const connection = ctx.connections.create({
      provider: "claude",
      identity: { providerAccountId: "a", workspaceId: null, label: "a", assurance: "strong" },
      scope: "individual",
      authMethod: "import",
      interface: "private",
      connectorVersion: "fake-1",
    });
    ctx.channels.create(
      "telegram",
      { botToken: token, chatId: "-100" },
      { includeIdentity: false, label: "@synthetic_bot" },
    );
    const added = ctx.wallet.addTopUp({
      connectionId: connection.id,
      date: "2026-10-01",
      kind: "free",
      price: null,
      credits: 5,
      note: null,
      expiresOn: "2026-11-01",
      expiryAlertDays: 7,
    });
    await ctx.dispatcher.dispatch(t0);
    expect(seen).toEqual([[added]]);
  });

  test("sends once and dedupes on the next pass", async () => {
    const { ctx, channel, sent } = setup();
    expect(await ctx.dispatcher.dispatch(t0)).toEqual({ sent: 1, delivered: 1, failed: 0 });
    expect(await ctx.dispatcher.dispatch(t0 + 10 * minute)).toEqual({
      sent: 0,
      delivered: 0,
      failed: 0,
    });
    expect(sent).toHaveLength(1);
    expect(ctx.deliveries.get(channel.id, syntheticEvent().id)?.status).toBe("delivered");
  });

  test("does nothing without an enabled channel", async () => {
    const { ctx, channel, sent } = setup();
    ctx.channels.update(channel.id, { enabled: false });
    expect(await ctx.dispatcher.dispatch(t0)).toEqual({ sent: 0, delivered: 0, failed: 0 });
    expect(sent).toHaveLength(0);
  });

  test("retries on 1, 5, 15, 60 minute backoff, then gives up after the fifth failure", async () => {
    const { ctx, channel, sent, setStatus } = setup();
    setStatus(500);
    const id = syntheticEvent().id;
    let at = t0;
    await ctx.dispatcher.dispatch(at);
    expect(ctx.deliveries.get(channel.id, id)).toMatchObject({
      status: "retrying",
      attempts: 1,
      failure: "server_error",
    });
    // Too early: no send.
    await ctx.dispatcher.dispatch(at + minute - 1);
    expect(sent).toHaveLength(1);
    for (const [index, wait] of [1, 5, 15, 60].entries()) {
      at += wait * minute;
      await ctx.dispatcher.dispatch(at);
      const row = ctx.deliveries.get(channel.id, id);
      expect(row?.attempts).toBe(index + 2);
      expect(row?.status).toBe(index === 3 ? "failed" : "retrying");
    }
    expect(sent).toHaveLength(5);
    expect(ctx.deliveries.get(channel.id, id)?.nextAttemptAt).toBeNull();
    await ctx.dispatcher.dispatch(at + 24 * 60 * minute);
    expect(sent).toHaveLength(5);
  });

  test("a retry that succeeds is delivered with the attempt count", async () => {
    const { ctx, channel, setStatus } = setup();
    setStatus(500);
    await ctx.dispatcher.dispatch(t0);
    setStatus(200, { ok: true, result: {} });
    await ctx.dispatcher.dispatch(t0 + minute);
    expect(ctx.deliveries.get(channel.id, syntheticEvent().id)).toMatchObject({
      status: "delivered",
      attempts: 2,
      failure: null,
    });
  });

  test("a Telegram timeout is retried once after an hour, and a second timeout ends it", async () => {
    const { ctx, channel, sent, setTimeOut } = setup();
    const id = syntheticEvent().id;
    setTimeOut(true);
    expect(await ctx.dispatcher.dispatch(t0)).toEqual({ sent: 1, delivered: 0, failed: 0 });
    expect(ctx.deliveries.get(channel.id, id)).toMatchObject({
      status: "retrying",
      attempts: 1,
      failure: "timeout",
    });
    // Not on the 1-minute step: a timeout waits the full hour.
    await ctx.dispatcher.dispatch(t0 + 59 * minute);
    expect(sent).toHaveLength(1);
    expect(await ctx.dispatcher.dispatch(t0 + 60 * minute)).toEqual({
      sent: 1,
      delivered: 0,
      failed: 1,
    });
    expect(ctx.deliveries.get(channel.id, id)).toMatchObject({ status: "failed", attempts: 2 });
    await ctx.dispatcher.dispatch(t0 + 24 * 60 * minute);
    expect(sent).toHaveLength(2);
  });

  test("a Telegram timeout whose retry succeeds is delivered", async () => {
    const { ctx, channel, setTimeOut } = setup();
    setTimeOut(true);
    await ctx.dispatcher.dispatch(t0);
    setTimeOut(false);
    await ctx.dispatcher.dispatch(t0 + 60 * minute);
    expect(ctx.deliveries.get(channel.id, syntheticEvent().id)).toMatchObject({
      status: "delivered",
      attempts: 2,
    });
  });

  test("a Telegram timeout after a server error still gets its one retry", async () => {
    const { ctx, channel, setStatus, setTimeOut } = setup();
    setStatus(500);
    await ctx.dispatcher.dispatch(t0);
    setTimeOut(true);
    await ctx.dispatcher.dispatch(t0 + minute);
    expect(ctx.deliveries.get(channel.id, syntheticEvent().id)).toMatchObject({
      status: "retrying",
      attempts: 2,
      failure: "timeout",
    });
  });

  test("a webhook timeout is retried: its stable webhook-id lets the receiver drop a repeat", async () => {
    const { ctx, channel, sent, setTimeOut } = setup();
    ctx.channels.update(channel.id, { enabled: false });
    const hook = ctx.channels.create(
      "webhook",
      {
        url: "https://hooks.example/headroom",
        secret: `whsec_${btoa("synthetic-secret-32-bytes-long!!")}`,
      },
      { includeIdentity: false, label: "hooks.example" },
    );
    setTimeOut(true);
    await ctx.dispatcher.dispatch(t0);
    expect(ctx.deliveries.get(hook.id, syntheticEvent().id)?.status).toBe("retrying");
    setTimeOut(false);
    await ctx.dispatcher.dispatch(t0 + minute);
    expect(ctx.deliveries.get(hook.id, syntheticEvent().id)?.status).toBe("delivered");
    expect(sent).toHaveLength(2);
  });

  test("Refresh Failed sends at most once in 6 hours per account, whatever its id", async () => {
    const { ctx, sent, setEvents } = setup();
    setEvents([failed("c1", 100)]);
    await ctx.dispatcher.dispatch(t0);
    // A success in between gave the next failure a new id: held back, while another account still sends.
    setEvents([failed("c1", 200), failed("c2", 200)]);
    await ctx.dispatcher.dispatch(t0 + 60 * minute);
    expect(sent).toHaveLength(2);
    await ctx.dispatcher.dispatch(t0 + 6 * 60 * minute);
    expect(sent).toHaveLength(3);
  });

  test("a Refresh Failed send that timed out also starts the cooldown, since it may have arrived", async () => {
    const { ctx, sent, setEvents, setTimeOut } = setup();
    setTimeOut(true);
    setEvents([failed("c1", 100)]);
    await ctx.dispatcher.dispatch(t0);
    setTimeOut(false);
    setEvents([failed("c1", 200)]);
    await ctx.dispatcher.dispatch(t0 + 2 * 60 * minute);
    expect(sent).toHaveLength(1);
    await ctx.dispatcher.dispatch(t0 + 6 * 60 * minute);
    expect(sent).toHaveLength(2);
  });

  test("the cooldown leaves other kinds alone", async () => {
    const { ctx, sent, setEvents } = setup();
    setEvents([syntheticEvent({ id: "c1:running_low:seven_day:1" })]);
    await ctx.dispatcher.dispatch(t0);
    setEvents([syntheticEvent({ id: "c1:running_low:seven_day:1:20" })]);
    await ctx.dispatcher.dispatch(t0 + minute);
    expect(sent).toHaveLength(2);
  });

  test("a group that became a supergroup gets the new chat id and the message once more", async () => {
    const calls: unknown[] = [];
    const fetchFn: Fetch = async (_url, init) => {
      const { chat_id } = z.object({ chat_id: z.string() }).parse(JSON.parse(bodyText(init)));
      calls.push(chat_id);
      return chat_id === "-100"
        ? Response.json(
            { ok: false, error_code: 400, parameters: { migrate_to_chat_id: -100999 } },
            { status: 400 },
          )
        : Response.json({ ok: true, result: {} });
    };
    const events = [syntheticEvent(), syntheticEvent({ id: "second" })];
    const ctx = testContext({}, { fetch: fetchFn, derive: () => events });
    const channel = ctx.channels.create(
      "telegram",
      { botToken: token, chatId: "-100" },
      { includeIdentity: false, label: "@synthetic_bot" },
    );
    expect(await ctx.dispatcher.dispatch(t0)).toEqual({ sent: 2, delivered: 2, failed: 0 });
    expect(calls).toEqual(["-100", "-100999", "-100999"]);
    expect(ctx.channels.secretConfig(channel.id)).toMatchObject({ chatId: "-100999" });
  });

  test("Telegram retry_after wins over a shorter backoff", () => {
    expect(retryDelayMs(1, { ok: false, retryAfterSeconds: 300 })).toBe(300_000);
    expect(retryDelayMs(1, { ok: false, retryAfterSeconds: 5 })).toBe(minute);
    expect(retryDelayMs(4, { ok: false })).toBe(60 * minute);
  });

  test("an event that is no longer derived is not retried", async () => {
    const { ctx, sent, setStatus, setEvents } = setup();
    setStatus(500);
    await ctx.dispatcher.dispatch(t0);
    setEvents([]);
    await ctx.dispatcher.dispatch(t0 + 2 * minute);
    expect(sent).toHaveLength(1);
  });

  test("identity reaches the message only when the channel includes it", async () => {
    const { ctx, channel, connection, sent, setEvents } = setup();
    const event = (id: string) =>
      syntheticEvent({ id, connection: { id: connection.id, name: "Personal", plan: null } });
    setEvents([event("x:1")]);
    await ctx.dispatcher.dispatch(t0);
    expect(JSON.parse(sent[0]?.body ?? "{}").text).not.toContain("owner@example.com");
    ctx.channels.update(channel.id, { includeIdentity: true });
    setEvents([event("x:2")]);
    await ctx.dispatcher.dispatch(t0 + minute);
    expect(JSON.parse(sent[1]?.body ?? "{}").text).toContain("owner@example.com");
  });

  test("adds the dashboard link only when a public URL is set", async () => {
    const without = setup();
    await without.ctx.dispatcher.dispatch(t0);
    expect(without.sent[0]?.body).not.toContain("Open Headroom");
    const withUrl = setup({ env: { HEADROOM_PUBLIC_URL: "https://headroom.example" } });
    await withUrl.ctx.dispatcher.dispatch(t0);
    expect(withUrl.sent[0]?.body).toContain("Open Headroom");
  });

  test("sends at most 20 per pass and the rest on the next pass", async () => {
    const events = Array.from({ length: 25 }, (_, i) => syntheticEvent({ id: `e:${i}` }));
    const { ctx, sent } = setup({ events });
    expect((await ctx.dispatcher.dispatch(t0)).sent).toBe(maxSendsPerPass);
    expect((await ctx.dispatcher.dispatch(t0 + minute)).sent).toBe(5);
    expect(sent).toHaveLength(25);
  });

  test("drops an invalid event instead of sending it", async () => {
    const bad = { ...syntheticEvent(), title: "" } as NotificationEvent;
    const { ctx, sent } = setup({ events: [bad] });
    await ctx.dispatcher.dispatch(t0);
    expect(sent).toHaveLength(0);
  });

  test("prunes records older than 60 days", async () => {
    const { ctx, channel } = setup();
    ctx.deliveries.recordAttempt({
      channelId: channel.id,
      eventId: "old",
      kind: "running_low",
      status: "delivered",
      attempts: 1,
      failure: null,
      at: new Date(t0 - 61 * 24 * 60 * minute),
      nextAttemptAt: null,
    });
    await ctx.dispatcher.dispatch(t0);
    expect(ctx.deliveries.get(channel.id, "old")).toBeNull();
  });
});
