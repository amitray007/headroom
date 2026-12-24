import { describe, expect, test } from "bun:test";

import { defaultAutoResetRule, type AutoResetRule } from "@headroom/core/contracts";

import { createAutoResetDraft, minHoursChoices } from "./auto-reset-draft.ts";

const on: AutoResetRule = { ...defaultAutoResetRule, enabled: true };

function server(refuse = false) {
  const sent: AutoResetRule[] = [];
  const send = async (rule: AutoResetRule): Promise<void> => {
    if (refuse) throw new Error("refused");
    sent.push(rule);
  };
  return { sent, send };
}

/** The overview store swallows a failed load, so the page simply keeps the old rule. */
const failedReload = (): Promise<void> => Promise.resolve();

describe("auto-reset draft", () => {
  test("a rule switched off stays off when the page refresh after it fails", async () => {
    const { sent, send } = server();
    const draft = createAutoResetDraft(on, send);
    await draft.change({ enabled: false }, failedReload);
    draft.receive(on);
    expect(draft.getState().rule.enabled).toBe(false);
    await draft.change({ thresholdPercent: 90 }, failedReload);
    expect(sent.at(-1)).toEqual({ ...on, enabled: false, thresholdPercent: 90 });
  });

  test("a newer overview wins over the saved rule", async () => {
    const { send } = server();
    const draft = createAutoResetDraft(on, send);
    await draft.change({ enabled: false }, failedReload);
    draft.receive({ ...on, thresholdPercent: 95 });
    expect(draft.getState().rule).toEqual({ ...on, thresholdPercent: 95 });
  });

  test("a newer overview wins also when another page put the first rule back", async () => {
    const draft = createAutoResetDraft(on, server().send);
    await draft.change({ enabled: false }, failedReload);
    draft.receive({ ...on });
    expect(draft.getState().rule).toEqual(on);
  });

  test("a refused change goes back and says why", async () => {
    const draft = createAutoResetDraft(on, server(true).send);
    const done = draft.change({ enabled: false }, failedReload);
    expect(draft.getState().rule.enabled).toBe(false);
    await done;
    expect(draft.getState().rule).toEqual(on);
    expect(draft.getState().failure).toBeInstanceOf(Error);
  });
});

describe("minimum hours left", () => {
  test("a 5-hour window offers 1 and 3; the others keep every choice", () => {
    expect(minHoursChoices("session")).toEqual([1, 3]);
    expect(minHoursChoices("weekly")).toEqual([1, 3, 6, 12, 24, 48]);
    expect(minHoursChoices("either")).toEqual([1, 3, 6, 12, 24, 48]);
  });

  test("a larger stored value shows as 3 for a 5-hour window, and is saved as 3", async () => {
    const { sent, send } = server();
    const stored: AutoResetRule = { ...on, window: "session", minHoursLeft: 24 };
    expect(createAutoResetDraft(stored, send).getState().rule.minHoursLeft).toBe(3);
    const weekly = createAutoResetDraft(on, send);
    await weekly.change({ window: "session" }, failedReload);
    expect(sent).toEqual([{ ...stored, minHoursLeft: 3 }]);
  });
});
