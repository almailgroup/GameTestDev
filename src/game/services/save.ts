/**
 * What the services remember between visits: one entry in this browser's storage, a part for each
 * service. A part that's missing, from an older version or spoiled is put right or begun afresh by
 * the service itself, and never takes the others down with it.
 */
export const SAVE_KEY = "nation965.services.v1";
const VERSION = 1;
/** real seconds between writes at most */
const EVERY = 2;

export interface Part<S> {
  name: string;
  fresh: () => S;
  /** What was saved (anything at all), made into a good state; null: begin afresh. */
  mend: (raw: unknown) => S | null;
}

type Raw = Record<string, unknown>;
const isObject = (x: unknown): x is Raw => typeof x === "object" && x !== null && !Array.isArray(x);

export class ServiceSave {
  private readonly parts = new Map<string, () => unknown>();
  private readonly was: Raw;
  private dirty = false;
  private wait = 0;

  constructor(private readonly store: Pick<Storage, "getItem" | "setItem"> | null) {
    let raw: unknown = null;
    try { raw = JSON.parse(store?.getItem(SAVE_KEY) ?? "null"); } catch { /* spoiled: afresh */ }
    this.was = isObject(raw) && isObject(raw.parts) ? raw.parts : {};
  }

  /** A service's own part of the save: its state as it was, or new. The object given is the one saved from then on. */
  part<S extends object>(p: Part<S>): S {
    let s: S | null = null;
    try { if (p.name in this.was) s = p.mend(this.was[p.name]); } catch { /* it couldn't be made sense of */ }
    const state = s ?? p.fresh();
    this.parts.set(p.name, () => state);
    return state;
  }

  /** Something changed: written soon. */
  touch(): void { this.dirty = true; }

  tick(dt: number): void {
    if (!this.dirty) return;
    this.wait -= dt;
    if (this.wait <= 0) this.write();
  }

  /** Write it now (the page is closing). */
  write(): void {
    if (!this.dirty) return;
    this.dirty = false;
    this.wait = EVERY;
    // (a part nobody has asked for this time stays as it was)
    const parts: Raw = { ...this.was };
    for (const [name, state] of this.parts) parts[name] = state();
    try { this.store?.setItem(SAVE_KEY, JSON.stringify({ v: VERSION, parts })); } catch { /* storage full or off: this visit only */ }
  }
}

// ---- small checks for `mend` ------------------------------------------------------------------------

export const num = (x: unknown, or: number, min = -Infinity, max = Infinity): number =>
  typeof x === "number" && Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : or;
export const str = (x: unknown, or: string): string => (typeof x === "string" ? x : or);
export const bool = (x: unknown, or: boolean): boolean => (typeof x === "boolean" ? x : or);
export const list = <A>(x: unknown, each: (x: Record<string, unknown>) => A | null): A[] =>
  Array.isArray(x) ? x.flatMap(e => { if (!isObject(e)) return []; const a = each(e); return a === null ? [] : [a]; }) : [];
export const obj = (x: unknown): Record<string, unknown> => (isObject(x) ? x : {});
