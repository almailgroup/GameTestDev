import * as THREE from "three";
import { SEA } from "../ground";
import { ENV } from "../../env/shared";
import { FADE, LAMPS } from "../../env/lampMap";
import { dayOnSea, SKY } from "../../kuwait/water";
import PICTURES from "./pictures.json";

/**
 * The land past the streamed tiles, seen from the air: the whole map's shape as one coarse mesh, coloured by two
 * satellite pictures (tools/build-far-ground.py; the city's finer), the sea its own colour under the sky's, at night the
 * towns' lights along their streets. It's put down behind everything (just before the sky, whatever its real distance),
 * so the tiles, the towers and the planes always stand in front of it, nothing fights over depth, and where a tile isn't
 * in yet there's still ground: never a hole.
 *
 * A second drawing of it lies over the tiles when the eye's too high to need them, so they can be let go of unseen, and
 * carries the clouds that are below the eye. Costs one draw, two up high and at night (the towns' lights, from where the street lamps leave off); its pictures are fetched when first needed.
 */
export interface FarOptions {
  scene: THREE.Scene; mobile: boolean; renderer: THREE.WebGLRenderer; heightAt(x: number, z: number): number;
  bounds: { x0: number; z0: number; x1: number; z1: number };
  roads: readonly { cls: string; pts: readonly (readonly [number, number])[] }[]; /** [i, j, houses, roads] */ tiles: readonly (readonly number[])[]; tile: number;
  base?: string;
}
const [LAND, CITY] = PICTURES as unknown as [Rect, Rect]; interface Rect { x0: number; z0: number; x1: number; z1: number }
const rect = (r: Rect) => new THREE.Vector4(r.x0, r.z0, 1 / (r.x1 - r.x0), 1 / (r.z1 - r.z0));

const VERT = /* glsl */ `
  uniform float uZ; varying vec3 vAt, vN;
  #include <fog_pars_vertex>
  void main() {
    vAt = position; vN = normal; vec4 mvPosition = viewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition; gl_Position.z = uZ * gl_Position.w;
    #include <fog_vertex>
  }`;
const FRAG = /* glsl */ `
  uniform sampler2D uLand, uCity, uLit, uLitCity, uWeatherTex, uClouds; uniform vec4 uLandAt, uCityAt, uCloudMap, uLampNear, uLampFar; uniform vec3 uCloudShadow, uSun, uSunCol, uSky, uSkyCol, uTint, uHor, uSeaSun, uSlant; uniform vec2 uRes;
  uniform float uShow, uOver, uNight, uHas, uTime, uCloudOn; varying vec3 vAt, vN;
  #include <common>
  #include <fog_pars_fragment>
  // lamps seen from far up: one here and there in cells of so many metres, never smaller than a pixel (as much light either way)
  float lamps(vec2 p, float cell, float px) {
    vec2 g = p / cell, i = floor(g), q = fract(g) - 0.5; float h = fract(sin(dot(mod(i, 997.0), vec2(127.1, 311.7))) * 43758.5453); float r = max(0.09, px / cell * 0.75);
    vec2 o = (vec2(h, fract(h * 57.31)) - 0.5) * (1.0 - 2.0 * min(r, 0.5)); float s = (1.0 - smoothstep(r * 0.4, r, length(q - o))) * step(0.45, fract(h * 91.7)) * 0.0081 / (r * r);
    return mix(s, 0.008, smoothstep(0.22, 0.45, r));
  }
  void main() {
    float cloudA = 0.0; vec3 cloudC = vec3(0.0);
    #ifdef OVER
      if (uCloudOn > 0.5) { vec4 cl = texture2D(uClouds, gl_FragCoord.xy / uRes); cloudA = clamp(cl.a, 0.0, 1.0); cloudC = cl.rgb; }
      if (uOver <= 0.002 && cloudA <= 0.004 && uNight <= 0.01) discard;
    #endif
    vec3 ray = vAt - cameraPosition; float d = length(ray); vec3 v = ray / d;
    vec2 a = (vAt.xz - uLandAt.xy) * uLandAt.zw, b = (vAt.xz - uCityAt.xy) * uCityAt.zw;
    vec4 p = texture2D(uLand, clamp(a, 0.001, 0.999)); vec2 q = min(b, 1.0 - b); float k = smoothstep(0.0, 0.05, min(q.x, q.y));
    if (k > 0.0) p = mix(p, texture2D(uCity, b), k);
    // (it goes over into plain desert, or deep sea, before the picture's own edge: its last row would be drawn out to the horizon)
    vec2 o = max(max(-a, a - 1.0), 0.0); vec2 rim = min(a, 1.0 - a); float past = 1.0 - smoothstep(0.002, 0.03, min(rim.x, rim.y)); p.rgb = mix(p.rgb, p.a > 0.5 ? vec3(0.42, 0.36, 0.26) : vec3(0.025, 0.045, 0.06), past);
    // close to, its own grain, where the picture has run out of any
    float grain = texture2D(uWeatherTex, vAt.xz / 640.0).r * 0.6 + texture2D(uWeatherTex, vAt.zx / 147.0).r * 0.4 - 0.5; p.rgb *= 1.0 + grain * 0.34 * (1.0 - smoothstep(2500.0, 9000.0, d)) * p.a;
    vec2 cs = (vAt.xz + uCloudShadow.xy) * uCloudMap.z + uCloudMap.xy; float sun = 1.0 - uCloudShadow.z * smoothstep(1.0 - uCloudMap.w - 0.12, 1.0 - uCloudMap.w + 0.22, texture2D(uWeatherTex, cs).r);
    // (matched to the streets' and the sand's own colours in the tiles it goes on from: their greys greyer, less of the camera's contrast)
    float lum = dot(p.rgb, vec3(0.34)); p.rgb = mix(p.rgb, mix(mix(vec3(lum), p.rgb, smoothstep(0.05, 0.3, lum)), vec3(0.43, 0.385, 0.28), 0.2) * vec3(1.02, 0.98, 0.9), p.a);
    vec3 land = p.rgb * uTint * (uSunCol * max(0.0, dot(normalize(vN), uSun)) * sun + uSky);
    // the sea: its own depth of colour, the sky on it more the flatter it's looked along, and the sun's path
    vec2 w = vec2(texture2D(uWeatherTex, vAt.xz / 310.0 + uTime * 0.0021).r, texture2D(uWeatherTex, vAt.zx / 270.0 - uTime * 0.0017).r) - 0.5; float calm = 1.0 - smoothstep(900.0, 5000.0, d); w = w * calm * 0.16 + (vec2(texture2D(uWeatherTex, vAt.xz / 9100.0 + uTime * 0.0001).r, texture2D(uWeatherTex, vAt.zx / 7300.0).r) - 0.5) * 0.05 * (1.0 - calm); vec3 n = normalize(vec3(w.x, 1.0, w.y));
    float f = 0.02 + 0.98 * pow(1.0 - max(0.0, dot(n, -v)), 5.0); vec3 r = reflect(v, n); r.y = abs(r.y);
    // (as the near sea has it, water.ts: its own dark blue, a paler green over the shallows, the sky at a slant)
    vec3 light = uSeaSun * (0.5 + 0.5 * dot(n, uSun)) * 0.75 + mix(uHor, uSkyCol, 0.97) * 0.5, body = mix(vec3(0.0008, 0.0246, 0.0782), vec3(0.03, 0.17, 0.17), smoothstep(0.05, 0.22, p.g)) * 0.62; vec3 mirror = mix(uHor, uSkyCol, pow(clamp(r.y, 0.0, 1.0), 0.45)); mirror = mix(mirror, uSlant, pow(1.0 - max(0.0, dot(n, -v)), 4.0) * 0.3) * 0.75;
    vec3 sea = body * light * (1.0 - f) + mirror * f + uSunCol * sun * pow(max(0.0, dot(r, uSun)), 180.0) * 2.2 * smoothstep(-0.01, 0.05, uSun.y);
    vec3 c = mix(sea, land * (1.0 - 0.5 * uNight), smoothstep(0.35, 0.65, p.a)) * uHas;
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #ifdef USE_FOG
      // the same haze as everything's (fog3d.ts), without its far wall
      float kdy = clamp(fogHeight.x * vFogRay.y, -60.0, 60.0), g = abs(kdy) > 1e-3 ? (1.0 - exp(-kdy)) / kdy : 1.0 - 0.5 * kdy, tau = fogHeight.y * length(vFogRay) * g;
      float keep = exp(-tau * tau / (tau + 0.25)) * uShow; gl_FragColor.rgb = mix(fogColourAt(vFogRay), gl_FragColor.rgb, keep);
    #endif
    #ifdef OVER
      // (premultiplied: laid over what's there, or its light added)
      vec4 lay = vec4(gl_FragColor.rgb * uOver, uOver);
      // the towns' lights, over the tiles too: from where the street lamps' own light on the ground (env/lampMap.ts) leaves off
      if (uNight > 0.01) {
        vec4 l = texture2D(uLit, clamp(a, 0.001, 0.999)) * (1.0 - smoothstep(0.0, 0.004, max(o.x, o.y))); if (k > 0.0) l = mix(l, texture2D(uLitCity, b), k);
        vec2 fx = fwidth(vAt.xz), m = abs(vAt.xz - uLampFar.xy) * uLampFar.z; float px = max(1.0, 0.5 * (fx.x + fx.y)), from = uLampNear.w > 0.0 ? smoothstep(${FADE[0].toFixed(2)}, ${FADE[1].toFixed(2)}, max(m.x, m.y)) : smoothstep(1500.0, 2600.0, d);
        // (no town's as bright all over: busier quarters and quieter ones; and its lamps in no rows of ours)
        vec2 wob = vec2(texture2D(uWeatherTex, vAt.xz / 1900.0).r, texture2D(uWeatherTex, vAt.zx / 1700.0).r); float busy = clamp(0.25 + 1.5 * texture2D(uWeatherTex, vAt.xz / 5200.0).r * (0.4 + 1.2 * wob.x), 0.25, 1.7);
        vec3 lit = uNight * uHas * from * smoothstep(0.3, 0.6, p.a) * (vec3(1.0, 0.56, 0.23) * l.r * (0.055 + min(0.75, 8.0 * lamps(vAt.xz, 41.0, px))) + vec3(1.0, 0.58, 0.26) * l.g * busy * (0.03 + min(0.5, 5.0 * lamps(mat2(0.82, 0.57, -0.57, 0.82) * vAt.xz + 60.0 * wob, 71.0, px))));
        gl_FragColor = vec4(lit, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb = max(gl_FragColor.rgb - 0.004, 0.0) * keep; float al = min(1.0, 0.85 * max(gl_FragColor.r, gl_FragColor.g)); lay = vec4(gl_FragColor.rgb + lay.rgb * (1.0 - al), al + lay.a * (1.0 - al));
      }
      if (cloudA > 0.004) { gl_FragColor = vec4(cloudC / cloudA, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        lay = vec4(gl_FragColor.rgb * cloudA + lay.rgb * (1.0 - cloudA), cloudA + lay.a * (1.0 - cloudA)); }
      gl_FragColor = lay;
    #endif
  }`;

export class FarGround {
  readonly group = new THREE.Group();
  private readonly u: Record<string, THREE.IUniform>;
  private under: THREE.Mesh | null = null; private over: THREE.Mesh | null = null;
  private asked = false; private has = 0;
  /** its pictures are in */
  ready = false;

  constructor(private readonly o: FarOptions) {
    const none = new THREE.DataTexture(new Uint8Array([120, 105, 80, 255]), 1, 1); none.needsUpdate = true; const dark = new THREE.DataTexture(new Uint8Array(4), 1, 1); dark.needsUpdate = true;
    this.u = {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uLand: { value: none }, uCity: { value: none }, uLit: { value: dark }, uLitCity: { value: dark }, uSlant: { value: new THREE.Color(0.45, 0.89, 1) }, uLandAt: { value: rect(LAND) }, uCityAt: { value: rect(CITY) }, uWeatherTex: ENV.weatherTex, uCloudMap: ENV.cloudMap, uCloudShadow: ENV.cloudShadow,
      uSun: ENV.lightDir, uSunCol: ENV.lightCol, uSky: ENV.lightSky, uSkyCol: { value: SKY.top }, uHor: { value: SKY.horizon }, uSeaSun: { value: SKY.sunColor }, uNight: ENV.night, uTime: ENV.time, uTint: { value: new THREE.Color(1, 1, 1) }, uShow: { value: 0 }, uHas: { value: 0 }, uClouds: { value: null }, uCloudOn: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uLampNear: LAMPS.uLampNear, uLampFar: LAMPS.uLampFar,
    };
    this.group.name = "far ground"; this.group.visible = false; o.scene.add(this.group);
  }

  /** Its shape and its pictures, asked for before they're wanted (getting into a plane does). */
  load(): void {
    if (this.asked) return; this.asked = true;
    const make = (over: boolean, g: THREE.BufferGeometry) => {
      const m = new THREE.ShaderMaterial({ uniforms: { ...this.u, uOver: { value: 0 }, uZ: { value: 0.99999 } }, vertexShader: VERT, fragmentShader: FRAG, fog: true, defines: over ? { OVER: "" } : {}, transparent: over, ...(over ? { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } : {}), depthWrite: !over, side: THREE.DoubleSide });
      const q = new THREE.Mesh(g, m); q.frustumCulled = false; q.matrixAutoUpdate = false; q.renderOrder = over ? -20 : 49; q.visible = false; this.group.add(q); return q;
    };
    const g = this.shape(); this.under = make(false, g); this.over = make(true, g);
    const end = this.o.mobile ? "-phone" : "", base = `${this.o.base ?? import.meta.env.BASE_URL}assets/far/`, load = new THREE.TextureLoader();
    const get = async (n: string) => { const t = await load.loadAsync(`${base}${n}${end}.webp`); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = this.o.mobile ? 4 : 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.premultiplyAlpha = false; this.o.renderer.initTexture(t); return t; };
    void Promise.all([get("far-land"), get("far-city")]).then(([a, b]) => { this.u.uLand!.value = a; this.u.uCity!.value = b; this.u.uLit!.value = this.lights(LAND); this.ready = true; setTimeout(() => { this.u.uLitCity!.value = this.lights(CITY); }, 250); }).catch(e => { console.warn("the far land's pictures", e); this.asked = false; });
  }

  /** The land's shape: closer points inside the map, and a wide flat rim round it. */
  private shape(): THREE.BufferGeometry {
    const { bounds: B, mobile } = this.o, step = mobile ? 1400 : 900, line = (a: number, b: number): number[] => { const n = Math.round((b - a) / step), out = [a - 420000, a - 60000]; for (let i = 0; i <= n; i++) out.push(a + (b - a) * i / n); out.push(b + 60000, b + 420000); return out; };
    const X = line(B.x0, B.x1), Z = line(B.z0, B.z1), p = new Float32Array(X.length * Z.length * 3), ix: number[] = []; let o = 0;
    for (const z of Z) for (const x of X) { p[o++] = x; p[o++] = Math.max(SEA, this.o.heightAt(Math.min(B.x1, Math.max(B.x0, x)), Math.min(B.z1, Math.max(B.z0, z)))); p[o++] = z; }
    for (let j = 0; j + 1 < Z.length; j++) for (let i = 0; i + 1 < X.length; i++) { const a = j * X.length + i; ix.push(a, a + X.length, a + 1, a + 1, a + X.length, a + X.length + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
  }

  /** The lights by night in `R`: red the main roads', green the towns' (by how many streets a tile has). */
  private lights(R: Rect): THREE.Texture {
    const c = document.createElement("canvas"), W = this.o.mobile ? 1024 : 2048; c.width = W; c.height = Math.round(W * (R.z1 - R.z0) / (R.x1 - R.x0)); const g = c.getContext("2d")!, k = W / (R.x1 - R.x0), T = this.o.tile;
    // (a pixel a tile, drawn out smoothly over the whole: a town's glow has no square corners)
    const i0 = Math.floor(R.x0 / T), j0 = Math.floor(R.z0 / T), small = document.createElement("canvas"); small.width = Math.ceil(R.x1 / T) - i0; small.height = Math.ceil(R.z1 / T) - j0; const s = small.getContext("2d")!, im = s.createImageData(small.width, small.height); for (let q = 3; q < im.data.length; q += 4) im.data[q] = 255;
    for (const [i, j, , roads] of this.o.tiles) { const a = i! - i0, b = j! - j0, v = Math.min(1, roads! / 70); if (v >= 0.04 && a >= 0 && b >= 0 && a < small.width && b < small.height) im.data[(b * small.width + a) * 4 + 1] = Math.round(255 * v); }
    s.putImageData(im, 0, 0); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high"; g.drawImage(small, (i0 * T - R.x0) * k, (j0 * T - R.z0) * k, small.width * T * k, small.height * T * k);
    g.globalCompositeOperation = "lighter"; g.lineCap = "round"; g.lineJoin = "round";
    const wide: Record<string, [number, number]> = { motorway: [1.5, 235], trunk: [1.3, 215], primary: [1.05, 180], secondary: [0.8, 135], tertiary: [0.6, 95] }, by = R === CITY ? 1.7 : 1;
    for (const r of this.o.roads) {
      if (!r.pts.some(([x, z]) => x > R.x0 && x < R.x1 && z > R.z0 && z < R.z1)) continue;
      const [w, v] = wide[r.cls.replace(/_link$/, "")] ?? [0.5, 70]; g.lineWidth = w * by * W / 2048; g.strokeStyle = `rgb(${v},0,0)`; g.beginPath(); r.pts.forEach(([x, z], i) => { const X = (x - R.x0) * k, Z = (z - R.z0) * k; if (i) g.lineTo(X, Z); else g.moveTo(X, Z); }); g.stroke();
    }
    const t = new THREE.CanvasTexture(c); t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; this.o.renderer.initTexture(t); return t;
  }

  /** Where there's land and where sea, by its pictures' alpha (null: they're not in yet): the near sea's guide past its own charts (kuwait/water.ts). */
  get chart(): { land: THREE.Texture; city: THREE.Texture; landAt: THREE.Vector4; cityAt: THREE.Vector4 } | null { const u = this.u; return this.ready ? { land: u.uLand!.value, city: u.uCity!.value, landAt: u.uLandAt!.value, cityAt: u.uCityAt!.value } : null; }

  /** Each frame: how much of it (detail.ts), the clouds' picture when they're below the eye. */
  update(dt: number, camera: THREE.PerspectiveCamera, far: number, over: number, clouds: THREE.Texture | null, res: THREE.Vector2): void {
    if (far > 0.001) this.load();
    this.has += ((this.ready ? 1 : 0) - this.has) * Math.min(1, dt * 2);
    const on = far > 0.001 && !!this.under; this.group.visible = on; if (!on) return;
    (this.u.uSlant!.value as THREE.Color).setRGB(0.45, 0.89, 1).multiplyScalar(dayOnSea());
    this.u.uShow!.value = far * this.has; this.u.uHas!.value = this.has; this.u.uCloudOn!.value = clouds ? 1 : 0; this.u.uClouds!.value = clouds; (this.u.uRes!.value as THREE.Vector2).copy(res);
    this.under!.visible = true; const o = this.over!, m = o.material as THREE.ShaderMaterial; o.visible = over * this.has > 0.002 || !!clouds || ENV.night.value > 0.01; m.uniforms.uOver!.value = over * this.has;
    // (over the tiles, but under whatever's within a third of the way down to them: the plane itself)
    const n = camera.near, f = camera.far, d = Math.max(n * 2, 160); m.uniforms.uZ!.value = (f + n) / (f - n) - 2 * f * n / ((f - n) * d);
  }
}
