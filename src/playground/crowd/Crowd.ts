import * as THREE from "three";
import type { CharacterAssets } from "../../engine/character/assets";
import { Character } from "../../engine/character/Character";
import { fromSeed, rng } from "../../engine/character/params";
import { capsuleFor } from "../../engine/physics/CharacterBody";
import type { Body, PhysicsWorld } from "../../engine/physics/PhysicsWorld";

/**
 * People walking around the plain south of the course: each made from a seed, wandering between
 * random spots, now and then stopping to stand, talk or look at their phone. They steer around each
 * other and around the player.
 *
 * Each has a capsule in the physics world that moves with them (kinematic: they push, they aren't
 * pushed), so the player bumps into them. Being knocked about by the player comes with the
 * muscle ragdoll (milestones 3 and 5).
 */

const WALKS = ["Walk_Loop", "Walk_Loop", "Walk_Loop", "Walk_Formal_Loop", "Walk_Carry_Loop", "Jog_Fwd_Loop"] as const;
const IDLES = ["Idle_Loop", "Idle_Talking_Loop", "Idle_TalkingPhone_Loop", "Idle_FoldArms_Loop"] as const;
/** where they wander: x -AREA … AREA, z ZONE.min … ZONE.max (south of the start) */
const AREA = 22;
const ZONE = { min: 3, max: 26 };

export interface Walker {
  c: Character;
  seed: number;
  mode: "walk" | "stand" | "lineup" | "held";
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
}

export class Crowd {
  readonly people: Walker[] = [];
  private time = 0;
  private lined = false;

  /** the player, steered around */
  readonly avoid = new THREE.Vector3(1e6, 0, 1e6);

  constructor(private readonly scene: THREE.Scene, private readonly assets: CharacterAssets, private readonly world?: PhysicsWorld) {}

  /** Replace everyone with `count` new people, from seeds derived from `seed`. */
  fill(count: number, seed: number): void {
    for (const w of this.people) { w.c.dispose(); if (w.body) this.world?.remove(w.body); }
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
    const order = this.people.filter(w => w.mode !== "held").sort((a, b) => a.c.params.height - b.c.params.height);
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

  private wander(w: Walker): void {
    w.mode = "walk";
    w.target = this.spot();
    w.c.play(w.walk, 0.3, w.pace);
  }

  update(dt: number, camera: THREE.Camera): void {
    this.time += dt;
    const me = new THREE.Vector2(), to = new THREE.Vector2(), push = new THREE.Vector2();
    for (const w of this.people) {
      const p = w.c.root.position;
      me.set(p.x, p.z);
      if (w.mode === "held") {
        // turn to face the camera
        this.turnTo(w, Math.atan2(camera.position.x - p.x, camera.position.z - p.z), dt, 3);
      } else if (w.mode === "stand") {
        if (this.time > w.until) this.wander(w);
      } else {
        to.copy(w.target).sub(me);
        const dist = to.length();
        const arrive = w.mode === "lineup" ? 0.12 : 0.8;
        if (dist < arrive) {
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

  /** Everyone's capsule, for the physics view. */
  get capsules(): { pos: THREE.Vector3; radius: number; height: number }[] {
    return this.people.map(w => {
      const cap = capsuleFor(w.c.params.height / 100, w.c.params.weight, w.c.params.muscle, w.c.mass);
      return { pos: w.c.root.position, radius: cap.radius * 0.9, height: cap.height };
    });
  }

  /** Rebuild someone's capsule after their body was edited. */
  refit(w: Walker): void {
    if (!this.world || !w.body) return;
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
