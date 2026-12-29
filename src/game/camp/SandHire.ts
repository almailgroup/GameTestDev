import * as THREE from "three";
import type { ServiceCar } from "../../playground/drive/Drive";
import type { PlateNo } from "../../world/traffic/plates";
import { BUGGY, isSandKind, QUAD } from "../../world/traffic/sandKinds";
import type { CampPlan, Ride } from "../../world/kit/lib/camp/plan";
import { sitePoint } from "../../world/real/sites";
import type { Extra } from "../services/live/extras";
import { join, kd, T, type Text } from "../services/text";

/**
 * The buggies and quads some of the camps hire out: a row of them outside the fence, and a man who sees to them. Pay for one
 * and it's yours to take over the sand for as long as you like, no clock on it; ridden back and left by the row it's done
 * with, and left far off, the camp comes for it. While you have one out you can swap it for another (only what more
 * that one costs is asked for).
 */
export interface SandHireWorld {
  camps: readonly { site: { id: string; x: number; z: number; yaw: number }; plan: CampPlan }[];
  put: (id: string, variant: number, plate: PlateNo, x: number, z: number, yaw: number) => number | null;
  plate: (x: number, z: number) => PlateNo;
  take: (id: number) => void; get: (id: number) => ServiceCar | null; keep: (id: number, on: boolean) => void;
  prompt: (key: string, p: { text: Text; at: () => { x: number; z: number }; r: number; act: () => void } | null) => void;
  pay: (what: Text, fils: number) => Text | null;
  come: (at: { x: number; z: number }, face: number) => Extra | null;
  tell: (t: Text) => void; toast: (t: Text) => void;
  /** a hand held out with the money, and his hand to his heart */
  give: () => void;
  you: () => { x: number; z: number };
  hour: () => number;
  /** could you see something put down at (x, z)? */
  seen: (x: number, z: number) => boolean;
}
/** what an outing on one costs, fils (a camp's own price: a quad about what an hour's is really asked for one) */
export const FARE: Record<Ride["what"], number> = { quad: 3_000, buggy: 6_000 };
const MODEL: Record<Ride["what"], string> = { quad: QUAD, buggy: BUGGY };
const NAME: Record<Ride["what"], Text> = { quad: T("quad", "الكواد"), buggy: T("buggy", "البقي") };
/** set out when you're this near, put away beyond that; how far off one's left before the camp comes for it, m */
const NEAR = 230, FAR = 330, LEFT = 650;

const KEYS = [T("It's yours. Go up a dune with a run at it, and ease off before the top.", "هذا لك. اصعد الطعس بسرعة وخفف قبل القمة"), T("All yours. If it digs in, don't spin it: get out and clear the wheels.", "تفضل. إذا غرز لا تدعس، انزل وشيل الرمل عن التواير"), T("Take it. Mind the far side of the crest, it's steep.", "توكل على الله. انتبه، ورا الطعس نازل قوي")];
const BACK = [T("Good to see you back. Leave it there, I'll see to it.", "الحمد لله على السلامة، خله مكانه علي"), T("Back in one piece! Come and have some tea.", "رجعت سالم! تعال اشرب چاي")];
const FETCHED = T("The camp has fetched its ride back", "المخيم رجّع مركبته");

interface Slot { ride: Ride; x: number; z: number; yaw: number; car: number | null; wait: number }
interface Row { id: string; x: number; z: number; slots: Slot[]; keeper: { x: number; z: number; yaw: number }; who: Extra | null; wait: number }

export class SandHire {
  readonly rows: Row[];
  private at: Row | null = null;
  /** the one that's out: whose, which, what's been paid for it */
  private out: { row: Row; slot: Slot; paid: number; ridden: boolean } | null = null;
  private slow = 0;
  /** how long he's been in reach of the row he's by, s */
  private since = 0;
  private said = 0;
  constructor(private readonly o: SandHireWorld) {
    this.rows = o.camps.filter(c => c.plan.rides.length).map(({ site, plan }) => {
      const slots = plan.rides.map((ride): Slot => { const [x, z] = sitePoint(site as never, ride.x, ride.z); return { ride, x, z, yaw: site.yaw + ride.yaw, car: null, wait: 0 }; });
      const [kx, kz] = sitePoint(site as never, plan.keeper.x, plan.keeper.z), mid = slots[Math.floor(slots.length / 2)]!;
      return { id: site.id, x: mid.x, z: mid.z, slots, keeper: { x: kx, z: kz, yaw: site.yaw + plan.keeper.yaw }, who: null, wait: 0 };
    });
  }
  /** for the tests and the console */
  get hired(): number | null { return this.out?.slot.car ?? null; }
  get row(): Row | null { return this.at; }

  update(dt: number, free: boolean): void {
    if ((this.slow += dt) < 0.2) return;
    const step = this.slow, you = this.o.you();
    this.slow = 0;
    let near: Row | null = null, d = this.at ? FAR : NEAR;
    for (const r of this.rows) { const q = Math.hypot(r.x - you.x, r.z - you.z); if (q < d) { d = q; near = r; } }
    if (near !== this.at) { if (this.at) this.away(this.at); this.at = near; this.since = 0; }
    this.since += step;
    if (near) { this.stand(near, step); this.man(near, step, d); }
    this.returned(you);
    this.offer(near, free, you);
  }

  /** Those that should be stood there and aren't, stood there. */
  private stand(row: Row, dt: number): void {
    for (const s of row.slots) {
      if (s.car !== null && !this.o.get(s.car)) { s.car = null; if (this.out?.slot === s) this.out = null; }
      if (s.car !== null || (s.wait -= dt) > 0) continue;
      s.wait = 1;
      if (this.o.seen(s.x, s.z)) continue;
      s.car = this.o.put(MODEL[s.ride.what], s.ride.paint, this.o.plate(s.x, s.z), s.x, s.z, s.yaw);
      if (s.car !== null) { this.o.keep(s.car, true); return; }
    }
  }
  private away(row: Row): void {
    for (const s of row.slots) if (s.car !== null && this.out?.slot !== s) { this.o.take(s.car); s.car = null; }
    row.who?.leave(); row.who = null;
  }
  /** Whoever sees to them, from the morning till late. */
  private man(row: Row, dt: number, d: number): void {
    const h = this.o.hour(), open = h > 8.5 || h < 1;
    if (row.who && (!row.who.here || !open || d > 110)) { if (row.who.here) row.who.leave(); row.who = null; row.wait = 4; }
    if (row.who || !open || d > 85 || (row.wait -= dt) > 0) return;
    row.wait = 2;
    const { x, z, yaw } = row.keeper, you = this.o.you();
    if (Math.hypot(x - you.x, z - you.z) < 1.5 || d < 60 && this.since > 8 && this.o.seen(x, z)) return; // (come upon all at once, by the map: he's there already)
    row.who = this.o.come({ x, z }, yaw);
    row.who?.stand(yaw);
  }

  /** Is the one that's out done with? */
  private returned(you: { x: number; z: number }): void {
    const o = this.out, c = o && o.slot.car !== null ? this.o.get(o.slot.car) : null;
    if (!o) return;
    if (!c) { o.slot.car = null; this.out = null; return; }
    if (c.driven) { o.ridden = true; return; }
    const from = Math.hypot(c.x - you.x, c.z - you.z), home = Math.hypot(c.x - o.row.x, c.z - o.row.z);
    if (from > LEFT) { this.o.take(c.id); o.slot.car = null; this.out = null; this.o.toast(FETCHED); return; }
    // (left by the row, and walked away from)
    if (o.ridden && home < 34 && from > 7) {
      this.o.keep(c.id, true);
      o.slot.wait = 0; this.out = null;
      this.away1(o.slot);
      this.o.tell(BACK[this.said++ % BACK.length]!);
    }
  }
  /** (its own place again, once you're not looking: `stand` puts another out there) */
  private readonly back: Slot[] = [];
  private away1(s: Slot): void { this.back.push(s); }

  private offer(row: Row | null, free: boolean, you: { x: number; z: number }): void {
    for (let i = this.back.length - 1; i >= 0; i--) {
      const s = this.back[i]!, c = s.car === null ? null : this.o.get(s.car);
      if (!c || this.out?.slot === s) { this.back.splice(i, 1); continue; }
      if (Math.hypot(c.x - s.x, c.z - s.z) < 0.8) { this.back.splice(i, 1); continue; }
      if (this.o.seen(c.x, c.z) || this.o.seen(s.x, s.z)) continue;
      this.o.take(c.id); s.car = null; s.wait = 0; this.back.splice(i, 1);
    }
    let best: Slot | null = null, d = 2.6;
    if (row && free) for (const s of row.slots) {
      const c = s.car === null || this.out?.slot === s ? null : this.o.get(s.car);
      const q = c ? Math.hypot(c.x - you.x, c.z - you.z) - (s.ride.what === "buggy" ? 0.5 : 0) : Infinity;
      if (q < d) { d = q; best = s; }
    }
    // (his own's nearer: that one's to get into)
    const his = this.out && this.out.slot.car !== null ? this.o.get(this.out.slot.car) : null;
    if (his && Math.hypot(his.x - you.x, his.z - you.z) < d + 1.6) best = null;
    if (!best) { this.o.prompt("sand-hire", null); return; }
    const s = best, name = NAME[s.ride.what], due = Math.max(0, FARE[s.ride.what] - (this.out?.paid ?? 0)), c = this.o.get(s.car!)!;
    this.o.prompt("sand-hire", {
      text: this.out ? due ? join(T("Take the ", "خذ "), name, T(" instead, ", " بداله، "), kd(due)) : join(T("Take the ", "خذ "), name, T(" instead", " بداله")) : join(T("Hire the ", "استأجر "), name, T(", ", "، "), kd(due)),
      at: () => c, r: 3.2, act: () => this.hire(row!, s, due),
    });
  }
  private hire(row: Row, s: Slot, due: number): void {
    if (s.car === null) return;
    const no = due ? this.o.pay(join(T("Hired: ", "إيجار: "), NAME[s.ride.what]), due) : null;
    if (no) { this.o.toast(no); return; }
    const was = this.out;
    if (was && was.slot.car !== null) { this.o.keep(was.slot.car, true); this.back.push(was.slot); }
    this.out = { row, slot: s, paid: (was?.paid ?? 0) + due, ridden: false };
    this.o.keep(s.car, false);
    this.o.prompt("sand-hire", null);
    if (due) this.o.give();
    this.o.tell(KEYS[this.said++ % KEYS.length]!);
  }
}

/**
 * Dug in: a car that's sunk to its hubs in soft sand, dug clear by hand, its boards laid under the wheels to drive off on.
 * For any car he was last in, hired or his own (the winch on the phone comes for it too). And a buggy or a quad gone over,
 * light enough for a man to heave back onto its wheels.
 */
export interface DugInWorld {
  car: () => ServiceCar | null; freed: (id: number) => void; prompt: SandHireWorld["prompt"]; toast: SandHireWorld["toast"];
  /** which model it is; taken in hand and put down again, and moved while it's held (Drive.services) */
  model: (id: number) => { model: string } | null; turn: (id: number) => THREE.Quaternion | null; hold: (id: number, on: boolean) => boolean;
  carry: (id: number, at: { x: number; y: number; z: number }, turn: THREE.Quaternion) => void; ground: (x: number, z: number) => number;
  /** down on his knees at it for so long, s */
  dig: (secs: number) => void; you: () => { x: number; z: number };
}
const DIG = T("Dig the wheels out", "احفر عن التواير"), CLEAR = T("Clear, boards under the wheels. Pull away gently.", "طلعت، والألواح تحت التواير. امش بهدوء"), STUCK = T("Dug in. Rock it back, or get out and dig the wheels clear.", "غرزت. جرّب ريوس، ولا انزل واحفر عن التواير");
const OVER = T("Heave it back onto its wheels", "اقلبه على تواير");
const TAKES = 3.4, HEAVE = 1.3;
const UP = new THREE.Vector3(0, 1, 0), F = new THREE.Vector3(), Q = new THREE.Quaternion();
export class DugIn {
  private slow = 0;
  private digging = 0;
  private told = 0;
  /** one being heaved over: from how it lay to how it'll stand, 0 … 1 */
  private heave: { id: number; k: number; from: THREE.Quaternion; to: THREE.Quaternion; x: number; z: number; y0: number; y1: number } | null = null;
  constructor(private readonly o: DugInWorld) {}
  update(dt: number, free: boolean): void {
    this.told -= dt;
    const h = this.heave;
    if (h) {
      h.k = Math.min(1, h.k + dt / HEAVE);
      const k = h.k * h.k * (3 - 2 * h.k);
      // (up over the side it lies on, and down onto its wheels)
      this.o.carry(h.id, { x: h.x, y: h.y0 + (h.y1 - h.y0) * k + 0.22 * Math.sin(k * Math.PI), z: h.z }, Q.slerpQuaternions(h.from, h.to, k));
      if (h.k >= 1) { this.o.hold(h.id, false); this.heave = null; }
      return;
    }
    if (this.digging > 0) {
      const c = this.o.car(), you = this.o.you();
      if (!c || !free || Math.hypot(c.x - you.x, c.z - you.z) > c.length / 2 + 2.5) { this.digging = 0; return; }
      if ((this.digging -= dt) <= 0) { this.o.freed(c.id); this.o.toast(CLEAR); }
      return;
    }
    if ((this.slow += dt) < 0.25) return;
    this.slow = 0;
    const c = this.o.car(), in2 = !!c && (c.bogged || c.sunk > 0.085) && c.up > 0.7;
    const lies = !!c && !c.driven && c.up < 0.5 && c.speed < 0.6 && free && isSandKind(this.o.model(c.id)?.model ?? "");
    this.o.prompt("right-it", lies ? { text: OVER, at: () => c!, r: c!.length / 2 + 1.1, act: () => this.right(c!) } : null);
    if (c?.driven) { if (c.bogged && this.told <= 0) { this.told = 45; this.o.toast(STUCK); } this.o.prompt("dig-out", null); return; }
    this.o.prompt("dig-out", in2 && free ? { text: DIG, at: () => c!, r: c!.length / 2 + 1.1, act: () => { this.digging = TAKES; this.o.dig(TAKES); this.o.prompt("dig-out", null); } } : null);
  }
  /** Onto its wheels, facing as near as may be the way it does now. */
  private right(c: ServiceCar): void {
    const from = this.o.turn(c.id);
    this.o.prompt("right-it", null);
    if (!from || !this.o.hold(c.id, true)) return;
    F.set(0, 0, 1).applyQuaternion(from);
    const yaw = Math.hypot(F.x, F.z) > 0.2 ? Math.atan2(F.x, F.z) : c.yaw;
    this.heave = { id: c.id, k: 0, from, to: new THREE.Quaternion().setFromAxisAngle(UP, yaw), x: c.x, z: c.z, y0: c.y, y1: this.o.ground(c.x, c.z) + 0.12 };
    this.o.dig(HEAVE);
  }
}
