import * as THREE from "three";
import { gripAt } from "./Hands";

/**
 * The phone, the one everybody has: the player, people in the street, riders in cars. How it's made, and how it
 * lies in a left hand.
 */

/** its face is its z, its long side its y, the middle of it at the origin: a dark slab 7.5 by 15.5 cm, and a lit screen a hair in from its edges */
export function phoneShape(): THREE.BufferGeometry {
  const slab = new THREE.BoxGeometry(0.075, 0.155, 0.009).toNonIndexed(), screen = new THREE.PlaneGeometry(0.067, 0.143).translate(0, 0, 0.0048).toNonIndexed(), g = new THREE.BufferGeometry();
  for (const [name, size] of [["position", 3], ["normal", 3], ["uv", 2]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute([...slab.getAttribute(name).array, ...screen.getAttribute(name).array], size));
  const n = slab.getAttribute("position").count, all = g.getAttribute("position").count, dark = new THREE.Color("#15161a"), lit = new THREE.Color("#8ea3c4"), col = new Float32Array(all * 3);
  for (let i = 0; i < all; i++) (i < n ? dark : lit).toArray(col, i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  slab.dispose(); screen.dispose();
  return g;
}

/** What it's made of: dark and smooth, its screen seen by its own light, by night as well. */
export function phoneStuff(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.25, metalness: 0, vertexColors: true, emissive: 0xffffff, emissiveIntensity: 0.8 });
  // (it shines in its own colours: the screen's, and the slab's next to nothing)
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n\ttotalEmissiveRadiance *= vColor.rgb * vColor.rgb;"); };
  m.customProgramCacheKey = () => "phone";
  return m;
}

/**
 * Aslant across the palm, its back to it: its face is the way the palm is (a left hand's x), its top between the
 * thumb's side (z) and the way the fingers point (y), which has it upright before the eyes, and from the ear to the mouth.
 */
export const IN_HAND = new THREE.Quaternion(0.5, 0.5, 0.5, 0.5).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.6));

const S = new THREE.Vector3(), P = new THREE.Vector3();
/** Where it is in this left hand, in the world (the hand's matrix brought up to date for it), on a body `s` times the ordinary size. */
export function phoneIn(hand: THREE.Object3D, s: number, at: THREE.Vector3, turn: THREE.Quaternion): void {
  hand.updateWorldMatrix(true, false);
  hand.matrixWorld.decompose(P, turn, S);
  turn.multiply(IN_HAND);
  gripAt(hand, true, "phone", s, at);
}
