import * as THREE from "three";
import { OFFSET, type Cloak } from "./cloak";
import type { PeopleKit } from "./kit";
import type { Paint } from "./look";

/**
 * How a person is coloured. Everyone shares the kit's three pictures (colour, bumps, mask) and one
 * shader; what differs is numbers: a colour for each slot (skin, hair, top, bottoms ...), a second
 * colour where the mask says (a shemagh's checks, embroidery, stripes), a woven or printed pattern,
 * and on the face how much of the painted eyebrows, scalp, beard and lips shows.
 */

/** what each point of a person is coloured by (tools/people/parts.py) */
export const SLOT = { raw: 0, skin: 1, hair: 2, top: 3, low: 4, shoe: 5, head: 6, over: 7, trim: 8, gear: 9 } as const;
export type SlotName = keyof typeof SLOT;
export const SLOTS = Object.keys(SLOT) as SlotName[];
const N = SLOTS.length;

/** woven and printed patterns, drawn from where a point is on the resting body */
export const PATTERN = { plain: 0, hoops: 1, stripes: 2, check: 3, plaid: 4, print: 5, dots: 6 } as const;
export type PatternName = keyof typeof PATTERN;

const VERTEX_HEAD = /* glsl */ `
attribute vec4 aMeta;
uniform vec3 uTint[${N}];
uniform vec3 uTint2[${N}];
uniform vec3 uCloth[${N}];
uniform vec4 uLegs;
uniform float uHips;
varying vec3 vRest;
varying vec3 vTintA;
varying vec3 vTintB;
varying vec4 vKind;
varying float vWeave;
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
const NET_FACE = /* glsl */ `#include <skinnormal_vertex>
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
#endif`;

/**
 * Pixels on an edge are shaded where the triangle isn't, unless what's carried across it is read
 * inside it ("centroid"): a fold seen edge-on then shows dark specks along its edge.
 */
const inside = (chunk: string) => chunk.replace(/\bvarying\b/g, "centroid varying");
/**
 * Cloth has two sides, but which one is seen is told by the way it faces, not by the triangle: just
 * past the edge of a fold the triangle is turned away while the cloth's smooth normal still isn't,
 * and turning that round would light it from behind (more dark specks).
 */
const FACING = THREE.ShaderChunk.normal_fragment_begin.replace(
  "float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;",
  "float faceDirection = dot( normalize( vNormal ), normalize( vViewPosition ) ) < - 0.2 ? - 1.0 : 1.0;",
);
const NOT_AWAY = /* glsl */ `#include <normal_fragment_maps>
{ vec3 eye = normalize( vViewPosition ); normal = normalize( normal + eye * max( 0.0, 0.05 - dot( normal, eye ) ) ); }`;

const FRAGMENT_HEAD = /* glsl */ `
varying vec3 vRest;
varying vec3 vTintA;
varying vec3 vTintB;
varying vec4 vKind;
varying float vWeave;
uniform sampler2D uMask;
uniform vec4 uTiles;
uniform vec4 uFaceTile;
uniform vec4 uGrow;
uniform vec3 uHair;
uniform vec3 uScalp;
uniform vec4 uLips;
uniform float uBrows;
float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise3(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
// a stripe, blurred to grey where it is finer than a pixel
float stripe(float x, float share) {
  float w = max(fwidth(x), 1e-4), f = abs(fract(x) - 0.5) * 2.0;
  return mix(smoothstep(share + w, share - w, f), share, clamp(w * 1.2 - 0.3, 0.0, 1.0));
}
// how much of the second colour a pattern shows here
float weave(float kind, float size, vec2 cloth) {
  vec3 p = vRest;
  // along the sleeves the cloth runs sideways (the body rests with its arms straight out)
  float arm = step(0.212, abs(p.x)) * step(1.25, p.y); // (the seam where a sleeve is sewn on)
  float down = mix(p.y, p.x, arm), across = mix(p.x, p.y, arm);
  if (kind < 1.5) return stripe(down / size, 0.45);
  if (kind < 2.5) return stripe(across / size, 0.35);
  if (kind < 3.5) return abs(stripe(down / size, 0.5) + stripe(across / size, 0.5)) * 0.5;
  if (kind < 4.5) return clamp(stripe(down / size, 0.5) * 0.45 + stripe(across / size, 0.5) * 0.45 + stripe(down / size + 0.25, 0.08) * 0.5, 0.0, 1.0);
  if (kind < 5.5) {
    // small flowers, scattered: one a cell, turned and moved about
    vec2 u = cloth / size, c = floor(u);
    float h = hash3(vec3(c, 3.0)), h2 = hash3(vec3(c, 9.0));
    vec2 d = fract(u) - 0.5 - (vec2(h, h2) - 0.5) * 0.45;
    float r = length(d), petals = 0.20 + 0.09 * cos(5.0 * atan(d.y, d.x) + h * 6.28), w = fwidth(u.x) + fwidth(u.y);
    float bloom = smoothstep(petals + w, petals - w, r) * (1.0 - smoothstep(0.075 + w, 0.055 - w, r));
    return mix(bloom * step(0.25, h2), 0.14, clamp(w * 1.4 - 0.25, 0.0, 1.0));
  }
  vec2 q = cloth / size;
  q.x += step(0.5, fract(q.y * 0.5)) * 0.5;
  float w = fwidth(q.x) + fwidth(q.y);
  return mix(smoothstep(0.24 + w, 0.24 - w, length(fract(q) - 0.5)), 0.18, clamp(w * 1.5 - 0.3, 0.0, 1.0));
}
`;

const COLOUR = /* glsl */ `
vec4 pic = texture2D( map, vMapUv );
float mark = texture2D( uMask, vMapUv ).r;
float rough = vKind.z;
if (vKind.x > 1.5 && vKind.x < 2.5) {
#ifdef HAIR_CARDS
  // (further off, the picture's own average is less than its strands: ask for less)
  vec2 px = fwidth(vMapUv) * 4096.0;
  if (mark < mix(0.32, 0.2, clamp((max(px.x, px.y) - 1.0) * 0.35, 0.0, 1.0))) discard;
#endif
  diffuseColor.rgb = pic.rgb * vTintA;
} else if (vKind.x < 0.5) {
  diffuseColor.rgb = min(pic.rgb * 1.3, vec3(1.0)); // (the eyes: wet, they catch what light there is)
} else {
  float k = mark;
  if (vKind.y > 0.5) k = max(k, weave(vKind.y, vKind.w, vMapUv * vec2(4096.0, 2048.0) * vWeave * 2e-5));
  diffuseColor.rgb = pic.rgb * mix(vTintA, vTintB, k);
}
if (vRest.z < -90.0) {
  // the face: brows, a shaved scalp or close-cut hair, a beard, a moustache, lips
  vec2 at = (vMapUv - uFaceTile.xy) * uFaceTile.zw;
  vec3 a = texture2D( map, at + uTiles.xy ).rgb, b = texture2D( map, at + uTiles.zw ).rgb;
  // (hairs, finer than the picture: they thin a beard towards its edges)
  float px = max(fwidth(vMapUv.x), fwidth(vMapUv.y)) * 4096.0;
  float strand = mix(noise3(vec3(vMapUv * vec2(3400.0, 1500.0), 1.0)), 0.5, clamp(px * 0.8 - 0.4, 0.0, 1.0));
  float low = max(a.b * uGrow.z, b.b * uGrow.w), top = smoothstep(0.0, 1.0, a.g * uGrow.y * (0.72 + 0.62 * strand));
  diffuseColor.rgb = mix(diffuseColor.rgb, uScalp * (0.45 + 1.1 * strand), top * 0.95);
  float hair = clamp(max(mix(a.r, b.r, uBrows) * uGrow.x, smoothstep(0.0, 1.0, low * (0.72 + 0.62 * strand))), 0.0, 1.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, uLips.rgb, clamp(b.g * uLips.a, 0.0, 1.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, uHair * (0.45 + 1.1 * strand), hair * 0.95);
  rough = mix(rough, 0.76, max(hair, top));
}
`;

type U<T> = { value: T };

/** the legs' bones (thigh to toe, one after another in the skeleton), left then right; and the hips */
const legsOf = (kit: PeopleKit): { uLegs: U<THREE.Vector4>; uHips: U<number> } => ({
  uLegs: { value: new THREE.Vector4(...["thigh_l", "ball_leaf_l", "thigh_r", "ball_leaf_r"].map((n, i) => kit.header.bones.indexOf(n) + (i % 2 ? 0.5 : -0.5)) as [number, number, number, number]) },
  uHips: { value: kit.header.bones.indexOf("pelvis") },
});

/** the net a robe hangs on, as the shader takes it: its picture, and how many points round and down, and how much it counts */
export interface Hanging { uNet: U<THREE.Texture | null>; uHung: U<THREE.Vector3> }
const notHanging = (): Hanging => ({ uNet: { value: null }, uHung: { value: new THREE.Vector3(1, 2, 0) } });

/** What casts a person's shadow: the same shape as is drawn, skirts and all (or a robe would shade itself). */
function shadowWith(kit: PeopleKit, hanging: Hanging): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial(), u = { ...legsOf(kit), ...hanging };
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nattribute vec4 aMeta;\nuniform vec4 uLegs;\nuniform float uHips;\n${NET}`)
      .replace("#include <skinning_vertex>", `hang();\n${SKIRT}`);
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

/** one material a person: they share the compiled shader and the pictures */
export class PersonMaterial extends THREE.MeshStandardMaterial {
  private readonly u: {
    uTint: U<THREE.Color[]>; uTint2: U<THREE.Color[]>; uCloth: U<THREE.Vector3[]>;
    uMask: U<THREE.Texture>; uTiles: U<THREE.Vector4>; uFaceTile: U<THREE.Vector4>; uGrow: U<THREE.Vector4>; uHair: U<THREE.Color>; uScalp: U<THREE.Color>; uLips: U<THREE.Vector4>;
    uLegs: U<THREE.Vector4>; uHips: U<number>; uBrows: U<number>;
  } & Hanging;
  private own: THREE.MeshDepthMaterial | null = null;
  private readonly tiles: PeopleKit["header"]["tiles"];
  private readonly neutral: number;

  constructor(private readonly kit: PeopleKit) {
    const t = kit.textures!;
    super({ map: t.colour, normalMap: t.normal, roughness: 0.8, metalness: 0, side: THREE.DoubleSide });
    this.tiles = kit.header.tiles;
    this.neutral = kit.header.neutral;
    const u = this.u = {
      uTint: { value: SLOTS.map(() => new THREE.Color(1, 1, 1)) },
      uTint2: { value: SLOTS.map(() => new THREE.Color(1, 1, 1)) },
      uCloth: { value: SLOTS.map(() => new THREE.Vector3()) },
      uMask: { value: t.mask },
      uTiles: { value: new THREE.Vector4() },
      uFaceTile: { value: new THREE.Vector4() },
      uGrow: { value: new THREE.Vector4(1, 0, 0, 0) },
      uHair: { value: new THREE.Color() },
      uScalp: { value: new THREE.Color() },
      uLips: { value: new THREE.Vector4() },
      ...legsOf(kit),
      ...notHanging(),
      uBrows: { value: 0 },
    };
    this.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, u);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>\n${inside(VERTEX_HEAD)}${NET}`)
        .replace("varying vec3 vViewPosition;", "centroid varying vec3 vViewPosition;")
        .replace("#include <uv_pars_vertex>", inside(THREE.ShaderChunk.uv_pars_vertex))
        .replace("#include <normal_pars_vertex>", inside(THREE.ShaderChunk.normal_pars_vertex))
        .replace("#include <skinnormal_vertex>", NET_FACE)
        .replace("#include <begin_vertex>", /* glsl */ `#include <begin_vertex>
int slot = int(aMeta.x + 0.5);
vTintA = uTint[slot];
vTintB = uTint2[slot];
vKind = vec4(aMeta.x, uCloth[slot]);
vRest = position;
vWeave = aMeta.z;
// (the face is told apart by a depth nobody has)
if (aMeta.y > 1.5) vRest.z = -100.0;`)
        .replace("#include <skinning_vertex>", SKIRT);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\n${inside(FRAGMENT_HEAD)}`)
        .replace("varying vec3 vViewPosition;", "centroid varying vec3 vViewPosition;")
        .replace("#include <uv_pars_fragment>", inside(THREE.ShaderChunk.uv_pars_fragment))
        .replace("#include <normal_pars_fragment>", inside(THREE.ShaderChunk.normal_pars_fragment))
        .replace("#include <normal_fragment_begin>", FACING)
        .replace("#include <normal_fragment_maps>", NOT_AWAY)
        .replace("#include <map_fragment>", COLOUR)
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor = rough;");
    };
  }

  /** Hang their robe on this net, `much` of it (0: it bends with their legs again). */
  hang(net: Cloak | null, much: number): void {
    const { uNet, uHung } = this.u;
    if (net) { uNet.value = net.picture; uHung.value.set(net.drape.cols, net.drape.rows, much); }
    else uHung.value.z = 0;
  }

  /** what casts their shadow */
  get shadow(): THREE.MeshDepthMaterial {
    return this.own ??= shadowWith(this.kit, { uNet: this.u.uNet, uHung: this.u.uHung });
  }

  override dispose(): void {
    this.own?.dispose();
    super.dispose();
  }

  /** (one program for everyone, or two: hair in cut-out strands has to throw pixels away, which costs phones) */
  override customProgramCacheKey(): string {
    return this.defines!.HAIR_CARDS === undefined ? "person" : "person-cards";
  }

  /** be this person's colours */
  dress(p: Paint, sex: "m" | "f", face: number, cards: boolean): void {
    const u = this.u, up = 1 / this.neutral;
    SLOTS.forEach((s, i) => {
      const c = p.slots[s];
      const k = s === "raw" ? 1 : up;
      u.uTint.value[i]!.set(c?.colour ?? "#808080").multiplyScalar(k);
      u.uTint2.value[i]!.set(c?.second ?? c?.colour ?? "#808080").multiplyScalar(k);
      u.uCloth.value[i]!.set(c?.pattern ? PATTERN[c.pattern] : 0, c?.rough ?? 0.85, c?.size ?? 0.05);
    });
    const f = this.tiles[`face_${sex}${face}`]!, m = this.tiles[`masks_${sex}`]!, s = this.tiles[`second_${sex}`]!;
    // (the painted masks are the same layout as the face, smaller)
    u.uTiles.value.set(m[0], m[1], s[0], s[1]);
    u.uFaceTile.value.set(f[0], f[1], m[2] / f[2], m[3] / f[3]);
    u.uGrow.value.set(p.brows, p.scalp, p.beard, p.tache);
    u.uBrows.value = p.otherBrows ? 1 : 0;
    u.uHair.value.set(p.hair);
    u.uScalp.value.set(p.scalpColour ?? p.hair);
    const l = new THREE.Color(p.lips ?? "#a05548");
    u.uLips.value.set(l.r, l.g, l.b, p.lips ? (p.lipsBy ?? 0.5) : 0);
    if (cards !== (this.defines!.HAIR_CARDS !== undefined)) {
      if (cards) this.defines!.HAIR_CARDS = "";
      else delete this.defines!.HAIR_CARDS;
      this.needsUpdate = true;
    }
  }
}
