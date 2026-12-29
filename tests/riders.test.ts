import * as THREE from "three";
import { appendFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { RIDERS, type Party, type Rider } from "../src/playground/drive/Riders";
import { TrafficCabs, driverOf } from "../src/playground/drive/TrafficCabs";
import { whoDrives } from "../src/world/traffic/drivers";
import { FACE_SEEN } from "../src/engine/character/faceLife";
import { personaOf } from "../src/engine/character/persona";
import { Traffic } from "../src/world/traffic/Traffic";
import type { VehicleRig } from "../src/world/traffic/vehicleRig";
import { phoneIn } from "../src/engine/animation/phone";
import { playerAssets } from "./helpers/character";
import { useModelCars } from "./helpers/modelCars";

/*
 * The people riding in the traffic's cars (playground/drive/Riders.ts), in the game's own classes on
 * a road with no screen: a different number in each car, each in a seat of their own under its roof,
 * carried with the car without a jump, their heads turning as heads do; only so many, only near; put
 * by when the car's gone; frightened when the car's taken.
 */

vi.setConfig({ testTimeout: 120000 });

const DT = 1 / 30;
interface Cab { uid: number; rig: VehicleRig; party: Party | null; driver: { seed: number; c: { bone(n: string): THREE.Object3D | undefined } } | null; parts: { cabin: { hip: number[]; seats?: unknown[] } } }
let traffic: Traffic, cabs: TrafficCabs, camera: THREE.PerspectiveCamera, scene: THREE.Scene;
const all = (): Cab[] => [...(cabs as unknown as { cabs: Map<number, Cab> }).cabs.values()];
const V = new THREE.Vector3(), M = new THREE.Matrix4();
/** where a bone is in its car's own frame */
function inCar(rig: VehicleRig, bone: THREE.Object3D, out = new THREE.Vector3()): THREE.Vector3 {
  rig.root.updateMatrixWorld(true);
  bone.updateWorldMatrix(true, false);
  return out.setFromMatrixPosition(bone.matrixWorld).applyMatrix4(M.copy(rig.root.matrixWorld).invert());
}
/** the way a head faces in its car's frame: its turn from straight ahead, radians (+ left) */
function headYaw(rig: VehicleRig, r: Rider): number {
  const head = r.body!.c.bone("Head")!, q = head.getWorldQuaternion(new THREE.Quaternion()).premultiply(rig.root.getWorldQuaternion(new THREE.Quaternion()).invert());
  const f = (r.body!.body as unknown as { headFwd: THREE.Vector3 }).headFwd.clone().applyQuaternion(q);
  return Math.atan2(f.x, f.z);
}
function frame(): void {
  traffic.update(DT, camera.position, camera);
  camera.updateMatrixWorld(true);
  cabs.update(DT, camera);
}

beforeAll(async () => {
  await useModelCars(["lc300", "traverse", "camry", "f150", "g63", "es300h", "escalade", "rav4", "lx700h", "express-van", "charger-hellcat", "avalon", "lc250", "malibu", "nx350h", "qx80"]);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  scene = new THREE.Scene();
  const roads = [{ pts: [[0, -600], [0, 600]] as [number, number][], width: 14, lanes: 2, oneWay: false, kind: "main" as const, speed: 8 }];
  traffic = new Traffic(scene, roads, { seed: 5, max: 70 });
  camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  // (stood by the road looking along it: each car in view for a good few seconds)
  camera.position.set(9, 2, -26);
  camera.lookAt(0, 1, -4);
  cabs = new TrafficCabs({ scene, traffic, assets: await playerAssets(), seed: 3 });
  // (the road fills, and the cars near the camera get their people: one made a frame at the most)
  for (let i = 0; i < 30 * 40; i++) frame();
}, 240000);

describe("the people riding in the traffic's cars", () => {
  it("each car has its own number aboard: as many riders as it says, in the seats it has; only so many made, in the nearest", () => {
    const sizes = new Set<number>();
    let seated = 0, cars = 0;
    for (let i = 0; i < 30 * 30; i++) {
      frame();
      expect(cabs.count.riders).toBeLessThanOrEqual(RIDERS.desktop.max);
      if (i % 15) continue;
      for (const cab of all()) {
        const s = traffic.find(cab.uid)!, seats = cab.parts.cabin.seats?.length ?? 0;
        // (as many seated as the car says it carries: it never says more than it seats)
        expect(s.aboard - 1, `${s.kind.name}`).toBeLessThanOrEqual(seats);
        expect(cab.party?.riders.length ?? 0, `${s.kind.name}`).toBe(s.aboard - 1);
        sizes.add(s.aboard);
        cars++;
        const far = cab.rig.root.position.distanceTo(camera.position);
        for (const r of cab.party?.riders ?? []) {
          if (r.body) { seated++; expect(far).toBeLessThan(RIDERS.desktop.out + 1); }
          // (near, and not too tall for the roof: they're there, or will be within a second or two)
        }
      }
    }
    expect(cars).toBeGreaterThan(60);
    expect(sizes.size).toBeGreaterThan(3);
    expect(Math.max(...sizes)).toBeGreaterThan(3);
    expect(seated).toBeGreaterThan(40);
  });

  it("nobody twice in a car: every rider somebody else than the driver and each other, each in a seat of their own", () => {
    let parties = 0;
    for (let i = 0; i < 30 * 20; i++) {
      frame();
      if (i % 30) continue;
      for (const cab of all()) {
        const p = cab.party;
        if (!p?.riders.length) continue;
        parties++;
        const seeds = [whoDrives(cab.uid), ...p.riders.map(r => r.seed)];
        expect(new Set(seeds).size).toBe(seeds.length);
        expect(driverOf(cab.uid, false).seed).toBe(seeds[0]);
        expect(new Set(p.riders.map(r => r.seat)).size).toBe(p.riders.length);
        const bodies = p.riders.filter(r => r.body).map(r => r.body!.c);
        expect(new Set(bodies).size).toBe(bodies.length);
        // (drawn cheaply: never at the finest level, no cloth of their own to work out, no shadow of their own under the car's)
        for (const c of bodies) {
          expect(c.finest).toBeGreaterThanOrEqual(1);
          expect(c.robeStill).toBe(true);
          c.root.traverse(o => { if ((o as THREE.Mesh).isMesh) expect(o.castShadow).toBe(false); });
        }
        if (cab.driver) expect(bodies).not.toContain(cab.driver.c);
      }
    }
    expect(parties).toBeGreaterThan(10);
  });

  it("they sit in their seats, under the roof, and stay there as the car goes: carried with it, never left behind or jumping", () => {
    const was = new Map<Rider, THREE.Vector3>(), leans = new Set<number>();
    const party = (cab: Cab) => cab.party!;
    let checked = 0, worst = 0, deepest = 0;
    for (let i = 0; i < 30 * 36; i++) {
      frame();
      for (const cab of all()) for (const r of cab.party?.riders ?? []) {
        if (!r.body || !r.body.c.root.visible) { was.delete(r); continue; }
        const c = r.body.c, hips = inCar(cab.rig, c.bone("pelvis")!), head = inCar(cab.rig, c.bone("Head")!), seat = r.seat;
        // (the hips over the seat's own hip point: sunk a little where the roof's low, never above it)
        expect(Math.hypot(hips.x - seat.hip[0], hips.z - seat.hip[2]), `${traffic.find(cab.uid)!.kind.name} row ${seat.row}`).toBeLessThan(0.08);
        expect(hips.y).toBeLessThan(seat.hip[1] + 0.04); expect(hips.y).toBeGreaterThan(seat.hip[1] - 0.23);
        deepest = Math.max(deepest, seat.hip[1] - hips.y);
        // (the top of the head, a hand's breadth over the bone, under the roof over that seat)
        expect(head.y + 0.16 * c.scale, `${traffic.find(cab.uid)!.kind.name} row ${seat.row}`).toBeLessThan(seat.roof + 0.03);
        // (inside the body, on their own side of it)
        expect(Math.abs(head.x - seat.hip[0])).toBeLessThan(0.3);
        // (against the seat's back, not in it: the head no further back than the front of its headrest and the skull's own
        // depth, bar a few cm of give; and leant no further forward than that takes)
        expect(seat.back, "its back's measured").toBeDefined();
        if (party(cab).alarm < 0.05 && r.phone < 0.05) {
          const gap = head.z - seat.back![1];
          expect(gap, `${traffic.find(cab.uid)!.kind.name} row ${seat.row}`).toBeGreaterThan(0.045);
          // (22 cm, not 19: a tall passenger on the cargo van's upright seat sits 19.5 cm ahead of its headrest, their chest clear of the
          // seat's back, and goes a centimetre further forward as the van brakes)
          if (r.sit < 0.49) expect(gap, `${traffic.find(cab.uid)!.kind.name} row ${seat.row}`).toBeLessThan(0.22);
          leans.add(Math.round(r.sit * 20));
        }
        const p = was.get(r);
        if (p) { worst = Math.max(worst, p.distanceTo(hips)); checked++; }
        was.set(r, (p ?? new THREE.Vector3()).copy(hips));
      }
    }
    expect(checked).toBeGreaterThan(1000);
    expect(leans.size).toBeGreaterThan(0);
    // (in the car's own frame the hips hardly move from a frame to the next: 2 cm would be a jolt you'd see)
    expect(worst).toBeLessThan(0.02);
  });

  it("their heads turn to the window, to each other, down to a phone, and back, no faster than a head does", () => {
    const was = new Map<Rider, number[]>(), acts = new Set<string>();
    const drawn = scene.getObjectByName("riders' phones") as THREE.InstancedMesh, TURN = new THREE.Quaternion(), AS = new THREE.Quaternion(), AT = new THREE.Vector3(), SIZE = new THREE.Vector3();
    let fastest = 0, meant = 0, widest = 0, phones = 0, apart = 0, apartFrom = 0, faces = 0;
    for (let i = 0; i < 30 * 60; i++) {
      frame();
      for (const cab of all()) for (const r of cab.party?.riders ?? []) {
        if (!r.body || !r.body.c.root.visible) { was.delete(r); continue; }
        acts.add(r.act);
        // (a face with something going on in it near you, and none further off)
        const live = !!r.faces?.live, d = cab.rig.root.position.distanceTo(camera.position);
        if (d < FACE_SEEN - 1) { faces++; expect(live).toBe(true); } else if (d > FACE_SEEN + 1) expect(live).toBe(false);
        if (r.phone > 0.9) {
          phones++;
          // (one drawn for each, and lying in that hand as the player's and the walkers' do)
          phoneIn(r.body.c.bone("hand_l")!, r.body.c.scale, V, TURN);
          let off = Infinity;
          for (let k = 0; k < drawn.count; k++) { drawn.getMatrixAt(k, M); M.decompose(AT, AS, SIZE); off = Math.min(off, AT.distanceTo(V) + AS.angleTo(TURN)); }
          apartFrom = Math.max(apartFrom, off);
        }
        const yaw = headYaw(cab.rig, r), p = was.get(r) ?? [];
        widest = Math.max(widest, Math.abs(yaw));
        // (the head as it's drawn, over a fifth of a second: further off it's only posed every second or third frame)
        p.push(yaw);
        if (p.length > 6) { p.shift(); fastest = Math.max(fastest, Math.abs(yaw - p[0]!) / (6 * DT)); }
        was.set(r, p);
        meant = Math.max(meant, Math.abs(r.yawV));
        expect(Math.abs(r.yaw)).toBeLessThan(1.3);
        // (the head that's drawn is where they mean it, by the frame or two it may be behind; the shoulders take a little of it)
        if (r.owed === 0 && r.phone < 0.05) apart = Math.max(apart, Math.abs(yaw - r.yaw));
      }
    }
    expect([...acts].sort()).toEqual(["ahead", "phone", "talk", "window"]);
    expect(phones).toBeGreaterThan(30);
    expect(apartFrom).toBeLessThan(0.02);
    expect(faces).toBeGreaterThan(20);
    // (round to the side window is a good 40°; led at 2.4 rad/s, never a whip of the neck)
    expect(widest).toBeGreaterThan(0.7);
    expect(meant).toBeLessThan(2.5);
    expect(fastest).toBeLessThan(2.8);
    expect(apart).toBeLessThan(0.3);
  });

  it("a phone seats fewer of them, and only nearer", () => {
    expect(RIDERS.phone.max).toBeLessThanOrEqual(RIDERS.desktop.max / 2);
    expect(RIDERS.phone.near).toBeLessThan(RIDERS.desktop.near);
    for (const w of ["desktop", "phone"] as const) expect(RIDERS[w].out).toBeGreaterThan(RIDERS[w].near + 3);
  });

  it("gone far off they're put by, and used again for whoever comes next: no more bodies than could be wanted at once", () => {
    const here = camera.position.clone();
    camera.position.set(400, 1.7, 0);
    for (let i = 0; i < 10; i++) frame();
    expect(cabs.count.riders).toBe(0);
    expect(cabs.riders.pooled).toBeGreaterThan(0);
    expect(cabs.riders.pooled).toBeLessThanOrEqual(RIDERS.desktop.max);
    camera.position.copy(here);
    for (let i = 0; i < 30 * 12; i++) frame();
    expect(cabs.count.riders).toBeGreaterThan(0);
    expect(cabs.count.riders + cabs.riders.pooled).toBeLessThanOrEqual(RIDERS.desktop.max * 2);
  });

  it("frightened, they turn to what did it and shrink from it in a flinch, not a jump; and it wears off", () => {
    let cab: Cab | undefined;
    for (let i = 0; i < 30 * 30 && !cab; i++) { frame(); cab = all().find(c => c.party?.riders.some(r => r.body && r.seat.row === 0) && Math.abs(c.rig.root.position.z + 12) < 12); }
    expect(cab).toBeDefined();
    const p = cab!.party!, r = p.riders.find(x => x.body && x.seat.row === 0)!;
    // (somebody at the driver's door: the car's left)
    const at = cab!.rig.root.localToWorld(new THREE.Vector3(2.5, 1.2, r.seat.hip[2]));
    const where = (x: Rider) => [inCar(cab!.rig, x.body!.c.bone("Head")!), inCar(cab!.rig, x.body!.c.bone("spine_03")!)];
    const seated = p.riders.filter(x => x.body), was = seated.map(where), from = seated.map(where);
    cabs.riders.scare(p, at);
    let worst = 0;
    for (let i = 0; i < 30; i++) {
      frame();
      seated.forEach((x, k) => { const now = where(x); worst = Math.max(worst, now[0]!.distanceTo(was[k]![0]!), now[1]!.distanceTo(was[k]![1]!)); was[k] = now; });
    }
    // (the head went 5 cm in the first frame, and 5 more in the next: now a movement, at under half a metre a second)
    expect(worst).toBeLessThan(0.0165);
    // (and they did shrink from it: the head a few cm from where it was)
    expect(Math.max(...seated.map((x, k) => where(x)[0]!.distanceTo(from[k]![0]!)))).toBeGreaterThan(0.03);
    expect(p.alarm).toBeGreaterThan(0.5);
    expect(r.yaw).toBeGreaterThan(0.6);
    expect(headYaw(cab!.rig, r)).toBeGreaterThan(0.4);
    // (and it wears off: in nine seconds or so)
    // (counted over the frames it's with us: a quick car's out of range, and put away, before two seconds are up)
    const then = p.alarm;
    let wore = 0;
    for (let i = 0; i < 60; i++) { const a = p.alarm; frame(); if (p.alarm < a) wore++; }
    expect(wore).toBeGreaterThan(20);
    expect((then - p.alarm) / (wore / 30)).toBeGreaterThan(0.1);
    expect((then - p.alarm) / (wore / 30)).toBeLessThan(0.125);
    // (but nobody in a car that's been hit goes back to their phone or their chat)
    // (the car's away up the road before it's worn off altogether: as if it had)
    p.alarm = 0.2;
    for (let i = 0; i < 30 * 3; i++) { frame(); for (const x of p.riders) { expect(["ahead", "window"]).toContain(x.act); expect(x.phone).toBeLessThan(0.5); } }
    expect(p.shaken).toBe(true);
  });

  it("a car taken from the traffic keeps whoever's riding in it for as long as it's watched: hands half up at first, staring at the wheel and away again, never a head held round; not watched, they're out and off with the crowd", () => {
    let cab: Cab | undefined;
    for (let i = 0; i < 30 * 40 && !cab; i++) { frame(); cab = all().find(c => (c.party?.riders.filter(r => r.body).length ?? 0) > 0 && Math.abs(c.rig.root.position.z + 12) < 10); }
    expect(cab).toBeDefined();
    const party = cab!.party!, n = party.riders.filter(r => r.body).length;
    // (watched: the camera on the car, wherever on the road it was met)
    const home = camera.quaternion.clone();
    camera.lookAt(cab!.rig.root.position.x, 1, cab!.rig.root.position.z);
    const taken = cabs.take(cab!.uid)!;
    expect(taken).not.toBeNull();
    taken.driver.pull(true);
    const hand = (r: Rider) => inCar(taken.rig, r.body!.c.bone("hand_r")!).y - inCar(taken.rig, r.body!.c.bone("spine_03")!).y;
    const down = party.riders.filter(r => r.body).map(hand);
    for (let i = 0; i < 45; i++) frame();
    expect(party.riders.filter(r => r.body).length).toBe(n);
    expect(party.alarm).toBeGreaterThan(0.5);
    party.riders.filter(r => r.body).forEach((r, k) => {
      const hips = inCar(taken.rig, r.body!.c.bone("pelvis")!);
      expect(Math.hypot(hips.x - r.seat.hip[0], hips.z - r.seat.hip[2])).toBeLessThan(0.08);
      // (turned toward the driver's seat: to their left, or ahead of them from behind it)
      if (r.seat.side < 0 && r.seat.row === 0) expect(r.yaw).toBeGreaterThan(0.5);
      // (their hands up from their lap: a good hand's length higher against the chest)
      expect(r.hands).toBeGreaterThan(0.9);
      expect(hand(r) - down[k]!).toBeGreaterThan(0.15);
    });
    // watched for half a minute more: still in their seats, the hands down again, and every head has been round and back
    const yaws = party.riders.map(() => [Infinity, -Infinity]);
    let longest = 0;
    const held = party.riders.map(() => 0);
    for (let i = 0; i < 30 * 30; i++) {
      frame();
      party.riders.forEach((r, k) => {
        if (!r.body) return;
        yaws[k]![0] = Math.min(yaws[k]![0]!, r.yaw); yaws[k]![1] = Math.max(yaws[k]![1]!, r.yaw);
        // (how long a head's kept turned at the wheel without a break)
        held[k] = Math.abs(r.yawTo - r.yaw) < 0.02 && Math.abs(r.yaw) > 0.3 ? held[k]! + DT : 0;
        longest = Math.max(longest, held[k]!);
      });
    }
    expect(party.riders.filter(r => r.body).length).toBe(n);
    expect(party.alarm).toBeLessThan(0.3);
    party.riders.forEach((r, k) => { if (r.body) { expect(yaws[k]![1]! - yaws[k]![0]!, "the head moved").toBeGreaterThan(0.3); expect(r.hands).toBeLessThan(0.05); expect(r.phone).toBeLessThan(0.05); } });
    expect(longest).toBeLessThan(7);
    // driven off with them: frightened again, and it doesn't wear off while they're going anywhere
    // (toward the camera's end of the road, wherever on it the car was met: the other way it can be out of their range, and they're put by)
    const along = taken.rig.root.position.z > camera.position.z ? -1 : 1;
    for (let i = 0; i < 30 * 4; i++) { taken.rig.root.position.z += along * 6 * DT; frame(); }
    expect(party.alarm).toBeGreaterThan(0.49);
    taken.rig.root.position.z -= along * 6 * 4;
    // nobody looking at the car (the camera turned right away from it): out they get, each on their own side of it, and the crowd has them
    const got: { c: { root: THREE.Object3D; finest: number | null; robeStill: boolean }; seed: number; elder?: boolean }[] = [], sent: number[][] = [];
    const o = (cabs as unknown as { o: { crowd: unknown } }).o;
    o.crowd = {
      adopt: (c: { root: THREE.Object3D; finest: number | null; robeStill: boolean }, seed: number, _shove: unknown, elder?: boolean) => { got.push({ c, seed, elder }); return { walker: got.length - 1, spare: null }; },
      scare: (w: number, x: number, z: number, fx: number, fz: number) => { sent[w] = [x, z, fx, fz]; },
    };
    const before = cabs.count.riders, look = home;
    // (the other way from wherever the car is: it's not always on the same side of the camera)
    { const car = taken.rig.root.position; camera.lookAt(2 * camera.position.x - car.x, 2, 2 * camera.position.z - car.z - 6); }
    const seats = party.riders.filter(r => r.body).map(r => [r.seed, r.seat.side, r.seat.hip[2]] as const);
    // (not out of a car that's going along, looked at or not)
    for (let i = 0; i < 30; i++) { taken.rig.root.position.z += along * 6 * DT; frame(); }
    expect(got.length).toBe(0);
    taken.rig.root.position.z -= along * 6;
    for (let i = 0; i < 30; i++) frame();
    expect(got.length).toBe(n);
    expect(party.riders.filter(r => r.body).length).toBe(0);
    expect(cabs.count.riders).toBe(before - n);
    const half = taken.kind.width / 2, mid = taken.rig.root.position;
    got.forEach((g, k) => {
      const [seed, side, z] = seats.find(x => x[0] === g.seed)!, at = taken.rig.root.worldToLocal(g.c.root.position.clone());
      expect(seed).toBe(g.seed);
      // (as old on their feet as they looked in the seat)
      expect(g.elder).toBe(party.riders.find(r => r.seed === g.seed)!.elder);
      // (clear of the body on the side they sat, by their own seat, on the ground; fit to be seen in the open)
      expect(at.x * (side || -1)).toBeGreaterThan(half + 0.3); expect(at.x * (side || -1)).toBeLessThan(half + 0.9);
      expect(Math.abs(at.z - z)).toBeLessThan(0.4);
      expect(Math.abs(at.y)).toBeLessThan(0.05);
      expect(g.c.finest).toBeNull(); expect(g.c.robeStill).toBe(false);
      g.c.root.traverse(m => { if ((m as THREE.SkinnedMesh).isSkinnedMesh) expect(m.castShadow).toBe(true); });
      // (and sent off away from it)
      const to = sent[k]!;
      expect(Math.hypot(to[0]! - mid.x, to[1]! - mid.z)).toBeGreaterThan(8);
    });
    // (two that got out of the same car: not on top of each other)
    for (let a = 0; a < got.length; a++) for (let b = a + 1; b < got.length; b++) expect(got[a]!.c.root.position.distanceTo(got[b]!.c.root.position)).toBeGreaterThan(0.5);
    for (const g of got) (g.c as unknown as { dispose(): void }).dispose();
    o.crowd = undefined;
    camera.quaternion.copy(look);
    for (let i = 0; i < 20; i++) frame();
    void V;
  });

  it("the driver of a car being taken looks round at whoever's at the door, is pulled out from however they sat without a jump, and on their feet again stares after the car or hurries off, as the person they are", () => {
    let cab: Cab | undefined;
    for (let i = 0; i < 30 * 40 && !cab; i++) { frame(); cab = all().find(c => c.driver && Math.abs(c.rig.root.position.z + 12) < 10); }
    expect(cab).toBeDefined();
    interface Afoot { mode: string; active: unknown; balance: number; fleeing: boolean; away: boolean; face?: number; c: { root: THREE.Object3D } }
    const walkers: Afoot[] = [], stays: { w: Afoot; secs: number; face: number }[] = [], sent: { w: Afoot; x: number; z: number }[] = [];
    const o = (cabs as unknown as { o: { crowd: unknown } }).o;
    o.crowd = {
      adopt: (c: { root: THREE.Object3D }) => { const w = { mode: "physical", active: {}, balance: 1, fleeing: false, away: false, c }; walkers.push(w); return { walker: w, spare: null }; },
      stay: (w: Afoot, secs: number, face: number) => { stays.push({ w, secs, face }); w.mode = "stand"; },
      scare: (w: Afoot, x: number, z: number) => { sent.push({ w, x, z }); w.fleeing = true; },
    };
    const d = cab!.driver as unknown as { seed: number; c: { bone(n: string): THREE.Object3D | undefined; root: THREE.Object3D; dispose(): void }; body: { headFwd: THREE.Vector3 }; mind: { leanX: number; leanY: number } };
    const rig = cab!.rig, head = () => inCar(rig, d.c.bone("Head")!), chest = () => inCar(rig, d.c.bone("spine_03")!);
    const yaw = () => { const q = d.c.bone("Head")!.getWorldQuaternion(new THREE.Quaternion()).premultiply(rig.root.getWorldQuaternion(new THREE.Quaternion()).invert()), f = d.body.headFwd.clone().applyQuaternion(q); return Math.atan2(f.x, f.z); };
    for (let i = 0; i < 4; i++) frame();
    const taken = cabs.take(cab!.uid)!;
    expect(taken).not.toBeNull();
    // sat there with someone coming to the door: the head round to it (the door's on the car's +x), at a head's pace, the body a little away
    let was = head(), wasChest = chest(), worst = 0, worstChest = 0, fastest = 0, y0 = yaw();
    const first = y0;
    for (let i = 0; i < 45; i++) {
      frame();
      const h = head(), c = chest(), y = yaw();
      worst = Math.max(worst, h.distanceTo(was)); worstChest = Math.max(worstChest, c.distanceTo(wasChest)); fastest = Math.max(fastest, Math.abs(y - y0) / DT);
      was = h; wasChest = c; y0 = y;
    }
    const looked = yaw();
    // (round to the door, from wherever they were looking: one already looking that way has less far to turn)
    expect(looked - first).toBeGreaterThan(-0.05);
    expect(looked).toBeGreaterThan(0.4);
    expect(fastest).toBeLessThan(3.2);
    expect(worst).toBeLessThan(0.02); expect(worstChest).toBeLessThan(0.012);
    // pulled: out from however they sat (the first frames of it no jump: they were all at once upright, sat forward or aside)
    taken.driver.pull();
    const out: number[] = [], outChest: number[] = [];
    for (let i = 0; i < 30 * 3 && walkers.length === 0; i++) { frame(); const h = head(), c = chest(); out.push(h.distanceTo(was)); outChest.push(c.distanceTo(wasChest)); was = h; wasChest = c; }
    if (process.env.SAY) appendFileSync(process.env.SAY, `driver pulled out, m a frame at 30 a second: head ${out.map(x => x.toFixed(3))} chest ${outChest.slice(0, 8).map(x => x.toFixed(3))}; sat ${d.mind.leanX.toFixed(3)},${d.mind.leanY.toFixed(3)}; waiting: head ${worst.toFixed(3)} chest ${worstChest.toFixed(3)}, turned ${(looked - first).toFixed(2)} rad at ${fastest.toFixed(1)} rad/s at the most\n`);
    expect(walkers.length).toBe(1);
    // (a thirtieth of a second: the head 19 cm in the first of them, if a hand was resting in their lap, the back sprung straight)
    expect(out[0]!).toBeLessThan(0.035); expect(outChest[0]!).toBeLessThan(0.012);
    // (hauled out of there after, and hard, but taken up to speed: at 5.7 m/s at the most (out of a wide car, 5.1), no frame 5 cm more than the one before (it was 11))
    expect(Math.max(...out)).toBeGreaterThan(0.05); expect(Math.max(...out)).toBeLessThan(0.19);
    for (let i = 1; i < out.length; i++) expect(Math.abs(out[i]! - out[i - 1]!), `frame ${i}`).toBeLessThan(0.05);
    // off their feet: nothing's asked of them
    for (let i = 0; i < 60; i++) frame();
    expect(stays.length + sent.length).toBe(0);
    // people of three kinds on their feet again by the car: the timid off at once, most after a look at it, the bold stand and stare
    const robbed = (cabs as unknown as { robbed: { w: Afoot; c: unknown; rig: VehicleRig; seed: number; t: number; did: number; until: number }[] }).robbed;
    expect(robbed.length).toBe(1);
    robbed.length = 0;
    const pick = (ok: (bold: number) => boolean) => { for (let seed = 1; seed < 5000; seed++) if (ok(personaOf(seed).bold)) return seed; throw new Error("nobody"); };
    const car = rig.root.position;
    const stood = (dx: number): Afoot => { const w: Afoot = { mode: "walk", active: null, balance: 0, fleeing: false, away: false, c: { root: new THREE.Object3D() } }; w.c.root.position.set(car.x + dx, 0, car.z + 0.5); return w; };
    const timid = stood(2.2), plain = stood(2.6), bold = stood(3);
    robbed.push({ w: timid, c: timid.c, rig, seed: pick(b => b < 0.25), t: 2, did: 0, until: 0 }, { w: plain, c: plain.c, rig, seed: pick(b => b > 0.4 && b < 0.55), t: 2, did: 0, until: 0 }, { w: bold, c: bold.c, rig, seed: pick(b => b > 0.75), t: 2, did: 0, until: 0 });
    frame();
    // (the timid: away from the car, a good way, at once)
    expect(sent.length).toBe(1); expect(sent[0]!.w).toBe(timid);
    expect(sent[0]!.x - car.x).toBeGreaterThan(9);
    // (the others: round to the car, standing)
    expect(stays.map(x => x.w)).toEqual(expect.arrayContaining([plain, bold])); expect(stays.length).toBe(2);
    for (const st of stays) { const p = st.w.c.root.position; expect(Math.abs(Math.atan2(Math.sin(st.face - Math.atan2(car.x - p.x, car.z - p.z)), Math.cos(st.face - Math.atan2(car.x - p.x, car.z - p.z))))).toBeLessThan(0.05); }
    const long = stays.find(x => x.w === bold)!.secs, short = stays.find(x => x.w === plain)!.secs;
    expect(short).toBeGreaterThan(1.5); expect(short).toBeLessThan(4); expect(long).toBeGreaterThan(short + 3);
    // (the car driven off meanwhile: they turn after it)
    rig.root.position.z += 14;
    frame();
    expect(Math.abs(bold.face! - Math.atan2(car.x - bold.c.root.position.x, car.z - bold.c.root.position.z))).toBeLessThan(0.05);
    for (let i = 0; i < 30 * 4; i++) frame();
    // (most: off after their look, away from where the car is now; the bold still there)
    expect(sent.length).toBe(2); expect(sent[1]!.w).toBe(plain);
    expect(Math.hypot(sent[1]!.x - car.x, sent[1]!.z - car.z)).toBeGreaterThan(Math.hypot(plain.c.root.position.x - car.x, plain.c.root.position.z - car.z) + 8);
    expect(robbed.length).toBe(1);
    for (let i = 0; i < 30 * 8; i++) frame();
    expect(sent.length).toBe(2); expect(robbed.length).toBe(0);
    rig.root.position.z -= 14;
    d.c.dispose();
    o.crowd = undefined;
  });

  it("nobody of a dozen pulled out jumps in the first moments, whatever their hands were at", () => {
    const o = (cabs as unknown as { o: { crowd: unknown } }).o, done = new Set<number>();
    o.crowd = { adopt: () => ({ walker: { mode: "physical", active: {}, balance: 1, fleeing: false, away: false, c: { root: new THREE.Object3D() } }, spare: null }), stay() {}, scare() {} };
    let first = 0, step = 0;
    for (let i = 0; done.size < 12 && i < 30 * 300; i++) {
      frame();
      const cab = all().find(c => c.driver && !done.has(c.uid) && Math.abs(c.rig.root.position.z + 12) < 16), taken = cab && cabs.take(cab.uid);
      if (!cab || !taken) continue;
      const wait = 5 + (done.size * 7) % 60, d = cab.driver!, head = () => inCar(cab.rig, d.c.bone("Head")!);
      done.add(cab.uid);
      // (left sitting there a different while each: a hand on the wheel, in the lap, on the way between)
      for (let k = 0; k < wait; k++) frame();
      let was = head(), last = 0;
      taken.driver.pull();
      for (let k = 0; k < 6; k++) { frame(); const h = head(), m = h.distanceTo(was); if (k) step = Math.max(step, Math.abs(m - last)); else first = Math.max(first, m); last = m; was = h; }
      for (let k = 0; k < 100 && taken.driver.inside; k++) frame();
    }
    o.crowd = undefined;
    expect(done.size).toBe(12);
    // (a hand off the wheel, the last of the lean was gone in a frame: 46 mm in the first, 47 more in the next)
    expect(first).toBeLessThan(0.03); expect(step).toBeLessThan(0.04);
  });
});
