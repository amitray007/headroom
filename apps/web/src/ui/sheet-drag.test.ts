import { describe, expect, test } from "bun:test";

import { sheetCloses, sheetOffset } from "./sheet-drag.ts";

describe("a bottom sheet under the finger", () => {
  test("follows a downward drag exactly and resists an upward one", () => {
    expect(sheetOffset(120, 600)).toBe(120);
    expect(sheetOffset(-100, 600)).toBeLessThan(0);
    expect(sheetOffset(-100, 600)).toBeGreaterThan(-20);
  });

  test("closes on a long drag or a quick flick down", () => {
    expect(sheetCloses(300, 0, 600)).toBe(true);
    expect(sheetCloses(40, 1.6, 600)).toBe(true);
  });

  test("stays open after a short drag or a flick back up", () => {
    expect(sheetCloses(60, 0.1, 600)).toBe(false);
    expect(sheetCloses(400, -0.8, 600)).toBe(false);
  });
});
