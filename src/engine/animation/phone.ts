import * as THREE from "three";
import { LIT, PHONE } from "../phone/body";
import { gripAt } from "./Hands";

/**
 * The light phone of people in the street and riders in cars, and how a phone lies in a left hand. (The player's own,
 * the one that's used, is phone/PhoneModel.ts: as large as this one, and held the same when it's only being read.)
 */

/** its face is its z, its long side its y, the middle of it at the origin: a dark slab the size of the player's own (phone/body.ts), and a lit screen a hair in from its edges */
export function phoneShape(): THREE.BufferGeometry {
  const slab = new THREE.BoxGeometry(PHONE.w, PHONE.h, PHONE.d).toNonIndexed(), screen = new THREE.PlaneGeometry(LIT.w, LIT.h).translate(0, 0, PHONE.d / 2 + 0.0003).toNonIndexed(), g = new THREE.BufferGeometry();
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
 * Aslant across the fingers, its back to them, as PhoneHold.ts works it out for a hand (the numbers are a left hand's
 * of ordinary size): its face is about the way the palm is, its top between the thumb's side and the way the fingers
 * point, which has it upright before the eyes, and from the ear to the mouth.
 */
export const IN_HAND = new THREE.Quaternion(0.3954, 0.5862, 0.0739, 0.7032).normalize();

const S = new THREE.Vector3(), P = new THREE.Vector3();
/** Where it is in this left hand, in the world (the hand's matrix brought up to date for it), on a body `s` times the ordinary size. */
export function phoneIn(hand: THREE.Object3D, s: number, at: THREE.Vector3, turn: THREE.Quaternion): void {
  hand.updateWorldMatrix(true, false);
  hand.matrixWorld.decompose(P, turn, S);
  turn.multiply(IN_HAND);
  gripAt(hand, true, "phone", s, at);
}
