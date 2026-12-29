import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { phoneShape } from "../src/engine/animation/phone";
import { LIT, PHONE } from "../src/engine/phone/body";
import { Phone } from "../src/engine/phone/Phone";
import type { Player } from "../src/engine/player/Player";
import { actAssets, Bench } from "./helpers/bench";
import { fakePage } from "./helpers/phone";
import { seeded } from "./helpers/puppets";

/** The player has one phone: the one he uses is the one he reads standing about; everybody else has a light one of the same size. */
type Inside = { phone: THREE.Mesh | null; phoneFor: number; idleBreak: { name: string; end: number } | null; bearing: { doing: string | null } };
let b: Bench, p: Player, phone: Phone;
beforeEach(async () => {
  vi.spyOn(Math, "random").mockImplementation(seeded(5));
  vi.stubGlobal("document", fakePage()); vi.stubGlobal("Path2D", class {});
  b = await Bench.make(await actAssets()); p = b.start(0, 0);
  phone = new Phone(new THREE.Scene(), { append() {} } as never);
  p.showsPhone = (hand, s) => phone.reading(hand, s);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const at = (n: string) => p.character.bone(n)!.getWorldPosition(new THREE.Vector3());
/** as the game has it, frame by frame */
const run = (s: number, each?: () => void) => { for (let i = 0; i < Math.round(s * 60); i++) { p.phoneOut = phone.out || phone.shown; b.tick(); phone.pose(p.character, 1 / 60); each?.(); } b.frames.length = 1; };
const g = () => phone.model.group;

describe("the player's one phone", () => {
  it("is the one in his left hand as he reads it standing about, its screen to his face, and away again after", () => {
    run(2);
    expect(g().visible).toBe(false);
    (p as unknown as Inside).phoneFor = 5;
    run(2.5);
    expect(g().visible).toBe(true);
    expect((p as unknown as Inside).phone).toBe(null);
    expect(g().position.distanceTo(at("hand_l"))).toBeLessThan(0.16);
    expect(new THREE.Vector3(0, 0, 1).transformDirection(g().matrixWorld).y).toBeGreaterThan(0.3);
    expect(phone.shot()).toBe(null);
    // (hidden with him, the camera close in on him)
    const cam = new THREE.PerspectiveCamera();
    phone.see(cam, false); expect(g().visible).toBe(false);
    run(5);
    expect(g().visible).toBe(false);
  });
  it("taken out while he reads it goes to the right hand, and never two are seen; nor does he fidget with it out", () => {
    run(2);
    const me = p as unknown as Inside;
    me.phoneFor = 20;
    run(2);
    phone.takeOut();
    run(2.5, () => { expect(me.phone).toBe(null); });
    expect(p.onPhone).toBe(false);
    expect(me.bearing.doing).toBe(null);
    expect(g().position.distanceTo(at("hand_r"))).toBeLessThan(0.16);
    run(60, () => { expect(p.onPhone).toBe(false); expect(me.bearing.doing).toBe(null); expect(me.idleBreak === null || me.idleBreak.end === Infinity).toBe(true); });
    phone.putAway();
    run(2.5);
    expect(g().visible).toBe(false);
  });
  it("is held with the elbow by his side, whatever the arm was doing: held out sideways it was before the screen, for the camera over his shoulder", () => {
    run(2); phone.takeOut(); run(2.5);
    const upper = p.character.bone("upperarm_r")!, out = new THREE.Quaternion();
    for (let k = 0; k < 8; k++) {
      p.phoneOut = true; b.tick();
      // (the elbow swung round to any side of him)
      upper.quaternion.premultiply(out.setFromAxisAngle(new THREE.Vector3(1, 0, 0), (k / 8) * 2 * Math.PI)); p.character.root.updateMatrixWorld(true);
      phone.pose(p.character, 1 / 60);
      const s = at("upperarm_r"), h = at("hand_r"), l = h.clone().sub(s).normalize(), e = at("lowerarm_r").sub(s);
      e.addScaledVector(l, -e.dot(l));
      expect(e.y / e.length()).toBeLessThan(-0.6);
      expect(g().position.distanceTo(h)).toBeLessThan(0.16);
    }
  });
  it("is held higher in a seat, clear of the lap, and still in the hand", () => {
    run(2); phone.takeOut(); run(2.5);
    const y = g().position.y - at("Head").y;
    phone.sat = true; run(0.2);
    expect(g().position.y - at("Head").y).toBeGreaterThan(y + 0.08);
    expect(g().position.distanceTo(at("hand_r"))).toBeLessThan(0.16);
  });
  it("is as large as everybody's light one", () => {
    const s = phoneShape(); s.computeBoundingBox();
    const size = s.boundingBox!.getSize(new THREE.Vector3());
    expect(size.x).toBeCloseTo(PHONE.w, 4); expect(size.y).toBeCloseTo(PHONE.h, 4); expect(LIT.w).toBeLessThan(size.x);
  });
});
