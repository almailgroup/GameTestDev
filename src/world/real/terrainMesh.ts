/**
 * Real-size Kuwait: the ground's meshes. The desert's look is KuwaitMap's (the same sand photo, its
 * grain and relief, gravel and its 4×4 ruts, salt crust, caustics under the sea, the clouds' shadows),
 * on geometry made from a tile's ground grid (ground.ts): a near tile in 16 chunks of 250 m, each at
 * the detail its distance needs; a far tile in one piece.
 */
import * as THREE from "three";
import { lit } from "../env/shared";
import { caustics } from "../kuwait/water";
import { CELLS, FINE, SEA, gridCoast, type GroundGrid } from "./ground";
import { DUNE_FIELDS } from "./dunes";
import { TILE } from "./geo";
import { coverUniforms, patchCover } from "./coverShader";
import { SHORE_FRAGMENT, type ShoreMaterial } from "./shoreLook";

/** chunks along a near tile's side (16 in all), and their cells */
export const CHUNKS = 4;
export const CHUNK_CELLS = CELLS / CHUNKS;

/** the dune fields, for the shader: the middle, how far out */
const DUNES = DUNE_FIELDS.map(f => new THREE.Vector3(f.x, f.z, f.r));

let photos: { sand: THREE.Texture; relief: THREE.Texture } | null = null;

/**
 * The ground's material: one for every tile (one more for each tile with its own land cover, `cover`:
 * coverShader.ts; they share one program). `renderer` null: a plain one (tests, no textures). `lite`: a phone's. `shore`: the shore field (shoreLook.ts). `wild`: which of the cover's cells are wild ground (cover.ts wildTexture). `turn`: which way its streets run (coverShader.ts streetsTurn).
 */
export function terrainMaterial(renderer: THREE.WebGLRenderer | null, time: { value: number }, lite = false, cover: THREE.Texture | null = null, shore?: ShoreMaterial, wild: THREE.Texture | null = null, turn = 0): THREE.Material {
  if (!renderer) return new THREE.MeshLambertMaterial({ vertexColors: true });
  if (!photos) {
    const base = `${import.meta.env.BASE_URL}assets/textures/sand/`;
    const loader = new THREE.TextureLoader();
    // (as sharp at a slant as the roads beside it, no sharper: it's read three times a pixel over half the screen)
    const aniso = Math.min(lite ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
    const sand = loader.load(`${base}sand-color.jpg`);
    sand.colorSpace = THREE.SRGBColorSpace;
    const relief = loader.load(`${base}sand-normal.jpg`);
    for (const t of [sand, relief]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; t.channel = 1; }
    photos = { sand, relief };
  }
  const { sand, relief } = photos;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, normalMap: relief, normalScale: new THREE.Vector2(2.5, 2.5), roughness: 0.95, metalness: 0 });
  // (drawn a hair further back than it is: kilometres off, a road a few centimetres over the ground
  // is less than one step of the depth buffer, and the coarse ground between its far points pokes through)
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = 1;
  mat.polygonOffsetUnits = 2;
  if (shore) mat.defines = { ...mat.defines, SHORE: "" };
  const coverU = coverUniforms(cover, wild, turn);
  // (its streets may come in after its cover: RealWorld sets it then)
  mat.userData.coverTurn = coverU.coverTurn;
  mat.onBeforeCompile = shader => {
    shader.uniforms.sand = { value: sand };
    shader.uniforms.sandMean = { value: new THREE.Vector3(0.4822, 0.3789, 0.2362) };
    shader.uniforms.seaLevel = { value: SEA };
    shader.uniforms.causticsTex = { value: caustics() };
    shader.uniforms.time = time;
    shader.uniforms.uDunes = { value: DUNES };
    if (shore) Object.assign(shader.uniforms, shore.uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 aBiome;\nvarying float vY;\nvarying vec2 vXZ;\nvarying vec2 vLocal;\nvarying vec2 vBiome;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n{ vec4 wp = modelMatrix * vec4(transformed, 1.0); vY = wp.y; vXZ = wp.xz; vLocal = transformed.xz; vBiome = aBiome; }");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform sampler2D sand, causticsTex;\nuniform vec3 sandMean;\nuniform float seaLevel, time;\nuniform vec3 uDunes[${DUNES.length}];\nvarying float vY;\nvarying vec2 vXZ;\nvarying vec2 vLocal;\nvarying vec2 vBiome;\nvec3 photo;\n#ifdef SHORE\n${shore?.glsl ?? ""}\n#endif`)
      .replace("#include <map_fragment>", /* glsl */ `
        #include <map_fragment>
        {
          float far = length(vViewPosition);
          // the photo's grain, at two sizes so it doesn't show a repeat, fading out with distance
          photo = texture2D(sand, vNormalMapUv).rgb;
          vec3 g1 = photo / sandMean;
          vec3 g2 = texture2D(sand, vNormalMapUv * 0.173 + 0.37).rgb / sandMean;
          vec3 grain = mix(g1, g2, 0.35);
          float near = 1.0 - smoothstep(60.0, 900.0, far);
          vec3 tone = diffuseColor.rgb;
          diffuseColor.rgb *= mix(vec3(1.0), clamp(grain, 0.6, 1.5), 0.35 + 0.6 * near);
          const vec3 lum = vec3(0.2126, 0.7152, 0.0722);
          vec3 own = photo * (dot(tone, lum) / dot(sandMean, lum));
          diffuseColor.rgb = mix(diffuseColor.rgb, own, 0.55 * (1.0 - smoothstep(15.0, 160.0, far)));
          // the gravel plain: pebbles close up (8 cm: the 1:1 world's own size), and here and there the wandering ruts of 4x4s
          if (vBiome.x > 0.05) {
            // (pebbles by the tile's own position, and a hash without a sine: the sine of a big number
            // runs out of precision on some GPUs and the pebbles clump into blocks)
            vec3 p3 = fract(vec3(floor(vLocal * 12.0).xyx) * 0.1031);
            p3 += dot(p3, p3.yzx + 33.33);
            float peb = fract((p3.x + p3.y) * p3.z);
            // (gone before a pebble's smaller than a few pixels: further off they only alias into blocks)
            float sharp = 1.0 - smoothstep(0.15, 0.45, max(fwidth(vLocal.x), fwidth(vLocal.y)) * 12.0);
            diffuseColor.rgb *= 1.0 - 0.16 * vBiome.x * step(0.7, peb) * sharp;
            vec2 w = vXZ + 22.0 * vec2(sin(vXZ.y * 0.0091 + 1.3 * sin(vXZ.x * 0.0023)), sin(vXZ.x * 0.0077 + 1.1 * sin(vXZ.y * 0.0031)));
            float u1 = w.x / 230.0, u2 = (w.x * 0.55 + w.y * 0.83) / 310.0;
            float k1 = mod(floor(u1), 997.0), k2 = mod(floor(u2), 991.0);
            float h1 = fract(sin(k1 * 91.7 + 3.1) * 43758.5453), h2 = fract(sin(k2 * 57.3 + 8.7) * 24634.6345);
            float d1 = (fract(u1) - 0.5) * 230.0 + (h1 - 0.5) * 120.0, d2 = (fract(u2) - 0.5) * 310.0 + (h2 - 0.5) * 160.0;
            float a1 = step(0.72, h1) * smoothstep(0.1, 0.7, sin(w.y * (0.004 + 0.004 * h1) + h1 * 40.0));
            float a2 = step(0.78, h2) * smoothstep(0.1, 0.7, sin((w.x * 0.83 - w.y * 0.55) * (0.004 + 0.003 * h2) + h2 * 30.0));
            float rut = max(a1 * smoothstep(0.26, 0.06, abs(abs(d1) - 0.85)), a2 * smoothstep(0.26, 0.06, abs(abs(d2) - 0.85)));
            diffuseColor.rgb *= 1.0 - 0.13 * rut * vBiome.x * (1.0 - smoothstep(60.0, 260.0, far));
          }
          // salt flat: the crust cracked into plates
          if (vBiome.y > 0.05) {
            vec2 q = vLocal * 0.8;
            vec2 cc = fract(q + 0.35 * sin(q.yx * 1.7)) - 0.5;
            float crack = smoothstep(0.45, 0.5, max(abs(cc.x), abs(cc.y)));
            float crust = smoothstep(0.2, 0.8, 0.5 + 0.5 * sin(vXZ.x * 0.031 + 2.0 * sin(vXZ.y * 0.017)) * sin(vXZ.y * 0.027 + 1.7 * sin(vXZ.x * 0.013)));
            diffuseColor.rgb *= 1.0 - 0.1 * crack * crust * smoothstep(0.45, 0.95, vBiome.y) * (1.0 - smoothstep(10.0, 45.0, far));
          }
          // the shore's own look, by the shore field (shoreLook.ts): where the water's edge is, at any level of detail
          float depth = seaLevel - vY;
          #ifdef SHORE
            ${SHORE_FRAGMENT}
          #endif
          // under the sea: caustics (by the tile's own position: it repeats every 2 m, so it runs on across tiles)
          if (depth > 0.0) {
            vec2 cuv = vLocal * 0.5;
            float t = time * 0.05;
            float a = texture2D(causticsTex, cuv + t * vec2(1.0, 0.4)).r;
            float b = texture2D(causticsTex, cuv * 0.8 - t * vec2(0.5, 1.0)).r;
            float fade = (1.0 - clamp(depth / 6.0, 0.0, 1.0)) * smoothstep(0.0, 0.25, depth) * (1.0 - smoothstep(80.0, 400.0, far));
            diffuseColor.rgb *= 1.0 + min(a, b) * 1.4 * fade;
          }
        }`);
    // (what's afloat or stands over deep water throws no shadow on the bed, metres off to one side of it: the water's scattered the sun's light by then)
    shader.fragmentShader = shader.fragmentShader.replace("#include <lights_fragment_begin>", `float bedSun = 1.0 - smoothstep(0.6, 1.6, seaLevel - vY);\n${THREE.ShaderChunk.lights_fragment_begin.replace("directionalLightShadow.shadowIntensity", "directionalLightShadow.shadowIntensity * bedSun")}`);
    // the dunes' sand, rippled by the wind (dunes.ts): fine ripples by your feet, broad ones as far as they show, none on a slip face
    shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_maps>", /* glsl */ `
      #include <normal_fragment_maps>
      vec2 fw = fwidth(vXZ);
      float fs = (fw.x + fw.y) * 0.7071;
      for (int k = 0; k < ${DUNES.length}; k++) {
        vec2 d = vXZ - uDunes[k].xy;
        float r = length(d), on = 1.0 - smoothstep(0.62 * uDunes[k].z, 0.86 * uDunes[k].z, r);
        if (on > 0.0) {
          const vec2 W = vec2(0.70710678);
          float s = dot(d, W), c = d.y * W.x - d.x * W.y, face = smoothstep(0.90, 0.955, dot(nonPerturbedNormal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
          // (they fork and wander, never ruled lines)
          float bend = 0.09 * sin(c * 1.9 + 1.7 * sin(s * 0.8)) + 0.23 * sin(c * 0.61 + 2.1 * sin(s * 0.27 + 1.0)) + 0.5 * sin(c * 0.13 + s * 0.05);
          float p1 = (s + bend) / 0.17, p2 = (s + 2.6 * bend + 0.4 * sin(c * 0.33)) / 1.9;
          float f1 = 1.0 - smoothstep(0.16, 0.42, fs / 0.17), f2 = 1.0 - smoothstep(0.16, 0.42, fs / 1.9);
          float patchy = 0.55 + 0.45 * sin(d.x * 0.11 + 1.3 * sin(d.y * 0.07)) * sin(d.y * 0.093 + 1.1);
          float a1 = p1 * 6.2831853, a2 = p2 * 6.2831853;
          float g = 0.30 * patchy * f1 * (cos(a1) + 0.32 * cos(2.0 * a1 + 0.7)) + 0.075 * (1.25 - patchy) * f2 * (cos(a2) + 0.3 * cos(2.0 * a2 + 0.7));
          normal = normalize(normal - on * face * g * (viewMatrix * vec4(W.x, 0.0, W.y, 0.0)).xyz);
        }
      }`);
    patchCover(shader, coverU, lite);
  };
  return lit(mat);
}

/** the index of a chunk's triangles (and its skirt), the same for every chunk of that size (each
 * geometry gets its own attribute over it: three frees an attribute's buffer with its geometry) */
const indexCache = new Map<number, Uint16Array | Uint32Array>();
function gridIndex(n: number): THREE.BufferAttribute {
  const a = indexCache.get(n) ?? makeIndex(n);
  indexCache.set(n, a);
  return new THREE.BufferAttribute(a, 1);
}
function makeIndex(n: number): Uint16Array | Uint32Array {
  const V = n + 1, ring = 4 * n, idx: number[] = [];
  for (let b = 0; b < n; b++) for (let c = 0; c < n; c++) {
    // (split along the diagonal the physics' height field splits it along: the ground you see is the ground you stand on)
    const p = b * V + c, q = p + 1, r = p + V, s = r + 1;
    idx.push(p, r, s, p, s, q);
  }
  // the skirt: the edge's vertices again, dropped, joined to the edge (both ways round)
  const edge = edgeLoop(n);
  for (let k = 0; k < ring; k++) {
    const e0 = edge[k]!, e1 = edge[(k + 1) % ring]!, s0 = V * V + k, s1 = V * V + ((k + 1) % ring);
    idx.push(e0, s0, e1, e1, s0, s1, e0, e1, s0, e1, s1, s0);
  }
  return V * V + ring > 65535 ? new Uint32Array(idx) : new Uint16Array(idx);
}
/** a grid's edge vertices, once round */
function edgeLoop(n: number): number[] {
  const V = n + 1, e: number[] = [];
  for (let c = 0; c < V; c++) e.push(c);
  for (let b = 1; b < V; b++) e.push(b * V + n);
  for (let c = n - 1; c >= 0; c--) e.push(n * V + c);
  for (let b = n - 1; b > 0; b--) e.push(b * V);
  return e;
}

/**
 * A piece of a grid as geometry: `n` cells square from the grid's vertex (c0, b0), every `s`th
 * vertex; positions from the tile's corner. With a skirt round it, dropped a little, so a gap
 * where it meets a piece at another level of detail doesn't show.
 */
export function gridGeometry(g: GroundGrid, c0: number, b0: number, n: number, s: number): THREE.BufferGeometry {
  const m = n / s, V = m + 1, ring = 4 * m, count = V * V + ring;
  const cell = FINE * (CELLS / g.cells), GV = g.cells + 1, GW = g.cells + 1 + 2 * g.apron;
  const pos = new Float32Array(count * 3), nor = new Int16Array(count * 3), col = new Uint8Array(count * 3), uv = new Float32Array(count * 2), bio = new Uint8Array(count * 2);
  // (skirts deep enough for the steps between detail levels, the dips by the roads below included)
  const drop = 1 + 1.5 * s * cell;
  // Below full detail, a vertex near a road takes the lowest fine height round it (±s cells): a
  // coarse triangle then never rises over the road it spans (a road cut into a slope, or down into
  // an underpass, would have the bank's triangles cover its edge).
  const fine = g.cells === CELLS && s > 1, lo = -g.apron, hi = g.cells + g.apron, near = 1.5 * s * cell + 1;
  // (and one on the land within a cell and a half of the shore just under the sea: the shaders put the
  // water's edge where the shore field says, and a coarse triangle over it mustn't hide the sea in front)
  const shoreNear = (gc: number, gb: number): boolean => {
    if (!fine) return false;
    const d = gridCoast(g, g.i * TILE + gc * cell, g.j * TILE + gb * cell);
    return d >= 0 && d < 1.5 * s * cell;
  };
  const heightOf = (gc: number, gb: number, k: number): number => {
    if (g.low && s === 1) return g.low[k]!;
    const h0 = g.heights[(gb + g.apron) * GW + gc + g.apron]!;
    const h = shoreNear(gc, gb) ? Math.min(h0, SEA - 0.05) : h0;
    if (!fine || g.road[k]! > near) return h;
    let m = h;
    const wb0 = Math.max(lo, gb - s), wb1 = Math.min(hi, gb + s), wa0 = Math.max(lo, gc - s), wa1 = Math.min(hi, gc + s);
    for (let bb = wb0; bb <= wb1; bb++) {
      const row = (bb + g.apron) * GW + g.apron;
      for (let aa = wa0; aa <= wa1; aa++) { const q = g.heights[row + aa]!; if (q < m) m = q; }
    }
    return m;
  };
  const put = (v: number, c: number, b: number, dy: number) => {
    const gc = c0 + c * s, gb = b0 + b * s, k = gb * GV + gc, x = gc * cell, z = gb * cell;
    pos[v * 3] = x; pos[v * 3 + 1] = heightOf(gc, gb, k) - dy; pos[v * 3 + 2] = z;
    nor[v * 3] = g.normals[k * 3]!; nor[v * 3 + 1] = g.normals[k * 3 + 1]!; nor[v * 3 + 2] = g.normals[k * 3 + 2]!;
    col[v * 3] = g.colors[k * 3]!; col[v * 3 + 1] = g.colors[k * 3 + 1]!; col[v * 3 + 2] = g.colors[k * 3 + 2]!;
    // (the sand photo covers 2 × 2 m: 500 times across a tile, so it runs on into the next)
    uv[v * 2] = x / 2; uv[v * 2 + 1] = z / 2;
    bio[v * 2] = g.biome[k * 2]!; bio[v * 2 + 1] = g.biome[k * 2 + 1]!;
  };
  for (let b = 0; b < V; b++) for (let c = 0; c < V; c++) put(b * V + c, c, b, 0);
  edgeLoop(m).forEach((e, k) => put(V * V + k, e % V, Math.floor(e / V), drop));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3, true));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3, true));
  geo.setAttribute("uv1", new THREE.BufferAttribute(uv, 2));
  geo.setAttribute("aBiome", new THREE.BufferAttribute(bio, 2, true));
  geo.setIndex(gridIndex(m));
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

/** a near tile's chunk (ci, cj) every `s`th fine vertex */
export function chunkGeometry(g: GroundGrid, ci: number, cj: number, s: number): THREE.BufferGeometry {
  return gridGeometry(g, ci * CHUNK_CELLS, cj * CHUNK_CELLS, CHUNK_CELLS, s);
}

/** the height range of a near tile's chunk */
export function chunkRange(g: GroundGrid, ci: number, cj: number): [number, number] {
  const GW = g.cells + 1 + 2 * g.apron;
  let lo = Infinity, hi = -Infinity;
  for (let b = cj * CHUNK_CELLS; b <= (cj + 1) * CHUNK_CELLS; b++) for (let c = ci * CHUNK_CELLS; c <= (ci + 1) * CHUNK_CELLS; c++) {
    const h = g.heights[(b + g.apron) * GW + c + g.apron]!;
    if (h < lo) lo = h;
    if (h > hi) hi = h;
  }
  return [lo, hi];
}

/** how many triangles a geometry draws */
export const triangles = (g: THREE.BufferGeometry): number => (g.index ? g.index.count : g.attributes.position!.count) / 3;
