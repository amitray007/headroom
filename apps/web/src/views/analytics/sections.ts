import { readStoredView } from "./stored-view.ts";

/**
 * The two sections of the Analytics page, in order, each with the span of time it reads. The page shows one at a
 * time; this list is light so the skeleton can draw the same selector before the charts load.
 */
export type Section = "dashboard" | "forecast";

/** Days the Forecast charts look ahead. */
export const nextDays = 10;

export const sections = [
  { value: "dashboard", label: "Dashboard", span: "Today and last 30 days" },
  { value: "forecast", label: "Forecast", span: `Next ${nextDays} days` },
] as const satisfies readonly {
  readonly value: Section;
  readonly label: string;
  readonly span: string;
}[];

export const sectionKeys: readonly Section[] = sections.map((entry) => entry.value);

/** The key `useStoredView` keeps the open section under. */
export const sectionStore = "section";

/** The section opened last on this device, for the skeleton. */
export function storedSection(): Section {
  return readStoredView(sectionStore, sectionKeys, "dashboard");
}
