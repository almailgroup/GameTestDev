import { list, num, obj, str } from "./save";
import { Service, type Shared } from "./service";
import type { Spot } from "./world";

/**
 * People come together somewhere for a while: a camp by a fire, a diwaniya, a concert's crowd. While
 * it's on and you're near, they're really there (`world.gather`); otherwise it's a line in a list.
 */
export type GatheringKind = "camp" | "diwaniya" | "boat" | "walk" | "concert" | "cinema" | "market" | "match";
export interface Gathering extends Spot { key: string; kind: GatheringKind; people: number; from: number; to: number; /** you've been */ met: boolean }

/** seen this near, m; and this near is "there" */
const SEEN = 420, THERE = 32;

export class Gatherings extends Service {
  private readonly saved: { list: Gathering[] };
  private readonly on = new Set<string>();
  private readonly fns = new Map<string, (g: Gathering, what: "met" | "missed" | "over") => void>();

  constructor(s: Shared) {
    super(s);
    this.saved = s.save.part({
      name: "gatherings", fresh: () => ({ list: [] }),
      mend: raw => ({ list: list(obj(raw).list, g => (typeof g.key === "string" ? { key: g.key, kind: str(g.kind, "camp") as GatheringKind, people: num(g.people, 6, 0, 40), x: num(g.x, 0), z: num(g.z, 0), from: num(g.from, 0), to: num(g.to, 0), met: g.met === true } : null)) }),
    });
  }

  /** Whoever asked for a gathering hears how it went: keys begin with `kind` ("invite:…"). */
  hear(kind: string, fn: (g: Gathering, what: "met" | "missed" | "over") => void): void { this.fns.set(kind, fn); }
  get(key: string): Gathering | undefined { return this.saved.list.find(g => g.key === key); }
  get all(): readonly Gathering[] { return this.saved.list; }
  /** is it on now? */
  isOn(g: Gathering): boolean { const { now } = this.s.clock; return now >= g.from && now < g.to; }

  add(g: Omit<Gathering, "met">): void {
    if (this.get(g.key)) return;
    this.saved.list.push({ ...g, met: false });
    this.changed();
  }
  drop(key: string): void {
    const i = this.saved.list.findIndex(g => g.key === key);
    if (i < 0) return;
    this.saved.list.splice(i, 1);
    if (this.on.delete(key)) this.s.world.gather(key, null);
    this.changed();
  }

  override tick(): void {
    if (!this.saved.list.length) return;
    const you = this.s.world.you(), { now } = this.s.clock;
    for (const g of [...this.saved.list]) {
      const d = Math.hypot(g.x - you.x, g.z - you.z), tell = this.fns.get(g.key.split(":")[0]!);
      if (now >= g.to) { this.drop(g.key); tell?.(g, g.met ? "over" : "missed"); continue; }
      // (they're there a little before, and seen only from near)
      const seen = now >= g.from - 20 && d < SEEN;
      if (seen !== this.on.has(g.key)) {
        if (seen) { this.on.add(g.key); this.s.world.gather(g.key, g, { people: g.people, kind: g.kind }); } else { this.on.delete(g.key); this.s.world.gather(g.key, null); }
      }
      if (!g.met && now >= g.from && d < THERE) { g.met = true; this.changed(); tell?.(g, "met"); }
    }
  }
}
