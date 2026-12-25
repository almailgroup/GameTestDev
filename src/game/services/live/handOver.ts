import type { FootMap } from "../../../playground/crowd/footmap";
import type { Spot, You } from "../world";
import type { Extra, Extras } from "./extras";

/** arm's length, m; how far they'll walk after you; how long they try before the bag's handed over from the car's window, s */
const REACH = 1.45, ROUND = 40, TRY = 9;

/**
 * Somebody brings something over to you: out by their car's door on your side, across to wherever you
 * are round whatever's in the way, a bag held out and taken, and back. If you've gone indoors they
 * wait by where you went in; if you're at the wheel, by their car. Nobody free to do it (or no way
 * through): it's yours as you walk up to the car. Seen to a few times a second.
 */
export class HandOver {
  over = false;
  private who: Extra | null = null;
  private aim: Spot | null = null;
  private t = 0;
  private asked = 0;
  private handed = -1;
  private readonly start: Spot;

  constructor(private readonly o: { extras: Extras | null; foot: Pick<FootMap, "path" | "gap">; you: () => You; door: () => Spot }, car: Spot | null, private readonly done: (taken: boolean) => void) {
    const you = o.you();
    this.start = car ? this.beside(car, you) : this.corner(you);
  }

  /** by the car's door, on your side of it */
  private beside(car: Spot & { yaw?: number }, you: Spot): Spot {
    const yaw = car.yaw ?? 0, lx = Math.cos(yaw), lz = -Math.sin(yaw), side = (you.x - car.x) * lx + (you.z - car.z) * lz >= 0 ? 1 : -1;
    return { x: car.x + lx * side * 1.45 + Math.sin(yaw) * 0.3, z: car.z + lz * side * 1.45 + Math.cos(yaw) * 0.3 };
  }
  /** come from behind you, a little way off */
  private corner(you: You): Spot {
    for (const r of [15, 11, 7]) for (let k = 0; k < 9; k++) {
      const a = you.yaw + Math.PI + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.35, at = { x: you.x + Math.sin(a) * r, z: you.z + Math.cos(a) * r };
      if (this.o.foot.gap(at.x, at.z) > 0.4 && this.o.foot.path(at.x, at.z, you.x, you.z, { r: 0.27, reach: 8, most: 1500 })) return at;
    }
    return { x: you.x - Math.sin(you.yaw) * 4, z: you.z - Math.cos(you.yaw) * 4 };
  }

  tick(dt: number): void {
    if (this.over) return;
    const { o } = this, you = o.you();
    this.t += dt;
    let e = this.who;
    if (e && !e.here) { e = this.who = null; if (this.handed >= 0) { this.over = true; return; } }
    // (on their way back to the car)
    if (this.handed >= 0) {
      const back = (this.handed += dt);
      if (e && back > 1.1 && !this.aim) { this.aim = this.start; if (!e.walk(this.start, o.foot)) { e.leave(); this.over = true; } }
      if (e && this.aim && back > 1.6 && (Math.hypot(e.x - this.start.x, e.z - this.start.z) < 0.8 || back > 30)) { e.leave(); this.over = true; }
      return;
    }
    if (!e && this.t - this.asked > 0.8 || !this.asked) {
      this.asked = Math.max(0.01, this.t);
      const face = Math.atan2(you.x - this.start.x, you.z - this.start.z);
      e = this.who = o.extras?.come(this.start, face, { carry: "bag", men: true }) ?? null;
      this.aim = null;
    }
    const near = Math.hypot(you.x - this.start.x, you.z - this.start.z);
    if (!e) { if (!you.driving && near < 4.5) this.hand(null); return; }
    const d = Math.hypot(you.x - e.x, you.z - e.z);
    if (!you.driving && !you.indoors && d < REACH + 0.45) { e.stand(Math.atan2(you.x - e.x, you.z - e.z)); e.give(); this.hand(e); return; }
    // (where to: up to you, or to the door you went in by; not into the road after a car)
    const to: Spot = you.driving || near > ROUND ? this.start : you.indoors ? o.door() : you, stop = to === you ? REACH : 0.9;
    if (you.indoors && d < 2.6) { e.give(); this.hand(e); return; }
    const l = Math.hypot(to.x - e.x, to.z - e.z);
    if (l > stop + 0.4 && (!this.aim || Math.hypot(this.aim.x - to.x, this.aim.z - to.z) > 1.2 || !e.busy)) {
      const k = Math.max(0, (l - stop) / l);
      const at = { x: e.x + (to.x - e.x) * k, z: e.z + (to.z - e.z) * k };
      this.aim = { x: to.x, z: to.z };
      if (e.walk(at, o.foot, Math.atan2(to.x - at.x, to.z - at.z))) this.t = this.asked;
    } else if (l <= stop + 0.4) e.stand(Math.atan2(you.x - e.x, you.z - e.z));
    // (no way over to you: they hold it out from where they are)
    if (this.t - this.asked > TRY && !you.driving && d < 5) { e.give(); this.hand(e); }
  }

  private hand(e: Extra | null): void {
    this.handed = 0; this.aim = null;
    if (e) e.w.carry = null; else this.over = true;
    this.done(true);
  }

  /** It's off, or done with: whoever's out goes back to the car, not into thin air. */
  cancel(): void { if (this.over || this.handed >= 0) return; if (this.who) { this.handed = 0; this.aim = null; } else this.over = true; }
}
