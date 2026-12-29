import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { longOf, type Caught } from "./fish";
import { FishMesh } from "./fishShape";

/** The box his catch goes in: white and blue, its lid back, ice in it, and on the ice the fish themselves. */
const L = 0.6, D = 0.36, H = 0.3;
const paint = (g: THREE.BufferGeometry, hex: string, shade?: () => number): THREE.BufferGeometry => { const c = new THREE.Color(hex), n = g.getAttribute("position").count, a = new Float32Array(n * 3); let s = 1; for (let i = 0; i < n; i++) { if (shade && i % 3 === 0) s = shade(); a[i * 3] = c.r * s; a[i * 3 + 1] = c.g * s; a[i * 3 + 2] = c.b * s; } g.setAttribute("color", new THREE.BufferAttribute(a, 3)); g.deleteAttribute("uv"); return g; };
const slab = (w: number, h: number, d: number, x: number, y: number, z: number, hex: string): THREE.BufferGeometry => paint(new THREE.BoxGeometry(w, h, d).toNonIndexed().translate(x, y + h / 2, z), hex);
function boxGeometry(): THREE.BufferGeometry {
  const t = 0.028, blue = "#2c6fa3", white = "#eef1f0", parts = [slab(L, t, D, 0, 0.01, 0, blue), slab(L, 0.2, t, 0, 0.038, D / 2 - t / 2, blue), slab(L, 0.2, t, 0, 0.038, -D / 2 + t / 2, blue), slab(t, 0.2, D - 2 * t, L / 2 - t / 2, 0.038, 0, blue), slab(t, 0.2, D - 2 * t, -L / 2 + t / 2, 0.038, 0, blue), slab(L + 0.014, 0.05, t + 0.008, 0, 0.238, D / 2 - t / 2, white), slab(L + 0.014, 0.05, t + 0.008, 0, 0.238, -D / 2 + t / 2, white), slab(t + 0.008, 0.05, D - 2 * t, L / 2 - t / 2, 0.238, 0, white), slab(t + 0.008, 0.05, D - 2 * t, -L / 2 + t / 2, 0.238, 0, white), slab(0.05, 0.012, 0.09, L / 2 + 0.014, 0.17, 0, white), slab(0.05, 0.012, 0.09, -L / 2 - 0.014, 0.17, 0, white)];
  // (the lid, standing open behind it, leant back)
  parts.push(paint(new THREE.BoxGeometry(L + 0.014, 0.045, D + 0.01).toNonIndexed().translate(0, 0, D / 2).rotateX(-1.88).translate(0, H - 0.004, -D / 2 - 0.02), white), paint(new THREE.BoxGeometry(L - 0.07, 0.02, D - 0.07).toNonIndexed().translate(0, -0.03, D / 2).rotateX(-1.88).translate(0, H - 0.004, -D / 2 - 0.02), "#d5dcdc"));
  // the ice: a bed of broken lumps
  let s = 7; const r = (): number => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 74; i++) { const e = 0.018 + 0.02 * r(); parts.push(paint(new THREE.IcosahedronGeometry(e, 0).scale(1, 0.75, 1).rotateY(r() * 6).rotateX(r() * 6).translate((r() - 0.5) * (L - 0.09), 0.165 + 0.02 * r(), (r() - 0.5) * (D - 0.09)), "#dfeef2", () => 0.82 + 0.25 * r())); } parts.push(slab(L - 0.05, 0.1, D - 0.05, 0, 0.06, 0, "#cfe2e8"));
  const g = mergeGeometries(parts)!; g.computeVertexNormals(); return g;
}
export class Coolbox {
  readonly root = new THREE.Group(); private readonly fish: FishMesh[] = [];
  constructor(scene: THREE.Object3D) { const m = new THREE.Mesh(boxGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 })); m.castShadow = m.receiveShadow = true; this.root.add(m); this.root.visible = false; this.root.name = "cool box"; scene.add(this.root); }
  set(at: THREE.Vector3, q: THREE.Quaternion, k: number): void { this.root.position.copy(at); this.root.quaternion.copy(q); this.shown = k; }
  set shown(k: number) { this.root.visible = k > 0.02; this.root.scale.setScalar(Math.max(0.02, k)); }
  /** where the `i`th of them lies, `long` m, its own frame: head to one end and the other by turns, on its side */
  slot(i: number, long: number, at: THREE.Vector3, q: THREE.Quaternion): void { const o = i % 2 ? 1 : -1, row = Math.floor(i / 2) % 3, up = Math.floor(i / 6); at.set(o * (L / 2 - 0.06), 0.205 + up * 0.034 + (i % 2) * 0.012 + row * 0.004, (row - 1) * 0.088); q.setFromEuler(EU.set(0, o * (Math.PI / 2 - 0.12 + 0.07 * ((i * 7) % 5) / 5 - (long > 0.55 ? 0.1 : 0)), Math.PI / 2 - o * 0, "YXZ")); if (long > 0.5) q.multiply(TIP.setFromAxisAngle(AX, -Math.min(0.32, (long - 0.5) * 0.9))); }
  fill(all: readonly Caught[]): void { while (this.fish.length > all.length) this.fish.pop()!.dispose(); all.forEach((c, i) => { const long = longOf(c) / 100, was = this.fish[i]; if (was && was.id === c.id && Math.abs(was.long - long) < 0.001) return; was?.dispose(); const f = this.fish[i] = new FishMesh(c.id, long); this.slot(i, long, f.mesh.position, f.mesh.quaternion); f.flex(0.1 + 0.1 * (i % 3)); f.mesh.castShadow = false; this.root.add(f.mesh); }); }
}
const EU = new THREE.Euler(), TIP = new THREE.Quaternion(), AX = new THREE.Vector3(1, 0, 0);
