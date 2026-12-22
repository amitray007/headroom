import { useSyncExternalStore } from "react";

/** The width the phone layout ends at; the same number as the `max-width: 720px` rules in the stylesheets. */
const phoneQuery = "(max-width: 720px)";

function subscribe(notify: () => void): () => void {
  const query = window.matchMedia(phoneQuery);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}

/** Whether the window has the phone layout right now, for code outside rendering. */
export const isPhone = (): boolean => window.matchMedia(phoneQuery).matches;

/** True while the window has the phone layout: a tab bar, sheets, and rows instead of tables. */
export function usePhone(): boolean {
  return useSyncExternalStore(subscribe, isPhone, () => false);
}
