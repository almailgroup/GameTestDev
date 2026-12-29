import * as THREE from "three";
import { touchFirst } from "../../engine/core/device";
import { lit } from "../env/shared";

/**
 * What the roads are made of, close up: real asphalt (ambientCG "Asphalt 015", CC0: its brightness,
 * height and normal map, world-mapped twice over so no repeat shows), worn paint, paving stones and
 * sand, all in the one material the flat ground patches share (Ground, Drape and the old town's
 * streets). Each vertex says what kind of surface it is and, along a road, where on it it lies: how
 * far along, how far across, how wide the band is, and its look: how old the asphalt is, how a pavement
 * is laid. From that the shader bleaches old roads and keeps new ones dark, lays trenches, patches and
 * tar seams, stains where cars stand waiting, sand in the gutters, herringbone and running-bond blocks
 * with their borders, planted beds, and paint worn off the stones; nothing of it at a fixed step.
 * Rain still wets it (and the wheel tracks hold water), blown dust and the midday shimmer still cross it.
 */
export const Surface = { Other: 0, Asphalt: 1, Paint: 2, Paving: 3, Sand: 4, Bed: 5 } as const;
export type Surface = (typeof Surface)[keyof typeof Surface];

/** What a patch of a given colour is (by its sRGB colour: dark grey is asphalt, bright or vivid is paint …). */
export function surfaceOf(color: THREE.Color): Surface {
  const hex = color.getHex(), r = (hex >> 16) / 255, g = ((hex >> 8) & 255) / 255, b = (hex & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), sat = max > 0 ? (max - min) / max : 0;
  if (sat < 0.12 && max >= 0.25 && max <= 0.42) return Surface.Asphalt;
  // (black and yellow kerb paint, red kerbs, white lines)
  if ((sat < 0.1 && (max > 0.86 || max < 0.14)) || (sat > 0.45 && max > 0.5)) return Surface.Paint;
  if (sat < 0.2 && max >= 0.6) return Surface.Paving;
  if (r > g && g > b && sat >= 0.2 && max >= 0.5) return Surface.Sand;
  return Surface.Other;
}

/** the widest band whose place across it is kept (wider ones lay no wheel tracks), m */
export const ROAD_SPAN = 63.75;

/** a surface's kind, its look (0 … 15, 0: not said) and whether its widths are in sixteenths of a metre, in the one number its corners carry (GLSL_SURFACE) */
export const roadCode = (kind: Surface, look: number, fine: boolean): number => kind + 8 * look + (fine ? 128 : 0);

/**
 * The vertex attributes the road material reads: `aRoadS` (how far along the band, m) and `aRoad`
 * (the surface kind; how far across the band and how wide it is, in quarter metres; 0 wide: not on a
 * band). `s`, `u`: one per vertex; `kind`, `w`: one per quad of four vertices.
 */
export function roadAttributes(g: THREE.BufferGeometry, s: number[], u: number[], kind: number[], w: number[]): void {
  const n = s.length, a = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const q = i >> 2, wq = w[q]! > ROAD_SPAN ? 0 : w[q]!;
    a[i * 4] = kind[q]!;
    a[i * 4 + 1] = wq > 0 ? Math.round(Math.max(0, Math.min(wq, u[i]!)) * 4) : 0;
    a[i * 4 + 2] = Math.round(wq * 4);
  }
  g.setAttribute("aRoadS", new THREE.BufferAttribute(new Float32Array(s), 1));
  g.setAttribute("aRoad", new THREE.BufferAttribute(a, 4));
}

let tex: { pack: THREE.Texture; normal: THREE.Texture; lite: boolean } | null = null;
/** the asphalt's pictures (smaller on a phone), loaded once */
export function roadTextures(): { pack: THREE.Texture; normal: THREE.Texture; lite: boolean } {
  if (tex) return tex;
  if (typeof document === "undefined") {
    const blank = (v: number[]) => { const t = new THREE.DataTexture(new Uint8Array(v), 1, 1); t.needsUpdate = true; return t; };
    return tex = { pack: blank([114, 148, 116, 255]), normal: blank([128, 128, 255, 255]), lite: true };
  }
  const lite = touchFirst();
  const base = `${import.meta.env.BASE_URL}assets/textures/road/`, sfx = lite ? "-512" : "";
  const loader = new THREE.TextureLoader();
  // (data, not colour: R the photo's brightness, G its height, B a soft noise of our own)
  const pack = loader.load(`${base}asphalt${sfx}.jpg`), normal = loader.load(`${base}asphalt-normal${sfx}.jpg`);
  for (const t of [pack, normal]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = lite ? 4 : 8; t.colorSpace = THREE.NoColorSpace; }
  return tex = { pack, normal, lite };
}

const GLSL_PARS = /* glsl */ `
  uniform sampler2D uRoadPack, uRoadNormal;
  varying vec4 vRoad;
  varying float vRoadS;
  float roadHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  // interlocking paving: 20 by 10 cm blocks. x: how near a joint (0 none, 1 on it), y: the block's own number;
  // herringbone (each block across the end of the last), or rows, each half a block on from the last
  vec2 roadBlocks(vec2 q, vec2 fw, float herring) {
    vec2 c = floor(q), f = q - c, cell; float l, h;
    if (herring > 0.5) {
      float d = mod(c.x - c.y, 4.0);
      if (d < 1.5) { l = f.x + d; h = f.y; cell = vec2(c.x - d, c.y); }
      else { l = f.y + 3.0 - d; h = f.x; cell = vec2(c.x, c.y - 3.0 + d + 0.5); }
    } else {
      float o = c.x + mod(c.y, 2.0);
      l = f.x + mod(o, 2.0); h = f.y; cell = vec2(floor(o * 0.5) + 0.25, c.y);
    }
    float e = min(min(l, 2.0 - l), min(h, 1.0 - h)) * 0.1, w = max(fw.x, fw.y) * 0.1;
    return vec2(1.0 - smoothstep(0.0025, 0.0065 + 1.5 * w, e), roadHash(mod(cell, 512.0)));
  }`;

/**
 * What a surface looks like. `aRoad`'s first number is its kind (its lowest three bits), its look (the next
 * four, `lookOf`: how old a road's asphalt is, 1 just laid to 15 crumbling; how a pavement or a bed is laid
 * out; 0: not said) and whether the band's widths are in sixteenths of a metre, not quarters (128). Its last
 * one: how near a road is to where everybody brakes, 0 … 255.
 * (the photo's mean brightness, sRGB; asphalt and sand colours, linear)
 */
const GLSL_SURFACE = /* glsl */ `
  vec3 rdN = vec3(0.0, 1.0, 0.0);
  float rdRough = 0.9, rdPuddle = 0.0;
  {
    const vec3 SAND = vec3(0.47, 0.36, 0.22), TAR = vec3(0.03, 0.03, 0.032);
    vec2 wp = vEnvWP.xz;
    float far = length(vViewPosition);
    #ifdef ROAD_KIND
      float kind = ROAD_KIND, look = 0.0, unit = 0.25;
    #else
      float code = floor(vRoad.x + 0.5), fine = step(127.5, code);
      code -= 128.0 * fine;
      float look = floor(code / 8.0), kind = code - look * 8.0, unit = mix(0.25, 0.0625, fine);
    #endif
    float w = vRoad.z * unit, u = clamp(vRoad.y * unit, 0.0, w), s = vRoadS;
    bool band = w > 0.2;
    // (screen-space rates of change, taken here, where every pixel runs: m along and across a band, m of world)
    vec2 fwB = vec2(fwidth(s), fwidth(u));
    float fwW = max(fwidth(wp.x), fwidth(wp.y));
    // the photo, twice: once straight, once turned and shifted, blended in drifts, so it never repeats;
    // its relief only close by (far off it'd sparkle, and break up the heat shimmer). Past where they
    // fade out, the second photo and the relief aren't read at all.
    vec2 uA = wp * 0.625;
    vec3 p = texture2D(uRoadPack, uA).rgb, nt = vec3(0.0, 0.0, 1.0);
    // (soft noise at three sizes, each turned its own way: 90 m, 600 m and 7 m across)
    float macro = texture2D(uRoadPack, wp * 0.0107).b, big = texture2D(uRoadPack, wp * 0.00163 + 0.43).b;
    float mid = texture2D(uRoadPack, mat2(0.602, 0.799, -0.799, 0.602) * wp * 0.137 + 0.17).b;
    float nFade = 1.0 - smoothstep(20.0, 110.0, far);
    if (far < 110.0) {
      #ifdef ROAD_LITE
        nt = texture2D(uRoadNormal, uA).xyz * 2.0 - 1.0;
      #else
        vec2 uB = mat2(0.809, 0.588, -0.588, 0.809) * wp * 0.488 + vec2(0.31, 0.67);
        float k = smoothstep(0.3, 0.7, texture2D(uRoadPack, wp * 0.057 + 0.21).b);
        p = mix(p, texture2D(uRoadPack, uB).rgb, k * nFade);
        vec3 nA = texture2D(uRoadNormal, uA).xyz * 2.0 - 1.0, nB = texture2D(uRoadNormal, uB).xyz * 2.0 - 1.0;
        nB.xy = mat2(0.809, -0.588, 0.588, 0.809) * nB.xy;
        nt = mix(nA, nB, k);
      #endif
    }
    float grain = clamp(pow(p.r / 0.448, 2.2), 0.3, 2.6), hgt = p.g;
    float near = 1.0 - smoothstep(25.0, 90.0, far);
    float nStr = 1.0;
    vec3 col = diffuseColor.rgb;
    // a bed (a median's or an island's middle) has paving round it: which of the two is here
    float bedIn = 0.0;
    if (kind > 4.5) {
      float rim = w > 3.4 ? 0.75 : 0.3, e = min(u, w - u);
      bedIn = step(rim, e);
      if (bedIn > 0.5) {
        // (its look: a third each of grass, gravel, bare watered soil; a light concrete edging round it)
        float edging = 1.0 - smoothstep(rim + 0.1, rim + 0.1 + fwB.y + 0.01, e);
        float speck = clamp(pow(texture2D(uRoadPack, wp * 1.73 + 0.13).r / 0.448, 2.2), 0.3, 2.4);
        if (look < 5.5) {
          float dry = smoothstep(0.5, 0.8, mid * 0.65 + macro * 0.45), bare = smoothstep(0.74, 0.86, mid * 0.7 + p.b * 0.35);
          col = mix(vec3(0.062, 0.1, 0.026), vec3(0.17, 0.155, 0.062), dry) * mix(1.0, speck, 0.75) * (0.78 + 0.44 * mid);
          col = mix(col, vec3(0.27, 0.19, 0.105) * mix(1.0, grain, 0.5), bare * 0.8);
        } else if (look < 10.5) col = mix(vec3(0.36, 0.3, 0.22), vec3(0.45, 0.41, 0.34), step(7.5, look)) * mix(1.0, speck * speck, 0.6) * (0.85 + 0.3 * mid);
        else {
          float damp = smoothstep(0.52, 0.72, mid * 0.7 + macro * 0.35);
          col = mix(vec3(0.36, 0.265, 0.155), vec3(0.17, 0.12, 0.07), damp) * mix(1.0, speck, 0.45) * (0.88 + 0.24 * macro);
        }
        col = mix(col, vec3(0.42, 0.4, 0.35) * mix(1.0, grain, 0.2), edging);
        rdRough = 0.96; nStr = 0.6;
      } else kind = 3.0;
    }
    if (bedIn > 0.5) {
    } else if (kind < 0.5) {
      // medians and the like: concrete-ish grain
      col *= mix(1.0, grain, 0.4) * (0.93 + 0.14 * macro);
      rdRough = 0.88; nStr = 0.4;
    } else if (kind < 1.5) {
      // asphalt: black when it's laid, bleached by the sun to a warm grey in a few years, darker and lighter in
      // drifts; the photo's stones show the more the older it is
      float age = (look < 0.5 ? 6.0 : look) / 15.0, wear = vRoad.w * ${(1 / 255).toFixed(6)};
      col *= mix(0.86, 2.2, age) * mix(1.0, grain, 0.62 + 0.3 * age) * (0.77 + 0.24 * macro + 0.2 * mid);
      float old = smoothstep(0.45, 0.85, big) * 0.5 + age * 0.5;
      col = mix(col, vec3(dot(col, vec3(0.3333))) * vec3(1.06, 1.012, 0.94), 0.25 + 0.6 * old);
      // (fine sand settles in the hollows between the stones, a film of it wherever the wind drops it)
      float film = smoothstep(0.5, 0.82, macro * 0.6 + mid * 0.5) * (0.25 + 0.75 * age);
      col = mix(col, SAND * 0.62, (1.0 - 0.8 * hgt) * (0.02 + 0.05 * age + 0.26 * film));
      rdRough = 0.95 - 0.16 * smoothstep(0.62, 1.0, hgt) - 0.05 * (1.0 - age);
      if (band) {
        // the lanes: on a wide road, each way's between the yellow line 1.45 m off the middle and a
        // half-metre edge (as the ring roads and highways are painted); else as many as fit across
        float hw = w * 0.5, c = u - hw, side = c < 0.0 ? 0.0 : 1.0;
        float x0 = w >= 14.0 ? 1.45 : 0.0, span = w >= 14.0 ? hw - 1.95 : w;
        float lanes = max(1.0, floor(span / 3.5 + 0.5)), lw = span / lanes;
        float lu = w >= 14.0 ? (abs(c) - x0) / lw : u / lw, lane = floor(lu) + side * 16.0, f = fract(lu);
        float onLane = w >= 14.0 ? step(0.0, lu) * step(lu, lanes) : 1.0;
        // (what goes on along the road, lane by lane; and its width as a whole number: carried from corner to
        // corner it wavers in the last digit, and a hash of that is noise)
        float run = texture2D(uRoadPack, vec2(s * 0.0058, lane * 0.37 + 0.11)).b, wn = floor(w * 4.0 + 0.5) + look * 7.0;
        float aw = max(fwB.x, fwB.y), seen = 1.0 - smoothstep(45.0, 130.0, far);
        // where the wheels go it's a little darker and smoother, here and there, more so where they brake; the
        // lane's middle stained by drips, most of all where cars stand waiting
        float busy = clamp(run * 1.5 - 0.35, 0.0, 1.0);
        float tr = exp(-pow((abs(f - 0.5) - 0.24) * lw / 0.4, 2.0)) * (0.25 + 0.75 * busy) * onLane;
        float drip = exp(-pow((f - 0.5) * lw / 0.34, 2.0)) * onLane * smoothstep(0.3, 0.75, mid * 0.7 + 0.3 * run);
        col *= 1.0 - (0.08 + 0.2 * wear) * tr - (0.05 + 0.3 * wear) * drip;
        rdRough -= 0.1 * tr + 0.12 * wear * drip;
        // (in the rain the tracks, worn into shallow ruts, hold water, and the gutters more)
        rdPuddle = max(tr * smoothstep(0.42, 0.75, macro), smoothstep(0.55, 0.0, min(u, w - u)) * smoothstep(0.45, 0.65, mid));
        // what's been dug up and filled in: trenches right across (or half) for a pipe or a cable, squares, a
        // strip along one side; darker or paler than the road by its own age, with a seam of tar round it
        {
          float ck = floor(s / 41.0), h1 = roadHash(vec2(ck, wn)), h2 = roadHash(vec2(wn + 3.1, ck)), in1 = -1.0, tone = 1.0;
          if (h1 < 0.1 + 0.3 * age) {
            float at = (ck + 0.15 + 0.7 * h2) * 41.0 + (u - hw) * (fract(h2 * 7.0) - 0.5) * 0.3, half1 = 0.3 + 0.65 * fract(h1 * 29.0);
            float from = fract(h2 * 23.0) < 0.6 ? -1.0 : hw * fract(h2 * 31.0), to = fract(h2 * 23.0) < 0.3 || from > 0.0 ? w + 1.0 : hw * (0.8 + 0.5 * h2);
            in1 = min(half1 - abs(s - at), min(u - from, to - u));
            tone = fract(h1 * 53.0) < 0.62 ? 0.62 + 0.18 * h2 : 1.22;
          }
          float cs = floor(s / 14.0), h3 = roadHash(vec2(cs + 0.5, wn + 11.0)), h4 = roadHash(vec2(wn + 5.7, cs));
          if (h3 < 0.05 + 0.22 * age) {
            vec2 hb = vec2(0.45 + 1.7 * fract(h3 * 171.0), 0.35 + 0.9 * fract(h4 * 47.0));
            float in2 = min(hb.x - abs(s - (cs + 0.2 + 0.6 * h4) * 14.0), hb.y - abs(u - w * (0.12 + 0.76 * fract(h4 * 17.0))));
            if (in2 > in1) { in1 = in2; tone = fract(h4 * 91.0) < 0.7 ? 0.6 + 0.25 * fract(h3 * 77.0) : 1.18; }
          }
          float strip = roadHash(vec2(wn * 0.7, 2.0));
          if (strip > 0.55 && w > 5.0 && w < 14.0) {
            // (its ends where the trench across comes to it)
            float cl = floor(s / 164.0), hl = roadHash(vec2(cl, wn + 21.0)), o = strip > 0.78 ? u : w - u;
            float in3 = hl < 0.55 ? min(0.42 + 0.2 * strip - abs(o - 1.35 - hl), min(s - (cl + 0.1) * 164.0, (cl + 0.5 + 0.45 * hl) * 164.0 - s)) : -1.0;
            if (in3 > in1) { in1 = in3; tone = 0.78; }
          }
          if (in1 > -0.2) {
            in1 += (p.b - 0.45) * 0.05;
            float m = smoothstep(-aw, aw + 0.004, in1), rim = (1.0 - smoothstep(0.018, 0.035 + aw, abs(in1))) * min(1.0, 0.05 / (aw + 1e-4));
            col = mix(col, col * tone * vec3(1.0, 1.005, 1.02), m);
            col = mix(col, TAR, rim * 0.6 * seen);
            rdRough -= 0.06 * m + 0.1 * rim * seen;
          }
        }
        // what years of traffic leave, near enough to be seen: hairline cracks and ones sealed with tar; tyre marks
        // where somebody braked; and on streets (not the highways) a manhole's iron cover
        if (seen > 0.0 && w > 5.0) {
          #ifndef ROAD_LITE
            float wig = (texture2D(uRoadPack, vec2(s * 0.011, lane * 0.31)).b - 0.5) * 0.9 + (p.b - 0.45) * 0.05;
            float has = smoothstep(0.62 - 0.22 * age, 0.72 - 0.22 * age, texture2D(uRoadPack, vec2(s * 0.0031, lane * 0.53 + 0.27)).b) * step(floor(lu) + 1.5, lanes);
            float ck = floor(s / 19.0), hk = roadHash(vec2(ck, 5.0 + wn));
            float cross = abs(s - (ck + 0.25 + 0.5 * fract(hk * 19.0)) * 19.0 + (texture2D(uRoadPack, vec2(u * 0.013, hk)).b - 0.5) * 1.1 + (p.b - 0.45) * 0.06);
            // (sealed ones as wide as a brush, the rest a hair)
            float sealedUp = step(0.5, fract(hk * 41.0)), wide = mix(0.004, 0.02 + 0.012 * mid, sealedUp), wl = 0.016 + 0.012 * mid;
            float tar = max((1.0 - smoothstep(wl, wl + aw + 0.004, abs((f - 0.94) * lw + wig))) * has * min(1.0, 2.5 * wl / (aw + 1e-4)),
              (1.0 - smoothstep(wide, wide + aw + 0.003, cross)) * step(hk, 0.12 + 0.35 * age) * min(1.0, 2.5 * wide / (aw + 1e-4)) * mix(0.7, 1.0, sealedUp));
            tar *= seen * onLane;
            col = mix(col, TAR, tar * 0.75);
            rdRough -= 0.12 * tar; nStr *= 1.0 - 0.7 * tar;
          #endif
          float ck2 = floor(s / 37.0), h3 = roadHash(vec2(ck2, lane + 9.1 + wn)), from = (ck2 + 0.1 + 0.4 * fract(h3 * 31.0)) * 37.0, len = 5.0 + 12.0 * fract(h3 * 57.0);
          if (h3 < 0.09 + 0.6 * wear && onLane > 0.5) {
            float al = (s - from) / len, bend = 0.5 * (fract(h3 * 83.0) - 0.5) * al * al * lw;
            float skid = (1.0 - smoothstep(0.07, 0.12 + aw, abs(abs((f - 0.5) * lw - bend) - 0.76))) * smoothstep(0.0, 0.5, al) * (1.0 - smoothstep(0.97, 1.0, al));
            col *= 1.0 - (0.2 + 0.25 * fract(h3 * 13.0)) * skid * seen * (0.5 + 0.5 * hgt);
          }
          if (w < 14.0) {
            float cm = floor(s / 58.0), h4 = roadHash(vec2(cm, wn + 2.0));
            vec2 q = vec2(s - (cm + 0.3 + 0.4 * fract(h4 * 23.0)) * 58.0, (f - 0.5) * lw);
            float rr = length(q);
            if (h4 < 0.42 && rr < 0.75 && floor(lu) == floor(fract(h4 * 41.0) * lanes)) {
              float iron = 1.0 - smoothstep(0.33, 0.33 + aw + 0.004, rr), rim = 1.0 - smoothstep(0.012, 0.02 + aw, abs(rr - 0.34));
              vec2 stud = abs(fract(q * 14.0) - 0.5);
              float raised = 1.0 - smoothstep(0.2, 0.32, max(stud.x, stud.y));
              // (set in a collar of newer asphalt, or of concrete)
              float collar = (1.0 - smoothstep(0.52, 0.54 + aw, max(abs(q.x), abs(q.y)))) * seen;
              col = mix(col, fract(h4 * 97.0) < 0.35 ? vec3(0.3, 0.28, 0.25) * mix(1.0, grain, 0.3) : col * 0.72, collar);
              col = mix(col, vec3(0.085, 0.07, 0.06) * (0.8 + 0.5 * raised * (1.0 - smoothstep(0.02, 0.06, aw))) * (1.0 - 0.6 * rim), iron * seen);
              rdRough = mix(rdRough, 0.5, iron * seen); nStr *= 1.0 - iron;
            }
          }
        }
        // sand along the edges: a line of it in the gutter, grain by grain, now and then a drift. At the edge of a
        // road nobody keeps up (look 15) the asphalt itself is broken away, sand in its place
        float e = min(u, w - u), loose = step(14.5, look), bite = texture2D(uRoadPack, wp * 0.43 + 0.6).b;
        float dw = mix(0.05 + 0.5 * smoothstep(0.5, 0.95, run * 0.5 + mid * 0.6), 0.12 + 0.75 * bite * bite + 0.25 * mid, loose);
        float g = 1.0 - e / dw, dust = smoothstep(0.0, 0.22 + 0.5 * smoothstep(0.02, 0.2, aw), g * 0.75 + (0.5 - hgt) * 0.5 + (p.b - 0.5) * 0.3) * step(e, dw * 1.6);
        dust *= mix(0.8, 1.0, loose);
        col = mix(col, SAND * (0.62 + 0.3 * grain), dust);
        // (the dark damp broken lip of it)
        col *= 1.0 - 0.3 * loose * smoothstep(0.12 + aw, 0.0, abs(e - dw * 0.8)) * (1.0 - dust) * seen;
        rdRough = mix(rdRough, 0.97, dust);
        rdPuddle *= 1.0 - dust;
      } else {
        // where roads meet: crossed every way, so stained and polished in drifts, not in lanes
        float drops = smoothstep(0.55, 0.85, mid * 0.75 + 0.3 * p.b);
        col *= 1.0 - 0.14 * drops - 0.1 * smoothstep(0.4, 0.8, macro);
        rdRough -= 0.06 * drops;
        rdPuddle = 0.8 * smoothstep(0.62, 0.8, mid);
      }
    } else if (kind < 2.5) {
      // paint: the grain shows through, and close up it's worn off the tops of the stones in places, more on an old road
      float scuff = texture2D(uRoadPack, wp * 0.9 + 0.5).b, age = (look < 0.5 ? 6.0 : look) / 15.0;
      float worn = smoothstep(0.6 - 0.12 * age, 0.88, hgt * 0.45 + scuff * 0.55 + 0.35 * (mid - 0.4) * age + 0.08 * age);
      // (and its edges are ragged)
      if (band) worn = max(worn, 1.0 - smoothstep(0.0, 0.006 + 0.028 * texture2D(uRoadPack, wp * 3.1 + 0.7).b, min(u, w - u)));
      worn *= near;
      col *= mix(1.0, grain, 0.22) * (0.97 - 0.2 * age) * (0.93 + 0.1 * macro);
      col = mix(col, SAND * 0.8, 0.1 * age);
      col = mix(col, vec3(0.1, 0.096, 0.09) * grain * (0.7 + 0.6 * age), worn * 0.85);
      rdRough = mix(0.62, 0.9, worn); nStr = mix(0.35, 1.0, worn);
    } else if (kind < 3.5) {
      // paving: interlocking concrete blocks, 20 by 10 cm, laid along the band (or the world), with a border along
      // each side: how, by its look (lookOf)
      vec2 at = band ? vec2(s, u) : wp, fwq = band ? fwB : vec2(fwW);
      float herring = step(0.5, mod(look, 2.0)), e = min(u, w - u), way = mod(floor(look / 2.0), 4.0);
      // the field's colour, the border's (linear): grey on grey, buff with red, grey with red, sand with dark grey
      vec3 field = way < 0.5 ? vec3(0.42, 0.4, 0.36) : way < 1.5 ? vec3(0.5, 0.42, 0.31) : way < 2.5 ? vec3(0.4, 0.385, 0.355) : vec3(0.49, 0.43, 0.34);
      vec3 trim = way < 0.5 ? vec3(0.23, 0.225, 0.215) : way < 2.5 ? vec3(0.3, 0.135, 0.09) : vec3(0.2, 0.19, 0.18);
      if (look < 0.5) field = col * 0.8;
      if (band && w > 1.2 && look > 0.5) {
        // (a border two blocks wide; and across it, on half of them, a band of the same every six metres)
        float b = 1.0 - smoothstep(0.4, 0.4 + fwB.y + 0.002, e);
        if (look > 7.5) b = max(b, 1.0 - smoothstep(0.2, 0.2 + fwB.x + 0.002, abs(mod(s, 6.0) - 3.0)));
        field = mix(field, trim, b);
        herring *= 1.0 - step(0.5, b);
      }
      float show = 1.0 - smoothstep(0.02, 0.075, max(fwq.x, fwq.y));
      vec2 bl = show > 0.0 ? roadBlocks(at * 10.0, fwq * 10.0, herring) : vec2(0.0, 0.5);
      // (each block its own shade; stretches relaid, sunk and stained; sand in the joints, and swept into drifts)
      float panel = roadHash(floor(at / vec2(3.7, 40.0)) + 0.5);
      field *= mix(1.0, (0.84 + 0.32 * bl.y), show) * (0.9 + 0.12 * macro + 0.1 * mid) * (panel > 0.86 ? 1.12 : panel < 0.1 ? 0.88 : 1.0);
      field *= mix(1.0, grain, 0.22 * near);
      field = mix(field, SAND * 0.5, bl.x * show * 0.55);
      float swept = smoothstep(0.62, 0.85, mid * 0.7 + macro * 0.3 + (band ? 0.12 * smoothstep(0.7, 0.0, w - u) : 0.0) + (0.5 - hgt) * 0.12);
      field = mix(field, SAND * (0.75 + 0.25 * grain), swept * 0.55);
      // (oil, spat gum, whatever was spilt)
      field *= 1.0 - 0.28 * smoothstep(0.8, 0.9, texture2D(uRoadPack, wp * 0.071 + 0.4).b) * (0.4 + 0.6 * p.b);
      col = field;
      rdRough = 0.88; nStr = 0.25 * (1.0 - show);
      rdPuddle = 0.6 * smoothstep(0.66, 0.8, mid) * (1.0 - swept);
    } else {
      // sand: its own grain (the photo again, finer), drifts, stones trodden into it, and old wheel ruts along it
      #ifdef ROAD_LITE
        float sg = grain;
      #else
        float sg = clamp(pow(texture2D(uRoadPack, wp * 1.37 + 0.13).r / 0.448, 2.2), 0.4, 2.0);
      #endif
      col *= mix(1.0, sg, 0.45) * (0.84 + 0.18 * macro + 0.14 * mid);
      col = mix(col, vec3(0.3, 0.25, 0.18) * sg, 0.45 * smoothstep(0.58, 0.8, mid * 0.6 + p.b * 0.4));
      rdRough = 0.97; nStr = 0.45;
    }
    diffuseColor.rgb = col;
    nStr *= nFade;
    rdN = normalize(vec3(nt.x * nStr, max(nt.z, 0.2), nt.y * nStr));
  }`;

export interface RoadMaterialOptions {
  /** the whole mesh is one kind of surface (no `aRoad` attributes), e.g. the old town's asphalt */
  kind?: Surface;
  /** the colour of a mesh without vertex colours */
  color?: THREE.ColorRepresentation;
  /** drawn a little nearer than it is, so it shows over what lies just under it */
  offset?: [number, number];
}

/**
 * The material for flat ground patches: asphalt, paint, paving, sand, each from its vertices
 * (`roadAttributes`) or, with `kind`, all one. Wet in the rain, dusty in a dust storm (`lit`).
 */
export function roadMaterial(o: RoadMaterialOptions = {}): THREE.MeshStandardMaterial {
  const t = roadTextures(), fixed = o.kind !== undefined;
  const m = lit(new THREE.MeshStandardMaterial({ vertexColors: !fixed, color: o.color ?? 0xffffff, roughness: 0.93, metalness: 0 }), { wet: true });
  // (which meshes are streets: real/roadSkin.ts finds them by it)
  m.userData.road = o.kind ?? -1;
  if (o.offset) { m.polygonOffset = true; m.polygonOffsetFactor = o.offset[0]; m.polygonOffsetUnits = o.offset[1]; }
  // (after lit's patch: the vertex colour is in, the rain's darkening and the dust still to come)
  const before = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r);
    sh.uniforms.uRoadPack = { value: t.pack };
    sh.uniforms.uRoadNormal = { value: t.normal };
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>\nvarying vec4 vRoad;\nvarying float vRoadS;${fixed ? "" : "\nattribute vec4 aRoad;\nattribute float aRoadS;"}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${fixed ? "vRoad = vec4(0.0); vRoadS = 0.0;" : "vRoad = aRoad; vRoadS = aRoadS;"}`);
    sh.fragmentShader = (t.lite ? "#define ROAD_LITE\n" : "") + (fixed ? `#define ROAD_KIND ${o.kind}.0\n` : "") + sh.fragmentShader
      .replace("#include <common>", `#include <common>\n${GLSL_PARS}`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${GLSL_SURFACE}`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = rdRough;")
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        // puddles in the wheel tracks: flat, dark, mirror-smooth water
        float rdP = smoothstep(0.35, 0.9, rdPuddle) * smoothstep(0.4, 0.9, uEnvWet);
        rdN = normalize(mix(rdN, vec3(0.0, 1.0, 0.0), rdP));
        normal = normalize(mat3(viewMatrix) * rdN);
        roughnessFactor = mix(roughnessFactor, 0.05, rdP);
        diffuseColor.rgb *= 1.0 - 0.3 * rdP;`);
  };
  m.customProgramCacheKey = () => `${key.call(m)}|road${fixed ? o.kind : "v"}${t.lite ? "l" : ""}`;
  m.needsUpdate = true;
  return m;
}
