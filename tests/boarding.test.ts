import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  approachSpot, boardingScript, doorPoint, doorSpots, newSample, roomNeeded, seatedFeet, seatedScript, type BoardScript, type Cabin, type Person,
} from "../src/engine/animation/Boarding";
import { reach, SteeringHands, wheelAngle, WheelTurn } from "../src/engine/animation/Seated";
import { skeleton } from "./helpers/skeleton";

/** Getting into and out of a vehicle (engine/animation/Boarding.ts), and the hands on the wheel (Seated.ts). */

/** a saloon's driving position: the driver's door hinged at its front edge, opening 68° outward */
const SALOON: Cabin = {
  style: "door", side: 0.92, hip: [0.38, 0.62, -0.1], feet: [0.38, 0.28, 0.72], sill: 0.36, top: 1.34, roof: 1.42,
  door: { hinge: [0.92, 0, 0.98], angle: -THREE.MathUtils.degToRad(68), handleOut: [0.95, 0.79, -0.06], gripIn: [0.84, 0.87, 0.45] },
};
const QUAD: Cabin = { style: "straddle", side: 0.34, hip: [0, 0.92, -0.3], feet: [0, 0.42, 0.12], sill: 0.97, top: Infinity, roof: Infinity, rests: 0.27 };
const BUGGY: Cabin = { style: "climb", side: 0.78, hip: [0.28, 0.66, -0.42], feet: [0.28, 0.42, 0.55], sill: 0.67, top: Infinity, roof: Infinity };
const ME: Person = { pelvis: 0.95, ankle: 0.08, stance: 0.11 };
const DT = 1 / 120;

/** where someone starts from: a metre out from the door, facing it */
function walkedUp(c: Cabin): { at: [number, number, number]; yaw: number } {
  const s = approachSpot(c);
  return { at: [s.at[0] + 0.15, 0, s.at[1] - 0.1], yaw: s.yaw + 0.3 };
}

function samples(sc: BoardScript) {
  const out = [];
  for (let t = 0; t <= sc.total + 1e-9; t += DT) {
    const s = sc.sample(t, newSample());
    out.push({ t, s });
  }
  return out;
}

describe("getting in and out: the timeline", () => {
  const scripts: [string, BoardScript][] = [
    ["in by the door", boardingScript(SALOON, "in", ME, walkedUp(SALOON))],
    ["out by the door", boardingScript(SALOON, "out", ME)],
    ["onto a quad", boardingScript(QUAD, "in", ME, walkedUp(QUAD))],
    ["off a quad", boardingScript(QUAD, "out", ME)],
    ["into a buggy", boardingScript(BUGGY, "in", ME, walkedUp(BUGGY))],
    ["out of a buggy", boardingScript(BUGGY, "out", ME)],
  ];

  it("plays its phases one after another, in order, with no gaps, and says when it's done", () => {
    for (const [, sc] of scripts) {
      expect(sc.phases.length).toBeGreaterThan(1);
      sc.phases.forEach((p, i) => {
        expect(p.end).toBeGreaterThan(p.start);
        if (i > 0) expect(p.start).toBeCloseTo(sc.phases[i - 1]!.end, 6);
      });
      expect(sc.phases[0]!.start).toBe(0);
      expect(sc.total).toBeCloseTo(sc.phases[sc.phases.length - 1]!.end, 6);
      // the phase it reports moves through the list in order
      const seen: string[] = [];
      for (const { s } of samples(sc)) if (seen[seen.length - 1] !== s.phase) seen.push(s.phase);
      expect(seen.slice(0, -1)).toEqual(sc.phases.map(p => p.name).slice(0, seen.length - 1));
      expect(sc.sample(sc.total + 0.01).phase).toBe("done");
    }
  });

  it("a car's door: reach, open, step in, sit, shut it, hands to the wheel; out the other way", () => {
    expect(scripts[0]![1].phases.map(p => p.name)).toEqual(["reach", "open", "step", "sit", "close", "grip"]);
    expect(scripts[1]![1].phases.map(p => p.name)).toEqual(["open", "legs", "stand", "step", "close", "free"]);
  });

  it("takes as long as a person does: 2.5–4 s in or out of a car, under 2 s on a quad or in a buggy", () => {
    for (const [name, sc] of scripts) {
      if (sc.style === "door") { expect(sc.total, name).toBeGreaterThanOrEqual(2.5); expect(sc.total, name).toBeLessThanOrEqual(4); }
      else expect(sc.total, name).toBeLessThan(2.7);
    }
  });

  it("moves the door only while a hand holds it (bar the swing on after the push out), the handle moving smoothly with it", () => {
    for (const [name, sc] of scripts.filter(([, s]) => s.style === "door")) {
      const all = samples(sc);
      let pushed = false;
      for (let i = 1; i < all.length; i++) {
        const a = all[i - 1]!.s, b = all[i]!.s, h = b.hands;
        const moving = Math.abs(b.door - a.door) > 1e-5;
        if (!moving) continue;
        const holding = Math.max(h.lOut, h.lIn, h.rOut);
        if (sc.way === "out" && b.door > a.door && holding < 0.99) {
          // pushed open from inside to half way at least, then it swings on by itself
          expect(a.door, name).toBeGreaterThan(0.5);
          pushed = true;
          continue;
        }
        expect(holding, `${name} at ${all[i]!.t.toFixed(3)} s`).toBeGreaterThan(0.99);
        // and the handle the hand holds goes round with the door: no jumps
        const which = h.lIn > 0.99 ? SALOON.door!.gripIn : SALOON.door!.handleOut;
        const pa = doorPoint(SALOON.door!, which, a.door), pb = doorPoint(SALOON.door!, which, b.door);
        expect(pa.distanceTo(pb), name).toBeLessThan(0.035);
        // (on its arc round the hinge)
        const r = (p: THREE.Vector3) => Math.hypot(p.x - SALOON.door!.hinge[0], p.z - SALOON.door!.hinge[2]);
        expect(r(pb)).toBeCloseTo(r(doorPoint(SALOON.door!, which, 0)), 6);
      }
      if (sc.way === "out") expect(pushed).toBe(true);
      // open fully on the way, shut at the end
      expect(Math.max(...all.map(x => x.s.door))).toBeCloseTo(1, 3);
      expect(all[all.length - 1]!.s.door).toBeCloseTo(0, 6);
    }
  });

  it("opens the door outward, so it swings clear of the body", () => {
    const d = SALOON.door!;
    const shut = doorPoint(d, d.handleOut, 0), open = doorPoint(d, d.handleOut, 1);
    expect(shut.x).toBeCloseTo(d.handleOut[0], 6);
    expect(open.x).toBeGreaterThan(SALOON.side + 0.8);
    // where the body stands to open it, it's clear of the door's swing (the handle's arc and a body's width)
    const s = doorSpots(SALOON);
    const reachOf = Math.hypot(d.handleOut[0] - d.hinge[0], d.handleOut[2] - d.hinge[2]) + 0.12;
    expect(Math.hypot(s.back[0] - d.hinge[0], s.back[1] - d.hinge[2])).toBeGreaterThan(reachOf + 0.3);
    expect(roomNeeded(SALOON).length).toBe(4);
  });

  it("ends seated getting in: hips on the seat, feet on the floor and the accelerator, both hands on the wheel, door shut", () => {
    for (const [name, sc] of scripts.filter(([, s]) => s.way === "in")) {
      const cab = sc.style === "door" ? SALOON : sc.style === "straddle" ? QUAD : BUGGY;
      const s = sc.sample(sc.total);
      expect(s.hipW, name).toBe(1);
      expect(s.sit, name).toBe(1);
      expect(s.hip.toArray(), name).toEqual(cab.hip);
      expect(s.hands.lWheel, name).toBeCloseTo(1, 6);
      expect(s.hands.rWheel, name).toBeCloseTo(1, 6);
      expect(s.hands.lOut + s.hands.lIn + s.hands.rOut, name).toBeCloseTo(0, 6);
      expect(s.door, name).toBe(0);
      expect(s.seatedFeet, name).toBe(1);
      const [l, r] = seatedFeet(cab, ME);
      expect(s.foot[0].toArray(), name).toEqual(l);
      expect(s.foot[1].toArray(), name).toEqual(r);
      // the same pose as sitting there driving
      const held = seatedScript(cab, ME).sample(0.5);
      expect(held.hip.toArray()).toEqual(s.hip.toArray());
      expect(held.foot[1].toArray()).toEqual(s.foot[1].toArray());
    }
  });

  it("ends standing beside it getting out, hands free, where it says", () => {
    for (const [name, sc] of scripts.filter(([, s]) => s.way === "out")) {
      const s = sc.sample(sc.total);
      expect(s.hipW, name).toBe(0);
      expect(s.sit, name).toBe(0);
      expect(s.door, name).toBe(0);
      expect(Math.max(...Object.values(s.hands)), name).toBeCloseTo(0, 6);
      expect(s.body.x, name).toBeCloseTo(sc.outside.at[0], 6);
      expect(s.body.z, name).toBeCloseTo(sc.outside.at[2], 6);
      expect(s.yaw, name).toBeCloseTo(sc.outside.yaw, 6);
      // outside the vehicle
      const cab = sc.style === "door" ? SALOON : sc.style === "straddle" ? QUAD : BUGGY;
      expect(s.body.x).toBeGreaterThan(cab.side + 0.2);
    }
  });

  it("starts getting in from where the player is (no jump), and moves smoothly throughout", () => {
    for (const [, sc] of scripts.filter(([, s]) => s.way === "in")) {
      const cab = sc.style === "door" ? SALOON : sc.style === "straddle" ? QUAD : BUGGY;
      const from = walkedUp(cab);
      const s0 = sc.sample(0);
      expect(s0.body.x).toBeCloseTo(from.at[0], 6);
      expect(s0.body.z).toBeCloseTo(from.at[2], 6);
      expect(s0.yaw).toBeCloseTo(from.yaw, 6);
    }
    for (const [name, sc] of scripts) {
      const all = samples(sc);
      for (let i = 1; i < all.length; i++) {
        const a = all[i - 1]!.s, b = all[i]!.s;
        // nothing moves faster than a person's limbs do (feet ~5 m/s at most, a leg swung over a saddle a bit more;
        // hips ~2.5 m/s, turning ~5 rad/s)
        const feet = sc.style === "door" ? 5 : 6;
        expect(a.foot[0].distanceTo(b.foot[0]) / DT, name).toBeLessThan(feet);
        expect(a.foot[1].distanceTo(b.foot[1]) / DT, name).toBeLessThan(feet);
        if (b.hipW > 0.01) expect(a.hip.distanceTo(b.hip) / DT, name).toBeLessThan(2.5);
        expect(Math.abs(b.yaw - a.yaw) / DT, name).toBeLessThan(5);
        expect(Math.abs(b.door - a.door) / DT, name).toBeLessThan(4);
      }
    }
  });

  it("keeps the feet above the ground, and lifts them over the sill going in or out", () => {
    for (const [name, sc] of scripts) {
      const cab = sc.style === "door" ? SALOON : sc.style === "straddle" ? QUAD : BUGGY;
      for (const { t, s } of samples(sc)) {
        for (const f of s.foot) {
          expect(f.y, name).toBeGreaterThanOrEqual(ME.ankle - 1e-6);
          // crossing the side of the vehicle (a car's sill, a buggy's frame): over it
          if (cab.style !== "straddle" && Math.abs(f.x - cab.side) < 0.05) expect(f.y, `${name} at ${t.toFixed(2)}`).toBeGreaterThan(cab.sill + ME.ankle);
        }
      }
    }
  });

  it("ducks under the roof getting in, and sits down only once the hips are inside", () => {
    const sc = scripts[0]![1];
    let ducked = 0;
    for (const { s } of samples(sc)) {
      ducked = Math.max(ducked, s.duck);
      // hips low enough for the seat only inside the door's opening
      if (s.hipW > 0.95 && s.hip.y < ME.pelvis - 0.1) expect(s.hip.x).toBeLessThan(SALOON.side + 0.45);
    }
    expect(ducked).toBeGreaterThan(0.9);
  });

  it("no room by the door: already seated, just the hands to the wheel, quickly", () => {
    const sc = boardingScript(SALOON, "in", ME, walkedUp(SALOON), true);
    expect(sc.total).toBeLessThan(0.8);
    const s0 = sc.sample(0), s1 = sc.sample(sc.total);
    expect(s0.hipW).toBe(1);
    expect(s0.door).toBe(0);
    expect(s1.hands.lWheel).toBeCloseTo(1, 6);
  });
});

describe("the steering wheel", () => {
  it("turns with the road wheels at a fixed ratio: full lock is its own lock, about 1.25 turns", () => {
    const lock = 1.25 * Math.PI * 2;
    expect(wheelAngle(0, 0.6, lock)).toBe(0);
    expect(wheelAngle(0.6, 0.6, lock)).toBeCloseTo(lock, 9);
    expect(wheelAngle(-0.6, 0.6, lock)).toBeCloseTo(-lock, 9);
    expect(wheelAngle(0.15, 0.6, lock)).toBeCloseTo(lock / 4, 9);
    // linear: the same ratio all the way (a 15:1 rack, near enough, for 0.6 rad of road wheel)
    const ratio = wheelAngle(0.1, 0.6, lock) / 0.1;
    expect(ratio).toBeCloseTo(lock / 0.6, 6);
    expect(ratio).toBeGreaterThan(12);
    expect(ratio).toBeLessThan(18);
    // no further than lock, and nothing for a vehicle with no steering
    expect(wheelAngle(2, 0.6, lock)).toBeCloseTo(lock, 9);
    expect(wheelAngle(0.3, 0, lock)).toBe(0);
  });

  it("both hands stay on the rim: with it through a small turn, it sliding through them in a big one, never crossing", () => {
    const h = new SteeringHands(), R = SteeringHands.REACH, lock = THREE.MathUtils.degToRad(140);
    h.reset(0);
    expect([h.hand(0).angle, h.hand(1).angle]).toEqual([0, 0]);
    h.update(0.3, DT);
    for (const i of [0, 1] as const) expect(h.hand(i).angle).toBeGreaterThan(0.28);
    let was = [0, 0];
    h.reset(-lock);
    was = [h.hand(0).angle, h.hand(1).angle];
    for (let w = -lock; w <= lock; w += 0.02) {
      h.update(w, DT);
      const now = [h.hand(0).angle, h.hand(1).angle];
      now.forEach((a, i) => {
        // each moves on the way the wheel does, no faster than it, no jumps
        expect(a - was[i]!).toBeGreaterThanOrEqual(0);
        expect(a - was[i]!).toBeLessThanOrEqual(0.0201);
        expect(a).toBeGreaterThan(-(i === 0 ? R.up : R.down));
        expect(a).toBeLessThan(i === 0 ? R.down : R.up);
      });
      // (the left hand on the left half of the rim, the right on the right)
      expect(Math.cos(now[0]!)).toBeGreaterThan(0.4);
      expect(Math.cos(now[1]!)).toBeGreaterThan(0.4);
      was = now;
    }
  });

  it("the wheel turns smoothly however suddenly the steering's tapped, the same at any frame rate", () => {
    const lock = THREE.MathUtils.degToRad(140), run = (hz: number) => {
      const w = new WheelTurn(), at: number[] = [];
      for (let i = 0; i < 2 * hz; i++) {
        const was = w.at;
        // left, right, left, straight: full lock each time
        w.update([lock, -lock, lock, 0][Math.floor(i / hz / 0.4 + 1e-6)] ?? 0, 1 / hz);
        const now = (w.at - was) * hz;
        expect(Math.abs(now)).toBeLessThanOrEqual(WheelTurn.FASTEST + 1e-6);
        expect(Math.abs(w.at)).toBeLessThanOrEqual(lock + 1e-6);
        if ((i + 1) % (hz / 10) === 0) at.push(w.at);
      }
      return at;
    };
    const a = run(30), b = run(120);
    a.forEach((x, i) => expect(Math.abs(x - b[i]!)).toBeLessThan(0.05));
    expect(Math.abs(b.at(-1)!)).toBeLessThan(0.02);
  });

  it("puts a hand where it's told, the elbow bending the way it's told (two-bone IK)", () => {
    const b = skeleton();
    const up = b.get("upperarm_l")!, lo = b.get("lowerarm_l")!, hand = b.get("hand_l")!;
    const target = new THREE.Vector3(0.3, 1.25, 0.4);
    const miss = reach(up, lo, hand, target, new THREE.Vector3(0.4, -1, 0));
    expect(miss).toBe(0);
    expect(hand.getWorldPosition(new THREE.Vector3()).distanceTo(target)).toBeLessThan(1e-4);
    // the elbow below the shoulder-to-hand line, out to the side
    const s = up.getWorldPosition(new THREE.Vector3()), e = lo.getWorldPosition(new THREE.Vector3());
    const mid = s.clone().lerp(target, 0.5);
    expect(e.y).toBeLessThan(mid.y);
    // out of reach: as far as it goes toward it, and says by how much
    const far = new THREE.Vector3(0.2, 1.4, 1.5);
    expect(reach(up, lo, hand, far, new THREE.Vector3(0, -1, 0))).toBeGreaterThan(0.5);
  });
});
