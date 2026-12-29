import * as THREE from "three";

/**
 * The street lamps' light on everything, near and far alike.
 *
 * Every lamp's light is written into one map of the ground round the camera, and every lit material
 * reads it: the road under a lamp, the walls and the cars beside it are lit the same whether it's ten
 * metres off or three kilometres, and nothing changes as you come near. (Before, only the nearest few
 * threw real light, in three.js point lights that moved from lamp to lamp as you went, so the street
 * lit up in front of you and went dark behind; and each of those lights was worked out on every pixel
 * of the world, day and night.)
 *
 * The map's a half-float texture in two halves: the near one fine, over the few hundred metres round
 * you, the far one coarse, as far as the lamps are drawn. For each spot on the ground it holds the
 * strength of the light there and where it comes from (which way, how far off and how high the lamps
 * are), all weighted by the strength: enough to work out one lamp's light exactly, as a point light's,
 * on a surface of any height and slant, and a fair mix where several overlap (`lampLightAt`).
 *
 * How far off they are is kept apart from which way, in a second texture of one number (the light's
 * strength 4 m under the lamps as well as 8 m: the nearer the lamps, the more those differ). Between
 * two lamps that face each other the ways cancel, and the distance mustn't, or a lorry's roof there
 * would be lit as if a lamp hung right over it. Where they cancel, the light's known to come from
 * several sides: it's taken off what comes from the one way, and given to the faces turned sideways,
 * most to those the lamps that pull against each other stand on either side of (`lampOn`).
 *
 * It's drawn by the graphics card, a small square a lamp, only when lamps come or go or you've moved
 * on a way; a share of the lamps a frame, into a second texture that takes the first one's place when
 * it's done. Its texels keep to a fixed grid in the world, so nothing shimmers when that happens; and
 * where the fine half gives way to the coarse one goes by how far off you are, not by where the map's
 * middle is just now, so nothing steps either.
 */

/** a street lamp's light: how strong (cd at full night), how fast it falls off (1/dᵖ), how far it reaches along the ground (m) */
export const LAMP = { power: 180, decay: 1.7, reach: 36, height: 7.9 } as const;

/** the height the map's strengths are written for: each surface puts them right for its own */
const H2 = 64;
/** how far a surface may be brighter than that (right under a low lamp, a wall beside it) */
const MOST = 8;

/**
 * The light that doesn't come from the one way, on the faces turned sideways. The map doesn't say from where, but on real
 * streets it's mostly from either side of that way (two lamps you stand off the middle of), a little more from in front than
 * from behind: `all` of it on a face turned across the way; less on one turned along it, the surer the way is (`sure`: how
 * far off the lamps' middle is, in how far they are, for half of that); `front`: how much more in front. (Given to every face
 * alike, a man in a street lit from both sides had no fold left in his robe.)
 */
const ROUND = { all: 0.65, sure: 0.12, front: 0.6 } as const;
/**
 * In the coarse half a texel's as wide as the lamps are far, and the distance read between four of them comes out too long:
 * the light right under a lamp was a third short, a gate's by more than half. This much of a texel's width squared is taken
 * off its square. (A third would be right for a lamp by itself; between two that face each other it's too much.)
 */
const SPREAD = 0.25;
/** the second height they're written for, in the map's second texture: 4 m under the lamp (a lorry's roof, a sign, a flyover beside it) */
const LOW2 = 16;

/** where the fine half gives way to the coarse one: from how far off the eye to how far, in sides of the fine half */
const GIVES = [0.24, 0.38] as const;
/** and by the fine half's own edge, wherever the eye is: from how far off its middle to how far */
const EDGE = [0.45, 0.49] as const;
/** where the coarse half's light fades out, off its middle, in its sides */
export const FADE = [0.42, 0.49] as const;

/** how many tents are lit inside at once (a camp's sitting tents, and one more) */
export const TENTS = 3;

/** the uniforms every program shares (fog3d.ts puts them in) */
export const LAMPS = {
  uLampMap: { value: null as THREE.Texture | null },
  /** how much stronger the lamps' light is 4 m under them (the map's second texture: it tells how far off they are) */
  uLampLow: { value: null as THREE.Texture | null },
  /** the near half: x, z of its middle; 1 / its side; how strongly lit (0: by day, or no map yet) */
  uLampNear: { value: new THREE.Vector4(0, 0, 1, 0) },
  /** the far half: x, z of its middle; 1 / its side; what's taken off the distance squared that's read there (`SPREAD`), m² */
  uLampFar: { value: new THREE.Vector4(0, 0, 1, 0) },
  uLampColor: { value: new THREE.Color("#ffc98a") },
  /** you, indoors: x, y, z, and how much of the lamps' light the walls keep out round you (0: you're outdoors) */
  uLampIn: { value: new THREE.Vector4(0, 0, 0, 0) },
  /** the lamp of the room you're in: x, y, z, how bright (0: none) */
  uLampRoom: { value: new THREE.Vector4(0, 0, 0, 0) },
  /** the camps' lit tents nearest you: the middle of each and which way it's turned (x, z, cos, sin); half its width and depth, its floor's height, how bright (0: none) */
  uTentAt: { value: Array.from({ length: TENTS }, () => new THREE.Vector4(0, 0, 1, 0)) },
  uTentIn: { value: Array.from({ length: TENTS }, () => new THREE.Vector4(0, 0, 0, 0)) },
  /** the coals in the nearest of them: x, y, z, how bright */
  uTentCoals: { value: new THREE.Vector4(0, 0, 0, 0) },
};

const PARS = /* glsl */ `
#ifdef USE_FOG
  uniform sampler2D uLampMap, uLampLow;
  uniform vec4 uLampNear, uLampFar, uLampIn, uLampRoom;
  uniform vec3 uLampColor;
  uniform vec4 uTentAt[ ${TENTS} ], uTentIn[ ${TENTS} ], uTentCoals;
  // the map at (x, z): xy the way to the lamps, z their light's strength, w their height, each × the strength; low: how much stronger it is 4 m under them; k: how much of it is the coarse half's
  vec4 lampMapAt( vec2 p, out float low, out float k ) {
    vec2 a = ( p - uLampNear.xy ) * uLampNear.z, b = ( p - uLampFar.xy ) * uLampFar.z;
    // (the fine half gives way to the coarse one round the eye, which goes on smoothly, not round the map's middle, which
    // goes on 80 m or more at once: the light under a lamp out there would step with it. By the fine half's own edge, whatever.)
    k = max( smoothstep( ${GIVES[0].toFixed(2)}, ${GIVES[1].toFixed(2)}, distance( p, cameraPosition.xz ) * uLampNear.z ), smoothstep( ${EDGE[0].toFixed(2)}, ${EDGE[1].toFixed(2)}, max( abs( a.x ), abs( a.y ) ) ) );
    float far = max( abs( b.x ), abs( b.y ) );
    vec4 s = vec4( 0.0 );
    low = 0.0;
    if ( k < 1.0 ) {
      vec2 uv = vec2( 0.25 + 0.5 * a.x, 0.5 + a.y );
      s = textureLod( uLampMap, uv, 0.0 ) * ( 1.0 - k );
      low = textureLod( uLampLow, uv, 0.0 ).r * ( 1.0 - k );
    }
    if ( k > 0.0 && far < ${FADE[1].toFixed(2)} ) {
      vec2 uv = vec2( 0.75 + 0.5 * b.x, 0.5 + b.y );
      float w = k * ( 1.0 - smoothstep( ${FADE[0].toFixed(2)}, ${FADE[1].toFixed(2)}, far ) );
      s += textureLod( uLampMap, uv, 0.0 ) * w;
      low += textureLod( uLampLow, uv, 0.0 ).r * w;
    }
    return s;
  }
#endif`;

const LIGHT = /* glsl */ `
#if defined( RE_Direct ) && defined( USE_FOG )
  #ifdef STANDARD
    #define LAMP_ALBEDO material.diffuseContribution
  #else
    #define LAMP_ALBEDO material.diffuseColor
  #endif
  // the street lamps (lampMap.ts)
  if ( uLampNear.w > 0.0 ) {
    vec3 lampP = cameraPosition + vFogRay;
    float lampLow, lampFar;
    vec4 lampS = lampMapAt( lampP.xz, lampLow, lampFar );
    if ( lampS.z > 1e-3 ) {
      vec3 lampO = vec3( lampS.x, lampS.w, lampS.y ) / lampS.z;
      lampO.y -= lampP.y;
      // (how far off they are, not how far off their middle is: between two lamps that's nothing)
      float r2 = clamp( ${(H2 - LOW2).toFixed(1)} * lampS.z / max( lampLow, 1e-9 ) - ${LOW2.toFixed(1)}, 0.0, 1e6 ), lampM2 = dot( lampO.xz, lampO.xz );
      r2 = max( r2 - lampFar * uLampFar.w, min( r2, lampM2 ) );
      if ( lampM2 > r2 ) { lampO.xz *= sqrt( r2 / lampM2 ); lampM2 = r2; }
      float lampD = inversesqrt( r2 + lampO.y * lampO.y + 1e-4 );
      float lampE = uLampNear.w * lampS.z * pow( min( ( ${H2.toFixed(1)} + r2 ) / ( r2 + lampO.y * lampO.y + 0.05 ), ${MOST.toFixed(1)} ), ${(LAMP.decay / 2).toFixed(3)} );
      // (a street lamp shines down: little of it goes up past its head)
      lampE *= 1.0 - 0.85 * smoothstep( 0.5, 7.0, - lampO.y );
      if ( uLampIn.w > 0.0 ) lampE *= 1.0 - uLampIn.w * ( 1.0 - smoothstep( 14.0, 24.0, distance( lampP, uLampIn.xyz ) ) );
      // (what comes from the one way: all of one lamp's, less where several pull against each other)
      float lampK = min( length( lampO ) * lampD, 1.0 );
      directLight.color = uLampColor * ( lampE * lampK );
      directLight.direction = normalize( ( viewMatrix * vec4( lampO, 0.0 ) ).xyz );
      directLight.visible = true;
      RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
      // (the rest comes from other sides, on the faces turned sideways: a lorry's side between two lamps. lampC: how far such a
      // face is turned to the way the one comes from; lampN: how far to anything level at all)
      float lampUp = dot( geometryNormal, viewMatrix[ 1 ].xyz ), lampN = max( 1.0 - lampUp * lampUp, 1e-4 );
      float lampC = clamp( ( dot( geometryNormal, directLight.direction ) * length( lampO ) - lampUp * lampO.y ) * inversesqrt( max( lampN * lampM2, 1e-6 ) ), -1.0, 1.0 );
      float lampSure = sqrt( lampM2 ); lampSure /= lampSure + ${ROUND.sure.toFixed(2)} * sqrt( r2 ) + 1e-3;
      float lampRound = ${(0.5 * ROUND.all).toFixed(3)} * sqrt( max( r2 - lampM2, 0.0 ) * lampN ) * lampD * ( 1.0 - lampSure * lampC * lampC ) * ( 1.0 + ${ROUND.front.toFixed(1)} * lampSure * lampC );
      // (and what the street throws back, on what the lamp itself doesn't reach)
      reflectedLight.indirectDiffuse += uLampColor * LAMP_ALBEDO * ( lampE * ( 0.04 + lampRound * RECIPROCAL_PI ) );
    }
  }
  // the lamp of the room you're in
  if ( uLampRoom.w > 0.0 ) {
    vec3 lampO = uLampRoom.xyz - ( cameraPosition + vFogRay );
    float d2 = dot( lampO, lampO );
    if ( d2 < 49.0 ) {
      float q = d2 / 49.0;
      directLight.color = vec3( 1.0, 0.761, 0.479 ) * ( uLampRoom.w * pow( max( d2, 0.02 ), -0.8 ) * ( 1.0 - q * q ) * ( 1.0 - q * q ) );
      directLight.direction = normalize( ( viewMatrix * vec4( lampO, 0.0 ) ).xyz );
      directLight.visible = true;
      RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
    }
  }
  // in a camp's tent: what its lamps throw back off all that pale cloth, and its coals (the cloth itself has its light worked out already: camp/cloth.ts)
  #ifndef CAMP_CLOTH
  if ( uTentIn[ 0 ].w > 0.0 ) {
    vec3 tentP = cameraPosition + vFogRay, tentN = ( vec4( geometryNormal, 0.0 ) * viewMatrix ).xyz;
    for ( int i = 0; i < ${TENTS}; i ++ ) {
      vec4 tentA = uTentAt[ i ], tentB = uTentIn[ i ];
      vec2 q = tentP.xz - tentA.xy, t = vec2( q.x * tentA.z - q.y * tentA.w, q.x * tentA.w + q.y * tentA.z );
      vec2 inn = 1.0 - smoothstep( vec2( - 0.35 ), vec2( 0.05 ), abs( t ) - tentB.xy );
      float k = tentB.w * inn.x * inn.y * step( tentB.z - 0.5, tentP.y ) * step( tentP.y, tentB.z + 4.5 );
      if ( k <= 0.0 ) continue;
      // (the lamps hang in a row along its ridge: from the nearest of them)
      vec2 to = vec2( clamp( t.x, - 0.7 * tentB.x, 0.7 * tentB.x ), 0.0 ) - t;
      vec3 l = normalize( vec3( to.x * tentA.z + to.y * tentA.w, max( tentB.z + 2.5 - tentP.y, 0.4 ), - to.x * tentA.w + to.y * tentA.z ) );
      float w = 0.5 + 0.5 * dot( tentN, l );
      vec3 e = vec3( 1.0, 0.761, 0.479 ) * ( k * ( 0.34 + 0.66 * w * w ) );
      if ( uTentCoals.w > 0.0 ) { vec3 c = uTentCoals.xyz - tentP; float d2 = dot( c, c ); e += vec3( 1.0, 0.40, 0.13 ) * ( uTentCoals.w * ( 0.35 + 0.65 * max( dot( tentN, c ) * inversesqrt( d2 + 1e-4 ), 0.0 ) ) / ( 0.35 + d2 ) ); }
      reflectedLight.indirectDiffuse += LAMP_ALBEDO * e;
      break;
    }
  }
  #endif
#endif

`;

// every lit material reads it: three.js's own light chunks, added to before anything compiles
// (between the point and the spot lights: the rooms' material leaves out that stretch, interiors/material.ts)
const AT = "#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )";
if (!THREE.ShaderChunk.lights_fragment_begin.includes("lampMapAt")) {
  if (!THREE.ShaderChunk.lights_fragment_begin.includes(AT)) throw new Error("three.js's light shader has changed: lampMap.ts");
  THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(AT, LIGHT + AT);
  THREE.ShaderChunk.lights_pars_begin += PARS;
}

// ---- the same sums on the CPU (the tests check them against a point light's) ------------------------

/** the height of a small lamp that hangs on a wall, m */
const WALL_LAMP = 4;
/** the tallest post that isn't a mast's (a highway's lamp is 11.8 m up), m; from here to `HUNG` a lamp is less and less likely to be on one */
const POST = 12.5, HUNG = 14.5;
/** a mast's lamps aren't made for a higher one than this, m (the tallest stadium's are 54 m up) */
const MAST = 60;

/**
 * The height a lamp's light is made for, `h` above what it stands on. Up to a highway lamp's, its own. Higher, a `mast`'s
 * (a stadium's floodlights) is made for the ground far under it; any other isn't on a post at all: it hangs on a building
 * (a minaret, a tower's terrace) or its height is over a seabed, and it's a small lamp, a glow on the wall by it.
 */
function madeFor(h: number, mast: boolean): number {
  if (mast) return Math.min(h, MAST);
  return h <= POST ? h : POST + (WALL_LAMP - POST) * Math.min(1, (h - POST) / (HUNG - POST));
}

/**
 * What a lamp is, by what it's on: a "post" (a street's, a gate's, a shop's: the lower, the smaller a lamp); a "mast"'s
 * floodlight, whose light still reaches the ground far under it; or one on a "deck" (a pier, a terrace, over the water or the
 * street), which has nothing else to light it: as low as it hangs, it lights the floor under it as a street lamp does its road,
 * and half as much again (it's a small round that it lights from there).
 */
export type LampKind = "post" | "mast" | "deck";

/** how strong a lamp `h` above what it stands on is */
export function lampPower(h: number, kind: LampKind = "post"): number {
  const t = madeFor(h, kind === "mast") / LAMP.height;
  if (kind === "deck") return LAMP.power * Math.min(1.5 * Math.pow(t, LAMP.decay), Math.max(1, Math.pow(t, LAMP.decay)));
  return LAMP.power * (t < 1 ? Math.max(0.04, Math.pow(t, 2.7)) : Math.pow(t, LAMP.decay));
}

/** how far it reaches along the ground, m (a deck's lamps stand 13 to 22 m apart, and are low: far enough to meet) */
export function lampReach(h: number, kind: LampKind = "post"): number {
  return LAMP.reach * Math.min(2.5, Math.max(kind === "deck" ? 0.7 : 0.5, madeFor(h, kind === "mast") / LAMP.height));
}

const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * How much of the map's fine half and of its coarse one is read at (x, z), the eye at (ex, ez); `near` and `far`: each
 * half's middle (x, y) and 1 / its side (z), as `LAMPS.uLampNear` and `uLampFar` hold them.
 */
export function lampHalves(x: number, z: number, ex: number, ez: number, near: { x: number; y: number; z: number }, far: { x: number; y: number; z: number }): [number, number] {
  const a = Math.max(Math.abs(x - near.x), Math.abs(z - near.y)) * near.z, b = Math.max(Math.abs(x - far.x), Math.abs(z - far.y)) * far.z;
  const k = Math.max(smooth(GIVES[0], GIVES[1], Math.hypot(x - ex, z - ez) * near.z), smooth(EDGE[0], EDGE[1], a));
  return [1 - k, b < FADE[1] ? k * (1 - smooth(FADE[0], FADE[1], b)) : 0];
}

/** what a lamp writes into the map `r` off along the ground (its strength there, for a surface 8 m under it) */
export function lampWrites(power: number, reach: number, r: number): number {
  const q = (r / reach) ** 2;
  return q >= 1 ? 0 : power * (1 - q * q) ** 2 * Math.pow(H2 + r * r, -LAMP.decay / 2);
}

/** and into the map's second texture, beside a strength `e`: how much stronger it is on a surface 4 m under the lamp (the nearer the lamp, the more) */
export function lampWritesLow(e: number, r: number): number {
  return e * (H2 - LOW2) / (LOW2 + r * r);
}

/** what the map holds of a spot: the way to the lamps (x, z), their light's strength (8 m under them), their height, each × the strength; and how much stronger it is 4 m under them */
export type LampTexel = readonly [x: number, z: number, e: number, h: number, low: number];

/** the light a surface at height y reads from a texel (or a mix of them) */
export interface LampLight {
  /** how strong the light from the one way is, and the way it comes from */
  e: number;
  to: [number, number, number];
  /** how strong the rest is, that comes from other sides (lamps facing each other): for the faces turned sideways */
  round: number;
  /** how sure it is that the rest comes from either side of the one way (0: it could be from anywhere) */
  sure: number;
}

/** `far`: what's taken off the distance squared there, m² (in the coarse half, `lampFarOff`) */
export function lampLightAt(s: LampTexel, y: number, far = 0): LampLight {
  if (s[2] <= 1e-3) return { e: 0, to: [0, 1, 0], round: 0, sure: 0 };
  let ox = s[0] / s[2], oz = s[1] / s[2], m2 = ox * ox + oz * oz, r2 = Math.min(1e6, Math.max(0, (H2 - LOW2) * s[2] / Math.max(s[4], 1e-9) - LOW2));
  const oy = s[3] / s[2] - y;
  r2 = Math.max(r2 - far, Math.min(r2, m2));
  // (the way to them is never further off than they are)
  if (m2 > r2) { const k = Math.sqrt(r2 / m2); ox *= k; oz *= k; m2 = r2; }
  const t = Math.min(1, Math.max(0, (-oy - 0.5) / 6.5)), d = Math.sqrt(r2 + oy * oy + 1e-4);
  const e = s[2] * Math.pow(Math.min((H2 + r2) / (r2 + oy * oy + 0.05), MOST), LAMP.decay / 2) * (1 - 0.85 * t * t * (3 - 2 * t));
  return { e: e * Math.min(1, Math.sqrt(m2 + oy * oy) / d), to: [ox, oy, oz], round: e * Math.sqrt(r2 - m2) / d, sure: Math.sqrt(m2) / (Math.sqrt(m2) + ROUND.sure * Math.sqrt(r2) + 1e-3) };
}

/** what's taken off the distance squared in the coarse half, its texels `t` m wide, m² */
export const lampFarOff = (t: number): number => SPREAD * t * t;

/** how brightly that lights a face whose normal is `n` (a real light's strength × the cosine) */
export function lampOn(l: LampLight, n: readonly [number, number, number]): number {
  const one = l.e * (l.to[0] * n[0] + l.to[1] * n[1] + l.to[2] * n[2]) / (Math.hypot(...l.to) || 1), level = Math.hypot(n[0], n[2]);
  const c = (l.to[0] * n[0] + l.to[2] * n[2]) / Math.max(level * Math.hypot(l.to[0], l.to[2]), 1e-3);
  return Math.max(0, one) + 0.5 * ROUND.all * l.round * level * (1 - l.sure * c * c) * (1 + ROUND.front * l.sure * c);
}

// ---- drawing it ---------------------------------------------------------------------------------------

const SPLAT_VERT = /* glsl */ `
attribute vec4 aLamp;   // x, z of the lamp, its height, its reach
attribute float aPower;
uniform vec3 uAt;       // x, z of the map's middle, 1 / its side
varying vec2 vTo;
flat varying vec3 vL;
void main() {
  // (a square as wide as its reach, and a texel over)
  vec2 off = position.xy * aLamp.w;
  vTo = - off;
  vL = vec3( aLamp.z, 1.0 / ( aLamp.w * aLamp.w ), aPower );
  gl_Position = vec4( ( ( aLamp.xy - uAt.xy ) + off ) * uAt.z * 2.0, 0.0, 1.0 );
}`;

const SPLAT_FRAG = /* glsl */ `
layout( location = 0 ) out highp vec4 outMap;
layout( location = 1 ) out highp vec4 outLow;
varying vec2 vTo;
flat varying vec3 vL;
void main() {
  float r2 = dot( vTo, vTo ), q = r2 * vL.y;
  if ( q >= 1.0 ) discard;
  float w = 1.0 - q * q, e = vL.z * w * w * pow( ${H2.toFixed(1)} + r2, ${(-LAMP.decay / 2).toFixed(3)} );
  outMap = vec4( vTo * e, e, vL.x * e );
  outLow = vec4( e * ${(H2 - LOW2).toFixed(1)} / ( ${LOW2.toFixed(1)} + r2 ), 0.0, 0.0, 1.0 );
}`;

export interface LampMapOptions {
  /** texels a side, of each half */
  size: number;
  /** a texel's width in the near half, and the far, m */
  near: number;
  far: number;
  /** lamps drawn into the near half at most a frame (into the far one, where a lamp's a few texels, `FAR_SHARE` times as many) */
  share: number;
}

/** a lamp covers a twentieth of the texels in the far half that it does in the near one: this many times as many of them in a frame still cost less */
const FAR_SHARE = 4;

/** lamps in the map's order: x, z, height, reach, power */
const STRIDE = 5;

/** where the lamps are kept, for the map to go through */
export interface LampSource {
  /**
   * The lamps of every square of the ground that reaches into (x ± r, z ± r), square by square: x, z, height, reach, power of
   * each, in a list that's never written to again (lamps come and go in new lists), so a pass can hold on to it for as many
   * frames as it takes. `coarse`: as the far half shows them, small lamps that stand together as one.
   */
  squares(x: number, z: number, r: number, coarse: boolean): Float32Array[];
}

export class LampMap {
  private readonly rts: THREE.WebGLRenderTarget[];
  /** which of the two is being read */
  private shown = 0;
  private ready = false;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly buf: THREE.InstancedInterleavedBuffer;
  /**
   * The pass under way: the lamps of its near half and of its far one, where the halves will lie, and how far through it is (which
   * half, which square's list, which lamp in it), how many lamps are in the near half so far. (Its lamps are those there were
   * when it began: it's drawn over many frames, and lamps come and go meanwhile. Read as they are by then, a tile whose far
   * lamps gave way to its near ones half way through was drawn with some lamps twice and others missing.)
   */
  private job: { lists: [Float32Array[], Float32Array[]]; at: [THREE.Vector3, THREE.Vector3]; half: 0 | 1; q: number; i: number; n0: number } | null = null;
  private stale = true;
  /** where you were last frame (x, z), how fast you're going (m a frame), and how many frames the last map took */
  private readonly eye = new THREE.Vector2(NaN, NaN);
  private readonly speed = new THREE.Vector2();
  private took = 0;
  /** what the renderer draws on: it tells when the graphics card, having lost everything, is going again */
  private canvas: EventTarget | null = null;
  /**
   * The card has lost the map (a phone does that to a page that's been away) and come back with nothing in it: a pass
   * under way is dropped, and the next frame draws all of it again. (Or the lamps' light would stay off till you'd moved on.)
   */
  private readonly lost = (): void => { this.job = null; this.stale = true; this.ready = false; };
  private readonly at = [new THREE.Vector3(NaN, NaN, 1), new THREE.Vector3(NaN, NaN, 1)] as const;
  /** passes finished, lamps drawn in the last, frames it took */
  readonly stats = { passes: 0, lamps: 0, frames: 0, ms: 0 };

  constructor(readonly o: LampMapOptions) {
    const target = () => {
      const rt = new THREE.WebGLRenderTarget(o.size * 2, o.size, {
        type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false, count: 2,
      });
      rt.texture.name = "lamp map";
      // (the second texture holds one number: a quarter of the first one's memory)
      rt.textures[1]!.format = THREE.RedFormat;
      rt.textures[1]!.name = "lamp map, low";
      rt.scissorTest = true;
      return rt;
    };
    this.rts = [target(), target()];
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.buf = new THREE.InstancedInterleavedBuffer(new Float32Array(o.share * FAR_SHARE * STRIDE), STRIDE).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedInterleavedBuffer;
    g.setAttribute("aLamp", new THREE.InterleavedBufferAttribute(this.buf, 4, 0));
    g.setAttribute("aPower", new THREE.InterleavedBufferAttribute(this.buf, 1, 4));
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: SPLAT_VERT, fragmentShader: SPLAT_FRAG, uniforms: { uAt: { value: new THREE.Vector3() } }, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false, transparent: true, toneMapped: false, fog: false,
    }));
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
    this.scene.matrixWorldAutoUpdate = false;
  }

  /** lamps have come or gone */
  changed(): void { this.stale = true; }

  /** Bring the map up to date round (x, z): a share of the lamps this frame (`all`: everything now). */
  update(renderer: THREE.WebGLRenderer, lamps: LampSource, x: number, z: number, all = false): void {
    const { size, near, far, share } = this.o, t0 = performance.now();
    const canvas: EventTarget | null = renderer.domElement ?? null;
    if (canvas !== this.canvas) {
      this.canvas?.removeEventListener?.("webglcontextrestored", this.lost);
      canvas?.addEventListener?.("webglcontextrestored", this.lost);
      this.canvas = canvas;
    }
    // how fast you're going, m a frame (evened out; a leap to somewhere else is no speed)
    const dx = x - this.eye.x, dz = z - this.eye.y, side = size * near;
    if (Math.abs(dx) < 30 && Math.abs(dz) < 30) this.speed.set(this.speed.x * 0.8 + dx * 0.2, this.speed.y * 0.8 + dz * 0.2); else this.speed.set(0, 0);
    this.eye.set(x, z);
    let fresh = false;
    if (!this.job) {
      // (a map takes some frames to draw, and is read for as many more till the next is done: its middle is put where
      // you'll be half way through that. Going fast on a phone you were a sixth of its side off it by then, up against
      // the edge where the fine half has to give way all at once.)
      const lead = 1.5 * this.took, lx = x + Math.min(side / 8, Math.max(-side / 8, this.speed.x * lead)), lz = z + Math.min(side / 8, Math.max(-side / 8, this.speed.y * lead));
      // (moved on by a sixteenth of the near half: well inside where it gives way to the far one)
      const moved = Math.max(Math.abs(lx - this.at[0].x), Math.abs(lz - this.at[0].y));
      if (!this.stale && moved < side / 16) return;
      this.stale = false;
      // (texels on a fixed grid in the world: the same lamp writes the same into each)
      const middle = (t: number) => new THREE.Vector3(Math.round(lx / t) * t, Math.round(lz / t) * t, 1 / (size * t));
      const na = middle(near), fa = middle(far), reach = LAMP.reach * 2.5;
      this.job = { lists: [lamps.squares(na.x, na.y, side / 2 + reach, false), lamps.squares(fa.x, fa.y, (size * far) / 2 + reach, true)], at: [na, fa], half: 0, q: 0, i: 0, n0: 0 };
      this.stats.frames = 0;
      fresh = true;
    }
    const job = this.job, rt = this.rts[1 - this.shown]!;
    // (a first map, or one a long way from where you are now, is wanted at once)
    const now = all || !this.ready || Math.hypot(x - this.at[0].x, z - this.at[0].y) > side / 3;
    const was = renderer.getRenderTarget(), auto = renderer.autoClear;
    renderer.autoClear = false;
    const half = (k: 0 | 1) => { rt.viewport.set(k * size, 0, size, size); rt.scissor.set(k * size, 0, size, size); renderer.setRenderTarget(rt); this.mesh.material.uniforms.uAt!.value = job.at[k]; };
    if (fresh) for (const k of [0, 1] as const) { half(k); renderer.getClearColor(_c); const ca = renderer.getClearAlpha(); renderer.setClearColor(0x000000, 0); renderer.clear(true, false, false); renderer.setClearColor(_c, ca); }
    let done = false;
    do {
      let h = job.half, n = this.fill(h ? share * FAR_SHARE : share);
      // (nothing left, or nothing at all, in the near half: on with the far one)
      if (!h && !n) { h = 1; n = this.fill(share * FAR_SHARE); }
      if (n) {
        half(h);
        this.buf.clearUpdateRanges();
        this.buf.addUpdateRange(0, n * STRIDE);
        this.buf.needsUpdate = true;
        this.mesh.geometry.instanceCount = n;
        renderer.render(this.scene, this.camera);
        if (!h) job.n0 += n;
      }
      done = job.half === 1 && job.q >= job.lists[1].length;
    } while (now && !done);
    renderer.setRenderTarget(was);
    renderer.autoClear = auto;
    this.stats.frames++;
    if (done) {
      const [na, fa] = job.at;
      this.shown = 1 - this.shown;
      this.at[0].copy(na); this.at[1].copy(fa);
      LAMPS.uLampMap.value = rt.texture;
      LAMPS.uLampLow.value = rt.textures[1]!;
      LAMPS.uLampNear.value.set(na.x, na.y, na.z, LAMPS.uLampNear.value.w);
      LAMPS.uLampFar.value.set(fa.x, fa.y, fa.z, lampFarOff(far));
      this.job = null;
      this.ready = true;
      this.took = this.stats.frames;
      this.stats.passes++;
      this.stats.lamps = job.n0;
    }
    this.stats.ms = performance.now() - t0;
  }

  /** the next lamps of the pass's half into the buffer, `most` at most; how many. (Those whose light doesn't reach into the half are passed over.) */
  private fill(most: number): number {
    const job = this.job!, lists = job.lists[job.half], m = job.at[job.half], r = 0.5 / m.z, a = this.buf.array as Float32Array;
    let w = 0;
    for (const end = most * STRIDE; w < end && job.q < lists.length;) {
      const l = lists[job.q]!;
      let i = job.i;
      for (; i < l.length && w < end; i += STRIDE) {
        const x = l[i]!, z = l[i + 1]!, reach = l[i + 3]!;
        if (Math.abs(x - m.x) > r + reach || Math.abs(z - m.y) > r + reach) continue;
        a[w] = x; a[w + 1] = z; a[w + 2] = l[i + 2]!; a[w + 3] = reach; a[w + 4] = l[i + 4]!;
        w += STRIDE;
      }
      if (i < l.length) job.i = i; else { job.i = 0; job.q++; }
    }
    if (!job.half && job.q >= lists.length) { job.half = 1; job.q = job.i = 0; }
    return w / STRIDE;
  }

  /** is there a map to read yet? */
  get lit(): boolean { return this.ready; }

  dispose(): void {
    this.canvas?.removeEventListener?.("webglcontextrestored", this.lost);
    this.canvas = null;
    for (const rt of this.rts) rt.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    if (this.rts.some(rt => rt.texture === LAMPS.uLampMap.value)) { LAMPS.uLampMap.value = LAMPS.uLampLow.value = null; LAMPS.uLampNear.value.w = 0; }
  }
}

const _c = new THREE.Color();
