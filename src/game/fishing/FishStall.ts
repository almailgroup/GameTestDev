import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Player } from "../../engine/player/Player";
import { join, kd, T, type Text } from "../services/text";
import type { Extra } from "../services/live/extras";
import { FISH, FISH_IDS, longOf, perKilo, ROD_FILS, worthOf, type Caught, type FishId } from "./fish";
import { FishMesh } from "./fishShape";

/**
 * A stall by each fish market where a man buys what's been caught, at the day's prices, and sells rods: a table with ice and a scale on it, the
 * rods stood in their rack beside it. What he's just been sold lies on the ice.
 */
export interface StallWorld {
  scene: THREE.Object3D; player: Player; /** where they are, and which way whoever keeps one looks */ stalls: readonly { x: number; z: number; yaw: number }[];
  ready(x: number, z: number): boolean; ground(x: number, z: number): number; solid(at: THREE.Vector3, yaw: number, w: number, h: number, d: number): () => void;
  come(at: { x: number; z: number }, face: number): Extra | null; tell(t: Text): void; toast(t: Text): void; prompt(key: string, p: { text: Text; at: () => { x: number; z: number }; r: number; act: () => void } | null): void;
  day(): number; hour(): number; catch(): readonly Caught[]; sold(): Caught[]; rods(): number; rod(): void; pay(what: Text, fils: number): Text | null; earn(what: Text, fils: number): void;
}
const paint = (g: THREE.BufferGeometry, hex: string): THREE.BufferGeometry => { const c = new THREE.Color(hex), h = g.index ? g.toNonIndexed() : g, n = h.getAttribute("position").count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } h.setAttribute("color", new THREE.BufferAttribute(a, 3)); h.deleteAttribute("uv"); return h; };
const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: string): THREE.BufferGeometry => paint(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), hex);
/** The table, facing +z (he's behind it), the scale at one end, the rack of rods at the other. */
function stallGeometry(): THREE.BufferGeometry {
  const p: THREE.BufferGeometry[] = [box(1.9, 0.04, 0.78, 0, 0.82, 0, "#e9edec"), box(1.86, 0.34, 0.02, 0, 0.48, 0.37, "#2a6a9c"), box(1.86, 0.05, 0.022, 0, 0.7, 0.372, "#f3f1e6")];
  for (const x of [-0.88, 0.88]) for (const z of [-0.33, 0.33]) p.push(box(0.045, 0.82, 0.045, x, 0, z, "#8b9296"));
  // the tray of ice
  p.push(box(1.16, 0.09, 0.62, -0.28, 0.86, 0.02, "#c9d3d6"), box(1.1, 0.02, 0.56, -0.28, 0.945, 0.02, "#dcebef")); let s = 11; const r = (): number => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 90; i++) { const e = 0.018 + 0.018 * r(); p.push(paint(new THREE.IcosahedronGeometry(e, 0).scale(1, 0.7, 1).rotateY(r() * 6).rotateX(r() * 6).translate(-0.28 + (r() - 0.5) * 1.06, 0.963 + 0.008 * r(), 0.02 + (r() - 0.5) * 0.52), r() < 0.5 ? "#e6f2f5" : "#cfe1e7")); }
  // the scale: its body, its pan, its face
  p.push(box(0.26, 0.09, 0.26, 0.6, 0.86, 0.02, "#3a4347"), paint(new THREE.CylinderGeometry(0.17, 0.15, 0.022, 18).translate(0.6, 0.975, 0.03), "#c2cacd"), box(0.19, 0.06, 0.012, 0.6, 0.875, -0.115, "#b9d9c4"));
  // the rack: two rails on two posts, and the rods in it, butts down
  for (const x of [1.16, 1.96]) p.push(box(0.05, 1.12, 0.05, x, 0, -0.02, "#7a5d3e")); p.push(box(0.86, 0.05, 0.09, 1.56, 1.02, -0.02, "#8d6b47"), box(0.86, 0.05, 0.16, 1.56, 0.1, 0.0, "#8d6b47")); const c = ["#1d3a4a", "#5a1f1c", "#26343d", "#20402e", "#3b3a3c"];
  for (let i = 0; i < 5; i++) { const x = 1.24 + i * 0.16, tilt = 0.03 * (i - 2), m = new THREE.Matrix4().makeRotationZ(-tilt).setPosition(x, 0.14, 0.05), put = (g: THREE.BufferGeometry, hex: string): void => { p.push(paint(g.applyMatrix4(m), hex)); }; put(new THREE.CylinderGeometry(0.0145, 0.0155, 0.34, 8).translate(0, 0.17, 0), "#8a6a45"); put(new THREE.CylinderGeometry(0.013, 0.013, 0.16, 8).translate(0, 0.42, 0), "#17191b"); put(new THREE.CylinderGeometry(0.0085, 0.0135, 0.2, 8).translate(0, 0.6, 0), "#8a6a45"); put(new THREE.CylinderGeometry(0.0018, 0.0078, 1.5, 6).translate(0, 1.42, 0), c[i]!); for (const [h, e] of [[0.95, 0.014], [1.3, 0.01], [1.62, 0.0075], [1.9, 0.0055], [2.16, 0.004]] as const) put(new THREE.TorusGeometry(e, 0.0013, 4, 8).rotateX(Math.PI / 2).translate(0, h, 0.012 + e), "#b9bfc4"); put(new THREE.SphereGeometry(0.026, 10, 7).translate(0, 0.42, 0.075), "#2f3539"); put(new THREE.CylinderGeometry(0.021, 0.021, 0.04, 10).translate(0, 0.47, 0.075), "#cfe0cc"); }
  // the board over it on two poles
  p.push(box(1.92, 0.495, 0.012, 0, 1.8125, -0.343, "#1a5387"));
  for (const x of [-0.92, 0.92]) p.push(paint(new THREE.CylinderGeometry(0.016, 0.016, 2.3, 7).translate(x, 1.15, -0.36), "#8b9296")); const g = mergeGeometries(p)!; g.computeVertexNormals(); return g;
}
function board(): THREE.Mesh {
  const c = document.createElement("canvas"); c.width = 512; c.height = 128; const g = c.getContext("2d")!; g.fillStyle = "#1d5f99"; g.fillRect(0, 0, 512, 128); g.strokeStyle = "#f3f1e6"; g.lineWidth = 5; g.strokeRect(8, 8, 496, 112); g.fillStyle = "#ffffff"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = "700 40px Tahoma, Arial, sans-serif"; g.direction = "rtl"; g.fillText("نشتري السمك · عدة حداق", 256, 46); g.direction = "ltr"; g.font = "600 30px Tahoma, Arial, sans-serif"; g.fillText("We buy fish · Rods and line", 256, 92);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; const m = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.475), new THREE.MeshStandardMaterial({ map, roughness: 0.7 })); m.position.set(0, 2.06, -0.335); return m;
}
const NEAR = 75, P = new THREE.Vector3();
interface Stall { x: number; z: number; yaw: number; root: THREE.Group | null; off: (() => void) | null; who: Extra | null; wait: number; fish: FishMesh[] }
export class FishStalls {
  private readonly all: Stall[]; private lookIn = 0; private shape: THREE.BufferGeometry | null = null; private paintwork: THREE.MeshStandardMaterial | null = null; private said = 0; private was: Stall | null = null; private greeted = -99; private clock = 0;
  constructor(private readonly o: StallWorld) { this.all = o.stalls.map(s => ({ ...s, root: null, off: null, who: null, wait: 0, fish: [] })); }
  /** open from the first catch of the morning till late */
  private get open(): boolean { const h = this.o.hour(); return h > 4 && h < 23; }
  update(dt: number, free: boolean): void {
    this.clock += dt; if ((this.lookIn -= dt) > 0) return; const late = 0.25 - this.lookIn; this.lookIn = 0.25; const { o } = this, me = o.player.character.root.position; let by: Stall | null = null;
    for (const s of this.all) {
      const d = Math.hypot(s.x - me.x, s.z - me.z); if (d > NEAR * 1.4) { this.pack(s); continue; } if (!s.root) { if (d > NEAR || !o.ready(s.x, s.z)) continue; this.lay(s); }
      s.wait -= late; if (this.open && !(s.who?.here) && s.wait <= 0) { s.wait = 3; const b = this.behind(s); s.who = o.come(b, s.yaw); s.who?.stand(s.yaw); } else if (!this.open && s.who) { s.who.leave(); s.who = null; }
      if (s.who?.here && d < 3.2) by = s;
    }
    if (by && by !== this.was && this.clock - this.greeted > 40) { this.greeted = this.clock; this.hello(); } this.was = by; this.offer(by && free ? by : null);
  }
  private behind(s: Stall): { x: number; z: number } { return { x: s.x - Math.sin(s.yaw) * 0.85, z: s.z - Math.cos(s.yaw) * 0.85 }; }
  private lay(s: Stall): void {
    const { o } = this; this.shape ??= stallGeometry(); this.paintwork ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }); const y = o.ground(s.x, s.z), g = s.root = new THREE.Group(), m = new THREE.Mesh(this.shape, this.paintwork); m.castShadow = m.receiveShadow = true; g.add(m, board()); g.position.set(s.x, y, s.z); g.rotation.y = s.yaw; g.name = "fish stall"; o.scene.add(g);
    const c = Math.cos(s.yaw), n = Math.sin(s.yaw), a = o.solid(P.set(s.x, y, s.z), s.yaw, 1.9, 0.95, 0.78), b = o.solid(P.set(s.x + 1.56 * c, y, s.z - 1.56 * n), s.yaw, 0.86, 1.1, 0.2); s.off = () => { a(); b(); };
    // (what's come in this morning: some of what's about at this time of year)
    const day = Math.floor(o.day()), ids = FISH_IDS.filter(i => i !== "chim"); for (let i = 0; i < 4; i++) { const id = ids[(day * 3 + i * 4 + Math.round(s.x)) % ids.length] ?? "hamour"; this.put(s, { id, kg: FISH[id].kg[1] * (0.7 + 0.12 * i) }); }
  }
  private pack(s: Stall): void { if (!s.root) return; s.root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.geometry !== this.shape && !m.name) { m.geometry.dispose(); const w = m.material as THREE.MeshStandardMaterial; w.map?.dispose(); w.dispose(); } }); for (const f of s.fish) f.dispose(); s.fish.length = 0; s.root.removeFromParent(); s.root = null; s.off?.(); s.off = null; s.who?.leave(); s.who = null; }
  /** one more on the ice: the row moves up, and the oldest is sold */
  private put(s: Stall, c: Caught): void { const f = new FishMesh(c.id, Math.min(0.72, longOf(c) / 100)); s.root!.add(f.mesh); s.fish.unshift(f); while (s.fish.length > 5) s.fish.pop()!.dispose(); s.fish.forEach((q, i) => { q.mesh.position.set(-0.76 + i * 0.235, 0.995, 0.3 - 0.05 * (i % 2)); q.mesh.rotation.set(0, 0.14 - 0.09 * (i % 3), Math.PI / 2, "YXZ"); q.flex(0.06 * (i % 2)); }); }

  private hello(): void { const { o } = this, day = o.day(), best = (["hamour", "zubaidi", "sobaity", "nuwaibi"] as FishId[]).map(id => ({ id, k: perKilo(id, day) / FISH[id].fils })).sort((a, b) => b.k - a.k)[0]!; o.tell(join(FISH[best.id].name, T(` is at ${(perKilo(best.id, day) / 1000).toFixed(3)} a kilo today`, ` اليوم الكيلو بـ ${(perKilo(best.id, day) / 1000).toFixed(3)}`))); }
  private offer(s: Stall | null): void {
    const { o } = this, front = s && { x: s.x + Math.sin(s.yaw) * 0.6, z: s.z + Math.cos(s.yaw) * 0.6 }, n = o.catch().length; if (!s || !front) { o.prompt("fish-stall", null); return; }
    if (n) { const day = o.day(), fils = worthOf(o.catch(), day); o.prompt("fish-stall", { text: join(n === 1 ? T("Sell your fish, ", "بيع السمجة، ") : T(`Sell your ${n} fish, `, `بيع ${n} سمجات، `), kd(fils)), at: () => front, r: 3, act: () => { o.prompt("fish-stall", null); const all = o.sold(), v = worthOf(all, day); if (!all.length) return; o.player.manners.start("give", 1.4); s.who?.give(); for (const c of all.slice(-5)) this.put(s, c); o.earn(T("Fish market", "سوق السمك"), v); o.tell(THANKS[this.said++ % THANKS.length]!); } }); }
    else if (!o.rods()) o.prompt("fish-stall", { text: join(T("Buy a rod, ", "اشتر سنارة، "), kd(ROD_FILS)), at: () => front, r: 3, act: () => { const no = o.pay(T("Fishing rod", "سنارة"), ROD_FILS); if (no) { o.toast(no); return; } o.prompt("fish-stall", null); o.rod(); s.who?.give(); o.player.manners.start("give", 1.4); o.tell(T("Good luck. Dawn and sunset are best", "بالتوفيق. الفجر والمغرب أحسن وقت")); } });
    else o.prompt("fish-stall", null);
  }
}
const THANKS = [T("Fresh. God bless your hands", "طازج. تسلم إيدك"), T("Good fish. Come again", "سمج زين. حياك مرة ثانية"), T("That'll go before noon", "هذا يخلص قبل الظهر")];
