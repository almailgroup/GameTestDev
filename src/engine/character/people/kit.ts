import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { fetchRetry } from "../../../world/real/fetchRetry";

/**
 * The people kit: every piece people are made of (bodies with faces and hands, clothes, headwear,
 * hair, shoes), made by tools/people/build.py. Read here; put together into a person by build.ts.
 *
 *   "N9PP" | u32 version | u32 header bytes | header JSON (padded to 4) | data
 *
 * Each piece's streams are meshoptimizer vertex buffers ([offset, bytes] into the data): positions as
 * 16-bit shares of the piece's box, normals and moves as bytes (a move's step in metres comes with it).
 * They're unpacked when a piece is first worn, so loading doesn't stall.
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
  size: [number, number, number];
  pos: Span;
  /** x, y, z and the slot (what colours it) */
  nrm: Span;
  uv: Span;
  bone: Span;
  wgt: Span;
  flag?: Span;
  /** how much of the sky each point sees, how thin it is, how deep in a crease (255: all, thinnest, deepest) */
  shade?: Span;
  /** how each point of a face goes as it blinks, talks and smiles: shares of the lids' turn, the jaw's, a smile's way; and 127 on an eyeball (faces.mimes) */
  mime?: Span;
  /** how it moves for each shape a body can take (Header.shapes), those that move it */
  moves?: Record<string, Moves>;
  /** one per way a face can differ */
  faces?: Moves[];
  /** how much hair grows at each point: the scalp, the beard, the moustache */
  paint?: Span;
  /** tied to the skin: three of its points and how much of each */
  bind?: Span;
  bindw?: Span;
  /** how much cloth a texel of its picture is, in fiftieths of a millimetre (0: not cloth) */
  weave?: number;
  /** 1: its uv are places in the robe's own picture; 2: in the skin's; 3: metres along and across its hairs (and `flag` is how much hair there is, and how deep in it lies); none: in the clothes' */
  own?: number;
  /** which garments hide each point (one bit each) */
  cover?: Span;
  /** triangles for near, middle and far: offset, bytes, how many corners */
  lods: [number, number, number][];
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
  /** the garments' bits in `cover` */
  covers?: Record<string, number>;
  parts: PieceHeader[];
}

/** A piece, unpacked. */
export interface Piece {
  name: string;
  sex: Sexed | "*";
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
  bind: Uint16Array | null;
  bindw: Uint8Array | null;
  cover: Uint32Array | null;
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
}

export class PeopleKit {
  private readonly pieces = new Map<string, Piece>();
  private readonly at = new Map<string, PieceHeader>();
  private readonly base: number;

  constructor(readonly header: Header, readonly buffer: ArrayBuffer, base: number, readonly textures: KitTextures | null) {
    this.base = base;
    for (const p of header.parts) this.at.set(p.name, p);
  }

  /** read a people.bin (the decoder must be ready: await MeshoptDecoder.ready) */
  static read(buffer: ArrayBuffer, textures: KitTextures | null): PeopleKit {
    const view = new DataView(buffer);
    if (new TextDecoder().decode(new Uint8Array(buffer, 0, 4)) !== "N9PP") throw new Error("not a people file");
    const bytes = view.getUint32(8, true);
    const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 12, bytes))) as Header;
    if (header.version !== 1) throw new Error(`people file version ${header.version}`);
    return new PeopleKit(header, buffer, 12 + bytes, textures);
  }

  get names(): string[] {
    return this.header.parts.map(p => p.name);
  }

  has(name: string): boolean {
    return this.at.has(name);
  }

  /** how many levels of detail the file has (the phones' leaves the nearest out) */
  get levels(): number {
    return this.header.parts[0]!.lods.length;
  }

  private vertices([at, len]: Span, n: number, stride: number): Uint8Array {
    const out = new Uint8Array(n * stride);
    MeshoptDecoder.decodeVertexBuffer(out, n, stride, new Uint8Array(this.buffer, this.base + at, len));
    return out;
  }

  piece(name: string): Piece {
    const known = this.pieces.get(name);
    if (known) return known;
    const h = this.at.get(name);
    if (!h) throw new Error(`no piece ${name} in the people file`);
    const n = h.n;
    const q = new Uint16Array(this.vertices(h.pos, n, 8).buffer);
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = h.lo[k]! + (q[i * 4 + k]! / 65535) * h.size[k]!;
    const moves = (m: Moves) => ({ by: m[0], d: new Int8Array(this.vertices([m[1], m[2]], n, 4).buffer) });
    const lods = h.lods.map(([at, len, count]) => {
      const out = new Uint8Array(count * 4);
      MeshoptDecoder.decodeIndexBuffer(out, count, 4, new Uint8Array(this.buffer, this.base + at, len));
      return new Uint32Array(out.buffer);
    });
    const p: Piece = {
      name, sex: h.sex, n, pos,
      nrm: new Int8Array(this.vertices(h.nrm, n, 4).buffer),
      uv: new Uint16Array(this.vertices(h.uv, n, 4).buffer),
      bone: this.vertices(h.bone, n, 4),
      wgt: this.vertices(h.wgt, n, 4),
      flag: h.flag ? this.vertices(h.flag, n, 4) : null,
      shade: h.shade ? this.vertices(h.shade, n, 4) : null,
      mime: h.mime ? new Int8Array(this.vertices(h.mime, n, 4).buffer) : null,
      moves: h.moves ? this.header.shapes.map(k => (h.moves![k] ? moves(h.moves![k]!) : null)) : null,
      faces: h.faces ? h.faces.map(moves) : null,
      paint: h.paint ? this.vertices(h.paint, n, 4) : null,
      bind: h.bind ? new Uint16Array(this.vertices(h.bind, n, 8).buffer) : null,
      bindw: h.bindw ? this.vertices(h.bindw, n, 4) : null,
      cover: h.cover ? new Uint32Array(this.vertices(h.cover, n, 4).buffer) : null,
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

/** One of the shared pictures. `format`: only the numbers it holds are kept (cloth's colour has one, its bumps two). */
function picture(url: string, srgb: boolean, format: THREE.PixelFormat = THREE.RGBAFormat): Promise<THREE.Texture> {
  const pixels = () => fetchRetry(url)
    .then(r => (r.ok ? r.blob() : Promise.reject(new Error(`${r.status} ${url}`))))
    // (nothing premultiplied or colour-managed: these are numbers as much as pictures)
    .then(b => createImageBitmap(b, { premultiplyAlpha: "none", colorSpaceConversion: "none" }));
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

/** Fetch the kit: the whole of it, or the phones' lighter one (`small`: the pictures at half size). */
export async function loadKit(url: (file: string) => string, lite: boolean, small = lite): Promise<PeopleKit> {
  const h = small ? "-half" : "";
  const [bin, colour, normal, mask, skin, skinNormal, robe] = await Promise.all([
    fetchRetry(url(lite ? "people-lite.bin" : "people.bin")).then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`people: ${r.status}`)))),
    picture(url(`colour${h}.webp`), false, THREE.RedFormat),
    picture(url(`normal${h}.webp`), false, THREE.RGFormat),
    picture(url(`mask${h}.webp`), false, THREE.RedFormat),
    picture(url(`skin${h}.webp`), true),
    picture(url(`skin-normal${h}.webp`), false, THREE.RGFormat),
    picture(url(`robe${h}.webp`), false, THREE.RedFormat),
    MeshoptDecoder.ready,
  ]);
  return PeopleKit.read(bin, { colour, normal, mask, skin, skinNormal, robe });
}
