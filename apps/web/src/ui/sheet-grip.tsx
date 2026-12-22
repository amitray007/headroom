import { useRef, type PointerEvent } from "react";

import { prefersReducedMotion } from "./motion.ts";
import { sheetCloses, sheetOffset } from "./sheet-drag.ts";

interface Drag {
  readonly panel: HTMLElement;
  /** Where the finger would be if the sheet were at rest. */
  readonly origin: number;
  offset: number;
  y: number;
  at: number;
  /** Pixels per millisecond, downward. */
  speed: number;
}

/**
 * The handle at the top of a bottom sheet: the sheet follows the finger, and a pull or a flick down closes it.
 * It renders in every dialog, menu and picker, and shows only on a phone, where those are sheets. It is extra to
 * the scrim, Escape and Close, so it stays out of the accessibility tree.
 */
export function SheetGrip(props: { readonly onClose: () => void }) {
  const drag = useRef<Drag | null>(null);

  const start = (event: PointerEvent<HTMLElement>): void => {
    const panel = event.currentTarget.closest<HTMLElement>("dialog, [popover]");
    if (panel === null) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    // A sheet that is still settling is picked up where it is.
    const current = Number.parseFloat(getComputedStyle(panel).translate.split(" ")[1] ?? "0") || 0;
    for (const animation of panel.getAnimations()) animation.cancel();
    panel.style.transition = "none";
    panel.style.translate = `0 ${current}px`;
    drag.current = {
      panel,
      origin: event.clientY - current,
      offset: current,
      y: event.clientY,
      at: event.timeStamp,
      speed: 0,
    };
  };
  const move = (event: PointerEvent<HTMLElement>): void => {
    const held = drag.current;
    if (held === null) return;
    held.offset = sheetOffset(event.clientY - held.origin, held.panel.offsetHeight);
    const elapsed = event.timeStamp - held.at;
    if (elapsed > 0) held.speed = (event.clientY - held.y) / elapsed;
    held.y = event.clientY;
    held.at = event.timeStamp;
    held.panel.style.translate = `0 ${held.offset}px`;
  };
  const end = (event: PointerEvent<HTMLElement>): void => {
    const held = drag.current;
    if (held === null) return;
    drag.current = null;
    const { panel, offset } = held;
    const height = panel.offsetHeight;
    // A finger that rested before lifting throws nothing.
    const speed = event.timeStamp - held.at > 80 ? 0 : held.speed;
    const rest = (): void => {
      panel.style.transition = "";
      panel.style.translate = "";
    };
    if (event.type === "pointercancel" || !sheetCloses(offset, speed, height)) {
      rest();
      return;
    }
    if (prefersReducedMotion()) {
      rest();
      props.onClose();
      return;
    }
    // The rest of the way takes as long as the finger's own speed needs, within a quick exit.
    const duration = Math.max(120, Math.min(260, (height - offset) / Math.max(speed, 1)));
    const leave = panel.animate([{ translate: `0 ${offset}px` }, { translate: "0 100%" }], {
      duration,
      easing: "ease-out",
      fill: "forwards",
    });
    leave.addEventListener("finish", () => {
      props.onClose();
      panel.style.translate = "0 100%";
      leave.cancel();
      // The panel has left the screen by now; the next opening starts from the stylesheet again.
      setTimeout(rest, 300);
    });
  };

  return (
    <div
      className="sheet-grip"
      aria-hidden="true"
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
    />
  );
}
