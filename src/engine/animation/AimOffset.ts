import * as THREE from "three";
import type { Character } from "../character/Character";

/**
 * The Unreal sample's aim offsets (AimOffset/M_Neutral_AO_{Stand|Crouch}_X*_Y*): one still pose per
 * direction, every 45° from -135° to 135° across and -90°, 0° or 90° up and down. Each pose's turn of
 * the upper body against the straight-ahead pose is laid over whatever the legs are playing, mixed
 * from the four nearest poses, so the chest, head and arms point where you aim.
 */
const BONES = ["spine_01", "spine_02", "spine_03", "spine_04", "spine_05", "neck_01", "neck_02", "Head",
  "clavicle_l", "clavicle_r", "upperarm_l", "upperarm_r", "lowerarm_l", "lowerarm_r", "hand_l", "hand_r"];
const XS = [-135, -90, -45, 0, 45, 90, 135];
const YS = [-90, 0, 90];

type Grid = THREE.Quaternion[][][]; // [x][y][bone]

export class AimOffset {
  private grids = new Map<string, Grid>();
  /** how much of it is on, eased */
  weight = 0;
  private yaw = 0;
  private pitch = 0;
  private readonly q = new THREE.Quaternion();
  private readonly a = new THREE.Quaternion();
  private readonly b = new THREE.Quaternion();

  constructor(private readonly c: Character) {}

  /** the poses for a stance, built once its clips have loaded (null until then) */
  private grid(stance: "Stand" | "Crouch"): Grid | null {
    const have = this.grids.get(stance);
    if (have) return have;
    const pose = (x: number, y: number): THREE.Quaternion[] | null => {
      const name = `M_Neutral_AO_${stance}_X${x > 0 ? "+" : ""}${x}_Y${y > 0 ? "+" : ""}${y}`;
      const clip = this.c.clip(name);
      if (!clip) return null;
      return BONES.map(n => {
        const t = clip.tracks.find(t => t.name === `${n}.quaternion`);
        return t ? new THREE.Quaternion(t.values[0], t.values[1], t.values[2], t.values[3]) : new THREE.Quaternion();
      });
    };
    const base = pose(0, 0);
    if (!base) return null;
    const g: Grid = [];
    for (const x of XS) {
      const col: THREE.Quaternion[][] = [];
      for (const y of YS) {
        const p = pose(x, y);
        if (!p) return null;
        // the turn this pose adds on top of the straight-ahead pose, bone by bone
        col.push(p.map((q, i) => base[i]!.clone().invert().multiply(q).normalize()));
      }
      g.push(col);
    }
    this.grids.set(stance, g);
    return g;
  }

  /**
   * Lay the aim over the current pose: `yaw` (radians, + to the left) and `pitch` (+ up) from where
   * the body faces; `on` eases it in and out.
   */
  apply(on: boolean, yaw: number, pitch: number, crouched: boolean, dt: number): void {
    this.weight += ((on ? 1 : 0) - this.weight) * (1 - Math.exp(-dt / 0.12));
    if (this.weight < 0.01) return;
    const g = this.grid(crouched ? "Crouch" : "Stand") ?? this.grid("Stand");
    if (!g) return;
    const k = 1 - Math.exp(-dt / 0.06);
    this.yaw += (THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(yaw), -135, 135) - this.yaw) * k;
    this.pitch += (THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(pitch), -90, 90) - this.pitch) * k;
    // the sample's X is to the right
    const fx = (-this.yaw + 135) / 45, fy = (this.pitch + 90) / 90;
    const ix = Math.min(XS.length - 2, Math.floor(fx)), iy = Math.min(YS.length - 2, Math.floor(fy));
    const tx = fx - ix, ty = fy - iy;
    for (let i = 0; i < BONES.length; i++) {
      const bone = this.c.bone(BONES[i]!);
      if (!bone) continue;
      this.a.copy(g[ix]![iy]![i]!).slerp(g[ix + 1]![iy]![i]!, tx);
      this.b.copy(g[ix]![iy + 1]![i]!).slerp(g[ix + 1]![iy + 1]![i]!, tx);
      this.a.slerp(this.b, ty);
      this.q.identity().slerp(this.a, this.weight);
      bone.quaternion.multiply(this.q);
    }
  }
}
