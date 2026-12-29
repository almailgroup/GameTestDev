import { existsSync, readFileSync } from "node:fs";
import * as THREE from "three";
import { tileOf } from "../../src/world/real/geo";
import { DriveGraph, unpackGraph } from "../../src/game/services/driveGraph";
import { Roads } from "../../src/game/services/roads";
import { townRoads } from "../../src/world/real/airfield/townRoads";
import { decodeTile } from "../../src/world/real/tiles";
import { goalsFor, type Way } from "../../src/world/traffic/hire";
import { Traffic } from "../../src/world/traffic/Traffic";

export const REAL = existsSync("public/assets/real/tiles") && existsSync("public/assets/real/drive.bin");
let graph: DriveGraph | null = null;
/** the whole country's streets, as they may be driven */
export const realGraph = (): DriveGraph => (graph ??= new DriveGraph(unpackGraph(readFileSync("public/assets/real/drive.bin"))));
export async function realRoads(): Promise<Roads> { const r = new Roads(async () => realGraph()); await r.load(); return r; }

/** Real streets with traffic on them, that come and go round a point as they do in the game. */
export class Streets {
  readonly traffic: Traffic;
  readonly focus = new THREE.Vector3();
  private readonly held = new Set<string>();
  constructor(seed: number, max = 40) { this.traffic = new Traffic(new THREE.Scene(), [], { seed, max }); }

  at(x: number, z: number): void {
    this.focus.set(x, 0, z);
    const [i, j] = tileOf(x, z), want = new Set<string>();
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) want.add(`${a}_${b}`);
    for (const k of [...this.held]) if (!want.has(k)) { this.held.delete(k); this.traffic.removeRoads(k); }
    for (const k of want) {
      const file = `public/assets/real/tiles/${k}.bin`;
      if (this.held.has(k) || !existsSync(file)) continue;
      this.held.add(k);
      const r = townRoads(decodeTile(readFileSync(file)));
      this.traffic.addRoads(k, r.roads, r.signals);
    }
  }
  step(dt: number): void { this.traffic.update(dt, this.focus); }
  /** by the side of the street nearest a point */
  kerb(x: number, z: number): { x: number; z: number } {
    const g = goalsFor((this.traffic as unknown as { paths: Way[] }).paths, { x, z, stop: true }).sort((p, q) => p.off - q.off)[0]!, w = g.path;
    let near = Infinity, at = { x, z };
    for (let k = 0; k < w.n; k++) { const d = Math.hypot(w.x[k]! - x, w.z[k]! - z); if (d < near) { near = d; at = { x: w.x[k]! + 8, z: w.z[k]! + 5 }; } }
    return at;
  }
}
