import { applySettingsPatch, kindSwitches, type SettingsPatch } from "@headroom/core/contracts";

import type { Settings, SettingsEnvelope } from "../api.ts";

/** The same defaults the backend uses before the owner saves anything. */
export const defaultSettings: Settings = {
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
};

export interface SettingsState {
  readonly settings: Settings;
  /** True once the first load finished, whether or not it worked. */
  readonly loaded: boolean;
  /** The first load failed, so the settings shown are the defaults and saving is not safe yet. */
  readonly loadFailed: boolean;
  /** A plain sentence about the last failure, for the settings dialog. Cleared by the next change. */
  readonly error: string | null;
}

export interface SettingsClient {
  settings: () => Promise<SettingsEnvelope>;
  saveSettings: (patch: SettingsPatch) => Promise<SettingsEnvelope>;
}

export interface SettingsStore {
  getState: () => SettingsState;
  subscribe: (listener: () => void) => () => void;
  load: () => Promise<void>;
  update: (patch: SettingsPatch) => Promise<void>;
}

/**
 * Settings state outside React. `update` applies the change at once and saves only the keys it touches, so a
 * page left open cannot put back a setting changed elsewhere. Saves run one after another. A failed save takes
 * its own change back and leaves an error message.
 */
export function createSettingsStore(client: SettingsClient): SettingsStore {
  let state: SettingsState = {
    settings: defaultSettings,
    loaded: false,
    loadFailed: false,
    error: null,
  };
  let saved: Settings = defaultSettings;
  let pending: readonly SettingsPatch[] = [];
  let queue: Promise<void> = Promise.resolve();
  const listeners = new Set<() => void>();

  const shown = (): Settings => pending.reduce(applySettingsPatch, saved);

  const save = async (patch: SettingsPatch): Promise<void> => {
    let failure: Partial<SettingsState> = {};
    try {
      saved = (await client.saveSettings(patch)).settings;
    } catch {
      failure = { error: "Could not save your settings. Nothing was changed." };
    }
    pending = pending.filter((waiting) => waiting !== patch);
    set({ settings: shown(), ...failure });
  };

  const set = (next: Partial<SettingsState>) => {
    state = { ...state, ...next };
    for (const listener of listeners) listener();
  };

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async load() {
      try {
        const envelope = await client.settings();
        saved = envelope.settings;
        set({
          settings: envelope.settings,
          loaded: true,
          loadFailed: false,
          error: null,
        });
      } catch {
        set({ loaded: true, loadFailed: true, error: null });
      }
    },
    update(patch) {
      if (!state.loaded || state.loadFailed) {
        set({ error: "Your settings have not loaded. Nothing was changed." });
        return Promise.resolve();
      }
      pending = [...pending, patch];
      set({ settings: shown(), error: null });
      queue = queue.then(() => save(patch));
      return queue;
    },
  };
}
