import { busy } from "./roads";
import { list, num, obj, str } from "./save";
import { Service, type Shared } from "./service";
import { distanceText, join, minutesText, T, type Text } from "./text";
import type { Place } from "./places";
import type { Spot } from "./world";

/**
 * The maps app: somewhere to go, how far and how long, the places you've kept and been to, how the
 * roads are, and a word before a speed camera. The line to follow is the game's own (its map and mini
 * map draw it): this only sets where it goes.
 */
export interface PlaceRow { place: Place; metres: number }
export interface RoadsNow { name: Text; busy: number; text: Text }

/** this near a landmark or the middle of an area, you've been there, m */
const BEEN = { landmark: 220, area: 500 };
/** a camera's told of once, and not again for this long, real s */
const AGAIN = 90;
const SAVED_MOST = 12;

const ROADS: [Text, "artery" | "gulf" | "strip" | "street"][] = [
  [T("Ring Roads and motorways", "الدائري والطرق السريعة"), "artery"], [T("Gulf Road", "شارع الخليج"), "gulf"], [T("Shops and cafés", "شوارع المطاعم والكافيهات"), "strip"], [T("Inside the areas", "داخل المناطق"), "street"],
];

export class Maps extends Service {
  private readonly state: { been: string[]; saved: { id: string; en: string; ar: string; x: number; z: number }[]; next: number; warn: boolean };
  private look = 0;
  private told = "";
  private toldAgo = Infinity;

  constructor(s: Shared) {
    super(s);
    this.state = s.save.part({
      name: "maps", fresh: () => ({ been: [], saved: [], next: 1, warn: true }),
      mend: raw => {
        const o = obj(raw);
        return {
          been: Array.isArray(o.been) ? o.been.filter((x): x is string => typeof x === "string") : [], next: num(o.next, 1, 1), warn: o.warn !== false,
          saved: list(o.saved, p => (Number.isFinite(p.x) && Number.isFinite(p.z) ? { id: str(p.id, ""), en: str(p.en, "Saved"), ar: str(p.ar, "محفوظ"), x: num(p.x, 0), z: num(p.z, 0) } : null)).slice(0, SAVED_MOST),
        };
      },
    });
    for (const p of this.state.saved) s.places.add({ id: p.id, name: T(p.en, p.ar), kind: "saved", x: p.x, z: p.z });
  }

  private rows(from: readonly Place[], n: number): PlaceRow[] {
    const you = this.s.world.you();
    return this.s.places.nearest(from, you, n).map(place => ({ place, metres: Math.hypot(place.x - you.x, place.z - you.z) }));
  }

  /** What the first screen lists, nearest first. */
  saved(): PlaceRow[] { return this.rows(this.state.saved.flatMap(p => this.s.places.get(p.id) ?? []), SAVED_MOST); }
  landmarks(n = 20): PlaceRow[] { return this.rows(this.s.places.landmarks, n); }
  areas(n = 20): PlaceRow[] { return this.rows(this.s.places.areas, n); }
  /** where you've been (a taxi can take you straight there) */
  been(n = 20): PlaceRow[] { return this.rows(this.state.been.flatMap(id => this.s.places.get(id) ?? []), n); }
  hasBeen(id: string): boolean { return this.state.been.includes(id); }

  /** How far and how long to a place by road, now. */
  route(to: Spot): { metres: number; minutes: number; text: Text } {
    const { clock, roads, world } = this.s, f = roads.far(world.you(), to, clock.hour);
    return { metres: f.metres, minutes: f.secs / 60, text: join(distanceText(f.metres), " · ", minutesText(f.secs / 60)) };
  }

  get going(): (Spot & { name: string }) | null { return this.s.world.marked(); }
  go(p: Spot & { name: Text }): void { this.s.world.mark(p); this.version++; }
  stop(): void { this.s.world.mark(null); this.version++; }

  /** Keep where you are now (or somewhere else) among your places. */
  keep(at: Spot = this.s.world.you()): Place {
    const { places } = this.s, near = places.nameOf(at), n = this.state.next++;
    const p = { id: `saved:${n}`, en: `${near.en} (${n})`, ar: `${near.ar} (${n})`, x: Math.round(at.x), z: Math.round(at.z) };
    this.state.saved.unshift(p);
    for (const old of this.state.saved.splice(SAVED_MOST)) places.drop(old.id);
    const place: Place = { id: p.id, name: T(p.en, p.ar), kind: "saved", x: p.x, z: p.z };
    places.add(place);
    this.changed();
    return place;
  }
  forget(id: string): void {
    const i = this.state.saved.findIndex(p => p.id === id);
    if (i < 0) return;
    this.state.saved.splice(i, 1);
    this.s.places.drop(id);
    this.changed();
  }

  /** How the roads are at this hour, by kind. */
  roadsNow(hour = this.s.clock.hour): RoadsNow[] {
    return ROADS.map(([name, cls]) => { const b = busy(cls, hour); return { name, busy: b, text: b > 0.6 ? T("Very busy", "زحمة وايد") : b > 0.3 ? T("Busy", "زحمة") : T("Clear", "سالك") }; });
  }

  get warnings(): boolean { return this.state.warn; }
  set warnings(on: boolean) { this.state.warn = on; this.changed(); }

  override tick(dt: number): void {
    const you = this.s.world.you();
    this.toldAgo += dt;
    if (you.driving && this.state.warn && you.speed > 8) {
      const c = this.s.world.cameraAhead();
      if (c && c.metres < 200 + you.speed * 8 && (c.key !== this.told || this.toldAgo > AGAIN)) {
        this.told = c.key; this.toldAgo = 0;
        this.s.notices.post({ app: "maps", title: T("Speed camera ahead", "كاميرا سرعة جدامك"), text: T(`The limit is ${c.limit} km/h`, `السرعة ${c.limit} كم/س`) });
      }
    }
    if ((this.look -= dt) > 0) return;
    this.look = 2;
    for (const p of this.s.places.nearest(this.s.places.landmarks, you, 1).concat(this.s.places.nearest(this.s.places.areas, you, 1))) {
      if (Math.hypot(p.x - you.x, p.z - you.z) > (p.kind === "area" ? BEEN.area : BEEN.landmark) || this.state.been.includes(p.id)) continue;
      this.state.been.push(p.id);
      this.changed();
    }
  }
}
