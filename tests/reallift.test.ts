import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { Player } from "../src/engine/player/Player";
import { TILE } from "../src/world/real/geo";
import { floorY, fromFrame } from "../src/world/real/blocks/plan";
import { PLAYER, playerAssets } from "./helpers/character";
import { planned, WalkWorld } from "./helpers/rooms";

/** You, as the game makes you, in a lift: you stand in it all the way, on its floor, and walk out. */
beforeEach(() => { vi.spyOn(console, "warn").mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); });

describe("the player in the lift", () => {
  it("stands on its floor all the way up and down, however roughly it's stepped, and walks out", async () => {
    const world = await PhysicsWorld.create(), t = planned(4, 3), at = t.local.findIndex(l => l.plan?.enter && l.plan.kind === "apartment" && l.plan.core?.lift && l.plan.levels >= 6 && !l.plan.shops.length);
    const w = new WalkWorld(world, t, at), p = w.plan, q = p.core!.lift!, W = (x: number, z: number): [number, number] => { const [a, b] = fromFrame(p.frame, x, z); return [a + 4 * TILE, b + 3 * TILE]; };
    const mid = (q.x0 + q.x1) / 2, front = W(mid, q.z1 + 0.9), car = W(mid, (q.z0 + q.z1) / 2), d = w.door();
    await w.settle(14);
    const player = new Player(await playerAssets(), world, PLAYER, new THREE.Vector3(d.x - d.nx * 1.4, p.f0 + 0.05, d.z - d.nz * 1.4), 0), up = new THREE.Vector3(0, 1, 0);
    player.stand.weight = 1;
    const pos = player.character.root.position, rooms = w.rooms, lift = () => [...(rooms as unknown as { opens: Map<string, { lift: { target: number | null; y: number; gap: number; at: number; choose(k: number): void } }> }).opens.values()][0]!.lift;
    const ground = (x: number, z: number, y: number, down: number) => { const g = w.probe.groundY(x, y, z, down); return g === null ? null : { y: g, normal: up }; };
    let acc = 0, fell = 0, low = 9, off = 0;
    const hips = player.character.bone("pelvis")!;
    // a frame of the game, `dt` long, walking towards (x, z) if given
    const frame = async (dt: number, to?: [number, number]): Promise<number> => {
      const L = to ? Math.hypot(to[0] - pos.x, to[1] - pos.z) : 0, go = to && L > 0.15 ? 1 : 0;
      player.control({ x: go ? (to![0] - pos.x) / L : 0, z: go ? (to![1] - pos.z) / L : 0, mode: "walk", jump: false, aim: false, aimYaw: player.move.heading });
      rooms.update(dt, pos, { x: Math.sin(player.move.heading), z: Math.cos(player.move.heading) }, true, 0);
      acc += dt;
      while (acc >= 1 / 60) { player.fixedStep(1 / 60); rooms.fixedStep(1 / 60); world.step(1 / 60); acc -= 1 / 60; }
      player.frame(dt, acc * 60, ground);
      player.character.root.updateMatrixWorld(true);
      if (player.active) fell++;
      if (rooms.inside?.room.kind === "lift") { low = Math.min(low, hips.getWorldPosition(new THREE.Vector3()).y - pos.y); off = Math.max(off, Math.abs(pos.y - lift().y)); }
      await new Promise(r => setTimeout(r, 0));
      return L;
    };
    const walk = async (to: [number, number], dt: number, secs = 14): Promise<number> => { let L = 9; for (let s = 0; s < secs && L > 0.2; s += dt) L = await frame(dt, to); return L; };
    for (let s = 0; s < 1; s += 1 / 60) await frame(1 / 60);
    // (smoothly, and at ten frames a second as on a machine that can't keep up)
    for (const [dt, floor] of [[1 / 60, 3], [0.1, 0]] as const) {
      expect(await walk(front, dt), "to its doors").toBeLessThan(0.5);
      for (let s = 0; s < 0.5; s += dt) await frame(dt, car);
      if (rooms.prompt === "call the lift") rooms.act(pos);
      for (let s = 0; s < 12 && lift().gap < 1; s += dt) await frame(dt);
      expect(await walk(car, dt), "in").toBeLessThan(0.25);
      for (let s = 0; s < 1; s += dt) await frame(dt);
      expect(rooms.inside?.room.kind).toBe("lift");
      lift().choose(floor);
      let high = 0;
      for (let s = 0; s < 45 && (s < 3 || lift().target !== null || lift().gap < 1); s += dt) { const y = pos.y; await frame(dt); high = Math.max(high, Math.abs(pos.y - y) / dt); }
      expect(Math.abs(pos.y - floorY(p, floor)), `on floor ${floor}`).toBeLessThan(0.05);
      expect(high, "no faster than it goes").toBeLessThan(4);
      expect(await walk(front, dt), "out").toBeLessThan(0.5);
      expect(rooms.inside?.room.kind).toBe("corridor");
    }
    expect(fell, "never knocked down").toBe(0);
    expect(low, "standing: hips over the feet").toBeGreaterThan(0.75);
    expect(off, "feet on its floor").toBeLessThan(0.08);
  }, 240000);

  // ---- on foot (the capsule alone: quicker), as a phone has it, with a worker that keeps you waiting ----
  type Car = { target: number | null; y: number; gap: number; at: number; choose(k: number): void };
  const block = async (o: { mobile?: boolean; slow?: number }) => {
    const world = await PhysicsWorld.create(), t = planned(4, 3), at = t.local.findIndex(l => l.plan?.enter && l.plan.kind === "apartment" && l.plan.core?.lift && l.plan.levels >= 6 && !l.plan.shops.length);
    const w = new WalkWorld(world, t, at, o), p = w.plan, q = p.core!.lift!, W = (x: number, z: number): [number, number] => { const [a, b] = fromFrame(p.frame, x, z); return [a + 4 * TILE, b + 3 * TILE]; };
    const mid = (q.x0 + q.x1) / 2, front = W(mid, q.z1 + 0.9), inside = W(mid, (q.z0 + q.z1) / 2), d = w.door(), rooms = w.rooms;
    const lift = (): Car => [...(rooms as unknown as { opens: Map<string, { lift: Car }> }).opens.values()][0]!.lift;
    const landings = () => [...rooms.doors.all].filter(e => e.leaf === "lift");
    const wait = async (secs: number, done: () => boolean = () => false): Promise<void> => { for (let k = 0; k < secs * 60 && !done(); k++) { w.step(); await new Promise(r => setTimeout(r, 0)); } };
    const to = async ([x, z]: [number, number], secs = 5): Promise<number> => { let L = 9; for (let k = 0; k < secs * 60; k++) { const b = w.body.position; L = Math.hypot(x - b.x, z - b.z); if (L < 0.12) break; w.step((x - b.x) / L * 1.3, (z - b.z) / L * 1.3); if (k % 5 === 0) await new Promise(r => setTimeout(r, 0)); } return L; };
    await w.settle(12);
    w.body.teleport({ x: d.x - d.nx * 1.4, y: p.f0 + 0.05, z: d.z - d.nz * 1.4 });
    await w.settle(12);
    await w.go(...front);
    // (as if you'd turned to it)
    w.facing = { x: (inside[0] - front[0]) / Math.hypot(inside[0] - front[0], inside[1] - front[1]), z: (inside[1] - front[1]) / Math.hypot(inside[0] - front[0], inside[1] - front[1]) };
    w.step();
    if (rooms.prompt === "call the lift") rooms.act(w.body.position);
    await wait(6, () => lift().gap >= 1);
    return { world, w, p, front, inside, lift, landings, wait, to, rooms };
  };

  for (const [name, o] of [["on a phone", { mobile: true }], ["on a phone whose worker's slow", { mobile: true, slow: 70 }], ["on a desktop whose worker's very slow", { slow: 150 }]] as const) it(`takes you with it, up and down, ${name}`, async () => {
    const { w, p, front, inside, lift, wait, to, rooms, world } = await block(o);
    for (const floor of [5, 0, 3, 1]) {
      expect(await to(inside), "in").toBeLessThan(0.2);
      await wait(0.3);
      expect(rooms.inside?.room.kind).toBe("lift");
      lift().choose(floor);
      let apart = 0, jolt = 0;
      await wait(1.5);
      for (let k = 0; k < 90 * 60 && (lift().target !== null || lift().gap < 1); k++) { const y = w.body.position.y; w.step(); apart = Math.max(apart, Math.abs(w.body.position.y - lift().y)); jolt = Math.max(jolt, Math.abs(w.body.position.y - y)); await new Promise(r => setTimeout(r, 0)); }
      expect(apart, `to floor ${floor}: on its floor all the way`).toBeLessThan(0.12);
      expect(jolt, "smoothly").toBeLessThan(0.05);
      expect(Math.abs(w.body.position.y - floorY(p, floor)), `at floor ${floor}`).toBeLessThan(0.06);
      expect(await to(front), "out").toBeLessThan(0.2);
      w.step();
      expect(rooms.inside?.room.kind).toBe("corridor");
      await wait(1);
    }
    w.dispose(); world.dispose();
  }, 240000);

  it("shuts its doors behind you when you've stepped out again, and never leaves one open on the shaft", async () => {
    const { w, p, front, inside, lift, landings, wait, to, rooms, world } = await block({});
    await to(inside);
    lift().choose(3);
    // (chosen, and straight out again; then stood before it as it goes)
    await to(front, 2);
    w.step();
    expect(rooms.inside?.room.kind).not.toBe("lift");
    await wait(20, () => lift().target === null && lift().at !== 0);
    const open = () => landings().filter(e => e.at > 0 && Math.abs(e.y - lift().y) > 0.5);
    await wait(2);
    expect(open().length, "a landing's doors open with no lift behind them").toBe(0);
    for (const e of landings()) if (Math.abs(e.y - lift().y) > 0.5) expect(e.body, "solid").not.toBeNull();
    // pressed at, they stay shut
    await to(inside, 3);
    expect(Math.abs(w.body.position.y - p.f0)).toBeLessThan(0.1);
    expect(open().length).toBe(0);
    // stood in the doorway as it means to leave: it waits, and goes once you're clear
    rooms.act(w.body.position);
    await wait(30, () => lift().target === null && lift().at === 0 && lift().gap >= 1);
    await to(inside);
    lift().choose(2);
    const sill: [number, number] = [front[0] + (inside[0] - front[0]) * 0.47, front[1] + (inside[1] - front[1]) * 0.47];
    await to(sill, 2);
    await wait(4);
    expect(lift().y, "waits while you're in its doors").toBeCloseTo(p.f0, 1);
    await to(front);
    await wait(12, () => lift().at === 2);
    expect(lift().at).toBe(2);
    w.dispose(); world.dispose();
  }, 240000);

  it("puts anybody in its shaft back out on a landing", async () => {
    const { w, p, inside, lift, rooms, world } = await block({});
    lift().choose(0);
    // (under the lift, over it: however they got there)
    for (const up of [floorY(p, 2) + 0.4, p.f0 + 2.9]) {
      let out = null as { x: number; y: number; z: number } | null;
      const at = { x: inside[0], y: up, z: inside[1] };
      for (let k = 0; k < 90 && !out; k++) { rooms.update(1 / 60, at, { x: 0, z: 1 }, true, 0); out = rooms.stuck(1 / 60, at, () => false); }
      expect(out, "put out").not.toBeNull();
      w.body.teleport({ x: out!.x, y: out!.y + 0.05, z: out!.z });
      w.step(0, 0, 30);
      expect(rooms.inside?.room.kind).toBe("corridor");
      expect(w.body.ground).toBe("ground");
    }
    w.dispose(); world.dispose();
  }, 120000);
});
