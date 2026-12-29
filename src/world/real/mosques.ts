import { REAL_BASE } from "./blocks";

/** Every mosque in the country, by where it stands (public/assets/real/mosques.json, tools/build-mosques.mjs). */
export interface Mosque { x: number; z: number; /** its number in the list */ id: number }

export class Mosques {
  /** x, z, x, z … from north to south */
  constructor(private readonly at: readonly number[]) {}
  get count(): number { return this.at.length / 2; }

  /** those within `r` m of (x, z), nearest first, `but` the ones it says not */
  near(x: number, z: number, r: number, but?: (m: Mosque) => boolean): (Mosque & { d: number })[] {
    const { at } = this, out: (Mosque & { d: number })[] = [];
    let lo = 0, hi = at.length / 2;
    while (lo < hi) { const m = (lo + hi) >> 1; if (at[m * 2 + 1]! < z - r) lo = m + 1; else hi = m; }
    for (let k = lo; k * 2 < at.length && at[k * 2 + 1]! <= z + r; k++) {
      const m = { x: at[k * 2]!, z: at[k * 2 + 1]!, id: k, d: 0 };
      m.d = Math.hypot(m.x - x, m.z - z);
      if (m.d <= r && !but?.(m)) out.push(m);
    }
    return out.sort((a, b) => a.d - b.d);
  }
}

/** the list, fetched (null: it isn't to be had) */
export async function loadMosques(base = REAL_BASE): Promise<Mosques | null> {
  try { const r = await fetch(`${base}mosques.json`); return r.ok ? new Mosques((await r.json()) as number[]) : null; } catch { return null; }
}
