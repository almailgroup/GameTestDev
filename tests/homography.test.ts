import { describe, expect, it } from "vitest";
import { applyQuad, quadMatrix } from "../src/engine/phone/homography";

describe("pinning a box onto four points", () => {
  it("puts each corner exactly where asked, in perspective", () => {
    const q = [{ x: 100, y: 50 }, { x: 300, y: 80 }, { x: 280, y: 420 }, { x: 120, y: 380 }];
    const m = quadMatrix(393, 852, q)!;
    const corners = [[0, 0], [393, 0], [393, 852], [0, 852]] as const;
    corners.forEach(([x, y], i) => {
      const p = applyQuad(m, x, y);
      expect(p.x).toBeCloseTo(q[i]!.x, 6);
      expect(p.y).toBeCloseTo(q[i]!.y, 6);
    });
  });

  it("a plain rectangle is a plain scale and move", () => {
    const m = quadMatrix(200, 100, [{ x: 10, y: 20 }, { x: 410, y: 20 }, { x: 410, y: 220 }, { x: 10, y: 220 }])!;
    expect(m[0]).toBeCloseTo(2);
    expect(m[5]).toBeCloseTo(2);
    expect(m[12]).toBeCloseTo(10);
    expect(m[13]).toBeCloseTo(20);
    expect(m[3]).toBeCloseTo(0);
    expect(m[7]).toBeCloseTo(0);
  });
});
