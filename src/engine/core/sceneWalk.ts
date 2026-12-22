import * as THREE from "three";

/**
 * three.js works out where everything in the scene is before each picture, what's hidden too: people
 * out of view (65 bones each), the insides of buildings nobody's in, cars put by. Here, what's hidden
 * is left as it was, with all that's in it: it isn't drawn, and it's worked out again the moment it
 * shows. (Whoever asks where a hidden thing is, by `getWorldPosition` and the like, is told right:
 * those work it out themselves.)
 */
const plain = THREE.Object3D.prototype.updateMatrixWorld;

function walk(o: THREE.Object3D, parent: THREE.Matrix4, see: (o: THREE.Object3D) => void): void {
  see(o);
  if (o.updateMatrixWorld !== plain) {
    // (one with its own way: a camera, a skinned mesh)
    o.updateMatrixWorld(true);
    return;
  }
  if (o.matrixAutoUpdate) o.updateMatrix();
  if (o.matrixWorldAutoUpdate) o.matrixWorld.multiplyMatrices(parent, o.matrix);
  o.matrixWorldNeedsUpdate = false;
  const inside = o.children;
  for (let i = 0; i < inside.length; i++) if (inside[i]!.visible) walk(inside[i]!, o.matrixWorld, see);
}

/** Have this scene's things worked out so, each time it's drawn (`see`: told each one that's shown). */
export function walkShown(scene: THREE.Scene, see: (o: THREE.Object3D) => void = () => {}): void {
  scene.updateMatrixWorld = () => {
    scene.updateMatrix();
    scene.matrixWorld.copy(scene.matrix);
    scene.matrixWorldNeedsUpdate = false;
    for (const o of scene.children) if (o.visible) walk(o, scene.matrixWorld, see);
  };
}
