import * as THREE from "three";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { FollowCamera } from "../src/engine/core/FollowCamera";
import type { Controls, Input } from "../src/engine/core/Input";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { Player } from "../src/engine/player/Player";
import { Gergean, type GergeanWorld } from "../src/game/season/Gergean";
import { doorway, KERB, offRoad, onward, type Door } from "../src/game/season/gergeanPlan";
import { gergeanDoor } from "../src/game/season/gergeanDoor";
import { Extras } from "../src/game/services/live/extras";
import { Crowd, type Walker } from "../src/playground/crowd/Crowd";
import { FootMap } from "../src/playground/crowd/footmap";
import { Drive } from "../src/playground/drive/Drive";
import { spare, SHORT, type Moving } from "../src/playground/drive/spare";
import { Kit } from "../src/world/kit/Kit";
import { setSeason } from "../src/world/life/season";
import { Traffic } from "../src/world/traffic/Traffic";
import { PLAYER, playerAssets } from "./helpers/character";
import { useModelCars } from "./helpers/modelCars";
import { road, senseOf, street } from "./helpers/puppets";

/** The children on Gergean: where they go, and that nothing anybody does can touch them. */
vi.setConfig({ testTimeout: 90000 });

// ---- a street: a road along x, houses 5.7 m back from its kerbs, their doors on it ----------------------------------------
const HALF = 4, WALL = 10, DOORS: Door[] = [-34, -20, -4, 13, 30].flatMap(x => [{ x, z: WALL - 0.3, heading: 0 }, { x: x + 5, z: -(WALL - 0.3), heading: Math.PI }]);
const houses = () => { const f = new FootMap(() => 0); f.add([1, -1].map(s => ({ size: { x: 120, y: 4, z: 8 }, pos: { x: 0, y: 2, z: s * (WALL + 4) }, yaw: 0 })) as never); return f; };
const onRoad = (z: number, r = 0) => Math.abs(z) < HALF + r;
const ground = (f: FootMap, taken = (_x: number, z: number) => onRoad(z, KERB)) => ({ gap: (x: number, z: number) => f.gap(x, z), height: () => 0, taken });

describe("a door dressed for Gergean", () => {
  it("has its lights, its table, the children and whoever's with them off the road, clear of each other and of the wall", () => {
    const f = houses();
    for (const d of DOORS) {
      const w = doorway(d, ground(f))!;
      expect(w).toBeTruthy();
      const all = [w.host, ...w.ring, w.parent];
      for (const [i, p] of all.entries()) {
        expect(Math.abs(p[1])).toBeGreaterThan(HALF + KERB);
        expect(f.gap(p[0], p[1])).toBeGreaterThan(0.28);
        for (const q of all.slice(i + 1)) expect(Math.hypot(p[0] - q[0], p[1] - q[1])).toBeGreaterThan(0.55);
        expect(Math.hypot(p[0] - w.table[0], p[1] - w.table[1])).toBeGreaterThan(0.7);
      }
      // (the way out of the door's between the lights, and nobody's handing sweets out of it)
      expect(Math.abs(w.host[0] - d.x)).toBeGreaterThan(0.6);
    }
  });
  it("isn't dressed at all with a road, a parked car or a wall where they'd stand", () => {
    const f = houses(), d = DOORS[0]!;
    expect(doorway(d, ground(f, (_x, z) => onRoad(z, 5)))).toBeNull();
    expect(doorway(d, ground(f, (x, z) => Math.hypot(x - d.x, z - d.z + 2.5) < 2.5))).toBeNull();
    f.add([{ size: { x: 6, y: 3, z: 1 }, pos: { x: d.x, y: 1.5, z: d.z - 2 }, yaw: 0 }] as never);
    expect(doorway(d, ground(f))).toBeNull();
  });
  it("puts the table on its other side when there's something in the way", () => {
    const f = houses(), d = DOORS[0]!, a = doorway(d, ground(f))!;
    f.posts([{ x: a.table[0], z: a.table[1], y: 0, r: 0.2 }]);
    expect(doorway(d, ground(f))!.side).toBe(-a.side);
  });
  it("sends them on to doors near by, not the next step nor back where they've been; and knows a way over a road when it sees one", () => {
    const [a] = DOORS, on = onward(a!, DOORS, [a!]);
    expect(on.length).toBeGreaterThan(0);
    for (const q of on) { const l = Math.hypot(q.x - a!.x, q.z - a!.z); expect(l).toBeGreaterThan(6.5); expect(l).toBeLessThan(48); }
    expect(offRoad([0, 7], [[20, 7]], (_x, z) => onRoad(z))).toBe(true);
    expect(offRoad([0, 7], [[0, -7]], (_x, z) => onRoad(z))).toBe(false);
  });
  it("is light to draw, stands on the ground, and no two are alike", () => {
    const g = [0, 1, 2, 7, 13].map((n, i) => Kit.geometry(k => gergeanDoor(k, n, i % 2 ? 1 : -1)));
    for (const q of g) { q.computeBoundingBox(); expect(q.getAttribute("position").count / 3).toBeLessThan(9000); expect(q.boundingBox!.min.y).toBeGreaterThan(-0.01); expect(q.boundingBox!.min.y).toBeLessThan(0.02); expect(q.boundingBox!.max.y).toBeLessThan(3.9); }
    expect(new Set(g.map(q => [...q.getAttribute("position").array].reduce((a, b) => a + b, 0).toFixed(2))).size).toBe(g.length);
  });
});

// ---- the evening ---------------------------------------------------------------------------------------------------------
afterEach(() => setSeason(null));

/** the street's evening: its people without bodies, you wherever `me` is; everybody who comes a grown-up of the crowd's, a child made one */
function evening(seed: number, more: Partial<GergeanWorld> = {}) {
  setSeason("ramadan");
  const foot = houses(), s = street(30, { foot, sense: senseOf(foot) }, seed, new THREE.Vector3(0, 0, 8)), said: string[] = [], got = { n: 0 };
  s.life.add([road([[-160, 0], [160, 0]], "street", HALF * 2)], [], []);
  const prompts = new Map<string, { act: () => void; at: () => { x: number; z: number } }>(), extras = new Extras(s.crowd, () => 0, (...a) => s.life.lend(...a));
  const manners = { start: () => {}, nod: () => {}, busy: false };
  const player = { character: { root: { position: s.me } }, manners };
  const clock = { timeOfDay: 19.5, day: 1 };
  const g = new Gergean({
    scene: new THREE.Scene(), crowd: s.crowd, player: player as never, foot, solids: null, lamps: null, clock, mobile: false, doors: () => DOORS, ready: () => true, height: () => 0,
    road: (_x, z, r) => onRoad(z, r), parked: () => false, come: (at, face, women) => extras.come(at, face, { men: !women, women }), seen: () => false,
    tell: (_who, t) => { said.push(t.en); }, prompt: (key, p) => { if (p) prompts.set(key, p); else prompts.delete(key); }, sweets: () => { got.n++; }, ...more,
  });
  const step = (dt = 0.05) => { s.step(dt, clock.timeOfDay); g.update(dt, true); };
  return { ...s, g, step, said, got, prompts, clock, foot };
}

describe("Gergean, of an evening", () => {
  it.each([3, 8])("goes from door to door and home, never on a road, never a child alone (%i)", seed => {
    const e = evening(seed), doors = new Set<number>(), kinds = new Set<string>();
    let least = Infinity, alone = 0, kids = 0, most = 0, apart = 0;
    for (let t = 0; t < 420; t += 0.05) {
      e.step();
      for (const f of e.g.out) {
        kinds.add(f.doing);
        if (f.doing === "there") doors.add(f.at);
        most = Math.max(most, f.kids.length);
        for (const w of [...f.kids, ...(f.parent ? [f.parent] : [])]) {
          const p = w.c.root.position;
          expect(w.cared).toBeTruthy();
          if (!w.ghost) least = Math.min(least, Math.abs(p.z) - HALF);
          if (w === f.parent) continue;
          kids++;
          expect(w.c.params.height).toBeLessThan(143);
          if (!f.parent) alone++; else apart = Math.max(apart, Math.hypot(p.x - f.parent.c.root.position.x, p.z - f.parent.c.root.position.z));
        }
      }
    }
    const what = JSON.stringify({ least, alone, kids, most, apart, doors: [...doors], kinds: [...kinds] });
    expect(kids, what).toBeGreaterThan(1000);
    expect(most, what).toBeGreaterThan(2);
    expect(doors.size, what).toBeGreaterThan(1);
    expect([...kinds], what).toEqual(expect.arrayContaining(["out", "going", "there", "home"]));
    expect(least, what).toBeGreaterThan(0.1);
    // (now and then there's a moment as the last of them's in at the door)
    expect(alone, what).toBe(0);
    expect(apart, what).toBeLessThan(26);
    expect(e.said.length, what).toBeGreaterThan(3);
  });

  it("is nowhere on another night, by day, or out of Ramadan; and when it's over all of them have their own clothes and size back", () => {
    for (const [day, hour, on] of [[1, 12, true], [8, 19.5, true], [1, 19.5, false]] as const) {
      const e = evening(5); if (!on) setSeason(null);
      e.clock.day = day; e.clock.timeOfDay = hour;
      for (let t = 0; t < 40; t += 0.1) e.step(0.1);
      expect(e.g.doorways.length).toBe(0);
    }
    const e = evening(5), was = new Map(e.crowd.people.map(w => [w, w.c.params.height]));
    for (let t = 0; t < 60; t += 0.05) e.step();
    expect(e.g.out.length).toBeGreaterThan(0);
    e.g.dispose();
    for (const w of e.crowd.people) { expect(w.cared).toBeUndefined(); expect(w.cloth).toBeUndefined(); expect(w.c.params.height).toBe(was.get(w)); }
  });

  it("has some for you too, once at a door", () => {
    const e = evening(5);
    for (let t = 0; t < 30 && !e.g.doorways.length; t += 0.05) e.step();
    const d = e.g.doorways.at(-1)!;
    for (let t = 0; t < 90 && !e.prompts.size; t += 0.05) { e.me.set(d.ring[1]![0], 0, d.ring[1]![1]); e.step(); }
    expect(e.prompts.size).toBe(1);
    e.prompts.get("gergean")!.act();
    expect(e.got.n).toBe(1);
    for (let t = 0; t < 20; t += 0.05) { e.step(); expect(e.prompts.size).toBe(0); }
  });

  it("can't be hustled onto the road, or shoved about, by you running at them", () => {
    const e = evening(8), v = new THREE.Vector3();
    let least = Infinity, moved = 0, tried = 0, who: Walker | undefined, far = 0, since = 0;
    for (let t = 0; t < 240; t += 0.05) {
      const w = e.g.out[0]?.kids[0], p = w?.c.root.position;
      // (from the wall's side, right on top of him, over and over)
      if (p) { v.copy(p); e.me.set(p.x + Math.sin(t) * 0.3, 0, p.z + Math.sign(p.z) * 0.25); tried++; }
      e.step();
      for (const f of e.g.out) for (const k of f.kids) if (!k.ghost) least = Math.min(least, Math.abs(k.c.root.position.z) - HALF);
      // (stood at a door, he stays on his place, or gets nearer it: never further off)
      if (!p || w !== who || w!.mode !== "stand") { who = w; since = 0; } else if (w.post) { const off = Math.hypot(p.x - w.post.x, p.z - w.post.y); if ((since += 0.05) < 1) far = off; else moved = Math.max(moved, off - far); far = Math.min(far, off); }
      if (w) { expect(w.fleeing).toBe(false); expect(["walk", "stand"]).toContain(w.mode); }
    }
    expect(tried).toBeGreaterThan(1000);
    expect(least).toBeGreaterThan(0.1);
    // (a hand or so, making room for his brother: leant on for a minute on end he'd be metres off)
    expect(moved).toBeLessThan(0.3);
  });
});

// ---- nobody's to harm ----------------------------------------------------------------------------------------------------
describe("the children, and whoever's with them", () => {
  let world: PhysicsWorld;
  beforeAll(async () => { world = await PhysicsWorld.create(); world.addBox({ x: 400, y: 2, z: 400 }, { x: 0, y: -1, z: 0 }, { friction: 0.8 }); }, 60000);

  it("aren't hit, struck, barged, shoved or frightened, whatever's tried; anybody else is", async () => {
    const crowd = new Crowd(new THREE.Scene(), await playerAssets(), world), up = new THREE.Vector3(0, 1, 0), cam = new THREE.PerspectiveCamera(60, 1.7, 0.1, 500);
    crowd.ground = () => ({ y: 0, normal: up }) as never;
    crowd.zone = { x0: -100, x1: 100, z0: -100, z1: 100 };
    crowd.avoid.set(0, 0, -60); cam.position.set(0, 2, -8); cam.lookAt(0, 1, 0); cam.updateMatrixWorld(true);
    crowd.fill(2, 3);
    const [child, man] = crowd.people as [Walker, Walker], put = () => { for (const [w, x] of [[child, 0], [man, 40]] as const) { if (w.active) continue; crowd.place(w, x, 0, 0); crowd.stay(w, 1e9, 0, [x, 0]); } };
    put();
    child.cared = { x: 0, z: 0 };
    const run = (n: number) => { for (let i = 0; i < n; i++) { crowd.syncBodies(1 / 60); world.step(1 / 60); crowd.physicsStep(1 / 60); crowd.update(1 / 60, cam); } };
    run(30);
    const tries: [string, (w: Walker) => void][] = [
      ["a punch", w => { const h = w.c.bone("Head")!.getWorldPosition(new THREE.Vector3()), dir = new THREE.Vector3(0, 0, 1); crowd.strike(h, dir, 90, h.clone().setZ(h.z - 0.6)); }],
      ["a ball", w => { const h = w.c.bone("spine_03")!.getWorldPosition(new THREE.Vector3()); crowd.struckBy(h, 0.12, new THREE.Vector3(0, 0, 60)); }],
      ["run into", w => { const p = w.c.root.position; crowd.barge(new THREE.Vector3(p.x, 0, p.z - 0.6), new THREE.Vector3(0, 0, 7), 90, 0.3); }],
      ["a car", w => { const p = w.c.root.position; crowd.barge(new THREE.Vector3(p.x, 0, p.z - 1), new THREE.Vector3(0, 0, 14), 200, 1.1); }],
      ["a shove", w => crowd.shove(w, w.c.root.position.clone().add(new THREE.Vector3(0, 0, -1)), 95)],
      ["thrown down", w => crowd.finish(w, new THREE.Vector3(0, 0, 1), 4)],
    ];
    let felt = 0;
    for (const [name, go] of tries) for (const w of [child, man]) {
      const p = w.c.root.position.clone(), b = w.balance;
      go(w);
      if (w === man) { if (w.active || w.balance !== b || w.mode !== "stand") felt++; run(5); w.balance = 0; continue; }
      expect(w.active, name).toBeFalsy(); expect(w.mode, name).toBe("stand"); expect(w.balance, name).toBe(0); expect(w.fleeing, name).toBe(false);
      run(5);
      expect(w.c.root.position.distanceTo(p), name).toBeLessThan(0.05);
    }
    expect(felt).toBeGreaterThan(2);
    // (a scare, a horn, a crash right by, somebody hit beside them)
    crowd.scare(child, 5, 5, 0, 0); crowd.horn(1, 1, 0); crowd.crash(1, 1, 12); crowd.alertTo(child, 1, 1, 2, 1);
    run(10);
    expect(child.fleeing).toBe(false); expect(child.alertTill ?? 0).toBeLessThanOrEqual(crowd.now); expect(child.mode).toBe("stand"); expect(child.watch).toBeFalsy();
  });

  // (its box, and how near a point is to it)
  const gapOf = (c: { x: number; z: number; yaw: number; hw: number; hl: number }, p: { x: number; z: number }) => { const s = Math.sin(c.yaw), q = Math.cos(c.yaw), dx = p.x - c.x, dz = p.z - c.z; return Math.hypot(Math.max(0, Math.abs(dx * s + dz * q) - c.hl), Math.max(0, Math.abs(dx * q - dz * s) - c.hw)); };

  it("are never reached by a car, however fast, from whichever side, spinning or not, the foot flat down", () => {
    let near = Infinity, stopped = 0;
    for (let n = 0; n < 400; n++) {
      const r = (k: number) => { const v = Math.sin(n * 12.9 + k * 78.2) * 43758.5; return v - Math.floor(v); };
      const v = 3 + r(1) * 55, way = r(2) * 6.283, slide = (r(3) - 0.5) * (n % 3 ? 0.2 : 3), c: Moving = { x: -Math.sin(way) * 90, z: -Math.cos(way) * 90, yaw: way + slide, hw: 0.95, hl: 2.4, vx: Math.sin(way) * v, vz: Math.cos(way) * v, spin: (r(4) - 0.5) * (n % 4 ? 0.3 : 5) };
      const kids = [{ x: (r(5) - 0.5) * 3, z: (r(6) - 0.5) * 3 }, { x: (r(7) - 0.5) * 4, z: (r(8) - 0.5) * 4 }], dt = 1 / 60;
      for (let t = 0; t < 40; t += dt) {
        // (on the gas all the while, straight at the first of them)
        const to = Math.atan2(kids[0]!.x - c.x, kids[0]!.z - c.z); c.vx += Math.sin(to) * 6 * dt; c.vz += Math.cos(to) * 6 * dt;
        const k = spare(c, kids); c.vx *= k; c.vz *= k; c.spin *= k < 0.5 ? 0 : 1;
        c.x += c.vx * dt; c.z += c.vz * dt; c.yaw += c.spin * dt;
        for (const p of kids) near = Math.min(near, gapOf(c, p));
      }
      if (Math.hypot(c.vx, c.vz) < 1) stopped++;
    }
    expect(near).toBeGreaterThan(SHORT - 0.25);
    expect(stopped).toBeGreaterThan(300);
  });
  it("don't hold up a car that's going away from them, or by at the other side of the road", () => {
    const c: Moving = { x: 0, z: 0, yaw: 0, hw: 0.95, hl: 2.4, vx: 0, vz: 12, spin: 0 };
    expect(spare(c, [{ x: 0, z: -4 }])).toBe(1);
    expect(spare(c, [{ x: 5, z: 40 }])).toBe(1);
    expect(spare(c, [{ x: 0, z: 200 }])).toBe(1);
    expect(spare({ ...c, vz: 20 }, [{ x: 0, z: 12 }])).toBeLessThan(1);
  });

  it("are stopped for by the real car, driven flat out at them, forwards and backwards; and driven through but for that", async () => {
    await useModelCars(["lc300"]);
    vi.stubGlobal("document", { createElement: () => ({ className: "", hidden: false, innerHTML: "", append() {} }) });
    let foot = 0;
    const at = new THREE.Vector3(0, 0, 45), cared: THREE.Vector3[] = [], keys = new Set<string>(), input = { tapped: (k: string) => keys.has(k), keyHeld: () => false, padTapped: () => false, padHeld: () => false, padValue: (b: string) => (b === (foot > 0 ? "RT" : foot < 0 ? "LT" : "") ? 1 : 0), lastDevice: "keyboard", rumble() {}, hum() {} } as unknown as Input;
    const scene = new THREE.Scene(), player = new Player(await playerAssets(), world, PLAYER, new THREE.Vector3(0, 0.02, 0), 0), camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 1000), follow = new FollowCamera(camera);
    scene.add(player.character.root);
    const drive = new Drive({ scene, world, stage: { append() {} } as unknown as HTMLElement, camera, input, player, follow, toast() {}, spots: [], roads: [], traffic: new Traffic(scene, [road([[90, -190], [90, 190]], "main", 14)], { seed: 5 }), crowd: { barge: () => null, cared }, floorAt: () => 0, seaAt: () => -Infinity, cityAt: () => true, night: () => 0 } as never);
    const NONE: Controls = { moveX: 0, moveY: 0, steer: 0, sprint: false, dash: false, punch: false, jump: false, crouch: false, lookX: 0, lookY: 0, zoom: 0, aim: 0, device: "keyboard" };
    const own = drive as unknown as { driven: { pos: THREE.Vector3; rot: THREE.Quaternion; live: { forwardSpeed: number } } | null }, yawOf = (q: { x: number; y: number; z: number; w: number }) => Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));
    const frame = (c: Partial<Controls> = {}) => { drive.update(1 / 60, true, false); keys.clear(); if (!drive.steer({ ...NONE, ...c }, false)) player.control({ x: 0, z: 0, mode: "walk", jump: false, aim: false, aimYaw: 0 }); if (!drive.driving) player.fixedStep(1 / 60); drive.fixedStep(1 / 60); world.step(1 / 60); if (!drive.driving) player.frame(1 / 60, 1, () => ({ y: 0, normal: new THREE.Vector3(0, 1, 0) })); drive.frame(1 / 60, 1); player.character.root.updateMatrixWorld(true); };
    let lane = -120;
    const go = (gas: number, child: boolean): { near: number; fast: number } => {
      player.respawn(new THREE.Vector3(lane += 40, 0.02, 0), 0); follow.snapBehind(player.character.root.position, 0, 1.8); for (let i = 0; i < 20; i++) frame();
      drive.summon("lc300" as never); for (let i = 0; i < 40; i++) frame();
      keys.add("KeyE"); frame();
      for (let i = 0; i < 1200 && !(drive.driving && !drive.boarding); i++) frame();
      expect(own.driven).toBeTruthy();
      const c = own.driven!.pos, yaw = yawOf(own.driven!.rot);
      at.set(c.x + Math.sin(yaw) * 40 * gas, 0, c.z + Math.cos(yaw) * 40 * gas); cared.length = 0; if (child) cared.push(at);
      let near = Infinity, fast = 0;
      foot = gas;
      for (let i = 0; i < 700; i++) { frame(); const { pos: q, rot, live } = own.driven!; near = Math.min(near, gapOf({ x: q.x, z: q.z, yaw: yawOf(rot), hw: 0.99, hl: 2.49 }, at)); fast = Math.max(fast, Math.abs(live.forwardSpeed)); }
      foot = 0; drive.exit(); return { near, fast };
    };
    for (const gas of [1, -1]) { const r = go(gas, true); expect(r.fast).toBeGreaterThan(4); expect(r.near).toBeGreaterThan(0.4); expect(go(gas, false).near).toBeLessThan(0.05); }
  });

  it("are braked for by the traffic too, wherever they are by the road", () => {
    const e = evening(3), list: { x: number; z: number; r: number }[] = [];
    for (let t = 0; t < 120 && !e.g.out.some(f => f.kids.length > 1); t += 0.05) e.step();
    e.life.warn(list as never);
    const kids = e.g.out.flatMap(f => f.kids);
    expect(kids.length).toBeGreaterThan(0);
    for (const w of kids) expect(list.some(o => Math.hypot(o.x - w.c.root.position.x, o.z - w.c.root.position.z) < 0.01)).toBe(true);
  });
});
