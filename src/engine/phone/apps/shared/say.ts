import type { Services } from "../../../../game/services/index";
import type { Text } from "../../../../game/services/text";
import { both, button, card, col, gap, icon, note, row, say, text, type App, type IconName, type Page, type Words } from "../../kit/index";

/** Small pieces the apps of this folder's neighbours share: how a "no" is told, how the last thing that happened is. */

/** what the bank says when there isn't enough (services/money.ts) */
const SHORT = "Not enough in your account";

/** A service said no: why, in a sheet, and what to do about it. */
export function wont(page: Page, why: Text): void {
  const short = why.en === SHORT;
  page.sheet({ title: why, build: (_s, close) => col({ gap: 12 },
    short && note(both("Move some from your savings, or choose something cheaper", "حوّل من التوفير، أو اختر شي أرخص"), { size: "body" }),
    gap(2),
    short && page.app.card.id !== "money" ? button(both("Open my bank", "افتح البنك"), () => { close(); page.app.open("money"); }, { first: true }) : null,
    button(both("OK", "حسناً"), close, { kind: short ? "soft" : "main" })) });
}

/** The last thing this app told, while it's news: a line at the top of its first page ("Enjoy!", "Order called off · Given back: 2.500 KD"). */
export function lately(app: App, s: Services, since: number, i: IconName = "check"): ReturnType<typeof card> | null {
  const n = s.notices.state.list.find(x => x.app === app.card.id);
  if (!n || n.id < since) return null;
  return row({ bg: "card", r: 20, pad: [16, 14], gap: 13 }, icon(i, "accent", 28), col({ grow: 1, gap: 1 }, text(n.title, { weight: 650 }), say(n.text) ? note(n.text) : null));
}
/** What's coming is coming: nothing more to do but look up. The main button of a page that waits, so that A pressed again puts the phone away and undoes nothing. */
export const ok = (app: App) => ({ label: both("OK", "حسناً"), on: () => app.away() });

/** the number the next thing told will have: what's told from now on is news */
export const fromNow = (s: Services): number => s.notices.state.next;

/** a big line of what matters most on a page, and what it is beside it: "4 min" · "Taxi" */
export const big = (w: Words, about?: Words, end?: Words) => row({ gap: 10, align: "end", spread: "between" }, col({ grow: 1, gap: 0 }, text(w, { size: "large", weight: 700, lines: 1 }), about !== undefined && note(about, { lines: 2 })), end !== undefined && text(end, { weight: 700, lines: 1, pad: [0, 0, 3, 0] }));
