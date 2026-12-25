import type { Energy } from "./energy";
import { num, obj } from "./save";
import { luckOf, pickOf, Service, type Shared } from "./service";
import { STUFF, type Stuff, type StuffId } from "./stuff";
import { join, kd, T, type Text } from "./text";
import type { Spot } from "./world";

/**
 * Your own camp: gear bought once, set up in one press on open ground out of town, there whenever
 * you come back to it, and packed away again. Firewood feeds the fire, fuel the generator (and the
 * lights with it), and tea needs a pot, water and somebody to drink it.
 */
export interface Gear { id: GearId; name: Text; line: Text; fils: number; owned: number }
export type GearId = "tent" | "fire" | "generator" | "lights" | "chairs" | "rug" | "tank";
const GEAR: Record<GearId, [fils: number, en: string, ar: string]> = {
  tent: [45_000, "Black goat hair, room for eight", "بيت شعر، يكفي ثمانية"], fire: [6_000, "For the fire and the coffee", "للنار والقهوة"], chairs: [10_000, "Four, that fold", "أربعة، تنطوي"], rug: [18_000, "Sadu, with cushions", "سدو مع مساند"],
  lights: [12_000, "Need a generator", "تبيلها مولد"], generator: [85_000, "Lights and a kettle", "إضاءة وغلاية"], tank: [25_000, "For a long weekend", "للويكند الطويل"],
};
/** where each stands about the middle, m, and which way it faces */
const PLACED: Record<GearId, [x: number, z: number, yaw: number][]> = {
  tent: [[0, -7, 0]], fire: [[0, 0, 0]], rug: [[0, -2.9, 0]], chairs: [[-2.3, 0.6, Math.PI / 2], [2.3, 0.6, -Math.PI / 2], [-1.6, 2.2, 2.6], [1.6, 2.2, -2.6]], generator: [[9.5, -9.5, 0.4]], tank: [[-7.5, -8, 0]], lights: [[0, -3, 0]],
};
/** game minutes a bundle burns, a can of fuel runs */
const BURNS = 300, RUNS = 720;
/** room it needs, m */
const ROOM = 11;
const SEEN = 500;

/** what turns up to swap: something of yours for something of theirs, or for money */
const FINDS: readonly [StuffId, number][] = [["pearl", 60_000], ["dallah", 25_000], ["radio", 18_000], ["stamps", 12_000], ["chest", 35_000], ["shell", 8_000], ["kite", 5_000]];
export interface Swap { id: string; want: StuffId; give: StuffId | null; fils: number; text: Text; can: boolean }

export class Camp extends Service {
  private readonly saved: { at: (Spot & { yaw: number }) | null; gear: GearId[]; fire: number; power: number; tea: number; swapped: string[] };
  private readonly shown = new Set<string>();
  private look = 0;

  constructor(s: Shared, private readonly stuff: Stuff, private readonly energy: Energy) {
    super(s);
    const isGear = (x: unknown): x is GearId => typeof x === "string" && x in GEAR;
    this.saved = s.save.part({
      name: "camp", fresh: () => ({ at: null, gear: [], fire: 0, power: 0, tea: 0, swapped: [] }),
      mend: raw => {
        const o = obj(raw), a = obj(o.at);
        return { at: Number.isFinite(a.x) && Number.isFinite(a.z) ? { x: num(a.x, 0), z: num(a.z, 0), yaw: num(a.yaw, 0) } : null, gear: Array.isArray(o.gear) ? [...new Set(o.gear.filter(isGear))] : [], fire: num(o.fire, 0), power: num(o.power, 0), tea: num(o.tea, 0), swapped: Array.isArray(o.swapped) ? o.swapped.filter((x): x is string => typeof x === "string") : [] };
      },
    });
  }

  // ---- the shop -----------------------------------------------------------------------------------------

  gear(): Gear[] { return (Object.keys(GEAR) as GearId[]).map(id => ({ id, name: STUFF[id], line: T(GEAR[id][1], GEAR[id][2]), fils: GEAR[id][0], owned: this.has(id) ? 1 : 0 })); }
  private has(id: GearId): boolean { return this.stuff.has(id) > 0 || this.saved.gear.includes(id); }
  buy(id: GearId): Text | null {
    if (this.has(id)) return T("You've got one", "عندك وحدة");
    const { money } = this.s, no = money.pay(money.ref("gear"), STUFF[id], GEAR[id][0]);
    if (no) return no;
    this.stuff.add(id);
    this.changed();
    return null;
  }

  // ---- the camp -----------------------------------------------------------------------------------------

  get at(): Readonly<Spot> | null { return this.saved.at; }
  get up(): readonly GearId[] { return this.saved.gear; }
  get burning(): boolean { return this.s.clock.now < this.saved.fire; }
  get powered(): boolean { return this.s.clock.now < this.saved.power; }
  private near(r = 40): boolean { const a = this.saved.at, you = this.s.world.you(); return !!a && Math.hypot(a.x - you.x, a.z - you.z) < r; }

  /** All your gear, set up where you're standing. */
  setUp(): Text | null {
    const { world } = this.s, you = world.you(), mine = (Object.keys(GEAR) as GearId[]).filter(g => this.stuff.has(g) > 0);
    if (this.saved.at) return this.near() ? T("Your camp's here", "مخيمك هني") : T("Your camp's still up somewhere else", "مخيمك منصوب بمكان ثاني");
    if (!mine.length) return T("Buy a tent first, or a fire pit", "اشتر خيمة أول، أو موقد");
    if (you.driving || you.indoors || you.afloat || you.down) return T("Step out onto open ground", "انزل على أرض مفتوحة");
    if (!world.desert(you)) return T("Out in the desert, away from streets and houses", "بالبر، بعيد عن الشوارع والبيوت");
    // (in front of you, facing you)
    const at = { x: you.x + Math.sin(you.yaw) * 5, z: you.z + Math.cos(you.yaw) * 5, yaw: you.yaw + Math.PI };
    if (!world.props.canSetUp(at, ROOM)) return T("The ground isn't level enough here", "الأرض مو مستوية هني");
    for (const g of mine) this.stuff.take(g);
    Object.assign(this.saved, { at, gear: mine, fire: 0, power: 0 });
    this.look = 0;
    this.changed();
    // (what's there to burn is lit at once: that's what it's for)
    if (this.stuff.has("firewood")) this.light();
    if (this.stuff.has("fuel")) this.start();
    this.s.notices.post({ app: "jobs", title: T("Camp's up", "انصب المخيم"), text: this.burning ? T("The fire's lit. Sit down", "شبت النار. اقعد وارتاح") : T("Firewood's in the co-op app", "الحطب موجود بتطبيق الجمعية"), loud: false });
    return null;
  }

  /** Down again and packed. */
  packUp(): Text | null {
    if (!this.saved.at) return T("There's no camp up", "ماكو مخيم");
    if (!this.near(80)) return T("Go to your camp first", "روح مخيمك أول");
    this.hide();
    for (const g of this.saved.gear) this.stuff.add(g);
    Object.assign(this.saved, { at: null, gear: [], fire: 0, power: 0 });
    this.changed();
    return null;
  }

  light(): Text | null {
    if (!this.near() || !this.saved.gear.includes("fire")) return T("There's no fire pit here", "ماكو موقد هني");
    if (!this.stuff.take("firewood") && !this.stuff.take("charcoal")) return T("No firewood. The co-op brings it", "ماكو حطب. الجمعية توصله");
    this.saved.fire = Math.max(this.s.clock.now, this.saved.fire) + BURNS;
    this.look = 0; this.changed();
    return null;
  }
  start(): Text | null {
    if (!this.near() || !this.saved.gear.includes("generator")) return T("There's no generator here", "ماكو مولد هني");
    if (!this.stuff.take("fuel")) return T("No fuel. The co-op brings it", "ماكو وقود. الجمعية توصله");
    this.saved.power = Math.max(this.s.clock.now, this.saved.power) + RUNS;
    this.look = 0; this.changed();
    return null;
  }
  /** A pot of tea by the fire: the pot lasts, the water doesn't. */
  tea(): Text | null {
    if (!this.near() || !this.burning) return T("Light the fire first", "شب النار أول");
    if (!this.stuff.has("tea")) return T("No tea. The co-op brings it", "ماكو جاي. الجمعية توصله");
    if (!this.stuff.take("water")) return T("No water. The co-op brings it", "ماكو ماي. الجمعية توصله");
    this.energy.have("snack");
    return null;
  }
  goTo(): void { const a = this.saved.at; if (a) this.s.world.mark({ ...a, name: T("Your camp", "مخيمك") }); }

  private hide(): void { for (const k of this.shown) this.s.world.props.hide(k); this.shown.clear(); }
  private show(): void {
    const a = this.saved.at!, c = Math.cos(a.yaw), s = Math.sin(a.yaw), want = new Set<string>();
    for (const g of this.saved.gear) PLACED[g].forEach(([x, z, yaw], i) => {
      const what = g === "fire" && this.burning ? "fire-lit" : g === "lights" && this.powered ? "lights-on" : g === "generator" && this.powered ? "generator-on" : g, key = `camp:${g}:${i}:${what}`;
      want.add(key);
      if (!this.shown.has(key)) { this.shown.add(key); this.s.world.props.show(key, what, { x: a.x + x * c + z * s, z: a.z - x * s + z * c, yaw: a.yaw + yaw }); }
    });
    for (const k of this.shown) if (!want.has(k)) { this.shown.delete(k); this.s.world.props.hide(k); }
  }

  override tick(dt: number): void {
    if (!this.saved.at || (this.look -= dt) > 0) return;
    this.look = 1;
    if (this.near(SEEN)) this.show(); else if (this.shown.size) this.hide();
  }

  // ---- swaps --------------------------------------------------------------------------------------------

  /** Three offers a day: what they'd like, and what they'd give for it. */
  swaps(): Swap[] {
    const { day } = this.s.clock;
    return [0, 1, 2].map(i => {
      const id = `${day}:${i}`, [want, value] = pickOf(FINDS, "want", id), other = pickOf(FINDS.filter(f => f[0] !== want), "give", id), money = i === 0 || luckOf("money", id) < 0.4;
      // (for a dearer thing, money on top; for a cheaper one, so much back)
      const fils = money ? Math.round(value * (0.85 + luckOf("price", id) * 0.4) / 500) * 500 : Math.max(0, Math.round((value - other[1]) / 1000) * 1000);
      const text = money ? join(T("Wanted: ", "مطلوب: "), STUFF[want], " · ", kd(fils)) : join(T("Your ", "بدل "), STUFF[want], T(" for ", " عطيك "), STUFF[other[0]], fils ? join(T(" and ", " و"), kd(fils)) : T("", ""));
      return { id, want, give: money ? null : other[0], fils, text, can: this.stuff.has(want) > 0 && !this.saved.swapped.includes(id) };
    }).filter(s => !this.saved.swapped.includes(s.id));
  }
  swap(id: string): Text | null {
    const o = this.swaps().find(x => x.id === id);
    if (!o) return T("Somebody else took it", "راح لغيرك");
    if (!this.stuff.take(o.want)) return T("You haven't got one", "ما عندك");
    if (o.give) this.stuff.add(o.give);
    if (o.fils) this.s.money.earn(this.s.money.ref("swap"), join(T("Swapped: ", "مبادلة: "), STUFF[o.want]), o.fils);
    this.saved.swapped = this.saved.swapped.filter(x => x.startsWith(`${this.s.clock.day}:`)).concat(id);
    this.changed();
    return null;
  }
}
