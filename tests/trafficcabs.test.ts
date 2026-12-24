import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { useModelCars } from "./helpers/modelCars";
import { boardingScript, JACK, jackScript, newSample, pulledOutScript, type BoardScript, type Cabin, type Person } from "../src/engine/animation/Boarding";
import { AHEAD, pickRigs, RIGS } from "../src/playground/drive/TrafficCabs";
import { NEAR_KEPT } from "../src/world/traffic/modelCars";
import { Traffic } from "../src/world/traffic/Traffic";

/**
 * The traffic close by drawn as rigs with someone at the wheel, and taking a car from its driver
 * (playground/drive/TrafficCabs.ts, world/traffic/Traffic.ts, engine/animation/Boarding.ts).
 */

const DT = 1 / 30;
/** a straight two-way road along z, `lanes` each way of 3.5 m */
const straight = (lanes: number) => ({ pts: [[0, -700], [0, 700]] as [number, number][], width: lanes * 7, lanes, oneWay: false, kind: "main" as const, speed: 16 });

// (the catalog's models, as once the game has loaded them: until then there's no traffic)
beforeAll(async () => {
  await useModelCars();
});

describe("which of the traffic are drawn as rigs", () => {
  const at = (d: number[]) => d.map((dd, i) => ({ uid: i + 1, d: dd }));

  it("the nearest within reach, no more than the most allowed", () => {
    expect([...pickRigs(at([10, 70, 30, 5, 44]), new Set(), 3, 48, 58)].sort()).toEqual([1, 3, 4]);
    expect(pickRigs(at([60, 70]), new Set(), 8, 48, 58).size).toBe(0);
    expect(pickRigs(at([1, 2, 3]), new Set(), 0, 48, 58).size).toBe(0);
  });

  it("keeps one already drawn so a little further out, and lets it go beyond that", () => {
    expect(pickRigs(at([52]), new Set([1]), 8, 48, 58).has(1)).toBe(true);
    expect(pickRigs(at([52]), new Set(), 8, 48, 58).has(1)).toBe(false);
    expect(pickRigs(at([59]), new Set([1]), 8, 48, 58).has(1)).toBe(false);
  });

  it("doesn't swap two at about the same distance back and forth when there are too many", () => {
    // (the one drawn at 21 m stays drawn though a new one is at 20 m)
    const p = pickRigs([{ uid: 7, d: 21 }, { uid: 9, d: 20 }], new Set([7]), 1, 48, 58);
    expect([...p]).toEqual([7]);
    // (but not one much further off)
    expect([...pickRigs([{ uid: 7, d: 40 }, { uid: 9, d: 20 }], new Set([7]), 1, 48, 58)]).toEqual([9]);
  });
});

describe("the traffic's full models", () => {
  it("are asked for long before the car's near enough to be drawn so, and enough of them are kept", () => {
    for (const w of ["desktop", "phone"] as const) {
      // (two cars closing at 30 m/s: a couple of seconds for the file to come)
      expect(AHEAD[w].reach - RIGS[w].near, w).toBeGreaterThan(60);
      expect(NEAR_KEPT[w], w).toBeGreaterThan(AHEAD[w].models);
      expect(RIGS[w].out).toBeGreaterThan(RIGS[w].near + 5);
    }
  });
});

describe("the traffic: a car drawn by something else, held, and taken off the roads", () => {
  function busy(): { t: Traffic; focus: THREE.Vector3 } {
    const t = new Traffic(new THREE.Scene(), [straight(2)], { seed: 11 });
    const focus = new THREE.Vector3(30, 0, 0);
    for (let i = 0; i < 300; i++) t.update(DT, focus);
    return { t, focus };
  }

  it("gives each car its own number for good, and reports how it's drawn", () => {
    const { t } = busy();
    const all = t.near(0, 0, 1e5);
    expect(all.length).toBeGreaterThan(4);
    expect(new Set(all.map(s => s.uid)).size).toBe(all.length);
    for (const s of all) {
      expect(t.find(s.uid)?.id).toBe(s.id);
      expect(s.variant).toBeGreaterThanOrEqual(0);
      expect(s.variant).toBeLessThan(s.kind.variants);
      expect(Number.isFinite(s.spin) && Number.isFinite(s.steer) && Number.isFinite(s.slope)).toBe(true);
    }
    expect(t.find(-5)).toBeNull();
  });

  it("leaves a car it's told to the rig drawn in its place (its body not drawn), then draws it again", () => {
    const { t, focus } = busy();
    const s = t.near(0, 0, 1e5)[0]!;
    t.update(DT, focus);
    const before = t.bodyTriangles;
    // (no time goes by: nobody else comes near enough, or goes far enough, for another body)
    t.show(s.uid, false);
    t.update(0, focus);
    expect(t.bodyTriangles).toBeLessThan(before);
    t.show(s.uid, true);
    t.update(0, focus);
    expect(t.bodyTriangles).toBe(before);
  });

  it("pulls a held car up firmly where it is and keeps it there; let go, it drives on", () => {
    const { t, focus } = busy();
    const s = t.near(0, 0, 1e5).filter(v => v.speed > 5 && Math.abs(v.z) < 300)[0]!;
    t.hold(s.uid, true);
    let stoppedIn = Infinity;
    for (let time = 0; time < 12; time += DT) {
      t.update(DT, focus);
      const now = t.find(s.uid)!;
      expect(now.held).toBe(true);
      if (now.speed < 0.05 && stoppedIn === Infinity) stoppedIn = time;
      if (stoppedIn < Infinity) expect(now.speed).toBeLessThan(0.05);
    }
    // (from a city's speed, in a couple of seconds: firm, not a crash stop)
    expect(stoppedIn).toBeLessThan(4);
    expect(stoppedIn).toBeGreaterThan(0.5);
    expect(t.find(s.uid)!.braking).toBe(true);
    t.hold(s.uid, false);
    for (let i = 0; i < 120; i++) t.update(DT, focus);
    expect(t.find(s.uid)!.speed).toBeGreaterThan(2);
  });

  it("takes a car off the roads for good: no ghost left where it was, and the rest carry on round it", () => {
    const { t, focus } = busy();
    // (a copy: `near`'s list and what's in it are used again by the next call)
    const s = { ...t.near(0, 0, 1e5).filter(v => Math.abs(v.z) < 200)[0]! };
    t.hold(s.uid, true);
    for (let i = 0; i < 150; i++) t.update(DT, focus);
    const was = t.find(s.uid)!, n = t.count;
    const out = t.release(s.uid)!;
    expect(out.uid).toBe(s.uid);
    expect(out.x).toBeCloseTo(was.x, 6);
    expect(out.z).toBeCloseTo(was.z, 6);
    expect(t.find(s.uid)).toBeNull();
    expect(t.release(s.uid)).toBeNull();
    expect(t.count).toBe(n - 1);
    // the ones behind it in its lane don't stop for where it was (it's gone): they drive on through
    const lane = (v: { x: number }) => Math.sign(v.x) === Math.sign(was.x) && Math.abs(Math.abs(v.x) - Math.abs(was.x)) < 1.2;
    const dir = Math.cos(was.yaw) > 0 ? 1 : -1;
    const behind = t.near(0, 0, 1e5).filter(v => lane(v) && (was.z - v.z) * dir > 0 && (was.z - v.z) * dir < 60).map(v => v.uid);
    let passed = 0;
    for (let i = 0; i < 600; i++) {
      t.update(DT, focus);
      for (const uid of behind) { const v = t.find(uid); if (v && (v.z - was.z) * dir > 3) { passed++; behind.splice(behind.indexOf(uid), 1); } }
    }
    if (behind.length + passed > 0) expect(passed).toBeGreaterThan(0);
    // and the road fills up again as before
    expect(t.count).toBeGreaterThanOrEqual(n - 2);
    expect(t.near(0, 0, 1e5).every(v => v.uid !== s.uid)).toBe(true);
  });
});

describe("taking a car from its driver: the timelines", () => {
  const SALOON: Cabin = {
    style: "door", side: 0.92, hip: [0.38, 0.62, -0.1], feet: [0.38, 0.28, 0.72], sill: 0.36, top: 1.34, roof: 1.42,
    door: { hinge: [0.92, 0, 0.98], angle: -THREE.MathUtils.degToRad(68), handleOut: [0.95, 0.79, -0.06], gripIn: [0.84, 0.87, 0.45] },
  };
  const ME: Person = { pelvis: 0.95, ankle: 0.08, stance: 0.11 };
  const from = { at: [2.2, 0, -0.6] as [number, number, number], yaw: -1.2 };
  const all = (sc: BoardScript, dt = 1 / 120) => {
    const out = [];
    for (let t = 0; t <= sc.total + 1e-9; t += dt) out.push({ t, s: sc.sample(t, newSample()) });
    return out;
  };

  it("the player: reach, open, pull them out, step in, sit, shut the door, hands to the wheel", () => {
    const jack = jackScript(SALOON, ME, from), plain = boardingScript(SALOON, "in", ME, from);
    expect(jack.phases.map(p => p.name)).toEqual(["reach", "open", "pull", "step", "sit", "close", "grip"]);
    expect(jack.total).toBeCloseTo(plain.total + JACK.pull, 6);
    jack.phases.forEach((p, i) => { if (i > 0) expect(p.start).toBeCloseTo(jack.phases[i - 1]!.end, 6); });
    const pull = jack.phases.find(p => p.name === "pull")!;
    expect(pull.start).toBeCloseTo(jack.pull!.at, 6);
    // (the door open by then)
    expect(jack.sample(jack.pull!.at).door).toBeCloseTo(1, 6);
    // the same as getting in before and after the pull (and the step in to it, and back from it)
    const open = jack.pull!.at;
    for (const t of [0.2, open - 0.9, open + 0.3, open + 0.9, open + 1.7]) {
      const a = plain.sample(t), b = jack.sample(t < open ? t : t + JACK.pull);
      expect(b.body.distanceTo(a.body)).toBeLessThan(1e-9);
      expect(b.door).toBeCloseTo(a.door, 9);
    }
    expect(jack.sample(jack.total + 0.01).phase).toBe("done");
  });

  it("lets go of the door once it's open, leans in under the roof and takes hold of the driver with the right hand, hauls back, then lets go of them", () => {
    const jack = jackScript(SALOON, ME, from);
    let most = 0, last = { lOut: 1, rGrab: 0, yaw: NaN }, inTo = 0, back = 0;
    for (const { t, s } of all(jack)) {
      if (s.phase === "pull") {
        expect(s.door).toBeCloseTo(1, 6);
        // (leaning in to them, then away, hauling)
        inTo = Math.min(inTo, s.tilt.x);
        if (inTo < -0.4) back = Math.max(back, s.tilt.x);
        most = Math.max(most, s.hands.rGrab);
        // (smoothly: no jumps in the hold or the turn)
        expect(Math.abs(s.hands.rGrab - last.rGrab)).toBeLessThan(0.08);
        if (Number.isFinite(last.yaw)) expect(Math.abs(s.yaw - last.yaw)).toBeLessThan(0.05);
      } else expect(s.hands.rGrab, `${s.phase} at ${t.toFixed(2)}`).toBe(0);
      last = { lOut: s.hands.lOut, rGrab: s.hands.rGrab, yaw: s.yaw };
    }
    expect(most).toBeCloseTo(1, 3);
    expect(inTo).toBeLessThan(-0.4);
    expect(back).toBeGreaterThan(0.1);
    // (let go by the end of the pull)
    expect(jack.sample(jack.pull!.at + JACK.pull - 1e-3).hands.rGrab).toBeLessThan(0.02);
  });

  it("the driver: hands off the wheel at once, hauled up out of the seat, over the sill, sent stumbling out past the door", () => {
    const out = pulledOutScript(SALOON, ME);
    expect(out.phases.map(p => p.name)).toEqual(["grabbed", "hauled", "thrown"]);
    expect(out.total).toBeLessThanOrEqual(JACK.pull + 0.3);
    const s0 = out.sample(0);
    expect(s0.sit).toBeCloseTo(1, 6);
    expect(s0.hands.lWheel).toBeCloseTo(1, 6);
    expect(out.sample(0.25).hands.lWheel + out.sample(0.25).hands.rWheel).toBe(0);
    const end = out.sample(out.total);
    expect(end.sit).toBe(0);
    expect(end.hipW).toBe(0);
    expect(end.body.x).toBeGreaterThan(SALOON.side + 1);
    expect(Math.hypot(end.body.x - out.outside.at[0], end.body.z - out.outside.at[2])).toBeLessThan(1e-6);
    // (feet above the ground, over the sill on the way out; the body smooth throughout)
    let prev = s0.body.clone(), overSill = 0;
    for (const { s } of all(out)) {
      for (const f of s.foot) expect(f.y).toBeGreaterThan(ME.ankle - 0.01);
      if (s.foot[0].x > SALOON.side - 0.05 && s.foot[0].x < SALOON.side + 0.05) overSill = Math.max(overSill, s.foot[0].y);
      expect(s.body.distanceTo(prev)).toBeLessThan(0.06);
      prev = s.body.clone();
    }
    expect(overSill).toBeGreaterThan(SALOON.sill);
    // (out through the opening behind the open door, not through it: by the time they're as far out as the open door reaches, they're behind its end)
    const doorEnd = new THREE.Vector3(0.95 - 0.92, 0, -0.06 - 0.98).applyAxisAngle(new THREE.Vector3(0, 1, 0), SALOON.door!.angle).add(new THREE.Vector3(0.92, 0, 0.98));
    for (const { s } of all(out)) if (s.body.x > doorEnd.x - 0.2) expect(s.body.z).toBeLessThan(doorEnd.z - 0.15);
  });
});
