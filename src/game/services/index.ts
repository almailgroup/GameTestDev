import type { Bank } from "../../engine/phone/bank";
import type { PlaceName } from "../../world/real/places";
import type { Site } from "../../world/real/sites";
import { Calls } from "./calls";
import { Camera } from "./camera";
import { Camp } from "./camp";
import { Cars } from "./cars";
import { ServiceClock } from "./clock";
import { Delivery } from "./delivery";
import type { DriveGraph } from "./driveGraph";
import { Energy } from "./energy";
import { Events } from "./events";
import { Fines } from "./fines";
import { Gatherings } from "./gatherings";
import { Gov } from "./gov";
import { Jobs } from "./jobs";
import { Maps } from "./maps";
import { Messages } from "./messages";
import { Money } from "./money";
import { Music } from "./music";
import { Notices } from "./notices";
import { Photos } from "./photos";
import { Places } from "./places";
import { Roads } from "./roads";
import { num, obj, ServiceSave } from "./save";
import type { Service, Shared } from "./service";
import { type PhoneSet, Settings } from "./settings";
import { Stuff } from "./stuff";
import { Taxi } from "./taxi";
import { Weather } from "./weather";
import { Winch } from "./winch";
import type { ServicesWorld } from "./world";

/**
 * The phone's services: what every app shows and does, with no screens in it. A screen reads a
 * service's state, draws again when its `version` has grown, and calls its actions, which return
 * null or say (in both languages) why not. Everything they do in the world is through one port
 * (`world.ts`); one clock, one save, one wallet and one place for notices are shared by all.
 */
export interface ServicesOptions {
  world: ServicesWorld;
  store: Pick<Storage, "getItem" | "setItem"> | null;
  bank: Bank;
  /** the map's names, in both languages, and the game's sites (`x`, `z`: where to stand to see them) */
  names: readonly PlaceName[];
  sites: readonly Pick<Site, "id" | "name" | "kind" | "listed" | "x" | "z">[];
  /** the streets as a net, fetched when a way is first wanted */
  streets: () => Promise<DriveGraph | null>;
  random?: () => number;
  /** how the phone's set */
  phone?: PhoneSet;
}
export type Services = ReturnType<typeof createServices>;

/** each service is seen to this often, real s; they take turns, so no frame has them all */
const EVERY = 0.25;
/** the longest that's made up for after a stall, s */
const MOST = 1;

export function createServices(o: ServicesOptions) {
  const save = new ServiceSave(o.store);
  const kept = save.part({ name: "clock", fresh: () => ({ now: -1 }), mend: raw => ({ now: num(obj(raw).now, -1) }) });
  const clock = new ServiceClock(kept.now >= 0 ? kept.now : o.world.hour() * 60);
  const notices = new Notices(save, () => clock.now), money = new Money(o.bank, save, notices);
  const s: Shared = { world: o.world, clock, save, notices, money, roads: new Roads(o.streets), places: new Places(o.names, o.sites), random: o.random ?? Math.random };

  const energy = new Energy(s), stuff = new Stuff(s), settings = new Settings(o.phone), camera = new Camera(s), gatherings = new Gatherings(s);
  const maps = new Maps(s), weather = new Weather(s), taxi = new Taxi(s), winch = new Winch(s), cars = new Cars(s), fines = new Fines(s, cars), gov = new Gov(s, cars, fines);
  const food = new Delivery(s, "food", energy, stuff), coffee = new Delivery(s, "coffee", energy, stuff), grocery = new Delivery(s, "grocery", energy, stuff);
  const messages = new Messages(s, gatherings, energy, stuff);
  const calls = new Calls(s, { taxi, winch, energy, write: id => messages.begin(id), goHome: () => { const p = maps.saved()[0]?.place ?? s.places.get("towers"); return p && { x: p.x, z: p.z, name: p.name }; } });
  const photos = new Photos(s, camera, gatherings), events = new Events(s, gatherings), jobs = new Jobs(s, stuff), camp = new Camp(s, stuff, energy);
  const music = new Music(s, () => calls.state === "talking");
  money.onSent = (id, fils) => messages.thank(id, fils);
  notices.on(n => { if (n.loud && settings.state.sounds) o.world.sound(n.app === "messages" ? "message" : n.app === "jobs" ? "paid" : "notice"); });

  const all: Service[] = [taxi, food, coffee, grocery, winch, cars, calls, jobs, fines, maps, weather, gatherings, messages, camp, energy, photos, events, music];
  /** when each is due, and how long since it was seen to */
  const since = all.map((_, i) => i / all.length * -EVERY);
  let turn = 0, clockWait = 0, written = clock.now;

  return {
    ...s, energy, stuff, settings, camera, gatherings, maps, weather, taxi, winch, cars, fines, gov, food, coffee, grocery, messages, calls, photos, events, jobs, camp, music,

    /** Once a frame, `dt` real seconds of the game's (0 while it's paused): at most two of them are seen to in any one. */
    tick(dt: number): void {
      if (dt <= 0) return;
      dt = Math.min(dt, MOST);
      for (let i = 0; i < all.length; i++) since[i]! += dt;
      if ((clockWait += dt) >= EVERY / 2) { clock.tick(clockWait, o.world.hour(), o.world.clockRuns()); clockWait = 0; kept.now = clock.now; if (clock.now - written > 30) { written = clock.now; save.touch(); } }
      // (a slow frame: as many as have fallen due, in turn, so that none waits longer at 20 frames a second than at 120)
      for (let n = 0, most = Math.max(2, Math.ceil(all.length * dt / EVERY)); n < most && since[turn]! >= EVERY; n++) {
        const k = turn; turn = (turn + 1) % all.length;
        const t = since[k]!; since[k] = 0;
        all[k]!.tick(t);
      }
      save.tick(dt);
    },
    /** The page is going: written now. */
    leave(): void { kept.now = clock.now; save.touch(); save.write(); },
    /** what each has to show has changed since a screen last looked, in one number */
    get version(): number { let v = notices.version + money.version; for (const x of all) v += x.version; return v; },
  };
}
