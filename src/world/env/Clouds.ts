import * as THREE from "three";
import { NEARBY } from "./noise";
import { mainViewSize } from "../../engine/core/pipeline";
import { ENV } from "./shared";

/**
 * How finely the clouds are drawn: the steps along each ray, the steps towards the light, and the picture's
 * size against the screen's, with the most pixels it may have (clouds are soft: a big screen of small pixels
 * shows no more of them than this, and every one of its rays costs what the ground under several does).
 */
export interface CloudQuality { steps: number; light: number; scale: number; most: number }
export const CLOUD_QUALITY: Record<"least" | "low" | "fair" | "medium" | "high", CloudQuality> = {
  least: { steps: 12, light: 2, scale: 0.2, most: 130_000 },
  low: { steps: 16, light: 3, scale: 0.25, most: 230_000 },
  fair: { steps: 24, light: 4, scale: 0.36, most: 330_000 },
  medium: { steps: 32, light: 5, scale: 0.5, most: 600_000 },
  high: { steps: 48, light: 6, scale: 0.5, most: 1_000_000 },
};

/** the clouds' picture on a screen of w × h pixels */
export function cloudSize(w: number, h: number, q: CloudQuality): [number, number] {
  const k = Math.min(q.scale, Math.sqrt(q.most / Math.max(1, w * h)));
  return [Math.max(64, Math.round(w * k)), Math.max(36, Math.round(h * k))];
}

/** the weather map's texels each way that a ray may step over at once where its B, then its A, says there's no cloud anywhere near
 * (less than they cover: the map's read smoothed, up to eight texels wide) */
export const CLEAR = NEARBY.map(r => r - 14) as [number, number];

/** Where a cloud is, in shaders: `cloudCover(xz)` 0 … 1 from the weather map (the ground's shadows use the same). */
export const COVER_GLSL = /* glsl */ `
  float cloudCover(vec2 xz) {
    float w = texture2D(uWeatherTex, xz * uCloudMap.z + uCloudMap.xy).r;
    return smoothstep(1.0 - uCloudMap.w - 0.12, 1.0 - uCloudMap.w + 0.22, w);
  }`;

const VERT = /* glsl */ `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** the clouds along each ray of this frame's half of the picture: every other pixel, as on a draughtboard, the other ones the next frame */
const FRAG = /* glsl */ `
  precision highp sampler3D;
  uniform sampler3D uNoise;
  uniform sampler2D uWeatherTex;
  uniform vec4 uCloudMap, uSlab;
  uniform vec3 uWind, uLightDir, uLightCol, uAmbTop, uAmbBot, uHaze, uTint, uCamPos;
  uniform mat4 uProjInv, uCamWorld;
  uniform vec2 uSize;
  uniform float uFrame, uHazeDist, uFade, uOdd;
  uniform int uSteps, uLightSteps;
  uniform vec4 uSkyline;
  uniform vec3 uSkylineCol;
  const float SIGMA = 0.012, MAXD = 42000.0;
  // how smooth the weather map's read
  float lod;
  float coverOf(float w) { return smoothstep(1.0 - uCloudMap.w - 0.12, 1.0 - uCloudMap.w + 0.22, w); }

  // how thick the cloud is at a point (0: clear air) where the map's cover is cv; "rough" skips the fine fraying, for the light's steps
  float density(vec3 p, float cv, bool rough) {
    float h = (p.y - uSlab.x) / uSlab.y;
    if (h <= 0.0 || h >= 1.0 || cv < 0.004) return 0.0;
    // flat undersides; tops that billow higher the thicker the cover
    float top = mix(0.4, 1.0, cv);
    float prof = smoothstep(0.0, 0.1, h) * (1.0 - smoothstep(top * 0.5, top, h));
    vec3 q = p + uWind;
    q.xz = mat2(0.7071, -0.7071, 0.7071, 0.7071) * q.xz;
    // (thin high cloud is combed out along the wind)
    vec3 sc = mix(vec3(1.0 / 2600.0), vec3(1.0 / 6400.0, 1.0 / 900.0, 1.0 / 1300.0), uSlab.w);
    float shape = texture(uNoise, q * sc).r;
    float k = 0.82 * cv;
    float d = clamp((shape - (1.0 - k)) / k, 0.0, 1.0) * prof;
    if (!rough && d > 0.0) {
      float e = (1.0 - texture(uNoise, q * sc * 5.3).g) * 0.42;
      d = clamp((d - e) / (1.0 - e), 0.0, 1.0);
    }
    return d * uSlab.z;
  }
  float hg(float mu, float g) { return (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5); }

  void main() {
    // (the pixel of the whole picture this one is)
    vec2 px = vec2(2.0 * floor(gl_FragCoord.x) + mod(floor(gl_FragCoord.y) + uOdd, 2.0) + 0.5, gl_FragCoord.y);
    vec4 v = uProjInv * vec4(px / uSize * 2.0 - 1.0, 1.0, 1.0);
    vec3 rd = normalize((uCamWorld * vec4(v.xyz / v.w, 0.0)).xyz), ro = uCamPos;
    vec4 res = vec4(0.0);
    float t0 = (uSlab.x - ro.y) / rd.y, t1 = (uSlab.x + uSlab.y - ro.y) / rd.y;
    float tn = max(min(t0, t1), 0.0), tf = max(t0, t1);
    if (abs(rd.y) > 1e-4 && tf > 0.0 && tn < MAXD && uFade > 0.0) {
      tf = min(min(tf, MAXD), tn + uSlab.y * 12.0);
      // each ray starts a different part-step in (and differently each frame): no bands at few steps
      float n = fract(52.9829189 * fract(dot(px + uFrame * 5.588238, vec2(0.06711056, 0.00583715))));
      float dt = (tf - tn) / float(uSteps), t = tn + dt * n, T = 1.0, tsum = 0.0, wsum = 0.0;
      // (as wide as a ray's steps are apart, or as a pixel is where it meets the cloud, seen at a slant: read any
      // sharper, a scrap of cloud between two rays is hit now and then, and sparkles. In eighths, too little to see:
      // drawn without a graphics card, pixels side by side read at different levels are read one at a time)
      float px1 = 2.0 * uProjInv[1][1] / uSize.y;
      lod = floor(clamp(log2(256.0 * uCloudMap.z * max(0.8 * dt, tn * px1 / abs(rd.y))), 0.0, 6.0) * 8.0 + 0.5) / 8.0;
      // (the steps that fit in the clear sky the weather map's B and A tell of, along this ray)
      vec2 clear = max(vec2(1.0), floor(vec2(${CLEAR.map(c => (c / 256).toFixed(4)).join(", ")}) / (uCloudMap.z * dt * max(max(abs(rd.x), abs(rd.z)), 1e-3))));
      float mu = dot(rd, uLightDir);
      // the silver lining: light thrown forward through a thin edge, towards the eye
      float phase = min(mix(hg(mu, 0.62), hg(mu, -0.28), 0.35), 5.0);
      vec3 col = vec3(0.0);
      for (int i = 0; i < uSteps; i++) {
        vec3 p = ro + rd * t;
        vec4 w = textureLod(uWeatherTex, p.xz * uCloudMap.z + uCloudMap.xy, lod);
        // no cloud anywhere near: on to where there could be some, at the same places along the ray
        float over = coverOf(w.a) < 0.004 ? clear.y : coverOf(w.b) < 0.004 ? clear.x : 0.0;
        if (over > 0.0) { i += int(over) - 1; t += dt * over; continue; }
        float d = density(p, coverOf(w.r), false);
        if (d > 0.002) {
          // a short march towards the light: how much cloud shades this point
          float ld = 0.0, ls = uSlab.y * 0.07;
          vec3 lp = p;
          for (int j = 0; j < uLightSteps; j++) {
            lp += uLightDir * ls;
            if (lp.y >= uSlab.x + uSlab.y) break;
            ld += density(lp, coverOf(textureLod(uWeatherTex, lp.xz * uCloudMap.z + uCloudMap.xy, lod).r), true) * ls;
            ls *= 1.6;
          }
          float beer = exp(-ld * SIGMA);
          float h = (p.y - uSlab.x) / uSlab.y;
          vec3 lum = uLightCol * beer * mix(1.0, phase, 0.8) + mix(uAmbBot, uAmbTop, h);
          // the lit crowns of the towers below, on the cloud's underside over the skyline
          if (uSkyline.w > 0.0) { vec2 sd = (p.xz - uSkyline.xy) / uSkyline.z; lum += uSkylineCol * (uSkyline.w * exp(-dot(sd, sd)) * (1.0 - h) * (1.0 - h)); }
          float a = 1.0 - exp(-d * SIGMA * dt);
          col += T * a * lum * uTint;
          tsum += T * a * t; wsum += T * a;
          T *= 1.0 - a;
          if (T < 0.02) break;
        }
        t += dt;
      }
      float alpha = 1.0 - T;
      if (wsum > 0.0) {
        // far cloud sinks into the horizon's haze
        float hz = 1.0 - exp(-pow(tsum / wsum / uHazeDist, 2.0));
        col = mix(col, uHaze * alpha, hz);
        alpha *= 1.0 - 0.5 * hz;
      }
      res = vec4(col, alpha) * uFade;
    }
    gl_FragColor = res;
  }`;

/**
 * Where to look for a pixel's sky when there's no last frame to smooth it with (it's just come into view, or the clouds were just
 * begun): the pixels round it that were drawn this frame, and how much each counts. A pixel that was drawn itself has them where
 * dx + dy is even, the others where it's odd (pure).
 */
export function around(drawn: boolean): { dx: number; dy: number; w: number }[] {
  const out: { dx: number; dy: number; w: number }[] = [];
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (((dx + dy) & 1) === (drawn ? 0 : 1)) out.push({ dx, dy, w: Math.exp(-(dx * dx + dy * dy) * 0.22) });
  const all = out.reduce((a, t) => a + t.w, 0); for (const t of out) t.w /= all; return out;
}
const taps = (drawn: boolean): string => around(drawn).map(t => `half_(p + ivec2(${t.dx}, ${t.dy})) * ${t.w.toFixed(5)}`).join(" + ");

/** the whole picture: this frame's half of it, laid into the last frame's, looked up where each bit of sky was then (which smooths the grain out too) */
const WHOLE = /* glsl */ `
  uniform sampler2D uHalf, uHistory;
  uniform mat4 uProjInv, uCamWorld, uPrevVP;
  uniform vec3 uCamPos;
  uniform vec2 uSize;
  uniform float uBlend, uOdd;
  vec4 half_(ivec2 p) { return texelFetch(uHalf, clamp(ivec2(p.x >> 1, p.y), ivec2(0), textureSize(uHalf, 0) - 1), 0); }
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy);
    bool drawn = (p.x & 1) == ((p.y + int(uOdd)) & 1);
    vec4 v = uProjInv * vec4(gl_FragCoord.xy / uSize * 2.0 - 1.0, 1.0, 1.0);
    vec4 pc = uPrevVP * vec4(uCamPos + normalize((uCamWorld * vec4(v.xyz / v.w, 0.0)).xyz) * 30000.0, 1.0);
    vec2 was = pc.xy / pc.w * 0.5 + 0.5;
    bool seen = uBlend > 0.0 && pc.w > 0.0 && was.x > 0.0 && was.x < 1.0 && was.y > 0.0 && was.y < 1.0;
    vec4 last = texture2D(uHistory, was);
    // (out of view the last time, as at the picture's edge in a fast turn: from those round it, or the rays' grain and the
    // draughtboard would show there till a few frames had smoothed them)
    if (!seen) gl_FragColor = drawn ? ${taps(true)} : ${taps(false)};
    else gl_FragColor = drawn ? mix(half_(p), last, uBlend) : last;
  }`;

/**
 * The clouds: a slab of cloud over the world, drawn by stepping each sight line through it
 * (the further in, the more light is soaked up: exp(−thickness × density), Beer-Lambert), with a
 * short second march from each step towards the sun or moon for the cloud's own shadow and its
 * silver lining. Drawn into a picture smaller than the screen, half of its pixels each frame, blended
 * with the last frame's, and laid over the sky by the sky's shader.
 */
export class Clouds {
  readonly uniforms = {
    uNoise: { value: null as THREE.Data3DTexture | null },
    uWeatherTex: ENV.weatherTex,
    uHistory: { value: null as THREE.Texture | null },
    uHalf: { value: null as THREE.Texture | null },
    /** the picture's size, and which half of it is drawn this frame */
    uSize: { value: new THREE.Vector2(1, 1) },
    uOdd: { value: 0 },
    uCloudMap: ENV.cloudMap,
    /** the slab: its base's height, its thickness, how dense, and how wispy (0 heaped … 1 combed thin) */
    uSlab: { value: new THREE.Vector4(900, 800, 1, 0) },
    uWind: { value: new THREE.Vector3() },
    uLightDir: { value: new THREE.Vector3(0, 1, 0) },
    uLightCol: { value: new THREE.Color(1, 1, 1) },
    uAmbTop: { value: new THREE.Color(0.5, 0.6, 0.8) },
    uAmbBot: { value: new THREE.Color(0.3, 0.33, 0.4) },
    uHaze: { value: new THREE.Color(0.8, 0.85, 0.9) },
    uTint: { value: new THREE.Color(1, 1, 1) },
    uCamPos: { value: new THREE.Vector3() },
    uProjInv: { value: new THREE.Matrix4() },
    uCamWorld: { value: new THREE.Matrix4() },
    uPrevVP: { value: new THREE.Matrix4() },
    uFrame: { value: 0 },
    uHazeDist: { value: 16000 },
    uBlend: { value: 0 },
    uFade: { value: 1 },
    uSteps: { value: 32 },
    uLightSteps: { value: 5 },
    /** the towers' crown lights, from below: where (x, z), how far (z), how bright (w); and their colour */
    uSkyline: ENV.skylineGlow,
    uSkylineCol: { value: new THREE.Color(0.2, 0.19, 0.2) },
  };
  /** the whole pictures, this frame's and the last's, and the half that's drawn */
  private targets: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget, THREE.WebGLRenderTarget] | null = null;
  private flip = 0;
  private readonly scene = new THREE.Scene();
  private readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly material: THREE.ShaderMaterial;
  private readonly whole: THREE.ShaderMaterial;
  private readonly tri: THREE.Mesh;
  private readonly size = new THREE.Vector2();
  private readonly vp = new THREE.Matrix4();
  private fresh = true;

  constructor(noise: THREE.Data3DTexture, quality: CloudQuality) {
    this.quality = quality;
    this.uniforms.uNoise.value = noise;
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false,
    });
    this.whole = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT, fragmentShader: WHOLE, depthTest: false, depthWrite: false });
    this.tri = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.tri.frustumCulled = false;
    this.scene.add(this.tri);
  }

  /** how finely they're drawn (may change as the game runs: nothing's compiled again) */
  quality: CloudQuality;
  /** how finely the player's own choice in the sky's panel has them drawn, over that */
  picked: CloudQuality | null = null;

  /** the picture of the clouds as the camera sees them (colour already multiplied by its alpha) */
  get texture(): THREE.Texture | null { return this.targets ? this.targets[this.flip]!.texture : null; }

  /** Draw the clouds as `camera` sees them. */
  render(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, dt = 1 / 60): void {
    const q = this.picked ?? this.quality;
    mainViewSize(renderer, this.size);
    const [w, h] = cloudSize(this.size.x, this.size.y, q);
    if (!this.targets || this.targets[0].width !== w || this.targets[0].height !== h) {
      this.targets?.forEach(t => t.dispose());
      const make = (w: number) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
      this.targets = [make(w), make(w), make(Math.ceil(w / 2))];
      this.fresh = true;
    }
    const u = this.uniforms;
    u.uSteps.value = q.steps;
    u.uLightSteps.value = q.light;
    const to = 1 - this.flip;
    u.uHistory.value = this.targets[this.flip]!.texture;
    // (the slower the frames, the less the last one is worth; and each pixel's drawn anew only every other frame)
    u.uBlend.value = this.fresh ? 0 : Math.pow(0.86, 1.5 * Math.min(8, dt * 60));
    u.uSize.value.set(w, h);
    u.uOdd.value = 1 - u.uOdd.value;
    u.uCamPos.value.copy(camera.position);
    u.uProjInv.value.copy(camera.projectionMatrixInverse);
    u.uCamWorld.value.copy(camera.matrixWorld);
    u.uFrame.value = (u.uFrame.value + 1) % 64;
    const was = renderer.getRenderTarget(), auto = renderer.autoClear;
    renderer.autoClear = true;
    this.tri.material = this.material;
    renderer.setRenderTarget(this.targets[2]);
    renderer.render(this.scene, this.cam);
    u.uHalf.value = this.targets[2].texture;
    this.tri.material = this.whole;
    renderer.setRenderTarget(this.targets[to]!);
    renderer.render(this.scene, this.cam);
    renderer.setRenderTarget(was);
    renderer.autoClear = auto;
    this.flip = to;
    this.fresh = false;
    // where this frame's sky will be looked up from next frame
    this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    u.uPrevVP.value.copy(this.vp);
  }

  dispose(): void {
    this.targets?.forEach(t => t.dispose());
    this.material.dispose();
    this.whole.dispose();
  }
}
