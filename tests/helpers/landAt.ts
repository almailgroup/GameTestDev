import { existsSync, readFileSync } from "node:fs";
import { withBasins } from "../../src/world/real/basins";
import { TILE, tileKey, tileOf } from "../../src/world/real/geo";
import { bareHeight, FINE, Ground, packTile, unpackInput, type PackedTile } from "../../src/world/real/ground";
import { decodeShore, pieceKinds, shorePoint, withTiles } from "../../src/world/real/shore";
import { trimServiceRoads } from "../../src/world/real/siteStreets";
import type { Site } from "../../src/world/real/sites";
import { onRoads, roadLines, type RoadLines } from "../../src/world/real/siteGround";
import { runPacks } from "../../src/world/real/streetsBuilder";
import { decodeTile, TerrainGrid } from "../../src/world/real/tiles";
import type { RealIndex, RealTile } from "../../src/world/real/types";

/**
 * The real ground as it's drawn near you, asked a point at a time: the same shape the game's workers
 * give a tile (roads, coast and all), worked out only where it's asked about, so a test can stand
 * things all over the country without streaming it.
 */
const DIR = "public/assets/real/", N = 520;
export class LandAt {
  readonly index = JSON.parse(readFileSync(DIR + "index.json", "utf8")) as RealIndex;
  readonly terrain = TerrainGrid.fromBytes(this.index.terrain, readFileSync(DIR + "terrain.bin"));
  private readonly shore = withTiles(decodeShore(readFileSync(DIR + "shore.bin")));
  private readonly flags = new Map(this.index.ground.map(([i, j, f]) => [tileKey(i, j), f as number]));
  private readonly density = new Map(this.index.tiles.map(([i, j, , roads]) => [tileKey(i, j), roads]));
  private readonly tiles = new Map<string, RealTile | null>();
  private readonly packs = new Map<string, PackedTile>();
  private readonly grounds = new Map<string, { g: Ground; h: Float32Array }>();
  private readonly bare = (x: number, z: number) => this.terrain.heightAt(x, z);
  private readonly sp = shorePoint();

  /** `sites`: whose ground the service roads are cut back off, as the game does it */
  constructor(private readonly sites: readonly Site[] = []) {}

  tile(k: string): RealTile | null {
    if (!this.tiles.has(k)) { const f = `${DIR}tiles/${k}.bin`; this.tiles.set(k, existsSync(f) ? trimServiceRoads(decodeTile(readFileSync(f)) as RealTile, this.sites) : null); }
    return this.tiles.get(k)!;
  }

  private pack(k: string, t: RealTile): PackedTile {
    let p = this.packs.get(k);
    if (!p) {
      const s = withBasins(k, t.coast, t.coast.map(c => pieceKinds(this.shore, c)));
      this.packs.set(k, p = packTile(t.roads.length ? runPacks(t, this.bare).corridors : new Float64Array(0), s.coast, s.kinds, this.shore.byTile.get(k)?.moles));
    }
    return p;
  }

  private at(x: number, z: number): { g: Ground; h: Float32Array; i: number; j: number } | null {
    const [i, j] = tileOf(x, z), k = tileKey(i, j);
    let q = this.grounds.get(k);
    if (!q) {
      if (!this.flags.has(k)) return null;
      const input = { i, j, tiles: [] as PackedTile[], flags: [] as number[], density: [] as number[] };
      for (let b = j - 1; b <= j + 1; b++) for (let a = i - 1; a <= i + 1; a++) {
        const n = tileKey(a, b), t = this.tile(n);
        if (t) input.tiles.push(this.pack(n, t));
        input.flags.push(this.flags.get(n) ?? -1); input.density.push(this.density.get(n) ?? 0);
      }
      this.grounds.set(k, q = { g: new Ground(unpackInput(input), this.bare), h: new Float32Array(N * N).fill(NaN) });
    }
    return { ...q, i, j };
  }

  /** the drawn ground's height (its two-metre triangles', not the smooth shape under them) */
  readonly heightAt = (x: number, z: number): number => {
    const q = this.at(x, z);
    if (!q) return bareHeight(this.bare(x, z), this.flags.get(tileKey(...tileOf(x, z))) ?? -1);
    const fx = (x - q.i * TILE) / FINE, fz = (z - q.j * TILE) / FINE, a = Math.min(511, Math.floor(fx)), b = Math.min(511, Math.floor(fz)), u = fx - a, v = fz - b;
    const h = (c: number, d: number): number => { const n = d * N + c, y = q.h[n]!; return Number.isNaN(y) ? q.h[n] = q.g.heightAt(q.i * TILE + c * FINE, q.j * TILE + d * FINE) : y; };
    const p = h(a, b), t = h(a + 1, b + 1);
    return u >= v ? p + (h(a + 1, b) - p) * u + (t - h(a + 1, b)) * v : p + (h(a, b + 1) - p) * v + (t - h(a, b + 1)) * u;
  };

  readonly coastAt = (x: number, z: number): number => {
    const q = this.at(x, z);
    return q ? q.g.shoreAt(x, z, this.sp).d : this.bare(x, z) > 0 ? 150 : -150;
  };

  readonly onRoad = (x: number, z: number, r: number): boolean => {
    const [i, j] = tileOf(x, z), near: RoadLines[] = [];
    for (let b = j - 1; b <= j + 1; b++) for (let a = i - 1; a <= i + 1; a++) { const t = this.tile(tileKey(a, b)); if (t) near.push(roadLines(t)); }
    return onRoads(near, x, z, r);
  };

  readonly groundDetail = (): 2 => 2;
}
