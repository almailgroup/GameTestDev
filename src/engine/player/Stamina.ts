/**
 * Stamina: running, punching and jumping spend it; it comes back once you ease off, fastest standing
 * still. Run it to nothing and you're winded: you can only walk until it's back up a way.
 * Low on stamina, punches land softer.
 */
export interface StaminaSettings {
  /** seconds of running from full to empty */
  runFor: number;
  /** seconds to refill from empty, standing still (walking takes longer) */
  refill: number;
  /** seconds after spending any before it starts to come back */
  delay: number;
  /** share of a full bar a punch costs */
  punch: number;
  /** share of a full bar a jump costs */
  jump: number;
  /** winded: how full it must be before you can run again */
  winded: number;
}

export const STAMINA: StaminaSettings = { runFor: 16, refill: 7, delay: 0.9, punch: 0.03, jump: 0.06, winded: 0.3 };

export class Stamina {
  /** 0 … 1 */
  value = 1;
  /** ran out: walking only until it's back to `winded` */
  winded = false;
  private rest = 0;

  constructor(public settings: StaminaSettings = STAMINA) {}

  /** Spend some (a punch, a jump). */
  spend(amount: number): void {
    this.value = Math.max(0, this.value - amount);
    this.rest = 0;
    if (this.value <= 0) this.winded = true;
  }

  /**
   * One step: `running` drains it; otherwise it comes back after the delay, at full rate standing
   * (`moving` false) and 60% walking.
   */
  step(dt: number, running: boolean, moving: boolean): void {
    const s = this.settings;
    if (running) this.spend(dt / Math.max(0.5, s.runFor));
    else {
      this.rest += dt;
      if (this.rest > s.delay) this.value = Math.min(1, this.value + (dt / Math.max(0.5, s.refill)) * (moving ? 0.6 : 1));
    }
    if (this.winded && this.value >= s.winded) this.winded = false;
  }

  /** How hard a punch lands for how tired you are: full down to a third left, then down to 65%. */
  get strength(): number {
    return 0.65 + 0.35 * Math.min(1, this.value / 0.33);
  }

  reset(): void {
    this.value = 1;
    this.winded = false;
    this.rest = 0;
  }
}
