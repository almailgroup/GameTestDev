/**
 * The banking app's money: two accounts in Kuwaiti dinars, and what's happened to them. Amounts are
 * whole fils (1 dinar = 1000 fils) so sums are exact. Kept on this device between visits.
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
}

export interface BankState {
  balances: Record<AccountId, number>;
  txns: Txn[];
}

export const CONTACTS = ["Fatima Al-Sabah", "Yousef Al-Mutairi", "Noura Al-Kandari", "Abdullah Al-Ajmi", "Mariam Al-Rashidi", "Khaled Al-Enezi"] as const;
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
  return `${sign}${whole.toLocaleString("en-US")}.${String(part).padStart(3, "0")}`;
}

/** Typed digits ("12.5") to fils, or null if not an amount (at most 3 decimals). */
export function parseKwd(text: string): number | null {
  if (!/^\d{1,7}(\.\d{0,3})?$/.test(text)) return null;
  const [w, f = ""] = text.split(".");
  return Number(w) * 1000 + Number(f.padEnd(3, "0"));
}

export class Bank {
  state: BankState;

  constructor(private readonly store: Storage | null = typeof localStorage === "undefined" ? null : localStorage) {
    this.state = this.load() ?? freshBank();
  }

  private load(): BankState | null {
    try {
      const s = JSON.parse(this.store?.getItem(KEY) ?? "null") as BankState | null;
      if (s && typeof s.balances?.current === "number" && Array.isArray(s.txns)) return s;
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

  reset(): void {
    this.state = freshBank();
    this.save();
  }
}
