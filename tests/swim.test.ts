import { readFileSync } from "node:fs";
import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CharacterAssets } from "../src/engine/character/assets";
import type { DressName } from "../src/engine/character/people/look";
import { PeopleKit } from "../src/engine/character/people/kit";
import type { Cloak } from "../src/engine/character/people/cloak";
import { playerBody } from "../src/engine/character/people/player";
import { standKit } from "../src/engine/character/people/stand";
import { readUnrealPack } from "../src/engine/character/unrealPack";
import { along } from "../src/engine/animation/SwimPose";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { Player } from "../src/engine/player/Player";
import type { MoveIntent } from "../src/engine/player/Player";
import type { Sea } from "../src/engine/player/Swim";
import { StaticProbe } from "../src/engine/vehicle/probe";
import { waveAt } from "../src/world/kuwait/waves";
import { playerAssets } from "./helpers/character";

/**
 * Swimming, with the real body, clips and physics on a made-up shore: a beach going down to 4 m deep
 * towards +z, and 60 m out a wall, a quay, rocks, a low harbour wall, a pier's deck (its top only, as
 * the game's piers are) a wall with a parapet
 * and rocks with a shelf at their foot, side by side.
 */

const buf = (f: string) => { const b = readFileSync(`public/assets/characters/${f}`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const STEP = 1 / 60, OUT = 60;
const X = { wall: 0, quay: 30, rocks: 60, basin: 90, deck: 120, parapet: 150, low: 180, toe: 210 };
let world: PhysicsWorld, assets: CharacterAssets, probe: StaticProbe, clock = 0;

beforeAll(async () => {
  await MeshoptDecoder.ready;
  const base = await playerAssets(), blank = new THREE.Texture();
  for (const g of ["jump", "traversal", "ragdoll", "slide"]) for (const c of await readUnrealPack(buf(`ue/${g}.bin`))) base.clips.set(c.name, c);
  const kit = PeopleKit.read(buf("people/people.bin"), { colour: blank, normal: blank, mask: blank } as never);
  assets = { ...base, people: { kit, finest: 0, m: standKit(kit, "m", base.bodies.male.scene), f: standKit(kit, "f", base.bodies.male.scene) } } as unknown as CharacterAssets;
  world = await PhysicsWorld.create();
  const quad = (a: number[], b: number[], c: number[], d: number[]) => [...a, ...b, ...c, ...a, ...c, ...d];
  const strip = (x0: number, x1: number, line: [number, number][]) => line.slice(1).flatMap(([z, y], i) => { const [z0, y0] = line[i]!; return quad([x0, y0, z0], [x0, y, z], [x1, y, z], [x1, y0, z0]); });
  world.addMesh(strip(-60, 240, [[-60, 1.5], [-15, 1.5], [40, -4], [80, -4]]));
  const wall = (x: number, top: number, w = 20) => world.addBox({ x: w, y: top + 5, z: 8 }, { x, y: (top - 5) / 2, z: OUT + 4 });
  wall(X.wall, 1.9); wall(X.quay, 2.3); wall(X.basin, 1.45); wall(X.parapet, 1.5); wall(X.low, 0.4);
  world.addBox({ x: 20, y: 0.9, z: 0.25 }, { x: X.parapet, y: 1.95, z: OUT + 0.125 });
  world.addMesh(strip(X.rocks - 10, X.rocks + 10, [[OUT - 4.6 / 1.2, -3], [OUT, 1.6], [OUT + 8, 1.6]]));
  world.addMesh(strip(X.toe - 10, X.toe + 10, [[OUT - 3, -1], [OUT - 0.4, -1], [OUT + 1.7, 1.6], [OUT + 8, 1.6]]));
  world.addMesh(strip(X.deck - 10, X.deck + 10, [[OUT, 1.8], [OUT + 8, 1.8]]));
  world.step(STEP);
  probe = new StaticProbe(world, true);
}, 90000);
afterAll(() => { probe.dispose(); world.dispose(); });

const calm: Sea = { level: () => 0, wave: () => 0, cast: (a, d, far) => probe.cast(a, d, far) };
const rough: Sea = { ...calm, wave: (x, z) => waveAt(x, z, clock) };
const floor = (x: number, z: number, fromY: number, down: number) => { const y = probe.groundY(x, fromY, z, down); return y === null ? null : { y, normal: new THREE.Vector3(0, 1, 0) }; };

function person(x: number, y: number, z: number, heading = 0, sea = calm, dress: DressName = "capTee"): Player {
  const p = new Player(assets, world, playerBody(dress, 7, true), new THREE.Vector3(x, y, z), heading);
  p.sea = sea;
  return p;
}
const still: MoveIntent = { x: 0, z: 0, mode: "walk", jump: false };
function run(p: Player, secs: number, intent: Partial<MoveIntent> = {}, each?: (t: number) => void | boolean): number {
  let t = 0;
  for (; t < secs; t += STEP) {
    clock += STEP;
    p.control({ ...still, ...intent });
    p.fixedStep(STEP);
    world.step(STEP);
    p.frame(STEP, 1, floor);
    if (each?.(t) === true) break;
    if (intent.jump) intent = { ...intent, jump: false };
  }
  return t;
}
const bone = (p: Player, n: string) => { p.character.root.updateMatrixWorld(true); return new THREE.Vector3().setFromMatrixPosition(p.character.bone(n)!.matrixWorld); };
const speed = (p: Player) => Math.hypot(p.body.velocity.x, p.body.velocity.z);
const H = 1.8;

describe("wading", () => {
  it("slows as the water deepens, and floats at about chest height, whatever pace is asked for", () => {
    for (const mode of ["walk", "dash"] as const) {
      const p = person(-30, 0.4, -4), at: [number, number][] = [];
      run(p, 1);
      const dry: number[] = [];
      run(p, 60, { z: 1, mode }, () => { if (p.waterDepth <= 0) dry.push(speed(p)); else at.push([p.waterDepth, speed(p)]); return p.swimming; });
      expect(p.swimming, mode).toBe(true);
      const mean = (lo: number, hi: number) => { const v = at.filter(([d]) => d > lo && d < hi).map(([, s]) => s); expect(v.length).toBeGreaterThan(5); return v.reduce((a, b) => a + b, 0) / v.length; };
      const knee = mean(0.3, 0.5), waist = mean(0.85, 1), chest = mean(1.15, 1.35);
      if (process.env.SAY) console.log(mode, "dry", Math.max(...dry).toFixed(2), "knee", knee.toFixed(2), "waist", waist.toFixed(2), "chest", chest.toFixed(2));
      expect(waist).toBeLessThan(knee * 0.85);
      expect(chest).toBeLessThan(waist);
      expect(chest).toBeGreaterThan(0.25);
      const deepest = Math.max(...at.map(([d]) => d));
      expect(deepest).toBeGreaterThan(0.7 * H);
      expect(deepest).toBeLessThan(0.8 * H);
      p.dispose();
    }
  }, 60000);
});

describe("swimming", () => {
  it("treads water on the spot, head out, going up and down with the waves", () => {
    const p = person(-30, -1, 35, 0, rough);
    run(p, 4);
    let low = Infinity, high = -Infinity, off = 0, least = Infinity;
    run(p, 10, {}, () => {
      const y = p.character.root.position.y, over = bone(p, "Head").y - rough.wave(p.body.position.x, p.body.position.z);
      low = Math.min(low, y); high = Math.max(high, y);
      off = Math.max(off, Math.abs(over - 0.22));
      least = Math.min(least, over);
    });
    if (process.env.SAY) console.log("bob", low, high, "head", off, least);
    expect(least).toBeGreaterThan(0.02);
    expect(p.action).toBe("swim");
    expect(high - low).toBeGreaterThan(0.3);
    expect(off).toBeLessThan(0.32);
    expect(Math.hypot(p.body.position.x + 30, p.body.position.z - 35)).toBeLessThan(0.3);
    p.dispose();
  }, 60000);

  it("swims a breaststroke at a walk and a crawl at a run, lying in the water, turning round smoothly", () => {
    const p = person(-30, -1.4, 40, Math.PI / 2);
    run(p, 2);
    const strokes: number[] = [];
    p.onStroke = x => strokes.push(x);
    const pace = (mode: MoveIntent["mode"]) => { run(p, 3, { x: 1, mode }); const x = p.body.position.x; run(p, 3, { x: 1, mode }); return (p.body.position.x - x) / 3; };
    const easy = pace("walk");
    expect(p.swim.strokes.breast).toBeGreaterThan(0.95);
    const fast = pace("sprint");
    expect(p.swim.strokes.crawl).toBeGreaterThan(0.95);
    // lying along the water, the head up in front
    const head = bone(p, "Head"), hips = bone(p, "pelvis"), feet = bone(p, "foot_l");
    expect(head.x - feet.x).toBeGreaterThan(1.2);
    expect(head.y).toBeGreaterThan(-0.02);
    expect(hips.y).toBeLessThan(0);
    expect(hips.y).toBeGreaterThan(-0.45);
    const flat = pace("dash");
    if (process.env.SAY) console.log("easy", easy, "fast", fast, "flat out", flat, strokes.length);
    expect(easy).toBeGreaterThan(0.9); expect(easy).toBeLessThan(1.4);
    expect(fast).toBeGreaterThan(1.6); expect(fast).toBeLessThan(2.2);
    expect(flat).toBeGreaterThan(fast + 0.3);
    // (a crawl's two hands, every stroke)
    expect(strokes.length).toBeGreaterThan(12);
    // about face: round in a second or two, not at once
    const was = p.move.heading;
    let most = 0, h = was;
    const t = run(p, 6, { x: -1, mode: "sprint" }, () => { const d = Math.abs(Math.atan2(Math.sin(p.move.heading - h), Math.cos(p.move.heading - h))); most = Math.max(most, d); h = p.move.heading; return Math.cos(h + Math.PI / 2) > 0.98; });
    expect(most).toBeLessThan(0.05);
    expect(t).toBeGreaterThan(0.8); expect(t).toBeLessThan(4);
    p.dispose();
  }, 60000);

  it("moves its arms and legs without a jump from frame to frame, changing strokes and stopping", () => {
    const p = person(-30, -1.4, 40, Math.PI / 2, rough);
    run(p, 2);
    const names = ["upperarm_l", "lowerarm_l", "hand_l", "upperarm_r", "lowerarm_r", "thigh_l", "calf_l", "foot_l", "spine_03", "Head"], last = new Map<string, THREE.Quaternion>();
    let most = 0, which = "";
    const watch = () => { for (const n of names) { const q = p.character.bone(n)!.quaternion, l = last.get(n); if (l) { const a = l.angleTo(q); if (a > most) { most = a; which = n; } l.copy(q); } else last.set(n, q.clone()); } };
    for (const [secs, i] of [[3, { x: 1 }], [4, { x: 1, mode: "sprint" }], [2, {}], [2, { x: 1, mode: "dash" }], [2, { x: 1 }], [2, {}]] as [number, Partial<MoveIntent>][]) run(p, secs, i, watch);
    if (process.env.SAY) console.log("most in a frame", most, which);
    // (radians in a 60th: a crawl's arm comes over fast, but nothing flips)
    expect(most).toBeLessThan(0.45);
    p.dispose();
  }, 60000);

  it("dives and comes up again", () => {
    const p = person(-30, -1.4, 45);
    run(p, 1);
    p.toggleCrouch();
    run(p, 3);
    expect(bone(p, "Head").y).toBeLessThan(-0.9);
    expect(p.swim.strokes.under).toBeGreaterThan(0.95);
    run(p, 3, { jump: true });
    expect(bone(p, "Head").y).toBeGreaterThan(0);
    p.dispose();
  }, 60000);

  it("goes round a closed curve", () => {
    const keys = [[0, 0, 0, 0, 0, 0, 0, 0], [0.5, 1, 0, 0, 0, 0, 0, 0]] as never, a = new Float64Array(7), b = new Float64Array(7);
    along(keys, 0.99999, a); along(keys, 0.00001, b);
    expect(a[0]).toBeCloseTo(b[0]!, 3);
  });
});

describe("falling in", () => {
  it("off a pier: under with a splash, and up again, on its own", () => {
    for (const y of [2.5, 6, 12]) {
      const p = person(-30, y, 45), splash: number[] = [];
      p.onSplash = (_x, _z, k) => splash.push(k);
      let deep = 0, last = 0, act = "";
      run(p, 7, {}, t => { const h = bone(p, "Head").y; if (h < -0.15) last = t; deep = Math.min(deep, h); act = p.action; });
      if (process.env.SAY) console.log("from", y, "head down to", deep.toFixed(2), "up by", last.toFixed(1), splash, act);
      expect(splash.length).toBe(1);
      expect(deep).toBeLessThan(-0.3);
      expect(last).toBeLessThan(5);
      expect(p.swimming).toBe(true);
      expect(act).toBe("swim");
      expect(bone(p, "Head").y).toBeGreaterThan(0.02);
      p.dispose();
    }
  }, 90000);

  it("knocked in, the body comes up swimming", () => {
    const p = person(X.wall, 1.92, OUT + 0.6, Math.PI);
    run(p, 0.5);
    p.runDown(0, -7);
    expect(p.active).not.toBeNull();
    let jump = 0; const was = bone(p, "pelvis");
    run(p, 8, {}, () => { const at = bone(p, "pelvis"); jump = Math.max(jump, at.distanceTo(was)); was.copy(at); });
    if (process.env.SAY) console.log("knocked in", p.action, p.body.position, "most in a frame", jump);
    expect(p.active).toBeNull();
    expect(p.swimming).toBe(true);
    expect(jump).toBeLessThan(0.3);
    p.dispose();
  }, 60000);
});

describe("getting out", () => {
  it("up a beach: the feet find the bottom and it walks on out", () => {
    const p = person(-30, -1.4, 16, Math.PI);
    run(p, 1);
    expect(p.swimming).toBe(true);
    let stood = 0;
    run(p, 40, { z: -1, mode: "sprint" }, () => { if (!p.swimming && !stood) stood = p.waterDepth; return p.body.position.z < -4; });
    expect(p.body.position.z).toBeLessThan(-3.9);
    expect(stood).toBeGreaterThan(0.45 * H); expect(stood).toBeLessThan(0.7 * H);
    expect(p.body.position.y).toBeGreaterThan(0.3);
    expect(p.swim.shown).toBeLessThan(0.01);
    p.dispose();
  }, 60000);

  for (const [name, x, top] of [["a seawall", X.wall, 1.9], ["a quay", X.quay, 2.3], ["rocks", X.rocks, 1.6], ["the harbour's low wall", X.basin, 1.45], ["a pier's deck", X.deck, 1.8], ["over a parapet", X.parapet, 1.5], ["a floating pontoon", X.low, 0.4]] as [string, number, number][]) for (const how of ["pushing on", "pressing jump"]) {
    if (x === X.deck && how === "pushing on") continue; // (nothing in the way: it swims in underneath)
    it(`${name}, ${how}`, () => {
      const p = person(x, -1.4, OUT - (name === "rocks" ? 3.6 : 1.4), 0.15);
      run(p, 1);
      const was = p.body.position.y, y: string[] = [];
      let step = 0, prev = bone(p, "pelvis");
      const t = run(p, 9, how === "pushing on" ? { z: 1 } : { z: 0.2, jump: true }, t => {
        const h = bone(p, "pelvis"); const d = h.distanceTo(prev); if (d > 0.13 && process.env.SAY) console.log(`${d.toFixed(2)} m at ${t.toFixed(2)} ${p.action} ${prev.toArray().map(x => x.toFixed(2))} to ${h.toArray().map(x => x.toFixed(2))} shown ${p.swim.shown.toFixed(2)} root ${p.character.root.position.y.toFixed(2)} ${p.character.playing}`); step = Math.max(step, d); prev = h;
        if (process.env.SAY && Math.round(t * 60) % 15 === 0) y.push(`${p.action[0]}${p.body.position.y.toFixed(1)}/${(p.body.position.z - OUT).toFixed(1)}`);
        return !p.swimming && !p.traverse && p.body.ground === "ground" && p.body.position.y > top - 0.1;
      });
      if (process.env.SAY) console.log(name, how, "in", t.toFixed(1), "s, most in a frame", step.toFixed(2), y.join(" "));
      expect(p.body.position.y, `from ${was}`).toBeGreaterThan(top - 0.1);
      expect(p.body.position.y).toBeLessThan(top + 1);
      expect(step).toBeLessThan(0.2);
      run(p, 1);
      expect(p.body.ground).toBe("ground");
      expect(p.body.position.y).toBeCloseTo(top, 1);
      p.dispose();
    }, 60000);
  }

  it("wading at the foot of rocks too steep to walk up: over them, not stuck there", () => {
    const p = person(X.toe, -0.9, OUT - 0.9, 0);
    run(p, 0.5);
    expect(p.swimming).toBe(false);
    const t = run(p, 10, { z: 1 }, () => !p.swimming && p.body.ground === "ground" && p.body.position.y > 1.5);
    expect(t).toBeLessThan(6);
    expect(p.body.position.y).toBeCloseTo(1.6, 1);
    p.dispose();
  }, 60000);

  it("a respawn or a knock ends it at once", () => {
    const p = person(-30, -1.4, 40);
    run(p, 1);
    p.respawn(new THREE.Vector3(-30, 1.5, -30), 0);
    expect(p.swimming).toBe(false);
    run(p, 0.5);
    expect(p.action).toBe("idle");
    expect(p.waterDepth).toBe(0);
    p.dispose();
  }, 60000);
});

describe("a robe in the water", () => {
  it("stays the size it is, on the legs, however they swim, fall in and climb out", () => {
    const p = person(X.wall, 6, OUT - 12, 0, rough, "dishdasha");
    const inside = p.character as unknown as { person: { cloak: Cloak; far: number }; meshes: THREE.SkinnedMesh[] };
    p.character.showDetail(0);
    inside.person.far = 2;
    const mesh = inside.meshes[0]!, net = inside.person.cloak, { cols, rows } = net.drape;
    let wide = 0, far = 0, bad = 0, n = 0;
    const inv = new THREE.Matrix4(), hips = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
    const look = () => {
      p.character.root.updateMatrixWorld(true);
      mesh.skeleton.update();
      if (++n < 30) return;
      const px = net.picture.image.data as Float32Array;
      inv.copy(mesh.matrixWorld).invert();
      hips.setFromMatrixPosition(p.character.bone("pelvis")!.matrixWorld).applyMatrix4(inv);
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        a.fromArray(px, (r * (cols + 1) + c) * 4);
        if (!Number.isFinite(a.x + a.y + a.z)) { bad++; continue; }
        far = Math.max(far, a.distanceTo(hips));
        b.fromArray(px, (r * (cols + 1) + ((c + 1) % cols)) * 4);
        wide = Math.max(wide, a.distanceTo(b));
      }
    };
    run(p, 4, {}, look);
    run(p, 4, { z: 1 }, look);
    run(p, 4, { z: 1, mode: "sprint" }, look);
    run(p, 2, { z: -1, mode: "dash" }, look);
    run(p, 12, { z: 1, mode: "sprint" }, () => { look(); return p.body.ground === "ground" && p.body.position.y > 1.8; });
    expect(p.body.position.y).toBeGreaterThan(1.8);
    run(p, 1, {}, look);
    if (process.env.SAY) console.log("cloth: furthest from the hips", far, "widest between threads", wide);
    expect(bad).toBe(0);
    expect(far).toBeLessThan(1.45);
    expect(wide).toBeLessThan(0.35);
    p.dispose();
  }, 90000);
});
