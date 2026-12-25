import { num, obj, str } from "./save";
import { Service, type Shared } from "./service";
import { Run } from "./runs";
import { distanceText, join, kd, T, type Text } from "./text";
import type { CarState, Spot } from "./world";

/**
 * The recovery truck. It comes for the car you were last in, whatever's happened to it: stuck in
 * soft sand, on its roof, in the water, wrecked, or only left a long way off. It hooks it up and sets
 * it on its wheels on the nearest street, by you, or at your mark on the map. When a car gets stuck
 * it's offered, once each time, and never pressed.
 */
export type WinchState = "idle" | "coming" | "working";
export type WinchTo = "road" | "me" | "mark";
export interface WinchChoice { to: WinchTo; name: Text; fils: number }

const NAME = T("Recovery truck", "ونش");
/** the call-out, and every km after that */
const FARE = { call: 8_000, km: 400 };
/** where the trucks stand: the workshops' areas */
const YARDS = ["Shuwaikh Port", "Rai", "Jahra", "Fahaheel", "Subiya", "Rawdatain", "Wafra Farms", "Sabah Al Ahmad Marine City"];
/** it's there within this, real s; its work's never longer than this; and it waits this long for you to step out */
const MOST = 100, WORK = 75, WAITS = 120;
/** a car this far from you is "left a long way off", m */
const FAR = 150;

export class Winch extends Service {
  private readonly saved: { ref: string; fils: number };
  private run: Run | null = null;
  private job: { key: string; to: WinchTo; at: (Spot & { yaw: number }) | null; begun: boolean; t: number } | null = null;
  /** where the trouble it's been offered for was (null: none) */
  private offered: (Spot & { key: string }) | null = null;
  private asked = false;

  constructor(s: Shared) {
    super(s);
    this.saved = s.save.part({ name: "winch", fresh: () => ({ ref: "", fils: 0 }), mend: raw => { const o = obj(raw); return { ref: str(o.ref, ""), fils: num(o.fils, 0, 0) }; } });
    // (closed with a truck on its way: the car's where it was, or gone; so is the bill)
    if (this.saved.ref) { s.money.refund(this.saved.ref, NAME); this.saved.ref = ""; s.save.touch(); }
  }

  get state(): WinchState { return !this.job ? "idle" : this.job.begun ? "working" : "coming"; }
  get truck(): Spot | null { return this.run; }
  get minutes(): number { return this.run ? Math.max(1, Math.ceil(this.run.secs / 60)) : 0; }
  get text(): Text {
    switch (this.state) {
      case "coming": return T("On its way", "بالطريج");
      case "working": return T("Bringing your car out", "قاعد يطلع سيارتك");
      default: return T("Is your car stuck?", "سيارتك غرزت؟");
    }
  }

  /** The car it'd come for, and what's the matter with it, in words; null: you haven't been in one. */
  get car(): { state: CarState; trouble: Text; metres: number; stuck: boolean } | null {
    const state = this.s.world.lastCar();
    if (!state) return null;
    const you = this.s.world.you(), metres = Math.hypot(state.x - you.x, state.z - you.z), t = this.trouble(state);
    return { state, metres, stuck: t !== null, trouble: t ?? (metres > FAR ? join(distanceText(metres), T(" away", " بعيدة عنك")) : T("Nothing's wrong with it", "ما فيها شي")) };
  }
  private trouble(c: CarState): Text | null {
    return c.sunk ? T("In the water", "طاحت بالبحر") : c.over ? T("Overturned", "انقلبت") : c.wrecked ? T("Wrecked", "متضررة وايد") : c.bogged ? T("Stuck in soft sand", "غرزت بالرمل") : null;
  }

  /** Where it can be taken, the usual first, with what each costs. */
  choices(): WinchChoice[] {
    const c = this.car;
    if (!c) return [];
    const { world } = this.s, you = world.you(), m = world.marked(), out: WinchChoice[] = [], base = FARE.call + this.far(this.yard(c.state), c.state) * FARE.km / 1000;
    const add = (to: WinchTo, name: Text, at: Spot | null) => out.push({ to, name, fils: Math.min(30_000, Math.round((base + (at ? this.far(c.state, at) * FARE.km / 1000 : 0)) / 250) * 250) });
    if (c.metres > FAR) add("me", T("To where I am", "لمكاني"), you);
    add("road", T("To the nearest street", "لأقرب شارع"), null);
    if (m) add("mark", T(`To my mark: ${m.name}`, `للعلامة: ${m.name}`), m);
    return out;
  }
  private far(a: Spot, b: Spot): number { return this.s.roads.far(a, b, this.s.clock.hour).metres; }
  private yard(at: Spot): Spot {
    let best: Spot = { x: at.x + 1500, z: at.z }, d = Infinity;
    for (const y of YARDS) { const p = this.s.places.area(y), o = p ? Math.hypot(p.x - at.x, p.z - at.z) : Infinity; if (p && o < d) { d = o; best = p; } }
    return best;
  }

  /** Send for it. */
  send(to: WinchTo = this.choices()[0]?.to ?? "road"): Text | null {
    const c = this.car, { world, money, roads, clock } = this.s;
    if (this.job) return T("One's already on its way", "الونش بالطريج");
    if (!c) return T("There's no car to fetch", "ماكو سيارة");
    const choice = this.choices().find(x => x.to === to);
    if (!choice) return T("It can't be taken there", "ما ينفع يوديها هناك");
    const ref = money.ref("winch"), no = money.pay(ref, NAME, choice.fils);
    if (no) return no;
    this.saved.ref = ref; this.saved.fils = choice.fils;
    const { key } = c.state, m = world.marked();
    this.job = { key, to, at: to === "mark" && m ? { x: m.x, z: m.z, yaw: 0 } : null, begun: false, t: 0 };
    this.asked = false;
    this.run = new Run({ role: "winch", look: { model: "", variant: 0 }, from: this.yard(c.state), to: () => world.car(key) ?? c.state, most: MOST }, world, roads, clock);
    this.changed();
    return null;
  }

  /** Call it off, before it's begun: nothing to pay. */
  cancel(): Text | null {
    if (!this.job) return null;
    if (this.job.begun) return T("It's already hooked up", "خلاص شبك السيارة");
    this.stop(T("Recovery truck called off", "انلغى الونش"));
    return null;
  }

  private stop(why: Text): void {
    const back = this.s.money.refund(this.saved.ref, NAME);
    this.finish();
    this.s.notices.post({ app: "winch", title: why, text: join(T("Given back: ", "رجع لك: "), kd(back)) });
  }
  private finish(): void {
    this.run?.end();
    this.run = null; this.job = null; this.saved.ref = ""; this.saved.fils = 0;
    this.changed();
  }

  override tick(dt: number): void {
    const { job, run } = this, { world, notices } = this.s;
    if (!job || !run) { this.look(); return; }
    const c = world.car(job.key);
    if (!c) { this.stop(T("The car isn't there any more", "السيارة مو موجودة")); return; }
    if (!job.begun) {
      if (run.state === "coming") { run.tick(dt); if ((run.state as string) !== "there") return; this.changed(); }
      job.t += dt;
      const you = world.you(), here = { x: you.x, z: you.z };
      const at = job.at ?? (job.to === "me" ? here : { x: c.x, z: c.z }), st = world.street(at, 1500) ?? this.s.roads.street(at, this.s.clock.hour);
      // (it's put on the street, never where there's none for miles: then where it stands, on its wheels)
      const to = st && Math.hypot(st.x - at.x, st.z - at.z) < 2500 ? { x: st.x, z: st.z, yaw: "yaw" in st ? st.yaw : 0 } : { x: at.x, z: at.z, yaw: c.yaw };
      const mine = job;
      if (world.liftCar(job.key, run.car, to, () => { if (this.job === mine) this.done(to); })) { job.begun = true; job.t = 0; this.changed(); return; }
      if (!this.asked) { this.asked = true; notices.post({ app: "winch", title: T("The recovery truck's here", "وصل الونش"), text: c.driven ? T("Step out and he'll hook it up", "انزل من السيارة عشان يشبكها") : T("He's having a look", "قاعد يشوفها") }); world.sound("notice"); }
      if (job.t > WAITS) this.stop(T("The recovery truck had to go", "الونش اضطر يروح"));
      return;
    }
    // (whatever holds it up, it ends)
    if ((job.t += dt) > WORK) this.stop(T("It couldn't be brought out", "ما قدر يطلعها"));
  }

  private done(at: Spot): void {
    const { places, notices, world } = this.s, you = world.you(), near = Math.hypot(at.x - you.x, at.z - you.z) < FAR;
    this.finish();
    this.offered = null;
    notices.post({ app: "winch", title: T("Your car's ready", "سيارتك جاهزة"), text: near ? T("It's on its wheels, on the street", "واقفة على الشارع") : join(T("It's in ", "موجودة في "), places.nameOf(at)) });
    world.sound("notice");
  }

  /** Stuck? It's said once; and again only after it's been got out and somewhere else since. */
  private look(): void {
    const c = this.s.world.lastCar();
    if (!c) { this.offered = null; return; }
    const t = this.trouble(c);
    if (this.offered) { if (this.offered.key !== c.key || (!t && Math.hypot(c.x - this.offered.x, c.z - this.offered.z) > 60)) this.offered = null; return; }
    if (!t) return;
    this.offered = { key: c.key, x: c.x, z: c.z };
    this.s.notices.post({ app: "winch", title: t, text: T("A recovery truck can bring it out, if you like", "إذا تبي، الونش يطلعها لك"), about: "send" });
    this.version++;
  }
}
