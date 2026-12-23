/**
 * The street builder's meshes: one for every flat surface (asphalt, paint, paving, sand, in the
 * game's road material, `roadLook.ts`), one for the concrete (bridges, piers, walls: casts shadows)
 * and one for the small stuff (kerbs, the sides of pavements and medians: doesn't). The materials
 * are made once and shared by every tile.
 */
import * as THREE from "three";
import { lit } from "../../env/shared";
import { ROAD_SPAN, roadMaterial, Surface, surfaceOf } from "../../kuwait/roadLook";
import { type Poly, S } from "./poly";
import { H, KERB_W } from "./style";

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
  /** its bounds: x, y, z least, then most */
  box: [number, number, number, number, number, number];
  cast: boolean;
}

/** the flat surfaces, lowest layer first (drawn in that order, so far off the later one wins) */
export class FlatBuilder {
  private readonly pos = f32(1 << 15);
  private readonly col = u8(1 << 15);
  private readonly road = u8(1 << 15);
  private readonly s = f32(1 << 13);
  private readonly idx: Buf<Uint32Array>[] = [];
  constructor(n: number) { for (let i = 0; i < n; i++) this.idx.push(u32(1 << 13)); }
  triangles = 0;

  /** a convex polygon (y as stored), facing up, in a colour; `w`: its band's width (0: none) */
  add(p: Poly, layer: number, colour: string, w: number): void {
    const v = p.v, n = v.length / S;
    if (n < 3) return;
    const [r, g, b, kind] = colourOf(colour), wq = w > ROAD_SPAN || w <= 0 ? 0 : w;
    const P = this.pos, Cc = this.col, R = this.road, Ss = this.s, I = this.idx[layer]!;
    const base = P.n / 3;
    P.reserve(n * 3); Cc.reserve(n * 3); R.reserve(n * 4); Ss.reserve(n); I.reserve((n - 2) * 3);
    const cr = Math.round(Math.min(1, r) * 255), cg = Math.round(Math.min(1, g) * 255), cb = Math.round(Math.min(1, b) * 255), w4 = Math.round(wq * 4);
    for (let i = 0; i < n; i++) {
      const o = i * S;
      P.a[P.n++] = v[o]!; P.a[P.n++] = v[o + 2]!; P.a[P.n++] = v[o + 1]!;
      Cc.a[Cc.n++] = cr; Cc.a[Cc.n++] = cg; Cc.a[Cc.n++] = cb;
      R.a[R.n++] = kind; R.a[R.n++] = wq > 0 ? Math.round(Math.max(0, Math.min(wq, v[o + 5]!)) * 4) : 0; R.a[R.n++] = w4; R.a[R.n++] = 0;
      Ss.a[Ss.n++] = v[o + 4]!;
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
    return { name, pos, nor, col: this.col.view.slice(), road: this.road.view.slice(), s: this.s.view.slice(), idx, layers: this.idx.map(I => I.n), box: bounds(pos), cast: false };
  }
}

/** a kerb's edge to the road is rounded, as a cast one's is: its radius, m; and what an unpainted kerb's corners have for their stripe (other things: -1) */
export const KERB_ROUND = 0.05, PLAIN = -2;
/** how far a kerb's face goes down past the road's top, m: two roads that meet aren't always quite level */
export const KERB_FOOT = 0.15;

/** solid things: quads and triangles with their own (flat) normals, strips with shared (round) ones, colours, and kerb paint (stripe ≥ 0: a metre yellow, a metre black) */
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
    return { name, pos, nor: this.nor.view.slice(), col: this.col.view.slice(), stripe: this.stripe.view.slice(), idx: this.pos.n / 3 > 65535 ? this.idx.view.slice() : new Uint16Array(this.idx.view), box: bounds(pos), cast };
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
      .replace("#include <common>", "#include <common>\nvarying float vStripe;")
      // (a kerb's edge, rounded by its light: its face's normal is level at its foot and half way up at the edge, its top's from there to upright at its back; both turned only within the curve)
      .replace("#include <normal_fragment_begin>", `#include <normal_fragment_begin>
        if (vStripe > -0.5 || vStripe < -1.5) {
          vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
          float y = max(dot(normal, up), 0.0);
          vec3 side = normal - up * y;
          float x = max(length(side), 1e-4), w = min(x, y) / (x + y), f = w / (0.7071 - 0.4142 * w);
          float turned = 0.7854 * clamp(1.0 - (1.0 - f) * (y > x ? ${((KERB_W - 0.0146) / KERB_ROUND).toFixed(2)} : ${((H.kerb + KERB_FOOT - 0.0146) / KERB_ROUND).toFixed(2)}), 0.0, 1.0);
          float a = y > x ? 1.5708 - turned : turned;
          normal = normalize(side / x * cos(a) + up * sin(a));
        }`)
      // (painted kerbs: a metre of the vertex's colour, a metre black; soft-edged so it doesn't shimmer far off)
      .replace("#include <color_fragment>", `#include <color_fragment>
        if (vStripe >= 0.0) {
          float fw = min(0.25, fwidth(vStripe) * 0.5 + 0.004), d = abs(fract(vStripe * 0.5 - 0.25) - 0.5);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02), 1.0 - smoothstep(0.25 - fw, 0.25 + fw, d));
        }`);
    before.call(solid, sh, r);
  };
  solid.customProgramCacheKey = () => `${key.call(solid)}|kerb`;
  mats = { flat, solid };
  return mats;
}

export { Surface };
