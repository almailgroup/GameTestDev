import * as THREE from "three";
import type { Character } from "../character/Character";

/**
 * The Mixamo "Jumping" clip is a jump down off a ledge about 0.9 m high: it stands on the ledge,
 * crouches, pushes off, tucks its legs in the air, lands in a deep squat and stands up. Its hips
 * carry the drop (they start 0.9 m up), which in the game is done by the physics, so here the
 * hips are lowered wherever the feet are above where they stand at the end; the clip's own
 * forward drift (taken out when it was imported) is left out.
 *
 * Two clips are cut from it and added to the character's set:
 * - `Drop_Air`: from leaving the ledge to the legs tucked under, ready to land (plays once, then holds)
 * - `Drop_Land`: from the feet touching down, through the squat, to standing
 */
export const DROP_AIR = "Drop_Air";
export const DROP_LAND = "Drop_Land";
/** where (s) in the Jumping clip each part starts and ends */
const AIR = [0.95, 1.32] as const, LAND = [1.36, 2.6] as const;
/** what the landing's squat soaks up, s from touch-down to back up out of it (at normal speed) */
export const DROP_LAND_SQUAT = 0.75;

export function makeDropClips(c: Character): boolean {
  if (c.clip(DROP_AIR) && c.clip(DROP_LAND)) return true;
  const src = c.clip("Jumping");
  const pelvis = c.bone("pelvis");
  if (!src || !pelvis?.parent) return false;
  const track = src.tracks.find(t => t.name === `${pelvis.name}.position`);
  if (!track) return false;
  const feet = ["foot_l", "foot_r", "ball_l", "ball_r"].map(n => c.bone(n)).filter((b): b is THREE.Bone => !!b);
  if (feet.length < 2) return false;

  // the clip's pose at each of its hip keys, on a mixer of its own (the character's is left alone)
  const rig = c.rig;
  const mixer = new THREE.AnimationMixer(rig);
  const action = mixer.clipAction(src);
  action.play();
  const at = new THREE.Vector3(), down = new THREE.Vector3(), inv = new THREE.Matrix4();
  const lowest = (): number => {
    let y = Infinity;
    for (const f of feet) y = Math.min(y, f.getWorldPosition(at).y);
    return y;
  };
  // standing at the end: the feet's height to keep
  mixer.setTime(src.duration);
  c.root.updateMatrixWorld(true);
  const stand = lowest();
  const values = Float32Array.from(track.values);
  for (let i = 0; i < track.times.length; i++) {
    mixer.setTime(track.times[i]!);
    c.root.updateMatrixWorld(true);
    const lift = lowest() - stand;
    if (lift <= 0) continue;
    // that much down in the world, in the hips' parent's terms
    inv.copy(pelvis.parent.matrixWorld).invert();
    down.set(0, -lift, 0).transformDirection(inv).multiplyScalar(lift / pelvis.parent.getWorldScale(at).y);
    values[i * 3] = values[i * 3]! + down.x;
    values[i * 3 + 1] = values[i * 3 + 1]! + down.y;
    values[i * 3 + 2] = values[i * 3 + 2]! + down.z;
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(rig);

  const fixed = src.clone();
  fixed.tracks = src.tracks.map(t => (t === track ? new THREE.VectorKeyframeTrack(t.name, Array.from(t.times), Array.from(values)) : t.clone()));
  const fps = 30;
  for (const [name, [a, b]] of [[DROP_AIR, AIR], [DROP_LAND, LAND]] as const) {
    c.addClip(name, THREE.AnimationUtils.subclip(fixed, name, Math.round(a * fps), Math.round(b * fps), fps));
  }
  return true;
}
