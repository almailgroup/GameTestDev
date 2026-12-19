import * as THREE from "three";
import type { PhysicsWorld } from "../../engine/physics/PhysicsWorld";
import { caustics, makeSky, makeWater } from "./water";

/** A place marked on the map (a teleport spot). */
export interface Place { name: string; x: number; z: number; note?: string }

export interface MapInfo {
  n: number; x0: number; z0: number; cell: number; sea: number; shrink: number;
  places: Place[];
  /** the land borders (Kuwait with Iraq and Saudi Arabia, Iraq with Iran …), game metres */
  borders: [number, number][][];
  /** country and sea names for the map screen */
  labels: { name: string; x: number; z: number }[];
  /** where Kuwait City is (its own scale: tools/kuwait/build_city.py): x0, z0, x1, z1 */
  city?: { rect: [number, number, number, number]; scale: number };
}

/** cells along a chunk's side */
const CHUNK = 64;
/** how far (m) each level of detail reaches: every vertex, then every 2nd, 4th, 8th, 16th */
const LOD_REACH = [320, 750, 1600, 3200];

/**
 * Nation 965's map: Kuwait and its neighbours, shrunk 40 times (Kuwait is about
 * 4.6 × 4.4 km), built by tools/kuwait/build_kuwait.py. The ground is drawn as desert sand
 * (a real sand photo), in chunks: the camera only draws the chunks it can see,
 * and far chunks with fewer triangles. The Gulf round the coast, solid ground for the physics, and
 * the places marked for the map screen. Kuwait City's ground is flat, at street level (0 m; the sea is at -1 m).
 */
export class KuwaitMap {
  readonly info: MapInfo;
  readonly group = new THREE.Group();
  readonly height: Float32Array;
  readonly coast: Float32Array;
  private readonly water: THREE.Mesh;
  /** the clock the ground's shader moves the seabed caustics by */
  private readonly groundTime = { value: 0 };
  /** cells the physics walls off (out at sea, and over the land border) */
  readonly solidAbove: Uint8Array;
  /** the size of the grid's square, m */
  readonly size: number;
  private readonly chunks: { mesh: THREE.Mesh; i: number; j: number; box: THREE.Box3; lod: number; geos: (THREE.BufferGeometry | undefined)[] }[] = [];
  private readonly normals: Float32Array;
  /** drawn chunks and triangles last frame (for the readout) */
  readonly stats = { chunks: 0, of: 0, triangles: 0 };

  private constructor(info: MapInfo, bin: ArrayBuffer, scene: THREE.Scene, world: PhysicsWorld, renderer: THREE.WebGLRenderer) {
    this.info = info;
    const { n, x0, z0, cell } = info;
    this.size = cell * (n - 1);
    const raw = new Int16Array(bin);
    this.height = new Float32Array(n * n);
    this.coast = new Float32Array(n * n);
    const solid = new Float32Array(n * n);
    this.solidAbove = new Uint8Array(n * n);
    for (let k = 0; k < n * n; k++) {
      this.height[k] = raw[k]! / 100;
      this.coast[k] = raw[n * n + k]! / 2;
      solid[k] = raw[2 * n * n + k]! / 100;
      if (solid[k]! - this.height[k]! > 1) this.solidAbove[k] = 1;
    }
    // Kuwait City's ground: flat at street level, blending back into the desert round it, and down
    // to the shore over its last few metres
    const smooth = (e0: number, e1: number, v: number) => { const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
    const [cx0, cz0, cx1, cz1] = info.city?.rect ?? [0, 0, 0, 0];
    const BLEND = 40;
    for (let j = 0; j < n && info.city; j++) for (let i = 0; i < n; i++) {
      const x = x0 + i * cell, z = z0 + j * cell, k = j * n + i;
      const out = Math.hypot(Math.max(0, cx0 - x, x - cx1), Math.max(0, cz0 - z, z - cz1));
      if (out >= BLEND || this.coast[k]! <= 0) continue;
      const w = (1 - smooth(0, BLEND, out)) * smooth(0, 10, this.coast[k]!);
      this.height[k] = this.height[k]! * (1 - w);
      if (!this.solidAbove[k]) solid[k] = this.height[k]!;
    }
    this.drawn = this.height.slice();
    // normals from the heights (the same at every level of detail, so chunks meet without a seam)
    this.normals = new Float32Array(n * n * 3);
    const h = (i: number, j: number) => this.drawn[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))]!;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(h(i - 1, j) - h(i + 1, j), 2 * cell, h(i, j - 1) - h(i, j + 1)).normalize();
      this.normals.set([v.x, v.y, v.z], (j * n + i) * 3);
    }
    this.group.name = "kuwait";
    scene.add(this.group);
    this.makeTerrain(renderer);
    this.water = makeWater(this.height, this.coast, n, x0, z0, this.size, info.sea);
    this.group.add(this.water);
    this.group.add(makeSky());
    world.addHeightField(solid, n, x0, z0, cell, { friction: 0.8 });
  }

  private readonly drawn: Float32Array;
  /** the desert's colour at each grid point (sand, paler on beaches, wet at the water) */
  private colours!: Float32Array;

  static async load(scene: THREE.Scene, world: PhysicsWorld, renderer: THREE.WebGLRenderer): Promise<KuwaitMap | null> {
    const base = `${import.meta.env.BASE_URL}assets/maps/`;
    try {
      const [info, bin] = await Promise.all([
        fetch(`${base}kuwait.json`).then(r => r.json() as Promise<MapInfo>),
        fetch(`${base}kuwait.bin`).then(r => r.arrayBuffer()),
      ]);
      return new KuwaitMap(info, bin, scene, world, renderer);
    } catch (e) {
      console.warn("no Kuwait map", e);
      return null;
    }
  }

  /** The ground's height at (x, z) (between the grid's samples, as the physics has it). */
  heightAt(x: number, z: number): number {
    return this.sample(this.height, x, z, this.info.sea - 20);
  }

  /** How far (x, z) is from the coast, m: + on land, − at sea. */
  coastAt(x: number, z: number): number {
    return this.sample(this.coast, x, z, -5000);
  }

  /** Over a land border (land the physics walls off), not Kuwait. */
  abroadAt(x: number, z: number): boolean {
    const { n, x0, z0, cell } = this.info;
    const i = Math.round((x - x0) / cell), j = Math.round((z - z0) / cell);
    if (i < 0 || j < 0 || i >= n || j >= n) return true;
    const k = j * n + i;
    return !!this.solidAbove[k] && this.coast[k]! > 0;
  }

  /** The ground's slope at (x, z), as an upward normal. */
  normalAt(x: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
    const e = this.info.cell;
    return out.set(this.heightAt(x - e, z) - this.heightAt(x + e, z), 2 * e, this.heightAt(x, z - e) - this.heightAt(x, z + e)).normalize();
  }

  private sample(a: Float32Array, x: number, z: number, outside: number): number {
    const { n, x0, z0, cell } = this.info;
    const fx = (x - x0) / cell, fz = (z - z0) / cell;
    if (fx < 0 || fz < 0 || fx >= n - 1 || fz >= n - 1) return outside;
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const k = j * n + i;
    return (a[k]! * (1 - u) + a[k + 1]! * u) * (1 - v) + (a[k + n]! * (1 - u) + a[k + n + 1]! * u) * v;
  }

  /**
   * Each frame: advance the sea's waves, and give each chunk of ground the detail its distance from
   * the camera needs (the renderer itself skips the chunks outside the camera's view).
   */
  update(t: number, camera?: THREE.Camera): void {
    (this.water.material as THREE.ShaderMaterial).uniforms.time!.value = t;
    this.groundTime.value = t;
    if (!camera) return;
    const p = camera.position;
    const frustum = KuwaitMap.frustum.setFromProjectionMatrix(KuwaitMap.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let seen = 0, tris = 0;
    for (const c of this.chunks) {
      const d = c.box.distanceToPoint(p);
      // (a little give either way, so a chunk on the edge doesn't flip back and forth)
      let lod = 0;
      while (lod < LOD_REACH.length && d > LOD_REACH[lod]! + (lod < c.lod ? -40 : 40)) lod++;
      if (lod !== c.lod) {
        c.lod = lod;
        c.mesh.geometry = c.geos[lod] ??= this.chunkGeometry(c.i, c.j, 1 << lod);
      }
      if (frustum.intersectsBox(c.box)) { seen++; tris += c.mesh.geometry.index!.count / 3; }
    }
    this.stats.chunks = seen; this.stats.of = this.chunks.length; this.stats.triangles = tris;
  }
  private static readonly frustum = new THREE.Frustum();
  private static readonly m = new THREE.Matrix4();

  /** The ground: desert sand everywhere (a real sand photo's colour and relief, varied over the
   * dunes so it doesn't repeat), paler on the beaches and wet at the water's edge. */
  private makeTerrain(renderer: THREE.WebGLRenderer): void {
    const base = `${import.meta.env.BASE_URL}assets/textures/sand/`;
    const loader = new THREE.TextureLoader();
    const aniso = renderer.capabilities.getMaxAnisotropy();
    const sand = loader.load(`${base}sand-color.jpg`);
    sand.colorSpace = THREE.SRGBColorSpace;
    const relief = loader.load(`${base}sand-normal.jpg`);
    for (const t of [sand, relief]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; t.channel = 1; }
    this.colours = this.desertColours();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, normalMap: relief, normalScale: new THREE.Vector2(2.5, 2.5), roughness: 0.95, metalness: 0 });
    const sea = this.info.sea;
    mat.onBeforeCompile = shader => {
      shader.uniforms.sand = { value: sand };
      // the sand scan's average colour (linear, Megascans "Bright Desert Sand"): the colours below
      // give the tone far off, the scan its grain and, close up, its own colour
      shader.uniforms.sandMean = { value: new THREE.Vector3(0.4822, 0.3789, 0.2362) };
      shader.uniforms.seaLevel = { value: sea };
      shader.uniforms.causticsTex = { value: caustics() };
      shader.uniforms.time = this.groundTime;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying float vY;\nvarying vec2 vXZ;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\n{ vec4 wp = modelMatrix * vec4(transformed, 1.0); vY = wp.y; vXZ = wp.xz; }");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform sampler2D sand, causticsTex;\nuniform vec3 sandMean;\nuniform float seaLevel, time;\nvarying float vY;\nvarying vec2 vXZ;")
        .replace("#include <map_fragment>", /* glsl */ `
          #include <map_fragment>
          {
            float far = length(vViewPosition);
            // the photo's grain, at two sizes so it doesn't show a repeat, fading out with distance
            vec3 photo = texture2D(sand, vNormalMapUv).rgb;
            vec3 g1 = photo / sandMean;
            vec3 g2 = texture2D(sand, vNormalMapUv * 0.173 + 0.37).rgb / sandMean;
            vec3 grain = mix(g1, g2, 0.35);
            float near = 1.0 - smoothstep(60.0, 900.0, far);
            vec3 tone = diffuseColor.rgb;
            diffuseColor.rgb *= mix(vec3(1.0), clamp(grain, 0.6, 1.5), 0.35 + 0.6 * near);
            // close up, the scan's own colour (as bright as the tone here, so wet sand stays dark)
            const vec3 lum = vec3(0.2126, 0.7152, 0.0722);
            vec3 own = photo * (dot(tone, lum) / dot(sandMean, lum));
            diffuseColor.rgb = mix(diffuseColor.rgb, own, 0.55 * (1.0 - smoothstep(15.0, 160.0, far)));
            // under the sea: caustics, the light the waves focus on the seabed (two scrolling samples,
            // the darker of the two, fading with depth), as ShoreLine draws them
            float depth = seaLevel - vY;
            if (depth > 0.0) {
              vec2 cuv = vXZ * 0.5;
              float t = time * 0.05;
              float a = texture2D(causticsTex, cuv + t * vec2(1.0, 0.4)).r;
              float b = texture2D(causticsTex, cuv * 0.8 - t * vec2(0.5, 1.0)).r;
              float fade = (1.0 - clamp(depth / 6.0, 0.0, 1.0)) * smoothstep(0.0, 0.25, depth) * (1.0 - smoothstep(80.0, 400.0, far));
              diffuseColor.rgb *= 1.0 + min(a, b) * 1.4 * fade;
            }
          }`);
    };
    const { n } = this.info;
    const per = Math.ceil((n - 1) / CHUNK);
    for (let j = 0; j < per; j++) for (let i = 0; i < per; i++) {
      const geo = this.chunkGeometry(i, j, 1);
      geo.computeBoundingBox();
      const box = geo.boundingBox!.clone();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      mesh.name = `terrain ${i},${j}`;
      this.group.add(mesh);
      this.chunks.push({ mesh, i, j, box, lod: 0, geos: [geo] });
    }
  }

  /** The desert's colours: sand varied over the dunes (paler crests, darker gravel flats), paler
   * on the beaches, wet and dark just above the water, sandy under it. */
  private desertColours(): Float32Array {
    const { n, x0, z0, cell, sea } = this.info;
    const out = new Float32Array(n * n * 3);
    const dry = new THREE.Color("#d9bb8b"), pale = new THREE.Color("#e6d2a8"), flat = new THREE.Color("#c7a777"),
      beach = new THREE.Color("#ecdcb8"), wet = new THREE.Color("#a38a66"), under = new THREE.Color("#c4ab80");
    const c = new THREE.Color();
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, x = x0 + i * cell, z = z0 + j * cell;
      const d = this.coast[k]!, h = this.height[k]!;
      // big soft patches of tone, and the dunes' crests a little paler than their hollows
      const big = fbm(x / 420, z / 360), small = fbm(x / 90 + 7, z / 70 + 3);
      c.copy(dry).lerp(flat, THREE.MathUtils.smoothstep(big, 0.45, 0.75) * 0.7);
      c.lerp(pale, THREE.MathUtils.smoothstep(small, 0.5, 0.8) * 0.45);
      if (d > 0 && d < 45) c.lerp(beach, 0.75 * (1 - d / 45));
      const above = h - sea;
      if (above < 0.5) c.lerp(wet, THREE.MathUtils.clamp(1 - above / 0.5, 0, 1) * 0.85);
      if (above < 0) c.copy(under).lerp(wet, THREE.MathUtils.clamp(-above / 5, 0, 0.7));
      out[k * 3] = c.r; out[k * 3 + 1] = c.g; out[k * 3 + 2] = c.b;
    }
    return out;
  }

  /** One chunk of ground at one level of detail (every `step`th vertex), with skirts round its edge
   * so the gaps where it meets a chunk at a different level don't show. */
  private chunkGeometry(ci: number, cj: number, step: number): THREE.BufferGeometry {
    const { n, x0, z0, cell } = this.info;
    const i0 = ci * CHUNK, j0 = cj * CHUNK;
    const i1 = Math.min(n - 1, i0 + CHUNK), j1 = Math.min(n - 1, j0 + CHUNK);
    const cols: number[] = [], rows: number[] = [];
    for (let i = i0; i < i1; i += step) cols.push(i);
    cols.push(i1);
    for (let j = j0; j < j1; j += step) rows.push(j);
    rows.push(j1);
    const W = cols.length, H = rows.length;
    const ring = 2 * (W + H) - 4;
    const count = W * H + ring;
    const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), col = new Float32Array(count * 3), uv1 = new Float32Array(count * 2);
    const cl = this.colours;
    const put = (v: number, i: number, j: number, drop: number) => {
      const k = j * n + i, x = x0 + i * cell, z = z0 + j * cell;
      pos[v * 3] = x; pos[v * 3 + 1] = this.drawn[k]! - drop; pos[v * 3 + 2] = z;
      nor[v * 3] = this.normals[k * 3]!; nor[v * 3 + 1] = this.normals[k * 3 + 1]!; nor[v * 3 + 2] = this.normals[k * 3 + 2]!;
      col[v * 3] = cl[k * 3]!; col[v * 3 + 1] = cl[k * 3 + 1]!; col[v * 3 + 2] = cl[k * 3 + 2]!;
      // the sand scan covers 2 × 2 m
      uv1[v * 2] = x / 2; uv1[v * 2 + 1] = z / 2;
    };
    for (let b = 0; b < H; b++) for (let a = 0; a < W; a++) put(b * W + a, cols[a]!, rows[b]!, 0);
    const idx: number[] = [];
    for (let b = 0; b < H - 1; b++) for (let a = 0; a < W - 1; a++) {
      const p = b * W + a, q = p + 1, r = p + W, s = r + 1;
      idx.push(p, r, q, q, r, s);
    }
    // the skirt: the edge's vertices again, dropped a few metres, joined to the edge
    const edge: number[] = [];
    for (let a = 0; a < W; a++) edge.push(a);
    for (let b = 1; b < H; b++) edge.push(b * W + W - 1);
    for (let a = W - 2; a >= 0; a--) edge.push((H - 1) * W + a);
    for (let b = H - 2; b > 0; b--) edge.push(b * W);
    edge.forEach((e, k) => {
      const a = e % W, b = Math.floor(e / W);
      put(W * H + k, cols[a]!, rows[b]!, 3 * step);
    });
    for (let k = 0; k < ring; k++) {
      const e0 = edge[k]!, e1 = edge[(k + 1) % ring]!, s0 = W * H + k, s1 = W * H + ((k + 1) % ring);
      // both ways round, lit like the ground (seen through a gap from either side, it matches)
      idx.push(e0, s0, e1, e1, s0, s1, e0, e1, s0, e1, s1, s0);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.setAttribute("uv1", new THREE.BufferAttribute(uv1, 2));
    g.setIndex(idx);
    g.computeBoundingSphere();
    return g;
  }
}

function hash(i: number, j: number): number { const h = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return h - Math.floor(h); }
function noise(x: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** smooth noise, 0 … 1 */
function fbm(x: number, z: number): number { return 0.55 * noise(x, z) + 0.3 * noise(x * 2.1 + 5, z * 2.1 + 9) + 0.15 * noise(x * 4.3 + 17, z * 4.3 + 3); }
