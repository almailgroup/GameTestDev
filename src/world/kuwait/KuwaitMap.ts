import * as THREE from "three";
import type { PhysicsWorld } from "../../engine/physics/PhysicsWorld";
import { makeSky, makeWater } from "./water";

/** A place marked on the map (a teleport spot). */
export interface Place { name: string; x: number; z: number; note?: string }

export interface MapInfo {
  n: number; x0: number; z0: number; cell: number; sea: number; shrink: number;
  places: Place[];
  /** the land borders (Kuwait with Iraq and Saudi Arabia, Iraq with Iran …), game metres */
  borders: [number, number][][];
  /** country and sea names for the map screen */
  labels: { name: string; x: number; z: number }[];
  /** the satellite picture over the grid's square (north up) and its credit */
  picture: { file: string; x0: number; z0: number; size: number; credit: string };
}

/** cells along a chunk's side */
const CHUNK = 64;
/** how far (m) each level of detail reaches: every vertex, then every 2nd, 4th, 8th, 16th */
const LOD_REACH = [320, 750, 1600, 3200];

/**
 * Nation 965's map: Kuwait and its neighbours from the satellite, shrunk 40 times (Kuwait is about
 * 4.6 × 4.4 km), built by tools/kuwait/build_kuwait.py. The ground is drawn in the satellite
 * picture's colours with real sand close up, in chunks: the camera only draws the chunks it can see,
 * and far chunks with fewer triangles. The Gulf round the coast, solid ground for the physics, and
 * the places marked for the map screen. The playground (test course) sits flat at (0, 0).
 */
export class KuwaitMap {
  readonly info: MapInfo;
  readonly group = new THREE.Group();
  readonly height: Float32Array;
  readonly coast: Float32Array;
  private readonly water: THREE.Mesh;
  /** cells the physics walls off (out at sea, and over the land border) */
  readonly solidAbove: Uint8Array;
  /** the size of the grid's square, m */
  readonly size: number;
  /** the satellite picture (the map screen draws it too) */
  readonly picture: HTMLImageElement;
  private readonly chunks: { mesh: THREE.Mesh; i: number; j: number; box: THREE.Box3; lod: number; geos: (THREE.BufferGeometry | undefined)[] }[] = [];
  private readonly normals: Float32Array;
  /** drawn chunks and triangles last frame (for the readout) */
  readonly stats = { chunks: 0, of: 0, triangles: 0 };

  private constructor(info: MapInfo, bin: ArrayBuffer, picture: HTMLImageElement, scene: THREE.Scene, world: PhysicsWorld, renderer: THREE.WebGLRenderer) {
    this.info = info;
    this.picture = picture;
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
    // the drawn ground: the playground's own ground (the grid) is drawn on top of it, at 0
    this.drawn = this.height.slice();
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = x0 + i * cell, z = z0 + j * cell;
      if (Math.hypot(x, z) < 186) this.drawn[j * n + i] = -0.04;
    }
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
    const sat = this.satTexture(renderer);
    this.water = makeWater(this.height, this.coast, n, x0, z0, this.size, info.sea, sat);
    this.group.add(this.water);
    this.group.add(makeSky());
    world.addHeightField(solid, n, x0, z0, cell, { friction: 0.8 });
  }

  private readonly drawn: Float32Array;
  private satTex?: THREE.Texture;

  static async load(scene: THREE.Scene, world: PhysicsWorld, renderer: THREE.WebGLRenderer): Promise<KuwaitMap | null> {
    const base = `${import.meta.env.BASE_URL}assets/maps/`;
    try {
      const info = await fetch(`${base}kuwait.json`).then(r => r.json() as Promise<MapInfo>);
      const [bin, picture] = await Promise.all([
        fetch(`${base}kuwait.bin`).then(r => r.arrayBuffer()),
        new Promise<HTMLImageElement>((ok, fail) => { const im = new Image(); im.onload = () => ok(im); im.onerror = fail; im.src = `${base}${info.picture.file}`; }),
      ]);
      return new KuwaitMap(info, bin, picture, scene, world, renderer);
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

  private satTexture(renderer: THREE.WebGLRenderer): THREE.Texture {
    if (this.satTex) return this.satTex;
    const t = new THREE.Texture(this.picture);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.needsUpdate = true;
    return (this.satTex = t);
  }

  /** The ground: the satellite's colours, real sand (colour and relief) close up, wet at the water. */
  private makeTerrain(renderer: THREE.WebGLRenderer): void {
    const base = `${import.meta.env.BASE_URL}assets/textures/sand/`;
    const loader = new THREE.TextureLoader();
    const aniso = renderer.capabilities.getMaxAnisotropy();
    const sand = loader.load(`${base}sand-color.jpg`);
    sand.colorSpace = THREE.SRGBColorSpace;
    const relief = loader.load(`${base}sand-normal.jpg`);
    for (const t of [sand, relief]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; t.channel = 1; }
    const mat = new THREE.MeshStandardMaterial({ map: this.satTexture(renderer), normalMap: relief, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
    const sea = this.info.sea;
    mat.onBeforeCompile = shader => {
      shader.uniforms.sand = { value: sand };
      // the sand photo's average colour (linear): the satellite gives the colour, the photo its grain
      shader.uniforms.sandMean = { value: new THREE.Vector3(0.6001, 0.4797, 0.2933) };
      shader.uniforms.seaLevel = { value: sea };
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying float vY;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvY = (modelMatrix * vec4(transformed, 1.0)).y;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform sampler2D sand;\nuniform vec3 sandMean;\nuniform float seaLevel;\nvarying float vY;")
        .replace("#include <map_fragment>", /* glsl */ `
          #include <map_fragment>
          {
            float far = length(vViewPosition);
            // the photo's grain, at two sizes so it doesn't show a repeat, fading out with distance
            vec3 g1 = texture2D(sand, vNormalMapUv).rgb / sandMean;
            vec3 g2 = texture2D(sand, vNormalMapUv * 0.173 + 0.37).rgb / sandMean;
            vec3 grain = mix(g1, g2, 0.35);
            float near = 1.0 - smoothstep(30.0, 320.0, far);
            diffuseColor.rgb *= mix(vec3(1.0), clamp(grain, 0.6, 1.5), near * 0.85);
            // wet sand just above the water
            float above = vY - seaLevel;
            diffuseColor.rgb *= mix(1.0, 0.72, smoothstep(0.5, 0.05, above) * step(-0.3, above));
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
    const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), uv = new Float32Array(count * 2), uv1 = new Float32Array(count * 2);
    const size = this.size;
    const put = (v: number, i: number, j: number, drop: number) => {
      const k = j * n + i, x = x0 + i * cell, z = z0 + j * cell;
      pos[v * 3] = x; pos[v * 3 + 1] = this.drawn[k]! - drop; pos[v * 3 + 2] = z;
      nor[v * 3] = this.normals[k * 3]!; nor[v * 3 + 1] = this.normals[k * 3 + 1]!; nor[v * 3 + 2] = this.normals[k * 3 + 2]!;
      uv[v * 2] = (x - x0) / size; uv[v * 2 + 1] = 1 - (z - z0) / size;
      uv1[v * 2] = x / 5; uv1[v * 2 + 1] = z / 5;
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
      idx.push(e0, s0, e1, e1, s0, s1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.setAttribute("uv1", new THREE.BufferAttribute(uv1, 2));
    g.setIndex(idx);
    g.computeBoundingSphere();
    return g;
  }
}
