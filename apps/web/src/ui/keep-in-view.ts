/** How far inside the row's edges an item must sit, so it clears the fade that marks more items past the edge. */
const clear = 32;

/** Scrolls a sideways row just far enough to show one of its items. The page itself never moves. */
export function keepInView(row: HTMLElement, item: HTMLElement): void {
  const start = item.offsetLeft - clear;
  const end = item.offsetLeft + item.offsetWidth + clear;
  if (start < row.scrollLeft) row.scrollLeft = start;
  else if (end > row.scrollLeft + row.clientWidth) row.scrollLeft = end - row.clientWidth;
}
