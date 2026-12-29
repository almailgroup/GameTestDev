import * as THREE from "three";
import { lit } from "../../env/shared";
import { fetchRetry } from "../fetchRetry";
import { TYPE_IDS, type Airline, type TypeId } from "./fleet";

/**
 * An airliner's model, each type's in two files (public/assets/planes, made by tools/build-fleet.mjs and tools/build-planes.mjs):
 * <type>.bin, the two coarser levels of detail, and <type>-fine.bin, the one for close by. One part of each is painted by its airline's
 * picture (<type>-<airline>.webp), the rest by its own colours; every corner tied to one bone, so gear, flaps, fans and tail move without
 * another draw. The file's own frame: nose +z, left wing +x, wheels at y 0.
 *
 * Three ways it's drawn: whole, with its bones (paintOf, bareOf); many at once standing still (manyOf), all types' paints in one pile
 * of small pictures; and its soft shadow on the ground.
 */
interface BoneInfo { name: "plane" | "gear" | "fan" | "flap" | "elevator" | "rudder"; side?: number; point?: number[]; axis?: number[]; /** how far a flap runs back and down */ back?: number; down?: number }
type Three = [number, number, number];
interface Header { type: TypeId; bones: BoneInfo[]; poses: number; scale: number; normals: 1 | 2; size: Three; radius: number; lods: { verts: number; index: number; ranges: [number, number, number][] }[]; nose: number[]; main: number[]; lamps: Record<Lamp, Three> }
type Lamp = "left" | "right" | "tail" | "top" | "belly" | "landing" | "taxi";
/** a level with its gear, and without it (a part's triangles that are the gear's come last) */
export interface Lod { full: THREE.BufferGeometry; clean: THREE.BufferGeometry }
export interface PlaneModel {
  type: TypeId; bones: BoneInfo[];
  /** the gear's bones' places and turns at each of `poses` steps from up to down: [bone][step] × 7 */
  pose: Float32Array; poses: number;
  /** for close by (null till it's fetched), a stone's throw off, and far */
  fine: Lod | null; mid: Lod; far: Lod;
  /** where its lamps go: wing tips, tail, top and bottom of the body; the left wing's landing light (the right's its mirror) and the nose leg's */
  lamps: Record<Lamp, THREE.Vector3>;
  /** the soft shadow it throws from straight above, SHADOW² over `spread` m square */
  shade: Uint8Array; spread: number;
  main: number; size: Three; radius: number;
}
export const MAGIC = 0x504c4e32, SHADOW = 128;

function open(bytes: ArrayBuffer): { head: Header; take: <T>(make: new (b: ArrayBuffer, o: number, n: number) => T, n: number, size: number) => T } {
  const [magic, text] = new Uint32Array(bytes, 0, 2);
  if (magic !== MAGIC) throw new Error("not a plane");
  let o = 8 + text!;
  return { head: JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 8, text))) as Header, take: (make, n, size) => { const a = new make(bytes, o, n); o += Math.ceil(n * size / 4) * 4; return a; } };
}
function levels({ head, take }: ReturnType<typeof open>): Lod[] {
  const sphere = new THREE.Sphere(new THREE.Vector3(0, 6, 0), head.radius ?? 40);
  return head.lods.map(l => {
    const n = l.verts, pos = take(Int16Array, n * 4, 2), nor: Int8Array | Int16Array = head.normals === 2 ? take(Int16Array, n * 4, 2) : take(Int8Array, n * 4, 1), uv = take(Uint16Array, n * 2, 2), col = take(Uint8Array, n * 4, 1), surf = take(Uint8Array, n * 4, 1);
    const index = n > 65535 ? take(Uint32Array, l.index, 4) : take(Uint16Array, l.index, 2), skin = new Uint8Array(n * 4), one = new Uint8Array(n * 4), p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { skin[i * 4] = surf[i * 4 + 3]!; one[i * 4] = 255; for (let q = 0; q < 3; q++) p[i * 3 + q] = pos[i * 4 + q]! * head.scale; }
    // (which corners are painted by the airline's picture, for where both parts are drawn as one)
    const [from, all] = l.ranges[0]!; for (let i = from; i < from + all; i++) col[index[i]! * 4 + 3] = 0;
    // (the DC-10's fin, lit at night as the others')
    if (head.type === "dc10") for (let i = 0; i < n; i++) if (p[i * 3 + 1]! > 9 && p[i * 3 + 2]! < -12) surf[i * 4 + 2] = 128;
    const P = new THREE.BufferAttribute(p, 3), N = new THREE.BufferAttribute(nor, 4, true), U = new THREE.BufferAttribute(uv, 2, true), C = new THREE.BufferAttribute(col, 4, true), S = new THREE.BufferAttribute(surf, 4, true), B = new THREE.BufferAttribute(skin, 4), W = new THREE.BufferAttribute(one, 4, true), I = new THREE.BufferAttribute(index, 1);
    const make = (clean: boolean) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", P); g.setAttribute("normal", N); g.setAttribute("uv", U); g.setAttribute("color", C); g.setAttribute("aSurf", S); g.setAttribute("skinIndex", B); g.setAttribute("skinWeight", W);
      g.setIndex(I); l.ranges.forEach(([from, all, bare], m) => g.addGroup(from, clean ? bare : all, m)); g.boundingSphere = sphere;
      return g;
    };
    return { full: make(false), clean: make(true) };
  });
}
export function decodePlane(bytes: ArrayBuffer): PlaneModel {
  const f = open(bytes), { head } = f, gears = head.bones.filter(b => b.name === "gear").length, pose = f.take(Float32Array, gears * head.poses * 7, 4), [mid, far] = levels(f) as [Lod, Lod], spread = Math.max(head.size[0], head.size[1]) * 1.3;
  return { type: head.type, bones: head.bones, pose, poses: head.poses, fine: null, mid, far, lamps: Object.fromEntries(Object.entries(head.lamps).map(([k, v]) => [k, new THREE.Vector3(...v)])) as Record<Lamp, THREE.Vector3>, shade: shadow(far.clean, spread, head.main[0]!), spread, main: head.main[0]!, size: head.size, radius: head.radius };
}
export const decodeFine = (bytes: ArrayBuffer): Lod => levels(open(bytes))[0]!;

/** its outline from above (about its main wheels), filled and blurred */
function shadow(g: THREE.BufferGeometry, spread: number, main: number): Uint8Array {
  const N = SHADOW, P = g.getAttribute("position"), I = g.getIndex()!, a = new Float32Array(N * N), at = (i: number): [number, number] => [(P.getX(i) / spread + 0.5) * N, ((P.getZ(i) - main) / spread + 0.5) * N];
  for (const r of g.groups) for (let t = r.start; t < r.start + r.count; t += 3) {
    const [ax, ay] = at(I.getX(t)), [bx, by] = at(I.getX(t + 1)), [cx, cy] = at(I.getX(t + 2)), d = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (Math.abs(d) < 1e-6) continue;
    for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))); y <= Math.min(N - 1, Math.max(ay, by, cy)); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx))); x <= Math.min(N - 1, Math.max(ax, bx, cx)); x++) {
      const u = ((x + 0.5 - ax) * (cy - ay) - (y + 0.5 - ay) * (cx - ax)) / d, w = ((bx - ax) * (y + 0.5 - ay) - (by - ay) * (x + 0.5 - ax)) / d;
      if (u >= 0 && w >= 0 && u + w <= 1) a[y * N + x] = 1;
    }
  }
  const b = new Float32Array(N * N);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0; for (let q = -1; q <= 1; q++) s += a[y * N + Math.min(N - 1, Math.max(0, x + q))]!; b[y * N + x] = s / 3; }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0; for (let q = -1; q <= 1; q++) s += b[Math.min(N - 1, Math.max(0, y + q)) * N + x]!; a[y * N + x] = s / 3; }
  }
  return Uint8Array.from(a, v => Math.round(v * 255));
}

const url = (base: string | undefined, f: string) => `${base ?? import.meta.env.BASE_URL}assets/planes/${f}`;
const bytes = async (base: string | undefined, f: string): Promise<ArrayBuffer> => (await fetchRetry(url(base, f))).arrayBuffer();
export const loadPlane = async (type: TypeId, base?: string): Promise<PlaneModel> => decodePlane(await bytes(base, `${type}.bin`));
export const loadFine = async (type: TypeId, base?: string): Promise<Lod> => decodeFine(await bytes(base, `${type}-fine.bin`));
/** an airline's paint on a type: whole, or half the size */
export function loadPaint(type: TypeId, airline: Airline, whole: boolean, base?: string): Promise<THREE.Texture> {
  return new THREE.TextureLoader().loadAsync(url(base, `${type}-${airline}${whole ? "" : "-mid"}.webp`)).then(t => { t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true; return t; });
}
/** the pile of small pictures the far ones are painted from: a sheet each */
export class Pile {
  readonly texture: THREE.DataArrayTexture;
  private readonly page: CanvasRenderingContext2D;
  private readonly state: Uint8Array;
  constructor(private readonly n: number, private readonly wide: number, private readonly base?: string) {
    const t = this.texture = new THREE.DataArrayTexture(new Uint8Array(wide * wide / 2 * 4 * n), wide, wide / 2, n);
    t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
    this.page = Object.assign(document.createElement("canvas"), { width: wide, height: wide / 2 }).getContext("2d", { willReadFrequently: true })!; this.state = new Uint8Array(n);
  }
  /** is sheet `k` there? (if nobody's asked yet: it's sent for) */
  ready(k: number, type: TypeId, airline: Airline): boolean {
    if (this.state[k] === 0) {
      this.state[k] = 1; const im = new Image(); im.crossOrigin = "anonymous"; im.src = url(this.base, `${type}-${airline}-far.webp`);
      im.decode().then(() => { const { page, wide: w } = this, h = w / 2; page.clearRect(0, 0, w, h); page.drawImage(im, 0, 0, w, h); (this.texture.image.data as Uint8Array).set(page.getImageData(0, 0, w, h).data, k * w * h * 4); this.texture.addLayerUpdate(k); this.texture.needsUpdate = true; this.state[k] = 2; })
        .catch(() => { setTimeout(() => { this.state[k] = 0; }, 4000); });
    }
    return this.state[k] === 2;
  }
  dispose(): void { this.texture.dispose(); void this.n; }
}
/** every type's soft shadow, a sheet each */
export function shades(): THREE.DataArrayTexture { const t = new THREE.DataArrayTexture(new Uint8Array(SHADOW * SHADOW * TYPE_IDS.length), SHADOW, SHADOW, TYPE_IDS.length); t.format = THREE.RedFormat; t.magFilter = t.minFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t; }

/** a plane's gloss and metal, corner by corner; the sky in it; and after dark its cabin's windows (where its paint's half clear), its fin in its lamps' light and a glow from the flight deck */
function finish<T extends THREE.MeshStandardMaterial>(m: T, kind: "paint" | "bare" | "many", pile?: Pile): T {
  m.onBeforeCompile = sh => {
    const many = kind === "many"; if (many) sh.uniforms.uPile = { value: pile!.texture };
    sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>\nattribute vec4 aSurf; varying vec3 vSurf;${many ? "\nattribute float aSheet; attribute vec4 color; varying vec4 vOwn; varying vec3 vSheet;" : ""}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\nvSurf = aSurf.xyz;${many ? "\nvOwn = color; vSheet = vec3(uv, aSheet);" : ""}`);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vSurf;${many ? "\nuniform mediump sampler2DArray uPile; varying vec4 vOwn; varying vec3 vSheet;" : ""}`)
      .replace("#include <map_fragment>", many ? "diffuseColor = texture(uPile, vSheet); diffuseColor = vOwn.a > 0.5 ? vec4(vOwn.rgb, 1.0) : diffuseColor;" : "#include <map_fragment>")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = clamp(vSurf.x, 0.12, 1.0);")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = vSurf.y * 0.35;")
      .replace("#include <emissivemap_fragment>", /* glsl */ `#include <emissivemap_fragment>
        {
          ${kind === "bare" ? "" : "totalEmissiveRadiance += vec3(1.0, 0.84, 0.6) * uEnvNight * (1.0 - diffuseColor.a) * 2.1;"}
          totalEmissiveRadiance += diffuseColor.rgb * uEnvNight * (0.035 + 0.34 * step(0.4, vSurf.z)) + vec3(0.5, 0.75, 1.0) * uEnvNight * 0.05 * step(0.2, vSurf.z) * step(vSurf.z, 0.3);
        }`)
      .replace("#include <aomap_fragment>", /* glsl */ `#include <aomap_fragment>
        {
          vec3 vd = normalize(vViewPosition), rr = inverseTransformDirection(reflect(-vd, normal), viewMatrix);
          float f = pow(1.0 - clamp(dot(normal, vd), 0.0, 1.0), 5.0), g = (1.0 - vSurf.x) * (1.0 - vSurf.x);
          vec3 sky = envMirror(rr);
          reflectedLight.indirectSpecular += sky * mix(vec3(0.04 + 0.55 * f), diffuseColor.rgb * 0.85, vSurf.y) * g;
        }`);
  };
  m.customProgramCacheKey = () => `plane-${kind}`;
  return lit(m);
}
export const paintOf = (map: THREE.Texture): THREE.MeshStandardMaterial => finish(new THREE.MeshStandardMaterial({ map }), "paint");
export const bareOf = (): THREE.MeshStandardMaterial => finish(new THREE.MeshStandardMaterial({ vertexColors: true }), "bare");
export const manyOf = (pile: Pile): THREE.MeshStandardMaterial => finish(new THREE.MeshStandardMaterial(), "many", pile);

const T = new THREE.Vector3(), R = new THREE.Quaternion(), T2 = new THREE.Vector3(), R2 = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1), M = new THREE.Matrix4(), A = new THREE.Vector3();
/** One plane's moving parts: its bones, put where its gear, flaps, fans, elevators and rudder are. */
export class Rig {
  readonly skeleton: THREE.Skeleton;
  private gear = -1;
  private flaps = -1;
  private spin = 0;
  constructor(private readonly model: PlaneModel) {
    const bones = model.bones.map(() => { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; return b; });
    this.skeleton = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()));
  }
  private hinge(i: number, angle: number, back = 0, down = 0): void {
    const b = this.model.bones[i]!, m = this.skeleton.bones[i]!.matrixWorld;
    T.fromArray(b.point!); m.makeTranslation(T.x, T.y - down, T.z - back).multiply(M.makeRotationAxis(A.fromArray(b.axis!), angle)).multiply(M.makeTranslation(-T.x, -T.y, -T.z));
  }
  /** gear 0 up … 1 down; flaps 0 … 1; how fast the fans turn (rad/s); elevator and rudder −1 … 1 */
  set(dt: number, gear: number, flaps: number, fan: number, elevator: number, rudder: number): void {
    const { bones, pose, poses } = this.model;
    if (gear !== this.gear) {
      this.gear = gear;
      const at = gear * (poses - 1), k = Math.min(poses - 2, Math.floor(at)), f = at - k;
      let g = 0;
      for (let i = 0; i < bones.length; i++) if (bones[i]!.name === "gear") {
        const o = (g++ * poses + k) * 7; T.fromArray(pose, o); R.fromArray(pose, o + 3); T2.fromArray(pose, o + 7); R2.fromArray(pose, o + 10);
        this.skeleton.bones[i]!.matrixWorld.compose(T.lerp(T2, f), R.slerp(R2, f), ONE);
      }
    }
    this.spin = (this.spin + fan * dt) % (Math.PI * 2);
    for (let i = 0; i < bones.length; i++) {
      const b = bones[i]!;
      if (b.name === "fan") this.hinge(i, this.spin);
      else if (b.name === "flap") { if (flaps !== this.flaps) this.hinge(i, -flaps * 0.62, flaps * (b.back ?? 0.55), flaps * (b.down ?? 0.12)); }
      else if (b.name === "elevator") this.hinge(i, elevator * 0.35);
      else if (b.name === "rudder") this.hinge(i, rudder * 0.35);
    }
    this.flaps = flaps;
  }
}
