/**
 * What stands at the war's made-up places (warPlan.ts): missile trucks behind banks of sand, a radar turning on its mast, containers and tanks.
 * Nobody's at any of it. Made when you come near; once it's been destroyed it stands burnt and askew under a column of smoke, till the
 * next war finds it made good again.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { rng } from "../../kit/Kit";
import { SITES, type WarSite } from "./warPlan";

const LOADS = 9000, SMOKE_SEEN = 26000, SAND = "#a58a5c", TAN = "#b09a6e", DARK = "#23231f", GREY = "#8a8b84", RUBBER = "#191816";
const M = new THREE.Matrix4(), E = new THREE.Euler(), Q = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3(), C = new THREE.Color();
class Parts {
  private readonly all: THREE.BufferGeometry[] = [];
  add(g: THREE.BufferGeometry, colour: string, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): this {
    const q = g.index ? g.toNonIndexed() : g; q.applyMatrix4(M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), ONE)); q.deleteAttribute("uv"); C.set(colour); const n = q.getAttribute("position").count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.set([C.r, C.g, C.b], i * 3); q.setAttribute("color", new THREE.BufferAttribute(c, 3)); this.all.push(q); return this;
  }
  box(w: number, h: number, d: number, colour: string, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): this { return this.add(new THREE.BoxGeometry(w, h, d), colour, x, y, z, rx, ry, rz); }
  rod(r: number, l: number, colour: string, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, n = 16, r2 = r): this { return this.add(new THREE.CylinderGeometry(r2, r, l, n), colour, x, y, z, rx, ry, rz); }
  done(): THREE.BufferGeometry { return mergeGeometries(this.all)!; }
}
function wheels(p: Parts, at: readonly number[], half: number, r = 0.62): void { for (const z of at) for (const s of [1, -1]) { p.rod(r, 0.44, RUBBER, s * half, r, z, 0, 0, Math.PI / 2, 18); p.rod(r * 0.5, 0.46, TAN, s * half, r, z, 0, 0, Math.PI / 2, 12); } }
function lorry(p: Parts, long: number, axles: readonly number[]): void {
  p.box(1.0, 0.36, long, DARK, 0, 1.05, 0).box(2.7, 0.18, long - 2.6, TAN, 0, 1.34, -1.2); wheels(p, axles, 1.16); const z = long / 2 - 1.1;
  p.box(2.7, 1.0, 2.1, TAN, 0, 1.6, z).box(2.56, 0.9, 1.7, TAN, 0, 2.5, z - 0.14).box(2.36, 0.62, 0.06, "#1c262b", 0, 2.52, z + 0.72, -0.1).box(0.05, 0.5, 1.0, "#1c262b", 1.29, 2.54, z - 0.1).box(0.05, 0.5, 1.0, "#1c262b", -1.29, 2.54, z - 0.1).box(2.7, 0.3, 0.2, DARK, 0, 0.95, z + 1.12);
  for (const s of [1, -1]) p.box(0.34, 0.2, 0.06, "#d9d6c4", s * 1.0, 1.4, z + 1.07).box(0.1, 0.45, 0.2, DARK, s * 1.5, 2.6, z + 0.7);
}
const MAKE: Record<string, () => THREE.BufferGeometry> = {
  // (the launcher: its cradle up, on its jacks)
  truck: () => { const p = new Parts(); lorry(p, 11.6, [4.0, 2.6, -2.8, -4.2]); for (const s of [1, -1]) for (const z of [1.2, -5.2]) p.rod(0.13, 1.2, GREY, s * 1.5, 0.6, z, 0, 0, 0, 8).box(0.7, 0.1, 0.7, DARK, s * 1.5, 0.06, z); for (const s of [1, -1]) p.box(0.16, 8.2, 0.3, "#5b5f4a", s * 0.42, 5.4, -4.75, 0.1); for (let i = 0; i < 5; i++) p.box(1.0, 0.14, 0.3, "#5b5f4a", 0, 2.2 + i * 1.65, -5.08 + i * 0.165, 0.1); p.rod(0.12, 3.4, GREY, 0, 2.7, -3.3, -0.62, 0, 0, 10).box(1.9, 0.9, 2.2, TAN, 0, 1.9, 0.9).box(0.6, 0.6, 1.6, "#6a6e58", 1.0, 1.8, -1.2); return p.done(); },
  missile: () => { const p = new Parts(), R = 0.36, L = 8.6, prof: THREE.Vector2[] = [new THREE.Vector2(0.001, 0), new THREE.Vector2(R * 0.8, 0), new THREE.Vector2(R, 0.15)]; for (let i = 0; i <= 10; i++) { const k = i / 10; prof.push(new THREE.Vector2(Math.max(0.001, R * Math.sqrt(1 - k ** 1.7)), L - 1.9 + 1.9 * k)); } p.add(new THREE.LatheGeometry(prof, 20), "#7d8079", 0, 0, 0).rod(R * 1.01, 0.1, "#b3a14a", 0, L - 2.1, 0); for (let i = 0; i < 4; i++) p.box(0.5, 1.0, 0.05, "#4a4d49", Math.cos(i * Math.PI / 2) * 0.58, 0.6, Math.sin(i * Math.PI / 2) * 0.58, 0, -i * Math.PI / 2); return p.done(); },
  // (a bank of sand round three sides, soft at its ends)
  bank: () => { const g = new THREE.BufferGeometry(), at: number[] = [], idx: number[] = [], n = 44, W = 9; for (let i = 0; i <= n; i++) { const a = -2.35 + 4.7 * i / n, e = Math.min(1, Math.min(i, n - i) / 7), rough = 1 + 0.12 * Math.sin(i * 2.7) + 0.07 * Math.sin(i * 5.3); for (let j = 0; j < W; j++) { const u = j / (W - 1) * 2 - 1, h = 2.7 * e * rough * Math.cos(u * Math.PI / 2) ** 1.3 - 0.12, r = 13.5 + u * 4.4 * (0.6 + 0.4 * e); at.push(-Math.sin(a) * r, h, -Math.cos(a) * r); } } for (let i = 0; i < n; i++) for (let j = 0; j < W - 1; j++) { const a = i * W + j; idx.push(a, a + 1, a + W, a + 1, a + W + 1, a + W); } g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3)); g.setIndex(idx); g.computeVertexNormals(); const p = new Parts(); return p.add(g, SAND, 0, 0, 0).done(); },
  van: () => { const p = new Parts(); lorry(p, 9.4, [3.2, -2.0, -3.4]); p.box(2.6, 2.2, 5.2, TAN, 0, 2.55, -1.8).box(0.9, 1.7, 0.06, "#8d7a53", 0.5, 2.4, -4.43).box(0.8, 0.5, 0.5, GREY, -0.6, 3.1, -4.5); for (let i = 0; i < 4; i++) p.box(0.06, 0.1, 4.8, "#8d7a53", 1.32, 1.7 + i * 0.55, -1.8).box(0.06, 0.1, 4.8, "#8d7a53", -1.32, 1.7 + i * 0.55, -1.8); return p.done(); },
  mast: () => { const p = new Parts(); lorry(p, 9.4, [3.2, -2.0, -3.4]); p.box(2.2, 1.0, 2.2, "#6a6e58", 0, 1.9, -1.6).rod(0.42, 5.4, GREY, 0, 4.9, -1.6, 0, 0, 0, 12, 0.3); for (const s of [1, -1]) for (const z of [1.0, -4.2]) p.rod(0.12, 1.2, GREY, s * 1.6, 0.6, z, 0, 0, 0, 8).box(0.7, 0.1, 0.7, DARK, s * 1.6, 0.06, z); return p.done(); },
  // (the part that turns: a wide net of bars, leaning back)
  dish: () => { const p = new Parts(); p.box(0.7, 0.7, 0.9, "#6a6e58", 0, 0.2, 0); for (let i = 0; i < 9; i++) { const y = 0.7 + i * 0.36; p.box(7.4 - Math.abs(i - 4) * 0.45, 0.07, 0.07, GREY, 0, y, 0.55 - i * 0.05 + 0.03 * (i - 4) ** 2); } for (let i = -9; i <= 9; i++) p.box(0.05, 3.1 - Math.abs(i) * 0.08, 0.05, GREY, i * 0.38, 2.15, 0.5, -0.14); p.rod(0.06, 2.6, DARK, 0, 1.4, 1.6, 1.1, 0, 0, 8).box(0.7, 0.35, 0.3, DARK, 0, 2.0, 2.7); return p.done(); },
  box: () => { const p = new Parts(); p.box(2.44, 2.6, 12.2, "#8a7d55", 0, 1.32, 0); for (let i = 0; i < 24; i++) for (const s of [1, -1]) p.box(0.05, 2.3, 0.2, "#76693f", s * 1.24, 1.32, -5.8 + i * 0.505); for (const s of [1, -1]) p.rod(0.03, 2.4, GREY, s * 0.35, 1.32, 6.13, 0, 0, 0, 6); return p.done(); },
  crates: () => { const p = new Parts(), r = rng(5); for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < (r() < 0.5 ? 2 : 1); k++) p.box(1.1, 0.8, 5.2, r() < 0.5 ? "#6b6a45" : "#7a704b", (i - 1.5) * 1.4, 0.42 + k * 0.84, (j - 1) * 5.8, 0, (r() - 0.5) * 0.06); return p.done(); },
  tank: () => { const p = new Parts(); p.rod(4.2, 5.6, "#c9c4b4", 0, 2.8, 0, 0, 0, 0, 40).rod(4.2, 0.7, "#bdb8a8", 0, 5.95, 0, 0, 0, 0, 40, 0.6); for (const y of [0.2, 1.9, 3.7, 5.5]) p.rod(4.25, 0.1, "#9c9788", 0, y, 0, 0, 0, 0, 40); for (let i = 0; i < 14; i++) p.box(0.7, 0.05, 0.05, DARK, 0, 0.4 + i * 0.4, 4.35); for (const s of [1, -1]) p.box(0.05, 5.8, 0.05, DARK, s * 0.35, 2.9, 4.35); p.rod(0.16, 5, GREY, 2, 0.35, 5.6, Math.PI / 2, 0, 0, 10); return p.done(); },
  lamp: () => { const p = new Parts(); p.rod(0.08, 7, GREY, 0, 3.5, 0, 0, 0, 0, 8).box(1.6, 0.25, 0.3, DARK, 0, 7, 0.1).box(0.8, 0.9, 1.4, "#8a7d55", 0, 0.45, 0); return p.done(); },
};
/** what's at each kind of place: what, x, z, which way, and how high over the ground */
type Thing = readonly [what: string, x: number, z: number, yaw: number, y?: number];
const PLANS: Record<WarSite["kind"], readonly Thing[]> = {
  launch: [["truck", -46, 6, 0.1], ["bank", -46, 4, 0.1], ["truck", 2, -30, 0], ["bank", 2, -32, 0], ["truck", 48, 8, -0.12], ["bank", 48, 6, -0.12], ["van", -14, 44, 1.2], ["crates", 22, 46, 0.4], ["box", 40, 52, 1.6], ["lamp", -26, 26, 0], ["lamp", 26, 24, 0]],
  radar: [["mast", 0, 0, 0.3], ["bank", 0, -1, 0.3], ["van", -28, 20, 1.0], ["van", 27, 23, -0.8], ["box", -6, 38, 1.6], ["box", 8, 42, 1.5], ["lamp", 14, 16, 0], ["lamp", -16, 14, 0]],
  depot: [["box", -30, -22, 0], ["box", -25, -22, 0], ["box", -20, -21, 0], ["box", 20, -20, 0.1], ["box", 25, -22, 0], ["box", -28, 22, 1.57], ["box", -26, 27, 1.55], ["crates", 0, -18, 0], ["crates", 10, 16, 1.57], ["crates", -6, 18, 1.5], ["van", 34, 22, 0.4], ["bank", 0, -4, 0], ["lamp", 0, 34, 0], ["lamp", -38, 0, 0]],
  fuel: [["tank", -20, -16, 0], ["tank", 0, -18, 0], ["tank", 20, -16, 0], ["tank", -11, 6, 0], ["tank", 11, 6, 0], ["van", -30, 26, 0.6], ["box", 28, 28, 1.4], ["lamp", 0, 26, 0], ["lamp", -34, 0, 0]],
};
const SOLID: Record<string, readonly [number, number, number, number]> = { truck: [2.8, 3, 11.6, 0], van: [2.8, 3.6, 9.4, 0], mast: [2.8, 4, 9.4, 0], box: [2.5, 2.6, 12.2, 0], crates: [5.6, 1.6, 17, 0], tank: [7.6, 6, 7.6, 0] };

type V3 = { x: number; y: number; z: number };
interface Bodies { addBoxes(b: { size: V3; pos: V3; yaw: number }[]): unknown; remove(b: never): void }
interface Place { s: WarSite; group: THREE.Group | null; things: { m: THREE.Object3D; what: string; base: THREE.Quaternion }[]; dish: THREE.Object3D | null; burnt: boolean; since: number; body: unknown; smoke: Column | null }

export class WarGround {
  readonly group = new THREE.Group(); private readonly shapes = new Map<string, THREE.BufferGeometry>(); private t = 0;
  private readonly fresh = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }); private readonly black = new THREE.MeshStandardMaterial({ vertexColors: true, color: "#2b2622", roughness: 1, side: THREE.DoubleSide });
  private readonly places: Place[] = SITES.map(s => ({ s, group: null, things: [], dish: null, burnt: false, since: 0, body: null, smoke: null }));
  constructor(private readonly o: { scene: THREE.Object3D; mobile: boolean; heightAt(x: number, z: number): number; physics: Bodies | null }) { this.group.name = "war's places"; o.scene.add(this.group); }

  /** `at`: how long ago, s (it was already so when you came) */
  burn(id: string, on: boolean, at = 0): void { const p = this.places.find(q => q.s.id === id)!; if (p.burnt === on) return; p.burnt = on; p.since = this.t - at; if (p.group) this.dress(p); if (!on) p.smoke?.hide(); }
  update(dt: number, eye: THREE.Vector3, you: { x: number; z: number }, windX: number, windZ: number): void {
    this.t += dt; for (const p of this.places) {
      const { s } = p, d = Math.hypot(eye.x - s.x, eye.z - s.z); if (d < LOADS && !p.group) this.build(p); if (p.group) p.group.visible = d < LOADS + 1500; if (p.dish && !p.burnt) p.dish.rotation.y += dt * 1.1;
      if (p.burnt && d < SMOKE_SEEN) (p.smoke ??= new Column(this.group, this.o.mobile)).update(s.x, this.o.heightAt(s.x, s.z), s.z, this.t - p.since, this.t, windX, windZ); else p.smoke?.hide();
      const by = Math.hypot(you.x - s.x, you.z - s.z) < 350; if (this.o.physics && p.group && by && !p.body) p.body = this.o.physics.addBoxes(PLANS[s.kind].filter(q => SOLID[q[0]]).map(q => { const [w, h, l] = SOLID[q[0]]!, [x, z] = this.spot(s, q[1], q[2]); return { size: { x: w, y: h, z: l }, pos: { x, y: this.o.heightAt(x, z) + h / 2, z }, yaw: s.yaw + q[3] }; })); else if (p.body && !by) { this.o.physics!.remove(p.body as never); p.body = null; }
    }
  }
  private spot(s: WarSite, x: number, z: number): [number, number] { const c = Math.cos(s.yaw), k = Math.sin(s.yaw); return [s.x + x * c + z * k, s.z - x * k + z * c]; }
  private shape(what: string): THREE.BufferGeometry { let g = this.shapes.get(what); if (!g) this.shapes.set(what, g = MAKE[what]!()); return g; }
  private build(p: Place): void {
    const g = p.group = new THREE.Group(), { s } = p; this.group.add(g); g.name = s.name; const put = (what: string, x: number, z: number, y: number, yaw: number, tilt = 0): THREE.Mesh => { const m = new THREE.Mesh(this.shape(what), this.fresh); m.position.set(x, y, z); m.rotation.set(tilt, yaw, 0, "YXZ"); m.castShadow = !this.o.mobile; m.receiveShadow = true; g.add(m); p.things.push({ m, what, base: m.quaternion.clone() }); return m; };
    for (const [what, u, v, yaw] of PLANS[s.kind]) {
      const [x, z] = this.spot(s, u, v), y = this.o.heightAt(x, z), a = s.yaw + yaw, fx = Math.sin(a), fz = Math.cos(a); put(what, x, z, y, a);
      if (what === "truck") put("missile", x - fx * 4.55, z - fz * 4.55, y + 1.5, a, 0.1); if (what === "mast") p.dish = put("dish", x - fx * 1.6, z - fz * 1.6, y + 7.4, a);
    } if (p.burnt) this.dress(p);
  }
  private dress(p: Place): void {
    const r = rng(p.s.x | 0); for (const q of p.things) { const m = q.m as THREE.Mesh, move = q.what !== "bank" && p.burnt; m.material = p.burnt && q.what !== "bank" ? this.black : this.fresh; m.visible = !(p.burnt && q.what === "missile"); m.quaternion.copy(q.base); if (move) m.quaternion.multiply(Q.setFromEuler(E.set((r() - 0.5) * 0.24, (r() - 0.5) * 0.7, (r() - 0.5) * (q.what === "tank" ? 0.1 : 0.55)))); }
  }
}

/** a soft round puff, worked out once */
let puff: THREE.DataTexture | null = null;
const soft = (): THREE.DataTexture => { if (puff) return puff; const n = 64, d = new Uint8Array(n * n * 4); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (i + 0.5) / n * 2 - 1, y = (j + 0.5) / n * 2 - 1, w = 0.13 * Math.sin(x * 7 + 1) * Math.sin(y * 6 + 2) + 0.08 * Math.sin(x * 15) * Math.sin(y * 13 + 1), a = Math.max(0, 1 - Math.hypot(x, y) - Math.abs(w)); d.set([255, 255, 255, 255 * Math.min(1, a * 1.7) ** 1.4], (j * n + i) * 4); } puff = new THREE.DataTexture(d, n, n); puff.magFilter = puff.minFilter = THREE.LinearFilter; puff.needsUpdate = true; return puff; };
/** the smoke standing over a burnt place, leaning with the wind, for a quarter of an hour; and the fire at its foot */
class Column {
  private readonly layers: { p: THREE.Points; at: THREE.BufferAttribute; col: THREE.BufferAttribute; n: number; from: number; to: number }[] = [];
  constructor(parent: THREE.Object3D, mobile: boolean) {
    for (const [size, from, to, n] of [[22, 0, 0.16, 14], [46, 0.1, 0.42, 16], [92, 0.34, 1, 22]] as const) {
      const k = mobile ? Math.ceil(n * 0.6) : n, g = new THREE.BufferGeometry(), at = new THREE.BufferAttribute(new Float32Array(k * 3), 3).setUsage(THREE.DynamicDrawUsage), col = new THREE.BufferAttribute(new Float32Array(k * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute("position", at); g.setAttribute("color", col);
      const p = new THREE.Points(g, new THREE.PointsMaterial({ size, map: soft(), vertexColors: true, transparent: true, depthWrite: false })); p.frustumCulled = false; p.renderOrder = 5; p.name = "war's smoke"; parent.add(p); this.layers.push({ p, at, col, n: k, from, to });
    }
  }
  update(x: number, y: number, z: number, since: number, t: number, windX: number, windZ: number): void {
    const fade = Math.min(1, since / 8) * Math.max(0, Math.min(1, (900 - since) / 200)); for (const l of this.layers) {
      l.p.visible = fade > 0.01; if (!l.p.visible) continue; const span = l.to - l.from, day = 1; for (let i = 0; i < l.n; i++) {
        const u = l.from + ((i / l.n + t / 62 / span) % 1) * span, h = 430 * u ** 0.85, a = i * 2.4 + 3 * u, w = 5 + 58 * u, lean = 34 * u ** 1.3; l.at.setXYZ(i, x + Math.sin(a) * w * 0.55 + windX * lean, y + 4 + h, z + Math.cos(a) * w * 0.55 + windZ * lean);
        const e = Math.min(1, (u - l.from) / span * 6, (l.to - u) / span * 4), hot = Math.max(0, 1 - u * 26), c = 0.035 + 0.1 * u; l.col.setXYZW(i, (c + 1.5 * hot) * day, c + 0.5 * hot, c + 0.12 * hot, fade * e * (0.8 - 0.5 * u)); }
      l.at.needsUpdate = l.col.needsUpdate = true;
    }
  }
  hide(): void { for (const l of this.layers) l.p.visible = false; }
}
