import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { tyreLevels } from "../src/engine/audio/TyreSound";
import { driveSpec } from "../src/engine/vehicle/specs";
import type { Ground } from "../src/engine/vehicle/tyres";
import { Vehicle } from "../src/engine/vehicle/Vehicle";
import { markOf, SLIDE_SHOWS, TyreFx } from "../src/playground/drive/TyreFx";
import { GroundShade } from "../src/world/traffic/groundShade";
import { Traffic } from "../src/world/traffic/Traffic";
import { TyreDust } from "../src/world/traffic/tyreDust";
import { newTrail, RUBBER, TRACK, TyreMarks } from "../src/world/traffic/tyreMarks";
import { shownTurn, spokeBlur } from "../src/world/traffic/tyreSquash";
import { cruise, HOLD, plain, run, STEP } from "./helpers/roadtest";
import { useModelCars } from "./helpers/modelCars";

/**
 * What's seen and heard of the tyres: only what the physics says they're doing. Rolling on dry tarmac
 * leaves nothing; sliding leaves rubber and smoke; soft ground takes tracks and gives dust; all of it
 * within fixed numbers.
 */

beforeAll(async () => { await useModelCars(); });

/** drive a car for `s` seconds, its tyres' marks and dust drawn as the game does */
async function drive(id: string, ground: Ground, wet: number, script: (car: Vehicle, w: Awaited<ReturnType<typeof plain>>, step: () => void) => void, mobile = false): Promise<{ fx: TyreFx; heard: number }> {
  const w = await plain(), car = new Vehicle(w, driveSpec(id), { x: 0, y: 0.05, z: 0 }, 0), fx = new TyreFx(new THREE.Scene(), mobile);
  car.ground = () => ground;
  car.wet = fx.wet = wet;
  let heard = 0;
  script(car, w, () => { fx.begin(STEP); fx.car(car, STEP, true); fx.end(); heard = Math.max(heard, fx.heard.slide); });
  car.dispose(); w.dispose();
  return { fx, heard };
}

describe("marks on the road", () => {
  it("rubber only from a tread really sliding on dry tarmac, darker the faster it slides", () => {
    expect(markOf("tarmac", 0, 0, 20, 1, 0).dark).toBe(0);
    expect(markOf("tarmac", SLIDE_SHOWS * 0.99, 0.9, 20, 1, 0).dark).toBe(0);
    const a = markOf("tarmac", 2, 0, 20, 1, 0), b = markOf("tarmac", 6, 0, 20, 1, 0);
    expect(a.kind).toBe(RUBBER);
    expect(a.dark).toBeGreaterThan(0.2);
    expect(b.dark).toBeGreaterThan(a.dark);
    // ABS at its hardest leaves a faint one; soaked, none stick
    expect(markOf("tarmac", 0, 1, 20, 1, 0).dark).toBeGreaterThan(0.1);
    expect(markOf("tarmac", 0, 1, 20, 1, 0).dark).toBeLessThan(a.dark);
    expect(markOf("tarmac", 6, 1, 20, 1, 1).dark).toBe(0);
  });

  it("tracks in soft ground whenever a wheel rolls over it, deepest in sand", () => {
    const at = (g: Ground) => markOf(g, 0, 0, 5, 1, 0);
    for (const g of ["sand", "dirt", "gravel", "sabkha"] as const) { expect(at(g).kind).toBe(TRACK); expect(at(g).dark).toBeGreaterThan(0.1); expect(at("sand").dark).toBeGreaterThanOrEqual(at(g).dark); }
    expect(markOf("sand", 0, 0, 0, 1, 0).dark).toBe(0);
  });

  it("driven normally, nothing: off the line, round a bend, to a stop, no marks, no smoke, no squeal", async () => {
    for (const id of ["rav4", "lc300", "charger-hellcat"]) {
      const { fx, heard } = await drive(id, "tarmac", 0, (car, w, step) => {
        run(w, car, 1, () => HOLD, step);
        run(w, car, 6, () => ({ throttle: Math.min(0.3, cruise(car, 12).throttle), brake: 0, steer: 0, handbrake: false }), step);
        run(w, car, 5, () => cruise(car, 11), step, () => 0.12);
        run(w, car, 6, () => ({ throttle: 0, brake: 0.35, steer: 0, handbrake: false }), () => { step(); return car.forwardSpeed < 0.5; });
      });
      expect(fx.marks.laid, id).toBe(0);
      expect(fx.dust.thrown + fx.smoke.thrown, id).toBe(0);
      // (at most a scrub too slight to see or hear)
      expect(heard, id).toBeLessThan(SLIDE_SHOWS);
    }
  }, 60_000);

  it("the Hellcat's launch lights them: two black lines and smoke, and it squeals; in the wet, spray instead", async () => {
    const go = (car: Vehicle, w: Awaited<ReturnType<typeof plain>>, step: () => void) => { run(w, car, 1, () => HOLD, step); run(w, car, 4, () => ({ throttle: 1, brake: 0, steer: 0, handbrake: false }), step); };
    const dry = await drive("charger-hellcat", "tarmac", 0, go), wet = await drive("charger-hellcat", "tarmac", 1, go);
    expect(dry.fx.marks.laid).toBeGreaterThan(40);
    expect(dry.fx.smoke.thrown).toBeGreaterThan(10);
    expect(dry.heard).toBeGreaterThan(3);
    expect(wet.fx.marks.laid).toBe(0);
    expect(wet.fx.dust.thrown).toBeGreaterThan(5);
  }, 60_000);

  it("in sand: four tracks and dust, more of it from more speed", async () => {
    const at = (v: number) => drive("raptor", "sand", 0, (car, w, step) => { run(w, car, 1, () => HOLD, step); run(w, car, 8, () => cruise(car, v), step); });
    const slow = await at(5), fast = await at(16);
    expect(slow.fx.marks.laid).toBeGreaterThan(300);
    expect(fast.fx.dust.thrown).toBeGreaterThan(slow.fx.dust.thrown * 1.5);
    expect(fast.fx.heard.loose).toBe(1);
  }, 60_000);

  it("the tracks lie on the ground over rises and dips, under the middle of each wheel, with no jogs in them", async () => {
    const w = await plain(), t: number[] = [], S = 2, h = (x: number, z: number) => 1.5 + 0.35 * Math.sin(z / 5) * Math.sin(x / 6), q = (x: number, z: number) => [x, h(x, z), z];
    for (let x = 460; x < 540; x += S) for (let z = -20; z < 140; z += S) { const a = q(x, z), b = q(x + S, z), c = q(x + S, z + S), d = q(x, z + S); t.push(...a, ...c, ...b, ...a, ...d, ...c); }
    w.addMesh(t, { friction: 0.8 });
    const at = (x: number, z: number) => { const i = Math.floor(x / S) * S, j = Math.floor(z / S) * S, u = (x - i) / S, v = (z - j) / S, a = h(i, j), b = h(i + S, j), c = h(i + S, j + S), d = h(i, j + S); return u > v ? a + (b - a) * u + (c - b) * v : a + (d - a) * v + (c - d) * u; };
    const car = new Vehicle(w, driveSpec("raptor"), { x: 500, y: 2, z: 0 }, 0), fx = new TyreFx(new THREE.Scene(), false);
    car.ground = () => "sand";
    run(w, car, 1, () => HOLD);
    run(w, car, 5, () => ({ throttle: 0.8, brake: 0, steer: 0, handbrake: false }), () => { fx.begin(STEP); fx.car(car, STEP, true); fx.end(); });
    const P = fx.marks.mesh.geometry.getAttribute("position").array, n = fx.marks.count;
    expect(n).toBeGreaterThan(400);
    let out = 0;
    for (let i = 0; i < n * 4; i++) { const up = P[i * 3 + 1]! - at(P[i * 3]!, P[i * 3 + 2]!); expect(up).toBeGreaterThan(-0.004); if (up > 0.03) out++; }
    // (over a crease of the ground a length spans it by a little)
    expect(out / (n * 4)).toBeLessThan(0.02);
    for (let i = 0; i < n; i++) { const a = i * 12; expect(Math.abs((P[a + 6]! + P[a + 9]!) / 2 - (P[a]! + P[a + 3]!) / 2)).toBeLessThan(0.03); }
    car.dispose(); w.dispose();
  }, 60_000);

  it("never more than there's room for: the oldest length goes, the drawn count stays, a phone has fewer", () => {
    const scene = new THREE.Scene(), m = new TyreMarks(scene, 50), t = newTrail();
    for (let i = 0; i < 400; i++) { m.lay(t, RUBBER, 0, 0, i * 0.2, 1, 0, 0, 1, 0, 0.1, 0.8, i * 0.01); m.update(i * 0.01); }
    expect(m.laid).toBeGreaterThan(350);
    expect(m.count).toBe(50);
    expect(m.mesh.geometry.drawRange.count).toBe(300);
    // the ones left are the last laid, each joined to the one before
    const p = m.mesh.geometry.getAttribute("position").array;
    let far = 0, near = Infinity;
    for (let i = 0; i < 50 * 4; i++) { far = Math.max(far, p[i * 3 + 2]!); near = Math.min(near, p[i * 3 + 2]!); }
    expect(far - near).toBeLessThan(50 * 0.2 + 0.3);
    // put somewhere else, it doesn't draw a line there
    const n = m.laid;
    m.lay(t, RUBBER, 60, 0, 0, 1, 0, 0, 1, 0, 0.1, 0.8, 9);
    expect(m.laid).toBe(n);
    const d = new TyreDust(scene, 20);
    for (let i = 0; i < 100; i++) d.puff(0, 0, 0, 0, 0, 1, 0, 0xffffff, 0.3, 1, i * 0.01);
    d.update(1);
    expect(d.mesh.count).toBe(20);
    const desk = new TyreFx(scene, false), phone = new TyreFx(scene, true);
    expect(phone.marks.max).toBeLessThan(desk.marks.max / 2);
    expect(phone.dust.max).toBeLessThan(desk.dust.max / 2);
    expect(phone.smoke.max).toBeLessThan(desk.smoke.max / 2);
    // one mesh each (marks, dust, smoke), however many there are
    expect(scene.children).toHaveLength(8);
  });
});

describe("in the air", () => {
  /** one of the traffic going by for `secs` at `v` m/s: how many puffs */
  const by = (ground: Ground, v: number, o: { wet?: number; mobile?: boolean; secs?: number; cars?: number } = {}) => {
    const fx = new TyreFx(new THREE.Scene(), !!o.mobile);
    fx.wet = o.wet ?? 0;
    let full = 0;
    for (let i = 0; i < (o.secs ?? 3) * 20; i++) { fx.begin(0.05); for (let k = 0; k < (o.cars ?? 1); k++) fx.passing(ground, k * 4, 0, v * i * 0.05, 0, 1, 1.4, 0.8, v, 0.05); fx.end(); full = Math.max(full, fx.dust.full); }
    return { n: fx.dust.thrown, full };
  };
  it("the traffic raises dust off the road, more of it faster; none on the road, none in the wet", () => {
    expect(by("tarmac", 25).n).toBe(0);
    expect(by("sand", 1).n).toBe(0);
    expect(by("sand", 20, { wet: 1 }).n).toBe(0);
    expect(by("sand", 6).n).toBeGreaterThan(8);
    expect(by("sand", 18).n).toBeGreaterThan(by("sand", 6).n * 2);
    expect(by("sand", 18, { mobile: true }).n).toBeLessThan(by("sand", 18).n * 0.7);
  });
  it("a convoy of it doesn't fill the air past what there's room for: none still seen is pushed out", () => {
    for (const mobile of [false, true]) { const c = by("sand", 25, { cars: 12, secs: 12, mobile }); expect(c.n).toBeGreaterThan(200); expect(c.full).toBeLessThan(1.1); }
  });
  it("braked to the edge of what they'll take at speed, a wisp of smoke; pottering, hardly any", async () => {
    const stop = (from: number) => drive("charger-hellcat", "tarmac", 0, (car, w, step) => { run(w, car, 1, () => HOLD); run(w, car, 14, () => ({ throttle: car.forwardSpeed < from ? 0.6 : 0, brake: 0, steer: 0, handbrake: false }), () => car.forwardSpeed > from - 0.5); run(w, car, 4, () => ({ throttle: 0, brake: 1, steer: 0, handbrake: false }), () => { step(); return car.forwardSpeed < 0.5; }); });
    const fast = (await stop(30)).fx.smoke.thrown, slow = (await stop(8)).fx.smoke.thrown;
    expect(fast).toBeGreaterThan(12);
    expect(slow).toBeLessThan(fast / 3);
  }, 60_000);
});

describe("what's sent to the graphics card", () => {
  it("lengths laid in frames that weren't drawn still go with the next that is; a long wait sends it all, once", () => {
    const m = new TyreMarks(new THREE.Scene(), 400), t = newTrail(), pos = m.mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < 12; i++) { m.lay(t, RUBBER, 0, 0, i * 0.2, 1, 0, 0, 1, 0, 0.1, 0.8, 0); m.update(i * 0.01); }
    const sent = new Set<number>();
    for (const r of pos.updateRanges) for (let k = r.start; k < r.start + r.count; k++) sent.add(k);
    expect(sent.size).toBe(m.count * 12);
    for (let i = 12; i < 200; i++) { m.lay(t, RUBBER, 0, 0, i * 0.2, 1, 0, 0, 1, 0, 0.1, 0.8, 0); m.update(i * 0.01); expect(pos.updateRanges.length).toBeLessThan(27); }
    expect(pos.updateRanges.some(r => r.start === 0 && r.count === pos.array.length)).toBe(true);
  });
});

describe("wheels as they're drawn", () => {
  it("a wheel turns exactly as far as it rolls for as long as its spokes can be seen, at any frame rate; past that they're a blur", () => {
    for (const fps of [120, 60, 30, 20]) for (let kmh = 1; kmh < 250; kmh += 3) {
      const spin = kmh / 3.6 / 0.38, by = spin / fps, shown = shownTurn(by), blur = spokeBlur(spin, 1 / fps);
      expect(shown).toBeGreaterThan(0);
      expect(shown, `${kmh} km/h at ${fps}`).toBeLessThan((Math.PI * 2) / 5 / 2);
      if (blur < 0.98) expect(shown, `${kmh} km/h at ${fps}`).toBe(by);
      expect(shownTurn(-by)).toBe(-shown);
    }
    expect(spokeBlur(12)).toBe(0);
    expect(spokeBlur(60)).toBe(1);
  });

  it("the traffic's turn by the road they've covered, forwards", () => {
    const scene = new THREE.Scene(), t = new Traffic(scene, [{ pts: [[0, 0], [400, 0]], width: 14, lanes: 2, oneWay: false, kind: "street", speed: 9, name: "x" } as never], { seed: 4 });
    const eye = new THREE.Vector3(200, 0, 0);
    for (let i = 0; i < 600; i++) t.update(STEP, eye);
    const was = t.near(200, 0, 100).filter(c => c.speed > 2).map(c => ({ uid: c.uid, spin: c.spin, x: c.x, z: c.z }));
    expect(was.length).toBeGreaterThan(1);
    t.update(STEP, eye);
    for (const b of was) {
      const c = t.find(b.uid);
      if (!c) continue;
      let by = c.spin - b.spin;
      by -= Math.round(by / (Math.PI * 2)) * Math.PI * 2;
      const went = Math.hypot(c.x - b.x, c.z - b.z), r = went / by;
      expect(r, c.kind.name).toBeGreaterThan(0.25);
      expect(r, c.kind.name).toBeLessThan(0.6);
      expect(Math.abs(r - c.kind.model.wheel.radius), c.kind.name).toBeLessThan(0.02);
    }
    t.dispose();
  });

  it("one shadow quad a car, no more than its room, none for one well off the ground", () => {
    const g = new GroundShade(new THREE.Scene(), 3), m = new THREE.Matrix4().elements;
    g.begin();
    for (let i = 0; i < 9; i++) g.add(m, 0, 1, 2.4, 0.8, 1.4, -1.4, 0.13);
    g.end();
    expect(g.mesh.count).toBe(3);
    g.begin(); g.add(m, 0, 1, 2.4, 0.8, 1.4, -1.4, 0.13, 0); g.end();
    expect(g.mesh.count).toBe(0);
    expect(g.mesh.visible).toBe(false);
  });
});

describe("what's heard", () => {
  it("a gripping tyre only rolls; a sliding one squeals, higher and louder the faster it slides; not in the wet, not in sand", () => {
    const h = { speed: 20, slide: 0, loose: 0, wet: 0, pan: 0, near: 1 };
    expect(tyreLevels(h).squeal).toBe(0);
    expect(tyreLevels(h).roll).toBeGreaterThan(0.2);
    expect(tyreLevels({ ...h, speed: 0 }).roll).toBe(0);
    const a = tyreLevels({ ...h, slide: 2 }), b = tyreLevels({ ...h, slide: 5 });
    expect(a.squeal).toBeGreaterThan(0.1);
    expect(b.squeal).toBeGreaterThan(a.squeal);
    expect(b.pitch).toBeGreaterThan(a.pitch);
    expect(tyreLevels({ ...h, slide: 5, wet: 1 }).squeal).toBeLessThan(b.squeal * 0.3);
    expect(tyreLevels({ ...h, slide: 5, loose: 1 }).squeal).toBe(0);
    expect(tyreLevels({ ...h, slide: 5, loose: 1 }).crunch).toBeGreaterThan(0.5);
  });
});
