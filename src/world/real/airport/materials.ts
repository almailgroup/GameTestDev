/**
 * The terminal's materials: its rooms are drawn in the houses' room material (../interiors/material.ts) with
 * seven patterns more: a polished stone floor with the lamps and the daylight in it, the lamps in the ceilings,
 * belts that run, the coffered shell, the high walls' cut stone, the sea on the murals.
 */
import * as THREE from "three";
import { roomMaterial } from "../interiors/material";
import { Layer } from "../blocks/textures";
import { HIGH_M, type FloorMap } from "./floormap";
import { G, MID, TURN, U } from "./frame";
import type { TerminalId } from "./frame";
import { SITE } from "./sites";
import { AMBER, BELT, BOARDS, COFFER, DIAMOND, FLOOR, FLOOR_HIGH, LIGHTS, RELIEF } from "./things";

/** which of the room materials is each terminal's (the houses use the first few) */
const SLOT: Record<TerminalId, number> = { t2: 90, t4: 91 };
/** how fast the belts run, m/s */
export const BELT_V = 0.45;
const f = (v: number): string => v.toFixed(5);

/** Terminal 4's own: slabs of amber lit from behind; timber cut in diamonds */
const T4_PATTERNS = /* glsl */ `
    if (pt == ${AMBER}) {
      // veins that wander through it, a bright cloud here and there, a joint every metre and a bit
      vec2 q = p * vec2(0.9, 1.5); float a = sin(q.x * 2.1 + 2.3 * sin(q.y * 1.7 + 0.6 * sin(q.x * 3.1))) + 0.5 * sin(q.x * 5.3 - q.y * 4.1 + 2.0 * sin(q.y * 2.9)), v = smoothstep(0.35, 0.0, abs(a)), n = clamp(1.4 - f * 6.0, 0.0, 1.0);
      float cl = 0.5 + 0.5 * sin(q.x * 0.9 + 1.7 * sin(q.y * 0.8)), g = (0.5 - abs(fract(p.x / 1.3) - 0.5)) * 1.3; tGlow = (0.5 + 0.42 * cl - 0.3 * v * n) * (1.0 - 0.8 * rLine(g, 0.006, f));
      return c * mix(vec3(1.0, 0.86, 0.66), vec3(0.62, 0.3, 0.12), v * n * 0.8);
    }
    if (pt == ${DIAMOND}) {
      vec2 q = vec2(p.x + p.y * 0.62, p.x - p.y * 0.62) / 1.1, i = floor(q), a = abs(fract(q) - 0.5); float d = max(a.x, a.y), e = f / 1.1 + 0.002, h = rH(i), near = clamp(1.6 - f * 2.0, 0.0, 1.0), odd = mod(i.x + i.y, 2.0), gr = 0.5 + 0.5 * sin(p.y * 46.0 + 3.0 * sin(p.x * 2.3 + h * 9.0));
      return c * (0.72 + 0.34 * h * near + 0.16 * odd - 0.07 * gr * near) * (1.0 - 0.75 * smoothstep(0.455 - e, 0.475 + e, d));
    }`;
/** … and the dark lines that cross its pale floor on the slant, wide and far apart */
const T4_LATTICE = /* glsl */ `
      { vec2 w4 = vec2(p.x + p.y * 0.58, p.x - p.y * 0.58), d4 = (0.5 - abs(fract(w4 / vec2(13.0, 17.0)) - 0.5)) * vec2(13.0, 17.0); float l4 = max(rLine(d4.x, 0.2, f * 1.2), rLine(d4.y, 0.13, f * 1.2)); c = mix(c * vec3(1.03, 1.03, 1.05), c * vec3(0.24, 0.24, 0.26), l4 * 0.92); }`;
/** what a ray off the floor meets, by terminal: its halls as boxes, its roof, its glass */
const ROOM: Record<TerminalId, string> = { t2: `    vec4 b; float H = 5.0, tg = 1e5, day = clamp(vRLit.x, 0.0, 1.0); bool coffer = false;
    if (!up) { if (p.y > 97.6) { b = vec4(-150.0, 98.0, 116.0, 400.0); H = 15.0; coffer = true; tg = rl.y > 0.0 ? max(0.5, 172.0 - p.y) / rl.y : 1e5; } else b = vec4(-150.0, 38.0, -20.0, 90.6); }
    else if (p.x < -150.0) { b = vec4(p - 60.0, p + 60.0); float o = dot(rl, vec2(-0.72, -0.69)); if (o > 0.0) tg = -9.0 * log(clamp((day - 0.06) / 0.8, 0.01, 0.99)) / o; }
    else if (p.y > 89.9) { b = vec4(-150.0, 90.0, 116.0, 400.0); H = 10.0; coffer = true; tg = rl.y > 0.0 ? (172.0 - p.y) / rl.y : 1e5; }
    else if (p.x < -14.0) { b = vec4(-150.0, 38.0, -20.0, 97.5); coffer = true; }
    else if (p.y > 36.0) { b = p.x > 58.0 ? vec4(58.0, 36.0, 116.0, 90.0) : vec4(-14.0, 62.0, 58.0, 90.0); coffer = p.x > 58.0; }
    else if (p.y > -4.0) b = vec4(16.0, -4.0, 116.0, 36.0);
    else { b = day < 0.1 ? vec4(30.0, -50.0, 190.0, -14.0) : vec4(p - 70.0, p + 70.0); H = day < 0.1 ? 8.2 : 13.0; coffer = true; float o = dot(rl, vec2(0.87, -0.49)); if (o > 0.0) tg = -19.0 * log(clamp((day - 0.03) / 0.7, 0.01, 0.99)) / o; }
    vec2 t2 = vec2(rl.x > 0.0 ? b.z - p.x : p.x - b.x, rl.y > 0.0 ? b.w - p.y : p.y - b.y) / max(abs(rl), vec2(1e-4)); float tw = max(0.05, min(t2.x, t2.y)), tc = H / dn;
    vec2 hc = p + rl * tc; vec3 roof;
    if (coffer) { vec2 q = vec2(hc.x + hc.y, hc.x - hc.y) / 4.2, a = abs(fract(q) - 0.5); float e = 0.28 + w * 0.36, d = length(a); roof = vec3(0.2, 0.17, 0.13) + vec3(1.0, 0.88, 0.68) * 1.7 * smoothstep(0.08 + e, 0.0, d) * min(1.0, 0.012 / (e * e)) * mix(step(0.45, rH(floor(q))), 0.55, clamp(e * 2.2 - 0.3, 0.0, 1.0)); }
    else roof = vec3(0.21, 0.185, 0.15) + vec3(1.0, 0.92, 0.78) * 1.5 * tLamp(hc, w * 1.4);
    float t = min(tw, tg), y = t * dn, z = tw == t2.x ? p.y + rl.y * t : p.x + rl.x * t; vec3 side;
    if (tg < tw) { float m = 0.62 + 0.38 * smoothstep(0.06 - min(w, 0.05), 0.12 + w * 0.3, abs(fract((p.x * 0.5 + p.y * 0.5 + (rl.x + rl.y) * 0.5 * t) / 2.55) - 0.5)); side = uEnvSky * 0.95 * m + vec3(0.015); }
    else { float shop = 0.5 + 0.5 * sin(z * 0.42 + 1.3 * sin(z * 0.17)); side = mix(vec3(0.62, 0.42, 0.22) * (0.42 + 0.7 * shop), vec3(0.17, 0.125, 0.085), smoothstep(3.6, 5.4, y)); side = mix(side * 0.5, side, smoothstep(0.0, 1.2, y)); }
    return mix(side, roof, smoothstep(-0.06, 0.06, (t - tc) / max(tc, 0.1)));
  }`, t4: `    vec4 b; float H = 5.0, tg = 1e5; bool coffer = true; float shops = 1.0; vec2 g = vec2(0.0);
    if (!up) { b = p.y > 33.0 ? vec4(-143.0, 33.0, 143.0, 400.0) : vec4(-143.0, -12.0, -22.0, 33.0); H = p.y > 33.0 ? 12.5 : 10.5; if (p.y > 33.0 && rl.y > 0.0) tg = max(0.5, 73.0 - p.y) / rl.y; }
    else if (p.x < -22.0) { if (p.y > -50.0) b = vec4(-143.0, -50.0, -22.0, -12.0); else { b = p.x < -92.0 ? vec4(-143.0, -400.0, -92.0, -60.0) : vec4(-92.0, -400.0, 143.0, -50.0); H = p.x < -92.0 ? 4.4 : 7.6; shops = p.x < -92.0 ? 0.0 : 0.6; if (rl.y < 0.0) tg = max(0.5, p.y + 73.0) / -rl.y; } }
    else if (p.y > -4.0) { b = p.x < 56.0 ? vec4(-14.0, -4.0, 56.0, 24.0) : vec4(56.0, -4.0, 143.0, 33.0); H = 6.0; }
    else if (p.x > 58.0 && p.y > -38.0) { b = vec4(58.0, -38.0, 143.0, -4.0); H = 4.4; coffer = false; }
    else { b = vec4(-22.0, -400.0, 143.0, p.x < 58.0 ? -4.0 : -38.0); H = 7.6; if (rl.y < 0.0) tg = max(0.5, p.y + 73.0) / -rl.y; }
    vec2 t2 = vec2(rl.x > 0.0 ? b.z - p.x : p.x - b.x, rl.y > 0.0 ? b.w - p.y : p.y - b.y) / max(abs(rl), vec2(1e-4)); float tw = max(0.05, min(t2.x, t2.y)), tc = H / dn;
    vec2 hc = p + rl * tc; vec3 roof;
    // (the folded roof: white, its creases lit; the shop's: boards and lamps)
    if (coffer) { float k = abs(fract((hc.x + hc.y * 0.45) / 7.0) - 0.5) * 7.0; roof = vec3(0.4, 0.41, 0.42) * (0.8 + 0.2 * step(0.5, fract((hc.x - hc.y * 0.6) / 9.0))) + vec3(1.0, 0.97, 0.9) * 1.7 * smoothstep(0.12 + w * 1.6, 0.0, k) * min(1.0, 0.12 / (0.12 + w * 1.6)); }
    else roof = vec3(0.12, 0.11, 0.1) + vec3(1.0, 0.92, 0.78) * 1.5 * tLamp(hc, w * 1.4);
    float t = min(tw, tg), y = t * dn, z = tw == t2.x ? p.y + rl.y * t : p.x + rl.x * t; vec3 side;
    if (tg < tw) { float m = 0.6 + 0.4 * smoothstep(0.06 - min(w, 0.05), 0.12 + w * 0.3, abs(fract((p.x + rl.x * t) / 4.0) - 0.5)); side = uEnvSky * 0.95 * m + vec3(0.015); }
    else { float shop = 0.5 + 0.5 * sin(z * 0.42 + 1.3 * sin(z * 0.17)); side = mix(mix(vec3(0.3, 0.31, 0.32), vec3(0.72, 0.46, 0.2) * (0.3 + 0.8 * shop), shops), vec3(0.085, 0.075, 0.07), smoothstep(3.0, 4.6, y)); side = mix(side * 0.5, side, smoothstep(0.0, 1.2, y)); }
    return mix(side, roof, smoothstep(-0.06, 0.06, (t - tc) / max(tc, 0.1)));
  }` };
const more = (): string => /* glsl */ `
  /** the lamps in the ceilings: a long line every three metres, broken every seven and a half; spots between */
  float tLamp(vec2 p, float w) {
    float u = (fract(p.x / 3.0) - 0.5) * 3.0, v = abs((fract(p.y / 7.5) - 0.5) * 7.5);
    return clamp((0.075 + w - abs(u)) / (2.0 * w + 0.01), 0.0, 1.0) * clamp((3.3 + w - v) / (2.0 * w + 0.01), 0.0, 1.0) * min(1.0, 0.15 / (2.0 * w + 0.001));
  }
  float tGlow = 0.0; vec3 tMirror = vec3(0.0);
  /** the floors from over them (floormap.ts): r how dark, g how high what stands there is, b the warm pools */
  uniform sampler2D uUnder; uniform vec4 uSheet0, uSheet1;
  vec2 tTurn(vec2 d) { return vec2(d.x * ${f(Math.cos(TURN))} - d.y * ${f(Math.sin(TURN))}, d.x * ${f(Math.sin(TURN))} + d.y * ${f(Math.cos(TURN))}); }
  vec2 tPlan() { return tTurn(vEnvWP.xz - vec2(${f(MID[0])}, ${f(MID[1])})); }
  vec3 tUnder(vec2 q, bool up) { vec4 s = up ? uSheet1 : uSheet0; return textureLod(uUnder, q * s.xy + s.zw, 0.0).rgb; }
  /** what a ray off the floor meets: the ceiling with its lamps, the glass and the sky in it, the shops' lit fronts and the timber over them. \`w\`: how blurred */
  vec3 tRoom(vec2 p, bool up, vec2 rl, float dn, float w) {
${ROOM[SITE.id]}
  vec3 rBase(int pt, vec2 p, vec2 dx, vec2 dy, vec3 c, inout float gloss);
  vec3 rPattern(int pt, vec2 p, vec2 dx, vec2 dy, vec3 c, inout float gloss) {
    if (pt < 40) return rBase(pt, p, dx, dy, c, gloss);
    vec2 fw = abs(dx) + abs(dy) + 1e-5; float f = max(fw.x, fw.y);
    if (pt == ${FLOOR} || pt == ${FLOOR_HIGH}) {
      // slabs 1.2 m by 1.2 of a clouded stone, each cut from another place in it; a strip of bronze round every six by six
      vec2 q = p / 1.2, i = floor(q), g = (0.5 - abs(fract(q) - 0.5)) * 1.2; float h = rH(i), near = clamp(1.5 - f * 4.0, 0.0, 1.0);
      vec2 o = h > 0.5 ? p.yx : p, ox = h > 0.5 ? dx.yx : dx, oy = h > 0.5 ? dy.yx : dy; vec3 st = textureGrad(uSurf, vec3((o + vec2(h * 7.0, fract(h * 13.0) * 5.0)) * SURF[${Layer.Marble}], ${Layer.Marble}.0), ox * SURF[${Layer.Marble}] * 2.6 + 0.004, oy * SURF[${Layer.Marble}] * 2.6 + 0.004).rgb * 1.4;
      c = mix(c, vec3(dot(c, vec3(0.33))), 0.18) * mix(vec3(1.0), st, 0.55) * (0.7 + 0.075 * h * near);
      vec2 b = abs(mod(i + 0.5, 6.0) - 3.0); float band = max(rLine(g.x, 0.028, f) * step(2.4, b.x), rLine(g.y, 0.028, f) * step(2.4, b.y));
      c = mix(c, vec3(0.3, 0.2, 0.09), band * 0.65); c *= 1.0 - 0.22 * max(rLine(g.x, 0.0018, f), rLine(g.y, 0.0018, f));
      gloss = 0.12;
      // what's in its polish: the hall (each slab lies a hair out of true), and the foot of whatever stands near by
      vec3 V = normalize(vEnvWP - cameraPosition); vec2 rl = tTurn(V.xz) + (vec2(h, fract(h * 57.0)) - 0.5) * 0.012 * near; float dn = max(0.035, -V.y), fr = 0.075 + 0.6 * pow(1.0 - dn, 3.2);
      vec2 at = tPlan(); bool up = vEnvWP.y > ${f(U - 0.7)};
      vec3 seen = tRoom(at, up, rl, dn, 0.055 + f * 1.4 + 0.02 / dn);
      if (f < 0.09) { float l = max(length(rl), 1e-3), k = 0.0; vec2 e = rl / l; for (int n = 0; n < 3; n++) { float d = n == 0 ? 0.3 : n == 1 ? 0.8 : 1.9; k = max(k, smoothstep(-0.05, 0.4 + d * 0.15, tUnder(at + e * d, up).g * ${f(HIGH_M)} - d * dn / l)); } seen = mix(seen, vec3(0.15, 0.125, 0.1), k * 0.85 * clamp(1.6 - f * 14.0, 0.0, 1.0)); }
      tMirror = fr * seen;
      ${SITE.id === "t4" ? T4_LATTICE : ""}
      return c;
    }
    ${SITE.id === "t4" ? T4_PATTERNS : ""}
    if (pt == ${RELIEF}) {
      // a high wall's stone: panels 2.4 m by 3.2, fluted and cut in diamonds by turns, a light let in along every other course
      vec2 q = p / vec2(2.4, 3.2), i = floor(q), a = fract(q), g = (0.5 - abs(a - 0.5)) * vec2(2.4, 3.2); float h = rH(i), odd = mod(i.x + i.y, 2.0), k = clamp(1.5 - f * 5.0, 0.0, 1.0);
      vec2 t = fract(vec2(p.x + p.y, p.x - p.y) / 0.8); float cut = odd < 0.5 ? 0.13 * sin(p.x * 20.944) : 0.2 * (abs(t.x - 0.5) + abs(t.y - 0.5) - 0.5) + 0.09 * sign(t.x - t.y);
      c *= (0.9 + 0.14 * h) * (1.0 + cut * k) * (1.0 - 0.4 * max(rLine(g.x, 0.02, f), rLine(g.y, 0.02, f)));
      float y = a.y * 3.2, on = mod(i.y, 2.0); tGlow = on * (0.62 * exp(-y * 1.9) + 1.1 * smoothstep(0.07 + f, 0.04, y)) * (0.75 + 0.25 * uEnvNight); return c * mix(vec3(1.0), vec3(1.0, 0.86, 0.66), on * exp(-y * 1.9));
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

const blank = (): THREE.DataTexture => { const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); t.needsUpdate = true; return t; };
const UNDER = { uUnder: { value: blank() }, uSheet0: { value: new THREE.Vector4() }, uSheet1: { value: new THREE.Vector4() } };
/** the floors' picture, in place (or, null, let go) */
export function layFloor(m: FloorMap | null): void {
  UNDER.uUnder.value.dispose();
  if (!m) { UNDER.uUnder.value = blank(); return; }
  const t = UNDER.uUnder.value = new THREE.DataTexture(m.px, m.w, m.h); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  for (const [k, s] of m.sheets.entries()) (k ? UNDER.uSheet1 : UNDER.uSheet0).value.set(1 / (m.step * m.w), 1 / (m.step * m.h), -s.u0 / (m.step * m.w), (s.row - s.v0 / m.step) / m.h);
}

const rooms = new Map<TerminalId, THREE.MeshLambertMaterial>();
/** let go of what the graphics chip has of it */
export function dropMaterial(): void { rooms.get(SITE.id)?.dispose(); }
/** everything solid in the terminal that stands (`userData.on.value`: how lit it is, always 1) */
export function terminalMaterial(): THREE.MeshLambertMaterial {
  const had = rooms.get(SITE.id), id = SITE.id; if (had) return had;
  const m = roomMaterial(SLOT[id]), was = m.onBeforeCompile;
  rooms.set(id, m); const MORE = more(), u = f(U), g = f(G), u1 = f(U - 0.7); (m.userData.on as { value: number }).value = 1;
  m.onBeforeCompile = (sh, r) => {
    was.call(m, sh, r); Object.assign(sh.uniforms, UNDER);
    sh.fragmentShader = sh.fragmentShader
      .replace("vec3 rPattern(int pt, vec2 p, vec2 dx, vec2 dy, vec3 c, inout float gloss) {", `${MORE}\nvec3 rBase(int pt, vec2 p, vec2 dx, vec2 dy, vec3 c, inout float gloss) {`)
      .replace("#include <opaque_fragment>", "outgoingLight += tMirror;\n#include <opaque_fragment>")
      // (darker under what stands on the floor; warm where a lamp hangs low)
      .replace("vRLit.z * vec3(0.64, 0.59, 0.515));", `vRLit.z * vec3(0.64, 0.59, 0.515));
        { bool up = vEnvWP.y > ${u1}; float th = vEnvWP.y - (up ? ${u} : ${g}); if (th < 3.4) { vec3 un = tUnder(tPlan(), up); float flat1 = step(th, 0.05); rIrr *= 1.0 - un.r * mix(0.32 * smoothstep(0.7, 0.0, th), 0.66, flat1);
          rIrr += 3.14159 * vec3(0.62, 0.41, 0.2) * un.b * mix(0.6, 1.0, flat1) * smoothstep(3.4, 0.6, th) * (vRLit.x > 0.7 ? uEnvNight : 1.0); } }`)
      .replace("totalEmissiveRadiance += diffuseColor.rgb * k * step(0.01, g) * 1.7; }", "totalEmissiveRadiance += diffuseColor.rgb * (k * step(0.01, g) * 1.7 + tGlow * 1.35); }");
  };
  m.customProgramCacheKey = () => `airportRoom9${id}`;
  return m;
}
