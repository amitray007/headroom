import { expect, test } from "bun:test";

import { createOutsidePress } from "./outside-press.ts";

const dialog = new EventTarget();
const field = new EventTarget();

test.each([
  ["on the backdrop only", dialog, dialog, true],
  ["from a field out to the backdrop", field, dialog, false],
  ["from the backdrop into a field", dialog, field, false],
  ["inside only", field, field, false],
])("a press %s", (_name, from, to, closes) => {
  const press = createOutsidePress(dialog);
  press.down(from);
  press.up(to);
  expect(press.outside()).toBe(closes);
});

test("each press is judged on its own", () => {
  const press = createOutsidePress(dialog);
  press.down(dialog);
  press.up(dialog);
  press.down(field);
  press.up(dialog);
  expect(press.outside()).toBe(false);
});
