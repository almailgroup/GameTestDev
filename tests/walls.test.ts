import { readFileSync } from "node:fs";
import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import type { CharacterAssets } from "../src/engine/character/assets";
import { readUnrealPack } from "../src/engine/character/unrealPack";
import { EyeCam } from "../src/engine/core/EyeCam";
import { WallAhead } from "../src/engine/motion/WallAhead";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { Player, type MoveIntent } from "../src/engine/player/Player";
import { StaticProbe } from "../src/engine/vehicle/probe";
import { PLAYER, playerAssets } from "./helpers/character";

/**
 * Walking, jogging and sprinting into things: a wall, a post, a bench, backwards into a wall. They stop and stand,
 * at once, with no foot thrown anywhere in one frame and none inside what they stopped at; and a wall that was stood
 * at isn't remembered somewhere else. Each foot is looked at, every frame.
 */
const STEP = 1 / 60, UP = new THREE.Vector3(0, 1, 0), FACE = 3.8;
const LANE = { wall: -30, post: -60, bench: -90, stairs: 30, ramp: 60, open: 0 };
let assets: CharacterAssets, world: PhysicsWorld, probe: StaticProbe;
beforeAll(async () => {
  assets = await playerAssets();
  for (const g of ["idle", "walk-neutral", "run-neutral", "sprint", "poses", "idle-relaxed"]) {
    const b = readFileSync(`public/assets/characters/ue/${g}.bin`);
    for (const c of await readUnrealPack(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)) assets.clips.set(c.name, c);
  }
  world = await PhysicsWorld.create();
  world.addBox({ x: 400, y: 2, z: 400 }, { x: 0, y: -1, z: 0 }, { friction: 0.8 });
  world.addBox({ x: 12, y: 3, z: 0.4 }, { x: LANE.wall, y: 1.5, z: FACE + 0.2 });
  world.addBox({ x: 0.2, y: 3, z: 0.2 }, { x: LANE.post, y: 1.5, z: FACE + 0.1 });
  world.addBox({ x: 8, y: 0.45, z: 0.6 }, { x: LANE.bench, y: 0.225, z: FACE + 0.3 });
  // stairs (16 cm up for every 30 along) and a 40 degree ramp, as strips of triangles
  const quad = (a: number[], b: number[], c: number[], d: number[]) => [...a, ...b, ...c, ...a, ...c, ...d];
  const strip = (x: number, line: [number, number][]) => world.addMesh(line.slice(1).flatMap(([z, y], i) => { const [z0, y0] = line[i]!; return quad([x - 3, y0, z0], [x - 3, y, z], [x + 3, y, z], [x + 3, y0, z0]); }));
  const st: [number, number][] = [[-5, 0], [2, 0]]; let y = 0, z = 2;
  for (let i = 0; i < 10; i++) { y += 0.16; st.push([z + 0.001, y]); z += 0.3; st.push([z, y]); }
  st.push([30, y]);
  strip(LANE.stairs, st);
  strip(LANE.ramp, [[-5, 0], [2, 0], [6, 4 * Math.tan(40 * Math.PI / 180)], [30, 4 * Math.tan(40 * Math.PI / 180)]]);
  world.step(STEP);
  probe = new StaticProbe(world, true);
}, 60000);

interface Seen {
  /** the furthest a foot moved against the body between two frames (m), and the fastest a thigh turned about itself (degrees a second) */
  jump: number; spin: number;
  /** the furthest forward any part of a shoe got (z), the deepest a foot went under the floor (m) */
  toe: number; under: number;
  /** frames with a walking, running or sprinting loop playing while the body stood still against something */
  marched: number;
  /** frames a wall was seen ahead, and frames they stood at something */
  seen: number; stood: number;
  end: THREE.Vector3; clip: string;
  player: Player;
  more: (secs: number, ask: (t: number) => Partial<MoveIntent>) => void;
  feet: () => { z: number; y: number }[];
}
function go(x0: number, secs: number, ask: (t: number) => Partial<MoveIntent>, z0 = 0): Seen {
  let sd = 12345; Math.random = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  const p = new Player(assets, world, PLAYER, new THREE.Vector3(x0, 0, z0), 0), c = p.character, dt = STEP;
  p.sense = (from, dir, far) => { const d = probe.cast(from, dir, far); return d === null ? null : { point: from.clone().addScaledVector(dir, d), normal: Math.abs(dir.y) > 0.7 ? UP.clone() : dir.clone().negate(), distance: d }; };
  const at = (n: string) => new THREE.Vector3().setFromMatrixPosition(c.bone(n)!.matrixWorld);
  const inner = p as unknown as { wall: WallAhead; against: { standing: boolean }; move: { vx: number; vz: number } };
  const was = ["l", "r"].map(() => ({ a: new THREE.Vector3(), q: new THREE.Quaternion(), set: false }));
  let rest = 0;
  const r: Seen = { jump: 0, spin: 0, toe: -99, under: 0, marched: 0, seen: 0, stood: 0, end: c.root.position, clip: "", player: p, more, feet: () => ["l", "r"].map(s => ({ z: at(`foot_${s}`).z - c.root.position.z, y: at(`foot_${s}`).y - c.root.position.y - rest })) };
  function frame(d: Partial<MoveIntent>, measure: boolean) {
    p.control({ x: 0, z: 0, mode: "walk", jump: false, ...d });
    p.fixedStep(STEP); world.step(STEP);
    p.frame(dt, 1, (x, z, y, down) => { const g = probe.groundY(x, y, z, down); return g === null ? null : { y: g, normal: UP }; });
    c.root.updateMatrixWorld(true);
    ["l", "r"].forEach((s, i) => {
      const a = at(`foot_${s}`), b = at(`ball_${s}`), rel = a.clone().sub(c.root.position), q = c.bone(`thigh_${s}`)!.quaternion, w = was[i]!;
      if (measure && w.set) {
        r.jump = Math.max(r.jump, rel.distanceTo(w.a));
        const turn = w.q.clone().invert().multiply(q), deg = Math.abs(2 * Math.atan2(turn.y, turn.w)) * 57.3;
        r.spin = Math.max(r.spin, Math.min(deg, 360 - deg) / dt);
        const along = b.clone().sub(a).setY(0).normalize();
        r.toe = Math.max(r.toe, a.z, b.z + along.z * 0.075);
        r.under = Math.max(r.under, rest - (a.y - c.root.position.y));
      }
      w.a.copy(rel); w.q.copy(q); w.set = true;
    });
    if (!measure) return;
    if (inner.wall.face) r.seen++;
    if (inner.against.standing) { r.stood++; if (/_Loop_[FB]/.test(c.playing) && !/Idle/.test(c.playing)) r.marched++; }
    r.clip = c.playing;
  }
  function more(s: number, a: (t: number) => Partial<MoveIntent>) { for (let i = 0; i < s * 60; i++) frame(a(i * dt), true); }
  for (let i = 0; i < 36; i++) frame({}, false);
  rest = Math.min(at("foot_l").y, at("foot_r").y) - c.root.position.y;
  more(secs, ask);
  return r;
}
const ahead = (mode: MoveIntent["mode"]) => () => ({ x: 0, z: 1, mode });

describe("walking into things", () => {
  it("a wall, at a walk: stops and stands at once, no foot thrown, no toe in it", () => {
    const r = go(LANE.wall, 6, ahead("walk"));
    expect(r.end.z).toBeGreaterThan(FACE - 0.7);
    expect(r.stood).toBeGreaterThan(60);
    // (77 frames of the walk's loop on the spot before, and then a foot 20 cm forward in one frame)
    expect(r.marched).toBeLessThan(10);
    expect(r.jump).toBeLessThan(0.085);
    expect(r.toe).toBeLessThan(FACE + 0.04);
    expect(r.under).toBeLessThan(0.02);
    expect(r.clip).toMatch(/Idle/);
    r.player.dispose();
  }, 60000);

  it("at a jog and flat out: the same, with no leg thrown out behind", () => {
    const jog = go(LANE.wall, 5, ahead("sprint")), dash = go(LANE.wall, 5, ahead("dash"), -6);
    for (const r of [jog, dash]) {
      expect(r.marched).toBeLessThan(10);
      expect(r.toe).toBeLessThan(FACE + 0.06);
      expect(r.clip).toMatch(/Idle/);
    }
    // (a jog: 21 cm in the frame it meets the wall, and 15 when a settling step ended; flat out 33 cm and a thigh at 1900 degrees a second)
    expect(jog.jump).toBeLessThan(0.14);
    expect(dash.jump).toBeLessThan(0.2);
    expect(dash.spin).toBeLessThan(1000);
    jog.player.dispose(); dash.player.dispose();
  }, 60000);

  it("a post and a bench: stood at, with the feet out of them", () => {
    const post = go(LANE.post, 6, ahead("walk")), bench = go(LANE.bench, 6, ahead("walk"));
    for (const r of [post, bench]) {
      expect(r.stood).toBeGreaterThan(60);
      expect(r.marched).toBeLessThan(10);
      expect(r.jump).toBeLessThan(0.085); // (the post: 32 cm in one frame, into it)
      expect(r.toe).toBeLessThan(FACE + 0.04);
      expect(r.clip).toMatch(/Idle/);
    }
    // (both are seen before they're touched: the bench was looked over, the post to either side of)
    expect(bench.seen).toBeGreaterThan(bench.stood + 12); expect(post.seen).toBeGreaterThan(post.stood + 12);
    post.player.dispose(); bench.player.dispose();
  }, 60000);

  it("backwards into a wall, looking ahead: stands, and doesn't drift along it", () => {
    const r = go(LANE.wall, 6, t => ({ x: 0, z: t > 0 ? -1 : 0, mode: "walk", face: true, aimYaw: 0 }), 7);
    expect(r.end.z).toBeLessThan(FACE + 0.4 + 0.7);
    expect(Math.abs(r.end.x - LANE.wall)).toBeLessThan(0.12); // (0.4 m along it, round and round, with the first fix alone)
    expect(r.jump).toBeLessThan(0.085);
    expect(r.clip).toMatch(/Idle/);
    r.player.dispose();
  }, 60000);

  it("straightening up at a wall doesn't kick his back: running up to it, and turning from it", () => {
    const q = new THREE.Quaternion(), was = new THREE.Quaternion(), d = new THREE.Quaternion(), w = new THREE.Vector3(), v = new THREE.Vector3();
    for (const mode of ["walk", "run", "sprint"] as const) {
      let worst = 0, t = 0;
      const g = go(LANE.wall, 0.1, () => ({})), c = g.player.character;
      g.more(4.5, () => {
        c.root.updateMatrixWorld(true);
        // (over his own feet: how he turns on them is another thing)
        c.bone("spine_03")!.getWorldQuaternion(q).premultiply(d.copy(c.root.quaternion).invert());
        d.copy(q).multiply(was.invert()); if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w);
        w.set(d.x, d.y, d.z).normalize().multiplyScalar((2 * Math.acos(Math.min(1, d.w)) * 180) / Math.PI / STEP);
        if (t > 0.1) worst = Math.max(worst, w.distanceTo(v));
        v.copy(w); was.copy(q); t += STEP;
        return t < 3 ? { z: 1, mode } : { x: 1, mode: "walk" };
      });
      // (degrees a second, from one frame to the next: it was 193, turning along it from a walk)
      expect(worst, mode).toBeLessThan(150);
    }
  });

  it("straight at a wall, his face stays out of it, and from his own eyes the picture does: walking, jogging, flat out", () => {
    const at = new THREE.Vector3(), seen = [];
    for (const mode of ["walk", "run", "sprint"] as const) for (const from of [0, -0.13, -0.26, -0.39, -0.52]) {
      const eyes = new EyeCam(new THREE.PerspectiveCamera(60, 1.7, 0.08, 100)), cam = (eyes as unknown as { camera: THREE.PerspectiveCamera }).camera;
      let head = -9, eye = -9, jolt = 0, near = 0, a = NaN, b = NaN;
      const g = go(LANE.wall, 0.1, () => ({}), from), c = g.player.character;
      g.more(4, () => {
        c.root.updateMatrixWorld(true);
        const z = c.bone("Head")!.getWorldPosition(at).z - FACE;
        if (z > -0.6) near++;
        head = Math.max(head, z);
        cam.position.set(LANE.wall, 2, -3);
        eyes.update(STEP, true, c.root.position, at, c.scale, Math.PI, 0.12, 0, 0, g.player.facing);
        eye = Math.max(eye, cam.position.z - FACE);
        // (and it's no jolt: the back's straightened over many frames)
        if (a === a) jolt = Math.max(jolt, Math.abs(z - 2 * b + a) / STEP / STEP);
        a = b; b = z;
        return { z: 1, mode };
      });
      expect(near).toBeGreaterThan(60);
      const what = `${mode} from ${from}`;
      // (the bone's in the middle of it; it was 15 cm past the wall's face)
      expect(head, what).toBeLessThan(-0.145);
      // (it was up to 21 cm past)
      expect(eye, what).toBeLessThan(-0.12);
      expect(jolt, what).toBeLessThan(330);
      seen.push(head);
    }
    expect(seen.length).toBe(15);
  });

  it("stairs and a steep ramp aren't walls: gone up, never stood at, no foot kept back", () => {
    const stairs = go(LANE.stairs, 6, ahead("walk")), ramp = go(LANE.ramp, 6, ahead("walk"));
    expect(stairs.end.y).toBeGreaterThan(1.2); expect(ramp.end.y).toBeGreaterThan(2);
    for (const r of [stairs, ramp]) { expect(r.stood).toBe(0); expect(r.seen).toBe(0); } // (the ramp: seen as a wall in half the frames)
    stairs.player.dispose(); ramp.player.dispose();
  }, 60000);
});

describe("a wall stood at", () => {
  it("isn't taken along: put down on open ground the far side of it, the feet are under the body", () => {
    const r = go(LANE.wall, 6, ahead("walk"));
    expect((r.player as unknown as { wall: WallAhead }).wall.face).not.toBeNull();
    r.player.respawn(new THREE.Vector3(LANE.open, 0, 12), 0);
    r.more(1.5, () => ({}));
    expect((r.player as unknown as { wall: WallAhead }).wall.face).toBeNull();
    // (36 and 39 cm behind the body and 10 cm off the ground, for as long as they stood there)
    for (const f of r.feet()) { expect(Math.abs(f.z)).toBeLessThan(0.15); expect(Math.abs(f.y)).toBeLessThan(0.03); }
    r.player.dispose();
  }, 60000);

  it("is forgotten behind its own face and well along it, whatever else", () => {
    const w = new WallAhead(world);
    w.look(LANE.wall, 0, FACE - 0.5, 0, 1.4, 1);
    expect(w.face).not.toBeNull();
    w.look(LANE.wall, 0, FACE - 0.5, 0, 0, 1);
    expect(w.face).not.toBeNull();
    w.look(LANE.wall + 2, 0, FACE - 0.5, 0, 0, 1);
    expect(w.face).toBeNull();
    w.look(LANE.wall, 0, FACE - 0.5, 0, 1.4, 1);
    w.look(LANE.wall, 0, FACE + 3, 0, 0, 1);
    expect(w.face).toBeNull();
    w.dispose();
  });
});
