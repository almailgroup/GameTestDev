/**
 * What's in the player's pockets: a few things to use there and then, one of them to hand. A tap uses
 * that one; held, the four are shown and one's picked. More than fits stays in the bag (stuff.ts).
 */
export type PocketId = "water" | "snack" | "plaster" | "cap";
export const POCKETS: readonly PocketId[] = ["water", "snack", "plaster", "cap"];
export const ROOM: Readonly<Record<PocketId, number>> = { water: 4, snack: 3, plaster: 3, cap: 1 };
export interface PocketState { n: Record<PocketId, number>; hand: PocketId; /** the cap's on */ shaded: boolean }
export const POCKETS_FRESH = (): PocketState => ({ n: { water: 2, snack: 1, plaster: 1, cap: 1 }, hand: "water", shaded: false });

export class Pocket {
  constructor(readonly s: PocketState = POCKETS_FRESH()) {}
  has(id: PocketId): number { return this.s.n[id]; }
  /** Put some in; says how many went. */
  put(id: PocketId, n = 1): number { const k = Math.max(0, Math.min(n, ROOM[id] - this.s.n[id])); this.s.n[id] += k; return k; }
  /** One handed to somebody else; false: there's none. */
  take(id: PocketId): boolean { if (this.s.n[id] < 1) return false; this.s.n[id]--; return true; }
  pick(id: PocketId): void { this.s.hand = id; }
  /** Take the one to hand to use it. The cap isn't used up: it goes on, or off. Null: there's none. */
  use(): PocketId | null {
    const id = this.s.hand;
    if (this.s.n[id] < 1) return null;
    if (id === "cap") this.s.shaded = !this.s.shaded; else this.s.n[id]--;
    return id;
  }
}

/** Which of `n` round a wheel a stick points at (0 at the top, clockwise), or null while it's near the middle. */
export function onWheel(x: number, y: number, n: number): number | null {
  if (Math.hypot(x, y) < 0.5) return null;
  const a = Math.atan2(x, -y);
  return Math.round(((a + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI) * n) % n;
}
