/**
 * The doors that open, in the buildings that are open and at their gates: houses' and flats' timber doors
 * and the lots' gates swing, shops' glass doors slide apart as you come up to them, roll-up shutters go up,
 * a lift's doors part. Shut, a door is solid; from the moment it starts to open there's nothing solid of it
 * (so it can never trap anybody), and it only shuts again once nobody's in the way. All of a kind are drawn
 * in one instanced call, whatever buildings they're in.
 */
import * as THREE from "three";
import { Layer } from "../blocks/textures";
import { doorTint, type BuiltDoor, type LeafKind } from "./build";
import { roomGeometry } from "./finish";
import { mat, Mesher, type Mat } from "./mesher";
import { leafMaterial } from "./material";

/** what the doors need of the physics */
export interface DoorPhysics {
  addBox(size: { x: number; y: number; z: number }, pos: { x: number; y: number; z: number }, o?: { friction?: number; layer?: number; rotation?: { x: number; y: number; z: number; w: number } }): unknown;
  remove(body: never): void;
}

/** a vehicle by the doors: its middle, its turn (three.js), its size; is it the one you're driving? */
export interface CarBy { x: number; y: number; z: number; yaw: number; length: number; width: number; driven: boolean }

export interface Door extends BuiltDoor {
  id: number;
  /** 0 shut … 1 open, and which it's going to */
  at: number;
  want: 0 | 1;
  /** which way it swings (away from whoever opened it): 1 outwards */
  side: 1 | -1;
  /** seconds it stays open with nobody near */
  hold: number;
  body: unknown;
  slot: number;
  /** a lift's: opened by the lift, not by hand */
  locked: boolean;
  tint: THREE.Vector4;
}

const SECONDS: Record<LeafKind, number> = { timber: 0.75, glass: 0.8, steel: 0.8, gate: 1.3, shutter: 2.4, lift: 1.0, slide: 0.7 };
const MAX = 96;

/** a leaf's shape, one metre by one, its hinge side at x = 0, standing on y = 0, its middle at z = 0 */
function leafShape(kind: LeafKind): THREE.BufferGeometry {
  const m = new Mesher(0, 0, 1, 0, 0, 256), white = mat("#dcdcdc", Layer.Door, 0.3), chrome = mat("#cfd3d6", Layer.Plain, 0.9), brass = mat("#c9a24a", Layer.Plain, 0.85), frame = mat("#8f9396", Layer.Plain, 0.5), t = 0.022;
  const face = (a: Mat, x0: number, x1: number, y0: number, y1: number, z: number, uv: number[]) => { m.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], a, uv); m.quad([x1, y0, -z], [x0, y0, -z], [x0, y1, -z], [x1, y1, -z], a, [uv[2]!, uv[3]!, uv[0]!, uv[1]!, uv[6]!, uv[7]!, uv[4]!, uv[5]!]); };
  const whole = [0, 0, 1, 0, 1, 1, 0, 1];
  const edges = (a: Mat) => { m.quad([1, 0, t], [1, 0, -t], [1, 1, -t], [1, 1, t], a); m.quad([0, 0, -t], [0, 0, t], [0, 1, t], [0, 1, -t], a); m.quad([0, 1, t], [1, 1, t], [1, 1, -t], [0, 1, -t], a); };
  if (kind === "timber" || kind === "steel") {
    face(white, 0, 1, 0, 1, t, whole); edges(mat("#dcdcdc", Layer.Wood, 0.2));
    for (const s of [-1, 1]) { m.box(0.9, 0.4, s * 0.05, 0.03, 0.12, 0.02, kind === "steel" ? chrome : brass, { under: true }); m.box(0.85, 0.445, s * 0.065, 0.14, 0.012, 0.02, kind === "steel" ? chrome : brass, { under: true }); }
  } else if (kind === "gate") {
    face(mat("#ffffff", Layer.Gate, 0.35), 0, 1, 0, 1, t, whole); edges(mat("#dcdcdc", Layer.Plain, 0.3));
  } else if (kind === "shutter") {
    for (let k = 0; k < 24; k++) { const y0 = k / 24, y1 = (k + 1) / 24; m.quad([0, y0, 0.012], [1, y0, 0.012], [1, y0 + 0.028, 0.03], [0, y0 + 0.028, 0.03], mat("#c9ccce", Layer.Plain, 0.3)); m.quad([0, y0 + 0.028, 0.03], [1, y0 + 0.028, 0.03], [1, y1, 0.012], [0, y1, 0.012], mat("#aeb2b5", Layer.Plain, 0.3)); }
    m.quad([1, 0, -0.012], [0, 0, -0.012], [0, 1, -0.012], [1, 1, -0.012], mat("#9ea2a5", Layer.Plain, 0.2));
  } else if (kind === "lift") {
    face(mat("#b9bdc0", Layer.Plain, 0.8), 0, 1, 0, 1, t, [0, 0, 1, 0, 1, 1, 0, 1]); edges(mat("#8f9396", Layer.Plain, 0.6)); m.box(0.985, 0, 0, 0.02, 1, 0.05, mat("#5d6164", Layer.Plain, 0.4));
  } else {
    // glass in a thin frame: a sheen to say it's there
    const g = mat("#9fb4bb", Layer.Plain, 0.9), w = 0.055, h = 0.03;
    m.box(0.5, 0, 0, 1, h * 1.6, t * 2, frame); m.box(0.5, 1 - h, 0, 1, h, t * 2, frame, { under: true }); m.box(w / 2, 0, 0, w, 1, t * 2, frame); m.box(1 - w / 2, 0, 0, w, 1, t * 2, frame);
    // (two slanting streaks of light on it: the pane itself is clear)
    for (const [x, d] of [[0.24, 0.05], [0.36, 0.02]] as const) face(g, x, x + d, 0.3, 0.8, 0.004, [0, 0, 1, 0, 1, 1, 0, 1]);
    for (const s of [-1, 1]) m.box(0.86, 0.36, s * 0.05, 0.03, 0.2, 0.03, chrome, { under: true });
  }
  const a = m.arrays()!;
  // (what keeps its own colour whatever the door's tint: the handles, the frames; a gate's all its own paint, its edges too)
  for (let k = 0; k < a.surf.length; k += 4) a.surf[k + 3] = kind === "gate" || a.surf[k] === Layer.Door || a.surf[k] === Layer.Wood || a.surf[k] === Layer.Gate ? 0 : 1;
  return roomGeometry(a);
}

export class Doors {
  readonly all = new Set<Door>();
  readonly group = new THREE.Group();
  private readonly meshes = new Map<LeafKind, { mesh: THREE.InstancedMesh; tint: THREE.InstancedBufferAttribute; free: number[]; used: number }>();
  private next = 1;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly s = new THREE.Vector3();
  private readonly p = new THREE.Vector3();

  /** `glass`: the layer clear glass is on */
  constructor(private readonly physics: DoorPhysics, private readonly draw = true, private readonly glass?: number) { this.group.name = "doors"; }

  private of(kind: LeafKind): { mesh: THREE.InstancedMesh; tint: THREE.InstancedBufferAttribute; free: number[]; used: number } {
    let k = this.meshes.get(kind);
    if (!k) {
      const g = leafShape(kind), tint = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 2 * 4), 4), mesh = new THREE.InstancedMesh(g, leafMaterial(), MAX * 2);
      g.setAttribute("iTint", tint);
      mesh.name = `doors ${kind}`; mesh.castShadow = kind !== "glass" && kind !== "slide"; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.count = 0;
      this.group.add(mesh);
      this.meshes.set(kind, k = { mesh, tint, free: Array.from({ length: MAX }, (_, i) => MAX - 1 - i), used: 0 });
    }
    return k;
  }

  /** a door put up, shut */
  add(b: BuiltDoor): Door {
    const d: Door = { ...b, id: this.next++, at: 0, want: 0, side: 1, hold: 0, body: null, slot: -1, locked: b.leaf === "lift", tint: new THREE.Vector4(1, 1, 1, 0) };
    if (this.draw) {
      const k = this.of(b.leaf);
      d.slot = k.free.pop() ?? -1;
      const c = new THREE.Color(b.leaf === "timber" ? doorTint(b.seed) : b.leaf === "steel" ? "#8f979c" : b.leaf === "gate" ? b.paint ?? 0x55585c : "#ffffff");
      d.tint.set(c.r, c.g, c.b, b.outer ? 0 : 1);
      this.write(d);
    }
    // (a gate's or a shutter's solid once it's seen that there's nobody and no car in it: see `update`)
    if (b.leaf !== "gate" && b.leaf !== "shutter") this.shut(d);
    this.all.add(d);
    return d;
  }

  remove(d: Door): void {
    if (!this.all.delete(d)) return;
    if (d.body) this.physics.remove(d.body as never);
    d.body = null;
    if (d.slot >= 0) {
      const k = this.of(d.leaf);
      for (const i of [d.slot * 2, d.slot * 2 + 1]) k.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
      k.mesh.instanceMatrix.needsUpdate = true;
      k.free.push(d.slot);
    }
  }

  /** open it, away from whoever's at (x, z) (left out: inwards), for a while */
  open(d: Door, from: { x: number; z: number } | null = null, hold = 5): void {
    if (d.want === 0) { d.side = from && (from.x - d.x) * d.nx + (from.z - d.z) * d.nz < 0 ? 1 : -1; if (d.leaf === "gate") d.side = -1; }
    d.want = 1;
    d.hold = Math.max(d.hold, hold);
    if (d.body) { this.physics.remove(d.body as never); d.body = null; }
  }
  close(d: Door): void { d.want = 0; d.hold = 0; }

  private shut(d: Door): void {
    if (d.body) return;
    // (its plane: an outside door stands back in its wall)
    const o = this.depth(d), h = d.h, x = d.x - d.nx * o, z = d.z - d.nz * o, yaw = Math.atan2(d.nx, d.nz);
    d.body = this.physics.addBox({ x: d.w, y: h, z: 0.07 }, { x, y: d.y + h / 2, z }, { friction: 0.3, ...(this.glass !== undefined && (d.leaf === "glass" || d.leaf === "slide") ? { layer: this.glass } : {}), rotation: { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) } });
  }
  private depth(d: Door): number { return d.leaf === "gate" ? 0 : d.outer ? (d.leaf === "slide" ? 0.21 : d.leaf === "glass" ? 0.23 : 0.24) : d.leaf === "lift" ? 0.03 : 0; }

  /** each frame: the ones that move, the ones that open by themselves; `near`: is somebody standing in or by this doorway? */
  update(dt: number, people: readonly { x: number; y: number; z: number }[], cars: readonly CarBy[] = []): void {
    for (const d of this.all) {
      // near: somebody's in or by the doorway; within: right in it, so that it can't be solid
      let near = false, within = false;
      // (a gate or a roll-up shutter: a car in it, or just by it, keeps it open; the one you're driving opens it)
      if (d.leaf === "gate" || d.leaf === "shutter") for (const c of cars) {
        if (Math.abs(c.y - d.y) > 2.5) continue;
        const dx = c.x - d.x, dz = c.z - d.z, fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), n = Math.abs(fx * d.nx + fz * d.nz), a = Math.abs(fx * d.nz - fz * d.nx);
        const out = Math.abs(dx * d.nx + dz * d.nz) - c.length / 2 * n - c.width / 2 * a, along = Math.abs(dx * d.nz - dz * d.nx) - c.length / 2 * a - c.width / 2 * n;
        if (along > d.w / 2 || out > (c.driven && d.w > 2 ? 6 : 1)) continue;
        if (out < 0.35) within = true;
        // (one standing in a gate that's only just been put there: it opens for it, too)
        if (d.want === 0 && ((c.driven && d.w > 2) || (!d.body && d.at === 0 && out < 0.1))) this.open(d, c, 3);
        if (d.want === 1 || d.at > 0) near = true;
      }
      for (const p of people) {
        if (Math.abs(p.y - d.y) > 1.6) continue;
        const dx = p.x - d.x, dz = p.z - d.z, out = Math.abs(dx * d.nx + dz * d.nz), along = Math.abs(dx * d.nz - dz * d.nx);
        if (out < 0.45 && along < d.w / 2 + 0.2) within = true;
        // (a lift's: right in the doorway; it's the lift that opens it)
        if (out < (d.locked ? 0.42 : d.auto && d.want === 0 ? 1.9 : 1.15) && along < d.w / 2 + (d.locked ? 0.05 : 0.45)) { near = true; if (d.auto && !d.locked) this.open(d, p, 1.4); }
      }
      if (d.want === 1 && !d.locked) { if (near) d.hold = Math.max(d.hold, d.auto ? 0.8 : 1.5); else if ((d.hold -= dt) <= 0) d.want = 0; }
      if (d.at === d.want) { if (d.want === 0 && !d.body && !within) this.shut(d); continue; }
      // (shutting: not on anybody)
      if (d.want === 0 && near) { d.want = 1; d.hold = 1; }
      const step = dt / SECONDS[d.leaf];
      d.at = d.want ? Math.min(1, d.at + step) : Math.max(0, d.at - step);
      if (d.at === 0 && !near) this.shut(d);
      if (d.slot >= 0) this.write(d);
    }
    for (const k of this.meshes.values()) { let top = 0; for (const d of this.all) if (d.slot >= 0 && this.meshes.get(d.leaf) === k) top = Math.max(top, d.slot * 2 + 2); k.mesh.count = top; k.mesh.visible = top > 0; }
  }

  /** a door's leaves where they are now */
  private write(d: Door): void {
    const k = this.of(d.leaf), t = d.at * d.at * (3 - 2 * d.at), o = this.depth(d), yaw = Math.atan2(d.nx, d.nz), ux = Math.cos(yaw), uz = -Math.sin(yaw), cx = d.x - d.nx * o, cz = d.z - d.nz * o;
    const pair = d.pair || d.leaf === "slide" || d.leaf === "lift", lw = pair ? d.w / 2 : d.w;
    for (let i = 0; i < 2; i++) {
      const at = d.slot * 2 + i, s = i ? 1 : -1; // (the left leaf, the right one)
      if (i && !pair) { k.mesh.setMatrixAt(at, this.m.makeScale(0, 0, 0)); continue; }
      let a = yaw, y = d.y + 0.012, h = d.h - 0.02, x0 = 0;
      if (d.leaf === "slide" || d.leaf === "lift") {
        // (each leaf's outer edge is its x = 0: it goes away into the wall beside it)
        x0 = s * (d.w / 2 + t * lw * 0.96); a = s < 0 ? yaw : yaw + Math.PI;
      } else if (d.leaf === "shutter") { x0 = -d.w / 2; const left = 1 - 0.93 * t; y = d.y + d.h * (1 - left); h = d.h * left; }
      else {
        x0 = s * d.w / 2; const turn = t * 1.72 * d.side * s;
        a = (s < 0 ? yaw : yaw + Math.PI) + turn;
      }
      this.p.set(cx + ux * x0, y, cz + uz * x0);
      this.q.setFromEuler(this.e.set(0, a, 0));
      this.s.set(lw - 0.004, h, 1);
      k.mesh.setMatrixAt(at, this.m.compose(this.p, this.q, this.s));
      // (an outside door's two faces: the one that looks in is in the room's light at night, and so is the other once it's swung into the room; `leafMaterial`)
      let w = d.tint.w;
      if (d.outer && d.leaf !== "gate") { const hinged = d.leaf !== "slide" && d.leaf !== "lift" && d.leaf !== "shutter", qa = Math.round((hinged && d.side > 0 ? 1 - t : 1) * 15), qb = Math.round((hinged && d.side < 0 ? t : 0) * 15); w = 2 + 16 * (i ? qa : qb) + (i ? qb : qa); }
      k.tint.setXYZW(at, d.tint.x, d.tint.y, d.tint.z, w);
    }
    k.mesh.count = Math.max(k.mesh.count, d.slot * 2 + 2);
    k.mesh.instanceMatrix.needsUpdate = true;
    k.tint.needsUpdate = true;
  }

  /** the door you'd open from (x, y, z) facing (fx, fz): the nearest in reach and in front */
  reach(x: number, y: number, z: number, fx: number, fz: number, r = 1.75): Door | null {
    let best: Door | null = null, bd = Infinity;
    for (const d of this.all) {
      if (d.locked || Math.abs(y - d.y) > 1.2) continue;
      const dx = d.x - x, dz = d.z - z, L = Math.hypot(dx, dz), along = Math.max(0, Math.abs(dx * d.nz - dz * d.nx) - d.w / 2), out = Math.abs(dx * d.nx + dz * d.nz), e = Math.hypot(along, out);
      if (e > r || (e > 0.7 && (dx * fx + dz * fz) / (L || 1) < 0.1)) continue;
      if (e < bd) { bd = e; best = d; }
    }
    return best;
  }

  dispose(): void {
    for (const d of [...this.all]) this.remove(d);
    for (const k of this.meshes.values()) { k.mesh.geometry.dispose(); k.mesh.dispose(); }
    this.group.removeFromParent();
  }
}
