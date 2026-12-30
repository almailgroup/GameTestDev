/**
 * Al-Bariq's pavement, paint, stains and lights, drawn (surface.ts says where they lie). The pavement lies 2 cm over the ground,
 * graded level under it: what's solid there is the ground itself. As the airport's (airfield/Airfield.ts), it's drawn a hair
 * nearer than it is, more so the further off, so it never flickers through the ground; and each kind over the next a hair more.
 */
import * as THREE from "three";
import { ENV, lit } from "../../../env/shared";
import { roadTextures } from "../../../kuwait/roadLook";
import { LIGHT_FRAG, LIGHT_VERT } from "../../airfield/Airfield";
import { BASE, RUN } from "./layout";
import { Surface, layerOf, type FieldLight, type Sheet } from "./surface";

const LIFT = 0.02;
/** taxiway, runway, its concrete, the aprons, shoulders, roads, paving, gravel; white, yellow, black, red paint; turf */
const COLOUR: Record<number, string> = { 0: "#5a5a5c", 1: "#4b4b4e", 2: "#a39c8d", 3: "#aca493", 4: "#6d6757", 5: "#56565a", 6: "#c6b597", 7: "#a8946f", 8: "#e9e7df", 9: "#dca81e", 10: "#1f2022", 11: "#ae2f28", 12: "#4d7a3a" };

const GLSL = /* glsl */ `
  float bpRough = 0.92;
  vec3 bpN = vec3(0.0, 1.0, 0.0);
  {
    vec2 q = vBp.xy, wp = q;
    float far = length(vViewPosition), kind = floor(vBp.z + 0.5);
    vec2 fw = fwidth(q);
    float px = max(fw.x, fw.y);
    vec3 t = texture2D(uBpPack, wp * 0.625).rgb;
    float macro = texture2D(uBpPack, wp * 0.0107).b, big = texture2D(uBpPack, wp * 0.0019 + 0.43).b, fine = texture2D(uBpPack, wp * 0.083 + 0.2).b;
    float grain = clamp(pow(t.r / 0.448, 2.2), 0.3, 2.4), nf = 1.0 - smoothstep(15.0, 90.0, far);
    vec3 col = diffuseColor.rgb, sand = vec3(0.50, 0.385, 0.245);
    float slab = 0.0, dusty = 0.0;
    if (kind > 7.5 && kind < 11.5) {
      // paint: the grain through it, worn through in patches, dirtied by tyres
      float gone = smoothstep(0.60, 0.80, fine * 0.65 + t.r * 0.5) * 0.55;
      col *= mix(1.0, grain, 0.3 * nf) * (0.80 + 0.2 * fine);
      col = mix(col, vec3(0.16, 0.155, 0.15), gone * (kind > 9.5 ? 0.4 : 0.7));
      bpRough = 0.72;
    } else if (kind > 11.5) {
      // turf: mown in bands, worn to the sand in the goalmouths
      col *= mix(1.0, grain, 0.6) * (0.75 + 0.45 * macro) * (0.92 + 0.16 * step(0.5, fract(q.x / 10.0)));
      col = mix(col, sand, 0.7 * smoothstep(0.55, 0.75, fine * 0.6 + macro * 0.4)); bpRough = 0.98;
    } else if (kind > 6.5) {
      // gravel, rolled in: wheel tracks in it, sand through it
      col *= mix(1.0, grain, 0.7) * (0.7 + 0.55 * macro);
      col = mix(col, sand, 0.35 + 0.4 * smoothstep(0.4, 0.7, fine)); bpRough = 1.0;
    } else if (kind > 5.5) {
      // pavers of 40 cm, each a shade of its own
      vec2 c = q / 0.4, f = abs(fract(c) - 0.5); float h = fract(sin(dot(floor(c), vec2(127.1, 311.7))) * 43758.5453), show = 1.0 - smoothstep(0.05, 0.2, px);
      col *= (0.86 + 0.24 * macro) * mix(1.0, 0.9 + 0.18 * h, show) * mix(1.0, grain, 0.15 * nf);
      col *= 1.0 - 0.38 * smoothstep(0.47, 0.49, max(f.x, f.y)) * (1.0 - smoothstep(0.01, 0.05, px));
      dusty = 0.5; bpRough = 0.85;
    } else if (kind == 2.0 || kind == 3.0) {
      // concrete: slabs of 6 m, each poured its own shade, some newer than others, their joints sealed with tar, corners chipped
      vec2 c = q / 6.0, id = floor(c), f = abs(fract(c) - 0.5) * 6.0;
      float h = fract(sin(dot(id, vec2(127.1, 311.7))) * 43758.5453), h2 = fract(h * 57.31), show = 1.0 - smoothstep(0.8, 5.0, px);
      col *= mix(1.0, (0.90 + 0.13 * h) * (h2 > 0.93 ? 1.13 : 1.0), show) * (0.80 + 0.34 * macro) * (0.92 + 0.14 * fine) * mix(1.0, grain, 0.22 * nf);
      float e = 3.0 - max(f.x, f.y), wob = 0.012 * (fine - 0.5), w = 0.028 + wob + px * 0.7;
      slab = (1.0 - smoothstep(w * 0.45, w, e)) * min(1.0, 0.05 / w);
      col *= 1.0 - 0.62 * slab;
      // (dirt gathered along the joints; now and then a slab cracked across)
      col *= 1.0 - 0.10 * (1.0 - smoothstep(0.0, 0.5, e)) * show;
      if (h2 > 0.62) { float a = h * 6.28, d = abs(dot(q - (id + 0.5) * 6.0, vec2(cos(a), sin(a))) + (fine - 0.5) * 1.3); col *= 1.0 - 0.4 * (1.0 - smoothstep(0.008, 0.03 + px, d)) * (1.0 - smoothstep(0.02, 0.12, px)); }
      col = mix(col, col * vec3(0.80, 0.76, 0.70), smoothstep(0.52, 0.74, big));
      dusty = 0.35; bpRough = 0.86;
    } else {
      // asphalt: strips laid along it, bleached by the sun, the seams between them
      float strip = fract(sin(floor(q.y / 5.0) * 91.7 + floor(q.x / 420.0) * 17.3) * 43758.5453), seam = 0.5 - abs(fract(q.y / 5.0) - 0.5);
      col *= mix(1.0, grain, 0.55 * nf) * (0.84 + 0.28 * macro) * (0.93 + 0.13 * strip * (1.0 - smoothstep(0.6, 3.0, px)));
      if (kind < 1.5) col *= 1.0 - 0.25 * (1.0 - smoothstep(0.004, 0.008 + px * 0.2, seam)) * (1.0 - smoothstep(0.03, 0.2, px));
      col = mix(col, vec3(dot(col, vec3(0.3333))) * 1.4, 0.5 * smoothstep(0.5, 0.9, big));
      dusty = kind > 3.5 && kind < 4.5 ? 1.0 : kind > 4.5 ? 0.55 : 0.3;
    }
    // the sand on it, in long low veils down the wind
    float veil = texture2D(uBpPack, vec2(q.x * 0.004, q.y * 0.035) + 0.11).b * 0.6 + fine * 0.4;
    col = mix(col, sand * (0.85 + 0.3 * macro), dusty * (0.12 + 0.6 * smoothstep(0.44, 0.72, veil)));
    if ((kind > 0.5 && kind < 2.5) || (kind > 7.5 && kind < 8.5 && abs(q.y - (${RUN.v.toFixed(1)})) < 24.0)) {
      // the rubber the wheels leave where they touch down, in two dark bands down the middle
      float along = ${RUN.u1.toFixed(1)} - abs(q.x), across = q.y - (${RUN.v.toFixed(1)});
      float d = (along - 420.0) / (along < 420.0 ? 190.0 : 420.0), m = abs(across);
      float r = exp(-d * d) * exp(-pow((m - 2.4) / 3.6, 2.0)) * (0.35 + 1.0 * texture2D(uBpPack, vec2(q.x * 0.0021, across * 0.11)).b);
      col = mix(col, vec3(0.022), clamp(r * (kind > 7.5 ? 0.6 : 0.95), 0.0, 0.88));
    }
    diffuseColor.rgb = col;
    vec3 nt = texture2D(uBpNormal, wp * 0.625).xyz * 2.0 - 1.0;
    float ns = nf * (kind == 2.0 || kind == 3.0 || kind == 6.0 ? 0.3 : kind > 7.5 && kind < 11.5 ? 0.35 : 0.75);
    nt.xy = vec2(nt.x * BP_C + nt.y * BP_S, -nt.x * BP_S + nt.y * BP_C);
    bpN = normalize(vec3(nt.x * ns, max(nt.z, 0.2), nt.y * ns));
  }`;
const NUDGE = "gl_Position.z += bpK * (projectionMatrix[3][2] * 0.003 - 6e-7 * gl_Position.w);";
const DEFS = `#define BP_C ${Math.cos(BASE.yaw).toFixed(5)}\n#define BP_S ${Math.sin(BASE.yaw).toFixed(5)}\n`;

function pavement(): THREE.MeshStandardMaterial {
  const t = roadTextures(), m = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, depthFunc: THREE.LessDepth }), { wet: true }); // (two layers at one depth, far off: the upper, which is drawn first)
  const before = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (sh, g) => {
    before.call(m, sh, g);
    sh.uniforms.uBpPack = { value: t.pack }; sh.uniforms.uBpNormal = { value: t.normal };
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 aKind;\nvarying vec3 vBp;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvBp = vec3(position.xz, aKind.x);")
      .replace("#include <project_vertex>", `#include <project_vertex>\n{ float bpK = 1.0 + aKind.y / 255.0; ${NUDGE} }`);
    sh.fragmentShader = DEFS + sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D uBpPack, uBpNormal;\nvarying vec3 vBp;")
      .replace("#include <color_fragment>", `#include <color_fragment>\n${GLSL}`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = bpRough;")
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = normalize(mat3(viewMatrix) * bpN);");
  };
  m.customProgramCacheKey = () => `${key.call(m)}|bariq`;
  return m;
}
/** the stains: oil, tyre tracks, sand, soot, tar, patches, laid over the rest */
function staining(): THREE.MeshStandardMaterial {
  const t = roadTextures(), m = lit(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0, transparent: true, depthWrite: false }), { wet: true });
  const before = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (sh, g) => {
    before.call(m, sh, g);
    sh.uniforms.uBpPack = { value: t.pack };
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 aAt;\nattribute float aStain;\nvarying vec3 vAt;\nvarying float vK;\nflat varying float vWhat;\nvarying vec2 vQ;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = aAt; vWhat = floor(aStain + 0.001); vK = fract(aStain + 0.001); vQ = position.xz;")
      .replace("#include <project_vertex>", `#include <project_vertex>\n{ float bpK = 2.3; ${NUDGE} }`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D uBpPack;\nvarying vec3 vAt;\nvarying float vK;\nflat varying float vWhat;\nvarying vec2 vQ;\nfloat bpRough = 0.95;")
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
        {
          float px = max(fwidth(vQ.x), fwidth(vQ.y)), a = 0.0; vec2 p = vAt.xy; vec3 col = vec3(0.03);
          float n1 = texture2D(uBpPack, vQ * 0.23 + vAt.z).b, n2 = texture2D(uBpPack, vQ * 0.9 + vAt.z).b, gr = texture2D(uBpPack, vQ * 0.625).r;
          if (vWhat < 0.5) { float r = length(p) + (n1 - 0.5) * 0.9; a = (1.0 - smoothstep(0.35, 0.95, r)) * (0.45 + 0.5 * (1.0 - smoothstep(0.1, 0.45, r))) * vK * (0.7 + 0.5 * n2); col = vec3(0.035, 0.03, 0.026); bpRough = 0.5; }
          else if (vWhat < 1.5) { float e = 1.0 - smoothstep(0.55, 1.0, abs(p.x)); a = e * vK * (0.25 + 0.75 * smoothstep(0.35, 0.65, texture2D(uBpPack, vec2(p.x * 0.05 + vAt.z, p.y * 0.021)).b)) * 0.75; col = vec3(0.028); }
          else if (vWhat < 2.5) { float r = length(vec2(p.x, p.y)) + (n1 - 0.5) * 1.1 + (texture2D(uBpPack, vQ * 0.05 + vAt.z).b - 0.5) * 0.9; a = (1.0 - smoothstep(0.35, 0.9, r)) * vK * (0.75 + 0.35 * gr * 2.0); a *= 1.0 - smoothstep(0.86, 1.0, max(abs(p.x), abs(p.y))); col = vec3(0.52, 0.40, 0.255) * (0.75 + 0.55 * gr); bpRough = 1.0; }
          else if (vWhat < 3.5) { float f = 1.0 - smoothstep(0.15, 0.95, abs(p.x) + 0.25 * (n1 - 0.5)); a = f * smoothstep(-1.0, -0.2, p.y) * (1.0 - smoothstep(0.55, 1.0, p.y)) * vK * (0.35 + 0.5 * texture2D(uBpPack, vec2(p.x * 0.11 + vAt.z, p.y * 0.02)).b); col = vec3(0.045, 0.04, 0.035); }
          else if (vWhat < 4.5) { a = (1.0 - smoothstep(0.55, 0.9, abs(p.x + (n2 - 0.5) * 0.9))) * vK * 0.85 * min(1.0, 0.14 / max(px, 0.001) * 0.8); col = vec3(0.022); bpRough = 0.45; }
          else { float m = max(abs(p.x), abs(p.y)); a = (1.0 - smoothstep(0.96, 0.985, m)) * vK * 0.8; col = vec3(0.075) * (0.6 + 0.9 * gr) * (1.0 - 0.6 * smoothstep(0.9, 0.95, m)); }
          diffuseColor = vec4(col, clamp(a, 0.0, 0.96));
        }`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = bpRough;");
  };
  m.customProgramCacheKey = () => `${key.call(m)}|bariq-stains`;
  return m;
}

export class Pavement {
  /** turned and set down as the base is: its own x and z are the plan's u and v */
  readonly group = new THREE.Group();
  readonly stats = { draws: 0, triangles: 0, lights: 0, ready: false };
  private lights: THREE.Points | null = null;
  private leading = 0;
  /** the lights, once they're worked out (for their bodies) */
  fieldLights: readonly FieldLight[] = [];
  private readonly u = { uScale: { value: 700 }, uNight: ENV.night, uTime: ENV.time, uFrom: { value: new THREE.Vector4() } };

  constructor() {
    this.group.name = "air base: pavement";
    this.group.position.set(BASE.x, BASE.y + LIFT, BASE.z);
    this.group.rotation.y = BASE.yaw;
    this.group.updateMatrixWorld();
    this.group.matrixAutoUpdate = false;
  }
  /** the plane he flies, seen from outside: the slope's lamps show what's seen from it (null: from the camera) */
  set seenFrom(at: { x: number; y: number; z: number } | null) { if (at) this.u.uFrom.value.set(at.x, at.y + 8, at.z, 1); else this.u.uFrom.value.w = 0; }

  /** everything made, a part a step */
  *build(): Generator<void, void, unknown> {
    const s = new Surface();
    yield* s.build();
    this.fieldLights = s.lights;
    const rgb = Object.fromEntries(Object.entries(COLOUR).map(([k, c]) => { const v = new THREE.Color(c); return [k, [v.r, v.g, v.b].map(q => Math.round(q * 255))]; })), mat = pavement();
    for (const c of s.cells.values()) {
      const g = new THREE.BufferGeometry(), sheets: Sheet[] = [c.pave, c.paint], n = sheets.reduce((q, b) => q + b.kind.length, 0);
      const pos = new Float32Array(n * 3), nor = new Int8Array(n * 3), col = new Uint8Array(n * 3), kind = new Uint8Array(n * 2);
      let o = 0; const order: [number, number, number, number][] = [];
      for (const b of sheets) {
        for (let i = 0; i < b.kind.length; i++) { const k = o + i, q = rgb[b.kind[i]!]!; pos[k * 3] = b.pos[i * 2]!; pos[k * 3 + 2] = b.pos[i * 2 + 1]!; nor[k * 3 + 1] = 127; col.set(q, k * 3); kind[k * 2] = b.kind[i]!; kind[k * 2 + 1] = Math.round(layerOf(b.kind[i]!) * 255); }
        for (let i = 0; i < b.idx.length; i += 3) order.push([layerOf(b.kind[b.idx[i]!]!), b.idx[i]! + o, b.idx[i + 1]! + o, b.idx[i + 2]! + o]);
        o += b.kind.length;
      }
      // (what lies over the rest first: what's under it isn't drawn)
      order.sort((a, b) => b[0] - a[0]);
      const idx = new (n > 65535 ? Uint32Array : Uint16Array)(order.length * 3); order.forEach((t, i) => { idx[i * 3] = t[1]; idx[i * 3 + 1] = t[2]; idx[i * 3 + 2] = t[3]; });
      g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 3, true)); g.setAttribute("color", new THREE.BufferAttribute(col, 3, true)); g.setAttribute("aKind", new THREE.BufferAttribute(kind, 2));
      g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat);
      m.name = "air base: pavement"; m.matrixAutoUpdate = false; m.receiveShadow = true; m.renderOrder = 1.5;
      this.group.add(m); m.updateMatrixWorld(true);
      this.stats.draws++; this.stats.triangles += idx.length / 3;
      yield;
    }
    const g = new THREE.BufferGeometry(), st = s.stains, n = st.kind.length, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = st.pos[i * 2]!; pos[i * 3 + 2] = st.pos[i * 2 + 1]!; }
    const nor = new Int8Array(n * 3); for (let i = 0; i < n; i++) nor[i * 3 + 1] = 127;
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 3, true)); g.setAttribute("aAt", new THREE.Float32BufferAttribute(st.at, 3)); g.setAttribute("aStain", new THREE.Float32BufferAttribute(st.kind, 1)); g.setIndex(st.idx); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, staining()); m.name = "air base: stains"; m.receiveShadow = true; m.renderOrder = 1.7; m.matrixAutoUpdate = false;
    this.group.add(m); m.updateMatrixWorld(true);
    this.stats.draws++; this.stats.triangles += st.idx.length / 3;
    yield;
    this.points(s);
    this.stats.ready = true;
  }

  private points(s: Surface): void {
    const all = s.lights.slice().sort((a, b) => Number(!!b.day) - Number(!!a.day)), n = all.length, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), aim = new Float32Array(n * 3), day = new Float32Array(n), C = Math.cos(BASE.yaw), S = Math.sin(BASE.yaw);
    all.forEach((l, i) => {
      pos.set([l.u, l.y, l.v], i * 3); col.set(l.col, i * 3); day[i] = l.day ? 1 : 0;
      // (which way they're aimed is told in the world's terms)
      if (l.aim) { const [a, b, c] = l.aim; aim.set(b > 0.5 ? [a, b, c + BASE.yaw] : [a * C + c * S, 0, -a * S + c * C], i * 3); }
    });
    this.leading = all.filter(l => l.day).length;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("aCol", new THREE.BufferAttribute(col, 3)); g.setAttribute("aAim", new THREE.BufferAttribute(aim, 3)); g.setAttribute("aDay", new THREE.BufferAttribute(day, 1));
    const m = new THREE.ShaderMaterial({ vertexShader: LIGHT_VERT, fragmentShader: LIGHT_FRAG, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]), fog: true, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, toneMapped: false });
    Object.assign(m.uniforms, this.u);
    const p = this.lights = new THREE.Points(g, m);
    p.name = "air base: lights"; p.renderOrder = 4; p.raycast = () => {}; p.matrixAutoUpdate = false;
    this.group.add(p); p.updateMatrixWorld(true);
    this.stats.lights = n;
  }

  /** each frame it's drawn */
  update(camera: THREE.PerspectiveCamera, viewHeight: number): void {
    if (!this.lights) return;
    const night = ENV.night.value > 0.02;
    this.lights.geometry.setDrawRange(0, night ? Infinity : this.leading);
    this.u.uScale.value = viewHeight / (2 * Math.tan(camera.fov * Math.PI / 360));
  }
}
