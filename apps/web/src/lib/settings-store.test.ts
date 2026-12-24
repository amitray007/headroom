import { applySettingsPatch, kindSwitches, type SettingsPatch } from "@headroom/core/contracts";
import { describe, expect, test } from "bun:test";

import type { Settings, SettingsEnvelope } from "../api.ts";
import { createSettingsStore, defaultSettings, type SettingsClient } from "./settings-store.ts";

const envelope = (settings: Settings): SettingsEnvelope => ({
  settings,
});

function fakeClient(options: { failSave?: boolean; stored?: Settings } = {}) {
  const saves: SettingsPatch[] = [];
  let stored = options.stored ?? defaultSettings;
  const client: SettingsClient = {
    settings: () => Promise.resolve(envelope(stored)),
    saveSettings: async (patch) => {
      saves.push(patch);
      if (options.failSave === true) throw new Error("boom");
      stored = applySettingsPatch(stored, patch);
      return envelope(stored);
    },
  };
  /** Another browser saves a change on the same server. */
  const elsewhere = (patch: SettingsPatch): void => {
    stored = applySettingsPatch(stored, patch);
  };
  return { client, saves, elsewhere, stored: () => stored };
}

describe("defaults", () => {
  test("match the backend", () => {
    expect(defaultSettings).toEqual({
      limitsView: "used",
      lowThresholdPercent: 30,
      refreshIntervalMinutes: 15,
      timeStyle: "countdown",
      clock: "24h",
      density: "comfortable",
      analyticsView: "current",
      detailedOrder: "urgency",
      keepInactiveLast: true,
      historyRetentionDays: 90,
      accountActions: false,
      usageStats: true,
      providers: {},
      walletCurrency: null,
      notifications: {
        kinds: kindSwitches(true),
        includeSessions: true,
        resetLeadDays: 3,
        mutedProviders: [],
      },
    });
  });
});

describe("store", () => {
  test("starts on defaults, then takes the server's settings", async () => {
    const stored = { ...defaultSettings, clock: "12h" } as const;
    const store = createSettingsStore(fakeClient({ stored }).client);
    expect(store.getState().loaded).toBe(false);
    expect(store.getState().settings).toEqual(defaultSettings);
    await store.load();
    expect(store.getState()).toEqual({
      settings: stored,
      loaded: true,
      loadFailed: false,
      error: null,
    });
  });

  test("a failed load keeps the defaults and says so", async () => {
    const store = createSettingsStore({
      settings: () => Promise.reject(new Error("down")),
      saveSettings: () => Promise.reject(new Error("down")),
    });
    await store.load();
    expect(store.getState().settings).toEqual(defaultSettings);
    expect(store.getState().loaded).toBe(true);
    expect(store.getState().loadFailed).toBe(true);
  });

  test("loading again after a failure clears it", async () => {
    let fail = true;
    const stored = { ...defaultSettings, clock: "12h" } as const;
    const store = createSettingsStore({
      settings: () =>
        fail ? Promise.reject(new Error("down")) : Promise.resolve({ settings: stored }),
      saveSettings: () => Promise.reject(new Error("down")),
    });
    await store.load();
    expect(store.getState().loadFailed).toBe(true);
    fail = false;
    await store.load();
    expect(store.getState().loadFailed).toBe(false);
    expect(store.getState().settings).toEqual(stored);
  });

  test("update shows at once and saves only the changed key", async () => {
    const fake = fakeClient();
    const store = createSettingsStore(fake.client);
    await store.load();
    const done = store.update({ limitsView: "left" });
    expect(store.getState().settings.limitsView).toBe("left");
    await done;
    expect(fake.saves).toEqual([{ limitsView: "left" }]);
    expect(store.getState().error).toBeNull();
  });

  test("a page left open does not undo a change made in another browser", async () => {
    const fake = fakeClient({
      stored: { ...defaultSettings, accountActions: true, historyRetentionDays: 90 },
    });
    const store = createSettingsStore(fake.client);
    await store.load();
    fake.elsewhere({ accountActions: false, historyRetentionDays: 365 });
    await store.update({ limitsView: "left" });
    expect(fake.stored()).toMatchObject({
      limitsView: "left",
      accountActions: false,
      historyRetentionDays: 365,
    });
    expect(store.getState().settings).toEqual(fake.stored());
  });

  test("nothing is saved until a load has worked", async () => {
    let fail = true;
    const fake = fakeClient();
    const store = createSettingsStore({
      ...fake.client,
      settings: () => (fail ? Promise.reject(new Error("down")) : fake.client.settings()),
    });
    const refused = "Your settings have not loaded. Nothing was changed.";
    await store.update({ limitsView: "left" });
    expect(store.getState()).toMatchObject({ settings: defaultSettings, error: refused });
    await store.load();
    await store.update({ limitsView: "left" });
    expect(store.getState()).toMatchObject({ settings: defaultSettings, error: refused });
    expect(fake.saves).toEqual([]);
    fail = false;
    await store.load();
    await store.update({ limitsView: "left" });
    expect(fake.saves).toEqual([{ limitsView: "left" }]);
    expect(store.getState()).toMatchObject({ settings: { limitsView: "left" }, error: null });
  });

  test("a failed save takes back only its own change", async () => {
    const fake = fakeClient();
    const store = createSettingsStore({
      ...fake.client,
      saveSettings: (patch) =>
        "clock" in patch ? Promise.reject(new Error("down")) : fake.client.saveSettings(patch),
    });
    await store.load();
    void store.update({ clock: "12h" });
    await store.update({ density: "compact" });
    expect(store.getState().settings).toEqual({ ...defaultSettings, density: "compact" });
    expect(store.getState().error).toBe("Could not save your settings. Nothing was changed.");
  });

  test("a failed save rolls back with a message", async () => {
    const fake = fakeClient({ failSave: true });
    const store = createSettingsStore(fake.client);
    await store.load();
    await store.update({ density: "compact" });
    expect(store.getState().settings.density).toBe("comfortable");
    expect(store.getState().error).toBe("Could not save your settings. Nothing was changed.");
  });

  test("quick updates save in order and end on the newest", async () => {
    const fake = fakeClient();
    const store = createSettingsStore(fake.client);
    await store.load();
    void store.update({ clock: "12h" });
    await store.update({ lowThresholdPercent: 15 });
    expect(store.getState().settings).toEqual({
      ...defaultSettings,
      clock: "12h",
      lowThresholdPercent: 15,
    });
    expect(fake.saves).toEqual([{ clock: "12h" }, { lowThresholdPercent: 15 }]);
  });

  test("notifies subscribers", async () => {
    const store = createSettingsStore(fakeClient().client);
    await store.load();
    let calls = 0;
    const stop = store.subscribe(() => (calls += 1));
    await store.update({ timeStyle: "exact" });
    expect(calls).toBeGreaterThan(0);
    const before = calls;
    stop();
    await store.update({ timeStyle: "countdown" });
    expect(calls).toBe(before);
  });
});
