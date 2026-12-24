/** How long a press must last before the action runs. The same with Reduce Motion, which drops only the fill. */
export const holdMs = 1200;

export type HoldPhase = "idle" | "holding" | "requesting" | "ok" | "failed" | "unknown";

/** What `onConfirm` reports. `unknown` means the provider may have acted: never offer a retry. */
export type HoldOutcome = "ok" | "failed" | "unknown";

export interface HoldTimers {
  readonly after: (run: () => void, ms: number) => unknown;
  readonly cancel: (handle: unknown) => void;
}

export interface HoldGate {
  /** The pointer, Space or Enter went down. A full hold runs `confirm`. */
  readonly press: (confirm: () => Promise<HoldOutcome>) => void;
  /** It came up, or the press was lost. */
  readonly release: () => void;
  /** Newer account data arrived: a finished button is ready again. */
  readonly settle: () => void;
  /** The button is gone: forget any running hold. */
  readonly stop: () => void;
}

/** The hold-to-confirm rules, apart from the button that shows them. */
export function createHoldGate(options: {
  /** `rewind` is true when a hold ended early. */
  readonly onPhase: (phase: HoldPhase, rewind: boolean) => void;
  readonly timers: HoldTimers;
}): HoldGate {
  const { timers } = options;
  let phase: HoldPhase = "idle";
  let holding: unknown = null;
  const set = (next: HoldPhase, rewind = false): void => {
    phase = next;
    options.onPhase(next, rewind);
  };
  const complete = async (confirm: () => Promise<HoldOutcome>): Promise<void> => {
    set("requesting");
    try {
      set(await confirm());
    } catch {
      // The request may have reached the provider, so a throw is not proof of failure.
      set("unknown");
    }
  };
  return {
    press: (confirm) => {
      if (phase !== "idle" && phase !== "failed") return;
      set("holding");
      holding = timers.after(() => void complete(confirm), holdMs);
    },
    release: () => {
      if (phase !== "holding") return;
      timers.cancel(holding);
      set("idle", true);
    },
    settle: () => {
      if (phase === "unknown") set("idle");
    },
    stop: () => timers.cancel(holding),
  };
}
