import type { Services } from "../../../../game/services/index";
import { PEOPLE } from "../../../../game/services/people";
import { ACCOUNT_NAMES, parseKwd, type AccountId, type Bank, type Txn } from "../../bank";
import { app, appIcon, both, card, cell, clock, col, date, dinars, face, FEEL, gap, group, grouped, iconButton, money, Moving, note, numberPad, row, spot, spring, steady, text, theme, words, type App, type ArtName, type Node, type Page, type PageDef, type Words } from "../../kit/index";

/**
 * Mandoos, the bank: what there is, what's come and gone, send to a person, move between one's own two
 * accounts. The money itself is `Bank` (engine/phone/bank.ts), the same the rest of the game pays with:
 * what the other apps took and gave back is in its list, each with that app's icon.
 */
const ACCOUNTS: Record<AccountId, Words> = { current: both("Current account", "الحساب الجاري"), savings: both("Savings account", "حساب التوفير") };
/** (where there's an amount beside it) */
const SHORT: Record<AccountId, Words> = { current: both("Current", "الجاري"), savings: both("Savings", "التوفير") };
const LABELS: Record<string, string> = { Coffee: "قهوة", Fuel: "بنزين", Groceries: "بقالة", Restaurant: "مطعم", Salary: "الراتب", "Phone bill": "فاتورة الهاتف", "To savings account": "إلى حساب التوفير", "To current account": "إلى الحساب الجاري" };
/** what a payment was, as `Bank` keeps it (in English), for the page */
function label(t: Txn): Words {
  const to = /^Sent to (.+)$/.exec(t.label), who = to && PEOPLE.find(p => p.name.en === to[1]);
  return both(t.label, who ? `تحويل إلى ${who.name.ar}` : t.ar ?? LABELS[t.label] ?? t.label);
}
/** which app a payment was made in, by its reference ("food:12") */
const FROM: Record<string, ArtName> = { food: "pot", coffee: "glass", grocery: "basket", taxi: "taxi", winch: "hook", car: "jeep", rent: "jeep", sold: "jeep", bring: "jeep", fine: "park", park: "park", reg: "park", ticket: "ticket", job: "hand", gear: "hand", swap: "hand", gift: "chat", debt: "chat" };
/** (its name has the whole line: the amount is under it, by the day) */
function movement(t: Txn): Node {
  const from = FROM[t.ref?.split(":")[0] ?? ""], sent = /^Sent to (.+)$/.exec(t.label), who = sent && PEOPLE.find(p => p.name.en === sent[1]);
  const w = label(t), lead = from ? appIcon(from, 40) : who ? face(who.name, 40) : spot(t.kind === "in" ? "plus" : t.kind === "transfer" ? "swap" : "minus", t.kind === "in" ? "good" : "soft", 40);
  return row({ pad: [14, 10], gap: 13, h: 72, name: w }, lead, col({ grow: 1, gap: 1 }, text(w, { weight: 600, lines: 1 }),
    row({ gap: 8, spread: "between" }, note(day(t.at), { lines: 1 }), text(`${t.fils > 0 ? "+" : ""}${money(t.fils)}`, { weight: 650, ink: t.fils > 0 ? "good" : "ink", size: 18, lines: 1 }))));
}
const say2 = (w: Words): string => (typeof w === "string" ? w : w.ar);
function day(t: number): Words {
  const d = new Date(t), now = new Date();
  if (d.toDateString() === now.toDateString()) return both("Today", "اليوم");
  if (new Date(now.getTime() - 86400000).toDateString() === d.toDateString()) return both("Yesterday", "أمس");
  return date(d);
}
const ERRORS: Record<string, string> = { "Enter an amount": "أدخل المبلغ", "Not enough in your current account": "الرصيد غير كافٍ في الحساب الجاري", "Not enough in your savings account": "الرصيد غير كافٍ في حساب التوفير" };
export default app((app: App) => {
  const bank = app.use<Bank>("bank"), hour = () => app.use<{ hour(): number }>("phone").hour();
  /** (the services come a moment after the game: till then the bank does what it can by itself) */
  const services = () => (app.has("services") ? app.use<Services>("services") : null);
  let seen = 0, last = bank.state.txns[0];

  const home: PageDef = {
    title: () => { const h = hour(); return h < 12 ? both("Good morning", "صباح الخير") : h < 18 ? both("Good afternoon", "مساء الخير") : both("Good evening", "مساء الخير"); },
    shown: p => { services()?.notices.seen("money"); p.refresh(); },
    // (something's paid, or comes in, while it's looked at)
    watch: () => [{ get version() { if (bank.state.txns[0] !== last) { last = bank.state.txns[0]; seen++; } return seen; } }],
    build: page => {
      const s = bank.state, white = theme.on;
      return col({ gap: 14 },
        card({ bg: "accent", pad: [18, 16], gap: 4 },
          text(both("Total balance", "إجمالي الرصيد"), { ink: white, size: "note", weight: 600 }), text(dinars(bank.total), { ink: white, size: 33, weight: 700, lines: 1 }), gap(6),
          ...(["current", "savings"] as const).map(a => row({ spread: "between" }, text(ACCOUNTS[a], { ink: white, size: "note" }), text(money(s.balances[a]), { ink: white, size: "note", weight: 700 })))),
        group(cell(both("My accounts", "بين حساباتي"), { lead: "swap", more: true, on: () => page.push(move()) })),
        text(both("Recent", "آخر العمليات"), { weight: 700, size: 20, pad: [4, 4, 0, 4] }),
        group(...s.txns.slice(0, 14).map(movement)));
    },
    action: page => ({ label: both("Send money", "تحويل إلى شخص"), on: () => page.push(people) }),
  };

  const people: PageDef = {
    title: both("Send to", "تحويل إلى"),
    build: page => group(...PEOPLE.map(p => cell(p.name, { key: `to-${p.id}`, lead: face(p.name), note: p.job, on: () => page.push(amount({
      from: "current", to: p.name, title: both(`To ${p.name.en}`, `إلى ${p.name.ar}`), yes: both("Send", "إرسال"), done: both(`Sent to ${p.name.en}`, `أُرسلت إلى ${p.name.ar}`),
      act: f => { const s = services(); return s && f > 0 && f <= bank.state.balances.current ? s.money.send(p.name, f, p.id) : bank.send(p.name.en, f); },
    })) }))),
  };

  function move(): PageDef {
    let from: AccountId = "current";
    const other = () => (from === "current" ? "savings" : "current") as AccountId;
    return {
      title: both("My accounts", "حساباتي"),
      tabs: page => ({ names: [both("To savings", "إلى التوفير"), both("To current", "إلى الجاري")], at: from === "current" ? 0 : 1, go: i => { from = i ? "savings" : "current"; page.refresh(); } }),
      build: () => col({}, group(cell(SHORT[from], { note: both("From", "من"), end: money(bank.state.balances[from]) }), cell(SHORT[other()], { note: both("To", "إلى"), end: money(bank.state.balances[other()]) }))),
      action: page => ({ label: both("Choose amount", "اختر المبلغ"), on: () => { const f = from, to = ACCOUNT_NAMES[other()]; page.push(amount({ from: f, to: ACCOUNTS[other()], title: both(`To ${to.split(" ")[0]!.toLowerCase()}`, `إلى ${say2(ACCOUNTS[other()]).split(" ")[1]}`), yes: both("Transfer", "تحويل"), act: x => bank.transfer(f, x), done: both("Transferred", "تم التحويل") })); } }),
    };
  }

  /** How much: with steps of a dinar, or typed on the pad (only ever what's still an amount: 7 digits, 3 after the point). */
  function amount(o: { from: AccountId; to: Words; title: Words; yes: Words; act: (fils: number) => Words | null; done: Words }): PageDef {
    let typed = "", error: Words | null = null, wrong = 0;
    const fils = () => parseKwd(typed.endsWith(".") ? typed.slice(0, -1) : typed) ?? 0;
    const set = (s: string, page: Page) => { if (s === "" || parseKwd(s) !== null) typed = s; error = null; page.refresh(); };
    const step = (d: number, page: Page) => { const f = Math.max(0, Math.min(9_999_999_000, fils() + d * 1000)); set(f ? (f % 1000 ? (f / 1000).toFixed(3) : String(f / 1000)) : "", page); };
    const key = (k: string, page: Page) => set(k === "<" ? typed.slice(0, -1) : k === "." ? (typed.includes(".") ? typed : `${typed || "0"}.`) : typed === "0" ? k : typed + k, page);
    return {
      title: o.title, fixed: true,
      build: page => {
        const [w = "0", f] = typed.split("."), whole = grouped(Number(w || 0)) + (f !== undefined ? `.${f}` : ""), ghost = f === undefined ? ".000" : "0".repeat(3 - f.length);
        return col({ grow: 1 },
          note(both(`${say2en(ACCOUNTS[o.from])}: ${money(bank.state.balances[o.from])}`, `${say2(ACCOUNTS[o.from])}: ${money(bank.state.balances[o.from])}`), { side: "center" }),
          row({ gap: 6, h: 74 }, iconButton("minus", both("One less", "أقل بدينار"), () => step(-1, page), { bg: "well", off: !fils(), key: "less" }),
            new Moving({ grow: 1, h: 60, key: "amount" }, wrong, (b, width, _h, v) => {
              const t = wrong - v, x = width / 2 + Math.sin(t * 15) * 10 * t, size = whole.length > 7 ? 30 : 40, all = steady(whole + ghost, size, 700), one = steady(whole, size, 700);
              words(b, whole, x - all / 2, 5, size, 700, error ? theme.bad : typed ? theme.ink : theme.faint);
              words(b, ghost, x - all / 2 + one, 5, size, 700, theme.faint);
            }, { time: 0.5, damp: 1 }),
            iconButton("plus", both("One more", "أكثر بدينار"), () => step(1, page), { bg: "well", key: "more" })),
          error ? note(typeof error === "string" ? both(error, ERRORS[error] ?? error) : error, { ink: "bad", weight: 650, side: "center", lines: 1 }) : note(both("KD", "دينار كويتي"), { side: "center" }),
          spring(), numberPad(k => key(k, page)));
      },
      action: page => ({ label: o.yes, on: () => {
        const f = fils(), e = o.act(f);
        if (e) { error = e; wrong++; page.refresh(); return; }
        page.push(done(o.done, f));
      } }),
    };
  }

  function done(what: Words, fils: number): PageDef {
    const when = both(`${say2en(day(Date.now()))}, ${clock(hour())}`, `${say2(day(Date.now()))}، ${clock(hour())}`);
    return {
      fixed: true, back: page => { page.first(); return true; },
      build: () => col({ grow: 1, align: "center", spread: "center", gap: 10 },
        new Moving({ w: 104, h: 104, key: "tick" }, 1, (b, w, _h, v) => {
          b.box(w / 2 * (1 - v), w / 2 * (1 - v), w * v, w * v, (w / 2) * v, theme.good);
          const a = Math.min(1, Math.max(0, v * 1.8 - 0.5)), c = Math.min(1, Math.max(0, v * 2.200 - 1.200));
          if (a > 0) b.line(32, 54, 32 + 14 * a, 54 + 14 * a, 8, 0xffffffff);
          if (c > 0) b.line(46, 68, 46 + 27 * c, 68 - 30 * c, 8, 0xffffffff);
        }, FEEL.lively, 0),
        gap(6), text(dinars(fils), { size: 32, weight: 700, side: "center" }), text(what, { weight: 600, side: "center" }), note(when, { side: "center" })),
      action: page => ({ label: both("Done", "تم"), on: () => page.first() }),
    };
  }
  return home;
});
const say2en = (w: Words): string => (typeof w === "string" ? w : w.en);
