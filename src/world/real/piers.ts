/**
 * Real-size Kuwait: the piers, jetties and pontoons the map has (shore.bin's, from OpenStreetMap's
 * man_made=pier), drawn over the water near the player: a deck on piles, or a pontoon floating, and
 * their decks for the physics and for what's underfoot (they go with a tile's bridge decks).
 *
 * Each pier is drawn by one tile (the one its middle's on), whichever tiles it reaches. The ones where
 * a landmark builds its own (the ferry piers, the fish markets' jetties: `clear`) are left out.
 */
import * as THREE from "three";
import { lit } from "../env/shared";
import { TILE } from "./geo";
import type { Pier } from "./shore";
import { SEA } from "./ground";
import { footCentre, footRadius, type Site } from "./sites";

/** a deck's thickness, a pontoon's; how far apart the piles are; how deep they go, m */
const SLAB = 0.45, PONTOON = 0.55, PILE_EVERY = 6, PILE_W = 0.4, PILE_FOOT = -4;
/** how much higher than the ground under it a deck stays, where it runs over land */
const OVER = 0.06;
/** the most a deck's run is cut into, m (so it follows the ground where it starts) */
const RUN = 4;

const CONCRETE = new THREE.Color(0.64, 0.62, 0.57), DECK_WOOD = new THREE.Color(0.47, 0.37, 0.27), PONTOON_TOP = new THREE.Color(0.72, 0.71, 0.68);
const SIDE = new THREE.Color(0.42, 0.41, 0.38), PILE = new THREE.Color(0.33, 0.32, 0.3), FLOAT = new THREE.Color(0.85, 0.85, 0.82);

let mat: THREE.MeshStandardMaterial | null = null;
function material(): THREE.MeshStandardMaterial {
  return mat ??= lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 }));
}

/** the tile a pier is drawn by */
export function pierTile(p: Pier): [number, number] {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of p.pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  return [Math.floor((x0 + x1) / 2 / TILE), Math.floor((z0 + z1) / 2 / TILE)];
}

export interface PierBuild {
  /** null: nothing drawn */
  mesh: THREE.Mesh | null;
  /** world triangles (x, y, z × 3) of the decks' tops, for the physics */
  tris: Float32Array;
  count: number;
}

class Geo {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  tris: number[] = [];
  /** a quad a b c d (anticlockwise seen from its front), flat-shaded */
  quad(a: number[], b: number[], c: number[], d: number[], col: THREE.Color, top = false): void {
    const ux = b[0]! - a[0]!, uy = b[1]! - a[1]!, uz = b[2]! - a[2]!, vx = d[0]! - a[0]!, vy = d[1]! - a[1]!, vz = d[2]! - a[2]!;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    for (const p of [a, b, c, a, c, d]) { this.pos.push(p[0]!, p[1]!, p[2]!); this.nor.push(nx, ny, nz); this.col.push(col.r, col.g, col.b); }
    if (top) for (const p of [a, b, c, a, c, d]) this.tris.push(p[0]!, p[1]!, p[2]!);
  }
  /** an upright box, (x, z) its middle, `w` square, from y0 to y1 */
  post(x: number, z: number, w: number, y0: number, y1: number, col: THREE.Color): void {
    const h = w / 2, c: [number, number][] = [[x - h, z - h], [x + h, z - h], [x + h, z + h], [x - h, z + h]];
    for (let k = 0; k < 4; k++) {
      const [ax, az] = c[k]!, [bx, bz] = c[(k + 1) % 4]!;
      this.quad([bx, y0, bz], [ax, y0, az], [ax, y1, az], [bx, y1, bz], col);
    }
  }
}

/** the ground's height at (x, z) */
type Ground = (x: number, z: number) => number;

/** a line pier: its centreline cut into runs, each point its deck's height */
function linePier(g: Geo, p: Pier, ground: Ground, mobile: boolean): void {
  const pts: [number, number][] = [];
  for (let k = 0; k + 1 < p.pts.length; k++) {
    const [ax, az] = p.pts[k]!, [bx, bz] = p.pts[k + 1]!, n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / RUN));
    for (let q = 0; q < n; q++) pts.push([ax + (bx - ax) * q / n, az + (bz - az) * q / n]);
  }
  pts.push(p.pts[p.pts.length - 1]!);
  if (pts.length < 2) return;
  const top = SEA + p.deck, thick = p.floating ? PONTOON : SLAB, half = p.width / 2;
  const ys = pts.map(([x, z]) => Math.max(top, ground(x, z) + OVER));
  // (each point's sideways: the mean of its two runs', mitred, not too far)
  const side = pts.map((_, k) => {
    const a = pts[Math.max(0, k - 1)]!, b = pts[Math.min(pts.length - 1, k + 1)]!;
    let dx = b[0] - a[0], dz = b[1] - a[1];
    const l = Math.hypot(dx, dz) || 1;
    dx /= l; dz /= l;
    let m = 1;
    if (k > 0 && k < pts.length - 1) {
      const p0 = pts[k - 1]!, p1 = pts[k]!, ex = p1[0] - p0[0], ez = p1[1] - p0[1], el = Math.hypot(ex, ez) || 1;
      m = 1 / Math.max(0.5, (ex * dx + ez * dz) / el);
    }
    return [-dz * half * m, dx * half * m] as [number, number];
  });
  const topC = p.floating ? PONTOON_TOP : p.width < 6 ? DECK_WOOD : CONCRETE, sideC = p.floating ? FLOAT : SIDE;
  for (let k = 0; k + 1 < pts.length; k++) {
    const [ax, az] = pts[k]!, [bx, bz] = pts[k + 1]!, [sax, saz] = side[k]!, [sbx, sbz] = side[k + 1]!, ya = ys[k]!, yb = ys[k + 1]!;
    const aL = [ax + sax, ya, az + saz], aR = [ax - sax, ya, az - saz], bL = [bx + sbx, yb, bz + sbz], bR = [bx - sbx, yb, bz - sbz];
    const lo = (v: number[]) => [v[0]!, v[1]! - thick, v[2]!];
    g.quad(aL, bL, bR, aR, topC, true);
    g.quad(lo(aL), lo(bL), bL, aL, sideC);
    g.quad(lo(bR), lo(aR), aR, bR, sideC);
  }
  // (the ends)
  for (const [k, s] of [[0, 1], [pts.length - 1, -1]] as const) {
    const [x, z] = pts[k]!, [sx, sz] = side[k]!, y = ys[k]!, L = [x + sx * s, y, z + sz * s], R = [x - sx * s, y, z - sz * s];
    g.quad([R[0]!, y - thick, R[2]!], [L[0]!, y - thick, L[2]!], L, R, sideC);
  }
  if (p.floating || mobile) return;
  // (the piles: a pair every few metres, where it's over the water)
  let run = PILE_EVERY / 2;
  for (let k = 0; k + 1 < pts.length; k++) {
    const [ax, az] = pts[k]!, [bx, bz] = pts[k + 1]!, l = Math.hypot(bx - ax, bz - az);
    for (; run < l; run += PILE_EVERY) {
      const t = run / l, x = ax + (bx - ax) * t, z = az + (bz - az) * t, y = ys[k]! + (ys[k + 1]! - ys[k]!) * t - thick;
      if (ground(x, z) > y - 0.2) continue;
      const [sx, sz] = side[k]!, f = Math.max(0, 1 - PILE_W / Math.max(half, 0.5));
      g.post(x + sx * f, z + sz * f, PILE_W, PILE_FOOT, y, PILE);
      g.post(x - sx * f, z - sz * f, PILE_W, PILE_FOOT, y, PILE);
    }
    run -= l;
  }
}

/** an area pier: its outline's deck, flat, its edges down to the water */
function areaPier(g: Geo, p: Pier, ground: Ground): void {
  let ring = p.pts;
  if (ring.length > 1 && ring[0]![0] === ring[ring.length - 1]![0] && ring[0]![1] === ring[ring.length - 1]![1]) ring = ring.slice(0, -1);
  if (ring.length < 3) return;
  if (THREE.ShapeUtils.isClockWise(ring.map(([x, z]) => new THREE.Vector2(x, z)))) ring = ring.slice().reverse();
  const top = SEA + p.deck, ys = ring.map(([x, z]) => Math.max(top, ground(x, z) + OVER));
  const faces = THREE.ShapeUtils.triangulateShape(ring.map(([x, z]) => new THREE.Vector2(x, z)), []);
  const v = (k: number) => [ring[k]![0], ys[k]!, ring[k]![1]];
  for (const [a, b, c] of faces) {
    // (anticlockwise in (x, z) faces down: turn it up)
    const A = v(a!), B = v(b!), C = v(c!);
    const pa = g.pos.length;
    g.quad(A, C, B, B, CONCRETE, true);
    // (a quad with its last corner doubled: one real triangle and a flat one; drop the flat one)
    g.pos.length = pa + 9; g.nor.length = pa + 9; g.col.length = pa + 9;
    g.tris.length -= 9;
  }
  for (let k = 0; k < ring.length; k++) {
    const a = v(k), b = v((k + 1) % ring.length);
    g.quad([b[0]!, b[1]! - SLAB * 2, b[2]!], [a[0]!, a[1]! - SLAB * 2, a[2]!], a, b, SIDE);
  }
}

/**
 * Tile (i, j)'s piers, of those reaching it (`piers`): their mesh (placed at the tile's corner) and
 * decks. `ground` is the ground's height, `clear` says where a landmark builds its own.
 */
export function buildPiers(...a: Parameters<typeof layPiers>): PierBuild {
  const steps = layPiers(...a);
  for (;;) { const r = steps.next(); if (r.done) return r.value; }
}

/** `buildPiers`, a pier a step (a marina's two hundred are 40 ms) */
export function* layPiers(piers: readonly Pier[], i: number, j: number, ground: Ground, mobile: boolean, clear?: (x: number, z: number) => boolean): Generator<void, PierBuild, unknown> {
  const g = new Geo();
  let count = 0;
  for (const p of piers) {
    const [pi, pj] = pierTile(p);
    if (pi !== i || pj !== j || p.pts.length < 2) continue;
    if (clear && p.pts.some(([x, z]) => clear(x, z))) continue;
    if (p.area) areaPier(g, p, ground);
    else linePier(g, p, ground, mobile);
    count++;
    yield;
  }
  const tris = new Float32Array(g.tris);
  if (!g.pos.length) return { mesh: null, tris, count };
  const ox = i * TILE, oz = j * TILE, pos = new Float32Array(g.pos);
  for (let k = 0; k < pos.length; k += 3) { pos[k] -= ox; pos[k + 2] -= oz; }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(g.nor), 3));
  geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(g.col), 3));
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, material());
  mesh.position.set(ox, 0, oz);
  mesh.castShadow = !mobile;
  mesh.receiveShadow = true;
  mesh.name = `piers ${i}_${j}`;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  return { mesh, tris, count };
}

/**
 * Where the landmarks on the shore build their own piers and jetties (the ferry terminals, the fish
 * markets, the sea clubs): round each, its pier's length and more (undefined: none).
 */
export function pierClear(sites: readonly Site[]): ((x: number, z: number) => boolean) | undefined {
  const zones = sites.filter(s => s.kind === "coast" || s.kind === "island").map(s => {
    const [x, z] = footCentre(s), r = footRadius(s) + (s.pier ?? 60) + 10;
    return [x, z, r * r] as const;
  });
  return zones.length ? (x, z) => zones.some(([cx, cz, r2]) => (x - cx) ** 2 + (z - cz) ** 2 < r2) : undefined;
}
