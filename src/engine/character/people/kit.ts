import { BEARDS, SCALPS } from "./cuts";
import * as THREE from "three";
import { LIFT_IS, LIFT_WIDE } from "./scarf";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { fetchRetry } from "../../../world/real/fetchRetry";
import { FinePictures, type FineAbout } from "./fine";

/**
 * The people kit: every piece people are made of (bodies with faces and hands, clothes, headwear,
 * hair, shoes), made by tools/people/build.py. Read here; put together into a person by build.ts.
 *
 *   "N9PP" | u32 version | u32 header bytes | header JSON (padded to 4) | data
 *
 * Each piece's streams are meshoptimizer vertex buffers ([offset, bytes] into the data; the same bytes are
 * there once, whoever's they are), written as tools/people/squeeze.py says: places in whole steps from the
 * piece's lowest corner, normals as a place on an octahedron laid flat, moves as bytes (a move's step in metres
 * comes with it). They're unpacked when a piece is first worn, so loading doesn't stall.
 */

export type Sexed = "m" | "f";
type Span = [number, number];
/** how a piece's points move: metres a step, then where the bytes are */
type Moves = [number, number, number];

interface PieceHeader {
  name: string;
  sex: Sexed | "*";
  /** whose work it's made from (CREDITS.md); none: made for this game */
  by?: string;
  /** on what terms: CC0 or CC BY, nothing else ships */
  licence?: string;
  /** how many points */
  n: number;
  lo: [number, number, number];
  /** one step of its places, m */
  step: number;
  pos: Span;
  /** which way it faces (two bytes), and the slot (what colours it) */
  nrm: Span;
  /** in how many steps its places in a picture are counted, across and down */
  grid: [number, number];
  uv: Span;
  /** by number, the last again where there are fewer than four */
  bone: Span;
  /** of 255; the first is what the others leave */
  wgt: Span;
  flag?: Span;
  /** how much of the sky each point sees, how thin it is, how deep in a crease (63: all, thinnest, deepest) */
  shade?: Span;
  /** how each point of a face goes as it blinks, talks and smiles: shares of the lids' turn, the jaw's, a smile's way; and 127 on an eyeball (faces.mimes) */
  mime?: Span;
  /** how it moves for each shape a body can take (Header.shapes), those that move it */
  moves?: Record<string, Moves>;
  /** a headcloth: how it goes when an arm's lifted under it (scarf.ts): the first of its places among such points, then the moves and the turns of its normals, ahead and to the side */
  lift?: [number, Moves, Moves, Moves, Moves];
  /** one per way a face can differ */
  faces?: Moves[];
  /** how much hair grows at each point: the scalp, the beard, the moustache */
  paint?: Span;
  /** tied to the skin: which triangle of its nearest level (two bytes), and how much of its second and third corners, in 63rds */
  bind?: Span;
  /** how much cloth a texel of its picture is, in fiftieths of a millimetre (0: not cloth) */
  weave?: number;
  /** 1: its uv are places in the robe's own picture; 2: in the skin's; 3: metres along and across its hairs (and `flag` is how much hair there is, and how deep in it lies); none: in the clothes' */
  own?: number;
  /** which garments hide each point (one bit each) */
  cover?: Span;
  /** and those past the 31 there's room for in it */
  cover2?: Span;
  /** triangles for near, middle and far: offset, bytes, how many corners */
  lods: [number, number, number][];
  /** it is cut like another piece, point for point (which holds all the rest), and has only a picture of its own:
   * `at` takes a place in the other's to one in it (times the first two, plus the last two) */
  like?: string;
  /** which of the clothes' pictures it has */
  tile?: string;
  at?: [number, number, number, number];
}

interface Header {
  version: number;
  bones: string[];
  skeletons: Record<Sexed, { height: number; mime?: { eyes: [number, number, number][]; hinge: [number, number] }; p: [number, number, number][] }>;
  tiles: Record<string, [number, number, number, number]>;
  /** the ways a face can differ, and the shapes a body can take */
  ways: string[];
  shapes: string[];
  /** dyed cloth, skin and hair are stored as this share of their colour */
  neutral: number;
  /**
   * The robe's own picture (tools/people/tailor.py), one number a texel, `size` texels across and down,
   * three times over, one above the other: the bumps across, the bumps down, the shade (`bright`: what
   * one flat layer of cloth comes to in it).
   */
  robe?: { size: [number, number]; bright: number };
  /** how big the skin's picture is, texels */
  skin: [number, number];
  /** the garments' bits: the first 31 in `cover`, then those in `cover2` */
  covers?: Record<string, number>;
  /** a computer's larger picture of the clothes: where each is in it */
  fine?: FineAbout;
  /** (a phone's) what comes in a second file once the game runs, and what's worn in its place till then ("": nothing) */
  later?: Record<string, string>;
  parts: PieceHeader[];
}

/** A piece, unpacked. */
export interface Piece {
  name: string;
  sex: Sexed | "*";
  /** the picture it has, of the clothes' */
  tile?: string;
  n: number;
  pos: Float32Array;
  /** four bytes a point: the normal, and the slot */
  nrm: Int8Array;
  uv: Uint16Array;
  bone: Uint8Array;
  wgt: Uint8Array;
  flag: Uint8Array | null;
  shade: Uint8Array | null;
  mime: Int8Array | null;
  moves: ({ by: number; d: Int8Array } | null)[] | null;
  faces: { by: number; d: Int8Array }[] | null;
  paint: Uint8Array | null;
  /** a headcloth: which of the kit's lifts (`PeopleKit.lifts`) is its first point's; -1: none */
  lift: number;
  /** tied to the skin: three of its points a point (every fourth is spare), and how much of each, of 255 */
  bind: Uint16Array | null;
  bindw: Uint8Array | null;
  cover: Uint32Array | null;
  cover2: Uint32Array | null;
  /** how much cloth a texel of its picture is, in fiftieths of a millimetre */
  weave: number;
  /** whose picture its uv are places in: 0 the clothes', 1 the robe's own, 2 the skin's, 3 none (hair) */
  own: number;
  lods: Uint32Array[];
}

export interface KitTextures {
  /** clothes, hair and shoes: how light they are (they're dyed), their bumps, and where a second colour goes */
  colour: THREE.Texture;
  normal: THREE.Texture;
  mask: THREE.Texture;
  /** faces, hands, eyes, and the masks for the hair on them; and their bumps */
  skin?: THREE.Texture;
  skinNormal?: THREE.Texture;
  /** the robe's own (header.robe) */
  robe?: THREE.Texture;
  /** the clothes' in full, as they're wanted (a computer's) */
  fine?: FinePictures;
}

/** a place on an octahedron laid flat (two bytes, 128 the middle; 0, 0: none), as a direction, 127 long; the slot stays the fourth */
function facings(b: Uint8Array): Int8Array {
  const out = new Int8Array(b.buffer);
  for (let i = 0; i < b.length; i += 4) {
    const slot = b[i + 2]!, a = b[i]!, c = b[i + 1]!;
    let x = (a - 128) / 127, y = (c - 128) / 127;
    const z = 1 - Math.abs(x) - Math.abs(y);
    if (z < 0) { const u = (1 - Math.abs(y)) * (x >= 0 ? 1 : -1); y = (1 - Math.abs(x)) * (y >= 0 ? 1 : -1); x = u; }
    const l = a || c ? 127 / (Math.hypot(x, y, z) || 1) : 0;
    out[i] = Math.round(x * l); out[i + 1] = Math.round(y * l); out[i + 2] = Math.round(z * l); out[i + 3] = slot;
  }
  return out;
}

/** a point's bones as they're wanted: the one that counts for most first, none said twice, and shares that come to 255 */
function strongestFirst(bone: Uint8Array, wgt: Uint8Array): [Uint8Array, Uint8Array] {
  for (let i = 0; i < bone.length; i += 4) {
    wgt[i] = 255 - wgt[i + 1]! - wgt[i + 2]! - wgt[i + 3]!;
    for (let k = 1; k < 4; k++) {
      const b = bone[i + k]!, w = wgt[i + k]!;
      let j = k - 1;
      for (; j >= 0 && wgt[i + j]! < w; j--) { bone[i + j + 1] = bone[i + j]!; wgt[i + j + 1] = wgt[i + j]!; }
      bone[i + j + 1] = b; wgt[i + j + 1] = w;
    }
    for (let k = 1; k < 4; k++) if (!wgt[i + k]) bone[i + k] = 0;
  }
  return [bone, wgt];
}

/** which of the skin's points each is tied to, and how much, from the triangle and the shares of its corners (the lowest numbered
 *  counted the first: a triangle comes out of the file begun at any of them) */
function tied(b: Uint8Array, skin: Uint32Array): { bind: Uint16Array; bindw: Uint8Array } {
  const bind = new Uint16Array(b.length), bindw = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i += 4) {
    const t = (b[i]! | (b[i + 1]! << 8)) * 3, u = Math.round((b[i + 2]! / 63) * 255), v = Math.min(255 - u, Math.round((b[i + 3]! / 63) * 255));
    const first = skin[t]! < skin[t + 1]! ? (skin[t]! < skin[t + 2]! ? 0 : 2) : skin[t + 1]! < skin[t + 2]! ? 1 : 2;
    for (let k = 0; k < 3; k++) bind[i + k] = skin[t + ((first + k) % 3)]!;
    bindw[i] = 255 - u - v; bindw[i + 1] = u; bindw[i + 2] = v;
  }
  return { bind, bindw };
}

/** a file's header, and where its data starts */
function opened(buffer: ArrayBuffer): [Header, ArrayBuffer, number] {
  if (new TextDecoder().decode(new Uint8Array(buffer, 0, 4)) !== "N9PP") throw new Error("not a people file");
  const bytes = new DataView(buffer).getUint32(8, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 12, bytes))) as Header;
  if (header.version !== 2) throw new Error(`people file version ${header.version}`);
  return [header, buffer, 12 + bytes];
}

/** the clothes' picture, texels (pack.py ATLAS) */
const CLOTH = [4096, 2048] as const;
/** and a computer's (pack.py FINE) */
const FINE = [4096, 4096] as const;

export class PeopleKit {
  private readonly pieces = new Map<string, Piece>();
  private readonly moved = new Map<string, Piece>();
  /** what's said of each piece, and the data its spans are places in */
  private readonly at = new Map<string, { h: PieceHeader; data: Uint8Array }>();

  /** `fine`: its clothes' pictures are the larger ones (header.fine) */
  constructor(readonly header: Header, readonly buffer: ArrayBuffer, base: number, readonly textures: KitTextures | null, readonly fine = false) {
    const data = new Uint8Array(buffer, base);
    for (const h of header.parts) this.at.set(h.name, { h, data });
  }

  /** read a people.bin (the decoder must be ready: await MeshoptDecoder.ready) */
  static read(buffer: ArrayBuffer, textures: KitTextures | null, fine = false): PeopleKit {
    return new PeopleKit(...opened(buffer), textures, fine);
  }

  /** how many texels across and down its uv are places in (on a phone the picture is half that, and its uv the same) */
  get cloth(): readonly [number, number] {
    return this.fine ? this.header.fine!.size : CLOTH;
  }

  /** the pictures these are drawn with, of the clothes' */
  tiles(names: readonly string[]): string[] {
    return names.flatMap(n => this.at.get(n)?.h.tile ?? []);
  }

  /** more pieces, from a file made to go with this one (tied to its skin) */
  join(buffer: ArrayBuffer): void {
    this.joined.push(buffer);
    const [header, , base] = opened(buffer), data = new Uint8Array(buffer, base);
    for (const h of header.parts) if (!this.at.has(h.name)) { this.at.set(h.name, { h, data }); this.header.parts.push(h); }
    if (this.lifted) { this.lifted.dispose(); Object.assign(this.lifted.image, this.lifting()); this.lifted.needsUpdate = true; }
  }

  /** the files that came after it */
  readonly joined: ArrayBuffer[] = [];

  private lifted: THREE.DataTexture | null = null;
  /** How the headcloths go when an arm's lifted under them, as the shader takes it (scarf.ts): four texels a point. */
  get lifts(): THREE.DataTexture {
    if (this.lifted) return this.lifted;
    const { data, width, height } = this.lifting(), t = this.lifted = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.ByteType);
    // (three.js doesn't know this one by itself: the card was given nothing, and said nothing)
    t.internalFormat = "RGBA8_SNORM";
    t.needsUpdate = true;
    return t;
  }
  private lifting(): { data: Int8Array<ArrayBuffer>; width: number; height: number } {
    const all = [...this.at.values()].filter(({ h }) => h.lift), height = Math.max(1, Math.ceil((Math.max(0, ...all.map(({ h }) => h.lift![0] + h.n)) * 4) / LIFT_WIDE));
    const data = new Int8Array(LIFT_WIDE * height * 4), out = new Int8Array(65536 * 4);
    for (const { h, data: from } of all) for (let k = 0; k < 4; k++) {
      const [by, at, len] = h.lift![k + 1] as Moves, is = Math.round((by * 127 * 127) / LIFT_IS[(k % 2) as 0 | 1]);
      MeshoptDecoder.decodeVertexBuffer(new Uint8Array(out.buffer), h.n, 4, from.subarray(at, at + len));
      for (let i = 0; i < h.n; i++) { const o = ((h.lift![0] + i) * 4 + k) * 4; for (let c = 0; c < 3; c++) data[o + c] = out[i * 4 + c]!; data[o + 3] = is; }
    }
    return { data, width: LIFT_WIDE, height };
  }

  get names(): string[] {
    return this.header.parts.map(p => p.name);
  }

  /** there's something to draw for it: itself, or what's worn till it has come (a phone's `later`) */
  has(name: string): boolean {
    return this.at.has(name) || this.at.has(this.header.later?.[name] ?? "");
  }

  /** can somebody be given it: it's a piece here, or a haircut or a beard, which groom.ts grows on whoever wears it */
  wears(name: string): boolean {
    return this.at.has(name) || name in (this.header.later ?? {}) || name in SCALPS || name in BEARDS;
  }

  /** how many levels of detail the file has (the phones' leaves the nearest out) */
  get levels(): number {
    return this.header.parts[0]!.lods.length;
  }

  /** a piece; on a computer, with its places in the larger picture its clothes are in (fine.ts) */
  piece(called: string): Piece {
    const p = this.made(called), name = p.name, a = this.fine && p.tile && this.header.fine!.at[p.tile];
    if (!a) return p;
    let q = this.moved.get(name);
    if (!q) {
      const { from, size } = this.header.fine!, uv = new Uint16Array(p.uv.length), k = [a[6]! / a[2]!, a[7]! / a[3]!] as const;
      for (let i = 0; i < uv.length; i++) { const e = i & 1; uv[i] = Math.round((((p.uv[i]! / 65535) * from[e]! - a[e]!) * k[e]! + a[4 + e]!) / size[e]! * 65535); }
      this.moved.set(name, q = { ...p, uv, weave: Math.max(1, Math.round(p.weave / Math.sqrt(k[0] * k[1]))) });
    }
    return q;
  }

  private made(called: string): Piece {
    const name = this.at.has(called) ? called : this.header.later?.[called] || called, known = this.pieces.get(name);
    if (known) return known;
    const its = this.at.get(name);
    if (!its) throw new Error(`no piece ${name} in the people file`);
    const { h, data } = its, n = h.n;
    if (h.like) {
      const of = this.made(h.like), [ku, kv, u, v] = h.at!, uv = new Uint16Array(of.uv.length);
      for (let i = 0; i < uv.length; i += 2) {
        uv[i] = Math.round(of.uv[i]! * ku + u * 65535);
        uv[i + 1] = Math.round(of.uv[i + 1]! * kv + v * 65535);
      }
      const p: Piece = { ...of, name, tile: h.tile, uv, weave: h.weave ?? of.weave };
      this.pieces.set(name, p);
      return p;
    }
    const vertices = ([at, len]: Span, stride: number): Uint8Array => {
      const out = new Uint8Array(n * stride);
      MeshoptDecoder.decodeVertexBuffer(out, n, stride, data.subarray(at, at + len));
      return out;
    };
    const q = new Uint16Array(vertices(h.pos, 8).buffer);
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = h.lo[k]! + q[i * 4 + k]! * h.step;
    const uv = new Uint16Array(vertices(h.uv, 4).buffer);
    for (let i = 0; i < n * 2; i++) uv[i] = Math.min(65535, Math.round((uv[i]! / h.grid[i & 1]!) * 65535));
    const [bone, wgt] = strongestFirst(vertices(h.bone, 4), vertices(h.wgt, 4));
    const shade = h.shade ? vertices(h.shade, 4) : null;
    if (shade) for (let i = 0; i < shade.length; i++) shade[i] = Math.round((shade[i]! / 63) * 255);
    const moves = (m: Moves) => ({ by: m[0], d: new Int8Array(vertices([m[1], m[2]], 4).buffer) });
    const lods = h.lods.map(([at, len, count]) => {
      const out = new Uint8Array(count * 4);
      MeshoptDecoder.decodeIndexBuffer(out, count, 4, data.subarray(at, at + len));
      return new Uint32Array(out.buffer);
    });
    const p: Piece = {
      name, sex: h.sex, tile: h.tile, n, pos,
      nrm: facings(vertices(h.nrm, 4)),
      uv, bone, wgt,
      flag: h.flag ? vertices(h.flag, 4) : null,
      shade,
      mime: h.mime ? new Int8Array(vertices(h.mime, 4).buffer) : null,
      moves: h.moves ? this.header.shapes.map(k => (h.moves![k] ? moves(h.moves![k]!) : null)) : null,
      faces: h.faces ? h.faces.map(moves) : null,
      lift: h.lift ? h.lift[0] : -1,
      paint: h.paint ? vertices(h.paint, 4) : null,
      ...(h.bind ? tied(vertices(h.bind, 4), this.piece(`skin_${h.sex as Sexed}`).lods[0]!) : { bind: null, bindw: null }),
      cover: h.cover ? new Uint32Array(vertices(h.cover, 4).buffer) : null,
      cover2: h.cover2 ? new Uint32Array(vertices(h.cover2, 4).buffer) : null,
      weave: h.weave ?? 0,
      own: h.own ?? 0,
      lods,
    };
    this.pieces.set(name, p);
    return p;
  }
}

/** a picture's own copy of its pixels, closed and dropped */
export function letGo(t: THREE.Texture): void {
  (t.image as ImageBitmap | null)?.close?.();
  t.image = null;
}

/** the pictures' pixels again, for a graphics card that lost them */
const again: (() => void)[] = [];
if (typeof document !== "undefined") document.addEventListener("webglcontextrestored", () => { for (const f of again) f(); }, true);

/** One of the shared pictures. `size`: made this large as it's opened. `format`: only the numbers it holds are kept (cloth's colour has one, its bumps two). */
function picture(url: string, srgb: boolean, format: THREE.PixelFormat = THREE.RGBAFormat, size?: readonly [number, number]): Promise<THREE.Texture> {
  const pixels = () => fetchRetry(url)
    .then(r => (r.ok ? r.blob() : Promise.reject(new Error(`${r.status} ${url}`))))
    // (nothing premultiplied or colour-managed: these are numbers as much as pictures)
    .then(b => createImageBitmap(b, { premultiplyAlpha: "none", colorSpaceConversion: "none", ...(size ? { resizeWidth: size[0], resizeHeight: size[1], resizeQuality: "high" as const } : {}) }));
  return pixels()
    .then(image => {
      const t = new THREE.Texture(image);
      t.format = format;
      t.flipY = false;
      // The browser's own copy is let go once the graphics card has it: up to 34 MB a picture. (Should
      // the card lose it, it's fetched again, from the browser's cache; until then they're drawn without.)
      t.onUpdate = () => letGo(t);
      again.push(() => { pixels().then(i => { t.image = i; t.needsUpdate = true; }, (e: unknown) => console.warn("people:", e)); });
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.anisotropy = 4;
      t.needsUpdate = true;
      return t;
    });
}

/**
 * Fetch the kit: the whole of it, or the phones' lighter one (`small`: the pictures at half size). A computer has the clothes'
 * in a larger picture, soft at first and each in full once it's worn near (fine.ts). With `own`,
 * the player's own clothes whole besides (he's always seen close), as a kit of their own that shares the pictures.
 */
export async function loadKit(url: (file: string) => string, lite: boolean, small = lite, own = false): Promise<{ kit: PeopleKit; own: PeopleKit | null }> {
  const h = small ? "-half" : "", large = small ? undefined : FINE;
  const [bin, mine, colour, normal, mask, skin, skinNormal, robe] = await Promise.all([
    meshes(url(lite ? "people-lite.bin" : "people.bin")),
    // (without it he's as the crowd is)
    own ? meshes(url("people-own.bin")).catch((e: unknown) => { console.warn("the player's clothes:", e); return null; }) : null,
    picture(url(`colour${h}.webp`), false, THREE.RedFormat, large),
    picture(url(`normal${h}.webp`), false, THREE.RGFormat, large),
    picture(url(`mask${h}.webp`), false, THREE.RedFormat, large),
    picture(url(`skin${h}.webp`), true),
    picture(url(`skin-normal${h}.webp`), false, THREE.RGFormat),
    picture(url(`robe${h}.webp`), false, THREE.RedFormat),
    MeshoptDecoder.ready,
  ]);
  const pictures: KitTextures = { colour, normal, mask, skin, skinNormal, robe }, kit = PeopleKit.read(bin, pictures, !small), about = kit.header.fine;
  // (a browser that opens pictures only as large as they are does without)
  const full = [colour, normal, mask].every(t => (t.image as ImageBitmap).width === FINE[0]);
  if (!small && about && full) pictures.fine = new FinePictures(about, pictures, tile => url(`fine/${tile}.webp`));
  return { kit, own: mine && PeopleKit.read(mine, pictures, !small) };
}

/** a file of pieces */
export const meshes = (url: string): Promise<ArrayBuffer> => fetchRetry(url).then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`people: ${r.status}`))));
