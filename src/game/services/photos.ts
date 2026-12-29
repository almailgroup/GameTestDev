import type { Camera } from "./camera";
import type { Gatherings } from "./gatherings";
import { PEOPLE, person } from "./people";
import { list, num, obj, str } from "./save";
import { luckOf, pickOf, Service, type Shared } from "./service";
import { T, type Text } from "./text";
import { DAY } from "./clock";
import { dayOf } from "../../world/life/prayer";
import { SKY_NAMES, type Sky } from "./weather";
import type { Place } from "./places";
import type { Spot } from "./world";

/**
 * Pictures shared: yours, from the phone's camera, and other people's. What a picture gets depends
 * on where it was taken, when and under what sky: the Towers at sunset do well, the same wall five
 * times doesn't. The likes come in over a few hours, and people you know say something.
 */
export interface Comment { who: string; name: Text; text: Text }
export interface Post {
  id: string; mine: boolean; name: Text; at: number;
  place: Text; spot: Spot;
  /** what it's of, for a screen that has no picture to show: the place, the hour, the sky */
  scene: { place: string | null; hour: number; sky: Sky };
  /** a small picture (yours; the last few keep theirs) */
  thumb: string | null;
  caption: Text; likes: number; liked: boolean; comments: Comment[];
}
interface Mine { id: string; at: number; x: number; z: number; place: string; en: string; ar: string; hour: number; sky: Sky; goal: number; thumb: string }

const KEEP = 24, THUMBS = 6, THUMB_MOST = 24_000;
/** game minutes for two thirds of the likes to come */
const PACE = 150;

/** (by the sun of the day it was taken: `at`, game minutes) */
const golden = (h: number, at: number) => { const sun = dayOf(Math.floor(at / DAY)); return Math.abs(h - sun.rise) < 0.9 || Math.abs(h - sun.set) < 0.9; };
const night = (h: number, at: number) => { const sun = dayOf(Math.floor(at / DAY)); return h < sun.rise - 0.7 || h > sun.set + 0.7; };

/** where people take pictures, and what they write under them */
const SPOTS: [id: string, en: string, ar: string][] = [
  ["towers", "Never gets old", "ما نمل منها"], ["souq", "Tea first, shopping later", "الجاي أول، والتسوق بعدين"], ["mutla", "Silence, finally", "هدوء، أخيراً"], ["green", "Evening walk", "مشية العصر"], ["shaheed", "Shade and coffee", "ظل وقهوة"],
  ["fishmarket", "Five in the morning, and worth it", "الساعة خمس الفجر، وتستاهل"], ["jacc", "What a building", "شنو هالمبنى"], ["fountain", "The children won't leave", "العيال ما يبون يمشون"], ["kout", "Sea breeze", "هوا البحر"], ["failaka-village", "An island day", "يوم بالجزيرة"],
  ["redfort", "Older than all of us", "أكبر منا كلنا"], ["reserve", "Flamingos! Real ones", "فلامنجو! حقيقي"], ["hamra", "I felt very small", "حسيت روحي صغير"], ["science", "Sharks before lunch", "قروش قبل الغدا"], ["camp1", "The kettle's on", "الغوري على النار"],
];

export class Photos extends Service {
  private readonly saved: { next: number; posts: Mine[]; liked: string[]; told: string[] };
  /** the last one taken, not shared yet */
  private last: Omit<Mine, "id" | "goal"> | null = null;
  private look = 0;

  constructor(s: Shared, private readonly camera: Camera, private readonly gatherings: Gatherings) {
    super(s);
    const strs = (x: unknown) => (Array.isArray(x) ? x.filter((y): y is string => typeof y === "string").slice(-200) : []);
    this.saved = s.save.part({
      name: "photos", fresh: () => ({ next: 1, posts: [], liked: [], told: [] }),
      mend: raw => {
        const o = obj(raw);
        return { next: num(o.next, 1, 1), liked: strs(o.liked), told: strs(o.told), posts: list(o.posts, p => (typeof p.id === "string" ? { id: p.id, at: num(p.at, 0), x: num(p.x, 0), z: num(p.z, 0), place: str(p.place, ""), en: str(p.en, ""), ar: str(p.ar, ""), hour: num(p.hour, 12, 0, 24), sky: str(p.sky, "clear") as Sky, goal: num(p.goal, 10, 0), thumb: str(p.thumb, "").startsWith("data:image/") ? str(p.thumb, "") : "" } : null)).slice(0, KEEP) };
      },
    });
  }

  /** The camera's taken a picture (`thumb`: a small one, as a data address; a big one isn't kept). */
  took(thumb = "", from: Spot & { yaw: number } = this.s.world.you()): Place | null {
    const { clock, places, world } = this.s, of = this.camera.inView(from, from.yaw), name = of?.name ?? places.nameOf(from), w = world.weather();
    this.last = { at: clock.now, x: Math.round(from.x), z: Math.round(from.z), place: of?.id ?? "", en: name.en, ar: name.ar, hour: clock.hour, sky: (w in SKY_NAMES ? w : "clear") as Sky, thumb: thumb.length <= THUMB_MOST && thumb.startsWith("data:image/") ? thumb : "" };
    this.version++;
    return of;
  }
  /** The last one's small copy, once it's made. */
  picture(): (thumb: string) => void { const p = this.last; return thumb => { if (p && this.last === p && thumb.length <= THUMB_MOST && thumb.startsWith("data:image/")) { p.thumb = thumb; this.version++; } }; }
  get ready(): { place: Text; thumb: string } | null { return this.last && { place: T(this.last.en, this.last.ar), thumb: this.last.thumb }; }

  /** How well a picture will do. */
  private worth(p: Omit<Mine, "id" | "goal">): number {
    const kind = p.place ? this.s.places.get(p.place)?.kind : null;
    let n = 18 + 30 * luckOf("likes", p.at, p.x) + (kind ? 45 : 0) + (golden(p.hour, p.at) ? 60 : night(p.hour, p.at) && kind ? 25 : 0) + (p.sky === "toz" || p.sky === "storm" ? 55 : p.sky === "mist" ? 40 : 0);
    if (p.place && this.trending().some(t => t.id === p.place)) n *= 1.6;
    // (the same again, the same day)
    const again = this.saved.posts.filter(q => p.at - q.at < DAY && Math.hypot(q.x - p.x, q.z - p.z) < 150).length;
    return Math.round(n / (1 + again));
  }

  /** Share the last picture taken. */
  post(): Text | null {
    if (!this.last) return T("Take a picture first", "صوّر أول");
    const p: Mine = { ...this.last, at: this.s.clock.now, id: `me${this.saved.next++}`, goal: this.worth(this.last) };
    this.saved.posts.unshift(p);
    for (const old of this.saved.posts.slice(THUMBS)) old.thumb = "";
    this.saved.posts.length = Math.min(this.saved.posts.length, KEEP);
    this.last = null;
    this.changed();
    return null;
  }
  remove(id: string): void { const i = this.saved.posts.findIndex(p => p.id === id); if (i >= 0) { this.saved.posts.splice(i, 1); this.changed(); } }
  like(id: string): void { const i = this.saved.liked.indexOf(id); if (i >= 0) this.saved.liked.splice(i, 1); else this.saved.liked.push(id); this.changed(); }

  private grown(goal: number, at: number): number { return Math.round(goal * (1 - Math.exp(-Math.max(0, this.s.clock.now - at) / PACE))); }

  /** What people you know say about it, by what it's of; each a while after the last. */
  private says(id: string, p: { at: number; hour: number; sky: Sky; place: string; thumb?: string }, but = ""): Comment[] {
    const kind = p.place ? this.s.places.get(p.place)?.kind : undefined, of = p.place, out: Comment[] = [];
    const say = (who: string, en: string, ar: string) => { if (who !== but && !out.some(c => c.who === who)) out.push({ who, name: person(who)!.name, text: T(en, ar) }); };
    if (p.sky === "toz") { say("grandmother-mubarakiya", "Come inside before you eat the dust!", "ادخل داخل قبل لا تاكل الطوز!"); say("photographer", "The light in a toz is unreal", "إضاءة الطوز خيال"); }
    if (p.sky === "storm" || p.sky === "winter") say("walker", "Rain! The smell of it...", "مطر! يا حلو ريحته");
    if (golden(p.hour, p.at)) say("photographer", "That light. You waited for it", "هالإضاءة. انت ناطر لها");
    if (of === "fishmarket" || of === "sharq" || kind === "coast" || kind === "island") say("dhow-captain", "The sea looks well today", "البحر اليوم زين");
    if (of === "souq") say("grandmother-mubarakiya", "You were at the souq and didn't come to see me?", "كنت بالسوق وما مريت علي؟");
    if (kind === "desert" || !kind) say("kout-family-man", "Is there space for one more tent?", "في مكان لخيمة زيادة؟");
    if (kind === "tower") say("young-professional", "I can see my office from here. Sadly", "أشوف مكتبي من هني. للأسف");
    if (kind === "heritage") say("elder", "My father knew this place", "الوالد يعرف هالمكان");
    if (night(p.hour, p.at)) say("nurse", "Go to sleep!", "روح نام!");
    say(pickOf(PEOPLE, "c1", id).id, "Lovely", "حلوة وايد"); say(pickOf(PEOPLE, "c2", id).id, "Where's this?", "وين هالمكان؟");
    return out.slice(0, 4).filter((_, i) => this.s.clock.now > p.at + 25 + i * 55);
  }

  /** Where everybody's taking pictures today. */
  trending(n = 3): Place[] {
    const { day } = this.s.clock, l = SPOTS.flatMap(([id]) => this.s.places.get(id) ?? []);
    return [...l].sort((a, b) => luckOf("trend", day, a.id) - luckOf("trend", day, b.id)).slice(0, n);
  }

  /** Other people's, a few a day (the day before's too): the same whenever it's opened. */
  private others(): Post[] {
    const { clock, places } = this.s, out: Post[] = [];
    for (let day = clock.day; day >= Math.max(0, clock.day - 1); day--) for (let i = 0; i < 5; i++) {
      const id = `p${day}:${i}`, hour = [7, 11, 16, dayOf(day).set, 21][i]! + luckOf("h", id) * 0.8, at = day * DAY + hour * 60;
      if (at > clock.now) continue;
      const [pid, en, ar] = pickOf(SPOTS, "spot", id), p = places.get(pid);
      if (!p) continue;
      const who = pickOf(PEOPLE, "who", id), sky: Sky = "clear", liked = this.saved.liked.includes(id);
      out.push({ id, mine: false, name: who.name, at, place: p.name, spot: { x: p.x, z: p.z }, scene: { place: pid, hour, sky }, thumb: null, caption: T(en, ar), likes: this.grown(30 + Math.round(luckOf("n", id) * 260), at) + (liked ? 1 : 0), liked, comments: this.says(id, { at, hour, sky, place: pid }, who.id).slice(0, 2) });
    }
    return out;
  }

  private mine(p: Mine): Post {
    return { id: p.id, mine: true, name: T("You", "أنت"), at: p.at, place: T(p.en, p.ar), spot: { x: p.x, z: p.z }, scene: { place: p.place || null, hour: p.hour, sky: p.sky }, thumb: p.thumb || null, caption: T(p.en, p.ar), likes: this.grown(p.goal, p.at), liked: false, comments: this.says(p.id, p) };
  }
  /** Everybody's, the newest first. */
  feed(n = 20): Post[] { return [...this.saved.posts.map(p => this.mine(p)), ...this.others()].sort((a, b) => b.at - a.at).slice(0, n); }

  /** What's going on right now, by place: a tap takes you there. */
  stories(): { name: Text; place: Text; spot: Spot; now: boolean }[] {
    const { places, clock } = this.s;
    return [
      ...this.gatherings.all.filter(g => this.gatherings.isOn(g)).map(g => ({ name: T("Live now", "مباشر"), place: places.nameOf(g, 250), spot: { x: g.x, z: g.z }, now: true })),
      ...this.trending(4).map((p, i) => ({ name: pickOf(PEOPLE, "story", clock.day, i).name, place: p.name, spot: { x: p.x, z: p.z }, now: false })),
    ].slice(0, 6);
  }

  override tick(dt: number): void {
    if ((this.look -= dt) > 0 || !this.saved.posts.length) return;
    this.look = 6;
    // told of the first words under each, and when it's done well: twice at most
    for (const p of this.saved.posts) {
      if (this.s.clock.now - p.at > 2 * DAY) break;
      const tell = (key: string, title: Text, text: Text) => { if (this.saved.told.includes(key)) return; this.saved.told.push(key); this.s.notices.post({ app: "photos", title, text, about: p.id, loud: false }); this.changed(); };
      const [c] = this.says(p.id, p);
      if (c) tell(`${p.id}c`, c.name, c.text);
      if (this.grown(p.goal, p.at) >= 100) tell(`${p.id}l`, T("A hundred people like your picture", "مية واحد عجبتهم صورتك"), T(p.en, p.ar));
    }
    if (this.saved.told.length > 200) this.saved.told.splice(0, 100);
  }
}
