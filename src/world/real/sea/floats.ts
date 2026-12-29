import * as THREE from "three";
import { LAYER_STATIC, type PhysicsWorld, type V3 } from "../../../engine/physics/PhysicsWorld";
import { Kit } from "../../kit/Kit";
import { BERTHS, DOCK, type Float } from "./moorings";

/** The jet skis' own docks: a run of steps down from the pier's edge to a low deck by the water, held by two piles, with fenders on its outer side. Drawn, and stood on, near the player. */
const W = 0.62, WOOD = "#8a6f52", WOOD2 = "#7a6047", SIDE = "#dcdcd4", PILE = "#4b4c4b", STEEL = "#c9ced1";
/** the steps' treads: how high each is, and how far out it goes */
export function treads(f: Float): { y: number; from: number; to: number }[] { const n = Math.max(1, Math.round((f.top - DOCK.top) / 0.22) - 1), out = []; for (let i = 0; i < n; i++) out.push({ y: f.top - (f.top - DOCK.top) * (i + 1) / (n + 1), from: DOCK.from * i / n, to: DOCK.from * (i + 1) / n }); return out; }
/** its solids: each a box, the float's own frame (x along the pier, y over the sea, z out from its edge) */
export function floatSolids(f: Float): { pos: V3; size: V3 }[] {
  const out = [{ pos: { x: 0, y: DOCK.top - 0.3, z: (DOCK.from + DOCK.to) / 2 }, size: { x: DOCK.half * 2, y: 0.6, z: DOCK.to - DOCK.from } }]; for (const t of treads(f)) out.push({ pos: { x: 0, y: t.y / 2 - 0.05, z: (t.from + t.to) / 2 }, size: { x: W * 2, y: t.y + 0.1, z: t.to - t.from } });
  for (const s of [-1, 1]) out.push({ pos: { x: s * (DOCK.half - 0.16), y: 0.6, z: DOCK.from + 0.12 }, size: { x: 0.2, y: 3, z: 0.2 } }); return out;
}
function draw(k: Kit, f: Float): void {
  const D = DOCK.to - DOCK.from, mid = (DOCK.from + DOCK.to) / 2, n = 11, w = D / n; k.box(0, DOCK.top - 0.2, mid, DOCK.half * 2, 0.3, D, SIDE); k.box(0, DOCK.top - 0.52, mid, DOCK.half * 2 - 0.2, 0.36, D - 0.2, PILE);
  for (let i = 0; i < n; i++) k.box(0, DOCK.top - 0.022, DOCK.from + w * (i + 0.5), DOCK.half * 2 - 0.02, 0.045, w - 0.014, i % 3 === 1 ? WOOD2 : WOOD);
  for (const t of treads(f)) { const z = (t.from + t.to) / 2, d = t.to - t.from; k.box(0, t.y - 0.025, z, W * 2, 0.05, d + 0.03, WOOD); }
  // the stringers under the steps, and a rail down one side of them
  for (const s of [-1, 1]) k.beam(s * (W - 0.05), f.top - 0.2, 0.02, s * (W - 0.05), DOCK.top - 0.06, DOCK.from + 0.05, 0.07, STEEL, { tall: 0.2 });
  const r = W + 0.05; for (const z of [0.12, DOCK.from]) { const y = f.top + (DOCK.top - f.top) * (z / DOCK.from); k.cyl(-r, y - 0.15, z, 0.02, 1.1, STEEL, { seg: 7 }); } k.beam(-r, f.top + 0.95 - 0.12 * (f.top - DOCK.top) / DOCK.from, 0.12, -r, DOCK.top + 0.95, DOCK.from, 0.045, STEEL);
  for (const s of [-1, 1]) { const x = s * (DOCK.half - 0.16), z = DOCK.from + 0.12; k.cyl(x, -2.6, z, 0.09, 4.7, PILE, { seg: 9 }); k.cyl(x, 2.1, z, 0.1, 0.07, SIDE, { seg: 9, top: 0.03 }); k.cyl(x * 0.62, DOCK.top - 0.36, DOCK.to + 0.06, 0.06, 0.34, "#e8e6df", { seg: 8 }); k.box(x * 0.55, DOCK.top + 0.03, DOCK.to - 0.16, 0.2, 0.04, 0.05, STEEL); k.box(x * 0.55, DOCK.top + 0.01, DOCK.to - 0.16, 0.06, 0.05, 0.05, STEEL); }
}

export class Floats {
  private readonly all = BERTHS.filter(b => b.float).map(b => ({ f: b.float!, mesh: null as THREE.Mesh | null, body: null as ReturnType<PhysicsWorld["addBox"]> | null }));
  constructor(private readonly scene: THREE.Object3D, private readonly world: PhysicsWorld, private readonly material: THREE.Material, private readonly reach: number) {}
  /** True: one was made. */
  update(x: number, z: number): boolean {
    // (one drawn a frame, at most)
    let one = true;
    for (const a of this.all) {
      const d = Math.hypot(a.f.x - x, a.f.z - z), near = d < this.reach;
      if (near && !a.mesh) { if (!one) continue; one = false; const m = a.mesh = new THREE.Mesh(Kit.geometry(k => draw(k, a.f)), this.material); m.position.set(a.f.x, 0, a.f.z); m.rotation.y = a.f.yaw; m.castShadow = m.receiveShadow = true; m.name = "float"; this.scene.add(m); m.updateMatrixWorld(); m.matrixAutoUpdate = false; a.body = this.world.addBoxes(floatSolids(a.f).map(s => ({ ...inWorld(a.f, s.pos), size: s.size, yaw: a.f.yaw })), { motion: "static", layer: LAYER_STATIC, friction: 0.9 }); }
      else if (!near && a.mesh && d > this.reach + 40) { a.mesh.removeFromParent(); a.mesh.geometry.dispose(); a.mesh = null; this.world.remove(a.body!); a.body = null; }
    } return !one;
  }
}
function inWorld(f: Float, p: V3): { pos: V3 } { const s = Math.sin(f.yaw), c = Math.cos(f.yaw); return { pos: { x: f.x + c * p.x + s * p.z, y: p.y, z: f.z - s * p.x + c * p.z } }; }
