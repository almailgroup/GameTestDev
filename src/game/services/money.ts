import { Bank } from "../../engine/phone/bank";
import type { Notices } from "./notices";
import type { ServiceSave } from "./save";
import { num, obj } from "./save";
import { join, kd, T, type Text } from "./text";

/**
 * The one wallet every service pays from: the bank's current account. What's paid is known by a
 * reference ("food:12"), so nothing is ever charged twice, and nothing given back twice or beyond
 * what was paid. An order is paid when it's placed and given back if it's called off.
 */
export interface Movement { at: number; text: Text; fils: number; kind: "in" | "out" | "transfer" }

export const BANK_NAME = T("Mandoos Bank", "بنك المندوس");
/** the instant transfer between people, and the card */
export const TRANSFER_NAME = T("Tarrish", "طرّش");
export const CARD_NAME = T("Khardah card", "بطاقة خردة");
/** steps offered for an amount (fils), rather than typing it */
export const STEPS = [1_000, 5_000, 10_000, 25_000, 50_000, 100_000];

export class Money {
  version = 0;
  private readonly refs: { next: number };

  constructor(readonly bank: Bank, private readonly save: ServiceSave, private readonly notices: Notices) {
    this.refs = save.part({ name: "money", fresh: () => ({ next: 1 }), mend: raw => ({ next: num(obj(raw).next, 1, 1) }) });
    // (the other half of the save lost, and the bank's not: no reference it has seen is given out again)
    for (const t of bank.state.txns) { const n = Number(t.ref?.split(":")[1]); if (n >= this.refs.next) this.refs.next = n + 1; }
  }

  /** fils in the current account, and in savings */
  get balance(): number { return this.bank.state.balances.current; }
  get savings(): number { return this.bank.state.balances.savings; }

  history(most = 40): Movement[] {
    return this.bank.state.txns.slice(0, most).map(t => ({ at: t.at, text: T(t.label, t.ar ?? t.label), fils: t.fils, kind: t.kind }));
  }

  /** A reference never used before ("food:12"). */
  ref(kind: string): string { const r = `${kind}:${this.refs.next++}`; this.save.touch(); return r; }

  /** Pay by card. Null if it's paid (now, or already under this reference); otherwise why not. */
  pay(ref: string, what: Text, fils: number): Text | null {
    const r = this.bank.charge(ref, what.en, what.ar, Math.round(fils));
    if (r === "short") return T("Not enough in your account", "الرصيد ما يكفي");
    if (r === "ok") this.version++;
    return null;
  }

  /** Give back a payment, or part of one. Returns how much went back. */
  refund(ref: string, what: Text, fils = Infinity): number {
    const back = this.bank.giveBack(ref, `Refund: ${what.en}`, `استرجاع: ${what.ar}`, fils);
    if (back) this.version++;
    return back;
  }

  paid(ref: string): number { return this.bank.hasPaid(ref); }

  /** A fine: it's taken even if there isn't enough. */
  charge(ref: string, what: Text, fils: number): void {
    if (this.bank.charge(ref, what.en, what.ar, Math.round(fils), true) === "ok") this.version++;
  }

  /** Money in, once for each reference. */
  earn(ref: string, what: Text, fils: number, tell = true): boolean {
    if (!this.bank.receive(ref, what.en, what.ar, Math.round(fils))) return false;
    this.version++;
    if (tell) this.notices.post({ app: "money", title: join(T("Received ", "وصلك "), kd(fils)), text: what, loud: false });
    return true;
  }

  /** An instant transfer to someone (`id`: who they are in people.ts, if they're there). Null when it's gone. */
  send(to: Text, fils: number, id?: string): Text | null {
    if (!(fils > 0)) return T("Choose an amount", "اختر المبلغ");
    const no = this.pay(this.ref("send"), T(`Sent to ${to.en}`, `تحويل إلى ${to.ar}`), fils);
    if (!no && id) this.onSent?.(id, fils);
    return no;
  }
  /** somebody in the phone's been sent money (they'll say thank you: messages.ts) */
  onSent: ((id: string, fils: number) => void) | null = null;

  /** Between your own accounts. */
  move(from: "current" | "savings", fils: number): Text | null {
    const no = this.bank.transfer(from, Math.round(fils));
    if (!no) { this.version++; return null; }
    return fils > 0 ? T("Not enough in that account", "الرصيد ما يكفي") : T("Choose an amount", "اختر المبلغ");
  }
}
