import type { Player } from "../../engine/player/Player";
import type { Extra } from "../services/live/extras";
import { kd, T, type Text } from "../services/text";

/**
 * Somebody stopped at the side of the road with their hazard lights on, now and then: out of water in the
 * heat, a flat battery, or a flat tyre. Stop and lend a hand: it takes a few seconds, and they're grateful.
 */
export type Woe = "thirst" | "battery" | "tyre" | "push";
interface Spot { x: number; z: number; yaw: number }
export interface RoadsideWorld {
  player: Player;
  toast: (t: string) => void;
  speak: (t: Text, him?: boolean) => void;
  prompt: (key: string, p: { text: Text; at: () => { x: number; z: number }; r: number; act: () => void } | null) => void;
  /** a street's edge by there, that a car can stand at */
  street: (at: { x: number; z: number }, within: number) => (Spot & { off: number }) | null;
  /** a car set down there; null: not yet, or there's no room */
  put: (at: Spot) => number | null;
  car: (id: number) => { x: number; z: number; yaw: number; length: number; width: number; driven: boolean } | null;
  hazards: (id: number, on: boolean) => void;
  take: (id: number) => void;
  person: (at: { x: number; z: number }, face: number) => Extra | null;
  walk: (e: Extra, to: { x: number; z: number }, face: number) => void;
  /** his own car */
  mine: () => { x: number; z: number; driven: boolean } | null;
  /** one bottle out of his pocket; false: he's none */
  water: () => boolean;
  earn: (fils: number) => void;
  /** they send their thanks later */
  thanks: () => void;
  random?: () => number;
}

/** s between one and the next, at the least and the most */
const EVERY: readonly [number, number] = [200, 420];
/** how far off they're met with, and left behind, m */
const NEAR = 110, FAR = 190, GONE = 320;
/** how long each takes, s; what's given for it, fils */
export const AID: Readonly<Record<Woe, { secs: number; fils: readonly [number, number]; ask: Text; act: Text; bye: Text }>> = {
  thirst: { secs: 2.2, fils: [3000, 5000], ask: T("Do you have any water, brother? The engine's cooked, and so am I", "عندك ماي يا أخوي؟ السيارة حامية وأنا بعد"), act: T("Give a bottle of water", "عطه ماي"), bye: T("God bless you. The tow truck's on its way", "الله يبارك فيك. الونش بالطريج") },
  battery: { secs: 6, fils: [5000, 9000], ask: T("The battery's dead. Can you bring your car up close?", "البطارية خالصة. تقدر تقرّب سيارتك؟"), act: T("Jump-start it", "اشتراك بطارية"), bye: T("It's running! Ya'teek al-afiya", "اشتغلت! يعطيك العافية") },
  push: { secs: 0, fils: [2000, 5000], ask: T("It won't start. Help me push it along a bit?", "مو راضية تشتغل. تساعدني أدفها شوي؟"), act: T("Offer a push", "ساعده بالدف"), bye: T("Ya'teek al-afiya, brother! That'll do", "يعطيك العافية يا أخوي! بس جذي زين") },
  tyre: { secs: 7.5, fils: [6000, 12000], ask: T("Flat tyre. Give me a hand with it?", "تاير مبنشر. تساعدني فيه؟"), act: T("Help change the tyre", "ساعده بالتاير"), bye: T("Ya'teek al-afiya, I'd have been here all night", "يعطيك العافية، جان نمت هني") },
};
/** a car that won't start is out of the way once it's been pushed this far, m */
const SHOVED = 9;
/** jump leads reach this far between the two cars, m */
const LEADS = 9;

export class Roadside {
  /** the one there is now */
  now: { woe: Woe; id: number; at: Spot; e: Extra | null; state: "waiting" | "helping" | "done"; t: number; asked: boolean } | null = null;
  private next: number;
  private lookIn = 0;
  private shoved = 0;
  private readonly rnd: () => number;

  constructor(private readonly o: RoadsideWorld) { this.rnd = o.random ?? Math.random; this.next = 60 + this.rnd() * 120; }

  get helping(): boolean { return this.now?.state === "helping"; }

  /** `free`: on foot, out of doors, his hands empty. `day`: they're thirsty only in the heat. */
  update(real: number, n: { x: number; z: number; free: boolean; hot: boolean; quiet: boolean }): void {
    const { o } = this, s = this.now;
    if (!s) { if (n.quiet && (this.next -= real) <= 0) this.start(n); return; }
    s.t += real;
    if (s.state === "helping") this.help(n);
    if ((this.lookIn -= real) > 0) return;
    this.lookIn = 0.3;
    const car = o.car(s.id), far = Math.hypot(n.x - s.at.x, n.z - s.at.z);
    // (left behind; or somebody's gone off with it)
    if (!car || car.driven || far > GONE) { this.end(!!car && !car.driven); return; }
    // (whoever it was has been wanted elsewhere: not met yet, somebody's there all the same)
    if (!s.e?.here) { if (far > 45 || !s.e || !s.asked) { const p = beside(car, car.length * 0.5 + 0.1); s.e = s.state === "done" ? s.e : o.person(p, car.yaw + Math.PI / 2 * -1); } }
    if (s.state === "done") { if (far > 60) this.end(true); return; }
    if (!s.e?.here) { o.prompt("help", null); return; }
    const near = Math.hypot(s.e.x - n.x, s.e.z - n.z);
    if (near < 9 && !s.asked && n.free && !s.e.busy) { s.asked = true; s.e.stand(Math.atan2(n.x - s.e.x, n.z - s.e.z)); o.speak(AID[s.woe].ask); }
    if (s.state !== "waiting" || !n.free || near > 4) { o.prompt("help", null); return; }
    const e = s.e;
    o.prompt("help", { text: AID[s.woe].act, at: () => ({ x: e.x, z: e.z }), r: 3, act: () => this.lend() });
  }

  /** That car's been pushed so far (Pushing.ts). */
  pushed(id: number, metres: number): void {
    const s = this.now;
    if (s?.woe !== "push" || s.id !== id || s.state !== "waiting") return;
    s.at = { ...s.at }; const c = this.o.car(id); if (c) { s.at.x = c.x; s.at.z = c.z; }
    if ((this.shoved += metres) >= SHOVED) this.thank();
  }

  private lend(): void {
    const { o } = this, s = this.now;
    if (!s?.e || s.state !== "waiting" || o.player.manners.busy) return;
    if (s.woe === "push") { o.speak(AID.push.ask); o.toast("Stand behind it, facing it, and push"); return; }
    if (s.woe === "battery") { const m = o.mine(); if (!m || m.driven || Math.hypot(m.x - s.at.x, m.z - s.at.z) > LEADS) { o.speak(AID.battery.ask); o.toast("Park your car close to theirs first"); return; } }
    if (s.woe === "thirst" && !o.water()) { o.toast("You've no water on you"); return; }
    o.prompt("help", null);
    s.state = "helping"; s.t = 0;
    const car = o.car(s.id)!;
    if (s.woe === "thirst") { o.player.manners.start("give", 1.4); s.e.give(); return; }
    // (down by the wheel, or over the engine: the two of them side by side)
    if (s.woe === "tyre" && !o.player.crouched) o.player.toggleCrouch();
    const p = beside(car, s.woe === "tyre" ? -car.length * 0.12 : car.length * 0.5 + 0.55);
    o.walk(s.e, p, car.yaw - Math.PI / 2);
  }

  private help(n: { x: number; z: number; free: boolean }): void {
    const { o } = this, s = this.now!, a = AID[s.woe], m = o.player.manners;
    // (walked off in the middle of it: they're waiting still)
    if (!n.free || Math.hypot(n.x - s.at.x, n.z - s.at.z) > 7) { s.state = "waiting"; if (o.player.crouched) o.player.toggleCrouch(); return; }
    if (s.woe !== "thirst" && !m.busy && s.t < a.secs - 1.2) m.start("give", 1.3);
    if (s.t < a.secs) return;
    if (o.player.crouched) o.player.toggleCrouch();
    this.thank();
  }

  private thank(): void {
    const { o } = this, s = this.now!, a = AID[s.woe];
    s.state = "done"; s.t = 0;
    const [lo, hi] = a.fils, fils = Math.round((lo + (hi - lo) * this.rnd()) / 500) * 500;
    o.speak(a.bye); s.e?.give(); o.earn(fils);
    o.toast(`They pressed ${kd(fils).en} on you`);
    if (s.woe !== "thirst") o.hazards(s.id, false);
    o.thanks();
  }

  private start(n: { x: number; z: number; hot: boolean }): void {
    const { o } = this, a = this.rnd() * Math.PI * 2, r = NEAR + this.rnd() * (FAR - NEAR);
    this.next = 2;
    const at = o.street({ x: n.x + Math.sin(a) * r, z: n.z + Math.cos(a) * r }, 60);
    if (!at || Math.hypot(at.x - n.x, at.z - n.z) < NEAR * 0.8) return;
    const id = o.put(at);
    if (id === null) return;
    const k = this.rnd(), woe: Woe = k < 0.35 && n.hot ? "thirst" : k < 0.6 ? "battery" : k < 0.8 ? "tyre" : "push";
    o.hazards(id, true);
    this.shoved = 0;
    this.now = { woe, id, at, e: null, state: "waiting", t: 0, asked: false };
  }

  private end(take: boolean): void {
    const s = this.now;
    if (!s) return;
    s.e?.leave(); if (take) this.o.take(s.id);
    this.o.prompt("help", null);
    this.now = null; this.next = EVERY[0] + this.rnd() * (EVERY[1] - EVERY[0]);
  }
  /** (put somewhere else at once) */
  abandon(): void { this.end(true); }
}
/** on the side away from the road (its right), `on` m ahead of its middle */
const beside = (c: { x: number; z: number; yaw: number; width: number }, on: number): { x: number; z: number } => {
  const out = c.width / 2 + 0.65, fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
  return { x: c.x + fx * on - fz * out, z: c.z + fz * on + fx * out };
};
