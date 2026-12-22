import { existsSync, readFileSync } from "node:fs";
import { LAYER_GLASS, type PhysicsWorld } from "../../src/engine/physics/PhysicsWorld";
import { CharacterBody } from "../../src/engine/physics/CharacterBody";
import { StaticProbe } from "../../src/engine/vehicle/probe";
import { decodeBuildings, type BuildingTile } from "../../src/world/real/blocks/decode";
import { DOOR, drawArrays, HOME, planTile, roadFinder, type BlockArrays, type Local } from "../../src/world/real/blocks/draw";
import { frameYaw, type Plan } from "../../src/world/real/blocks/plan";
import { inside } from "../../src/world/real/blocks/mesh";
import { TILE } from "../../src/world/real/geo";
import { buildShell, buildStorey, type BuiltRoom } from "../../src/world/real/interiors/build";
import { RealInteriors, type InteriorsWorld } from "../../src/world/real/interiors/RealInteriors";
import { decodeTile, TerrainGrid } from "../../src/world/real/tiles";
import type { RealIndex, RealTile } from "../../src/world/real/types";

/** Real tiles' buildings, their plans, and a world with physics to walk about in them (no screen). */
const DIR = "public/assets/real/";
const index = JSON.parse(readFileSync(DIR + "index.json", "utf8")) as RealIndex;
export const terrain = TerrainGrid.fromBytes(index.terrain, readFileSync(DIR + "terrain.bin"));
export const env = { ground: (x: number, z: number) => terrain.heightAt(x, z), mobile: false, sink: 0.3 };

export interface PlannedTile { i: number; j: number; bt: BuildingTile; tile: RealTile; local: Local[] }
const tiles = new Map<string, PlannedTile>();
export function planned(i: number, j: number): PlannedTile {
  const k = `${i}_${j}`;
  let t = tiles.get(k);
  if (!t) {
    const bt = decodeBuildings(readFileSync(`${DIR}buildings/${k}.bin`)), f = `${DIR}tiles/${k}.bin`, rt = existsSync(f) ? decodeTile(readFileSync(f)) : ({ i, j, roads: [], nodes: [], areas: [] } as unknown as RealTile);
    const tile = { ...rt, roads: rt.roads.filter(r => (r.cls as string) !== "service") } as RealTile;
    tiles.set(k, t = { i, j, bt, tile, local: planTile({ i, j }, bt, env, roadFinder(tile)) });
  }
  return t;
}

/** a tile with a few of its buildings alone, streamed: physics, the insides' manager, a person */
export class WalkWorld {
  readonly world: PhysicsWorld;
  readonly rooms: RealInteriors;
  readonly body: CharacterBody;
  readonly probe: StaticProbe;
  readonly drawn: BlockArrays;
  readonly opened = new Set<number>();
  private outside: unknown[] = [];
  private ground: unknown;
  /** what's in the physics for the buildings that aren't opened */
  constructor(world: PhysicsWorld, readonly t: PlannedTile, readonly at: number, o: { near?: number; mobile?: boolean; slow?: number } = {}) {
    this.world = world;
    this.drawn = drawArrays(t.tile, t.bt, env, 0);
    const p = t.local[at]!.plan!, x = p.frame.ox + t.i * TILE, z = p.frame.oz + t.j * TILE;
    // the ground round it, a 1.95 m grid as the streamed one is
    const n = 97, c = 1.953125, h = new Float32Array(n * n), x0 = x - n / 2 * c, z0 = z - n / 2 * c;
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) h[b * n + a] = terrain.heightAt(x0 + a * c, z0 + b * c);
    this.ground = world.addHeightField(h, n, x0, z0, c, { friction: 0.8 });
    const self = this;
    const w: InteriorsWorld = {
      *homeTiles() { yield { i: t.i, j: t.j, dist: 0, homes: self.drawn.homes, doors: self.drawn.doors }; },
      // (`slow`: a worker that takes that many frames)
      buildOpen: async (_i, _j, k, q) => { for (let n = 0; n < (q.shell ? 0 : o.slow ?? 0); n++) await new Promise(r => setTimeout(r, 0)); const pl = t.local[k]!.plan!, ox = t.i * TILE, oz = t.j * TILE; return { shell: q.shell ? buildShell(pl, ox, oz) : null, storeys: q.storeys.map(s => buildStorey(pl, s, ox, oz, q.lite, q.focus)).filter(b => !!b), ms: 0 }; },
      setOpen: (_i, _j, row, on) => { const id = self.drawn.homes[row * HOME.SIZE + HOME.index]! + 1; if (on) self.opened.add(id); else self.opened.delete(id); self.solids(x, z); return true; },
    };
    this.rooms = new RealInteriors({ scene: null as never, world: w, physics: world as never, mobile: o.mobile ?? false, bare: true, max: 1, near: o.near ?? 12, far: 60, budget: 1e9, glassLayer: LAYER_GLASS });
    this.solids(x, z);
    this.probe = new StaticProbe(world);
    const d = this.door();
    this.body = new CharacterBody(world, { height: 1.8, radius: 0.29, mass: 80 }, { x: d.x + d.nx * 3, y: terrain.heightAt(d.x + d.nx * 3, d.z + d.nz * 3) + 0.3, z: d.z + d.nz * 3 });
  }
  /** the building's front door (world) */
  door(kind: (k: number) => boolean = k => k >= 0): { x: number; y: number; z: number; nx: number; nz: number } {
    const H = this.drawn.homes, D = this.drawn.doors;
    for (let k = 0; k < D.length; k += DOOR.SIZE) if (H[D[k]! * HOME.SIZE + HOME.index] === this.at && kind(D[k + 1]!)) return { x: D[k + 2]!, y: D[k + 3]!, z: D[k + 4]!, nx: D[k + 5]!, nz: D[k + 6]! };
    throw new Error("no door");
  }
  /** the buildings' solids round here, less the opened ones' (as RealWorld.setOpen has them) */
  private solids(x: number, z: number): void {
    for (const b of this.outside) this.world.remove(b as never);
    this.outside = [];
    const B = this.drawn.boxes, l: { size: { x: number; y: number; z: number }; pos: { x: number; y: number; z: number }; yaw: number }[] = [], T: number[] = [];
    for (let q = 0, k = 0; q < B.length; q += 7, k++) if (Math.hypot(B[q]! - x, B[q + 2]! - z) < 70 && !this.opened.has(this.drawn.boxOf[k]!)) l.push({ size: { x: B[q + 3]! * 2, y: B[q + 4]! * 2, z: B[q + 5]! * 2 }, pos: { x: B[q]!, y: B[q + 1]!, z: B[q + 2]! }, yaw: B[q + 6]! });
    for (let k = 0; k < this.drawn.triOf.length; k++) if (!this.opened.has(this.drawn.triOf[k]!) && Math.hypot(this.drawn.tris[k * 9]! - x, this.drawn.tris[k * 9 + 2]! - z) < 70) T.push(...this.drawn.tris.subarray(k * 9, k * 9 + 9));
    if (l.length) this.outside.push(this.world.addBoxes(l));
    if (T.length) this.outside.push(this.world.addMesh(T));
  }
  get plan(): Plan { return this.t.local[this.at]!.plan!; }
  facing = { x: 0, z: 1 };

  /** let the world go on `n` steps, walking (vx, vz) */
  step(vx = 0, vz = 0, n = 1): void {
    for (let k = 0; k < n; k++) {
      if (vx || vz) { const L = Math.hypot(vx, vz); this.facing = { x: vx / L, z: vz / L }; }
      this.rooms.update(1 / 60, this.body.position, this.facing, true, 0);
      this.rooms.fixedStep(1 / 60);
      this.body.step(1 / 60, vx, vz);
      this.world.step(1 / 60);
    }
  }
  /** wait for the building to be built and swapped in */
  async settle(n = 40): Promise<void> { for (let k = 0; k < n; k++) { this.step(0, 0, 3); await new Promise(r => setTimeout(r, 0)); } }

  /** walk to (x, z) by the free floor (a grid of what a person fits through), opening doors on the way; how far short it stopped, m */
  async go(x: number, z: number, o: { speed?: number; near?: number; box?: number } = {}): Promise<number> {
    const speed = o.speed ?? 1.6, end = o.near ?? 0.25;
    let best = Infinity, stuck = 0, path: [number, number][] = [], plan = 0;
    for (let k = 0; k < 6000; k++) {
      const p = this.body.position, d = Math.hypot(x - p.x, z - p.z);
      if (d < end) return 0;
      if (plan-- <= 0 || !path.length) { path = this.path(p.x, p.y, p.z, x, z); plan = 90; if (!path.length) { this.step(0, 0, 10); await new Promise(r => setTimeout(r, 0)); if (++stuck > 12) return d; continue; } }
      while (path.length > 1 && Math.hypot(path[0]![0] - p.x, path[0]![1] - p.z) < 0.22) path.shift();
      const [tx, tz] = path[0]!, L = Math.hypot(tx - p.x, tz - p.z) || 1;
      this.step(((tx - p.x) / L) * speed, ((tz - p.z) / L) * speed);
      // (a door in the way: opened)
      const dr = this.rooms.doors.reach(p.x, p.y, p.z, this.facing.x, this.facing.z, 1.2);
      if (dr && !dr.want) this.rooms.doors.open(dr, p, 6);
      if (d < best - 0.05) { best = d; stuck = 0; } else if (++stuck > 900) return d;
      if (k % 30 === 0) await new Promise(r => setTimeout(r, 0));
    }
    return Math.hypot(x - this.body.position.x, z - this.body.position.z);
  }

  /** the rooms of a storey that's open now */
  storey(s: number): BuiltRoom[] {
    for (const p of (this.rooms as unknown as { opens: Map<string, { storeys: Map<number, { built: { rooms: BuiltRoom[] } }> }> }).opens.values()) return p.storeys.get(s)?.built.rooms ?? [];
    return [];
  }
  /** some places in a room a person would fit, from its middle outwards */
  places(r: BuiltRoom): [number, number][] {
    const m = r.ring.length / 2, pts: [number, number][] = Array.from({ length: m }, (_, k) => [r.ring[k * 2]!, r.ring[k * 2 + 1]!]), cx = pts.reduce((a, b) => a + b[0], 0) / m, cz = pts.reduce((a, b) => a + b[1], 0) / m, out: [number, number][] = [];
    for (let q = 0; q < 900 && out.length < 12; q++) {
      const a = q * 2.399963, R = Math.sqrt(q) * 0.22, x = cx + Math.cos(a) * R, z = cz + Math.sin(a) * R;
      if (inside(x, z, pts) && !out.some(e => Math.hypot(e[0] - x, e[1] - z) < 0.7) && !this.probe.boxHits({ x, y: r.y0 + 1.1, z }, 0.62, 1.5, 0.62, 0)) out.push([x, z]);
    }
    return out;
  }

  /** is there a way to (x, z) from here on this floor? */
  canGo(x: number, z: number): boolean { const p = this.body.position; return this.path(p.x, p.y, p.z, x, z).length > 0; }

  private readonly known = new Map<number, boolean>();
  private knownFor = "";
  /** a way over the floor at height y, by what's solid from ankle to head (shut doors don't count) */
  private path(ax: number, ay: number, az: number, bx: number, bz: number): [number, number][] {
    for (const m of [3, 8, 26]) { const w = this.search(ax, ay, az, bx, bz, m); if (w.length) return w; }
    return [];
  }
  private search(ax: number, ay: number, az: number, bx: number, bz: number, m: number): [number, number][] {
    // (squares of a grid that lies still, so what's found of a floor is kept from one search to the next, till something opens or shuts)
    const c = 0.1, yaw = frameYaw(this.plan.frame), x0 = Math.floor((Math.min(ax, bx) - m) / c) * c, z0 = Math.floor((Math.min(az, bz) - m) / c) * c, n = Math.ceil((Math.abs(ax - bx) + 2 * m) / c) + 1, h = Math.ceil((Math.abs(az - bz) + 2 * m) / c) + 1;
    const now = `${this.rooms.list.map(o => `${o.key}:${o.storeys.join()}:${o.shown}`).join(";")}|${this.rooms.doors.all.size}|${Math.round(ay * 5)}`;
    if (now !== this.knownFor) { this.knownFor = now; this.known.clear(); }
    const own = this.plan.ring, ox = this.t.i * TILE, oz = this.t.j * TILE, known = this.known, i0 = Math.round(x0 / c), j0 = Math.round(z0 / c);
    const shut = [...this.rooms.doors.all].filter(d => Math.abs(d.y - ay) < 1.5 && !d.locked);
    const at = (i: number, j: number): boolean => {
      const k = (i0 + i) * 4194304 + (j0 + j), had = known.get(k);
      if (had !== undefined) return had;
      const x = x0 + (i + 0.5) * c, z = z0 + (j + 0.5) * c;
      const inDoor = shut.some(d => { const dx = x - d.x, dz = z - d.z; return Math.abs(dx * d.nx + dz * d.nz) < 0.65 && Math.abs(dx * d.nz - dz * d.nx) < d.w / 2 - 0.32; });
      // (and there's a floor to stand on: no way through the air off a balcony)
      // (up a shop's steps from the street: over whatever's underfoot there, and the floor inside)
      const within = inside(x - ox, z - oz, own), low = ay < this.plan.f0 - 0.15, g = within ? null : this.probe.groundY(x, low ? this.plan.f0 + 0.3 : ay + 0.4, z, low ? 2 : 1.7), y = !low ? ay : within ? this.plan.f0 : g ?? ay;
      const ok = inDoor || (!this.probe.boxHits({ x, y: y + 1.12, z }, 0.5, 1.4, 0.5, yaw) && (within || g !== null));
      known.set(k, ok);
      return ok;
    };
    const cell = (x: number, z: number): [number, number] => [Math.floor((x - x0) / c), Math.floor((z - z0) / c)];
    const [si, sj] = cell(ax, az), [gi, gj] = cell(bx, bz), from = new Int32Array(n * h).fill(-2), q: number[] = [sj * n + si];
    from[sj * n + si] = -1;
    let got = -1, near = Infinity;
    for (let e = 0; e < q.length; e++) {
      const k = q[e]!, i = k % n, j = (k - i) / n, d = Math.hypot(i - gi, j - gj);
      if (d < near) { near = d; got = k; }
      if (i === gi && j === gj) break;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= n || b >= h) continue;
        const r = b * n + a;
        if (from[r] !== -2 || !at(a, b) || (di && dj && (!at(i + di, j) || !at(i, j + dj)))) continue;
        from[r] = k; q.push(r);
      }
    }
    if (got < 0 || near * c > 0.6) return [];
    const out: [number, number][] = [];
    for (let k = got; k >= 0; k = from[k]!) { const i = k % n, j = (k - i) / n; out.push([x0 + (i + 0.5) * c, z0 + (j + 0.5) * c]); }
    out.reverse();
    // (every third step is enough to steer by)
    const thin = out.filter((_, k) => k % 4 === 3 || k === out.length - 1);
    if (near < 1.5) thin.push([bx, bz]);
    return thin;
  }

  dispose(): void { this.rooms.dispose(); for (const b of this.outside) this.world.remove(b as never); this.world.remove(this.ground as never); this.body.dispose(); this.probe.dispose(); }
}
