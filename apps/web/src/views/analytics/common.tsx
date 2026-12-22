import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from "react";

import { createPortal } from "react-dom";

import { BrandMark } from "../../icons.tsx";
import { Select, type SelectOption } from "../../ui/select.tsx";
import type { AccountSeries } from "./series.ts";

/** Shared parts of the Analytics page: a size hook, the one tooltip, the account filter and the account label. */

/** The filter value for every account; account ids never take this form. */
const allAccounts = "__all__";

interface Size {
  readonly width: number;
  readonly height: number;
}

/** Size of an element in pixels, kept current. Zero until the first layout. */
export function useSize(ref: RefObject<HTMLElement | null>): Size {
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const node = ref.current;
    if (node === null) return;
    const { width, height } = node.getBoundingClientRect();
    setSize({ width, height });
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect;
      if (box !== undefined) setSize({ width: box.width, height: box.height });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

/**
 * A value that only its readers re-render for. Hover state lives here, so moving the pointer redraws the tooltip,
 * never the chart.
 */
export interface Slot<T> {
  readonly get: () => T;
  readonly set: (next: T) => void;
  readonly subscribe: (listener: () => void) => () => void;
}

function createSlot<T>(initial: T): Slot<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: (next) => {
      if (Object.is(next, value)) return;
      value = next;
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function useSlot<T>(initial: T): Slot<T> {
  const [slot] = useState(() => createSlot(initial));
  return slot;
}

export function useSlotValue<T>(slot: Slot<T>): T {
  return useSyncExternalStore(slot.subscribe, slot.get, slot.get);
}

interface TipState {
  readonly x: number;
  readonly y: number;
  readonly title: ReactNode;
  readonly body: ReactNode;
}

function LiveTip(props: { readonly slot: Slot<TipState | null> }) {
  const tip = useSlotValue(props.slot);
  if (tip === null) return null;
  return (
    <Tip x={tip.x} y={tip.y} title={tip.title}>
      {tip.body === null ? null : <p>{tip.body}</p>}
    </Tip>
  );
}

/** The one floating tooltip for a chart. `show` takes the pointer's viewport position. */
export function useTipLayer(): {
  readonly node: ReactNode;
  readonly show: (x: number, y: number, title: ReactNode, body: ReactNode) => void;
  readonly hide: () => void;
} {
  const slot = useSlot<TipState | null>(null);
  const show = useCallback(
    (x: number, y: number, title: ReactNode, body: ReactNode) => slot.set({ x, y, title, body }),
    [slot],
  );
  const hide = useCallback(() => slot.set(null), [slot]);
  const node = useMemo(() => <LiveTip slot={slot} />, [slot]);
  return useMemo(() => ({ node, show, hide }), [node, show, hide]);
}

/**
 * The one floating layer. It sits in a portal at the pointer, in viewport coordinates, so no card or scroll box can
 * clip it, and it flips left or up before it would leave the window.
 */
function Tip(props: {
  readonly x: number;
  readonly y: number;
  readonly title: ReactNode;
  readonly children?: ReactNode;
}) {
  return createPortal(
    <div
      className="an-tip"
      data-flip={props.x > window.innerWidth - 280 || undefined}
      data-up={props.y > window.innerHeight - 160 || undefined}
      style={{ left: props.x, top: props.y }}
      aria-hidden="true"
    >
      <p className="an-tip-title">{props.title}</p>
      {props.children}
    </div>,
    document.body,
  );
}

/**
 * Account filter: "All Accounts" or one account. A dropdown, since a row of eleven buttons would wrap into a
 * second line and crowd the card.
 */
export function AccountFilter(props: {
  readonly accounts: readonly AccountSeries[];
  readonly value: string | null;
  readonly onChange: (id: string | null) => void;
}) {
  const options: SelectOption<string>[] = [
    { value: allAccounts, label: "All Accounts" },
    ...props.accounts.map((account) => ({
      value: account.id,
      label: account.label,
      icon: <BrandMark provider={account.story.provider} />,
    })),
  ];
  return (
    <div className="an-filter">
      <Select
        label="Accounts"
        hideLabel
        size="sm"
        value={props.value ?? allAccounts}
        options={options}
        onChange={(value) => props.onChange(value === allAccounts ? null : value)}
      />
    </div>
  );
}

/**
 * Text that may be cut short with an ellipsis. When it is, hovering it shows the whole text in the page's one
 * tooltip; when it fits, hovering does nothing.
 */
export function FullName(props: { readonly name: string; readonly className?: string }) {
  const tip = useTipLayer();
  const show = (event: ReactPointerEvent<HTMLSpanElement>): void => {
    const node = event.currentTarget;
    if (node.scrollWidth > node.clientWidth + 1)
      tip.show(event.clientX, event.clientY, props.name, null);
  };
  return (
    <>
      <span
        className={props.className}
        onPointerEnter={show}
        onPointerMove={show}
        onPointerLeave={tip.hide}
      >
        {props.name}
      </span>
      {tip.node}
    </>
  );
}

/** The account's mark and label, as every row shows it. */
export function AccountLabel(props: { readonly account: AccountSeries }) {
  return (
    <span className="an-who">
      <BrandMark provider={props.account.story.provider} />
      <FullName className="an-who-name" name={props.account.label} />
    </span>
  );
}
