import {
  autoResetMinHoursLeft,
  autoResetSessionMaxHoursLeft,
  type AutoResetRule,
} from "@headroom/core/contracts";

const sessionHours = autoResetMinHoursLeft.filter((hours) => hours <= autoResetSessionMaxHoursLeft);

/** The hours one window can ask for: a 5-hour window never has more than 5 left. */
export function minHoursChoices(
  window: AutoResetRule["window"],
): readonly AutoResetRule["minHoursLeft"][] {
  return window === "session" ? sessionHours : autoResetMinHoursLeft;
}

function withinWindow(rule: AutoResetRule): AutoResetRule {
  return rule.window === "session" && rule.minHoursLeft > autoResetSessionMaxHoursLeft
    ? { ...rule, minHoursLeft: autoResetSessionMaxHoursLeft }
    : rule;
}

interface AutoResetDraftState {
  readonly rule: AutoResetRule;
  /** Why the last save failed. */
  readonly failure: unknown;
}

export interface AutoResetDraft {
  readonly getState: () => AutoResetDraftState;
  readonly subscribe: (listener: () => void) => () => void;
  /** The overview's rule for this account. */
  readonly receive: (rule: AutoResetRule) => void;
  readonly change: (patch: Partial<AutoResetRule>, reload: () => Promise<void>) => Promise<void>;
}

/**
 * One account's rule while the owner edits it. A change shows at once and is saved in order. A saved rule stays
 * until the overview brings a new one, because the reload after a save can fail and leave the old one there. A
 * refused change goes back to what the server holds.
 */
export function createAutoResetDraft(
  first: AutoResetRule,
  send: (rule: AutoResetRule) => Promise<unknown>,
): AutoResetDraft {
  let overview = first;
  let saved = first;
  let draft: AutoResetRule | null = null;
  let state: AutoResetDraftState = { rule: withinWindow(first), failure: null };
  let queue: Promise<void> = Promise.resolve();
  const listeners = new Set<() => void>();
  const publish = (failure: unknown): void => {
    state = { rule: withinWindow(draft ?? saved), failure };
    for (const listener of listeners) listener();
  };
  const save = async (rule: AutoResetRule, reload: () => Promise<void>): Promise<void> => {
    let failure = state.failure;
    try {
      await send(rule);
      saved = rule;
      await reload();
    } catch (cause) {
      failure = cause;
    }
    if (draft === rule) draft = null;
    publish(failure);
  };
  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    receive(rule) {
      // A failed load keeps the object it had, so a new object is a new answer, even with an old rule in it.
      if (rule === overview) return;
      overview = rule;
      saved = rule;
      publish(state.failure);
    },
    change(patch, reload) {
      const rule = withinWindow({ ...state.rule, ...patch });
      draft = rule;
      publish(null);
      queue = queue.then(() => save(rule, reload));
      return queue;
    },
  };
}
