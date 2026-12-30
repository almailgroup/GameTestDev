import * as THREE from "three";

/**
 * What's right round the eye (a flight deck, the hands on its yoke), drawn by itself over the finished picture of the
 * world: the depth wiped first and its own camera, which begins 4 cm from the eye. So it's always in front of
 * whatever is outside, however near that is, and the world keeps its own near and far ends, which from the air begin
 * metres off: nothing's squeezed into one depth with it, and no shader is told anything but the truth.
 *
 * Lit by the scene's own lamps (the same ones, or every shader would be made again), as much of them as gets indoors.
 * The pipeline has it drawn into the same picture before anything's done to that: edges smoothed, enlarged, the lot.
 */
export class InnerView {
  /** what's drawn: not in the scene, or hidden in it meanwhile (`hidden`) */
  readonly things: THREE.Object3D[] = [];
  readonly hidden: THREE.Object3D[] = [];
  /** 0 … 1: how much of the sun, and of the sky's light, there is in here */
  sun = 1;
  sky = 1;
  private readonly inner = new THREE.Scene();
  private readonly eye: THREE.PerspectiveCamera;

  /** m: nothing in here is further off than that */
  set far(m: number) { this.eye.far = m; }
  constructor(near = 0.04, far = 12) { this.eye = new THREE.PerspectiveCamera(50, 1, near, far); this.inner.matrixWorldAutoUpdate = false; }

  /** Before the world's drawn: what belongs in here isn't out there. */
  before(): void { for (const o of this.hidden) o.visible = false; }

  /** Over the world just drawn from `camera`, into the same picture. */
  draw(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    const { inner, eye } = this, { shadowMap } = renderer;
    eye.fov = camera.fov; eye.aspect = camera.aspect; eye.updateProjectionMatrix();
    eye.position.setFromMatrixPosition(camera.matrixWorld); eye.quaternion.setFromRotationMatrix(camera.matrixWorld);
    for (const o of this.hidden) { o.visible = true; o.updateMatrixWorld(true); }
    // (only listed here: whose children they are stays as it is)
    inner.children.length = 0;
    for (const o of scene.children) if ((o as THREE.Light).isLight) inner.children.push(o);
    const lights = inner.children.slice() as THREE.Light[], were = lights.map(l => l.intensity);
    for (const l of lights) l.intensity *= (l as THREE.DirectionalLight).isDirectionalLight ? this.sun : this.sky;
    inner.children.push(...this.things, ...this.hidden);
    inner.fog = scene.fog; inner.environment = scene.environment;
    const auto = renderer.autoClear, shadows = shadowMap.autoUpdate, due = shadowMap.needsUpdate;
    renderer.autoClear = false; shadowMap.autoUpdate = shadowMap.needsUpdate = false;
    try { renderer.clearDepth(); renderer.render(inner, eye); }
    finally { renderer.autoClear = auto; shadowMap.autoUpdate = shadows; shadowMap.needsUpdate = due; lights.forEach((l, i) => { l.intensity = were[i]!; }); }
  }
}
