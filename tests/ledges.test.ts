import * as THREE from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Controls } from "../src/engine/core/Input";
import { findDrop } from "../src/engine/player/Hang";
import type { Player } from "../src/engine/player/Player";
import { Ledges } from "../src/game/body/Ledges";
import { actAssets, Bench, STEP } from "./helpers/bench";
import { seeded } from "./helpers/puppets";

/** Over an edge and hanging from it: down over a 3.2 m platform's (its edge at z = 0, from x = 47 to 53), along it, up again, or let go. */
let b: Bench;
beforeAll(async () => { vi.spyOn(Math, "random").mockImplementation(seeded(4)); b = await Bench.make(await actAssets(["jump", "traversal", "ragdoll", "slide", "idle-relaxed"])); }, 120000);
const at = (p: Player, n: string) => p.character.bone(n)!.getWorldPosition(new THREE.Vector3());

function up(x = 50, breath = Infinity) {
  const p = b.start(x, -0.6, 0, 3.22), taps = new Set<string>(), prompts = new Map<string, { act: () => void }>(), drops: number[] = [];
  const l = new Ledges({
    input: { padTapped: (k: string) => taps.has(k), tapped: () => false, lastDevice: "controller" } as never, player: p,
    prompt: (k, q) => { if (q) prompts.set(k, q); else prompts.delete(k); }, toast: () => {}, tire: n => (breath -= n) > 0, dropped: (_x, y) => drops.push(y),
  });
  const fast: number[] = [], was = new THREE.Vector3().copy(p.character.root.position);
  /** `secs` with the stick this way (in the world), or until */
  const go = (secs: number, x = 0, z = 0, jump = false, until?: () => boolean) => {
    for (let t = 0; t < secs; t += STEP) {
      const ctl = { moveX: 0, moveY: 0, aim: 0, jump, punch: false, crouch: false, sprint: false, dash: false } as unknown as Controls;
      const k = l.update(STEP, STEP, !p.active && !p.traverse, ctl, { x, z });
      taps.clear(); jump = false;
      b.tick(k ? { x: k.x, z: k.z, face: true, aimYaw: k.yaw } : { x, z, jump: ctl.jump });
      const q = p.character.root.position; fast.push(q.distanceTo(was) / STEP); was.copy(q);
      if (until?.()) return true;
    }
    return !until;
  };
  return { p, l, go, taps, prompts, fast, drops };
}
const over = (g: ReturnType<typeof up>) => { g.go(0.8); g.prompts.get("ledge")!.act(); expect(g.go(5, 0, 0, false, () => !!g.p.hang?.move.hanging)).toBe(true); g.go(0.4); };

describe("the edge", () => {
  it("is found stood at it and facing out; not from further back, nor over a low one, nor facing along it", () => {
    const foot = new THREE.Vector3(50, 3.2, -0.6);
    const d = findDrop(b.sense, foot, 0, 1, 1.8)!;
    expect(d.ledge.edge.z).toBeCloseTo(0, 2); expect(d.ledge.edge.y).toBeCloseTo(3.2, 2); expect(d.deep).toBeCloseTo(3.2, 1); expect(d.ledge.normal.z).toBeCloseTo(1, 3);
    expect(findDrop(b.sense, foot.clone().setZ(-2), 0, 1, 1.8)).toBe(null);
    expect(findDrop(b.sense, foot, 1, 0, 1.8)).toBe(null);
    expect(findDrop(b.sense, new THREE.Vector3(40, 1.5, -0.6), 0, 1, 1.8)).toBe(null);
  });
});

describe("hanging", () => {
  it("down over it: turned round, let down with no leap, and there by his hands with his feet off the ground", () => {
    const g = up(), { p } = g;
    over(g);
    expect(Math.max(...g.fast)).toBeLessThan(4.5);
    for (const h of ["hand_l", "hand_r"]) { const w = at(p, h); expect(w.y, h).toBeGreaterThan(3.0); expect(w.y, h).toBeLessThan(3.42); expect(Math.abs(w.z), h).toBeLessThan(0.25); }
    // (laid on the top, neither over it nor in it: the clip's hands were 5 to 18 cm up in the air)
    for (const h of ["hand_l", "hand_r", "middle_01_l", "middle_01_r", "middle_03_l", "middle_03_r"]) { const y = at(p, h).y - 3.2; expect(y, h).toBeGreaterThan(-0.01); expect(y, h).toBeLessThan(0.045); }
    expect(at(p, "Head").y).toBeLessThan(3.45); expect(at(p, "pelvis").z).toBeGreaterThan(0.12);
    for (const f of ["foot_l", "foot_r"]) { expect(at(p, f).y, f).toBeGreaterThan(0.4); expect(at(p, f).y, f).toBeLessThan(2.4); }
    const y = p.character.root.position.y; g.go(2); expect(Math.abs(p.character.root.position.y - y)).toBeLessThan(0.02);
  }, 60000);

  it("along it hand over hand, a hand always on the edge, and no further than it goes; then up on top, where he is by then", () => {
    const g = up(51.5), { p } = g;
    over(g);
    const x0 = p.character.root.position.x, held: number[] = [];
    const was = [at(p, "hand_l"), at(p, "hand_r")];
    for (let i = 0; i < 240; i++) { g.go(STEP, 1, 0); const now = [at(p, "hand_l"), at(p, "hand_r")]; held.push(Math.min(...now.map((h, k) => h.distanceTo(was[k]!)))); was.splice(0, 2, ...now); }
    const x = p.character.root.position.x;
    expect(x - x0).toBeGreaterThan(0.7); expect(x).toBeLessThan(53 - 0.25);
    expect(Math.max(...held)).toBeLessThan(0.012);
    g.go(0.5, 0, 0);
    expect(g.go(4, 0, 0, true, () => !p.traverse)).toBe(true);
    g.go(0.5);
    expect(p.hang).toBe(null); expect(p.character.root.position.y).toBeCloseTo(3.2, 1); expect(p.character.root.position.z).toBeLessThan(-0.1); expect(Math.abs(p.character.root.position.x - x)).toBeLessThan(0.4);
  }, 60000);

  it("let go with B, or when his arms are done: down to the ground below, on his feet", () => {
    for (const tired of [false, true]) {
      const g = up(49, tired ? 8 : Infinity), { p } = g;
      over(g);
      if (!tired) g.taps.add("B");
      expect(g.go(4, 0, 0, false, () => !p.hang), `tired ${tired}`).toBe(true);
      expect(g.drops.length).toBe(1);
      expect(g.go(3, 0, 0, false, () => p.body.ground === "ground")).toBe(true);
      g.go(1.5);
      expect(p.character.root.position.y).toBeLessThan(0.1); expect(p.character.root.position.z).toBeGreaterThan(0.1); expect(p.active).toBeFalsy(); expect(at(p, "Head").y).toBeGreaterThan(1.3);
    }
  }, 60000);

  it("on the way up a high wall, B stops him hanging; knocked off it, or put somewhere else, he isn't on it any more", () => {
    const g = up(), p = b.start(30, 4.3, 0);
    void g;
    const taps = new Set<string>(), l = new Ledges({ input: { padTapped: (k: string) => taps.has(k), tapped: () => false, lastDevice: "controller" } as never, player: p, prompt: () => {}, toast: () => {}, tire: () => true });
    b.hold(0.3); b.tick({ jump: true });
    expect(p.traverse?.hangs).toBe(true);
    taps.add("B");
    l.update(STEP, STEP, false, {} as Controls, { x: 0, z: 0 });
    expect(p.hang).toBeTruthy();
    b.hold(1.5);
    expect(p.hang!.move.hanging).toBe(true); expect(p.character.root.position.y).toBeLessThan(1.2);
    p.respawn(new THREE.Vector3(0, 0.02, 0));
    b.hold(0.5);
    expect(p.hang).toBe(null); expect(p.character.root.position.y).toBeLessThan(0.05);
  }, 60000);
});
