import { TODAY } from "../../world/real/diwaniyas/keepers";
import { Doorsteps, type DoorstepsWorld } from "./Doorsteps";

/**
 * Real-size Kuwait's diwaniyas in the running game: which houses have one tonight (houses.ts), what the street sees
 * of it (Doorsteps.ts).
 */
export interface DiwaniyasWorld extends DoorstepsWorld {
  /** the day of the week, 0 Sunday (null: not known yet) */
  weekday: () => number | null;
  you: () => { x: number; z: number };
}
/** a gathering's on the mini map only from this near, m */
const MARKED = 90;

export class Diwaniyas {
  readonly steps: Doorsteps;
  constructor(private readonly o: DiwaniyasWorld) { this.steps = new Doorsteps(o); }

  update(dt: number): void {
    const day = this.o.weekday();
    if (day !== null) TODAY.weekday = day;
    this.steps.update(dt, this.o.you());
  }

  /** On the mini map: a little coffee pot at each house nearby that's open tonight. */
  mini(g: CanvasRenderingContext2D, x: number, z: number, reach: number, s: number): void {
    for (const t of this.steps.now) {
      const { door } = t.house;
      if (Math.hypot(door.x - x, door.z - z) > Math.min(reach, MARKED)) continue;
      g.save();
      g.translate(door.x + door.nx * 1.5, door.z + door.nz * 1.5);
      // (upright on the turned map)
      const m = g.getTransform();
      g.rotate(-Math.atan2(m.b, m.a));
      pot(g, 8.5 / s);
      g.restore();
    }
  }
}

/** the dallah, `r` from its middle to its edge */
export function pot(g: CanvasRenderingContext2D, r: number): void {
  g.fillStyle = "#3b2a1c"; g.strokeStyle = "#f3d9a4"; g.lineWidth = r * 0.16;
  g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = "#f3d9a4";
  g.beginPath();
  g.moveTo(-r * 0.36, r * 0.5); g.quadraticCurveTo(-r * 0.52, r * 0.1, -r * 0.14, -r * 0.14); g.lineTo(-r * 0.2, -r * 0.34); g.lineTo(r * 0.2, -r * 0.34); g.lineTo(r * 0.14, -r * 0.14);
  // (its beak to the right)
  g.lineTo(r * 0.62, -r * 0.3); g.quadraticCurveTo(r * 0.3, r * 0.02, r * 0.36, r * 0.5);
  g.closePath(); g.fill();
  g.beginPath(); g.moveTo(-r * 0.18, -r * 0.38); g.lineTo(r * 0.18, -r * 0.38); g.lineTo(0, -r * 0.66); g.closePath(); g.fill();
  g.lineWidth = r * 0.12; g.beginPath(); g.moveTo(-r * 0.2, -r * 0.24); g.quadraticCurveTo(-r * 0.74, -r * 0.1, -r * 0.4, r * 0.3); g.stroke();
}
