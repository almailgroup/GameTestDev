import * as THREE from "three";
import { Drape, HUNG, OFFSET } from "./cloak";
import { finenessAt, grownOf, hairKey, hairOf, hasHair, type HairJob } from "./groom";
import { HANGS, ROUND } from "./falls";
import { BAND_ROOM, bandOn, type Cloth } from "./neckline";
import { goldOn, GOLD_ROOM } from "./gold";
import type { PeopleKit, Piece, Sexed } from "./kit";
import { layCloth, layCord, layTail, hiddenAcross, mirrored, noCollar, seamAt, type Laid } from "./laid";
import { FLIPPED, SCARF_FLAG, STRAP } from "./scarf";
import { ON_STRAPS, seat } from "./seat";
import { front, nearest, ribbon, ROOM, Stance, strapsOf, TAUT, type Ground, type Line } from "./strap";

/**
 * Puts one person's mesh together from the kit: their body with their own face and build, and every
 * piece they wear, moved to fit it, as a single geometry (so a person is one draw call). What clothes
 * hide of the skin is left out.
 */

/** what the bits in a point's flag mean (tools/people) */
export const FLAG = { skirt: 1, face: 2 } as const;

/** What a person's mesh is made from (all of it plain data). */
export interface Figure {
  sex: Sexed;
  /** the pieces they wear, by name */
  parts: readonly string[];
  /** which photographed face (`faceTile`) */
  face: number;
  /** how their face differs from the average, one number (-1 … 1) per way (PeopleKit header `ways`) */
  ways: readonly number[];
  /** their build: how much of each of the shapes a body can take (PeopleKit header `shapes`), none for those not named */
  heavy: number;
  thin: number;
  muscle: number;
  /** a paunch, on whatever limbs */
  belly?: number;
  /** -1 narrow … 1 broad across the shoulders and ribs (a woman's hips too) */
  frame?: number;
  /** an old body, below the neck (the face's age is one of its ways) */
  aged?: number;
  /** how thick the hair on their head, their beard and their moustache stand off the skin, metres */
  hair: number;
  beard: number;
  tache: number;
  /** a girl: the kit's woman's body, and all that's worn on it, as straight as a child's (`straight`) */
  small?: boolean;
  /** a frock or a skirt cut shorter, over leggings: how much of what hangs below the waist is left, 0 … 1 */
  short?: number;
  /** a feast's gold on her hair, and which of its patterns (gold.ts) */
  gold?: number;
  /** how a man has his headcloth laid, past which way it's worn */
  laid?: Laid;
  /** a man's eyebrows, close by: how strong they are, 0 … 1, and which of the two shapes */
  brow?: readonly [much: number, second: boolean];
}

/** the photographed face of an old woman */
export const HER_OLD = 4;
/** a boy's face: one of her young ones (from here on: BOYS), laid out as his are, and the only sort with no beard's shadow in it */
export const BOYISH = 4;
const BOYS = ["face_f0", "face_f3", "face_f2"] as const;

/**
 * Where a face's photograph lies in the skin's picture. An old woman's is her own once the kit has one; till then
 * the old man's: the two heads are laid out alike, and lines and age spots are nobody's sex (the lips' colour, the
 * brows and any beard are painted apart from it).
 */
export function faceTile(tiles: Readonly<Record<string, readonly number[]>>, sex: Sexed, face: number): readonly number[] {
  return tiles[`face_${sex}${face}`] ?? (sex === "f" && face === HER_OLD ? tiles.face_m2 : sex === "m" && face >= BOYISH ? tiles[BOYS[face - BOYISH] ?? BOYS[0]] : undefined) ?? tiles[`face_${sex}0`]!;
}

/** every point's place moved by a share of a set of moves */
function shift(out: Float32Array, m: { by: number; d: Int8Array }, k: number, n: number): void {
  const s = m.by * k, d = m.d;
  if (!s) return;
  for (let i = 0, j = 0, o = 0; i < n; i++, j += 4, o += 3) {
    out[o] = out[o]! + d[j]! * s;
    out[o + 1] = out[o + 1]! + d[j + 1]! * s;
    out[o + 2] = out[o + 2]! + d[j + 2]! * s;
  }
}

export function moved(p: Piece, f: Figure, n: number, shapes: readonly string[]): Float32Array {
  const v = p.pos.slice(0, n * 3);
  p.moves?.forEach((m, k) => { if (m) shift(v, m, (f as unknown as Record<string, number | undefined>)[shapes[k]!] ?? 0, n); });
  if (p.faces) for (let k = 0; k < p.faces.length; k++) shift(v, p.faces[k]!, f.ways[k] ?? 0, n);
  return v;
}

const shaped = (p: Piece, f: Figure, n: number, shapes: readonly string[]): Float32Array => { const v = moved(p, f, n, shapes); if (f.small) childs(p, f, v, n); return v; };
/** what's cut shorter for a girl, from where, m, and how far down it comes then */
const SHORT = /^(dress_f|dress_f_shirt|skirt_f)$/, WAIST = 0.98;
const shortTo = (f: Figure, p: Piece): number => { let hem = 9; for (let i = 0; i < p.n; i++) hem = Math.min(hem, p.pos[i * 3 + 1]!); return WAIST - (WAIST - hem) * f.short!; };
/** a child's trunk, by height: how far it comes to either side of the middle, to the front and to the back, m (as tall as the kit's woman stands) */
const TRUNK = [[0.62, 0.160, 0.115, -0.080], [0.80, 0.150, 0.118, -0.076], [0.92, 0.146, 0.128, -0.080], [1.00, 0.140, 0.138, -0.064], [1.10, 0.134, 0.144, -0.046], [1.20, 0.131, 0.142, -0.042], [1.30, 0.134, 0.136, -0.050], [1.38, 0.146, 0.124, -0.085], [1.46, 0.150, 0.110, -0.095]] as const;
/** how much of what comes out past that is left (none of it, and what lies over something else came through it) */
const PAST = 0.28;
/**
 * A child's body is straight from the shoulders to the hips: what the kit's woman has out past such a trunk, and what she wears over
 * it, is drawn in to it, all of it alike, so cloth stays over skin.
 */
function straight(v: Float32Array, n: number): void {
  for (let i = 0; i < n; i++) {
    const x = v[i * 3]!, y = v[i * 3 + 1]!, z = v[i * 3 + 2]!;
    // (not her neck, nor her arms, which are straight out to the sides; a skirt widens again below the hips)
    const by = smooth(0.62, 0.86, y) * smooth(1.46, 1.38, y) * (1 - smooth(0.155, 0.215, Math.abs(x)) * smooth(1.10, 1.24, y));
    if (by <= 0) continue;
    let k = 0;
    while (k + 2 < TRUNK.length && y > TRUNK[k + 1]![0]) k++;
    const a = TRUNK[k]!, b = TRUNK[k + 1]!, t = Math.min(1, Math.max(0, (y - a[0]) / (b[0] - a[0]))), at = (c: 1 | 2 | 3) => a[c] + (b[c] - a[c]) * t;
    const mid = (at(2) + at(3)) / 2, dx = x / at(1), dz = (z - mid) / ((at(2) - at(3)) / 2), r = Math.hypot(dx, dz);
    if (r <= 1) continue;
    const to = 1 + ((1 + (r - 1) * PAST) / r - 1) * by;
    v[i * 3] = x * to; v[i * 3 + 2] = mid + (z - mid) * to;
  }
}
/** a girl's clothes: drawn in as she is, a frock or a skirt as short as hers, and a cardigan over all of it, not in it */
function childs(p: Piece, f: Figure, v: Float32Array, n: number): void {
  straight(v, n);
  if (f.short && SHORT.test(p.name)) for (let i = 0; i < n; i++) if (v[i * 3 + 1]! < WAIST) v[i * 3 + 1] = WAIST - (WAIST - v[i * 3 + 1]!) * f.short;
  // (drawn in, a top lay as far out as the cardigan over it, and came through at the neck and under the arms)
  if (p.name === "cardigan_f") for (let i = 0; i < n; i++) { const by = 0.010 * smooth(0.62, 0.5, Math.abs(v[i * 3]!)); for (let c = 0; c < 3; c++) v[i * 3 + c] = v[i * 3 + c]! + (p.nrm[i * 4 + c]! / 127) * by; }
}

/** how many of a piece's points a level uses (they're in order: the far level's first) */
const reach = new WeakMap<Uint32Array, number>();
function pointsOf(ix: Uint32Array): number {
  let n = reach.get(ix);
  if (n === undefined) {
    n = 0;
    for (const i of ix) if (i >= n) n = i + 1;
    reach.set(ix, n);
  }
  return n;
}

/** the points of a piece that are at the same place (it's split where its picture is), as one number each */
const places = new WeakMap<Piece, Uint32Array>();
function placesOf(p: Piece): Uint32Array {
  let out = places.get(p);
  if (!out) {
    out = new Uint32Array(p.n);
    const seen = new Map<string, number>();
    for (let i = 0; i < p.n; i++) {
      const k = `${Math.round(p.pos[i * 3]! * 2e4)},${Math.round(p.pos[i * 3 + 1]! * 2e4)},${Math.round(p.pos[i * 3 + 2]! * 2e4)}`;
      let j = seen.get(k);
      if (j === undefined) seen.set(k, (j = i));
      out[i] = j;
    }
    places.set(p, out);
  }
  return out;
}

/** how the faces round each place of a piece look, on average (three numbers a place, 1 long) */
function facing(v: Float32Array, ix: Uint32Array, at: Uint32Array, n: number): Float32Array {
  const out = new Float32Array(n * 3);
  for (let i = 0; i < ix.length; i += 3) {
    const a = ix[i]! * 3, b = ix[i + 1]! * 3, c = ix[i + 2]! * 3;
    const px = v[b]! - v[a]!, py = v[b + 1]! - v[a + 1]!, pz = v[b + 2]! - v[a + 2]!;
    const qx = v[c]! - v[a]!, qy = v[c + 1]! - v[a + 1]!, qz = v[c + 2]! - v[a + 2]!;
    const x = py * qz - pz * qy, y = pz * qx - px * qz, z = px * qy - py * qx;
    for (let k = 0; k < 3; k++) {
      const j = at[ix[i + k]!]! * 3;
      out[j] = out[j]! + x; out[j + 1] = out[j + 1]! + y; out[j + 2] = out[j + 2]! + z;
    }
  }
  for (let j = 0; j < out.length; j += 3) {
    const l = Math.hypot(out[j]!, out[j + 1]!, out[j + 2]!) || 1;
    out[j] = out[j]! / l; out[j + 1] = out[j + 1]! / l; out[j + 2] = out[j + 2]! / l;
  }
  return out;
}
const asMade = new WeakMap<Uint32Array, Float32Array>();
/**
 * A piece's normals (four bytes a point, from `o` in `out`) turned as far as the faces round them were by
 * moving its points to `v`: a big nose or a belly is only seen by its light.
 */
function turned(p: Piece, ix: Uint32Array, v: Float32Array, n: number, out: Int8Array, o: number): void {
  const at = placesOf(p);
  let was = asMade.get(ix);
  if (!was) asMade.set(ix, (was = facing(p.pos, ix, at, p.n)));
  const is = facing(v, ix, at, p.n);
  for (let i = 0; i < n; i++) {
    const j = at[i]! * 3;
    const x = p.nrm[i * 4]! / 127 + is[j]! - was[j]!, y = p.nrm[i * 4 + 1]! / 127 + is[j + 1]! - was[j + 1]!, z = p.nrm[i * 4 + 2]! / 127 + is[j + 2]! - was[j + 2]!;
    const l = 127 / (Math.hypot(x, y, z) || 1), q = (o + i) * 4;
    out[q] = Math.round(x * l); out[q + 1] = Math.round(y * l); out[q + 2] = Math.round(z * l);
  }
}

/** Glasses worn with a headcloth: the arms go in under it, instead of lying over it. */
function underCloth(v: Float32Array, n: number): void {
  let front = -Infinity;
  for (let i = 0; i < n; i++) front = Math.max(front, v[i * 3 + 2]!);
  for (let i = 0; i < n; i++) v[i * 3] = v[i * 3]! * (1 - 0.3 * Math.min(1, Math.max(0, (front - 0.035 - v[i * 3 + 2]!) / 0.04)));
}

/** how high the middle of someone's mouth is, as their body rests: as far below the eyes on everyone */
export function mouthOf(eyes: Piece): number {
  let y = 0, n = 0;
  // (not the teeth, which are in the same piece near by)
  for (let i = 0; i < eyes.n; i++) if (!eyes.mime || eyes.mime[i * 4 + 3]! > 64) { y += eyes.pos[i * 3 + 1]!; n++; }
  return y / n - 0.058;
}
/** Is a point of the skin round the mouth (`mouth`: how high that is)? */
export const atMouth = (p: Piece, i: number, mouth: number): boolean => p.pos[i * 3 + 2]! > 0.055 && Math.abs(p.pos[i * 3]!) < 0.05 && Math.abs(p.pos[i * 3 + 1]! - mouth) < 0.022;

/** What a face's moves turn about, as this one has them (the geometry's `aMime`): the middles of the left and the right eye, and where the jaw hangs. */
export interface MimeAbout { eyes: [THREE.Vector3, THREE.Vector3]; /** y, z */ hinge: [number, number] }
/** how far each way a face can differ takes each eye (three numbers an eye, a way), of a piece of eyes */
const eyesGo = new WeakMap<Piece, Float32Array>();
export function mimeOf(kit: PeopleKit, f: Pick<Figure, "sex" | "ways">): MimeAbout | null {
  const about = kit.header.skeletons[f.sex].mime, p = kit.piece(`eyes_${f.sex}`);
  if (!about || !p.mime) return null;
  let go = eyesGo.get(p);
  if (!go) {
    go = new Float32Array((p.faces?.length ?? 0) * 6);
    const count = [0, 0];
    for (let i = 0; i < p.n; i++) if (p.mime[i * 4 + 3]! > 64) count[p.pos[i * 3]! > 0 ? 0 : 1]!++;
    p.faces?.forEach((m, k) => {
      for (let i = 0; i < p.n; i++) if (p.mime![i * 4 + 3]! > 64) {
        const s = p.pos[i * 3]! > 0 ? 0 : 1;
        for (let c = 0; c < 3; c++) go![k * 6 + s * 3 + c]! += (m.d[i * 4 + c]! * m.by) / count[s]!;
      }
    });
    eyesGo.set(p, go);
  }
  const eyes = [0, 1].map(s => {
    const v = new THREE.Vector3(...about.eyes[s]!);
    for (let k = 0; k * 6 < go!.length; k++) { const w = f.ways[k] ?? 0, o = k * 6 + s * 3; v.x += go![o]! * w; v.y += go![o + 1]! * w; v.z += go![o + 2]! * w; }
    return v;
  }) as [THREE.Vector3, THREE.Vector3];
  return { eyes, hinge: about.hinge };
}

/** how far covered skin and cloth is drawn in under what covers it, m */
const DRAWN_IN = 0.006;
/** how much of the sky gets in under there */
const COVERED = 0.35;
/** and under a headcloth, which lifts with an arm and lets it be seen: a robe's armpit was a black tear */
const UNDER_SCARF = 0.85;
/**
 * Down to the shins in a robe the legs are drawn (its hem swings up off them), but slimmer the
 * further up they are, m: the cloth hangs straighter than a leg bends, and a calf swung back in a
 * stride came out through the back of it.
 */
const IN_ROBE = 0.024;
const smooth = (from: number, to: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - from) / (to - from))); return t * t * (3 - 2 * t); };
/** What's thrown back over the shoulders lies on them, and on a cloak as thick as the bisht, not in them: out from the back and the shoulders (an arm let down brought a shoulder out through it). */
function overCloak(v: Float32Array, n: number, much: number): void {
  for (let i = 0; i < n; i++) {
    const x = v[i * 3]!, y = v[i * 3 + 1]!, z = v[i * 3 + 2]!, by = much * (1 - smooth(1.50, 1.62, y)) * (1 - smooth(0, 0.05, z)), r = Math.hypot(x, z - 0.04) || 1;
    v[i * 3] = x + (x / r) * by;
    v[i * 3 + 1] = y + by * 0.5 * smooth(0.10, 0.2, Math.abs(x)) * smooth(1.3, 1.42, y);
    v[i * 3 + 2] = z + ((z - 0.04) / r) * by;
  }
}

/** how much further in than a cloak's own folds go what's worn under it hangs, m */
const UNDER_CLOAK = 0.012;
const ROBES = ["dishdasha", "abaya", "abaya_wide", "abaya_open", "abaya_ras", "bisht", "dress_f", "dress_f_shirt", "skirt_f", "saree_f", "kameez_m", "kameez_f", "kurta_m", "lungi_m"];

/** some of the garments, by their bits in the kit's `covers`: 31 in the first number, those after them in the second */
type Garments = [number, number];
const addTo = (g: Garments, bit: number | undefined): void => { if (bit !== undefined) g[bit < 31 ? 0 : 1] |= 1 << (bit < 31 ? bit : bit - 31); };
const without = (a: Garments, b: Garments): Garments => [a[0] & ~b[0], a[1] & ~b[1]];
/** those of `g` that hide a point */
const over = (p: Piece, i: number, g: Garments): Garments => [p.cover ? p.cover[i]! & g[0] : 0, p.cover2 ? p.cover2[i]! & g[1] : 0];

/**
 * Which points of a piece can't be seen for what's worn over it: hidden by any of it, and `rings` rings
 * of points in from where that ends (a cuff needs an arm under its edge). 2: hidden; 1: covered, but
 * near enough to an edge to be drawn.
 */
function hiddenBy(p: Piece, ix: Uint32Array, worn: Garments, rings: number, scarves: Garments = [0, 0], mouth = 0, cut: { y: number; by: Garments } | null = null): Uint8Array | null {
  if (!(p.cover && worn[0]) && !(p.cover2 && worn[1])) return null;
  const at = placesOf(p), hide = new Uint8Array(p.n);
  const shown = scarves[0] || scarves[1] ? without(worn, scarves) : null;
  let any = false;
  for (let i = 0; i < p.n; i++) {
    let w = shown && atMouth(p, i, mouth) ? shown : worn;
    // (nor does a shorter skirt hide what's below its hem)
    if (cut && p.pos[i * 3 + 1]! < cut.y) w = without(w, cut.by);
    const by = over(p, i, w);
    if (by[0] || by[1]) { hide[at[i]!] = 1; any = true; }
  }
  if (!any) return null;
  const under = hide.slice();
  for (let r = 0; r < rings; r++) {
    const edge = hide.slice();
    for (let i = 0; i < ix.length; i += 3) {
      const a = at[ix[i]!]!, b = at[ix[i + 1]!]!, c = at[ix[i + 2]!]!;
      if (!hide[a] || !hide[b] || !hide[c]) edge[a] = edge[b] = edge[c] = 0;
    }
    hide.set(edge);
  }
  for (let i = p.n - 1; i >= 0; i--) hide[i] = under[at[i]!]! + hide[at[i]!]!;
  return hide;
}

/**
 * The net a person's robe hangs on (cloak.ts), or null if they don't wear one: from the robe and the legs
 * as this body has them. `cols` round, `rows` down.
 */
export function drapeOf(kit: PeopleKit, f: Figure, cols: number, rows: number): Drape | null {
  const robe = f.parts.find(n => HUNG.has(n) && kit.has(n));
  if (!robe) return null;
  const p = kit.piece(robe);
  const points = (q: Piece) => ({ pos: shaped(q, f, q.n, kit.header.shapes), bone: q.bone, wgt: q.wgt, n: q.n, triangles: q.lods[0]! });
  return new Drape(kit, f.sex, cols, rows, points(p), [`skin_${f.sex}`, ...f.parts.filter(n => !HUNG.has(n) && kit.has(n))].map(n => points(kit.piece(n))));
}

type Stream = Float32Array | Int8Array | Uint8Array | Int16Array | Uint16Array;

/**
 * Cloth that hangs has to bend round a shin, which a robe's triangles are too big for (the further levels'
 * most of all): any side longer than the net's own threads is halved, and halved again, each new point
 * lying on the net between its two ends. The streams are made longer, `index` is changed; gives how many
 * points there are now.
 */
function finer(streams: [string, Stream, number, boolean][], index: number[], total: number, d: Drape): number {
  const at = (n: string) => streams.findIndex(s => s[0] === n), H = at("aHang"), B = at("skinIndex"), W = at("skinWeight");
  const tall = d.top - d.hem, round = 2 * Math.PI * 0.2, most = Math.max(tall / (d.rows - 1), round / d.cols) * 1.25;
  // each new point: its two ends
  const ends: [number, number][] = [], halves = new Map<number, number>();
  const hang = streams[H]![1];
  const u: number[] = [], v: number[] = [], on: boolean[] = [];
  for (let i = 0; i < total; i++) { u.push(hang[i * 4]! / 65535); v.push(hang[i * 4 + 1]! / 65535); on.push(hang[i * 4 + 2]! > 0); }
  const between = (a: number, b: number) => { let x = b - a; x -= Math.round(x); const m = a + x / 2; return m - Math.floor(m); };
  let work = index.slice();
  for (let pass = 0; pass < 5; pass++) {
    halves.clear();
    const half = (a: number, b: number): number => {
      if (!on[a] || !on[b]) return -1;
      let du = Math.abs(u[a]! - u[b]!);
      if (du > 0.5) du = 1 - du;
      if (Math.hypot(du * round, (v[a]! - v[b]!) * tall) < most) return -1;
      const k = Math.min(a, b) * 65536 + Math.max(a, b);
      let m = halves.get(k);
      if (m === undefined) {
        halves.set(k, m = total + ends.length);
        ends.push([a, b]);
        u.push(between(u[a]!, u[b]!)); v.push((v[a]! + v[b]!) / 2); on.push(true);
      }
      return m;
    };
    const out: number[] = [];
    for (let i = 0; i < work.length; i += 3) {
      const a = work[i]!, b = work[i + 1]!, c = work[i + 2]!, x = half(a, b), y = half(b, c), z = half(c, a), n = +(x >= 0) + +(y >= 0) + +(z >= 0);
      if (!n) out.push(a, b, c);
      else if (n === 3) out.push(a, x, z, x, b, y, z, y, c, x, y, z);
      // (one or two sides halved: cut from there to the corner across, or to the other half)
      else if (n === 1) { if (x >= 0) out.push(a, x, c, x, b, c); else if (y >= 0) out.push(b, y, a, y, c, a); else out.push(c, z, b, z, a, b); }
      else if (x < 0) out.push(c, z, y, a, b, y, a, y, z);
      else if (y < 0) out.push(a, x, z, x, b, c, x, c, z);
      else out.push(b, y, x, c, a, x, c, x, y);
    }
    const same = out.length === work.length;
    work = out;
    if (same) break;
  }
  if (!ends.length) return total;
  const n = total + ends.length;
  streams.forEach((s, k) => {
    const [, old, size] = s, a = s[1] = new (old.constructor as new (n: number) => Stream)(n * size), whole = !(old instanceof Float32Array);
    a.set(old);
    ends.forEach(([p, q], e) => {
      const o = (total + e) * size;
      if (k === B || k === W) return;
      for (let c = 0; c < size; c++) { const m = (a[p * size + c]! + a[q * size + c]!) / 2; a[o + c] = whole ? Math.round(m) : m; }
      if (k === H) a[o] = Math.round(u[total + e]! * 65535);
      // (a kind is one or the other's, not between)
      if (s[0] === "aMeta") for (let c = 0; c < size; c++) a[o + c] = a[p * size + c]!;
    });
  });
  // the bones both ends follow, the four that count for most
  const bone = streams[B]![1], wgt = streams[W]![1];
  ends.forEach(([p, q], e) => {
    const sum = new Map<number, number>();
    for (const i of [p, q]) for (let c = 0; c < 4; c++) { const w = wgt[i * 4 + c]!; if (w) sum.set(bone[i * 4 + c]!, (sum.get(bone[i * 4 + c]!) ?? 0) + w); }
    const best = [...sum].sort((x, y) => y[1] - x[1]).slice(0, 4), all = best.reduce((x, y) => x + y[1], 0), o = (total + e) * 4;
    let left = 255;
    // (the strongest takes what rounding leaves over)
    for (let c = best.length - 1; c >= 0; c--) { bone[o + c] = best[c]![0]; left -= wgt[o + c] = c ? Math.round((best[c]![1] / all) * 255) : left; }
  });
  index.length = 0;
  for (const i of work) index.push(i);
  return n;
}

/** Which of a carried piece's triangles are the kit's own strap (what's long and goes over the shoulder), and a point of that to colour another like. */
const SHOULDER = 1.46;
const splits = new WeakMap<Piece, Uint8Array>();
function kitStrap(p: Piece, left: ArrayLike<number>): { rest: number[]; like: number } {
  let is = splits.get(p);
  if (!is) {
    const at = placesOf(p), of = Uint32Array.from({ length: p.n }, (_, i) => i), top = (i: number): number => { while (of[i] !== i) i = of[i] = of[of[i]!]!; return i; };
    for (let i = 0; i < p.n; i++) of[top(i)] = top(at[i]!);
    for (const l of p.lods) for (let t = 0; t < l.length; t += 3) { of[top(l[t + 1]!)] = top(l[t]!); of[top(l[t + 2]!)] = top(l[t]!); }
    const box = new Map<number, number[]>();
    for (let i = 0; i < p.n; i++) {
      const b = box.get(top(i)) ?? [9, 9, 9, -9, -9, -9];
      for (let c = 0; c < 3; c++) { b[c] = Math.min(b[c]!, p.pos[i * 3 + c]!); b[c + 3] = Math.max(b[c + 3]!, p.pos[i * 3 + c]!); }
      box.set(top(i), b);
    }
    is = Uint8Array.from({ length: p.n }, (_, i) => { const b = box.get(top(i))!; return b[4]! > SHOULDER && Math.hypot(b[3]! - b[0]!, b[4]! - b[1]!, b[5]! - b[2]!) > 0.15 ? 1 : 0; });
    splits.set(p, is);
  }
  const rest: number[] = [];
  let like = 0;
  for (let t = 0; t < left.length; t += 3) if (is[left[t]!]) like = left[t]!; else rest.push(left[t]!, left[t + 1]!, left[t + 2]!);
  return { rest, like };
}

/** Is there a scarf over a place on the body, out along `n`? */
function isUnder(g: Ground, p: readonly number[], n: readonly number[]): boolean {
  const A = g.at;
  for (let t = 0; t < g.tris.length; t += 3) {
    const a = g.tris[t]! * 3, b = g.tris[t + 1]! * 3, c = g.tris[t + 2]! * 3, ax = A[a]! - p[0]!, ay = A[a + 1]! - p[1]!, az = A[a + 2]! - p[2]!;
    if (ax * ax + ay * ay + az * az > 0.04) continue;
    const ux = A[b]! - A[a]!, uy = A[b + 1]! - A[a + 1]!, uz = A[b + 2]! - A[a + 2]!, vx = A[c]! - A[a]!, vy = A[c + 1]! - A[a + 1]!, vz = A[c + 2]! - A[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, det = nx * n[0]! + ny * n[1]! + nz * n[2]!;
    if (Math.abs(det) < 1e-12) continue;
    const far = (nx * ax + ny * ay + nz * az) / det;
    if (far < -0.03 || far > 0.12) continue;
    const px = far * n[0]! - ax, py = far * n[1]! - ay, pz = far * n[2]! - az, qx = py * n[2]! - pz * n[1]!, qy = pz * n[0]! - px * n[2]!, qz = px * n[1]! - py * n[0]!;
    const v = (ux * qx + uy * qy + uz * qz) / det, u = -(vx * qx + vy * qy + vz * qz) / det;
    if (u > -0.01 && v > -0.01 && u + v < 1.01) return true;
  }
  return false;
}

/**
 * What each step of a strap goes with: the cloth it lies on, all of its breadth together (one edge going with an arm and the
 * other not, it was a plate a hand wide); where it hangs free, something between what it goes with at either end of that.
 */
function goesWith(line: Line, ground: Ground, bone: Uint8Array, wgt: Uint8Array, bag: number, arms: ReadonlySet<number>): { bone: Uint8Array; wgt: Uint8Array } {
  const n = line.p.length, sums: (Map<number, number> | null)[] = line.p.map(p => {
    const on = nearest(ground, p);
    if (on.far > 0.05) return null;
    const sum = new Map<number, number>();
    for (let e = 0; e < 3; e++) { const i = ground.tris[on.t + e]!; for (let c = 0; c < 4; c++) if (wgt[i * 4 + c]) sum.set(bone[i * 4 + c]!, (sum.get(bone[i * 4 + c]!) ?? 0) + (on.k[e]! * wgt[i * 4 + c]!) / 255); }
    return sum;
  });
  const held = new Map<number, number>();
  for (let c = 0; c < 4; c++) if (wgt[bag * 4 + c]) held.set(bone[bag * 4 + c]!, wgt[bag * 4 + c]! / 255);
  if (!line.loop) for (const e of [0, n - 1]) sums[e] ??= held;
  const mix = (a: Map<number, number>, b: Map<number, number>, k: number) => { const m = new Map<number, number>(); for (const [i, w] of a) m.set(i, w * (1 - k)); for (const [i, w] of b) m.set(i, (m.get(i) ?? 0) + w * k); return m; };
  const at = (i: number) => (line.loop ? (i + n * 4) % n : Math.min(n - 1, Math.max(0, i)));
  const full = sums.map((s, i) => {
    if (s) return s;
    let a = 1, b = 1;
    while (a < n && !sums[at(i - a)]) a++;
    while (b < n && !sums[at(i + b)]) b++;
    return mix(sums[at(i - a)] ?? held, sums[at(i + b)] ?? held, a / (a + b));
  });
  const out = { bone: new Uint8Array(n * 4), wgt: new Uint8Array(n * 4) };
  full.forEach((s, i) => {
    let m = mix(mix(full[at(i - 1)]!, full[at(i + 1)]!, 0.5), s, 0.5);
    // (and never so much with an arm that it's lifted off the shoulder)
    let arm = 0;
    for (const [b, w] of m) if (arms.has(b)) arm += w;
    if (arm > 0.35) m = new Map([...m].map(([b, w]) => [b, arms.has(b) ? (w * 0.35) / arm : (w * 0.65) / (1 - arm)]));
    const best = [...m].sort((x, y) => y[1] - x[1]).slice(0, 4), all = best.reduce((x, y) => x + y[1], 0);
    let left = 255;
    for (let c = best.length - 1; c >= 0; c--) { out.bone[i * 4 + c] = best[c]![0]; left -= out.wgt[i * 4 + c] = c ? Math.round((best[c]![1] / all) * 255) : left; }
  });
  return out;
}

/** A lanyard's card, flat on the furthest forward of what's behind it, and going with that. */
function hangCard(g: Ground, held: { lo: [number, number, number]; hi: [number, number, number] }, card: readonly number[], at: number, pos: Float32Array, bone: Uint8Array, wgt: Uint8Array, off: number): void {
  const z = front(g, held.lo, held.hi);
  if (!Number.isFinite(z)) return;
  const by = z + off - held.lo[2], on = nearest(g, [(held.lo[0] + held.hi[0]) / 2, held.hi[1], z]), i = on.k.indexOf(Math.max(...on.k)), like = g.tris[on.t + i]!;
  for (const j of new Set(card)) { pos[(at + j) * 3 + 2]! += by; for (let c = 0; c < 4; c++) { bone[(at + j) * 4 + c] = bone[like * 4 + c]!; wgt[(at + j) * 4 + c] = wgt[like * 4 + c]!; } }
  held.lo[2] += by; held.hi[2] += by;
}

/** (material.ts SLOT.top) */
const SHIRT = 3;
/** whose neck ends in its triangles' own edges */
const BANDED = /^(blouse_f_long|dress_f_shirt|abaya_open)$/;
/** (material.ts SLOT.detail: what's of metal) */
const GOLD_SLOT = 11;
/** left out from afar: a collar turned down over a stand that's there anyway, two cords, the band round a neck without one */
const SMALL = new Set(["collar_sa", "agal_tail", "neck_ae", "neck_om"]);

/** a headcloth worn the other way round */
const flips = (f: Figure, n: string): boolean => !!f.laid?.flip && n.startsWith("ghutra");
/** the pieces somebody is made of (`last`: from afar), what of them covers skin, and their skin as their face and build have it */
function bodyOf(kit: PeopleKit, f: Figure, last = false): { skin: Piece; pieces: Piece[]; worn: Garments; skinAt: Float32Array } {
  const cloths: Garments = [0, 0];
  if (f.laid?.flip) for (const n of kit.names) if (flips(f, n)) addTo(cloths, kit.header.covers?.[n]);
  const piece = (n: string) => (flips(f, n) ? mirrored(kit.piece(n), kit.header.bones) : f.laid?.flip ? hiddenAcross(kit.piece(n), cloths) : kit.piece(n));
  // (the haircuts and beards that are grown on their own head: not the kit's pieces of that name)
  const skin = piece(`skin_${f.sex}`), own = grownOf(f), pieces = [skin, kit.piece(`eyes_${f.sex}`), ...f.parts.filter(n => kit.has(n) && n !== own.scalp && n !== own.beard && !(last && SMALL.has(n))).map(piece)];
  const worn: Garments = [0, 0];
  for (const p of pieces) addTo(worn, kit.header.covers?.[p.name]);
  // the skin whole (hats and hair are tied to points of the nearest level)
  return { skin, pieces, worn, skinAt: moved(skin, f, skin.n, kit.header.shapes) };
}

/** what it takes to grow somebody's hair at a level on another thread first (null: nothing to grow, or it's here already) */
export function hairJob(kit: PeopleKit, f: Figure, level: number): HairJob | null {
  const lod = Math.min(level, kit.levels - 1), { skin, pieces, worn, skinAt } = bodyOf(kit, f), fine = finenessAt(kit.levels, lod), clear = clearOf(pieces, lod, f, kit), key = hairKey(f, skin, worn, clear, fine);
  if (fine === "far" || !skin.paint || hasHair(key)) return null;
  const { sex, n, pos, nrm, paint, cover, cover2, mime, bone, wgt, lods } = skin;
  // (copies: they're sent, and the kit's own are views of its whole file)
  return { key, figure: f, at: skinAt, worn, clear, fine, ground: { bones: kit.header.bones, ways: kit.header.ways, skin: { sex, n, pos: pos.slice(), nrm: nrm.slice(), paint: paint.slice(), cover: cover?.slice() ?? null, cover2: cover2?.slice() ?? null, mime: mime?.slice() ?? null, bone: bone.slice(), wgt: wgt.slice(), lods: [lods[0]!.slice()] } } };
}

/**
 * How far out from the body's middle line what somebody wears comes, all round and from the collar down: hair let down hangs
 * outside it: over a rucksack's straps, but between her back and the bag, not out over that. (Measured off the points and the middles of the triangles, in 32 ways round and by the centimetre and a half.)
 */
function clearOf(pieces: readonly Piece[], lod: number, f: Figure, kit: PeopleKit): Float32Array | null {
  if ((HANGS[grownOf(f).scalp ?? ""]?.kind ?? "none") === "none") return null;
  pieces = pieces.filter(p => /^(?!eyes|hair|beard|glasses|shades|ring|watch)/.test(p.name));
  const { ways: WAYS, top: TOP, step: STEP, rows: ROWS } = ROUND, far = new Float32Array(WAYS * ROWS), v3 = [0, 0, 0];
  let under = ROWS;
  const put = () => {
    const [x, y, z] = v3 as [number, number, number], r = Math.floor((TOP - y) / STEP);
    if (r < 0 || r >= ROWS || Math.abs(x) > 0.21) return;
    const a = Math.floor(((Math.atan2(x, -z) / (Math.PI * 2) + 1) % 1) * WAYS) % WAYS, d = Math.hypot(x, z);
    if (d > far[r * WAYS + a]!) far[r * WAYS + a] = d;
  };
  for (const p of pieces) {
    const ix = p.lods[lod]!, n = pointsOf(ix), v = shaped(p, f, n, kit.header.shapes), bag = p.name.startsWith("backpack");
    for (let t = 0; t < ix.length; t += 3) for (const w of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.34, 0.33, 0.33], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5]]) {
      for (let c = 0; c < 3; c++) v3[c] = v[ix[t]! * 3 + c]! * w[0]! + v[ix[t + 1]! * 3 + c]! * w[1]! + v[ix[t + 2]! * 3 + c]! * w[2]!;
      if (!bag || v3[2]! > -0.070) put(); else if (Math.abs(v3[0]!) < 0.09) under = Math.min(under, Math.floor((TOP - v3[1]!) / STEP));
    }
  }
  // (a bag presses it flat: a finger's breadth of hair is more than the thin top of one hides)
  for (let r = Math.max(0, under); r < ROWS; r++) for (let a = 0; a < WAYS; a++) if (Math.cos(((a + 0.5) / WAYS) * Math.PI * 2) > 0.4) far[r * WAYS + a]! *= 0.8;
  return far;
}
/**
 * One person's mesh at a level of detail (0 the nearest the file has), its robe hung on `drape` if given. The geometry's userData.loose
 * marks points that hang away from the body (skirts), for whoever measures the body by its skin.
 */
export function buildFigure(kit: PeopleKit, f: Figure, level: number, drape: Drape | null = null, slim = IN_ROBE): THREE.BufferGeometry {
  const lod = Math.min(level, kit.levels - 1), last = lod === kit.levels - 1, near = kit.levels - lod > 2;
  const { skin, pieces, worn, skinAt } = bodyOf(kit, f, last), own = grownOf(f), laid = f.laid;
  // (a band round the neck in place of a collar: the collar's pressed flat, and what it hid of the neck isn't hidden)
  const bare = pieces.some(p => p.name.startsWith("neck_"));
  const skinMove = new Float32Array(skinAt.length);
  for (let i = 0; i < skinMove.length; i++) skinMove[i] = skinAt[i]! - skin.pos[i]!;
  // (what's tied to the skin goes with it first, and then in with it)
  if (f.small) straight(skinAt, skin.n);
  // (painted hair standing off the skin is all of it far off; nearer, a hair or beard piece lies over that, which only fills it)
  const under = (kind: string, high: number) => (!last && f.parts.some(n => n.startsWith(kind)) ? Math.min(high, 0.0014) : high);
  // ---- what of each piece is covered, and so how many triangles are left for hair
  const mouth = mouthOf(pieces[1]!), scarves: Garments = [0, 0];
  for (const q of f.parts) if (q.startsWith("ghutra") || q.startsWith("hijab") || q === "underscarf" || q === "shayla") addTo(scarves, kit.header.covers?.[q]);
  const skirt = f.short ? pieces.find(p => SHORT.test(p.name)) : undefined, cut = skirt ? { y: shortTo(f, skirt) + 0.05, by: [0, 0] as Garments } : null;
  if (cut) addTo(cut.by, kit.header.covers?.[skirt!.name]);
  // (all three under one and the same thing)
  const all = (p: Piece, a: number, b: number, c: number) => { const [x, y] = over(p, a, over(p, b, over(p, c, cut ? without(worn, cut.by) : worn))); return x || y; };
  const kept = pieces.map(p => {
    const ix = p.lods[lod]!, itself: Garments = [0, 0];
    addTo(itself, kit.header.covers?.[p.name]);
    // (further off the points are far apart as it is: a ring there is half an arm)
    // (what's under a headcloth is drawn two rings in from its edge, and one further off: it swings, and its loose end lies wherever it falls)
    const by = without(worn, itself), rings = near ? 1 : 0, hide = hiddenBy(p, ix, by, rings, p === skin ? scarves : undefined, mouth, cut), left: number[] = [];
    // (whether it's worn under something else for the most of it, as a T-shirt in a jacket is)
    const cloth: Garments = [by[0] & scarves[0], by[1] & scarves[1]], other = without(by, cloth); let inner = 0;
    if (hide && p !== skin) { for (let i = 0; i < p.n; i++) { const o = over(p, i, other); if (o[0] || o[1]) inner++; } }
    // (down an open collar the skin is a few long triangles from one side to the other: with only their ends covered they're seen; left out, the shirt was open on nothing)
    // (so is what's worn between the two sides of a jacket or an open robe)
    if (hide && (p === skin || inner > p.n * 0.4) && !near && !last) { const kept = hiddenBy(p, ix, by, 1, p === skin ? scarves : undefined, mouth, cut)!; for (let i = 0; i < p.n; i++) { const y = p.pos[i * 3 + 1]!; if (y > (p === skin ? 1.2 : 0.7) && y < mouth - 0.02 && Math.abs(p.pos[i * 3]!) < (p === skin ? 0.1 : 0.075) && (y > 1.42 || p.pos[i * 3 + 2]! > 0.03)) hide[i] = kept[i]!; } }
    const most = p === skin || inner > p.n * 0.4, more = hide && !most && (cloth[0] || cloth[1]) ? hiddenBy(p, ix, by, rings + 1, undefined, undefined, cut) : null;
    if (more) for (let i = 0; i < p.n; i++) { const c = over(p, i, cloth); if (c[0] || c[1]) hide![i] = more[i]!; }
    if (hide && bare && p === skin) for (let i = 0; i < p.n; i++) if (p.pos[i * 3 + 1]! > seamAt(p.pos[i * 3]!, p.pos[i * 3 + 2]!) - 0.006 && p.pos[i * 3 + 1]! < 1.58 && Math.abs(p.pos[i * 3]!) < 0.12) hide[i] = 0;
    for (let i = 0; i < ix.length; i += 3) {
      const a = ix[i]!, b = ix[i + 1]!, c = ix[i + 2]!;
      // a triangle goes when all of it is hidden; far off, where everything is cut coarser, when most of it is, if it's skin or under a jacket
      // (not a cloak's or a skirt's, whose triangles run from the shoulders to the hips or on to the feet: with half under a headcloth or a blouse, half its back was gone)
      // (but not an ankle, seen between a hem and a sandal, each hiding one end of it: that has to be all under one thing)
      const ankle = p === skin && Math.min(p.pos[a * 3 + 1]!, p.pos[b * 3 + 1]!, p.pos[c * 3 + 1]!) < 0.2;
      if (hide && (ankle ? all(p, a, b, c) : (hide[a]! >> 1) + (hide[b]! >> 1) + (hide[c]! >> 1) > (last && most && !ROBES.includes(p.name) ? 1 : 2))) continue;
      // (leggings under a frock are there from above the knee: at the hips they came through it)
      if (cut && p !== skin && p !== skirt && /^(jeans|trousers)_/.test(p.name) && Math.min(p.pos[a * 3 + 1]!, p.pos[b * 3 + 1]!, p.pos[c * 3 + 1]!) > cut.y + 0.15) continue;
      left.push(a, b, c);
    }
    return { hide, left };
  });
  const grown = skin.paint ? hairOf({ skin, bones: kit.header.bones, ways: kit.header.ways }, f, skinAt, worn, clearOf(pieces, lod, f, kit), finenessAt(kit.levels, lod)) : null;
  const hair = own.scalp ? 0 : under("hair_", f.hair), beard = own.beard ? 0 : under("beard_", f.beard), tache = own.beard ? 0 : under("beard_", f.tache);
  if (skin.paint) {
    for (let i = 0; i < skin.n; i++) {
      const out = Math.max((skin.paint[i * 4]! / 255) * hair, (skin.paint[i * 4 + 1]! / 255) * beard, (skin.paint[i * 4 + 2]! / 255) * tache);
      if (!out) continue;
      for (let k = 0; k < 3; k++) skinAt[i * 3 + k] = skinAt[i * 3 + k]! + (skin.nrm[i * 4 + k]! / 127) * out;
    }
  }
  const counts = pieces.map(p => pointsOf(p.lods[lod]!));
  // (a neckline of the kit's own ragged edge has a band sewn round it, unless a scarf's over it)
  const banded = !last && !scarves[0] && !scarves[1] && pieces.some(p => BANDED.test(p.name) || (f.gold && p.name === "dress_f")), collars: { name: string; cloth: Cloth }[] = [];
  // (and room for the straps that are made on them)
  let total = counts.reduce((a, b) => a + b, 0) + (grown?.hair.n ?? 0) + (last ? 0 : pieces.reduce((a, p) => a + (TAUT.test(p.name) ? ROOM[p.name.slice(0, p.name.indexOf("_"))]! : 0), 0)) + (f.gold ? GOLD_ROOM : 0) + (banded ? BAND_ROOM * 2 : 0);
  const pos = new Float32Array(total * 3), nrm = new Int8Array(total * 4), uv = new Uint16Array(total * 2);
  const bone = new Uint8Array(total * 4), wgt = new Uint8Array(total * 4), meta = new Uint8Array(total * 4);
  const shade = new Uint8Array(total * 4);
  // (a face only moves where it can be seen to)
  const mime = near && skin.mime ? new Int8Array(total * 4) : null;
  const index: number[] = [];
  // where each point of a robe is on its net, how far off it, and how it faces there
  const hang = drape && new Uint16Array(total * 4), off = drape && new Int16Array(total * 4), face = drape && new Int8Array(total * 4);
  const a3 = new Float32Array(3), o3 = new Float32Array(3), f3 = new Float32Array(3);
  // which face: the face's part of the picture is moved to theirs
  const t0 = kit.header.tiles[`face_${f.sex}0`]!, t1 = faceTile(kit.header.tiles, f.sex, f.face);
  const du = Math.round((t1[0] - t0[0]) * 65535), dv = Math.round((t1[1] - t0[1]) * 65535);
  const cloth = f.parts.some(q => q.startsWith("ghutra") || q === "niqab" || q.startsWith("hijab"));
  const robed = f.parts.some(q => ROBES.includes(q)), trousered = f.parts.some(q => /^(jeans|trousers|chinos|joggers|shalwar)_/.test(q)), hooded = (scarves[0] || scarves[1]) && !f.parts.some(q => q.startsWith("ghutra")), ramp = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const first = f.parts.find(n => HUNG.has(n) && kit.has(n)), cloaked = first && /^abaya_(open|ras)$/.test(first) ? first : null;
  let at = 0;
  // (the hair grown on them next after the body: pieces are looked for from the end)
  const comb = (): void => {
    if (!grown) return;
    const h = grown.hair;
    pos.set(h.pos, at * 3); nrm.set(h.nrm, at * 4); uv.set(h.uv, at * 2); bone.set(h.bone, at * 4); wgt.set(h.wgt, at * 4); meta.set(h.meta, at * 4); shade.set(h.shade, at * 4);
    mime?.set(h.mime, at * 4);
    for (const i of h.index) index.push(at + i);
    at += h.n;
  };
  // what's worn on a strap, and what that lies on (an arm goes in and out of the way)
  const hood: { v: Float32Array; n: number; bone: Uint8Array; wgt: Uint8Array }[] = [], tails: (() => void)[] = [];
  const straps: { at: number; n: number; left: number[]; piece: Piece; ribbon: boolean; under?: Uint8Array }[] = [], on: number[] = [], veil: number[] = [], bearing: number[] = [];
  const arms = new Set(kit.header.bones.map((b, i) => (/^(upperarm|lowerarm|hand)/.test(b) ? i : -1)));
  const onArm = (i: number, much = 150) => { let w = 0; for (let c = 0; c < 4; c++) if (arms.has(bone[i * 4 + c]!)) w += wgt[i * 4 + c]!; return w > much; };
  const blouse = pieces.find(p => /^(blouse_f_long|tunic_f)/.test(p.name));
  // (what's under a jacket or an open robe goes in deeper: further off it showed through the lapels)
  const coat = pieces.find(p => /^(suit|jacket|blazer|cardigan|abaya_open|vest)/.test(p.name) && !/trousers|shirt/.test(p.name)), jacketed = !!coat;
  let hem = 9; if (blouse) for (let i = 0; i < blouse.n; i++) hem = Math.min(hem, blouse.pos[i * 3 + 1]!);
  pieces.forEach((p, k) => {
    if (k === 2) comb();
    const n = counts[k]!;
    nrm.set(p.nrm.subarray(0, n * 4), at * 4);
    if (p === skin) {
      pos.set(skinAt.subarray(0, n * 3), at * 3);
      if (!last) turned(p, p.lods[lod]!, skinAt, n, nrm, at);
    } else {
      const v = moved(p, f, n, kit.header.shapes);
      if (p.bind && p.bindw) {
        // (worn the other way round it's tied to the points across from its own: what goes out on one side does on the other)
        const out = flips(f, p.name) ? -1 : 1;
        for (let i = 0; i < n; i++) {
          for (let c = 0; c < 3; c++) {
            const j = p.bind[i * 4 + c]! * 3, w = p.bindw[i * 4 + c]! / 255;
            v[i * 3] = v[i * 3]! + skinMove[j]! * w * out;
            v[i * 3 + 1] = v[i * 3 + 1]! + skinMove[j + 1]! * w;
            v[i * 3 + 2] = v[i * 3 + 2]! + skinMove[j + 2]! * w;
          }
        }
      }
      if (f.small) childs(p, f, v, n);
      if (cloth && /^(glasses|shades)_/.test(p.name)) underCloth(v, n);
      // (further off, a cloak and the robe under it have a few triangles each across a chest, and the white of one came
      // through the black of the other: all of it but what's seen down the cloak's open front is drawn in)
      if (lod && f.parts.includes("bisht") && /^(dishdasha|shirt)/.test(p.name)) for (let i = 0; i < n; i++) {
        const x = Math.abs(v[i * 3]!), y = v[i * 3 + 1]!, by = (lod === 1 ? 0.022 : 0.04) * (v[i * 3 + 2]! < 0 ? 1 : Math.min(1, Math.max(0, (x - 0.045) / 0.045))) * Math.min(1, Math.max(0, (1.52 - y) / 0.03));
        for (let c = 0; c < 3; c++) v[i * 3 + c] = v[i * 3 + c]! - (p.nrm[i * 4 + c]! / 127) * by;
      }
      // (and a skirt under a long blouse: further off its folds came out through the blouse's hem, which hung in rags)
      if (p.name === "skirt_f" && blouse) for (let i = 0; i < n; i++) {
        const r = Math.hypot(v[i * 3]!, v[i * 3 + 2]!) || 1, by = Math.min(r * 0.4, (lod === 0 ? 0.004 : lod === 1 ? 0.018 : 0.034) * ramp(hem - 0.05, hem + 0.03, v[i * 3 + 1]!)) / r;
        v[i * 3] = v[i * 3]! * (1 - by); v[i * 3 + 2] = v[i * 3 + 2]! * (1 - by);
      }
      // (nor a suit's own shirt, which is the same piece, through its lapel)
      if (lod && p.name === "suit_m") for (let i = 0; i < n; i++) if (p.nrm[i * 4 + 3] === SHIRT) v[i * 3 + 2] = v[i * 3 + 2]! - 0.045 * ramp(0, 0.02, Math.abs(v[i * 3]!) - 0.022 - Math.max(0, v[i * 3 + 1]! - 1.35) * 0.3) * ramp(1.47, 1.44, v[i * 3 + 1]!);
      if (lod && coat && (p === coat || /^(shirt|tshirt|blouse|dress)/.test(p.name))) for (let i = 0; i < n; i++) {
        if (p === coat && p.nrm[i * 4 + 3] !== SHIRT) continue;
        const y = v[i * 3 + 1]!, x = Math.abs(v[i * 3]!), by = (lod === 1 ? 0.018 : 0.034) * (v[i * 3 + 2]! < 0 ? 1 : ramp(0.055, 0.09, x)) * Math.max(ramp(1.50, 1.46, y), ramp(0.088, 0.105, x)) * ramp(0.9, 1, y);
        for (let c = 0; c < 3; c++) v[i * 3 + c] = v[i * 3 + c]! - (p.nrm[i * 4 + c]! / 127) * by;
      }
      if (p.name === "ghutra_back") overCloak(v, n, f.parts.includes("bisht") ? 0.026 : 0.011);
      if (p.name.startsWith("ghutra")) { if (laid) layCloth(v, n, laid); hood.push({ v, n, bone: p.bone, wgt: p.wgt }); }
      else if (p.name === "agal_tail") { const from = at; tails.push(() => { if (!hood[0]) return; layTail(v, n, bone.subarray(from * 4), wgt.subarray(from * 4), hood[0]); pos.set(v, from * 3); }); }
      else if (laid?.cord && p.name.startsWith("agal")) layCord(v, n, laid.cord);
      else if (bare && p.name === "dishdasha") {
        noCollar(v, n);
        // (and it lies under the band, not in it: on a stout man, and further off on anybody, it came through the band in spikes)
        for (let i = 0; i < n; i++) {
          const x = v[i * 3]!, z = v[i * 3 + 2]!, by = (z > 0.05 || !near ? 0.004 : 0.006) * ramp(seamAt(x, z) - 0.04, seamAt(x, z) - 0.018, v[i * 3 + 1]!) * ramp(0.15, 0.125, Math.abs(x));
          if (by) for (let c = 0; c < 3; c++) v[i * 3 + c] = v[i * 3 + c]! - (c === 1 ? Math.max(0.5, p.nrm[i * 4 + 1]! / 127) : p.nrm[i * 4 + c]! / 127) * by;
        }
      } else if (!near && p.name.startsWith("neck_")) for (let i = 0; i < n; i++) {
        // (further off the band's a little wider too, down over the robe's few triangles)
        const x = v[i * 3]!, z = v[i * 3 + 2]!, r = Math.hypot(x, z) || 1, low = ramp(0.004, 0.014, seamAt(x, z) - v[i * 3 + 1]!) * ramp(0.05, 0.03, seamAt(x, z) - v[i * 3 + 1]!) * 0.012;
        for (let c = 0; c < 3; c++) v[i * 3 + c] = v[i * 3 + c]! + (p.nrm[i * 4 + c]! / 127) * 0.004;
        v[i * 3] = v[i * 3]! + (x / r) * low * 0.8; v[i * 3 + 1] = v[i * 3 + 1]! - low * 0.7; v[i * 3 + 2] = v[i * 3 + 2]! + (z / r) * low * 0.8;
      }
      pos.set(v, at * 3);
      // (hair keeps its own: it is lit as the head under it is)
      if (!last && p.own !== 3) turned(p, p.lods[lod]!, v, n, nrm, at);
    }
    uv.set(p.uv.subarray(0, n * 2), at * 2);
    bone.set(p.bone.subarray(0, n * 4), at * 4);
    wgt.set(p.wgt.subarray(0, n * 4), at * 4);
    if (mime && p.mime) mime.set(p.mime.subarray(0, n * 4), at * 4);
    if (p.shade) shade.set(p.shade.subarray(0, n * 4), at * 4);
    // (what's shaded as they stand moves out into the light when they reach or bend: an armpit on a shoulder blade was a
    // black patch; and further off, where a triangle is a hand across, so was a single point of it)
    if (p.shade) for (let i = 0; i < n; i++) shade[(at + i) * 4] = 255 - (255 - shade[(at + i) * 4]!) * (lod === 0 ? 0.6 : lod === 1 ? 0.55 : 0.4);
    else for (let i = 0; i < n; i++) shade[(at + i) * 4] = 255;
    // (and cloth between an arm and the side, which opens out when the arm's lifted, has most of its dark from there)
    if (p.shade && p !== skin) for (let i = 0; i < n; i++) {
      const v = (at + i) * 4;
      let w = 0;
      for (let c = 0; c < 4; c++) if (arms.has(bone[v + c]!)) w += wgt[v + c]! / 255;
      if (w > 0.03 && w < 0.97) shade[v] = 255 - (255 - shade[v]!) * (1 - Math.min(0.85, 5 * w * (1 - w)));
    }
    // (a headcloth lies over an arm that's lifted under it: scarf.ts)
    const scarf = p.lift >= 0 ? (flips(f, p.name) ? FLIPPED : SCARF_FLAG[f.sex]) : 0;
    if (scarf) for (let i = 0; i < n; i++) { shade[(at + i) * 4 + 1] = (p.lift + i) >> 8; shade[(at + i) * 4 + 3] = (p.lift + i) & 255; }
    for (let i = 0; i < n; i++) {
      const flag = scarf || (p.flag ? p.flag[i * 4]! : 0), m = (at + i) * 4;
      meta[m] = p.nrm[i * 4 + 3]!;
      meta[m + 1] = flag;
      meta[m + 2] = p.own === 3 ? p.flag![i * 4 + 1]! : p.weave;
      meta[m + 3] = p.own === 3 ? p.flag![i * 4 + 2]! : p.own;
      // (how much of the painted hair shows: where hair is grown, what its cut leaves)
      if (p === skin) { shade[m + 3] = grown ? grown.paint[i * 2]! : 255; meta[m + 2] = grown ? grown.paint[i * 2 + 1]! : 0; }
      if (p === skin && flag & FLAG.face) { uv[(at + i) * 2] = uv[(at + i) * 2]! + du; uv[(at + i) * 2 + 1] = uv[(at + i) * 2 + 1]! + dv; }
    }
    const { hide, left } = kept[k]!;
    // (what's covered but drawn, inside a sleeve or under a hem, is drawn in a little: close-fitting cloth is thinner than its folds)
    // (and dark: it's where a wrist goes into its cuff, a neck into its collar; further off, where both are coarse, a forehead goes in deeper under its scarf, or it came through the edge in teeth)
    const loose = p !== skin && pieces.some(q => q.lift >= 0);
    // (and the next points of a brow after those: with a scarf's few long edges straight across it, two of them stood out over it as teeth)
    const brow = new Set<number>();
    if (hide && hooded && !near && p === skin) { const ix = p.lods[lod]!; for (let t = 0; t < ix.length; t += 3) if (hide[ix[t]!] || hide[ix[t + 1]!] || hide[ix[t + 2]!]) for (let c = 0; c < 3; c++) { const i = ix[t + c]!; if (!hide[i] && p.pos[i * 3 + 1]! > mouth + 0.085 && p.pos[i * 3 + 2]! > 0.02) brow.add(i); } }
    for (const i of brow) for (let c = 0; c < 3; c++) pos[(at + i) * 3 + c]! -= (p.nrm[i * 4 + c]! / 127) * 0.006;
    if (hide) for (let i = 0; i < n; i++) if (hide[i]) shade[(at + i) * 4] = shade[(at + i) * 4]! * (loose && p.pos[i * 3 + 1]! > 1.1 ? UNDER_SCARF : COVERED);
    if (hide) for (let i = 0; i < n; i++) if (hide[i]) {
      const face = p === skin && p.pos[i * 3 + 1]! > mouth, q = i * 4;
      // (what's inside a head, behind its lids and in its nose, faces the other way: drawn in, it came out through the skin)
      if (face && p.nrm[q]! * p.pos[i * 3]! + p.nrm[q + 1]! * (p.pos[i * 3 + 1]! - mouth - 0.05) + p.nrm[q + 2]! * p.pos[i * 3 + 2]! < 127 * 0.04) continue;
      for (let c = 0; c < 3; c++) pos[(at + i) * 3 + c]! -= (p.nrm[q + c]! / 127) * (hooded && !near && face ? 2.2 : jacketed && p !== skin && p !== coat ? 1.3 : 1) * DRAWN_IN;
    }
    // (inside a scarf the neck and the underside of the jaw are in its shade: lit, they were pale chips beside the face)
    if (hooded && p === skin) for (let i = 0; i < n; i++) {
      const x = p.pos[i * 3]!, y = p.pos[i * 3 + 1]! - mouth, z = p.pos[i * 3 + 2]!;
      if (y < -0.012 && y > -0.32 && Math.abs(x) < 0.2) shade[(at + i) * 4] = shade[(at + i) * 4]! * (1 - 0.8 * Math.max(ramp(0.066, 0.056, Math.hypot(x, z + 0.01)), ramp(-0.15, -0.55, p.nrm[i * 4 + 1]! / 127), ramp(-0.075, -0.095, y)));
    }
    // (a collar lies flat to the neck under a scarf, in its shade: folded over as it is without one, a corner of it came through)
    if (hooded && p !== skin && !/^(hijab|shayla|niqab|glasses|shades|earring)/.test(p.name)) for (let i = 0; i < n; i++) {
      const x = p.pos[i * 3]!, y = p.pos[i * 3 + 1]! - mouth, z = p.pos[i * 3 + 2]! + 0.01, r = Math.hypot(x, z);
      if (y < -0.17 || y > 0 || r > 0.11) continue;
      const k = ramp(-0.17, -0.12, y), by = Math.min(near ? 0.008 : 0.016, Math.max(0, r - 0.05)) * k / r;
      pos[(at + i) * 3]! -= x * by; pos[(at + i) * 3 + 2]! -= z * by;
      shade[(at + i) * 4] = shade[(at + i) * 4]! * (1 - 0.45 * k);
    }
    // (and his shoulders under a robe that's pressed under its neck band)
    if (bare && p === skin) for (let i = 0; i < n; i++) {
      const x = p.pos[i * 3]!, z = p.pos[i * 3 + 2]!, under = seamAt(x, z) - p.pos[i * 3 + 1]!, by = (near ? 0.008 : 0.014) * ramp(-0.002, 0.012, under) * ramp(0.09, 0.05, under) * ramp(0.2, 0.16, Math.abs(x));
      if (by) for (let c = 0; c < 3; c++) pos[(at + i) * 3 + c]! -= (p.nrm[i * 4 + c]! / 127) * by;
    }
    // (a boy's chest is flat: a man's, and the fold his shirt has under it, looked like a woman's on one so small)
    if (f.face >= BOYISH && f.sex === "m") for (let i = 0; i < n; i++) {
      const x = Math.abs(p.pos[i * 3]!), y = p.pos[i * 3 + 1]!, z = p.pos[i * 3 + 2]!, q = (at + i) * 4;
      if (z < 0 || x > 0.2 || y < 1.08 || y > 1.44) continue;
      const by = ramp(0.2, 0.15, x) * ramp(1.08, 1.17, y) * ramp(1.44, 1.38, y) * ramp(0, 0.04, z);
      pos[(at + i) * 3 + 2]! -= 0.016 * by * Math.exp(-(((x - 0.075) / 0.06) ** 2) - ((y - 1.29) / 0.055) ** 2);
      // (its light too: what faces up and down there faces ahead)
      const ny = nrm[q + 1]! * (1 - 0.8 * by), nx = nrm[q]! * (1 - 0.35 * by), k = 127 / Math.hypot(nx, ny, nrm[q + 2]! || 1);
      nrm[q] = Math.round(nx * k); nrm[q + 1] = Math.round(ny * k); nrm[q + 2] = Math.round((nrm[q + 2]! || 1) * k);
    }
    // (and in trousers, or a knee folded under them came out through the cloth over it)
    const within = Math.max(robed ? slim : 0, trousered ? 0.02 : 0);
    if (within && p === skin) for (let i = 0; i < n; i++) {
      const y = p.pos[i * 3 + 1]!;
      if (y < 0.12 || y > 0.8) continue;
      const by = within * Math.min(1, (y - 0.12) / 0.12);
      for (let c = 0; c < 3; c++) pos[(at + i) * 3 + c]! -= (p.nrm[i * 4 + c]! / 127) * by;
    }
    if (drape && HUNG.has(p.name)) for (let i = 0; i < n; i++) {
      const q = (at + i) * 3, m = (at + i) * 4;
      if (!drape.hang(pos[q]!, pos[q + 1]!, pos[q + 2]!, nrm[m]! / 127, nrm[m + 1]! / 127, nrm[m + 2]! / 127, a3, o3, f3)) continue;
      // (what's under a cloak that the net is made from stays under it: as deep as the net lets it, its folds came out through the cloak's)
      if (cloaked && p.name !== cloaked) o3[1] = Math.min(o3[1]!, -0.006) - UNDER_CLOAK;
      for (let c = 0; c < 3; c++) {
        hang![m + c] = Math.round(a3[c]! * 65535);
        off![m + c] = Math.round(Math.min(1, Math.max(-1, o3[c]! / OFFSET)) * 32767);
        // (a normal read from the file can be a hair over 1 long, and 128 would come out as -128: facing in)
        face![m + c] = Math.round(Math.min(1, Math.max(-1, f3[c]!)) * 127);
      }
    }
    if (ON_STRAPS.test(p.name)) straps.push({ at, n, left, piece: p, ribbon: p.name.startsWith("lanyard") });
    else if (/^(ghutra|hijab|shayla|niqab)/.test(p.name)) for (const i of left) veil.push(at + i);
    else if (!/^(skin|underscarf|eyes|hair|beard|glasses|shades|watch|ring)/.test(p.name)) for (let t = 0; t < left.length; t += 3) if (!onArm(at + left[t]!) && !onArm(at + left[t + 1]!)) on.push(at + left[t]!, at + left[t + 1]!, at + left[t + 2]!);
    // (a strap lies on bare shoulders and a neck as well)
    if (p === skin && pieces.some(q => TAUT.test(q.name))) for (let t = 0; t < left.length; t += 3) if ([0, 1, 2].every(c => { const i = left[t + c]!, y = p.pos[i * 3 + 1]!; return y > 0.8 && y < 1.58 && !onArm(at + i); })) bearing.push(at + left[t]!, at + left[t + 1]!, at + left[t + 2]!);
    if (!ON_STRAPS.test(p.name)) for (const i of left) index.push(at + i);
    if (banded && (BANDED.test(p.name) || (p.name === "dress_f" && f.gold))) collars.push({ name: p.name, cloth: { pos: pos.subarray(at * 3, (at + n) * 3), bone: p.bone, wgt: p.wgt, tris: left } });
    at += n;
  });
  if (pieces.length < 3) comb();
  const plain = ["ring_f", "watch_f", "underscarf"].find(n => kit.names.includes(n));
  for (const { name, cloth } of collars) {
    // (gold round a feast dress's neck, the cloth's own round all others')
    const gold = !!f.gold && name === "dress_f" && !!plain, band = bandOn(cloth, gold ? 0.017 : 0.016, near ? 0.003 : 0.006, near ? 48 : 20, name === "abaya_open");
    if (!band) continue;
    const like = kit.piece(gold ? plain! : name), slot = gold ? GOLD_SLOT : like.nrm[3]!;
    // (as light as a plain place of the cloth: behind a shoulder)
    let spot = 0; if (!gold) for (let i = 1, best = 9; i < like.n; i++) { const d = Math.hypot(like.pos[i * 3]! - 0.09, like.pos[i * 3 + 1]! - 1.33, like.pos[i * 3 + 2]! + 0.12); if (d < best) { best = d; spot = i; } }
    band.at.forEach((p, i) => { const o = at + i; pos.set(p, o * 3); for (let c = 0; c < 3; c++) nrm[o * 4 + c] = Math.round(band.n[i]![c]! * 127); nrm[o * 4 + 3] = slot; meta.set([slot, 0, like.weave, 0], o * 4); uv.set(like.uv.subarray(spot * 2, spot * 2 + 2), o * 2); shade[o * 4] = 255; });
    bone.set(band.bone, at * 4); wgt.set(band.wgt, at * 4);
    for (const i of band.tris) index.push(at + i);
    at += band.at.length;
  }
  // (a feast's gold, on whatever hair she has: cut and coloured as the kit's own ring is)
  const metal = f.gold ? plain : undefined;
  if (metal) {
    const like = kit.piece(metal), H = kit.header.bones.indexOf("Head"), mid = mouth + 0.092, gold = goldOn(pos, index, [0, mid, kit.header.skeletons[f.sex].p[H]![2] + 0.012], f.gold!, last ? 2 : near ? 0 : 1);
    gold.at.forEach((p, i) => {
      const o = at + i;
      pos.set(p, o * 3); for (let c = 0; c < 3; c++) nrm[o * 4 + c] = Math.round(gold.n[i]![c]! * 127);
      nrm[o * 4 + 3] = like.nrm[3]!; meta.set([GOLD_SLOT, 0, like.weave, 0], o * 4); uv.set(like.uv.subarray(0, 2), o * 2); bone[o * 4] = H; wgt[o * 4] = 255; shade[o * 4] = 255;
    });
    for (const i of gold.tris) index.push(at + i);
    at += gold.at.length;
  }
  for (const lay of tails) lay();
  const from = index.length;
  for (const w of straps) {
    const tight = !last && TAUT.test(w.piece.name);
    // (the kit's own strap only says where one belongs and how it's coloured: it's made again on what they have on)
    const own = tight ? kitStrap(w.piece, w.left) : null, left = own ? own.rest : w.left;
    // (what of a strap goes under a scarf isn't drawn: sunk under it, it came out through its folds)
    const under = (w.under = seat(pos, w.at, w.n, left, on, veil, w.ribbon, tight));
    for (let t = 0; t < left.length; t += 3) if (!(under[left[t]!] === 1 && under[left[t + 1]!] === 1 && under[left[t + 2]!] === 1)) index.push(w.at + left[t]!, w.at + left[t + 1]!, w.at + left[t + 2]!);
    if (!own?.like || !left.length) continue;
    const lies = bearing.concat(on), stood = new Stance(kit.header.bones, kit.header.skeletons[f.sex].p), eased = new Float32Array(at * 3), done = new Uint8Array(at);
    for (const i of [...lies, ...veil]) if (!done[i]) { done[i] = 1; eased.set(stood.down([pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!], stood.shares(bone, wgt, i)), i * 3); }
    const ground: Ground = { at: eased, tris: lies }, scarf: Ground | null = veil.length ? { at: eased, tris: veil } : null;
    const held = { lo: [9, 9, 9] as [number, number, number], hi: [-9, -9, -9] as [number, number, number] };
    for (const i of left) for (let c = 0; c < 3; c++) { const x = pos[(w.at + i) * 3 + c]!; held.lo[c] = Math.min(held.lo[c]!, x); held.hi[c] = Math.max(held.hi[c]!, x); }
    if (w.ribbon) { hangCard(ground, held, left, w.at, pos, bone, wgt, near ? 0.0035 : 0.012); for (const i of left) meta[(w.at + i) * 4 + 1] = near ? STRAP.near : STRAP.far; }
    const bag = w.at + left[0]!, like = w.at + own.like;
    for (const { line, wide, thick } of strapsOf(w.piece.name, f.sex, ground, held, near)) {
      const goes = goesWith(line, ground, bone, wgt, bag, arms), covered = line.p.map((p, i) => !!scarf && isUnder(scarf, p, line.n[i]!));
      const r = ribbon(line, wide, thick, near, i => !covered[i]);
      if (at + r.at.length > total) break;
      r.at.forEach((p, i) => {
        const o = at + i, k = r.step[i]!;
        bone.set(goes.bone.subarray(k * 4, k * 4 + 4), o * 4); wgt.set(goes.wgt.subarray(k * 4, k * 4 + 4), o * 4);
        const share = stood.shares(bone, wgt, o), n = stood.upTurn(r.n[i]!, share);
        pos.set(stood.up(p, share), o * 3);
        for (let c = 0; c < 3; c++) nrm[o * 4 + c] = Math.round(n[c]! * 127);
        nrm[o * 4 + 3] = nrm[like * 4 + 3]!;
        uv.set(uv.subarray(like * 2, like * 2 + 2), o * 2); meta.set(meta.subarray(like * 4, like * 4 + 4), o * 4); shade.set(shade.subarray(like * 4, like * 4 + 4), o * 4);
        shade[o * 4] = 255; meta[o * 4 + 1] = near ? STRAP.near : STRAP.far;
      });
      for (const i of r.tris) index.push(at + i);
      at += r.at.length;
    }
  }
  const g = new THREE.BufferGeometry();
  const streams: [string, Stream, number, boolean][] = [["position", pos, 3, false], ["normal", nrm, 4, true], ["uv", uv, 2, true], ["skinIndex", bone, 4, false], ["skinWeight", wgt, 4, true], ["aMeta", meta, 4, false], ["aShade", shade, 4, true]];
  // (what of that room wasn't needed)
  if (at < total) { for (const e of streams) e[1] = e[1].slice(0, at * e[2]); total = at; }
  if (mime) streams.push(["aMime", mime, 4, true]);
  if (drape) {
    streams.push(["aHang", hang!, 4, true], ["aOff", off!, 4, true], ["aFace", face!, 4, true]);
    total = finer(streams, index, total, drape);
  }
  for (const [name, a, size, norm] of streams) g.setAttribute(name, new THREE.BufferAttribute(a, size, norm));
  // (where what's on a strap begins among the triangles)
  if (straps.length && !drape) g.userData.straps = from;
  g.setIndex(new THREE.BufferAttribute(total < 65536 ? new Uint16Array(index) : new Uint32Array(index), 1));
  // (they're never culled by their box: the Character looks after that)
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2);
  return g;
}
