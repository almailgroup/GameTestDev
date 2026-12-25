import * as THREE from "three";
import { ENV } from "../../world/env/shared";
import { BUTTONS, CORNER, HOLE, ISLAND, LIT, PART, PHONE, PT } from "./body";

/**
 * What the phone's made of. Both materials are three.js's own, lit and shadowed by the scene as
 * everything is, with what a phone has besides: what's about it seen in its glass and metal (worked out
 * from the sky, the sun, the ground and the city's lights as they are just now, so nothing's drawn twice),
 * the lenses' depth, the seams and holes in the frame, and under the front glass the lit screen.
 */
const f = (n: number): string => { const s = n.toPrecision(7); return /[.e]/.test(s) ? s : `${s}.0`; };

const AROUND = /* glsl */ `
  uniform vec3 uSky, uAir, uSunDir, uSunCol, uSkyLight;
  uniform float uNight, uGlow;
  float pHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
  float pNoise(vec2 p) { vec2 i = floor(p), u = fract(p); u = u * u * (3.0 - 2.0 * u); return mix(mix(pHash(i), pHash(i + vec2(1, 0)), u.x), mix(pHash(i + vec2(0, 1)), pHash(i + vec2(1, 1)), u.x), u.y); }
  /** the same, very blurred and with nothing standing in it: what a curved lens shows */
  vec3 calm(vec3 d) {
    vec3 ground = (uSkyLight + uSunCol * max(uSunDir.y, 0.0)) * vec3(0.3, 0.28, 0.25) + vec3(0.03, 0.022, 0.012) * uNight;
    float s = max(dot(d, uSunDir), 0.0); s *= s; s *= s; s *= s; s *= s;
    return mix(ground, mix(uAir, uSky, clamp(d.y * 1.2, 0.0, 1.0)), smoothstep(-0.35, 0.4, d.y)) + uSunCol * (s * 0.35 + s * s * s * s * 2.0) * step(0.0, uSunDir.y);
  }
  /** what comes from the way d, blurred as a surface this rough blurs it */
  vec3 around(vec3 d, float rough) {
    float soft = 0.03 + rough * rough * 1.4, up = smoothstep(-soft, soft, d.y);
    vec3 floorCol = (uSkyLight + uSunCol * max(uSunDir.y, 0.0)) * vec3(0.34, 0.31, 0.27) + vec3(0.02, 0.016, 0.01) * uNight;
    vec3 sky = mix(uAir, uSky, clamp(sqrt(max(d.y, 0.0) + 0.02) * 1.1, 0.0, 1.0));
    // the street's houses, a broken band along the horizon, and their windows at night
    float way = atan(d.x, d.z) * 5.0, tall = 0.1 + 0.22 * pHash(vec2(floor(way), 3.0)), wall = smoothstep(tall + soft, tall - soft, d.y) * up;
    vec3 house = (uSkyLight + uSunCol * 0.35) * mix(vec3(0.42, 0.37, 0.3), vec3(0.22), pHash(vec2(floor(way), 9.0)) * (1.0 - smoothstep(0.3, 0.8, rough)));
    house += uNight * vec3(1.0, 0.72, 0.4) * 0.5 * mix(step(0.62, pHash(floor(vec2(way * 5.0, d.y * 26.0)))), 0.25, smoothstep(0.1, 0.4, rough));
    vec3 c = mix(floorCol, mix(sky, house, wall * 0.85), up);
    float s = max(dot(d, uSunDir), 0.0), tight = mix(900.0, 2.5, sqrt(rough));
    return c + uSunCol * pow(s, tight) * mix(1.6, 0.25, sqrt(rough)) * step(0.0, uSunDir.y);
  }`;

export const LIGHT = {
  uSky: ENV.skyColor, uAir: { value: new THREE.Color(0.6, 0.68, 0.75) }, uSunDir: ENV.lightDir, uSunCol: ENV.lightCol, uSkyLight: ENV.lightSky, uNight: ENV.night,
  /** how light the screen is, on the metal beside it */
  uGlow: { value: 0 },
};

/** three's own place for what a surface mirrors: ours goes there */
function mirror(s: THREE.WebGLProgramParametersWithUniforms, own: Record<string, THREE.IUniform>, pars: string, vary: string): void {
  Object.assign(s.uniforms, LIGHT, own);
  s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nattribute float part;\nvarying vec3 vAt;\nvarying vec3 vOut;\nvarying vec2 vSpot;\nflat varying float vPart;`)
    .replace("#include <begin_vertex>", `#include <begin_vertex>\nvAt = position; vOut = normal; vSpot = uv; vPart = part;`);
  s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vAt;\nvarying vec3 vOut;\nvarying vec2 vSpot;\nflat varying float vPart;\n${AROUND}\n${pars}`)
    .replace("#include <lights_fragment_maps>", `#include <lights_fragment_maps>\n${vary}
      { vec3 rd = inverseTransformDirection(reflect(-geometryViewDir, normal), viewMatrix);
        radiance += around(rd, material.roughness) * pMirror;
        iblIrradiance += around(inverseTransformDirection(normal, viewMatrix), 1.0) * PI * pLit; }`);
}

const FRAME_COL = "vec3(0.545, 0.545, 0.525)", BACK_COL = "vec3(0.036, 0.086, 0.103)";

/** The frame, the back, the island and the lenses, in one: what each is, is on its points (`part`). */
export function bodyMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: "#ffffff", metalness: 1, roughness: 0.3 });
  m.onBeforeCompile = s => {
    mirror(s, {}, /* glsl */ `
      /** a long slot's distance: its middle, half its length along each way, round-ended */
      float slot(vec2 p, vec2 h) { vec2 q = abs(p) - max(h - min(h.x, h.y), 0.0); return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - min(h.x, h.y); }
      float inkIn(float d) { float w = fwidth(d) + 1e-7; return clamp(0.5 - d / w, 0.0, 1.0); }
      float pRough, pMetal, pMirror = 1.0, pLit = 1.0; vec3 pCol, pBump = vec3(0.0), pAdd = vec3(0.0);
      void surface(vec3 view) {
        pRough = 0.3; pMetal = 1.0; pCol = ${FRAME_COL};
        int part = int(vPart + 0.5);
        vec3 p = vAt;
        if (part == ${PART.frame} || part == ${PART.button}) {
          // satin: brushed along the edge
          float along = abs(vOut.x) > abs(vOut.y) ? p.y : p.x, streak = pNoise(vec2(p.z * 70000.0, along * 110.0)) - 0.5;
          float seen = 1.0 - smoothstep(0.00002, 0.00012, fwidth(p.z));
          pRough = 0.3 + 0.06 * streak * seen; pBump = vec3(0.0, 0.0, streak * 0.022 * seen);
          pCol *= 1.0 + 0.03 * streak * seen;
          // (the hair of a gap between it and the glass)
          float gap = smoothstep(0.0, 0.08, max(-vOut.x * sign(p.x), -vOut.y * sign(p.y))) * step(vPart, 0.5); pCol *= 1.0 - 0.96 * gap; pMirror *= 1.0 - 0.96 * gap;
          if (part == ${PART.frame}) {
            // the aerials' seams: across the sides near the ends, and across the ends
            float side = step(abs(vOut.y), abs(vOut.x)), sy = abs(abs(p.y) - ${f(PHONE.h / 2 - 0.0225)}), sx = abs(abs(p.x) - ${f(PHONE.w / 2 - 0.0132)});
            float seam = inkIn(mix(sx, sy, side) - 0.00042);
            pMetal = 1.0 - seam; pCol = mix(pCol, vec3(0.27, 0.275, 0.27), seam); pRough = mix(pRough, 0.5, seam);
            // the slots the buttons stand in
            if (side > 0.5) {
              float gapAt = 1.0;
              ${BUTTONS.map(b => `if (vOut.x * ${f(b.side)} > 0.0) gapAt = min(gapAt, slot(vec2(p.z, p.y - ${f(b.y)}), vec2(0.00145, ${f(b.half + 0.00013)})));`).join("\n              ")}
              float g = inkIn(gapAt); pCol *= 1.0 - 0.94 * g; pMirror *= 1.0 - 0.95 * g;
              pCol *= 1.0 - 0.25 * (1.0 - smoothstep(0.0, 0.0003, gapAt));
            } else if (p.y < 0.0) {
              // underneath: the port, with its tongue; screws; the speaker's and the microphone's holes
              vec2 q = p.xz; float port = slot(q, vec2(0.0047, 0.00165)), lip = smoothstep(0.0004, 0.0, abs(port - 0.00012));
              vec2 deep = q + view.xz / max(view.y, 0.25) * 0.0022;
              vec3 inside = mix(vec3(0.004), vec3(0.055, 0.057, 0.06), inkIn(slot(deep, vec2(0.0034, 0.00042))));
              float hole = 1.0; vec2 h = q; h.x = abs(h.x);
              float n = clamp(floor((h.x - 0.0122) / 0.00205 + 0.5), 0.0, 4.0);
              hole = length(vec2(h.x - 0.0122 - n * 0.00205, h.y)) - 0.00062;
              float screw = length(vec2(h.x - 0.0079, h.y)) - 0.00085, five = cos(atan(h.x - 0.0079, h.y) * 5.0);
              pCol = mix(pCol, vec3(0.32), inkIn(screw)); pRough = mix(pRough, 0.42, inkIn(screw));
              float dark = max(inkIn(hole), inkIn(screw + 0.00052 - 0.00012 * five));
              dark = max(dark, inkIn(abs(screw) - 0.00005) * 0.7);
              pCol = mix(pCol * (1.0 + 0.5 * lip), inside, inkIn(port)); pCol *= 1.0 - 0.97 * dark;
              float gone = max(inkIn(port), dark); pMetal *= 1.0 - inkIn(port); pMirror *= 1.0 - gone; 
              pRough = mix(pRough, 0.7, gone);
            } else {
              float mic = length(vec2(p.x - 0.0085, p.z)) - 0.0005; pCol *= 1.0 - 0.97 * inkIn(mic); pMirror *= 1.0 - inkIn(mic);
            }
          }
        } else if (part == ${PART.back}) {
          // matt glass over a deep blue-green, a shade lighter towards the top; a hair's shadow at its rim
          pMetal = 0.0; pRough = 0.4; pMirror = 2.1; pCol = ${BACK_COL} * (1.0 + 0.35 * smoothstep(-0.07, 0.07, p.y));
          pBump = (vec3(pHash(floor(p.xy * 9000.0)), pHash(floor(p.yx * 9000.0)), 0.5) - 0.5) * 0.02 * (1.0 - smoothstep(0.00003, 0.0001, fwidth(p.x)));
          float mic = length(p.xy - vec2(${f(ISLAND.x - 0.0164)}, ${f(ISLAND.y + 0.0004)})) - 0.00042; pCol *= 1.0 - 0.95 * inkIn(mic); pMirror *= 1.0 - inkIn(mic);
        } else if (part == ${PART.island}) { pMetal = 0.0; pRough = 0.13; pCol = ${BACK_COL} * 1.15; }
        else if (part == ${PART.ring}) { pRough = 0.17; pCol = ${FRAME_COL} * 1.06; float r = pNoise(vec2(atan(vOut.y, vOut.x) * 90.0, 1.0)) - 0.5; pRough += r * 0.03; }
        else if (part == ${PART.flash}) {
          // a yellow lamp under a moulded glass
          pMetal = 0.0; pRough = 0.12; float r = length(vSpot); vec2 q = vSpot + view.xy / max(view.z, 0.3) * 0.3;
          float grid = max(smoothstep(0.75, 1.0, abs(fract(q.x * 3.5) - 0.5) * 2.0), smoothstep(0.75, 1.0, abs(fract(q.y * 3.5) - 0.5) * 2.0));
          pCol = mix(vec3(0.72, 0.68, 0.55), vec3(0.86, 0.68, 0.22), smoothstep(0.6, 0.2, length(q))); pCol *= 1.0 - 0.3 * grid;
          pCol = mix(pCol, vec3(0.5), smoothstep(0.8, 0.86, r)); pMetal = smoothstep(0.8, 0.86, r); pRough = mix(pRough, 0.25, pMetal);
        } else if (part == ${PART.sensor}) { pMetal = 0.0; pRough = 0.08; pCol = vec3(0.012, 0.01, 0.014); }
        else {
          // down into a lens: rings of the barrel, each deeper, seen past one another; then the front of the glass inside, coated
          pMetal = 0.0; pRough = 0.04; pCol = vec3(0.0);
          vec2 slant = view.xy / max(view.z, 0.28);
          vec3 c = vec3(0.012); float edge = fwidth(length(vSpot)) * 1.2 + 0.004;
          for (int i = 1; i < 7; i++) {
            float k = float(i), deep = 0.075 * k, r = 0.94 - 0.072 * k; vec2 q = vSpot + slant * deep; float l = length(q);
            float in_ = smoothstep(r + edge, r - edge, l), lip = smoothstep(0.03, 0.0, abs(l - r));
            c = mix(c, vec3(0.022 - 0.003 * k), in_); c += vec3(0.05, 0.052, 0.056) * lip * (0.4 + 0.6 * smoothstep(-1.0, 1.0, dot(q, vec2(0.5, 0.86)) / max(l, 0.01))) * (1.0 - 0.1 * k);
          }
          vec2 q = vSpot + slant * 0.42; float l = length(q), eye = smoothstep(0.46 + edge, 0.46 - edge, l);
          c = mix(c, vec3(0.002, 0.003, 0.006), eye);
          vec2 s2 = vSpot + slant * 0.7; c += vec3(0.02, 0.028, 0.06) * smoothstep(0.24, 0.05, length(s2)) * eye;
          pAdd = c * (uSkyLight * 2.2 + uSunCol * 0.6 + 0.01);
        }
      }
      /** what the curved glasses inside a lens throw back: a small bright picture of what's about it, coloured by their coatings */
      vec3 coatings(vec3 view, mat3 toWorld) {
        vec2 slant = view.xy / max(view.z, 0.28); vec3 sum = vec3(0.0);
        for (int i = 0; i < 4; i++) {
          float k = float(i), size = i == 0 ? 0.92 : i == 1 ? 0.62 : i == 2 ? 0.5 : 0.36, bend = i == 0 ? 0.55 : i == 1 ? -0.9 : i == 2 ? 0.75 : -0.6;
          vec2 q = (vSpot + slant * (0.04 + 0.2 * k)) / size; float r2 = dot(q, q); if (r2 > 1.0) continue;
          vec3 rd = toWorld * reflect(view, normalize(vec3(q * bend, -1.0)));
          // (a coating's colour turns as it's looked at more aslant, so its rim isn't its middle's)
          vec3 tint = i == 0 ? vec3(0.03, 0.034, 0.045) : i == 1 ? mix(vec3(0.05, 0.05, 0.2), vec3(0.17, 0.05, 0.16), r2) : i == 2 ? mix(vec3(0.03, 0.1, 0.12), vec3(0.03, 0.05, 0.19), r2) : vec3(0.1, 0.06, 0.05);
          sum += calm(rd) * tint * (i == 0 ? smoothstep(1.0, 0.9, r2) : smoothstep(1.0, 0.25, r2));
        }
        return sum;
      }
      uniform mat3 uTurn;`, "");
    s.uniforms.uTurn = m.userData.turn ??= { value: new THREE.Matrix3() };
    s.uniforms.uEye = m.userData.eye ??= { value: new THREE.Vector3() };
    s.fragmentShader = s.fragmentShader.replace("uniform mat3 uTurn;", "uniform mat3 uTurn;\nuniform vec3 uEye;")
      .replace("#include <color_fragment>", `#include <color_fragment>\nvec3 pView = normalize(vAt - uEye); surface(pView); diffuseColor.rgb = pCol;`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = clamp(pRough, 0.03, 1.0);")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = pMetal;")
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(uTurn * pBump, 0.0)).xyz);")
      .replace("#include <opaque_fragment>", `if (vPart > ${PART.lens - 0.5} && vPart < ${PART.lens + 0.5}) outgoingLight += pAdd + coatings(pView, uTurn);\n#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => "phone-body";
  return m;
}

/** The front: black glass with the screen under it. `screen`: its picture (null: off). */
export class FrontGlass {
  readonly uniforms = {
    uScreen: { value: null as THREE.Texture | null },
    /** how bright it is, 0 … 1 */
    uLit: { value: 0 }, uTurn: { value: new THREE.Matrix3() }, uEye: { value: new THREE.Vector3() },
  };
  readonly material: THREE.MeshStandardMaterial;
  constructor() {
    const m = (this.material = new THREE.MeshStandardMaterial({ color: "#000000", metalness: 0, roughness: 0.05 }));
    m.onBeforeCompile = s => {
      mirror(s, this.uniforms, /* glsl */ `
        uniform sampler2D uScreen; uniform float uLit; uniform mat3 uTurn; uniform vec3 uEye;
        /** how far inside the body's outline a place is (−) */
        float inside(vec2 p) {
          vec2 q = abs(p) - vec2(${f(PHONE.w / 2 - CORNER.a)}, ${f(PHONE.h / 2 - CORNER.a)});
          if (q.x <= 0.0 || q.y <= 0.0) return max(q.x, q.y) - ${f(CORNER.a)};
          float l = pow(pow(q.x, ${f(CORNER.n)}) + pow(q.y, ${f(CORNER.n)}), ${f(1 / CORNER.n)});
          vec2 g = pow(q / l, vec2(${f(CORNER.n - 1)}));
          return (l - ${f(CORNER.a)}) / length(g);
        }
        float pMirror = 1.0, pLit = 0.0;
        /** the lit screen at this place, linear, as bright as it's to be on the picture */
        vec3 screen(vec3 view) {
          // (it lies a little under the glass)
          vec2 p = vAt.xy + view.xy / max(-view.z, 0.2) * 0.00045;
          float d = inside(p) + ${f(PHONE.rim + PHONE.border)}, w = max(fwidth(d), 1e-7), on = clamp(0.5 - d / w, 0.0, 1.0);
          vec2 uv = vec2(p.x / ${f(LIT.w)} + 0.5, p.y / ${f(LIT.h)} + 0.5), dx = dFdx(uv), dy = dFdy(uv);
          // four looks for each pixel, each sharper than one alone could be
          vec3 c = texture2D(uScreen, uv + 0.125 * dx + 0.375 * dy, -1.0).rgb + texture2D(uScreen, uv - 0.375 * dx + 0.125 * dy, -1.0).rgb
            + texture2D(uScreen, uv - 0.125 * dx - 0.375 * dy, -1.0).rgb + texture2D(uScreen, uv + 0.375 * dx - 0.125 * dy, -1.0).rgb;
          c *= 0.25; c = mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
          // the front camera, in its hole
          vec2 q = p - vec2(0.0, ${f(LIT.h / 2 - HOLE.y * PT)}); float r = length(q) / ${f((HOLE.d / 2) * PT)}, rw = fwidth(r);
          on *= clamp((r - 1.0) / rw + 0.5, 0.0, 1.0);
          float face = clamp(-view.z, 0.0, 1.0);
          c *= uLit * mix(0.5, 1.0, smoothstep(0.05, 0.75, face)) * mix(vec3(0.9, 0.985, 1.05), vec3(1.0), smoothstep(0.15, 0.7, face));
          vec3 lens = vec3(0.0);
          if (r < 1.0) { vec2 s1 = q / ${f((HOLE.d / 2) * PT)} + view.xy / max(-view.z, 0.3) * 0.35; float l = length(s1);
            lens = (uSkyLight + uSunCol * 0.4) * (vec3(0.03, 0.032, 0.036) * smoothstep(0.06, 0.0, abs(l - 0.62)) + vec3(0.02, 0.03, 0.075) * smoothstep(0.42, 0.1, l)
              + vec3(0.25, 0.3, 0.4) * smoothstep(0.12, 0.02, length(s1 - vec2(-0.16, 0.18)))); }
          return c * on + lens;
        }`, "");
      s.fragmentShader = s.fragmentShader
        // fingerprints: only in what it mirrors
        .replace("#include <roughnessmap_fragment>", `vec2 fp = vAt.xy * 1000.0; float smear = smoothstep(0.5, 0.85, pNoise(fp * 0.09 + 4.0) * 0.6 + pNoise(vec2(fp.x * 0.5 - fp.y * 0.3, fp.y * 0.12)) * 0.45);
          float roughnessFactor = 0.045 + 0.11 * smear;`)
        .replace("#include <tonemapping_fragment>", `#include <tonemapping_fragment>
          float ear = max(abs(vAt.x) - 0.0052, abs(vAt.y - ${f(PHONE.h / 2 - 0.00165)}) - 0.0002); gl_FragColor.rgb *= 1.0 - 0.9 * clamp(0.5 - ear / fwidth(ear), 0.0, 1.0);
          gl_FragColor.rgb += screen(normalize(vAt - uEye));`);
    };
    m.customProgramCacheKey = () => "phone-glass";
  }
}
