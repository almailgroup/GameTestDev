import * as THREE from "three";
import type { Player } from "../../engine/player/Player";

/**
 * What he leaves behind him: wet footprints for a while after the sea, and the marks of his shoes in soft
 * sand, a few of them at a time, each fading. He's wet when he comes out, and dries: in the sun soon, in the
 * shade slowly, or at once with a towel.
 */
const MOST = 24;
/** s a print lasts, on hard ground and in sand; how long he takes to dry in the sun and out of it */
const DRIES = 22, SAND = 60, SUN = 45, SHADE = 120;

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), N = new THREE.Vector3(), T = new THREE.Quaternion();

/** a shoe's sole from above: the ball, the waist, the heel, 1 long */
export function sole(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, 0.5);
  s.bezierCurveTo(0.14, 0.5, 0.2, 0.36, 0.185, 0.2); s.bezierCurveTo(0.175, 0.06, 0.12, -0.04, 0.125, -0.18);
  s.bezierCurveTo(0.14, -0.36, 0.1, -0.5, 0, -0.5); s.bezierCurveTo(-0.1, -0.5, -0.135, -0.36, -0.115, -0.18);
  s.bezierCurveTo(-0.1, -0.04, -0.16, 0.06, -0.165, 0.2); s.bezierCurveTo(-0.17, 0.36, -0.12, 0.5, 0, 0.5);
  const g = new THREE.ShapeGeometry(s, 6);
  g.rotateX(Math.PI / 2);
  // (its other side up: seen from above)
  const i = g.index!; for (let k = 0; k < i.count; k += 3) { const a = i.getX(k); i.setX(k, i.getX(k + 1)); i.setX(k + 1, a); }
  return g;
}

export class Traces {
  /** 0 … 1: how wet he is */
  wet = 0;
  private readonly mesh: THREE.InstancedMesh;
  private readonly shade: THREE.InstancedBufferAttribute;
  private readonly prints: { left: number; whole: number; dark: number }[] = [];
  private n = 0;

  constructor(scene: THREE.Object3D, private readonly player: Player, private readonly soft: (x: number, z: number) => boolean) {
    const g = sole();
    this.shade = new THREE.InstancedBufferAttribute(new Float32Array(MOST), 1);
    g.setAttribute("aShade", this.shade);
    const m = new THREE.MeshBasicMaterial({ color: "#1a1712", side: THREE.DoubleSide, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    m.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float aShade; varying float vShade;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvShade = aShade;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vShade;").replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.a *= vShade;");
    };
    this.mesh = new THREE.InstancedMesh(g, m, MOST);
    this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.renderOrder = 1; this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** A foot's put down there. */
  step(side: "l" | "r", at: THREE.Vector3, normal?: THREE.Vector3): void {
    const sand = this.soft(at.x, at.z), dark = sand ? 0.2 : this.wet > 0.12 ? 0.34 * Math.min(1, this.wet * 1.4) : 0;
    if (!dark) return;
    const i = this.n++ % MOST, c = this.player.character, k = c.params.height / 175;
    // (toes a little out, the way he's going)
    Q.setFromAxisAngle(UP, this.player.move.heading + (side === "l" ? 0.13 : -0.13));
    if (normal) Q.premultiply(T.setFromUnitVectors(UP, N.copy(normal).normalize()));
    this.mesh.setMatrixAt(i, M.compose(P.copy(at).addScaledVector(normal ?? UP, 0.006), Q, S.set((side === "l" ? -1 : 1) * 0.29 * k, 1, 0.29 * k)));
    const life = sand ? SAND : DRIES;
    this.prints[i] = { left: life, whole: life, dark };
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.count = Math.min(MOST, this.n);
    if (!sand) this.wet = Math.max(0, this.wet - 0.004);
  }

  update(dt: number, o: { swimming: boolean; sun: boolean }): void {
    this.wet = o.swimming ? 1 : Math.max(0, this.wet - dt / (o.sun ? SUN : SHADE));
    let any = false;
    for (let i = 0; i < this.prints.length; i++) {
      const p = this.prints[i]!;
      if (p.left <= 0) { this.shade.setX(i, 0); continue; }
      p.left -= dt; any = true;
      this.shade.setX(i, p.dark * Math.min(1, Math.max(0, p.left / p.whole) * 1.6));
    }
    this.mesh.visible = any;
    if (any) this.shade.needsUpdate = true;
  }
  get showing(): number { return this.prints.filter(p => p.left > 0).length; }
}
