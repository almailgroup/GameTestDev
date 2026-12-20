/**
 * Real-size Kuwait: a tile's streets, as meshes and physics (asphalt, paint, kerbs, pavements,
 * junctions, roundabouts, bridges, underpasses).
 *
 * (A placeholder until the street builder lands: plain dark ribbons at the roads' heights, the same calls.)
 */
import * as THREE from "three";
import type { RealTile } from "./types";

/** what the street builder needs to know about the ground */
export interface StreetEnv {
  /** the bare ground's height (TerrainGrid.heightAt: before any road is laid) */
  ground(x: number, z: number): number;
  mobile: boolean;
}

/**
 * Where the ground has to make way for a road: the terrain builder lays the ground to `ys` (`flatten`),
 * digs down to it (`cut`, an underpass) or banks up to it (`raise`, a ramp) within `half` of the line,
 * blending back to the bare ground over `blend` more.
 */
export interface Corridor {
  pts: [number, number][];
  ys: number[];
  half: number;
  blend: number;
  mode: "flatten" | "cut" | "raise";
}

export interface StreetBuild {
  /** the tile's street meshes, placed at the tile's corner (i·TILE, 0, j·TILE) */
  group: THREE.Group;
  /** world triangles (x, y, z × 3 each) for the physics: bridge decks and anything else not on the ground */
  deckTris: Float32Array;
  dispose(): void;
}

/** the corridors of a tile's roads (cheap: the terrain needs them before it's built) */
export function streetCorridors(tile: RealTile): Corridor[] {
  return tile.roads.filter(r => !r.bridge).map(r => ({ pts: r.pts, ys: r.ys, half: r.width / 2 + 1, blend: 6, mode: r.tunnel ? "cut" as const : "flatten" as const }));
}

/** lod 0: everything (near); 1: the asphalt only (far) */
export function buildStreets(tile: RealTile, env: StreetEnv, lod: 0 | 1): StreetBuild {
  void env; void lod;
  const ox = tile.i * 1000, oz = tile.j * 1000, pos: number[] = [], idx: number[] = [];
  for (const r of tile.roads) {
    const h = r.width / 2;
    for (let k = 0; k + 1 < r.pts.length; k++) {
      const [x0, z0] = r.pts[k]!, [x1, z1] = r.pts[k + 1]!, dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz) || 1, nx = -dz / L * h, nz = dx / L * h;
      const y0 = r.ys[k]! + 0.05, y1 = r.ys[k + 1]! + 0.05, b = pos.length / 3;
      pos.push(x0 + nx - ox, y0, z0 + nz - oz, x0 - nx - ox, y0, z0 - nz - oz, x1 + nx - ox, y1, z1 + nz - oz, x1 - nx - ox, y1, z1 - nz - oz);
      idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ color: "#3a3a3c", side: THREE.DoubleSide });
  const group = new THREE.Group(); group.position.set(ox, 0, oz); group.add(new THREE.Mesh(g, mat));
  return { group, deckTris: new Float32Array(0), dispose: () => { g.dispose(); mat.dispose(); } };
}
