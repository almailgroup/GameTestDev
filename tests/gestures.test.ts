import * as THREE from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { ArmAct } from "../src/engine/animation/Manners";
import type { Player } from "../src/engine/player/Player";
import { crosses, GESTURES } from "../src/game/body/Gestures";
import { actAssets, Bench } from "./helpers/bench";
import { seeded } from "./helpers/puppets";

let b: Bench;
beforeAll(async () => { vi.spyOn(Math, "random").mockImplementation(seeded(9)); b = await Bench.make(await actAssets()); }, 120000);
const at = (p: Player, n: string) => p.character.bone(n)!.getWorldPosition(new THREE.Vector3());
/** each act held in the middle of it, facing +z (his right hand's on −x) */
function held(act: ArmAct): Player { const p = b.start(0, 0); b.hold(1.5); p.manners.start(act, 6); b.hold(1.6); return p; }

describe("gestures", () => {
  it("knows who's stopped for him: he's crossing close in front, not beside or behind", () => {
    const car = { x: 0, z: 0, yaw: 0 };
    expect(crosses(car, { x: 0.5, z: 3.5 })).toBe(true);
    expect(crosses(car, { x: 2.5, z: 1 })).toBe(false);
    expect(crosses(car, { x: 0, z: -4 })).toBe(false);
    expect(crosses(car, { x: 0, z: 9 })).toBe(false);
    expect(crosses({ x: 0, z: 0, yaw: Math.PI / 2 }, { x: 4, z: 0 })).toBe(true);
  });
  it("each has a name and a picture, and no two are the same", () => { expect(new Set(GESTURES.map(g => g.name)).size).toBe(GESTURES.length); for (const g of GESTURES) expect(g.icon).toContain("<"); });

  it("out of breath: bent over, a hand by each knee", () => {
    const p = held("knees"), head = at(p, "Head");
    expect(head.z).toBeGreaterThan(at(p, "pelvis").z + 0.25);
    // (the wrist lies on the thigh, in its lower half: the hand then reaches the knee)
    for (const s of ["l", "r"]) {
      const hip = at(p, `thigh_${s}`), knee = at(p, `calf_${s}`), hand = at(p, `hand_${s}`), leg = new THREE.Line3(hip, knee), on = leg.closestPointToPoint(hand, true, new THREE.Vector3());
      expect(on.distanceTo(hand), s).toBeLessThan(0.15); expect(leg.closestPointToPointParameter(hand, false), s).toBeGreaterThan(0.45);
    }
  });
  it("a shrug has both hands out to the sides, palms up; the watch is brought up in front with the left alone", () => {
    const p = held("shrug"), l = at(p, "hand_l"), r = at(p, "hand_r");
    expect(l.x).toBeGreaterThan(0.25); expect(r.x).toBeLessThan(-0.25);
    expect(Math.abs(l.y - r.y)).toBeLessThan(0.08);
    const q = held("watch"), w = at(q, "hand_l"), other = at(q, "hand_r");
    expect(w.y).toBeGreaterThan(1.05); expect(w.z).toBeGreaterThan(0.15); expect(Math.abs(w.x)).toBeLessThan(0.2);
    expect(other.y).toBeLessThan(1);
  });
  it("against the dust the arm's before the face", () => {
    const p = held("shield"), h = at(p, "hand_r"), head = at(p, "Head");
    expect(Math.abs(h.y - head.y)).toBeLessThan(0.25); expect(h.z).toBeGreaterThan(head.z + 0.03);
  });
  it("lets go gently when he's to be off, and leaves nothing bent", () => {
    const p = held("knees");
    p.manners.drop(); b.hold(1);
    expect(p.manners.busy).toBe(false);
    expect(at(p, "Head").y).toBeGreaterThan(1.5);
  });
});
