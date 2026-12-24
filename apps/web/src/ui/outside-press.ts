export interface OutsidePress {
  readonly down: (target: EventTarget | null) => void;
  readonly up: (target: EventTarget | null) => void;
  /** Whether the press that just ended began and ended on the backdrop. */
  readonly outside: () => boolean;
}

/**
 * Follows one press on a dialog, whose backdrop reports the dialog itself as the target. A `click` cannot tell
 * alone: after a drag from a field to the backdrop, its target is the dialog too.
 */
export function createOutsidePress(dialog: EventTarget): OutsidePress {
  let began = false;
  let ended = false;
  return {
    down: (target) => {
      began = target === dialog;
      ended = false;
    },
    up: (target) => {
      ended = target === dialog;
    },
    outside: () => began && ended,
  };
}
