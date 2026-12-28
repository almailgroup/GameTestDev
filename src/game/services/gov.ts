import type { Cars } from "./cars";
import { DAY } from "./clock";
import type { Fines } from "./fines";
import { num, obj } from "./save";
import { luckOf, Service, type Shared } from "./service";
import { join, T, type Text } from "./text";

/**
 * Your papers: an ID card, a driving licence, each car's papers, and what's waiting to be done.
 *
 * The ID's number can't be anybody's: a real one begins with 2 or 3 (the century of birth), then a
 * date; these begin with 9, and the month is 13 or more. The card is the game's own, not the state's.
 */
export interface Card { id: "civil" | "licence" | `car:${string}`; title: Text; name: Text; number: string; lines: { label: Text; value: Text }[]; /** something to do about it */ alert?: Text }

export class Gov extends Service {
  private readonly saved: { seed: number };

  constructor(s: Shared, private readonly cars: Cars, private readonly fines: Fines) {
    super(s);
    this.saved = s.save.part({ name: "gov", fresh: () => ({ seed: 1 + Math.floor(s.random() * 1e6) }), mend: raw => ({ seed: num(obj(raw).seed, 1, 1) }) });
  }

  private digits(n: number, of: string): string { let s = ""; for (let i = 0; i < n; i++) s += Math.floor(luckOf(this.saved.seed, of, i) * 10); return s; }
  get civil(): string { return `9${this.digits(2, "y")}${13 + Math.floor(luckOf(this.saved.seed, "m") * 80)}${this.digits(7, "n")}`; }

  /** (the player has no name of their own in the game) */
  private get you(): Text { return T("Resident of Nation 965", "من أهل نيشن ٩٦٥"); }

  cards(): Card[] {
    const until = (days: number): Text => (days > 0 ? T(`${days} days`, `${days} يوم`) : T("Run out", "منتهي"));
    const out: Card[] = [
      { id: "civil", title: T("Civil ID", "البطاقة المدنية"), name: this.you, number: this.civil, lines: [{ label: T("Lives in", "السكن"), value: T("Salmiya", "السالمية") }, { label: T("Blood group", "فصيلة الدم"), value: T("O+", "O+") }, { label: T("Card", "البطاقة"), value: T("A game's card, not a real one", "بطاقة لعبة، مو حقيقية") }] },
      { id: "licence", title: T("Driving licence", "رخصة القيادة"), name: this.you, number: `X${this.digits(6, "l")}`, lines: [{ label: T("For", "النوع"), value: T("Private cars", "خصوصي") }, { label: T("Unpaid fines", "مخالفات غير مدفوعة"), value: T(String(this.fines.tickets().filter(t => !t.paid).length), String(this.fines.tickets().filter(t => !t.paid).length)) }] },
    ];
    for (const p of this.fines.papers()) {
      out.push({ id: `car:${p.car}`, title: T("Vehicle papers", "دفتر السيارة"), name: p.name, number: p.plate, lines: [{ label: T("Good for", "صالح لمدة"), value: until(p.days) }], ...(p.days <= 3 ? { alert: T("Renew it", "جدد الدفتر") } : {}) });
    }
    return out;
  }

  /** What's waiting to be seen to, if anything. */
  notices(): { text: Text; about: "fines" | "papers" }[] {
    const out: { text: Text; about: "fines" | "papers" }[] = [], unpaid = this.fines.tickets().filter(t => !t.paid).length;
    if (unpaid) out.push({ about: "fines", text: unpaid === 1 ? T("One fine to pay", "عليك مخالفة") : T(`${unpaid} fines to pay`, unpaid === 2 ? "عليك مخالفتين" : `عليك ${unpaid} ${unpaid <= 10 ? "مخالفات" : "مخالفة"}`) });
    for (const p of this.fines.papers()) if (p.days * DAY <= 3 * DAY) out.push({ about: "papers", text: join(p.name, T(": registration to renew", ": الدفتر يبيله تجديد")) });
    return out;
  }
  /** how many cars are in your name */
  get owned(): number { return this.cars.mine().filter(c => !c.hired).length; }
}
