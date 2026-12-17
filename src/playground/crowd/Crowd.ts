import * as THREE from "three";
import type { CharacterAssets } from "../../engine/character/assets";
import { Character } from "../../engine/character/Character";
import { fromSeed, rng } from "../../engine/character/params";
import { capsuleFor } from "../../engine/physics/CharacterBody";
import type { Body, PhysicsWorld } from "../../engine/physics/PhysicsWorld";
import { Ragdoll } from "../../engine/ragdoll/Ragdoll";

/**
 * People walking around the plain south of the course: each made from a seed, wandering between
 * random spots, now and then stopping to stand, talk or look at their phone. They steer around each
 * other and around the player.
 *
 * Each has a capsule in the physics world that moves with them (kinematic: they push, they aren't
 * pushed), so the player bumps into them.
 *
 * Punched, they stagger back (pushed by the punch's momentum) and lose balance; hit hard enough, or
 * again before they've recovered, they go limp: a ragdoll that falls under gravity, then gets up from
 * however it landed and runs off.
 */

const WALKS = ["Walk_Loop", "Walk_Loop", "Walk_Loop", "Walk_Formal_Loop", "Walk_Carry_Loop", "Jog_Fwd_Loop"] as const;
const IDLES = ["Idle_Loop", "Idle_Talking_Loop", "Idle_TalkingPhone_Loop", "Idle_FoldArms_Loop"] as const;
/** where they wander: x -AREA … AREA, z ZONE.min … ZONE.max (south of the start) */
const AREA = 22;
const ZONE = { min: 3, max: 26 };

export interface Walker {
  c: Character;
  seed: number;
  mode: "walk" | "stand" | "lineup" | "held" | "hurt" | "down" | "getup";
  walk: string;
  idle: string;
  pace: number;
  target: THREE.Vector2;
  heading: number;
  until: number;
  /** where to stand in the line-up */
  slot?: THREE.Vector2;
  /** their capsule in the physics world */
  body?: Body;
  /** how close to falling over they are, 0 … 1 (punches add to it; it wears off) */
  balance: number;
  /** how fast a blow is pushing them, m/s on the ground */
  knock: THREE.Vector2;
  /** while knocked down */
  ragdoll?: Ragdoll;
  /** where the last blow came from */
  from: THREE.Vector3;
  /** running away from a fight */
  fleeing: boolean;
}

/** Where a punch landed. */
export interface Strike {
  who: Walker;
  part: "head" | "chest" | "belly";
  point: THREE.Vector3;
  knockedDown: boolean;
}

export interface FightSettings {
  /** how much it takes to knock someone down (1 = default; 2 = twice as much) */
  toughness: number;
}

export const FIGHT: FightSettings = { toughness: 1 };

export class Crowd {
  readonly people: Walker[] = [];
  private time = 0;
  private lined = false;

  /** the player, steered around */
  readonly avoid = new THREE.Vector3(1e6, 0, 1e6);

  constructor(private readonly scene: THREE.Scene, private readonly assets: CharacterAssets, private readonly world?: PhysicsWorld) {}

  /** Replace everyone with `count` new people, from seeds derived from `seed`. */
  fill(count: number, seed: number): void {
    for (const w of this.people) { w.ragdoll?.dispose(); w.c.dispose(); if (w.body) this.world?.remove(w.body); }
    this.people.length = 0;
    const r = rng(seed);
    for (let i = 0; i < count; i++) {
      const s = Math.floor(r() * 2 ** 31);
      const pr = rng(s ^ 0x5bd1e995);
      const c = new Character(this.assets, fromSeed(s));
      const spot = this.spot(pr);
      c.root.position.set(spot.x, 0, spot.y);
      const walker: Walker = {
        c, seed: s, mode: "walk",
        walk: WALKS[Math.floor(pr() * WALKS.length)]!,
        idle: IDLES[Math.floor(pr() * IDLES.length)]!,
        pace: 0.9 + pr() * 0.2,
        target: this.spot(pr),
        heading: pr() * Math.PI * 2,
        until: 0,
        balance: 0,
        knock: new THREE.Vector2(),
        from: new THREE.Vector3(),
        fleeing: false,
      };
      c.root.rotation.y = walker.heading;
      c.play(walker.walk, 0, walker.pace);
      // start each at a different point of their walk
      c.update(pr() * 2);
      this.scene.add(c.root);
      if (this.world) {
        const cap = capsuleFor(c.params.height / 100, c.params.weight, c.params.muscle, c.mass);
        walker.body = this.world.addStandingCapsule(cap.radius * 0.9, cap.height, c.root.position, { motion: "kinematic" });
      }
      this.people.push(walker);
    }
    this.lined = false;
  }

  /** a random place in their part of the plain */
  private spot(r: () => number = Math.random): THREE.Vector2 {
    return new THREE.Vector2((r() * 2 - 1) * AREA, ZONE.min + r() * (ZONE.max - ZONE.min));
  }

  /** Everyone stands in a row by height, facing the camera; again to let them go. */
  lineUp(on = !this.lined): void {
    this.lined = on;
    if (!on) {
      for (const w of this.people) if (w.mode === "lineup") this.wander(w);
      return;
    }
    const order = this.people.filter(w => w.mode !== "held" && !this.fighting(w)).sort((a, b) => a.c.params.height - b.c.params.height);
    const gap = 0.85;
    order.forEach((w, i) => {
      w.mode = "lineup";
      w.slot = new THREE.Vector2((i - (order.length - 1) / 2) * gap, ZONE.min + 2);
      w.target.copy(w.slot);
      w.c.play(w.walk === "Jog_Fwd_Loop" ? "Walk_Loop" : w.walk, 0.3, w.pace);
    });
  }

  get linedUp(): boolean {
    return this.lined;
  }

  /** Stop someone where they are (while they're being edited), or let them go again. */
  hold(w: Walker, on: boolean): void {
    if (on) {
      w.mode = "held";
      w.c.play("Idle_Loop", 0.3);
    } else this.wander(w);
  }

  private fighting(w: Walker): boolean {
    return w.mode === "hurt" || w.mode === "down" || w.mode === "getup";
  }

  private wander(w: Walker): void {
    w.mode = "walk";
    w.fleeing = false;
    w.target = this.spot();
    w.c.play(w.walk, 0.3, w.pace);
  }

  update(dt: number, camera: THREE.Camera): void {
    this.time += dt;
    const me = new THREE.Vector2(), to = new THREE.Vector2(), push = new THREE.Vector2();
    for (const w of this.people) {
      const p = w.c.root.position;
      me.set(p.x, p.z);
      w.balance = Math.max(0, w.balance - 0.35 * dt);
      if (w.mode === "down") {
        // a ragdoll: the physics moves the body (see physicsStep); here the bones follow it
        w.ragdoll!.pose();
        if ((w.ragdoll!.still > 0.8 && w.ragdoll!.age > 1.5) || w.ragdoll!.age > 7) this.getUp(w);
        continue;
      }
      if (w.mode === "hurt" || w.mode === "getup") {
        // pushed by the blow, slowing on the ground's grip; facing where it came from
        const k = w.knock;
        p.x += k.x * dt;
        p.z += k.y * dt;
        const sp = k.length();
        if (sp > 0) k.multiplyScalar(Math.max(0, sp - 5 * dt) / sp);
        if (w.mode === "hurt") this.turnTo(w, Math.atan2(w.from.x - p.x, w.from.z - p.z), dt, 4);
        if (this.time > w.until) this.flee(w);
        w.c.update(dt);
        continue;
      }
      if (w.mode === "held") {
        // turn to face the camera
        this.turnTo(w, Math.atan2(camera.position.x - p.x, camera.position.z - p.z), dt, 3);
      } else if (w.mode === "stand") {
        if (this.time > w.until) this.wander(w);
      } else {
        to.copy(w.target).sub(me);
        const dist = to.length();
        const arrive = w.mode === "lineup" ? 0.12 : 0.8;
        if (dist < arrive && w.fleeing) this.wander(w);
        else if (dist < arrive) {
          if (w.mode === "lineup") {
            w.c.play("Idle_Loop", 0.3);
            this.turnTo(w, Math.atan2(camera.position.x - p.x, camera.position.z - p.z), dt, 4);
          } else if (Math.random() < 0.45) {
            w.mode = "stand";
            w.until = this.time + 2 + Math.random() * 6;
            w.c.play(w.idle, 0.4);
          } else w.target = this.spot();
        } else {
          // steer: towards the target, away from anyone close, and out of the middle
          to.normalize();
          push.set(0, 0);
          for (const o of this.people) {
            if (o === w) continue;
            const d = me.distanceTo(new THREE.Vector2(o.c.root.position.x, o.c.root.position.z));
            if (d < 1.3 && d > 1e-3) push.add(me.clone().sub(new THREE.Vector2(o.c.root.position.x, o.c.root.position.z)).multiplyScalar((1.3 - d) / d));
          }
          // step around the player, and keep to their own part of the plain
          const pd = Math.hypot(me.x - this.avoid.x, me.y - this.avoid.z);
          if (pd < 1.8 && pd > 1e-3) push.add(new THREE.Vector2(me.x - this.avoid.x, me.y - this.avoid.z).multiplyScalar((1.8 - pd) * 1.6 / pd));
          if (w.mode !== "lineup" && me.y < ZONE.min - 0.5) push.y += 1.5;
          to.add(push.multiplyScalar(0.9));
          // slow down for the last steps into a line-up place
          if (w.mode === "lineup" && dist < 1.2) w.c.play("Walk_Loop", 0.3, Math.max(0.35, dist / 1.2) * w.pace);
          this.turnTo(w, Math.atan2(to.x, to.y), dt, 2.6);
          const speed = w.c.speedOf(w.c.playing) * (w.mode === "lineup" && dist < 1.2 ? Math.max(0.35, dist / 1.2) : 1) * w.pace;
          p.x += Math.sin(w.heading) * speed * dt;
          p.z += Math.cos(w.heading) * speed * dt;
        }
      }
      w.c.update(dt);
    }
  }

  /** Move everyone's capsule to where they are now, arriving over `dt` seconds of physics. */
  syncBodies(dt: number): void {
    if (!this.world || dt <= 0) return;
    const q = { x: 0, y: 0, z: 0, w: 1 };
    for (const w of this.people) if (w.body) this.world.moveKinematic(w.body, w.c.root.position, q, dt);
  }

  /** Once per physics step: the ragdolls keep track of whether they've come to rest. */
  physicsStep(dt: number): void {
    for (const w of this.people) w.ragdoll?.tick(dt);
  }

  /**
   * The person most in front of `from` (within `range` m and `cone` radians of `fwd`), and the spot to
   * hit: the face if `reach` (a shoulder and how far the arm goes) gets there, otherwise the chest.
   */
  aim(from: THREE.Vector3, fwd: THREE.Vector3, reach?: { shoulder: THREE.Vector3; length: number }, range = 1.6, cone = 0.9): { who: Walker; point: THREE.Vector3 } | null {
    let best: Walker | null = null, bestScore = Infinity;
    for (const w of this.people) {
      if (w.mode === "down" || w.mode === "getup") continue;
      const p = w.c.root.position;
      const dx = p.x - from.x, dz = p.z - from.z;
      const d = Math.hypot(dx, dz);
      if (d > range || d < 1e-3) continue;
      const ang = Math.acos(Math.max(-1, Math.min(1, (dx * fwd.x + dz * fwd.z) / (d * Math.hypot(fwd.x, fwd.z)))));
      if (ang > cone) continue;
      const score = d + ang * 0.8;
      if (score < bestScore) { bestScore = score; best = w; }
    }
    if (!best) return null;
    const k = best.c.params.height / 175;
    const head = best.c.bone("Head"), chest = best.c.bone("spine_03");
    const face = head ? head.getWorldPosition(new THREE.Vector3()).setY(head.getWorldPosition(new THREE.Vector3()).y + 0.06 * k) : best.c.root.position.clone().setY(best.c.root.position.y + 1.5);
    if (!reach || !chest) return { who: best, point: face };
    // can the fist get there? (the face, give or take the head's size)
    if (face.distanceTo(reach.shoulder) < reach.length + 0.08 * k) return { who: best, point: face };
    return { who: best, point: chest.getWorldPosition(new THREE.Vector3()) };
  }

  /**
   * A fist at `fist`, moving along `dir`, with this much momentum (`impulse`, N·s): did it hit anyone?
   * If so they're pushed, lose balance, and maybe go down. `from` is where the punch came from.
   */
  strike(fist: THREE.Vector3, dir: THREE.Vector3, impulse: number, from: THREE.Vector3, s: FightSettings = FIGHT, elbow?: THREE.Vector3): Strike | null {
    let hit: Strike | null = null, bestD = Infinity;
    const v = new THREE.Vector3(), near = new THREE.Vector3();
    // the fist and forearm drive through: what's touching the line from the elbow to the fist
    const line = new THREE.Line3(elbow ?? fist, fist);
    for (const w of this.people) {
      if (w.mode === "down") continue;
      const p = w.c.root.position;
      if (Math.hypot(p.x - fist.x, p.z - fist.z) > 1.2) continue;
      const k = w.c.params.height / 175;
      for (const [part, bone, r] of [["head", "Head", 0.13], ["chest", "spine_03", 0.19], ["belly", "spine_01", 0.18]] as const) {
        const b = w.c.bone(bone);
        if (!b) continue;
        // the head bone sits at the neck: the head's middle is a little above it
        b.getWorldPosition(v);
        if (part === "head") v.y += 0.08 * k;
        line.closestPointToPoint(v, true, near);
        // the fist itself is about 5 cm across
        const d = v.distanceTo(near) - r * k - 0.05;
        if (d < 0.04 && d < bestD) { bestD = d; hit = { who: w, part, point: near.clone(), knockedDown: false }; }
      }
    }
    if (!hit) return null;
    const w = hit.who;
    const m = w.c.mass;
    w.from.copy(from);
    // momentum: the punch's impulse pushes the whole body back (most of a blow goes into the body)
    const push = new THREE.Vector2(dir.x, dir.z);
    if (push.lengthSq() > 0) push.normalize().multiplyScalar(impulse / m);
    // balance: a blow to the head rocks you more than one to the body; heavier people take more
    w.balance += (impulse / m) * (hit.part === "head" ? 1.6 : hit.part === "chest" ? 1 : 1.2) / Math.max(0.2, s.toughness);
    if (w.balance >= 1) {
      this.knockDown(w, dir, impulse, hit.point);
      hit.knockedDown = true;
    } else {
      w.mode = "hurt";
      w.knock.add(push.multiplyScalar(1.6));
      const clip = hit.part === "head" ? "Hit_Head" : "Hit_Chest";
      w.c.play(clip, 0.05, 1.1);
      w.until = this.time + Math.max(0.5, w.c.clipLength(clip) / 1.1);
    }
    return hit;
  }

  /** Go limp: the body becomes a ragdoll, moving as they were, with the blow's push where it landed. */
  private knockDown(w: Walker, dir: THREE.Vector3, impulse: number, at: THREE.Vector3): void {
    if (!this.world) return;
    const c = w.c;
    // how they were moving
    const sp = w.mode === "walk" || w.mode === "lineup" ? c.speedOf(c.playing) * w.pace : 0;
    const vel = { x: Math.sin(w.heading) * sp + w.knock.x, y: 0, z: Math.cos(w.heading) * sp + w.knock.y };
    if (w.body) { this.world.remove(w.body); w.body = undefined; }
    c.root.updateMatrixWorld(true);
    const r = new Ragdoll(this.world, c.boneMap, { mass: c.mass, facing: c.root.getWorldQuaternion(new THREE.Quaternion()), velocity: vel });
    // the blow: some where it landed, the rest through the chest (the body takes it together)
    const j = dir.clone().setY(Math.max(dir.y, 0.15)).normalize().multiplyScalar(impulse);
    r.hit(j.clone().multiplyScalar(0.4), at);
    const chest = r.where("chest", new THREE.Vector3());
    this.world.impulse(r.part("chest")!.body, j.clone().multiplyScalar(0.6), chest);
    w.ragdoll = r;
    w.mode = "down";
    w.balance = 0;
    w.knock.set(0, 0);
  }

  /** From the ragdoll back to their feet: the get-up clip, starting from how the body lies. */
  private getUp(w: Walker): void {
    const r = w.ragdoll!;
    const c = w.c;
    const pelvis = r.where("pelvis", new THREE.Vector3());
    const head = r.where("head", new THREE.Vector3());
    // line the clip's lying body up with the ragdoll's: same direction pelvis to head, same place
    c.root.rotation.set(0, 0, 0);
    c.root.position.set(pelvis.x, 0, pelvis.z);
    c.play("LayToIdle", 0);
    c.update(0);
    c.root.updateMatrixWorld(true);
    const cp = c.bone("pelvis")!.getWorldPosition(new THREE.Vector3()), ch = c.bone("Head")!.getWorldPosition(new THREE.Vector3());
    const heading = Math.atan2(head.x - pelvis.x, head.z - pelvis.z) - Math.atan2(ch.x - cp.x, ch.z - cp.z);
    w.heading = heading;
    c.root.rotation.y = heading;
    c.root.updateMatrixWorld(true);
    c.bone("pelvis")!.getWorldPosition(cp);
    c.root.position.x += pelvis.x - cp.x;
    c.root.position.z += pelvis.z - cp.z;
    c.root.updateMatrixWorld(true);
    // start from the ragdoll's pose and blend into the clip
    r.pose();
    c.recoverFrom(0.45);
    r.dispose();
    w.ragdoll = undefined;
    w.mode = "getup";
    w.until = this.time + c.clipLength("LayToIdle");
    w.knock.set(0, 0);
    if (this.world) {
      const cap = capsuleFor(c.params.height / 100, c.params.weight, c.params.muscle, c.mass);
      w.body = this.world.addStandingCapsule(cap.radius * 0.9, cap.height, c.root.position, { motion: "kinematic" });
    }
  }

  /** Run off, away from whoever hit them. */
  private flee(w: Walker): void {
    const p = w.c.root.position;
    const away = new THREE.Vector2(p.x - w.from.x, p.z - w.from.z);
    if (away.lengthSq() < 1e-4) away.set(Math.random() - 0.5, Math.random() - 0.5);
    away.normalize().multiplyScalar(9 + Math.random() * 5);
    w.mode = "walk";
    w.fleeing = true;
    w.target.set(
      THREE.MathUtils.clamp(p.x + away.x, -AREA, AREA),
      THREE.MathUtils.clamp(p.z + away.y, ZONE.min, ZONE.max),
    );
    w.c.play("Jog_Fwd_Loop", 0.25, 1);
  }

  /** Everyone's capsule, for the physics view. */
  get capsules(): { pos: THREE.Vector3; radius: number; height: number }[] {
    return this.people.filter(w => w.body).map(w => {
      const cap = capsuleFor(w.c.params.height / 100, w.c.params.weight, w.c.params.muscle, w.c.mass);
      return { pos: w.c.root.position, radius: cap.radius * 0.9, height: cap.height };
    });
  }

  /** Rebuild someone's capsule after their body was edited. */
  refit(w: Walker): void {
    if (!this.world || !w.body || w.ragdoll) return;
    this.world.remove(w.body);
    const c = w.c, cap = capsuleFor(c.params.height / 100, c.params.weight, c.params.muscle, c.mass);
    w.body = this.world.addStandingCapsule(cap.radius * 0.9, cap.height, c.root.position, { motion: "kinematic" });
  }

  private turnTo(w: Walker, want: number, dt: number, rate: number): void {
    let d = want - w.heading;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    w.heading += Math.sign(d) * Math.min(Math.abs(d), rate * dt);
    w.c.root.rotation.y = w.heading;
  }

  /** who owns this mesh (for picking with the mouse) */
  owner(obj: THREE.Object3D): Walker | undefined {
    return this.people.find(w => w.c.pickables.includes(obj));
  }
}
