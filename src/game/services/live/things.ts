import * as THREE from "three";
import type { PhysicsWorld } from "../../../engine/physics/PhysicsWorld";
import { CAR_SPOTS, unparkCars } from "../../../world/env/carSpots";
import type { NightLights } from "../../../world/env/NightLights";
import { PROP_SPOTS } from "../../../world/env/propSpots";
import { SOUND_SPOTS, type SoundKind, type SoundSpot } from "../../../world/env/soundSpots";
import { Kit, type KitSolid } from "../../../world/kit/Kit";
import { animalMaterial, catShape, POSE, withAnim } from "../../../world/life/animals";
import type { Spot } from "../world";

/**
 * Things set down in the world for a service: a camp's tent, fire and generator, a job's parcel, an
 * event's stage. Built with the Kit as everything else is (so close by they're the prop layer's real
 * models, lit by the same night), solid, heard, and taken away again without a trace.
 */
export interface ThingsWorld {
  scene: THREE.Scene;
  physics: Pick<PhysicsWorld, "addBoxes" | "remove">;
  lamps: Pick<NightLights, "addGroup" | "removeGroup"> | null;
  /** the ground there, as it's drawn */
  floorAt: (x: number, z: number) => number;
  /** a car standing there (a model in play), or null */
  car: () => { model: string; variant: number } | null;
}
interface Thing { kit: Kit; body: ReturnType<PhysicsWorld["addBoxes"]> | null; lamps: string; sounds: SoundSpot[]; flame: THREE.Mesh | null; own: THREE.Mesh | null; seed: number }
type V3 = [number, number, number];
type Draw = (k: Kit, on: { light(x: number, y: number, z: number): void; sound(kind: SoundKind): void; flame(y: number, size: number): void; ground(x: number, z: number): number }) => void;

const RED = "#a5281f", BLACK = "#2a2522", WHITE = "#e9e2d2", WOOD = "#6a5038", STEEL = "#8d9498", WARM = "#ffd9a0";
/** a thin round thing between two points */
const pole = (k: Kit, a: V3, b: V3, thick: number, col: string) => k.beam(a[0], a[1], a[2], b[0], b[1], b[2], thick, col);

const chair: Draw = k => k.prop("chair", 0, 0, 0, 0, 0.86, 0, () => {
  k.box(0, 0.4, 0, 0.5, 0.05, 0.48, "#eeece4");
  k.box(0, 0.45, -0.24, 0.5, 0.42, 0.04, "#eeece4");
  for (const x of [-0.22, 0.22]) for (const z of [-0.2, 0.2]) k.box(x, 0, z, 0.04, 0.4, 0.04, "#e2e0d8");
});
const generator: Draw = (k, on) => {
  k.prop("generator", 0, 0, 0, Math.PI / 2, [1.7, 1.1, 0.85], 0, () => k.box(0, 0, 0, 0.85, 1.05, 1.7, "#c9a53a"));
  k.solid(0, 0, 0.9, 1.75, 0, 1.1);
  k.box(0.75, 0, 0.5, 0.18, 0.42, 0.32, "#b3261e");
  void on;
};
const fire: Draw = k => {
  // (a ring of stones, the wood laid across, the ash under it, and a dallah by it keeping warm)
  k.cyl(0, 0, 0, 0.62, 0.04, "#3a332c", { seg: 12 });
  for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; k.box(Math.sin(a) * 0.68, 0, Math.cos(a) * 0.68, 0.24, 0.17 + (i % 3) * 0.03, 0.2, i % 2 ? "#a08d72" : "#8d7b63", { yaw: a }); }
  for (const a of [0.4, 1.5, 2.6]) pole(k, [-Math.cos(a) * 0.45, 0.1, -Math.sin(a) * 0.45], [Math.cos(a) * 0.45, 0.19, Math.sin(a) * 0.45], 0.1, "#4a3828");
  k.cyl(0.95, 0, 0.35, 0.1, 0.17, "#c8a13c", { seg: 8, top: 0.06, });
  k.cyl(0.95, 0.17, 0.35, 0.06, 0.1, "#c8a13c", { seg: 8, top: 0.02 });
};
/** strings of bulbs round a square of poles, `half` across */
const strings = (k: Kit, half: number, high: number, lit: boolean, light: (x: number, y: number, z: number) => void) => {
  const at: V3[] = [[-half, high, -half], [half, high, -half], [half, high, half], [-half, high, half]];
  for (const p of at) { pole(k, [p[0], 0, p[2]], p, 0.07, STEEL); if (lit) light(p[0] * 0.8, high - 0.3, p[2] * 0.8); }
  for (let i = 0; i < 4; i++) {
    const a = at[i]!, b = at[(i + 1) % 4]!;
    let was: V3 = a;
    for (let j = 1; j <= 10; j++) {
      const t = j / 10, p: V3 = [a[0] + (b[0] - a[0]) * t, high - 0.5 * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
      pole(k, was, p, 0.02, "#1f1f22");
      if (j < 10) k.ball(p[0], p[1] - 0.09, p[2], 0.05, WARM, { seg: 5, ...(lit ? { night: 1 } : {}) });
      was = p;
    }
  }
};

const DRAW: Record<string, Draw> = {
  tent: k => {
    k.prop("tent", 0, 0, 0, 0, [12.6, 3.5, 9], 0, () => { k.box(0, 0, 0, 9.6, 1.9, 6.1, BLACK); k.roof(0, 1.9, 0, 9.6, 1.4, 6.1, BLACK, { yaw: Math.PI / 2 }); });
    k.solid(0, -0.4, 9.4, 5.2, 0, 2.6);
  },
  fire, "fire-lit": (k, on) => { fire(k, on); on.sound("fire"); on.flame(0.12, 1); on.light(0, 1.1, 0); },
  // (laid on the sand as the sand lies)
  rug: (k, on) => {
    const W = 4.4, D = 2.6, n = 6, m = 4, y = (i: number, j: number) => on.ground((i / n - 0.5) * W, (j / m - 0.5) * D) + 0.035;
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
      const x0 = (i / n - 0.5) * W, x1 = ((i + 1) / n - 0.5) * W, z0 = (j / m - 0.5) * D, z1 = ((j + 1) / m - 0.5) * D;
      k.quad([x0, y(i, j + 1), z1], [x1, y(i + 1, j + 1), z1], [x1, y(i + 1, j), z0], [x0, y(i, j), z0], i === 0 || i === n - 1 ? BLACK : j === 0 || j === m - 1 ? RED : (i + j) % 2 ? "#8f2a22" : RED);
    }
    for (let i = 0; i < 5; i++) { const x = (i / 4 - 0.5) * (W - 0.8); k.box(x, on.ground(x, -D / 2 + 0.25) + 0.04, -D / 2 + 0.25, 0.7, 0.34, 0.22, i % 2 ? WHITE : RED); }
  },
  chairs: chair, chair, generator, "generator-on": (k, on) => { generator(k, on); on.sound("generator"); },
  tank: k => {
    k.prop("tank", 0, 0.5, 0, 0, [1.3, 1.5, 1.3], 0, () => k.cyl(0, 0.5, 0, 0.65, 1.4, "#e9e6dc", { seg: 8 }));
    for (const x of [-0.45, 0.45]) for (const z of [-0.45, 0.45]) k.box(x, 0, z, 0.08, 0.5, 0.08, STEEL);
    k.box(0, 0.44, 0, 1.1, 0.06, 1.1, STEEL);
    k.solid(0, 0, 1.2, 1.2, 0, 2);
  },
  lights: k => strings(k, 5.2, 2.9, false, () => {}), "lights-on": (k, on) => strings(k, 5.2, 2.9, true, on.light),
  parcel: k => {
    k.box(0, 0, 0, 0.46, 0.34, 0.36, "#b98d58");
    k.box(0, 0.341, 0, 0.47, 0.006, 0.07, "#e3d3b4"); k.box(0, 0, 0, 0.08, 0.342, 0.365, "#e3d3b4");
    k.box(0.02, 0.345, -0.02, 0.3, 0.22, 0.26, "#a97c4a", { yaw: 0.3 });
  },
  // ---- an event's ----
  // (a low stage, its back cloth, two stacks of speakers and a bar of lamps over it: it faces +z)
  stage: (k, on) => {
    k.box(0, 0, 0, 8, 0.7, 5, "#2b2d31");
    k.box(0, 0.7, -2.4, 8, 3, 0.1, "#7a1f2b", { night: 0.25 });
    for (const x of [-4.6, 4.6]) { k.box(x, 0, 1.6, 0.9, 2.1, 0.8, "#17181b"); for (const y of [0.35, 1.05, 1.7]) k.cyl(x, y, 2.0, 0.26, 0.03, "#3c3f45", { axis: "z", seg: 10 }); pole(k, [x, 0, -2.2], [x, 4.3, -2.2], 0.12, STEEL); }
    pole(k, [-4.6, 4.3, -2.2], [4.6, 4.3, -2.2], 0.12, STEEL);
    for (let i = 0; i < 6; i++) { const x = -3.8 + i * 1.52; k.ball(x, 4.1, -2.1, 0.14, ["#ff9a4a", "#ffd9a0", "#7fc4ff"][i % 3]!, { seg: 6, night: 1 }); }
    for (const x of [-2.6, 0, 2.6]) on.light(x, 3.9, 0.5);
    pole(k, [0, 0.7, 1.4], [0, 2.15, 1.4], 0.03, "#17181b"); k.ball(0, 2.2, 1.42, 0.06, "#3c3f45", { seg: 5 });
    k.solid(0, 0, 8, 5, 0, 0.7); k.solid(0, -2.4, 8, 0.2, 0.7, 3.7);
    for (const x of [-4.6, 4.6]) k.solid(x, 1.6, 0.9, 0.8, 0, 2.1);
  },
  // (a table under an awning, its goods laid out)
  stall: (k, on) => {
    k.prop("market", 0, 0, 0, 0, 2.7, Math.floor(on.ground(0, 0) * 100), () => { pole(k, [0, 0, 0], [0, 2.5, 0], 0.07, WOOD); k.roof(0, 2.2, 0, 3, 0.5, 3, WHITE); }, "#b23a2f");
    k.box(0, 0, 0.9, 2.2, 0.8, 0.8, WOOD); k.box(0, 0.8, 0.9, 2.3, 0.04, 0.9, WHITE);
    for (let i = 0; i < 6; i++) k.box(-0.85 + i * 0.34, 0.84, 0.9 + (i % 2) * 0.2 - 0.1, 0.22, 0.1 + (i % 3) * 0.05, 0.22, ["#c8a13c", "#8f2a22", "#3f6b8c", "#d9a441", "#4f7a5c", "#a5541f"][i]!);
    on.light(0, 2.1, 0.9);
    k.solid(0, 0.9, 2.2, 0.8, 0, 0.85);
  },
  // (a screen on legs, lit)
  screen: (k, on) => {
    for (const x of [-2.6, 2.6]) k.box(x, 0, 0, 0.14, 4.3, 0.14, STEEL);
    k.box(0, 1.5, 0, 5.4, 2.9, 0.12, "#17181b"); k.box(0, 1.6, 0.07, 5.1, 2.7, 0.02, "#b9cfe6", { always: 0.75 });
    on.light(0, 2.6, 2); k.solid(0, 0, 5.4, 0.3, 0, 4.3);
  },
  lamps: (k, on) => strings(k, 6.5, 3.4, true, on.light),
};
export const THINGS: readonly string[] = [...Object.keys(DRAW), "car", "cat"];

const FLAME = ["#ff5a1a", "#ff8a1a", "#ffc23a"];
let flames: THREE.BufferGeometry | null = null;
/** the fire's flames, about their foot, to be stretched and turned as they burn */
const flameShape = () => flames ??= Kit.geometry(k => {
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4, r = i < 4 ? 0.2 : 0.09, h = 0.45 + (i * 37 % 10) * 0.05, x = Math.sin(a) * r, z = Math.cos(a) * r, w = 0.11, col = FLAME[i % 3]!;
    for (let s = 0; s < 4; s++) {
      const p = s / 4 * Math.PI * 2, q = (s + 1) / 4 * Math.PI * 2, A: V3 = [x + Math.cos(p) * w, h * 0.3, z + Math.sin(p) * w], B: V3 = [x + Math.cos(q) * w, h * 0.3, z + Math.sin(q) * w];
      k.tri(A, [x * 0.5, h, z * 0.5], B, col, { always: 1, both: true }); k.tri(B, [x, 0, z], A, col, { always: 1, both: true });
    }
  }
});
let catGeo: THREE.BufferGeometry | null = null, catMat: THREE.Material | null = null;

export class Things {
  private readonly all = new Map<string, Thing>();
  private t = 0;
  constructor(private readonly o: ThingsWorld) {}
  get count(): number { return this.all.size; }

  show(key: string, what: string, at: Spot & { yaw: number }): void {
    if (this.all.has(key)) return;
    const { o } = this, y = o.floorAt(at.x, at.z), solids: KitSolid[] = [], lamps: number[] = [], sounds: SoundSpot[] = [];
    const kit = new Kit(`service ${key}`, s => solids.push(s), 1e9, [at.x, at.z]), c = Math.cos(at.yaw), s = Math.sin(at.yaw);
    const thing: Thing = { kit, body: null, lamps: "", sounds, flame: null, own: null, seed: this.all.size * 1.7 };
    const draw = DRAW[what];
    if (draw) kit.place(at.x, y, at.z, at.yaw, () => draw(kit, {
      light: (x, h, z) => { lamps.push(at.x + x * c + z * s, y + h, at.z - x * s + z * c); },
      sound: kind => { sounds.push({ kind, x: at.x, y: y + 0.4, z: at.z }); },
      flame: (h, size) => { const m = thing.flame = new THREE.Mesh(flameShape(), Kit.material()); m.name = "flames"; m.position.set(at.x, y + h, at.z); m.scale.setScalar(size); o.scene.add(m); },
      ground: (x, z) => o.floorAt(at.x + x * c + z * s, at.z - x * s + z * c) - y,
    }));
    else if (what === "car") {
      const m = o.car();
      if (m) { kit.vehicle(m.model, m.variant, at.x, y, at.z, at.yaw); solids.push({ x: at.x, z: at.z, w: 1.9, d: 4.6, y0: y, y1: y + 1.45, yaw: at.yaw }); }
    } else if (what === "cat") {
      if (!catGeo) { catGeo = catShape(); withAnim(catGeo, 1).setXYZW(0, 0.3, 0, POSE.lie, 0); catMat = animalMaterial({ hip: 0.17, stride: 0.55, cadence: 1.6, stretch: 0.55 }); }
      const m = new THREE.InstancedMesh(catGeo, catMat!, 1);
      m.setMatrixAt(0, new THREE.Matrix4().makeRotationY(at.yaw).setPosition(at.x, y, at.z));
      m.setColorAt(0, new THREE.Color("#e0a060"));
      m.frustumCulled = false; m.castShadow = true; m.name = "lost cat";
      o.scene.add(thing.own = m);
    }
    o.scene.add(kit.build());
    if (solids.length) thing.body = o.physics.addBoxes(solids.map(b => ({ size: { x: b.w, y: b.y1 - b.y0, z: b.d }, pos: { x: b.x, y: (b.y0 + b.y1) / 2, z: b.z }, yaw: b.yaw })));
    // (little bulbs on a wire are no floodlight; a fire or a stall has only itself to light the sand by)
    if (lamps.length && o.lamps) { thing.lamps = `service ${key}`; o.lamps.addGroup(thing.lamps, lamps, () => y, what === "lights-on" ? "post" : "deck"); }
    if (sounds.length) { SOUND_SPOTS.list.push(...sounds); SOUND_SPOTS.version++; }
    this.all.set(key, thing);
  }

  hide(key: string): void {
    const t = this.all.get(key);
    if (!t) return;
    this.all.delete(key);
    const { o } = this, g = t.kit.group;
    g.removeFromParent();
    g.traverse(m => { if ((m as THREE.Mesh).isMesh) (m as THREE.Mesh).geometry.dispose(); });
    if (t.body) o.physics.remove(t.body);
    if (t.lamps) o.lamps?.removeGroup(t.lamps);
    t.flame?.removeFromParent();
    if (t.own) { t.own.removeFromParent(); (t.own as THREE.InstancedMesh).dispose(); }
    // (what it wrote down for the other layers, forgotten)
    const list = PROP_SPOTS.list, n = list.length;
    let k = 0;
    for (const p of list) if (p.owner !== g) list[k++] = p;
    if (k < n) { list.length = k; PROP_SPOTS.version++; }
    if (CAR_SPOTS.list.some(c => c.owner === g)) unparkCars(c => c.owner === g);
    if (t.sounds.length) { SOUND_SPOTS.list = SOUND_SPOTS.list.filter(x => !t.sounds.includes(x)); SOUND_SPOTS.version++; }
  }

  /** The fires burn (each frame; nothing to do when none's lit). */
  update(dt: number): void {
    if (!this.all.size) return;
    this.t += dt;
    for (const { flame: f, seed } of this.all.values()) {
      if (!f) continue;
      const t = this.t + seed;
      f.scale.y = 1 + 0.16 * Math.sin(t * 9.1) + 0.11 * Math.sin(t * 14.7 + 1);
      f.rotation.set(0.05 * Math.sin(t * 5.3), 0.35 * Math.sin(t * 2.1), 0.06 * Math.sin(t * 6.7 + 2));
    }
  }
}
