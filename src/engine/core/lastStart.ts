/**
 * What became of the last visit. A phone that runs out of memory closes the page without a word, and the page can't
 * tell of it, so each step of the loading is noted as it begins; leaving by oneself is noted too. A note that says
 * neither "left" nor "in the background" is a page that was closed on: the next visits then start lighter.
 */
interface Note { step: string; at: number; open: boolean; lightTill: number }
type Store = Pick<Storage, "getItem" | "setItem">;

const KEY = "nation965.start";
/** how long a phone that was closed on starts lighter, ms */
export const LIGHTER_FOR = 3 * 24 * 3600e3;

export class LastStart {
  /** where the last visit was when the phone closed it, if it did */
  readonly stopped: string | null = null;
  /** this visit starts lighter */
  readonly light: boolean = false;
  private readonly note: Note;

  constructor(private readonly store: Store | null, private readonly now: () => number = Date.now) {
    let was: Partial<Note> | null = null;
    try { was = JSON.parse(store?.getItem(KEY) ?? "null") as Partial<Note> | null; } catch { /* (written by something else) */ }
    const t = now();
    let till = typeof was?.lightTill === "number" && was.lightTill < t + 2 * LIGHTER_FOR ? was.lightTill : 0;
    if (was?.open === true && typeof was.step === "string") { this.stopped = was.step.slice(0, 60); till = t + LIGHTER_FOR; }
    this.light = till > t;
    this.note = { step: "opening", at: t, open: true, lightTill: till };
    this.save();
  }

  /** the loading's got to this */
  step(step: string): void { if (step === this.note.step) return; this.note.step = step; this.note.at = this.now(); this.save(); }
  /** the page is in front (true), or was left or put behind (false): closed then, it's nobody's fault */
  inFront(yes: boolean): void { if (yes === this.note.open) return; this.note.open = yes; this.save(); }

  private save(): void { try { this.store?.setItem(KEY, JSON.stringify(this.note)); } catch { /* (no room, or not allowed) */ } }
}

let mine: LastStart | null = null;
/** This visit's, with the page's comings and goings followed. */
export function lastStart(): LastStart {
  if (mine) return mine;
  let store: Store | null = null;
  try { store = localStorage; } catch { /* (not allowed) */ }
  const l = mine = new LastStart(store);
  window.addEventListener("pagehide", () => l.inFront(false));
  window.addEventListener("pageshow", () => l.inFront(!document.hidden));
  document.addEventListener("visibilitychange", () => l.inFront(!document.hidden));
  return l;
}
