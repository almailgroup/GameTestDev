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
 * strength of the light there and where it comes from (which way, and how high the lamp is), all
 * weighted by the strength: enough to work out one lamp's light exactly, as a point light's, on a
 * surface of any height and slant, and a fair mix where several overlap (`lampLightAt`).
 *
 * It's drawn by the graphics card, a small square a lamp, only when lamps come or go or you've moved
 * on a way; a share of the lamps a frame, into a second texture that takes the first one's place when
 * it's done. Its texels keep to a fixed grid in the world, so nothing shimmers when that happens.
 */

/** a street lamp's light: how strong (cd at full night), how fast it falls off (1/dᵖ), how far it reaches along the ground (m) */
export const LAMP = { power: 150, decay: 1.7, reach: 36, height: 7.9 } as const;

/** the height the map's strengths are written for: each surface puts them right for its own */
const H2 = 64;
/** how far a surface may be brighter than that (right under a low lamp, a wall beside it) */
const MOST = 8;

/** the uniforms every program shares (fog3d.ts puts them in) */
export const LAMPS = {
  uLampMap: { value: null as THREE.Texture | null },
  /** the near half: x, z of its middle; 1 / its side; how strongly lit (0: by day, or no map yet) */
  uLampNear: { value: new THREE.Vector4(0, 0, 1, 0) },
  /** the far half: x, z of its middle; 1 / its side */
  uLampFar: { value: new THREE.Vector4(0, 0, 1, 0) },
  uLampColor: { value: new THREE.Color("#ffc98a") },
  /** you, indoors: x, y, z, and how much of the lamps' light the walls keep out round you (0: you're outdoors) */
  uLampIn: { value: new THREE.Vector4(0, 0, 0, 0) },
  /** the lamp of the room you're in: x, y, z, how bright (0: none) */
  uLampRoom: { value: new THREE.Vector4(0, 0, 0, 0) },
};

const PARS = /* glsl */ `
#ifdef USE_FOG
  uniform sampler2D uLampMap;
  uniform vec4 uLampNear, uLampFar, uLampIn, uLampRoom;
  uniform vec3 uLampColor;
  // the map at (x, z): xy the way to the lamps, z their light's strength, w their height, each × the strength
  vec4 lampMapAt( vec2 p ) {
    vec2 a = ( p - uLampNear.xy ) * uLampNear.z, b = ( p - uLampFar.xy ) * uLampFar.z;
    float k = smoothstep( 0.39, 0.47, max( abs( a.x ), abs( a.y ) ) ), far = max( abs( b.x ), abs( b.y ) );
    vec4 s = vec4( 0.0 );
    if ( k < 1.0 ) s = textureLod( uLampMap, vec2( 0.25 + 0.5 * a.x, 0.5 + a.y ), 0.0 ) * ( 1.0 - k );
    if ( k > 0.0 && far < 0.49 ) s += textureLod( uLampMap, vec2( 0.75 + 0.5 * b.x, 0.5 + b.y ), 0.0 ) * ( k * ( 1.0 - smoothstep( 0.42, 0.49, far ) ) );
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
    vec4 lampS = lampMapAt( lampP.xz );
    if ( lampS.z > 1e-3 ) {
      vec3 lampO = vec3( lampS.x, lampS.w, lampS.y ) / lampS.z;
      lampO.y -= lampP.y;
      float r2 = dot( lampO.xz, lampO.xz );
      float lampE = uLampNear.w * lampS.z * pow( min( ( ${H2.toFixed(1)} + r2 ) / ( r2 + lampO.y * lampO.y + 0.05 ), ${MOST.toFixed(1)} ), ${(LAMP.decay / 2).toFixed(3)} );
      // (a street lamp shines down: little of it goes up past its head)
      lampE *= 1.0 - 0.85 * smoothstep( 0.5, 7.0, - lampO.y );
      if ( uLampIn.w > 0.0 ) lampE *= 1.0 - uLampIn.w * ( 1.0 - smoothstep( 14.0, 24.0, distance( lampP, uLampIn.xyz ) ) );
      directLight.color = uLampColor * lampE;
      directLight.direction = normalize( ( viewMatrix * vec4( lampO, 0.0 ) ).xyz );
      directLight.visible = true;
      RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
      // (and what the street throws back, on what the lamp itself doesn't reach)
      reflectedLight.indirectDiffuse += directLight.color * LAMP_ALBEDO * 0.04;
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

/** how strong a lamp `h` above its ground is: a street lamp's `power`; a low one, on a gate or a shop, a small lamp; a tall one's light still reaches the ground */
export function lampPower(h: number): number {
  const t = h / LAMP.height;
  return LAMP.power * (t < 1 ? Math.max(0.05, Math.pow(t, 2.5)) : Math.pow(t, LAMP.decay));
}

/** how far it reaches along the ground, m */
export function lampReach(h: number): number {
  return LAMP.reach * Math.min(2.5, Math.max(0.5, h / LAMP.height));
}

/** what a lamp writes into the map `r` off along the ground (its strength there, for a surface 8 m under it) */
export function lampWrites(power: number, reach: number, r: number): number {
  const q = (r / reach) ** 2;
  return q >= 1 ? 0 : power * (1 - q * q) ** 2 * Math.pow(H2 + r * r, -LAMP.decay / 2);
}

/** a texel (or a mix of them) as a surface at height y reads it: the light's strength there and where it comes from */
export function lampLightAt(s: readonly [number, number, number, number], y: number): { e: number; to: [number, number, number] } {
  if (s[2] <= 1e-3) return { e: 0, to: [0, 1, 0] };
  const ox = s[0] / s[2], oz = s[1] / s[2], oy = s[3] / s[2] - y, r2 = ox * ox + oz * oz;
  const t = Math.min(1, Math.max(0, (-oy - 0.5) / 6.5));
  return { e: s[2] * Math.pow(Math.min((H2 + r2) / (r2 + oy * oy + 0.05), MOST), LAMP.decay / 2) * (1 - 0.85 * t * t * (3 - 2 * t)), to: [ox, oy, oz] };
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
varying vec2 vTo;
flat varying vec3 vL;
void main() {
  float r2 = dot( vTo, vTo ), q = r2 * vL.y;
  if ( q >= 1.0 ) discard;
  float w = 1.0 - q * q, e = vL.z * w * w * pow( ${H2.toFixed(1)} + r2, ${(-LAMP.decay / 2).toFixed(3)} );
  gl_FragColor = vec4( vTo * e, e, vL.x * e );
}`;

export interface LampMapOptions {
  /** texels a side, of each half */
  size: number;
  /** a texel's width in the near half, and the far, m */
  near: number;
  far: number;
  /** lamps drawn into it at most a frame */
  share: number;
}

/** lamps in the map's order: x, z, height, reach, power */
const STRIDE = 5;

/** where the lamps are kept, for the map to go through */
export interface LampSource {
  /** each lamp within (x ± r, z ± r): its number */
  within(x: number, z: number, r: number, each: (i: number) => void): void;
  /** x, z, height, reach, power of every lamp, by number × 5 */
  readonly data: Float32Array;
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
  /** the pass under way: which lamps, how far through, and where the halves will lie */
  private job: { near: number[]; far: number[]; k: number; na: THREE.Vector3; fa: THREE.Vector3 } | null = null;
  private stale = true;
  private readonly at = [new THREE.Vector3(NaN, NaN, 1), new THREE.Vector3(NaN, NaN, 1)] as const;
  /** passes finished, lamps drawn in the last, frames it took */
  readonly stats = { passes: 0, lamps: 0, frames: 0, ms: 0 };

  constructor(readonly o: LampMapOptions) {
    const target = () => {
      const rt = new THREE.WebGLRenderTarget(o.size * 2, o.size, {
        type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false,
      });
      rt.texture.name = "lamp map";
      rt.scissorTest = true;
      return rt;
    };
    this.rts = [target(), target()];
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.buf = new THREE.InstancedInterleavedBuffer(new Float32Array(o.share * STRIDE), STRIDE).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedInterleavedBuffer;
    g.setAttribute("aLamp", new THREE.InterleavedBufferAttribute(this.buf, 4, 0));
    g.setAttribute("aPower", new THREE.InterleavedBufferAttribute(this.buf, 1, 4));
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      vertexShader: SPLAT_VERT, fragmentShader: SPLAT_FRAG, uniforms: { uAt: { value: new THREE.Vector3() } }, side: THREE.DoubleSide,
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
    if (!this.job) {
      // (moved on by a sixteenth of the near half: well inside where it gives way to the far one)
      const moved = Math.max(Math.abs(x - this.at[0].x), Math.abs(z - this.at[0].y));
      if (!this.stale && moved < (size * near) / 16) return;
      this.stale = false;
      // (texels on a fixed grid in the world: the same lamp writes the same into each)
      const middle = (t: number) => new THREE.Vector3(Math.round(x / t) * t, Math.round(z / t) * t, 1 / (size * t));
      const job = { near: [] as number[], far: [] as number[], k: 0, na: middle(near), fa: middle(far) };
      const reach = LAMP.reach * 2.5;
      lamps.within(job.na.x, job.na.y, (size * near) / 2 + reach, i => job.near.push(i));
      lamps.within(job.fa.x, job.fa.y, (size * far) / 2 + reach, i => job.far.push(i));
      this.job = job;
      this.stats.frames = 0;
    }
    const job = this.job, n0 = job.near.length, n = n0 + job.far.length, rt = this.rts[1 - this.shown]!;
    // (a first map, or one a long way from where you are now, is wanted at once)
    const now = all || !this.ready || Math.hypot(x - this.at[0].x, z - this.at[0].y) > (size * near) / 3;
    const was = renderer.getRenderTarget(), auto = renderer.autoClear;
    renderer.autoClear = false;
    const a = this.buf.array as Float32Array;
    const half = (k: 0 | 1) => { rt.viewport.set(k * size, 0, size, size); rt.scissor.set(k * size, 0, size, size); renderer.setRenderTarget(rt); this.mesh.material.uniforms.uAt!.value = k ? job.fa : job.na; };
    if (job.k === 0) for (const k of [0, 1] as const) { half(k); renderer.getClearColor(_c); const ca = renderer.getClearAlpha(); renderer.setClearColor(0x000000, 0); renderer.clear(true, false, false); renderer.setClearColor(_c, ca); }
    do {
      const from = job.k, inFar = from >= n0, end = Math.min(from + share, inFar ? n : n0), list = inFar ? job.far : job.near, less = inFar ? n0 : 0;
      for (let k = from, w = 0; k < end; k++, w += STRIDE) { const i = list[k - less]! * STRIDE; for (let q = 0; q < STRIDE; q++) a[w + q] = lamps.data[i + q]!; }
      if (end > from) {
        half(inFar ? 1 : 0);
        this.buf.clearUpdateRanges();
        this.buf.addUpdateRange(0, (end - from) * STRIDE);
        this.buf.needsUpdate = true;
        this.mesh.geometry.instanceCount = end - from;
        renderer.render(this.scene, this.camera);
      }
      job.k = end;
    } while (now && job.k < n);
    renderer.setRenderTarget(was);
    renderer.autoClear = auto;
    this.stats.frames++;
    if (job.k >= n) {
      this.shown = 1 - this.shown;
      this.at[0].copy(job.na); this.at[1].copy(job.fa);
      LAMPS.uLampMap.value = rt.texture;
      LAMPS.uLampNear.value.set(job.na.x, job.na.y, job.na.z, LAMPS.uLampNear.value.w);
      LAMPS.uLampFar.value.set(job.fa.x, job.fa.y, job.fa.z, 0);
      this.job = null;
      this.ready = true;
      this.stats.passes++;
      this.stats.lamps = n0;
    }
    this.stats.ms = performance.now() - t0;
  }

  /** is there a map to read yet? */
  get lit(): boolean { return this.ready; }

  dispose(): void {
    for (const rt of this.rts) rt.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    if (this.rts.some(rt => rt.texture === LAMPS.uLampMap.value)) { LAMPS.uLampMap.value = null; LAMPS.uLampNear.value.w = 0; }
  }
}

const _c = new THREE.Color();
