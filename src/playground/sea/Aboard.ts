import * as THREE from "three";
import { FloorSit } from "../../engine/animation/FloorSit";
import { Manners } from "../../engine/animation/Manners";
import type { CharacterAssets } from "../../engine/character/assets";
import { Character } from "../../engine/character/Character";
import { SEAT, SEAT_FWD } from "../../engine/character/seat";
import { STAND_CLIP } from "../drive/DriverBody";
import { Figures, seenOf, type Seen } from "../../world/real/sea/figures";
import type { Boat } from "./Boats";
import type { Mate } from "./crew";
import { Skipper, type Going } from "./Skipper";

/**
 * The people aboard the boats that go about by themselves: each a person from the people generator near the camera, in a place of theirs and
 * carried with it (the one at the helm as you are at yours: Skipper.ts), and a figure in the same clothes further off, so nobody's boat is ever
 * empty. One body's made at a time, those put by are used again, and the further off they are the less often they're posed.
 */
export interface AboardOptions { scene: THREE.Scene; assets: CharacterAssets; mobile: boolean; camera: THREE.Camera }
interface Body { c: Character; manners: Manners; floor: FloorSit | null; skipper: Skipper | null; owed: number; rel: THREE.Matrix4; way: number; fresh: boolean; turn: number }
export interface Hand { m: Mate; seen: Seen; body: Body | null; dice: number; next: number }
/** how many bodies at most, how near the camera they're made, and how much further they're let go, m */
const LIMITS = { desktop: { most: 9, near: 58, give: 14 }, phone: { most: 3, near: 30, give: 8 } };
const STOOD = ["M_Relaxed_Stand_Idle_Loop", "M_Neutral_Stand_Idle_Loop"] as const, BREAKS = ["M_Relaxed_Stand_Idle_Break_v02", "M_Relaxed_Stand_Idle_Break_v05", "M_Neutral_Stand_Idle_Break_v03"] as const, CROUCH = "M_Neutral_Crouch_Idle_Loop";
/** the seat's height over the floor that the sitting clip's made for, for somebody of the rig's own height, m */
const SAT = 0.46;
const V = new THREE.Vector3(), W = new THREE.Vector3(), Q = new THREE.Quaternion(), QY = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1), M = new THREE.Matrix4(), MI = new THREE.Matrix4(), VP = new THREE.Matrix4();

export class Aboard {
  readonly figures: Figures; private readonly idle: Body[] = []; private readonly limits: typeof LIMITS.desktop; private made = 0; private wait = 0; private frame = 0; private readonly frustum = new THREE.Frustum();
  private readonly going: Going = { ahead: 0, turning: 0, heave: 0, push: 0, planing: 0, steer: 0, heel: 0 };
  constructor(private readonly o: AboardOptions) { this.limits = o.mobile ? LIMITS.phone : LIMITS.desktop; this.figures = new Figures(o.mobile ? 24 : 48); o.scene.add(this.figures.mesh); }
  get bodies(): number { return this.made - this.idle.length; }
  hands(mates: readonly Mate[]): Hand[] { return mates.map(m => ({ m, seen: seenOf(m.params), body: null, dice: m.seed | 1, next: 2 + (m.seed % 70) / 10 })); }
  private luck(h: Hand): number { let t = (h.dice = (h.dice + 0x6d2b79f5) | 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }

  /** Once a frame, the boats where they'll be drawn. `boats` nearest first; `near`: what they might wave to (null: nobody). True: a body was made. */
  update(dt: number, boats: readonly { boat: Boat; hands: Hand[]; lying: boolean }[], eye: THREE.Vector3, you: THREE.Vector3 | null, busy: boolean, more?: (f: Figures) => void): boolean {
    this.frame++; this.wait -= dt; let made = false; const ferry = (boats[0]?.boat.spec.length ?? 0) > 20, L = this.limits, most = L.most + (ferry ? this.o.mobile ? 1 : 3 : 0); const cam = this.o.camera; this.frustum.setFromProjectionMatrix(VP.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); this.figures.begin(); let n = 0;
    for (const b of boats) {
      const far = b.boat.at.distanceTo(eye), ready = !!b.boat.draw?.ready;
      for (const h of b.hands) {
        const want = ready && far < L.near + (h.body ? L.give : 0) && n < most; if (want) n++; if (!want && h.body) this.leave(h); if (want && !h.body && !busy && !made && this.wait <= 0 && dt > 0) { made = true; this.wait = 0.22; this.take(h, b.boat); }
        if (h.body) this.pose(dt, b.boat, h, far, b.lying, you); if (ready && far < 420 && !(h.body && h.body.c.root.visible)) this.figure(b.boat, h, b.lying);
      }
    }
    more?.(this.figures); this.figures.end(); return made;
  }
  /** Its people put by (it's gone). */
  let(hands: readonly Hand[]): void { for (const h of hands) if (h.body) this.leave(h); }

  private take(h: Hand, b: Boat): void {
    const helm = h.m.place.how === "helm", sex = h.m.params.sex; let i = this.idle.findIndex(q => q.c.params.sex === sex); if (i < 0 && this.made >= this.limits.most) i = this.idle.length ? 0 : -1; let q: Body;
    if (i >= 0) { q = this.idle.splice(i, 1)[0]!; q.c.apply(h.m.params); } else { const c = new Character(this.o.assets, h.m.params); c.finest = Math.max(1, this.o.assets.people?.finest ?? 0); c.robeStill = true; c.whenKitCame = () => { c.apply(c.params); }; this.made++; q = { c, manners: new Manners(c), floor: null, skipper: null, owed: 0, rel: new THREE.Matrix4(), way: 0, fresh: true, turn: 0 }; }
    const c = q.c; q.manners.reset(); q.floor = null; q.skipper = null; q.owed = 0; q.fresh = true; q.way = 0; q.turn = (h.m.seed >>> 3) % 6; c.root.position.set(0, -1000, 0); c.root.quaternion.identity(); c.body.position.set(0, 0, 0); c.body.quaternion.identity(); c.cullTo(null); c.play(STAND_CLIP, 0); c.update(1 / 60); c.root.visible = false; this.o.scene.add(c.root); h.body = q;
    if (helm) { q.skipper = new Skipper(c, b.spec, b.draw!.shape); q.skipper.atHelm(); } else { const w = h.m.place.how; c.play(w === "sit" || w === "floor" ? SEAT : w === "crouch" ? CROUCH : STOOD[h.m.seed % 2]!, 0, 0.92 + (h.m.seed % 17) / 100, (h.m.seed % 50) / 10); if (w === "floor") { q.floor = new FloorSit(c, h.m.seed % 3 ? "crossed" : "knee", h.m.seed % 2 === 0); q.floor.weight = 1; } }
    c.root.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = !this.o.mobile; });
  }
  private leave(h: Hand): void { const q = h.body!; h.body = null; q.floor?.undo(); q.manners.reset(); q.skipper = null; q.c.root.removeFromParent(); q.c.root.visible = false; this.idle.push(q); }

  /** where that place's floor (or, sat, the clip's own origin) is, and which way it faces: the world */
  private stand(b: Boat, h: Hand, tall: number): void {
    const p = h.m.place, sat = p.how === "sit" || p.how === "floor", s = Math.sin(p.yaw), c = Math.cos(p.yaw), f = sat ? SEAT_FWD * tall : 0; V.set(p.at[0] + s * f, p.at[1] - (sat ? (p.how === "floor" ? 0.02 : SAT * tall) : 0), p.at[2] + c * f); if (p.how === "sit" && V.y < b.draw!.shape.board.floor - 0.05) V.y = b.draw!.shape.board.floor - 0.05;
    V.applyQuaternion(b.rot).add(b.at); Q.copy(b.rot).multiply(QY.setFromAxisAngle(UP, p.yaw));
    // (on their own feet they keep more upright than the deck)
    if (!sat) { const yaw = Math.atan2(2 * (Q.x * Q.z + Q.w * Q.y), 1 - 2 * (Q.x * Q.x + Q.y * Q.y)); Q.slerp(QY.setFromAxisAngle(UP, yaw), 0.6); }
  }
  private figure(b: Boat, h: Hand, lying: boolean): void {
    const p = h.m.place; if (p.still && !lying) return; if (p.how !== "helm") { this.stand(b, h, h.seen.tall); this.figures.add(h.seen, p.how === "sit" || p.how === "floor" ? "sit" : "stand", V, Q); return; }
    const w = b.spec.helm, [x, y, z] = w.at; if (w.way === "stand") V.set(x, y, z); else V.set(x, y - 0.47 * h.seen.tall, z + SEAT_FWD); V.applyQuaternion(b.rot).add(b.at); this.figures.add(h.seen, w.way === "stand" ? "helm" : "astride", V, b.rot);
  }

  private pose(dt: number, b: Boat, h: Hand, far: number, lying: boolean, you: THREE.Vector3 | null): void {
    const q = h.body!, c = q.c, p = h.m.place, m = b.model, show = !(p.still && !lying); q.owed += dt; M.compose(b.at, b.rot, ONE);
    // (carried with the boat as they were last posed; posed again every frame close by, every other or every third further off)
    const every = far < 22 ? 1 : far < 38 ? 2 : 3, due = q.fresh || (this.frame + q.turn) % every === 0 || q.skipper !== null && far < 30;
    if (!q.fresh && !due) { MI.multiplyMatrices(M, q.rel).decompose(c.root.position, c.root.quaternion, W); if (c.root.visible) c.cullTo(this.frustum); return; }
    const d = Math.min(0.1, q.owed); q.owed = 0;
    if (q.skipper) {
      const g = this.going; g.ahead = b.live ? m.ahead : b.pilot?.v ?? 0; g.turning = b.live ? m.turning : b.pilot?.turning ?? 0; g.steer = b.live ? m.drive : 0; g.planing = b.live ? m.planing : 0; g.heel = b.live ? m.heel : 0; g.push = 0; g.heave = 0; q.skipper.place(b.at, b.rot); q.skipper.update(d, g); b.wheel = q.skipper.turned;
    } else {
      this.stand(b, h, c.scale); q.floor?.undo(); q.manners.undo(); c.root.position.copy(V); c.root.quaternion.copy(Q); if (c.inView || q.fresh) {
        if (p.how === "rail" && q.manners.idle) q.manners.start("rail", 30, undefined, p.rail!); this.act(d, b, h, far, lying, you); c.update(d); c.root.updateMatrixWorld(true); const yaw = Math.atan2(2 * (Q.x * Q.z + Q.w * Q.y), 1 - 2 * (Q.x * Q.x + Q.y * Q.y));
        if (q.floor) { W.set(p.at[0], p.at[1], p.at[2]).applyQuaternion(b.rot).add(b.at); q.floor.apply(d, true, W.y + 0.06, W.y, yaw); } if (!q.manners.idle) q.manners.apply(d, yaw);
      }
    }
    q.fresh = false; c.root.updateMatrix(); q.rel.copy(MI.copy(M).invert()).multiply(c.root.matrix); c.root.visible = show && c.settled; c.cullTo(this.frustum);
  }
  /** now and then: a shift of the weight, a look about, a word; and somebody waves as you come by */
  private act(dt: number, b: Boat, h: Hand, far: number, lying: boolean, you: THREE.Vector3 | null): void {
    const q = h.body!, c = q.c, w = h.m.place.how; if (you && q.way <= 0 && w !== "crouch" && w !== "rail" && far < 40) { const d = b.at.distanceTo(you); if (d < 30 && d > 5) { q.way = 40 + 50 * this.luck(h); if (this.luck(h) < (h.m.child ? 0.95 : 0.55)) q.manners.start("wave", 2.4 + this.luck(h)); } } q.way -= dt;
    if ((h.next -= dt) > 0) return; h.next = 6 + 11 * this.luck(h); const k = this.luck(h); if (w === "stand" && k < 0.5 && c.playing !== BREAKS[0]) { const n = BREAKS[Math.floor(this.luck(h) * 3)]!; c.play(n, 0.4); h.next = Math.max(1, c.clipLength(n) - 0.4); return; } if (w === "stand") c.play(STOOD[h.m.seed % 2]!, 0.45);
    if (k > 0.55 && (w === "stand" || w === "sit" || w === "floor") && q.manners.idle) q.manners.start("talk", 1.6 + 2 * this.luck(h)); void lying;
  }
}
