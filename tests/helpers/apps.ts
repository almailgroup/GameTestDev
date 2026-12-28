import { createServices, type Services } from "../../src/game/services/index";
import type { DriveGraph } from "../../src/game/services/driveGraph";
import type { PlaceName } from "../../src/world/real/places";
import { allSites } from "../../src/world/real/sites";
import { FakeWorld, memory } from "../services/fake";
import { APPS } from "../../src/engine/phone/apps/index";
import { open } from "../../src/game/services/live/phone";
import { arrange } from "../../src/engine/phone/os/arrange";
import { Hand } from "./phone";

const name = (en: string, ar: string, x: number, z: number): PlaceName => ({ en, ar, x, z, tier: 1, kind: "suburb", pop: 0 } as PlaceName);
export const AREAS = [name("Salmiya", "السالمية", 900, 300), name("Hawally", "حولي", -4000, 300), name("Sharq", "شرق", -7000, -2000), name("Jahra", "الجهراء", -38000, 0), name("Rai", "الري", -9000, 6000)];

/** The phone in a hand, with every service in a made-up world: unlocked, on its home screen. */
export class Pocket {
  readonly hand = new Hand();
  readonly world = new FakeWorld();
  s!: Services;
  constructor() { this.world.me.x = 0; }
  /** the services are there from now on (before: "one moment") */
  begin(streets: () => Promise<DriveGraph | null> = async () => null): Services {
    const { ui } = this.hand;
    let n = 7;
    this.s = createServices({ world: this.world, store: memory(), bank: ui.bank, names: AREAS, sites: allSites(), streets, random: () => (n = (n * 16807) % 2147483647) / 2147483647 });
    // (as the game does it: live/start.ts)
    this.s.notices.on(m => { if (m.loud && !open(ui, m)) ui.notify(m.app, { title: m.title, text: m.text, on: () => ui.open(m.app, m.about) }); });
    ui.give("map", { land: [], roads: [], names: AREAS });
    ui.give("services", this.s);
    return this.s;
  }
  static async out(streets?: () => Promise<DriveGraph | null>): Promise<Pocket> {
    const p = new Pocket();
    p.begin(streets);
    p.hand.ui.wake(); await p.hand.run(0.5); await p.hand.pad({ press: true }, 1);
    return p;
  }
  /** to an app's icon with the controller, wherever it's filed (on the first page, or in a folder on the next), and into it */
  async launch(id: string): Promise<void> {
    const h = this.hand, { pages, dock } = arrange(APPS.map(a => a.card)), on = pages.findIndex(p => p.some(i => i.app?.id === id || i.apps?.some(a => a.id === id))), folder = pages[on]?.find(i => i.apps?.some(a => a.id === id));
    if (!dock.some(d => d.id === id)) for (let i = 0; i < on; i++) await h.pad({ tab: 1 }, 0.8);
    if (folder) { await h.reach(`folder-${folder.folder}`); await h.run(0.6); }
    await h.reach(`icon-${id}`);
    if (h.ui.front !== id) throw new Error(`${id} isn't open: ${h.ui.front}`);
  }
  /** `secs` of the game's, or till something's so; the phone in the hand all the while */
  async time(secs: number, till?: () => boolean): Promise<number> {
    let t = 0;
    for (; t < secs && !till?.(); t += 0.25) { this.world.step(0.25); this.s.tick(0.25); this.hand.t += 0.05; this.hand.ui.step(0.05); if (t % 5 === 0) await new Promise(r => setTimeout(r, 0)); }
    await this.hand.run(0.6);
    return t;
  }
  get fils(): number { return this.hand.ui.bank.state.balances.current; }
  /** a word of the page in front */
  says(w: string | RegExp): boolean { return this.hand.said().some(s => (typeof w === "string" ? s === w : w.test(s))); }
}
