import type { Energy } from "./energy";
import { awake, PEOPLE, person } from "./people";
import { Run } from "./runs";
import { luckOf, Service, type Shared } from "./service";
import type { Taxi } from "./taxi";
import { T, type Text } from "./text";
import type { Winch } from "./winch";
import type { Spot } from "./world";

/**
 * Ringing people, and services. A call rings a moment, is answered or not (nobody is at night), says
 * a line and offers one or two things to say; choosing one does it and hangs up. 112 sends an
 * ambulance or a patrol car that really comes, sees that you're all right and goes.
 */
export type CallState = "idle" | "ringing" | "talking" | "over";
export interface Contact { id: string; name: Text; line: Text; service: boolean }
interface Choice { say: Text; answer: Text; act: () => Text | null | void }

export const SERVICES: readonly Contact[] = [
  { id: "112", name: T("112 Emergency", "112 الطوارئ"), line: T("Ambulance and patrol", "إسعاف ودورية"), service: true },
  { id: "taxi", name: T("Yammak taxis", "تاكسي يمّك"), line: T("A taxi to where you are", "تاكسي لمكانك"), service: true },
  { id: "winch", name: T("Shilni recovery", "ونش شيلني"), line: T("For a car that's stuck", "للسيارة الغارزة"), service: true },
];
/** real s: how long it rings; how long nobody answers; how long the last words stay */
const RINGS = 2.6, UNANSWERED = 9, LAST = 2.2;
/** they're here within, real s, and stay */
const HELP = { most: 60, stay: 22, never: 260 };

export class Calls extends Service {
  state: CallState = "idle";
  who: Contact | null = null;
  /** what's said now */
  says: Text = T("", "");
  /** how long it's been, s */
  secs = 0;
  readonly recent: { id: string; at: number; answered: boolean }[] = [];
  private choices: Choice[] = [];
  private answers = false;
  private help: { r: Run; kind: "medic" | "patrol"; t: number; here: number } | null = null;

  constructor(s: Shared, private readonly o: { taxi: Taxi; winch: Winch; energy: Energy; /** begin a chat with somebody */ write: (id: string) => boolean; goHome: () => (Spot & { name: Text }) | null }) { super(s); }

  /** 112 and the services first, then everybody. */
  contacts(): Contact[] { return [...SERVICES, ...PEOPLE.map(p => ({ id: p.id, name: p.name, line: p.job, service: false }))]; }
  get options(): Text[] { return this.state === "talking" ? this.choices.map(c => c.say) : []; }

  call(id: string): Text | null {
    if (this.state !== "idle") return T("You're already on a call", "انت بمكالمة");
    const who = this.contacts().find(c => c.id === id);
    if (!who) return T("No such number", "الرقم غلط");
    const p = person(id), { clock } = this.s;
    this.who = who; this.state = "ringing"; this.secs = 0; this.choices = []; this.says = T("Ringing…", "يدق…");
    // (nobody at night; and now and then somebody's busy)
    this.answers = who.service || (!!p && awake(p, clock.hour) && luckOf("busy", id, Math.floor(clock.now / 20)) > 0.12);
    this.version++;
    return null;
  }

  say(n: number): void {
    const c = this.state === "talking" ? this.choices[n] : undefined;
    if (!c) return;
    this.says = c.act() ?? c.answer;
    this.end();
  }
  hangUp(): void { if (this.state !== "idle") { this.state = "idle"; this.who = null; this.version++; } }
  private end(): void { this.state = "over"; this.secs = 0; this.choices = []; this.version++; }

  private answer(): void {
    const id = this.who!.id, p = person(id);
    this.state = "talking"; this.secs = 0;
    const bye: Choice = { say: T("Just saying hello", "بس حبيت أسلم"), answer: T("You've made my day. Take care!", "يومي صار أحلى. دير بالك على نفسك!"), act: () => undefined };
    if (id === "112") {
      this.says = T("112, what's happened?", "الطوارئ 112، شنو صار؟");
      this.choices = [
        { say: T("Someone's hurt", "في إصابة"), answer: T("An ambulance is on its way. Stay where you are", "الإسعاف في الطريق. خلك مكانك"), act: () => this.send("medic") },
        { say: T("There's been a crash", "صار حادث"), answer: T("A patrol's on its way. Stand clear of the road", "الدورية في الطريق. ابتعد عن الشارع"), act: () => this.send("patrol") },
      ];
    } else if (id === "taxi") {
      const home = this.o.goHome();
      this.says = T("Yammak, good day. Where to?", "يمّك، حياك الله. وين رايح؟");
      this.choices = [
        ...(home ? [{ say: T(`To ${home.name.en}`, `إلى ${home.name.ar}`), answer: T("He's on his way to you", "جايك الحين"), act: () => this.o.taxi.call(home) }] : []),
        { say: T("Nothing, thank you", "ولا شي، مشكور"), answer: T("Any time", "حياك"), act: () => undefined },
      ];
    } else if (id === "winch") {
      const c = this.o.winch.car;
      this.says = c ? T(`Shilni here. Your car: ${c.trouble.en}?`, `شيلني معاك. سيارتك: ${c.trouble.ar}؟`) : T("Shilni here. Which car?", "شيلني معاك. أي سيارة؟");
      this.choices = [...(c ? [{ say: T("Yes, bring it out", "إي، طلعها"), answer: T("I'm on my way. Don't spin the wheels!", "جايك. لا تفحّط وتغرز زيادة!"), act: () => this.o.winch.send() }] : []), { say: T("Never mind", "خلاص ما يحتاج"), answer: T("Drive safely", "بالسلامة"), act: () => undefined }];
    } else if (p) {
      this.says = p.hello;
      this.choices = [bye, { say: T("Shall we do something?", "نسوي شي اليوم؟"), answer: T("Good idea. I'll write to you", "فكرة. بدز لك مسج"), act: () => (this.o.write(id) ? undefined : T("Today's difficult. Soon, inshallah", "اليوم صعب. قريب إن شاء الله")) }];
    }
    this.version++;
  }

  // ---- 112 ----------------------------------------------------------------------------------------------

  get helper(): { kind: "medic" | "patrol"; at: Spot; minutes: number } | null { return this.help && { kind: this.help.kind, at: this.help.r, minutes: Math.max(1, Math.ceil(this.help.r.secs / 60)) }; }
  /** A patrol sent for him by somebody else. */
  patrol(): Run {
    const { world, roads, clock, places } = this.s, you = world.you(), from = places.nearest(places.areas, you, 1, 900)[0] ?? { x: you.x + 1500, z: you.z };
    return new Run({ role: "patrol", look: { model: "", variant: 0 }, from, to: () => world.you(), most: 35 }, world, roads, clock);
  }
  private send(kind: "medic" | "patrol"): Text | null {
    const { world, roads, clock, places } = this.s, you = world.you();
    if (this.help) return T("They're already on their way", "هم في الطريق إليك");
    const from = places.nearest(places.areas, you, 1, 900)[0] ?? { x: you.x + 1500, z: you.z };
    this.help = { kind, t: 0, here: 0, r: new Run({ role: kind, look: { model: "", variant: 0 }, from, to: () => world.you(), most: HELP.most }, world, roads, clock) };
    return null;
  }
  private helpOn(dt: number): void {
    const h = this.help!, { notices } = this.s;
    h.t += dt;
    if (h.r.state === "coming") {
      h.r.tick(dt);
      if ((h.r.state as string) === "there") {
        notices.post({ app: "calls", title: h.kind === "medic" ? T("The ambulance is here", "وصل الإسعاف") : T("The patrol's here", "وصلت الدورية"), text: h.kind === "medic" ? T("They've looked you over: you're all right", "فحصوك: الحمدلله انت بخير") : T("They're seeing to the road", "قاعدين ينظمون الطريج") });
        if (h.kind === "medic") this.o.energy.have("drink");
        this.version++;
      }
    } else if ((h.here += dt) > HELP.stay) { h.r.end(); this.help = null; this.version++; return; }
    if (h.t > HELP.never) { h.r.end(); this.help = null; this.version++; }
  }

  override tick(dt: number): void {
    if (this.help) this.helpOn(dt);
    if (this.state === "idle") return;
    this.secs += dt;
    if (this.state === "ringing") {
      if (this.answers ? this.secs > RINGS : this.secs > UNANSWERED) {
        this.recent.unshift({ id: this.who!.id, at: this.s.clock.now, answered: this.answers });
        this.recent.length = Math.min(this.recent.length, 12);
        if (this.answers) this.answer();
        else { const p = person(this.who!.id); this.says = p && !awake(p, this.s.clock.hour) ? T("No answer. They'll be asleep", "ما يرد. أكيد نايم") : T("Busy. Try again in a while", "مشغول. جرب بعد شوي"); this.end(); }
      }
    } else if (this.state === "over" && this.secs > LAST) this.hangUp();
  }
}
