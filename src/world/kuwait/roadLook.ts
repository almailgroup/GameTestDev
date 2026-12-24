import * as THREE from "three";
import { touchFirst } from "../../engine/core/device";
import { lit } from "../env/shared";

/**
 * What the roads are made of, close up: real asphalt (ambientCG "Asphalt 015", CC0: its brightness,
 * height and normal map, world-mapped twice over so no repeat shows), worn paint, paving stones and
 * sand, all in the one material the flat ground patches share (Ground, Drape and the old town's
 * streets). Each vertex says what kind of surface it is and, along a road, where on it it lies: how
 * far along, how far across, and how wide the band is. From that the shader lays tyre-darkened wheel
 * tracks down the lanes, patched repairs, sand blown onto the edges, and paint worn off the stones.
 * Rain still wets it (and the wheel tracks hold water), blown dust and the midday shimmer still cross it.
 */
export const Surface = { Other: 0, Asphalt: 1, Paint: 2, Paving: 3, Sand: 4 } as const;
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
  float roadHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`;

// (the photo's mean brightness, sRGB; asphalt and sand colours, linear)
const GLSL_SURFACE = /* glsl */ `
  vec3 rdN = vec3(0.0, 1.0, 0.0);
  float rdRough = 0.9, rdPuddle = 0.0;
  {
    const vec3 SAND = vec3(0.50, 0.38, 0.21), TAR = vec3(0.052, 0.052, 0.056);
    vec2 wp = vEnvWP.xz;
    float far = length(vViewPosition);
    float kind = ROAD_KIND;
    float w = vRoad.z * 0.25, u = clamp(vRoad.y * 0.25, 0.0, w), s = vRoadS;
    bool band = w > 0.2;
    // (screen-space rates of change, taken here, where every pixel runs: m along and across a band, m of world)
    vec2 fwB = vec2(fwidth(s), fwidth(u));
    float fwW = max(fwidth(wp.x), fwidth(wp.y));
    // the photo, twice: once straight, once turned and shifted, blended in drifts, so it never repeats;
    // its relief only close by (far off it'd sparkle, and break up the heat shimmer). Past where they
    // fade out, the second photo and the relief aren't read at all.
    vec2 uA = wp * 0.625;
    vec3 p = texture2D(uRoadPack, uA).rgb, nt = vec3(0.0, 0.0, 1.0);
    float macro = texture2D(uRoadPack, wp * 0.0107).b, big = texture2D(uRoadPack, wp * 0.00163 + 0.43).b;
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
    if (kind < 0.5) {
      // medians and the like: concrete-ish grain
      col *= mix(1.0, grain, 0.4) * (0.93 + 0.14 * macro);
      rdRough = 0.88; nStr = 0.4;
    } else if (kind < 1.5) {
      // asphalt: the photo's stones, darker and lighter drifts, and wide stretches older and sun-bleached
      col *= grain * (0.88 + 0.24 * macro);
      float old = smoothstep(0.55, 0.9, big);
      col = mix(col, vec3(dot(col, vec3(0.3333))) * 1.3, old * 0.55);
      // (fine sand settles in the hollows between the stones)
      col = mix(col, SAND * 0.7, (1.0 - hgt) * (0.06 + 0.1 * macro));
      rdRough = 0.94 - 0.2 * smoothstep(0.62, 1.0, hgt);
      if (band) {
        // the lanes: on a wide road, each way's between the yellow line 1.45 m off the middle and a
        // half-metre edge (as the ring roads and highways are painted); else as many as fit across
        float hw = w * 0.5, c = u - hw, side = c < 0.0 ? 0.0 : 1.0;
        float x0 = w >= 14.0 ? 1.45 : 0.0, span = w >= 14.0 ? hw - 1.95 : w;
        float lanes = max(1.0, floor(span / 3.5 + 0.5)), lw = span / lanes;
        float lu = w >= 14.0 ? (abs(c) - x0) / lw : u / lw, lane = floor(lu) + side * 16.0, f = fract(lu);
        float onLane = w >= 14.0 ? step(0.0, lu) * step(lu, lanes) : 1.0;
        // tracks come and go along the road
        float run = texture2D(uRoadPack, vec2(s * 0.0058, lane * 0.37 + 0.11)).b;
        // the wheel tracks: two bands down each lane, darkened by tyres and polished smoother; the
        // lane's middle stained by drips
        float tr = exp(-pow((abs(f - 0.5) - 0.24) * lw / 0.42, 2.0)) * (0.45 + 0.75 * run) * onLane;
        float drip = exp(-pow((f - 0.5) * lw / 0.32, 2.0)) * run * onLane;
        // (softer from afar, where a lane is a few pixels)
        float soft = 1.0 - 0.4 * smoothstep(60.0, 300.0, far);
        col *= 1.0 - (0.22 * tr + 0.09 * drip) * soft;
        rdRough -= 0.14 * tr;
        // (in the rain the tracks, worn into shallow ruts, hold water)
        rdPuddle = tr * smoothstep(0.42, 0.75, macro);
        // repairs: a rectangle here and there of fresher, darker asphalt, a tar seam round it
        float ci = floor(s / 11.0), h1 = roadHash(vec2(ci, lane + 0.5 * lanes)), h2 = roadHash(vec2(lane * 1.7 + 3.1, ci));
        if (h1 < 0.06 && onLane > 0.5) {
          float a0 = ci * 11.0 + 0.5 + h2 * 3.5, a1 = a0 + 2.0 + 5.0 * fract(h1 * 37.0);
          float b0 = 0.06 + 0.3 * fract(h2 * 13.0), b1 = 0.62 + 0.32 * fract(h2 * 71.0);
          float inside = min(min(s - a0, a1 - s), min(f - b0, b1 - f) * lw);
          float aa = max(fwB.x, fwB.y) + 0.004;
          float m = smoothstep(-aa, aa, inside);
          col = mix(col, col * (h2 < 0.3 ? 1.22 : 0.74), m);
          col *= 1.0 - 0.45 * (1.0 - smoothstep(0.0, 0.04 + aa, abs(inside))) * (1.0 - smoothstep(60.0, 160.0, far));
          rdRough -= 0.05 * m;
        }
        // what years of traffic leave, near enough to be seen: cracks sealed with tar, wandering along
        // between the lanes and now and then across them; tyre marks where somebody braked; and on
        // streets (not the highways) a manhole's iron cover
        float seen = 1.0 - smoothstep(35.0, 90.0, far);
        if (seen > 0.0 && w > 5.0) {
          // (its width as a whole number: carried from corner to corner it wavers in the last digit, and a hash of that is noise)
          float aw = max(fwB.x, fwB.y), wn = floor(w * 4.0 + 0.5);
          #ifndef ROAD_LITE
            float wig = (texture2D(uRoadPack, vec2(s * 0.011, lane * 0.31)).b - 0.5) * 1.3 + (texture2D(uRoadPack, vec2(s * 0.043, lane * 0.31 + 0.5)).b - 0.5) * 0.3;
            float has = smoothstep(0.52, 0.6, texture2D(uRoadPack, vec2(s * 0.0031, lane * 0.53 + 0.27)).b) * step(floor(lu) + 1.5, lanes);
            float cr = abs((f - 0.94) * lw + wig), wide = 0.014 + 0.012 * macro;
            float ck = floor(s / 17.0), hk = roadHash(vec2(ck, 5.0 + wn));
            float cross = abs(s - (ck + 0.25 + 0.5 * fract(hk * 19.0)) * 17.0 + (texture2D(uRoadPack, vec2(u * 0.021, hk)).b - 0.5) * 3.0 + (texture2D(uRoadPack, vec2(u * 0.06, hk + 0.4)).b - 0.5) * 0.7);
            float tar = max((1.0 - smoothstep(wide, wide + aw + 0.006, cr)) * has, (1.0 - smoothstep(wide, wide + aw + 0.006, cross)) * step(hk, 0.3));
            // (thinner than a pixel, it's fainter instead)
            tar *= seen * min(1.0, 3.0 * wide / (aw + 1e-4)) * onLane;
            col = mix(col, TAR * 0.45, tar * 0.8);
            rdRough -= 0.12 * tar; nStr *= 1.0 - 0.7 * tar;
          #endif
          float ck2 = floor(s / 43.0), h3 = roadHash(vec2(ck2, lane + 9.1)), from = (ck2 + 0.1 + 0.4 * fract(h3 * 31.0)) * 43.0, len = 7.0 + 12.0 * fract(h3 * 57.0);
          if (h3 < 0.16 && onLane > 0.5) {
            float al = (s - from) / len, bend = 0.25 * (fract(h3 * 83.0) - 0.5) * al * al * lw;
            float skid = (1.0 - smoothstep(0.075, 0.11 + aw, abs(abs((f - 0.5) * lw - bend) - 0.78))) * smoothstep(0.0, 0.5, al) * (1.0 - smoothstep(0.97, 1.0, al));
            col *= 1.0 - 0.42 * skid * seen * (0.7 + 0.3 * hgt);
          }
          if (w < 14.0) {
            float cm = floor(s / 58.0), h4 = roadHash(vec2(cm, wn + 2.0));
            vec2 q = vec2(s - (cm + 0.3 + 0.4 * fract(h4 * 23.0)) * 58.0, (f - 0.5) * lw);
            float rr = length(q);
            if (h4 < 0.42 && rr < 0.6 && floor(lu) == floor(fract(h4 * 41.0) * lanes)) {
              float iron = 1.0 - smoothstep(0.33, 0.33 + aw + 0.004, rr), rim = 1.0 - smoothstep(0.012, 0.02 + aw, abs(rr - 0.34));
              vec2 stud = abs(fract(q * 14.0) - 0.5);
              float raised = 1.0 - smoothstep(0.2, 0.32, max(stud.x, stud.y));
              // (set in a collar of newer asphalt)
              col = mix(col, col * 0.72, (1.0 - smoothstep(0.5, 0.52 + aw, rr)) * seen);
              col = mix(col, vec3(0.075, 0.066, 0.06) * (0.8 + 0.5 * raised * (1.0 - smoothstep(0.02, 0.06, aw))) * (1.0 - 0.6 * rim), iron * seen);
              rdRough = mix(rdRough, 0.5, iron * seen); nStr *= 1.0 - iron;
            }
          }
        }
        // sand blown onto the edges, in drifts
        float e = min(u, w - u), dw = 0.25 + 1.0 * run * macro;
        float dust = (1.0 - smoothstep(0.0, dw, e)) * (0.55 + 0.45 * (1.0 - hgt));
        col = mix(col, SAND * (0.5 + 0.2 * grain), dust * 0.6);
        rdRough = mix(rdRough, 0.97, dust);
        rdPuddle *= 1.0 - dust;
      }
    } else if (kind < 2.5) {
      // paint: the grain shows through, and close up it's worn off the tops of the stones in places
      float wear = texture2D(uRoadPack, wp * 0.9 + 0.5).b;
      float worn = smoothstep(0.54, 0.84, hgt * 0.5 + wear * 0.6 + 0.35 * (macro - 0.5));
      // (and its edges are ragged)
      if (band) worn = max(worn, 1.0 - smoothstep(0.0, 0.006 + 0.028 * texture2D(uRoadPack, wp * 3.1 + 0.7).b, min(u, w - u)));
      worn *= near;
      col *= mix(1.0, grain, 0.22) * (0.9 + 0.1 * macro);
      col = mix(col, TAR * grain * (0.9 + 0.2 * macro), worn * 0.85);
      rdRough = mix(0.62, 0.9, worn); nStr = mix(0.35, 1.0, worn);
    } else if (kind < 3.5) {
      // paving: interlocking concrete blocks, 20 by 10 cm, laid along the band (or the world)
      vec2 q = (band ? vec2(s, u) : wp) / vec2(0.2, 0.1), fwq = (band ? fwB : vec2(fwW)) / vec2(0.2, 0.1);
      q.x += 0.5 * mod(floor(q.y), 2.0);
      vec2 fq = fract(q);
      float show = 1.0 - smoothstep(0.15, 0.5, max(fwq.x, fwq.y));
      float edge = min(min(fq.x, 1.0 - fq.x) * 0.2, min(fq.y, 1.0 - fq.y) * 0.1);
      float joint = 1.0 - smoothstep(0.002, 0.006 + 0.15 * max(fwq.x, fwq.y), edge);
      col *= mix(1.0, (0.94 + 0.12 * roadHash(floor(q))) * (1.0 - 0.3 * joint), show) * mix(1.0, grain, 0.25) * (0.94 + 0.12 * macro);
      rdRough = 0.86; nStr = 0.25;
    } else {
      // sand: its own grain (the photo again, finer), and drifts
      #ifdef ROAD_LITE
        float sg = grain;
      #else
        float sg = clamp(pow(texture2D(uRoadPack, wp * 1.37 + 0.13).r / 0.448, 2.2), 0.4, 2.0);
      #endif
      col *= mix(1.0, sg, 0.45) * (0.88 + 0.24 * macro);
      rdRough = 0.97; nStr = 0.3;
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
    sh.fragmentShader = (t.lite ? "#define ROAD_LITE\n" : "") + `#define ROAD_KIND ${fixed ? `${o.kind}.0` : "floor(vRoad.x + 0.5)"}\n` + sh.fragmentShader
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
