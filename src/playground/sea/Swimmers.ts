import * as THREE from "three";
import { FLOATS, SwimPose, type Strokes } from "../../engine/animation/SwimPose";
import type { CharacterAssets } from "../../engine/character/assets";
import { Character } from "../../engine/character/Character";
import { personFor, type DressName } from "../../engine/character/people/look";
import { seenOf, type Figures, type Seen } from "../../world/real/sea/figures";
import type { Bather } from "../../world/real/sea/lanes";
import { STAND_CLIP } from "../drive/DriverBody";
import { seedOf } from "./crew";

/**
 * People bathing off Kubbar's beach, by the boats they came in: each keeps to their own few metres of water, treading it a while, swimming
 * an easy breaststroke round to somewhere else, and treading again. Far off, a head and shoulders in the water.
 */
interface Swimmer { b: Bather; at: THREE.Vector3; yaw: number; v: number; to: { x: number; z: number }; rest: number; seen: Seen | null; params: Character["params"] | null; body: Character | null; strokes: Strokes; day: number; here: boolean; dice: number }
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3();

export class Swimmers {
  readonly all: Swimmer[]; private readonly pose = new SwimPose(); private wait = 0; private readonly near: number; private readonly frustum = new THREE.Frustum(); private readonly M = new THREE.Matrix4();
  constructor(private readonly o: { scene: THREE.Scene; assets: CharacterAssets; mobile: boolean; camera: THREE.Camera; surface(x: number, z: number): number }, bathers: readonly Bather[]) {
    this.near = o.mobile ? 38 : 75; this.all = bathers.slice(0, o.mobile ? 2 : bathers.length).map((b, i) => ({ b, at: new THREE.Vector3(b.x, 0, b.z), yaw: i * 2, v: 0, to: { x: b.x, z: b.z }, rest: 3 + i * 4, seen: null, params: null, body: null, strokes: { tread: 1, breast: 0, crawl: 0, phase: i * 0.3, kick: i * 0.37, bank: 0, dip: 0, under: 0, sink: 0, reach: 0 }, day: -1, here: false, dice: i * 7919 + 13 }));
  }
  private r(s: Swimmer): number { s.dice = (s.dice + 0x6d2b79f5) | 0; let t = Math.imul(s.dice ^ (s.dice >>> 15), 1 | s.dice); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  /** Once a frame: `out`, whether anyone bathes just now. True: a body was made. */
  update(dt: number, eye: THREE.Vector3, out: boolean, day: number, busy: boolean): boolean {
    this.wait -= dt; let made = false; const cam = this.o.camera; if (this.all[0] && Math.hypot(this.all[0].b.x - eye.x, this.all[0].b.z - eye.z) > 900) { for (const s of this.all) { s.here = out; if (s.body) this.gone(s); } return false; } this.frustum.setFromProjectionMatrix(this.M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    for (const s of this.all) {
      const far = Math.hypot(s.at.x - eye.x, s.at.z - eye.z); if (far > 260) s.here = out; if (!s.here) { if (s.body) this.gone(s); continue; }
      if (s.day !== day && !s.body && (far > 150 || !s.params)) { s.day = day; const d: DressName = s.b.woman ? "sportHijab" : "sport"; s.params = personFor(seedOf(`bather ${s.b.x}`, day), { place: "corniche", dress: d, years: 19 + 24 * this.r(s), hour: 14 }); s.seen = seenOf(s.params); }
      if (dt > 0) this.swim(s, dt); const y = this.o.surface(s.at.x, s.at.z);
      if (!s.body) { if (far < this.near && !busy && !made && this.wait <= 0 && dt > 0) { made = true; this.wait = 0.3; const c = s.body = new Character(this.o.assets, s.params!); c.finest = Math.max(1, this.o.assets.people?.finest ?? 0); c.whenKitCame = () => c.apply(c.params); c.play(STAND_CLIP, 0); c.soak(1); this.o.scene.add(c.root); } else continue; }
      const c = s.body!, H = c.params.height / 100; if (far > this.near + 18) { this.gone(s); continue; } c.cullTo(this.frustum); c.root.position.set(s.at.x, y - FLOATS * H, s.at.z); c.root.quaternion.setFromAxisAngle(UP, s.yaw); c.root.visible = c.settled; if (!c.inView) continue; c.sea(y); c.update(dt); this.pose.apply(c, 1, s.strokes); c.root.updateMatrixWorld(true);
    } return made;
  }
  /** those too far off for a body */
  afar(f: Figures): void { for (const s of this.all) if (s.here && s.seen && !(s.body && s.body.root.visible)) f.add(s.seen, "stand", P.set(s.at.x, this.o.surface(s.at.x, s.at.z) - FLOATS * 1.72 * s.seen.tall, s.at.z), Q.setFromAxisAngle(UP, s.yaw)); }
  private gone(s: Swimmer): void { const c = s.body!; s.body = null; c.root.removeFromParent(); c.dispose(); }
  private swim(s: Swimmer, dt: number): void {
    const k = s.strokes, dx = s.to.x - s.at.x, dz = s.to.z - s.at.z, d = Math.hypot(dx, dz), e = (t: number) => 1 - Math.exp(-dt / t); let want = 0;
    if (s.rest > 0) { if ((s.rest -= dt) <= 0) { const a = this.r(s) * 6.283, r = 3 + (s.b.r - 3) * Math.sqrt(this.r(s)); s.to.x = s.b.x + Math.sin(a) * r; s.to.z = s.b.z + Math.cos(a) * r; } s.yaw = wrap(s.yaw + Math.sin(s.rest * 0.35) * 0.12 * dt); }
    else if (d < 0.8) s.rest = 9 + 20 * this.r(s); else { const off = wrap(Math.atan2(dx, dz) - s.yaw); s.yaw = wrap(s.yaw + Math.max(-1.1, Math.min(1.1, off * 1.8)) * dt); want = 0.75 * Math.max(0.12, Math.cos(off)) * Math.min(1, d / 1.6); want *= 1 + 0.16 * k.breast * Math.cos((k.phase - 0.84) * Math.PI * 2); }
    s.v += (want - s.v) * e(want > s.v ? 0.45 : 0.7); s.at.x += Math.sin(s.yaw) * s.v * dt; s.at.z += Math.cos(s.yaw) * s.v * dt; const swim = smooth(0.2, 0.62, s.v); if (k.tread > 0.97) k.phase = Math.floor(k.phase) + 0.72; k.tread += (1 - swim - k.tread) * e(0.3); k.breast = 1 - k.tread; k.kick = (k.kick + dt * k.tread * 1.05) % 1024; k.phase = (k.phase + dt * k.breast * (0.3 + 0.24 * s.v)) % 1024;
  }
}
