/**
 * Real-size Kuwait's buildings: their materials, made once and shared by every tile.
 *
 * - `facadeMaterial`: everything a tile's buildings are joined into. Colours by vertex times the surface's
 *   own texture (textures.ts: render, stone cladding, sheet steel…), the Kit's glow and gloss (aFx: gate
 *   lamps, signs), and the facades drawn by the shader from the wall specs (specs.ts) and where on its
 *   wall a point is (aWall, aMat): windows, balcony doors, shop fronts, curtain glass, shutters, a
 *   mosque's tall windows, each set back in the wall with its reveal, frame and mullions, and behind the
 *   glass a room that seems to be there (its walls, floor and ceiling worked out along the eye's ray:
 *   "interior mapping"), curtains, the sky's reflection. After dark some rooms are lit, the shops nearly
 *   all of them. All of it costs no triangles; near the player a building is opened for real
 *   (../interiors), its holes where these windows were.
 * - `propMaterial`: the instanced small things (water tanks, AC units, dishes, palms): the Kit's own.
 */
import * as THREE from "three";
import { lit } from "../../env/shared";
import { Kit } from "../../kit/Kit";
import { DOOR_NAMES, DOORS, NO_DOOR, SHOP_MIX, SPEC, SPEC_TEXELS, SPECS, specTexels } from "./specs";
import { Layer, LAYERS, SCALE, surfaceTexture } from "./textures";
import { SIGN_BASE, SIGN_COLS, SIGN_ROWS, signTexture } from "./signs";

let facade: THREE.MeshStandardMaterial | null = null;
let phone = false;
/** draw for a phone (a smaller set of textures): say so before the first material's made */
export function setPhone(on: boolean): void { phone = on; }

const f = (v: number): string => { const s = String(v); return /[.e]/.test(s) ? s : `${s}.0`; };
const list = (v: number[]): string => `float[](${v.map(f).join(", ")})`;

/** the layers' scales, as the shaders have them */
export const SCALE_GLSL = `const vec2 SURF[${LAYERS}] = vec2[](${SCALE.map(([a, b]) => `vec2(${f(1 / a)}, ${f(1 / b)})`).join(", ")});`;

/** what's seen in a shop's window, by what it sells: its walls' goods (a layer; −1: bare walls of a colour), the thing in its middle, its walls' colour */
const SHOWN: Record<(typeof SHOP_MIX)[number], [number, number, [number, number, number]]> = {
  baqala: [Layer.Groceries, Layer.Cans, [0.85, 0.84, 0.8]], pharmacy: [Layer.Pharmacy, Layer.Pharmacy, [0.86, 0.9, 0.88]], bakery: [Layer.Planks, Layer.Produce, [0.8, 0.68, 0.5]],
  laundry: [Layer.Clothes, -1, [0.74, 0.82, 0.88]], barber: [-1, -1, [0.62, 0.62, 0.62]], phones: [Layer.Gadgets, Layer.Gadgets, [0.86, 0.87, 0.9]],
  restaurant: [Layer.SmallTile, -1, [0.78, 0.62, 0.42]], cafe: [-1, -1, [0.3, 0.38, 0.33]], clothes: [Layer.Clothes, Layer.Clothes, [0.84, 0.8, 0.74]],
  electronics: [Layer.Gadgets, Layer.Gadgets, [0.8, 0.82, 0.86]], perfume: [Layer.Drinks, -1, [0.42, 0.3, 0.22]],
};
const mix3 = SHOP_MIX.map(k => SHOWN[k]);

const PARS = /* glsl */ `
  varying vec3 vBWN; flat varying vec3 vWin; varying vec4 vWall; flat varying vec4 vMat;
  uniform sampler2D uSpecs, uSigns; uniform highp sampler2DArray uSurf;
  ${SCALE_GLSL}
  const float DOOR_W[${DOOR_NAMES.length}] = ${list(DOOR_NAMES.map(k => DOORS[k].w))};
  const float DOOR_H[${DOOR_NAMES.length}] = ${list(DOOR_NAMES.map(k => DOORS[k].h))};
  const float DOOR_L[${DOOR_NAMES.length}] = ${list(DOOR_NAMES.map(k => DOORS[k].look))};
  const vec2 SHOWN[${SHOP_MIX.length}] = vec2[](${mix3.map(([a, b]) => `vec2(${f(a)}, ${f(b)})`).join(", ")});
  const vec3 SHOWC[${SHOP_MIX.length}] = vec3[](${mix3.map(([, , c]) => `vec3(${c.map(f).join(", ")})`).join(", ")});
  float bGlass; vec3 bGlow; int bShop;
  vec4 S0, S1, S2, S3, S4, S5;
  float bN, bW, bSh, bL, bTop, bDoor, bBal, bUp, bDz; int bDk;
  float bHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
  vec3 bSurf(vec2 uv, float layer) { return texture(uSurf, vec3(uv * SURF[int(layer)], layer)).rgb * 1.4; }
  // the opening whose bay and storey a point of the wall is in: r = its middle, half width, bottom and top;
  // kind 0 none, 1 a window, 2 a door, 3 a shop's glass, 4 a shutter (the same rules as specs.ts openingsOf)
  float bOpening(vec2 p, out vec2 id, out vec4 r) {
    float bi = floor((p.x - S0.x) / bW), fl = floor(p.y / bSh);
    id = vec2(bi, fl); r = vec4(0.0, -1.0, 0.0, 0.0);
    if (bN < 0.5 || bi < 0.0 || bi >= bN || p.y < 0.0) return 0.0;
    float hi = min(S1.y, bSh - 0.12);
    if (fl * bSh + hi > bTop + 0.02) return 0.0;
    r.x = S0.x + (bi + 0.5) * bW;
    r.y = 0.5 * min(S0.y * (mod(bi, 2.0) > 0.5 ? S0.z : 1.0), bW - S0.w);
    float at = fl * bSh;
    bool shop = S3.x > 2.5 && S3.x < 4.5;
    if (fl < 0.5 && (bUp < 0.5 || bDz > 0.5)) {
      if (shop) { bool d = bi == bDoor || S3.x < 3.5; r.zw = vec2(d ? 0.0 : S1.x, S1.y); return 3.0; }
      if (S3.x > 4.5) { r.zw = vec2(0.0, S1.y); return 4.0; }
      if (bi == bDoor) { r.y = 0.5 * min(DOOR_W[bDk], bW - 0.2); r.zw = vec2(0.0, DOOR_H[bDk]); return 2.0; }
    }
    if (r.y < 0.15 || S3.x > 4.5) return 0.0;
    bool bal = bBal > 0.5 && fl + bUp > 0.5 && (S5.y < -0.5 ? bi == bDoor : S5.y > 0.5 && bN > 1.5 && mod(bi, S5.y) == min(S5.z, bN - 1.0));
    r.zw = vec2(at + (bal ? 0.04 : S1.x), at + hi);
    return 1.0;
  }
  // how much of a pixel an opening covers
  float bCover(vec2 p, vec4 r, float grow, float arch, vec2 fw) {
    float hw = r.y + grow, x = abs(p.x - r.x), hi = r.w + grow, lo = r.z - (r.z > 0.01 ? grow : 0.0);
    float c = clamp((hw - x) / fw.x + 0.5, 0.0, 1.0) * clamp((p.y - lo) / fw.y + 0.5, 0.0, 1.0);
    if (arch > 0.5 && p.y > hi - hw) return c * clamp((hw - length(vec2(x, p.y - hi + hw))) / max(fw.x, fw.y) + 0.5, 0.0, 1.0);
    return c * clamp((hi - p.y) / fw.y + 0.5, 0.0, 1.0);
  }
  // a room behind the glass, along the eye's ray: q the point on the glass, d the ray (along, up, in)
  vec3 bRoom(vec2 q, vec3 d, vec2 xr, float y0, float h, float deep, float hs, float on, float shop) {
    vec3 a = abs(d) + 1e-4;
    float tx = (d.x > 0.0 ? xr.y - q.x : q.x - xr.x) / a.x, ty = (d.y > 0.0 ? y0 + h - q.y : q.y - y0) / a.y, tz = deep / a.z;
    float t = min(tx, min(ty, tz));
    vec3 p = vec3(q, 0.0) + d * t;
    float py = p.y - y0;
    vec3 c;
    if (t == ty) c = d.y > 0.0 ? vec3(0.8, 0.79, 0.76) : mix(vec3(0.34, 0.25, 0.18), vec3(0.6, 0.55, 0.48), step(0.45, fract(hs * 5.0)));
    else {
      vec2 w = t == tz ? vec2(p.x - xr.x, py) : vec2(p.z + 1.7, py);
      if (shop > 0.5) {
        // (what it sells along its walls)
        float l = SHOWN[bShop].x;
        c = SHOWC[bShop] * (l < 0.0 && py < 1.0 ? 0.55 : 1.0);
        if (l >= 0.0 && py < 2.2) c = texture(uSurf, vec3(w / 1.6, l)).rgb * 1.5;
      } else {
        c = mix(vec3(0.74, 0.66, 0.54), vec3(0.62, 0.64, 0.62), fract(hs * 3.0));
        // (a cupboard or a doorway, a picture)
        float g = fract(hs * 13.0) * 1.6 + 0.3;
        c = mix(c, vec3(0.2, 0.13, 0.08), step(g, w.x) * step(w.x, g + 0.95) * step(w.y, 2.1));
        c = mix(c, vec3(0.28, 0.33, 0.36), step(g + 1.3, w.x) * step(w.x, g + 2.1) * step(1.25, w.y) * step(w.y, 1.85));
      }
    }
    // (something low in the middle of the room: a sofa, a table, a gondola)
    float zf = deep * 0.5;
    if (d.z * t > zf) { vec3 s = vec3(q, 0.0) + d * (zf / a.z); float mid = abs(s.x - 0.5 * (xr.x + xr.y)); if (s.y - y0 < (shop > 0.5 ? (SHOWN[bShop].y < 0.0 ? 0.85 : 1.35) : 0.8) && mid < 0.3 * (xr.y - xr.x)) { p = s; c = shop > 0.5 ? (SHOWN[bShop].y < 0.0 ? vec3(0.34, 0.2, 0.13) : texture(uSurf, vec3(s.xy / 1.6, SHOWN[bShop].y)).rgb) : mix(vec3(0.36, 0.2, 0.16), vec3(0.28, 0.31, 0.36), step(0.5, fract(hs * 17.0))); } }
    vec3 lp = vec3(0.5 * (xr.x + xr.y), y0 + h - 0.25, deep * 0.45) - p;
    float day = (0.09 + 0.42 * exp(-p.z * 0.45)) * (1.0 - uEnvNight);
    vec3 warm = mix(vec3(1.0, 0.8, 0.55), vec3(0.86, 0.93, 1.0), step(0.78, fract(hs * 7.3)) + shop * 0.6);
    return c * (day * (uEnvSky * 0.6 + 0.35) + warm * on * (0.16 + 0.3 * shop + 1.5 / (1.0 + 0.5 * dot(lp, lp))));
  }
  // the sky, and the street and the houses under it, in a pane
  vec3 bMirror(vec3 r) {
    float up = smoothstep(0.02, 0.28, r.y + 0.05 * sin(r.x * 9.0 + r.z * 7.0));
    vec3 low = vec3(0.42, 0.37, 0.3) * (dot(uEnvSky, vec3(0.3, 0.5, 0.2)) * 0.9 + 0.012);
    return mix(low, uEnvSky * mix(1.15, 0.85, r.y), up);
  }`;

const FACADE = /* glsl */ `
  bGlass = 0.0; bGlow = vec3(0.0);
  {
    vec3 bN3 = normalize(vBWN);
    float side = 1.0 - step(0.55, abs(bN3.y)), st = floor(vWin.x + 0.5), seed = vMat.y;
    vec2 P = vec2(vWall.x, vEnvWP.y - vWin.y);
    float bDist = length(vViewPosition);
    if (st > ${f(SIGN_BASE - 0.5)}) {
      // a sign: its cell of the signs' picture
      float cell = st - ${f(SIGN_BASE)};
      vec2 q = clamp(vec2(vWall.x / vWall.y, P.y / (vWin.z - vWin.y)), 0.004, 0.996);
      diffuseColor.rgb = texture2D(uSigns, vec2((mod(cell, ${f(SIGN_COLS)}) + q.x) / ${f(SIGN_COLS)}, 1.0 - (floor(cell / ${f(SIGN_COLS)}) + 1.0 - q.y) / ${f(SIGN_ROWS)})).rgb;
    } else {
      // (a gate's leaf: its picture once over it; the ground before a house's wall: laid along the wall)
      vec2 sp = st < 0.5 && vMat.z > 1.5 ? vWall.xy : st < 0.5 && vMat.z > 0.5 ? vWall.xz / SURF[int(vMat.x)] : side > 0.5 ? P : vEnvWP.xz;
      vec3 wall = diffuseColor.rgb * bSurf(sp, vMat.x);
      // (dust and damp at the foot of the walls)
      if (st > 0.5) wall *= mix(0.86, 1.0, smoothstep(0.0, 1.1, P.y + 0.25 * sin(P.x * 1.7) * sin(P.x * 0.61)));
      if (st < 0.5 && vMat.z > 1.5 && vWin.z > 0.5 && bDist < 120.0) {
        // where cars stand: the tyres' way in and out, and what's dripped from the engines
        float b = (vWall.x - vWin.y) / vWin.z, i = floor(b), x = (b - i - 0.5) * vWin.z, y = vWall.y;
        float h = bHash(vec3(i + 3.0, seed + 1.0, 5.0)), h2 = fract(h * 57.3), h3 = fract(h * 311.7);
        float n = texture(uSurf, vec3(vWall.xy * 0.23 + h, ${f(Layer.Concrete)})).r;
        float t = smoothstep(0.24, 0.05, abs(abs(x + (h - 0.5) * 0.4) - 0.78)) * smoothstep(0.3, 1.3, y) * (0.4 + 0.6 * h3);
        float R = 0.1 + 0.3 * h * h2, oil = step(0.3, h3) * smoothstep(R, R * 0.35, length(vec2(x - (h2 - 0.5) * 0.7, (y - 1.2 - h * 0.9) * 0.8)) + (n - 0.6) * 0.5);
        wall *= (1.0 - 0.2 * t) * (1.0 - 0.55 * oil);
      }
      diffuseColor.rgb = wall;
      if (st > 0.5 && side > 0.5) {
        int k = int(st);
        S0 = texelFetch(uSpecs, ivec2(0, k), 0); S1 = texelFetch(uSpecs, ivec2(1, k), 0); S2 = texelFetch(uSpecs, ivec2(2, k), 0);
        S3 = texelFetch(uSpecs, ivec2(3, k), 0); S4 = texelFetch(uSpecs, ivec2(4, k), 0); S5 = texelFetch(uSpecs, ivec2(5, k), 0);
        bL = vWall.y; bSh = vWall.z; bN = vMat.z; bTop = vWin.z - vWin.y; bW = (bL - 2.0 * S0.x) / max(bN, 1.0);
        bDoor = mod(vMat.w, 64.0); bBal = step(63.5, mod(vMat.w, 128.0)); bDz = step(127.5, vMat.w); if (bDoor > ${f(NO_DOOR - 0.5)}) bDoor = -1.0;
        bDk = int(mod(vWall.w + 0.5, 16.0));
        bUp = floor((vWall.w + 0.5) / 16.0);
        // (specs.ts shopMixAt)
        bShop = st > ${f(SPEC.shopRow - 0.5)} && st < ${f(SPEC.shopRow + 0.5)} ? int(mod(seed + max(floor((P.x - S0.x) / bW), 0.0) * (3.0 + mod(seed, 11.0)) + 0.5, ${f(SHOP_MIX.length)})) : 0;
        vec2 fw = max(fwidth(P), vec2(1e-4));
        // the floors' lines
        float yl = mod(P.y, bSh), band = S3.w * step(0.5, floor(P.y / bSh)) * step(P.y, bTop + 0.3);
        diffuseColor.rgb *= 1.0 + band * (0.14 * step(yl, 0.16) - 0.3 * smoothstep(0.05, 0.0, abs(yl - 0.18)) * step(bDist, 90.0));
        vec2 id; vec4 r;
        float kind = bOpening(P, id, r);
        // the surround
        if (kind > 0.5 && kind < 2.5 && S2.x > 0.01) {
          float t = bCover(P, r, S2.x, S1.z, fw), e = bCover(P - vec2(0.0, -0.03), r, S2.x, S1.z, fw);
          diffuseColor.rgb = mix(diffuseColor.rgb * mix(1.0, 0.72, e * (1.0 - t)), wall * S2.y, t);
        }
        float cov = kind > 0.5 ? bCover(P, r, 0.0, kind < 1.5 ? S1.z : 0.0, fw) : 0.0;
        if (cov > 0.002) {
          float hs = bHash(vec3(id.x + 1.0, id.y + bUp + 1.0, seed + 1.0)), hs2 = fract(hs * 91.7);
          vec3 T = vec3(bN3.z, 0.0, -bN3.x), V = normalize(vEnvWP - cameraPosition);
          vec3 d = vec3(dot(V, T), V.y, max(-dot(V, bN3), 0.02));
          float near = 1.0 - smoothstep(70.0, 110.0, bDist), deep = kind > 1.5 && kind < 2.5 ? 0.26 : S1.w;
          vec2 q = P + d.xy / d.z * deep * near;
          vec3 dc = vec3(0.0), ec = vec3(0.0); float gl = 0.0;
          bool arch = kind < 1.5 && S1.z > 0.5;
          vec2 o = vec2(abs(q.x - r.x) - r.y, max(r.z - q.y, q.y - r.w));
          float rad = arch && q.y > r.w - r.y ? length(vec2(q.x - r.x, q.y - r.w + r.y)) - r.y : -1.0;
          if (o.x > 0.0 || o.y > 0.0 || rad > 0.0) {
            // the reveal: its sides, its head in shade, its sill in the light
            dc = wall * (o.x > o.y ? (q.x > r.x ? 0.62 : 0.74) : q.y < r.z ? 0.98 : 0.42);
          } else {
            float edge = min(-o.x, -o.y); if (arch && q.y > r.w - r.y) edge = min(-o.x, -rad);
            float fr = 0.055, on = step(hs, S3.y);
            bool shop = kind > 2.5 && kind < 3.5;
            if (kind > 3.5) {
              // a roll-up shutter
              float s = fract(q.y * 8.5);
              dc = mix(vec3(0.4, 0.42, 0.44), vec3(0.62, 0.64, 0.65), smoothstep(0.0, 0.5, s) * smoothstep(1.0, 0.8, s)) * (0.85 + 0.25 * fract(seed * 0.37 + id.x * 0.31));
              dc *= 1.0 - 0.5 * step(q.y - r.z, 0.09);
            } else {
              bool door = kind > 1.5 && !shop || shop && (id.x == bDoor || S3.x < 3.5) && abs(q.x - r.x) < 0.85 && q.y < 2.4;
              float look = kind > 1.5 && !shop ? DOOR_L[bDk] : 1.0;
              if (door && look != 1.0) {
                // a timber (or steel) door, in two leaves if it's wide
                float two = r.y > 0.6 ? 1.0 : 0.0, lw = two > 0.5 ? r.y : 2.0 * r.y;
                vec2 lq = vec2(two > 0.5 ? abs(q.x - r.x) / lw : (q.x - r.x + r.y) / lw, (q.y - r.z) / (r.w - r.z));
                vec3 wood = look > 1.5 ? vec3(0.32, 0.35, 0.37) : fract(seed * 0.173) < 0.4 ? vec3(0.23, 0.11, 0.05) : fract(seed * 0.173) < 0.75 ? vec3(0.34, 0.19, 0.09) : vec3(0.09, 0.07, 0.06);
                dc = wood * texture(uSurf, vec3(lq, ${f(Layer.Door)})).rgb * 1.5;
                dc *= 1.0 - 0.7 * step(edge, 0.03) - 0.6 * two * smoothstep(0.012, 0.0, abs(q.x - r.x));
                float hx = two > 0.5 ? abs(q.x - r.x) - 0.09 : q.x - r.x + r.y - 0.1;
                if (abs(hx) < 0.018 && abs(q.y - 1.05) < 0.2) { dc = vec3(0.75, 0.62, 0.34); gl = 0.5; }
              } else {
                float bars = 1.0;
                if (shop || S3.x > 0.5 && S3.x < 1.5) { float m = fract((q.x - r.x + r.y) / (2.0 * r.y) * (S2.z + 1.0)); bars = min(m, 1.0 - m) * 2.0 * r.y / (S2.z + 1.0) - 0.022; }
                else if (S2.z > 0.5) { float m = fract((q.x - r.x + r.y) / (2.0 * r.y) * (S2.z + 1.0)); bars = min(m, 1.0 - m) * 2.0 * r.y / (S2.z + 1.0) - 0.02; if (m * (S2.z + 1.0) < 0.0) bars = 1.0; }
                if (S2.w > 0.5) { float m = fract((q.y - r.z) / (r.w - r.z) * (S2.w + 1.0)); bars = min(bars, min(m, 1.0 - m) * (r.w - r.z) / (S2.w + 1.0) - 0.018); }
                if (door) { float a = abs(q.x - r.x); bars = min(min(a - 0.03, 0.85 - a - 0.045), 2.4 - q.y - 0.045); if (abs(a - 0.13) < 0.015 && abs(q.y - 1.1) < 0.28) bars = 0.0; }
                else if (shop) bars = min(min(bars, abs(q.y - 2.44) - 0.03), q.y - r.z - 0.16);
                float fA = max(fw.x, fw.y);
                float frame = 1.0 - smoothstep(-0.5, 0.5, (min(edge - fr, bars)) / fA);
                // the pane: the sky in it over the room behind it
                float ndv = d.z, F = 0.1 + 0.9 * pow(1.0 - ndv, 4.0);
                vec3 R = reflect(V, bN3), room;
                float shopish = S3.x > 2.5 ? 1.0 : 0.0, lamp = on * (shopish > 0.5 ? 1.0 : uEnvNight);
                float y0 = id.y * bSh;
                vec3 far = mix(vec3(0.035, 0.04, 0.045) * (1.0 - uEnvNight) * (0.4 + dot(uEnvSky, vec3(0.5))) , mix(vec3(0.5, 0.4, 0.27), vec3(0.4, 0.44, 0.48), step(0.78, fract(hs * 7.3))), lamp * 0.9);
                room = near > 0.01 ? mix(far, bRoom(q, d, vec2(r.x - 0.5 * bW, r.x + 0.5 * bW), y0, bSh - 0.15, S3.z, hs, lamp, shopish), near) : far;
                // the curtains, drawn to as many widths as there are homes
                float drawn = S5.x * hs2 * step(0.18, fract(hs * 23.0)), cx = abs(q.x + d.x / d.z * 0.1 - r.x) / r.y;
                if (drawn > 0.0 && cx > 1.0 - drawn && near > 0.0) {
                  vec3 cl = mix(vec3(0.78, 0.74, 0.66), mix(vec3(0.5, 0.4, 0.33), vec3(0.45, 0.5, 0.5), fract(hs * 5.0)), step(0.6, fract(hs * 31.0))) * (0.72 + 0.28 * sin((q.x - r.x) * 46.0 + hs * 40.0));
                  room = mix(room, cl * ((0.1 + 0.34 * dot(uEnvSky, vec3(0.34))) * (1.0 - uEnvNight) + lamp * vec3(0.62, 0.47, 0.3)), near);
                }
                vec3 pane = room * (1.0 - F) + bMirror(R) * F * mix(1.0, 0.6, shopish);
                float solid = frame;
                vec3 sc = S4.rgb;
                if (S4.w > 0.0 && fract(hs * 57.0) < S4.w && kind < 1.5) {
                  // a pierced screen in front of it
                  float hole = texture(uSurf, vec3((P + d.xy / d.z * 0.05) / 0.6, ${f(Layer.Screen)})).r;
                  float s = smoothstep(0.3, 0.45, hole);
                  solid = max(solid, s); sc = mix(sc, vec3(0.3, 0.19, 0.1) * (0.6 + 0.5 * hole), s);
                }
                dc = sc * solid; ec = pane * (1.0 - solid); gl = 1.0 - solid;
              }
            }
            // (in the reveal's shade)
            dc *= mix(1.0, 0.72, near * smoothstep(0.35, 0.0, r.w - q.y));
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, dc, cov);
          bGlow = ec * cov; bGlass = gl * cov;
        }
      }
    }
  }`;

/** the shared textures every building's material (the insides' too) is drawn from */
export function buildingTextures(): { specs: THREE.DataTexture; surf: THREE.DataArrayTexture; signs: THREE.Texture } {
  return { specs: specTexture(), surf: surfaceTexture(phone), signs: signTexture(phone) };
}

let specTex: THREE.DataTexture | null = null;
function specTexture(): THREE.DataTexture {
  if (specTex) return specTex;
  specTex = new THREE.DataTexture(specTexels(), SPEC_TEXELS, SPECS.length, THREE.RGBAFormat, THREE.FloatType);
  specTex.needsUpdate = true;
  return specTex;
}

/**
 * The paving laid over the streets' pavements (Geo.floor) is drawn nearer than it is, as the streets are
 * (streets/meshes.ts: by 2 pixels' worth of its slope), and a little more, or they'd show through it from any way
 * off: `floorLift` is that in the picture's own measure (parts.ts sets it for the picture being drawn).
 */
export const floorLift = { value: 0 };
export const LIFT_PIXELS = 3;
const LIFT = /* glsl */ `
if (aMat.z > 1.5 && aWin.x < 0.5) {
  float fH = abs(dot(vBWN, (modelMatrix * vec4(transformed, 1.0)).xyz - cameraPosition));
  gl_Position.z += projectionMatrix[3][2] * gl_Position.w * uFloorLift * length((viewMatrix * vec4(vBWN, 0.0)).xy) / max(fH, 0.3);
}`;

/** the buildings' material (one for every tile: made once) */
export function facadeMaterial(): THREE.MeshStandardMaterial {
  if (facade) return facade;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0, side: THREE.DoubleSide });
  const uniforms = typeof document === "undefined" ? null : buildingTextures();
  m.onBeforeCompile = sh => {
    sh.uniforms.uFloorLift = floorLift;
    if (uniforms) { sh.uniforms.uSpecs = { value: uniforms.specs }; sh.uniforms.uSurf = { value: uniforms.surf }; sh.uniforms.uSigns = { value: uniforms.signs }; }
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 aWin; attribute vec4 aWall, aMat;\nvarying vec3 vBWN; flat varying vec3 vWin; varying vec4 vWall; flat varying vec4 vMat; uniform float uFloorLift;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvWin = aWin; vWall = vec4(aWall.xyz * 0.01, aWall.w); vMat = aMat; vBWN = normalize(mat3(modelMatrix) * objectNormal);" + LIFT);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\n${PARS}`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${FACADE}`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.12, bGlass);")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += bGlow;");
  };
  m.customProgramCacheKey = () => "realBlocks6";
  facade = lit(m, { kit: true });
  return facade;
}

/** the instanced small things' material: the Kit's own (flat colours, glow and gloss by vertex) */
export function propMaterial(): THREE.MeshStandardMaterial {
  return Kit.material();
}
