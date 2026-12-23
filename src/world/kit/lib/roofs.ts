import { rng, type Col, type Kit } from "../Kit";

/**
 * A flat roof as they are in Kuwait, over x ± w/2, z ± d/2 at height y: a parapet round it, the deck sunk
 * behind it, and what stands on every one of them seen from any taller window: the packaged air
 * conditioners in a row with their duct, the stair's hut, the water tanks on their stand, a rooflight.
 * Nothing's put on a roof too small for it.
 */
export interface FlatRoof {
  /** the parapet's colour, its coping's, the deck's */
  wall: Col; cope?: Col; deck?: Col;
  /** the parapet's height, m (0: none) */
  high?: number;
  seed?: number;
  /** what stands on it: how thick (1: as usual, 0: nothing) */
  plant?: number;
  /** no stair's hut or tanks: what's under it is a hall */
  hall?: boolean;
}
export function flatRoof(k: Kit, x: number, z: number, w: number, d: number, y: number, o: FlatRoof): void {
  const h = o.high ?? 0.8, T = 0.26, cope = o.cope ?? o.wall, r = rng((o.seed ?? 1) * 7919 + 3), plant = o.plant ?? 1;
  k.lod(0);
  if (o.deck) k.box(x, y - 0.02, z, w - T * 2, 0.06, d - T * 2, o.deck, { sat: true });
  if (h > 0) for (const s of [-1, 1]) {
    k.box(x + s * (w / 2 - T / 2), y - 0.05, z, T, h, d, o.wall, { sat: true }); k.box(x, y - 0.05, z + s * (d / 2 - T / 2), w - T * 2, h, T, o.wall, { sat: true });
    k.box(x + s * (w / 2 - T / 2), y - 0.05 + h, z, T + 0.12, 0.08, d + 0.12, cope); k.box(x, y - 0.05 + h, z + s * (d / 2 - T / 2), w - T * 2 - 0.12, 0.08, T + 0.12, cope);
  }
  if (!plant || Math.min(w, d) < 7) return;
  k.lod(1);
  // (it runs along the longer way: the units in one row or two, off the middle, the hut and the tanks at one end)
  const long = w >= d, L = long ? w : d, D = long ? d : w, Y = y + 0.04;
  k.place(x, 0, z, long ? 0 : Math.PI / 2, () => {
    const end = r() < 0.5 ? -1 : 1, room = o.hall || L < 14 ? 0 : 6;
    if (room) {
      const X = end * (L / 2 - 3.4), Z = (r() - 0.5) * (D - 6);
      k.box(X, Y, Z, 3, 2.5, 3.4, o.wall); k.box(X, Y + 2.5, Z, 3.3, 0.15, 3.7, cope); k.box(X - end * 1.52, Y, Z, 0.06, 2.05, 0.95, "#6b5138");
      const tz = Z > 0 ? Z - 3.8 : Z + 3.8;
      if (Math.abs(tz) < D / 2 - 1.4) { k.box(X, Y + 0.7, tz, 1.9, 0.1, 1.9, "#7f878a"); for (const a of [-0.8, 0.8]) for (const b of [-0.8, 0.8]) k.box(X + a, Y, tz + b, 0.08, 0.7, 0.08, "#7f878a", { sat: true }); k.cyl(X, Y + 0.8, tz, 0.85, 1.35, "#ece9e0", { seg: 12 }); k.cyl(X, Y + 2.15, tz, 0.85, 0.22, "#dedbd1", { seg: 12, top: 0.25 }); }
    }
    const n = Math.min(9, Math.floor((L - room - 4) / 5 * plant)), rows = D > 20 ? 2 : 1, a0 = -L / 2 + 3 + (end < 0 ? room : 0), run = L - room - 6;
    for (let j = 0; j < rows; j++) {
      const Z = rows === 1 ? D * 0.14 : (j ? 1 : -1) * D * 0.26;
      let last = NaN;
      for (let i = 0; i < n; i++) {
        const X = a0 + run * (i + 0.5) / n, big = r();
        if (big < 0.15) { last = NaN; continue; }
        const uw = 1.9 + big * 0.9, uh = 1.15 + big * 0.5;
        k.box(X, Y, Z, uw - 0.2, 0.2, 1.4, "#6d7072", { sat: true }); k.box(X, Y + 0.2, Z, uw, uh, 1.6, big > 0.6 ? "#cdcec8" : "#c2c4be"); k.cyl(X, Y + 0.2 + uh, Z, 0.58, 0.14, "#5d6163", { seg: 10 });
        if (!Number.isNaN(last)) k.box((X + last) / 2, Y + 0.35, Z, X - last - uw + 0.3, 0.42, 0.55, "#aeb2b0");
        last = X;
      }
    }
    if (D > 11) for (let i = 0, m = Math.floor(run / 14); i < m; i++) { const X = a0 + run * (i + 0.5) / m; k.box(X, Y, rows === 1 ? -D * 0.2 : 0, 3.2, 0.45, 1.6, "#d8d4c8"); k.box(X, Y + 0.45, rows === 1 ? -D * 0.2 : 0, 2.9, 0.07, 1.3, "#8fa9b4", { gloss: 0.7, night: 0.25 }); }
  });
  k.lod(0);
}
