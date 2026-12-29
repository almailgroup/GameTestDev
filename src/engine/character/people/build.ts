import * as THREE from "three";
import { Drape, HUNG, OFFSET } from "./cloak";
import { finenessAt, grownOf, hairKey, hairOf, hasHair, type HairJob } from "./groom";
import { HANGS, ROUND } from "./falls";
import type { PeopleKit, Piece, Sexed } from "./kit";
import { layCloth, layCord, layTail, hiddenAcross, mirrored, noCollar, seamAt, type Laid } from "./laid";
import { FLIPPED, SCARF_FLAG } from "./scarf";
import { ON_STRAPS, seat } from "./seat";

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
  /** how a man has his headcloth laid, past which way it's worn */
  laid?: Laid;
  /** a man's eyebrows, close by: how strong they are, 0 … 1, and which of the two shapes */
  brow?: readonly [much: number, second: boolean];
}

/** the photographed face of an old woman */
export const HER_OLD = 4;

/**
 * Where a face's photograph lies in the skin's picture. An old woman's is her own once the kit has one; till then
 * the old man's: the two heads are laid out alike, and lines and age spots are nobody's sex (the lips' colour, the
 * brows and any beard are painted apart from it).
 */
export function faceTile(tiles: Readonly<Record<string, readonly number[]>>, sex: Sexed, face: number): readonly number[] {
  return tiles[`face_${sex}${face}`] ?? (sex === "f" && face === HER_OLD ? tiles.face_m2 : undefined) ?? tiles[`face_${sex}0`]!;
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

function moved(p: Piece, f: Figure, n: number, shapes: readonly string[]): Float32Array {
  const v = p.pos.slice(0, n * 3);
  p.moves?.forEach((m, k) => { if (m) shift(v, m, (f as unknown as Record<string, number | undefined>)[shapes[k]!] ?? 0, n); });
  if (p.faces) for (let k = 0; k < p.faces.length; k++) shift(v, p.faces[k]!, f.ways[k] ?? 0, n);
  return v;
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
function hiddenBy(p: Piece, ix: Uint32Array, worn: Garments, rings: number, scarves: Garments = [0, 0], mouth = 0): Uint8Array | null {
  if (!(p.cover && worn[0]) && !(p.cover2 && worn[1])) return null;
  const at = placesOf(p), hide = new Uint8Array(p.n);
  const shown = scarves[0] || scarves[1] ? without(worn, scarves) : null;
  let any = false;
  for (let i = 0; i < p.n; i++) {
    const by = over(p, i, shown && atMouth(p, i, mouth) ? shown : worn);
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
  const points = (q: Piece) => ({ pos: moved(q, f, q.n, kit.header.shapes), bone: q.bone, wgt: q.wgt, n: q.n, triangles: q.lods[0]! });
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
    const ix = p.lods[lod]!, n = pointsOf(ix), v = moved(p, f, n, kit.header.shapes), bag = p.name.startsWith("backpack");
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
  // (painted hair standing off the skin is all of it far off; nearer, a hair or beard piece lies over that, which only fills it)
  const under = (kind: string, high: number) => (!last && f.parts.some(n => n.startsWith(kind)) ? Math.min(high, 0.0014) : high);
  // ---- what of each piece is covered, and so how many triangles are left for hair
  const mouth = mouthOf(pieces[1]!), scarves: Garments = [0, 0];
  for (const q of f.parts) if (q.startsWith("ghutra") || q.startsWith("hijab") || q === "underscarf" || q === "shayla") addTo(scarves, kit.header.covers?.[q]);
  // (all three under one and the same thing)
  const all = (p: Piece, a: number, b: number, c: number) => { const [x, y] = over(p, a, over(p, b, over(p, c, worn))); return x || y; };
  const kept = pieces.map(p => {
    const ix = p.lods[lod]!, itself: Garments = [0, 0];
    addTo(itself, kit.header.covers?.[p.name]);
    // (further off the points are far apart as it is: a ring there is half an arm)
    const hide = hiddenBy(p, ix, without(worn, itself), near ? 1 : 0, p === skin ? scarves : undefined, mouth), left: number[] = [];
    if (hide && bare && p === skin) for (let i = 0; i < p.n; i++) if (p.pos[i * 3 + 1]! > seamAt(p.pos[i * 3]!) - 0.004 && p.pos[i * 3 + 1]! < 1.56 && Math.abs(p.pos[i * 3]!) < 0.12) hide[i] = 0;
    for (let i = 0; i < ix.length; i += 3) {
      const a = ix[i]!, b = ix[i + 1]!, c = ix[i + 2]!;
      // a triangle goes when all of it is hidden; far off, where everything is cut coarser, when most of it is
      // (not a cloak's or a skirt's, whose triangles run from the shoulders to the hips or on to the feet: with half under a headcloth or a blouse, half its back was gone)
      // (but not an ankle, seen between a hem and a sandal, each hiding one end of it: that has to be all under one thing)
      const ankle = p === skin && Math.min(p.pos[a * 3 + 1]!, p.pos[b * 3 + 1]!, p.pos[c * 3 + 1]!) < 0.2;
      if (hide && (ankle ? all(p, a, b, c) : (hide[a]! >> 1) + (hide[b]! >> 1) + (hide[c]! >> 1) > (last && !ROBES.includes(p.name) ? 1 : 2))) continue;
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
  let total = counts.reduce((a, b) => a + b, 0) + (grown?.hair.n ?? 0);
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
  const robed = f.parts.some(q => ROBES.includes(q));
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
  const straps: { at: number; n: number; left: ArrayLike<number>; ribbon: boolean; under?: Uint8Array }[] = [], on: number[] = [], veil: number[] = [];
  const arms = new Set(kit.header.bones.map((b, i) => (/^(upperarm|lowerarm|hand)/.test(b) ? i : -1)));
  const onArm = (i: number, much = 150) => { let w = 0; for (let c = 0; c < 4; c++) if (arms.has(bone[i * 4 + c]!)) w += wgt[i * 4 + c]!; return w > much; };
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
      if (cloth && /^(glasses|shades)_/.test(p.name)) underCloth(v, n);
      // (further off, a cloak and the robe under it have a few triangles each across a chest, and the white of one came
      // through the black of the other: all of it but what's seen down the cloak's open front is drawn in)
      if (lod && f.parts.includes("bisht") && /^(dishdasha|shirt)/.test(p.name)) for (let i = 0; i < n; i++) {
        const x = Math.abs(v[i * 3]!), y = v[i * 3 + 1]!, by = (lod === 1 ? 0.022 : 0.04) * (v[i * 3 + 2]! < 0 ? 1 : Math.min(1, Math.max(0, (x - 0.045) / 0.045))) * Math.min(1, Math.max(0, (1.52 - y) / 0.03));
        for (let c = 0; c < 3; c++) v[i * 3 + c] = v[i * 3 + c]! - (p.nrm[i * 4 + c]! / 127) * by;
      }
      if (p.name === "ghutra_back") overCloak(v, n, f.parts.includes("bisht") ? 0.026 : 0.011);
      if (p.name.startsWith("ghutra")) { if (laid) layCloth(v, n, laid); hood.push({ v, n, bone: p.bone, wgt: p.wgt }); }
      else if (p.name === "agal_tail") { const from = at; tails.push(() => { if (!hood[0]) return; layTail(v, n, bone.subarray(from * 4), wgt.subarray(from * 4), hood[0]); pos.set(v, from * 3); }); }
      else if (laid?.cord && p.name.startsWith("agal")) layCord(v, n, laid.cord);
      else if (bare && p.name === "dishdasha") noCollar(v, n);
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
    // (and dark: it's where a wrist goes into its cuff, a neck into its collar)
    const loose = p !== skin && pieces.some(q => q.lift >= 0);
    if (hide) for (let i = 0; i < n; i++) if (hide[i]) shade[(at + i) * 4] = shade[(at + i) * 4]! * (loose && p.pos[i * 3 + 1]! > 1.1 ? UNDER_SCARF : COVERED);
    if (hide) for (let i = 0; i < n; i++) if (hide[i]) for (let c = 0; c < 3; c++) pos[(at + i) * 3 + c]! -= (p.nrm[i * 4 + c]! / 127) * DRAWN_IN;
    if (robed && p === skin) for (let i = 0; i < n; i++) {
      const y = p.pos[i * 3 + 1]!;
      if (y < 0.12 || y > 0.8) continue;
      const by = slim * Math.min(1, (y - 0.12) / 0.12);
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
    if (ON_STRAPS.test(p.name)) straps.push({ at, n, left, ribbon: p.name.startsWith("lanyard") });
    else if (/^(ghutra|hijab|shayla|niqab)/.test(p.name)) for (const i of left) veil.push(at + i);
    else if (!/^(skin|glasses|shades|watch|ring)/.test(p.name)) for (let t = 0; t < left.length; t += 3) if (!onArm(at + left[t]!) && !onArm(at + left[t + 1]!)) on.push(at + left[t]!, at + left[t + 1]!, at + left[t + 2]!);
    if (!ON_STRAPS.test(p.name)) for (const i of left) index.push(at + i);
    at += n;
  });
  if (pieces.length < 3) comb();
  for (const lay of tails) lay();
  for (const w of straps) {
    // (what of a strap goes under a scarf isn't drawn: sunk under it, it came out through its folds)
    const under = (w.under = seat(pos, w.at, w.n, w.left, on, veil, w.ribbon));
    for (let t = 0; t < w.left.length; t += 3) if (!(under[w.left[t]!] === 1 && under[w.left[t + 1]!] === 1 && under[w.left[t + 2]!] === 1)) index.push(w.at + w.left[t]!, w.at + w.left[t + 1]!, w.at + w.left[t + 2]!);
  }
  // (a strap goes where the cloth under it goes: by the shoulder's bones of its own it sank into the chest once the arm hung down)
  if (straps.length) {
    // (the shoulder's cloth, not the sleeve's: with one edge going with the arm and the other not, a strap was a plate a hand wide)
    const cloth = [...new Set(on)].filter(i => !onArm(i, 60));
    for (const w of straps) for (let i = 0; i < w.n; i++) {
      if (w.under![i] !== 2) continue;
      const p = (w.at + i) * 3;
      let best = Infinity, by = 0;
      for (const c of cloth) { const d = (pos[c * 3]! - pos[p]!) ** 2 + (pos[c * 3 + 1]! - pos[p + 1]!) ** 2 + (pos[c * 3 + 2]! - pos[p + 2]!) ** 2; if (d < best) { best = d; by = c; } }
      for (let c = 0; c < 4; c++) { bone[(w.at + i) * 4 + c] = bone[by * 4 + c]!; wgt[(w.at + i) * 4 + c] = wgt[by * 4 + c]!; }
    }
  }
  const g = new THREE.BufferGeometry();
  const streams: [string, Stream, number, boolean][] = [["position", pos, 3, false], ["normal", nrm, 4, true], ["uv", uv, 2, true], ["skinIndex", bone, 4, false], ["skinWeight", wgt, 4, true], ["aMeta", meta, 4, false], ["aShade", shade, 4, true]];
  if (mime) streams.push(["aMime", mime, 4, true]);
  if (drape) {
    streams.push(["aHang", hang!, 4, true], ["aOff", off!, 4, true], ["aFace", face!, 4, true]);
    total = finer(streams, index, total, drape);
  }
  for (const [name, a, size, norm] of streams) g.setAttribute(name, new THREE.BufferAttribute(a, size, norm));
  g.setIndex(new THREE.BufferAttribute(total < 65536 ? new Uint16Array(index) : new Uint32Array(index), 1));
  // (they're never culled by their box: the Character looks after that)
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2);
  return g;
}
