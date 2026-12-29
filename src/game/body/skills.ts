/**
 * What the player gets better at by doing it: driving, on the road and on sand, each 1 … 5. Practice is
 * counted in kilometres driven cleanly; a crash teaches nothing for a while. (Endurance is his body's own,
 * vitals.ts; being good with people, regard.ts.)
 */
export interface SkillState { /** km */ road: number; sand: number }
export const LEARNER = (): SkillState => ({ road: 0, sand: 0 });
/** km to each level after the first */
const ROAD = [8, 25, 60, 120], SAND = [2, 7, 18, 40];
const level = (km: number, at: readonly number[]): number => 1 + at.filter(k => km >= k).length;

export class Skills {
  private shaken = 0;
  /** just gone up a level: which */
  up: "road" | "sand" | null = null;
  constructor(readonly s: SkillState = LEARNER()) {}
  get road(): number { return level(this.s.road, ROAD); }
  get sand(): number { return level(this.s.sand, SAND); }
  /** 0 … 0.15: how much of what a sliding tyre's lost his hands and feet save him */
  hold(sand: boolean): number { return 0.0375 * ((sand ? this.sand : this.road) - 1); }

  /** `dt` s at `speed` m/s, on `sand` or not; `sliding` m/s of the tyres; `hit`: ran into something. */
  drive(dt: number, speed: number, sand: boolean, sliding: number, hit: boolean): void {
    this.up = null;
    if (hit) this.shaken = 20;
    this.shaken = Math.max(0, this.shaken - dt);
    if (this.shaken > 0 || speed < 5 || (!sand && sliding > 4)) return;
    const k = sand ? "sand" as const : "road" as const, was = this[k];
    this.s[k] = Math.min(400, this.s[k] + speed * dt / 1000);
    if (this[k] > was) this.up = k;
  }
}
