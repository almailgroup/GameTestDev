import * as THREE from "three";

/**
 * What goes into the sun's shadow map. The map covers a box round the player, and three.js draws into
 * it whatever stands in that box: this leaves out what couldn't be seen from there (a wall behind you
 * whose shadow falls further behind), and lets things leave their shadow to a plainer stand-in.
 *
 * A stand-in is there only for its shadow: what casts one is often far more than a shadow can show
 * (the map has a corner every few centimetres). It's on a layer of its own (`SHADOW_ONLY`), which the
 * lights' shadows take in and no camera does, and is filled in just before the map's drawn
 * (`beforeShadows`; the vehicles: world/traffic/carShadows.ts).
 */
export const SHADOW_ONLY = 2;

/** how far below the player and the eye there may still be ground for a shadow to fall on, m */
const BELOW = 60;

/** Told just before the sun's shadow map is drawn: what will be in it, and what it's round (the player). */
export type ShadowFill = (view: THREE.Frustum, at: THREE.Vector3) => void;

const fills = new WeakMap<THREE.Object3D, Set<ShadowFill>>();

/** Have `fill` called before the sun's shadow map in this scene is drawn, each time (returns how to stop it). */
export function beforeShadows(scene: THREE.Object3D, fill: ShadowFill): () => void {
  let s = fills.get(scene);
  if (!s) fills.set(scene, s = new Set());
  s.add(fill);
  return () => { s.delete(fill); };
}

const casting = new WeakMap<THREE.Object3D, Set<THREE.DirectionalLight | THREE.SpotLight>>();

/** the lights whose shadows take in what stands in for the vehicles: the sun, and any lamp put in here */
export function lightsOf(scene: THREE.Object3D): Set<THREE.DirectionalLight | THREE.SpotLight> {
  let s = casting.get(scene);
  if (!s) casting.set(scene, s = new Set());
  return s;
}

const _pv = new THREE.Matrix4();

/** The shadow map's box, less what throws its shadow where the eye doesn't see. */
export class CasterView extends THREE.Frustum {
  /** what the eye sees */
  readonly eye = new THREE.Frustum();
  /** towards the sun, and the lowest its light may land */
  readonly sun = new THREE.Vector3(0, 1, 0);
  floor = 0;
  /** (until an eye's been set: the whole box) */
  sees = false;

  look(camera: THREE.Camera, floor: number): void {
    this.eye.setFromProjectionMatrix(_pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    this.floor = floor;
    this.sees = true;
  }

  override intersectsSphere(s: THREE.Sphere): boolean {
    if (!super.intersectsSphere(s)) return false;
    if (!this.sees) return true;
    // the ball and all its shadow, down to the lowest ground: seen, unless both ends are off the same side
    const c = s.center, r = s.radius, d = this.sun, t = Math.max(0, c.y + r - this.floor) / Math.max(0.05, d.y);
    for (const p of this.eye.planes) {
      const a = p.normal.x * c.x + p.normal.y * c.y + p.normal.z * c.z + p.constant;
      if (a < -r && a - t * (p.normal.x * d.x + p.normal.y * d.y + p.normal.z * d.z) < -r) return false;
    }
    return true;
  }
}

/**
 * The sun's shadow in a scene, kept to what's seen and with its stand-ins filled in. (A lamp's is
 * drawn after it in the same frame, and has the same ones.)
 */
export function shadowsOf(scene: THREE.Scene, sun: THREE.DirectionalLight): void {
  const shadow = sun.shadow as THREE.DirectionalLightShadow & { _frustum: THREE.Frustum }, view = shadow._frustum = new CasterView();
  const at = new THREE.Vector3();
  const lights = lightsOf(scene);
  lights.add(sun);
  // (whichever camera's drawing: the phone's lens looks elsewhere)
  let eye: THREE.Camera | null = null;
  scene.onBeforeRender = (_r, _s, camera) => {
    eye = camera;
    // (their shadows: of all it sees, and the stand-ins)
    for (const l of lights) l.shadow.camera.layers.mask = camera.layers.mask | 1 << SHADOW_ONLY;
  };
  const update = shadow.updateMatrices;
  shadow.updateMatrices = function (this: typeof shadow, light: THREE.Light) {
    update.call(this, light);
    at.setFromMatrixPosition(sun.target.matrixWorld);
    view.sun.setFromMatrixPosition(sun.matrixWorld).sub(at).normalize();
    if (eye) view.look(eye, Math.min(at.y, eye.matrixWorld.elements[13]!) - BELOW);
    for (const f of fills.get(scene) ?? []) f(view, at);
  };
}
