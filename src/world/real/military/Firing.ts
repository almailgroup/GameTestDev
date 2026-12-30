import * as THREE from "three";
import type { FlownJet } from "../../../playground/fly/hangar";
import { Blasts } from "./Blasts";
import { aimed, ARM_NAMES, ARMS, armOf, CANNON, foresee, LIGHTS, BURNS, shot, step, type Arm, type P3, type Shot } from "./ordnance";
import { loadWeapons } from "./jetModel";
import { inRange, TARGETS, type Target } from "./range";
import type { WeaponId } from "./types";

/**
 * The player's warplane's weapons, wherever it flies (ordnance.ts has the flying, Blasts.ts what's seen):
 * what's chosen, what's left, the mark where it would come down, and everything in the air until it does. What's hung under the wings
 * goes from there as it's let go. A missile bends onto the range's old iron; elsewhere it goes where the nose points. Nobody's hurt by any
 * of it: those near run off. No points and no clock.
 */
export interface FiringOptions {
  scene: THREE.Scene; stage: HTMLElement; mobile: boolean; heightAt(x: number, z: number): number;
  /** what stands in the way from one place to the next (a building), and where: null, nothing */ wall?(a: P3, b: P3): P3 | null; /** open water */ sea?(x: number, z: number): boolean;
  /** something's gone off there, on the ground: those near take fright */ fright?(x: number, z: number, r: number): void;
  /** the range's own things: blackened, knocked about */ scorch?(id: string, k: number): void; shift?(id: string, o: { roll?: number; turn?: number; up?: number }): void;
  sound?: { cannon(on: boolean, rate: number): void; let(arm: Arm): void; blast(x: number, y: number, z: number, k: number): void; /** somebody else's cannon, there */ far?(x: number, z: number): void };
  rumble?(low: number, high: number, ms: number): void; toast(t: string): void;
}
interface Flying extends Shot { thing: THREE.Object3D | null; was: P3; /** what it looks like isn't here yet (another player's) */ bare?: boolean }
export interface ArmsTold { /** what's chosen, and how many are left */ name: string; left: number }
const V = new THREE.Vector3(), Q = new THREE.Quaternion(), FWD = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1), P = new THREE.Vector3();

export class Firing {
  readonly blasts: Blasts; arm: Arm = "cannon";
  private readonly air: Flying[] = []; private readonly mark = document.createElement("div");
  private jet: FlownJet["jet"] | null = null; private rounds = 0; private owed = 0; private wait = 0; private fresh = false; private firing = false;
  private readonly hurt = new Map<string, number>(); private target: Target | null = null; private end: { x: number; y: number; z: number; t: number; down: boolean } | null = null; private look = 0;
  private readonly told_: ArmsTold = { name: "", left: 0 }; private readonly ground: (x: number, z: number) => number;
  constructor(private readonly o: FiringOptions) { this.blasts = new Blasts(o.scene, o.mobile); this.ground = (x, z) => o.heightAt(x, z); this.mark.className = "flight-aim"; this.mark.hidden = true; this.mark.innerHTML = '<svg viewBox="-24 -24 48 48" aria-hidden="true"><path class="dot" d="M-14 0H-5M5 0H14M0 -14V-5M0 5V14"/><path class="box" d="M-18 -10V-18H-10M10 -18H18V-10M18 10V18H10M-10 18H-18V10"/></svg>'; o.stage.append(this.mark); }

  // ---- playing online ----
  /** what you let go, for the others */
  tell: ((w: { arm: "bomb" | "missile"; w: WeaponId; at: P3; v: P3; to: P3; aim: string | null }) => void) | null = null;
  /** the cannon's going just now */
  get bursting(): boolean { return this.firing; }
  private meshes: Map<WeaponId, THREE.Object3D> | null = null; private readonly owes = new Map<number, { shells: number; sound: number }>();
  /** Another player's let this go: it falls, and lands, as it does for him. */
  theirs(w: { arm: "bomb" | "missile"; w: WeaponId; at: P3; v: P3; to: P3; aim: string | null }): void {
    if (this.air.length > 160) return; FWD.set(w.to.x, w.to.y, w.to.z).normalize(); const t = w.aim === null ? null : TARGETS.find(q => q.id === w.aim) ?? null, s = shot(w.arm, w.at, w.v, FWD, t) as Flying; s.thing = null; s.was = { ...s.at }; this.air.push(s); s.bare = true;
    const hang = (): void => { const m = this.meshes?.get(w.w); if (!m || !this.air.includes(s)) return; const o = s.thing = m.clone(); o.userData.turn = m.quaternion.clone(); o.visible = true; this.o.scene.add(o); };
    if (this.meshes) hang(); else void loadWeapons().then(m => { this.meshes = m; hang(); }, () => { /* (unseen, then, till it lands) */ });
  }
  /** Another player's cannon, while it's going: player `n`, his jet, where it is and how it goes. */
  gun(n: number, id: FlownJet["id"], at: P3, rot: THREE.Quaternion, v: P3, dt: number): void {
    const c = CANNON[id]; if (!c || dt <= 0) return; let q = this.owes.get(n); if (!q) this.owes.set(n, q = { shells: 0, sound: 0 }); q.shells += Math.min(dt, 0.2) * c.rate / 5; const big = id === "a10" ? 1.5 : 1;
    while (q.shells >= 1) { q.shells--; if (this.air.length > 260) continue; FWD.set((Math.random() - 0.5) * 0.007, (Math.random() - 0.5) * 0.007, 1).normalize().applyQuaternion(rot); V.set(...c.at).applyQuaternion(rot).add(P.set(at.x, at.y, at.z)); const s = shot("cannon", V, v, FWD) as Flying; s.thing = null; s.was = { ...s.at }; s.age = -Math.random() * dt * 0.5; this.air.push(s); }
    V.set(...c.at).setZ(c.at[2] + 1.1).applyQuaternion(rot).add(P.set(at.x, at.y, at.z)); this.blasts.flash(V.x, V.y, V.z, 0.36 * big, v); if ((q.sound -= dt) <= 0) { q.sound = 0.09; this.o.sound?.far?.(at.x, at.z); }
  }

  private static hung(jet: FlownJet["jet"] | null): THREE.Object3D[] { return jet?.root.getObjectByName("stores")?.children ?? []; }
  private readonly left = (a: Arm): number => { if (a === "cannon") return this.rounds; let n = 0; for (const s of Firing.hung(this.jet)) if (s.visible && armOf(s.name as WeaponId) === a) n++; return n; };
  private has(id: FlownJet["id"], a: Arm): boolean { return a === "cannon" ? !!CANNON[id] : Firing.hung(this.jet).some(s => armOf(s.name as WeaponId) === a); }
  /** what's chosen and left, for the display (null: it carries nothing, or it's not in the air with its wheels up) */
  told(f: FlownJet | null): ArmsTold | null { if (!f || f.onGround || f.gear > 0.02 || !this.any(f)) return null; const s = this.told_; s.name = ARM_NAMES[this.arm]; s.left = this.left(this.arm); return s; }
  private any(f: FlownJet): boolean { return ARMS.some(a => this.has(f.id, a)); }
  /** its weapons can be reached for: in the air, wheels up, something to fire */
  armed(f: FlownJet | null): boolean { return !!f && this.told(f) !== null; }
  /** all it carries and how much is left of each, for the list of controls */
  kit(f: FlownJet): { name: string; left: number; on: boolean }[] { return ARMS.filter(a => this.has(f.id, a)).map(a => ({ name: ARM_NAMES[a], left: this.left(a), on: a === this.arm })); }
  /** `say`: nothing on the glass or the display says what it is now */
  next(f: FlownJet | null, say: boolean): void { if (!this.armed(f)) return; let i = ARMS.indexOf(this.arm); for (let k = 0; k < 3; k++) { i = (i + 1) % 3; if (this.has(f!.id, ARMS[i]!)) break; } this.arm = ARMS[i]!; this.fresh = false; this.look = 0; if (!this.left(this.arm) || say) this.o.toast(this.left(this.arm) ? ARM_NAMES[this.arm] : `${ARM_NAMES[this.arm]}: none left. There's more at your stand`); }

  /** Each frame the game goes on. `pressed`: the trigger went down just now, in play; `held`: it still is. */
  update(dt: number, f: FlownJet | null, pressed: boolean, held: boolean): void {
    if (f?.jet !== this.jet && f) { this.jet = f.jet; const kept = f.jet.root.userData as { rounds?: number }; this.rounds = kept.rounds ??= CANNON[f.id]?.rounds ?? 0; this.arm = "cannon"; if (!this.has(f.id, "cannon")) this.arm = "bomb"; } else if (!f) this.jet = null;
    const up = this.armed(f); if (!up || !held) this.fresh = false; if (up && pressed) this.fresh = true;
    if (up && !this.has(f!.id, this.arm)) { const a = ARMS.find(q => this.has(f!.id, q)); if (a) this.arm = a; }
    this.wait -= dt; let burst = false;
    if (dt > 0 && up) this.aim(f!, dt); else if (!up) { this.end = null; this.target = null; }
    if (dt > 0 && up && this.fresh) {
      if (!this.left(this.arm)) { this.fresh = false; this.o.toast(`${ARM_NAMES[this.arm]}: none left. There's more at your stand`); }
      else if (this.arm === "cannon") { burst = true; this.shells(f!, dt); }
      else { this.fresh = false; if (this.wait <= 0) this.drop(f!); }
    }
    if (burst !== this.firing) { this.firing = burst; this.o.sound?.cannon(burst, f ? CANNON[f.id]?.rate ?? 100 : 100); } if (burst) this.o.rumble?.(0.25, 0.4, 60);
    this.fly(dt); this.blasts.update(dt);
  }
  /** where what's chosen would go, a few times a second */
  private aim(f: FlownJet, dt: number): void {
    if ((this.look -= dt) > 0) return; this.look = 0.07;
    FWD.copy(Z).applyQuaternion(f.rot); this.target = this.arm === "missile" ? aimed(f.at, FWD, this.ground) : null;
    this.end = foresee(this.arm, f.at, f.vel, FWD, this.ground, this.target);
  }
  private shells(f: FlownJet, dt: number): void {
    const c = CANNON[f.id]!, big = f.id === "a10" ? 1.5 : 1; this.owed += dt * c.rate; const n = Math.min(this.rounds, Math.floor(this.owed)); this.owed -= n; if (n <= 0) return; this.rounds -= n; f.jet.root.userData.rounds = this.rounds;
    // (one in five is drawn, and stands for the others)
    this.every += n; while (this.every >= 5) { this.every -= 5; FWD.set((Math.random() - 0.5) * 0.007, (Math.random() - 0.5) * 0.007, 1).normalize().applyQuaternion(f.rot); V.set(...c.at).applyQuaternion(f.rot).add(f.at); const s = shot("cannon", V, f.vel, FWD) as Flying; s.thing = null; s.was = { ...s.at }; s.age = -Math.random() * dt * 0.5; this.air.push(s); }
    V.set(...c.at).setZ(c.at[2] + 1.1).applyQuaternion(f.rot).add(f.at); this.blasts.flash(V.x, V.y, V.z, 0.36 * big, f.vel);
  }
  private every = 0;
  private drop(f: FlownJet): void {
    const hung = Firing.hung(f.jet).find(s => s.visible && armOf(s.name as WeaponId) === this.arm); if (!hung) return; this.wait = 0.35; f.jet.root.updateMatrixWorld(true);
    const thing = hung.clone(); hung.getWorldPosition(thing.position); f.jet.root.getWorldQuaternion(Q); thing.quaternion.copy(Q).multiply(hung.quaternion); hung.getWorldScale(thing.scale); hung.visible = false; thing.visible = true;
    thing.userData.turn = hung.quaternion.clone(); this.o.scene.add(thing); FWD.copy(Z).applyQuaternion(f.rot); V.set(0, -2.5, 0).applyQuaternion(f.rot).add(f.vel);
    const s = shot(this.arm, thing.position, V, FWD, this.target) as Flying; s.thing = thing; s.was = { ...s.at }; this.air.push(s); this.tell?.({ arm: this.arm as "bomb" | "missile", w: hung.name as WeaponId, at: { ...s.at }, v: { ...s.v }, to: { ...s.to }, aim: this.arm === "missile" ? this.target?.id ?? null : null }); this.o.sound?.let(this.arm); this.o.rumble?.(0.5, 0.2, 110);
  }
  private fly(dt: number): void {
    this.blasts.begin();
    for (let i = this.air.length; i--;) {
      const s = this.air[i]!; if (dt > 0) {
        const lit = s.arm === "missile" && s.age > LIGHTS && s.age < LIGHTS + BURNS; Object.assign(s.was, s.at); let r = step(s, dt, this.ground);
        // (a building in its way: that's as far as it goes)
        const w = r !== "gone" && s.age > 0 && s.at.y < this.ground(s.at.x, s.at.z) + 450 ? this.o.wall?.(s.was, s.at) : null; if (w) { Object.assign(s.at, w); r = "down"; }
        if (lit) this.blasts.trail(s.was, s.at, true);
        if (r !== "fly") { if (s.thing) s.thing.removeFromParent(); this.air.splice(i, 1); if (r === "down") this.lands(s); continue; }
      }
      if (s.thing) { s.thing.position.set(s.at.x, s.at.y, s.at.z); FWD.set(s.to.x, s.to.y, s.to.z); s.thing.quaternion.setFromUnitVectors(Z, FWD).multiply(s.thing.userData.turn as THREE.Quaternion); }
      else if (!s.bare) { const v = Math.hypot(s.v.x, s.v.y, s.v.z); this.blasts.line(s.at.x, s.at.y, s.at.z, s.v.x / v, s.v.y / v, s.v.z / v, Math.min(14, Math.max(1, s.age * v))); }
    }
  }
  private lands(s: Flying): void {
    const { x, y, z } = s.at, t = s.hit, sea = !!this.o.sea?.(x, z);
    if (s.arm === "cannon") { this.blasts.spit(x, y, z, !!t, 1); if (t) this.wound(t, 0.06); if (!sea && !inRange(x, z)) this.o.fright?.(x, z, 60); return; }
    const k = s.arm === "bomb" ? 1.7 : 1, h = this.o.heightAt, foot = h(x, z); this.blasts.blast(x, Math.max(y, foot), z, k, !!t && t.kind !== "panel");
    if (y < foot + 4 && !sea) this.blasts.crater(x, foot, z, 10 * k, { x: (h(x + 3, z) - h(x - 3, z)) / 6, z: (h(x, z + 3) - h(x, z - 3)) / 6 });
    if (t) this.wound(t, 1, true); this.o.sound?.blast(x, foot, z, k); if (!sea) this.o.fright?.(x, z, 220 * k);
  }
  private wound(t: Target, by: number, knock = false): void {
    const k = Math.min(1, (this.hurt.get(t.id) ?? 0) + by); this.hurt.set(t.id, k); this.o.scorch?.(t.id, k * 0.8); if (knock && t.kind !== "container") this.o.shift?.(t.id, { roll: (Math.random() - 0.5) * 0.24, turn: (Math.random() - 0.5) * 0.5 });
  }
  /** once the camera's where it will be: the mark over the place it'd come down, or round what a missile is on. `shown`: nothing else is over the game; `inside`: from the seat, over its board nothing's marked */
  show(camera: THREE.PerspectiveCamera, shown: boolean, inside: boolean): void {
    const e = this.end, t = this.target, box = !!t; let on = shown && !!e && (e.down || box) && this.left(this.arm) > 0;
    if (on) { P.set(box ? t!.x : e!.x, box ? this.o.heightAt(t!.x, t!.z) + (t!.up ?? 0) + t!.size[1] / 2 : e!.y, box ? t!.z : e!.z); on = V.copy(P).applyMatrix4(camera.matrixWorldInverse).z < -20; P.project(camera); on &&= Math.abs(P.x) < 0.97 && P.y < 0.95 && P.y > (inside ? -0.3 : -0.95); }
    if (this.mark.hidden === on) this.mark.hidden = !on; if (!on) return;
    this.mark.style.transform = `translate(${((P.x * 0.5 + 0.5) * this.o.stage.clientWidth).toFixed(1)}px,${((0.5 - P.y * 0.5) * this.o.stage.clientHeight).toFixed(1)}px)`; const c = `flight-aim${box ? " on-it" : ""}`; if (this.mark.className !== c) this.mark.className = c;
  }
  dispose(): void { for (const s of this.air) s.thing?.removeFromParent(); this.blasts.dispose(); this.mark.remove(); }
}
