import * as THREE from "three";

/**
 * Tyres with a car's weight on them: the bottom of each flattened where it meets the ground, its
 * sidewall bulging out beside the patch, by the load on that wheel (a few centimetres: what a real
 * one gives). In the vertex shader, on the wheel as it's drawn: the wheel turns, the flat stays put.
 *
 * - A wheel's middle is that much nearer the ground (its caller's to do); everything of it that would
 *   be under the ground's plane is pressed up onto it, so it neither floats nor sinks, whatever the
 *   ground's tilt, however hard it's squashed.
 * - A wheel spinning too fast for its spokes to be seen has their colours run together round it (as
 *   the eye and a camera have it), rather than flickering or seeming to go backwards.
 *
 * `squashWheel`: a rig's wheel (the near models' own materials), one set of numbers each. The traffic's
 * and the parked cars' instanced wheels carry theirs per instance (`FLAT`: wheelShapes.ts puts it in
 * their shader, wheels.ts gives the numbers).
 */

/** a wheel's numbers: the ground's plane (its normal, and n · p on it, world), the wheel's middle (world) and radius, its half width and how blurred its spokes are (0 … 1) */
export interface Flat { plane: { value: THREE.Vector4 }; hub: { value: THREE.Vector4 }; wide: { value: THREE.Vector2 } }
export const newFlat = (): Flat => ({ plane: { value: new THREE.Vector4(0, 1, 0, -1e6) }, hub: { value: new THREE.Vector4(0, 0, 0, 0.4) }, wide: { value: new THREE.Vector2(0.12, 0) } });

const PARS = (instanced: boolean) => /* glsl */ `
${instanced ? "attribute vec4 aFlat; attribute vec2 aWide;" : "uniform vec4 uFlat; uniform vec4 uHub; uniform vec2 uWide;"}
varying vec2 vTyre;
/** a point of the wheel (world) as the ground leaves it: n the ground's normal, w n·p on it; hub, R the wheel's middle and radius; axle a unit vector; half its half width */
vec3 tyrePressed(vec3 p, vec3 n, float w, vec3 hub, float R, vec3 axle, float halfW) {
  vec3 d = p - hub;
  float side = dot(d, axle), r = length(d - axle * side), high = dot(n, p) - w, flat_ = max(0.0, R - (dot(n, hub) - w));
  // the sidewall beside the patch: out by most of what the tyre's flattened, nothing at the rim or the tread
  float wall = smoothstep(0.74, 0.86, r / R) * (1.0 - smoothstep(0.93, 1.0, r / R)), low = 1.0 - smoothstep(0.0, R * 0.55, high);
  p += axle * (sign(side) * smoothstep(0.45, 0.9, abs(side) / halfW) * wall * low * low * flat_ * 0.55);
  // and nothing under the ground
  p += n * max(0.0, 0.002 - high) * step(-0.25, high);
  return p;
}`;

const VERT = (instanced: boolean) => /* glsl */ `
{
  mat4 tyM = modelMatrix;
  ${instanced ? `tyM = modelMatrix * instanceMatrix;
  vec3 tyN = vec3(aFlat.x, sqrt(max(0.0, 1.0 - aFlat.x * aFlat.x - aFlat.y * aFlat.y)), aFlat.y), tyHub = tyM[3].xyz;
  float tyW = aFlat.z, tyR = aFlat.w, tyHalf = aWide.x;` : `vec3 tyN = uFlat.xyz, tyHub = uHub.xyz;
  float tyW = uFlat.w, tyR = uHub.w, tyHalf = uWide.x;`}
  vec3 tyP = (tyM * vec4(transformed, 1.0)).xyz, tyAxle = normalize(tyM[0].xyz);
  vec3 tyD = tyP - tyHub;
  vTyre = vec2(length(tyD - tyAxle * dot(tyD, tyAxle)) / tyR, ${instanced ? "aWide.y" : "uWide.y"});
  vec3 tyMove = tyrePressed(tyP, tyN, tyW, tyHub, tyR, tyAxle, tyHalf) - tyP;
  // (back into the mesh's own axes: each may have a scale of its own)
  transformed += vec3(dot(tyM[0].xyz, tyMove) / dot(tyM[0].xyz, tyM[0].xyz), dot(tyM[1].xyz, tyMove) / dot(tyM[1].xyz, tyM[1].xyz), dot(tyM[2].xyz, tyMove) / dot(tyM[2].xyz, tyM[2].xyz));
}`;

/** the spokes run together: at speed the rim's a soft ring, darker towards its hub's edge where the gaps were */
const FRAG = /* glsl */ `
{
  float tyIn = (1.0 - smoothstep(0.6, 0.66, vTyre.x)) * vTyre.y;
  float tyL = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
  vec3 tyRun = mix(vec3(0.105, 0.108, 0.112), vec3(0.23, 0.235, 0.24), smoothstep(0.1, 0.55, vTyre.x)) * (0.8 + 0.4 * smoothstep(0.02, 0.5, tyL));
  diffuseColor.rgb = mix(diffuseColor.rgb, tyRun, tyIn * 0.9);
}`;

/**
 * The squash and the blur for instanced wheels, to go in their shaders: `pars` with the vertex's
 * declarations (attributes `aFlat`: the ground's normal's x and z, n · p on it, and the tyre's radius;
 * `aWide`: its half width, and how blurred its spokes are), `vertex` once `transformed` is set,
 * `varying` with the fragment's declarations, `colour` once its colour is.
 */
export const FLAT = { pars: PARS(true), vertex: VERT(true), varying: "varying vec2 vTyre;", colour: FRAG };

/** Give a material the squash (it runs after any patch the material has already). */
function squashed<T extends THREE.Material>(m: T, of: THREE.Material, flat: Flat): T {
  const before = of.onBeforeCompile, key = of.customProgramCacheKey;
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r);
    sh.uniforms.uFlat = flat.plane; sh.uniforms.uHub = flat.hub; sh.uniforms.uWide = flat.wide;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>\n${PARS(false)}`).replace("#include <begin_vertex>", `#include <begin_vertex>\n${VERT(false)}`);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vTyre;").replace("#include <color_fragment>", `#include <color_fragment>\n${FRAG}`);
  };
  m.customProgramCacheKey = () => `${key.call(of)}|flat`;
  return m;
}

/** A rig's wheel, its materials its own copies with the squash (pushed to `owned`, to be let go of with the rig). */
export function squashWheel(wheel: THREE.Object3D, halfWidth: number, radius: number, owned: THREE.Material[]): Flat {
  const flat = newFlat(), copies = new Map<THREE.Material, THREE.Material>();
  flat.wide.value.x = halfWidth;
  flat.hub.value.w = radius;
  const copy = (m: THREE.Material) => {
    let c = copies.get(m);
    if (!c) { copies.set(m, c = squashed(m.clone(), m, flat)); owned.push(c); }
    return c;
  };
  wheel.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(copy) : copy(mesh.material);
  });
  return flat;
}

/** Set a rig wheel's numbers: its middle (world), the ground's normal, how much the tyre's squashed (m), how blurred its spokes are. */
export function pressWheel(f: Flat, x: number, y: number, z: number, nx: number, ny: number, nz: number, squash: number, blur: number): void {
  const R = f.hub.value.w;
  f.hub.value.set(x, y, z, R);
  f.plane.value.set(nx, ny, nz, nx * x + ny * y + nz * z - (R - squash));
  f.wide.value.y = blur;
}

/** the furthest a wheel's drawn to turn in a frame, rad (five spokes are 1.26 apart: nearing half that, they'd seem to stand still or go back) */
const MOST = 0.55;

/**
 * How blurred a wheel's spokes are (0 … 1) at a spin (rad/s), frames `dt` s apart: as the eye has them
 * (seen up to about 25 km/h, gone by 70), and always gone by the turn a frame at which a screen could no
 * longer show which way they go (`shownTurn`), however few frames there are.
 */
export function spokeBlur(spin: number, dt = 1 / 60): number {
  const a = Math.abs(spin), u = Math.min(1, Math.max(0, (a - 16) / 34, (a * dt - MOST * 0.45) / (MOST * 0.5)));
  return u * u * (3 - 2 * u);
}

/**
 * How far to turn a wheel as drawn this frame, for how far it really turned (`by`, rad): the same, for
 * as long as its spokes can be seen; past that (`spokeBlur` 1) no further than they'd still seem to go
 * forwards.
 */
export function shownTurn(by: number): number {
  return by > MOST ? MOST : by < -MOST ? -MOST : by;
}

/** a parked or passing car's tyres' squash, m: what a real one's give standing */
export const STANDING = 0.02;
