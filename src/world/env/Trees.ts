import * as THREE from "three";
import { SIGHT } from "../../engine/core/sight";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { inBreeze } from "./breeze";
import { lit } from "./shared";
import { shrub } from "./shrub";
import { sendFirst } from "../traffic/upload";
import { TREE_NEAR, TREE_SPOTS, type TreeKind, type TreeSpot } from "./treeSpots";

/**
 * The trees close by, as real tree models: date palms, Washingtonia fan palms, athel tamarisks and
 * garden trees (PlantCatalog's, CC BY 4.0: see public/assets/trees/CREDITS.md), drawn over the
 * trees the world's builders planted (`treeSpots`).
 *
 * Every tree is drawn in plain shapes by the builder that planted it, and that's what's seen from
 * afar. Within `far` metres of the eye this layer draws the model instead (the plain one is hidden
 * there, in its own shader), in two levels of detail: the full model within `near` metres (casting
 * shadows), a lighter one beyond. Each model is one instanced mesh per level, filled each frame with
 * just the trees in range and in view, found by a grid, so the cost stays the same however many
 * tens of thousands of trees the map has. Until the models have loaded (or if they can't be), the
 * plain trees are drawn everywhere, as before.
 */

interface Model {
  file: string;
  /** its height (m) */
  top: number;
  /** palms: the height of its trunk, to the crown */
  crown?: number;
  /** another's shape and pictures (that file's, not loaded again), its leaves turned to blossom */
  bloomOf?: string;
  /** made in code, not loaded (shrub.ts) */
  made?: boolean;
}

const MODELS: Model[] = [
  { file: "date-palm-infant", top: 1.32, crown: 0.4 },
  { file: "date-palm-juvenile", top: 2.96, crown: 1.1 },
  { file: "date-palm-adult", top: 8.43, crown: 5.2 },
  { file: "date-palm-old", top: 17.98, crown: 14.5 },
  { file: "date-palm-dead", top: 5.73, crown: 5.5 },
  { file: "fan-palm-juvenile", top: 7.94, crown: 5.6 },
  { file: "fan-palm-adult", top: 10.48, crown: 7.7 },
  { file: "fan-palm-old", top: 14.7, crown: 12 },
  { file: "tamarisk-infant", top: 1.31 },
  { file: "tamarisk-adult", top: 2.97 },
  { file: "tamarisk-old", top: 4.16 },
  { file: "frangipani", top: 2.98 },
  { file: "bauhinia", top: 5.07 },
  { file: "bottlebrush", top: 0.93 },
  { file: "fig", top: 3.48 },
  { file: "bauhinia-bloom", top: 5.07, bloomOf: "bauhinia" },
  { file: "shrub", top: 1, made: true },
];
const M = Object.fromEntries(MODELS.map((m, i) => [m.file, i])) as Record<string, number>;

/** which models a kind of tree may be (palms: by height; the rest: by seed, then height) */
const KINDS: Record<TreeKind, string[]> = {
  date: ["date-palm-juvenile", "date-palm-adult", "date-palm-old"],
  fan: ["fan-palm-juvenile", "fan-palm-adult", "fan-palm-old"],
  dead: ["date-palm-dead"],
  tamarisk: ["tamarisk-adult", "tamarisk-old"],
  garden: ["frangipani", "bauhinia", "fig", "frangipani", "fig"],
  shade: ["tamarisk-old", "tamarisk-old", "fig", "bauhinia"],
  orchid: ["bauhinia-bloom"],
  bush: ["shrub"],
};

const CELL = 64;

/** one tree in the grid: its model, how it's placed, its tint */
interface Planted {
  spot: TreeSpot;
  model: number;
  matrix: Float32Array;
  /** the middle and size of its crown, for the view test */
  cy: number;
  radius: number;
  tint: number;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
const _frustum = new THREE.Frustum(), _pv = new THREE.Matrix4(), _sphere = new THREE.Sphere(), _eye = new THREE.Vector3();

/** a repeatable 0 … 1 from a seed and a salt */
const hash = (seed: number, salt: number): number => {
  let t = (seed + Math.imul(salt, 0x9e3779b1)) >>> 0;
  t = Math.imul(t ^ (t >>> 16), 0x85ebca6b); t = Math.imul(t ^ (t >>> 13), 0xc2b2ae35);
  return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
};

/**
 * A model's mesh with where it sits in its file baked in (the files' corners are stored as small
 * integers, scaled back to metres by their node), in metres.
 */
function placed(mesh: THREE.Mesh): THREE.BufferGeometry {
  mesh.updateWorldMatrix(true, false);
  const g = mesh.geometry, pos = g.getAttribute("position"), out = new Float32Array(pos.count * 3), v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).toArray(out, i * 3);
  g.setAttribute("position", new THREE.BufferAttribute(out, 3));
  g.computeBoundingSphere();
  return g;
}

/** a tree's material with violet blossom for its leaves (its four sorts of leaf four shades of it), the pictures shared */
function blossom(from: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const m = from.clone();
  // (the copy's not yet part of the world's light, whatever the first one's notes say)
  m.userData = {};
  m.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace("#include <map_fragment>", `#include <map_fragment>
      { vec3 c = diffuseColor.rgb;
        float leaf = smoothstep(0.01, 0.05, c.g - max(c.r, c.b));
        diffuseColor.rgb = mix(c, vec3(0.33, 0.17, 0.62) * (0.75 + 1.5 * c.g), leaf); }`);
  };
  m.customProgramCacheKey = () => "blossom";
  return inBreeze(lit(m));
}

export class Trees {
  readonly group = new THREE.Group();
  /** what was drawn last frame: trees in full, trees lighter, triangles */
  readonly stats = { near: 0, mid: 0, triangles: 0, planted: 0 };
  /** false: draw only the plain trees (for comparing) */
  enabled = true;
  /** whether the models have loaded (some of them, at least) */
  ready = false;
  private readonly lods: ({ geo: THREE.BufferGeometry; mat: THREE.Material }[] | null)[] = MODELS.map(() => null);
  /** per model, per level: the instanced mesh drawing it */
  private readonly meshes: (THREE.InstancedMesh | null)[][] = MODELS.map(() => [null, null]);
  private readonly counts: number[][] = MODELS.map(() => [0, 0]);
  private readonly grid = new Map<string, Planted[]>();
  private indexed = 0;
  /** the list's version less its length when last taken in: the same for as long as it's only added to */
  private base = 0;
  private readonly seen = new Map<THREE.Object3D, boolean>();

  /** `near`: the full models within this (m); `far`: models at all within this, plain trees beyond */
  constructor(scene: THREE.Scene, public near = 60, public far = 190, base = `${import.meta.env.BASE_URL}assets/trees/`) {
    this.group.name = "trees";
    scene.add(this.group);
    void this.load(base);
  }

  private async load(base: string): Promise<void> {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const got = await Promise.allSettled(MODELS.filter(m => !m.bloomOf && !m.made).map(m => loader.loadAsync(`${base}${m.file}.glb`)));
    got.forEach((g, i) => {
      if (g.status !== "fulfilled") { console.warn(`tree model ${MODELS[i]!.file}: not loaded`, g.reason); return; }
      const levels: { geo: THREE.BufferGeometry; mat: THREE.Material }[] = [];
      for (const name of ["lod0", "lod1"]) {
        const o = g.value.scene.getObjectByName(name);
        let mesh: THREE.Mesh | null = null;
        o?.traverse(c => { if (!mesh && (c as THREE.Mesh).isMesh) mesh = c as THREE.Mesh; });
        if (mesh) levels.push({ geo: placed(mesh), mat: (mesh as THREE.Mesh).material as THREE.Material });
      }
      if (!levels.length) return;
      if (levels.length === 1) levels.push(levels[0]!);
      const mat = levels[0]!.mat as THREE.MeshStandardMaterial;
      // (leaves are cut out of their pictures: alpha to coverage gives them soft edges)
      mat.alphaToCoverage = true;
      mat.side = THREE.DoubleSide;
      inBreeze(lit(mat));
      this.lods[i] = levels;
    });
    for (const [i, m] of MODELS.entries()) {
      const of = m.bloomOf ? this.lods[M[m.bloomOf]!] : null;
      if (of) { const mat = blossom(of[0]!.mat as THREE.MeshStandardMaterial); this.lods[i] = of.map(l => ({ geo: l.geo, mat })); }
    }
    this.ready = this.lods.some(l => l);
    if (!this.ready) { console.warn("no tree models: the plain trees stay"); return; }
    // (made only now: with nothing loaded, the bushes stay plain with the trees)
    const leaf = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 }), { kit: true, grain: true });
    for (const [i, m] of MODELS.entries()) if (m.made) this.lods[i] = [4, 2].map(d => ({ geo: shrub(d), mat: leaf }));
  }

  /** the model and placing of a tree (a model that didn't load gives way to another of its kind, or any) */
  private plant(s: TreeSpot): Planted | null {
    const names = KINDS[s.kind];
    let model = -1;
    if (s.kind === "date" || s.kind === "fan" || s.kind === "dead") {
      // palms: the one whose trunk is nearest the height asked for
      let best = Infinity;
      const list = s.kind === "date" && s.h < 1.6 ? ["date-palm-infant"] : names;
      for (const n of list) {
        const i = M[n]!, m = MODELS[i]!;
        if (!this.lods[i]) continue;
        const e = Math.abs(Math.log(s.h / m.crown!));
        if (e < best) { best = e; model = i; }
      }
    } else {
      const list = s.h < 1.8 && s.kind !== "bush" ? (s.kind === "tamarisk" ? ["tamarisk-infant"] : ["bottlebrush", "tamarisk-infant"]) : names;
      const order = Math.floor(hash(s.seed, 1) * list.length);
      for (let k = 0; k < list.length && model < 0; k++) { const i = M[list[(order + k) % list.length]!]!; if (this.lods[i]) model = i; }
    }
    if (model < 0) model = this.lods[M["date-palm-adult"]!] ? M["date-palm-adult"]! : this.lods.findIndex(l => l);
    if (model < 0) return null;
    const m = MODELS[model]!, v = 0.92 + hash(s.seed, 2) * 0.16;
    let sy: number, sx: number;
    if (m.crown !== undefined) {
      // a palm grows its trunk, not its crown
      sy = THREE.MathUtils.clamp(s.h / m.crown, 0.7, 1.5);
      sx = (1 + (sy - 1) * 0.35) * v;
    } else sy = sx = THREE.MathUtils.clamp(s.h / m.top, s.kind === "bush" ? 0.35 : 0.7, 1.7) * v;
    _m.compose(_p.set(s.x, s.y, s.z), _q.setFromAxisAngle(_up, s.yaw), _s.set(sx, sy, sx));
    const matrix = new Float32Array(16);
    _m.toArray(matrix);
    const top = m.top * sy;
    return { spot: s, model, matrix, cy: s.y + top * 0.55, radius: top * 0.5 + 3 * sx, tint: 0.86 + hash(s.seed, 3) * 0.2 };
  }

  /** take in the trees planted since last time */
  private index(): void {
    const list = TREE_SPOTS.list;
    // (some taken out, or moved, since: all of them again. The length alone can't say so: as many may have been put in the same frame)
    const base = TREE_SPOTS.version - list.length;
    if (this.indexed > list.length || base !== this.base) { this.grid.clear(); this.indexed = 0; this.base = base; }
    for (; this.indexed < list.length; this.indexed++) {
      const p = this.plant(list[this.indexed]!);
      if (!p) continue;
      const key = `${Math.floor(p.spot.x / CELL)},${Math.floor(p.spot.z / CELL)}`;
      let cell = this.grid.get(key);
      if (!cell) this.grid.set(key, cell = []);
      cell.push(p);
    }
    this.stats.planted = list.length;
  }

  /** whether a tree's builder is drawn (its group and everything it's in) */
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
    let m = this.meshes[model]![lod]!;
    if (m && m.instanceMatrix.count >= need) return m;
    const level = this.lods[model]![lod]!;
    const size = Math.max(16, 2 ** Math.ceil(Math.log2(need * 1.5)));
    const next = new THREE.InstancedMesh(level.geo, level.mat, size);
    next.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    next.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(size * 3), 3).setUsage(THREE.DynamicDrawUsage);
    next.name = `tree ${MODELS[model]!.file} lod${lod}`;
    // (it's always round the eye; the trees in it were each tested against the view)
    next.frustumCulled = false;
    next.castShadow = lod === 0;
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

  /** Draw the trees round the camera (each frame, after the camera has moved). */
  update(camera: THREE.Camera): void {
    const on = this.enabled && this.ready;
    this.group.visible = on;
    if (!on) { TREE_NEAR.value.w = 0; return; }
    if (this.indexed !== TREE_SPOTS.list.length || TREE_SPOTS.version - this.indexed !== this.base) this.index();
    camera.getWorldPosition(_eye);
    TREE_NEAR.value.set(_eye.x, _eye.y, _eye.z, this.far);
    _pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_pv);
    this.seen.clear();
    for (const c of this.counts) c[0] = c[1] = 0;
    const F = this.far, F2 = F * F, N2 = this.near * this.near;
    const c0 = Math.floor((_eye.x - F) / CELL), c1 = Math.floor((_eye.x + F) / CELL), r0 = Math.floor((_eye.z - F) / CELL), r1 = Math.floor((_eye.z + F) / CELL);
    let near = 0, mid = 0, tris = 0;
    for (let cx = c0; cx <= c1; cx++) for (let cz = r0; cz <= r1; cz++) {
      const cell = this.grid.get(`${cx},${cz}`);
      if (!cell) continue;
      for (const p of cell) {
        const s = p.spot, dx = s.x - _eye.x, dy = s.y - _eye.y, dz = s.z - _eye.z, d2 = dx * dx + dy * dy + dz * dz;
        // (the same test as the plain trees' shader: a tree is one or the other, never both)
        if (d2 >= F2 || !this.shown(s.owner)) continue;
        _sphere.center.set(s.x, p.cy, s.z);
        _sphere.radius = p.radius;
        if (!_frustum.intersectsSphere(_sphere) || SIGHT.far(_sphere)) continue;
        const lod = d2 < N2 ? 0 : 1, n = this.counts[p.model]![lod]!;
        const m = this.mesh(p.model, lod, n + 1);
        m.instanceMatrix.array.set(p.matrix, n * 16);
        m.instanceColor!.array.fill(p.tint, n * 3, n * 3 + 3);
        this.counts[p.model]![lod] = n + 1;
        if (lod === 0) near++; else mid++;
        tris += (this.lods[p.model]![lod]!.geo.index?.count ?? 0) / 3;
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
