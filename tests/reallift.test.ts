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
});
