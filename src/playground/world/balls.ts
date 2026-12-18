import * as THREE from "three";
import type { Threat } from "../../engine/animation/Awareness";
import { LAYER_THROWN, type Body, type PhysicsWorld } from "../../engine/physics/PhysicsWorld";

/**
 * A playtest tool: throw balls from the camera, to knock the bodies about and see how they take it.
 * A football (light: a part flinches) or a medicine ball (heavy: enough to take you off your feet).
 */

export interface BallKind {
  name: string;
  /** kg, m, m/s */
  mass: number;
  radius: number;
  speed: number;
  color: number;
}

export const BALLS: Record<"light" | "heavy", BallKind> = {
  light: { name: "football", mass: 0.43, radius: 0.11, speed: 20, color: 0xf2f2f2 },
  heavy: { name: "medicine ball", mass: 6, radius: 0.17, speed: 13, color: 0x8a4b2a },
};

interface Ball { body: Body; mesh: THREE.Mesh; age: number; kind: BallKind; v: THREE.Vector3; hits: number; p0: THREE.Vector3; p1: THREE.Vector3 }

/** at most this many balls about at once (the oldest goes) */
const MAX = 24;
/** seconds a ball stays */
const LIFE = 12;

export class Balls {
  private readonly balls: Ball[] = [];
  private readonly group = new THREE.Group();
  private readonly pos = { x: 0, y: 0, z: 0 };
  private readonly rot = { x: 0, y: 0, z: 0, w: 1 };

  constructor(private readonly world: PhysicsWorld, scene: THREE.Scene) {
    this.group.name = "balls";
    scene.add(this.group);
  }

  /** Throw one from `from` along `dir`. Returns its momentum (N·s). */
  throw(kind: BallKind, from: THREE.Vector3, dir: THREE.Vector3): number {
    const d = dir.clone().normalize();
    const at = from.clone().addScaledVector(d, 0.6);
    const body = this.world.addSphere(kind.radius, at, { motion: "dynamic", mass: kind.mass, friction: 0.6, restitution: 0.45, fast: true, layer: LAYER_THROWN });
    d.multiplyScalar(kind.speed);
    this.world.setVelocity(body, d);
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(kind.radius, 20, 14), new THREE.MeshStandardMaterial({ color: kind.color, roughness: 0.6 }));
    mesh.castShadow = true;
    mesh.position.copy(at);
    this.group.add(mesh);
    this.balls.push({ body, mesh, age: 0, kind, v: d.clone(), hits: 0, p0: at.clone(), p1: at.clone() });
    while (this.balls.length > MAX) this.drop(this.balls[0]!);
    return kind.mass * kind.speed;
  }

  /**
   * After each physics step: a ball whose velocity jumped (more than gravity would) hit something.
   * `onImpact` hears where, the ball's radius, and the impulse it gave whatever it hit (N·s): the
   * other side of the ball's own change of momentum, and `came`, its velocity just before. Called for floor bounces too; whoever's
   * listening decides what was hit.
   */
  physicsStep(dt: number, gravity: number, onImpact: (at: THREE.Vector3, radius: number, j: THREE.Vector3, came: THREE.Vector3) => void): void {
    const v = new THREE.Vector3();
    for (const b of this.balls) {
      this.world.velocity(b.body, v);
      const dvx = v.x - b.v.x, dvy = v.y - (b.v.y - gravity * dt), dvz = v.z - b.v.z;
      const dv = Math.hypot(dvx, dvy, dvz);
      if (dv > 1.5 && b.v.length() > 2 && b.hits < 4) {
        b.hits++;
        this.world.read(b.body, this.pos, this.rot);
        const m = b.kind.mass;
        onImpact(new THREE.Vector3(this.pos.x, this.pos.y, this.pos.z), b.kind.radius, new THREE.Vector3(-dvx * m, -dvy * m, -dvz * m), b.v.clone());
      }
      b.v.copy(v);
      this.world.read(b.body, this.pos, this.rot);
      b.p0.copy(b.p1);
      b.p1.set(this.pos.x, this.pos.y, this.pos.z);
    }
  }

  /** Draw each ball between the last two physics steps (`alpha` of the way), so they fly smoothly. */
  draw(alpha: number): void {
    for (const b of this.balls) b.mesh.position.lerpVectors(b.p0, b.p1, THREE.MathUtils.clamp(alpha, 0, 1));
  }

  /** The balls in the air and moving, for people to see coming. */
  flying(): Threat[] {
    const out: Threat[] = [];
    for (const b of this.balls) {
      if (b.v.lengthSq() < 9) continue;
      this.world.read(b.body, this.pos, this.rot);
      out.push({ pos: new THREE.Vector3(this.pos.x, this.pos.y, this.pos.z), vel: b.v.clone() });
    }
    return out;
  }

  /** Move the drawn balls to where the physics has them; old ones go. */
  update(dt: number): void {
    for (const b of [...this.balls]) {
      b.age += dt;
      if (b.age > LIFE) { this.drop(b); continue; }
      this.world.read(b.body, this.pos, this.rot);
      b.mesh.position.set(this.pos.x, this.pos.y, this.pos.z);
      b.mesh.quaternion.set(this.rot.x, this.rot.y, this.rot.z, this.rot.w);
    }
  }

  /** Take every ball away. */
  clear(): void {
    for (const b of [...this.balls]) this.drop(b);
  }

  private drop(b: Ball): void {
    this.world.remove(b.body);
    b.mesh.geometry.dispose();
    (b.mesh.material as THREE.Material).dispose();
    this.group.remove(b.mesh);
    this.balls.splice(this.balls.indexOf(b), 1);
  }
}
