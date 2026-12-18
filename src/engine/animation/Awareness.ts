import * as THREE from "three";
import type { Character } from "../character/Character";
import { solveTwoBone } from "./FootIK";

/**
 * Reacting to what's around before it arrives, as people do. Something flying at the body (a ball):
 *
 * - **Notice and look:** once it's on its way and will pass near (within about a second), the head
 *   and upper body turn to follow it, after a human reaction time.
 * - **Cover:** if it's about to strike the head or chest (a third of a second away, and close), the
 *   forearms come up in front of the face, the head turns away and ducks, the shoulders hunch.
 *
 * Both blend in and out smoothly over the animation (applied after it each frame: the character's
 * update restores the clip's pose, so nothing needs undoing). Call `see` with what's flying each
 * frame, then `apply`.
 */

export interface Threat {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
}

export interface AwarenessSettings {
  /** 0 … 1: how much they look at things coming */
  look: number;
  /** 0 … 1: how much they cover up */
  cover: number;
  /** seconds before they react to something new */
  reaction: number;
}

export const AWARENESS: AwarenessSettings = { look: 1, cover: 1, reaction: 0.18 };

const P = new THREE.Vector3(), D = new THREE.Vector3(), X = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
const left = new THREE.Vector3(), fwd = new THREE.Vector3(), Q = new THREE.Quaternion(), W = new THREE.Quaternion(), PQ = new THREE.Quaternion();

/** turn a bone by `angle` about a world axis */
function turn(bone: THREE.Object3D | undefined, axis: THREE.Vector3, angle: number): void {
  if (!bone?.parent || Math.abs(angle) < 1e-5) return;
  Q.setFromAxisAngle(axis, angle);
  bone.getWorldQuaternion(W);
  bone.parent.getWorldQuaternion(PQ);
  bone.quaternion.copy(PQ.invert().multiply(Q.multiply(W)));
  bone.updateMatrixWorld(true);
}

export class Awareness {
  /** 0 … 1, eased: looking at something, and covering up */
  looking = 0;
  covering = 0;
  /** what's being watched (world), and from which side it's coming */
  private readonly target = new THREE.Vector3();
  private readonly from = new THREE.Vector3(0, 0, 1);
  /** seconds the nearest threat has been seen (reacting only after the reaction time) */
  private seen = 0;
  private wantLook = 0;
  private wantCover = 0;
  /** aimed at the head (1) or lower (0) */
  private high = 1;

  constructor(private readonly c: Character, readonly settings: AwarenessSettings = AWARENESS) {}

  /** What's flying about now, with the gravity it falls under. */
  see(threats: readonly Threat[], gravity: number, dt: number): void {
    const c = this.c;
    const head = c.bone("Head"), chest = c.bone("spine_03");
    this.wantLook = this.wantCover = 0;
    if (!head || !chest) return;
    const k = c.scale;
    head.getWorldPosition(P);
    const headY = P.y + 0.08 * k;
    chest.getWorldPosition(P);
    const mid = P.clone().setY((P.y + headY) / 2);
    let best: { t: number; miss: number; at: THREE.Vector3; pos: THREE.Vector3; vel: THREE.Vector3 } | null = null;
    for (const th of threats) {
      const speed = th.vel.length();
      if (speed < 4) continue;
      // when it passes closest to the upper body (ignoring its fall, then putting it in)
      D.subVectors(mid, th.pos);
      const t = D.dot(th.vel) / (speed * speed);
      if (t < 0 || t > 1.2) continue;
      X.copy(th.pos).addScaledVector(th.vel, t);
      X.y -= 0.5 * gravity * t * t;
      const miss = X.distanceTo(mid);
      if (miss > 1.3) continue;
      if (!best || t < best.t) best = { t, miss, at: X.clone(), pos: th.pos, vel: th.vel };
    }
    if (!best) { this.seen = 0; return; }
    this.seen += dt;
    if (this.seen < this.settings.reaction) return;
    this.target.copy(best.pos);
    this.from.copy(best.vel).multiplyScalar(-1).normalize();
    this.high = THREE.MathUtils.clamp((best.at.y - (mid.y - 0.25 * k)) / (0.45 * k), 0, 1);
    this.wantLook = this.settings.look * THREE.MathUtils.clamp(1.3 - best.miss, 0, 1);
    // about to strike the upper body: cover up
    if (best.t < 0.4 && best.miss < 0.45 * k && best.at.y > mid.y - 0.35 * k) this.wantCover = this.settings.cover;
  }

  apply(dt: number): void {
    // covering comes fast (a reflex), looking a little slower; both let go gently
    this.looking += (this.wantLook - this.looking) * (1 - Math.exp(-dt / (this.wantLook > this.looking ? 0.12 : 0.4)));
    this.covering += (this.wantCover - this.covering) * (1 - Math.exp(-dt / (this.wantCover > this.covering ? 0.06 : 0.35)));
    if (this.looking < 0.01 && this.covering < 0.01) return;
    const c = this.c;
    c.root.updateMatrixWorld(true);
    left.set(1, 0, 0).applyQuaternion(c.root.quaternion);
    fwd.set(0, 0, 1).applyQuaternion(c.root.quaternion);
    const neck = c.bone("neck_01"), head = c.bone("Head"), s3 = c.bone("spine_03"), s2 = c.bone("spine_02");
    if (!head) return;

    // look: turn towards it (head most, chest a little), as far as a neck and back can
    head.getWorldPosition(P);
    D.subVectors(this.target, P);
    const yaw = THREE.MathUtils.clamp(Math.atan2(D.dot(left), D.dot(fwd)), -1.3, 1.3);
    const pitch = THREE.MathUtils.clamp(Math.atan2(D.y, Math.hypot(D.dot(left), D.dot(fwd))), -0.5, 0.6);
    const lw = this.looking * (1 - this.covering);
    turn(s2, up, yaw * 0.15 * lw);
    turn(s3, up, yaw * 0.2 * lw);
    turn(neck, up, yaw * 0.3 * lw);
    turn(head, up, yaw * 0.35 * lw);
    const side = X.crossVectors(up, D).normalize();
    if (side.lengthSq() > 0.5) { turn(neck, side, -pitch * 0.4 * lw); turn(head, side, -pitch * 0.4 * lw); }

    // cover: shoulders hunch, head turns away and down, forearms up in front of the face
    const cw = this.covering;
    if (cw < 0.01) return;
    const away = Math.sign(this.from.dot(left)) || 1;
    turn(s3, left, 0.18 * cw);
    turn(neck, up, -away * 0.35 * cw);
    turn(head, up, -away * 0.3 * cw);
    turn(neck, left, 0.25 * cw);
    turn(head, left, 0.15 * cw);
    const k = c.scale;
    head.getWorldPosition(P);
    const towards = this.from.clone().setY(0).normalize();
    if (towards.lengthSq() < 0.5) towards.copy(fwd);
    // the hands go between the face (or chest, for something lower) and what's coming
    const guard = P.clone().addScaledVector(up, (0.02 - (1 - this.high) * 0.28) * k).addScaledVector(towards, 0.24 * k);
    const across = X.crossVectors(up, towards).normalize();
    for (const s of ["l", "r"] as const) {
      const ua = c.bone(`upperarm_${s}`), la = c.bone(`lowerarm_${s}`), hand = c.bone(`hand_${s}`);
      if (!ua || !la || !hand) continue;
      const now = hand.getWorldPosition(new THREE.Vector3());
      const sideSign = s === "l" ? 1 : -1;
      const want = guard.clone().addScaledVector(across, sideSign * across.dot(left) * 0.08 * k).addScaledVector(up, s === "l" ? 0.04 * k : -0.03 * k);
      const target = now.lerp(want, cw);
      const handQ = hand.getWorldQuaternion(new THREE.Quaternion());
      solveTwoBone({ thigh: ua, calf: la, foot: hand }, target, s === "l" ? left.clone().negate() : left.clone());
      // the hand keeps its angle (turned a little to face out)
      const pq = hand.parent!.getWorldQuaternion(new THREE.Quaternion());
      hand.quaternion.copy(pq.invert().multiply(handQ));
      hand.updateMatrixWorld(true);
    }
  }
}
