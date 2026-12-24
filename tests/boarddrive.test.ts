import * as THREE from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { FollowCamera } from "../src/engine/core/FollowCamera";
import type { Controls, Input } from "../src/engine/core/Input";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { Player } from "../src/engine/player/Player";
import { Drive } from "../src/playground/drive/Drive";
import { TrafficCabs } from "../src/playground/drive/TrafficCabs";
import { Traffic } from "../src/world/traffic/Traffic";
import { PLAYER, playerAssets } from "./helpers/character";
import { readNear, useModelCars } from "./helpers/modelCars";
import { setNearSource, type NearSource } from "../src/world/traffic/modelCars";

/**
 * Getting into a car and out of it in the game itself (playground/drive/Drive.ts), on a flat plain
 * with no screen: the real physics, player, car and cameras, played frame by frame as the game's
 * loop does, the keys and the mouse pressed by the test.
 */

// (seconds of a game or a whole body posed at a time: a while on a busy machine)
vi.setConfig({ testTimeout: 90000 });

const STEP = 1 / 60;
const NONE: Controls = { moveX: 0, moveY: 0, steer: 0, sprint: false, dash: false, punch: false, jump: false, crouch: false, lookX: 0, lookY: 0, zoom: 0, aim: 0, device: "keyboard" };

let world: PhysicsWorld, player: Player, drive: Drive, follow: FollowCamera, camera: THREE.PerspectiveCamera, traffic: Traffic, cabs: TrafficCabs;
/** a car whose detailed model isn't in yet, till a test says it is */
const LATE = "silverado";
let late: NearSource;
/** the traffic going (only for the test that takes one of its cars) */
let busy = false;
/** how dark it is, and how far the left trigger's from right up */
let dark = 0, worn = 0;
const tapped = new Set<string>(), held = new Set<string>();

/** how long each frame takes, s (a whole number of the physics' steps): 60 a second unless a test says otherwise */
let pace: () => number = () => STEP;

interface Shot { dt: number; phase: string; pos: THREE.Vector3; dir: THREE.Vector3; fov: number; yaw: number; hips: THREE.Vector3; head: THREE.Vector3; balls: THREE.Vector3[] }

beforeAll(async () => {
  await useModelCars(["lc300", "charger-hellcat", "rav4", "g63", "lx700h"]);
  late = await readNear(LATE);
  // (asked for, it's never found here: a test puts it in)
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const el = () => ({ className: "", hidden: false, innerHTML: "", append() {} });
  vi.stubGlobal("document", { createElement: el });
  world = await PhysicsWorld.create();
  world.addBox({ x: 400, y: 2, z: 400 }, { x: 0, y: -1, z: 0 }, { friction: 0.8 });
  const assets = await playerAssets();
  player = new Player(assets, world, PLAYER, new THREE.Vector3(0, 0.02, 0), 0);
  player.stand.weight = 1;
  camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 1000);
  follow = new FollowCamera(camera);
  const input = {
    tapped: (k: string) => tapped.has(k), keyHeld: (k: string) => held.has(k), padTapped: () => false, padHeld: () => false, padValue: (b: string) => (b === "LT" ? worn : 0),
    lastDevice: "keyboard", rumble() {}, hum() {},
  } as unknown as Input;
  const scene = new THREE.Scene();
  scene.add(player.character.root);
  // (a road along the plain, 60 m off)
  const roads = [{ pts: [[60, -190], [60, 190]] as [number, number][], width: 14, lanes: 2, oneWay: false, kind: "main" as const, speed: 14 }];
  traffic = new Traffic(scene, roads, { seed: 5 });
  cabs = new TrafficCabs({ scene, traffic, assets, seed: 3 });
  drive = new Drive({
    scene, world, stage: { append() {} } as unknown as HTMLElement, camera, input, player, follow, toast() {},
    spots: [], roads: [], traffic, jack: cabs, floorAt: () => 0, seaAt: () => -Infinity, cityAt: () => true, night: () => dark,
  });
}, 120000);

/** a frame of the game (main.ts's loop, the parts that matter here) */
function frame(ctl: Partial<Controls> = {}, press?: string): Shot {
  const dt = pace(), steps = Math.round(dt / STEP);
  if (press) tapped.add(press);
  drive.update(dt, true, false);
  tapped.clear();
  const c = { ...NONE, ...ctl };
  if (!drive.steer(c, false)) {
    follow.turn(c.lookX, c.lookY);
    follow.zoomBy(c.zoom);
    const { fx, fz, rx, rz } = follow.basis();
    player.control({ x: fx * c.moveY + rx * c.moveX, z: fz * c.moveY + rz * c.moveX, mode: "walk", jump: false, aim: false, aimYaw: Math.atan2(fx, fz) });
  }
  for (let i = 0; i < steps; i++) {
    if (!drive.driving) player.fixedStep(STEP);
    drive.fixedStep(STEP);
    world.step(STEP);
  }
  if (!drive.driving) player.frame(dt, 1, () => ({ y: 0, normal: new THREE.Vector3(0, 1, 0) }));
  drive.frame(dt, 1);
  if (busy) { traffic.update(dt, player.character.root.position, camera); cabs.update(dt, camera); }
  if (!drive.view(dt)) follow.update(dt, player.character.root.position, 1.8, [], () => 0);
  camera.updateMatrixWorld();
  player.character.root.updateMatrixWorld(true);
  const dir = camera.getWorldDirection(new THREE.Vector3()), at = (b: string) => player.character.bone(b)!.getWorldPosition(new THREE.Vector3());
  return { dt, phase: drive.boardDebug?.phase ?? "foot", pos: camera.position.clone(), dir, fov: camera.fov, yaw: Math.atan2(dir.x, dir.z), hips: at("pelvis"), head: at("Head"), balls: [at("ball_l"), at("ball_r")] };
}

const run = (n: number, ctl: Partial<Controls> = {}): Shot[] => Array.from({ length: n }, () => frame(ctl));
function until(test: (s: Shot) => boolean, most = 900, ctl: Partial<Controls> = {}): Shot[] {
  const out: Shot[] = [];
  while (out.length < most) { out.push(frame(ctl)); if (test(out[out.length - 1]!)) return out; }
  throw new Error(`still ${out[out.length - 1]!.phase} after ${most} frames`);
}
const turned = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** stood `side` m to the car's side and `along` ahead of its middle, facing it, the camera behind; a car of this kind brought */
function beside(kind: string): void {
  if (drive.driving) drive.exit();
  player.respawn(new THREE.Vector3(0, 0.02, 0), 0);
  follow.snapBehind(player.character.root.position, 0, 1.8);
  run(20);
  drive.summon(kind as never);
  run(40);
}

/** the biggest change of the camera's pace and turning from a frame to the next (m/s, rad/s), of where the hips are (m) and where it's going */
function jumps(s: Shot[]) {
  let dv = 0, dw = 0, hips = 0, head = 0, fov = 0, v0: THREE.Vector3 | null = null, w0 = 0, at = "";
  for (let i = 1; i < s.length; i++) {
    const a = s[i - 1]!, b = s[i]!, v = b.pos.clone().sub(a.pos).divideScalar(b.dt), w = a.dir.angleTo(b.dir) / b.dt;
    if (v0) { const d = v.distanceTo(v0); if (d > dv) { dv = d; at = `${a.phase}>${b.phase} ${i}`; } dw = Math.max(dw, Math.abs(w - w0)); }
    v0 = v; w0 = w;
    hips = Math.max(hips, a.hips.distanceTo(b.hips));
    head = Math.max(head, a.head.distanceTo(b.head));
    fov = Math.max(fov, Math.abs(a.fov - b.fov));
  }
  return { dv, dw, hips, head, fov, at };
}

describe("getting into a car and out, in the game", () => {
  it.each(["lc300", "charger-hellcat"])("%s: walked up to, got into, sat in, got out of: the camera and the body never jump", kind => {
    beside(kind);
    const shots = [...run(10), frame({}, "KeyE"), ...until(s => s.phase === "seated"), ...run(60), frame({}, "KeyE"), ...until(s => s.phase === "foot"), ...run(60)];
    const seen = [...new Set(shots.map(s => s.phase))];
    expect(seen).toContain("approach");
    expect(seen).toContain("grip");
    const j = jumps(shots), what = `${j.at}`;
    // (m/s in one frame: a cut of 10 cm would be 6)
    expect(j.dv, what).toBeLessThan(0.6);
    expect(j.dw, what).toBeLessThan(0.12);
    expect(j.fov).toBeLessThan(0.15);
    // the body: no further in a frame than a person moves (6 m/s: 10 cm)
    expect(j.hips).toBeLessThan(kind === "lc300" ? 0.06 : 0.09);
    // (nor the head: it dropped its walking carriage all at once at the door, 10 cm in a frame)
    expect(j.head).toBeLessThan(0.075);
    expect(drive.driving).toBe(false);
  });

  it("at 20 frames a second, and at an uneven rate, the camera's as smooth: no jump", () => {
    let n = 0;
    for (const [name, p] of [["20 a second", () => 0.05], ["uneven", () => [1, 3, 2, 5, 1, 4][n++ % 6]! * STEP]] as [string, () => number][]) {
      pace = p;
      try {
        beside("lc300");
        const shots = [...run(10), frame({}, "KeyE"), ...until(s => s.phase === "seated"), ...run(30), frame({}, "KeyE"), ...until(s => s.phase === "foot"), ...run(30)];
        const j = jumps(shots);
        expect(j.dv, `${name}: ${j.at}`).toBeLessThan(1.3);
        expect(j.dw, name).toBeLessThan(0.3);
        // (the furthest anyone moves in the longest frame, 83 ms)
        expect(j.hips, name).toBeLessThan(0.25);
      } finally { pace = () => STEP; }
    }
  });

  it("the look is the player's all the way: turned in every phase as when driving, and it stays", () => {
    const LOOK = 0.02, N = 10;
    const by = (shots: Shot[], from: Shot) => turned(from.yaw, shots[shots.length - 1]!.yaw);
    beside("lc300");
    let was = frame({}, "KeyE");
    expect(drive.boarding).toBe("approach");
    const phases: [string, (s: Shot) => boolean][] = [["approach", s => s.phase === "approach"], ["reach", s => s.phase === "reach"], ["open", s => s.phase === "open"], ["sit", s => s.phase === "sit"], ["close", s => s.phase === "close"], ["seated", s => s.phase === "seated"]];
    for (const [name, is] of phases) {
      was = is(was) ? was : until(is).at(-1)!;
      // (turned steadily for a few frames: as much as the mouse says, whatever's going on)
      const now = run(N, { lookX: LOOK });
      expect(by(now, was), name).toBeCloseTo(-LOOK * N, 1);
      was = now.at(-1)!;
      // left alone: it stays (nothing drifts it back)
      const left = run(12);
      expect(Math.abs(by(left, was)), `${name}, left`).toBeLessThan(0.03);
      was = left.at(-1)!;
    }
    // getting out as well, and up and down
    frame({}, "KeyE");
    was = until(s => s.phase === "legs").at(-1)!;
    const pitch = was.dir.y, now = run(N, { lookX: -LOOK, lookY: LOOK });
    expect(by(now, was)).toBeCloseTo(LOOK * N, 1);
    expect(now.at(-1)!.dir.y).toBeLessThan(pitch - 0.1);
    until(s => s.phase === "foot");
  });

  it("walking up to the door, a push at the stick takes the player back; W still held from running up to it doesn't", () => {
    beside("lc300");
    run(5, { moveY: 1 });
    // pressed with W held: on it goes by itself, W still down
    tapped.add("KeyE");
    frame({ moveY: 1 });
    expect(drive.boarding).toBe("approach");
    run(5, { moveY: 1 });
    expect(drive.boarding).toBe("approach");
    // let go, and pushed again: theirs
    run(3);
    expect(drive.boarding).toBe("approach");
    run(2, { moveX: 1 });
    expect(drive.boarding).toBeNull();
    expect(drive.driving).toBe(false);
  });

  it("pressed again on the way in, it skips to the end, the camera gliding over", () => {
    beside("lc300");
    frame({}, "KeyE");
    const shots = until(s => s.phase === "open");
    shots.push(frame({}, "KeyE"), ...run(2));
    expect(drive.boarding).toBeNull();
    expect(drive.driving).toBe(true);
    shots.push(...run(70));
    const j = jumps(shots);
    expect(j.dv, j.at).toBeLessThan(1.5);
    // and out again, skipped too: standing by the car, facing as it left them
    frame({}, "KeyE");
    const out = until(s => s.phase === "stand");
    out.push(frame({}, "KeyE"), ...run(80));
    expect(drive.driving).toBe(false);
    const k = jumps(out);
    expect(k.dv, k.at).toBeLessThan(1.5);
    expect(player.body.ground).toBe("ground");
  });

  /** what's in the car being driven: whether it's drawn as its rig (with its driver to be seen), how far the driver's hips are from its seat, m */
  const inside = () => {
    const c = (drive as unknown as { driven: { rig: { root: THREE.Object3D; seat: { hip: THREE.Vector3 } } | null; pos: THREE.Vector3 } | null }).driven!;
    if (!c.rig) return { rig: false, shown: player.character.root.visible, off: NaN, at: c.pos.clone() };
    const hip = c.rig.root.localToWorld(c.rig.seat.hip.clone());
    return { rig: true, shown: player.character.root.visible, off: player.character.bone("pelvis")!.getWorldPosition(new THREE.Vector3()).distanceTo(hip), at: c.pos.clone() };
  };

  it("its detailed model not in when they reach the door: waits there for it, then gets in by the door as ever", () => {
    setNearSource(LATE, null);
    beside(LATE);
    const shots = [frame({}, "KeyE"), ...run(150)];
    // (2.5 s on: there, stood waiting, not in the seat)
    expect(drive.boarding).toBe("approach");
    expect(drive.driving).toBe(false);
    const stood = shots.at(-1)!.hips.clone();
    shots.push(...run(20));
    expect(shots.at(-1)!.hips.distanceTo(stood)).toBeLessThan(0.05);
    setNearSource(LATE, late);
    shots.push(...until(s => s.phase === "seated"), ...run(30));
    expect([...new Set(shots.map(s => s.phase))]).toEqual(["approach", "reach", "open", "step", "sit", "close", "grip", "seated"]);
    const j = jumps(shots);
    expect(j.dv, j.at).toBeLessThan(0.6);
    expect(j.hips).toBeLessThan(0.08);
    expect(inside().rig).toBe(true);
    expect(inside().off).toBeLessThan(0.1);
  });

  it.each([["waited as long as anyone would", false], ["didn't wait: pressed again", true]])("got in without it (%s): the car takes its cabin and its driver as soon as it's in, on the move, with no jump", (_, again) => {
    setNearSource(LATE, null);
    beside(LATE);
    frame({}, "KeyE");
    if (again) { run(40); frame({}, "KeyE"); }
    const waited = until(() => drive.driving).length / 60;
    if (again) expect(waited).toBeLessThan(0.1);
    else { expect(waited).toBeGreaterThan(2.8); expect(waited).toBeLessThan(5); }
    run(60);
    // (as before: the plain body, whoever's driving out of sight)
    expect(inside()).toMatchObject({ rig: false, shown: false });
    // driven off, turning, and the model comes in
    held.add("KeyW");
    const shots = run(120, { moveX: 0.4 });
    setNearSource(LATE, late);
    const before = inside().at;
    const seen: { rig: boolean; shown: boolean; off: number }[] = [];
    let at = before;
    for (let i = 0; i < 60; i++) {
      shots.push(frame({ moveX: 0.4 }));
      const now = inside();
      seen.push(now);
      // (the car itself carries straight on)
      expect(now.at.distanceTo(at)).toBeLessThan(0.35);
      at = now.at;
    }
    held.clear();
    const first = seen.findIndex(x => x.rig);
    expect(first, "frames till it's its rig").toBeGreaterThanOrEqual(0);
    expect(first).toBeLessThan(25);
    // the driver in the seat from the very first frame, and there from then on
    for (const x of seen.slice(first)) { expect(x.shown).toBe(true); expect(x.off).toBeLessThan(0.12); }
    const j = jumps(shots);
    expect(j.dv, j.at).toBeLessThan(0.6);
    expect(j.dw, j.at).toBeLessThan(0.12);
    // and out by the door as ever, once stopped
    frame({}, "KeyE");
    const out = until(s => s.phase === "foot", 1500);
    expect([...new Set(out.map(s => s.phase))]).toEqual(expect.arrayContaining(["open", "legs", "stand", "close", "free"]));
    run(10);
  });

  it("takes a car from the traffic: its driver pulled out by the door, the camera free and smooth all through it", () => {
    if (drive.driving) drive.exit();
    busy = true;
    player.respawn(new THREE.Vector3(70, 0.02, 0), 0);
    run(200);
    // one whose door opens, held to a stop
    const near = () => traffic.near(60, 0, 120).filter(s => ["lc300", "rav4", "g63", "lx700h"].includes(s.kind.name));
    for (let i = 0; i < 1200 && !near().length; i++) run(1);
    const uid = near()[0]!.uid;
    cabs.hold(uid, true);
    for (let i = 0; i < 600 && cabs.speed(uid) > 0.05; i++) run(1);
    const s = traffic.find(uid)!, side = [Math.cos(s.yaw), -Math.sin(s.yaw)] as const;
    // stood 2.6 m out from its driver's side, facing it
    player.respawn(new THREE.Vector3(s.x + side[0] * 2.6, 0.02, s.z + side[1] * 2.6), s.yaw - Math.PI / 2);
    follow.snapBehind(player.character.root.position, s.yaw - Math.PI / 2, 1.8);
    run(30);
    drive.takeTraffic(uid);
    const shots = until(x => x.phase === "pull"), turn = 0.02;
    let was = shots.at(-1)!;
    // the look's the player's while they're hauling the driver out, too
    const now = run(10, { lookX: turn });
    expect(turned(was.yaw, now.at(-1)!.yaw)).toBeCloseTo(-turn * 10, 1);
    was = now.at(-1)!;
    const rest = [was, ...until(x => x.phase === "seated"), ...run(40)];
    for (const part of [shots, rest]) {
      const j = jumps(part);
      expect(j.dv, j.at).toBeLessThan(0.6);
      expect(j.dw, j.at).toBeLessThan(0.12);
      expect(j.hips).toBeLessThan(0.07);
    }
    expect(drive.driving).toBe(true);
    // (the traffic has let it go, and whoever was driving is out)
    expect(traffic.find(uid)).toBeNull();
    expect([...new Set(rest.map(x => x.phase))]).toEqual(expect.arrayContaining(["pull", "step", "sit", "close", "grip", "seated"]));
    busy = false;
  });

  it("a traffic car whose detailed model isn't in yet is held a little longer for it; if it never comes, it's let go to drive on", async () => {
    if (drive.driving) drive.exit();
    busy = true;
    const take = vi.spyOn(cabs, "take"), hold = vi.spyOn(cabs, "hold");
    try {
      player.respawn(new THREE.Vector3(70, 0.02, 0), 0);
      run(60);
      // (one on its way: not one queued behind the car the test before left standing in the road)
      let uid = -1;
      for (let i = 0; i < 1500 && uid < 0; i++) { run(1); uid = traffic.near(60, 0, 80).find(s => s.kind.model.door && s.speed > 6)?.uid ?? -1; }
      expect(uid).toBeGreaterThanOrEqual(0);
      // (whichever of the catalog's it is: only a few have their detailed model in here)
      const id = traffic.find(uid)!.kind.name;
      setNearSource(id, await readNear(id));
      const beside = () => { const s = traffic.find(uid)!, x = Math.cos(s.yaw), z = -Math.sin(s.yaw); player.respawn(new THREE.Vector3(s.x + x * 2.6, 0.02, s.z + z * 2.6), s.yaw - Math.PI / 2); };
      cabs.hold(uid, true);
      for (let i = 0; i < 600 && cabs.speed(uid) > 0.05; i++) run(1);
      beside();
      run(20);
      // never in: let go within a few seconds
      take.mockReturnValue(null);
      hold.mockClear();
      drive.takeTraffic(uid);
      // (and off again in their own time: some drivers take a second or two over it)
      run(620);
      expect(hold).toHaveBeenLastCalledWith(uid, false);
      expect(drive.boarding).toBeNull();
      expect(traffic.find(uid)!.speed).toBeGreaterThan(0.5);
      // in after a moment: taken as ever
      cabs.hold(uid, true);
      for (let i = 0; i < 600 && cabs.speed(uid) > 0.05; i++) run(1);
      beside();
      run(20);
      drive.takeTraffic(uid);
      run(90);
      expect(drive.boarding).toBeNull();
      expect(traffic.find(uid)!.held).toBe(true);
      take.mockRestore();
      run(3);
      expect(drive.boarding).not.toBeNull();
      drive.abandon();
    } finally { take.mockRestore(); hold.mockRestore(); busy = false; }
  });

  it("its lamps stay off as the door opens, and come up smoothly once the engine's been started from the seat", () => {
    dark = 1;
    try {
      beside("lc300");
      const heads: { phase: string; head: number; tail: number }[] = [];
      const lamps = () => { const c = (drive as unknown as { driven: { rig: { lights: { now: { head: number; drl: number } } } | null } | null }).driven, n = c?.rig?.lights.now; return { head: n?.head ?? 0, tail: n?.drl ?? 0 }; };
      frame({}, "KeyE");
      for (let i = 0; i < 700; i++) { const s = frame(); heads.push({ phase: s.phase, ...lamps() }); }
      const by = (p: string) => heads.filter(h => h.phase === p);
      for (const p of ["reach", "open", "step", "sit"]) { expect(by(p).length, p).toBeGreaterThan(3); expect(Math.max(...by(p).map(h => Math.max(h.head, h.tail))), p).toBe(0); }
      expect(heads.at(-1)!.head).toBeCloseTo(1, 3);
      expect(heads.at(-1)!.tail).toBeCloseTo(1, 3);
      // (up over about a second, no frame of it more than a few hundredths)
      for (let i = 1; i < heads.length; i++) expect(heads[i]!.head - heads[i - 1]!.head).toBeLessThan(0.04);
      expect(heads.filter(h => h.head > 0.02 && h.head < 0.98).length).toBeGreaterThan(40);
      // and off as they turn to get out
      frame({}, "KeyE");
      run(60);
      expect(lamps().head).toBe(0);
    } finally { dark = 0; if (drive.driving) drive.exit(); }
  });

  it("held stopped with the menu or the map open, it doesn't back away; nor for a worn trigger", () => {
    beside("lc300");
    drive.enterNearest(20, false);
    until(s => s.phase === "seated");
    const car = () => (drive as unknown as { driven: { pos: THREE.Vector3 } }).driven.pos;
    // (going, then the menu's opened: stopped, and there it stays)
    held.add("KeyW"); run(150); held.delete("KeyW");
    const rest = (secs: number) => { for (let i = 0; i < secs * 60; i++) { drive.update(STEP, false, false); drive.steer(NONE, true); drive.fixedStep(STEP); world.step(STEP); drive.frame(STEP, 1); drive.view(STEP); } };
    rest(6);
    const a = car().clone();
    rest(6);
    expect(car().distanceTo(a)).toBeLessThan(0.05);
    // (a trigger that never quite comes back up)
    worn = 0.08;
    run(300);
    worn = 0;
    expect(car().distanceTo(a)).toBeLessThan(0.05);
    // (and the brake held on purpose still reverses)
    held.add("KeyS"); run(200); held.delete("KeyS");
    expect(car().distanceTo(a)).toBeGreaterThan(1.5);
    if (drive.driving) drive.exit();
  });

  it("isn't offered through a wall, nor brought into a room: not while you're in a building, or at a door that E opens", () => {
    beside("lc300");
    // (walked up to it, as `beside` leaves you by it)
    const c = drive.debug.at(-1)!, side = c.width / 2 + 0.7;
    player.respawn(new THREE.Vector3(c.x + Math.cos(c.yaw) * side, 0.02, c.z - Math.sin(c.yaw) * side), Math.atan2(-Math.cos(c.yaw), Math.sin(c.yaw)));
    run(5);
    drive.update(1 / 60, true, false);
    expect(drive.prompting, "outdoors, beside it").toBe(true);
    for (const at of ["inside", "door"] as const) {
      tapped.add("KeyE");
      drive.update(1 / 60, true, false, at);
      tapped.clear();
      expect(drive.prompting, at).toBe(false);
      expect(drive.driving || drive.boarding, at).toBeFalsy();
    }
    const before = drive.debug.map(v => [v.x, v.z]);
    tapped.add("KeyB");
    drive.update(1 / 60, true, false, "inside");
    tapped.clear();
    expect(drive.debug.map(v => [v.x, v.z])).toEqual(before);
  }, 60000);
});
