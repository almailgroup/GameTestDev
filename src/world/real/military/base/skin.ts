/**
 * What the base is built of, for what the Kit's flat colours can't say: cast and precast concrete with their joints and tie holes,
 * ribbed sheet, painted steel, render, blockwork, sandbags, earth banks, canvas, worn floors. One material (a Kit `skin`): over each
 * thing's own colour it works out the pattern from where a point is, with no picture of its own but the roads' grain and noise.
 * Whatever it's of, the wind-blown sand has got to it: a pale band at its foot, streaks down it, dust lying on what faces up.
 *
 * A shape's `gloss` says what it's of (`MIL`), its `night` how worn it is (0 … 1). Heights are over the base's own level ground.
 */
import * as THREE from "three";
import { lit } from "../../../env/shared";
import { Kit, type Shape } from "../../../kit/Kit";
import { roadTextures } from "../../../kuwait/roadLook";
import { BASE } from "./layout";

const NAMES = ["cast", "panel", "render", "ribs", "steel", "bank", "bags", "block", "canvas", "floor"] as const;
export type MilKind = (typeof NAMES)[number];
/** a shape of a kind, worn so much */
export const mil = (kind: MilKind, wear = 0.4, o: Shape = {}): Shape => ({ ...o, gloss: (NAMES.indexOf(kind) + 0.5) / 16, night: wear });

const PARS = /* glsl */ `
  uniform sampler2D uMlPack;
  varying vec3 vMlP;
  varying vec3 vMlN;
  varying vec2 vMlF;
  float mlRough = 0.9, mlRise = 0.0;
  float mlHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  // a line every \`p\` metres, \`w\` wide, never thinner than a pixel but fainter: 1 on it
  float mlLine(float x, float p, float w, float px) { float d = (0.5 - abs(fract(x / p) - 0.5)) * p, k = max(w, px); return (1.0 - smoothstep(k * 0.5, k, d)) * min(1.0, w / k); }`;
const COLOUR = /* glsl */ `
  {
    vec3 n = normalize(vMlN);
    float kind = floor(vMlF.y * 16.0), worn = clamp(vMlF.x * 2.0, 0.0, 1.0), up = smoothstep(0.55, 0.9, n.y);
    float h = vMlP.y - ${BASE.y.toFixed(2)}, away = length(vViewPosition);
    // along the wall and up it; on the flat, the base's own axes
    vec3 side = abs(n.y) > 0.985 ? vec3(${Math.cos(BASE.yaw).toFixed(5)}, 0.0, ${(-Math.sin(BASE.yaw)).toFixed(5)}) : normalize(cross(vec3(0.0, 1.0, 0.0), n));
    float s = dot(vMlP, side), t = abs(n.y) > 0.985 ? dot(vMlP, cross(n, side)) : h;
    vec2 q = vec2(s, t);
    float px = max(max(fwidth(s), fwidth(t)), 0.0005), close = 1.0 - smoothstep(0.012, 0.05, px);
    float cloud = texture2D(uMlPack, q * 0.031 + 0.17).b, fine = texture2D(uMlPack, q * 0.21).b, grain = clamp(pow(texture2D(uMlPack, q * 0.7).r / 0.448, 2.2), 0.4, 2.0);
    vec3 col = diffuseColor.rgb;
    float streak = texture2D(uMlPack, vec2(s * 0.19, t * 0.011 + 0.4)).b, drip = smoothstep(0.56, 0.78, streak) * (1.0 - up) * worn;
    float dust = 0.5;
    if (kind < 0.5) {
      // cast in place: a lift every 2.4 m, shutter boards' faint grain, the tie holes
      vec2 g = vec2(mlLine(s, 2.4, 0.02, px), mlLine(t, 2.4, 0.03, px));
      float id = mlHash(floor(q / 2.4));
      col *= (0.9 + 0.14 * mix(0.5, id, close)) * (0.84 + 0.3 * cloud) * mix(1.0, 0.86 + 0.16 * grain, close);
      vec2 b = abs(fract(q / 1.2) - 0.5) * 1.2 - vec2(0.3, 0.3);
      float hole = (1.0 - smoothstep(0.018, 0.03, length(b))) * close * (1.0 - up);
      col *= 1.0 - 0.42 * max(g.x, g.y) - 0.5 * hole;
      mlRise = -0.012 * max(g.x, g.y) - 0.02 * hole + 0.0016 * grain;
      col = mix(col, col * vec3(0.52, 0.50, 0.46), drip * 0.75);
    } else if (kind < 1.5) {
      // precast panels, 3.6 by 3 m, a sealed joint round each, their arrises caught by the light
      vec2 c = vec2(s / 3.6, t / 3.0), id = floor(c);
      float g = max(mlLine(s, 3.6, 0.03, px), mlLine(t, 3.0, 0.03, px));
      col *= (0.93 + 0.12 * mix(0.5, mlHash(id), close)) * (0.88 + 0.24 * cloud) * mix(1.0, 0.92 + 0.09 * grain, close);
      col *= 1.0 - 0.55 * g;
      mlRise = -0.018 * g + 0.001 * grain;
      col = mix(col, col * vec3(0.72, 0.69, 0.64), drip * 0.45);
    } else if (kind < 2.5) {
      // render, painted: mottled, hair cracks, streaks under every edge
      float hair = (1.0 - smoothstep(0.0, 0.03, abs(texture2D(uMlPack, q * 0.12 + 0.6).b - 0.5))) * smoothstep(0.5, 0.75, cloud) * worn * close;
      col *= (0.90 + 0.2 * cloud) * mix(1.0, 0.94 + 0.07 * grain, close) * (1.0 - 0.25 * hair);
      col = mix(col, col * vec3(0.66, 0.62, 0.56), drip * 0.6);
      mlRise = 0.0012 * grain;
    } else if (kind < 3.5) {
      // ribbed sheet, a rib every 25 cm, the sheets' laps every metre and their screws; rust from the laps down
      float r = fract(s * 4.0), rib = smoothstep(0.0, 0.16, r) * (1.0 - smoothstep(0.34, 0.5, r)), show = 1.0 - smoothstep(0.05, 0.2, px);
      col *= 1.0 + (rib - 0.42) * 0.12 * show;
      mlRise = rib * 0.03 * show;
      float lap = mlLine(s, 1.0, 0.012, px), row = mlLine(t, 1.5, 0.012, px);
      col *= 1.0 - 0.3 * lap - 0.22 * row * smoothstep(0.3, 0.5, rib) * close;
      col *= 0.9 + 0.2 * cloud;
      // (only by a lap, and thin; the sheet between them's just washed a little darker)
      float beside = 1.0 - smoothstep(0.02, 0.16, (0.5 - abs(fract(s) - 0.5))), rust = smoothstep(0.62, 0.86, streak * 0.7 + fine * 0.3 + worn * 0.12) * worn * beside;
      col = mix(col, col * vec3(0.86, 0.82, 0.76), drip * 0.5);
      col = mix(col, vec3(0.27, 0.14, 0.07) * (0.7 + 0.6 * fine), rust * 0.5 * (1.0 - smoothstep(0.03, 0.12, px)));
      mlRough = mix(0.58, 0.92, rust); dust = 0.35;
    } else if (kind < 4.5) {
      // painted steel: chipped along its life, rust in the chips
      float chip = smoothstep(0.72 - 0.16 * worn, 0.80, texture2D(uMlPack, q * 0.9 + n.xy).b * 0.6 + fine * 0.4) * worn;
      col *= (0.92 + 0.14 * cloud);
      col = mix(col, vec3(0.20, 0.09, 0.04), chip * 0.8);
      col = mix(col, col * vec3(0.62, 0.50, 0.42), drip * 0.55);
      mlRough = mix(0.5, 0.95, chip); mlRise = -0.002 * chip; dust = 0.3;
    } else if (kind < 5.5) {
      // a bank of earth: gravel, runnels washed down it, sand settled on it
      float run = texture2D(uMlPack, vec2(s * 0.13, t * 0.03)).b, peb = texture2D(uMlPack, vMlP.xz * 0.9 + t).r;
      col *= (0.84 + 0.3 * cloud) * (0.8 + 0.45 * peb) * (0.9 + 0.16 * smoothstep(0.35, 0.65, run));
      col = mix(col, vec3(0.60, 0.46, 0.27), 0.5 + 0.35 * smoothstep(0.45, 0.7, texture2D(uMlPack, vMlP.xz * 0.05).b));
      mlRise = 0.05 * peb + 0.06 * run; mlRough = 1.0; dust = 0.25;
    } else if (kind < 6.5) {
      // sandbags, laid like bricks: 60 by 18 cm, each bulging, its own shade
      vec2 c = vec2(s / 0.6, t / 0.18); c.x += 0.5 * mod(floor(c.y), 2.0);
      vec2 f = abs(fract(c) - 0.5) * 2.0; float id = mlHash(floor(c)), show = 1.0 - smoothstep(0.03, 0.1, px);
      float bulge = sqrt(max(0.0, 1.0 - pow(f.x, 5.0))) * sqrt(max(0.0, 1.0 - pow(f.y, 3.0)));
      col *= mix(0.72, 1.0, mix(0.7, bulge, show)) * (0.86 + 0.24 * mix(0.5, id, show)) * (0.88 + 0.2 * grain * close + 0.1 * cloud);
      mlRise = 0.06 * bulge * show; mlRough = 1.0;
    } else if (kind < 7.5) {
      // blockwork, 40 by 20 cm, painted over
      vec2 c = vec2(s / 0.4, t / 0.2); c.x += 0.5 * mod(floor(c.y), 2.0);
      float g = max(mlLine(c.x * 0.4, 0.4, 0.012, px), mlLine(t, 0.2, 0.012, px)) * (1.0 - smoothstep(0.03, 0.08, px));
      col *= (0.93 + 0.1 * mix(0.5, mlHash(floor(c)), close)) * (0.88 + 0.22 * cloud) * (1.0 - 0.3 * g) * mix(1.0, 0.88 + 0.13 * grain, close);
      col = mix(col, col * vec3(0.60, 0.56, 0.50), drip * 0.6);
      mlRise = -0.008 * g + 0.002 * grain;
    } else if (kind < 8.5) {
      // canvas: its folds, faded on top
      float fold = sin(s * 5.0 + 3.0 * cloud + sin(t * 1.7) * 0.8);
      col *= (0.90 + 0.10 * fold) * (0.88 + 0.24 * cloud) * (1.0 + 0.12 * up);
      mlRise = 0.018 * fold; mlRough = 0.97;
    } else {
      // a worked floor: sealed concrete, scuffed, oil in it
      float oil = smoothstep(0.66, 0.78, texture2D(uMlPack, q * 0.07 + 0.31).b) * worn, g = max(mlLine(s, 6.0, 0.02, px), mlLine(t, 6.0, 0.02, px));
      col *= (0.86 + 0.24 * cloud) * (1.0 - 0.35 * g) * mix(1.0, 0.94 + 0.07 * grain, close) * (1.0 - 0.45 * oil);
      mlRough = mix(0.62, 0.4, oil); dust = 0.2;
    }
    // the sand: thrown up its foot, settled on what faces the sky
    vec3 sand = vec3(0.56, 0.44, 0.29);
    float foot = (1.0 - smoothstep(0.05, 0.5 + 0.9 * fine, h)) * (1.0 - up) * step(-0.6, h) * 0.6;
    float lie = up * smoothstep(0.42, 0.75, cloud * 0.7 + fine * 0.3) * dust * step(0.3, h);
    if (kind < 8.5) col = mix(col, sand * (0.8 + 0.3 * fine), clamp(max(foot, lie) * (0.45 + 0.6 * worn), 0.0, 0.8));
    diffuseColor.rgb = col;
    mlRise *= 1.0 - smoothstep(30.0, 110.0, away);
  }`;
const RELIEF = /* glsl */ `
  #include <normal_fragment_maps>
  {
    vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx);
    float det = dot(sx, r1) * faceDirection;
    vec3 g = sign(det) * (dFdx(mlRise) * r1 + dFdy(mlRise) * r2);
    // (never past a steep slope: a joint's edge a pixel wide would flash)
    float most = abs(det) * 0.9, gl = length(g);
    if (gl > most) g *= most / gl;
    normal = normalize(abs(det) * normal - g);
  }`;

let made: THREE.MeshStandardMaterial | null = null;
/** the skin itself (one for all of the base) */
export function milSkin(): THREE.MeshStandardMaterial {
  if (made) return made;
  const m = made = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, side: THREE.FrontSide });
  m.name = "milbase";
  m.onBeforeCompile = sh => {
    sh.uniforms.uMlPack = { value: roadTextures().pack };
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 aFx;\nvarying vec3 vMlP;\nvarying vec3 vMlN;\nvarying vec2 vMlF;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvMlP = position; vMlN = normal; vMlF = aFx;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\n${PARS}`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${COLOUR}`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mlRough;")
      .replace("#include <normal_fragment_maps>", RELIEF);
  };
  m.customProgramCacheKey = () => "milbase";
  return lit(m);
}
Kit.SKINS.set("milbase", { material: () => milSkin() });

/** draw `build` in the skin, then in the Kit's plain one again */
export function skinned(k: Kit, build: () => void): void { k.skin(milSkin()); try { build(); } finally { k.skin(null); } }
