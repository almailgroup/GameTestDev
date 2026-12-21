import { existsSync, readFileSync } from "node:fs";
import * as THREE from "three";
import type { RayProbe } from "../../src/engine/player/Mantle";
import { FootMap } from "../../src/playground/crowd/footmap";
import type { CityLife } from "../../src/playground/crowd/CityLife";
import type { Hangout } from "../../src/world/kuwait/metro/hangouts";
import { decodeBuildings, drawArrays } from "../../src/world/real/blocks";
import { packRoads, unpackRoads } from "../../src/world/real/blocksBuilder";
import { TILE, tileOf, toWorld } from "../../src/world/real/geo";
import { crossingsOf, lampPosts, signalHeads, trafficRoads, walkRoads, type TrafficRoads } from "../../src/world/real/life/roads";
import { RealLife } from "../../src/world/real/life/RealLife";
import { allSites, suppression } from "../../src/world/real/sites";
import { decodeTile, TerrainGrid } from "../../src/world/real/tiles";
import type { RealIndex, RealTile } from "../../src/world/real/types";
import type { Road } from "../../src/world/traffic/roads";

/**
 * A real place in Kuwait as the people there know it, without the drawing: the streets, the buildings,
 * their walls and the cars parked by them (what the game gives the physics), the places and doors, the
 * crossings, for the tiles within reach of a point. (Not the hand-built sites.)
 */
const DIR = "public/assets/real/";
export const realTiles = existsSync(DIR + "index.json") && existsSync(DIR + "buildings");

export interface RealPlace {
  x: number; z: number;
  foot: FootMap;
  tiles: RealTile[];
  roads: Road[];
  hangouts: Hangout[];
  crossings: ReturnType<typeof crossingsOf>;
  traffic: [string, TrafficRoads][];
  /** the parked cars: x, z, yaw */
  parked: { x: number; z: number; yaw: number }[];
  floor(x: number, z: number): number;
  paved(x: number, z: number): boolean;
  fill(life: CityLife): void;
  /** the first thing in the way along a ray (everything solid taken for 2.4 m high) */
  sense: RayProbe;
}

export function realPlace(lat: number, lon: number, reach = 230): RealPlace {
  const index = JSON.parse(readFileSync(DIR + "index.json", "utf8")) as RealIndex, terrain = TerrainGrid.fromBytes(index.terrain, readFileSync(DIR + "terrain.bin"));
  const sites = allSites([], index.borders), [x, z] = toWorld(lat, lon), floor = (px: number, pz: number) => terrain.heightAt(px, pz);
  const foot = new FootMap(floor), out: RealPlace = { x, z, foot, tiles: [], roads: [], hangouts: [], crossings: [], traffic: [], parked: [], floor, paved: () => false, fill: () => {}, sense: () => null };
  const rl = new RealLife({ scene: new THREE.Scene(), world: { *lifeTiles() {}, floorAt: floor }, traffic: null, life: null, lamps: null, mobile: false, budget: 1000 });
  const [i0, j0] = tileOf(x - reach, z - reach), [i1, j1] = tileOf(x + reach, z + reach);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const f = `${DIR}tiles/${i}_${j}.bin`, g = `${DIR}buildings/${i}_${j}.bin`;
    if (!existsSync(f)) continue;
    const tile = decodeTile(readFileSync(f)) as RealTile;
    out.tiles.push(tile);
    // (as RealLife takes a tile in)
    const l = { key: `${i}_${j}`, tile, paveKeys: [], walks: null as Road[] | null, stops: [] as Hangout[], crossings: [] as ReturnType<typeof crossingsOf> };
    (rl as unknown as { addWalks(l: unknown): void }).addWalks(l);
    out.roads.push(...(l.walks ?? walkRoads(tile, true)));
    out.hangouts.push(...l.stops);
    out.crossings.push(...l.crossings);
    out.traffic.push([l.key, trafficRoads(tile)]);
    foot.posts(lampPosts(tile).map(p => ({ x: p.x, z: p.z, y: floor(p.x, p.z), r: 0.12 })));
    foot.posts(signalHeads(tile).map(p => ({ x: p.x, z: p.z, y: floor(p.x, p.z), r: 0.12 })));
    if (!existsSync(g)) continue;
    const polys = suppression(sites, i, j);
    const a = drawArrays(tile, decodeBuildings(readFileSync(g)), { ground: floor, mobile: false }, 0, unpackRoads(packRoads(tile)));
    void polys;
    const boxes = [];
    for (let q = 0; q < a.boxes.length; q += 7) boxes.push({ pos: { x: a.boxes[q]!, y: a.boxes[q + 1]!, z: a.boxes[q + 2]! }, size: { x: a.boxes[q + 3]! * 2, y: a.boxes[q + 4]! * 2, z: a.boxes[q + 5]! * 2 }, yaw: a.boxes[q + 6]! });
    foot.add(boxes, a.tris);
    out.hangouts.push(...a.spots.people);
    out.parked.push(...a.spots.cars);
  }
  void TILE;
  const up = new THREE.Vector3(0, 1, 0);
  out.sense = (from, dir, far) => {
    for (let d = 0; d <= far; d += 0.2) {
      const px = from.x + dir.x * d, py = from.y + dir.y * d, pz = from.z + dir.z * d;
      if (py < floor(px, pz) + 2.4 && foot.gap(px, pz) < 0.04) return { point: new THREE.Vector3(px, py, pz), normal: up, distance: d };
    }
    return null;
  };
  out.paved = (px, pz) => rl.paved(px, pz);
  out.fill = life => life.add(out.roads, out.hangouts, out.crossings);
  return out;
}
