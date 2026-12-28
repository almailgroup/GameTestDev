/**
 * The banking app's money: two accounts in Kuwaiti dinars, and what's happened to them. Amounts are
 * whole fils (1 dinar = 1000 fils) so sums are exact. Kept on this device between visits.
 *
 * Everything the phone's services charge goes through `charge` and `giveBack`, each with a reference
 * of its own ("food:12"): the same reference is only ever charged once and given back once.
 */
export type AccountId = "current" | "savings";

export interface Txn {
  /** when, ms since 1970 */
  at: number;
  /** what it was ("Salary", "Sent to Fatima") */
  label: string;
  /** fils: + in, - out */
  fils: number;
  account: AccountId;
  kind: "in" | "out" | "transfer";
  /** a service's own mark for it: charged once, given back once */
  ref?: string;
  /** the same in Arabic, where a service wrote it */
  ar?: string;
}

export interface BankState {
  balances: Record<AccountId, number>;
  txns: Txn[];
  /** services' payments still open to being given back: reference → fils paid, less what's gone back */
  paid?: Record<string, number>;
}

/** how many movements are kept */
const KEEP = 200;

export const CONTACTS = ["Umm Khalid", "Abu Nasser", "Noura", "Bu Salem", "Reem", "Khaled"] as const;
export const ACCOUNT_NAMES: Record<AccountId, string> = { current: "Current account", savings: "Savings account" };

const KEY = "gametestdev.bank.v1";
const DAY = 86400000;

export function freshBank(now = Date.now()): BankState {
  return {
    balances: { current: 1_250_500, savings: 3_500_000 },
    txns: [
      { at: now - 2 * 3600000, label: "Coffee", fils: -1_750, account: "current", kind: "out" },
      { at: now - 0.6 * DAY, label: "Fuel", fils: -6_500, account: "current", kind: "out" },
      { at: now - 1.2 * DAY, label: "Groceries", fils: -24_350, account: "current", kind: "out" },
      { at: now - 2.4 * DAY, label: "Restaurant", fils: -18_250, account: "current", kind: "out" },
      { at: now - 4 * DAY, label: "Salary", fils: 850_000, account: "current", kind: "in" },
      { at: now - 6 * DAY, label: "Phone bill", fils: -12_000, account: "current", kind: "out" },
    ],
  };
}

/** "1,250.500" (no currency: the app puts "KWD" beside it) */
export function formatKwd(fils: number): string {
  const sign = fils < 0 ? "−" : "";
  const a = Math.abs(fils);
  const whole = Math.floor(a / 1000), part = a % 1000;
  return `${sign}${String(whole).replace(/\B(?=(\d{3})+$)/g, ",")}.${String(part).padStart(3, "0")}`;
}

/** Typed digits ("12.5") to fils, or null if not an amount (at most 3 decimals). */
export function parseKwd(text: string): number | null {
  if (!/^\d{1,7}(\.\d{0,3})?$/.test(text)) return null;
  const [w, f = ""] = text.split(".");
  return Number(w) * 1000 + Number(f.padEnd(3, "0"));
}

/** each storage's one state: the phone's screen and the services each have a Bank, and it's the same money */
const shared = new WeakMap<object, BankState>();

export class Bank {
  constructor(private readonly store: Storage | null = typeof localStorage === "undefined" ? null : localStorage) {
    if (!this.store) this.own = freshBank();
    else if (!shared.has(this.store)) shared.set(this.store, this.load() ?? freshBank());
  }

  private own: BankState | null = null;
  get state(): BankState { return this.own ?? shared.get(this.store!)!; }
  set state(s: BankState) { if (this.store) shared.set(this.store, s); else this.own = s; }

  private load(): BankState | null {
    try {
      const s = JSON.parse(this.store?.getItem(KEY) ?? "null") as BankState | null;
      if (s && Number.isSafeInteger(s.balances?.current) && Number.isSafeInteger(s.balances.savings) && Array.isArray(s.txns)) {
        const p = s.paid;
        s.paid = p && typeof p === "object" && !Array.isArray(p) ? Object.fromEntries(Object.entries(p).filter(([, f]) => Number.isSafeInteger(f) && f >= 0)) : {};
        return s;
      }
    } catch { /* start afresh */ }
    return null;
  }

  private save(): void {
    try { this.store?.setItem(KEY, JSON.stringify(this.state)); } catch { /* storage full or off */ }
  }

  get total(): number {
    return this.state.balances.current + this.state.balances.savings;
  }

  /** Send money to someone from the current account. Returns an error to show, or null. */
  send(to: string, fils: number): string | null {
    if (!(fils > 0)) return "Enter an amount";
    if (fils > this.state.balances.current) return "Not enough in your current account";
    this.state.balances.current -= fils;
    this.state.txns.unshift({ at: Date.now(), label: `Sent to ${to}`, fils: -fils, account: "current", kind: "out" });
    this.save();
    return null;
  }

  /** Move money between your accounts. Returns an error to show, or null. */
  transfer(from: AccountId, fils: number): string | null {
    const to: AccountId = from === "current" ? "savings" : "current";
    if (!(fils > 0)) return "Enter an amount";
    if (fils > this.state.balances[from]) return `Not enough in your ${ACCOUNT_NAMES[from].toLowerCase()}`;
    this.state.balances[from] -= fils;
    this.state.balances[to] += fils;
    this.state.txns.unshift({ at: Date.now(), label: `To ${ACCOUNT_NAMES[to].toLowerCase()}`, fils: -fils, account: from, kind: "transfer" });
    this.save();
    return null;
  }

  /** Has this reference been charged (and not all given back)? */
  hasPaid(ref: string): number { return this.state.paid?.[ref] ?? 0; }

  /**
   * Take a service's price from the current account, once for each reference: asked again it's done
   * already, and nothing more goes. `owed`: a fine, which may take the account below nothing.
   */
  charge(ref: string, label: string, ar: string, fils: number, owed = false): "ok" | "done" | "short" {
    const paid = (this.state.paid ??= {});
    if (ref in paid) return "done";
    if (!Number.isSafeInteger(fils) || fils < 0) return "short";
    if (!owed && fils > this.state.balances.current) return "short";
    this.state.balances.current -= fils;
    paid[ref] = fils;
    if (fils) this.note({ at: Date.now(), label, ar, ref, fils: -fils, account: "current", kind: "out" });
    this.save();
    return "ok";
  }

  /** Give back a charge, all of it or `fils` of it; never more than was paid, however often it's asked. Returns what went back. */
  giveBack(ref: string, label: string, ar: string, fils = Infinity): number {
    const paid = this.state.paid ?? {}, back = Math.min(paid[ref] ?? 0, Math.max(0, Math.round(fils)));
    if (!(back > 0)) return 0;
    paid[ref]! -= back;
    this.state.balances.current += back;
    this.note({ at: Date.now(), label, ar, ref, fils: back, account: "current", kind: "in" });
    this.save();
    return back;
  }

  /** Money coming in (a job's pay, a car sold), once for each reference. */
  receive(ref: string, label: string, ar: string, fils: number): boolean {
    const key = `in:${ref}`, paid = (this.state.paid ??= {});
    if (key in paid || !Number.isSafeInteger(fils) || fils <= 0) return false;
    paid[key] = 0;
    this.state.balances.current += fils;
    this.note({ at: Date.now(), label, ar, ref, fils, account: "current", kind: "in" });
    this.save();
    return true;
  }

  private note(t: Txn): void {
    this.state.txns.unshift(t);
    if (this.state.txns.length > KEEP) this.state.txns.length = KEEP;
    // (references are numbered upward and never used again: the oldest needn't be kept for ever)
    const paid = this.state.paid, keys = paid ? Object.keys(paid) : [];
    if (paid && keys.length > KEEP * 3) for (const k of keys.slice(0, keys.length - KEEP * 2)) delete paid[k];
  }

  reset(): void {
    this.state = freshBank();
    this.save();
  }
}
