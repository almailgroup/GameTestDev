import * as THREE from "three";
import type { GroundProbe } from "../../engine/animation/FootIK";
import type { RayHit, RayProbe } from "../../engine/player/Mantle";
import type { Body, PhysicsWorld, V3 } from "../../engine/physics/PhysicsWorld";
import { textSprite } from "./plain";

/**
 * The physics playground's test course (docs/PLAN.md §5.1), north of where you start:
 * kerbs of rising height, normal and steep stairs, slopes from 10° to 50°, a long flight of stairs
 * up to 8 m with ledges at 1, 2 and 4 m to drop off, a wall, and crates and barrels of different
 * weights to push. Everything is both drawn and solid in the physics world.
 */

export interface Spot { name: string; key: string; at: THREE.Vector3; heading: number }

interface Prop { mesh: THREE.Mesh; body: Body; home: { pos: V3; rot: THREE.Quaternion } }

const CONCRETE = new THREE.MeshStandardMaterial({ color: "#c9c4b8", roughness: 0.9 });
const CONCRETE_DARK = new THREE.MeshStandardMaterial({ color: "#a9a397", roughness: 0.9 });
const KERB = new THREE.MeshStandardMaterial({ color: "#d8d4ca", roughness: 0.8 });
const EDGE = new THREE.MeshStandardMaterial({ color: "#e2b93b", roughness: 0.7 });
const WALL = new THREE.MeshStandardMaterial({ color: "#b4bcc6", roughness: 0.85 });
const SLOPES = ["#9fc5a8", "#b6cf8f", "#e0c98a", "#e3a77d", "#d9837a"];

export class Course {
  /** everything solid that's drawn: for the camera and the feet */
  readonly solids: THREE.Object3D[] = [];
  readonly spots: Spot[] = [];
  private readonly props: Prop[] = [];
  private readonly group = new THREE.Group();
  private readonly ray = new THREE.Raycaster();
  private readonly down = new THREE.Vector3(0, -1, 0);
  private readonly from = new THREE.Vector3();
  private readonly tmpPos: V3 = { x: 0, y: 0, z: 0 };
  private readonly tmpRot = { x: 0, y: 0, z: 0, w: 1 };

  constructor(scene: THREE.Scene, private readonly world: PhysicsWorld) {
    this.group.name = "course";
    scene.add(this.group);
    // the ground (drawn by plain.ts) and the height ruler beside the start
    world.addBox({ x: 400, y: 2, z: 400 }, { x: 0, y: -1, z: 0 }, { friction: 0.8 });
    world.addBox({ x: 0.06, y: 2.05, z: 0.06 }, { x: -1.1, y: 1.025, z: 0 });

    this.kerbs(0, -6);
    this.stairs(-6.5, -6);
    this.slopes(5, -6);
    this.ledges(-14, -24);
    this.wall();
    this.crates(4.5, -2.5);

    const S = (name: string, key: string, x: number, y: number, z: number, heading: number) => this.spots.push({ name, key, at: new THREE.Vector3(x, y, z), heading });
    S("Start", "1", 0, 0, 0, Math.PI);
    S("Kerbs", "2", 0, 0, -4.5, Math.PI);
    S("Stairs", "3", -6.5, 0, -4.2, Math.PI);
    S("Slopes", "4", 10.4, 0, -4.2, Math.PI);
    S("Ledges", "5", -16, 0, -23, Math.PI / 2);
    S("8 m tower", "6", 9.4, 8, -24.5, 0);
    S("Crates", "7", 4.5, 0, 0.8, Math.PI);
  }

  /** A solid, drawn box. */
  private box(size: V3, pos: V3, mat: THREE.Material, rot?: THREE.Quaternion): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), mat);
    m.position.set(pos.x, pos.y, pos.z);
    if (rot) m.quaternion.copy(rot);
    m.castShadow = m.receiveShadow = true;
    this.group.add(m);
    this.solids.push(m);
    this.world.addBox(size, pos, { rotation: rot ? { x: rot.x, y: rot.y, z: rot.z, w: rot.w } : undefined, friction: 0.8 });
    return m;
  }

  private sign(text: string, x: number, y: number, z: number, size = 1): void {
    const s = textSprite(text, 0.26 * size);
    s.position.set(x, y, z);
    this.group.add(s);
  }

  /** Kerbs across the way north, each higher than the last (the body steps up to 36 cm). */
  private kerbs(x: number, z0: number): void {
    const heights = [0.08, 0.15, 0.25, 0.35, 0.5];
    heights.forEach((h, i) => {
      const z = z0 - 1 - i * 2.6;
      this.box({ x: 3, y: h, z: 0.5 }, { x, y: h / 2, z }, i === heights.length - 1 ? EDGE : KERB);
      this.sign(`${Math.round(h * 100)} cm`, x + 2.1, h + 0.35, z, 0.8);
    });
    this.sign("Kerbs", x, 1.6, z0 + 0.2);
  }

  /** Normal stairs (16 cm × 30 cm) and steep ones (24 × 24) up to one platform. */
  private stairs(x: number, z0: number): void {
    const top = 1.92;
    // both flights end at the same place, where the platform starts
    const end = z0 - 3.6;
    const flight = (cx: number, rise: number, run: number, count: number) => {
      const start = end + count * run;
      for (let i = 0; i < count; i++) {
        const h = (i + 1) * rise;
        this.box({ x: 2.4, y: h, z: run }, { x: cx, y: h / 2, z: start - run / 2 - i * run }, i % 2 ? CONCRETE : CONCRETE_DARK);
      }
    };
    flight(x, 0.16, 0.3, 12);
    flight(x - 3, 0.24, 0.24, 8);
    this.box({ x: 5.6, y: top, z: 2.6 }, { x: x - 1.5, y: top / 2, z: end - 1.3 }, CONCRETE);
    this.box({ x: 5.6, y: 0.04, z: 0.12 }, { x: x - 1.5, y: top + 0.02, z: end - 2.54 }, EDGE);
    this.sign("Stairs 16 × 30 cm", x, 1.1, z0 + 0.4, 0.8);
    this.sign("Steep 24 × 24 cm", x - 3, 1.1, z0 + 0.4, 0.8);
    this.sign("1.92 m", x - 1.5, top + 0.6, end - 1.3, 0.8);
  }

  /** Slopes of 10° to 50° up to 1.5 m platforms (45° is the steepest you can walk up). */
  private slopes(x0: number, z0: number): void {
    const H = 1.5, t = 0.3, w = 2.4;
    [10, 20, 30, 40, 50].forEach((deg, i) => {
      const a = (deg * Math.PI) / 180;
      const L = H / Math.tan(a), S = H / Math.sin(a);
      const x = x0 + i * 2.7;
      const n = new THREE.Vector3(0, Math.cos(a), Math.sin(a));
      const mid = new THREE.Vector3(x, H / 2, z0 - L / 2).addScaledVector(n, -t / 2);
      const rot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), a);
      this.box({ x: w, y: t, z: S + 0.02 }, mid, new THREE.MeshStandardMaterial({ color: SLOPES[i], roughness: 0.85 }), rot);
      this.box({ x: w, y: H, z: 2.4 }, { x, y: H / 2, z: z0 - L - 1.2 }, CONCRETE);
      this.sign(`${deg}°`, x, 0.9, z0 + 0.5, 0.9);
    });
  }

  /**
   * A long flight of stairs east to an 8 m tower, with blocks beside it at 1, 2 and 4 m: step off the
   * stairs onto one and drop off its far side.
   */
  private ledges(x0: number, z: number): void {
    const rise = 1 / 6, run = 0.45, count = 48, w = 2;
    for (let i = 0; i < count; i++) {
      const h = (i + 1) * rise;
      this.box({ x: run, y: h, z: w }, { x: x0 + run / 2 + i * run, y: h / 2, z: z + w / 2 }, i % 2 ? CONCRETE : CONCRETE_DARK);
    }
    for (const h of [1, 2, 4]) {
      const sx = x0 + (h / rise - 1) * run;
      this.box({ x: 2, y: h, z: 3 }, { x: sx + 1, y: h / 2, z: z - 1.5 }, CONCRETE);
      this.box({ x: 2, y: 0.04, z: 0.12 }, { x: sx + 1, y: h + 0.02, z: z - 2.94 }, EDGE);
      this.sign(`${h} m`, sx + 1, h + 0.6, z - 1.5, 0.9);
    }
    const ex = x0 + count * run;
    this.box({ x: 4, y: 8, z: 5 }, { x: ex + 2, y: 4, z: z - 0.5 }, CONCRETE_DARK);
    this.box({ x: 4, y: 0.04, z: 0.12 }, { x: ex + 2, y: 8.02, z: z - 2.94 }, EDGE);
    this.sign("8 m", ex + 2, 8.7, z - 0.5);
    this.sign("Ledges", x0 - 1.2, 1.6, z + 1);
  }

  /** A wall to run into (and for the camera to stay out of). */
  private wall(): void {
    this.box({ x: 0.4, y: 3, z: 8 }, { x: -12, y: 1.5, z: -9 }, WALL);
    this.sign("Wall", -11.4, 3.4, -9);
  }

  /** Crates and barrels from 10 kg to 400 kg: you can shove the light ones, not the heavy one. */
  private crates(x: number, z: number): void {
    const crate = (s: number, mass: number, px: number, py: number, pz: number, color: string) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), new THREE.MeshStandardMaterial({ color, roughness: 0.75 }));
      this.prop(mesh, this.world.addBox({ x: s, y: s, z: s }, { x: px, y: py, z: pz }, { motion: "dynamic", mass, friction: 0.6 }), `${mass} kg`);
    };
    const barrel = (mass: number, px: number, pz: number) => {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.9, 20), new THREE.MeshStandardMaterial({ color: "#3d6fa8", roughness: 0.5, metalness: 0.2 }));
      this.prop(mesh, this.world.addCylinder(0.3, 0.9, { x: px, y: 0.45, z: pz }, { motion: "dynamic", mass, friction: 0.5 }), `${mass} kg`);
    };
    crate(0.5, 10, x, 0.25, z, "#c8955a");
    crate(0.5, 10, x, 0.75, z, "#c8955a");
    crate(0.5, 10, x, 1.25, z, "#c8955a");
    crate(0.8, 35, x + 1.3, 0.4, z, "#b07a45");
    crate(1.2, 400, x + 3, 0.6, z - 0.3, "#6d5a4a");
    barrel(25, x - 1.2, z + 0.2);
    barrel(25, x - 1.9, z - 0.5);
    barrel(60, x - 1.3, z - 1.1);
    this.sign("Crates 10 · 35 · 400 kg, barrels 25 · 60 kg", x + 1, 2.4, z - 1.2, 0.8);
  }

  private prop(mesh: THREE.Mesh, body: Body, label: string): void {
    mesh.name = label;
    mesh.castShadow = mesh.receiveShadow = true;
    this.group.add(mesh);
    this.solids.push(mesh);
    this.world.read(body, this.tmpPos, this.tmpRot);
    this.props.push({ mesh, body, home: { pos: { ...this.tmpPos }, rot: new THREE.Quaternion(this.tmpRot.x, this.tmpRot.y, this.tmpRot.z, this.tmpRot.w) } });
    this.syncProp(this.props[this.props.length - 1]!);
  }

  private syncProp(p: Prop): void {
    this.world.read(p.body, this.tmpPos, this.tmpRot);
    p.mesh.position.set(this.tmpPos.x, this.tmpPos.y, this.tmpPos.z);
    p.mesh.quaternion.set(this.tmpRot.x, this.tmpRot.y, this.tmpRot.z, this.tmpRot.w);
  }

  /** Move the drawn crates and barrels to where the physics has them. */
  update(): void {
    for (const p of this.props) this.syncProp(p);
  }

  /**
   * A punch landing on a crate or barrel: if the fist is touching one (its box, give or take), push
   * it with the punch's impulse. Returns its label, or null.
   */
  punch(fist: THREE.Vector3, j: THREE.Vector3): string | null {
    const box = new THREE.Box3();
    for (const p of this.props) {
      box.setFromObject(p.mesh).expandByScalar(0.08);
      if (!box.containsPoint(fist)) continue;
      this.world.impulse(p.body, { x: j.x, y: j.y, z: j.z }, { x: fist.x, y: fist.y, z: fist.z });
      return p.mesh.name || "a prop";
    }
    return null;
  }

  /** Put every crate and barrel back. */
  resetProps(): void {
    for (const p of this.props) {
      this.world.teleport(p.body, p.home.pos, p.home.rot);
      this.syncProp(p);
    }
  }

  /** the map's ground height, once it's loaded (otherwise the ground is flat at 0) */
  terrain: ((x: number, z: number) => number) | null = null;
  private readonly up = new THREE.Vector3(0, 1, 0);

  /** The first solid (or the ground) along a ray: for finding ledges to climb. */
  readonly sense: RayProbe = (from, dir, far) => {
    this.ray.set(from, dir);
    this.ray.far = far;
    const hit = this.ray.intersectObjects(this.solids, false)[0];
    let best: RayHit | null = hit
      ? { point: hit.point.clone(), normal: hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : new THREE.Vector3(0, 1, 0), distance: hit.distance }
      : null;
    // the ground plane
    const gy = this.terrain ? this.terrain(from.x, from.z) : 0;
    if (dir.y < -1e-6 && from.y >= gy) {
      const t = (gy - from.y) / dir.y;
      if (t <= far && (!best || t < best.distance)) best = { point: from.clone().addScaledVector(dir, t), normal: new THREE.Vector3(0, 1, 0), distance: t };
    }
    return best;
  };

  /** The floor under a point, for the feet: the ground plane, or the highest solid below `fromY`. */
  readonly ground: GroundProbe = (x, z, fromY, down) => {
    this.ray.set(this.from.set(x, fromY, z), this.down);
    this.ray.far = down;
    const hit = this.ray.intersectObjects(this.solids, false)[0];
    if (hit && hit.face) {
      const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
      if (normal.y > 0.3) return { y: hit.point.y, normal };
    }
    const gy = this.terrain ? this.terrain(x, z) : 0;
    if (fromY >= gy && fromY - down <= gy) {
      if (!this.terrain) return { y: 0, normal: this.up.clone() };
      const e = 1.5, n = new THREE.Vector3(this.terrain(x - e, z) - this.terrain(x + e, z), 2 * e, this.terrain(x, z - e) - this.terrain(x, z + e)).normalize();
      return { y: gy, normal: n };
    }
    return null;
  };
}
