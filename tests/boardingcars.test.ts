import * as THREE from "three";
import { appendFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  approachSpot, boardingScript, ceilingAt, jackScript, newSample, pulledOutScript, seatedScript, type BoardScript, type Person, type V3,
} from "../src/engine/animation/Boarding";
import type { Character } from "../src/engine/character/Character";
import { cabinOf, DriverBody, personOf, STAND_CLIP, type CabinParts } from "../src/playground/drive/DriverBody";
import { MODELS } from "../src/world/traffic/catalog";
import { buildRig, type VehicleRig } from "../src/world/traffic/vehicleRig";
import { vehicleKind } from "../src/world/traffic/vehicles";
import { player, PLAYER } from "./helpers/character";
import { eachTriangle, meshesOf } from "../src/world/traffic/doorShape";
import { useModelCars } from "./helpers/modelCars";

/**
 * Getting into, out of and taking every car of the catalog: the player's own body (its real skeleton
 * and clips) posed through the whole of it in each car's real shape, frame by frame, and measured:
 * nothing jumps, the feet stay where they're put, the hand's on the door while it moves, the head
 * goes in under the roof.
 */

// (seconds of a game or a whole body posed at a time: a while on a busy machine)
vi.setConfig({ testTimeout: 90000 });

const DT = 1 / 60;
const BONES = ["pelvis", "spine_03", "Head", "upperarm_l", "upperarm_r", "lowerarm_l", "lowerarm_r", "hand_l", "hand_r", "calf_l", "calf_r", "foot_l", "foot_r", "ball_l", "ball_r"] as const;
type Bone = (typeof BONES)[number];

interface Frame { t: number; phase: string; door: number; at: Record<Bone, THREE.Vector3>; hands: { lOut: number; lIn: number }; planted: [string | null, string | null]; handle: THREE.Vector3 | null; grip: THREE.Vector3 | null; crown: THREE.Vector3; sit: number }

let me: Character, body: DriverBody, person: Person;
const cars = new Map<string, { rig: VehicleRig; parts: CabinParts }>();

beforeAll(async () => {
  await useModelCars(MODELS.filter(m => m.format === "model").map(m => m.id));
  me = await player();
  body = new DriverBody(me);
  body.calibrate();
  person = personOf(me);
  for (const m of MODELS) {
    const kind = vehicleKind(m.id), rig = buildRig(kind, 0);
    cars.set(m.id, { rig, parts: cabinOf(rig, kind.category) });
  }
}, 240000);

/** the body posed all through a timeline in a car (at the origin, its frame the world's); `on`: carrying on from the last one */
function play(id: string, sc: BoardScript, on = false): Frame[] {
  const { rig, parts } = cars.get(id)!, s = newSample(), out: Frame[] = [];
  if (!on) { me.play(STAND_CLIP, 0); me.update(DT); }
  body.grabAt = null;
  const p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), was = [new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i * DT < sc.total + DT; i++) {
    const t = i * DT;
    sc.sample(t, s);
    rig.door?.open(s.door);
    if (s.hands.rGrab > 0) body.grabAt = new THREE.Vector3(parts.cabin.hip[0] + 0.17, parts.cabin.hip[1] + 0.45, parts.cabin.hip[2]).addScaledVector(new THREE.Vector3(1, 0, 0), Math.max(0, t - sc.pull!.at - 0.2));
    body.pose(DT, rig, parts, s, null);
    const at = Object.fromEntries(BONES.map(b => [b, me.bone(b)!.getWorldPosition(new THREE.Vector3())])) as Record<Bone, THREE.Vector3>;
    me.bone("neck_01")!.getWorldPosition(p0);
    p1.subVectors(at.Head, p0).normalize();
    const pv = rig.door?.pivot.matrixWorld;
    out.push({
      t, phase: s.phase, door: s.door, at, hands: { lOut: s.hands.lOut, lIn: s.hands.lIn }, sit: s.sit,
      // (planted: on the ground and where the timeline had it last frame)
      planted: ([0, 1] as const).map(f => { const still = i > 0 && s.foot[f].distanceTo(was[f]!) < 1e-6 && s.foot[f].y < person.ankle + 0.02; was[f]!.copy(s.foot[f]); return still ? "down" : null; }) as Frame["planted"],
      handle: pv && parts.handleOut ? parts.handleOut.clone().applyMatrix4(pv) : null, grip: pv && parts.gripIn ? parts.gripIn.clone().applyMatrix4(pv) : null,
      // (the top of the head: about 18 cm on from its bone)
      crown: at.Head.clone().addScaledVector(p1, 0.07).add(new THREE.Vector3(0, 0.11, 0)),
    });
  }
  return out;
}

/** from a step short of the door, turned as someone walking up to it is */
function start(id: string): { at: V3; yaw: number; vel: [number, number] } {
  const a = approachSpot(cars.get(id)!.parts.cabin);
  return { at: [a.at[0] + 0.14, 0, a.at[1] - 0.16], yaw: a.yaw + 0.5, vel: [-0.3, 0.35] };
}

function timelines(id: string): [string, BoardScript][] {
  const cab = cars.get(id)!.parts.cabin;
  const list: [string, BoardScript][] = [["in", boardingScript(cab, "in", person, start(id))], ["out", boardingScript(cab, "out", person)]];
  if (cab.door) list.push(["taking it", jackScript(cab, person, start(id))], ["pulled out", pulledOutScript(cab, person)]);
  return list;
}

for (const m of MODELS) {
  describe(`the ${m.id}`, () => {
    it("the body moves without a jump: every joint's speed and change of speed as a person's", () => {
      for (const [name, sc] of timelines(m.id)) {
        const f = play(m.id, sc), door = sc.style === "door";
        for (const b of BONES) {
          // (thrown out, or quickly in through the side of a car whose door doesn't open: faster)
          const quick = !door || name === "pulled out", limb = b.startsWith("pelvis") || b.startsWith("spine") ? 0 : 1;
          const fastest = quick ? 13 : limb ? 10 : 4, jolt = quick ? 14 : limb ? 8.5 : 3.5;
          for (let i = 2; i < f.length; i++) {
            const v = f[i]!.at[b].distanceTo(f[i - 1]!.at[b]) / DT;
            const a = f[i]!.at[b].clone().addScaledVector(f[i - 1]!.at[b], -2).add(f[i - 2]!.at[b]).length() / DT;
            const what = `${name}, ${b} at ${f[i]!.t.toFixed(2)} s (${f[i]!.phase})`;
            expect(v, what).toBeLessThan(fastest);
            // (m/s in one frame: a joint put 14 cm out in one frame would be 8.5; it was up to 53 (a knee), 38 (the head))
            expect(a, `${what}: change of speed`).toBeLessThan(jolt);
          }
        }
      }
    });

    it("a foot put down stays where it's put, till it's lifted", () => {
      for (const [name, sc] of timelines(m.id)) {
        if (name === "pulled out") continue;
        const f = play(m.id, sc);
        for (const i of [0, 1] as const) {
          const ball = i ? "ball_r" : "ball_l";
          let at: THREE.Vector3 | null = null;
          for (const x of f) {
            // (settling into the first stance, and out of the last, it's the standing animation's own)
            if (!x.planted[i] || x.t < 0.32 || x.t > sc.total - 0.4) { at = null; continue; }
            at ??= x.at[ball];
            expect(Math.hypot(x.at[ball].x - at.x, x.at[ball].z - at.z), `${name}, ${ball} at ${x.t.toFixed(2)}`).toBeLessThan(0.012);
          }
        }
      }
    });

    it("a hand's on the door whenever it moves (bar its swing on from a push or a pull)", () => {
      for (const [name, sc] of timelines(m.id)) {
        if (sc.style !== "door" || name === "pulled out") continue;
        const f = play(m.id, sc);
        for (let i = 1; i < f.length; i++) {
          const x = f[i]!, what = `${name} at ${x.t.toFixed(2)}`;
          if (Math.abs(x.door - f[i - 1]!.door) < 1e-4) continue;
          if (x.hands.lOut > 0.99) expect(x.at.hand_l.distanceTo(x.handle!), `${what}: the handle`).toBeLessThan(0.14);
          else if (x.hands.lIn > 0.99) expect(x.at.hand_l.distanceTo(x.grip!), `${what}: the inside pull`).toBeLessThan(0.22);
          else expect((name === "out" || name === "in") && x.door > 0.5 && x.door > f[i - 1]!.door, what).toBe(true);
        }
      }
    });

    it("the head goes in under the roof and its edge, and out again", () => {
      const cab = cars.get(m.id)!.parts.cabin;
      if (cab.style !== "door") return;
      expect(cab.over, "what's over the seat").toBeDefined();
      for (const [name, sc] of timelines(m.id)) for (const x of play(m.id, sc)) {
        if (name === "pulled out" || x.crown.x > cab.side) continue;
        expect(x.crown.y, `${name} at ${x.t.toFixed(2)}`).toBeLessThan(ceilingAt(cab, x.crown.x) + 0.015);
      }
    });

    it("the head keeps out of the door's way: its window's frame, open beside them or swinging past", () => {
      const { rig } = cars.get(m.id)!;
      if (!rig.door) return;
      // (every triangle of the door, in its own turning frame)
      rig.door.open(0);
      rig.root.updateMatrixWorld(true);
      const pivot = rig.door.pivot, shut = pivot.matrixWorld.clone().invert().multiply(rig.root.matrixWorld), tris: THREE.Triangle[] = [], boxes: THREE.Box3[] = [];
      eachTriangle(rig.root, meshesOf(pivot), (...v) => {
        const at = [0, 3, 6].map(i => new THREE.Vector3(v[i], v[i + 1], v[i + 2]).applyMatrix4(shut)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
        tris.push(new THREE.Triangle(...at));
        boxes.push(new THREE.Box3().setFromPoints(at));
      });
      const p = new THREE.Vector3(), c = new THREE.Vector3(), back = new THREE.Matrix4();
      for (const [name, sc] of timelines(m.id)) {
        if (name === "pulled out") continue;
        for (const x of play(m.id, sc)) {
          rig.door.open(x.door);
          rig.root.updateMatrixWorld(true);
          p.copy(x.crown).add(x.at.Head).multiplyScalar(0.5).applyMatrix4(back.copy(pivot.matrixWorld).invert());
          let near = 0.3;
          for (let i = 0; i < tris.length; i++) if (boxes[i]!.distanceToPoint(p) < near) near = Math.min(near, tris[i]!.closestPointToPoint(p, c).distanceTo(p));
          // (from the middle of the head, which is some 15 cm across: it went right through the frame on ten of them)
          expect(near, `${name} at ${x.t.toFixed(2)} s (${x.phase})`).toBeGreaterThan(0.045);
        }
      }
    });

    it("starts from where they stand and ends as they sit driving; out, the other way, ends standing on the ground", () => {
      const cab = cars.get(m.id)!.parts.cabin;
      const seated = seatedScript(cab, person);
      const f = play(m.id, boardingScript(cab, "in", person, start(m.id)));
      const from = start(m.id), first = f[0]!, last = f[f.length - 1]!;
      expect(Math.hypot(first.at.pelvis.x - from.at[0], first.at.pelvis.z - from.at[2])).toBeLessThan(0.1);
      expect(first.at.pelvis.y).toBeCloseTo(person.pelvis, 1);
      // (sat, and on into driving, and from that into getting out: the same pose, bar a frame's breathing)
      const sat = play(m.id, seated, true)[0]!;
      for (const b of BONES) expect(last.at[b].distanceTo(sat.at[b]), `${b} sat`).toBeLessThan(0.015);
      const sc = boardingScript(cab, "out", person), sitting = play(m.id, seated, true)[0]!, g = play(m.id, sc, true);
      for (const b of BONES) expect(g[0]!.at[b].distanceTo(sitting.at[b]), `${b} setting out`).toBeLessThan(0.015);
      const end = g[g.length - 1]!;
      expect(Math.hypot(end.at.pelvis.x - sc.outside.at[0], end.at.pelvis.z - sc.outside.at[2])).toBeLessThan(0.1);
      expect(end.at.ball_l.y).toBeLessThan(0.05);
      expect(end.at.pelvis.y).toBeCloseTo(person.pelvis, 1);
    });

    it("takes no longer than it need", () => {
      for (const [name, sc] of timelines(m.id)) {
        if (sc.style === "step") expect(sc.total, name).toBeLessThan(1.6);
        else if (name === "in" || name === "out") { expect(sc.total, name).toBeGreaterThan(2.5); expect(sc.total, name).toBeLessThan(4); }
        else expect(sc.total, name).toBeLessThan(5.4);
      }
    });
  });
}

describe("the person", () => {
  it("is measured as they stand, whatever they're doing: the same bent double, or mid-stride", () => {
    me.play(STAND_CLIP, 0);
    me.update(DT);
    me.root.position.set(3, 1, -2);
    me.root.updateMatrixWorld(true);
    // (as the body really stands)
    const real = (b: string) => me.bone(b)!.getWorldPosition(new THREE.Vector3()).sub(me.root.position);
    const p = personOf(me);
    expect(p.pelvis).toBeCloseTo(real("pelvis").y, 1);
    expect(p.ankle).toBeCloseTo((real("foot_l").y + real("foot_r").y) / 2, 2);
    expect(p.leg).toBeCloseTo(real("thigh_l").distanceTo(real("calf_l")) + real("calf_l").distanceTo(real("foot_l")), 3);
    me.bone("thigh_l")!.rotateX(-1.2);
    me.bone("calf_l")!.rotateX(0.9);
    me.bone("spine_01")!.rotateX(0.8);
    me.root.updateMatrixWorld(true);
    for (const k of ["pelvis", "ankle", "stance", "leg", "head"] as const) expect(personOf(me)[k], k).toBeCloseTo(p[k]!, 6);
    me.root.position.set(0, 0, 0);
  });
});

describe("the doors", () => {
  it("hinge at their own front edge (not their mirror's), the handle on them near the back", () => {
    for (const [id, { rig, parts }] of cars) {
      const d = parts.cabin.door;
      if (!d) { expect(parts.cabin.handle, id).toBeDefined(); continue; }
      // opened, the front edge stays where it was: the point by the hinge hardly moves
      expect(Math.abs(d.hinge[0] - d.handleOut[0]), id).toBeLessThan(0.22);
      expect(d.hinge[2] - d.handleOut[2], id).toBeGreaterThan(0.55);
      // (the longest: a two-door pickup's)
      expect(d.hinge[2] - d.handleOut[2], id).toBeLessThan(1.25);
      expect(rig.handle, id).toBeTruthy();
    }
  });
});

/*
 * Somebody else than the player: short, tall, heavy, thin, into and out of a car of every kind (a
 * low sports car and a coupe, a saloon, a small hatchback, two tall SUVs, a pickup, a van). The
 * timelines are laid out for someone 1.8 m; these hold them to every body: a short leg's off the
 * ground before a tall cab's lifted it, a short arm lets the door go where it ends, a tall head's
 * under the roof, nobody's toes are in the ground, and a heavy body takes longer over it.
 */
const KINDS = ["mustang-boss", "c63-507", "camry", "polo", "lc300", "g63", "raptor", "express-van"];
const BODIES: [string, number, number][] = [["short and slight", 155, -0.4], ["short and heavy", 160, 1], ["tall and heavy", 195, 1], ["tall and thin", 195, -0.5]];

function become(height: number, weight: number): void {
  me.apply({ ...PLAYER, height, weight });
  me.root.position.set(0, 0, 0);
  me.root.quaternion.identity();
  me.play(STAND_CLIP, 0);
  me.update(DT);
  me.root.updateMatrixWorld(true);
  body = new DriverBody(me);
  body.calibrate();
  person = personOf(me);
}

describe("every body, in every kind of car", () => {
  afterAll(() => become(PLAYER.height, PLAYER.weight));

  for (const [who, height, weight] of BODIES) {
    it(`${who} (${height} cm): feet stay put, the hand's on the handle, the head's under the roof, no toes in the ground, nothing jumps`, () => {
      become(height, weight);
      const k = me.scale, said: string[] = [];
      let slid = 0, off = 0, roof = Infinity, low = Infinity, jolt = 0;
      for (const id of KINDS) {
        const cab = cars.get(id)!.parts.cabin;
        for (const [name, sc] of timelines(id)) {
          const f = play(id, sc), what = `${id}, ${name}`;
          if (name === "pulled out") continue;
          for (let i = 0; i < f.length; i++) {
            const x = f[i]!, at = `${what} at ${x.t.toFixed(2)} s (${x.phase})`;
            // the head's top (as big as they are) under the roof and its edge
            const crown = x.crown.clone().sub(x.at.Head).multiplyScalar(k).add(x.at.Head);
            if (crown.x <= cab.side && cab.over) {
              expect(crown.y, at).toBeLessThan(ceilingAt(cab, crown.x) + 0.015);
              roof = Math.min(roof, ceilingAt(cab, crown.x) - crown.y);
            }
            // a hand on the door while it moves
            if (i > 0 && Math.abs(x.door - f[i - 1]!.door) > 1e-4) {
              if (x.hands.lOut > 0.99) { expect(x.at.hand_l.distanceTo(x.handle!), `${at}: the handle`).toBeLessThan(0.145); off = Math.max(off, x.at.hand_l.distanceTo(x.handle!)); }
              else if (x.hands.lIn > 0.99) expect(x.at.hand_l.distanceTo(x.grip!), `${at}: the inside pull`).toBeLessThan(0.22);
            }
            // outside, the ball of each foot on the ground or over it (it went 1.7 cm in, the heel coming up on a short step)
            for (const b of ["l", "r"] as const) if (x.at[`foot_${b}`].x > cab.side + 0.15) { expect(x.at[`ball_${b}`].y, `${at}: ball_${b}`).toBeGreaterThan(-0.006); low = Math.min(low, x.at[`ball_${b}`].y); }
            // no joint jumps
            if (i >= 2) for (const b of BONES) {
              const limb = !(b.startsWith("pelvis") || b.startsWith("spine"));
              const v = x.at[b].distanceTo(f[i - 1]!.at[b]) / DT, a = x.at[b].clone().addScaledVector(f[i - 1]!.at[b], -2).add(f[i - 2]!.at[b]).length() / DT;
              expect(v, `${at}: ${b}`).toBeLessThan(limb ? 10 : 4);
              expect(a, `${at}: ${b}, change of speed`).toBeLessThan(limb ? 8.5 : 3.5);
              jolt = Math.max(jolt, a);
            }
          }
          // a foot put down stays where it's put (a short leg was dragged 2.9 cm, up into a pickup)
          for (const i of [0, 1] as const) {
            const ball = i ? "ball_r" : "ball_l";
            let at: THREE.Vector3 | null = null;
            for (const x of f) {
              if (!x.planted[i] || x.t < 0.32 || x.t > sc.total - 0.4) { at = null; continue; }
              at ??= x.at[ball];
              const d = Math.hypot(x.at[ball].x - at.x, x.at[ball].z - at.z);
              expect(d, `${what}, ${ball} at ${x.t.toFixed(2)}`).toBeLessThan(0.012);
              slid = Math.max(slid, d);
            }
          }
        }
      }
      said.push(`${who} ${height} cm: slid ${(slid * 100).toFixed(1)} cm, hand off the handle ${(off * 100).toFixed(1)} cm, head under the roof by ${(roof * 100).toFixed(1)} cm, ball of the foot ${(low * 100).toFixed(1)} cm, worst change of speed ${jolt.toFixed(1)} m/s a frame`);
      if (process.env.SAY) appendFileSync(process.env.SAY, said.join("\n") + "\n");
    });
  }

  it("a heavy body takes longer over it than a thin one the same height, and a short one moves differently from a tall one", () => {
    const cab = cars.get("camry")!.parts.cabin;
    become(175, -0.5);
    const thin = { p: person, into: boardingScript(cab, "in", person, start("camry")), out: boardingScript(cab, "out", person) };
    become(175, 1);
    const heavy = { p: person, into: boardingScript(cab, "in", person, start("camry")), out: boardingScript(cab, "out", person) };
    expect(thin.p.pace).toBeCloseTo(1, 5);
    expect(heavy.p.pace).toBeGreaterThan(1.12);
    expect(heavy.into.total).toBeGreaterThan(thin.into.total * 1.12); expect(heavy.into.total).toBeLessThan(4.7);
    expect(heavy.out.total).toBeGreaterThan(thin.out.total * 1.12);
    // (the engine's started as much later, and every phase with it)
    expect(heavy.into.start! / heavy.into.total).toBeCloseTo(thin.into.start! / thin.into.total, 5);
    expect(heavy.into.phases.map(ph => ph.name)).toEqual(thin.into.phases.map(ph => ph.name));
    // taking a car's the same for anybody: it's timed to whoever's being pulled out
    expect(jackScript(cab, heavy.p, start("camry")).total).toBeCloseTo(jackScript(cab, thin.p, start("camry")).total, 5);
    // short and tall: a short arm lets a long door go sooner (the c63's), a short leg's off the ground sooner getting up into a pickup
    const coupe = cars.get("c63-507")!.parts.cabin, s0 = newSample();
    const letGo = (p: Person) => { const sc = boardingScript(coupe, "in", p, start("c63-507")), open = sc.phases.find(ph => ph.name === "open")!; let was = 1; for (let t = open.start; t < open.end; t += 1 / 120) { sc.sample(t, s0); if (s0.hands.lOut < 0.999 && was >= 0.999) return s0.door; was = s0.hands.lOut; } return 1; };
    become(155, 0);
    const short = person;
    become(195, 0);
    const tall = person;
    expect(short.arm!).toBeLessThan(tall.arm! - 0.08);
    expect(letGo(short)).toBeLessThan(letGo(tall) - 0.05);
    expect(letGo(tall)).toBeGreaterThan(0.6);
  });
});
