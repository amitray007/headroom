/** What a store outside React uses to read again while someone watches it. */

/** The slice of `document` a store watches: tests pass a fake, a server render passes none. */
export interface Visibility {
  readonly visibilityState: string;
  addEventListener(type: "visibilitychange", listener: () => void): void;
  removeEventListener(type: "visibilitychange", listener: () => void): void;
}

/** Runs `run` every `ms` until the returned stop is called. */
export type Every = (run: () => void, ms: number) => () => void;

export const everyInterval: Every = (run, ms) => {
  const id = setInterval(run, ms);
  return () => clearInterval(id);
};

export const pageVisibility = (): Visibility | null =>
  typeof document === "undefined" ? null : document;
