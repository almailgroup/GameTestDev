import * as THREE from "three";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { type HandAngles, type HandShape, LEAST, MOST, shapesOf } from "../src/engine/animation/HandShape";
import { Touching } from "../src/engine/animation/Grasp";
import { PhoneHold, slab } from "../src/engine/animation/PhoneHold";
import { Character } from "../src/engine/character/Character";
import { playerBody } from "../src/engine/character/people/player";
import { personFor } from "../src/engine/character/people/look";
import { LIT, PHONE } from "../src/engine/phone/body";
import { Phone } from "../src/engine/phone/Phone";
import { SCREEN } from "../src/engine/phone/PhoneUI";
import { kitAssets } from "./helpers/kitPerson";
import { fakePage } from "./helpers/phone";

/** A phone in the hand: every finger on it and none in it, and a thumb that goes where it's told. */
vi.setConfig({ testTimeout: 120000 });

let me: Character, small: Character, her: Character;
beforeAll(async () => {
  const kit = await kitAssets(), body = playerBody("dishdasha", 1459, true);
  [me, her, small] = [new Character(kit, body), new Character(kit, personFor(7, { place: "street", hour: 17, dress: "abaya" } as never)), new Character(await kitAssets(true), body)];
  me.showDetail(0); her.showDetail(0); small.showDetail(0);
}, 240000);
const phone = slab(PHONE), mm = (v: number) => v * 1000;

/** how near this hand's fingers and palm come to the phone, mm (less than nothing: in it) */
function nearness(hand: HandShape, scale: number, h: PhoneHold, a: HandAngles) {
  const t = new Touching(hand, scale, phone);
  hand.pose(a);
  t.at.copy(h.hold.at); t.turn.copy(h.hold.turn);
  return { t, fingers: [0, 1, 2, 3, 4].map(f => mm(Math.min(...[0, 1, 2].map(j => t.least(hand.all[f * 3 + j]!))))), palm: mm(t.least(hand.palm)) };
}
const people = [["his", () => me], ["hers", () => her], ["his, on a phone", () => small]] as const;

describe("a phone in the hand", () => {
  for (const [name, who] of people) for (const side of [1, 0] as const) it(`${name}, ${side ? "right" : "left"}: the fingers on it, none in it, each joint within what it can do`, () => {
    const c = who(), hand = shapesOf(c)![side], h = new PhoneHold(hand, c.scale, PHONE), a = h.hold.angles.slice() as HandAngles;
    h.thumbAt((side ? 0.56 : -0.56) * PHONE.w, 0.2 * PHONE.h, 0, a);
    a.forEach((v, i) => { expect(v, `joint ${i}`).toBeGreaterThanOrEqual(LEAST[i]! - 1e-4); expect(v, `joint ${i}`).toBeLessThanOrEqual(MOST[i]! + 1e-4); });
    const { fingers, palm, t } = nearness(hand, c.scale, h, a);
    if (process.env.SAY) console.log(name, side, fingers.map(v => v.toFixed(1)).join(" "), "palm", palm.toFixed(1));
    for (const f of fingers.slice(0, 4)) { expect(f).toBeLessThan(2); expect(f).toBeGreaterThan(-1.5); }
    expect(fingers[4]!).toBeGreaterThan(-1.5); expect(Math.abs(palm)).toBeLessThan(3);
    // nothing in front of the lit screen: not the fingers' ends, nor the waiting thumb
    for (const part of hand.all) for (const s of part) { const p = hand.sample(s, new THREE.Vector3()).multiplyScalar(t.scale).applyQuaternion(t.turn).add(t.at); if (p.z > PHONE.d / 2) expect(Math.abs(p.x)).toBeGreaterThan(LIT.w / 2 - 0.0015); }
  });

  for (const [name, who] of people) it(`${name}: the thumb touches what it's sent to, wherever it can reach, and is never in the glass`, () => {
    const c = who(), hand = shapesOf(c)![1], h = new PhoneHold(hand, c.scale, PHONE), a = h.hold.angles.slice() as HandAngles, said: string[] = [];
    let deep = 0, high = 0;
    for (const y of [-0.4, -0.3, -0.2, -0.1, 0, 0.1, 0.2]) for (const x of [0.4, 0.3, 0.1, -0.1, -0.3]) for (const press of [0, 0.5, 1]) {
      h.thumbAt(x * PHONE.w, y * PHONE.h, press, a);
      a.forEach((v, i) => { expect(v).toBeGreaterThanOrEqual(LEAST[i]! - 1e-4); expect(v).toBeLessThanOrEqual(MOST[i]! + 1e-4); });
      const n = nearness(hand, c.scale, h, a).fingers[4]!;
      deep = Math.max(deep, -n);
      // (as far as a thumb goes from down there: not the far top corner)
      if (press === 1 && x > -0.2 && y > -0.35) high = Math.max(high, n);
      if (press === 1) said.push(n.toFixed(1));
    }
    if (process.env.SAY) console.log(name, "deep", deep.toFixed(1), "high", high.toFixed(1), said.join(" "));
    expect(deep).toBeLessThan(1.5); expect(high).toBeLessThan(2);
  });
});

describe("the phone taken out, used and put away", () => {
  beforeEach(() => { vi.stubGlobal("document", fakePage()); vi.stubGlobal("Path2D", class {}); });
  afterEach(() => vi.unstubAllGlobals());
  it("nothing jumps from one frame to the next, the wrist stays within what a wrist does, and the thumb goes there and back", () => {
    const p = new Phone(new THREE.Scene(), { append() {} } as never), hand = me.bone("hand_r")!, tip = me.bone("thumb_03_r")!, flat = shapesOf(me)![1].wrist;
    const made: [THREE.Object3D, THREE.Quaternion][] = [];
    me.root.traverse(o => { if ((o as THREE.Bone).isBone) made.push([o, o.quaternion.clone()]); });
    let clock = 0;
    vi.spyOn(performance, "now").mockImplementation(() => clock * 1000);
    p.warm(new THREE.Scene(), new THREE.PerspectiveCamera(), me);
    const joints = ["index", "middle", "ring", "pinky", "thumb"].flatMap(f => [1, 2, 3].map(j => me.bone(`${f}_0${j}_r`)!));
    const was = joints.map(b => b.quaternion.clone()), at = new THREE.Vector3(), before = new THREE.Vector3();
    let first = true, most = 0, far = 0, bend = 0, side = 0;
    const run = (s: number, each?: () => void) => {
      for (let i = 0; i < Math.round(s * 60); i++) {
        clock += 1 / 60;
        // (the clip has the body as it was, each frame)
        made.forEach(([b, q]) => b.quaternion.copy(q));
        p.pose(me, 1 / 60); each?.();
        joints.forEach((b, n) => { const by = b.quaternion.angleTo(was[n]!); if (!first && by > most) { most = by; if (process.env.SAY && by > 0.25) console.log(b.name, clock.toFixed(2), by.toFixed(2)); } was[n]!.copy(b.quaternion); });
        hand.getWorldPosition(at); if (!first) far = Math.max(far, at.distanceTo(before)); before.copy(at); first = false;
        if (p.shown) { const e = new THREE.Euler().setFromQuaternion(hand.quaternion.clone().premultiply(flat.clone().invert()), "YXZ"); if (process.env.SAY === "2" && (Math.abs(e.x) > 0.45 || Math.abs(e.z) > 0.6)) console.log(clock.toFixed(2), "bend", (e.z * 57.3).toFixed(0), "side", (e.x * 57.3).toFixed(0), "turn", (e.y * 57.3).toFixed(0)); bend = Math.max(bend, Math.abs(e.z)); side = Math.max(side, Math.abs(e.x)); }
      }
    };
    p.takeOut();
    run(3);
    if (process.env.SAY) console.log("held", new THREE.Euler().setFromQuaternion(hand.quaternion.clone().premultiply(flat.clone().invert()), "YXZ").toArray().slice(0, 3).map(v => ((v as number) * 57.3).toFixed(0)).join(" "), "elbow", me.root.worldToLocal(me.bone("lowerarm_r")!.getWorldPosition(new THREE.Vector3())).toArray().map(v => v.toFixed(2)).join(" "), "shoulder", me.root.worldToLocal(me.bone("upperarm_r")!.getWorldPosition(new THREE.Vector3())).toArray().map(v => v.toFixed(2)).join(" "), "wrist", me.root.worldToLocal(hand.getWorldPosition(new THREE.Vector3())).toArray().map(v => v.toFixed(2)).join(" "));
    if (process.env.SAY) console.log("out: a joint's most", most.toFixed(3), "the wrist's", far.toFixed(3), "bend", (bend * 57.3).toFixed(0), "side", (side * 57.3).toFixed(0));
    expect(most).toBeLessThan(0.35); expect(far).toBeLessThan(0.05);
    const place = () => p.model.group.worldToLocal(tip.localToWorld(new THREE.Vector3(0, 0.022, 0))), rest = place();
    p.thumbTo(SCREEN.w * 0.5, SCREEN.h * 0.5, true); run(0.4);
    const on = place();
    expect(Math.abs(on.x)).toBeLessThan(0.02); expect(on.x).toBeLessThan(rest.x - 0.02);
    p.thumbTo(SCREEN.w * 0.8, SCREEN.h * 0.75, true); run(0.4);
    expect(place().x).toBeGreaterThan(on.x + 0.008); expect(place().y).toBeLessThan(on.y - 0.015);
    p.thumbTo(SCREEN.w * 0.8, SCREEN.h * 0.75, false); run(1.6);
    expect(place().distanceTo(rest)).toBeLessThan(0.002);
    p.putAway(); run(3);
    expect(p.shown).toBe(false);
    if (process.env.SAY) console.log("all: a joint's most", most.toFixed(3), "the wrist's", far.toFixed(3), "bend", (bend * 57.3).toFixed(0), "side", (side * 57.3).toFixed(0));
    expect(most).toBeLessThan(0.35); expect(far).toBeLessThan(0.06); expect(bend).toBeLessThan(1.05); expect(side).toBeLessThan(0.61);
  });
});
