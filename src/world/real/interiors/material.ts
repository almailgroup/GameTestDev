/**
 * The insides' materials: `roomMaterial` for everything solid in a room (its surface from the buildings'
 * array texture, its light worked out beforehand and carried by the corners, the sun coming in at the
 * windows with the scene's own shadows; no lamp in the world lights it through a wall), `paneMaterial` for
 * the glass (the sky in it seen from the street, nearly clear from inside) and the soft dark under the
 * furniture, `leafMaterial` for the doors that swing. Each open building has a room material of its own, so
 * its lamps can come on as somebody goes in; they share one program.
 */
import * as THREE from "three";
import { lit } from "../../env/shared";
import { buildingTextures, SCALE_GLSL } from "../blocks/material";
import { Layer } from "../blocks/textures";
import { Pat } from "./mesher";

const chunk = (): string => {
  let s = THREE.ShaderChunk.lights_fragment_begin;
  // (no point or spot lights: a street lamp would shine through the wall; the room's lamps are in its light already)
  const a = s.indexOf("#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )"), b = s.indexOf("#if ( NUM_SUN_LIGHTS > 0 ) && defined( RE_Direct )");
  if (a > 0 && b > a) s = s.slice(0, a) + s.slice(b);
  // the sky's light, less what the walls keep out: the room's own instead
  const c = s.indexOf("vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );"), d = s.indexOf("#if NUM_LIGHT_PROBE_GRIDS > 0");
  if (c > 0 && d > c) s = `${s.slice(0, c)}vec3 irradiance = rIrr;\n${s.slice(d)}`;
  return s;
};

const LIGHT = /* glsl */ `
  // the evening's lamps: on where they're seen lit from the street, or once somebody's in; a little by day
  float rOn = max(vRLit.w, uIn) * uEnvNight + 0.4 * uIn * (1.0 - uEnvNight);
  vec3 rDay = mix(vec3(1.0, 0.975, 0.93), uEnvSky / max(max(uEnvSky.r, max(uEnvSky.g, uEnvSky.b)), 0.02), 0.12) * (0.8 * (1.0 - uEnvNight) + 0.02);
  vec3 rIrr = 3.14159 * 2.008 * (vRLit.x * rDay + vRLit.y * rOn * vec3(0.74, 0.6, 0.43) + vRLit.z * vec3(0.64, 0.59, 0.515));`;

/**
 * What's laid over a surface (`Pat`, ./mesher.ts), worked out from its place in metres: no texture of its
 * own, so a home's floors, papers and cloths differ for nothing. Every line fades out before it's thinner
 * than a pixel. Phones have them too: a room's one draw, and few pixels of it have a pattern.
 */
const PATTERN = /* glsl */ `
float rH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float rLine(float d, float w, float f) { return clamp((w - abs(d)) / max(f, 1e-4) + 0.5, 0.0, 1.0) * min(1.0, 2.0 * w / max(f, 1e-4)); }
vec3 rPattern(int pt, vec2 p, vec2 dx, vec2 dy, vec3 c, inout float gloss) {
  vec2 fw = abs(dx) + abs(dy) + 1e-5; float f = max(fw.x, fw.y);
  if (pt == ${Pat.Terrazzo}) {
    float far = clamp(1.4 - f * 90.0, 0.0, 1.0), k = 0.0;
    for (int o = 0; o < 2; o++) {
      float s = o == 0 ? 34.0 : 78.0; vec2 q = p * s + float(o) * 17.0, i = floor(q); float h = rH(i);
      vec2 a = fract(q) - 0.5 - 0.25 * (vec2(h, fract(h * 57.0)) - 0.5); a = mat2(0.8, -0.6, 0.6, 0.8) * a;
      float chip = smoothstep(0.42, 0.3, max(abs(a.x), abs(a.y) * 0.7) + 0.25 * abs(a.x + a.y)) * step(0.45, fract(h * 13.0));
      c = mix(c, c * mix(vec3(0.42, 0.36, 0.32), vec3(1.25, 1.22, 1.16), fract(h * 91.0)), chip * far * 0.7);
    }
    vec2 g = (fract(p / 0.6 + 0.5) - 0.5) * 0.6;
    return c * (1.0 - 0.3 * max(rLine(g.x, 0.002, f), rLine(g.y, 0.002, f)));
  }
  if (pt == ${Pat.Checker}) {
    vec2 q = p / 0.4, s = sin(q * 3.14159), a = clamp(s / (f / 0.4 * 3.14159) , -1.0, 1.0);
    return c * mix(vec3(1.0), vec3(0.2, 0.21, 0.23), 0.5 + 0.5 * a.x * a.y);
  }
  if (pt == ${Pat.Cabochon}) {
    vec2 q = (fract(p / 0.6 + 0.5) - 0.5) * 0.6; float d = (abs(q.x) + abs(q.y)) * 0.7071 - 0.062, in1 = clamp(0.5 - d / f, 0.0, 1.0);
    return mix(c, c * vec3(0.24, 0.2, 0.18), in1);
  }
  if (pt == ${Pat.Herringbone}) {
    // blocks 9 × 36 cm, each across the end of the last
    vec2 q = p / 0.09, i = floor(q); float n = 4.0, m = mod(i.x - i.y, 2.0 * n); bool lie = m < n;
    vec2 id = lie ? vec2(i.x - m, i.y) : vec2(i.x, i.y - (2.0 * n - 1.0 - m)), l = lie ? vec2(q.x - id.x, q.y - i.y) : vec2(q.y - id.y, q.x - i.x);
    float h = rH(id + 0.5), e = min(min(l.y, 1.0 - l.y), min(l.x, n - l.x)) * 0.09;
    vec3 t = textureGrad(uSurf, vec3(vec2(l.y * 0.09 + h * 7.0, l.x * 0.09 + h * 3.0) * SURF[${Layer.Wood}], ${Layer.Wood}.0), dx * SURF[${Layer.Wood}], dy * SURF[${Layer.Wood}]).rgb * 1.4;
    gloss *= 0.8 + 0.4 * h;
    return c * t * (0.78 + 0.34 * h) * (1.0 - 0.5 * rLine(e, 0.0016, f));
  }
  if (pt == ${Pat.Slab}) {
    vec2 s = vec2(1.2, 0.6), q = p / s; q.x += 0.5 * mod(floor(q.y), 2.0); vec2 i = floor(q), g = (0.5 - abs(fract(q) - 0.5)) * s;
    float h = rH(i);
    // (long soft veins across each slab, no two alike)
    vec2 v = p * 1.7 + h * 40.0; float w = abs(sin(v.x + 1.8 * sin(v.y * 1.3 + 2.0 * sin(v.x * 0.7)) + 0.4 * sin(v.x * 5.0 + v.y * 3.0)));
    c *= (0.95 + 0.08 * h) * (1.0 - 0.13 * smoothstep(0.16, 0.0, w) * clamp(1.3 - f * 16.0, 0.0, 1.0));
    return c * (1.0 - 0.35 * max(rLine(g.x, 0.0014, f), rLine(g.y, 0.0014, f)));
  }
  if (pt == ${Pat.CarpetTile}) {
    vec2 q = p / 0.5, i = floor(q), g = (0.5 - abs(fract(q) - 0.5)) * 0.5; float h = rH(i), t = mod(i.x + i.y, 2.0);
    float rib = sin((t < 0.5 ? p.x : p.y) * 420.0) * clamp(1.0 - f * 160.0, 0.0, 1.0);
    return c * (0.9 + 0.16 * h + 0.05 * rib) * (1.0 - 0.12 * max(rLine(g.x, 0.002, f), rLine(g.y, 0.002, f))) * (h > 0.86 ? vec3(0.72, 0.86, 0.98) : vec3(1.0));
  }
  if (pt == ${Pat.Blue}) return mix(vec3(dot(c, vec3(0.34))), c.bgr, 0.72);
  if (pt == ${Pat.Green}) return mix(vec3(dot(c, vec3(0.34))), c.grb, 0.5) * 0.92;
  if (pt == ${Pat.Teal}) return mix(vec3(dot(c, vec3(0.34))), c.bgr, 0.45) * vec3(0.82, 1.12, 1.05);
  if (pt == ${Pat.Sand}) return mix(vec3(dot(c, vec3(0.42))), c, 0.3) * vec3(1.62, 1.42, 1.12);
  if (pt == ${Pat.Star}) {
    // eight-pointed stars, crosses between them
    vec2 q = p / 0.3, i = floor(q), a = abs(fract(q) - 0.5); float d = min(max(a.x, a.y), (a.x + a.y) * 0.7071), e = f / 0.3, k = clamp(1.5 - f * 12.0, 0.0, 1.0);
    float star = clamp(0.5 - (d - 0.33) / e, 0.0, 1.0), eye = clamp(0.5 - (d - 0.13) / e, 0.0, 1.0);
    vec3 t = mix(c * 1.12, c * mix(vec3(0.5, 0.58, 0.62), vec3(0.72, 0.56, 0.46), step(0.5, rH(i))), star); t = mix(t, c * 1.2, eye);
    return mix(c * 0.86, t * (1.0 - 0.3 * max(rLine(d - 0.33, 0.007, e), rLine(d - 0.13, 0.005, e))), k);
  }
  if (pt == ${Pat.Hex}) {
    const vec2 s = vec2(1.0, 1.7320508); vec2 q = p / 0.18, a = mod(q, s) - s * 0.5, b = mod(q - s * 0.5, s) - s * 0.5, g = dot(a, a) < dot(b, b) ? a : b, id = q - g; g = abs(g);
    float e = (0.5 - max(dot(g, vec2(0.5, 0.8660254)), g.x)) * 0.18, h = rH(floor(id * 2.0 + 0.5));
    return c * (0.86 + 0.26 * h) * (1.0 - 0.36 * rLine(e, 0.0022, f));
  }
  if (pt == ${Pat.Encaustic}) {
    // four quarter rings that meet, a flower where they do
    vec2 q = p / 0.2, a = abs(fract(q) - 0.5); float e = f / 0.2, r = length(a - 0.5), k = clamp(1.6 - f * 14.0, 0.0, 1.0), ring = clamp(0.5 + (0.09 - abs(r - 0.36)) / e, 0.0, 1.0), d = (a.x + a.y) * 0.7071, fl = clamp(0.5 - (length(a) - 0.1 - 0.05 * cos(atan(a.y, a.x) * 8.0)) / e, 0.0, 1.0);
    vec3 t = mix(c * 1.1, c * vec3(0.46, 0.5, 0.54), ring); t = mix(t, c * vec3(0.86, 0.5, 0.36), max(fl, clamp(0.5 - (r - 0.13) / e, 0.0, 1.0)));
    vec2 g = (0.5 - a) * 0.2; return mix(c * 0.82, t, k) * (1.0 - 0.22 * max(rLine(g.x, 0.001, f), rLine(g.y, 0.001, f)) - 0.0 * d);
  }
  if (pt == ${Pat.Brick}) {
    vec2 s = vec2(0.2, 0.075), q = p / s; q.x += 0.5 * mod(floor(q.y), 2.0); vec2 g = (0.5 - abs(fract(q) - 0.5)) * s; float h = rH(floor(q));
    return c * (0.88 + 0.2 * h) * (1.0 + 0.3 * max(rLine(g.x, 0.0022, f), rLine(g.y, 0.0022, f)));
  }
  if (pt == ${Pat.Mosaic}) {
    vec2 q = p / 0.03, g = (0.5 - abs(fract(q) - 0.5)) * 0.03; float h = rH(floor(q)), k = clamp(1.5 - f * 40.0, 0.0, 1.0);
    return c * mix(1.0, (0.72 + 0.5 * h) * (1.0 + 0.25 * max(rLine(g.x, 0.0012, f), rLine(g.y, 0.0012, f))), k);
  }
  if (pt == ${Pat.Leaf}) {
    // sprigs: a stem, leaves up either side of it, every other row between
    vec2 q = p / vec2(0.3, 0.44); q.x += 0.5 * mod(floor(q.y), 2.0); vec2 a = fract(q) - vec2(0.5, 0.0); float v = 0.0, k = clamp(1.5 - f * 12.0, 0.0, 1.0);
    a.x += 0.05 * sin(a.y * 6.2832); vec2 b = vec2(abs(a.x), fract(a.y * 4.0 + (a.x > 0.0 ? 0.5 : 0.0)) - 0.5); float y = clamp(b.x / 0.34, 0.0, 1.0);
    v = smoothstep(0.03, -0.03, abs(b.y - y * 0.35 + 0.1) - 0.3 * sin(3.1416 * y) * (1.0 - 0.55 * a.y)) * step(0.03, a.y) * step(a.y, 0.93); v = max(v, smoothstep(0.014, 0.004, b.x));
    return c * mix(1.0, 0.78, v * k);
  }
  if (pt == ${Pat.Damask}) {
    // a flower in an ogee, every other row between
    vec2 q = p / vec2(0.34, 0.52); q.x += 0.5 * mod(floor(q.y), 2.0); vec2 a = fract(q) - 0.5; a.x = abs(a.x);
    float r = length(a * vec2(1.0, 0.8)), th = atan(a.x, a.y), fl = smoothstep(0.02, -0.02, r - 0.2 - 0.07 * cos(th * 6.0)) - smoothstep(0.02, -0.02, r - 0.09 - 0.03 * cos(th * 5.0));
    float og = smoothstep(0.03, 0.0, abs(a.x - 0.34 - 0.13 * cos(a.y * 6.2832)) - 0.012), v = clamp(fl + og, 0.0, 1.0) * clamp(1.5 - f * 14.0, 0.0, 1.0);
    gloss += 0.25 * v; return c * mix(0.97, 1.2, v);
  }
  if (pt == ${Pat.Stripe}) { float t = clamp(sin(p.x / 0.24 * 6.2832) / (fw.x / 0.24 * 6.2832) , -1.0, 1.0); return c * (1.0 + 0.07 * t); }
  if (pt == ${Pat.Wainscot}) {
    // panels between a rail and the skirting: a raised edge, lit from over it
    float w = 0.62; vec2 q = vec2((fract(p.x / w) - 0.5) * w, p.y - 0.5), h = vec2(0.24, 0.27), d = abs(q) - h; float e = max(d.x, d.y);
    float up = d.y > d.x ? sign(q.y) : 0.35 * sign(q.x), b = smoothstep(0.024 + f, 0.024, abs(e));
    return c * (1.0 + b * (abs(e) < 0.008 ? -0.32 : (e > 0.0 ? 0.12 : -0.14) * up)) * (1.0 - 0.03 * step(e, 0.0));
  }
  if (pt == ${Pat.Slats}) { float u = fract(p.x / 0.055), k = clamp(1.5 - fw.x * 40.0, 0.0, 1.0); return c * mix(0.62, (u < 0.62 ? 0.78 + 0.5 * u : 0.16), k); }
  if (pt == ${Pat.Quilt}) {
    vec2 q = vec2(p.x + p.y, p.x - p.y) / 0.2, g = 0.5 - abs(fract(q) - 0.5); float e = min(g.x, g.y) * 0.2, k = clamp(1.4 - f * 25.0, 0.0, 1.0);
    return c * (1.0 - k * (0.4 * smoothstep(0.03, 0.0, e) + 0.35 * smoothstep(0.018, 0.0, length(g * 0.2))));
  }
  if (pt == ${Pat.CeilingTile}) {
    vec2 q = p / 0.6, i = floor(q), g = (0.5 - abs(fract(q) - 0.5)) * 0.6; float e = min(g.x, g.y), h = rH(i), k = clamp(1.4 - f * 60.0, 0.0, 1.0);
    float pits = step(0.86, rH(floor(p * 160.0))) * k * 0.16;
    c *= 1.0 - pits; c *= 0.98 + 0.03 * h;
    // (here and there a square grille the air comes out of)
    if (h > 0.955) { float r = max(abs(fract(q.x) - 0.5), abs(fract(q.y) - 0.5)) * 0.6; c *= r < 0.25 ? 0.55 + 0.4 * smoothstep(0.2, 0.8, abs(fract(r / 0.05) - 0.5) * 2.0) : 0.95; }
    c *= 1.0 - 0.35 * smoothstep(0.016, 0.012, e) * smoothstep(0.009, 0.013, e) * k;
    return mix(c, c * 0.8, clamp(rLine(e, 0.0035, f), 0.0, 1.0) * (1.0 - k) + 0.0);
  }
  return c;
}`;

const rooms: THREE.MeshLambertMaterial[] = [];

/** the material of the `slot`-th open building's rooms (`userData.on`: its lamps, 0 … 1) */
export function roomMaterial(slot: number): THREE.MeshLambertMaterial {
  const had = rooms[slot];
  if (had) return had;
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const on = { value: 0 }, tex = buildingTextures();
  m.userData.on = on;
  m.onBeforeCompile = sh => {
    sh.uniforms.uSurf = { value: tex.surf }; sh.uniforms.uIn = on;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 aSurf, aLit; attribute vec2 aUv;\nvarying vec2 vRUv; flat varying vec4 vRSurf; varying vec4 vRLit;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvRUv = aUv; vRSurf = aSurf; vRLit = aLit;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec2 vRUv; flat varying vec4 vRSurf; varying vec4 vRLit;\nuniform highp sampler2DArray uSurf; uniform float uIn;\n${SCALE_GLSL}\n${PATTERN}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec4 rTex = texture(uSurf, vec3(vRUv * SURF[int(vRSurf.x + 0.5)], vRSurf.x));
        diffuseColor.rgb *= rTex.rgb * 1.4;
        float rGloss = vRSurf.y / 255.0; vec2 rDx = dFdx(vRUv), rDy = dFdy(vRUv);
        if (vRSurf.w > 0.5) diffuseColor.rgb = rPattern(int(vRSurf.w + 0.5), vRUv, rDx, rDy, diffuseColor.rgb, rGloss);
        // (a pierced screen's holes)
        if (vRSurf.x > 28.5 && vRSurf.x < 29.5 && rTex.r < 0.34) discard;
        ${LIGHT}`)
      .replace("#include <lights_fragment_begin>", chunk())
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        { float g = vRSurf.z / 255.0;
          // (a full glow is a home's lamp: lit when its lamps are)
          float k = g > 0.98 ? max(rOn, 0.06) : g;
          totalEmissiveRadiance += diffuseColor.rgb * k * step(0.01, g) * 1.7; }`)
      .replace("#include <opaque_fragment>", `
        { // polish: the room's light on a glossy surface seen at a slant
          float gl = rGloss, sl = 1.0 - abs(dot(normalize(vViewPosition), normal));
          float fr = gl * (0.05 + 0.6 * sl * sl * sl * sl);
          outgoingLight += (rIrr * 0.3183) * fr * (0.55 + 0.45 * fract(sin(dot(floor(vRUv * 1.7), vec2(12.98, 78.2))) * 43758.5)); }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => "realRoom3";
  // (the scene's sky, clouds' shade and time, as every material has them)
  rooms[slot] = lit(m as unknown as THREE.MeshStandardMaterial) as unknown as THREE.MeshLambertMaterial;
  return rooms[slot]!;
}

let pane: THREE.MeshBasicMaterial | null = null;
/** the windows' glass, and (where the surface's layer is 255) the soft dark under the furniture */
export function paneMaterial(): THREE.MeshBasicMaterial {
  if (pane) return pane;
  const m = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexColors: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation, premultipliedAlpha: false });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 aSurf;\nflat varying vec4 vRSurf; varying vec3 vRN;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvRSurf = aSurf; vRN = normalize(mat3(modelMatrix) * normal);");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nflat varying vec4 vRSurf; varying vec3 vRN;")
      .replace("#include <opaque_fragment>", `
        float pA; vec3 pC;
        if (vRSurf.x > 254.0) { pA = diffuseColor.r; pC = vec3(0.0); }
        else {
          vec3 V = normalize(vEnvWP - cameraPosition), N = normalize(vRN);
          float dn = dot(V, N), c = abs(dn), F = 0.05 + 0.9 * pow(1.0 - c, 4.0);
          vec3 R = reflect(V, N);
          float up = smoothstep(0.02, 0.28, R.y + 0.05 * sin(R.x * 9.0 + R.z * 7.0));
          vec3 sky = mix(vec3(0.42, 0.37, 0.3) * (dot(uEnvSky, vec3(0.3, 0.5, 0.2)) * 0.9 + 0.012), uEnvSky * mix(1.15, 0.85, R.y), up);
          // (from the street by day the room behind is darker than the wall round it; from inside it's clear)
          float out1 = step(dn, 0.0), tint = out1 * diffuseColor.r * (1.0 - 0.75 * uEnvNight) + 0.03;
          F *= out1 > 0.5 ? 1.0 : 0.35;
          pC = sky * F; pA = F + (1.0 - F) * tint;
        }
        gl_FragColor = vec4(pC, 1.0);`)
      .replace("#include <fog_fragment>", "#include <fog_fragment>\ngl_FragColor = vec4(vRSurf.x > 254.0 ? vec3(0.0) : gl_FragColor.rgb, pA);");
  };
  m.customProgramCacheKey = () => "realPane1";
  pane = lit(m as unknown as THREE.MeshStandardMaterial) as unknown as THREE.MeshBasicMaterial;
  return pane;
}

let leaf: THREE.MeshLambertMaterial | null = null;
/** the doors that open, instanced: lit as anything out of doors is on the street's side, by the room's light inside (`iTint.a`: how much, 0 … 1; an outside door's two faces apart, at night) */
export function leafMaterial(): THREE.MeshLambertMaterial {
  if (leaf) return leaf;
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), tex = buildingTextures();
  m.onBeforeCompile = sh => {
    sh.uniforms.uSurf = { value: tex.surf };
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 aSurf; attribute vec2 aUv; attribute vec4 iTint;\nvarying vec2 vRUv; flat varying vec4 vRSurf; varying vec4 vRTint; varying float vRFace;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvRUv = aUv; vRSurf = aSurf; vRTint = iTint; vRFace = position.z;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec2 vRUv; flat varying vec4 vRSurf; varying vec4 vRTint; varying float vRFace;\nuniform highp sampler2DArray uSurf;\n${SCALE_GLSL}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        diffuseColor.rgb *= mix(vRTint.rgb, vec3(1.0), step(0.5, vRSurf.w)) * texture(uSurf, vec3(vRUv * SURF[int(vRSurf.x + 0.5)], vRSurf.x)).rgb * 1.4;`)
      // (an inside door: 0 … 1 of the room's light. An outside door: 2 + 16 a + b, sixteenths of it on the face at +z and on the one at −z, and only by night: by day the sky's is brighter)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        { float rw = vRTint.a;
          if (rw > 1.5) { float re = rw - 2.0, rhi = floor(re / 16.0 + 0.01); rw = (vRFace > 0.0 ? rhi : re - rhi * 16.0) / 15.0 * uEnvNight; }
          totalEmissiveRadiance += diffuseColor.rgb * rw * vec3(0.42, 0.39, 0.33); }`);
  };
  m.customProgramCacheKey = () => "realLeaf2";
  leaf = lit(m as unknown as THREE.MeshStandardMaterial) as unknown as THREE.MeshLambertMaterial;
  return leaf;
}
