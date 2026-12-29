import { TODAY } from "../../world/real/diwaniyas/keepers";
import type { House } from "./houses";
import { Doorsteps, type DoorstepsWorld } from "./Doorsteps";
import { Gathering, type GatheringWorld } from "./Gathering";

/**
 * Real-size Kuwait's diwaniyas in the running game: which houses have one tonight (houses.ts), what the street sees
 * of it (Doorsteps.ts), and the one you're near, with its people in it (Gathering.ts).
 */
export interface DiwaniyasWorld extends Omit<DoorstepsWorld, "foot">, Omit<GatheringWorld, Exclude<keyof DoorstepsWorld, "foot">> {
  /** the day of the week, 0 Sunday (null: not known yet) */
  weekday: () => number | null;
  you: () => { x: number; z: number };
}
/** a gathering's on the mini map only from this near, m */
const MARKED = 90;
/** its people come this near, and go this far off, m */
const COME = [40, 25] as const, GO = [58, 42] as const;

export class Diwaniyas {
  readonly steps: Doorsteps;
  /** the one you're at */
  at: Gathering | null = null;
  constructor(private readonly o: DiwaniyasWorld) { this.steps = new Doorsteps(o); this.steps.shuts = h => this.others(h); }
  /** the women's evening, and you're a man: the door's to for you (their guests are let in as they come) */
  private others(h: House): boolean { return h.keeper.women && this.o.player.character.params.sex !== "female"; }
  shut(x: number, z: number): boolean { return this.steps.now.some(t => this.others(t.house) && Math.hypot(t.house.door.x - x, t.house.door.z - z) < 0.9); }

  /** an evening at a house whose people keep to its room: nobody else goes in there meanwhile (interiors/visits.ts) */
  keeps(key: string): boolean { return this.steps.now.some(t => t.house.key === key); }
  /** the door of a house that has people in, stood open for them all evening */
  open(x: number, z: number): boolean { return this.steps.now.some(t => [this.others(t.house) ? null : t.house.door, t.house.gate].some(w => !!w && Math.hypot(w.x - x, w.z - z) < 0.9)); }
  get offering(): boolean { return this.at?.offering ?? false; }
  /** in one of their rooms? */
  get inside(): boolean { return this.at?.inside ?? false; }
  salam(): boolean { return this.at?.salam() ?? false; }
  turn(): number | null { return this.at?.turn() ?? null; }
  taken(x: number, z: number): boolean { return this.at?.taken(x, z) ?? false; }

  update(dt: number, free = false): void {
    const day = this.o.weekday();
    if (day !== null) TODAY.weekday = day;
    const you = this.o.you(), k = this.o.mobile ? 1 : 0;
    this.steps.update(dt, you);
    const a = this.at, near = this.steps.now[0];
    if (a) { const d = Math.hypot(a.house.door.x - you.x, a.house.door.z - you.z); if (!a.inside && (d > GO[k]! || near && near.house.key !== a.house.key && near.d + 12 < d)) { a.dispose(); this.at = null; } }
    if (!this.at && near && near.d < COME[k]!) this.at = new Gathering(this.o, near.house, this.steps.pairs);
    this.at?.update(dt, free);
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
