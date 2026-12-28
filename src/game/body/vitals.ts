/**
 * How the player's body is: breath, water, food, heat and health, each 0 … 100, moved on once a frame
 * by what he's doing and where. Nothing here kills him: thirsty, hungry or too hot he tires sooner and
 * gets his breath back slower, and it's put right by a drink, a meal, some shade or a cold room.
 * No game world in it: the caller says what's so (`Doing`), the tests do too.
 */
export type Effort = "still" | "sit" | "walk" | "run" | "sprint" | "swim" | "crawl";
export interface Doing {
  effort: Effort;
  /** the air, °C; the sun on him, 0 … 1 (none at night, in shade or under cloud) */
  temp: number;
  sun: number;
  /** in a building or a car with the air conditioning on */
  cool: boolean;
  /** in the sea, or wet from it */
  wet?: boolean;
  /** how far he's gone since last time, m: on foot, and swimming */
  ran?: number;
  swam?: number;
}
export interface VitalsState { health: number; breath: number; water: number; food: number; heat: number; /** real s left of being well fed */ fed: number; /** % points of endurance earned, 0 … 400 */ stride: number }

export const FRESH: VitalsState = { health: 100, breath: 100, water: 100, food: 100, heat: 0, fed: 0, stride: 0 };
/** breath spent, a second */
const SPEND: Partial<Record<Effort, number>> = { sprint: 7, swim: 1.2, crawl: 5 };
/** breath got back, a second, and how long after the last effort it begins, s */
const BACK: Partial<Record<Effort, number>> = { still: 18, sit: 26, walk: 9, run: 3 };
const BACK_AFTER = 1.2;
/** out of breath, he can't sprint again until there's this much */
const WIND_BACK = 25;
/** under these he feels it */
export const THIRSTY = 25, HUNGRY = 15, HOT = 85;
/** 15 minutes, real */
export const WELL_FED = 900;

const pct = (v: number): number => Math.min(100, Math.max(0, v));

export class Vitals {
  /** blown: sprinting isn't there until he's got some breath back */
  blown = false;
  /** do thirst, hunger and heat tell on him? (a setting) */
  needs = true;
  private rested = 0;
  private unhurt = Infinity;

  constructor(readonly s: VitalsState = { ...FRESH }) {}

  /** 1 … 5, by what he's run and swum */
  get endurance(): number { return Math.min(5, 1 + Math.floor(this.s.stride / 100)); }
  /** the most breath there is now: a fifth less when he's thirsty */
  get most(): number { return this.s.water < THIRSTY ? 80 : 100; }
  get wellFed(): boolean { return this.s.fed > 0; }
  get canSprint(): boolean { return !this.blown; }
  /** 0 … 1: how hard he's breathing (what's heard and seen of it) */
  get panting(): number { return Math.min(1, Math.max(0, 1 - this.s.breath / 60)); }
  /** 0 … 1: the heat telling on him */
  get stifled(): number { return Math.min(1, Math.max(0, (this.s.heat - 60) / 40)); }

  step(dt: number, d: Doing): void {
    if (!(dt > 0)) return;
    const s = this.s, min = dt / 60, midday = !d.cool && d.temp > 42 && d.sun > 0.5;
    if (this.needs) {
      s.water = pct(s.water - min * (d.cool ? 0.3 : midday ? 2.8 : 1));
      s.food = pct(s.food - min * 0.6);
      s.fed = Math.max(0, s.fed - dt);
      // the heat: only a hot day's sun heats him up; moving about in it does so faster
      const hard = d.effort === "sprint" ? 1 : d.effort === "run" ? 0.6 : d.effort === "still" || d.effort === "sit" ? 0.15 : 0.25;
      const fierce = Math.min(1, Math.max(0, (d.temp - 36) / 7)) * d.sun;
      s.heat = pct(s.heat + dt * (d.cool || d.wet ? -12 : fierce > 0.05 ? 1.5 * hard * fierce : -5));
    } else { s.water = s.food = 100; s.heat = s.fed = 0; }
    s.stride = Math.min(400, s.stride + (d.ran ?? 0) / 100 + (d.swam ?? 0) / 40);
    const spend = SPEND[d.effort] ?? 0;
    if (spend) {
      this.rested = 0;
      s.breath -= spend * dt * (1 - 0.07 * (this.endurance - 1));
    } else if ((this.rested += dt) > BACK_AFTER) {
      s.breath += dt * (BACK[d.effort] ?? 9) * (s.heat > HOT ? 0.5 : 1) * (this.wellFed ? 1.25 : 1);
    }
    s.breath = Math.min(this.most, Math.max(0, s.breath));
    if (s.breath <= 0) this.blown = true; else if (s.breath >= WIND_BACK) this.blown = false;
    this.unhurt += dt;
    if (this.unhurt > 6) s.health = Math.min(100, s.health + dt * (s.food < HUNGRY ? 1 : this.wellFed ? 4 : 2.5));
  }

  /** Spend breath at once (a vault, a dodge). False: he hasn't got it, and nothing's spent. */
  spend(n: number): boolean {
    if (this.s.breath < n) return false;
    this.s.breath -= n;
    this.rested = 0;
    return true;
  }
  hurt(n: number): void { this.s.health = pct(this.s.health - n); this.unhurt = 0; }
  heal(n: number): void { this.s.health = pct(this.s.health + n); }

  drink(water: number, cold = 0): void { this.s.water = pct(this.s.water + water); this.s.heat = pct(this.s.heat - cold); }
  eat(food: number, meal = false): void { this.s.food = pct(this.s.food + food); if (meal) this.s.fed = WELL_FED; }

  /** The one thing that most needs seeing to, or null: said on the screen only when it's so. */
  get want(): "water" | "shade" | "food" | null {
    const s = this.s;
    return s.heat > HOT ? "shade" : s.water < THIRSTY ? "water" : s.food < HUNGRY ? "food" : null;
  }
}
