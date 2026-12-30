import { expect, test } from "vitest";
import { around } from "../src/world/env/Clouds";

test("sky just come into view is taken from pixels drawn this frame, evenly round it, and enough of them to smooth the grain", () => {
  for (const drawn of [true, false]) {
    const t = around(drawn);
    expect(t.reduce((a, q) => a + q.w, 0)).toBeCloseTo(1); expect(t.reduce((a, q) => a + q.w * q.dx, 0)).toBeCloseTo(0); expect(t.reduce((a, q) => a + q.w * q.dy, 0)).toBeCloseTo(0);
    for (const q of t) expect(Math.abs(q.dx + q.dy) % 2).toBe(drawn ? 0 : 1);
    // grain of 1 comes out as this much; and the two kinds alike, or the draughtboard would show
    expect(Math.sqrt(t.reduce((a, q) => a + q.w * q.w, 0))).toBeLessThan(0.36);
  }
});
