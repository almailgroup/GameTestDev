import * as THREE from "three";
import type { Character } from "../character/Character";

/**
 * Hit reactions from the Unreal sample. It has no standing hit reactions of its own, but each of its
 * shoves (interactions/M_relaxed_ragdoll_shove_stand_{F,B,L,R}_V) opens with the body taking the
 * blow (rocked away from it, the arms coming up) before it topples: that opening, from just before
 * contact to the most it gives, is cut out as the reaction to a blow from that side.
 */
const SIDES = ["F", "B", "L", "R"] as const;
type Side = (typeof SIDES)[number];
/** seconds into each shove: the blow lands about 0.55 s in; the body is still on its feet at 0.85 s */
const CUT = [0.4, 0.85] as const;

const clipName = (s: Side) => `Hit_${s}`;

/** The reaction clip (made once the sample's shoves have loaded) to a blow giving impulse `j`, for a body facing `heading`. */
export function hitClip(c: Character, j: { x: number; z: number }, heading: number): THREE.AnimationClip | undefined {
  // which way the blow pushes, in the body's terms: forward +z, left +x
  const fwd = j.x * Math.sin(heading) + j.z * Math.cos(heading);
  const left = j.x * Math.cos(heading) - j.z * Math.sin(heading);
  // pushed back: hit from the front; pushed to the left: hit from the right
  const side: Side = Math.abs(fwd) >= Math.abs(left) ? (fwd <= 0 ? "F" : "B") : left > 0 ? "R" : "L";
  const name = clipName(side);
  const have = c.clip(name);
  if (have) return have;
  const src = c.clip(`M_relaxed_ragdoll_shove_stand_${side}_V`);
  if (!src) return undefined;
  const fps = (src.userData?.fps as number | undefined) ?? 30;
  const clip = THREE.AnimationUtils.subclip(src, name, Math.round(CUT[0] * fps), Math.round(CUT[1] * fps), fps);
  c.addClip(name, clip);
  return clip;
}
