import * as THREE from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { type HandShape, LEAST, MOST, shapesOf, THUMB } from "../src/engine/animation/HandShape";
import { type Hold, holdRim, rimFrame, Touching } from "../src/engine/animation/Grasp";
import { Character } from "../src/engine/character/Character";
import { playerBody } from "../src/engine/character/people/player";
import { handsOf } from "../src/engine/animation/Hands";
import { newSample, seatedScript } from "../src/engine/animation/Boarding";
import { SteeringHands } from "../src/engine/animation/Seated";
import { cabinOf, DriverBody, personOf } from "../src/playground/drive/DriverBody";
import { LEVERS } from "../src/world/traffic/levers";
import { MODELS } from "../src/world/traffic/catalog";
import { rimOfWheel } from "../src/world/traffic/rimShape";
import { buildRig } from "../src/world/traffic/vehicleRig";
import { vehicleKind } from "../src/world/traffic/vehicles";
import { kitAssets } from "./helpers/kitPerson";
import { useModelCars } from "./helpers/modelCars";

/** Hands that hold what they hold: the player's own skin against every car's wheel, within what a hand can do. */
vi.setConfig({ testTimeout: 120000 });

let me: Character, hands: [HandShape, HandShape];
beforeAll(async () => {
  await useModelCars(MODELS.filter(m => m.format === "model").map(m => m.id));
  me = new Character(await kitAssets(), playerBody("dishdasha", 1459, true));
  me.showDetail(0);
  hands = shapesOf(me)!;
}, 240000);

const within = (h: Hold) => { h.angles.forEach((a, i) => { expect(a, `joint ${i}`).toBeGreaterThanOrEqual(LEAST[i]! - 1e-4); expect(a, `joint ${i}`).toBeLessThanOrEqual(MOST[i]! + 1e-4); }); };

describe("a hand on a steering wheel", () => {
  it.each(MODELS.map(m => m.id))("%s: every finger touches the rim, none of it's in it, no joint past what it can do", id => {
    const rig = buildRig(vehicleKind(id), 0), rim = rimOfWheel(rig.steering.pivot.children[0]!, rig.steering.radius);
    const at = new THREE.Vector3(), turn = new THREE.Quaternion(), worst = { off: 0, deep: 0, palm: 0 };
    for (const side of [0, 1] as const) for (const up of [-0.6, 0, 0.5, 1.2]) {
      const hand = hands[side], angle = side ? Math.PI + up : -up, h = holdRim(hand, me.scale, rim, angle, 0.96, 0.26);
      within(h);
      hand.pose(h.angles);
      rimFrame(rim, angle, at, turn);
      const t = new Touching(hand, me.scale, rim);
      t.turn.copy(turn).multiply(h.turn); t.at.copy(h.at).applyQuaternion(turn).add(at);
      // (wrapped round it, not laid straight across behind a spoke, and each much as the one beside it)
      for (let f = 0; f < 4; f++) {
        expect(h.angles[f * 3 + 1], `${side} ${up} finger ${f}`).toBeGreaterThan(0.35);
        expect(h.angles[f * 3], `${side} ${up} finger ${f}`).toBeLessThan(1.4);
        if (f) for (const j of [0, 1]) expect(Math.abs(h.angles[f * 3 + j]! - h.angles[f * 3 + j - 3]!), `${side} ${up} finger ${f}`).toBeLessThan(0.8);
      }
      for (let f = 0; f < 5; f++) {
        const near = Math.min(...[0, 1, 2].map(j => t.least(hand.all[f * 3 + j]!)));
        worst.off = Math.max(worst.off, near); worst.deep = Math.max(worst.deep, -near);
        if (process.env.SAY && (near > 0.002 || near < -0.0015)) console.log(id, side, up, f, (near * 1000).toFixed(1));
      }
      if (process.env.SAY) { const p = t.least(hand.palm) * 1000, r = t.least(hand.all[12]!) * 1000; if (Math.min(p, r) > 1.9 || Math.min(p, r) < -1.5) console.log(id, side, up, "palm", p.toFixed(1), "root", r.toFixed(1)); }
      worst.palm = Math.max(worst.palm, Math.abs(t.least([...hand.palm, ...hand.all[12]!])));
    }
    if (process.env.SAY) console.log(id, Object.entries(worst).map(([k, v]) => `${k} ${(v * 1000).toFixed(1)}`).join(" "));
    expect(worst.off).toBeLessThan(0.002);
    expect(worst.deep).toBeLessThan(0.0015);
    // (the palm: flesh, it gives more; and it eases off a little for a finger to get round)
    expect(worst.palm).toBeLessThan(0.0042);
  });
});

describe("the thumb on a steering wheel", () => {
  /** the thumb's end in the rim's own frame (x in toward the hub, y on up the rim, z toward the driver), its pad from the rim, and how squarely the pad faces it */
  const thumb = (side: 0 | 1, rim: ReturnType<typeof rimOfWheel>, up: number, loose = false) => {
    const hand = hands[side], angle = side ? Math.PI + up : -up, h = holdRim(hand, me.scale, rim, angle, 1.1, 0.35, loose);
    within(h);
    hand.pose(h.angles);
    const at = new THREE.Vector3(), turn = new THREE.Quaternion(), end = hand.posed[THUMB + 2]!;
    rimFrame(rim, angle, at, turn);
    const own = (v: THREE.Vector3) => { v.x *= -1; v.y *= side ? 1 : -1; return v; };
    // (its pad: a few places along it, as where a spoke comes in the measured rim has a step)
    const z = new THREE.Vector3().setFromMatrixColumn(end, 2).normalize().applyQuaternion(h.turn).multiplyScalar(0.002);
    const off = (v: THREE.Vector3) => { const w = v.clone().applyQuaternion(turn).add(at); return rim.distance(w.x, w.y, w.z); };
    const pads = [0.013, 0.017, 0.021].map(y => new THREE.Vector3(0, y, 0).applyMatrix4(end).multiplyScalar(me.scale).applyQuaternion(h.turn).add(h.at));
    // (where on the rim's own section it is: the rim's middle there, x in toward the hub, z toward the driver)
    const w = pads[1]!.clone().applyQuaternion(turn).add(at), there = { r: 0, z: 0 };
    rim.middle(Math.atan2(w.y, w.x), there);
    const round = { x: there.r - Math.hypot(w.x, w.y), z: w.z - there.z };
    const offs = pads.map(off), face = Math.max(...pads.map((p, i) => (offs[i]! - off(p.clone().add(z))) / 0.002));
    const way = own(new THREE.Vector3().setFromMatrixColumn(end, 1).normalize().applyQuaternion(h.turn));
    return { off: Math.min(...offs), face, way, pad: round, bent: h.angles[THUMB + 1]! + h.angles[THUMB + 2]!, r: rim.thick(angle) };
  };
  it.each(MODELS.map(m => m.id))("%s: over the rim's face, a little bent, up and in along it, its pad on it", id => {
    const rig = buildRig(vehicleKind(id), 0), rim = rimOfWheel(rig.steering.pivot.children[0]!, rig.steering.radius);
    for (const side of [0, 1] as const) for (const up of [-0.3, 0.05, 0.5, 1.2]) {
      const t = thumb(side, rim, up), say = `${side ? "right" : "left"} ${up}`;
      if (process.env.SAY) console.log("THUMB", id, say, (t.off * 1000).toFixed(1), t.face.toFixed(2), t.way.toArray().map(x => x.toFixed(2)).join("/"), [t.pad.x, 0, t.pad.z].map(x => (x * 1000).toFixed(0)).join("/"), "AT", (Math.atan2(t.pad.z, t.pad.x) * 57.3).toFixed(0), (t.bent * 57.3).toFixed(0), (t.r * 1000).toFixed(0));
      expect(t.off, say).toBeLessThan(0.0135);          // (the pad's middle: a thumb's half as thick as this)
      expect(t.face, say).toBeGreaterThan(0.45);
      expect(t.way.x, say).toBeGreaterThan(0.08);
      expect(t.way.y, say).toBeGreaterThan(0.3);
      // (on the rim's face, not up its outside or over behind it: within 45° of straight toward the driver, on its own section there)
      expect(Math.abs(Math.atan2(t.pad.x, t.pad.z)), say).toBeLessThan(Math.PI / 4);
      expect(t.bent, say).toBeGreaterThan(0.05);
    }
  });
  it("is left open along the outside in an easy hold, and only then", () => {
    const rig = buildRig(vehicleKind("camry"), 0), rim = rimOfWheel(rig.steering.pivot.children[0]!, rig.steering.radius);
    // (from the outside of the rim, a hand's thumb left open goes up along it, and closed goes in over it)
    for (const side of [0, 1] as const) expect(thumb(side, rim, -0.3, true).way.x).toBeLessThan(thumb(side, rim, -0.3).way.x - 0.05);
    let k = 3, loose = 0, quiet = 0;
    const steer = new SteeringHands(() => ((k = (k * 16807) % 2147483647) / 2147483647));
    for (let t = 0; t < 600; t += 0.05) { steer.update(0, 0.05, 10); quiet++; if (steer.hand(0).loose) loose++; }
    expect(loose / quiet).toBeGreaterThan(0.05); expect(loose / quiet).toBeLessThan(0.4);
    for (let t = 0; t < 1; t += 0.02) steer.update(t * 2, 0.02, 10);
    expect(steer.hand(0).loose).toBe(false);
  });
});

describe("hands steering", () => {
  const DT = 1 / 60, FINGERS = ["index", "middle", "ring", "pinky", "thumb"], deg = 180 / Math.PI;
  it.each(["camry", "mini-jcw", "lc300", "express-van", "cybertruck", "g63"].filter(id => MODELS.some(m => m.id === id)))("%s: hand over hand and back, nothing jumps, no wrist past what one can do, the left hand on the left", id => {
    const kind = vehicleKind(id), rig = buildRig(kind, 0), body = new DriverBody(me);
    body.calibrate();
    const parts = cabinOf(rig, kind.category), script = seatedScript(parts.cabin, personOf(me)), s = newSample();
    let k7 = 7;
    const steer = new SteeringHands(() => ((k7 = (k7 * 16807) % 2147483647) / 2147483647));
    const joints = [0, 1].map(i => FINGERS.flatMap(f => [1, 2, 3].map(j => me.bone(`${f}_0${j}_${i ? "r" : "l"}`)!)));
    const was = joints.map(js => js.map(() => new THREE.Quaternion())), at = [new THREE.Vector3(), new THREE.Vector3()], now = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Vector3();
    const most = { finger: 0, hand: 0, bend: 0, side: 0 }, sum = { bend: 0, n: 0 };
    for (let n = 0; n < 60 * 13; n++) {
      const t = n * DT, w = t < 1 ? 0 : t < 3 ? (t - 1) * 2.2 : t < 4 ? 4.4 : t < 7.5 ? 4.4 - (t - 4) * 2.4 : t < 9.2 ? -4 + (t - 7.5) * (4 / 1.7) : 0;
      rig.steering.set(w); steer.update(w, DT, 8);
      script.sample(1, s); s.tilt.set(0, 0); s.twist = 0;
      body.pose(DT, rig, parts, s, { wheel: w, hands: steer, throttle: 0.2, brake: 0, look: 0, nod: 0, horn: 0, shift: 0, flash: 0 });
      me.root.updateMatrixWorld(true);
      for (const i of [0, 1] as const) {
        const h = me.bone(`hand_${i ? "r" : "l"}`)!, f = me.bone(`lowerarm_${i ? "r" : "l"}`)!;
        h.getWorldPosition(now);
        joints[i]!.forEach((j, k) => { if (n > 5) most.finger = Math.max(most.finger, j.quaternion.angleTo(was[i]![k]!)); was[i]![k]!.copy(j.quaternion); });
        if (n > 5) most.hand = Math.max(most.hand, now.distanceTo(at[i]!));
        at[i]!.copy(now);
        const d = now.clone().sub(f.getWorldPosition(e)).normalize().applyQuaternion(h.getWorldQuaternion(q).invert());
        const bend = Math.abs(Math.atan2(d.x, d.y)) * deg, side = Math.abs(Math.atan2(d.z, d.y)) * deg;
        if (n > 20) { if (process.env.SAY && (bend > 48 || side > 32) && n % 4 === 0) console.log(id, i, t.toFixed(2), w.toFixed(1), bend.toFixed(0), side.toFixed(0), JSON.stringify(steer.hand(i))); most.bend = Math.max(most.bend, bend); most.side = Math.max(most.side, side); sum.bend += bend; sum.n++; }
      }
      // (straight ahead: each on its own side, its thumb up)
      if (t < 1 && n > 5) {
        const l = me.bone("hand_l")!, r = me.bone("hand_r")!, c = rig.steering.center.clone().applyMatrix4(rig.root.matrixWorld);
        expect(l.getWorldPosition(now).x).toBeGreaterThan(c.x + 0.08); expect(r.getWorldPosition(now).x).toBeLessThan(c.x - 0.08);
        for (const b of [l, r]) expect(now.set(0, 0, 1).applyQuaternion(b.getWorldQuaternion(q)).y).toBeGreaterThan(0.3);
      }
    }
    if (process.env.SAY) console.log(id, JSON.stringify(most), "mean bend", (sum.bend / sum.n).toFixed(0));
    expect(handsOf(me)).toBeDefined();
    expect(most.finger).toBeLessThan(0.28);
    expect(most.hand).toBeLessThan(0.07);
    expect(most.bend).toBeLessThan(50);
    expect(most.side).toBeLessThan(30);
  });
});

describe("a hand on the gear lever", () => {
  it.each(MODELS.filter(m => LEVERS[m.id]).map(m => m.id))("%s: the lever's where it's said to be, and in the driver's hand", id => {
    const kind = vehicleKind(id), rig = buildRig(kind, 0), body = new DriverBody(me), knob = rig.lever!;
    rig.root.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(knob.clone().setY(knob.y + 0.1), new THREE.Vector3(0, -1, 0), 0, 0.3);
    rig.root.traverse(o => { ray.layers.mask |= o.layers.mask; });
    const under = ray.intersectObject(rig.root, true).find(h => h.object.visible);
    expect(Math.abs(under!.point.y - knob.y), "the knob's top").toBeLessThan(0.025);
    body.calibrate();
    const parts = cabinOf(rig, kind.category), script = seatedScript(parts.cabin, personOf(me)), s = newSample(), steer = new SteeringHands(() => 0.5);
    for (let n = 0; n < 40; n++) { script.sample(1, s); body.pose(1 / 60, rig, parts, s, { wheel: 0, hands: steer, throttle: 0, brake: 1, look: 0, nod: 0, shift: 1 }); }
    me.root.updateMatrixWorld(true);
    // (the middle of the palm's end of the fingers over it)
    const p = me.bone("middle_01_r")!.getWorldPosition(new THREE.Vector3()), off = p.distanceTo(knob);
    if (process.env.SAY) console.log(id, "knob", (under!.point.y - knob.y).toFixed(3), "hand", off.toFixed(3));
    expect(off, "the hand").toBeLessThan(0.075);
    expect(me.bone("middle_01_r")!.getWorldPosition(p).y).toBeGreaterThan(knob.y - 0.02);
  });
});

/** how far a wrist is bent (up or down) and sideways, degrees */
const wristOf = (side: "l" | "r"): { bend: number; side: number } => {
  const h = me.bone(`hand_${side}`)!, f = me.bone(`lowerarm_${side}`)!, d = h.getWorldPosition(new THREE.Vector3()).sub(f.getWorldPosition(new THREE.Vector3())).normalize().applyQuaternion(h.getWorldQuaternion(new THREE.Quaternion()).invert());
  return { bend: Math.abs(Math.atan2(d.x, d.y)) * 180 / Math.PI, side: Math.abs(Math.atan2(d.z, d.y)) * 180 / Math.PI };
};

describe("a hand on the door's pull", () => {
  it.each(MODELS.filter(m => m.format === "model").map(m => m.id))("%s: the door pulled to from the seat, the wrist no further round than one goes", id => {
    const kind = vehicleKind(id), rig = buildRig(kind, 0), parts = cabinOf(rig, kind.category);
    if (!rig.door || !parts.gripIn) return;
    const body = new DriverBody(me); body.calibrate();
    const script = seatedScript(parts.cabin, personOf(me)), s = newSample(), steer = new SteeringHands(() => 0.5), most = { bend: 0, side: 0 };
    for (let n = 0; n <= 40; n++) {
      rig.door.open(0.5 * (1 - n / 40)); rig.root.updateMatrixWorld(true);
      script.sample(1, s); s.hands.lIn = 1; s.hands.lWheel = 0;
      body.pose(1 / 60, rig, parts, s, { wheel: 0, hands: steer, throttle: 0, brake: 1, look: 0, nod: 0 });
      me.root.updateMatrixWorld(true);
      const w = wristOf("l");
      if (n > 2) { most.bend = Math.max(most.bend, w.bend); most.side = Math.max(most.side, w.side); }
      if (process.env.SAY && n % 10 === 0) console.log(id, "pull", n, w.bend.toFixed(0), w.side.toFixed(0));
    }
    expect(most.bend).toBeLessThan(45);
    expect(most.side).toBeLessThan(36);
  });
});
