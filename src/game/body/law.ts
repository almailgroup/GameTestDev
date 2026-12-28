/**
 * What the law knows. Doing something wrong tells nobody by itself: somebody has to see it, and ring
 * 112, and the call has to get through while they can still see who it was. Then there's a patrol, and
 * one to three stars, by how bad it was. Out of the police's sight long enough, it's dropped; hands up
 * at one or two stars and it's a fine. No world in it (Trouble.ts's the live side).
 */
export type Offence = "shove" | "punch" | "down" | "car" | "theft";
const WEIGHT: Record<Offence, number> = { shove: 0.35, punch: 0.6, down: 0.6, car: 1.6, theft: 1.7 };
/** how long a call takes to get through; how long they can lose sight of him meanwhile, s */
export const CALL = 7, BLIND = 1.2;
/** out of their sight this long for each star, and it's dropped, s */
export const LOSE = 28;
const MOST = 3;
export const EYES = { out: 20, in: 12 };

export interface Call { t: number; blind: number }
export type LawNews = "reported" | "dropped" | "lost" | null;

export class Law {
  /** what's been done that nobody's told of yet, and what has been */
  private quiet = 0;
  private known = 0;
  stars = 0;
  unseen = 0;
  readonly calls = new Map<number, Call>();

  /** Something's been done. */
  did(o: Offence): void { this.quiet = Math.min(4, this.quiet + WEIGHT[o]); }
  /** Worth ringing about: a single push isn't. */
  get worth(): boolean { return this.quiet >= 0.6; }
  get minor(): boolean { return this.quiet < 1; }
  /** Somebody's dialling. */
  ring(who: number): void { if (!this.calls.has(who)) this.calls.set(who, { t: 0, blind: 0 }); }
  hangUp(who: number): void { this.calls.delete(who); }
  /** He's said sorry, and they've taken it: nothing worth ringing about, if it was small. */
  forgive(): boolean { if (!this.minor) return false; this.quiet = 0; this.calls.clear(); return true; }

  /** `sees`: can this one still see him? `watched`: can the police? */
  step(dt: number, sees: (who: number) => boolean, watched: boolean): LawNews {
    let news: LawNews = null;
    for (const [who, c] of this.calls) {
      c.t += dt;
      c.blind = sees(who) ? 0 : c.blind + dt;
      if (c.blind > BLIND) { this.calls.delete(who); if (!this.calls.size) news = "dropped"; }
      else if (c.t >= CALL) { this.report(); return "reported"; }
    }
    // (what nobody told of is forgotten in time)
    if (!this.calls.size) this.quiet = Math.max(0, this.quiet - dt * 0.02);
    if (this.stars) {
      this.unseen = watched ? 0 : this.unseen + dt;
      if (this.unseen > LOSE * this.stars) { this.clear(); return "lost"; }
    }
    return news;
  }

  report(): void {
    this.known = Math.min(4, this.known + this.quiet);
    this.quiet = 0;
    this.calls.clear();
    this.stars = Math.max(this.stars, Math.min(MOST, Math.max(1, Math.round(this.known))));
    this.unseen = 0;
  }
  /** Seen by an officer: no call's wanted. */
  caught(o: Offence): void { this.did(o); this.report(); }

  get canYield(): boolean { return this.stars === 1 || this.stars === 2; }
  /** What it costs, in fils: 10 to 50 dinars; half as much again if he had to be caught. Civil about it (`composure`, 1 … 5), up to a fifth off a small one. */
  fine(ran: boolean, composure = 1): number {
    const full = Math.min(50_000, Math.max(10_000, Math.round(this.known * 12) * 1000));
    return ran ? full * 1.5 : Math.round(full * (1 - 0.05 * (composure - 1)) / 250) * 250;
  }
  clear(): void { this.quiet = this.known = this.stars = this.unseen = 0; this.calls.clear(); }
}

/** What a guard makes of a blow: how long it's been up (s) when it lands, and is the blow from in front? */
export function guarded(up: number, ahead: boolean, breath: number): { k: number; how: "parry" | "block" | "open" } {
  if (up < 0 || !ahead) return { k: 1, how: "open" };
  if (up <= 0.25) return { k: 0, how: "parry" };
  return breath < 8 ? { k: 0.7, how: "block" } : { k: 0.3, how: "block" };
}
/** what a blow takes out of him, of 100: `j` N·s */
export const woundOf = (j: number, part: "head" | "chest" | "belly"): number => Math.min(34, j * 0.32 * (part === "head" ? 1.35 : 1));
