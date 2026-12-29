import * as THREE from "three";
import { touchFirst } from "../../core/device";
import { ENV } from "../../../world/env/shared";
import { OFFSET, type Cloak } from "./cloak";
import { FLIPPED, OVER_ROBE, SCARF, SCARF_FLAG } from "./scarf";
import { FABRICS, THREADS, type Fabric, type FabricName } from "./fabric";
import { faceTile } from "./build";
import type { PeopleKit } from "./kit";
import type { Paint, SlotPaint } from "./look";
import { rng } from "../params";
import { closeUp, HAIRS, LAYER, PORES, STRANDS } from "./skin";

/**
 * How a person is coloured. Everyone shares the kit's pictures (the clothes' light and dark, bumps and
 * mask; the skin's colour and bumps) and one shader; what differs is numbers: a colour for each slot (skin, hair, top, bottoms ...), a second
 * colour where the mask says (a shemagh's checks, embroidery, stripes), a woven or printed pattern,
 * what cloth it is (fabric.ts: its threads, how soft the light lies on it), and on the face how much
 * of the painted eyebrows, scalp, beard and lips shows, each made of single hairs (skin.ts). The dishdasha has a picture of its own, finer
 * than everybody's: its bumps and its shade, three times one number (kit.ts, header.robe).
 *
 * There are two shaders, not one: what can only be seen close to (threads, pores, single hairs, strands) is in the one
 * people within a few metres are drawn with, on a computer. Everybody further off, and everybody on a phone, has the
 * other, which doesn't read those pictures at all. A person changes from one to the other by how far off they are
 * (`CLOSE`), by themselves, as they're drawn.
 *
 * They stand in the scene's own light: the sun through the clouds over them, its shadow (asked for so that a cap's brim
 * shades a face without patches), the sky and the ground mirrored in whatever is smooth, and at night the street's lamps.
 */

/** what each point of a person is coloured by (tools/people/parts.py) */
export const SLOT = { raw: 0, skin: 1, hair: 2, top: 3, low: 4, shoe: 5, head: 6, over: 7, trim: 8, gear: 9, sole: 10, detail: 11, lens: 12, carry: 13, beard: 14 } as const;
export type SlotName = keyof typeof SLOT;
export const SLOTS = Object.keys(SLOT) as SlotName[];
const N = SLOTS.length;

/** what cloth is usual in each slot */
const USUAL: Partial<Record<SlotName, FabricName>> = { top: "cotton", low: "twill", head: "voile", over: "crepe", trim: "cotton" };

/**
 * What a person brings besides the colours of their clothes (look.ts sets these as it comes to have them: all may be
 * missing). Colours are hex, as everywhere in Paint.
 */
export interface Tones {
  /** 0 very fair … 1 very dark; -1 pink … 1 golden */
  melanin?: number;
  undertone?: number;
  /** the tint where blood shows through the skin (the skin picture's fourth number says where), and how much of it does, 0 … 1 */
  blood?: string;
  flush?: number;
  /** the eyes: the iris, the ring round the pupil, how dark the ring at its edge (0 … 1), the whites */
  iris?: string;
  iris2?: string;
  limbal?: number;
  sclera?: string;
  /** the eyebrows' colour, the beard's, and the grey hairs': with what share of the head's and the beard's are grey, 0 … 1 */
  brow?: string;
  beardHair?: string;
  greyHair?: string;
  grey?: number;
  beardGrey?: number;
  /** how dusty their clothes are, from the ground up, 0 … 1 */
  dust?: number;
  /** how freckled they are, 0 … 1; how many moles their face has (0 … 3), and the number that places them. Close up only */
  freckles?: number;
  /** a child's skin (and their clothes' folds, a man's as they're drawn, are shallower): its picture is seen through a blur so many texels wide, which leaves the features and takes a grown man's pores and lines */
  smooth?: number;
  moles?: number;
  marks?: number;
}

/** where a face has moles, on its picture (which lies on its side: from the crown down, then out from the middle; shares of it): cheeks, by the mouth, the jaw, a temple, the neck */
const MOLES = [[0.5, 0.62, 0.11, 0.24], [0.5, 0.62, 0.11, 0.24], [0.62, 0.7, 0.08, 0.15], [0.7, 0.77, 0.05, 0.2], [0.31, 0.38, 0.06, 0.24], [0.84, 0.92, 0.03, 0.18]] as const;

/**
 * The eye as the skin picture has it (tile "eyes" of skin.webp, measured; linear): the iris's colour, taken over its
 * fibres, and the whites'. A person's own iris is put in by the picture's brightness over the first's (the shader's
 * 4.0, 13.5, 1.4 are the weights of red, green and blue over that iris's brightness, 0.053), their whites by the second.
 */
export const EYE_PIC = { iris: new THREE.Color().setRGB(0.095, 0.044, 0.018), white: new THREE.Color().setRGB(0.52, 0.44, 0.4) };

/**
 * The paint that is seen as this colour (linear; changed in place). Who somebody is says how their skin, lips and hair
 * look; but between paint and picture are the day's light and the game's tone curve (three.js's ACES at the game's
 * exposure), and that curve isn't kind to skin: it pales and yellows a fair face, turns an olive one mustard, a brown one
 * orange, and makes the darkest nearly black. So the curve is gone through backwards, for something facing the light at
 * three in the afternoon. (A colour no paint is light enough for comes out as near it as paint can be, in the same hue.)
 */
export function paintFor(c: THREE.Color): THREE.Color {
  const { r, g, b } = c;
  for (let dim = 1; dim > 0.3; dim *= 0.96) {
    // the curve's last matrix, its curve, its first: each undone
    const back = (v: number) => {
      const a = 0.983729 * v - 1, h = 0.432951 * v - 0.0245786, k = 0.238081 * v + 0.000090537;
      return (-h - Math.sqrt(Math.max(h * h - 4 * a * k, 0))) / (2 * a);
    };
    ACES_OUT.setRGB(r * dim, g * dim, b * dim);
    unmix(ACES_OUT, OUT_BACK);
    ACES_OUT.setRGB(back(Math.max(ACES_OUT.r, 0)), back(Math.max(ACES_OUT.g, 0)), back(Math.max(ACES_OUT.b, 0)));
    unmix(ACES_OUT, IN_BACK);
    c.setRGB(Math.max(ACES_OUT.r, 0) / DAY.r, Math.max(ACES_OUT.g, 0) / DAY.g, Math.max(ACES_OUT.b, 0) / DAY.b);
    if (Math.max(c.r, c.g, c.b) <= LIGHTEST) break;
  }
  return c;
}
const ACES_OUT = new THREE.Color();
const unmix = (c: THREE.Color, m: THREE.Matrix3) => { const { r, g, b } = c, e = m.elements; c.setRGB(e[0]! * r + e[3]! * g + e[6]! * b, e[1]! * r + e[4]! * g + e[7]! * b, e[2]! * r + e[5]! * g + e[8]! * b); };
/** three.js's two matrices either side of its ACES curve (tonemapping_pars_fragment), turned round */
const IN_BACK = new THREE.Matrix3().set(0.59719, 0.35458, 0.04823, 0.076, 0.90834, 0.01566, 0.0284, 0.13383, 0.83777).invert();
const OUT_BACK = new THREE.Matrix3().set(1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602).invert();
/** what a white wall facing the sun gives back at three in the afternoon (measured), times the game's exposure over the curve's own 0.6 */
const DAY = { r: (0.93 * 1.05) / 0.6, g: (0.94 * 1.05) / 0.6, b: (0.87 * 1.05) / 0.6 };
/** no paint gives back more than this of any colour */
const LIGHTEST = 1.05;

/** how high the eyes are as a body rests, m: a lens is graded by it */
const eyesAt = new WeakMap<PeopleKit, Record<string, number>>();
export function eyeLine(kit: PeopleKit, sex: "m" | "f"): number {
  let k = eyesAt.get(kit);
  if (!k) eyesAt.set(kit, k = {});
  if (k[sex] === undefined) {
    const name = `eyes_${sex}`, eyes = typeof kit.has === "function" && kit.has(name) ? kit.piece(name) : null;
    // (the piece has the teeth and the mouth's lining too, a hand's width lower: the eyes are its top three centimetres)
    let top = -Infinity, y = 0, n = 0;
    if (eyes) for (let i = 0; i < eyes.n; i++) top = Math.max(top, eyes.pos[i * 3 + 1]!);
    if (eyes) for (let i = 0; i < eyes.n; i++) if (eyes.pos[i * 3 + 1]! > top - EYE_HIGH) { y += eyes.pos[i * 3 + 1]!; n++; }
    k[sex] = n ? y / n : 1.6;
  }
  return k[sex]!;
}
/** an eyeball's height, with room: what of the eyes' piece is within this of its top is eyes, m */
const EYE_HIGH = 0.032;

/**
 * A hat's brim, for the sun's shadow under it (the sun's map can't draw one: a brim is two of its texels): how high
 * its underside is, where the middle of its outline is from front to back, and one over half its width and over its
 * reach forward from there; all as the body rests, m. It's found among the person's own points, once for each
 * shape they're drawn in: whatever is worn over the brow and stands out in front of the eyes by a few centimetres
 * (a cap's peak, a hard hat's or a sun hat's brim, a helmet's edge; not a headcloth lying on the forehead, nor a
 * pair of glasses, which are lower). null: nothing does.
 */
const brims = new WeakMap<THREE.BufferGeometry, THREE.Vector4 | null>();
export function brimOf(g: THREE.BufferGeometry): THREE.Vector4 | null {
  let found = brims.get(g);
  if (found !== undefined) return found;
  found = null;
  const at = g.getAttribute("position"), meta = g.getAttribute("aMeta");
  if (at && meta) {
    // the eyes: the top of what's in the eyes' slot (teeth are in it too, lower), and how far forward they come
    let top = -Infinity, ey = 0, ez = -Infinity, n = 0;
    for (let i = 0; i < at.count; i++) if (meta.getX(i) < 0.5) top = Math.max(top, at.getY(i));
    for (let i = 0; i < at.count; i++) if (meta.getX(i) < 0.5 && at.getY(i) > top - EYE_HIGH) { ey += at.getY(i); ez = Math.max(ez, at.getZ(i)); n++; }
    ey /= n || 1;
    // what's worn and stands out over them
    let reach = -Infinity, wide = 0, m = 0;
    const brim = (i: number) => { const s = meta.getX(i), y = at.getY(i) - ey; return s > 2.5 && s !== SLOT.lens && s !== SLOT.beard && y > BRIM.over && y < BRIM.top && Math.abs(at.getX(i)) < BRIM.side && at.getZ(i) > ez + BRIM.out; };
    if (n) for (let i = 0; i < at.count; i++) if (brim(i)) { reach = Math.max(reach, at.getZ(i)); wide = Math.max(wide, Math.abs(at.getX(i))); m++; }
    if (m >= 3 && reach > ez + BRIM.least) {
      // (its underside: the outer half of it, which the crown's own points aren't among)
      let y = 0, k = 0;
      const outer = ez + BRIM.out + (reach - ez - BRIM.out) / 2;
      for (let i = 0; i < at.count; i++) if (brim(i) && at.getZ(i) >= outer) { y += at.getY(i); k++; }
      const middle = ez - BRIM.back;
      found = new THREE.Vector4(y / k - 0.004, middle, 1 / Math.max(wide * 1.15, BRIM.wide), 1 / (reach - middle));
    }
  }
  brims.set(g, found);
  return found;
}
/** Where a headcloth's picture is on the clothes', found among its own points (the square's corners are three of them): its middle across, its top, and metres for each step across and down. All 0: none's worn. */
const draped = new WeakMap<THREE.BufferGeometry, THREE.Vector4>();
export function drapedAt(g: THREE.BufferGeometry): THREE.Vector4 {
  let found = draped.get(g);
  if (found) return found;
  found = new THREE.Vector4();
  const uv = g.getAttribute("uv"), meta = g.getAttribute("aMeta");
  if (uv && meta) {
    let u0 = 9, u1 = -9, v0 = 9, v1 = -9;
    for (let i = 0; i < uv.count; i++) {
      if (meta.getX(i) !== SLOT.head || (meta.getY(i) !== SCARF_FLAG.m && meta.getY(i) !== FLIPPED)) continue;
      const u = uv.getX(i), v = uv.getY(i);
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    if (u1 > u0) found.set((u0 + u1) / 2, v1, SQUARE / (u1 - u0), SQUARE / 2 / (v1 - v0));
  }
  draped.set(g, found);
  return found;
}
/** a headcloth's fold from end to end, m (tools/people/headcloth.py LONG) */
const SQUARE = 1.15 * Math.SQRT2;
/** a brim, from the eyes (m): over them by at least this and at most that, no further to a side, out in front of them by this, the furthest of it by that; its outline's middle this far behind their front, and half as wide as this at the least */
const BRIM = { over: 0.03, top: 0.2, side: 0.16, out: 0.03, least: 0.045, back: 0.04, wide: 0.085 };

/**
 * Woven and printed patterns. The woven ones run with the cloth (across and down each piece as it was cut, so a stripe
 * follows a sleeve and breaks at a seam); `block` and `chest` are where on the body: sleeves and yoke, a badge on the breast.
 */
export const PATTERN = { plain: 0, hoops: 1, stripes: 2, check: 3, plaid: 4, print: 5, dots: 6, shemagh: 7, pinstripe: 8, microcheck: 9, melange: 10, block: 11, chest: 12,
  // (headcloths': more ways a red one is laid out, white ones with a weave of their own, a winter wool, a turban's, a cap's)
  shemaghBold: 13, shemaghBorder: 14, shemaghWorked: 15, selfCheck: 16, selfStripe: 17, wool: 18, massar: 19, kumma: 20 } as const;
export type PatternName = keyof typeof PATTERN;

const vertexHead = (near: boolean): string => /* glsl */ `
attribute vec4 aMeta;
#ifdef USE_SHADE
attribute vec4 aShade;
#endif
uniform vec3 uTint[${N}];
uniform vec3 uTint2[${N}];
uniform vec3 uCloth[${N}];
uniform vec4 uFabric[${N}];
${near ? `uniform vec2 uYarn[${N}];
uniform vec4 uBrim;
uniform float uBrimBy;
uniform vec3 uSunWay;` : ""}
uniform vec4 uLegs;
uniform float uHips;
uniform vec3 uEyes;
uniform vec3 uNeck;
varying vec3 vRest;
varying vec4 vTintA;
varying vec4 vTintB;
varying vec4 vKind;
varying vec4 vFabric;
varying vec4 vWeave;
`;

/**
 * A robe that hangs (cloak.ts): its net's places and the ways it faces come in a picture, and each point
 * of the robe is laid on it, as far off it as it was made. `hung`: how much of a point the net carries.
 */
const NET = /* glsl */ `
attribute vec4 aHang;
attribute vec4 aOff;
attribute vec4 aFace;
uniform highp sampler2D uNet;
uniform vec3 uHung;
float hung = 0.0;
vec3 hungAt;
vec3 hungFace;
void hang() {
  hung = aHang.z * uHung.z;
  if (hung <= 0.0) return;
  vec2 g = vec2(aHang.x * uHung.x, aHang.y * (uHung.y - 1.0));
  ivec2 i = ivec2(min(floor(g), uHung.xy - vec2(1.0, 2.0)));
  vec2 f = g - vec2(i);
  ivec2 n = ivec2(0, int(uHung.y));
  vec3 a = texelFetch(uNet, i, 0).xyz, b = texelFetch(uNet, i + ivec2(1, 0), 0).xyz, c = texelFetch(uNet, i + ivec2(0, 1), 0).xyz, d = texelFetch(uNet, i + ivec2(1, 1), 0).xyz;
  vec3 out_ = normalize(mix(
    mix(texelFetch(uNet, i + n, 0).xyz, texelFetch(uNet, i + n + ivec2(1, 0), 0).xyz, f.x),
    mix(texelFetch(uNet, i + n + ivec2(0, 1), 0).xyz, texelFetch(uNet, i + n + ivec2(1, 1), 0).xyz, f.x), f.y));
  vec3 round_ = mix(b - a, d - c, f.y);
  round_ = normalize(round_ - out_ * dot(round_, out_));
  vec3 down_ = cross(out_, round_), o = aOff.xyz * ${OFFSET.toFixed(3)};
  hungAt = mix(mix(a, b, f.x), mix(c, d, f.x), f.y) + round_ * o.x + out_ * o.y + down_ * o.z;
  hungFace = round_ * aFace.x + out_ * aFace.y + down_ * aFace.z;
}
`;
/**
 * A face that moves (A1's aMime, D's FaceState): lids that shut, a jaw that opens, the corners of a mouth, eyeballs
 * that turn, each a turn or a shift of the resting points before the bones have them. Only in the close-up shader.
 */
const MIME = /* glsl */ `
attribute vec4 aMime;
uniform vec3 uMimeEyes[2];
uniform vec2 uMimeHinge;
uniform vec4 uFace;
uniform vec2 uGaze;
// (about a line across the face through 'about', y and z: more than 0 turns what's in front down)
void nod(inout vec3 p, inout vec3 n, vec2 about, float a) {
  float c = cos(a), s = sin(a);
  vec2 d = p.yz - about;
  p.yz = about + vec2(d.x * c - d.y * s, d.x * s + d.y * c);
  n.yz = vec2(n.y * c - n.z * s, n.y * s + n.z * c);
}
void mime(inout vec3 p, inout vec3 n) {
  // (uFace.w: this body's points say how they move; without, the fourth number reads 1 on every point)
  if (uFace.w < 0.5 || aMime == vec4(0.0)) return;
  vec3 eye = p.x > 0.0 ? uMimeEyes[0] : uMimeEyes[1];
  if (aMime.w > 0.5) {
    // an eyeball: to where they look, up and to their left
    nod(p, n, eye.yz, -uGaze.y);
    float c = cos(uGaze.x), s = sin(uGaze.x);
    vec2 d = p.xz - eye.xz;
    p.xz = eye.xz + vec2(d.x * c + d.y * s, d.y * c - d.x * s);
    n.xz = vec2(n.x * c + n.z * s, n.z * c - n.x * s);
    return;
  }
  nod(p, n, eye.yz, aMime.x * 1.2 * uFace.x);
  nod(p, n, uMimeHinge, aMime.y * 0.5 * uFace.y);
  p += vec3(sign(p.x) * 0.62, 0.62, -0.48) * (aMime.z * 0.012 * uFace.z);
}
`;
const NET_FACE = /* glsl */ `#include <skinnormal_vertex>
#ifdef USE_SHADE
scarf(aShade.yw);
if (scarfed) objectNormal = scarfFace;
#endif
hang();
if (hung > 0.0) objectNormal = mix(normalize(objectNormal), normalize(hungFace), hung);`;

/**
 * Skirts that aren't hung on a net (a saree; anyone far off): a point between the legs follows both, half each, and when one leg reaches out (a
 * running stride) half isn't far enough: the leg comes through. So it goes with whichever leg takes
 * it further out from the body, blending over a couple of centimetres (tools/people measures this).
 */
const SKIRT = /* glsl */ `#include <skinning_vertex>
#ifdef USE_SKINNING
if (aMeta.y > 0.5 && aMeta.y < 1.5 && hung < 1.0) {
  vec4 l = step(uLegs.x, skinIndex) * step(skinIndex, uLegs.yyyy) * skinWeight;
  vec4 r = step(uLegs.z, skinIndex) * step(skinIndex, uLegs.wwww) * skinWeight;
  float wl = dot(l, vec4(1.0)), wr = dot(r, vec4(1.0)), both = wl + wr;
  if (wl > 0.01 && wr > 0.01) {
    vec4 o = skinWeight - l - r;
    vec4 rest = (boneMatX * skinVertex) * o.x + (boneMatY * skinVertex) * o.y + (boneMatZ * skinVertex) * o.z + (boneMatW * skinVertex) * o.w;
    vec4 pl = rest + ((boneMatX * skinVertex) * l.x + (boneMatY * skinVertex) * l.y + (boneMatZ * skinVertex) * l.z + (boneMatW * skinVertex) * l.w) * (both / wl);
    vec4 pr = rest + ((boneMatX * skinVertex) * r.x + (boneMatY * skinVertex) * r.y + (boneMatZ * skinVertex) * r.z + (boneMatW * skinVertex) * r.w) * (both / wr);
    vec3 out_ = normalize(mat3(getBoneMatrix(uHips)) * vec3(position.x, 0.0, position.z + 0.0001));
    float k = clamp(wl / both + 1.0 / (1.0 + exp(-60.0 * dot(pl.xyz - pr.xyz, out_))) - 0.5, 0.0, 1.0);
    transformed = (bindMatrixInverse * mix(pr, pl, k)).xyz;
  }
}
if (hung > 0.0) transformed = mix(transformed, hungAt, hung);
if (scarfed) transformed = scarfAt;
#endif`;

/**
 * Seen from their own eyes: their head, and what's on it, drawn in to a point in their neck, out of the
 * way. Only as they're drawn: their shadow keeps its head. (`uEyes`: the head's bones, first to last,
 * and whether; `uNeck`: where the head's bone rests.)
 */
const HEADLESS = /* glsl */ `
#ifdef USE_SKINNING
if (uEyes.z > 0.5) {
  float own = dot(step(uEyes.xxxx, skinIndex) * step(skinIndex, uEyes.yyyy), skinWeight);
  if (own > 0.0) transformed = mix(transformed, (bindMatrixInverse * getBoneMatrix(uEyes.x + 0.6) * vec4(uNeck, 1.0)).xyz, own);
}
#endif`;

/**
 * Pixels on an edge are shaded where the triangle isn't, unless what's carried across it is read
 * inside it ("centroid"): a fold seen edge-on then shows dark specks along its edge.
 */
const inside = (chunk: string) => chunk.replace(/\bvarying\b/g, "centroid varying");
/**
 * Cloth has two sides, but it's only seen from inside where both its triangle and the way it faces say so.
 * Just past the edge of a fold the triangle is turned away while the cloth's smooth normal still isn't, and
 * turning that round would light it from behind (more dark specks); and along a shoulder, or in the pinch of
 * an armpit, a coarse triangle still faces you while its normals lean well away (dark patches with hard edges).
 */
const FACING = THREE.ShaderChunk.normal_fragment_begin.replace(
  "float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;",
  "float faceDirection = ! gl_FrontFacing && dot( normalize( vNormal ), normalize( vViewPosition ) ) < - 0.2 ? - 1.0 : 1.0;",
// (across and down the picture in texels, not in shares of it: it's twice as wide as it is high, and
// the bumps would lean half as much across as down)
// (and where the normals lean away from the eye altogether, it's lit as the flat triangle it is: it came out black)
).replace("vNormalMapUv", "clothAt").replace("#if defined( USE_NORMALMAP_TANGENTSPACE )", `vec3 facet = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) );
	normal = normalize( mix( facet, normal, smoothstep( - 0.5, 0.0, dot( normal, normalize( vViewPosition ) ) ) ) );
#if defined( USE_NORMALMAP_TANGENTSPACE )`);
const BUMPS = /* glsl */ `{
  normal = normalize( tbn * vec3( clothBump * normalScale, sqrt( saturate( 1.0 - dot( clothBump, clothBump ) ) ) ) );
  vec3 eye = normalize( vViewPosition );
  normal = normalize( normal + eye * max( 0.0, 0.05 - dot( normal, eye ) ) );
  float edge = 1.0 - saturate( dot( normal, eye ) );
  clothRim = hairy > 0.0 ? 0.0 : vFabric.y * edge * edge * edge;
  hairWay = normalize( tbn[ 1 ] );
  // (short hairs on a shell run the way hair falls, the same all over a head: by its picture they'd turn at every triangle, and the shine with them)
  if ( vWeave.y > 4.5 ) { hairShine = min( 1.0, length( vWeave.xzw ) ); hairWay = normalize( vWeave.xzw ); }
  // (hair cut close to the skin has hardly any)
  else if ( abs( vWeave.y - 3.0 ) > 0.5 ) hairShine = abs( vWeave.y - 2.0 ) < 0.5 ? 0.4 : 1.0, hairWay = normalize( nonPerturbedNormal * dot( viewMatrix[ 1 ].xyz, nonPerturbedNormal ) - viewMatrix[ 1 ].xyz + hairWay * 0.2 );
  skinFace = nonPerturbedNormal;
}`;

/**
 * Cloth as each light lies on it: as on anything, and then a little fuller where the light comes from
 * the side (a soft surface has always some of itself turned to it), and at the edges, where the fuzz
 * stands up into it.
 */
const clothLight = (near: boolean): string => /* glsl */ `${without("lights_physical_pars_fragment")}
void RE_Direct_Cloth( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  RE_Direct_Physical( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  float lies = saturate( dot( geometryNormal, directLight.direction ) );
  if ( skinny > 0.0 ) {
    // skin: light goes in, spreads and comes out again, red the furthest: it reaches round to where the sun doesn't,
    // and small bumps are softer in it than in the shine on them
    vec3 round_ = uSkinRound * skinny;
    vec3 all_ = saturate( ( mix( vec3( dot( skinFace, directLight.direction ) ), vec3( dot( geometryNormal, directLight.direction ) ), vec3( 0.3, 0.65, 0.8 ) ) + round_ ) / ( 1.0 + round_ ) );
    reflectedLight.directDiffuse += ( mix( vec3( lies ), all_, skinny ) - lies ) * directLight.color * BRDF_Lambert( material.diffuseContribution );
${near ? `    // (thin skin with the light behind it, an ear, a nostril's wing, the web of a hand, glows with the blood in it)
    // (the light reaches round further where it's thin: see the sun's own lines; what comes through is the skin's colour, redder)
    reflectedLight.directDiffuse += directLight.color * BRDF_Lambert( material.diffuseContribution ) * vec3( 1.0, 0.3, 0.14 ) * ( 0.7 * skinThin * saturate( 0.2 - dot( skinFace, directLight.direction ) ) );` : ""}
    if ( hairy <= 0.0 ) return;
  }
  if ( hairy > 0.0 ) {
    // hair shines along a band across its strands${near ? ", twice: a pale one, and nearer the tips one of its own colour" : " (from far off the one of its own colour, nearer the tips)"}
    vec3 way = ${near ? "normalize( hairWay + geometryNormal * ( hairTone - 0.5 ) * 0.5 )" : "hairWay"}, mid = normalize( directLight.direction + geometryViewDir );
    float b = dot( normalize( way - geometryNormal * 0.16 ), mid );
    float over = smoothstep( - 0.15, 0.35, dot( skinFace, directLight.direction ) ) * hairy * hairy * hairShine;
    vec3 shine = ( 0.01 + 0.5 * material.diffuseContribution ) * pow( max( 0.0, 1.0 - b * b ), 20.0 );
${near ? "    float a = dot( normalize( way + geometryNormal * 0.10 ), mid ); shine += vec3( 0.035 ) * pow( max( 0.0, 1.0 - a * a ), 80.0 );" : ""}
    reflectedLight.directSpecular += shine * over * directLight.color;
    // (and light goes some way in round the side)
    float round_ = saturate( ( dot( skinFace, directLight.direction ) + 0.35 ) / 1.35 );
    reflectedLight.directDiffuse += ( max( lies * 0.6 + round_ * 0.5, lies * 0.8 ) - lies ) * min( 1.0, hairy * 2.0 ) * directLight.color * BRDF_Lambert( material.diffuseContribution );
    return;
  }
  // (half as a surface is lit, half as a painter lights one: from full on to half way round the back)
  float wrapped = saturate( 0.5 + 0.5 * dot( mix( geometryNormal, skinFace, 0.35 ), directLight.direction ) );
  reflectedLight.directDiffuse += ( ( vWeave.y > 0.5 ? 0.3 : 0.45 ) * ( wrapped * wrapped - lies ) ) * directLight.color * BRDF_Lambert( material.diffuseContribution );
  reflectedLight.directDiffuse += lies * ( vFabric.x * ( 1.0 - lies ) + clothRim ) * directLight.color * BRDF_Lambert( material.diffuseContribution );
${near ? `  if ( gloss.x > 0.0 ) {
    // the lustre of smooth yarn: none looking straight at it, most where the light glances off towards an eye that glances along it
    vec3 mid = normalize( directLight.direction + geometryViewDir );
    float nh = dot( geometryNormal, mid ), nv = saturate( dot( geometryNormal, geometryViewDir ) );
    reflectedLight.directSpecular += directLight.color * ( gloss.x * ( 2.0 + gloss.y ) * pow( saturate( 1.0 - nh * nh ), 0.5 * gloss.y ) * lies * 0.04 / ( lies + nv - lies * nv + 0.001 ) );
  }` : ""}
}
#undef RE_Direct
#define RE_Direct RE_Direct_Cloth
#if NUM_DIR_LIGHTS > 0 && defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
uniform mat4 directionalShadowMatrix[ NUM_DIR_LIGHT_SHADOWS ];
#endif
// What shows in a smooth surface looking along r (as the eye has it). There's no picture of the surroundings to look up:
// it's the sky${near ? ", paler low down in its haze," : ""} over the ground, as the sky's own lamp has them; at night, the road under the
// street lamps. The rougher the surface, the more they run together.
vec3 mirrored( vec3 r, float rough ) {
  float up = dot( r, viewMatrix[ 1 ].xyz ), soft = 0.05 + 0.95 * rough, high = smoothstep( - soft, soft, up );
  vec3 seen = lampGlow * mix( 0.13, 0.04, high );
  #if NUM_HEMI_LIGHTS > 0
  seen += mix( hemisphereLights[ 0 ].groundColor, hemisphereLights[ 0 ].skyColor${near ? " * ( 1.0 + ( 1.0 - rough ) * ( 1.0 - smoothstep( 0.0, 0.6, up ) ) )" : ""}, high ) * RECIPROCAL_PI;
  #endif
  return seen;
}`;

/**
 * The sky and the street in whatever is smooth: skin, eyes, hair, leather, a helmet. (Three.js's own sum for a
 * picture of the surroundings, given this instead. Cloth is no mirror, and most of a person: it's left out.)
 */
const mirror = (near: boolean): string => /* glsl */ `#include <lights_fragment_maps>
// (hair none: every strand leans its own way, and would glitter with it. Skin a third, and by its shape without its
// pores, for the same reason: the rest of what it could mirror is its own hollows, the next person, a wall)
if ( vFabric.w <= 0.0 ) radiance += mirrored( reflect( - geometryViewDir, mix( geometryNormal, nonPerturbedNormal, skinny ) ), material.roughness ) * ( 1.0 - 0.7 * skinny ) * ( 1.0 - hairy );
${near ? `// (cloth with a lustre: the sky along its edges)
else if ( gloss.x > 0.0 ) { float glance = 1.0 - saturate( dot( geometryNormal, geometryViewDir ) ); reflectedLight.indirectSpecular += mirrored( geometryNormal, 1.0 ) * ( gloss.x * glance * glance ); }
if ( eyeGlint > 0.0 ) reflectedLight.indirectSpecular += mirrored( viewMatrix[ 1 ].xyz, 0.0 ) * ( 2.5 * eyeGlint );
// a lens is glass over its tint, and bowed: the sky in its upper half, the street in its lower, more of both the
// more it's glanced along (a dark lens was a flat black shape)
if ( abs( vKind.x - 12.0 ) < 0.5 ) {
  vec3 bowed = normalize( nonPerturbedNormal + viewMatrix[ 1 ].xyz * ( ( vRest.y - uLens.x ) / ( uLens.y - uLens.x ) - 0.5 ) * 0.6 );
  float glance = 1.0 - saturate( dot( bowed, geometryViewDir ) );
  reflectedLight.indirectSpecular += mirrored( reflect( - geometryViewDir, bowed ), 0.2 ) * ( 0.1 + 0.6 * glance * glance * glance );
}` : ""}`;

/**
 * The sun's shadow is asked for from a little further off the cloth where the light only grazes it: its
 * map's texels are four centimetres, and their steps would show as bands across a white robe. Only there,
 * or what lies close over the cloth (a ghutra's edge on the chest) would throw no shadow on it.
 *
 * Skin and eyes ask the map only about what is further off towards the sun than a head is deep: a wall, a tree,
 * the next person. Their own head, hair and hat it can't tell them about: a nose is one of its texels, a brim two,
 * and where the sun grazes a cheek a texel is deeper than the head. Asked all the same (as it was, a centimetre
 * off), a face in side light was cut across by a dark toothed patch. A face's own shadows are made otherwise: what
 * turns from the sun gets none of it (the edge is the skin's own roundness), what's in a hollow gets less (the
 * points' share of the sky, `shadeOpen`), and a hat's brim keeps it off by where it is (`brimOf`, close up).
 * (Tried and left, with pictures: a wider ring; asking past the head only where the sun grazes, whose edge is a
 * depth's and as hard as a knife.) The clouds' shadow, where they stand, takes its share (`uSun`).
 *
 * (Made when the first of them is drawn, not when this file is read: by then world/env has put the street lamps'
 * light into three.js's own, and what the lamps give is kept for the mirror and the rim: `lampGlow`, `lampSide`.)
 */
/** skin asks the sun's map only about what's further off than this towards the sun, m */
const OWN = "0.3";
/**
 * The world steps over the sun, and the five reads of its shadow, on whatever is turned from it (world/env/lightLoop.ts):
 * by the surface's own bumps, and at once. On skin and hair the sun reaches round a little past where they turn from
 * it, and that cut it off along a hard line that every pore put a tooth in: the dark patch across a face in side
 * light. People step over it where there's none of it left after their own soft edge (the line under SUN_INFO); skin
 * never does: whether the sun reaches where it stands (sunReach) is what says whether the ground round it is lit, for
 * the light that comes back up under a chin, and half a face not knowing was a pale patch on a face in the shade.
 */
const SUN_SKIP = "max( dot( geometryNormal, directLight.direction ), dot( geometryClearcoatNormal, directLight.direction ) ) > 0.0";
const SHADOW_ASK = "directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]";
const SHADOW_ARGS = "directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ]";
const SUN_INFO = "getDirectionalLightInfo( directionalLight, directLight );";
const LAMP_BOUNCE = "reflectedLight.indirectDiffuse += uLampColor * LAMP_ALBEDO * ( lampE * ( 0.04 + lampRound * RECIPROCAL_PI ) );";
const sunlit = (near: boolean): string => THREE.ShaderChunk.lights_fragment_begin.replace(SUN_SKIP, "( skinny > 0.0 || directLight.color != vec3( 0.0 ) )").replace(
  SHADOW_ASK, SHADOW_ASK.replace("*=", "*= sunReach ="),
).replace(
  SHADOW_ARGS,
  `directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius${near ? " * ( 1.0 + skinny )" : ""}, vDirectionalShadowCoord[ i ] + directionalShadowMatrix[ i ] * vec4( sunLift, 0.0 )`,
).replace(SUN_INFO, `${SUN_INFO}
		sunFace = dot( nonPerturbedNormal, directLight.direction );
		directLight.color *= uSun * ( 0.67 + 0.33 * shadeOpen ) * smoothstep( - 0.1 - 0.3 + 0.1 * skinny${near ? " - 0.4 * skinThin" : ""}, 0.06 + 0.1 * skinny, sunFace )${near ? " * ( 1.0 + min( vFabric.z, 0.0 ) )" : ""};
		sunLift = vKind.x < 1.5 ? inverseTransformDirection( directLight.direction, viewMatrix ) * ${OWN} : transformNormalByInverseViewMatrix( nonPerturbedNormal, viewMatrix ) * ( vFabric.w > 0.0 ? 0.07 * ( 1.0 - smoothstep( 0.15, 0.4, sunFace ) ) : 0.012 );`,
).replace(LAMP_BOUNCE, `${LAMP_BOUNCE}
      lampGlow = uLampColor * lampE;${near ? " lampSide = lampRound;" : ""}`);

/**
 * How much of the sun on level ground comes back up onto skin that faces down, over what the sky's own lamp has for
 * the ground: pale paving and sand give back a third of it, half of that reaches a face (the rest goes the other way).
 */
const GROUND = 0.15;
/** the light at night from everything that's lit in a street but isn't a street lamp; and in a lit room */
const DIM = 0.42, INDOORS = 2.4;

/**
 * The sun behind a skirt of thin cloth comes through it a little. In its own shadow it always is, so the
 * shadow is asked of what's more than 0.8 m nearer the sun: a wall, not the man or the rest of his robe.
 * (Less where it's gathered into a fold, with more of it to come through.)
 */
const through = (near: boolean): string => /* glsl */ `#if NUM_DIR_LIGHTS > 0
if ( vFabric.z > 0.0 && vFabric.w > 0.0 ) {
  float away = - dot( normal, directionalLights[ 0 ].direction );
  if ( away > 0.0 ) {
    float open = 1.0;
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    if ( receiveShadow ) {
      mat4 m = directionalShadowMatrix[ 0 ];
      DirectionalLightShadow s = directionalLightShadows[ 0 ];
      open = getShadow( directionalShadowMap[ 0 ], s.shadowMapSize, s.shadowIntensity, s.shadowBias - 0.8 * length( vec3( m[ 0 ].z, m[ 1 ].z, m[ 2 ].z ) ), s.shadowRadius, vDirectionalShadowCoord[ 0 ] );
    }
    #endif
    reflectedLight.directDiffuse += open * away * vFabric.z * clothHollow * clothHollow * directionalLights[ 0 ].color * BRDF_Lambert( material.diffuseContribution );
  }
}
#endif
${near ? `// at night, between lamps: their light from the sides catches the edge of a head, a cheek, a shoulder turned to neither
if ( lampSide > 0.0 && vFabric.w <= 0.0 && hairy <= 0.0 ) {
  float edge = 1.0 - saturate( dot( nonPerturbedNormal, normalize( vViewPosition ) ) );
  reflectedLight.indirectSpecular += lampGlow * ( lampSide * edge * edge * edge * 0.06 );
}` : ""}
#if NUM_DIR_LIGHTS > 0
if ( skinny > 0.0 ) {
  // skin out of the sun isn't one flat tone: the side of the sky the sun is in is the brighter, and where the sun
  // reaches the ground round them its light comes back up from it, under a brim, a brow, a chin (uGround)
  reflectedLight.indirectDiffuse = reflectedLight.indirectDiffuse * ( 0.95 + 0.3 * sunFace ) + directionalLights[ 0 ].color * BRDF_Lambert( material.diffuseContribution ) * ( uGround * sunReach * ( 1.0 - dot( nonPerturbedNormal, viewMatrix[ 1 ].xyz ) ) );
}
#endif
// at night: windows, signs, screens and headlamps all round, that no lamp of the world's stands for (or, in a shop, its own)
reflectedLight.indirectDiffuse += BRDF_Lambert( material.diffuseContribution ) * vec3( 1.0, 0.87, 0.72 ) * ( uDim * ( 0.45 + 0.55 * skinny ) );
{
  // a thin rim of the sky (at night, of the street's lamps) round everything, most where it faces up
  float edge = 1.0 - saturate( dot( nonPerturbedNormal, normalize( vViewPosition ) ) );
  edge *= edge;
  reflectedLight.indirectSpecular += mirrored( normal, 1.0 ) * ( edge * edge * ( 0.13 + 0.12 * dot( nonPerturbedNormal, viewMatrix[ 1 ].xyz ) ) * ( 1.0 - 0.6 * hairy ) );
}
reflectedLight.indirectDiffuse *= clothHollow * ( 1.0 + clothRim );
reflectedLight.indirectSpecular *= clothHollow;`;

/** Under the sea's surface less light gets to them, its red first (the sea's own colour is laid over that): or white cloth shines like a lamp in it. */
const DROWNED = /* glsl */ `{
  float under = uSea - cameraPosition.y + dot( vec3( viewMatrix[ 1 ] ), vViewPosition );
  if ( under > 0.0 ) outgoingLight *= mix( vec3( 1.0 ), vec3( 0.52, 0.33, 0.29 ), smoothstep( 0.0, 0.05, under ) );
}`;

/**
 * What three.js brings along that nobody made of cloth and skin calls: lights with a shape, sheen, helpers for other
 * materials. Its own `#if`s leave these standing, so every program of people carried them; and the pieces for what no
 * person has (morph targets, displacement, batches, glass, lacquer, soap film), which come to nothing but are read.
 * (A test holds that nothing left calls what's gone.)
 */
export const UNUSED = {
  common: ["rand", "average", "isPerspectiveMatrix", "equirectUv", "transformDirection"],
  lights_physical_pars_fragment: ["LTC_Uv", "LTC_ClippedSphereFormFactor", "LTC_EdgeVectorFormFactor", "LTC_Evaluate", "IBLSheenBRDF", "EnvironmentBRDF"],
  whole: ["batching_pars_vertex", "displacementmap_pars_vertex", "morphtarget_pars_vertex", "morphinstance_vertex", "morphcolor_vertex", "batching_vertex", "morphnormal_vertex", "morphtarget_vertex", "displacementmap_vertex",
    "transmission_pars_fragment", "transmission_fragment", "iridescence_pars_fragment", "clearcoat_pars_fragment", "clearcoat_normal_fragment_begin", "clearcoat_normal_fragment_maps", "bumpmap_pars_fragment"],
} as const;
/** one of three.js's pieces without the functions named */
const without = (chunk: "common" | "lights_physical_pars_fragment"): string => UNUSED[chunk].reduce((text: string, name) => {
  const from = text.search(new RegExp(`^(highp )?(vec[234]|float|bool) ${name}\\(`, "m"));
  if (from < 0) return text;
  let to = text.indexOf("{", from);
  for (let deep = 1; deep > 0;) { const c = text[++to]; deep += c === "{" ? 1 : c === "}" ? -1 : 0; }
  return text.slice(0, from) + text.slice(to + 1);
}, THREE.ShaderChunk[chunk]);
const lean = (text: string): string => UNUSED.whole.reduce((t: string, name) => t.replace(`#include <${name}>`, ""), text);

/** (`near`: the shader for people close by, which reads the pictures of what's only seen there) */
const fragmentHead = (near: boolean, merged: boolean): string => /* glsl */ `
varying vec3 vRest;
varying vec4 vTintA;
varying vec4 vTintB;
varying vec4 vKind;
varying vec4 vFabric;
varying vec4 vWeave;
${merged ? "" : "uniform sampler2D uMask;"}
${near ? "uniform sampler2DArray uClose;" : ""}
uniform sampler2D uSkin;
uniform sampler2D uSkinBumps;
uniform vec2 uSkinIs;
uniform vec2 uSmooth;
uniform vec4 uEye;
uniform sampler2D uRobe;
uniform vec4 uRobeIs;
uniform vec4 uDrape;
// what the picture and the threads say of this pixel, and how the light is to lie on it
vec2 clothBump;
vec2 clothAt;
float clothHollow = 1.0;
float clothRim = 0.0;
// how much it is bare skin, which light goes into, and how that faces without its pores
float skinny = 0.0;
vec3 skinFace;
// how far out in the hair it is (0: not hair), which way its strands run${near ? ", and how light this one is" : ""}
float hairy = 0.0;
vec3 hairWay;
float hairShine = 1.0;
// where on the strands' picture a pixel is, m
vec2 hairLies = vec2(0.0);
// short hairs, each one by itself: a fade's, groom.ts; and an eyebrow's
bool shorn = false, browed = false;
${near ? "float hairTone = 0.5;" : `// one number for every strand, 0 … 1, running into the next
float hairAt( float x ) { float i = floor( x ), f = fract( x ); return mix( fract( sin( i * 12.9898 ) * 43758.5453 ), fract( sin( ( i + 1.0 ) * 12.9898 ) * 43758.5453 ), f * f * ( 3.0 - 2.0 * f ) ); }`}
// the sun on this pixel: how far it's turned to it, how far off itself its shadow is asked for, and what nearer than that isn't asked about
float sunFace = 0.0;
vec3 sunLift;
// how much of the sun gets here past what stands between (1: all of it)
float sunReach = 1.0;
// the street lamps' light here at night${near ? ", and how much of it comes from the sides" : ""}
vec3 lampGlow = vec3( 0.0 );
${near ? "float lampSide = 0.0;" : ""}
// how much of the sky this point sees (under a brim, in a collar: less)${near ? ", and how thin the skin is here" : ""}
float shadeOpen = 1.0;
${near ? "float skinThin = 0.0;\n// (a catchlight in an eye: how much of one this pixel is)\nfloat eyeGlint = 0.0;" : ""}
${near ? `// its slot's lustre (how much, and one over how wide), and how much of a metal it is
vec4 gloss;
uniform vec4 uGloss[${N}];` : ""}
uniform float uSun;
uniform float uGround;
uniform float uDim;
uniform vec3 uSkinRound;
uniform vec4 uBlood;
uniform vec4 uIris;
${near ? "uniform vec3 uIris2;" : ""}
uniform vec3 uSclera;
uniform vec3 uBrow;
uniform float uDust;
uniform vec2 uClothIs;
uniform vec3 uWear;
${near ? "uniform vec2 uLens;\nuniform float uFreckles;\nuniform vec3 uMoles[3];" : ""}
uniform vec4 uTiles;
uniform vec4 uFaceTile;
uniform vec4 uGrow;
uniform vec3 uHair;
uniform vec4 uGrey;
uniform vec3 uScalp;
uniform vec4 uLips;
uniform vec2 uBrows;
uniform float uMiddle;
uniform float uSea;
float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
${near ? /* glsl */ `// hairs, where a share 'much' of the skin is covered: how much of this pixel is, how light they are, and their bumps
vec4 hairs(float much, vec2 cloth, vec2 dx, vec2 dy) {
  much = smoothstep(0.0, 1.0, much * 1.08);
  vec4 h = textureGrad(uClose, vec3(cloth, float(${LAYER.hairs})), dx, dy);
  // (told apart only near: from further off, the share itself)
  float wide = max(length(dx), length(dy)) * 256.0, near = 1.0 - smoothstep(1.4, 5.0, wide), w = 0.10 + 0.12 * wide;
  // (and there, tufts of them)
  float tuft = textureGrad(uClose, vec3(cloth * vec2(0.31, 0.17), float(${LAYER.hairs})), dx * vec2(0.31, 0.17), dy * vec2(0.31, 0.17)).b;
  return vec4(mix(clamp(much * (0.80 + 0.40 * tuft), 0.0, 1.0), smoothstep(1.0 - much - w, 1.0 - much + w, h.b) * smoothstep(0.0, 0.06, much), near), mix(0.2 + 0.6 * tuft, h.a, near), (h.xy * 2.0 - 1.0) * near);
}` : ""}
`;

/** (the patterns: the same near and far) */
const patterns = (near: boolean): string => /* glsl */ `
// a stripe, blurred to grey where it is finer than a pixel
float stripe(float x, float share) {
  float w = max(fwidth(x), 1e-4), f = abs(fract(x) - 0.5) * 2.0;
  return mix(smoothstep(share + w, share - w, f), share, clamp(w * 1.2 - 0.3, 0.0, 1.0));
}
// how much of a shape a pixel is in: 'd' how far outside its edge, 'w' a pixel, both in the pattern's own measure
float within(float d, float w) { return clamp(0.5 - d / max(w, 1e-4), 0.0, 1.0); }
// a line across x from a to b, m, never narrower than it would show
float band(float x, float a, float b) { float w = max(fwidth(x), 1e-6); return clamp((min(x + 0.5 * w, b) - max(x - 0.5 * w, a)) / w, 0.0, 1.0); }
// squares tied to one another by thin lines, along the threads
float tied(vec2 p, float square, float line) { return max(stripe(p.x, square) * stripe(p.y, square), max(stripe(p.x, line), stripe(p.y, line))); }
// drops bent over at the tip, one a cell of 'u' (its middle 0): the woollen shawls' own figure, with a line round it
float drop(vec2 q, float w) {
  q.x += 0.16 * smoothstep(0.0, 0.42, q.y) * (q.y + 0.2);
  float wide = 0.21 * sqrt(max(0.0, 1.0 - pow(abs(q.y + 0.12) / 0.34, 2.0))) * smoothstep(0.46, -0.10, q.y), d = max(abs(q.x) - max(wide, 0.045 * smoothstep(0.42, 0.30, q.y)), abs(q.y) - 0.40);
  return max(within(d, w) * (1.0 - within(d + 0.075, w)), within(max(abs(q.x) - 0.022, abs(q.y + 0.08) - 0.20), w));
}
float frayed = 0.0;
/**
 * A headcloth's pattern, laid by where each place is on the square it's cut from: along its threads, and in from its open
 * edges (uDrape: where its picture is on the clothes', and what that comes to in metres; a turban or a cap has no edges here).
 */
float headcloth(float kind, float size, vec2 cloth, vec2 uv) {
  float each = abs(size), e = 1.0, on = 0.0;
  vec2 p = vec2(cloth.x + cloth.y, cloth.y - cloth.x) * 0.7071, both = vec2(1.0);
  if (uDrape.z > 0.0) {
    vec2 st = vec2(uv.x - uDrape.x, uDrape.y - uv.y) * uDrape.zw;
    p = vec2(st.x + st.y, st.y - st.x) * 0.7071;
    both = vec2(0.575 - p.x, 0.575 - p.y);
    e = min(both.x, both.y);
    on = both.x < both.y ? p.y : p.x;
    // (its warp ends, left long and knotted in tufts: the gaps between them in shade)
    if (size < 0.0) frayed = (1.0 - stripe(on / 0.0065, 0.62)) * band(e, -0.01, 0.013);
  }
  vec2 q = p / each;
  // the common one: small checks, and plain lines along the edges
  if (kind < 7.5) return max(tied(q, 0.6, 0.13) * band(e, 0.070, 2.0), max(band(e, 0.029, 0.034), max(band(e, 0.041, 0.053), band(e, 0.060, 0.065))));
  // large checks close together, one broad band
  if (kind < 13.5) return max(tied(q, 0.70, 0.22) * band(e, 0.085, 2.0), max(band(e, 0.022, 0.026), band(e, 0.040, 0.072)));
  // fine checks inside a wide plain margin with two rows of squares in it
  if (kind < 14.5) {
    float row = band(e, 0.036, 0.050) * stripe(on / 0.026, 0.54) + band(e, 0.092, 0.112) * stripe(on / 0.038, 0.52);
    return max(tied(q, 0.56, 0.16) * band(e, 0.150, 2.0), max(row, max(band(e, 0.066, 0.069), max(band(e, 0.074, 0.077), band(e, 0.136, 0.141)))));
  }
  // a broad worked edge, a lattice of diamonds between lines, round open checks
  if (kind < 15.5) {
    vec2 g = vec2(on, e - 0.066) / 0.034, r = abs(fract(vec2(g.x + g.y, g.x - g.y)) - 0.5);
    float w = max(fwidth(g.x), fwidth(g.y)) * 1.4, d = max(r.x, r.y), lattice = mix(max(within(0.40 - d, w), within(d - 0.17, w)), 0.42, clamp(w * 1.3 - 0.3, 0.0, 1.0));
    vec2 star = abs(fract(q) - 0.5);
    float ww = max(fwidth(q.x), fwidth(q.y)) * 1.2, open_ = mix(max(within(star.x + star.y - 0.30, ww), max(within(star.x - 0.035, ww), within(star.y - 0.035, ww))), 0.27, clamp(ww * 1.3 - 0.3, 0.0, 1.0));
    return max(lattice * band(e, 0.030, 0.104), max(open_ * band(e, 0.132, 2.0), max(band(e, 0.020, 0.024), max(band(e, 0.110, 0.115), band(e, 0.120, 0.123)))));
  }
  // white on white: satin squares against plain ones; satin stripes, a broad one between two narrow
  if (kind < 16.5) return max(abs(stripe(q.x, 0.5) - stripe(q.y, 0.5)) * band(e, 0.05, 2.0), band(e, 0.030, 0.042));
  if (kind < 17.5) return max(max(stripe(q.x, 0.34), max(stripe(q.x + 0.30, 0.07), stripe(q.x - 0.30, 0.07))) * band(e, 0.05, 2.0), band(e, 0.030, 0.042));
  // wool: plain, with a woven border of bent drops between lines, and a few of them, larger, in each corner
  if (kind < 18.5) {
    vec2 u = vec2(fract(on / 0.050) - 0.5, (e - 0.072) / 0.066);
    float w = max(fwidth(on / 0.050), fwidth(u.y)) * 1.2, rows = mix(drop(u, w), 0.26, clamp(w * 1.2 - 0.3, 0.0, 1.0)) * band(e, 0.040, 0.104);
    vec2 c = (both - 0.185) / 0.11;
    c = vec2(c.x - c.y, -c.x - c.y) * 0.7071;
    float wc = max(fwidth(c.x), fwidth(c.y)) * 1.2, corner = drop(c, wc) * band(max(both.x, both.y), -1.0, 0.27) * step(max(abs(c.x), abs(c.y)), 0.55);
    float zig = band(abs(fract(on / 0.016) - 0.5) * 0.016 + e, 0.118, 0.121);
    return max(max(rows, corner), max(zig, max(band(e, 0.024, 0.028), max(band(e, 0.032, 0.034), band(e, 0.108, 0.112)))));
  }
  // a turban's: worked all over in rows, each half a step along from the last, sprigs between
  if (kind < 19.5) {
    vec2 g = q + vec2(step(0.5, fract(q.y * 0.5)) * 0.5, 0.0), h = fract(g) - 0.5;
    float w = max(fwidth(q.x), fwidth(q.y)) * 1.2, flower = within(length(fract(g + 0.5) - 0.5) - 0.085 - 0.035 * cos(6.0 * atan(fract(g.y + 0.5) - 0.5, fract(g.x + 0.5) - 0.5)), w);
    return mix(max(drop(h, w), flower), 0.30, clamp(w * 1.2 - 0.3, 0.0, 1.0));
  }
  // a cap's: eyelets in rings of eight, a line of stitches over and under each row
  vec2 k = cloth / each, h = fract(k) - 0.5;
  float w = max(fwidth(k.x), fwidth(k.y)) * 1.2, r = length(h), petals = within(abs(r - 0.27) - 0.07 - 0.05 * cos(8.0 * atan(h.y, h.x)), w);
  return mix(max(max(petals, within(r - 0.07, w)), within(0.46 - max(abs(h.x), abs(h.y)), w) * 0.8), 0.38, clamp(w * 1.2 - 0.3, 0.0, 1.0));
}
${near ? `// a place on the cloth, from the middle of a flower or a dot, as it's seen: cloth that's drawn wider or narrower than it was cut
// (a skirt over the knees, a fold) leaves it round, and as large as it was
vec2 unstretched(vec2 d, vec2 cloth) {
  vec3 px = dFdx(vViewPosition), py = dFdy(vViewPosition);
  vec2 cx = dFdx(cloth), cy = dFdy(cloth);
  float det = cx.x * cy.y - cx.y * cy.x;
  if (abs(det) < 1e-14) return d;
  vec3 u = (px * cy.y - py * cx.y) / det, v = (py * cx.x - px * cy.x) / det;
  float E = max(dot(u, u), 1e-9), F = dot(u, v), area = sqrt(max(E * dot(v, v) - F * F, 1e-12)), k = 1.0 / sqrt(area), e = sqrt(E);
  // (so far and no further: from one of the mesh's triangles to the next it isn't the same, and a flower lying over both was torn)
  float much = clamp(e * k, 0.7, 1.7);
  return vec2(d.x * much + clamp(F / e * k, -0.25, 0.25) * d.y, d.y / much);
}
` : ""}// how much of the second colour a pattern shows here: 'cloth', metres across and down the piece as it was cut
float weave(float kind, float size, vec2 cloth) {
  float down = cloth.y, across = cloth.x;
  if (kind < 1.5) return stripe(down / size, 0.45);
  if (kind < 2.5) return stripe(across / size, 0.35);
  // (checks and plaids: small, and no more than a shade apart)
  if (kind < 3.5) return abs(stripe(down / size * 2.0, 0.5) + stripe(across / size * 2.0, 0.5)) * 0.35;
  if (kind < 4.5) return clamp(stripe(down / size * 2.0, 0.5) * 0.3 + stripe(across / size * 2.0, 0.5) * 0.3 + stripe(down / size + 0.25, 0.08) * 0.4, 0.0, 1.0);
  if (kind > 7.5) {
${near ? `    // a pinstripe: a thread's width, a finger apart
    if (kind < 8.5) return stripe(across / size, 0.07);
    // a check too small to count
    if (kind < 9.5) return abs(stripe(down / size, 0.5) - stripe(across / size, 0.5)) * 0.6;
    // yarn of two colours spun together. 'size' is how far apart its soft unevenness lies (a finger's width: what's
    // still seen of it from across a room); the flecks themselves are a tenth of that wide and eight times as long,
    // along the thread, each row starting somewhere of its own, and gone to their mean once finer than a pixel
    // (the pixel's size taken before the rows are shifted: at a row's edge the shift is a jump, and read as a seam)
    if (kind < 10.5) {
      vec2 u = cloth / size * vec2(10.0, 1.25), m = cloth / size, i = floor(m), f = smoothstep(0.0, 1.0, fract(m));
      float fine = 1.0 - smoothstep(0.35, 1.2, max(fwidth(u.x), fwidth(u.y)));
      float fleck = hash3(vec3(floor(u.x), floor(u.y + hash3(vec3(floor(u.x), 2.0, 7.0)) * 9.0), 5.0));
      float soft = mix(mix(hash3(vec3(i, 1.0)), hash3(vec3(i + vec2(1.0, 0.0), 1.0)), f.x), mix(hash3(vec3(i + vec2(0.0, 1.0), 1.0)), hash3(vec3(i + 1.0, 1.0)), f.x), f.y);
      return 0.35 + (fleck - 0.5) * 0.5 * fine + (soft - 0.5) * 0.16;
    }` : `    // (a pinstripe, a check too small to count, yarn of two colours: from here, what each comes to)
    if (kind < 10.5) return kind < 8.5 ? 0.07 : kind < 9.5 ? 0.3 : 0.35;`}
    // the sleeves and the yoke in the other colour (the body rests with its arms straight out)
    if (kind < 11.5) return max(step(0.212, abs(vRest.x)) * step(1.25, vRest.y), smoothstep(1.455, 1.465, vRest.y));
    // a badge on the breast, on their left
    vec2 d = abs(vRest.xy - vec2(0.095, 1.335)) - vec2(0.022, 0.014);
    return step(0.0, vRest.z) * (1.0 - smoothstep(0.0, 0.004, length(max(d, 0.0)) - 0.006));
  }
  if (kind < 5.5) {
    // small flowers, scattered: one a cell, turned and moved about
    vec2 u = cloth / size, c = floor(u);
    float h = hash3(vec3(c, 3.0)), h2 = hash3(vec3(c, 9.0));
    vec2 d = fract(u) - 0.5 - (vec2(h, h2) - 0.5) * 0.45;${near ? "\n    d = unstretched(d, cloth);" : ""}
    float r = length(d), petals = 0.20 + 0.09 * cos(5.0 * atan(d.y, d.x) + h * 6.28), w = fwidth(u.x) + fwidth(u.y);
    float bloom = smoothstep(petals + w, petals - w, r) * (1.0 - smoothstep(0.075 + w, 0.055 - w, r));
    return mix(bloom * step(0.25, h2), 0.14, clamp(w * 1.4 - 0.25, 0.0, 1.0));
  }
  vec2 q = cloth / size;
  q.x += step(0.5, fract(q.y * 0.5)) * 0.5;
  float w = (fwidth(cloth.x) + fwidth(cloth.y)) / size;
  return mix(smoothstep(0.24 + w, 0.24 - w, length(${near ? "unstretched(fract(q) - 0.5, cloth)" : "fract(q) - 0.5"})), 0.18, clamp(w * 1.5 - 0.3, 0.0, 1.0));
}
`;

/** what the pictures' numbers come to from too far off to tell a strand, a pore from the next (skin.ts makes them: a test holds these to it) */
export const FAR_OFF = { strands: 0.52, hairs: 0.62, pores: 0.7 } as const;

/**
 * A pixel's colour, bumps and roughness. `near`: with what's only seen close to (the other shader has what those come to).
 * `merged`: the clothes' shade and where their second colour goes are two numbers of one picture (kit.header.merged).
 */
const colour = (near: boolean, merged: boolean): string => /* glsl */ `
vec4 pic;
float mark = 0.0;
${near ? "gloss = uGloss[int(vKind.x + 0.5)];" : ""}
clothAt = vMapUv * uClothIs;
{
  vec2 sx = dFdx( vMapUv ), sy = dFdy( vMapUv );
  // (read a little sharper than they'd be by the size of a pixel, the folds and the seams are in them: close up. From where
  // a pixel is three of the picture's own, they'd flicker with every step)
  if (vWeave.y < 2.5) {
    vec2 own = vWeave.y > 1.5 ? uSkinIs : vWeave.y > 0.5 ? uRobeIs.xy : uClothIs;
    float sharp = mix( 0.7, 1.0, smoothstep( 1.0, 2.6, max( length( sx * own ), length( sy * own ) ) ) );
    sx *= sharp; sy *= sharp;
  }
  if (vWeave.y > 2.5) {
    if ( vWeave.y > 4.5 ) {
      // (hair with a shape, groom.ts: two metres of picture, a half of its length for each kind of strand, 0 straight to 3 coiled)
      hairLies = vMapUv * 2.0; sx *= 2.0; sy *= 2.0;
      float curl = floor( hairLies.y * 2.0 );
      shorn = hairLies.x > 1.0 && curl > 0.5; browed = hairLies.x > 1.0 && !shorn;
      if ( shorn ) { curl = curl > 2.5 ? 3.0 : 0.0; hairLies *= 1.5; sx *= 1.5; sy *= 1.5; }
      // (no hair is ruled with a ruler: each wanders a little on its way, and a wavy one more)
      vec3 bend = curl < 0.5 ? vec3( 0.0005, 170.0, 330.0 ) : curl < 1.5 ? vec3( 0.0011, 240.0, 330.0 ) : curl < 2.5 ? vec3( 0.0020, 420.0, 260.0 ) : vec3( 0.0011, 1300.0, 620.0 );
      hairLies.x += bend.x * sin( hairLies.y * bend.y + hairLies.x * bend.z + 2.0 * sin( hairLies.x * 95.0 ) ) + 0.00012 * sin( hairLies.y * 520.0 - hairLies.x * 900.0 );
      if ( shorn && curl > 2.5 ) hairLies.y += 0.0011 * sin( hairLies.x * 1500.0 + 3.0 * sin( hairLies.y * 210.0 ) );
    } else hairLies = vMapUv;
${near ? /* glsl */ `    // (hair has no picture: its uv are metres, across the strands and along them)
    bool single = shorn || abs(vWeave.y - 4.0) < 0.5;
    vec2 much = single ? vec2( ${(1 / HAIRS).toFixed(2)} ) : vec2( ${(1 / STRANDS[0]).toFixed(2)}, ${(1 / STRANDS[1]).toFixed(2)} );
    pic = textureGrad( uClose, vec3( hairLies * much, single ? float(${LAYER.hairs}) : float(${LAYER.strands}) ), sx * much, sy * much );
    // (none where it's combed too many ways at once: groom.ts)
    clothBump = vec2( vWeave.y > 4.5 ? mix( 0.5, pic.x, smoothstep( 0.03, 0.2, length( vWeave.xzw ) ) ) : pic.x, 0.5 );` : /* glsl */ `    // (hair: no strand is told from the next from here)
    pic = vec4( 0.5, 0.5, 0.5, abs(vWeave.y - 4.0) < 0.5 ? ${FAR_OFF.hairs} : ${FAR_OFF.strands} );
    // (hair with a shape, as a phone has it close by too: strands reckoned, not fetched, a millimetre wide and in
    // bunches of four, each gone where it's finer than a pixel)
    if ( vWeave.y > 4.5 ) {
      float wide = abs( sx.x ) + abs( sy.x ), strand = hairAt( hairLies.x * 900.0 ), bunch = hairAt( hairLies.x * 240.0 + 0.37 );
      pic.b = mix( 0.5, bunch * 0.6 + strand * 0.4, smoothstep( 0.004, 0.0015, wide ) );
      pic.a = mix( pic.a, 0.12 + 0.5 * strand + 0.3 * bunch, smoothstep( 0.0016, 0.0006, wide ) );
    }
    clothBump = vec2( 0.5 );`}
    clothAt = vMapUv * 1000.0;
  } else if (vWeave.y > 1.5) {
    sx.x += uSmooth.x; sy.y += uSmooth.y;
    pic = textureGrad( uSkin, vMapUv, sx, sy );
    // (a child's is evener: no dark round the eyes, nor down the cheeks)
    if ( uSmooth.x > 0.0 && vKind.x > 0.5 ) pic.rgb = 0.55 * pow( pic.rgb / 0.55, vec3( 0.55 ) );
    clothBump = textureGrad( uSkinBumps, vMapUv, sx, sy ).xy;
    clothAt = vMapUv * uSkinIs;
  } else if (vWeave.y < 0.5) {
    // (dyed cloth, hair, leather: one number, kept as pictures are)
${merged ? `    // (its shade and where its second colour goes, in the one picture)
    pic = textureGrad( map, vMapUv, sx, sy );
    mark = pic.g;
    pic = vec4( vec3( pow( pic.r, 2.2 ) ), 1.0 );` : `    pic = vec4( vec3( pow( textureGrad( map, vMapUv, sx, sy ).r, 2.2 ) ), 1.0 );
    mark = textureGrad( uMask, vMapUv, sx, sy ).r;`}
    if (vFabric.w > 0.0) {
      // (the same garment on two people: folds deeper on one, paler here and there on another, never in the same place)
      float worn = pic.r / uRobeIs.w;
      pic.rgb = vec3( uRobeIs.w * pow( worn, uWear.x ) * ( 1.0 + uWear.y * sin( dot( vRest, vec3( 7.1, 5.3, 9.7 ) ) + uWear.z ) * sin( dot( vRest, vec3( -6.3, 8.9, 5.1 ) ) + 2.3 * uWear.z ) ) );
    }
    // (folds stand out a little more than they were drawn: they're most of what shapes a plain cloth)
    clothBump = ( textureGrad( normalMap, vMapUv, sx, sy ).xy - 0.5 ) * ( vFabric.w > 0.0 ? 1.15 * uWear.x : 1.0 ) + 0.5;
  } else {
    // the robe's own picture: bumps across, bumps down, shade, one above the other
    vec2 third = vec2( 0.0, 1.0 / 3.0 ), at = vec2( vMapUv.x, vMapUv.y * third.y );
    sx.y *= third.y; sy.y *= third.y;
    clothBump = vec2( textureGrad( uRobe, at, sx, sy ).r, textureGrad( uRobe, at + third, sx, sy ).r );
    float shade = textureGrad( uRobe, at + 2.0 * third, sx, sy ).r * uRobeIs.z;
    clothAt = vMapUv * uRobeIs.xy;
    // (part of the shade is the cloth's own, seams and stitches; the hollows are darker for the sky than for the sun)
    pic.rgb = vec3( uRobeIs.w * 0.97 * pow( shade, 0.5 + 0.5 * uWear.x ) );
    // (white in shade is the sky's, not grey)
    pic.rgb *= mix( vec3( 0.90, 0.97, 1.07 ), vec3( 1.0 ), smoothstep( 0.45, 0.95, shade ) );
    clothHollow = mix( 1.0, min( shade, 1.0 ), 0.85 );
  }
}
clothBump = clothBump * 2.0 - 1.0;
${near ? /* glsl */ `{
  // the threads (none once there are two to a pixel: they'd shimmer), and further apart the streaks uneven yarn leaves
  vec2 cloth = clothAt * vWeave.x * 2e-5, cx = dFdx( cloth ), cy = dFdy( cloth ), wide = ( abs( cx ) + abs( cy ) ) * vWeave.z * float(${THREADS});
  if ( vFabric.w > 0.0 ) { // (skin, hair and shoes have none, and needn't ask)
    float seen = 1.0 - smoothstep( 0.25, 0.7, max( wide.x, wide.y ) );
    float streak = textureGrad( uClose, vec3( cloth * 6.7 + 0.37, 0.0 ), cx * 6.7, cy * 6.7 ).a;
    float tone = ( streak * 2.0 - 1.0 ) * vWeave.w;
    if ( seen > 0.0 ) {
      vec3 yarn = textureGrad( uClose, vec3( cloth * vWeave.z, 0.0 ), cx * vWeave.z, cy * vWeave.z ).xyz * 2.0 - 1.0;
      clothBump += yarn.xy * vFabric.w * seen;
      tone += yarn.z * vFabric.w * 0.55 * seen;
    }
    pic.rgb *= 1.0 + tone;
  }
}` : ""}
float rough = vKind.z;
if (abs(vKind.x - 2.0) < 0.5 || vKind.x > 13.5) {
#ifdef HAIR_CARDS
${near ? `  // (where strands are finer than a pixel they're cut by the lock, a millimetre or two wide, and locks finer than one
  // where hair covers half: strand by strand the edge of a head was a row of dots against the sky)
  bool ones = shorn || abs(vWeave.y - 4.0) < 0.5;
  vec2 most = hairLies * ( ones ? vec2( 11.0 ) : vec2( 13.0, 2.4 ) ), mx = dFdx( most ), my = dFdy( most );
  float wide = fwidth( hairLies.x ), locks = textureGrad( uClose, vec3( most, ones ? float(${LAYER.hairs}) : float(${LAYER.strands}) ), mx, my ).b;
  if (shorn) {
    // (short hairs thin out hair by hair from any distance: from further off the same picture larger, so its hairs are
    // never finer than a pixel; blurred they came to a half everywhere, and a fade was cut off along a line)
    float far = clamp( log2( max( wide, 0.0001 ) / 0.0004 ), 0.0, 3.0 ), one = exp2( -floor( far ) ) * ${(1 / HAIRS).toFixed(2)};
    vec2 gx = dFdx( hairLies ), gy = dFdy( hairLies );
    locks = mix( textureGrad( uClose, vec3( hairLies * one, float(${LAYER.hairs}) ), gx * one, gy * one ).b, textureGrad( uClose, vec3( hairLies * one * 0.5, float(${LAYER.hairs}) ), gx * one * 0.5, gy * one * 0.5 ).b, smoothstep( 0.35, 0.65, fract( far ) ) );
  } else locks = mix( mix( pic.b, locks, ( vWeave.y > 4.5 ? smoothstep( 0.0004, 0.0011, wide ) : smoothstep( 0.0002, 0.0007, wide ) ) ), 0.5, smoothstep( 0.0012, 0.003, wide ) );
` : ""}  // strands over what share of it hair covers are left out: where it thins out they end one by one
  float kept = ${near ? "locks" : "pic.b"} - (1.02 - 1.04 * vFabric.x);
${near ? `  #ifdef COVERS
  // (where the picture is drawn with several samples a pixel, a strand's edge takes its share of them: no steps, and nothing to sort)
  // (no softer than the share left out allows: hair that's all there is solid. Close up only: from far off a strand is under a pixel)
  // (only hair grown lock by lock: in shells one over another, with the same strands in each, one that's half there is
  // half there in all of them, and the scalp shows through as a pale dash)
  diffuseColor.a = vWeave.y > 4.5 ? saturate(kept / clamp(fwidth(locks), 1e-4, 1.04 - 1.04 * vFabric.x) + 0.5) : step(0.0, kept);
  // (from further off yet, where even bunches of them are finer than a pixel, a fade lets through as much as is between them)
  if (shorn) diffuseColor.a = mix(diffuseColor.a, saturate(1.15 * vFabric.x), smoothstep(0.0018, 0.0036, wide));
  if (diffuseColor.a <= 0.0) discard;
  #else
  if (kept < 0.0) discard;
  #endif` : "  if (kept < 0.0) discard;"}
#endif
  // (darker down at the roots, and between the locks; never so dark that no light shapes it)
  hairy = vFabric.y;
${near ? `  // grey hairs among the rest, the head's share of them or the beard's: the palest strands first, whole strands
  // (not a pixel here and there: that sparkled), and from where a strand is finer than a pixel just the share,
  // evenly: a head going grey is one grey from across a room
  float grey = vTintB.r > 0.0 ? mix(smoothstep(-0.05, 0.05, pic.a - 0.9 + 0.65 * vTintB.r), vTintB.r, smoothstep(0.00025, 0.0008, fwidth(vMapUv.x))) : 0.0;` : `  // (the share of it that's grey, evenly: no hair is told from the next from here)
  float grey = vTintB.r;`}
  // (a grey hair is lit less unevenly along itself than a dark one, or the palest of them were white sparks)
  if (vWeave.y > 4.5) {
    // (grown lock by lock. Grey comes strand by strand, more of them where that part of the head is lighter, and a
    // dark one among them is no darker than half way back; where strands are finer than a pixel, their share)
    // (and down where it's combed apart, or too many ways at once, no strand is told from the next: groom.ts)
    pic.a = mix(0.5, pic.a, smoothstep(0.35, 0.65, hairy) * smoothstep(0.03, 0.2, length(vWeave.xzw)));
    vec3 own = browed ? uBrow : vTintA.rgb;
    float some = browed ? 0.0 : clamp(vTintB.r + (vFabric.z - 0.5) * min(1.0, 3.0 * vTintB.r) * 0.9, 0.0, 1.0);
    grey = some <= 0.0 ? 0.0 : mix(smoothstep(-0.2, 0.2, (pic.a - 0.2) * 1.25 - 1.0 + some), some, max(0.35, smoothstep(0.00025, 0.0009, fwidth(hairLies.x))));
    if (!browed) own = mix(own, mix(uBrow, uGrey.rgb, 0.45) * 0.78, min(1.0, vTintB.r * 1.5));
    diffuseColor.rgb = max(mix(own, uGrey.rgb, grey) * mix(0.72 + 1.05 * (pic.a - 0.02), 0.84 + 0.25 * pic.a, grey) * (0.88 + 0.24 * vFabric.z) * mix(0.4 + 0.6 * hairy, 0.66 + 0.34 * hairy, grey), vec3(0.008));
    // (light goes on through pale hair: between its locks it is never as dark, or every lock was a brush mark)
    clothHollow = mix(0.4 + 0.6 * hairy, 0.62 + 0.38 * hairy, grey);
  } else {
    diffuseColor.rgb = max(mix(vTintA.rgb, uGrey.rgb, grey) * (0.35 + 1.45 * pic.a - grey * (pic.a - 0.3)) * (0.55 + 0.45 * hairy * hairy), vec3(0.012));
    clothHollow = 0.25 + 0.75 * hairy;
  }
${near ? "  hairTone = pic.a;\n" : ""}  rough = 0.75;
} else if (vKind.x < 0.5) {
  // an eye: in the shade of its lids, the upper one most; its clear front, over the iris, bulges and shines
  vec2 e = ((vMapUv - uEye.xy) / uEye.zw - 0.5) * 2.0;
  float far = length(e), front = smoothstep(0.52, 0.38, far);
  float shade = smoothstep(-0.56, 0.06, e.y) * (1.0 - 0.45 * smoothstep(0.30, 0.95, abs(e.x))) * (1.0 - 0.35 * smoothstep(0.30, 0.60, e.y));
${near ? `  // (teeth and the inside of a mouth are of this piece too: no lids over those)
  if (vTintB.w < 0.5) shade = 1.0;
  // a catchlight: the brightest of the sky, small, on the clear front up and to one side of the pupil
  else eyeGlint = 1.0 - smoothstep(0.03, 0.075, length(e - vec2(0.15, -0.2)));` : ""}
  // the iris: the picture's fibres and its dark pupil, in their own colour${near ? ", another round the pupil, darker in a ring at its edge" : ""}
  vec3 iris = dot(pic.rgb, vec3(4.0, 13.5, 1.4)) * ${near ? "mix(uIris2, uIris.rgb, smoothstep(0.15, 0.30, far)) * (1.0 - 0.45 * uIris.a * smoothstep(0.30, 0.42, far))" : "uIris.rgb"};
  // (the whites, by how theirs differ from the picture's)
  diffuseColor.rgb = mix(pic.rgb * uSclera, iris, smoothstep(0.44, 0.40, far)) * (0.14 + 0.86 * shade);
  clothHollow = mix(0.35, 1.0, shade);
  clothBump += e * front * 0.5;
  rough = mix(0.22, 0.04, front);
${near ? "  // (nor are they wet glass: the inside of a mouth mirrored the sky, blue)\n  if (vTintB.w < 0.5) rough = 0.6;" : ""}
} else {
  float k = mark;
${near ? `  // (sewn from two cloths, not sprayed: seen from close the edge between the colours is a line, however coarse its picture; embroidery on an abaya is all edges, and stays as it's drawn)
  float soft = fwidth( mark );
  k = mix( k, saturate( ( mark - 0.5 ) / max( soft * 1.3, 0.004 ) + 0.5 ), abs( vKind.x - 7.0 ) < 0.5 ? 0.0 : smoothstep( 0.004, 0.014, soft ) );` : ""}
  if (abs(vKind.y - 7.0) < 0.5 || vKind.y > 12.5) k = headcloth(vKind.y, vKind.w, clothAt * vWeave.x * 2e-5, vMapUv);
  else if (vKind.y > 0.5) k = max(k, weave(vKind.y, vKind.w, clothAt * vWeave.x * 2e-5));
${near ? `  // (a lens: darker at the top, where its second colour is, by where it is on the frame)
  if (abs(vKind.x - 12.0) < 0.5) k = smoothstep(uLens.x, uLens.y, vRest.y);` : ""}
  diffuseColor.rgb = pic.rgb * mix(vTintA.rgb, vTintB.rgb, k) * (1.0 - 0.5 * frayed);
  if (vFabric.w > 0.0 && vWeave.y < 0.5) {
    // (dyes a little muted; where it's worn pale the colour has gone first; and dust from the ground up the hems)
    float worn = pic.r / uRobeIs.w, grey = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.04, 1.0, 0.93) * grey, 0.10 + 0.28 * smoothstep(0.95, 1.6, worn));
    if (vKind.x < 4.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.165, 0.12), 0.16 * smoothstep(0.32, 0.02, vRest.y) * smoothstep(1.3, 0.7, worn));
    // (black has no lighter to go to: its folds are seen by what shines along them)
    if (abs(vKind.x - 4.0) > 0.5) diffuseColor.rgb += vec3(0.030, 0.031, 0.034) * smoothstep(0.10, 0.015, grey) * smoothstep(1.0, 1.7, worn);
  }
}
if (vKind.x > 0.5 && vKind.x < 1.5) {
  skinny = 1.0;
  // (where blood shows through: cheeks, a nose, ears, knuckles, fingertips; the picture's fourth number says how much)
  // (hands and feet are drier than a face and more evenly coloured: with a face's share of both they looked wet and blotched)
  float dry = step(-90.0, vRest.z) * step(1.5, vWeave.y);
  pic.rgb = mix(pic.rgb, vec3(dot(pic.rgb, vec3(0.3, 0.6, 0.1))), 0.2 * dry);
  rough = mix(rough, 1.0, max(0.22, 0.35 * dry));
  diffuseColor.rgb = pic.rgb * mix(vTintA.rgb, uBlood.rgb, pic.a * uBlood.a * (1.0 - 0.5 * dry) * step(1.5, vWeave.y));
${near ? "  skinThin = vTintB.w;" : ""}
${near ? /* glsl */ `  // skin: its pores and fine lines, a little lighter and darker in blotches, shinier here and there
  vec2 m = clothAt * 0.0009, dx = dFdx(m), dy = dFdy(m);
  // (pores are the same size on a forearm as on a hand, whose picture has ten times the dots a metre: by how many metres
  // a unit of the picture is here, to the nearest doubling and the next, mixed, so there's no step where it changes)
  vec2 ux = dFdx(vMapUv), uy = dFdy(vMapUv);
  vec3 wx = dFdx(vViewPosition), wy = dFdy(vViewPosition);
  float wide = 0.5 * log2((dot(wx, wx) + dot(wy, wy)) / max(dot(ux, ux) + dot(uy, uy), 1e-12)), fine = exp2(floor(wide)) / ${PORES};
  vec4 p = mix(textureGrad(uClose, vec3(vMapUv * fine, float(${LAYER.pores})), ux * fine, uy * fine), textureGrad(uClose, vec3(vMapUv * fine * 2.0, float(${LAYER.pores})), ux * fine * 2.0, uy * fine * 2.0), fract(wide));
  float blotch = textureGrad(uClose, vec3(m / ${PORES * 5.3} + 0.31, float(${LAYER.pores})), dx / ${PORES * 5.3}, dy / ${PORES * 5.3}).a * 2.0 - 1.0;
  // (a child's hardly has any)
  if (uSmooth.x > 0.0) p = mix(vec4(0.5, 0.5, 0.6, 0.5), p, 0.3);
  clothBump += (p.xy * 2.0 - 1.0) * 0.75;
  diffuseColor.rgb *= (0.80 + 0.32 * p.b) * (1.0 + blotch * vec3(0.06, 0.09, 0.10));
  rough *= 1.0 + 0.25 * (0.5 - p.b);` : /* glsl */ `  // (skin: what its pores come to)
  diffuseColor.rgb *= ${(0.9 + 0.18 * FAR_OFF.pores).toFixed(3)};
  rough *= ${(1 + 0.25 * (0.5 - FAR_OFF.pores)).toFixed(3)};`}
if (vRest.z < -90.0) {
  // the face: brows, a shaved scalp or close-cut hair, a beard, a moustache, lips
  vec2 at = (vMapUv - uFaceTile.xy) * uFaceTile.zw, ax = dFdx(vMapUv) * uFaceTile.zw, ay = dFdy(vMapUv) * uFaceTile.zw;
  vec3 a = textureGrad( uSkin, at + uTiles.xy, ax, ay ).rgb, b = textureGrad( uSkin, at + uTiles.zw, ax, ay ).rgb;
${near ? `  if (uFreckles > 0.0) {
    // freckles: thickest where the sun and the blood are, over the nose and the cheeks, few on the brow, none on the lips
    vec2 u = vMapUv * uSkinIs * vec2(0.5, 0.37), c = floor(u);
    float h = hash3(vec3(c, 3.0)), h2 = hash3(vec3(c, 9.0)), o = length(fract(u) - 0.5 - (vec2(h, fract(h2 * 17.0)) - 0.5) * 0.7), px = fwidth(u.x) + fwidth(u.y);
    float much = uFreckles * clamp(0.03 + 1.1 * pic.a, 0.0, 0.55) * (1.0 - b.g), size = 0.06 + 0.3 * fract(h * 7.0) * fract(h * 7.0);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.74, 0.55, 0.42), mix(step(h2, much) * smoothstep(size + 0.12 + px * 0.5, size - 0.06, o), much * 0.12, clamp(px - 0.5, 0.0, 1.0)) * (0.3 + 0.6 * h));
  }
  // moles, where they have them: small, dark, soft at the edge
  for (int i = 0; i < 3; i++) if (uMoles[i].z > 0.0) diffuseColor.rgb *= mix(vec3(1.0), vec3(0.34, 0.24, 0.2), 0.85 * smoothstep(1.35, 0.6, length((vMapUv - uMoles[i].xy) * uSkinIs * vec2(0.63, 0.4)) / uMoles[i].z));
` : ""}  float lips = clamp(b.g * uLips.a, 0.0, 1.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, uLips.rgb, lips);
  rough = mix(rough, 0.46, b.g);
  a.gb *= vTintB.r; b.b *= vTintB.r;
  a.g = a.g * uGrow.y + vTintB.g;
  float low = max(a.b * uGrow.z, b.b * uGrow.w), brow = mix(a.r, b.r, uBrows.x);
  // (finer ones, a child's all of them: the middle of a full one's)
  brow = mix(brow, smoothstep(0.18, 0.85, brow), uBrows.y) * uGrow.x;
  float thick = clamp(max(max(low, brow), a.g), 0.0, 1.0);
${near ? /* glsl */ `  // (hair grows down the face, which is along the picture; brows, outwards from the middle)
  vec2 down = m.yx / ${HAIRS}, dnx = dx.yx / ${HAIRS}, dny = dy.yx / ${HAIRS};
  float side = at.y + uTiles.y > uMiddle ? 1.0 : -1.0;
  vec4 h = low + a.g > brow ? hairs(clamp(max(low, a.g), 0.0, 1.0), down, dnx, dny) : hairs(clamp(brow, 0.0, 1.0), vec2(m.x + m.y * side * 0.35, m.y * side) / ${HAIRS}, vec2(dx.x + dx.y * side * 0.35, dx.y * side) / ${HAIRS}, vec2(dy.x + dy.y * side * 0.35, dy.y * side) / ${HAIRS});` : /* glsl */ `  // (from too far off to tell one hair from the next: the share of the skin they cover)
  float h = smoothstep(0.0, 1.0, thick * 1.08);`}
  vec3 tint = low > max(brow, a.g) ? uHair : brow > a.g ? uBrow : uScalp;
  // (the skin between them is in their shade)
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.42, 0.36, 0.34), thick * thick);
  // (as dark under hair with a shape of its own as without: the paint is the mass of it, the shape its edge and depth)
  diffuseColor.rgb = mix(diffuseColor.rgb, ${near ? "tint * (0.15 + 1.7 * h.y), h.x" : "tint, h"});
${near ? `  clothBump = mix(clothBump, clothBump * 0.3 + h.wz * 0.9, h.x);
  rough = mix(rough, 0.55, h.x);
` : ""}  skinny *= 1.0 - ${near ? "h.x" : "h"};
  // (and lit as hair is: beside a fade's own hairs the paint was a flat slate patch)
  hairy = ${near ? "h.x;\n  hairTone = h.y" : "h"};
}
}
shadeOpen = vTintA.w;
// (the inside of a hood, a collar, a sleeve is out of the light: grey-blue slivers beside a jaw)
if (!gl_FrontFacing && hairy < 0.5 && dot(vNormal, vViewPosition) < 0.0) diffuseColor.rgb *= 0.42;
// (and so is skin that's shut in deep: a neck in a scarf, under a jaw)
diffuseColor.rgb *= 0.4 + 0.6 * max( 1.0 - skinny, smoothstep( 0.5, 0.68, shadeOpen ) );
// (skin is never shut in by more than half: under a brim, in a hood, it's the sky overhead that's hidden, not the
// ground's light from below, and skin passes light along inside itself)
clothHollow *= max( shadeOpen, 0.5 * skinny );
if (uDust > 0.0 && vKind.x > 2.5) {
  // dust: up from the ground on shoes and hems, and worked into the creases of what's worn to work (not of a cap: that was a pale band round it)
  float dusty = min(uDust * max(0.75 * pow(1.0 - smoothstep(0.0, 0.5, vRest.y), 1.7), 0.7 * vTintB.w * step(vRest.y, 1.55)), 0.8);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.32, 0.26, 0.19), dusty);
  rough = mix(rough, 0.95, dusty);
${near ? "  gloss.xz *= 1.0 - dusty;" : ""}
}
`;

type U<T> = { value: T };

/** some words as a number: the same for the same words */
const hashed = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h ^= h >>> 15; return Math.imul(h, 2246822519) >>> 0; };

/** the legs' bones (thigh to toe, one after another in the skeleton), left then right; and the hips */
const legsOf = (kit: PeopleKit): Limbs => ({
  uLegs: { value: new THREE.Vector4(...["thigh_l", "ball_leaf_l", "thigh_r", "ball_leaf_r"].map((n, i) => kit.header.bones.indexOf(n) + (i % 2 ? 0.5 : -0.5)) as [number, number, number, number]) },
  uHips: { value: kit.header.bones.indexOf("pelvis") },
  uArms: { value: new THREE.Vector4(...["upperarm_l", "thumb_04_leaf_l", "upperarm_r", "thumb_04_leaf_r"].map((n, i) => kit.header.bones.indexOf(n) + (i % 2 ? 0.5 : -0.5)) as [number, number, number, number]) },
  uChest: { value: kit.header.bones.indexOf("spine_03") },
  uArmAt: { value: (["m", "f"] as const).flatMap(s => ["upperarm_l", "lowerarm_l", "upperarm_r", "lowerarm_r"].map(n => new THREE.Vector3(...kit.header.skeletons[s].p[kit.header.bones.indexOf(n)]!))) },
  uLift: { value: kit.lifts },
});

/** where a body's limbs are among the bones, for a skirt and a headcloth to go by; and what a headcloth does when they're lifted under it */
interface Limbs { uLegs: U<THREE.Vector4>; uHips: U<number>; uArms: U<THREE.Vector4>; uChest: U<number>; uArmAt: U<THREE.Vector3[]>; uLift: U<THREE.Texture> }
/** the net a robe hangs on, as the shader takes it: its picture, and how many points round and down, and how much it counts */
export interface Hanging { uNet: U<THREE.Texture | null>; uHung: U<THREE.Vector3> }
const notHanging = (): Hanging => ({ uNet: { value: null }, uHung: { value: new THREE.Vector3(1, 2, 0) } });

/** What casts a person's shadow: the same shape as is drawn, skirts and all (or a robe would shade itself). */
function shadowWith(kit: PeopleKit, hanging: Hanging): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial(), u = { ...legsOf(kit), ...hanging };
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nattribute vec4 aMeta;\nattribute vec4 aShade;\nuniform vec4 uLegs;\nuniform float uHips;\n${NET}`)
      .replace("#include <skinning_pars_vertex>", `#include <skinning_pars_vertex>\n${SCARF}`)
      .replace("#include <skinning_vertex>", `hang();\nscarf(aShade.yw);\n${SKIRT}`);
  };
  m.customProgramCacheKey = () => "person-shadow";
  return m;
}
const shadows = new WeakMap<PeopleKit, THREE.MeshDepthMaterial>();
/** (one for everyone whose robe isn't hanging: PersonMaterial has their own for those whose is) */
export function shadowOf(kit: PeopleKit): THREE.MeshDepthMaterial {
  let m = shadows.get(kit);
  if (!m) shadows.set(kit, m = shadowWith(kit, notHanging()));
  return m;
}

/** no picture: flat cloth */
const plain = () => {
  const t = new THREE.DataTexture(new Uint8Array([128, 128, 255]), 1, 3, THREE.RedFormat);
  t.needsUpdate = true;
  return t;
};

/**
 * How much of the sun the clouds let through to a place on the ground, 0 … 1: the sum the world's materials do on every
 * pixel (world/env/shared.ts, envCloudShade), done here for where a person stands, now and then.
 */
export function cloudShadeAt(x: number, z: number): number {
  const s = ENV.cloudShadow.value, m = ENV.cloudMap.value, map = ENV.weatherTex.value?.image as { data?: ArrayLike<number>; width: number; height: number } | undefined;
  if (s.z <= 0.001 || !map?.data) return 1;
  const w = map.width, h = map.height, u = ((x + s.x) * m.z + m.x) * w - 0.5, v = ((z + s.y) * m.z + m.y) * h - 0.5;
  const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
  const at = (a: number, b: number) => map.data![((((b % h) + h) % h) * w + (((a % w) + w) % w)) * 4]! / 255;
  const c = (at(i, j) * (1 - fu) + at(i + 1, j) * fu) * (1 - fv) + (at(i, j + 1) * (1 - fu) + at(i + 1, j + 1) * fu) * fv;
  const t = Math.min(1, Math.max(0, (c - (1 - m.w - 0.12)) / 0.34));
  return 1 - s.z * t * t * (3 - 2 * t);
}

/** people nearer than this are drawn with the close-up shader (m, as the game's own lens has them: further through a longer one); a little later going than coming */
export const CLOSE = 7;
/** a brim's shadow comes in over the last of that, m */
const BRIM_IN = 1.5;
/** how often someone's place under the clouds is looked up, ms */
const CLOUDS_EVERY = 200;

/**
 * The two halves of a shader, made from three.js's own for a standard material. `near`: the close-up one.
 * (Made once for each kind, not once a person: it's a long text to go through.)
 * The pictures (tools/people/paint.py) have the folds' light and shade in them, so the
 * light on top is softer, reaching round further, with a thin rim; the pictures are read a little sharper; what's worn
 * pale loses colour. No more reads than without, only sums.
 */
export function personShader(vertex: string, fragment: string, near: boolean, merged = false): { vertex: string; fragment: string } {
  return {
    vertex: lean(vertex)
      .replace("#include <common>", `${without("common")}\n${inside(vertexHead(near))}${NET}${near ? MIME : ""}`)
      .replace("varying vec3 vViewPosition;", "centroid varying vec3 vViewPosition;")
      .replace("#include <uv_pars_vertex>", inside(THREE.ShaderChunk.uv_pars_vertex))
      .replace("#include <normal_pars_vertex>", inside(THREE.ShaderChunk.normal_pars_vertex))
      .replace("#include <skinning_pars_vertex>", `#include <skinning_pars_vertex>\n${SCARF}`)
      .replace("#include <project_vertex>", OVER_ROBE)
      .replace("#include <skinnormal_vertex>", near ? `vec3 mimed = position;\nmime(mimed, objectNormal);\n${NET_FACE}` : NET_FACE)
      .replace("#include <begin_vertex>", /* glsl */ `#include <begin_vertex>
${near ? "transformed = mimed;" : ""}
int slot = int(aMeta.x + 0.5);
// (with the colours: how much of the sky a point sees, less in a crease; and how thin skin is there, or how deep a crease in cloth)
vTintA = vec4(uTint[slot], 1.0);
vTintB = vec4(uTint2[slot], 0.0);
if (slot == 1) vTintB.r = 1.0;
#ifdef USE_SHADE
// (an eyeball is inside a head: the shade of its lids is drawn, not this. Teeth, in the same piece, were measured
// behind shut lips: nearly none of the sky. They take a mouth's shade instead, less of it the wider it opens)
vTintA.w = ${near ? "slot == 0 ? ( aMime.w > 0.5 ? 1.0 : 0.45 + 0.35 * uFace.y ) : aShade.x * (1.0 - 0.4 * aShade.z)" : "slot == 0 ? 1.0 : aShade.x"};
// (skin's picture has a soft shade of its own already: half of this one)
if (slot == 1) vTintA.w = 0.5 + 0.5 * vTintA.w;
// (skin: how much of the hair painted on it shows, and how much short hair there is on the scalp as a grown cut has it)
if (slot == 1) { vTintB.r = aShade.w; vTintB.g = aMeta.z / 255.0; }
vTintB.w = ${near ? "slot == 1 ? aShade.y : slot == 0 ? aMime.w : aShade.z" : "aShade.z"};
#endif
vKind = vec4(aMeta.x, uCloth[slot]);
vRest = position;
vFabric = uFabric[slot];
vFabric.z *= aMeta.y > 0.5 && aMeta.y < 1.5 ? 1.0 - smoothstep(0.5, 0.95, position.y) : 0.0; // (only a skirt hangs clear of the body)
${near ? `#ifdef USE_SKINNING
// (skin and eyes have no skirt: on them the number says, below 0, how much of the sun a hat's brim keeps off. Up the
// sun's ray, as the resting head has it, to the brim's height: is that place under the brim? Softer the further under)
if (slot < 2 && uBrimBy > 0.0) {
  vec3 sun = normalize(uSunWay * mat3(modelMatrix * skinMatrix));
  float under = (uBrim.x - position.y) / max(sun.y, 0.1);
  vFabric.z = -uBrimBy * step(0.0, under) * (1.0 - smoothstep(0.8, 1.05 + 2.5 * under, length((position.xz + sun.xz * under - vec2(0.0, uBrim.y)) * uBrim.zw)));
}
#endif
` : ""}vWeave = vec4(aMeta.z, aMeta.w, ${near ? "uYarn[slot]" : "0.0, 0.0"});
// (the face is told apart by a depth nobody has)
if (aMeta.y > 1.5 && aMeta.y < 2.5 && aMeta.w < 2.5) vRest.z = -100.0;
// hair: how much there is here, and how deep in it lies
if (aMeta.w > 2.5) vFabric = vec4((aMeta.y - 4.0) / 251.0, aMeta.z / 255.0, 0.0, 0.0);
#if defined( USE_SHADE ) && defined( USE_SKINNING )
// (hair grown lock by lock, groom.ts: which way it runs, as the eye has it, and how light its lock is)
if (aMeta.w > 4.5) { vWeave = vec4(0.0, 5.0, 0.0, 0.0); vWeave.xzw = normalMatrix * mat3(skinMatrix) * (aShade.yzw * 2.0 - 1.0); vFabric.z = (aMeta.w - 5.0) / 250.0; }
#endif`)
      .replace("#include <skinning_vertex>", SKIRT + HEADLESS),
    fragment: lean(fragment)
      .replace("#include <common>", `${without("common")}\n${inside(fragmentHead(near, merged) + patterns(near))}`)
      .replace("varying vec3 vViewPosition;", "centroid varying vec3 vViewPosition;")
      .replace("#include <uv_pars_fragment>", inside(THREE.ShaderChunk.uv_pars_fragment))
      .replace("#include <normal_pars_fragment>", inside(THREE.ShaderChunk.normal_pars_fragment))
      .replace("#include <normal_fragment_begin>", FACING)
      .replace("#include <normal_fragment_maps>", BUMPS)
      .replace("#include <lights_physical_pars_fragment>", () => clothLight(near))
      // (cloth is no mirror: half of what a smooth surface gives back, and less towards its edges)
      .replace("#include <lights_physical_fragment>", `#include <lights_physical_fragment>
if (vFabric.w > 0.0) { material.specularColor *= 0.55; material.specularColorBlended *= 0.55; material.specularF90 = 0.45; }
if (skinny > 0.0) { material.specularColor *= 0.72; material.specularColorBlended *= 0.72; }
if (hairy > 0.0) { material.specularColor *= 1.0 - 0.65 * hairy; material.specularColorBlended *= 1.0 - 0.65 * hairy; material.specularF90 = 0.3; }`)
      .replace("#include <lights_fragment_begin>", sunlit(near))
      .replace("#include <lights_fragment_maps>", mirror(near))
      .replace("#include <aomap_fragment>", through(near))
      .replace("#include <map_fragment>", colour(near, merged))
      .replace("#include <opaque_fragment>", `${DROWNED}\n#include <opaque_fragment>`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = rough;")
      // (buckles, watches, frames: how much of a metal their slot is)
      .replace("#include <metalnessmap_fragment>", near ? "float metalnessFactor = gloss.z;" : "float metalnessFactor = 0.0;"),
  };
}
const made = new Map<string, { from: [string, string]; to: { vertex: string; fragment: string } }>();

/** what a slot is the colour of until it's given its own */
const BEFORE: Partial<Record<SlotName, SlotName>> = { sole: "shoe", detail: "trim", carry: "gear", lens: "gear" };
const COLOUR = new THREE.Color();

/** the shaders kept ready, so that nobody waits for one the first time somebody comes near (or goes off) */
/**
 * The programs a renderer has drawn people with, or has had made ready for them. three.js makes a program not for a
 * shader alone but for the state it's drawn in too: how many lights the scene has, what's being drawn into (the
 * screen, a mirror, a lens: the colours and tone curve are part of it), fog, shadows on or off. The game has several
 * such states (the real game showed four programs of the far shader and two of the near), so "made ready once" left
 * the rest to be made on the frame somebody first came near in them. Whenever a person is found drawn with a program
 * not in this list, every kind is made ready for that state.
 * And the materials that keep those programs alive between people: one of each kind for a kit, whatever the state.
 */
const ready = new WeakMap<THREE.WebGLRenderer, Set<number>>(), kept = new WeakMap<PeopleKit, Map<string, PersonMaterial>>();
/** the program three.js last drew a material with */
const programOf = (renderer: THREE.WebGLRenderer, m: THREE.Material): number | undefined => (renderer.properties?.get(m) as { currentProgram?: { id: number } } | undefined)?.currentProgram?.id;
/** is a renderer's own picture drawn with several samples a pixel */
const smoothed = new WeakMap<THREE.WebGLRenderer, boolean>();

/** one material a person: they share the compiled shaders and the pictures */
export class PersonMaterial extends THREE.MeshStandardMaterial {
  /** are people close by drawn with the close-up shader (not on a phone: nobody's ever near enough there for what it adds) */
  static closeUps = typeof location === "undefined" || !touchFirst();
  /**
   * Strands' edges by a share of a pixel's samples, where the picture is drawn with several a pixel (hair that's
   * grown, groom.ts; the rest is cut hard). Off: all cut hard.
   */
  static softEdges = true;

  private readonly u: {
    uTint: U<THREE.Color[]>; uTint2: U<THREE.Color[]>; uCloth: U<THREE.Vector3[]>; uFabric: U<THREE.Vector4[]>; uYarn: U<THREE.Vector2[]>;
    uDrape: U<THREE.Vector4>; uMask: U<THREE.Texture>; uClose: U<THREE.Texture>; uSkin: U<THREE.Texture>; uSkinBumps: U<THREE.Texture>; uSmooth: U<THREE.Vector2>; uSkinIs: U<THREE.Vector2>; uEye: U<THREE.Vector4>; uRobe: U<THREE.Texture>; uRobeIs: U<THREE.Vector4>; uTiles: U<THREE.Vector4>; uFaceTile: U<THREE.Vector4>; uGrow: U<THREE.Vector4>; uHair: U<THREE.Color>; uGrey: U<THREE.Vector4>; uScalp: U<THREE.Color>; uLips: U<THREE.Vector4>;
    uBrows: U<THREE.Vector2>; uMiddle: U<number>; uSea: U<number>; uEyes: U<THREE.Vector3>; uNeck: U<THREE.Vector3>; uSun: U<number>;
    uMimeEyes: U<THREE.Vector3[]>; uMimeHinge: U<THREE.Vector2>; uFace: U<THREE.Vector4>; uGaze: U<THREE.Vector2>; uGloss: U<THREE.Vector4[]>; uSkinRound: U<THREE.Vector3>; uBlood: U<THREE.Vector4>; uIris: U<THREE.Vector4>; uIris2: U<THREE.Color>; uSclera: U<THREE.Color>; uBrow: U<THREE.Color>; uDust: U<number>; uClothIs: U<THREE.Vector2>; uWear: U<THREE.Vector3>; uLens: U<THREE.Vector2>; uFreckles: U<number>; uMoles: U<THREE.Vector3[]>; uBrim: U<THREE.Vector4>; uBrimBy: U<number>; uSunWay: U<THREE.Vector3>; uGround: U<number>; uDim: U<number>;
  } & Hanging & Limbs;
  private own: THREE.MeshDepthMaterial | null = null;
  private readonly tiles: PeopleKit["header"]["tiles"];
  private readonly neutral: number;
  /** drawn with the close-up shader just now; when they were last seen that near, and when their place under the clouds was last looked up (ms) */
  private near = false;
  private cards = false;
  /**
   * the points say how much of the sky they see (`aShade`: every person's do, so that's how a material starts, and the
   * game's own first compile makes the shader that's used); the cloth's shade and its second colour's place are one
   * picture; the skin's picture says where blood shows
   */
  private shaded = true;
  private covers = false;
  private readonly merged: boolean;
  private readonly blooded: boolean;
  /** in a lit room (a shop they've gone into): its light is on them at night */
  indoors = false;
  private nearAt = 0;
  /** their face can move: what its moves turn about is known */
  private about = false;
  private cloudsAt = -1e9;

  constructor(private readonly kit: PeopleKit) {
    const t = kit.textures!;
    super({ map: t.colour, normalMap: t.normal, roughness: 0.8, metalness: 0, side: THREE.DoubleSide });
    this.tiles = kit.header.tiles;
    this.neutral = kit.header.neutral;
    const u = this.u = {
      uTint: { value: SLOTS.map(() => new THREE.Color(1, 1, 1)) },
      uTint2: { value: SLOTS.map(() => new THREE.Color(1, 1, 1)) },
      uCloth: { value: SLOTS.map(() => new THREE.Vector3()) },
      uFabric: { value: SLOTS.map(() => new THREE.Vector4()) },
      uYarn: { value: SLOTS.map(() => new THREE.Vector2()) },
      uMask: { value: t.mask },
      uClose: { value: closeUp() },
      uSkin: { value: t.skin ?? plain() },
      uSkinBumps: { value: t.skinNormal ?? plain() },
      uSmooth: { value: new THREE.Vector2() },
      uSkinIs: { value: new THREE.Vector2(...(kit.header.skin ?? [1, 1])) },
      uEye: { value: new THREE.Vector4(...(kit.header.tiles.eyes ?? [0, 0, 1, 1])) },
      uRobe: { value: t.robe ?? plain() },
      // (how big it is, and what turns its shade into the share of a colour the others' pictures keep)
      uRobeIs: { value: new THREE.Vector4(...(kit.header.robe?.size ?? [1, 1]), 1 / (kit.header.robe?.bright ?? 1), kit.header.neutral) },
      uTiles: { value: new THREE.Vector4() },
      uFaceTile: { value: new THREE.Vector4() },
      uGrow: { value: new THREE.Vector4(1, 0, 0, 0) },
      uHair: { value: new THREE.Color() },
      uGrey: { value: new THREE.Vector4(1, 1, 1, 0) },
      uScalp: { value: new THREE.Color() },
      uLips: { value: new THREE.Vector4() },
      ...legsOf(kit),
      ...notHanging(),
      uBrows: { value: new THREE.Vector2() },
      uMiddle: { value: 0 },
      uSea: { value: -1e5 },
      uEyes: { value: new THREE.Vector3() },
      uNeck: { value: new THREE.Vector3() },
      uSun: { value: 1 },
      uGround: { value: 0 },
      uDim: { value: 0 },
      uMimeEyes: { value: [new THREE.Vector3(), new THREE.Vector3()] },
      uMimeHinge: { value: new THREE.Vector2() },
      uFace: { value: new THREE.Vector4(0, 0, 0, 0) },
      uGaze: { value: new THREE.Vector2() },
      uGloss: { value: SLOTS.map(() => new THREE.Vector4()) },
      uSkinRound: { value: new THREE.Vector3(0.32, 0.13, 0.07) },
      uBlood: { value: new THREE.Vector4(1, 1, 1, 0) },
      uIris: { value: new THREE.Vector4(1, 1, 1, 0.5) },
      uIris2: { value: new THREE.Color(1, 1, 1) },
      uSclera: { value: new THREE.Color(1, 1, 1) },
      uBrow: { value: new THREE.Color() },
      uDust: { value: 0 },
      // (how many texels the clothes' picture counts as; and how deep this one's folds are, how unevenly their clothes have faded, and where)
      uClothIs: { value: new THREE.Vector2(...(kit.cloth ?? [1, 1])) },
      uWear: { value: new THREE.Vector3(1, 0, 0) },
      uLens: { value: new THREE.Vector2(1.58, 1.62) },
      uFreckles: { value: 0 },
      uMoles: { value: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] },
      uBrim: { value: new THREE.Vector4(2, 0, 10, 10) },
      uDrape: { value: new THREE.Vector4() },
      uBrimBy: { value: 0 },
      // (the way to the sun, or the moon: the world's own, the same for everybody)
      uSunWay: ENV.lightDir,
    };
    // (the skin's picture has where blood shows in its fourth number, unless the file says it hasn't)
    this.blooded = !!t.skin && (kit.header as { redness?: boolean }).redness !== false;
    this.merged = (kit.header as { merged?: boolean }).merged === true;
    // (the far shader, said in full from the start. Left unsaid, whoever had no strands of hair and hadn't yet been
    // near was drawn without the shade of their hollows, in a program of their own under the same name)
    this.kind(false, false);
    this.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, u);
      const near = this.near, key = `${near}${this.merged}`;
      let m = made.get(key);
      if (!m || m.from[0] !== shader.vertexShader || m.from[1] !== shader.fragmentShader) made.set(key, m = { from: [shader.vertexShader, shader.fragmentShader], to: personShader(shader.vertexShader, shader.fragmentShader, near, this.merged) });
      shader.vertexShader = m.to.vertex;
      shader.fragmentShader = m.to.fragment;
    };
  }

  /**
   * As they're drawn: which shader, by how far off they are (the close-up one for whoever any eye has near, kept a
   * moment so that a second eye in the same frame, the phone's lens, doesn't change it there and back), and how much
   * sun the clouds over them let through.
   */
  override onBeforeRender(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, geometry: THREE.BufferGeometry, object: THREE.Object3D): void {
    this.kit.textures!.fine?.put(renderer);
    const now = performance.now(), e = object.matrixWorld.elements, cam = camera as THREE.PerspectiveCamera;
    if (now - this.cloudsAt > CLOUDS_EVERY) {
      this.cloudsAt = now;
      this.u.uSun.value = cloudShadeAt(e[12]!, e[14]!);
      // (and what of it the ground sends back up: more the higher the sun)
      this.u.uDim.value = ENV.night.value * (this.indoors ? INDOORS : DIM);
      this.u.uGround.value = this.u.uSun.value * GROUND * Math.max(ENV.lightDir.value.y, 0);
    }
    if (this.shaded !== (geometry.attributes.aShade !== undefined)) { this.shaded = !this.shaded; this.kind(this.near, this.cards); }
    this.u.uFace.value.w = this.about && geometry.attributes.aMime !== undefined ? 1 : 0;
    if (this.cards) {
      // (strands' edges by samples, where what they're drawn into has several a pixel)
      const into = renderer.getRenderTarget();
      let smooth = smoothed.get(renderer);
      if (smooth === undefined) smoothed.set(renderer, smooth = renderer.getContext().getContextAttributes()?.antialias === true);
      if (this.covers !== (PersonMaterial.softEdges && (into ? into.samples > 0 : smooth))) { this.covers = !this.covers; this.kind(this.near, this.cards); }
    }
    this.u.uDrape.value.copy(drapedAt(geometry));
    if (!PersonMaterial.closeUps) return;
    if (cam.isPerspectiveCamera) {
      const c = cam.matrixWorld.elements;
      const far = Math.hypot(e[12]! - c[12]!, e[13]! + 1 - c[13]!, e[14]! - c[14]!) * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) / 0.466;
      if (far < CLOSE * (this.near ? 1.12 : 1)) this.nearAt = now;
      // (a brim's shadow on the face under it: there by the time they're near, so it isn't seen to come)
      const brim = this.near ? brimOf(geometry) : null;
      if (brim) this.u.uBrim.value.copy(brim);
      this.u.uBrimBy.value = brim ? Math.min(1, Math.max(0, (CLOSE - far) / BRIM_IN)) : 0;
    }
    const near = now - this.nearAt < 400;
    if (near !== this.near) this.kind(near, this.cards);
    // (the program it was drawn with last time, in this state: one not met before means a state not made ready)
    const drawn = programOf(renderer, this);
    if (drawn === undefined) return;
    let seen = ready.get(renderer);
    if (!seen) ready.set(renderer, seen = new Set());
    if (!seen.has(drawn)) { seen.add(drawn); this.warm(renderer, scene, camera, geometry, object, seen); }
  }

  /**
   * Every kind of the shader made ready behind the frame, for the state this one was just drawn in (the scene's lights,
   * what's being drawn into): the first person to come near, or go far, in that state costs no pause.
   */
  private warm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, geometry: THREE.BufferGeometry, object: THREE.Object3D, seen: Set<number>): void {
    const into = renderer.getRenderTarget(), skeleton = (object as THREE.SkinnedMesh).skeleton;
    if (!skeleton) return;
    setTimeout(() => {
      const probes = new THREE.Group(), made: PersonMaterial[] = [];
      let mine = kept.get(this.kit);
      if (!mine) kept.set(this.kit, mine = new Map());
      for (const near of [false, true]) for (const cards of [false, true]) {
        const key = `${near}${cards}${this.shaded}${this.covers}`;
        let m = mine.get(key);
        if (!m) {
          mine.set(key, m = new PersonMaterial(this.kit));
          m.shaded = this.shaded;
          m.covers = this.covers;
          m.kind(near, cards);
        }
        const mesh = new THREE.SkinnedMesh(geometry, m);
        mesh.skeleton = skeleton;
        mesh.receiveShadow = object.receiveShadow;
        probes.add(mesh);
        made.push(m);
      }
      const was = renderer.getRenderTarget();
      renderer.setRenderTarget(into);
      const done = renderer.compileAsync(probes, camera, scene);
      renderer.setRenderTarget(was);
      // (what was made is known from now on: the next person drawn with one of them asks for nothing)
      done.then(() => { for (const m of made) { const id = programOf(renderer, m); if (id !== undefined) seen.add(id); } }, () => {});
    }, 0);
  }

  /** Which of the shaders they're drawn with: the close-up one, and the one for hair in cut-out strands. (Always said in the same order: it's part of a shader's name.) */
  kind(near: boolean, cards: boolean): void {
    this.near = near;
    this.cards = cards;
    const covers = cards && near && this.covers;
    this.defines = { STANDARD: "", ...(cards ? { HAIR_CARDS: "" } : {}), ...(near ? { NEAR: "" } : {}), ...(this.shaded ? { USE_SHADE: "" } : {}), ...(this.merged ? { MERGED: "" } : {}), ...(covers ? { COVERS: "" } : {}) };
    this.alphaToCoverage = covers;
    // (a strand's share is of the samples alone: the picture itself stays opaque, or the page would show through every edge)
    this.blending = covers ? THREE.CustomBlending : THREE.NormalBlending;
    this.blendSrc = THREE.OneFactor; this.blendDst = THREE.ZeroFactor; this.blendSrcAlpha = THREE.ZeroFactor; this.blendDstAlpha = THREE.OneFactor;
    this.needsUpdate = true;
  }

  /** Hang their robe on this net, `much` of it (0: it bends with their legs again). */
  hang(net: Cloak | null, much: number): void {
    const { uNet, uHung } = this.u;
    if (net) { uNet.value = net.picture; uHung.value.set(net.drape.cols, net.drape.rows, much); }
    else uHung.value.z = 0;
  }

  /** Drawn without their head (seen from their own eyes): its bones, first and last by the skeleton's order, and where it rests; null: with it. */
  headless(head: { first: number; last: number; rest: THREE.Vector3 } | null): void {
    if (!head) { this.u.uEyes.value.z = 0; return; }
    this.u.uEyes.value.set(head.first - 0.5, head.last + 0.5, 1);
    this.u.uNeck.value.copy(head.rest);
  }

  /**
   * What this face's moves turn about (build.ts mimeOf(kit, figure): the eyes' middles, the jaw's hinge), when they're
   * dressed; null: it can't move.
   */
  mime(about: { eyes: [THREE.Vector3, THREE.Vector3]; hinge: [number, number] } | null): void {
    this.about = !!about;
    if (!about) return;
    this.u.uMimeEyes.value[0]!.copy(about.eyes[0]);
    this.u.uMimeEyes.value[1]!.copy(about.eyes[1]);
    this.u.uMimeHinge.value.set(about.hinge[0], about.hinge[1]);
  }

  /** How their face is just now (D's FaceState, each frame they're near): lids 0 open … 1 shut, jaw 0 … 1, smile 0 … 1, the eyes' turn in radians (+ to their left, + up). */
  face(f: { blink: number; jaw: number; smile: number; gazeX: number; gazeY: number }): void {
    this.u.uFace.value.set(f.blink, f.jaw, f.smile, this.u.uFace.value.w);
    this.u.uGaze.value.set(f.gazeX, f.gazeY);
  }

  /** The sea they're in, by its level (m; null: on land). */
  sea(level: number | null): void { this.u.uSea.value = level ?? -1e5; }

  /** what casts their shadow */
  get shadow(): THREE.MeshDepthMaterial {
    return this.own ??= shadowWith(this.kit, { uNet: this.u.uNet, uHung: this.u.uHung });
  }

  override dispose(): void {
    this.own?.dispose();
    super.dispose();
  }

  /** (one program for everyone of a kind: far off or close to; and hair in cut-out strands has to throw pixels away, which costs phones) */
  override customProgramCacheKey(): string {
    return `person${this.near ? "-near" : ""}${this.cards ? "-cards" : ""}${this.shaded ? "" : "-bare"}${this.merged ? "-merged" : ""}${this.cards && this.near && this.covers ? "-covers" : ""}`;
  }

  /** be this person's colours */
  dress(p: Paint & Tones, sex: "m" | "f", face: number, cards: boolean): void {
    const u = this.u, up = 1 / this.neutral, hue = COLOUR;
    const grey = { hair: p.grey ?? 0, beard: p.beardGrey ?? p.grey ?? 0 };
    SLOTS.forEach((s, i) => {
      // (a beard is hair of its own colour, and soles, buttons and what's carried are the shoe's, the trim's, the gear's until they're given theirs)
      const c: (SlotPaint & { metal?: number }) | undefined = p.slots[s] ?? (s === "beard" ? { ...p.slots.hair, colour: p.beardHair ?? p.slots.hair?.colour ?? p.hair } : BEFORE[s] && p.slots[BEFORE[s]]);
      const k = s === "raw" ? 1 : up, tint = u.uTint.value[i]!.set(c?.colour ?? (s === "raw" ? "#ffffff" : "#808080"));
      // (skin and hair are given as they look; a strand's own light and dark come to about one, where a picture's is `neutral`)
      if (s === "skin") paintFor(tint);
      if (s === "hair" || s === "beard") paintFor(tint); else tint.multiplyScalar(k);
      u.uTint2.value[i]!.set(c?.second ?? c?.colour ?? "#808080").multiplyScalar(k);
      // (hair has no second colour: what share of it is grey goes there)
      if (s === "hair" || s === "beard") u.uTint2.value[i]!.setRGB(grey[s], 0, 0);
      u.uCloth.value[i]!.set(c?.pattern ? PATTERN[c.pattern] : 0, c?.rough ?? (s === "lens" ? 0.04 : 0.85), c?.size ?? 0.05);
      const f: Fabric = FABRICS[c?.cloth ?? USUAL[s] ?? "none"];
      u.uFabric.value[i]!.set(f.soft, f.fuzz, f.thin, f.thread);
      u.uYarn.value[i]!.set(1000 / (THREADS * f.pitch), f.uneven * 0.075);
      u.uGloss.value[i]!.set(f.sheen, 1 / f.wide, c?.metal ?? 0, 0);
    });
    // skin: light spreads in it less the darker it is, a little redder in pink skin and yellower in golden; and blood shows where the picture says
    const dark = p.melanin ?? 0.4, warm = p.undertone ?? 0, deep = 1 - 0.5 * dark;
    u.uSkinRound.value.set(0.32 - 0.02 * warm, 0.13 + 0.02 * warm, 0.07 - 0.015 * warm).multiplyScalar(deep);
    paintFor(hue.set(p.blood ?? "#b4463c")).multiplyScalar(up);
    u.uBlood.value.set(hue.r, hue.g, hue.b, this.blooded ? p.flush ?? 0.45 * deep : 0);
    // eyes (the iris was the "raw" slot's colour, and is unless they bring one)
    if (p.iris) hue.set(p.iris); else hue.set(p.slots.raw?.colour ?? "#ffffff").multiply(EYE_PIC.iris);
    u.uIris.value.set(hue.r, hue.g, hue.b, p.limbal ?? 0.6);
    if (p.iris2) u.uIris2.value.set(p.iris2); else u.uIris2.value.copy(hue);
    // (the whites: by how much theirs differ from the picture's)
    if (p.sclera) { hue.set(p.sclera); u.uSclera.value.setRGB(Math.min(hue.r / EYE_PIC.white.r, 1.5), Math.min(hue.g / EYE_PIC.white.g, 1.5), Math.min(hue.b / EYE_PIC.white.b, 1.5)); } else u.uSclera.value.setRGB(1, 1, 1);
    u.uDust.value = p.dust ?? 0;
    // (no two alike, and each always the same: by the colours that are theirs)
    const own = hashed(JSON.stringify([p.slots, p.melanin, p.iris]));
    u.uWear.value.set(p.smooth ? 0.4 : 0.78 + 0.5 * (own & 255) / 255, 0.03 + 0.09 * ((own >>> 8) & 255) / 255, ((own >>> 16) & 1023) / 160);
    const eyes = eyeLine(this.kit, sex);
    u.uLens.value.set(eyes - 0.02, eyes + 0.022);
    const f = faceTile(this.tiles, sex, face), m = this.tiles[`masks_${sex}`]!, s = this.tiles[`second_${sex}`]!;
    // (the painted masks are the same layout as the face, smaller)
    u.uTiles.value.set(m[0], m[1], s[0], s[1]);
    u.uMiddle.value = m[1] + m[3] / 2;
    u.uFaceTile.value.set(f[0], f[1], m[2] / f[2], m[3] / f[3]);
    u.uFreckles.value = p.freckles ?? 0;
    u.uSmooth.value.set((p.smooth ?? 0) / u.uSkinIs.value.x, (p.smooth ?? 0) / u.uSkinIs.value.y);
    u.uMoles.value.forEach((at, i) => {
      if (i >= (p.moles ?? 0)) { at.set(0, 0, 0); return; }
      // (one of the places people have them, somewhere in it, on one side of the face or the other; and its half width, mm)
      const r = rng((p.marks ?? 0) * 3 + i + 1), [down, to, near, out] = MOLES[Math.floor(r() * MOLES.length)]!;
      at.set(f[0] + f[2] * (down + r() * (to - down)), f[1] + f[3] * (0.5 + (r() < 0.5 ? -1 : 1) * (near + r() * (out - near))), 0.7 + r() * 0.8);
    });
    u.uGrow.value.set(p.brows, p.scalp, p.beard, p.tache);
    u.uBrows.value.set(p.otherBrows ? 1 : 0, p.smooth ? 1 : p.fineBrows ?? 0);
    // (the painted beard and moustache: their own colour, greyer by the share of them that's grey; the brows keep theirs longest)
    paintFor(hue.set(p.greyHair ?? "#b9b6b0"));
    paintFor(u.uHair.value.set(p.beardHair ?? p.hair)).lerp(hue, 0.85 * grey.beard);
    paintFor(u.uBrow.value.set(p.brow ?? p.hair));
    // (a scarf's own colour, where that's painted for a head under one, is cloth's)
    u.uScalp.value.set(p.scalpColour ?? p.hair);
    if (!p.scalpColour) paintFor(u.uScalp.value).lerp(hue, 0.85 * grey.hair);
    // (as it's given: a grey hair's shade along itself is about one, where a dyed cloth's picture is `neutral`)
    u.uGrey.value.set(hue.r, hue.g, hue.b, grey.hair);
    const l = paintFor(new THREE.Color(p.lips ?? "#a05548"));
    u.uLips.value.set(l.r, l.g, l.b, p.lips ? (p.lipsBy ?? 0.5) : 0);
    if (cards !== this.cards) this.kind(this.near, cards);
  }
}
