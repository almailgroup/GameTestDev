import { touchFirst } from "./device";

/**
 * What became of the last visits, on a phone. One that runs out of memory closes the page without a word, and the page
 * can't tell of it: so what's being loaded is noted as it goes, and leaving by oneself is noted too. A note that says
 * neither that it was left nor that it was behind another page is a page that was closed on. Each time that happens the
 * next visit does without a little more, till there's one that holds; `?report=1` shows the notes without the game.
 */
export interface Visit { /** where it had got to */ step: string; /** ms since 1970: began, and last known to be alive */ from: number; at: number; /** still in front as far as is known */ open: boolean; /** how much it did without: 0 nothing … 3 */ level: number }
interface Notes { visits: Visit[]; level: number; till: number }
type Store = Pick<Storage, "getItem" | "setItem">;

const KEY = "nation965.visits";
/** how long a phone goes on doing without, ms */
export const LIGHTER_FOR = 7 * 24 * 3600e3;
export const MOST = 3;
/** what's left out, from which level on (the names are the page's own options: `&jets=0`) */
const SPARED = { jets: 2, planes: 2, terminal: 2, boats: 2, fartowns: 2, infra: 3, far: 3, rooms: 3, signs: 3, flora: 3 } as const;
export type Spared = keyof typeof SPARED;

/** The notes as they were left: the newest visit last. */
export function readNotes(store: Store | null): Notes {
  try {
    const n = JSON.parse(store?.getItem(KEY) ?? "null") as Partial<Notes> | null;
    const visits = (Array.isArray(n?.visits) ? n.visits : []).filter(v => typeof v?.step === "string" && typeof v.at === "number" && typeof v.from === "number").slice(-5);
    return { visits, level: Math.max(0, Math.min(MOST, Math.floor(Number(n?.level)) || 0)), till: Number(n?.till) || 0 };
  } catch { return { visits: [], level: 0, till: 0 }; }
}

export class LastStart {
  /** where the last visit was when the phone closed it, if it did */
  readonly stopped: string | null = null;
  /** how much this visit does without */
  readonly level: number = 0;
  private readonly visit: Visit;
  private readonly notes: Notes;

  constructor(private readonly store: Store | null, private readonly now: () => number = Date.now, phone = true) {
    const n = this.notes = readNotes(store), t = now(), was = n.visits[n.visits.length - 1];
    if (phone) {
      if (n.level && !(n.till > t && n.till < t + 2 * LIGHTER_FOR)) { n.level--; n.till = t + LIGHTER_FOR; }
      if (was?.open === true) { this.stopped = was.step.slice(0, 60); n.level = Math.min(MOST, Math.max(n.level, was.level || 0) + 1); n.till = t + LIGHTER_FOR; }
      this.level = n.level;
    }
    this.visit = { step: "opening", from: t, at: t, open: true, level: this.level };
    n.visits = [...n.visits.slice(-4), this.visit];
    this.save();
  }

  get light(): boolean { return this.level > 0; }
  /** this visit does without that */
  spares(what: Spared): boolean { return this.level >= SPARED[what]; }
  /** it's got to this */
  step(step: string): void { if (step === this.visit.step) return; this.visit.step = step; this.alive(); }
  /** it's still there */
  alive(): void { this.visit.at = this.now(); this.save(); }
  /** the page is in front (true), or was left or put behind (false): closed then, it's nobody's fault */
  inFront(yes: boolean): void { if (yes === this.visit.open) return; this.visit.open = yes; this.alive(); }

  private save(): void { try { this.store?.setItem(KEY, JSON.stringify(this.notes)); } catch { /* (no room, or not allowed) */ } }
}

const browser = (): Store | null => { try { return localStorage; } catch { return null; } };
let mine: LastStart | null = null;
/** This visit's, with the page's comings and goings followed. */
export function lastStart(): LastStart {
  if (mine) return mine;
  const l = mine = new LastStart(browser(), Date.now, touchFirst());
  if (!touchFirst()) return l;
  window.addEventListener("pagehide", () => l.inFront(false));
  window.addEventListener("pageshow", () => l.inFront(!document.hidden));
  document.addEventListener("visibilitychange", () => l.inFront(!document.hidden));
  setInterval(() => { if (!document.hidden) l.alive(); }, 2000);
  return l;
}

/** `?report=1`: the notes, in words, in place of the game */
export const wantsReport = (search = location.search): boolean => new URLSearchParams(search).get("report") === "1";
export function report(store: Store | null = browser()): string {
  const n = readNotes(store), two = (v: number) => String(v).padStart(2, "0");
  const lines = n.visits.map(v => { const d = new Date(v.from); return `${d.getDate()}/${d.getMonth() + 1} ${two(d.getHours())}:${two(d.getMinutes())}  level ${v.level}  ${v.open ? "CLOSED BY THE PHONE" : "left"} after ${Math.round((v.at - v.from) / 1000)} s at: ${v.step}`; });
  return [`Nation 965 report. Next start: level ${n.level}`, ...(lines.length ? lines : ["no visits noted yet"]), `${screen.width}×${screen.height} at ${devicePixelRatio}, ${/OS (\d+[_\d]*)/.exec(navigator.userAgent)?.[1]?.replace(/_/g, ".") ?? "?"}`].join("\n");
}
