import * as THREE from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { FollowCamera } from "../src/engine/core/FollowCamera";
import type { Controls, Input } from "../src/engine/core/Input";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { Player } from "../src/engine/player/Player";
import { hornNote, steerLimit, REST } from "../src/engine/vehicle/logic";
import { driveSpec, isDriveable } from "../src/engine/vehicle/specs";
import { Drive } from "../src/playground/drive/Drive";
import { ENV } from "../src/world/env/shared";
import { blinkAt } from "../src/world/traffic/carGlow";
import { modelsInPlay } from "../src/world/traffic/carPool";
import { PLAYER, playerAssets } from "./helpers/character";
import { useModelCars } from "./helpers/modelCars";

/**
 * The driver's switches and nothing sudden, in the game itself (playground/drive/Drive.ts) on a
 * flat plain with no screen: the real physics, car, lamps and camera, played frame by frame as the
 * game's loop does, the keys and a controller's buttons pressed by the test. The horn (the left
 * stick pressed in, or B), the main beam flashed (the right stick pressed in, or F), the indicators
 * (the D-pad's left and right, or Z and C) and the hazard lights (its down, or X): only at the wheel.
 */

vi.setConfig({ testTimeout: 240000 });

const STEP = 1 / 60;
const NONE: Controls = { moveX: 0, moveY: 0, steer: 0, sprint: false, dash: false, punch: false, jump: false, crouch: false, lookX: 0, lookY: 0, zoom: 0, aim: 0, device: "keyboard" };
const KIND = "lc300";

let world: PhysicsWorld, player: Player, drive: Drive, follow: FollowCamera, camera: THREE.PerspectiveCamera, scene: THREE.Scene;
const keys = new Set<string>(), taps = new Set<string>();
/** the controller's buttons (0 … 1), and as they were the frame before */
const pad: Record<string, number> = {}, was: Record<string, number> = {};
const ctl: Controls = { ...NONE };
/** is the game the player's (false: a menu's open)? and how dark it is */
let game = true, night = 0;
/** what the car's horn and its indicator relay were told, and what the game was told of the horn and the flashes */
const horns: { on: boolean; x: number; z: number; pitch: number }[] = [];
const ticks: { tock: boolean; lit: number }[] = [];
const heard: { what: "horn" | "flash"; x: number; z: number; yaw: number }[] = [];
/** the forward acceleration's biggest change in one physics step since `watch()`, m/s² */
let lastV: number | null = null, lastA: number | null = null, worstStep = 0;
const time0 = ENV.time.value, night0 = ENV.night.value;

const car = () => (drive as unknown as { driven: { pos: THREE.Vector3; rot: THREE.Quaternion; hazards?: boolean; live: { forwardSpeed: number; place(at: object, yaw: number): void; setVelocity(v: object): void }; rig: { lights: { now: { head: number; indicator: number; flash: number } } } | null } | null }).driven;
const inner = () => drive as unknown as { lastIn: { forward: number; brake: number; right: number }; steerNow: number };
const yawOf = (q: THREE.Quaternion) => Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));

beforeAll(async () => {
  await useModelCars([KIND]);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const el = () => ({ className: "", hidden: false, innerHTML: "", append() {} });
  vi.stubGlobal("document", { createElement: el });
  world = await PhysicsWorld.create();
  world.addBox({ x: 6000, y: 2, z: 6000 }, { x: 0, y: -1, z: 0 }, { friction: 0.8 });
  const assets = await playerAssets();
  player = new Player(assets, world, PLAYER, new THREE.Vector3(0, 0.02, 0), 0);
  player.stand.weight = 1;
  camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 1000);
  follow = new FollowCamera(camera);
  const down = (b: string) => (pad[b] ?? 0) > 0.5;
  const input = {
    tapped: (k: string) => taps.has(k), keyHeld: (k: string) => keys.has(k),
    padTapped: (b: string) => down(b) && !((was[b] ?? 0) > 0.5), padHeld: down, padValue: (b: string) => pad[b] ?? 0,
    lastDevice: "keyboard", rumble() {}, hum() {},
  } as unknown as Input;
  scene = new THREE.Scene();
  scene.add(player.character.root);
  drive = new Drive({
    scene, world, stage: { append() {} } as unknown as HTMLElement, camera, input, player, follow, toast() {},
    spots: [], roads: [], floorAt: () => 0, seaAt: () => -Infinity, cityAt: () => true, night: () => night,
    horn: (on, x, z, pitch) => horns.push({ on, x, z, pitch }),
    tick: tock => ticks.push({ tock, lit: blinkAt(ENV.time.value) }),
  });
  // (the second one brought, the one that's got into, is the model these figures are for)
  const turns = modelsInPlay().filter(m => isDriveable(m.id));
  (drive as unknown as { bigTurn: number }).bigTurn = turns.findIndex(m => m.id === KIND) + turns.length - 1;
  drive.onHorn = (x, z, yaw) => heard.push({ what: "horn", x, z, yaw });
  drive.onFlash = (x, z, yaw) => heard.push({ what: "flash", x, z, yaw });
}, 240000);

afterAll(() => { ENV.time.value = time0; ENV.night.value = night0; });

/** a frame of the game (the loop's parts that matter here); `press`: keys tapped this frame */
function frame(...press: string[]): void {
  for (const k of press) taps.add(k);
  drive.update(STEP, game, false);
  taps.clear();
  Object.assign(was, pad);
  if (!drive.steer(ctl, !game)) {
    const { fx, fz, rx, rz } = follow.basis();
    player.control({ x: fx * ctl.moveY + rx * ctl.moveX, z: fz * ctl.moveY + rz * ctl.moveX, mode: "walk", jump: false, aim: false, aimYaw: Math.atan2(fx, fz) });
  }
  if (!drive.driving) player.fixedStep(STEP);
  drive.fixedStep(STEP);
  world.step(STEP);
  const c = car();
  if (c) {
    const v = c.live.forwardSpeed;
    if (lastV !== null) {
      const a = (v - lastV) / STEP;
      if (lastA !== null) worstStep = Math.max(worstStep, Math.abs(a - lastA));
      lastA = a;
    }
    lastV = v;
  } else lastV = lastA = null;
  if (!drive.driving) player.frame(STEP, 1, () => ({ y: 0, normal: new THREE.Vector3(0, 1, 0) }));
  ENV.time.value += STEP;
  drive.frame(STEP, 1);
  if (!drive.view(STEP)) follow.update(STEP, player.character.root.position, 1.8, [], () => 0);
  camera.updateMatrixWorld();
}

/** `secs` of the game; `each` before every frame (its time since the start) */
function run(secs: number, each?: (t: number) => void): void {
  for (let i = 0; i < Math.round(secs / STEP); i++) { each?.(i * STEP); frame(); }
}

/** a button pressed for a frame (a tap), then let go */
function tap(button: string): void {
  pad[button] = 1;
  frame();
  pad[button] = 0;
  frame();
}

function watch(): void { lastV = lastA = null; worstStep = 0; }

/** everything let go, and the lists emptied */
function quiet(): void {
  keys.clear();
  for (const b of Object.keys(pad)) pad[b] = 0;
  Object.assign(ctl, NONE);
  game = true;
  horns.length = ticks.length = heard.length = 0;
}

/** in the car, stopped at (x, z) facing +z (the first time: one's brought, and got into) */
function seated(x = 0, z = 0, speed = 0): void {
  quiet();
  if (!drive.driving) {
    player.respawn(new THREE.Vector3(x, 0.02, z), 0);
    follow.snapBehind(player.character.root.position, 0, 1.8);
    run(0.3);
    if (!(drive as unknown as { cars: unknown[] }).cars.length) drive.summon(KIND);
    run(0.6);
    expect(drive.enterNearest(60)).toBe(true);
    run(3);
  }
  const c = car()!;
  c.live.place({ x, y: 0.4, z }, 0);
  c.live.setVelocity({ x: 0, y: 0, z: speed });
  run(1.2);
  // (signals off, as a fresh start)
  const s = drive.switched.signal;
  if (s === 2) taps.add("KeyX");
  frame();
  const turn = drive.switched.signal;
  if (turn === 1) frame("KeyZ");
  if (turn === -1) frame("KeyC");
  expect(drive.switched).toEqual({ signal: 0, flash: false, horn: false });
  quiet();
}

/** hold the car at `kmh` with the accelerator key (call each frame) */
const cruise = (kmh: number) => { if (car()!.live.forwardSpeed < kmh / 3.6) keys.add("KeyW"); else keys.delete("KeyW"); };

describe("on foot, the buttons are the walker's", () => {
  it("no horn, no flash and no signal from the sticks, the D-pad or the keys; the right stick held still brings a vehicle", () => {
    quiet();
    const summon = vi.spyOn(drive, "summon");
    run(0.3);
    for (const b of ["LS", "RS", "Left", "Right", "Down"]) { tap(b); expect(drive.switched, b).toEqual({ signal: 0, flash: false, horn: false }); }
    for (const k of ["KeyF", "KeyZ", "KeyX", "KeyC"]) { keys.add(k); frame(k); keys.delete(k); frame(); expect(drive.switched, k).toEqual({ signal: 0, flash: false, horn: false }); }
    pad.LS = 1;
    run(0.5);
    pad.LS = 0;
    expect(horns.some(h => h.on)).toBe(false);
    expect(heard).toEqual([]);
    expect(ticks).toEqual([]);
    expect(summon).not.toHaveBeenCalled();
    // (held in for most of a second: a vehicle's brought, as it always was; and B does the same)
    pad.RS = 1;
    run(1);
    pad.RS = 0;
    expect(summon).toHaveBeenCalledTimes(1);
    expect(drive.switched.flash).toBe(false);
    frame("KeyB");
    expect(summon).toHaveBeenCalledTimes(2);
    expect(drive.driving).toBe(false);
    summon.mockRestore();
  });
});

describe("at the wheel", () => {
  it("the left stick pressed in sounds the horn for as long as it's held, and B does; the game's told once each time", () => {
    seated();
    const summon = vi.spyOn(drive, "summon");
    const c = car()!;
    for (const press of [() => { pad.LS = 1; }, () => { keys.add("KeyB"); taps.add("KeyB"); }]) {
      quiet();
      run(0.2);
      expect(horns).toEqual([]);
      press();
      run(0.6);
      expect(drive.switched.horn).toBe(true);
      // every frame it's held, from where the car is, at its own note
      expect(horns.length).toBe(Math.round(0.6 / STEP));
      for (const h of horns) {
        expect(h.on).toBe(true);
        expect(Math.hypot(h.x - c.pos.x, h.z - c.pos.z)).toBeLessThan(0.5);
        expect(h.pitch).toBe(hornNote(driveSpec(KIND).mass));
      }
      expect(heard.length).toBe(1);
      expect(heard[0]!.what).toBe("horn");
      expect(Math.hypot(heard[0]!.x - c.pos.x, heard[0]!.z - c.pos.z)).toBeLessThan(0.5);
      expect(Math.abs(heard[0]!.yaw - yawOf(c.rot))).toBeLessThan(0.05);
      pad.LS = 0; keys.delete("KeyB");
      frame();
      // let go: told to stop, once
      expect(horns.at(-1)!.on).toBe(false);
      expect(drive.switched.horn).toBe(false);
      const n = horns.length;
      run(0.3);
      expect(horns.length).toBe(n);
      expect(heard.length).toBe(1);
    }
    // a tap: a short beep (started and stopped)
    quiet();
    tap("LS");
    expect(horns.map(h => h.on)).toEqual([true, false]);
    // (and B at the wheel brings nothing)
    expect(summon).not.toHaveBeenCalled();
    summon.mockRestore();
  });

  it("stops the horn when a menu takes the controls, and when the driver gets out", () => {
    seated();
    pad.LS = 1;
    run(0.2);
    expect(drive.switched.horn).toBe(true);
    game = false;
    frame();
    expect(drive.switched.horn).toBe(false);
    expect(horns.at(-1)!.on).toBe(false);
    game = true;
    run(0.2);
    expect(drive.switched.horn).toBe(true);
    drive.exit();
    frame();
    expect(drive.switched.horn).toBe(false);
    expect(horns.at(-1)!.on).toBe(false);
    pad.LS = 0;
    run(0.5);
  });

  it("the right stick pressed in flashes the main beam: a tap a quarter of a second, held for as long as it's held, by day too; F the same", () => {
    seated();
    const summon = vi.spyOn(drive, "summon");
    const c = car()!;
    expect(c.rig).toBeTruthy();
    const lamps = c.rig!.lights.now;
    for (const way of ["RS", "KeyF"]) {
      quiet();
      run(0.3);
      expect(lamps.flash).toBe(0);
      // (broad daylight: the dipped lamps are off)
      expect(lamps.head).toBe(0);
      // a tap
      if (way === "RS") pad.RS = 1; else keys.add("KeyF");
      frame();
      pad.RS = 0; keys.delete("KeyF");
      // (two flashes, and dark between them)
      let on = 0, peak = 0, times = 1, was = drive.switched.flash, dip = 1;
      for (let i = 0; i < 60; i++) {
        frame();
        const lit = drive.switched.flash;
        if (lit) on += STEP; else if (times === 1) dip = Math.min(dip, lamps.flash);
        if (lit && !was) times++;
        was = lit; peak = Math.max(peak, lamps.flash);
      }
      expect(times, way).toBe(2);
      expect(dip, way).toBeLessThan(0.1);
      // (quick: a tenth of a second or so each)
      expect(on, way).toBeGreaterThan(0.13);
      expect(on, way).toBeLessThan(0.25);
      expect(peak, way).toBeGreaterThan(0.95);
      expect(lamps.flash).toBe(0);
      expect(heard.map(h => h.what)).toEqual(["flash"]);
      // held: the two, and then on for as long as it is
      if (way === "RS") pad.RS = 1; else keys.add("KeyF");
      run(1.5, t => { if (t > 0.75) { expect(drive.switched.flash).toBe(true); expect(lamps.flash).toBeGreaterThan(0.95); } });
      pad.RS = 0; keys.delete("KeyF");
      run(0.4);
      expect(drive.switched.flash).toBe(false);
      expect(lamps.flash).toBe(0);
      expect(heard.map(h => h.what)).toEqual(["flash", "flash"]);
    }
    // (held that long at the wheel, the right stick brings nothing: it's the flash only)
    expect(summon).not.toHaveBeenCalled();
    summon.mockRestore();
  });

  it("at night the flash is brighter than the dipped lamps: their faces, and the beams on the road", () => {
    seated();
    night = 1;
    ENV.night.value = 1;
    run(1.5);
    const lamps = car()!.rig!.lights.now;
    expect(lamps.head).toBeCloseTo(1, 2);
    const beams: THREE.SpotLight[] = [];
    scene.traverse(o => { if (o.name === "headlamp beam") beams.push(o as THREE.SpotLight); });
    expect(beams.length).toBe(2);
    const dipped = beams.map(b => b.intensity), reach = beams.map(b => b.target.position.distanceTo(b.position));
    for (const d of dipped) expect(d).toBeGreaterThan(50);
    pad.RS = 1;
    run(0.75);
    expect(lamps.flash).toBeGreaterThan(0.95);
    // (the dipped lamps' own level isn't what's changed: the flash is over it)
    expect(lamps.head).toBeCloseTo(1, 2);
    beams.forEach((b, i) => {
      expect(b.intensity).toBeGreaterThan(dipped[i]! * 2);
      expect(b.target.position.distanceTo(b.position)).toBeGreaterThan(reach[i]! + 8);
    });
    pad.RS = 0;
    run(0.5);
    beams.forEach((b, i) => expect(b.intensity).toBeCloseTo(dipped[i]!, 0));
    night = 0;
    ENV.night.value = night0;
    run(1);
  });

  it("the D-pad's left and right are the indicators (again: off; the other side: over to it), its down the hazard lights; Z, C and X the same", () => {
    seated();
    const lamps = car()!.rig!.lights.now;
    const shows = (signal: number, why: string) => { expect(drive.switched.signal, why).toBe(signal); frame(); expect(lamps.indicator, why).toBe(signal); };
    for (const [left, right, hazards] of [["Left", "Right", "Down"], ["KeyZ", "KeyC", "KeyX"]] as const) {
      const press = (b: string) => { if (b.startsWith("Key")) { frame(b); frame(); } else tap(b); };
      press(left); shows(1, `${left}`);
      press(left); shows(0, `${left} again`);
      press(right); shows(-1, `${right}`);
      press(left); shows(1, `${right} then ${left}`);
      press(right); shows(-1, `${left} then ${right}`);
      press(hazards); shows(2, `${hazards}`);
      // (the hazard lights off: the signal that was on is still on)
      press(hazards); shows(-1, `${hazards} again`);
      press(right); shows(0, `${right} off`);
    }
    // held down, a button is one press
    pad.Left = 1;
    run(1);
    expect(drive.switched.signal).toBe(1);
    pad.Left = 0;
    frame();
    tap("Left");
    expect(drive.switched.signal).toBe(0);
    // a menu open: the D-pad is the menu's
    game = false;
    tap("Left"); tap("Down");
    frame("KeyZ");
    game = true;
    frame();
    expect(drive.switched.signal).toBe(0);
  });

  it("ticks and tocks in time with the lamps while a signal's on, and not otherwise", () => {
    seated();
    run(1);
    expect(ticks).toEqual([]);
    tap("Right");
    ticks.length = 0;
    run(4);
    // (a blink every two thirds of a second: a tick as the lamps come on, a tock as they go out)
    expect(ticks.length).toBeGreaterThanOrEqual(10);
    expect(ticks.length).toBeLessThanOrEqual(13);
    ticks.forEach((t, i) => {
      if (i) expect(t.tock).toBe(!ticks[i - 1]!.tock);
      if (t.tock) expect(t.lit).toBeLessThanOrEqual(0.5); else expect(t.lit).toBeGreaterThan(0.5);
    });
    tap("Right");
    ticks.length = 0;
    run(1.5);
    expect(ticks).toEqual([]);
  });

  it("getting out puts the indicator off; hazard lights left on stay on the car, and are on when it's got back into", () => {
    seated();
    tap("Left");
    expect(drive.switched.signal).toBe(1);
    drive.exit();
    run(0.5);
    expect(drive.driving).toBe(false);
    expect(drive.switched.signal).toBe(0);
    expect(ticks.length).toBeLessThan(3);
    expect(drive.enterNearest(60)).toBe(true);
    run(3);
    expect(drive.switched.signal).toBe(0);
    tap("Down");
    expect(drive.switched.signal).toBe(2);
    const c = car()!, lamps = c.rig!.lights.now;
    drive.exit();
    ticks.length = 0;
    run(1);
    // (nobody in it: its lamps still flash, and nothing ticks)
    expect(c.hazards).toBe(true);
    expect(lamps.indicator).toBe(2);
    expect(ticks).toEqual([]);
    expect(drive.enterNearest(60)).toBe(true);
    run(3);
    expect(drive.switched.signal).toBe(2);
    tap("Down");
    expect(drive.switched.signal).toBe(0);
  });

  it("a signal cancels itself after a corner, once the wheel's back; not half way round", () => {
    seated(-300, 0, 8);
    tap("Left");
    const c = car()!;
    let half = false, done = -1;
    // round to the left a quarter turn at 30 km/h, then straight on
    run(14, t => {
      cruise(30);
      const turned = yawOf(c.rot);
      ctl.steer = t > 1 && turned < 1.45 && done < 0 ? -1 : 0;
      if (turned > 0.7 && turned < 0.9) { half = true; expect(drive.switched.signal).toBe(1); }
      if (turned >= 1.45 && done < 0) done = t;
      if (done >= 0 && t > done + 2) expect(drive.switched.signal).toBe(0);
    });
    expect(half).toBe(true);
    expect(done).toBeGreaterThan(0);
    expect(drive.switched.signal).toBe(0);
  });

  it("and after a lane change, once the car's across and straight; not for a long bend", () => {
    seated(300, -900, 16);
    tap("Right");
    const c = car()!;
    const x0 = c.pos.x;
    let across = 0, cancelledAt = -1;
    // a lane to the right (−x, facing +z), steered as a driver does: the nose a few degrees over, then back
    run(12, t => {
      cruise(60);
      across = x0 - c.pos.x;
      const nose = t < 1.5 ? 0 : -Math.max(0, Math.min(0.07, 0.05 * (3.5 - across)));
      ctl.steer = Math.max(-1, Math.min(1, (yawOf(c.rot) - nose) * 6));
      if (drive.switched.signal === 0 && cancelledAt < 0) { cancelledAt = t; expect(across).toBeGreaterThan(2.2); }
    });
    expect(across).toBeGreaterThan(3);
    expect(cancelledAt).toBeGreaterThan(1.5);
    expect(drive.switched.signal).toBe(0);
    // a long bend to the left at 80 km/h, signalling left all the way round and on after it
    ctl.steer = 0;
    tap("Left");
    const from = yawOf(c.rot);
    run(16, t => {
      cruise(80);
      ctl.steer = t > 4 && t < 12 ? -0.22 : 0;
      expect(drive.switched.signal).toBe(1);
    });
    // (it was a bend: a good part of a quarter turn)
    expect(Math.abs(yawOf(c.rot) - from)).toBeGreaterThan(0.35);
    expect(drive.switched.signal).toBe(1);
    tap("Left");
  });
});

describe("nothing sudden at the wheel", () => {
  it("a pedal under a key comes in and out over a moment; a trigger's pull is passed as it's given", () => {
    seated(600, 0);
    const steps: number[] = [];
    keys.add("KeyW");
    run(0.5, () => steps.push(inner().lastIn.forward));
    expect(steps[1]!).toBeGreaterThan(0);
    expect(steps[1]!).toBeLessThan(0.2);
    for (let i = 1; i < steps.length; i++) expect(steps[i]! - steps[i - 1]!).toBeLessThan(0.12);
    expect(steps.at(-1)).toBe(1);
    keys.delete("KeyW");
    steps.length = 0;
    run(0.3, () => steps.push(inner().lastIn.forward));
    for (let i = 1; i < steps.length; i++) expect(steps[i - 1]! - steps[i]!).toBeLessThan(0.2);
    expect(steps.at(-1)).toBe(0);
    // the brake the same, at speed
    car()!.live.setVelocity({ x: 0, y: 0, z: 20 });
    run(0.3);
    keys.add("KeyS");
    steps.length = 0;
    run(0.5, () => steps.push(inner().lastIn.brake));
    expect(steps[1]!).toBeLessThan(0.2);
    for (let i = 1; i < steps.length; i++) expect(steps[i]! - steps[i - 1]!).toBeLessThan(0.12);
    expect(steps.at(-1)).toBe(1);
    keys.delete("KeyS");
    run(0.5);
    // a trigger pulled all at once: all at once
    pad.RT = 1;
    frame(); frame();
    expect(inner().lastIn.forward).toBe(1);
    pad.RT = 0.4;
    frame(); frame();
    expect(inner().lastIn.forward).toBeCloseTo((0.4 - REST) / (1 - REST), 5);
    pad.RT = 0;
    frame(); frame();
    expect(inner().lastIn.forward).toBe(0);
  });

  it("the brake key held to a stop and on into reverse, then the accelerator from there: no kick in the back", () => {
    seated(900, 0, 15);
    keys.add("KeyS");
    watch();
    // (to a stop, and back to 6 m/s in reverse)
    run(9);
    expect(car()!.live.forwardSpeed).toBeLessThan(-4);
    // m/s² of change in a step: it was 8 to 9.5 (the brakes on at once, off at once at walking pace, the gear taken rolling)
    expect(worstStep).toBeLessThan(3.5);
    keys.delete("KeyS");
    keys.add("KeyW");
    watch();
    run(5);
    expect(car()!.live.forwardSpeed).toBeGreaterThan(2);
    expect(worstStep).toBeLessThan(3.5);
  });

  it("the steering key at speed leans the wheel over and lets it back, with no step in how fast it turns", () => {
    seated(1200, 0, 60 / 3.6);
    const spec = driveSpec(KIND);
    let at = inner().steerNow, rate = 0, kick = 0, fastest = 0, reached = -1;
    const each = (t: number) => {
      cruise(60);
      const now = inner().steerNow, r = (now - at) / STEP;
      kick = Math.max(kick, Math.abs(r - rate));
      fastest = Math.max(fastest, Math.abs(r));
      if (reached < 0 && Math.abs(now) > steerLimit(car()!.live.forwardSpeed, spec) * 0.98) reached = t;
      at = now; rate = r;
    };
    ctl.steer = 1;
    run(0.8, each);
    // (it was there in a sixth of a second, its speed all at once)
    expect(reached).toBeGreaterThan(0.25);
    expect(reached).toBeLessThan(0.6);
    ctl.steer = 0;
    run(0.8, each);
    expect(inner().steerNow).toBe(0);
    expect(kick).toBeLessThan(fastest * 0.4);
  });

  it("reversing fast, the camera swings round to look over the tail, and back: never all at once", () => {
    seated(1500, 0);
    const dir = new THREE.Vector3();
    let yaw = 0, rate = 0, kick = 0, fastest = 0, first = true, swung = 0;
    const each = () => {
      camera.getWorldDirection(dir);
      const now = Math.atan2(dir.x, dir.z);
      if (!first) {
        const r = Math.atan2(Math.sin(now - yaw), Math.cos(now - yaw)) / STEP;
        kick = Math.max(kick, Math.abs(r - rate));
        fastest = Math.max(fastest, Math.abs(r));
        rate = r;
      }
      first = false;
      yaw = now;
      swung = Math.max(swung, Math.abs(Math.atan2(Math.sin(now), Math.cos(now))));
    };
    keys.add("KeyS");
    run(8, each);
    // (it did look back: right round)
    expect(swung).toBeGreaterThan(3);
    keys.delete("KeyS");
    keys.add("KeyW");
    run(6, each);
    keys.delete("KeyW");
    camera.getWorldDirection(dir);
    expect(Math.abs(Math.atan2(dir.x, dir.z))).toBeLessThan(0.3);
    // degrees a second: at its fastest, and the most it changes from one frame to the next (it was 440, all in one frame)
    expect(fastest * 57.3).toBeLessThan(300);
    expect(kick * 57.3).toBeLessThan(30);
  });
});

describe("a vehicle with no rig of lamps to show them", () => {
  it("has the same horn and switches (its model isn't in yet), and nothing breaks", () => {
    quiet();
    if (drive.driving) { drive.exit(); run(0.5); }
    // (another kind, whose close-up model this test never loaded)
    drive.summon("charger-hellcat");
    run(0.6);
    expect(drive.enterNearest(60)).toBe(true);
    run(3);
    const c = car()!;
    expect(c.rig).toBeNull();
    quiet();
    night = 1;
    for (const b of ["Left", "Right", "Down", "Down", "Right"]) tap(b);
    expect(drive.switched.signal).toBe(0);
    tap("Left");
    expect(drive.switched.signal).toBe(1);
    pad.LS = 1; pad.RS = 1;
    run(0.5);
    expect(drive.switched).toEqual({ signal: 1, flash: true, horn: true });
    // (its horn's note is its own: a lighter car's is higher)
    expect(horns.at(-1)!.pitch).toBe(hornNote(driveSpec("charger-hellcat").mass));
    expect(horns.at(-1)!.pitch).toBeGreaterThan(hornNote(driveSpec(KIND).mass));
    pad.LS = 0; pad.RS = 0;
    run(0.5);
    expect(drive.switched).toEqual({ signal: 1, flash: false, horn: false });
    expect(heard.map(h => h.what).sort()).toEqual(["flash", "horn"]);
    night = 0;
    drive.exit();
    run(0.5);
    expect(drive.switched.signal).toBe(0);
  });
});
