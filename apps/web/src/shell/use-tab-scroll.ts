import { useLayoutEffect, useRef } from "react";

import type { ViewId } from "../router.ts";

/**
 * On a phone each view keeps its own place, as tabs of an app do: a view opens at the top the first time and where
 * it was left after that. The connect pages always open at the top.
 */
export function useTabScroll(phone: boolean, view: ViewId | null): void {
  const places = useRef(new Map<ViewId | null, number>());
  const shown = useRef(view);
  useLayoutEffect(() => {
    const moved = shown.current !== view;
    shown.current = view;
    if (!phone) return;
    if (moved) window.scrollTo(0, places.current.get(view) ?? 0);
    const onScroll = (): void => {
      if (view !== null) places.current.set(view, window.scrollY);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [phone, view]);
}
