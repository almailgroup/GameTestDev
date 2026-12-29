import { num, obj } from "./save";
import { Service, type Shared } from "./service";
import { T, type Text } from "./text";

/** What the player has with them: groceries, camp gear, a parcel to deliver, a find to swap. Counts, no more: nothing weighs anything, nothing goes off. */
export const STUFF = {
  // from the co-op, for a camp or a gathering
  water: T("Water", "ماي"), dates: T("Dates", "تمر"), coffee: T("Coffee and cardamom", "قهوة وهيل"), rice: T("Rice", "عيش"), ice: T("Ice", "ثلج"), charcoal: T("Charcoal", "فحم"), firewood: T("Firewood", "حطب"),
  fuel: T("Fuel", "وقود"), tea: T("Tea and a pot", "جاي وقوري"), marshmallows: T("Marshmallows", "مارشميلو"),
  // the camp's own gear
  tent: T("Tent", "خيمة"), fire: T("Fire pit", "موقد"), generator: T("Generator", "مولد"), lights: T("String of lights", "سلك إضاءة"), chairs: T("Chairs", "كراسي"), rug: T("Rug & cushions", "سجادة ومساند"), tank: T("Water tank", "تانكي ماي"),
  // for the sea (game/fishing)
  rod: T("Fishing rod", "سنارة"),
  // finds, to swap
  pearl: T("A natural pearl", "دانة طبيعية"), radio: T("An old radio", "راديو قديم"), stamps: T("Stamps from the 60s", "طوابع من الستينات"), dallah: T("A brass dallah", "دلة نحاس"), chest: T("A little mandoos chest", "مندوس صغير"), shell: T("A rare shell", "محارة نادرة"), kite: T("A hand-made kite", "طيارة ورق شغل يد"),
} as const satisfies Record<string, Text>;
export type StuffId = keyof typeof STUFF;

export class Stuff extends Service {
  private readonly state: { n: Partial<Record<StuffId, number>> };

  constructor(s: Shared) {
    super(s);
    this.state = s.save.part({
      name: "stuff", fresh: () => ({ n: {} }),
      mend: raw => { const n: Partial<Record<StuffId, number>> = {}, o = obj(obj(raw).n); for (const k of Object.keys(STUFF) as StuffId[]) { const c = Math.floor(num(o[k], 0, 0, 9999)); if (c) n[k] = c; } return { n }; },
    });
  }

  has(id: StuffId): number { return this.state.n[id] ?? 0; }
  list(): { id: StuffId; name: Text; n: number }[] { return (Object.keys(STUFF) as StuffId[]).filter(k => this.has(k) > 0).map(id => ({ id, name: STUFF[id], n: this.has(id) })); }
  add(id: StuffId, n = 1): void { this.state.n[id] = this.has(id) + n; this.changed(); }
  /** Take so many away; false (and none gone) if there aren't that many. */
  take(id: StuffId, n = 1): boolean {
    const h = this.has(id);
    if (h < n) return false;
    if (h === n) delete this.state.n[id]; else this.state.n[id] = h - n;
    this.changed();
    return true;
  }
}
