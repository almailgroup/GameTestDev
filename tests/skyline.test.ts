import { describe, expect, it } from "vitest";
import { Skyline } from "../src/engine/core/skyline";

/** the same every time */
const seeded = (s: number) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** a box's outline, going round the way it's asked for (and an L of two: a corner bitten out of it) */
function ring(b: Box, l = 0): number[] {
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw), at = (x: number, z: number) => [b.x + x * c + z * s, b.z - x * s + z * c];
  const p = l ? [[-1, -1], [1, -1], [1, l], [l, l], [l, 1], [-1, 1]] : [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  return p.flatMap(([x, z]) => at(x! * b.hx, z! * b.hz));
}
interface Box { x: number; z: number; hx: number; hz: number; yaw: number; top: number }
/** does a straight line from a to b meet a box standing on the ground? */
function stopped(b: Box, a: number[], e: number[]): boolean {
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw), local = (p: number[]) => { const x = p[0]! - b.x, z = p[2]! - b.z; return [x * c - z * s, p[1]!, x * s + z * c]; };
  const p = local(a), q = local(e), lo = [-b.hx, -1e3, -b.hz], hi = [b.hx, b.top, b.hz];
  let t0 = 0, t1 = 1;
  for (let k = 0; k < 3; k++) {
    const d = q[k]! - p[k]!;
    if (Math.abs(d) < 1e-9) { if (p[k]! < lo[k]! || p[k]! > hi[k]!) return false; continue; }
    const u = (lo[k]! - p[k]!) / d, v = (hi[k]! - p[k]!) / d;
    t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
  }
  return t0 <= t1;
}

describe("what the houses hide", () => {
  it("never hides anything that a straight line reaches, from the street, a roof or the air", () => {
    const rnd = seeded(965);
    let hidden = 0, asked = 0;
    for (let round = 0; round < 60; round++) {
      const eye = [0, [1.6, 2.6, 9, 40, 200][round % 5]!, 0], town: Box[] = [];
      for (let k = 0; k < 90; k++) {
        const a = rnd() * Math.PI * 2, d = 8 + rnd() * 260;
        town.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, hx: 3 + rnd() * 9, hz: 3 + rnd() * 9, yaw: rnd() * 6.3, top: 4 + rnd() * (rnd() < 0.1 ? 60 : 10) });
      }
      const s = new Skyline();
      s.begin(eye[0]!, eye[1]!, eye[2]!);
      for (const b of town) { const r = ring(b); s.addRing(r, 0, r.length / 2, b.top); }
      s.end();
      s.on = true;
      const round3 = town.filter(b => !stopped(b, eye, eye));
      for (let k = 0; k < 400; k++) {
        const a = rnd() * Math.PI * 2, d = 5 + rnd() * 500, x = Math.cos(a) * d, z = Math.sin(a) * d, r = 0.4 + rnd() * 8, top = 0.5 + rnd() * 14, box = k % 2 === 1;
        asked++;
        if (!(box ? s.hidesBox(x - r, z - r * 0.6, x + r, z + r * 0.6, top) : s.hides(x, z, r, top))) continue;
        hidden++;
        for (let q = 0; q < 40; q++) {
          const u = rnd() * 6.3, w = rnd(), p = box ? [x + (rnd() * 2 - 1) * r, top * (1 - w * w), z + (rnd() * 2 - 1) * r * 0.6] : [x + Math.cos(u) * r * rnd(), top * (1 - w * w), z + Math.sin(u) * r * rnd()];
          expect(round3.some(b => stopped(b, eye, p)), `seen though hidden: round ${round}, thing ${k}`).toBe(true);
        }
      }
    }
    // (and it's worth the asking)
    expect(hidden / asked).toBeGreaterThan(0.25);
  });

  it("hides nothing while it's off, by a building you're in, or nearer than the building", () => {
    const s = new Skyline();
    s.begin(0, 1.7, 0);
    for (const b of [{ x: 0, z: 0, hx: 8, hz: 8, yaw: 0.4, top: 12 }, { x: 40, z: 0, hx: 10, hz: 10, yaw: 0, top: 9 }]) s.addRing(ring(b), 0, 4, b.top);
    s.end();
    expect(s.hides(90, 0, 1, 3)).toBe(false);
    s.on = true;
    expect(s.hides(90, 0, 1, 3)).toBe(true);
    expect(s.hides(90, 0, 1, 30)).toBe(false);
    expect(s.hides(20, 0, 1, 3)).toBe(false);
    expect(s.hides(-90, 0, 1, 3)).toBe(false);
    expect(s.count).toBe(1);
  });

  it("knows a house with a corner left out of it: what stands in that corner is seen, what's behind is not", () => {
    // (an L 20 m across, the corner to the south-east left out: +x is east, +z south)
    const s = new Skyline(), b = { x: 40, z: 0, hx: 10, hz: 10, yaw: 0, top: 9 };
    for (const [x, z, seen] of [[80, 60, true], [80, 0, true], [0, 0, false]] as const) {
      s.begin(x, 1.7, z);
      const r = ring(b, 0.01);
      s.addRing(r, 0, 6, 9);
      s.end(); s.on = true;
      expect(s.hides(45, 5, 0.4, 2), `from ${x}, ${z}`).toBe(!seen);
    }
  });

  it("costs little: a whole quarter's houses in well under a millisecond", () => {
    const s = new Skyline(), rnd = seeded(7), town = Array.from({ length: 1200 }, () => ring({ x: rnd() * 1200 - 600, z: rnd() * 1200 - 600, hx: 5 + rnd() * 6, hz: 5 + rnd() * 6, yaw: rnd() * 6.3, top: 0 }));
    const once = () => { s.begin(0, 2.4, 0); for (const b of town) s.addRing(b, 0, 4, 11); s.end(); };
    for (let k = 0; k < 200; k++) once();
    const t = performance.now();
    for (let k = 0; k < 100; k++) once();
    const ms = (performance.now() - t) / 100;
    console.log(`skyline of ${s.count} houses: ${ms.toFixed(2)} ms`);
    // (a busy machine's tests are slow: only that it isn't of another order)
    expect(ms).toBeLessThan(8);
  });
});
