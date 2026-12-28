/**
 * The fairy lights on the palms of the corniche, the main avenues, the roundabouts and the malls'
 * forecourts (plan.ts marks which): strings of tiny white lights wrapped up each trunk and round the
 * base of its fronds, each a small bright dot (a pea-sized bulb, not a ball of glow), twinkling and
 * flashing at its own random times, at night only.
 *
 * No real lights: one points draw a tile, the glow added on top (the fog still applies: it's a
 * standard points material, patched). From far off a lit avenue reads as a sparkling line; a phone
 * gets fewer lights a palm and sees them less far.
 */
import * as THREE from "three";
import { ENV } from "../../env/shared";
import { LIT_STRIDE } from "./plan";

/** lights a palm: up its trunk, and round the crown */
const PER = { desktop: [72, 26], phone: [28, 10] } as const;
/** a bulb as drawn, m: the bulb and the little it dazzles */
const DOT = 0.028;
/** the dot at its smallest and largest, pixels (of a screen 1080 high; more on a finer one): seen far off, and with your nose to it */
const PX = { min: 1.15, max: 7 } as const;
/** how far off they show, m */
const RANGE = { desktop: 2600, phone: 1100 } as const;

/** a repeatable 0 … 1 from a number */
const hash = (n: number): number => {
  let h = Math.imul(n | 0, 0x9e3779b1) ^ 0x85ebca6b;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

/** a tile's palms' lights: position (x, y, z) and phase (0 … 1, the light's own random) */
export function fairyPoints(lit: Float32Array, mobile: boolean): { pos: Float32Array; phase: Float32Array } {
  const [up, round] = mobile ? PER.phone : PER.desktop, n = lit.length / LIT_STRIDE, per = up + round;
  const pos = new Float32Array(n * per * 3), phase = new Float32Array(n * per);
  let o = 0;
  for (let k = 0; k < n; k++) {
    const x = lit[k * LIT_STRIDE]!, y = lit[k * LIT_STRIDE + 1]!, z = lit[k * LIT_STRIDE + 2]!, h = lit[k * LIT_STRIDE + 3]!, rad = lit[k * LIT_STRIDE + 4]!;
    const seed = Math.round(x * 8) * 73856093 ^ Math.round(z * 8) * 19349663, a0 = hash(seed) * Math.PI * 2;
    // the string wound up the trunk, from a little above the ground to the crown (a turn every 0.7 m or so)
    const t0 = Math.min(0.6, 0.35 / Math.max(h, 0.5)), turns = Math.max(2, h / 0.7);
    for (let q = 0; q < up; q++, o++) {
      const t = t0 + (1 - t0) * (q + hash(seed + q * 7)) / up, a = a0 + t * turns * Math.PI * 2;
      pos[o * 3] = x + Math.cos(a) * rad; pos[o * 3 + 1] = y + t * h; pos[o * 3 + 2] = z + Math.sin(a) * rad;
      phase[o] = hash(seed + q * 31 + 1);
    }
    // round the base of the fronds: a drooping ring, wider than the trunk
    for (let q = 0; q < round; q++, o++) {
      const a = a0 + (q / round) * Math.PI * 2 + hash(seed + q * 13 + 5) * 0.4, rr = rad + 0.25 + hash(seed + q * 17 + 3) * 0.55;
      pos[o * 3] = x + Math.cos(a) * rr; pos[o * 3 + 1] = y + h + 0.1 - (rr - rad) * 0.45; pos[o * 3 + 2] = z + Math.sin(a) * rr;
      phase[o] = hash(seed + q * 37 + 2);
    }
  }
  return { pos, phase };
}

export class FairyLights {
  readonly group = new THREE.Group();
  private readonly tiles = new Map<string, THREE.Points>();
  private readonly material: THREE.PointsMaterial;
  /** lights held */
  count = 0;

  constructor(parent: THREE.Object3D, private readonly mobile: boolean) {
    this.group.name = "fairy lights";
    parent.add(this.group);
    const range = { value: mobile ? RANGE.phone : RANGE.desktop };
    // (warm white, added: a light's glow over what's behind it)
    const m = new THREE.PointsMaterial({ color: new THREE.Color(1, 0.95, 0.84), size: DOT, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    m.onBeforeCompile = sh => {
      sh.uniforms.uEnvNight = ENV.night;
      sh.uniforms.uEnvTime = ENV.time;
      sh.uniforms.uFairyRange = range;
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", `#include <common>
          attribute float aPhase;
          uniform float uEnvNight;
          uniform float uEnvTime;
          uniform float uFairyRange;
          varying float vFairy;`)
        .replace("#include <fog_vertex>", `#include <fog_vertex>
          {
            // each light: a soft twinkle of its own, and now and then a bright flash, at random times
            float slot = floor(uEnvTime * (1.6 + aPhase * 1.4) + aPhase * 97.0);
            float f = fract(sin(slot * 12.9898 + aPhase * 78.233) * 43758.5453);
            float u = fract(uEnvTime * (1.6 + aPhase * 1.4) + aPhase * 97.0);
            float flash = step(0.8, f) * (1.0 - smoothstep(0.0, 0.5, u));
            float tw = 0.6 + 0.3 * sin(uEnvTime * (2.0 + aPhase * 5.0) + aPhase * 40.0);
            float d = -mvPosition.z;
            vFairy = (tw + flash * 2.0) * uEnvNight * (1.0 - smoothstep(uFairyRange * 0.7, uFairyRange, d));
            // (a dot: never less than about a pixel, so far off it still sparkles, and never a ball
            // close to; a flash is brighter, hardly bigger. scale: half the picture's height, px)
            float fine = max(1.0, scale / 540.0);
            // (seen from high up, a palm's hundred lights lie in a few pixels: each only as bright as its real size there,
            // or an avenue would be a white bar)
            float least = ${PX.min.toFixed(2)} * sqrt(fine), aloft = smoothstep(60.0, 220.0, cameraPosition.y - position.y);
            vFairy *= mix(1.0, pow(min(1.0, gl_PointSize / least), 0.75), aloft);
            gl_PointSize = clamp(gl_PointSize, ${PX.min.toFixed(2)} * sqrt(fine), ${PX.max.toFixed(1)} * fine) * (1.0 + flash * 0.25);
            if (vFairy < 0.004) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
          }`);
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", `#include <common>
          varying float vFairy;`)
        .replace("#include <color_fragment>", `#include <color_fragment>
          { vec2 pc = gl_PointCoord * 2.0 - 1.0; float r2 = dot(pc, pc);
            if (r2 > 1.0) discard;
            // (the glow in the alpha: added, rgb × alpha, so the haze over a far one dims it, not tints it)
            // a hard bright middle, a thin soft edge
            diffuseColor.a = min(1.0, vFairy * (1.0 - smoothstep(0.35, 1.0, r2)) * 1.6);
            diffuseColor.rgb *= 1.0 + max(0.0, vFairy * 1.6 - 1.0); }`)
        // (the haze takes a far light away rather than tinting it: fog3d.ts)
        .replace("#include <fog_fragment>", "#ifdef USE_FOG\n  gl_FragColor.a *= 1.0 - fogAmount();\n#endif");
    };
    m.customProgramCacheKey = () => "realFairyLights";
    this.material = m;
  }

  add(key: string, lit: Float32Array | undefined): void {
    this.remove(key);
    if (!lit || !lit.length) return;
    const { pos, phase } = fairyPoints(lit, this.mobile), g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aPhase", new THREE.BufferAttribute(phase, 1));
    g.computeBoundingSphere();
    const p = new THREE.Points(g, this.material);
    p.name = `fairy lights ${key}`;
    p.matrixAutoUpdate = false;
    // (after the scene's transparent things: a glow over them)
    p.renderOrder = 5;
    this.group.add(p);
    this.tiles.set(key, p);
    this.count += phase.length;
  }

  remove(key: string): void {
    const p = this.tiles.get(key);
    if (!p) return;
    this.group.remove(p);
    p.geometry.dispose();
    this.count -= p.geometry.getAttribute("aPhase").count;
    this.tiles.delete(key);
  }

  /** shown at night only */
  update(): void {
    this.group.visible = ENV.night.value > 0.02 && this.tiles.size > 0;
  }

  dispose(): void {
    for (const k of [...this.tiles.keys()]) this.remove(k);
    this.material.dispose();
    this.group.removeFromParent();
  }
}
