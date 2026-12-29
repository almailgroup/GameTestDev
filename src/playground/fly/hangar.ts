import type { Quaternion, Vector3 } from "three";
import type { Jet } from "../../world/real/military/jetModel";
import type { JetId } from "../../world/real/military/types";

/**
 * Where the player gets a warplane from, and gives it back to: whoever keeps the air force's planes (world/real/military/Jets.ts)
 * is one of these. While it's his, it's flown, placed and posed from here (Fly.ts); its flame, its lamps and its noise are
 * drawn and made by them from `FlownJet`.
 */
export interface StoodJet { readonly id: JetId; readonly jet: Jet; /** the ground under its main wheels, and the way its nose points (0: +z) */ x: number; y: number; z: number; yaw: number }
export interface JetStand {
  /** one he can get into from (x, z), or null */
  nearest(x: number, z: number): StoodJet | null;
  /** it's the player's: nobody else moves it, or draws it as from further off */
  take(j: StoodJet): void;
  /** he's got out: it's left standing where `j` now says, or (`gone`) it's cleared away and another comes in time to where it stood */
  give(j: StoodJet, gone: boolean): void;
}
/** How the player's own is doing, once a frame. `burner` and `thrust` 0 … 1, as its engines have them now (they take their time after the throttle). */
export interface FlownJet {
  id: JetId; jet: Jet; at: Vector3; rot: Quaternion; vel: Vector3; thrust: number; burner: number; running: boolean; gear: number; /** its landing lights asked for */ lights: boolean; onGround: boolean; mach: number; /** how hard it's turning, g's; through the air, m/s; how long since the last, s (0: paused) */ g: number; air: number; dt: number;
  /** m over the sea */ height: number; /** seen from its own cockpit (there it's drawn over the world, by itself: what's hung on `jet.root` comes with it) */ inside: boolean;
}
