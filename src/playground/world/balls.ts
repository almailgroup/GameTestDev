import * as THREE from "three";
import type { Body, PhysicsWorld } from "../../engine/physics/PhysicsWorld";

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

interface Ball { body: Body; mesh: THREE.Mesh; age: number }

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
    const body = this.world.addSphere(kind.radius, at, { motion: "dynamic", mass: kind.mass, friction: 0.6, restitution: 0.45, fast: true });
    this.world.setVelocity(body, d.multiplyScalar(kind.speed));
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(kind.radius, 20, 14), new THREE.MeshStandardMaterial({ color: kind.color, roughness: 0.6 }));
    mesh.castShadow = true;
    mesh.position.copy(at);
    this.group.add(mesh);
    this.balls.push({ body, mesh, age: 0 });
    while (this.balls.length > MAX) this.drop(this.balls[0]!);
    return kind.mass * kind.speed;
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
