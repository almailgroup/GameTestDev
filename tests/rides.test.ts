import { describe, expect, it } from "vitest";
import { over, rideOf } from "../src/playground/fly/types";
import { solidOf, TYPES, TYPE_IDS } from "../src/world/real/airfield/fleet";

/* Each kind of plane as the player flies it: its door, eyes, cameras, edges, where they belong on that one. */
describe("the planes the player can fly", () => {
  for (const id of TYPE_IDS) it(`${id}: all its places are on it`, () => {
    const r = rideOf(id), t = TYPES[id], [length, span] = t.size;
    expect(r.spec.span).toBeCloseTo(span, 0); expect(r.spec.usual).toBeGreaterThan(t.empty); expect(r.spec.usual).toBeLessThan(t.takeoff);
    // the pilots' eyes in the nose, the door beside the body and clear of it, the window behind the wing's front
    expect(r.eye[2]).toBeLessThan(t.nose); expect(r.eye[2]).toBeGreaterThan(t.nose - 5); expect(r.eye[1]).toBeGreaterThan(t.body[1]); expect(r.eye[1]).toBeLessThan(t.body[2]);
    expect(r.door.left).toBeGreaterThan(t.body[0] / 2 + 3); expect(Math.abs(r.door.ahead - t.doors[0]![2])).toBeLessThan(1); expect(Math.abs(r.window[0])).toBeLessThan(t.body[0] / 2);
    expect(r.middle[2]).toBeCloseTo(t.nose - length / 2, -0.5); expect(r.big).toBeGreaterThan(0.6); expect(r.big).toBeLessThan(1.6); expect(r.deck!.engines).toBe(t.engines.length);
    // what another keeps clear of is where it's solid, and nowhere else
    const s = r.shape; expect(over(s, 0, 0)).toBe(true); expect(over(s, s.tip[0] - 1, s.tip[2])).toBe(true); expect(over(s, -s.tip[0] + 1, s.tip[2])).toBe(true); expect(over(s, 0, t.nose + 3)).toBe(false); expect(over(s, s.tip[0], t.nose - 4)).toBe(false); expect(over(s, s.tip[0] * 0.8, t.nose - length + 6)).toBe(false);
    const [x, , z] = solidOf(id)[1]!; expect(over(s, x, z)).toBe(true);
    expect(r.trails.engines.length).toBe(t.engines.length); for (const e of r.trails.engines) expect(e[2]).toBeLessThan(t.nose - 10); expect(r.trails.tips[0]).toBeCloseTo(t.wing.tip[0], 5);
  });
});
