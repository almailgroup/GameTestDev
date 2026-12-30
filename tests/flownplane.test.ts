import { readFileSync } from "node:fs";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { Bend, wingSet } from "../src/playground/fly/Flown";
import { trailStrength } from "../src/playground/fly/Vapour";
import { bent, DC10_WING, lineAt, STATIONS, steep, work } from "../src/playground/fly/Wing";
import { decodeFine, decodePlane } from "../src/world/real/airfield/planeModel";

/* The plane the player flies, from outside: its wing cut into the parts that move, and how they do. */

const read = (name: string): ArrayBuffer => { const f = readFileSync(`public/assets/planes/${name}.bin`); return f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as ArrayBuffer; };
const model = decodePlane(read("dc10")), lods = [decodeFine(read("dc10-fine")), model.mid], plan = DC10_WING, mid = plan.middle;
const area = (g: THREE.BufferGeometry, take: (i: number) => boolean): number => {
  const P = g.getAttribute("position"), I = g.getIndex()!, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(); let sum = 0;
  for (let t = 0; t < I.count; t += 3) if (take(t)) { a.fromBufferAttribute(P, I.getX(t)); b.fromBufferAttribute(P, I.getX(t + 1)).sub(a); c.fromBufferAttribute(P, I.getX(t + 2)).sub(a); sum += b.cross(c).length() / 2; }
  return sum;
};

describe("the wing at work", () => {
  for (const level of [0, 1]) it(`is all of the airport's model, level ${level}, cut and closed, nothing lost and nothing torn`, () => {
    const g = lods[level]!.full, w = work(g, model.bones, plan, level > 0), P = w.geometry.getAttribute("position"), I = w.geometry.getIndex()!, S = w.geometry.getAttribute("skinIndex"), W = w.geometry.getAttribute("skinWeight"), C = w.geometry.getAttribute("color");
    for (const n of ["position", "normal", "uv"]) expect((w.geometry.getAttribute(n).array as Float32Array).every(Number.isFinite)).toBe(true);
    // its own skin has the size it had: what's new (undersides, wells, ends) is only the plain part's
    const painted = (q: THREE.BufferGeometry) => { const r = q.groups[0]!; return area(q, t => t >= r.start && t < r.start + r.count); }; expect(painted(w.geometry) / painted(g)).toBeCloseTo(1, 3);
    expect(I.count).toBeGreaterThan(g.getIndex()!.count); expect(I.count / 3).toBeLessThan(level ? 18000 : 70000); expect(w.ties.length).toBeLessThan(255);
    // each corner tied to one part, at two stations next to each other, all of its weight given out
    for (let i = 0; i < P.count; i++) { const a = w.ties[S.getX(i)]!, b = w.ties[S.getY(i)]!, k = Math.round(W.getY(i) * 255); expect(Math.round(W.getX(i) * 255) + k).toBe(255); if (k) { if (b.part !== a.part || b.side !== a.side || b.station !== a.station + 1) throw new Error(`corner ${i} is torn`); } }
    // each triangle's all of one part, and the gear's come last
    for (let t = 0; t < I.count; t += 3) { const q = [0, 1, 2].map(k => w.ties[S.getX(I.getX(t + k))]!.part); expect(q[0] === q[1] && q[1] === q[2]).toBe(true); }
    w.ranges.forEach(([from, all, bare]) => { for (let t = from; t < from + all; t += 3) expect(model.bones[w.ties[S.getX(I.getX(t))]!.part]?.name === "gear").toBe(t >= from + bare); });
    // every panel is there on both wings, the same size
    const n = model.bones.length, sizes = w.hinges.map((_, k) => area(w.geometry, t => w.ties[S.getX(I.getX(t))]!.part === n + k)), half = plan.panels.length;
    for (let k = 0; k < half; k++) { expect(sizes[k]).toBeGreaterThan(1.2); expect(sizes[k]! / sizes[k + half]!).toBeGreaterThan(0.9); expect(sizes[k]! / sizes[k + half]!).toBeLessThan(1.1); }
    // all four legs known by their wheels
    expect(new Set([...w.legs].filter(l => l >= 0))).toEqual(new Set([0, 1, 2, 3])); expect(C.itemSize).toBe(4);
  }, 30000);

  it("hinges where the panels meet the wing, level across it", () => {
    const w = work(lods[1]!.full, model.bones, plan, true);
    for (const h of w.hinges) {
      const u0 = (h.at.x - mid) * h.side; expect(u0).toBeCloseTo(h.panel.u0, 2); expect(h.axis.x * h.side).toBeGreaterThan(0.7); expect(Math.abs(h.axis.y)).toBeLessThan(0.2);
      expect(h.at.y).toBeGreaterThan(lineAt(plan.under, u0) - 0.1); expect(h.at.y).toBeLessThan(lineAt(plan.under, u0) + 1.3);
    }
  });

  it("bends like something held at one end: level at the root, all of it at the tip, ever steeper outward", () => {
    expect([bent(0), steep(0)]).toEqual([0, 0]); expect(bent(1)).toBeCloseTo(1); for (let i = 1; i < STATIONS; i++) { const e = i / (STATIONS - 1), was = (i - 1) / (STATIONS - 1); expect(bent(e)).toBeGreaterThan(bent(was)); expect(steep(e)).toBeGreaterThan(steep(was)); expect((bent(e + 1e-4) - bent(e - 1e-4)) / 2e-4).toBeCloseTo(steep(e), 2); }
  });
  it("springs: up when it takes the weight, down and back at a hard landing, quiet within seconds, the same at any frame rate", () => {
    const go = (b: Bend, s: number, lift: number, g: number, hz = 60) => { let lo = 9, hi = -9; for (let i = 0; i < s * hz; i++) { const y = b.step(1 / hz, lift, g, 1.5); lo = Math.min(lo, y); hi = Math.max(hi, y); } return [lo, hi]; };
    const b = new Bend(); go(b, 6, 1, 1); expect(b.at).toBeCloseTo(1.5, 1); expect(go(b, 2, 1, 1)[1]! - go(b, 2, 1, 1)[0]!).toBeLessThan(0.02); const pull = go(b, 5, 2, 2); expect(b.at).toBeGreaterThan(2); expect(pull[1]).toBeLessThan(3.95);
    const d = new Bend(); d.still(1, 1.5); go(d, 0.15, 0.6, 1.8); const [low] = go(d, 2, 0.1, 1); expect(low).toBeLessThan(0); go(d, 5, 0, 1); expect(Math.abs(d.at)).toBeLessThan(0.02);
    const slow = new Bend(), fast = new Bend(); go(slow, 0.5, 1, 1, 30); go(fast, 0.5, 1, 1, 120); expect(slow.at).toBeCloseTo(fast.at, 1);
  });

  it("answers the controls as a real one does", () => {
    const rest = wingSet(0, 0, 0, true); expect([rest.slats, rest.aileron, rest.inner, ...rest.spoiler].every(v => Math.abs(v) < 1e-9)).toBe(true);
    // rolling right: the right wing's spoilers rise and the left's don't; the outer aileron works only with the slats out
    const fast = wingSet(1, 0, 0, true), slow = wingSet(1, 0.4, 0, true); expect(fast.spoiler[0]).toBe(0); expect(fast.spoiler[1]).toBeGreaterThan(20); expect(fast.aileron).toBe(0); expect(fast.inner).toBeGreaterThan(10); expect(slow.aileron).toBeGreaterThan(15); expect(slow.slats).toBe(1);
    // (spoilers out, both sides; further standing than flying; never past their stops)
    const air = wingSet(0, 0, 1, true), ground = wingSet(0, 1, 1, false); expect(air.spoiler[0]).toBe(air.spoiler[1]); expect(ground.spoiler[0]).toBeGreaterThan(air.spoiler[0]); expect(Math.max(...wingSet(-1, 1, 1, false).spoiler)).toBeLessThanOrEqual(60);
  });

  it("trails mist only where there's reason to: off the flaps slow and low in damp air, off the engines high up", () => {
    expect(trailStrength(300, 0.5, 1, 75, 1, 0.9).flaps).toBeGreaterThan(0.5); expect(trailStrength(300, 0.5, 1, 75, 1, 0.1).flaps).toBe(0); expect(trailStrength(300, 0.5, 1, 75, 0, 0.9).flaps).toBe(0); expect(trailStrength(300, 0.5, 1, 20, 1, 0.9).flaps).toBe(0);
    expect(trailStrength(10000, 0.7, 1, 240, 0, 0).engines).toBeGreaterThan(0.9); expect(trailStrength(3000, 0.7, 1, 240, 0, 0).engines).toBe(0);
  });
});
