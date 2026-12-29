import { readFileSync } from "node:fs";
import * as THREE from "three";
import { PhysicsWorld } from "../../src/engine/physics/PhysicsWorld";
import { InlineBlocks } from "../../src/world/real/blocksBuilder";
import { decodeBuildings } from "../../src/world/real/blocks";
import { InlineBuilder } from "../../src/world/real/builder";
import { RealWorld, type RealSource } from "../../src/world/real/RealWorld";
import { decodeTile, TerrainGrid } from "../../src/world/real/tiles";
import { RealSites } from "../../src/world/real/RealSites";
import { decodeShore } from "../../src/world/real/shore";
import { allSites } from "../../src/world/real/sites";
import type { RealIndex } from "../../src/world/real/types";

const DIR = "public/assets/real/";

/** Real-size Kuwait round a point, headless: the streamed world itself with the real tiles, on a real physics world. `sea`: with its kinds of shore, its breakwaters and piers, and the landmarks (whose builders lay their own). */
export async function realGround(x: number, z: number, blocks = true, sea = false): Promise<{ rw: RealWorld; physics: PhysicsWorld; scene: THREE.Scene }> {
  const index = JSON.parse(readFileSync(DIR + "index.json", "utf8")) as RealIndex;
  const grid = TerrainGrid.fromBytes(index.terrain, readFileSync(DIR + "terrain.bin"));
  const bidx = JSON.parse(readFileSync(DIR + "buildings/index.json", "utf8")) as { tiles: [number, number][] };
  const load = async (i: number, j: number) => { try { return decodeBuildings(readFileSync(`${DIR}buildings/${i}_${j}.bin`)); } catch { return null; } };
  const source: RealSource = {
    index, grid, overview: null, loadTile: async (i, j) => { try { return decodeTile(readFileSync(`${DIR}tiles/${i}_${j}.bin`)); } catch { return null; } },
    bare: { kind: "grid", terrain: index.terrain, heights: grid.heights }, fixture: false, ...(sea ? { shore: decodeShore(readFileSync(DIR + "shore.bin")) } : {}), buildings: blocks ? new Set(bidx.tiles.map(([i, j]) => `${i}_${j}`)) : null, loadBuildings: load,
  };
  const physics = await PhysicsWorld.create(), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(55, 1, 0.1, 4000);
  cam.position.set(x, grid.heightAt(x, z) + 3, z);
  const rw = new RealWorld({
    scene, physics: physics as never, renderer: null, mobile: false, source, builder: new InlineBuilder((a, b) => grid.heightAt(a, b)),
    blocks: blocks ? new InlineBlocks(load) : null, rings: { near: 500, far: 700, hysteresis: 100 }, blockRings: { lod0: 350, give: 100 }, budget: 1000, physicsAdd: 260, physicsKeep: 420,
  });
  const rs = sea ? new RealSites({ scene, world: rw, physics: physics as never, lamps: null, near: 700, mid: 700, physicsRange: 400, budget: 1000 }, allSites([], index.borders)) : null;
  let quiet = 0;
  for (let k = 0; k < 900 && quiet < 12; k++) {
    rw.update({ x, z }, cam, 1 / 60, [{ x, z }]);
    rs?.update({ x, z }, [{ x, z }], cam.position);
    await new Promise(r => setTimeout(r));
    quiet = rw.isLoaded(x, z) && rw.stats.pending === 0 && rw.stats.blocksPending === 0 && rw.stats.fetching === 0 ? quiet + 1 : 0;
  }
  return { rw, physics, scene };
}

/** The drawn surfaces of a scene as triangles, for asking what's drawn at a point (only what's shown, and only what a wheel could stand on). */
export class Drawn {
  private readonly bins = new Map<string, number[]>();
  private readonly tris: number[] = [];
  private readonly names: string[] = [];
  constructor(scene: THREE.Object3D, near: { x: number; z: number; r: number }, use: (m: THREE.Mesh) => boolean = () => true) {
    scene.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    scene.traverseVisible(o => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || !use(m)) return;
      const p = m.geometry.getAttribute("position"), ix = m.geometry.index, n = ix ? ix.count : p.count;
      const W = new Float64Array(p.count * 3);
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); W[i * 3] = v.x; W[i * 3 + 1] = v.y; W[i * 3 + 2] = v.z; }
      // (the paint's a film, not a surface)
      const layers = m.geometry.userData.layers as number[] | undefined, p0 = layers ? layers[0]! + layers[1]! : -1, p1 = layers ? p0 + layers[2]! : -1;
      const name = this.names.push(m.name || m.parent?.name || "?") - 1;
      for (let t = 0; t + 2 < n; t += 3) {
        if (t >= p0 && t < p1) continue;
        const a = (ix ? ix.getX(t) : t) * 3, b = (ix ? ix.getX(t + 1) : t + 1) * 3, c = (ix ? ix.getX(t + 2) : t + 2) * 3;
        const x0 = Math.min(W[a]!, W[b]!, W[c]!), x1 = Math.max(W[a]!, W[b]!, W[c]!), z0 = Math.min(W[a + 2]!, W[b + 2]!, W[c + 2]!), z1 = Math.max(W[a + 2]!, W[b + 2]!, W[c + 2]!);
        if (x1 < near.x - near.r || x0 > near.x + near.r || z1 < near.z - near.r || z0 > near.z + near.r) continue;
        const k = this.tris.length;
        this.tris.push(W[a]!, W[a + 1]!, W[a + 2]!, W[b]!, W[b + 1]!, W[b + 2]!, W[c]!, W[c + 1]!, W[c + 2]!, name);
        for (let i = Math.floor(Math.max(x0, near.x - near.r) / 8); i <= Math.floor(Math.min(x1, near.x + near.r) / 8); i++) for (let j = Math.floor(Math.max(z0, near.z - near.r) / 8); j <= Math.floor(Math.min(z1, near.z + near.r) / 8); j++) {
          const q = `${i},${j}`;
          (this.bins.get(q) ?? this.bins.set(q, []).get(q)!).push(k);
        }
      }
    });
  }
  /** the highest drawn surface at (x, z) between y − down and y + up */
  top(x: number, z: number, y: number, up = 0.4, down = 1): { y: number; name: string } | null {
    let best: { y: number; name: string } | null = null;
    const T = this.tris;
    for (const k of this.bins.get(`${Math.floor(x / 8)},${Math.floor(z / 8)}`) ?? []) {
      const ax = T[k]!, az = T[k + 2]!, bx = T[k + 3]!, bz = T[k + 5]!, cx = T[k + 6]!, cz = T[k + 8]!, d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(d) < 1e-9) continue;
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, w = 1 - u - v;
      if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
      const h = u * T[k + 1]! + v * T[k + 4]! + w * T[k + 7]!;
      if (h > y + up || h < y - down || (best && h <= best.y)) continue;
      best = { y: h, name: this.names[T[k + 9]!]! };
    }
    return best;
  }
}

/** how a list of gaps lies: mean, the middle nine tenths, the worst, m */
export function spread(g: number[]): { n: number; mean: number; p5: number; p95: number; min: number; max: number } {
  const s = [...g].sort((a, b) => a - b), at = (q: number) => s[Math.min(s.length - 1, Math.floor(q * s.length))] ?? NaN;
  return { n: s.length, mean: s.reduce((a, b) => a + b, 0) / s.length, p5: at(0.05), p95: at(0.95), min: s[0] ?? NaN, max: s.at(-1) ?? NaN };
}
