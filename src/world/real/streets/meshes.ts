/**
 * The street builder's meshes: one for every flat surface (asphalt, paint, paving, sand, in the
 * game's road material, `roadLook.ts`), one for the concrete (bridges, piers, walls: casts shadows)
 * and one for the small stuff (kerbs, the sides of pavements and medians: doesn't). The materials
 * are made once and shared by every tile.
 */
import * as THREE from "three";
import { lit } from "../../env/shared";
import { ROAD_SPAN, roadCode, roadMaterial, roadTextures, Surface, surfaceOf } from "../../kuwait/roadLook";
import { type Poly, S } from "./poly";
import { H, KERB_W } from "./style";
import { drawCells, fileCells } from "../../../engine/core/cells";
import { TILE } from "../geo";

/** a tile's streets are drawn in this many squares a side */
const CELLS = 16;

const _c = new THREE.Color();
const colours = new Map<string, [number, number, number, number]>();
/** a colour's linear r, g, b and its surface kind (parsed once) */
function colourOf(c: string): [number, number, number, number] {
  let v = colours.get(c);
  if (!v) { _c.set(c); v = [_c.r, _c.g, _c.b, surfaceOf(_c)]; colours.set(c, v); }
  return v;
}

/** a growing array of numbers */
class Buf<T extends Float32Array | Uint8Array | Uint32Array | Int8Array> {
  n = 0;
  constructor(public a: T, private readonly make: (n: number) => T) {}
  reserve(k: number): void { if (this.n + k > this.a.length) { const b = this.make(Math.max(this.a.length * 2, this.n + k)); b.set(this.a); this.a = b; } }
  get view(): T { return this.a.subarray(0, this.n) as T; }
}
const f32 = (n: number) => new Buf(new Float32Array(n), m => new Float32Array(m));
const u8 = (n: number) => new Buf(new Uint8Array(n), m => new Uint8Array(m));
const u32 = (n: number) => new Buf(new Uint32Array(n), m => new Uint32Array(m));

/** where a flat mesh's geometry keeps how many corners each layer has, in turn (roadSkin.ts takes it apart by them) */
export const FLAT_LAYERS = "layers";

/** a mesh as plain arrays (what a worker hands back; `streetMesh` makes it a mesh): the flat surfaces (`road`, `s`, `idx`, `layers`) or solid things (`stripe`) */
export interface MeshArrays {
  name: string;
  pos: Float32Array;
  nor: Int8Array;
  col: Uint8Array;
  road?: Uint8Array;
  s?: Float32Array;
  stripe?: Float32Array;
  idx?: Uint32Array | Uint16Array;
  layers?: number[];
  /** its pieces (engine/core/cells.ts), when its index is filed by them */
  parts?: Float32Array;
  /** its bounds: x, y, z least, then most */
  box: [number, number, number, number, number, number];
  cast: boolean;
}

/** how a flat piece looks (roadLook.ts): its kind (else by its colour), its look (style.ts ageOf, pavingOf, bedOf), how far on along the band its pattern starts, how worn it is by braking at a place along it (0 … 1) */
export interface Finish { kind?: Surface; look?: number; along?: number; wear?: (s: number) => number }
const PLAINLY: Finish = {};

/** the flat surfaces, lowest layer first (drawn in that order, so far off the later one wins) */
export class FlatBuilder {
  private readonly pos = f32(1 << 15);
  private readonly col = u8(1 << 15);
  private readonly road = u8(1 << 15);
  private readonly s = f32(1 << 13);
  private readonly idx: Buf<Uint32Array>[] = [];
  constructor(n: number) { for (let i = 0; i < n; i++) this.idx.push(u32(1 << 13)); }
  triangles = 0;

  /** a convex polygon (y as stored), facing up, in a colour; `w`: its band's width (0: none); `f`: how it looks */
  add(p: Poly, layer: number, colour: string, w: number, f: Finish = PLAINLY): void {
    const v = p.v, n = v.length / S;
    if (n < 3) return;
    const [r, g, b, kind0] = colourOf(colour), wq = w > ROAD_SPAN || w <= 0 ? 0 : w;
    // (its widths in sixteenths of a metre where they fit, in quarters where they don't)
    const fine = wq > 0 && wq < 15.9, unit = fine ? 16 : 4, kind = roadCode(f.kind ?? kind0 as Surface, f.look ?? 0, fine), along = f.along ?? 0, wear = f.wear;
    const P = this.pos, Cc = this.col, R = this.road, Ss = this.s, I = this.idx[layer]!;
    const base = P.n / 3;
    P.reserve(n * 3); Cc.reserve(n * 3); R.reserve(n * 4); Ss.reserve(n); I.reserve((n - 2) * 3);
    const cr = Math.round(Math.min(1, r) * 255), cg = Math.round(Math.min(1, g) * 255), cb = Math.round(Math.min(1, b) * 255), w4 = Math.max(wq > 0 ? 1 : 0, Math.round(wq * unit));
    for (let i = 0; i < n; i++) {
      const o = i * S;
      P.a[P.n++] = v[o]!; P.a[P.n++] = v[o + 2]!; P.a[P.n++] = v[o + 1]!;
      Cc.a[Cc.n++] = cr; Cc.a[Cc.n++] = cg; Cc.a[Cc.n++] = cb;
      R.a[R.n++] = kind; R.a[R.n++] = wq > 0 ? Math.round(Math.max(0, Math.min(wq, v[o + 5]!)) * unit) : 0; R.a[R.n++] = w4; R.a[R.n++] = wear ? Math.round(255 * wear(v[o + 4]!)) : 0;
      Ss.a[Ss.n++] = v[o + 4]! + along;
    }
    // (anticlockwise in x, z is clockwise seen from above: wind it the other way to face up)
    for (let i = 1; i + 1 < n; i++) { I.a[I.n++] = base; I.a[I.n++] = base + i + 1; I.a[I.n++] = base + i; }
    this.triangles += n - 2;
  }

  arrays(name: string): MeshArrays | null {
    const nv = this.pos.n / 3;
    let ni = 0;
    for (const I of this.idx) ni += I.n;
    if (!ni) return null;
    const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    let o = 0;
    for (const I of this.idx) { idx.set(I.view, o); o += I.n; }
    const nor = new Int8Array(nv * 3);
    for (let i = 0; i < nv; i++) nor[i * 3 + 1] = 127;
    const pos = this.pos.view.slice();
    const layers = this.idx.map(I => I.n), parts = fileCells(idx, pos, TILE, CELLS, layers);
    return { name, pos, nor, col: this.col.view.slice(), road: this.road.view.slice(), s: this.s.view.slice(), idx, layers, parts, box: bounds(pos), cast: false };
  }
}

/** a kerb's edge to the road is rounded, as a cast one's is: its radius, m */
export const KERB_ROUND = 0.05;
/**
 * What a kerb's corners have for their stripe (other things: -1): how far along it they are, so its stones and
 * their paint are a metre each. A bare one's: that, less than nothing (from -10 on). A painted one's: that, and
 * how worn its paint is (0 fresh … 15 all but gone) in steps of WORN.
 */
export const WORN = 8192, bareStone = (s: number): number => -10 - s, paintedStone = (s: number, worn: number): number => s + worn * WORN;
/** how far a kerb's face goes down past the road's top, m: two roads that meet aren't always quite level */
export const KERB_FOOT = 0.15;

/** solid things: quads and triangles with their own (flat) normals, strips with shared (round) ones, colours, and kerbs' stones (their stripe: bareStone, paintedStone) */
export class SolidBuilder {
  private readonly pos = f32(1 << 14);
  private readonly nor = new Buf(new Int8Array(1 << 14), m => new Int8Array(m));
  private readonly col = u8(1 << 14);
  private readonly stripe = f32(1 << 12);
  private readonly idx = u32(1 << 13);
  triangles = 0;

  /** a corner of its own, to be shared by the faces round it (its normal of length 1): its number */
  corner(x: number, y: number, z: number, nx: number, ny: number, nz: number, colour: string, stripe = -1): number {
    const [r, g, b] = colourOf(colour);
    this.pos.reserve(3); this.nor.reserve(3); this.col.reserve(3); this.stripe.reserve(1);
    this.vert(x, y, z, Math.round(nx * 127), Math.round(ny * 127), Math.round(nz * 127), Math.round(Math.min(1, r) * 255), Math.round(Math.min(1, g) * 255), Math.round(Math.min(1, b) * 255), stripe);
    return this.pos.n / 3 - 1;
  }
  /** a quad between four of those, facing as `quad`'s does */
  face(a: number, b: number, c: number, d: number): void {
    const I = this.idx;
    I.reserve(6);
    I.a[I.n++] = a; I.a[I.n++] = b; I.a[I.n++] = c; I.a[I.n++] = a; I.a[I.n++] = c; I.a[I.n++] = d;
    this.triangles += 2;
  }

  private vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, r: number, g: number, b: number, st: number): void {
    const P = this.pos, N = this.nor, C = this.col, T = this.stripe;
    P.a[P.n++] = x; P.a[P.n++] = y; P.a[P.n++] = z;
    N.a[N.n++] = nx; N.a[N.n++] = ny; N.a[N.n++] = nz;
    C.a[C.n++] = r; C.a[C.n++] = g; C.a[C.n++] = b;
    T.a[T.n++] = st;
  }

  /** a quad a, b, c, d (each x, y, z), facing the way (b - a) × (d - a) points; stripes along: one per corner */
  quad(a: number[], b: number[], c: number[], d: number[], colour: string, stripe?: [number, number, number, number]): void {
    const ux = b[0]! - a[0]!, uy = b[1]! - a[1]!, uz = b[2]! - a[2]!, vx = d[0]! - a[0]!, vy = d[1]! - a[1]!, vz = d[2]! - a[2]!;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) return;
    nx = Math.round(nx / l * 127); ny = Math.round(ny / l * 127); nz = Math.round(nz / l * 127);
    const [r, g, bl] = colourOf(colour), R = Math.round(Math.min(1, r) * 255), G = Math.round(Math.min(1, g) * 255), B = Math.round(Math.min(1, bl) * 255);
    this.pos.reserve(12); this.nor.reserve(12); this.col.reserve(12); this.stripe.reserve(4);
    const s = stripe, i = this.pos.n / 3;
    this.vert(a[0]!, a[1]!, a[2]!, nx, ny, nz, R, G, B, s ? s[0] : -1);
    this.vert(b[0]!, b[1]!, b[2]!, nx, ny, nz, R, G, B, s ? s[1] : -1);
    this.vert(c[0]!, c[1]!, c[2]!, nx, ny, nz, R, G, B, s ? s[2] : -1);
    this.vert(d[0]!, d[1]!, d[2]!, nx, ny, nz, R, G, B, s ? s[3] : -1);
    this.face(i, i + 1, i + 2, i + 3);
  }

  tri(a: number[], b: number[], c: number[], colour: string): void {
    const ux = b[0]! - a[0]!, uy = b[1]! - a[1]!, uz = b[2]! - a[2]!, vx = c[0]! - a[0]!, vy = c[1]! - a[1]!, vz = c[2]! - a[2]!;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) return;
    nx = Math.round(nx / l * 127); ny = Math.round(ny / l * 127); nz = Math.round(nz / l * 127);
    const [r, g, bl] = colourOf(colour), R = Math.round(Math.min(1, r) * 255), G = Math.round(Math.min(1, g) * 255), B = Math.round(Math.min(1, bl) * 255);
    this.pos.reserve(9); this.nor.reserve(9); this.col.reserve(9); this.stripe.reserve(3); this.idx.reserve(3);
    const I = this.idx, i = this.pos.n / 3;
    I.a[I.n++] = i; I.a[I.n++] = i + 1; I.a[I.n++] = i + 2;
    this.vert(a[0]!, a[1]!, a[2]!, nx, ny, nz, R, G, B, -1);
    this.vert(b[0]!, b[1]!, b[2]!, nx, ny, nz, R, G, B, -1);
    this.vert(c[0]!, c[1]!, c[2]!, nx, ny, nz, R, G, B, -1);
    this.triangles += 1;
  }

  /** a box: centre, size (along its own x, y, z), turned by yaw about y */
  box(x: number, y: number, z: number, w: number, h: number, d: number, yaw: number, colour: string, faces = 0b111111): void {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const P = (lx: number, ly: number, lz: number) => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c];
    const a = w / 2, b = h / 2, e = d / 2;
    const v = [P(-a, -b, -e), P(a, -b, -e), P(a, b, -e), P(-a, b, -e), P(-a, -b, e), P(a, -b, e), P(a, b, e), P(-a, b, e)];
    const f: [number, number, number, number][] = [[1, 2, 6, 5], [4, 7, 3, 0], [3, 7, 6, 2], [0, 1, 5, 4], [5, 6, 7, 4], [0, 3, 2, 1]];
    // (+x, -x, +y, -y, +z, -z)
    f.forEach((q, i) => { if (faces & (1 << i)) this.quad(v[q[0]]!, v[q[1]]!, v[q[2]]!, v[q[3]]!, colour); });
  }

  get empty(): boolean { return this.pos.n === 0; }

  arrays(name: string, cast: boolean): MeshArrays | null {
    if (!this.pos.n) return null;
    const pos = this.pos.view.slice();
    const idx = this.pos.n / 3 > 65535 ? this.idx.view.slice() : new Uint16Array(this.idx.view), parts = fileCells(idx, pos, TILE, CELLS);
    return { name, pos, nor: this.nor.view.slice(), col: this.col.view.slice(), stripe: this.stripe.view.slice(), idx, parts, box: bounds(pos), cast };
  }
}

/** a mesh's bounds, from its corners */
function bounds(a: Float32Array): MeshArrays["box"] {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < a.length; i += 3) {
    const x = a[i]!, y = a[i + 1]!, z = a[i + 2]!;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  return [x0, y0, z0, x1, y1, z1];
}

/** a street mesh from its arrays (nothing's worked out here: the arrays are the geometry's own) */
export function streetMesh(a: MeshArrays): THREE.Mesh {
  const g = new THREE.BufferGeometry(), { flat, solid } = materials();
  g.setAttribute("position", new THREE.BufferAttribute(a.pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(a.nor, 3, true));
  g.setAttribute("color", new THREE.BufferAttribute(a.col, 3, true));
  if (a.road) g.setAttribute("aRoad", new THREE.BufferAttribute(a.road, 4));
  if (a.s) g.setAttribute("aRoadS", new THREE.BufferAttribute(a.s, 1));
  if (a.stripe) g.setAttribute("aStripe", new THREE.BufferAttribute(a.stripe, 1));
  if (a.idx) g.setIndex(new THREE.BufferAttribute(a.idx, 1));
  if (a.layers) g.userData[FLAT_LAYERS] = a.layers;
  // (the sphere from the box: three's own takes two passes over every point)
  g.boundingBox = new THREE.Box3(new THREE.Vector3(a.box[0], a.box[1], a.box[2]), new THREE.Vector3(a.box[3], a.box[4], a.box[5]));
  g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
  const m = new THREE.Mesh(g, a.layers ? flat : solid);
  m.name = a.name;
  m.castShadow = a.cast;
  m.receiveShadow = true;
  if (a.layers) m.renderOrder = 1;
  if (a.parts) drawCells(m, a.parts);
  return m;
}

let mats: { flat: THREE.Material; solid: THREE.Material } | null = null;
/** the materials every tile shares */
export function materials(): { flat: THREE.Material; solid: THREE.Material } {
  if (mats) return mats;
  // (the flat surfaces lie centimetres over the ground: drawn a little nearer, they don't flicker through it far off)
  const flat = roadMaterial({ offset: [-2, -4] });
  // (and the kerbs as much: the paving goes in under their tops, only 2 cm lower, and would show through them)
  const solid = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
  const before = solid.onBeforeCompile, key = solid.customProgramCacheKey;
  solid.onBeforeCompile = (sh, r) => {
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aStripe;\nvarying float vStripe;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvStripe = aStripe;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D uKerbTex;\nvarying float vStripe;")
      // (a kerb's edge, rounded by its light: its face's normal is level at its foot and half way up at the edge, its top's from there to upright at its back; both turned only within the curve)
      .replace("#include <normal_fragment_begin>", `#include <normal_fragment_begin>
        if (vStripe > -0.5 || vStripe < -9.0) {
          vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
          float y = max(dot(normal, up), 0.0);
          vec3 side = normal - up * y;
          float x = max(length(side), 1e-4), w = min(x, y) / (x + y), f = w / (0.7071 - 0.4142 * w);
          float turned = 0.7854 * clamp(1.0 - (1.0 - f) * (y > x ? ${((KERB_W - 0.0146) / KERB_ROUND).toFixed(2)} : ${((H.kerb + KERB_FOOT - 0.0146) / KERB_ROUND).toFixed(2)}), 0.0, 1.0);
          float a = y > x ? 1.5708 - turned : turned;
          normal = normalize(side / x * cos(a) + up * sin(a));
        }`)
      // (kerbs: stones a metre long, each its own shade, a joint between them; painted, one yellow, one black, the
      // paint chipped and rubbed away to the concrete, more at the edge where tyres scrape it)
      .replace("#include <color_fragment>", `#include <color_fragment>
        if (vStripe >= 0.0 || vStripe < -9.0) {
          float worn = vStripe < 0.0 ? 0.0 : floor(vStripe / ${WORN}.0), run = vStripe < 0.0 ? -10.0 - vStripe : vStripe - worn * ${WORN}.0;
          float px = fwidth(run), stone = floor(run), own = fract(sin(mod(stone, 977.0) * 12.9898) * 43758.5453), f = abs(fract(run) - 0.5);
          vec3 grit = texture2D(uKerbTex, vEnvWP.xz * 0.9 + vEnvWP.y * 0.7).rgb, soft = texture2D(uKerbTex, vEnvWP.xz * 0.11).rgb;
          vec3 bare = vec3(0.33, 0.31, 0.27) * (0.84 + 0.28 * own) * (0.82 + 0.4 * grit.r) * (0.86 + 0.28 * soft.b);
          if (vStripe >= 0.0) {
            float w = min(0.25, px * 0.5 + 0.004), black = 1.0 - smoothstep(0.25 - w, 0.25 + w, abs(fract(run * 0.5 - 0.25) - 0.5));
            float age = worn / 15.0;
            vec3 paint = mix(mix(vec3(0.62, 0.42, 0.03), vec3(0.56, 0.45, 0.16), age), mix(vec3(0.018), vec3(0.07, 0.068, 0.064), age), black);
            float gone = smoothstep(0.92 - 0.62 * age, 1.02 - 0.5 * age, grit.g * 0.5 + soft.b * 0.42 + grit.b * 0.2 + 0.1 * own);
            bare = mix(paint * (0.85 + 0.3 * grit.r), bare, gone * 0.9);
          }
          float gap = max(1.0 - smoothstep(0.004, 0.008 + px, 0.5 - f), 0.0) * min(1.0, 0.03 / (px + 1e-4));
          diffuseColor.rgb = bare * (1.0 - 0.55 * gap);
        }`);
    sh.uniforms.uKerbTex = { value: roadTextures().pack };
    before.call(solid, sh, r);
  };
  solid.customProgramCacheKey = () => `${key.call(solid)}|kerb`;
  mats = { flat, solid };
  return mats;
}

export { Surface };
