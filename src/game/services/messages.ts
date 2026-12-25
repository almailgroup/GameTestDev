import type { Energy } from "./energy";
import type { Gathering, Gatherings } from "./gatherings";
import { awake, GROUPS, person } from "./people";
import { list, num, obj, str } from "./save";
import { luckOf, Service, type Shared } from "./service";
import { STORIES, type Invite, type Reply, type Story } from "./stories";
import type { Stuff } from "./stuff";
import { clockText, join, kd, T, type Text } from "./text";
import { DAY } from "./clock";
import type { Place } from "./places";

/**
 * Chats: people you know write now and then, you pick an answer, and things come of it: a place on
 * the map, a gathering that's really there at its hour, money, something to keep. Not answering is an
 * answer too; nobody's cross.
 */
export interface Line { who: string; /** "": you */ text: Text; at: number; /** a place that came with it */ pin?: string }
export interface Chat { id: string; name: Text; group: boolean; lines: Line[]; unread: number; /** what you can say now (none: nothing's asked) */ replies: Text[]; typing: boolean }
interface Saved { id: string; lines: Line[]; unread: number; story: string; /** which of the replies' replies we're at */ path: number[] }

/** where something's arranged (`told`: they've been reminded of it) */
interface Pin { en: string; ar: string; x: number; z: number; told?: boolean }

const KEEP = 30, OPEN_MOST = 3;

export class Messages extends Service {
  private readonly saved: { chats: Saved[]; done: Record<string, number>; next: number; debts: { who: string; fils: number; at: number }[]; pins: Record<string, Pin>; /** said in a moment, one after another */ coming: { chat: string; line: Line; t: number }[] };
  private look = 3;

  constructor(s: Shared, private readonly gatherings: Gatherings, private readonly energy: Energy, private readonly stuff: Stuff) {
    super(s);
    const text = (x: unknown): Text => { const o = obj(x); return T(str(o.en, ""), str(o.ar, "")); };
    this.saved = s.save.part({
      name: "messages", fresh: () => ({ chats: [], done: {}, next: 0, debts: [], pins: {}, coming: [] }),
      mend: raw => {
        const o = obj(raw), done: Record<string, number> = {}, pins: Record<string, Pin> = {};
        const line = (l: Record<string, unknown>): Line => ({ who: str(l.who, ""), text: text(l.text), at: num(l.at, 0), ...(typeof l.pin === "string" ? { pin: l.pin } : {}) });
        for (const [k, v] of Object.entries(obj(o.done))) if (typeof v === "number") done[k] = v;
        for (const [k, v] of Object.entries(obj(o.pins))) { const p = obj(v); pins[k] = { en: str(p.en, ""), ar: str(p.ar, ""), x: num(p.x, 0), z: num(p.z, 0), told: p.told === true }; }
        return {
          done, pins, coming: list(o.coming, c => (person(str(c.chat, "")) || GROUPS[str(c.chat, "")] ? { chat: str(c.chat, ""), line: line(obj(c.line)), t: num(c.t, 0, 0, 10) } : null)), next: num(o.next, 0), debts: list(o.debts, d => ({ who: str(d.who, ""), fils: num(d.fils, 0, 0), at: num(d.at, 0) })).filter(d => person(d.who)),
          chats: list(o.chats, c => (person(str(c.id, "")) || GROUPS[str(c.id, "")] ? {
            id: str(c.id, ""), unread: num(c.unread, 0, 0), story: STORIES.some(x => x.id === c.story) ? str(c.story, "") : "", path: Array.isArray(c.path) ? c.path.filter((n): n is number => Number.isInteger(n)) : [],
            lines: list(c.lines, line).slice(-KEEP),
          } : null)),
        };
      },
    });
    gatherings.hear("invite", (g, what) => this.went(g, what));
  }

  // ---- what there is ----------------------------------------------------------------------------------

  private chat(id: string): Saved {
    let c = this.saved.chats.find(x => x.id === id);
    if (!c) { c = { id, lines: [], unread: 0, story: "", path: [] }; this.saved.chats.push(c); }
    return c;
  }
  static nameOf(id: string): Text { return GROUPS[id]?.name ?? person(id)?.name ?? T("Somebody", "أحد"); }

  private open(c: Saved): readonly Reply[] {
    const st = STORIES.find(x => x.id === c.story);
    if (!st) return [];
    let r: readonly Reply[] = st.replies;
    for (const i of c.path) r = r[i]?.more ?? [];
    return r.filter(x => !x.take || this.stuff.has(x.take.id) >= x.take.n);
  }
  private view(c: Saved): Chat {
    const typing = this.saved.coming.some(x => x.chat === c.id);
    return { id: c.id, name: Messages.nameOf(c.id), group: c.id in GROUPS, lines: c.lines, unread: c.unread, typing, replies: typing ? [] : this.open(c).map(r => r.say) };
  }
  /** Every chat with something in it, the latest first. */
  chats(): Chat[] { return this.saved.chats.filter(c => c.lines.length).sort((a, b) => b.lines.at(-1)!.at - a.lines.at(-1)!.at).map(c => this.view(c)); }
  read(id: string): Chat { const c = this.chat(id); if (c.unread) { c.unread = 0; this.changed(); } return this.view(c); }
  get unread(): number { return this.saved.chats.reduce((n, c) => n + c.unread, 0); }
  /** a pin's place */
  pin(id: string): Place | null { const p = this.saved.pins[id]; return p ? { id, name: T(p.en, p.ar), kind: "saved", x: p.x, z: p.z } : this.s.places.get(id); }
  /** Set it on the map. */
  goTo(id: string): void { const p = this.pin(id); if (p) this.s.world.mark(p); }

  // ---- answering --------------------------------------------------------------------------------------

  /** Answer with the nth of what can be said. */
  reply(id: string, n: number): Text | null {
    const c = this.chat(id), v = this.view(c), r = this.open(c)[n];
    if (v.typing || !r) return T("There's nothing to answer", "ماكو شي ترد عليه");
    const { money, clock } = this.s;
    if (r.lend) { const no = money.send(T(Messages.nameOf(id).en, Messages.nameOf(id).ar), r.lend); if (no) return no; if (!GROUPS[id]) this.saved.debts.push({ who: id, fils: r.lend, at: clock.now + 2 * DAY + 300 }); }
    if (r.take && !this.stuff.take(r.take.id, r.take.n)) return T("You haven't got it", "ما عندك");
    this.line(c, { who: "", text: r.say, at: clock.now });
    const st = STORIES.find(x => x.id === c.story)!, i = this.replyIndex(st, c, r);
    if (r.more) c.path.push(i); else { c.story = ""; c.path = []; }
    let pin = r.pin ? this.place(r.pin, st.id)?.id : undefined;
    if (r.invite) pin = this.invite(st.id, r.invite) ?? pin;
    if (r.gift) money.earn(money.ref("gift"), join(T("From ", "من "), r.then?.[0] ? Messages.nameOf(r.then[0].who) : Messages.nameOf(id)), r.gift);
    if (r.give) this.stuff.add(r.give.id, r.give.n);
    (r.then ?? []).forEach((s, k) => this.saved.coming.push({ chat: id, t: 1.6 + k * 2.2, line: { who: s.who, text: s.text, at: 0, ...(pin && k === 0 ? { pin } : {}) } }));
    this.changed();
    return null;
  }
  private replyIndex(st: Story, c: Saved, r: Reply): number { let l: readonly Reply[] = st.replies; for (const i of c.path) l = l[i]?.more ?? []; return l.indexOf(r); }

  private place(from: readonly string[], salt: string): Place | null {
    const { places, world } = this.s, you = world.you();
    for (const id of from) {
      if (id === "near:desert") {
        // (one of the camps in reach, not the same each time)
        const l = places.nearest(places.landmarks.filter(p => p.kind === "desert" && p.id.startsWith("camp")), you, 3);
        if (l.length) return l[Math.floor(luckOf(salt, this.s.clock.day) * l.length)]!;
      } else { const p = places.get(id); if (p) return p; }
    }
    return places.nearest(places.landmarks, you, 1)[0] ?? null;
  }

  /** A gathering's arranged: where and when. Returns its pin. */
  private invite(story: string, v: Invite): string | null {
    const p = this.place(v.at, story), { clock } = this.s;
    if (!p) return null;
    // (today's if there's an hour to get there, else the next day's)
    const at = Math.max(clock.next(v.hour, 60), (clock.day + v.inDays) * DAY + v.hour * 60), key = `invite:${story}:${clock.day}`;
    this.gatherings.add({ key, kind: v.kind, x: p.x, z: p.z, from: at, to: at + v.lasts, people: v.people });
    const when = clockText(v.hour);
    this.saved.pins[key] = { en: `${v.name.en} · ${when.en}`, ar: `${v.name.ar} · ${when.ar}`, x: p.x, z: p.z };
    return key;
  }
  /** (from the story it came from) */
  private host(key: string): { chat: string; who: string; hello: Text; food?: Invite["food"] } | null {
    const st = STORIES.find(x => x.id === key.split(":")[1]), r = st?.replies.find(x => x.invite);
    return st && r ? { chat: st.chat, who: r.then?.[0]?.who ?? st.opens[0]!.who, hello: r.invite!.hello, food: r.invite!.food } : null;
  }
  /** what's arranged and still to come (or on), soonest first */
  plans(): { key: string; name: Text; from: number; on: boolean; at: Place }[] {
    return this.gatherings.all.filter(g => g.key.startsWith("invite:")).map(g => ({ key: g.key, name: this.pin(g.key)!.name, from: g.from, on: this.gatherings.isOn(g), at: this.pin(g.key)! })).sort((a, b) => a.from - b.from);
  }

  private went(g: Gathering, what: "met" | "missed" | "over"): void {
    const h = this.host(g.key), { notices, clock } = this.s;
    if (!h) return;
    const name = Messages.nameOf(h.who);
    if (what === "met") {
      notices.post({ app: "messages", title: name, text: h.hello, about: h.chat });
      if (h.food) this.energy.have(h.food);
      return;
    }
    delete this.saved.pins[g.key];
    const c = this.chat(h.chat);
    this.hear(c, { who: h.who, text: what === "over" ? T("Good to see you today", "استانسنا بشوفتك اليوم") : T("We missed you. Next time!", "فقدناك. المرة الجاية!"), at: clock.now }, what === "over");
  }

  // ---- what they write -----------------------------------------------------------------------------------

  private line(c: Saved, l: Line): void { c.lines.push(l); if (c.lines.length > KEEP) c.lines.splice(0, c.lines.length - KEEP); this.changed(); }
  private hear(c: Saved, l: Line, quiet = false): void {
    this.line(c, l);
    c.unread++;
    this.s.notices.post({ app: "messages", title: c.id in GROUPS ? join(Messages.nameOf(l.who), " · ", Messages.nameOf(c.id)) : Messages.nameOf(l.who), text: l.text, about: c.id, loud: !quiet });
    if (!quiet) this.s.world.sound("message");
  }

  /** Somebody begins a conversation (a screen, or a test, may ask for one by name). */
  begin(id?: string): boolean {
    const { clock } = this.s, h = clock.hour, busy = this.saved.chats.filter(c => c.story).length;
    if (!id && busy >= OPEN_MOST) return false;
    const can = STORIES.filter(st => (id ? st.id === id : h >= st.from && h < st.to && (!st.days || st.days.includes(clock.weekday)) && !((this.saved.done[st.id] ?? -Infinity) > clock.now - 12 * DAY)) && !this.chat(st.chat).story && !this.saved.coming.some(x => x.chat === st.chat));
    if (!can.length) return false;
    // (one never told before a retold one)
    const fresh = can.filter(st => !(st.id in this.saved.done)), from = fresh.length ? fresh : can, st = from[Math.floor(luckOf("story", clock.day, Math.floor(h)) * from.length)]!;
    this.saved.done[st.id] = clock.now;
    const c = this.chat(st.chat);
    c.story = st.id; c.path = [];
    st.opens.forEach((s, k) => this.saved.coming.push({ chat: st.chat, t: 0.2 + k * 2.5, line: { who: s.who, text: s.text, at: 0 } }));
    this.changed();
    return true;
  }

  override tick(dt: number): void {
    const { clock, notices, money } = this.s;
    for (let i = 0; i < this.saved.coming.length; i++) {
      const x = this.saved.coming[i]!;
      if ((x.t -= dt) > 0) continue;
      this.saved.coming.splice(i--, 1);
      this.hear(this.chat(x.chat), { ...x.line, at: clock.now });
    }
    if ((this.look -= dt) > 0) return;
    this.look = 5;
    for (const g of this.gatherings.all) {
      const p = this.saved.pins[g.key];
      if (!p || p.told || clock.now < g.from - 90) continue;
      p.told = true;
      if (clock.now < g.from) notices.post({ app: "messages", title: T("Starting soon", "قرب الموعد"), text: T(p.en, p.ar), about: this.host(g.key)?.chat ?? "" });
      this.changed();
    }
    for (let i = this.saved.debts.length - 1; i >= 0; i--) {
      const d = this.saved.debts[i]!;
      if (clock.now < d.at) continue;
      this.saved.debts.splice(i, 1);
      money.earn(money.ref("debt"), join(T("Paid back by ", "رجّعها لك "), Messages.nameOf(d.who)), d.fils);
      this.hear(this.chat(d.who), { who: d.who, text: T("Sent back what I owe you. Thank you!", "طرّشت لك فلوسك. ما قصرت!"), at: clock.now }, true);
    }
    // (left unanswered a day: they've let it go)
    for (const c of this.saved.chats) if (c.story && clock.now - (this.saved.done[c.story] ?? 0) > DAY) { c.story = ""; c.path = []; this.changed(); }
    // somebody writes every few hours of the day, no more
    if (clock.now < this.saved.next) return;
    const first = this.saved.next === 0, wrote = !first && this.begin();
    this.saved.next = clock.now + (first ? 25 : wrote ? 260 + luckOf("gap", clock.day, Math.floor(clock.hour)) * 260 : 60);
    this.changed();
  }

  /** Is somebody up, at this hour? */
  awake(id: string): boolean { const p = person(id); return !!p && awake(p, this.s.clock.hour); }
  /** Somebody's been sent money from the bank: they say thank you, when they're up. */
  thank(id: string, fils: number): void {
    if (person(id)) this.saved.coming.push({ chat: id, t: 3, line: { who: id, text: join(T("Received ", "وصلت "), kd(fils), T(". Thank you, you didn't have to!", ". مشكور، ما كان لها داعي!")), at: 0 } });
    this.changed();
  }
}
