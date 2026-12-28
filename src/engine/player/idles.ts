import type { Persona } from "../character/persona";

/**
 * What somebody does next, left standing about: one of the sample's fidgets (a shift of the weight, a
 * look round, a stretch), something with the hands (engine/animation/Bearing), or their phone out to
 * read. Who they are says how soon and which: the restless don't stand still long, the young and
 * sociable are on their phone, the careful put their headdress straight.
 *
 * No fidget comes round again until all the others have: the sample has twelve standing at ease, and
 * picked by chance two in a row were often the same one.
 */
export type IdleAct = { kind: "clip"; name: string } | { kind: "hands" } | { kind: "phone"; secs: number };

const STAND_EASY = Array.from({ length: 12 }, (_, i) => `M_Relaxed_Stand_Idle_Break_v${String(i + 1).padStart(2, "0")}`);
const STAND = Array.from({ length: 6 }, (_, i) => `M_Neutral_Stand_Idle_Break_v0${i + 1}`);
const CROUCH = Array.from({ length: 5 }, (_, i) => `M_Neutral_Crouch_Idle_Break_v0${i + 1}`);

export class Idles {
  /** the fidgets still to come this time round, by which list they're from */
  private readonly left = new Map<readonly string[], string[]>();
  private last = "";
  private lastKind: IdleAct["kind"] | "" = "";

  constructor(public persona: Persona | null = null, private readonly rnd: () => number = Math.random) {}

  /** how long they stand before the next thing, s */
  wait(): number {
    const e = this.persona?.energy ?? 0.5;
    return (15 - 8 * e) * (0.75 + 0.6 * this.rnd());
  }

  /** how likely their phone is, of the times they do something (0 … 1) */
  get phone(): number {
    const p = this.persona;
    return p ? 0.08 + 0.34 * (1 - p.age) * (0.4 + 0.6 * p.sociable) : 0.2;
  }

  /** and something with their hands */
  get hands(): number {
    const p = this.persona;
    return p ? 0.22 + 0.3 * p.careful : 0.35;
  }

  /**
   * The next thing: `has` says which clips are there, `easy` that they stand at ease (the Relaxed set's
   * fidgets start from that stance), `hands` and `phone` whether those can be done now.
   */
  next(o: { has: (clip: string) => boolean; easy: boolean; crouched: boolean; hands: boolean; phone: boolean }): IdleAct | null {
    const x = this.rnd();
    // (never the phone twice running, nor the hands)
    const phone = o.phone && !o.crouched && this.lastKind !== "phone" ? this.phone : 0, hands = o.hands && !o.crouched && this.lastKind !== "hands" ? this.hands : 0;
    let act: IdleAct | null = null;
    if (x < phone) act = { kind: "phone", secs: 6 + 8 * this.rnd() + 5 * (this.persona?.sociable ?? 0.5) };
    else if (x < phone + hands) act = { kind: "hands" };
    else {
      const name = this.fidget(o.crouched ? CROUCH : o.easy && o.has(STAND_EASY[0]!) ? STAND_EASY : STAND, o.has);
      if (name) act = { kind: "clip", name };
    }
    this.lastKind = act?.kind ?? "";
    return act;
  }

  private fidget(all: readonly string[], has: (clip: string) => boolean): string | null {
    let left = this.left.get(all);
    if (!left?.length) {
      left = all.filter(has);
      // shuffled, and not starting with the one just done
      for (let i = left.length - 1; i > 0; i--) { const j = Math.floor(this.rnd() * (i + 1)), t = left[i]!; left[i] = left[j]!; left[j] = t; }
      if (left.length > 1 && left[left.length - 1] === this.last) { const t = left[0]!; left[0] = left[left.length - 1]!; left[left.length - 1] = t; }
      this.left.set(all, left);
    }
    const name = left.pop() ?? null;
    if (name) this.last = name;
    return name;
  }
}
