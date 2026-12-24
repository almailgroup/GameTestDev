import * as THREE from "three";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { FollowCamera } from "../src/engine/core/FollowCamera";
import type { Controls, Input } from "../src/engine/core/Input";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { Player } from "../src/engine/player/Player";
import { Drive } from "../src/playground/drive/Drive";
import { clearCars } from "../src/world/env/carSpots";
import type { CarPlace } from "../src/world/real/blocks/life";
import { ParkedPlaces } from "../src/world/real/life/parked";
import { StaticProbe } from "../src/engine/vehicle/probe";
import { PLAYER, playerAssets } from "./helpers/character";
import { useModelCars } from "./helpers/modelCars";

/**
 * One of the world's parked cars (real/life/parked.ts) got into and driven off its strip: the real
 * physics, on a flat plain, a wall before it and another car close beside it, as before a house.
 */
vi.setConfig({ testTimeout: 90000 });

const STEP = 1 / 60;
const NONE: Controls = { moveX: 0, moveY: 0, steer: 0, sprint: false, dash: false, punch: false, jump: false, crouch: false, lookX: 0, lookY: 0, zoom: 0, aim: 0, device: "keyboard" };
let world: PhysicsWorld, player: Player, drive: Drive, follow: FollowCamera, parked: ParkedPlaces;
const tapped = new Set<string>(), held = new Set<string>();

beforeAll(async () => {
  await useModelCars(["f150", "g63", "lc300-tt", "traverse"]);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("document", { createElement: () => ({ className: "", hidden: false, innerHTML: "", append() {} }) });
  clearCars();
  world = await PhysicsWorld.create();
  world.addBox({ x: 400, y: 2, z: 400 }, { x: 0, y: -1, z: 0 }, { friction: 0.8 });
  player = new Player(await playerAssets(), world, PLAYER, new THREE.Vector3(0, 0.02, 0), 0);
  player.stand.weight = 1;
  const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 1000), scene = new THREE.Scene();
  follow = new FollowCamera(camera);
  scene.add(player.character.root);
  parked = new ParkedPlaces(world, null);
  // (as the game stands them: real/game.ts standOnFloor)
  const probe = new StaticProbe(world, true);
  drive = new Drive({
    scene, world, stage: { append() {} } as unknown as HTMLElement, camera, player, follow, toast() {},
    input: { tapped: (k: string) => tapped.has(k), keyHeld: (k: string) => held.has(k), padTapped: () => false, padHeld: () => false, padValue: () => 0, lastDevice: "keyboard", rumble() {}, hum() {} } as unknown as Input,
    spots: [], roads: [], floorAt: () => 0, seaAt: () => -Infinity, cityAt: () => true, night: () => 0, standAt: (x, z, y) => Math.max(0, probe.groundY(x, y + 0.4, z, 0.8) ?? -Infinity),
    parked: { near: (x, z, r, into) => parked.near(x, z, r, into), take: s => parked.take(s) },
  });
}, 120000);

function frame(ctl: Partial<Controls> = {}, press?: string): void {
  if (press) tapped.add(press);
  drive.update(STEP, true, false);
  tapped.clear();
  const c = { ...NONE, ...ctl };
  if (!drive.steer(c, false)) player.control({ x: 0, z: 0, mode: "walk", jump: false, aim: false, aimYaw: 0 });
  if (!drive.driving) player.fixedStep(STEP);
  drive.fixedStep(STEP);
  world.step(STEP);
  if (!drive.driving) player.frame(STEP, 1, () => ({ y: 0, normal: new THREE.Vector3(0, 1, 0) }));
  drive.frame(STEP, 1);
  drive.view(STEP);
  player.character.root.updateMatrixWorld(true);
}

const place = (x: number, z: number, yaw: number): CarPlace => ({ x, y: 0, z, yaw, where: "home", stay: 0, steer: 0, long: 5.9 });

let wall: ReturnType<PhysicsWorld["addBoxes"]> | null = null;
afterEach(() => { held.clear(); if (drive.driving) drive.exit(); for (let k = 0; k < 5; k++) frame(); parked.drop("strip"); if (wall) world.remove(wall); wall = null; });

describe("a parked car", () => {
  const X = 40, YAW = 0.23, hold = { n: 0 };
  // (the one beside: on its driver's side, or on the other; as near as they come: no room for the door)
  it.each([["f150", "g63", -2.97], ["lc300-tt", "f150", -2.97], ["traverse", "traverse", -2.97], ["f150", "g63", 2.97], ["g63", "f150", 2.97], ["traverse", "g63", 2.45]] as const)("a %s is got into on its strip, stays on its wheels, and backs out past the %s beside it (%f m)", (kind, beside, side) => {
    const Z = -160 + 60 * hold.n++, bx = X + side * 0.984, bz = Z - side * 0.18;
    wall = world.addBoxes([{ size: { x: 12, y: 2.6, z: 0.26 }, pos: { x: X + 0.75, y: 1.3, z: Z + 3.2 }, yaw: YAW }]);
    while (!parked.add("strip", [place(X, Z, YAW), place(bx, bz, 0.28)], null)) { /* */ }
    const a = parked.near(X, Z, 0.5, [])[0]!, b = parked.near(bx, bz, 0.5, [])[0]!;
    a.kind = kind; b.kind = beside; a.variant = b.variant = 0;
    // (between them, or from behind if there's no standing there)
    const beyond = side > 0 && side < 2.9 ? 0 : 1, back = beyond ? 0 : 3.4;
    for (let k = 0; k < 30; k++) parked.update({ x: X, z: Z }, STEP);
    player.respawn(new THREE.Vector3(X + Math.cos(YAW) * 1.35 * beyond - Math.sin(YAW) * back, 0.02, Z - Math.sin(YAW) * 1.35 * beyond - Math.cos(YAW) * back), beyond ? YAW - Math.PI / 2 : YAW);
    for (let k = 0; k < 40; k++) frame();
    expect(drive.prompting).toBe(true);
    frame({}, "KeyE");
    let n = 0;
    while (!(drive.driving && !drive.boarding) && n++ < 1200) frame();
    expect(drive.driving).toBe(true);
    for (let k = 0; k < 60; k++) frame();
    // (it's stood where it was left, on the ground)
    const at = drive.at!, off = () => Math.hypot(at.x - X, at.z - Z);
    expect(off()).toBeLessThan(0.1);
    expect(Math.abs(at.y)).toBeLessThan(0.06);
    let high = 0;
    held.add("KeyS");
    for (let k = 0; k < 200; k++) { frame(); high = Math.max(high, Math.abs(drive.at!.y)); }
    held.clear();
    expect(off()).toBeGreaterThan(5);
    expect(high).toBeLessThan(0.12);
  });
});
