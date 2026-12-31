import { LEFT } from "../../../engine/core/cells";
import * as THREE from "three";
import { ENV } from "../../env/shared";
import { fetchRetry } from "../fetchRetry";
import { decodeTowns, PALETTE, townTile, type PackedTowns } from "./towns";

/**
 * The towns and the roads between them from the air, past the tiles that have them in full: every building of the country
 * a plain box in its own colours (towns.ts), as far as a box can be told from its neighbour; past that each is a point
 * with a roof and a wall to it, fewer of the small ones the further off; the towers stand up right out to the haze. The
 * roads are flat bands, never thinner than a pixel but paler instead, so they don't swell in the distance.
 *
 * Nothing's streamed and there's next to nothing on the graphics card: a box is 8 bytes in one picture, and the vertex
 * shader works its corners out from the vertex's number (`gl_VertexID`); of its four walls only the two that face the eye
 * are drawn. A tile's boxes stand together in the picture, so what's in sight is a list of stretches of it, sent off in
 * one call. A tile that has its own buildings is left out here (the same frame they come in), one that has only its
 * skyline (15 m and over) gets the low ones.
 */
export interface TownsOptions {
  scene: THREE.Scene; mobile: boolean; heightAt(x: number, z: number): number; roads: readonly { cls: string; pts: readonly (readonly [number, number])[] }[];
  /** what the world itself draws of a tile's buildings: 0 nothing, 1 the skyline, 2 all of them */ drawn(i: number, j: number): 0 | 1 | 2;
  base?: string;
}
/** how far boxes go, the tall ones, then the points and the tall ones' (m) */
export const REACH = { desktop: { box: 3400, tall: 5200, dot: 11000, tower: 18000, road: 9000, main: 18000 }, phone: { box: 2400, tall: 3600, dot: 7000, tower: 16000, road: 6000, main: 16000 } } as const;
/** of a tile's low ones (the big ones first), the share drawn as points this far off (0 … 1 of their reach) */
export const shareAt = (k: number): number => 1 - 0.75 * Math.min(1, Math.max(0, (k - 0.35) / 0.65));
/** m across, by a road's class; and whether it's one of those seen far off */
const WIDE: Record<string, number> = { motorway: 12.2, trunk: 12.7, primary: 10.4, secondary: 8.6, tertiary: 7.2, motorway_link: 7.9, trunk_link: 6.2, primary_link: 5.4 }, MAIN = new Set(["motorway", "trunk", "primary"]);
const ROW = 1024, CELL = 4000;

/** Stretches [first, how many] put on the end of `list`, joined to the last when they meet. */
export function stretch(list: number[], n: number, first: number, count: number): number {
  if (count <= 0) return n; if (n && list[n - 2]! + list[n - 1]! === first) { list[n - 1]! += count; return n; }
  list[n] = first; list[n + 1] = count; return n + 2;
}

const BOX = /* glsl */ `
  uniform highp usampler2D uBoxes; uniform vec3 uWalls[${PALETTE.walls}], uRoofs[${PALETTE.roofs}]; uniform float uGrown; varying vec3 vBox; varying float vWarm;
  struct Box { vec3 at; vec2 half_; vec2 u; float h; vec3 wall; vec3 roof; float seed; };
  Box boxOf(int k) {
    uvec4 w = texelFetch(uBoxes, ivec2(k % ${ROW}, k / ${ROW}), 0); Box b; float t = float(w.y >> 8u & 127u) * ${(Math.PI / 128).toFixed(8)}, v = float(w.y >> 15u & 255u);
    b.at = vec3(float(int(w.w & 65535u) - 32768) * ${townTile}.0 + float(w.x & 4095u) * 0.25, uintBitsToFloat(w.z), float(int(w.w >> 16u) - 32768) * ${townTile}.0 + float(w.x >> 12u & 4095u) * 0.25);
    b.half_ = vec2(float(w.x >> 24u), float(w.y & 255u)) * 0.25; b.u = vec2(cos(t), sin(t)); b.h = (v < 160.0 ? v * 0.5 : 80.0 + (v - 160.0) * 4.0) * uGrown; b.wall = uWalls[int(w.y >> 23u & 31u)]; b.roof = uRoofs[int(w.y >> 28u)]; b.seed = fract(float(w.x % 8191u) * 0.6180339); return b;
  }`;
/** a box's corners: its roof, and the two walls that face the eye */
const CORNER = /* glsl */ `
  int far_k = gl_VertexID / 18, far_c = gl_VertexID % 18, far_f = far_c / 6; far_c %= 6; int far_q = far_c < 3 ? far_c : far_c == 3 ? 0 : far_c - 2;
  vec2 far_s = vec2(far_q == 1 || far_q == 2 ? 1.0 : -1.0, far_q >= 2 ? 1.0 : -1.0); Box far_b = boxOf(far_k);
  vec2 far_e = cameraPosition.xz - far_b.at.xz, far_l = vec2(dot(far_e, far_b.u), dot(far_e, vec2(-far_b.u.y, far_b.u.x))); far_l = vec2(far_l.x < 0.0 ? -1.0 : 1.0, far_l.y < 0.0 ? -1.0 : 1.0);
  vec3 far_p, far_n;
  if (far_f == 0) { far_p = vec3(far_s.x * far_b.half_.x, far_b.h, -far_s.y * far_b.half_.y); far_n = vec3(0.0, 1.0, 0.0); }
  else if (far_f == 1) { far_p = vec3(far_l.x * far_b.half_.x, far_s.y > 0.0 ? far_b.h : -1.5, -far_l.x * far_s.x * far_b.half_.y); far_n = vec3(far_l.x, 0.0, 0.0); }
  else { far_p = vec3(far_l.y * far_s.x * far_b.half_.x, far_s.y > 0.0 ? far_b.h : -1.5, far_l.y * far_b.half_.y); far_n = vec3(0.0, 0.0, far_l.y); }
  vBox = far_f == 0 ? far_b.roof : far_b.wall; vWarm = far_f == 0 ? -1.0 : step(0.35, far_b.seed) * (0.4 + far_b.seed);
  #define FAR_TURN(p) vec3(far_b.u.x * p.x - far_b.u.y * p.z, p.y, far_b.u.y * p.x + far_b.u.x * p.z)
  vec3 objectNormal = FAR_TURN(far_n);`;
/** a point as big as the box looks: how wide it is from here, how much of that height is roof */
const DOT = /* glsl */ `
  Box far_b = boxOf(gl_VertexID); vec3 far_v = far_b.at + vec3(0.0, far_b.h * 0.5, 0.0) - cameraPosition; float far_d = length(far_v); vec2 far_f = normalize(far_v.xz), far_g = vec2(-far_f.y, far_f.x), far_w = vec2(-far_b.u.y, far_b.u.x);
  float far_across = 2.0 * (abs(dot(far_b.u, far_g)) * far_b.half_.x + abs(dot(far_w, far_g)) * far_b.half_.y), far_deep = 2.0 * (abs(dot(far_b.u, far_f)) * far_b.half_.x + abs(dot(far_w, far_f)) * far_b.half_.y);
  float far_down = clamp(-far_v.y / far_d, 0.0, 1.0), far_roof = far_deep * far_down, far_wall = far_b.h * sqrt(1.0 - far_down * far_down); vec2 far_size = vec2(far_across * 0.86, far_roof + far_wall) * uScale / far_d;
  float far_px = clamp(max(far_size.x, far_size.y), 1.0, 300.0); vShape = vec3(min(1.0, max(far_size.x, 1.0) / far_px), min(1.0, max(far_size.y, 1.0) / far_px), far_roof / max(0.01, far_roof + far_wall));
  vBox = far_b.wall; vRoof = far_b.roof; vWarm = step(0.35, far_b.seed) * (0.4 + far_b.seed); vec3 objectNormal = vec3(-far_f.x, 0.0, -far_f.y); vFace = objectNormal;`;

const ROAD_VERT = /* glsl */ `
  uniform highp sampler2D uRoads; uniform vec2 uRes; uniform float uLift; varying float vAlpha, vSide, vPx;
  #include <common>
  #include <fog_pars_vertex>
  void main() {
    int k = gl_VertexID / 6, c = gl_VertexID % 6; c = c < 3 ? c : c == 3 ? 0 : c - 2; vec4 p = texelFetch(uRoads, ivec2(k * 2 % ${ROW}, k * 2 / ${ROW}), 0), q = texelFetch(uRoads, ivec2(k * 2 % ${ROW} + 1, k * 2 / ${ROW}), 0);
    vec2 u = normalize(p.zw - p.xy), n = vec2(-u.y, u.x); float half_ = q.z * 0.5, end = c == 1 || c == 2 ? 1.0 : 0.0, side = c >= 2 ? 1.0 : -1.0;
    vec3 at = vec3(mix(p.xy, p.zw, end) + u * (end * 2.0 - 1.0) * half_ * 0.4, mix(q.x, q.y, end) + uLift).xzy; mat4 M = projectionMatrix * viewMatrix;
    // how many pixels across it is here: never less than one and a bit, and paler for what it's been widened by
    vec4 a = M * vec4(at, 1.0), b = M * vec4(at + vec3(n.x, 0.0, n.y) * half_, 1.0), l = M * vec4(at + vec3(u.x, 0.0, u.y) * 40.0, 1.0); float wide = 100.0;
    if (a.w > 1.0 && b.w > 1.0 && l.w > 1.0) { vec2 o = a.xy / a.w, s = (b.xy / b.w - o) * uRes, t = normalize((l.xy / l.w - o) * uRes + 1e-6); wide = abs(s.x * t.y - s.y * t.x); }
    float grow = max(1.0, 1.3 / max(wide, 0.02)); vAlpha = 1.0 / grow; vPx = wide * grow; vSide = side; at.xz += n * side * half_ * min(grow, 12.0);
    vec4 mvPosition = viewMatrix * vec4(at, 1.0); gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;
const ROAD_FRAG = /* glsl */ `
  uniform sampler2D uClouds, uWeatherTex; uniform vec4 uCloudMap; uniform vec3 uCloudShadow, uSun, uSunCol, uSky; uniform vec2 uRes; uniform float uShow, uNight, uCloudOn; varying float vAlpha, vSide, vPx;
  #include <common>
  #include <fog_pars_fragment>
  void main() {
    vec2 at = cameraPosition.xz + vFogRay.xz, cs = (at + uCloudShadow.xy) * uCloudMap.z + uCloudMap.xy; float sun = 1.0 - uCloudShadow.z * smoothstep(1.0 - uCloudMap.w - 0.12, 1.0 - uCloudMap.w + 0.22, texture2D(uWeatherTex, cs).r);
    gl_FragColor = vec4(vec3(0.128, 0.126, 0.122) * (uSunCol * max(0.0, uSun.y) * sun + uSky), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    float gone = 0.0;
    #ifdef USE_FOG
      float kdy = clamp(fogHeight.x * vFogRay.y, -60.0, 60.0), g = abs(kdy) > 1e-3 ? (1.0 - exp(-kdy)) / kdy : 1.0 - 0.5 * kdy, tau = fogHeight.y * length(vFogRay) * g; gone = 1.0 - exp(-tau * tau / (tau + 0.25)); gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColourAt(vFogRay), gone);
    #endif
    float edge = clamp((1.0 - abs(vSide)) * vPx + 0.5, 0.0, 1.0), cloud = uCloudOn > 0.5 ? clamp(texture2D(uClouds, gl_FragCoord.xy / uRes).a, 0.0, 1.0) : 0.0;
    gl_FragColor.a = vAlpha * edge * uShow * (1.0 - uNight) * (1.0 - cloud) * (1.0 - gone);
    if (gl_FragColor.a < 0.004) discard;
  }`;

/** what draws a list of stretches of a mesh that has no points of its own: the first as three.js draws anything, the rest with it, while its program's still the one in use */
class Stretches {
  readonly list: number[] = []; n = 0; private starts = new Int32Array(64); private counts = new Int32Array(64);
  constructor(readonly mesh: THREE.Mesh | THREE.Points, private readonly each: number, total: number) {
    const a = new THREE.BufferAttribute(new Float32Array(3), 3); (a as { count: number }).count = total * each; mesh.geometry.setAttribute("position", a); mesh.geometry.boundingSphere = new THREE.Sphere();
    mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.visible = false; mesh.raycast = () => {};
    mesh.onAfterRender = renderer => {
      const more = this.n / 2 - 1; if (more <= 0 || LEFT.out === mesh) return; const gl = renderer.getContext() as WebGL2RenderingContext, mode = (mesh as THREE.Points).isPoints ? gl.POINTS : gl.TRIANGLES; let sum = 0;
      if (this.starts.length < more) { this.starts = new Int32Array(more * 2); this.counts = new Int32Array(more * 2); }
      for (let k = 0; k < more; k++) { this.starts[k] = this.list[k * 2 + 2]! * this.each; sum += this.counts[k] = this.list[k * 2 + 3]! * this.each; }
      const ext = renderer.extensions.get("WEBGL_multi_draw") as { multiDrawArraysWEBGL(mode: number, a: Int32Array, ao: number, b: Int32Array, bo: number, n: number): void } | null, info = renderer.info.render;
      if (ext) { ext.multiDrawArraysWEBGL(mode, this.starts, 0, this.counts, 0, more); info.calls++; } else for (let k = 0; k < more; k++) { gl.drawArrays(mode, this.starts[k]!, this.counts[k]!); info.calls++; }
      if (mode === gl.POINTS) info.points += sum; else info.triangles += sum / 3;
    };
  }
  /** the list's as it's to be drawn */
  set(n: number): void { this.n = n; this.mesh.visible = n > 0; if (n) this.mesh.geometry.setDrawRange(this.list[0]! * this.each, this.list[1]! * this.each); }
}

export class FarTowns {
  readonly group = new THREE.Group();
  readonly stats = { boxes: 0, dots: 0, roads: 0, ms: 0 };
  private towns: PackedTowns | null = null; private ground: Float32Array | null = null;
  private boxes: Stretches | null = null; private dots: Stretches | null = null; private roads: Stretches[] = [];
  private cells: { x: number; z: number; r: number; main: number; first: number; count: number }[] = [];
  private asked = false; private grown = 0;
  private readonly u: Record<string, THREE.IUniform> = { uBoxes: { value: null }, uWalls: { value: [] }, uRoofs: { value: [] }, uGrown: { value: 0 }, uScale: { value: 700 }, uFarNight: ENV.night };
  private readonly r: Record<string, THREE.IUniform>;
  private readonly frustum = new THREE.Frustum(); private readonly ball = new THREE.Sphere(); private readonly m = new THREE.Matrix4();

  constructor(private readonly o: TownsOptions) {
    this.group.name = "far towns"; o.scene.add(this.group);
    this.r = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uRoads: { value: null }, uClouds: { value: null }, uCloudOn: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uNight: ENV.night, uWeatherTex: ENV.weatherTex, uCloudMap: ENV.cloudMap, uCloudShadow: ENV.cloudShadow, uSun: ENV.lightDir, uSunCol: ENV.lightCol, uSky: ENV.lightSky };
  }

  load(): void {
    if (this.asked) return; this.asked = true; this.lay();
    void (async () => {
      const r = await fetchRetry(`${this.o.base ?? import.meta.env.BASE_URL}assets/far/far-towns.bin`); let b = new Uint8Array(await r.arrayBuffer());
      // (a server may have unpacked it on the way)
      if (b[0] === 0x1f && b[1] === 0x8b) b = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
      const t = decodeTowns(b), rows = Math.ceil(t.count / ROW), d = new Uint32Array(ROW * rows * 4), f = new Float32Array(d.buffer), ground = new Float32Array(t.tiles.length); let end = performance.now() + 4;
      for (let k = 0; k < t.tiles.length; k++) {
        const q = t.tiles[k]!, x = q.i * townTile, z = q.j * townTile; ground[k] = this.o.heightAt(x + townTile / 2, z + townTile / 2);
        for (let n = q.first; n < q.first + q.low + q.tall; n++) { const a = t.words[n * 2]!, o = n * 4; d[o] = a; d[o + 1] = t.words[n * 2 + 1]!; f[o + 2] = this.o.heightAt(x + (a & 4095) / 4, z + (a >>> 12 & 4095) / 4); d[o + 3] = (q.i + 32768 | q.j + 32768 << 16) >>> 0; }
        if (performance.now() > end) { await new Promise(r => setTimeout(r, 12)); end = performance.now() + 4; }
      }
      const x = new THREE.DataTexture(d, ROW, rows, THREE.RGBAIntegerFormat, THREE.UnsignedIntType); x.internalFormat = "RGBA32UI"; x.minFilter = x.magFilter = THREE.NearestFilter; x.needsUpdate = true; this.u.uBoxes!.value = x;
      const col = (a: Uint8Array) => Array.from({ length: a.length / 3 }, (_, k) => new THREE.Color().setRGB(a[k * 3]! / 255, a[k * 3 + 1]! / 255, a[k * 3 + 2]! / 255, THREE.SRGBColorSpace)).map(c => new THREE.Vector3(c.r, c.g, c.b));
      this.u.uWalls!.value = col(t.walls); this.u.uRoofs!.value = col(t.roofs);
      this.boxes = new Stretches(new THREE.Mesh(new THREE.BufferGeometry(), this.material(false)), 18, t.count); this.dots = new Stretches(new THREE.Points(new THREE.BufferGeometry(), this.material(true)), 1, t.count);
      this.boxes.mesh.name = "far towns: boxes"; this.dots.mesh.name = "far towns: points"; this.group.add(this.boxes.mesh, this.dots.mesh); this.ground = ground; this.towns = t;
    })().catch(e => { console.warn("the far towns", e); this.asked = false; });
  }

  /** three.js's own lit material (the sun, the sky, the street lamps, the haze as on everything), its points worked out from their numbers */
  private material(dot: boolean): THREE.Material {
    const m = new THREE.MeshLambertMaterial();
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, this.u);
      s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${BOX}${dot ? "\nuniform float uScale; varying vec3 vShape, vRoof, vFace;" : ""}`).replace("#include <beginnormal_vertex>", dot ? DOT : CORNER)
        .replace("#include <begin_vertex>", dot ? "vec3 transformed = far_b.at + vec3(0.0, far_b.h * 0.5, 0.0);" : "vec3 transformed = far_b.at + FAR_TURN(far_p);").replace("#include <project_vertex>", `#include <project_vertex>${dot ? "\ngl_PointSize = far_px;" : ""}`);
      s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vBox; varying float vWarm; uniform float uFarNight;${dot ? " varying vec3 vShape, vRoof, vFace;" : ""}`)
        .replace("#include <map_fragment>", dot ? "vec2 far_c = abs(gl_PointCoord - 0.5) * 2.0; if (far_c.x > vShape.x || far_c.y > vShape.y) discard;\nbool far_top = gl_PointCoord.y < 0.5 - vShape.y * 0.5 + vShape.y * vShape.z; diffuseColor.rgb = far_top ? vRoof : vBox * 0.8;" : "// (a wall with its windows is darker than its paint)\ndiffuseColor.rgb = vWarm > -0.5 ? vBox * 0.8 : vBox;")
        .replace("#include <normal_fragment_begin>", `#include <normal_fragment_begin>${dot ? "\nnormal = normalize((viewMatrix * vec4(far_top ? vec3(0.0, 1.0, 0.0) : vFace, 0.0)).xyz);" : ""}`)
        .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.66, 0.36) * (uFarNight * 0.05 * max(0.0, vWarm)${dot ? " * (far_top ? 0.0 : 1.0)" : ""});`);
    };
    m.customProgramCacheKey = () => `far towns ${dot}`; return m;
  }

  /** The roads, from the country's own chart (already in memory): by cells, the main ones of each apart. */
  private lay(): void {
    const by = new Map<string, { x: number; z: number; main: number; list: number[] }>(), H = this.o.heightAt;
    for (const r of this.o.roads) {
      const w = WIDE[r.cls] ?? 5, main = MAIN.has(r.cls) ? 1 : 0;
      for (let k = 1; k < r.pts.length; k++) {
        const [x0, z0] = r.pts[k - 1]!, [x1, z1] = r.pts[k]!, L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.5) continue; const n = Math.ceil(L / 600);
        for (let q = 0; q < n; q++) {
          const a = q / n, b = (q + 1) / n, xa = x0 + (x1 - x0) * a, za = z0 + (z1 - z0) * a, xb = x0 + (x1 - x0) * b, zb = z0 + (z1 - z0) * b, i = Math.floor((xa + xb) / 2 / CELL), j = Math.floor((za + zb) / 2 / CELL), key = `${main}_${i}_${j}`;
          (by.get(key) ?? by.set(key, { x: (i + 0.5) * CELL, z: (j + 0.5) * CELL, main, list: [] }).get(key)!).list.push(xa, za, xb, zb, H(xa, za), H(xb, zb), w, 0);
        }
      }
    }
    const all = [...by.values()].sort((a, b) => b.main - a.main || a.z - b.z || a.x - b.x), n = all.reduce((s, c) => s + c.list.length / 8, 0); if (!n) return;
    const d = new Float32Array(ROW * Math.ceil(n * 2 / ROW) * 4); let first = 0; for (const c of all) { d.set(c.list, first * 8); this.cells.push({ x: c.x, z: c.z, r: CELL * 0.71 + 320, main: c.main, first, count: c.list.length / 8 }); first += c.list.length / 8; }
    const t = new THREE.DataTexture(d, ROW, d.length / 4 / ROW, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; this.r.uRoads!.value = t;
    // (once just under the ground, so a tile's own streets stand over them; once over it, for when the land's picture is laid on the tiles)
    for (const over of [false, true]) {
      const m = new THREE.ShaderMaterial({ uniforms: { ...this.r, uLift: { value: over ? 4 : -3 }, uShow: { value: 0 } }, vertexShader: ROAD_VERT, fragmentShader: ROAD_FRAG, fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }), s = new Stretches(new THREE.Mesh(new THREE.BufferGeometry(), m), 6, n);
      s.mesh.name = "far roads"; s.mesh.renderOrder = -19; this.group.add(s.mesh); this.roads.push(s);
    }
  }

  /** Each frame: `far` and `over` as the land's (detail.ts), what's in sight picked out. */
  update(dt: number, camera: THREE.PerspectiveCamera, far: number, over: number, clouds: THREE.Texture | null, res: THREE.Vector2): void {
    if (far > 0.001) this.load();
    this.group.visible = far > 0.001; if (!this.group.visible) { this.grown = 0; return; }
    const t0 = performance.now(), R = this.o.mobile ? REACH.phone : REACH.desktop, eye = camera.position; camera.updateMatrixWorld(); this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const scale = res.y / (2 * Math.tan(camera.fov * Math.PI / 360)); this.u.uScale!.value = scale; this.r.uClouds!.value = clouds; this.r.uCloudOn!.value = clouds ? 1 : 0; (this.r.uRes!.value as THREE.Vector2).copy(res).multiplyScalar(0.5);
    const T = this.towns, st = this.stats; st.boxes = st.dots = st.roads = 0;
    if (T && over < 0.995) {
      // (they come up out of the ground as the haze opens, not all at once)
      this.grown += (far - this.grown) * Math.min(1, dt * 1.5); this.u.uGrown!.value = this.grown;
      const B = this.boxes!, D = this.dots!; let b = 0, d = 0;
      for (let k = 0; k < T.tiles.length; k++) {
        const q = T.tiles[k]!, x = (q.i + 0.5) * townTile, z = (q.j + 0.5) * townTile, dx = Math.max(0, Math.abs(x - eye.x) - townTile / 2), dz = Math.max(0, Math.abs(z - eye.z) - townTile / 2), y = this.ground![k]!, up = Math.max(0, eye.y - y), dist = Math.sqrt(dx * dx + dz * dz + up * up); if (dist > R.tower) continue;
        this.ball.center.set(x, y + 20, z); this.ball.radius = 760; if (!this.frustum.intersectsSphere(this.ball)) continue;
        const have = this.o.drawn(q.i, q.j); if (have === 2) continue;
        if (dist < R.box) { b = stretch(B.list, b, q.first, q.low); st.boxes += q.low; } else if (dist < R.dot) { const n = Math.ceil(q.low * shareAt(dist / R.dot)); d = stretch(D.list, d, q.first, n); st.dots += n; }
        if (have === 0 && q.tall) { if (dist < R.tall) { b = stretch(B.list, b, q.first + q.low, q.tall); st.boxes += q.tall; } else { d = stretch(D.list, d, q.first + q.low, q.tall); st.dots += q.tall; } }
      }
      B.set(b); D.set(d);
    } else { this.boxes?.set(0); this.dots?.set(0); }
    const day = ENV.night.value < 0.99;
    for (let p = 0; p < this.roads.length; p++) {
      const s = this.roads[p]!, u = (s.mesh.material as THREE.ShaderMaterial).uniforms, show = (p ? over : 1) * far; u.uShow!.value = show; let n = 0;
      if (day && show > 0.01) for (const c of this.cells) { const dist = Math.hypot(Math.max(0, Math.hypot(c.x - eye.x, c.z - eye.z) - c.r), eye.y); if (dist > (c.main ? R.main : R.road) * (1 + over)) continue; this.ball.center.set(c.x, 30, c.z); this.ball.radius = c.r; if (!this.frustum.intersectsSphere(this.ball)) continue; n = stretch(s.list, n, c.first, c.count); if (!p) st.roads += c.count; }
      s.set(n);
    }
    st.ms = performance.now() - t0;
  }
}
