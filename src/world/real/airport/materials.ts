/**
 * The terminal's materials: its rooms are drawn in the houses' room material (../interiors/material.ts) with
 * six patterns more: a polished stone floor with the lamps and the daylight in it, the lamps in the ceilings,
 * belts that run, the coffered shell, the sea on the murals.
 */
import * as THREE from "three";
import { roomMaterial } from "../interiors/material";
import { TURN } from "./frame";
import { BELT, BOARDS, COFFER, FLOOR, FLOOR_HIGH, LIGHTS } from "./things";

/** which of the room materials is the terminal's (the houses use the first few) */
const SLOT = 90;
/** how fast the belts run, m/s */
export const BELT_V = 0.45;
const f = (v: number): string => v.toFixed(5);

const MORE = /* glsl */ `
  /** the lamps in the ceilings: a long line every three metres, broken every seven and a half; spots between */
  float tLamp(vec2 p, float w) {
    float u = (fract(p.x / 3.0) - 0.5) * 3.0, v = abs((fract(p.y / 7.5) - 0.5) * 7.5);
    return clamp((0.075 + w - abs(u)) / (2.0 * w + 0.01), 0.0, 1.0) * clamp((3.3 + w - v) / (2.0 * w + 0.01), 0.0, 1.0) * min(1.0, 0.15 / (2.0 * w + 0.001));
  }
  float tGlow = 0.0; vec3 tMirror = vec3(0.0);
  vec3 rBase(int pt, vec2 p, vec2 dx, vec2 dy, vec3 c, inout float gloss);
  vec3 rPattern(int pt, vec2 p, vec2 dx, vec2 dy, vec3 c, inout float gloss) {
    if (pt < 40) return rBase(pt, p, dx, dy, c, gloss);
    vec2 fw = abs(dx) + abs(dy) + 1e-5; float f = max(fw.x, fw.y);
    if (pt == ${FLOOR} || pt == ${FLOOR_HIGH}) {
      // slabs 1.2 m by 1.2, a dark line every sixth; clouded, no two alike
      vec2 q = p / 1.2, i = floor(q), g = (0.5 - abs(fract(q) - 0.5)) * 1.2; float h = rH(i), near = clamp(1.4 - f * 9.0, 0.0, 1.0);
      vec2 v = p * 0.8 + h * 31.0; float cl = sin(v.x + 1.7 * sin(v.y * 1.1 + 2.0 * sin(v.x * 0.6))) * 0.5 + 0.5, vein = abs(sin(v.y * 1.6 + 2.2 * sin(v.x * 0.9 + sin(v.y * 2.1))));
      c *= 0.95 + 0.07 * h * near + 0.05 * cl * near; c *= 1.0 - 0.1 * smoothstep(0.08, 0.0, vein) * near;
      float speck = rH(floor(p * 55.0)); c *= 1.0 - 0.13 * step(0.84, speck) * clamp(1.3 - f * 45.0, 0.0, 1.0);
      vec2 b = abs(mod(i + 0.5, 6.0) - 3.0); float band = max(rLine(g.x, 0.05, f) * step(2.4, b.x), rLine(g.y, 0.05, f) * step(2.4, b.y));
      c = mix(c, c * vec3(0.55, 0.5, 0.44), band * 0.8);
      c *= 1.0 - 0.25 * max(rLine(g.x, 0.0018, f), rLine(g.y, 0.0018, f));
      // what's mirrored in it: the ceiling's lamps, or the bright front
      vec3 V = normalize(vEnvWP - cameraPosition); float dn = max(0.03, -V.y), F = 0.06 + 0.72 * pow(1.0 - dn, 4.5);
      float a = ${f(TURN)}; vec2 rl = vec2(V.x * cos(a) - V.z * sin(a), V.x * sin(a) + V.z * cos(a));
      float H = pt == ${FLOOR} ? 5.0 : 17.0; vec2 hit = p + rl / dn * H; float w = 0.02 + f * 1.4 + 0.012 * H / dn;
      vec3 sky = uEnvSky * 1.05 + vec3(0.02);
      if (pt == ${FLOOR}) tMirror = F * (vec3(1.0, 0.93, 0.8) * tLamp(hit, w) * 1.5 + vec3(0.42, 0.38, 0.32));
      else { float m = 0.72 + 0.28 * smoothstep(0.1, 0.3, abs(fract((p.x + rl.x / max(0.12, abs(rl.y)) * 24.0) / 5.1) - 0.5)); tMirror = F * (sky * (0.18 + 0.85 * vRLit.x) * m * smoothstep(-0.5, 0.35, abs(rl.y) + 0.4 * vRLit.x) + vec3(0.12, 0.11, 0.09)); }
      return c;
    }
    if (pt == ${LIGHTS}) {
      // boards along the ceiling, the lamps set in between
      float w = fw.x * 0.5 + 0.004, l = tLamp(p, max(w, fw.y * 0.5) * 0.5 + 0.003), u = (0.5 - abs(fract(p.x / 0.3) - 0.5)) * 0.3; c *= 1.0 - 0.5 * rLine(u, 0.008, fw.x);
      tGlow = l; return mix(c, vec3(1.0, 0.95, 0.84), l);
    }
    if (pt == ${COFFER}) {
      // diamonds, each sunk, one in three with a lamp at its heart: as the roof's own lights are set
      vec2 q = vec2(p.x + p.y, p.x - p.y) / 4.2, i = floor(q), a = abs(fract(q) - 0.5); float d = max(a.x, a.y), e = f / 4.2 * 1.42 + 0.002, h = rH(i), near = clamp(1.6 - f * 1.2, 0.0, 1.0);
      float rim = smoothstep(0.415 - e, 0.43 + e, d), shade = fract(q.y) - 0.5;
      c *= mix(0.86 + 0.12 * h + 0.2 * shade * near, 1.05, rim); c *= 1.0 - 0.4 * rLine(d - 0.42, 0.012, e);
      float s = smoothstep(0.075 + e, 0.06 - min(e, 0.05), d) * min(1.0, 0.07 / e) * step(0.45, h); tGlow = s; return mix(c, vec3(1.0, 0.94, 0.82), s);
    }
    if (pt == ${BOARDS}) {
      // upright slats on a dark ground, each its own piece of timber: its own shade, its own grain
      // (how much of what a pixel covers is slat, worked out whole: no ripples across a wall of them further off)
      float q = p.x / 0.055, i = floor(q), u = q - i, h = rH(vec2(i, 5.0)), e = max(fw.x / 0.055, 0.02), m = clamp(1.6 - e * 2.2, 0.0, 1.0);
      vec2 b = q + vec2(-0.5, 0.5) * e, s = floor(b) * 0.64 + min(b - floor(b), 0.64); float on = (s.y - s.x) / e;
      float y = p.y * (0.7 + 0.5 * h) + h * 37.0, g = sin(u * 9.0 + 2.6 * sin(y * 1.3 + h * 6.0) + 1.2 * sin(y * 3.1)) * 0.5 + 0.5, wide = 0.94 + 0.12 * rH(vec2(floor(p.x / 0.44), 9.0));
      return c * wide * mix(0.2, mix(0.92, (0.76 + 0.32 * min(u, 0.64)) * (0.94 + 0.24 * h) * (1.0 - 0.16 * g), m), clamp(on, 0.0, 1.0));
    }
    if (pt == ${BELT}) {
      float y = p.y - uEnvTime * ${f(BELT_V)}, u = (0.5 - abs(fract(y / 0.42) - 0.5)) * 0.42, n = clamp(1.4 - f * 12.0, 0.0, 1.0);
      return c * (0.92 + 0.12 * rH(vec2(floor(y / 0.42), 3.0)) * n) * (1.0 - 0.6 * rLine(u, 0.007, f)) + 0.012 * n * rLine(u - 0.02, 0.006, f);
    }
    // the sea on a wall: bands of water, brighter crests that shift a little
    { float y = p.y * 1.9, t = uEnvTime * 0.25, r = floor(y), k = fract(y) + 0.13 * sin(p.x * (1.1 + 0.3 * rH(vec2(r, 1.0))) + t * (0.6 + rH(vec2(r, 2.0))) + r * 2.4), up = clamp((p.y - 5.4) / 9.0, 0.0, 1.0);
      vec3 s = mix(mix(vec3(0.045, 0.16, 0.21), vec3(0.09, 0.3, 0.34), k), mix(vec3(0.78, 0.45, 0.22), vec3(0.9, 0.68, 0.4), k * 0.5), smoothstep(0.32, 0.36, up));
      return s + 0.1 * smoothstep(0.86, 0.98, k) * step(up, 0.33); }
  }`;

let room: THREE.MeshLambertMaterial | null = null;
/** everything solid in the terminal (`userData.on.value`: how lit it is, always 1) */
export function terminalMaterial(): THREE.MeshLambertMaterial {
  if (room) return room;
  const m = room = roomMaterial(SLOT), was = m.onBeforeCompile;
  (m.userData.on as { value: number }).value = 1;
  m.onBeforeCompile = (sh, r) => {
    was.call(m, sh, r);
    sh.fragmentShader = sh.fragmentShader
      .replace("vec3 rPattern(int pt, vec2 p, vec2 dx, vec2 dy, vec3 c, inout float gloss) {", `${MORE}\nvec3 rBase(int pt, vec2 p, vec2 dx, vec2 dy, vec3 c, inout float gloss) {`)
      .replace("#include <opaque_fragment>", "outgoingLight += tMirror;\n#include <opaque_fragment>")
      .replace("totalEmissiveRadiance += diffuseColor.rgb * k * step(0.01, g) * 1.7; }", "totalEmissiveRadiance += diffuseColor.rgb * (k * step(0.01, g) * 1.7 + tGlow * 1.35); }");
  };
  m.customProgramCacheKey = () => "airportRoom2";
  return room;
}
