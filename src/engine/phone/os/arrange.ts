import type { AppCard, Group } from "../kit/app";

/** a place on the home screen: an app, or a folder of them */
export interface HomeItem { app?: AppCard; folder?: Group; apps?: AppCard[] }

/** apps on the first page (the weather stands above them), and on the next ones; in the dock */
export const FIRST = 9, NEXT = 12, DOCK = 4;
const ORDER: readonly Group[] = ["food", "transport", "money", "maps", "social", "tools"];

/**
 * Where the apps go: the dock's in the dock; while the rest fit on the first page, that's all there is.
 * With more, those that ask for a place on the first page have it, and the others are on the next, each kind
 * together; only if even that's too small are they put in a folder for each kind (one alone of its kind is just there).
 */
export function arrange(cards: readonly AppCard[]): { pages: HomeItem[][]; dock: AppCard[] } {
  const dock = cards.filter(c => c.dock).sort((a, b) => a.dock! - b.dock!).slice(0, DOCK);
  const kind = (c: AppCard) => ORDER.indexOf(c.group);
  const rest = cards.filter(c => !dock.includes(c)).sort((a, b) => (a.home ?? 99) - (b.home ?? 99) || kind(a) - kind(b) || (a.id < b.id ? -1 : 1));
  if (rest.length <= FIRST) return { pages: [rest.map(app => ({ app }))], dock };
  const first = rest.filter(c => c.home).slice(0, FIRST), left = rest.filter(c => !first.includes(c)), second: HomeItem[] = [];
  for (const g of ORDER) {
    const apps = left.filter(c => c.group === g);
    if (apps.length === 1 || left.length <= NEXT) second.push(...apps.map(app => ({ app }))); else if (apps.length) second.push({ folder: g, apps });
  }
  const pages = [first.map(app => ({ app }) as HomeItem)];
  for (let i = 0; i < second.length; i += NEXT) pages.push(second.slice(i, i + NEXT));
  return { pages: pages.filter(p => p.length), dock };
}
