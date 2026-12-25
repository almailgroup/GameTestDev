import { readFileSync } from "node:fs";
import * as THREE from "three";
import type { CharacterAssets } from "../../src/engine/character/assets";
import type { BodyParams } from "../../src/engine/character/params";
import { readUnrealPack } from "../../src/engine/character/unrealPack";
import { PhysicsWorld } from "../../src/engine/physics/PhysicsWorld";
import type { RayProbe } from "../../src/engine/player/Mantle";
import { Player, type MoveIntent } from "../../src/engine/player/Player";
import type { Sea } from "../../src/engine/player/Swim";
import { PLAYER, playerAssets } from "./character";

/**
 * A flat yard with things to jump off and climb, and the player in it, stepped a frame at a time as the
 * game steps him. Every frame it notes how far each joint turned and how much that changed from the
 * frame before: a pop is a joint whose turning changes by tens of degrees in one frame.
 */

export const STEP = 1 / 60;
const UP = new THREE.Vector3(0, 1, 0);
const STILL: MoveIntent = { x: 0, z: 0, mode: "walk", jump: false };
/** joints that tell nothing of how the body moves: fingers, toes, the twist helpers, the root (it's turned to face where he goes) */
const SKIP = /thumb|index|middle|ring|pinky|ball|ik_|twist|^root$/i;

export interface Frame { t: number; tag: string; snap: number; snapBone: string; turn: number; turnBone: string; foot: number; action: string; clip: string; /** how high the body is (where it stands), and its hips, m */ y: number; hipY: number; /** how hard the hips are being pushed about, m/s² (walking 30, sprinting 100) */ hipA: number }

/** the clips the actions use, on top of the ones the game starts with */
export async function actAssets(packs = ["jump", "traversal", "ragdoll", "slide", "idle-relaxed"]): Promise<CharacterAssets> {
  const assets = await playerAssets();
  for (const g of packs) {
    const b = readFileSync(`public/assets/characters/ue/${g}.bin`);
    for (const c of await readUnrealPack(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)) assets.clips.set(c.name, c);
  }
  return assets;
}

export class Bench {
  readonly boxes: THREE.Box3[] = [];
  p!: Player;
  t = 0;
  tag = "";
  frames: Frame[] = [];
  readonly sea: Sea;
  private prevQ = new Map<THREE.Bone, THREE.Quaternion>();
  private prevW = new Map<THREE.Bone, number>();
  private readonly ray = new THREE.Ray();
  private readonly at = new THREE.Vector3();
  private readonly hips: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()];

  static async make(assets: CharacterAssets, params: BodyParams = PLAYER): Promise<Bench> {
    return new Bench(await PhysicsWorld.create(), assets, params);
  }

  private constructor(readonly world: PhysicsWorld, readonly assets: CharacterAssets, readonly params: BodyParams) {
    world.addBox({ x: 300, y: 1, z: 300 }, { x: 0, y: -0.5, z: 0 });
    // lanes along +z, 10 m apart: (x, top, from z, width, height, depth)
    this.box(10, 0.95, 5, 6, 0.95, 0.3);   // a thin wall to vault
    this.box(20, 1.0, 5, 6, 1.0, 6);       // a block to climb onto
    this.box(30, 2.0, 5, 6, 2.0, 6);       // a high one
    this.box(40, 1.5, -14, 6, 1.5, 14);    // platforms to step off
    this.box(50, 3.2, -14, 6, 3.2, 14);
    this.box(70, 0.55, 5, 6, 0.55, 6);     // a step
    // the sea: far off at x >= 400, its floor 4 m down, a beach up to dry land at z < -10
    world.addBox({ x: 100, y: 1, z: 100 }, { x: 450, y: -4.5, z: 20 });
    const quad = (a: number[], b: number[], c: number[], d: number[]) => [...a, ...b, ...c, ...a, ...c, ...d];
    world.addMesh(quad([400, 1, -40], [400, 1, -10], [500, 1, -10], [500, 1, -40]).concat(quad([400, 1, -10], [400, -4, 14], [500, -4, 14], [500, 1, -10])));
    this.sea = { level: x => (x > 390 ? 0 : -Infinity), wave: () => 0, cast: (from, dir, far) => { const h = this.sense(new THREE.Vector3(from.x, from.y, from.z), new THREE.Vector3(dir.x, dir.y, dir.z), far); return h ? h.distance : null; } };
  }

  /** the floor's height at (x, z) where it isn't a box */
  private floor(x: number, z: number): number {
    if (x < 390) return 0;
    return z < -10 ? 1 : z < 14 ? 1 - ((z + 10) / 24) * 5 : -4;
  }

  private box(x: number, top: number, z: number, w: number, h: number, d: number): void {
    this.world.addBox({ x: w, y: h, z: d }, { x, y: top - h / 2, z: z + d / 2 });
    this.boxes.push(new THREE.Box3(new THREE.Vector3(x - w / 2, top - h, z), new THREE.Vector3(x + w / 2, top, z + d)));
  }

  /** a ray against the boxes (and the floor, for one going down), with what it hit's facing */
  readonly sense: RayProbe = (from, dir, far) => {
    this.ray.set(from, dir);
    let best: { point: THREE.Vector3; normal: THREE.Vector3; distance: number } | null = null;
    for (const b of this.boxes) {
      if (b.containsPoint(from)) continue;
      const p = this.ray.intersectBox(b, new THREE.Vector3());
      if (!p) continue;
      const d = p.distanceTo(from);
      if (d > far || d < 1e-6 || (best && d >= best.distance)) continue;
      const c = b.getCenter(new THREE.Vector3()), h = b.getSize(new THREE.Vector3()).multiplyScalar(0.5), q = p.clone().sub(c);
      const ax = [Math.abs(q.x) / h.x, Math.abs(q.y) / h.y, Math.abs(q.z) / h.z], i = ax.indexOf(Math.max(...ax));
      const normal = new THREE.Vector3();
      normal.setComponent(i, Math.sign(q.getComponent(i)));
      best = { point: p, normal, distance: d };
    }
    if (dir.y < -1e-6) {
      // the floor (sloping at the beach: stepped along the ray)
      for (let s = 0; s <= far; s += 0.05) {
        const x = from.x + dir.x * s, y = from.y + dir.y * s, z = from.z + dir.z * s;
        if (y <= this.floor(x, z)) { if (!best || s < best.distance) best = { point: new THREE.Vector3(x, y, z), normal: UP.clone(), distance: s }; break; }
      }
    }
    return best;
  };

  readonly ground = (x: number, z: number, fromY: number, down: number): { y: number; normal: THREE.Vector3 } | null => {
    let y = this.floor(x, z);
    for (const b of this.boxes) if (x >= b.min.x && x <= b.max.x && z >= b.min.z && z <= b.max.z && b.max.y <= fromY + 1e-3 && b.max.y > y) y = b.max.y;
    return fromY >= y - 1e-3 && fromY - down <= y ? { y, normal: UP } : null;
  };

  /** a new player at (x, y, z) facing `heading` */
  start(x: number, z: number, heading = 0, y = 0.02, water = false): Player {
    this.p?.dispose();
    this.p = new Player(this.assets, this.world, this.params, new THREE.Vector3(x, y, z), heading);
    this.p.sense = this.sense;
    this.p.stand.weight = 1;
    this.p.sea = water ? this.sea : null;
    this.prevQ.clear(); this.prevW.clear();
    this.frames = []; this.t = 0;
    return this.p;
  }

  /** one frame */
  tick(intent: Partial<MoveIntent> = {}): void {
    const p = this.p;
    p.control({ ...STILL, ...intent });
    p.fixedStep(STEP);
    this.world.step(STEP);
    p.frame(STEP, 1, this.ground);
    this.t += STEP;
    this.measure();
  }

  /** `secs` of holding the controls like this (`jump` on the first frame only), or until `until` */
  hold(secs: number, intent: Partial<MoveIntent> = {}, tag?: string, until?: () => boolean): number {
    if (tag !== undefined) this.tag = tag;
    let n = 0;
    for (let t = 0; t < secs - 1e-6; t += STEP) {
      this.tick(intent);
      n++;
      if (intent.jump) intent = { ...intent, jump: false };
      if (until?.()) break;
    }
    return n;
  }

  private measure(): void {
    const c = this.p.character;
    c.root.updateMatrixWorld(true);
    let snap = 0, snapBone = "", turn = 0, turnBone = "";
    for (const [name, b] of c.boneMap) {
      if (SKIP.test(name)) continue;
      const was = this.prevQ.get(b);
      if (was) {
        const w = 2 * Math.acos(Math.min(1, Math.abs(was.dot(b.quaternion)))) * 57.2958, pw = this.prevW.get(b);
        if (w > turn) { turn = w; turnBone = name; }
        if (pw !== undefined && Math.abs(w - pw) > snap) { snap = Math.abs(w - pw); snapBone = name; }
        this.prevW.set(b, w);
        was.copy(b.quaternion);
      } else this.prevQ.set(b, b.quaternion.clone());
    }
    let foot = Infinity;
    for (const n of ["foot_l", "ball_l", "foot_r", "ball_r"]) {
      const f = c.bone(n);
      if (!f) continue;
      this.at.setFromMatrixPosition(f.matrixWorld);
      const g = this.ground(this.at.x, this.at.z, this.at.y + 1, 3);
      if (g) foot = Math.min(foot, this.at.y - g.y);
    }
    const hipY = this.at.setFromMatrixPosition(c.bone("pelvis")!.matrixWorld).y;
    // (the hips' last three places: where they'd be going on as they were, and where they are)
    const [a, d] = this.hips, n = this.frames.length;
    const hipA = n < 2 ? 0 : Math.hypot(a.x - 2 * d.x + this.at.x, a.y - 2 * d.y + this.at.y, a.z - 2 * d.z + this.at.z) / (STEP * STEP);
    a.copy(d); d.copy(this.at);
    this.frames.push({ t: this.t, tag: this.tag, snap, snapBone, turn, turnBone, foot, action: this.p.action, clip: c.playing, y: c.root.position.y, hipY, hipA });
  }

  /** the frames with this tag (all of them without one) */
  of(tag?: string): Frame[] {
    return tag === undefined ? this.frames : this.frames.filter(f => f.tag === tag);
  }

  /** the worst pop among these frames: the most any joint's turning changed in one frame, degrees */
  worst(tag?: string): Frame {
    return this.of(tag).reduce((a, f) => (f.snap > a.snap ? f : a));
  }
}
