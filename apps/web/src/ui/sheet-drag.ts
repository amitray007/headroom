/** Milliseconds of travel a release adds: a flick lands where a scroll of the same speed would. */
const glide = 160;

/** How far a sheet follows the finger: exactly downward, and with growing resistance above its resting place. */
export function sheetOffset(moved: number, height: number): number {
  if (moved >= 0) return moved;
  return (moved * height * 0.55) / (height - moved * 0.55) / 4;
}

/** True when a release at `offset` pixels, moving at `speed` pixels per millisecond, should close the sheet. */
export function sheetCloses(offset: number, speed: number, height: number): boolean {
  // The direction of the flick decides: a sheet thrown back up stays open however far down it is.
  if (speed < -0.1) return false;
  return offset + speed * glide > height * 0.4;
}
