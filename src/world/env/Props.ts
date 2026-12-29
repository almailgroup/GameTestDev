import * as THREE from "three";
import { SIGHT } from "../../engine/core/sight";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { lit } from "./shared";
import { sendFirst } from "../traffic/upload";
import { MADE, made, madeMaterial } from "./propModels";
import { PROP_KINDS, PROP_NEAR, PROP_SPOTS, type PropKind, type PropSpot } from "./propSpots";

/**
 * The small things close by, as real models: desert scrub, dry grass and rocks, camels, the camps'
 * Bedouin tents, chairs, generators and gas cylinders, tyres, rooftop water tanks, satellite dishes
 * and AC condensers, dumpsters, jersey barriers and traffic cones (from Sketchfab, CC BY 4.0: see
 * public/assets/props/CREDITS.md), and the street's furniture (made in code: propModels.ts), drawn over the props the world's builders wrote down
 * (`propSpots`, `Kit.prop`).
 *
 * Every prop is drawn in plain shapes by the builder that placed it, and that's what's seen from
 * afar. Within its kind's range of the eye this layer draws the model instead (the plain one is
 * hidden there, in its shader), in two levels of detail. Each model is one instanced mesh per
 * level, filled each frame with just the props in range and in view, found by a grid. Until the
 * models have loaded (or if any kind's can't be), the plain shapes are drawn everywhere, as before.
 */

/** the models, and the kind each stands in for (`weight`: how often, among its kind's) */
export const MODELS: { file: string; kind: PropKind; weight?: number; made?: boolean }[] = [
  { file: "scrub-dry", kind: "shrub" },
  { file: "grass-dry", kind: "grass" },
  { file: "rock-tan", kind: "rock", weight: 2 },
  { file: "rock-red", kind: "rock" },
  { file: "rock-pale", kind: "rock", weight: 1.5 },
  { file: "camel", kind: "camel", weight: 1.4 },
  { file: "camel-dark", kind: "camel" },
  { file: "bedouin-tent", kind: "tent" },
  { file: "generator", kind: "generator" },
  { file: "gas-cylinder", kind: "gas" },
  { file: "tyres", kind: "tyres" },
  { file: "plastic-chair", kind: "chair" },
  { file: "jersey", kind: "jersey" },
  { file: "ac-unit", kind: "ac" },
  { file: "water-tank", kind: "tank" },
  { file: "dish", kind: "dish" },
  { file: "dumpster", kind: "dumpster" },
  { file: "traffic-cone", kind: "cone" },
  // (made in code, no file)
  ...(Object.keys(MADE) as PropKind[]).map(kind => ({ file: kind, kind, made: true })),
];

const CELL = 64;
/** the full model within this share of its kind's range, the lighter one beyond */
const NEAR_SHARE = 0.4;

interface Level { geo: THREE.BufferGeometry; mat: THREE.Material }
interface Model { levels: Level[]; size: THREE.Vector3; tris: [number, number] }

/** one prop in the grid: its model, how it's placed, its tint */
interface Placed {
  spot: PropSpot;
  model: number;
  matrix: Float32Array;
  /** the middle and size of it, for the view test */
  cy: number;
  radius: number;
  /** its range, squared (before the share) */
  range2: number;
  /** its colour (its shade, and its paint if it has some) */
  tint: [number, number, number];
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
const _frustum = new THREE.Frustum(), _pv = new THREE.Matrix4(), _sphere = new THREE.Sphere(), _c = new THREE.Color(), _eye = new THREE.Vector3();

/** a repeatable 0 … 1 from a seed and a salt */
const hash = (seed: number, salt: number): number => {
  let t = (seed + Math.imul(salt, 0x9e3779b1)) >>> 0;
  t = Math.imul(t ^ (t >>> 16), 0x85ebca6b); t = Math.imul(t ^ (t >>> 13), 0xc2b2ae35);
  return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
};

/** A model's mesh with where it sits in its file baked in (the files store small integers, scaled by their node), in metres. */
function placed(mesh: THREE.Mesh): THREE.BufferGeometry {
  mesh.updateWorldMatrix(true, false);
  const g = mesh.geometry, pos = g.getAttribute("position"), out = new Float32Array(pos.count * 3), v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).toArray(out, i * 3);
  g.setAttribute("position", new THREE.BufferAttribute(out, 3));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

/**
 * The scale that fits a model of `size` to a spot's size: per axis, the size asked over the
 * model's; an axis asked 0 takes the mean of the others asked (all 0: 1).
 */
export function fitScale(size: { x: number; y: number; z: number }, w: number, h: number, d: number, out = new THREE.Vector3()): THREE.Vector3 {
  const got = [w > 0 ? w / size.x : 0, h > 0 ? h / size.y : 0, d > 0 ? d / size.z : 0];
  const asked = got.filter(k => k > 0), mean = asked.length ? asked.reduce((a, b) => a + b, 0) / asked.length : 1;
  return out.set(got[0] || mean, got[1] || mean, got[2] || mean);
}

export class Props {
  readonly group = new THREE.Group();
  /** what was drawn last frame: props in full, props lighter, triangles */
  readonly stats = { near: 0, mid: 0, triangles: 0, placed: 0 };
  /** false: draw only the plain shapes (for comparing) */
  enabled = true;
  /** whether the models have loaded (one of every kind, at least) */
  ready = false;
  private readonly models: (Model | null)[] = MODELS.map(() => null);
  /** per kind: its models (indices into MODELS) and their weights */
  private readonly byKind = new Map<PropKind, { list: number[]; total: number }>();
  private readonly meshes: (THREE.InstancedMesh | null)[][] = MODELS.map(() => [null, null]);
  private readonly counts: number[][] = MODELS.map(() => [0, 0]);
  private readonly grid = new Map<string, Placed[]>();
  private indexed = 0;
  /** the list's version less its length when last taken in: the same for as long as it's only added to */
  private base = 0;
  private readonly seen = new Map<THREE.Object3D, boolean>();
  private readonly far = Math.max(...Object.values(PROP_KINDS).map(k => k.range));

  /**
   * `share`: of each kind's range, how far the models are drawn (less on a phone); `shadows`:
   * whether the near ones that should cast shadows do.
   */
  constructor(scene: THREE.Scene, readonly share = 1, readonly shadows = true, base = `${import.meta.env.BASE_URL}assets/props/`) {
    this.group.name = "props";
    scene.add(this.group);
    void this.load(base);
  }

  private async load(base: string): Promise<void> {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const got = await Promise.allSettled(MODELS.map(m => m.made ? null : loader.loadAsync(`${base}${m.file}.glb`)));
    const madeOf = madeMaterial();
    got.forEach((g, i) => {
      if (g.status !== "fulfilled") { console.warn(`prop model ${MODELS[i]!.file}: not loaded`, g.reason); return; }
      const levels: Level[] = [];
      if (!g.value) for (const fine of [true, false]) levels.push({ geo: made(MODELS[i]!.kind, fine), mat: madeOf });
      else for (const name of ["lod0", "lod1"]) {
        const o = g.value.scene.getObjectByName(name);
        let mesh: THREE.Mesh | null = null;
        o?.traverse(c => { if (!mesh && (c as THREE.Mesh).isMesh) mesh = c as THREE.Mesh; });
        if (mesh) levels.push({ geo: placed(mesh), mat: (mesh as THREE.Mesh).material as THREE.Material });
      }
      if (!levels.length) return;
      if (levels.length === 1) levels.push(levels[0]!);
      for (const l of levels) {
        const mat = l.mat as THREE.MeshStandardMaterial;
        // (bushes and grass are cut out of their pictures: alpha to coverage gives them soft edges)
        if (mat.alphaTest > 0) { mat.alphaToCoverage = true; mat.side = THREE.DoubleSide; }
        lit(mat);
      }
      const size = levels[0]!.geo.boundingBox!.getSize(new THREE.Vector3());
      const tris = levels.map(l => (l.geo.index?.count ?? l.geo.getAttribute("position").count) / 3) as [number, number];
      this.models[i] = { levels, size, tris };
      const k = MODELS[i]!.kind;
      const e = this.byKind.get(k) ?? { list: [], total: 0 };
      e.list.push(i);
      e.total += MODELS[i]!.weight ?? 1;
      this.byKind.set(k, e);
    });
    // (the plain shapes are hidden near the eye kind by kind's range, whatever kind: so only with a model for every kind)
    const missing = (Object.keys(PROP_KINDS) as PropKind[]).filter(k => !this.byKind.has(k));
    this.ready = !missing.length;
    if (!this.ready) console.warn(`no prop models for ${missing.join(", ")}: the plain shapes stay`);
  }

  /** the model and placing of a prop */
  private plant(s: PropSpot): Placed | null {
    const e = this.byKind.get(s.kind);
    if (!e) return null;
    let pick = hash(s.seed, 1) * e.total, model = e.list[0]!;
    for (const i of e.list) { pick -= MODELS[i]!.weight ?? 1; if (pick < 0) { model = i; break; } }
    const m = this.models[model]!;
    fitScale(m.size, s.w, s.h, s.d, _s);
    _m.compose(_p.set(s.x, s.y, s.z), _q.setFromAxisAngle(_up, s.yaw), _s);
    const matrix = new Float32Array(16);
    _m.toArray(matrix);
    const hy = m.size.y * _s.y, r = Math.hypot(m.size.x * _s.x, hy, m.size.z * _s.z) / 2;
    const range = PROP_KINDS[s.kind].range;
    const shade = 0.9 + hash(s.seed, 3) * 0.14;
    if (s.paint) _c.set(s.paint).multiplyScalar(shade); else _c.setScalar(shade);
    return { spot: s, model, matrix, cy: s.y + hy / 2, radius: r, range2: range * range, tint: [_c.r, _c.g, _c.b] };
  }

  /** take in the props placed since last time */
  private index(): void {
    const list = PROP_SPOTS.list;
    // (some taken out, or moved, since: all of them again. The length alone can't say so: as many may have been put in the same frame)
    const base = PROP_SPOTS.version - list.length;
    if (this.indexed > list.length || base !== this.base) { this.grid.clear(); this.indexed = 0; this.base = base; }
    for (; this.indexed < list.length; this.indexed++) {
      const p = this.plant(list[this.indexed]!);
      if (!p) continue;
      const key = `${Math.floor(p.spot.x / CELL)},${Math.floor(p.spot.z / CELL)}`;
      let cell = this.grid.get(key);
      if (!cell) this.grid.set(key, cell = []);
      cell.push(p);
    }
    this.stats.placed = list.length;
  }

  /** whether a prop's builder is drawn (its group and everything it's in) */
  private shown(o: THREE.Object3D | null): boolean {
    if (!o) return true;
    let v = this.seen.get(o);
    if (v === undefined) {
      v = true;
      for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) { v = false; break; }
      this.seen.set(o, v);
    }
    return v;
  }

  private mesh(model: number, lod: number, need: number): THREE.InstancedMesh {
    const m = this.meshes[model]![lod]!;
    if (m && m.instanceMatrix.count >= need) return m;
    const level = this.models[model]!.levels[lod]!;
    const size = Math.max(16, 2 ** Math.ceil(Math.log2(need * 1.5)));
    const next = new THREE.InstancedMesh(level.geo, level.mat, size);
    next.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    next.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(size * 3), 3).setUsage(THREE.DynamicDrawUsage);
    next.name = `prop ${MODELS[model]!.file} lod${lod}`;
    // (it's always round the eye; the props in it were each tested against the view)
    next.frustumCulled = false;
    next.castShadow = this.shadows && lod === 0 && PROP_KINDS[MODELS[model]!.kind].shadow;
    next.receiveShadow = true;
    if (m) {
      next.instanceMatrix.array.set(m.instanceMatrix.array.subarray(0, Math.min(m.instanceMatrix.array.length, next.instanceMatrix.array.length)));
      next.instanceColor.array.set(m.instanceColor!.array.subarray(0, Math.min(m.instanceColor!.array.length, next.instanceColor.array.length)));
      this.group.remove(m);
      m.dispose();
    }
    this.group.add(next);
    this.meshes[model]![lod] = next;
    return next;
  }

  /** Draw the props round the camera (each frame, after the camera has moved). */
  update(camera: THREE.Camera): void {
    const on = this.enabled && this.ready && this.share > 0;
    this.group.visible = on;
    if (!on) { PROP_NEAR.value.w = 0; return; }
    if (this.indexed !== PROP_SPOTS.list.length || PROP_SPOTS.version - this.indexed !== this.base) this.index();
    camera.getWorldPosition(_eye);
    PROP_NEAR.value.set(_eye.x, _eye.y, _eye.z, this.share);
    _pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_pv);
    this.seen.clear();
    for (const c of this.counts) c[0] = c[1] = 0;
    const k2 = this.share * this.share, n2 = NEAR_SHARE * NEAR_SHARE, F = this.far * this.share;
    const c0 = Math.floor((_eye.x - F) / CELL), c1 = Math.floor((_eye.x + F) / CELL), r0 = Math.floor((_eye.z - F) / CELL), r1 = Math.floor((_eye.z + F) / CELL);
    let near = 0, mid = 0, tris = 0;
    for (let cx = c0; cx <= c1; cx++) for (let cz = r0; cz <= r1; cz++) {
      const cell = this.grid.get(`${cx},${cz}`);
      if (!cell) continue;
      // (a cell wholly beyond the farthest range: nothing in it is drawn)
      const ex = Math.max(cx * CELL - _eye.x, 0, _eye.x - (cx + 1) * CELL), ez = Math.max(cz * CELL - _eye.z, 0, _eye.z - (cz + 1) * CELL);
      if (ex * ex + ez * ez > F * F) continue;
      for (const p of cell) {
        const s = p.spot, dx = s.x - _eye.x, dy = s.y - _eye.y, dz = s.z - _eye.z, d2 = dx * dx + dy * dy + dz * dz, r2 = p.range2 * k2;
        // (the same test as the plain shapes' shader: a prop is one or the other, never both)
        if (d2 >= r2 || !this.shown(s.owner)) continue;
        _sphere.center.set(s.x, p.cy, s.z);
        _sphere.radius = p.radius;
        if (!_frustum.intersectsSphere(_sphere) || SIGHT.far(_sphere)) continue;
        const lod = d2 < r2 * n2 ? 0 : 1, n = this.counts[p.model]![lod]!;
        const m = this.mesh(p.model, lod, n + 1);
        m.instanceMatrix.array.set(p.matrix, n * 16);
        m.instanceColor!.array.set(p.tint, n * 3);
        this.counts[p.model]![lod] = n + 1;
        if (lod === 0) near++; else mid++;
        tris += this.models[p.model]!.tris[lod];
      }
    }
    for (let i = 0; i < MODELS.length; i++) for (let lod = 0; lod < 2; lod++) {
      const m = this.meshes[i]![lod];
      if (!m) continue;
      const n = this.counts[i]![lod]!;
      m.count = n;
      m.visible = n > 0;
      if (!n) continue;
      sendFirst(m.instanceMatrix, n);
      sendFirst(m.instanceColor!, n);
    }
    this.stats.near = near;
    this.stats.mid = mid;
    this.stats.triangles = tris;
  }
}
