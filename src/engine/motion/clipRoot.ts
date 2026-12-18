import type * as THREE from "three";

/** Where a clip's root has got to at `time` (the sample's root path, in the clip's own frame; +x is left). */
export function clipRoot(clip: THREE.AnimationClip, time: number): { x: number; z: number } {
  const ud = clip.userData as { root?: { p: ArrayLike<number> }; fps?: number };
  const p = ud.root?.p;
  if (!p || p.length < 6) return { x: 0, z: 0 };
  const n = p.length / 3, f = Math.min(n - 1, Math.max(0, time * (ud.fps ?? 30)));
  const i = Math.min(n - 2, Math.floor(f)), k = f - i;
  return { x: p[i * 3]! + (p[i * 3 + 3]! - p[i * 3]!) * k, z: p[i * 3 + 2]! + (p[i * 3 + 5]! - p[i * 3 + 2]!) * k };
}
