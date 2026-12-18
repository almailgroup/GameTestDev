import * as THREE from "three";
import type { PhysicsWorld } from "../../engine/physics/PhysicsWorld";
import { makeSky, makeWater } from "./water";

/** A place marked on the map (a teleport spot). */
export interface Place { name: string; x: number; z: number; note?: string }

interface MapInfo {
  n: number; x0: number; z0: number; cell: number; sea: number; shrink: number;
  places: Place[]; coast: [number, number][][]; border: [number, number][];
}

/**
 * Nation 965's map: Kuwait, shrunk 40 times (about 4.6 × 4.4 km), built by tools/build-kuwait.mjs
 * from the country's outline. Desert ground on a grid of heights (drawn, and solid for physics), the
 * Gulf round the coast with its shallows, beaches and surf, and the places marked for the map screen.
 * The playground (test course) sits flat at (0, 0), in the desert south-west of Kuwait City.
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
    this.group.name = "kuwait";
    scene.add(this.group);
    this.group.add(this.terrain(renderer));
    this.water = makeWater(this.height, this.coast, n, x0, z0, this.size, info.sea);
    this.group.add(this.water);
    this.group.add(makeSky());
    world.addHeightField(solid, n, x0, z0, cell, { friction: 0.8 });
  }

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

  /** Advance the sea's waves. */
  update(t: number): void {
    (this.water.material as THREE.ShaderMaterial).uniforms.time!.value = t;
  }

  /** The desert's mesh: sand, darker and wetter at the water's edge, with grain close up. */
  private terrain(renderer: THREE.WebGLRenderer): THREE.Mesh {
    const { n, x0, z0, cell, sea } = this.info;
    const pos = new Float32Array(n * n * 3), col = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2);
    const dry = new THREE.Color("#d9c49a"), pale = new THREE.Color("#e6d6b2"), wet = new THREE.Color("#9c8566"), under = new THREE.Color("#b9a27a");
    const c = new THREE.Color();
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, x = x0 + i * cell, z = z0 + j * cell;
      let h = this.height[k]!;
      // the playground's own ground (the grid) is drawn on top, at 0
      if (Math.hypot(x, z) < 186) h = -0.04;
      pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
      uv[k * 2] = x / 6; uv[k * 2 + 1] = z / 6;
      const d = this.coast[k]!;
      // dry sand, paler on the beach crest, wet and dark just above the water, sandy under it
      const n1 = 0.5 + 0.5 * Math.sin(x * 0.013 + Math.sin(z * 0.009) * 3) * Math.sin(z * 0.011 - x * 0.004);
      c.copy(dry).lerp(pale, 0.35 * n1);
      if (d > 0 && d < 60) c.lerp(pale, 0.5 * (1 - d / 60));
      const above = h - sea;
      if (above < 0.45) c.lerp(wet, THREE.MathUtils.clamp(1 - above / 0.45, 0, 1) * 0.9);
      if (above < 0) c.copy(under).lerp(wet, THREE.MathUtils.clamp(-above / 4, 0, 0.8));
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
    }
    const idx = new Uint32Array((n - 1) * (n - 1) * 6);
    let t = 0;
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      const a = j * n + i, b = a + 1, d = a + n, e = d + 1;
      idx[t++] = a; idx[t++] = d; idx[t++] = b;
      idx[t++] = b; idx[t++] = d; idx[t++] = e;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, map: grain(renderer), roughness: 0.96 }));
    mesh.receiveShadow = true;
    mesh.name = "terrain";
    return mesh;
  }
}

/** Sand grain, repeated every few metres (lit by the vertex colours under it). */
function grain(renderer: THREE.WebGLRenderer): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#f2f2f2";
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 7000; i++) {
    const v = 200 + Math.random() * 55;
    g.fillStyle = `rgba(${v},${v},${v - 6},0.5)`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
  // wind ripples
  g.strokeStyle = "rgba(190,186,176,0.35)";
  for (let y = 0; y < 256; y += 9) {
    g.beginPath();
    for (let x = 0; x <= 256; x += 8) g.lineTo(x, y + Math.sin((x / 256) * Math.PI * 4 + y) * 2.5);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
