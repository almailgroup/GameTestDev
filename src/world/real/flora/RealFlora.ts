/**
 * Real-size Kuwait's trees, shrubs and small things, drawn: the models in catalog.ts, each tile's
 * planting (plan.ts, from a worker) and the buildings' rooftop tanks, condensers and dishes, put in and
 * taken out with their tiles.
 *
 * Each model is drawn three ways, by its distance from the eye:
 * - close by, the model itself, in full (lod0) and lighter (lod1): one instanced mesh per model and
 *   level, filled each frame with the instances in range and in view, found through a grid per tile;
 * - beyond that, out to its `far`, an impostor: three pictures of the model baked once at the start (from
 *   the front, the side and above) on two crossed upright cards and one flat one at its crown, each card
 *   fading out as it's seen edge on (so from the air the crowns show, at street level the silhouettes).
 *   One instanced draw a model for every tile in reach; which instances show is decided in the shader,
 *   by the same distance the near ones are picked by (each is one or the other, never both).
 *
 * Every material is a standard one (the fog, the lights and the clouds' shadows apply as anywhere).
 */
import { PICTURES_BACK } from "../../../engine/core/thriftyPictures";
import { SIGHT } from "../../../engine/core/sight";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { inBreeze } from "../../env/breeze";
import { lit } from "../../env/shared";
import { sendFirst } from "../../traffic/upload";
import { TILE } from "../geo";
import { F, FLORA, PHONE_RANGE, STRIDE } from "./catalog";
import { FairyLights } from "./fairyLights";

/** what the world hands this (RealWorld): a tile's instances by model, and when they go */
export interface FloraLayer {
  /** (`lit`: its palms wrapped in fairy lights, plan.ts LIT_STRIDE each) */
  addTile(key: string, inst: readonly Float32Array[], lit?: Float32Array): void;
  removeTile(key: string): void;
}

interface Level { geo: THREE.BufferGeometry; mat: THREE.Material; tris: number }
interface Model {
  levels: [Level, Level];
  /** its height, and half its width (round its foot) */
  h: number;
  w: number;
}
interface TileSet {
  key: string;
  inst: readonly Float32Array[];
  /** the tile's corner (instances are planted on their own tile; the rooftop props too) */
  x0: number;
  z0: number;
  /** per 50 m cell (20 × 20, row by row): model << 16 | index */
  cells: (number[] | undefined)[];
  count: number;
}
interface Impostor {
  mesh: THREE.Mesh;
  geo: THREE.InstancedBufferGeometry;
  buf: THREE.InstancedInterleavedBuffer | null;
  range: { value: THREE.Vector2 };
}

const CELL = 50, CN = TILE / CELL;
/** the impostors' pictures: px a side, laid 16 to a row */
const PIC = 128, COLS = 16;

const _frustum = new THREE.Frustum(), _pv = new THREE.Matrix4(), _sphere = new THREE.Sphere(), _eye = new THREE.Vector3();

/** a repeatable 0 … 1 from a point */
const tintOf = (x: number, z: number): number => {
  let h = Math.imul(Math.round(x * 8), 0x27d4eb2d) ^ Math.imul(Math.round(z * 8), 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return 0.86 + 0.2 * (((h ^ (h >>> 13)) >>> 0) / 4294967296);
};

/** how rusty a bed of reeds is at a point, 0 … 1 (the impostors' shader has the same sum) */
const rustOf = (x: number, z: number): number => {
  const t = 0.5 + 0.27 * Math.sin(x * 0.043 + 1.7 * Math.sin(z * 0.031)) + 0.23 * Math.sin(z * 0.057 + 1.3 * Math.sin(x * 0.037)), u = Math.min(1, Math.max(0, (t - 0.42) / 0.5));
  return u * u * (3 - 2 * u);
};
/** a bed's colour where it's green, and where it's rusty */
const BED_GREEN = [0.84, 0.76, 0.74] as const, BED_RUST = [1.02, 0.72, 0.66] as const;

/** A model's mesh with where it sits in its file baked in, in metres. */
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
 * Leaves cut out of a picture, as many far off as near: in the picture's smaller copies a little leaf's
 * edges fade into the clear round it till none of it's over the cut, and a bush is bare twigs a few
 * metres off. So the smaller the copy, the more of it counts.
 */
function leafy<T extends THREE.Material>(m: T): T {
  const before = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace("#include <map_fragment>", `#include <map_fragment>
#ifdef USE_MAP
  { vec2 px = vMapUv * vec2(textureSize(map, 0)), ex = dFdx(px), ey = dFdy(px);
    diffuseColor.a *= 1.0 + 0.45 * clamp(0.5 * log2(max(dot(ex, ex), dot(ey, ey)) + 1e-6), 0.0, 5.0); }
#endif`);
  };
  m.customProgramCacheKey = () => `${key.call(m)}|leafy`;
  return m;
}

export class RealFlora implements FloraLayer {
  readonly group = new THREE.Group();
  /** last frame: instances drawn in full, lighter; impostors in range (counted twice a second); their triangles; what's held */
  readonly stats = { near: 0, mid: 0, impostors: 0, triangles: 0, tiles: 0, instances: 0, fairy: 0 };
  /** the fairy lights on the prestige palms (night only) */
  readonly fairy: FairyLights;
  /** false: none drawn (for comparing) */
  enabled = true;
  /** the models are in (and the impostors baked, if there's a renderer) */
  ready = false;
  private readonly models: (Model | null)[] = FLORA.map(() => null);
  private readonly meshes: (THREE.InstancedMesh | null)[][] = FLORA.map(() => [null, null]);
  private readonly counts: number[][] = FLORA.map(() => [0, 0]);
  private readonly tiles = new Map<string, TileSet>();
  private readonly imps: (Impostor | null)[] = FLORA.map(() => null);
  private readonly eyeU = { value: new THREE.Vector3() };
  private atlas: THREE.WebGLRenderTarget | null = null;
  private impDirty = true;
  private readonly impAt = new THREE.Vector3(Infinity, 0, 0);
  private impCount = 0;
  private statsAt = 0;
  /** how far each level reaches, per model, m (a phone's nearer) */
  private readonly lod0: number[];
  private readonly lod1: number[];
  private readonly far: number[];
  private readonly reach: number;

  constructor(scene: THREE.Scene, private readonly renderer: THREE.WebGLRenderer | null, readonly mobile: boolean, base = `${import.meta.env?.BASE_URL ?? "/"}assets/`) {
    this.group.name = "real flora";
    scene.add(this.group);
    this.fairy = new FairyLights(this.group, mobile);
    const k = mobile ? PHONE_RANGE : 1;
    this.lod0 = FLORA.map(m => m.lod0 * k);
    this.lod1 = FLORA.map(m => m.lod1 * k);
    this.far = FLORA.map(m => (m.far ? Math.max(m.far * (mobile ? 0.55 : 1), m.lod1 * k) : 0));
    this.reach = Math.max(...this.lod1);
    // (after three's own listener, made with the renderer: it's ready to draw again by then)
    renderer?.domElement?.addEventListener?.("webglcontextrestored", this.repaint);
    renderer?.domElement?.addEventListener?.(PICTURES_BACK, this.repaint);
    void this.load(base);
  }

  // ---- the models --------------------------------------------------------------------------------

  private async load(base: string): Promise<void> {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const got = await Promise.allSettled(FLORA.map(m => loader.loadAsync(`${base}${m.dir}/${m.file}.glb`)));
    got.forEach((g, i) => {
      if (g.status !== "fulfilled") { console.warn(`flora model ${FLORA[i]!.file}: not loaded`, g.reason); return; }
      const levels: Level[] = [];
      for (const name of ["lod0", "lod1"]) {
        const o = g.value.scene.getObjectByName(name);
        let mesh: THREE.Mesh | null = null;
        o?.traverse(c => { if (!mesh && (c as THREE.Mesh).isMesh) mesh = c as THREE.Mesh; });
        if (mesh) {
          const geo = placed(mesh);
          levels.push({ geo, mat: (mesh as THREE.Mesh).material as THREE.Material, tris: (geo.index?.count ?? geo.getAttribute("position").count) / 3 });
        }
      }
      if (!levels.length) return;
      if (levels.length === 1) levels.push(levels[0]!);
      for (const l of levels) {
        const mat = l.mat as THREE.MeshStandardMaterial;
        if (mat.userData.floraReady) continue;
        mat.userData.floraReady = true;
        // (leaves are cut out of their pictures: alpha to coverage gives them soft edges; `twoFaced`: the model has its cards' backs)
        if (mat.alphaTest > 0) { mat.alphaToCoverage = true; mat.side = mat.userData.twoFaced ? THREE.FrontSide : THREE.DoubleSide; }
        inBreeze(lit(mat));
        if (mat.alphaTest > 0) leafy(mat);
      }
      const box = levels[0]!.geo.boundingBox!;
      const w = Math.max(Math.abs(box.min.x), Math.abs(box.max.x), Math.abs(box.min.z), Math.abs(box.max.z), 0.1);
      this.models[i] = { levels: levels as [Level, Level], h: Math.max(0.1, box.max.y), w };
    });
    if (this.renderer) this.bake(this.renderer);
    this.ready = this.models.some(m => m);
    this.impDirty = true;
    if (!this.ready) console.warn("no flora models");
  }

  /** each model's three pictures, into one atlas, and the cards that show them */
  private bake(renderer: THREE.WebGLRenderer): void {
    const rows = Math.ceil((FLORA.length * 3) / COLS), W = COLS * PIC, H = rows * PIC;
    const rt = (this.atlas = new THREE.WebGLRenderTarget(W, H, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true }));
    rt.texture.colorSpace = THREE.NoColorSpace;
    rt.texture.anisotropy = 4;
    this.paint(renderer, rt);
    FLORA.forEach((f, i) => {
      const m = this.models[i];
      if (!m || !this.far[i]) return;
      const geo = this.cards(i, m, W, H);
      const range = { value: new THREE.Vector2(this.lod1[i]!, this.far[i]!) };
      const mat = this.impostorMaterial(rt.texture, range, f.dir === "trees" ? 0.92 : 1, f.bed ? 1 : 0);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = `flora impostor ${f.file}`;
      mesh.frustumCulled = false;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.visible = false;
      mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
      this.imps[i] = { mesh, geo, buf: null, range };
    });
  }

  /** (the graphics card's lost everything it had, and is back: the pictures were only there) */
  private readonly repaint = (): void => { if (this.renderer && this.atlas) this.paint(this.renderer, this.atlas); };

  /** the pictures themselves, drawn into `rt` */
  private paint(renderer: THREE.WebGLRenderer, rt: THREE.WebGLRenderTarget): void {
    const W = rt.width, H = rt.height;
    const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera();
    const oldTarget = renderer.getRenderTarget(), oldColor = renderer.getClearColor(new THREE.Color()), oldAlpha = renderer.getClearAlpha(), oldAuto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    const shared = new Map<THREE.Material, THREE.MeshBasicMaterial>();
    FLORA.forEach((f, i) => {
      const m = this.models[i];
      if (!m) return;
      const lv = m.levels[0];
      let mat = shared.get(lv.mat);
      if (!mat) {
        const src = lv.mat as THREE.MeshStandardMaterial;
        mat = new THREE.MeshBasicMaterial({ map: src.map, color: src.color, alphaTest: src.alphaTest > 0 ? 0.45 : 0, side: THREE.DoubleSide });
        if (src.alphaTest > 0) leafy(mat);
        shared.set(lv.mat, mat);
      }
      const mesh = new THREE.Mesh(lv.geo, mat);
      scene.add(mesh);
      const w = m.w, h = m.h, d = 2 * Math.max(w, h) + 10;
      for (let v = 0; v < 3; v++) {
        const c = i * 3 + v, px = (c % COLS) * PIC, py = Math.floor(c / COLS) * PIC;
        rt.viewport.set(px, py, PIC, PIC);
        rt.scissor.set(px, py, PIC, PIC);
        rt.scissorTest = true;
        renderer.setRenderTarget(rt);
        // (round the picture, a leafy or stony colour, not black: the mipmaps blend into it)
        renderer.setClearColor(f.dir === "trees" ? 0x2c3a1c : 0x7a7368, 0);
        renderer.clear();
        if (v < 2) { cam.left = -w; cam.right = w; cam.top = h; cam.bottom = 0; }
        else { cam.left = -w; cam.right = w; cam.top = w; cam.bottom = -w; }
        cam.near = 0.05; cam.far = 2 * d;
        cam.up.set(0, 1, 0);
        if (v === 0) cam.position.set(0, 0, d);
        else if (v === 1) cam.position.set(d, 0, 0);
        else { cam.position.set(0, d, 0); cam.up.set(0, 0, -1); }
        cam.lookAt(v === 2 ? 0 : 0, 0, 0);
        cam.updateProjectionMatrix();
        cam.updateMatrixWorld();
        renderer.render(scene, cam);
      }
      scene.remove(mesh);
    });
    rt.scissorTest = false;
    rt.viewport.set(0, 0, W, H);
    rt.scissor.set(0, 0, W, H);
    for (const m of shared.values()) m.dispose();
    renderer.setRenderTarget(oldTarget);
    renderer.setClearColor(oldColor, oldAlpha);
    renderer.autoClear = oldAuto;
  }

  /** a model's impostor: two crossed upright cards (each two-faced) and one flat at its crown, in its atlas pictures */
  private cards(i: number, m: Model, W: number, H: number): THREE.InstancedBufferGeometry {
    const w = m.w, h = m.h, top = h * (FLORA[i]!.topAt ?? 0.6);
    const uv = (v: number, u01: number, v01: number): [number, number] => {
      const c = i * 3 + v, px = (c % COLS) * PIC, py = Math.floor(c / COLS) * PIC;
      // (half a texel in, so the picture next door never bleeds in)
      return [(px + 0.5 + u01 * (PIC - 1)) / W, (py + 0.5 + v01 * (PIC - 1)) / H];
    };
    const P: number[] = [], N: number[] = [], U: number[] = [], I: number[] = [];
    const quad = (pts: [number, number, number][], uvs: [number, number][], n: [number, number, number], flip: boolean) => {
      const b = P.length / 3;
      for (let k = 0; k < 4; k++) { P.push(...pts[k]!); N.push(...n); U.push(...uvs[k]!); }
      if (flip) I.push(b, b + 2, b + 1, b, b + 3, b + 2); else I.push(b, b + 1, b + 2, b, b + 2, b + 3);
    };
    // the front picture, on the x-y plane (seen from +z; its back face, the same picture mirrored)
    const fp: [number, number, number][] = [[-w, 0, 0], [w, 0, 0], [w, h, 0], [-w, h, 0]];
    const fu = [uv(0, 0, 0), uv(0, 1, 0), uv(0, 1, 1), uv(0, 0, 1)];
    quad(fp, fu, [0, 0, 1], false);
    quad(fp, fu, [0, 0, -1], true);
    // the side picture, on the z-y plane (seen from +x: its right is −z)
    const sp: [number, number, number][] = [[0, 0, w], [0, 0, -w], [0, h, -w], [0, h, w]];
    const su = [uv(1, 0, 0), uv(1, 1, 0), uv(1, 1, 1), uv(1, 0, 1)];
    quad(sp, su, [1, 0, 0], false);
    quad(sp, su, [-1, 0, 0], true);
    // the picture from above (its up is −z)
    const tp: [number, number, number][] = [[-w, top, w], [w, top, w], [w, top, -w], [-w, top, -w]];
    quad(tp, [uv(2, 0, 0), uv(2, 1, 0), uv(2, 1, 1), uv(2, 0, 1)], [0, 1, 0], false);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2));
    g.setIndex(I);
    g.instanceCount = 0;
    return g;
  }

  private impostorMaterial(map: THREE.Texture, range: { value: THREE.Vector2 }, gain: number, bed: number): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, roughness: 0.95, metalness: 0, color: new THREE.Color(gain, gain, gain) });
    mat.alphaToCoverage = true;
    mat.onBeforeCompile = sh => {
      sh.uniforms.uImpEye = this.eyeU;
      sh.uniforms.uImpRange = range;
      sh.uniforms.uImpBed = { value: bed };
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", `#include <common>
          attribute vec4 aInst;
          attribute vec2 aScale;
          uniform vec3 uImpEye;
          uniform vec2 uImpRange;
          uniform float uImpBed;
          varying float vImpFade;
          varying vec3 vImpTint;`)
        .replace("#include <beginnormal_vertex>", "vec3 objectNormal = vec3(0.0, 1.0, 0.0);")
        .replace("#include <begin_vertex>", `
          float impC = cos(aInst.w), impS = sin(aInst.w);
          vec3 transformed = position * vec3(aScale.x, aScale.y, aScale.x);
          transformed = vec3(impC * transformed.x + impS * transformed.z, transformed.y, -impS * transformed.x + impC * transformed.z) + aInst.xyz;
          vec3 impAxis = vec3(impC * normal.x + impS * normal.z, normal.y, -impS * normal.x + impC * normal.z);
          vec3 impTo = uImpEye - aInst.xyz;
          float impD = length(impTo);
          vImpFade = abs(dot(impAxis, impTo / max(impD, 1e-3)));
          vImpTint = vec3(0.86 + 0.2 * fract(sin(dot(floor(aInst.xz * 8.0), vec2(12.9898, 78.233))) * 43758.5453));
          if (uImpBed > 0.5) {
            float impT = 0.5 + 0.27 * sin(aInst.x * 0.043 + 1.7 * sin(aInst.z * 0.031)) + 0.23 * sin(aInst.z * 0.057 + 1.3 * sin(aInst.x * 0.037));
            vImpTint *= mix(vec3(${BED_GREEN.join(", ")}), vec3(${BED_RUST.join(", ")}), smoothstep(0.42, 0.92, impT));
          }`)
        .replace("#include <fog_vertex>", `#include <fog_vertex>
          // (nearer, the model's drawn; farther, nothing: every corner past the far plane)
          if (impD < uImpRange.x || impD > uImpRange.y) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);`);
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", `#include <common>
          varying float vImpFade;
          varying vec3 vImpTint;`)
        .replace("#include <map_fragment>", `#include <map_fragment>
          diffuseColor.rgb *= vImpTint;
          diffuseColor.a *= smoothstep(0.16, 0.42, vImpFade);`);
    };
    mat.customProgramCacheKey = () => "realFloraImpostor";
    return lit(mat);
  }

  // ---- the tiles ---------------------------------------------------------------------------------

  addTile(key: string, inst: readonly Float32Array[], lit?: Float32Array): void {
    const was = this.tiles.get(key);
    if (was && was.inst === inst) return;
    this.fairy.add(key, lit);
    // (its corner: from its key, "i_j" or "i_j:roofs")
    const [i, j] = key.split(":")[0]!.split("_").map(Number) as [number, number];
    const cells: (number[] | undefined)[] = new Array(CN * CN);
    let count = 0;
    inst.forEach((a, m) => {
      for (let k = 0, n = a.length / STRIDE; k < n; k++) {
        const cx = Math.min(CN - 1, Math.max(0, Math.floor((a[k * STRIDE]! - i * TILE) / CELL))), cz = Math.min(CN - 1, Math.max(0, Math.floor((a[k * STRIDE + 2]! - j * TILE) / CELL)));
        const c = cz * CN + cx;
        (cells[c] ??= []).push((m << 16) | k);
        count++;
      }
    });
    this.tiles.set(key, { key, inst, x0: i * TILE, z0: j * TILE, cells, count });
    this.impDirty = true;
  }

  /** what a tile has planted, by model (catalog.ts STRIDE numbers each); null: it isn't in yet */
  planted(key: string): readonly Float32Array[] | null { return this.tiles.get(key)?.inst ?? null; }

  removeTile(key: string): void {
    this.fairy.remove(key);
    if (this.tiles.delete(key)) this.impDirty = true;
  }

  /** the impostors' instances: every tile's within each model's far reach (again when the tiles change, or the eye's gone 150 m) */
  private fillImpostors(eye: THREE.Vector3): void {
    this.impDirty = false;
    this.impAt.copy(eye);
    let total = 0;
    FLORA.forEach((_, m) => {
      const imp = this.imps[m];
      if (!imp) return;
      // (and the 150 m the eye may go before they're looked at again)
      const R = this.far[m]! + 160, parts: Float32Array[] = [];
      let n = 0;
      for (const t of this.tiles.values()) {
        const a = t.inst[m];
        if (!a || !a.length) continue;
        const dx = Math.max(t.x0 - eye.x, 0, eye.x - t.x0 - TILE), dz = Math.max(t.z0 - eye.z, 0, eye.z - t.z0 - TILE);
        if (dx * dx + dz * dz > R * R) continue;
        parts.push(a);
        n += a.length / STRIDE;
      }
      if (!imp.buf || imp.buf.count < n) {
        const cap = Math.max(64, 2 ** Math.ceil(Math.log2(n * 1.3 + 1)));
        const buf = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * STRIDE), STRIDE, 1);
        // (a new buffer needs a new geometry: the old one's let go)
        const g = new THREE.InstancedBufferGeometry();
        for (const k of ["position", "normal", "uv"]) g.setAttribute(k, imp.geo.getAttribute(k));
        g.setIndex(imp.geo.getIndex());
        g.setAttribute("aInst", new THREE.InterleavedBufferAttribute(buf, 4, 0));
        g.setAttribute("aScale", new THREE.InterleavedBufferAttribute(buf, 2, 4));
        if (imp.buf) imp.geo.dispose();
        imp.geo = g;
        imp.mesh.geometry = g;
        imp.buf = buf;
      }
      let o = 0;
      const to = imp.buf.array;
      for (const a of parts) for (let k = 0; k < a.length; k += STRIDE) {
        const dx = a[k]! - eye.x, dz = a[k + 2]! - eye.z;
        if (dx * dx + dz * dz > R * R) continue;
        for (let q = 0; q < STRIDE; q++) to[o++] = a[k + q]!;
      }
      n = o / STRIDE;
      total += n;
      imp.buf.clearUpdateRanges();
      imp.buf.addUpdateRange(0, o);
      imp.buf.needsUpdate = true;
      imp.geo.instanceCount = n;
      imp.mesh.visible = n > 0;
    });
    this.impCount = total;
  }

  private mesh(model: number, lod: number, need: number): THREE.InstancedMesh {
    const m = this.meshes[model]![lod]!;
    if (m && m.instanceMatrix.count >= need) return m;
    const level = this.models[model]!.levels[lod]!;
    const size = Math.max(16, 2 ** Math.ceil(Math.log2(need * 1.5)));
    const next = new THREE.InstancedMesh(level.geo, level.mat, size);
    next.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    next.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(size * 3), 3).setUsage(THREE.DynamicDrawUsage);
    next.name = `flora ${FLORA[model]!.file} lod${lod}`;
    next.frustumCulled = false;
    next.castShadow = lod === 0 && FLORA[model]!.shadow && !this.mobile;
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

  /** Draw what's round the camera (each frame, after the camera has moved). */
  update(camera: THREE.Camera): void {
    const on = this.enabled && this.ready;
    this.group.visible = on;
    if (!on) return;
    this.fairy.update();
    this.stats.fairy = this.fairy.count;
    camera.getWorldPosition(_eye);
    this.eyeU.value.copy(_eye);
    if (this.impDirty || Math.hypot(_eye.x - this.impAt.x, _eye.z - this.impAt.z) > 150) this.fillImpostors(_eye);
    _pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_pv);
    for (const c of this.counts) c[0] = c[1] = 0;
    const R = this.reach;
    let near = 0, mid = 0, tris = 0;
    for (const t of this.tiles.values()) {
      const c0 = Math.max(0, Math.floor((_eye.x - R - t.x0) / CELL)), c1 = Math.min(CN - 1, Math.floor((_eye.x + R - t.x0) / CELL));
      const r0 = Math.max(0, Math.floor((_eye.z - R - t.z0) / CELL)), r1 = Math.min(CN - 1, Math.floor((_eye.z + R - t.z0) / CELL));
      for (let cz = r0; cz <= r1; cz++) for (let cx = c0; cx <= c1; cx++) {
        const cell = t.cells[cz * CN + cx];
        if (!cell) continue;
        // (a cell wholly beyond the farthest reach: nothing in it is drawn)
        const ex = Math.max(t.x0 + cx * CELL - _eye.x, 0, _eye.x - t.x0 - (cx + 1) * CELL), ez = Math.max(t.z0 + cz * CELL - _eye.z, 0, _eye.z - t.z0 - (cz + 1) * CELL);
        if (ex * ex + ez * ez > R * R) continue;
        for (const item of cell) {
          const m = item >>> 16, k = (item & 0xffff) * STRIDE, mod = this.models[m];
          if (!mod) continue;
          const a = t.inst[m]!, x = a[k]!, y = a[k + 1]!, z = a[k + 2]!;
          const dx = x - _eye.x, dy = y - _eye.y, dz = z - _eye.z, d2 = dx * dx + dy * dy + dz * dz, l1 = this.lod1[m]!;
          // (the same test as the impostors' shader: one or the other)
          if (d2 >= l1 * l1) continue;
          const s = a[k + 4]!, sy = a[k + 5]!, hgt = mod.h * sy;
          _sphere.center.set(x, y + hgt / 2, z);
          _sphere.radius = Math.max(hgt / 2, mod.w * s) * 1.1;
          if (!_frustum.intersectsSphere(_sphere) || SIGHT.far(_sphere)) continue;
          const l0 = this.lod0[m]!, lod = d2 < l0 * l0 ? 0 : 1, n = this.counts[m]![lod]!;
          const im = this.mesh(m, lod, n + 1), e = im.instanceMatrix.array as Float32Array, o = n * 16;
          const c = Math.cos(a[k + 3]!), sn = Math.sin(a[k + 3]!);
          e[o] = c * s; e[o + 1] = 0; e[o + 2] = -sn * s; e[o + 3] = 0;
          e[o + 4] = 0; e[o + 5] = sy; e[o + 6] = 0; e[o + 7] = 0;
          e[o + 8] = sn * s; e[o + 9] = 0; e[o + 10] = c * s; e[o + 11] = 0;
          e[o + 12] = x; e[o + 13] = y; e[o + 14] = z; e[o + 15] = 1;
          const tint = tintOf(x, z), col = im.instanceColor!.array;
          if (FLORA[m]!.bed) { const u = rustOf(x, z); for (let q = 0; q < 3; q++) col[n * 3 + q] = tint * (BED_GREEN[q]! + (BED_RUST[q]! - BED_GREEN[q]!) * u); }
          else col.fill(tint, n * 3, n * 3 + 3);
          this.counts[m]![lod] = n + 1;
          if (lod === 0) near++; else mid++;
          tris += mod.levels[lod].tris;
        }
      }
    }
    for (let i = 0; i < FLORA.length; i++) for (let lod = 0; lod < 2; lod++) {
      const m = this.meshes[i]![lod];
      if (!m) continue;
      const n = this.counts[i]![lod]!;
      m.count = n;
      m.visible = n > 0;
      if (!n) continue;
      sendFirst(m.instanceMatrix, n);
      sendFirst(m.instanceColor!, n);
    }
    const st = this.stats;
    st.near = near; st.mid = mid;
    const now = performance.now();
    if (now - this.statsAt > 500) {
      this.statsAt = now;
      // (the impostors in range: what they cost, ten triangles each; the rest are thrown away in the shader)
      let imp = 0, held = 0;
      for (const t of this.tiles.values()) {
        held += t.count;
        t.inst.forEach((a, m) => {
          if (!this.imps[m]) return;
          const lo = this.lod1[m]! ** 2, hi = this.far[m]! ** 2;
          for (let k = 0; k < a.length; k += STRIDE) { const d2 = (a[k]! - _eye.x) ** 2 + (a[k + 1]! - _eye.y) ** 2 + (a[k + 2]! - _eye.z) ** 2; if (d2 >= lo && d2 <= hi) imp++; }
        });
      }
      st.impostors = imp; st.instances = held; st.tiles = this.tiles.size;
    }
    st.triangles = tris + st.impostors * 10;
  }

  /** what the impostors' buffers hold now (instances, all models) */
  get impostorInstances(): number { return this.impCount; }

  /** the baked pictures (for looking at) */
  get atlasTexture(): THREE.Texture | null { return this.atlas?.texture ?? null; }

  dispose(): void {
    for (const l of this.meshes) for (const m of l) m?.dispose();
    for (const i of this.imps) if (i) { i.geo.dispose(); (i.mesh.material as THREE.Material).dispose(); }
    this.atlas?.dispose();
    this.renderer?.domElement?.removeEventListener?.("webglcontextrestored", this.repaint);
    this.renderer?.domElement?.removeEventListener?.(PICTURES_BACK, this.repaint);
    this.fairy.dispose();
    this.group.removeFromParent();
  }
}

/** the buildings' rooftop things (blocks: tank, ac, dish; 5 numbers each: kind, x, y, z, yaw), as a planting */
export function roofInstances(props: Float32Array): Float32Array[] {
  const out: number[][] = FLORA.map(() => []);
  const by = [F["water-tank"], F["ac-unit"], F["dish"]];
  for (let k = 0; k + 4 < props.length; k += 5) {
    const m = by[props[k]!];
    if (m === undefined) continue;
    out[m]!.push(props[k + 1]!, props[k + 2]!, props[k + 3]!, props[k + 4]!, 1, 1);
  }
  return out.map(a => new Float32Array(a));
}
