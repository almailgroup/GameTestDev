import { FOOT_IK, type FootIKSettings } from "../engine/animation/FootIK";
import { CAMERA, type CameraSettings } from "../engine/core/FollowCamera";
import { TUNING, type Tuning } from "../engine/player/locomotion";
import { PUNCH, type PunchSettings } from "../engine/combat/Punch";
import { REFLEXES, type ReflexSettings } from "../engine/ragdoll/ActiveRagdoll";
import { FIGHT, type FightSettings } from "./crowd/Crowd";
import { FLAG, type FlagSettings } from "./world/flag";
import { STAMINA, type StaminaSettings } from "../engine/player/Stamina";

/**
 * Every number the playtest can tune, in one place: movement, feet, camera and gravity. The
 * objects are shared with the engine, so a change applies at once. Kept on this device between
 * visits, and can be copied out as JSON to share or paste back.
 */

export interface DevSettings {
  move: Tuning;
  feet: FootIKSettings;
  camera: CameraSettings;
  punch: PunchSettings;
  fight: FightSettings;
  /** how bodies react when they're physics (hit, tripped, falling) */
  reflexes: ReflexSettings;
  /** the wind on the flag */
  flag: FlagSettings;
  /** how long you can run, how fast it comes back */
  stamina: StaminaSettings;
  /** m/s² */
  gravity: number;
}

const KEY = "gametestdev.settings.v6";

export const defaults = (): DevSettings => ({ move: { ...TUNING }, feet: { ...FOOT_IK }, camera: { ...CAMERA }, punch: { ...PUNCH }, fight: { ...FIGHT }, reflexes: { ...REFLEXES }, flag: { ...FLAG }, stamina: { ...STAMINA }, gravity: 9.81 });

/** Copy known numbers from `from` into `into` (ignoring anything unknown or not a number). */
function merge<T extends object>(into: T, from: unknown): void {
  if (!from || typeof from !== "object") return;
  for (const k of Object.keys(into) as (keyof T)[]) {
    const v = (from as Record<string, unknown>)[k as string];
    if (typeof v === "number" && Number.isFinite(v)) (into as Record<string, unknown>)[k as string] = v;
  }
}

export function apply(into: DevSettings, from: unknown): void {
  if (!from || typeof from !== "object") return;
  const f = from as Partial<Record<keyof DevSettings, unknown>>;
  merge(into.move, f.move);
  merge(into.feet, f.feet);
  merge(into.camera, f.camera);
  merge(into.punch, f.punch);
  merge(into.fight, f.fight);
  merge(into.reflexes, f.reflexes);
  merge(into.flag, f.flag);
  merge(into.stamina, f.stamina);
  if (typeof f.gravity === "number" && f.gravity > 0) into.gravity = f.gravity;
}

export function load(): DevSettings {
  const s = defaults();
  try { apply(s, JSON.parse(localStorage.getItem(KEY) ?? "null")); } catch { /* keep the defaults */ }
  return s;
}

export function save(s: DevSettings): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode: not kept */ }
}

/** Put every value back to the default, in place (the engine holds these objects). */
export function reset(s: DevSettings): void {
  apply(s, defaults());
}
