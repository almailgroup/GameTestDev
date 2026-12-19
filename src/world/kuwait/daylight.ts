import * as THREE from "three";

/** How far round the player the sun's shadows reach, m. */
const SHADOW = 45;

/**
 * Daylight over Kuwait: a sky and ground fill, and a sun whose shadows follow the player
 * (move it with `follow`).
 */
export function buildDaylight(scene: THREE.Scene): { sun: THREE.DirectionalLight; follow: (p: THREE.Vector3) => void } {
  scene.background = new THREE.Color("#c9d8e6");
  scene.fog = new THREE.Fog("#c9d8e6", 120, 600);
  scene.add(new THREE.HemisphereLight("#e8f1ff", "#a08f70", 1.1));
  const sun = new THREE.DirectionalLight("#fff4e0", 2.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const s = sun.shadow.camera;
  s.left = -SHADOW; s.right = SHADOW; s.top = SHADOW; s.bottom = -SHADOW; s.near = 1; s.far = 260;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
  const off = new THREE.Vector3(60, 110, 42);
  const follow = (p: THREE.Vector3) => {
    sun.position.copy(p).add(off);
    sun.target.position.copy(p);
  };
  follow(new THREE.Vector3());
  return { sun, follow };
}
