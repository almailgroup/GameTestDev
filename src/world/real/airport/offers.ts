/**
 * What you can have at Terminal 2's counters: a coffee or something to eat, paid for from the phone's wallet as
 * the delivery apps are, and the hospitality corners' cup and date, which nobody pays for.
 */
import type { TerminalData } from "./data";
import { toLocal, TURN } from "./frame";

/** what the phone's services do for it: pay (false: there isn't enough), and what food's good for */
export interface Purse { pay(en: string, ar: string, fils: number): boolean; have(what: "drink" | "snack" | "meal"): void; toast(t: string): void }
interface Ware { ask: string; en: string; ar: string; fils: number; what: "drink" | "snack" | "meal"; said: string }
const COFFEE: Ware = { ask: "buy a coffee (1.250 KD)", en: "Coffee, Terminal 2", ar: "قهوة، مبنى الركاب 2", fils: 1250, what: "drink", said: "A coffee, 1.250 KD" };
const SNACK: Ware = { ask: "buy a sandwich (1.750 KD)", en: "Sandwich, Terminal 2", ar: "ساندويتش، مبنى الركاب 2", fils: 1750, what: "snack", said: "A sandwich, 1.750 KD" };
const MEAL: Ware = { ask: "buy a meal (2.900 KD)", en: "Food court, Terminal 2", ar: "المطاعم، مبنى الركاب 2", fils: 2900, what: "meal", said: "A meal, 2.900 KD" };
const GUEST: Ware = { ask: "have a cup of qahwa and a date", en: "", ar: "", fils: 0, what: "drink", said: "Hayyak Allah: a cup of qahwa and a date, on the house" };
const wareOf = (kind: string, of: string): Ware | null => kind === "counter" ? of === "shop:snack" ? SNACK : /^shop:(cafe|arrcafe|coffee|gatecafe|kiosk1|kiosk2)$/.test(of) ? COFFEE : of.startsWith("food:") ? MEAL : null : kind === "browse" && of.startsWith("welcome") ? GUEST : null;

export class Offers {
  private readonly at: { u: number; v: number; y: number; yaw: number; ware: Ware }[] = [];
  private now: Ware | null = null; private rest = 0;
  constructor(data: Pick<TerminalData, "places">, private readonly purse: () => Purse | null, private readonly clock = (): number => performance.now()) {
    for (const p of data.places) { const ware = wareOf(p.kind, p.of); if (ware) this.at.push({ u: p.u, v: p.v, y: p.y, yaw: p.yaw, ware }); }
  }
  get count(): number { return this.at.length; }
  what(at: { x: number; y: number; z: number }, facing: { x: number; z: number }): string | null {
    this.now = null; if (this.clock() < this.rest || !this.purse()) return null;
    const [u, v] = toLocal(at.x, at.z);
    // (up at the counter and turned to it: `yaw` is how a customer stands there)
    for (const a of this.at) if (Math.abs(a.y - at.y) < 1.2 && Math.hypot(a.u - u, a.v - v) < 1.15 && Math.sin(a.yaw + TURN) * facing.x + Math.cos(a.yaw + TURN) * facing.z > 0.4) { this.now = a.ware; return a.ware.ask; }
    return null;
  }
  act(): void {
    const w = this.now, p = this.purse(); if (!w || !p) return;
    // (a moment before it asks again)
    this.rest = this.clock() + 6000; this.now = null;
    if (w.fils && !p.pay(w.en, w.ar, w.fils)) { p.toast("Not enough in your account"); return; }
    p.have(w.what); p.toast(w.said);
  }
}
