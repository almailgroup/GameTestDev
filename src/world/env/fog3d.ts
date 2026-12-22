import * as THREE from "three";
import { LAMPS } from "./lampMap";

/**
 * The haze, in three dimensions, for every material at once.
 *
 * The air is dusty low down and clearer higher up: its density falls off exponentially with height,
 * σ(y) = σ₀·e^(−k·y). What a fragment loses to the haze is that density integrated along the ray
 * from the eye to it, which has a closed form (`hazeDepth`), eased in so the first few hundred
 * metres stay crisp (`hazeAmount`): so the ground and the sea far off fade
 * into the horizon's colour while the towers rise out of it, and from the air you see a long way.
 * Looking towards the sun the haze glows with its light (strongest at dawn and dusk, when the sun's
 * low); at night it takes the moon's and the city's tint. Past the haze, the streamed world's far
 * edge fades out (`fogEdge`), so it never shows as a line, with the haze turned off too.
 *
 * It's three.js's own fog chunks, replaced before anything compiles (this module is imported first),
 * plus a few uniforms every program shares by reference (`FOG`): they're injected into each
 * material's uniforms as it compiles (a default `onBeforeCompile` on every material, which wraps any
 * a material sets of its own). A program that missed them sees them as 0, and then draws three.js's
 * plain fog, as before. Turning the haze down or off is uniforms only: nothing recompiles.
 *
 * Cost: per fragment, two exps, a normalise and a handful of multiplies; no extra passes.
 */

/** the uniforms every program shares */
export const FOG = {
  /** x: how fast the haze thins with height (k, 1/m); y: its density at the eye (σ, 1/m); z: 1 when this fog's on (0: three.js's own); w: unused */
  fogHeight: { value: new THREE.Vector4(0, 0, 0, 0) },
  /** where the drawn world's far edge fades out: round (x, z), from, to (m, measured flat) */
  fogEdge: { value: new THREE.Vector4(0, 0, 1e9, 2e9) },
  /** towards the sun (or the moon at night) */
  fogSunDir: { value: new THREE.Vector3(0, 1, 0) },
  /** what the haze gains looking straight at it, as the screen shows it (0: no glow) */
  fogSunCol: { value: new THREE.Color(0, 0, 0) },
  /** the haze's colour as the screen shows it (tone mapped), for the materials that are */
  fogTone: { value: new THREE.Color(0, 0, 0) },
};

const PARS_VERTEX = /* glsl */ `
#ifdef USE_FOG
	varying float vFogDepth;
	varying vec3 vFogRay;
#endif`;

const VERTEX = /* glsl */ `
#ifdef USE_FOG
	vFogDepth = - mvPosition.z;
	// (from the eye to here, in the world's axes: the view's rotation undone)
	vFogRay = ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz;
#endif`;

const PARS_FRAGMENT = /* glsl */ `
#ifdef USE_FOG
	uniform vec3 fogColor;
	varying float vFogDepth;
	varying vec3 vFogRay;
	#ifdef FOG_EXP2
		uniform float fogDensity;
	#else
		uniform float fogNear;
		uniform float fogFar;
	#endif
	uniform vec4 fogHeight;
	uniform vec4 fogEdge;
	uniform vec3 fogSunDir;
	uniform vec3 fogSunCol;
	uniform vec3 fogTone;
	// how much of what's along this ray (eye to fragment) the haze hides, 0 … 1
	float fogAmountAt( vec3 ray, float depth ) {
		if ( fogHeight.z < 0.5 ) {
			#ifdef FOG_EXP2
				return 1.0 - exp( - fogDensity * fogDensity * depth * depth );
			#else
				return smoothstep( fogNear, fogFar, depth );
			#endif
		}
		// the density integrated along the ray: σ·d·(1 − e^(−k·Δy))/(k·Δy)
		float kdy = clamp( fogHeight.x * ray.y, - 60.0, 60.0 );
		float g = abs( kdy ) > 1e-3 ? ( 1.0 - exp( - kdy ) ) / kdy : 1.0 - 0.5 * kdy;
		float tau = fogHeight.y * length( ray ) * g;
		// (eased in: the first few hundred metres stay crisp, the kilometres beyond do the hazing)
		float keep = exp( - tau * tau / ( tau + 0.25 ) );
		keep *= 1.0 - smoothstep( fogEdge.z, fogEdge.w, length( cameraPosition.xz + ray.xz - fogEdge.xy ) );
		return 1.0 - keep;
	}
	float fogAmount() { return fogAmountAt( vFogRay, vFogDepth ); }
	// the haze's colour along this ray (its glow towards the sun), as the screen shows it
	vec3 fogColourAt( vec3 ray ) {
		vec3 c = fogColor;
		#ifdef TONE_MAPPING
			if ( fogHeight.z > 0.5 ) c = fogTone;
		#endif
		float mu = max( dot( ray, fogSunDir ) * inversesqrt( max( dot( ray, ray ), 1e-6 ) ), 0.0 );
		float m2 = mu * mu, m4 = m2 * m2;
		return c + fogSunCol * ( 0.3 * m2 + 0.7 * m4 * m4 );
	}
#endif`;

const FRAGMENT = /* glsl */ `
#ifdef USE_FOG
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColourAt( vFogRay ), fogAmount() );
#endif`;

THREE.ShaderChunk.fog_pars_vertex = PARS_VERTEX;
THREE.ShaderChunk.fog_vertex = VERTEX;
THREE.ShaderChunk.fog_pars_fragment = PARS_FRAGMENT;
THREE.ShaderChunk.fog_fragment = FRAGMENT;

/** Put the shared uniforms into a program's own (each material's are its own copies): the haze's, and the street lamps' light (lampMap.ts). */
export function injectFog(shader: { uniforms?: Record<string, THREE.IUniform> }): void {
  if (shader.uniforms) Object.assign(shader.uniforms, FOG, LAMPS);
}

// every material's onBeforeCompile injects them: the default one, and any a material sets, wrapped
// (its text is still the material's own, which three.js's default program cache key is made from)
type Hook = (shader: THREE.WebGLProgramParametersWithUniforms, renderer: THREE.WebGLRenderer) => void;
const OWN = Symbol("onBeforeCompile");
const proto = THREE.Material.prototype as unknown as Record<symbol, Hook | undefined> & { onBeforeCompile: Hook };
if (!Object.getOwnPropertyDescriptor(proto, "onBeforeCompile")?.get) {
  const plain = proto.onBeforeCompile;
  const fallback: Hook = shader => injectFog(shader);
  fallback.toString = () => plain.toString();
  Object.defineProperty(proto, "onBeforeCompile", {
    configurable: true,
    get(this: Record<symbol, Hook | undefined>) { return this[OWN] ?? fallback; },
    set(this: Record<symbol, Hook | undefined>, f: Hook) {
      const wrapped: Hook = function (this: unknown, shader, renderer) { f.call(this, shader, renderer); injectFog(shader); };
      wrapped.toString = () => f.toString();
      this[OWN] = wrapped;
    },
  });
}

// ---- the same sums on the CPU (the tests check them; the environment uses them) --------------------

/**
 * The haze's optical depth along a ray of length `d` that climbs `dy` (m), from an eye where its
 * density is `sigma` (1/m), the density falling off as e^(−k·height). (As the shader has it.)
 */
export function hazeDepth(sigma: number, k: number, d: number, dy: number): number {
  const kdy = Math.max(-60, Math.min(60, k * dy));
  const g = Math.abs(kdy) > 1e-3 ? (1 - Math.exp(-kdy)) / kdy : 1 - 0.5 * kdy;
  return sigma * d * g;
}

/**
 * How much of a thing `d` off (climbing `dy`) the haze hides, 0 … 1, edge aside: of the optical
 * depth τ, τ²/(τ + ¼), so the near air stays clear and the haze builds over the kilometres.
 */
export function hazeAmount(sigma: number, k: number, d: number, dy: number): number {
  const tau = hazeDepth(sigma, k, d, dy);
  return 1 - Math.exp(-tau * tau / (tau + 0.25));
}

/** three.js's ACES filmic tone mapping (as its shader chunk has it), in place */
export function acesTone(c: THREE.Color, exposure: number): THREE.Color {
  const e = exposure / 0.6, r = c.r * e, g = c.g * e, b = c.b * e;
  const fit = (v: number) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);
  const x = fit(0.59719 * r + 0.35458 * g + 0.04823 * b), y = fit(0.076 * r + 0.90834 * g + 0.01566 * b), z = fit(0.0284 * r + 0.13383 * g + 0.83777 * b);
  const sat = (v: number) => Math.min(1, Math.max(0, v));
  return c.setRGB(sat(1.60475 * x - 0.53108 * y - 0.07367 * z), sat(-0.10208 * x + 1.10813 * y - 0.00605 * z), sat(-0.00327 * x - 0.07276 * y + 1.07602 * z));
}

/** a linear colour as the screen shows it: tone mapped (ACES, or none) and in sRGB, in place */
export function onScreen(c: THREE.Color, toneMapping: THREE.ToneMapping, exposure: number): THREE.Color {
  if (toneMapping === THREE.ACESFilmicToneMapping) acesTone(c, exposure);
  else if (toneMapping !== THREE.NoToneMapping) c.multiplyScalar(exposure);
  const s = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(Math.min(v, 1), 1 / 2.4) - 0.055);
  return c.setRGB(s(c.r), s(c.g), s(c.b));
}
