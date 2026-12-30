import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { boatMix, BOAT_ENGINES } from "../src/engine/audio/OwnBoat";
import { BoatModel, STEP, type Water } from "../src/engine/boat/BoatModel";
import { BOAT_KINDS, BOATS, type BoatKind } from "../src/engine/boat/boats";
import { BoatCams, type Ride } from "../src/playground/sea/BoatCams";
import { shadeAt } from "../src/playground/sea/Shade";
import { edgeOf, nearest } from "../src/playground/sea/Boats";

/** a swell of two trains, `h` m high in all, over a level bed `deep` m down (or a beach along +z) */
const sea = (h: number, deep = 8, bed?: (x: number, z: number) => number) => { const s = { t: 0 }; const w: Water = { surface: (x, z) => h * (0.32 * Math.sin(0.21 * z + 1.35 * s.t) + 0.18 * Math.sin(0.34 * x - 0.22 * z + 1.9 * s.t)), bed: bed ?? (() => -deep) }; return { s, w }; };
function run(kind: BoatKind, h: number, secs: number, helm: (t: number, m: BoatModel) => [number, number], each?: (m: BoatModel, t: number) => void, bed?: (x: number, z: number) => number): BoatModel { const { s, w } = sea(h, 8, bed), m = new BoatModel(BOATS[kind], w); m.put(0, 0, 0); m.running = true; for (let t = 0; t < secs; t += STEP) { [m.helm.throttle, m.helm.steer] = helm(t, m); m.update(STEP, () => { s.t += STEP; }); each?.(m, t); } return m; }

describe("a boat on the water", () => {
  for (const kind of BOAT_KINDS) {
    const s = BOATS[kind];
    it(`${kind}: lies level at its waterline when it's still, and stays there`, () => { const m = run(kind, 0, 12, () => [0, 0]), o = m.origin(new THREE.Vector3()); expect(Math.abs(o.y + (s.sits ?? 0))).toBeLessThan(0.08); expect(Math.abs(m.heel)).toBeLessThan(0.02); expect(Math.abs(m.pitch)).toBeLessThan(0.05); expect(Math.hypot(o.x, o.z)).toBeLessThan(0.3); });
    it(`${kind}: gets near its top speed, and no further; and stops of itself`, () => {
      let most = 0; const m = run(kind, 0, 60, t => [t < 40 ? 1 : 0, 0], q => { most = Math.max(most, q.speed); }); expect(most).toBeGreaterThan(s.top * 0.85); expect(most).toBeLessThan(s.top * 1.08); expect(m.speed).toBeLessThan(most * (kind === "dhow" ? 0.45 : 0.25));
    });
    it(`${kind}: turns the way it's steered, and more slowly the bigger it is`, () => { const l = run(kind, 0, 14, t => [0.6, t > 6 ? 1 : 0]), r = run(kind, 0, 14, t => [0.6, t > 6 ? -1 : 0]); expect(l.turning).toBeGreaterThan(0.05); expect(r.turning).toBeLessThan(-0.05); if (kind !== "dhow") expect(l.turning).toBeGreaterThan(0.2); });
    it(`${kind}: never leaps or tips over in a swell, however it's driven`, () => {
      let tip = 0, up = 0, jump = 0; const was = new THREE.Vector3(), now = new THREE.Vector3(); let first = true;
      run(kind, 1.1, 50, t => [t % 17 < 12 ? 1 : -0.4, Math.sin(t * 0.8) > 0.2 ? 1 : Math.sin(t * 0.8) < -0.5 ? -1 : 0], (m, t) => { if (t < 2) return; tip = Math.max(tip, Math.abs(m.heel)); m.origin(now); up = Math.max(up, Math.abs(m.vel.y)); if (!first) jump = Math.max(jump, now.distanceTo(was)); was.copy(now); first = false; });
      expect(tip).toBeLessThan(0.75); expect(up).toBeLessThan(6); expect(jump).toBeLessThan((s.top * 1.15 + 5) * STEP);
    });
    it(`${kind}: runs up on sand softly, and can be backed off`, () => {
      // (level to z 40, then up a beach)
      const bed = (_: number, z: number) => Math.min(0.8, -3 + Math.max(0, z - 40) * 0.06); let hard = 0, was = 0, stuck = 0;
      const m = run(kind, 0, 60, () => [0.35, 0], (q, t) => { if (t > 1) hard = Math.max(hard, Math.abs(q.speed - was) / STEP); was = q.speed; stuck = q.aground; }, bed); expect(stuck, "aground").toBeGreaterThan(0.04); expect(m.speed).toBeLessThan(0.6); expect(hard, "m/s² at the worst").toBeLessThan(11);
      const z = m.pos.z; const { w } = sea(0, 0, bed); const n = new BoatModel(s, w); n.from(m.origin(new THREE.Vector3()), m.rot); n.running = true; n.helm.throttle = -1; for (let t = 0; t < 25; t += STEP) n.update(STEP); expect(n.pos.z).toBeLessThan(z - 2);
    });
  }
  it("flat out at a beach, gentle or steep, it rides its bow up and stops with its stern at the water's edge, without a jolt; and comes off again astern", () => {
    for (const kind of BOAT_KINDS) for (const slope of [0.05, 0.2]) {
      const L = BOATS[kind].length, edge = 210, bed = (_: number, z: number) => Math.max(-4, Math.min(1.5, (z - edge) * slope)), o = new THREE.Vector3(); let hard = 0, was = 0, tip = 0;
      const m = run(kind, 0, 60, () => [1, 0], (q, t) => { if (t > 1) { hard = Math.max(hard, (was - q.speed) / STEP); tip = Math.max(tip, Math.abs(q.pitch), Math.abs(q.heel)); } was = q.speed; }, bed), at = `${kind}, 1 in ${1 / slope}`; m.origin(o);
      expect(m.speed, at).toBeLessThan(0.3); expect(o.z + L / 2 - edge, `${at}: bow past the edge`).toBeLessThan(L * 1.2); expect(o.z - L / 2 - edge, `${at}: stern`).toBeLessThan(0.5); expect(o.z + L / 2 - edge, `${at}: it does get there`).toBeGreaterThan(-1.5); expect(hard, `${at}, m/s²`).toBeLessThan(15); expect(tip, at).toBeLessThan(0.35);
      const { w } = sea(0, 0, bed), n = new BoatModel(BOATS[kind], w), z = o.z; n.from(o, m.rot); n.running = true; n.helm.throttle = -1; for (let t = 0; t < 22; t += STEP) n.update(STEP); expect(n.pos.z, `${at}, off`).toBeLessThan(z - 6);
    }
  });
  it("along a beach, or turned away in time, nothing slows it", () => {
    const bed = (x: number) => Math.max(-4, (x - 14) * 0.1), a = run("speedboat", 0, 25, () => [1, 0]), b = run("speedboat", 0, 25, () => [1, 0], undefined, bed); expect(b.speed).toBeGreaterThan(a.speed * 0.93);
  });
  it("its shade lies dark against it afloat, faint when it leaps", () => { expect(shadeAt(-0.1)).toBe(1); expect(shadeAt(0.35)).toBeCloseTo(0.5); expect(shadeAt(1.5)).toBeLessThan(0.06); });
  it("the planing hulls come up on the water at speed; the dhow never does", () => { for (const k of BOAT_KINDS) { const m = run(k, 0, 25, () => [1, 0]); if (k === "dhow") expect(m.planing).toBe(0); else expect(m.planing, k).toBeGreaterThan(0.7); } });
  it("each handles in a way of its own: the jet ski's quickest off and round, the dhow's slowest", () => { const go = (k: BoatKind) => run(k, 0, 3, () => [1, 0]).speed; expect(go("jetski")).toBeGreaterThan(go("speedboat")); expect(go("speedboat")).toBeGreaterThan(go("skiff")); expect(go("skiff")).toBeGreaterThan(go("dhow")); });
  it("a fast boat put hard over slides out and leans into it", () => { let slide = 0, lean = 0; run("speedboat", 0, 20, t => [1, t > 14 ? 1 : 0], (m, t) => { if (t > 14.5) { slide = Math.max(slide, Math.abs(m.aside)); lean = Math.abs(m.heel) > Math.abs(lean) ? m.heel : lean; } }); expect(slide).toBeGreaterThan(0.6); expect(Math.abs(lean)).toBeGreaterThan(0.12); });
  it("a deck over the water is found by its edge", () => { expect(edgeOf(2, u => u > 1.3)).toBeCloseTo(1.3, 1); expect(edgeOf(2, () => false)).toBeNull(); expect(edgeOf(2, () => true)).toBe(0); });
  it("something solid turns it aside without a jolt back", () => {
    const { w } = sea(0), m = new BoatModel(BOATS.speedboat, w); m.put(0, 0, 0); m.running = true; let back = 0; for (let t = 0; t < 14; t += STEP) { m.helm.throttle = 0.25; m.update(STEP, () => { m.fends.length = 0; const o = m.origin(new THREE.Vector3()), nose = o.z + 3.6; if (nose > 30) m.fends.push({ x: o.x, y: 0.4, z: 30, nx: 0, nz: -1, deep: nose - 30 }); }); if (t > 3) back = Math.min(back, m.vel.z); } const o = m.origin(new THREE.Vector3()); expect(o.z + 3.6).toBeLessThan(30.6); expect(back).toBeGreaterThan(-1.6);
  });
  it("flat out at a wall it comes in gently: no more than a hard brake's worth of slowing, and it never goes through", () => {
    for (const kind of BOAT_KINDS) { const { w } = sea(0), m = new BoatModel(BOATS[kind], w), half = BOATS[kind].length / 2, end = 400; m.put(0, 0, 0); m.running = true; m.helm.throttle = 1; let hard = 0, far = 0; const was = new THREE.Vector3(), o = new THREE.Vector3(); for (let t = 0; t < (kind === "dhow" ? 120 : 45); t += STEP) { was.copy(m.vel); m.update(STEP, () => { m.fends.length = 0; const nose = m.origin(o).z + half, gap = end - nose; if (gap < Math.max(0, m.ahead) * 0.95) m.fends.push({ x: o.x, y: 0.4, z: Math.min(end, nose), nx: 0, nz: -1, deep: Math.max(0, -gap), gap: Math.max(0, gap) }); }); if (t > 2) hard = Math.max(hard, Math.hypot(m.vel.x - was.x, m.vel.z - was.z) / STEP); far = Math.max(far, m.origin(o).z + half); } expect(far, kind).toBeLessThan(end + 0.6); expect(far, kind).toBeGreaterThan(end - 3); expect(hard, kind).toBeLessThan(32); }
  });
  it("steered off a pier it lies along, it slides along it and away: never held there", () => {
    for (const kind of BOAT_KINDS) { const { w } = sea(0), sp = BOATS[kind], m = new BoatModel(sp, w), wall = sp.beam / 2 + 0.24, q = new THREE.Vector3(); m.put(0, 0, 0); m.running = true; m.helm.throttle = 0.7; let t = 0, clear = 0;
      // (the pier's to port, +x; its side felt along the hull as the game does)
      for (; t < 30 && !clear; t += STEP) { m.helm.steer = -1; m.update(STEP, () => { m.fends.length = 0; const o = m.origin(new THREE.Vector3()); for (let i = 0; i <= 8; i++) { q.set(sp.beam / 2, 0, (i / 8 - 0.5) * sp.length * 0.92).applyQuaternion(m.rot).add(o); if (q.x > wall) m.fends.push({ x: wall, y: 0.4, z: q.z, nx: -1, nz: 0, deep: Math.min(0.5, q.x - wall) * 0.5 }); } }); const o = m.origin(new THREE.Vector3()); if (o.x < wall - sp.length / 2 - 0.5) clear = t; }
      expect(clear, kind).toBeGreaterThan(0); expect(clear, kind).toBeLessThan(kind === "dhow" ? 16 : 9); }
  });
  it("two level lines' nearest points", () => { const n = nearest({ ax: 0, az: 0, bx: 0, bz: 10 }, { ax: 3, az: 5, bx: 9, bz: 5 }); expect(n.d).toBeCloseTo(3, 5); expect(nearest({ ax: 0, az: 0, bx: 0, bz: 10 }, { ax: 4, az: 12, bx: 4, bz: 20 }).d).toBeCloseTo(Math.hypot(4, 2), 5); });
});

describe("a boat's cameras", () => {
  it("never jump under way, turning or landing off a wave, in any of the views", () => {
    for (const view of ["chase", "helm", "bow"] as const) {
      const cams = new BoatCams({ cast: () => null, floor: () => -3 }), r: Ride = { at: new THREE.Vector3(), rot: new THREE.Quaternion(), yaw: 0, speed: 0, turning: 0, push: 0, head: new THREE.Vector3(), person: null }; cams.place(r); cams.set(view); let turn = 0, step = 0, n = 0; const q = new THREE.Quaternion(), p = new THREE.Vector3();
      run("speedboat", 0.5, 30, t => [1, Math.sin(t * 0.7) > 0.4 ? 1 : Math.sin(t * 0.7) < -0.4 ? -1 : 0], (m, t) => {
        m.origin(r.at); r.rot.copy(m.rot); r.yaw = m.yaw; r.speed = m.ahead; r.turning = m.turning; r.head.set(-0.5, 1.7, -0.3).applyQuaternion(m.rot).add(r.at); if (m.slam > 1.7) cams.hit(m.slam); m.slam = m.knock = 0;
        cams.update(STEP, r, { back: 9.4, over: 1.75, down: 0.2, bow: [0, 1.55, 2.5] }); if (t > 3 && n++ > 5) { turn = Math.max(turn, q.angleTo(cams.quat)); step = Math.max(step, p.distanceTo(cams.pos)); } q.copy(cams.quat); p.copy(cams.pos);
      });
      expect(turn / STEP, `${view}: rad/s`).toBeLessThan(2.6); expect(step / STEP, `${view}: m/s`).toBeLessThan(34);
    }
  });
});

describe("a boat's sound", () => {
  for (const kind of ["speedboat", "skiff", "jetski"] as const) it(`${kind}: its bow goes up and down with the water, no more than it slopes; and run up a beach, its keel lies on the sand`, () => {
    const s = BOATS[kind], { s: clock, w } = sea(1.1); let most = 0, slope = 0, sum = 0, n = 0; const m = new BoatModel(s, w); m.put(0, 0, 0); m.running = true;
    for (let t = 0; t < 60; t += 1 / 60) { m.helm.throttle = (3 - m.ahead) * 0.3; m.update(1 / 60, () => { clock.t += STEP; }); if (t < 15) continue; const y = m.yaw, q = s.length * 0.36, by = Math.atan((w.surface(m.pos.x + Math.sin(y) * q, m.pos.z + Math.cos(y) * q) - w.surface(m.pos.x - Math.sin(y) * q, m.pos.z - Math.cos(y) * q)) / (2 * q)); slope = Math.max(slope, Math.abs(by)); most = Math.max(most, Math.abs(m.pitch)); sum += m.pitch - by; n++; }
    expect(most).toBeLessThan(slope + 0.05); expect(Math.abs(sum / n)).toBeLessThan(0.03);
    const a = run(kind, 0, 45, t => [t < 14 ? 1 : 0, 0], undefined, (_, z) => (z - 40) * 0.07), along = a.columns.filter(c => c.x === 0).map(c => new THREE.Vector3(0, c.floor - a.up, c.z - a.along).applyQuaternion(a.rot).add(a.pos).y - c.bed);
    // (four of the five places along it: the fifth's its forefoot, which curves up out of it)
    for (const y of along.slice(0, 4)) { expect(y).toBeLessThan(0.02); expect(y).toBeGreaterThan(-0.24); }
  });
  it("each has an engine of its own, louder asked for more and fainter from afar", () => {
    expect(new Set(BOAT_KINDS.map(k => BOAT_ENGINES[k].note)).size).toBe(4); const h = { kind: "speedboat" as BoatKind, far: 5, side: 0, running: true, revs: 0.2, load: 0, wet: 1, speed: 2, top: 23, planing: 0, turning: 0 }, m = () => boatMix(h, { engine: 0, pipe: 0, rush: 0, slosh: 0, hull: 0, wind: 0 });
    const idle = m(); h.revs = 1; h.load = 1; h.speed = 22; const flat = m(); expect(flat.engine).toBeGreaterThan(idle.engine); expect(flat.rush).toBeGreaterThan(idle.rush); expect(flat.slosh).toBeLessThan(idle.slosh); h.far = 80; expect(m().engine).toBeLessThan(flat.engine * 0.3); h.running = false; expect(m().engine).toBe(0);
  });
});
