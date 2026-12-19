import * as THREE from "three";
import type { GroundProbe } from "../../engine/animation/FootIK";
import type { RayHit, RayProbe } from "../../engine/player/Mantle";
import type { PhysicsWorld, V3 } from "../../engine/physics/PhysicsWorld";
import type { KuwaitMap } from "./KuwaitMap";
import { CITY, CORNICHE, GRID } from "./cityPlan";
import {
  asphaltTexture, crossingTexture, facadeMaterial, lampGeometry, mergeAll, palmCrown, pavingTexture,
  roadTexture, sequinTexture, unitBox, worldMapped,
} from "./cityLook";

/**
 * Kuwait City, game-scale (cityPlan.ts): a grid of streets on the headland, each block a raised
 * pavement with its buildings (low sand-coloured blocks with flat roofs, water tanks and mashrabiya
 * screens; glass and stone towers downtown), the square in the middle with the flag, a mosque, and the
 * corniche (Gulf Road) round the shore with its promenade, palms and street lamps, and the Kuwait
 * Towers on the point. Everything you can stand on or bump into is solid in the physics world.
 *
 * It's also what the player and the crowd sense the world by: the ground under the feet, what's ahead
 * for climbing, and (near the camera) what the camera mustn't pass through.
 */

export interface Spot { name: string; key: string; at: THREE.Vector3; heading: number }
interface Solid { min: THREE.Vector3; max: THREE.Vector3 }
interface Rect { x0: number; x1: number; z0: number; z1: number }

const KERB = 0.15;
const FLOOR = 3.4;
const ROAD_Y = 0.03;
/** how big a cell of the lookup grid of solids is, m */
const CELL = 16;
/** how far round the camera's target the camera's solids are kept, m */
const NEAR = 45;

/** building colours: sand, cream, stone, white, a little terracotta */
const RENDER = ["#d8c4a0", "#e6d8bd", "#cdb38a", "#efe9dc", "#d2b48c", "#c9a77f", "#e9dfcc", "#bfa27a"];
const TOWER = ["#8fa3b3", "#9db0bd", "#7f95a6", "#d9ccb2", "#c8b79a"];

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Triangles (in any winding) as a mesh that faces up. */
function upward(s: { pos: number[]; uv: number[] }): THREE.BufferGeometry {
  const pos = s.pos.slice(), uv = s.uv.slice();
  for (let t = 0; t + 8 < pos.length; t += 9) {
    // the triangle's normal's y: (b - a) × (c - a)
    const ax = pos[t]!, az = pos[t + 2]!, bx = pos[t + 3]! - ax, bz = pos[t + 5]! - az, cx = pos[t + 6]! - ax, cz = pos[t + 8]! - az;
    if (bz * cx - bx * cz >= 0) continue;
    for (let k = 0; k < 3; k++) [pos[t + 3 + k], pos[t + 6 + k]] = [pos[t + 6 + k]!, pos[t + 3 + k]!];
    const u = (t / 9) * 6;
    for (let k = 0; k < 2; k++) [uv[u + 2 + k], uv[u + 4 + k]] = [uv[u + 4 + k]!, uv[u + 2 + k]!];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

export class City {
  /** what the camera mustn't go through: the solids near the camera's target (see `update`) */
  readonly solids: THREE.Object3D[] = [];
  readonly spots: Spot[] = [];
  /** the square (Safat Square): where the crowd walks */
  square: Rect = { x0: -22, x1: 22, z0: 3, z1: 26 };
  /** the flagpole's foot */
  flagAt = new THREE.Vector3();
  private readonly group = new THREE.Group();
  private readonly boxes: Solid[] = [];
  private readonly cells = new Map<string, number[]>();
  private readonly proxies: THREE.Mesh[] = [];
  private readonly proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  private readonly proxyGeo = new THREE.BoxGeometry(1, 1, 1);
  private lastFocus = new THREE.Vector3(Infinity, 0, 0);
  private readonly up = new THREE.Vector3(0, 1, 0);

  // what's built, gathered and drawn at the end in a few meshes
  private readonly buildings: { x: number; z: number; w: number; d: number; base: number; top: number; style: number; color: string }[] = [];
  private readonly tanks: THREE.Matrix4[] = [];
  private readonly units: THREE.Matrix4[] = [];
  private readonly palms: { x: number; y: number; z: number; h: number }[] = [];
  private readonly lamps: { x: number; y: number; z: number; dx: number; dz: number }[] = [];
  private readonly slabs: THREE.BufferGeometry[] = [];
  private readonly roads: { pos: number[]; uv: number[] } = { pos: [], uv: [] };
  private readonly junctions: THREE.BufferGeometry[] = [];
  private readonly crossings: { pos: number[]; uv: number[] } = { pos: [], uv: [] };

  constructor(scene: THREE.Scene, private readonly world: PhysicsWorld, private readonly map: KuwaitMap | null) {
    this.group.name = "kuwait-city";
    scene.add(this.group);
    const r = rng(965);
    const blocks = this.layStreets();
    for (const b of blocks) this.buildBlock(b, r);
    this.seaFront(blocks, r);
    const shore = this.corniche(r);
    this.draw();
    this.placeSpots(blocks, shore);
  }

  // ---- the street grid -----------------------------------------------------------------------

  private coast(x: number, z: number): number {
    return this.map ? this.map.coastAt(x, z) : 999;
  }

  private ground0(x: number, z: number): number {
    return this.map ? this.map.heightAt(x, z) : CITY.ground;
  }

  private roadX(a: number): number { return GRID.x0 + a * GRID.pitch; }
  private roadZ(b: number): number { return GRID.z0 + b * GRID.pitch; }

  private blockRect(a: number, b: number): Rect {
    const h = GRID.road / 2;
    return { x0: this.roadX(a) + h, x1: this.roadX(a + 1) - h, z0: this.roadZ(b) + h, z1: this.roadZ(b + 1) - h };
  }

  /** the blocks on dry land, well back from the shore */
  private landBlock(a: number, b: number): boolean {
    if (!(GRID.cols as readonly number[]).includes(a) || !(GRID.rows as readonly number[]).includes(b)) return false;
    const q = this.blockRect(a, b);
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) {
      if (this.coast(q.x0 + ((q.x1 - q.x0) * i) / 4, q.z0 + ((q.z1 - q.z0) * j) / 4) < 34) return false;
    }
    return true;
  }

  /** Roads between the land blocks, junctions and zebra crossings. Returns the blocks. */
  private layStreets(): { a: number; b: number; rect: Rect }[] {
    const blocks: { a: number; b: number; rect: Rect }[] = [];
    for (const a of GRID.cols) for (const b of GRID.rows) if (this.landBlock(a, b)) blocks.push({ a, b, rect: this.blockRect(a, b) });
    const land = (a: number, b: number) => blocks.some(k => k.a === a && k.b === b);
    const nodes = new Set<string>();
    const h = GRID.road / 2;
    const okAlong = (x0: number, z0: number, x1: number, z1: number) => {
      for (let t = 0; t <= 1.001; t += 0.125) if (this.coast(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t) < 26) return false;
      return true;
    };
    for (let a = GRID.cols[0]; a <= GRID.cols[GRID.cols.length - 1]! + 1; a++) {
      for (let b = GRID.rows[0]; b <= GRID.rows[GRID.rows.length - 1]! + 1; b++) {
        const x = this.roadX(a), z = this.roadZ(b);
        // north-south, from this junction to the next
        if ((land(a - 1, b) || land(a, b)) && okAlong(x, z, x, this.roadZ(b + 1))) {
          this.roadQuad(x, z + h, x, this.roadZ(b + 1) - h);
          nodes.add(`${a},${b}`); nodes.add(`${a},${b + 1}`);
        }
        // east-west
        if ((land(a, b - 1) || land(a, b)) && okAlong(x, z, this.roadX(a + 1), z)) {
          this.roadQuad(x + h, z, this.roadX(a + 1) - h, z);
          nodes.add(`${a},${b}`); nodes.add(`${a + 1},${b}`);
        }
      }
    }
    for (const n of nodes) {
      const [a, b] = n.split(",").map(Number) as [number, number];
      const g = new THREE.PlaneGeometry(GRID.road, GRID.road);
      g.rotateX(-Math.PI / 2);
      g.translate(this.roadX(a), ROAD_Y, this.roadZ(b));
      this.junctions.push(g.toNonIndexed());
    }
    return blocks;
  }

  /** A straight road from (x0, z0) to (x1, z1) (along x or z), with a zebra crossing at each end. */
  private roadQuad(x0: number, z0: number, x1: number, z1: number): void {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const tx = (x1 - x0) / len, tz = (z1 - z0) / len, nx = -tz, nz = tx, w = GRID.road / 2;
    const quad = (out: { pos: number[]; uv: number[] }, ax: number, az: number, bx: number, bz: number, y: number, v0: number, v1: number) => {
      const p = [
        [ax + nx * w, az + nz * w, 0, v0], [ax - nx * w, az - nz * w, 1, v0], [bx - nx * w, bz - nz * w, 1, v1],
        [ax + nx * w, az + nz * w, 0, v0], [bx - nx * w, bz - nz * w, 1, v1], [bx + nx * w, bz + nz * w, 0, v1],
      ];
      for (const [x, z, u, v] of p) { out.pos.push(x!, y, z!); out.uv.push(u!, v!); }
    };
    quad(this.roads, x0, z0, x1, z1, ROAD_Y, 0, len / 16);
    quad(this.crossings, x0, z0, x0 + tx * 3, z0 + tz * 3, ROAD_Y + 0.006, 0, 1);
    quad(this.crossings, x1 - tx * 3, z1 - tz * 3, x1, z1, ROAD_Y + 0.006, 0, 1);
    // street lamps down both sides, their arms out over the road
    for (let s = 10; s < len - 6; s += 30) for (const side of [-1, 1]) {
      const px = x0 + tx * s + nx * side * (w + 0.9), pz = z0 + tz * s + nz * side * (w + 0.9);
      this.lamps.push({ x: px, y: KERB, z: pz, dx: -nx * side, dz: -nz * side });
    }
  }

  // ---- blocks ----------------------------------------------------------------------------------

  private buildBlock(blk: { a: number; b: number; rect: Rect }, r: () => number): void {
    const q = blk.rect;
    const square = blk.a === GRID.square[0] && blk.b === GRID.square[1];
    if (square) { this.buildSquare(q, r); return; }
    // the pavement: the whole block, a kerb's height up
    this.solidBox(q.x0, 0, q.z0, q.x1, KERB, q.z1, this.slabs);
    // palms at the corners
    for (const [x, z] of [[q.x0 + 2, q.z0 + 2], [q.x1 - 2, q.z0 + 2], [q.x0 + 2, q.z1 - 2], [q.x1 - 2, q.z1 - 2]]) this.palms.push({ x: x!, y: KERB, z: z!, h: 6 + r() * 3 });
    const inner: Rect = { x0: q.x0 + 3.5, x1: q.x1 - 3.5, z0: q.z0 + 3.5, z1: q.z1 - 3.5 };
    if (blk.a === GRID.mosque[0] && blk.b === GRID.mosque[1]) { this.buildMosque(inner); return; }
    // lots: the whole block, halves, quarters or sixths
    const pick = r();
    const nx = pick < 0.15 ? 1 : pick < 0.5 ? 2 : pick < 0.85 ? 2 : 3;
    const nz = pick < 0.15 ? 1 : pick < 0.5 ? 1 : 2;
    const [cx, cz] = r() < 0.5 ? [nx, nz] : [nz, nx];
    const lw = (inner.x1 - inner.x0) / cx, ld = (inner.z1 - inner.z0) / cz;
    for (let i = 0; i < cx; i++) for (let j = 0; j < cz; j++) {
      const x0 = inner.x0 + i * lw + 0.7, x1 = inner.x0 + (i + 1) * lw - 0.7;
      const z0 = inner.z0 + j * ld + 0.7, z1 = inner.z0 + (j + 1) * ld - 0.7;
      this.buildLot(x0, z0, x1, z1, r);
    }
  }

  private buildLot(x0: number, z0: number, x1: number, z1: number, r: () => number): void {
    const x = (x0 + x1) / 2, z = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
    const dd = Math.hypot(x - GRID.downtown.x, z - GRID.downtown.z);
    const towerChance = dd < GRID.downtown.r ? 0.2 + 0.5 * (1 - dd / GRID.downtown.r) : 0.03;
    if (w * d > 260 && r() < towerChance) {
      // a tower: glass or stone, sometimes stepping back near the top
      const floors = 12 + Math.floor(r() * 22);
      const glass = r() < 0.6;
      const color = TOWER[Math.floor(r() * TOWER.length)]!;
      const top = this.building(x, z, w * 0.9, d * 0.9, KERB, floors, glass ? 1 : 0, color);
      if (r() < 0.5) this.building(x, z, w * 0.6, d * 0.6, top, 3 + Math.floor(r() * 7), glass ? 1 : 0, color);
      return;
    }
    // a low block of flats or offices: 2 to 6 floors, rendered in sand colours, some with screens
    const floors = 2 + Math.floor(r() * 5);
    const top = this.building(x, z, w, d, KERB, floors, r() < 0.35 ? 2 : 0, RENDER[Math.floor(r() * RENDER.length)]!);
    // on the roof: water tanks and air-conditioning units
    const tanks = 1 + Math.floor(r() * 3);
    for (let k = 0; k < tanks; k++) {
      const tx = x + (r() - 0.5) * (w - 4), tz = z + (r() - 0.5) * (d - 4);
      this.tanks.push(new THREE.Matrix4().compose(new THREE.Vector3(tx, top, tz), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)));
    }
    for (let k = 0; k < 2; k++) {
      const ux = x + (r() - 0.5) * (w - 3), uz = z + (r() - 0.5) * (d - 3);
      this.units.push(new THREE.Matrix4().compose(new THREE.Vector3(ux, top, uz), new THREE.Quaternion().setFromAxisAngle(this.up, r() * Math.PI), new THREE.Vector3(1.1, 0.8, 0.8)));
    }
  }

  /**
   * The blocks too near the shore to be whole: each quarter of them that's on dry land, back from
   * the corniche, gets its own pavement and building, so the city runs down to Gulf Road.
   */
  private seaFront(blocks: { a: number; b: number }[], r: () => number): void {
    for (const a of GRID.cols) for (const b of GRID.rows) {
      if (blocks.some(k => k.a === a && k.b === b)) continue;
      const q = this.blockRect(a, b);
      const hx = (q.x1 - q.x0) / 2, hz = (q.z1 - q.z0) / 2;
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
        const x0 = q.x0 + i * hx, z0 = q.z0 + j * hz, x1 = x0 + hx, z1 = z0 + hz;
        let dry = true;
        for (let u = 0; u <= 2 && dry; u++) for (let v = 0; v <= 2 && dry; v++) if (this.coast(x0 + (hx * u) / 2, z0 + (hz * v) / 2) < 40) dry = false;
        if (!dry) continue;
        this.solidBox(x0, 0, z0, x1, KERB, z1, this.slabs);
        this.buildLot(x0 + 2.5, z0 + 2.5, x1 - 2.5, z1 - 2.5, r);
      }
    }
  }

  /** A building: a solid box from `base` up `floors` floors (and a parapet). Returns its top. */
  private building(x: number, z: number, w: number, d: number, base: number, floors: number, style: number, color: string): number {
    const top = base + floors * FLOOR + 1.0;
    this.buildings.push({ x, z, w, d, base, top, style, color });
    this.solidBox(x - w / 2, base, z - d / 2, x + w / 2, top, z + d / 2);
    return top;
  }

  /** The square: paving, palms in planters round the edge, benches, and the flag in the middle. */
  private buildSquare(q: Rect, r: () => number): void {
    const g = new THREE.PlaneGeometry(q.x1 - q.x0, q.z1 - q.z0);
    g.rotateX(-Math.PI / 2);
    g.translate((q.x0 + q.x1) / 2, 0.02, (q.z0 + q.z1) / 2);
    const tex = pavingTexture([214, 200, 172], 32, "rgba(120,100,76,0.4)");
    const m = new THREE.Mesh(g, worldMapped(tex, 0.25));
    m.receiveShadow = true;
    this.group.add(m);
    const cx = (q.x0 + q.x1) / 2, cz = (q.z0 + q.z1) / 2;
    this.flagAt.set(cx, 0, cz - 4);
    // planters with palms along the edges, benches between
    const planter = new THREE.MeshStandardMaterial({ color: "#cdbb98", roughness: 0.9 });
    for (let t = 0; t < 4; t++) for (const side of [0, 1, 2, 3]) {
      const f = (t + 0.5) / 4;
      const x = side < 2 ? q.x0 + (q.x1 - q.x0) * f : side === 2 ? q.x0 + 2.5 : q.x1 - 2.5;
      const z = side < 2 ? (side === 0 ? q.z0 + 2.5 : q.z1 - 2.5) : q.z0 + (q.z1 - q.z0) * f;
      this.solidBox(x - 1.2, 0, z - 1.2, x + 1.2, 0.55, z + 1.2, undefined, planter);
      this.palms.push({ x, y: 0.55, z, h: 6.5 + r() * 2.5 });
    }
    const bench = new THREE.MeshStandardMaterial({ color: "#7a5a3a", roughness: 0.8 });
    for (const [x, z, rot] of [[cx - 10, cz + 9, 0], [cx + 10, cz + 9, 0], [cx - 10, cz - 13, 0], [cx + 10, cz - 13, 0]] as const) {
      void rot;
      this.solidBox(x - 1.1, 0, z - 0.3, x + 1.1, 0.45, z + 0.3, undefined, bench);
    }
    this.square = { x0: q.x0 + 5, x1: q.x1 - 5, z0: q.z0 + 5, z1: q.z1 - 5 };
  }

  /** A mosque: the prayer hall under a dome, and its minaret. */
  private buildMosque(q: Rect): void {
    const cx = (q.x0 + q.x1) / 2, cz = (q.z0 + q.z1) / 2, s = 30, hall = 10;
    const stone = new THREE.MeshStandardMaterial({ color: "#efe6d2", roughness: 0.85 });
    this.solidBox(cx - s / 2, KERB, cz - s / 2, cx + s / 2, KERB + hall, cz + s / 2, undefined, stone);
    // arched windows: dark recesses round the hall
    const dark = new THREE.MeshStandardMaterial({ color: "#3b3328", roughness: 0.7 });
    for (let k = 0; k < 6; k++) for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const along = -s / 2 + 3 + k * ((s - 6) / 5);
      const win = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.2, 16, 1, false, 0, Math.PI), dark);
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.8, 0.2), dark);
      const px = cx + (nx ? nx * (s / 2 + 0.02) : along), pz = cz + (nz ? nz * (s / 2 + 0.02) : along);
      body.position.set(px, KERB + 4.6, pz);
      win.position.set(px, KERB + 6, pz);
      win.rotation.set(Math.PI / 2, 0, nx ? Math.PI / 2 : 0);
      if (nx) body.rotation.y = Math.PI / 2;
      this.group.add(body, win);
    }
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 9.5, 2.2, 40), stone);
    drum.position.set(cx, KERB + hall + 1.1, cz);
    const domeMat = new THREE.MeshStandardMaterial({ color: "#3f8f8c", roughness: 0.35, metalness: 0.35 });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(9.2, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
    dome.position.set(cx, KERB + hall + 2.2, cz);
    dome.scale.y = 1.15;
    const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.2, 3, 8), new THREE.MeshStandardMaterial({ color: "#d4a62a", metalness: 0.9, roughness: 0.3 }));
    finial.position.set(cx, KERB + hall + 2.2 + 9.2 * 1.15 + 1.4, cz);
    // the minaret, at a corner
    const mx = cx + s / 2 + 3, mz = cz - s / 2 - 3, mh = 34;
    const minaret = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.8, mh, 20), stone);
    minaret.position.set(mx, KERB + mh / 2, mz);
    const balcony = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.1, 0.8, 20), stone);
    balcony.position.set(mx, KERB + mh - 8, mz);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(1.5, 5, 20), domeMat);
    cap.position.set(mx, KERB + mh + 2.5, mz);
    for (const o of [drum, dome, finial, minaret, balcony, cap]) { o.castShadow = o.receiveShadow = true; this.group.add(o); }
    this.addSolid(mx - 1.8, KERB, mz - 1.8, mx + 1.8, KERB + mh, mz + 1.8);
  }

  // ---- the corniche ------------------------------------------------------------------------------

  /** The shore's line `CORNICHE` m inland, traced round the city (marching squares), smoothed. */
  private traceShore(): THREE.Vector2[] {
    const s = 3, x0 = CITY.x0 - 20, z0 = CITY.z0 - 20;
    const nx = Math.ceil((CITY.x1 + 20 - x0) / s) + 1, nz = Math.ceil((CITY.z1 + 20 - z0) / s) + 1;
    const v = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) v[j * nx + i] = this.coast(x0 + i * s, z0 + j * s) - CORNICHE;
    const pts = new Map<string, THREE.Vector2>();
    const at = (key: string, a: [number, number], b: [number, number]) => {
      if (!pts.has(key)) {
        const va = v[a[1] * nx + a[0]]!, vb = v[b[1] * nx + b[0]]!, t = va / (va - vb);
        pts.set(key, new THREE.Vector2(x0 + (a[0] + (b[0] - a[0]) * t) * s, z0 + (a[1] + (b[1] - a[1]) * t) * s));
      }
      return key;
    };
    const links = new Map<string, string[]>();
    const link = (p: string, q: string) => { (links.get(p) ?? links.set(p, []).get(p)!).push(q); (links.get(q) ?? links.set(q, []).get(q)!).push(p); };
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const c = [v[j * nx + i]! > 0, v[j * nx + i + 1]! > 0, v[(j + 1) * nx + i + 1]! > 0, v[(j + 1) * nx + i]! > 0];
      const e: string[] = [];
      if (c[0] !== c[1]) e.push(at(`h${i},${j}`, [i, j], [i + 1, j]));
      if (c[1] !== c[2]) e.push(at(`v${i + 1},${j}`, [i + 1, j], [i + 1, j + 1]));
      if (c[3] !== c[2]) e.push(at(`h${i},${j + 1}`, [i, j + 1], [i + 1, j + 1]));
      if (c[0] !== c[3]) e.push(at(`v${i},${j}`, [i, j], [i, j + 1]));
      if (e.length === 2) link(e[0]!, e[1]!);
      else if (e.length === 4) { link(e[0]!, e[1]!); link(e[2]!, e[3]!); }
    }
    // the longest chain
    const seen = new Set<string>();
    let best: string[] = [];
    for (const start of links.keys()) {
      if (seen.has(start)) continue;
      // walk to one end, then collect the chain from there
      let end = start, prev = "";
      const guard = new Set<string>();
      while (!guard.has(end)) {
        guard.add(end);
        const next = (links.get(end) ?? []).find(n => n !== prev);
        if (!next || (links.get(end)!.length < 2 && prev)) break;
        prev = end; end = next;
      }
      const chain: string[] = [];
      prev = "";
      let cur: string | undefined = end;
      while (cur && !seen.has(cur)) {
        seen.add(cur); chain.push(cur);
        const nxt: string | undefined = (links.get(cur) ?? []).find(n => n !== prev && !seen.has(n));
        prev = cur; cur = nxt;
      }
      if (chain.length > best.length) best = chain;
    }
    // every 6 m, inside the city's area, then smoothed
    const raw = best.map(k => pts.get(k)!).filter(p => p.x > CITY.x0 && p.x < CITY.x1 && p.y > CITY.z0 && p.y < CITY.z1);
    const out: THREE.Vector2[] = [];
    let since = Infinity;
    for (let i = 0; i < raw.length; i++) {
      if (i > 0) since += raw[i]!.distanceTo(raw[i - 1]!);
      if (since >= 6) { out.push(raw[i]!.clone()); since = 0; }
    }
    for (let pass = 0; pass < 4; pass++) for (let i = 1; i < out.length - 1; i++) out[i] = out[i - 1]!.clone().multiplyScalar(0.25).add(out[i]!.clone().multiplyScalar(0.5)).add(out[i + 1]!.clone().multiplyScalar(0.25));
    return out;
  }

  /** Gulf Road round the shore, the promenade between it and the sea, palms, lamps, the Kuwait Towers. */
  private corniche(r: () => number): { line: THREE.Vector2[]; sea: number } {
    const line = this.traceShore();
    if (line.length < 4) return { line, sea: 1 };
    const n = line.length;
    const tangent = (i: number) => line[Math.min(n - 1, i + 1)]!.clone().sub(line[Math.max(0, i - 1)]!).normalize();
    const normal = (i: number) => { const t = tangent(i); return new THREE.Vector2(-t.y, t.x); };
    // which side is the sea
    let vote = 0;
    for (let i = 0; i < n; i += 5) { const p = line[i]!, q = normal(i); vote += this.coast(p.x + q.x * 6, p.y + q.y * 6) < this.coast(p.x, p.y) ? 1 : -1; }
    const sea = vote >= 0 ? 1 : -1;
    const road = { pos: [] as number[], uv: [] as number[] };
    const prom = { pos: [] as number[], uv: [] as number[] };
    const strip = (out: { pos: number[]; uv: number[] }, a: number, b: number, lift: number) => {
      let along = 0;
      for (let i = 0; i < n - 1; i++) {
        const p0 = line[i]!, p1 = line[i + 1]!, n0 = normal(i).multiplyScalar(sea), n1 = normal(i + 1).multiplyScalar(sea);
        const seg = p0.distanceTo(p1);
        const v0 = along / 16, v1 = (along + seg) / 16;
        along += seg;
        const corner = (p: THREE.Vector2, q: THREE.Vector2, off: number, u: number, v: number) => {
          const x = p.x + q.x * off, z = p.y + q.y * off;
          out.pos.push(x, Math.max(this.ground0(x, z), -0.6) + lift, z);
          out.uv.push(u, v);
        };
        corner(p0, n0, a, 0, v0); corner(p0, n0, b, 1, v0); corner(p1, n1, b, 1, v1);
        corner(p0, n0, a, 0, v0); corner(p1, n1, b, 1, v1); corner(p1, n1, a, 0, v1);
      }
    };
    strip(road, -8, 8, 0.045);
    strip(prom, 8, 22, 0.05);
    this.addStrip(road, new THREE.MeshStandardMaterial({ map: roadTexture(), roughness: 0.92 }));
    this.addStrip(prom, worldMapped(pavingTexture([206, 176, 140], 64, "rgba(110,80,60,0.4)"), 0.5));
    // palms along the promenade, lamps along the inland side of the road
    for (let i = 0; i < n; i += 2) {
      const p = line[i]!, q = normal(i).multiplyScalar(sea);
      if (i % 2 === 0) {
        const x = p.x + q.x * 15, z = p.y + q.y * 15;
        this.palms.push({ x, y: Math.max(this.ground0(x, z), -0.6) + 0.05, z, h: 7 + r() * 3 });
      }
      if (i % 4 === 0) {
        const x = p.x - q.x * 8.8, z = p.y - q.y * 8.8;
        this.lamps.push({ x, y: this.ground0(x, z), z, dx: q.x, dz: q.y });
      }
    }
    // the Kuwait Towers on the northernmost point of the shore, out on the promenade
    let tip = 0;
    for (let i = 0; i < n; i++) if (line[i]!.y < line[tip]!.y) tip = i;
    const q = normal(tip).multiplyScalar(sea);
    this.kuwaitTowers(line[tip]!.x + q.x * 16, line[tip]!.y + q.y * 16, Math.atan2(tangent(tip).x, tangent(tip).y));
    return { line, sea };
  }

  private addStrip(s: { pos: number[]; uv: number[] }, mat: THREE.Material): void {
    const m = new THREE.Mesh(upward(s), mat);
    m.receiveShadow = true;
    this.group.add(m);
  }

  /** Three needles, two of them carrying spheres covered in blue and green discs. */
  private kuwaitTowers(x: number, z: number, yaw: number): void {
    const white = new THREE.MeshStandardMaterial({ color: "#eef0f2", roughness: 0.5, metalness: 0.1 });
    const seq = new THREE.MeshStandardMaterial({ map: sequinTexture(), roughness: 0.35, metalness: 0.45 });
    const y0 = Math.max(this.ground0(x, z), -0.5);
    const along = new THREE.Vector2(Math.sin(yaw), Math.cos(yaw));
    const tower = (ox: number, h: number, rb: number, rt: number, spheres: [number, number][]) => {
      const tx = x + along.x * ox, tz = z + along.y * ox;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 24), white);
      shaft.position.set(tx, y0 + h / 2, tz);
      this.group.add(shaft);
      for (const [at, rad] of spheres) {
        const s = new THREE.Mesh(new THREE.SphereGeometry(rad, 40, 28), seq);
        s.position.set(tx, y0 + at, tz);
        s.castShadow = true;
        this.group.add(s);
      }
      shaft.castShadow = true;
      this.addSolid(tx - rb, y0, tz - rb, tx + rb, y0 + h, tz + rb);
    };
    tower(0, 130, 3.4, 0.5, [[70, 13], [100, 7.5]]);
    tower(17, 100, 2.8, 0.45, [[56, 10.5]]);
    tower(-12, 62, 1.6, 0.25, []);
  }

  // ---- solids ------------------------------------------------------------------------------------

  /** A solid box: drawn (into `into`, or as its own mesh in `mat`, or not at all) and in the physics. */
  private solidBox(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, into?: THREE.BufferGeometry[], mat?: THREE.Material): void {
    if (into || mat) {
      const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
      g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      if (into) into.push(g.toNonIndexed());
      else {
        const m = new THREE.Mesh(g, mat);
        m.castShadow = m.receiveShadow = true;
        this.group.add(m);
      }
    }
    this.addSolid(x0, y0, z0, x1, y1, z1);
  }

  private addSolid(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): void {
    const size: V3 = { x: x1 - x0, y: y1 - y0, z: z1 - z0 };
    this.world.addBox(size, { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 }, { friction: 0.8 });
    const k = this.boxes.length;
    this.boxes.push({ min: new THREE.Vector3(x0, y0, z0), max: new THREE.Vector3(x1, y1, z1) });
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
      const key = `${i},${j}`;
      (this.cells.get(key) ?? this.cells.set(key, []).get(key)!).push(k);
    }
  }

  /** the solids whose cells touch the box (x0, z0) … (x1, z1) */
  private near(x0: number, z0: number, x1: number, z1: number): Set<number> {
    const out = new Set<number>();
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
      for (const k of this.cells.get(`${i},${j}`) ?? []) out.add(k);
    }
    return out;
  }

  // ---- drawing -----------------------------------------------------------------------------------

  private draw(): void {
    const add = (m: THREE.Mesh, cast = true) => { m.castShadow = cast; m.receiveShadow = true; this.group.add(m); return m; };
    // roads, junctions, crossings, pavements
    add(new THREE.Mesh(upward(this.roads), new THREE.MeshStandardMaterial({ map: roadTexture(), roughness: 0.92 })), false);
    if (this.junctions.length) add(new THREE.Mesh(mergeAll(this.junctions), worldMapped(asphaltTexture(), 1 / 8, { roughness: 0.92 })), false);
    add(new THREE.Mesh(upward(this.crossings), new THREE.MeshStandardMaterial({ map: crossingTexture(), transparent: true, depthWrite: false, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 })), false);
    if (this.slabs.length) add(new THREE.Mesh(mergeAll(this.slabs), worldMapped(pavingTexture([196, 190, 178], 64), 0.5)));

    // the buildings: one instanced box, the facade from the shader
    const n = this.buildings.length;
    const geo = unitBox();
    const style = new Float32Array(n), top = new Float32Array(n), base = new Float32Array(n);
    const inst = new THREE.InstancedMesh(geo, facadeMaterial(), n);
    const m4 = new THREE.Matrix4(), c = new THREE.Color();
    this.buildings.forEach((b, i) => {
      m4.compose(new THREE.Vector3(b.x, b.base, b.z), new THREE.Quaternion(), new THREE.Vector3(b.w, b.top - b.base, b.d));
      inst.setMatrixAt(i, m4);
      inst.setColorAt(i, c.set(b.color));
      style[i] = b.style; top[i] = b.top; base[i] = b.base;
    });
    geo.setAttribute("aStyle", new THREE.InstancedBufferAttribute(style, 1));
    geo.setAttribute("aTop", new THREE.InstancedBufferAttribute(top, 1));
    geo.setAttribute("aBase", new THREE.InstancedBufferAttribute(base, 1));
    inst.computeBoundingSphere();
    add(inst);

    // rooftop water tanks and air-conditioning units
    const tankGeo = new THREE.CylinderGeometry(0.65, 0.65, 1.3, 14);
    tankGeo.translate(0, 0.65, 0);
    const tanks = new THREE.InstancedMesh(tankGeo, new THREE.MeshStandardMaterial({ color: "#f1f0ea", roughness: 0.6 }), this.tanks.length);
    this.tanks.forEach((m, i) => tanks.setMatrixAt(i, m));
    add(tanks);
    const units = new THREE.InstancedMesh(unitBox(), new THREE.MeshStandardMaterial({ color: "#9aa0a4", roughness: 0.6, metalness: 0.3 }), this.units.length);
    this.units.forEach((m, i) => units.setMatrixAt(i, m));
    add(units);

    // palms: trunks and crowns
    const trunkGeo = new THREE.CylinderGeometry(0.17, 0.27, 1, 8);
    trunkGeo.translate(0, 0.5, 0);
    const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: "#8b6b47", roughness: 0.95 }), this.palms.length);
    const crowns = new THREE.InstancedMesh(palmCrown(), new THREE.MeshStandardMaterial({ color: "#4f7a32", roughness: 0.8, side: THREE.DoubleSide }), this.palms.length);
    const r = rng(7);
    this.palms.forEach((p, i) => {
      trunks.setMatrixAt(i, m4.compose(new THREE.Vector3(p.x, p.y, p.z), new THREE.Quaternion(), new THREE.Vector3(1, p.h, 1)));
      crowns.setMatrixAt(i, m4.compose(new THREE.Vector3(p.x, p.y + p.h, p.z), new THREE.Quaternion().setFromAxisAngle(this.up, r() * Math.PI * 2), new THREE.Vector3(1, 1, 1).multiplyScalar(0.85 + r() * 0.3)));
      crowns.setColorAt(i, c.setHSL(0.26 + r() * 0.04, 0.42, 0.26 + r() * 0.08));
    });
    add(trunks); add(crowns);

    // street lamps, their arms pointing out over the road
    const lamps = new THREE.InstancedMesh(lampGeometry(), new THREE.MeshStandardMaterial({ color: "#c8ccd0", roughness: 0.4, metalness: 0.6 }), this.lamps.length);
    this.lamps.forEach((l, i) => lamps.setMatrixAt(i, m4.compose(new THREE.Vector3(l.x, l.y, l.z), new THREE.Quaternion().setFromAxisAngle(this.up, Math.atan2(-l.dz, l.dx)), new THREE.Vector3(1, 1, 1))));
    add(lamps);
  }

  // ---- places ------------------------------------------------------------------------------------

  private placeSpots(blocks: { a: number; b: number; rect: Rect }[], shore: { line: THREE.Vector2[]; sea: number }): void {
    const S = (name: string, x: number, y: number, z: number, heading: number) => this.spots.push({ name, key: String(this.spots.length + 1), at: new THREE.Vector3(x, y, z), heading });
    const sq = this.square;
    // the square: from its south side, looking north at the flag
    S("Safat Square", (sq.x0 + sq.x1) / 2, 0, sq.z1 - 2, Math.PI);
    const line = shore.line;
    if (line.length > 8) {
      const i = Math.floor(line.length * 0.3), p = line[i]!, t = line[i + 1]!.clone().sub(p).normalize();
      const q = new THREE.Vector2(-t.y, t.x).multiplyScalar(shore.sea);
      S("Gulf Road", p.x + q.x * 12, Math.max(0, this.ground0(p.x + q.x * 12, p.y + q.y * 12)) + 0.05, p.y + q.y * 12, Math.atan2(t.x, t.y));
      let tip = 0;
      for (let k = 0; k < line.length; k++) if (line[k]!.y < line[tip]!.y) tip = k;
      const tp = line[tip]!;
      S("Kuwait Towers", tp.x, 0.05, tp.y + 30, Math.PI);
    }
    const node = (a: number, b: number) => new THREE.Vector3(this.roadX(a), ROAD_Y, this.roadZ(b));
    const down = node(Math.round((GRID.downtown.x - GRID.x0) / GRID.pitch), Math.round((GRID.downtown.z - GRID.z0) / GRID.pitch));
    S("Downtown", down.x, ROAD_Y, down.z, Math.PI);
    const mosque = blocks.find(b => b.a === GRID.mosque[0] && b.b === GRID.mosque[1]);
    if (mosque) S("Mosque", (mosque.rect.x0 + mosque.rect.x1) / 2, ROAD_Y, mosque.rect.z1 + GRID.road / 2, Math.PI);
    // a rooftop (two or three floors up), to jump down from
    const roof = this.buildings
      .filter(b => b.base === KERB && b.top - b.base < 12 && b.style !== 1)
      .sort((a, b) => Math.hypot(a.x - sq.x0, a.z - sq.z0) - Math.hypot(b.x - sq.x0, b.z - sq.z0))[0];
    if (roof) S(`Rooftop (${Math.round(roof.top)} m)`, roof.x, roof.top, roof.z, 0);
  }

  // ---- what the player and the crowd sense -------------------------------------------------------

  /** Keep the camera's solids to those near `focus` (call each frame; it only redoes them now and then). */
  update(focus?: THREE.Vector3): void {
    if (!focus || focus.distanceToSquared(this.lastFocus) < 16) return;
    this.lastFocus.copy(focus);
    const ks = this.near(focus.x - NEAR, focus.z - NEAR, focus.x + NEAR, focus.z + NEAR);
    this.solids.length = 0;
    let i = 0;
    for (const k of ks) {
      const b = this.boxes[k]!;
      const m = this.proxies[i] ?? (this.proxies[i] = new THREE.Mesh(this.proxyGeo, this.proxyMat));
      m.position.addVectors(b.min, b.max).multiplyScalar(0.5);
      m.scale.subVectors(b.max, b.min);
      m.updateMatrixWorld(true);
      this.solids.push(m);
      i++;
    }
  }

  /** There are no loose props in the city yet (punches land on people only). */
  punch(_fist: THREE.Vector3, _j: THREE.Vector3): string | null { return null; }
  resetProps(): void {}

  /** The first solid (or the ground) along a ray: for finding ledges to climb. */
  readonly sense: RayProbe = (from, dir, far) => {
    const to = from.clone().addScaledVector(dir, far);
    let best: RayHit | null = null;
    for (const k of this.near(Math.min(from.x, to.x), Math.min(from.z, to.z), Math.max(from.x, to.x), Math.max(from.z, to.z))) {
      const b = this.boxes[k]!;
      let t0 = 0, t1 = far, axis = -1, sign = 1;
      let ok = true;
      for (let a = 0; a < 3 && ok; a++) {
        const o = from.getComponent(a), d = dir.getComponent(a), lo = b.min.getComponent(a), hi = b.max.getComponent(a);
        if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) ok = false; continue; }
        let ta = (lo - o) / d, tb = (hi - o) / d, s = -1;
        if (ta > tb) { [ta, tb] = [tb, ta]; s = 1; }
        if (ta > t0) { t0 = ta; axis = a; sign = s; }
        t1 = Math.min(t1, tb);
        if (t0 > t1) ok = false;
      }
      if (!ok || axis < 0 || (best && t0 >= best.distance)) continue;
      const normal = new THREE.Vector3();
      normal.setComponent(axis, sign);
      best = { point: from.clone().addScaledVector(dir, t0), normal, distance: t0 };
    }
    // the ground
    const gy = this.ground0(from.x, from.z);
    if (dir.y < -1e-6 && from.y >= gy) {
      const t = (gy - from.y) / dir.y;
      if (t <= far && (!best || t < best.distance)) best = { point: from.clone().addScaledVector(dir, t), normal: this.up.clone(), distance: t };
    }
    return best;
  };

  /** The floor under a point, for the feet: the highest solid's top below `fromY`, or the ground. */
  readonly ground: GroundProbe = (x, z, fromY, down) => {
    let y = -Infinity;
    for (const k of this.near(x, z, x, z)) {
      const b = this.boxes[k]!;
      if (x < b.min.x || x > b.max.x || z < b.min.z || z > b.max.z) continue;
      const top = b.max.y;
      if (top <= fromY + 1e-3 && top >= fromY - down && top > y) y = top;
    }
    const gy = this.ground0(x, z);
    if (y > -Infinity && y >= gy) return { y, normal: this.up.clone() };
    if (fromY >= gy && fromY - down <= gy) {
      if (!this.map) return { y: gy, normal: this.up.clone() };
      const e = 1.5, n = new THREE.Vector3(this.ground0(x - e, z) - this.ground0(x + e, z), 2 * e, this.ground0(x, z - e) - this.ground0(x, z + e)).normalize();
      return { y: gy, normal: n };
    }
    return null;
  };
}
