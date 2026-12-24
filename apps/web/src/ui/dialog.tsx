import { useEffect, useId, useRef, type ReactNode } from "react";

import { ChevronLeftIcon, CloseIcon } from "../icons.tsx";
import { Button } from "./button.tsx";
import { isPhone } from "../lib/use-phone.ts";
import { cx } from "./cx.ts";
import { createOutsidePress } from "./outside-press.ts";
import { SheetGrip } from "./sheet-grip.tsx";

/**
 * A modal dialog on the native <dialog> element. It closes on Escape, on a press that begins and ends on the backdrop, and on the
 * close button, then calls `onClose`; the browser returns focus to the control that opened it. The body
 * scrolls when the dialog is taller than the window. On a phone it is a bottom sheet that a pull down closes.
 */
export function Dialog(props: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: string;
  /** "settings" is the wider dialog with rows. */
  readonly variant?: "default" | "settings";
  /** Shows a back button before the title, for a sheet with a second level. */
  readonly onBack?: (() => void) | undefined;
  readonly children: ReactNode;
}) {
  const { open, onClose } = props;
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (dialog === null) return;
    if (open && !dialog.open) {
      // On a phone the sheet itself takes focus, so its first button does not open with a focus ring.
      dialog.toggleAttribute("autofocus", isPhone());
      dialog.showModal();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog === null) return;
    const press = createOutsidePress(dialog);
    const onDown = (event: PointerEvent): void => press.down(event.target);
    const onUp = (event: PointerEvent): void => press.up(event.target);
    const onBackdrop = (event: MouseEvent): void => {
      if (event.target === dialog && press.outside()) dialog.close();
    };
    const onNativeClose = (): void => onClose();
    dialog.addEventListener("pointerdown", onDown);
    dialog.addEventListener("pointerup", onUp);
    dialog.addEventListener("click", onBackdrop);
    dialog.addEventListener("close", onNativeClose);
    return () => {
      dialog.removeEventListener("pointerdown", onDown);
      dialog.removeEventListener("pointerup", onUp);
      dialog.removeEventListener("click", onBackdrop);
      dialog.removeEventListener("close", onNativeClose);
    };
  }, [onClose]);

  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      className={cx("dlg", props.variant === "settings" && "settings")}
      aria-labelledby={titleId}
    >
      <div className="dhead">
        <SheetGrip onClose={() => ref.current?.close()} />
        {props.onBack === undefined ? null : (
          <Button variant="quiet" size="sm" aria-label="Back" onClick={props.onBack}>
            <ChevronLeftIcon />
          </Button>
        )}
        <h2 id={titleId}>{props.title}</h2>
        <Button variant="quiet" size="sm" aria-label="Close" onClick={() => ref.current?.close()}>
          <CloseIcon />
        </Button>
      </div>
      <div className="dbody">{props.children}</div>
    </dialog>
  );
}
