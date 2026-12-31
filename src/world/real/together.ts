/**
 * Playing online, what goes on in the world is the same for everybody: the launches (HIMARS, Patriots, what comes back from Iraq), the
 * drill, the hour and the weather. A launch goes to the others as where, how many and a number, and that number has the same missiles
 * go up on every computer; the time it all goes by is the server's, paused or not.
 */
import type { Mate, OnlineSession } from "../../playground/online/session";
import { rng } from "../kit/Kit";
import { LAUNCHERS } from "./military/drill";
import { HOW_MANY, type Himars } from "./military/Himars";
import { EVERY, everyName, type Battery } from "./military/launchPanel";
import type { Retaliation } from "./military/Retaliation";

export interface Sky { hour: number; day: number; weather: string }
export interface TogetherNeeds {
  session: Pick<OnlineSession, "together" | "clock" | "world" | "do" | "set" | "onDo" | "onWorld" | "onJoined">;
  battery: Battery | null; himars: Himars | null; answer: Retaliation | null;
  /** may a rocket come down there? (asked of what the others send, too) */ may: (x: number, z: number) => Promise<boolean>;
  sky: { get(): Sky; put(s: Sky): void }; say: (t: string) => void;
}
/** no more behind than this is made up for, s; how much of it at a time */
const BEHIND = 200, STEP = 0.1, WAITS = 1500;
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export class Together {
  private last = 0; private period = -1; private every_ = 0; private on_ = false; private solo = 0;
  private readonly waiting: { at: number; run: () => void }[] = []; private readonly answered = new Set<number>();
  /** what else is told of: planes, boats, what they let go (shared.ts) */
  other: ((w: Record<string, unknown>, at: number, from: Mate | null) => void) | null = null;
  constructor(private readonly o: TogetherNeeds) {
    const s = o.session; s.onDo = (w, at, from) => this.told(w, at, from); s.onWorld = k => this.world(k, true); s.onJoined = () => this.joined();
  }
  get on(): boolean { return this.o.session.together; }

  private joined(): void {
    if (!this.on) return; const { session, battery } = this.o, me = this; this.last = session.clock; this.period = -1; this.waiting.length = 0;
    if (battery && !this.on_) {
      this.solo = this.every_ = battery.every; battery.every = 0;
      battery.told = { get every() { return me.every_; }, set every(v) { me.every_ = v; me.period = -1; session.set("every", v); }, launched: (site, by) => session.do({ k: "sam", site, ...by }), calledBack: site => session.do({ k: "back", site }) };
    }
    this.on_ = true; void this.o.may(0, 0).catch(() => {});
    // (the first one in: it's as they have it)
    for (const k of ["sky", "every"]) if (session.world[k]) this.world(k, false); else if (k === "sky") session.set(k, this.o.sky.get()); else if (battery) session.set(k, this.every_);
  }
  /** Out of the session: it's your own world again. */
  private left(): void { this.on_ = false; this.waiting.length = 0; const b = this.o.battery; if (b?.told) { b.told = null; b.every = this.solo; } }

  private world(key: string, news: boolean): void {
    const v = this.o.session.world[key]?.value;
    if (key === "every" && (EVERY as readonly unknown[]).includes(v)) { this.every_ = v as number; this.period = -1; if (news) this.o.say(`Automatic drill: ${everyName(this.every_).toLowerCase()}`); }
    if (key === "sky") this.sky();
  }
  /** You've changed the hour or the weather: so it is for everybody. */
  skyChanged(): void { if (this.on) this.o.session.set("sky", this.o.sky.get()); }
  /** The hour as it is for everybody (called a few times a second). */
  sky(): void {
    const w = this.o.session.world.sky, v = w?.value as Partial<Sky> | undefined; if (!w || !v || !num(v.hour) || !num(v.day) || typeof v.weather !== "string") return;
    const h = v.day > 0 ? v.hour + Math.max(0, this.o.session.clock - w.at) / 1000 * 24 / (v.day * 60) : v.hour; this.o.sky.put({ hour: ((h % 24) + 24) % 24, day: v.day, weather: v.weather });
  }

  /** something done when everybody's clock says so */
  later(at: number, run: () => void): void { this.waiting.push({ at, run }); }

  // ---- launches ----------------------------------------------------------------------------------------------
  /** You've sent the HIMARS' rockets there. */
  fired(x: number, z: number, many: number, seed: number): void { this.o.session.do({ k: "himars", x, z, many, seed }); }
  /** A rocket's come down (whoever sent it): what comes back for it. The one who sent it says how many; the others wait a moment for that. */
  landed(x: number, z: number, seed: number, mine: boolean): void {
    const { answer, session } = this.o; if (!answer) return; if (!this.on) { answer.landed(x, z); return; }
    if (this.answered.has(seed)) return;
    const go = (): number => { if (this.answered.has(seed)) return 0; this.answered.add(seed); return answer.landed(x, z, { seed }); };
    if (!mine) { this.waiting.push({ at: this.last + WAITS, run: go }); return; }
    const many = go(); if (many) session.do({ k: "raid", x, z, seed, many });
  }

  private told(w: Record<string, unknown>, at: number, from: Mate | null): void {
    const { battery, himars, answer, say } = this.o, { x, z, seed, many, site } = w, who = from?.name ?? "Somebody", ok = num(x) && num(z) && num(seed);
    const when = (run: () => void): void => { this.waiting.push({ at, run }); };
    if (w.k === "himars" && himars && ok && (HOW_MANY as readonly unknown[]).includes(many)) void this.o.may(x, z).then(may => { if (may) when(() => { if (himars.fire(x, z, { many: many as number, seed }) === "ok") say(`${who} is firing the HIMARS: ${many === 1 ? "one rocket" : `${many as number} rockets`}`); }); }).catch(() => {});
    else if (w.k === "raid" && answer && ok && (many === 1 || many === 2)) when(() => { if (this.answered.has(seed)) return; this.answered.add(seed); answer.landed(x, z, { seed, many }); });
    else if (w.k === "sam" && battery && num(seed) && (many === 1 || many === 2) && LAUNCHERS.some(l => l.name === site)) when(() => { if (battery.launch(site as string, { many, seed }) === "ok") say(`${who} is launching from Patriot launcher ${(site as string).slice(1)}`); });
    else if (w.k === "back" && battery) when(() => { battery.cancel(String(site), true); });
    else this.other?.(w, at, from);
  }

  /**
   * Once a frame: `step` for each bit of the session's time since the last, at the times things were done. Back from another tab or a slow
   * moment, what was missed is gone through quickly, so nobody's behind the others.
   */
  advance(step: (dt: number) => void): boolean {
    if (!this.on) { if (this.on_) this.left(); return false; }
    const now = this.o.session.clock; if (now - this.last > BEHIND * 1000) this.last = now - BEHIND * 1000; let some = false;
    do {
      const left = (now - this.last) / 1000, dt = Math.max(0, Math.min(left, left > 3 ? 0.25 : STEP)); this.last += dt * 1000; this.do(); step(dt); some = true;
    } while (now - this.last > 1);
    return some;
  }
  private do(): void {
    for (let i = 0; i < this.waiting.length;) if (this.waiting[i]!.at <= this.last) this.waiting.splice(i, 1)[0]!.run(); else i++;
    // (the drill: by the server's clock, on the hour or whatever it is)
    if (this.every_ > 0 && this.o.battery) { const p = Math.floor(this.last / (this.every_ * 1000)); if (this.period >= 0 && p > this.period) this.o.battery.all[0]!.drill(rng(p)); this.period = p; }
  }
}
