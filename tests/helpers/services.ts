import { vi } from "vitest";
import { Bank } from "../../src/engine/phone/bank";
import type { PadNews } from "../../src/engine/phone/PhoneUI";
import { createServices } from "../../src/game/services";
import { joinPhone } from "../../src/game/services/live/phone";
import { allSites } from "../../src/world/real/sites";
import { FakeWorld } from "../services/fake";
import { fakePage, Hand } from "./phone";

const names = [["Salmiya", "السالمية", 0, 0], ["Hawally", "حولي", -4000, 300], ["Sharq", "شرق", -8000, -2500], ["Fahaheel", "الفحيحيل", 6000, 28000], ["Jahra", "الجهراء", -38000, 0]].map(([en, ar, x, z]) => ({ en, ar, x, z, tier: 1, kind: "city", pop: 0 }) as never);

/** What a page needs to be there, and nothing kept from before (`beforeEach`). */
export function fresh(from: Record<string, string> = {}): void {
  vi.stubGlobal("document", fakePage()); vi.stubGlobal("Path2D", class {});
  const m = new Map(Object.entries(from));
  vi.stubGlobal("localStorage", { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) });
}

/** The phone in a hand with the services behind it, in a made-up world: as the game joins them (live/start.ts). */
export class Live extends Hand {
  readonly world = new FakeWorld();
  readonly s;
  private counts: () => void;
  /** is it out of the pocket? */
  out = true;
  constructor(o: { services?: boolean; hour?: number } = {}) {
    super();
    this.world.sky = o.hour ?? 14;
    const { ui, world } = this, set = ui.settings;
    this.s = createServices({
      world, store: localStorage, bank: ui.bank as Bank, names, sites: allSites(), streets: async () => null, random: () => 0.5,
      phone: { get lang() { return set.get("tongue"); }, get banners() { return set.get("banners"); }, get sounds() { return set.get("sounds"); } },
    });
    ui.hour = () => world.sky; ui.sky = () => world.weather();
    this.counts = () => {};
    if (o.services !== false) this.counts = this.join();
  }
  /** the game's got them there now */
  join(): () => void { this.ui.give("services", this.s); const f = joinPhone(this.ui, this.s, () => this.world.me.yaw, () => this.out); this.counts = f; return f; }
  /** `secs` of the game's own time */
  async pass(secs: number, each = 0.25): Promise<void> { for (let t = 0; t < secs; t += each) { this.world.step(each); this.s.tick(each); this.counts(); } await this.run(0.3); this.counts(); }
  /** out of the pocket, unlocked, and into an app with the controller */
  async open(app: string): Promise<this> { this.ui.wake(); await this.run(0.4); this.ui.unlock(); await this.run(0.6); await this.icon(app); return this; }
  async icon(app: string): Promise<void> {
    try { await this.reach(`icon-${app}`); } catch { this.ui.open(app); }
    await this.there();
    if (this.ui.front !== app) throw new Error(`${app} isn't in front: ${this.ui.front}`);
  }
  back(wait = 0.7): Promise<void> { return this.pad({ back: true }, wait); }
  tab(d: 1 | -1): Promise<void> { return this.pad({ tab: d } as Partial<PadNews>, 0.6); }
  /** is it said on the page in front? */
  says(w: string): boolean { return this.said().some(s => s.includes(w)); }
}
