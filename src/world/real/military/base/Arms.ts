/**
 * The weapons on Al-Bariq's racks and trolleys, and the launchers in their earth walls (where: racks.ts): the air force's own models
 * (../jetModel.ts), fetched the first time you're near enough to see one. Each kind of weapon is one mesh drawn many times over;
 * a kind's drawn only with one of its beds close by. The launcher's shown whole from afar, its parts shared between all five.
 */
import * as THREE from "three";
import { loadPatriot, loadWeapons } from "../jetModel";
import type { WeaponId } from "../types";
import { LAUNCHERS, LYING, type Lying } from "./racks";
import { BASE, BATTERY, toWorldUV } from "./layout";
import type { KitSolid } from "../../../kit/Kit";

/** how far they're fetched and seen from, m: the weapons; the launchers */
const ARMS_LOAD = 420, ARMS_SEEN = 260, SAM_LOAD = 2600, SAM_SEEN = 2400;
const put = (u: number, v: number, y: number, turn: number, m: THREE.Matrix4): THREE.Matrix4 => { const [x, z] = toWorldUV(u, v); return m.makeRotationY(BASE.yaw + turn).setPosition(x, BASE.y + y, z); };

/** weapons that lie near one another: drawn, or not, together */
interface Heap { at: THREE.Vector3; r: number; list: Lying[]; group: THREE.Group | null }

/** a launcher in its place; `away`: something else stands there for it just now (its drill: ../SamRig.ts) */
export interface Sam { name: string; at: THREE.Vector3; group: THREE.Group | null; m: THREE.Matrix4; away: boolean }

export class Arms {
  readonly group = new THREE.Group();
  readonly stats = { weapons: 0, heaps: 0, drawn: 0, launchers: 0 };
  private readonly heaps: Heap[] = [];
  private readonly sams: Sam[] = [];
  private weapons: Map<WeaponId, THREE.Object3D> | null = null;
  private asked = 0;

  constructor(private readonly mobile: boolean) {
    this.group.name = "air base: arms"; this.group.matrixAutoUpdate = false;
    // (by the 60 m square they lie in)
    const by = new Map<string, Lying[]>();
    for (const l of LYING) { const k = `${Math.floor(l.u / 60)},${Math.floor(l.v / 60)}`; (by.get(k) ?? by.set(k, []).get(k)!).push(l); }
    for (const list of by.values()) {
      const box = new THREE.Box3(), p = new THREE.Vector3(); for (const l of list) { const [x, z] = toWorldUV(l.u, l.v); box.expandByPoint(p.set(x, BASE.y + l.y, z)); }
      this.heaps.push({ at: box.getCenter(new THREE.Vector3()), r: box.getSize(p).length() / 2 + 2.2, list, group: null });
    }
    for (const s of LAUNCHERS) { const m = put(s.at[0], s.at[1], 0, s.turn, new THREE.Matrix4()); this.sams.push({ name: s.name, away: false, at: new THREE.Vector3().setFromMatrixPosition(m), group: null, m }); }
    this.stats.heaps = this.heaps.length;
  }

  /** what's solid of the launchers (the racks' and the trolleys' own is the store's) */
  static solids(add: (s: KitSolid) => void): void {
    for (const b of BATTERY) if (b.what === "himars") for (const [z, w, d, h] of [[2.9, 2.6, 3.6, 2.9], [-1.1, 2.6, 5.2, 2.7]] as const) { const t = BASE.yaw + b.turn, [x, zz] = toWorldUV(b.u, b.v); add({ x: x + Math.sin(t) * z, z: zz + Math.cos(t) * z, w, d, y0: BASE.y, y1: BASE.y + h, yaw: t }); }
    for (const s of LAUNCHERS) for (const [z, w, d, h] of [[4.6, 2.9, 8, 3.1], [-4.2, 3.2, 8.6, 6.5]] as const) { const t = BASE.yaw + s.turn, [x, zz] = toWorldUV(s.at[0], s.at[1]); add({ x: x + Math.sin(t) * z, z: zz + Math.cos(t) * z, w, d, y0: BASE.y, y1: BASE.y + h, yaw: t }); }
  }

  launcher(name: string): Sam | undefined { return this.sams.find(s => s.name === name); }

  update(eye: THREE.Vector3): void {
    let drawn = 0;
    for (const h of this.heaps) {
      const d = h.at.distanceTo(eye) - h.r;
      if (d < ARMS_LOAD && !(this.asked & 1)) { this.asked |= 1; void loadWeapons().then(m => { this.weapons = m; }).catch(() => { this.asked &= ~1; }); }
      if (!h.group && this.weapons && d < ARMS_LOAD) { this.lay(h); }
      if (h.group) { h.group.visible = d < ARMS_SEEN; if (h.group.visible) drawn += h.group.children.length; }
    }
    for (const s of this.sams) {
      const d = s.at.distanceTo(eye);
      if (d < SAM_LOAD && !(this.asked & 2)) {
        this.asked |= 2;
        void loadPatriot().then(g => { for (const q of this.sams) { const c = g.clone(true); c.matrixAutoUpdate = false; c.matrix.copy(q.m); c.traverse(o => { o.castShadow = !this.mobile; o.receiveShadow = true; }); c.visible = false; q.group = c; this.group.add(c); c.updateMatrixWorld(true); this.stats.launchers++; } }).catch(() => { this.asked &= ~2; });
      }
      if (s.group) { s.group.visible = d < SAM_SEEN && !s.away; if (s.group.visible) drawn++; }
    }
    this.stats.drawn = drawn;
  }

  /** a heap's meshes: one for each part of each kind in it, as many times as it lies there */
  private lay(h: Heap): void {
    const g = h.group = new THREE.Group(); g.matrixAutoUpdate = false;
    const kinds = new Map<WeaponId, Lying[]>(), m = new THREE.Matrix4(), q = new THREE.Matrix4(), root = new THREE.Matrix4();
    for (const l of h.list) (kinds.get(l.what) ?? kinds.set(l.what, []).get(l.what)!).push(l);
    for (const [what, list] of kinds) {
      const model = this.weapons!.get(what); if (!model) continue;
      model.updateMatrixWorld(true); root.copy(model.matrixWorld).invert();
      // (its own middle at 0, whatever it's been parented to)
      model.traverse(o => {
        if (!(o instanceof THREE.Mesh)) return;
        const mesh = new THREE.InstancedMesh(o.geometry, o.material, list.length), own = new THREE.Matrix4().multiplyMatrices(root, o.matrixWorld), turn = new THREE.Matrix4().compose(new THREE.Vector3(), model.quaternion, model.scale);
        list.forEach((l, i) => mesh.setMatrixAt(i, q.multiplyMatrices(put(l.u, l.v, l.y, l.turn, m), turn).multiply(own)));
        mesh.castShadow = !this.mobile; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.computeBoundingSphere(); g.add(mesh);
      });
      this.stats.weapons += list.length;
    }
    this.group.add(g); g.updateMatrixWorld(true);
  }
}
