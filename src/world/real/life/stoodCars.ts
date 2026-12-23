/**
 * Real-size Kuwait: your own vehicles on the people's map of what's solid (playground/crowd/footmap.ts)
 * while they stand still, so a way along a pavement goes round one left there. The parked cars are on it
 * by their solids (parked.ts); one got into is taken off with them, and comes back here if it stays.
 */
import type { FootMap } from "../../../playground/crowd/footmap";

export interface StoodCar { x: number; y: number; z: number; yaw: number; length: number; width: number }

/** how often they're looked at, s; how far off one still matters, m; how far one's moved when it's no longer where it was, m */
const EVERY = 0.5, REACH = 70, MOVED = 0.15;

export class StoodCars {
  /** where each was when last looked at, and what's on the map for it (null: it's only just stopped) */
  private readonly on: { x: number; z: number; yaw: number; solid: ReturnType<FootMap["add"]> | null; seen: boolean }[] = [];
  private wait = 0;

  constructor(private readonly foot: Pick<FootMap, "add" | "remove">, private readonly near: (p: { x: number; z: number }, r: number) => readonly StoodCar[]) {}

  /** Each frame: about `p`. */
  update(p: { x: number; z: number }, dt: number): void {
    if ((this.wait -= dt) > 0) return;
    this.wait = EVERY;
    for (const o of this.on) o.seen = false;
    for (const c of this.near(p, REACH)) {
      const o = this.on.find(q => !q.seen && Math.abs(q.x - c.x) < MOVED && Math.abs(q.z - c.z) < MOVED && Math.abs(Math.sin(q.yaw - c.yaw)) < 0.05);
      if (!o) { this.on.push({ x: c.x, z: c.z, yaw: c.yaw, solid: null, seen: true }); continue; }
      o.seen = true;
      o.solid ??= this.foot.add([{ size: { x: c.width - 0.1, y: 1.7, z: c.length - 0.1 }, pos: { x: c.x, y: c.y + 0.85, z: c.z }, yaw: c.yaw }]);
    }
    for (let k = this.on.length - 1; k >= 0; k--) {
      const o = this.on[k]!;
      if (o.seen) continue;
      if (o.solid) this.foot.remove(o.solid);
      this.on.splice(k, 1);
    }
  }
}
