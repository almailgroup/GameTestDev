import * as THREE from "three";
import { DETAIL, frontGlass, HOLE, ISLAND, LENSES, LIT, PHONE, phoneBody, PT } from "./body";
import { bodyMaterial, FrontGlass } from "./finish";

/** the layer the phone is drawn on: the main camera sees it; its own cameras don't */
export const PHONE_LAYER = 1;
export { PHONE };

/**
 * The phone as it's seen: its body and its front glass (body.ts, finish.ts), two draws; a plain one for
 * when it isn't looked at closely. The screen's picture is `PhoneUI`'s, shown under the glass.
 */
export class PhoneModel {
  readonly group = new THREE.Group();
  readonly screenSize = { w: LIT.w, h: LIT.h };
  /** where the lenses are, in the phone's frame: the main one on the back, the selfie one on the front */
  readonly rearLens = new THREE.Vector3(ISLAND.x, ISLAND.y + LENSES[0].y, -PHONE.d / 2 - 0.004);
  readonly frontLens = new THREE.Vector3(0, LIT.h / 2 - HOLE.y * PT, PHONE.d / 2 + 0.001);
  readonly glass = new FrontGlass();
  private readonly body = bodyMaterial();
  private readonly near = new THREE.Group();
  private readonly far = new THREE.Group();
  private readonly turn = new THREE.Matrix4();
  private readonly eye = new THREE.Vector3();

  constructor(small = false) {
    const make = (to: THREE.Group, d: (typeof DETAIL)[keyof typeof DETAIL]) => {
      const body = new THREE.Mesh(phoneBody(d), this.body), front = new THREE.Mesh(frontGlass(d), this.glass.material);
      for (const m of [body, front]) {
        m.layers.set(PHONE_LAYER);
        m.castShadow = m.receiveShadow = true;
        m.onBeforeRender = (_r, _s, camera) => this.look(camera);
        to.add(m);
      }
      this.group.add(to);
    };
    make(this.near, small ? DETAIL.phone : DETAIL.close);
    make(this.far, DETAIL.far);
    this.closely = true;
    this.group.visible = false;
  }

  /** Looked at closely, or only carried. */
  set closely(on: boolean) { if (this.near.visible !== on || this.far.visible === on) { this.near.visible = on; this.far.visible = !on; } }
  /** triangles drawn now */
  get triangles(): number { return (this.near.visible ? this.near : this.far).children.reduce((n, m) => n + (m as THREE.Mesh).geometry.index!.count / 3, 0); }

  /** where it's seen from, in its own frame (its shaders see into it) */
  private look(camera: THREE.Camera): void {
    const g = this.group, u = this.glass.uniforms;
    this.eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(this.turn.copy(g.matrixWorld).invert());
    u.uEye.value.copy(this.eye); u.uTurn.value.setFromMatrix4(g.matrixWorld);
    (this.body.userData.eye ??= { value: new THREE.Vector3() }).value.copy(this.eye);
    (this.body.userData.turn ??= { value: new THREE.Matrix3() }).value.setFromMatrix4(g.matrixWorld);
  }

  /** The screen's picture, and how bright it is (0: off). */
  show(tex: THREE.Texture | null, bright: number): void {
    this.glass.uniforms.uScreen.value = tex;
    this.glass.uniforms.uLit.value = tex ? bright : 0;
  }

  dispose(): void {
    this.group.traverse(o => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose(); });
    this.body.dispose(); this.glass.material.dispose();
  }
}
