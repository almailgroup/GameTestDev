import { num, obj, str } from "./save";
import { Service, type Shared } from "./service";
import { minutesText, T, type Text } from "./text";

/**
 * What food's good for. Nobody goes hungry here and nothing gets worse for not eating: something to
 * eat or drink gives you energy for a while, and running and swimming are a little quicker till it
 * wears off. A bigger meal does more, for longer; the better of two counts, never both.
 */
export type Food = "drink" | "snack" | "meal";
const GOOD: Record<Food, { k: number; minutes: number }> = { drink: { k: 1.06, minutes: 90 }, snack: { k: 1.08, minutes: 150 }, meal: { k: 1.12, minutes: 300 } };

export class Energy extends Service {
  private readonly state: { until: number; k: number; told: string };
  private set = 1;

  constructor(s: Shared) {
    super(s);
    this.state = s.save.part({ name: "energy", fresh: () => ({ until: 0, k: 1, told: "" }), mend: raw => { const o = obj(raw); return { until: num(o.until, 0, 0), k: num(o.k, 1, 1, 1.2), told: str(o.told, "") }; } });
  }

  /** 1: ordinary; more: how much quicker running and swimming are now */
  get now(): number { return this.s.clock.now < this.state.until ? this.state.k : 1; }
  /** game minutes it lasts yet */
  get left(): number { return Math.max(0, this.state.until - this.s.clock.now); }
  get text(): Text { return this.now > 1 ? T(`Full of energy: ${minutesText(this.left).en}`, `نشيط: ${minutesText(this.left).ar}`) : T("Rested", "مرتاح"); }

  /** told of everything eaten and drunk (the player's body, game/body) */
  onHave: ((what: Food) => void) | null = null;

  have(what: Food): void {
    this.onHave?.(what);
    const g = GOOD[what], on = this.now > 1;
    // (a coffee after a meal doesn't take the meal away)
    if (!on || g.k >= this.state.k) { this.state.k = g.k; this.state.until = Math.max(on ? this.state.until : 0, this.s.clock.now + g.minutes); }
    if (!this.state.told) {
      this.state.told = "yes";
      this.s.notices.post({ app: "food", title: T("That's better", "بالعافية"), text: T("With some energy you run and swim a little faster for a while", "معاك طاقة: تركض وتسبح أسرع شوي") });
    }
    this.tick();
    this.changed();
  }

  override tick(): void {
    const k = this.now;
    if (k !== this.set) { this.set = k; this.s.world.setEnergy(k); this.version++; }
  }
}
