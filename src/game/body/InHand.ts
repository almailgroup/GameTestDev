import * as THREE from "three";
import type { Sip } from "../../world/life/Sip";

/** What the player's drinking or eating, drawn in his hand while it's there: a small bottle of water, or a bar. */
export class InHand {
  private readonly root = new THREE.Group();
  private readonly bottle = new THREE.Group();
  private readonly bar: THREE.Mesh;
  private readonly cup = new THREE.Group();
  private readonly glass = new THREE.Group();
  private readonly finjan = new THREE.Group();
  private readonly drink = new THREE.MeshStandardMaterial({ color: "#8a3411", roughness: 0.2, transparent: true, opacity: 0.86 });
  private readonly e = new THREE.Euler();
  constructor(scene: THREE.Scene) {
    const clear = new THREE.MeshStandardMaterial({ color: "#cfe6f2", roughness: 0.12, transparent: true, opacity: 0.55 });
    const plain = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.5 });
    const P = (r: number, y: number) => new THREE.Vector2(r, y);
    this.bottle.add(
      new THREE.Mesh(new THREE.LatheGeometry([P(0, 0), P(0.029, 0), P(0.031, 0.008), P(0.031, 0.05), P(0.029, 0.055), P(0.031, 0.06), P(0.031, 0.125), P(0.013, 0.16), P(0.012, 0.172)], 14), clear),
      new THREE.Mesh(new THREE.CylinderGeometry(0.0315, 0.0315, 0.04, 14, 1, true).translate(0, 0.092, 0), plain("#3f86b8")),
    );
    this.bar = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.12, 0.016).translate(0, 0.07, 0), plain("#a8462f"));
    this.cup.add(
      new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.027, 0.098, 16, 1, true).translate(0, 0.049, 0), plain("#efe7d8")),
      new THREE.Mesh(new THREE.CylinderGeometry(0.0365, 0.0315, 0.045, 16, 1, true).translate(0, 0.047, 0), plain("#7a4a2c")),
      new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.0395, 0.009, 16).translate(0, 0.1, 0), plain("#f7f5f0")),
    );
    // (a finger glass of tea or karak, waisted, a gold line round its lip; and a little white cup for the coffee)
    const thin = new THREE.MeshStandardMaterial({ color: "#eef4f4", roughness: 0.06, transparent: true, opacity: 0.34, side: THREE.DoubleSide });
    this.glass.add(
      new THREE.Mesh(new THREE.LatheGeometry([P(0, 0.004), P(0.018, 0.004), P(0.0225, 0.014), P(0.0215, 0.026), P(0.0185, 0.038), P(0.0205, 0.052), P(0.0215, 0.056), P(0, 0.056)], 16), this.drink),
      new THREE.Mesh(new THREE.LatheGeometry([P(0, 0), P(0.02, 0), P(0.025, 0.012), P(0.024, 0.026), P(0.0205, 0.038), P(0.023, 0.054), P(0.0265, 0.07)], 16), thin),
      new THREE.Mesh(new THREE.TorusGeometry(0.0262, 0.0009, 4, 20).rotateX(Math.PI / 2).translate(0, 0.0685, 0), new THREE.MeshStandardMaterial({ color: "#c79a3a", roughness: 0.3, metalness: 0.7 })),
    );
    this.finjan.add(
      new THREE.Mesh(new THREE.LatheGeometry([P(0, 0), P(0.013, 0), P(0.014, 0.004), P(0.022, 0.016), P(0.0275, 0.034), P(0.0295, 0.046), P(0.028, 0.046), P(0.025, 0.032), P(0, 0.03)], 16), plain("#f4f1ea")),
      new THREE.Mesh(new THREE.CylinderGeometry(0.0255, 0.025, 0.002, 16).translate(0, 0.034, 0), plain("#a9803a")),
    );
    this.root.add(this.bottle, this.bar, this.cup, this.glass, this.finjan);
    this.root.visible = false;
    this.root.name = "in hand";
    scene.add(this.root);
  }
  what: "water" | "snack" | "cup" | "tea" | "karak" | "gahwa" = "water";
  /** Once a frame, after the player's drawn. */
  update(at: Sip | null): void {
    this.root.visible = !!at;
    if (!at) return;
    this.bottle.visible = this.what === "water";
    this.bar.visible = this.what === "snack";
    this.cup.visible = this.what === "cup";
    this.finjan.visible = this.what === "gahwa";
    if ((this.glass.visible = this.what === "tea" || this.what === "karak")) this.drink.color.set(this.what === "tea" ? "#8a3411" : "#b98352");
    this.root.position.copy(at.cup);
    this.root.quaternion.setFromEuler(this.e.set(-at.tilt * 1.35, at.yaw, 0, "YXZ"));
  }
}

/** How tightly the player's hemmed in, walking: people within arm's reach of the way he's going, and which side has more room (1: his left). */
export function hemmed(x: number, z: number, fx: number, fz: number, people: Iterable<{ x: number; z: number }>): { n: number; side: 1 | -1 } {
  let n = 0, left = 0;
  for (const p of people) {
    const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz);
    if (d > 1.25 || d < 0.05 || dx * fx + dz * fz < -0.35) continue;
    n++;
    left += dx * fz - dz * fx > 0 ? 1 : -1;
  }
  return { n, side: left > 0 ? -1 : 1 };
}
