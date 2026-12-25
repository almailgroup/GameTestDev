import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import type { MoveIntent } from "../src/engine/player/Player";
import { findLedge } from "../src/engine/player/Mantle";
import { staticSense } from "../src/engine/player/senseStatic";
import { StaticProbe } from "../src/engine/vehicle/probe";
import { actAssets, Bench } from "./helpers/bench";

/**
 * A wall stops whoever walks into it (engine/motion/Against.ts, WallAhead.ts), and a wall is climbed by whoever
 * asks to, or runs at it if it's low (Traversal.ts): the two go together.
 */
let b: Bench;
beforeAll(async () => { b = await Bench.make(await actAssets()); }, 60000);

type Inner = { against: { standing: boolean; face: unknown }; move: { heading: number }; mantle: { auto: boolean } };
const inner = () => b.p as unknown as Inner;
const FACE = 5, Z = () => b.p.character.root.position.z - FACE;
/** a lane's start with the game's own way of finding what's solid */
function start(lane: number, back: number, heading = 0): void {
  const probe = new StaticProbe(b.world, true);
  b.start(lane, FACE - back, heading).sense = staticSense((from, dir, far) => probe.cast(from, dir, far), () => 0);
  b.hold(0.3, {}, "settle");
}
const F = { x: 0, z: 1 };

describe("stood at a wall", () => {
  it("the button takes him up it or over it that same frame, stick held or let go, whichever way he'd been turned", () => {
    for (const lane of [10, 20, 30, 70]) for (const [how, back, heading, ang, mode] of [["straight", 2, 0, 0, "walk"], ["at a run", 2, 0, 0, "run"], ["side on", 0.4, 1.57, 0, "walk"], ["his back to it", 0.4, 3.1, 0, "walk"], ["along it, sent into it", 1, 1.05, 1.05, "walk"]] as const) for (const held of [true, false]) {
      // (gone along it and then let go: he faces along it, and isn't sent at anything)
      if (ang && !held) continue;
      start(lane - (ang ? 1.2 : 0), back, heading);
      // (not by himself, at a run)
      const p = inner(); p.mantle = { ...p.mantle, auto: false };
      const to: Partial<MoveIntent> = { x: Math.sin(ang), z: Math.cos(ang), mode };
      b.hold(1.6, to, "into");
      const what = `${lane}, ${how}, ${held ? "held" : "let go"}`;
      expect(b.p.action, what).not.toBe("mantle");
      expect(Z(), what).toBeGreaterThan(-0.45); expect(Z(), what).toBeLessThan(-0.2);
      if (!ang) expect(p.against.standing, what).toBe(true);
      const on = held ? to : {}, yaw = () => { const v = new THREE.Vector3(0, 0, 1).applyQuaternion(b.p.character.root.quaternion); return Math.atan2(v.x, v.z); };
      b.tick({ ...on, jump: true });
      expect(b.p.action, what).toBe("mantle");
      // (turned to it as he sets off, not between one frame and the next)
      let was = yaw(), turn = 0;
      b.hold(4, on, "up", () => { const y = yaw(); turn = Math.max(turn, Math.abs(Math.atan2(Math.sin(y - was), Math.cos(y - was)))); was = y; return b.p.action !== "mantle"; });
      expect(turn, what).toBeLessThan(0.22);
      // what he was stopped by is behind him, or under him: not in his way any more
      expect(p.against.face, what).toBeNull();
      const from = Z();
      let stood = 0;
      b.hold(0.6, on, "after", () => { if (p.against.standing) stood++; return false; });
      expect(stood, what).toBe(0);
      if (held) expect(Z() - from, what).toBeGreaterThan(ang ? 0.15 : 0.3);
      expect(b.p.character.root.position.y, what).toBeGreaterThan(lane === 10 ? -0.02 : lane === 70 ? 0.5 : 0.95);
    }
  }, 120000);

  it("walked into, a low wall and a step stop him, however long he goes on at it; run at, from as near as you like, he goes over", () => {
    for (const lane of [10, 70]) for (const back of [0.8, 1.2, 2, 3]) {
      start(lane, back);
      b.hold(3, { ...F, mode: "walk" }, "walk");
      expect(b.frames.some(f => f.action === "mantle")).toBe(false);
      expect(inner().against.standing).toBe(true);
      expect(Z()).toBeLessThan(-0.2);
      for (const mode of ["run", "sprint"] as const) {
        start(lane, back);
        let stood = 0;
        b.hold(3, { ...F, mode }, "run", () => { if (inner().against.standing) stood++; return b.p.action === "mantle"; });
        expect(b.p.action, `${lane} ${mode} from ${back}`).toBe("mantle");
        expect(stood).toBe(0);
        b.hold(2.5, { ...F, mode }, "on");
        expect(Z()).toBeGreaterThan(1);
      }
    }
  }, 120000);

  it("no ray is cast twice in a frame, walking up to things, running over them and falling off the far side; in the open there are few", () => {
    const P = StaticProbe.prototype as unknown as { cast: (a: THREE.Vector3, d: THREE.Vector3, far: number) => number | null }, real = P.cast;
    const now = new Set<string>();
    let twice = 0, cast = 0;
    P.cast = function (a, d, far) { const k = `${a.x},${a.y},${a.z},${d.x},${d.y},${d.z}`; if (now.has(k)) twice++; now.add(k); cast++; return real.call(this, a, d, far); };
    try {
      for (const lane of [10, 20, 70, 0]) for (const mode of ["walk", "run", "sprint"] as const) for (const back of [0.8, 3]) {
        start(lane, back);
        cast = 0; now.clear();
        const n = b.hold(3, { ...F, mode }, "go", () => { now.clear(); return false; });
        expect(twice, `${lane} ${mode} ${back}`).toBe(0);
        // (nothing there: the look a pace ahead every frame, and further for something to climb a few times a second)
        if (lane === 0) expect(cast / n).toBeLessThan(6.5);
      }
    } finally { P.cast = real; }
  }, 120000);

  it("steep steps aren't a low wall to go over: run at, he goes up them", () => {
    // 19 cm up for every 25 along, nothing but their faces, as the country's are
    const v: number[] = [], quad = (z0: number, y0: number, z1: number, y1: number) => v.push(86, y0, z0, 86, y1, z1, 94, y1, z1, 86, y0, z0, 94, y1, z1, 94, y0, z0);
    let y = 0, z = 5;
    for (let i = 0; i < 12; i++) { quad(z, y, z + 0.001, y + 0.19); quad(z + 0.001, y + 0.19, z + 0.25, y + 0.19); y += 0.19; z += 0.25; }
    quad(z, y, z + 10, y);
    b.world.addMesh(v);
    b.world.step(1 / 60);
    const probe = new StaticProbe(b.world, true), sense = staticSense((from, dir, far) => probe.cast(from, dir, far), () => 0);
    let seen = 0;
    for (let back = 0.05; back < 1.5; back += 0.05) {
      if (sense(new THREE.Vector3(90, 0.3, 5 - back), new THREE.Vector3(0, 0, 1), 2)) seen++;
      expect(findLedge(sense, new THREE.Vector3(90, 0, 5 - back), new THREE.Vector3(0, 0, 1), 1.8, 0.3, undefined, undefined, 1.2)?.kind, `from ${back.toFixed(2)} m`).not.toBe("vault");
    }
    expect(seen).toBeGreaterThan(25);
  });
});
