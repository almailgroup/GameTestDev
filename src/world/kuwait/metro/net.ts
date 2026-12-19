import type { KuwaitMap } from "../KuwaitMap";
import { crossings, lengths, resample, slice, type P2 } from "./Ground";

/**
 * Greater Kuwait City's main roads, laid on the land south of the old town (which is the map's
 * real-streets core): the Ring Roads as arcs about the old town, crossed by the radial highways
 * that leave it. Distances are compressed (the Seventh Ring is 18 km out in life, 1.8 km here).
 */
export interface Artery {
  /** the name on its signs */
  ar: string; en: string;
  kind: "ring" | "radial" | "coast";
  pts: P2[];
  /** half its width, m */
  half: number;
  /** a ring's number, a radial's route number */
  no: number;
  /** a radial's bearing from the centre, radians from south towards east */
  angle?: number;
}

/** the centre the rings are drawn about, and the rings' radii (Second … Seventh) */
export const CENTRE: P2 = [14950, -100];
export const RING_R = [780, 980, 1180, 1380, 1580, 1790];
export const CORE = { x0: 14375, x1: 15625, z0: -550, z1: 550 };
const ORD_AR = ["", "الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس", "السابع"], ORD_EN = ["", "1st", "2nd", "3rd", "4th", "5th", "6th", "7th"];
export const ringName = (n: number) => ({ ar: `الدائري ${ORD_AR[n]}`, en: `${ORD_EN[n]} Ring Road` });

/** the point `r` metres from the centre on a bearing (radians from south, towards east) */
export const polar = (r: number, a: number): P2 => [CENTRE[0] + r * Math.sin(a), CENTRE[1] + r * Math.cos(a)];
export const bearing = (x: number, z: number) => Math.atan2(x - CENTRE[0], z - CENTRE[1]);
const DEG = Math.PI / 180;

export class Net {
  readonly rings: Artery[] = [];
  readonly radials: Artery[] = [];
  readonly jahra: Artery;
  readonly gulf: Artery;
  constructor(private readonly map: KuwaitMap) {
    // the radial highways: out from where the old town's own motorways reach its southern edge
    const radial = (no: number, ar: string, en: string, from: P2 | number, deg?: number) => {
      const a = typeof from === "number" ? deg! * DEG : bearing(from[0], from[1]);
      const r0 = typeof from === "number" ? from : Math.hypot(from[0] - CENTRE[0], from[1] - CENTRE[1]);
      const pts: P2[] = [];
      for (let r = r0; r < 2400; r += 20) { const p = polar(r, a); if (!this.land(p[0], p[1], 16, r > r0 + 40)) break; pts.push(p); }
      if (pts.length > 3) this.radials.push({ ar, en, kind: "radial", pts, half: 14, no, angle: a });
    };
    radial(60, "طريق الغزالي", "Ghazali Road", 1170, -48);
    radial(55, "طريق المطار", "Airport Road", [14427, 550]);
    radial(50, "شارع الرياض", "Riyadh Street", [14710, 550]);
    radial(40, "طريق الملك فهد", "King Fahd Road", [15083, 550]);
    radial(30, "طريق الفحيحيل السريع", "Fahaheel Expressway", [15411, 550]);
    const keep = (pts: P2[], m: number) => resample(pts.filter(p => this.land(p[0], p[1], m, false)), 24);
    // Jahra Road: west out of town, round the bay
    this.jahra = { ar: "طريق الجهراء", en: "Jahra Road", kind: "radial", no: 80, half: 13,
      pts: keep([[14375, 470], [14240, 548], [14070, 650], [13940, 770], [13800, 905], [13600, 965], [13400, 985], [13268, 990]], 6) };
    // Arabian Gulf Street: east out of town and down the coast
    this.gulf = { ar: "شارع الخليج العربي", en: "Arabian Gulf Street", kind: "coast", no: 25, half: 11,
      pts: keep([[15625, 331], [15790, 345], [15868, 450], [15915, 590], [15985, 690], [16165, 775], [16235, 850], [16405, 935], [16480, 1010], [16640, 1075], [16775, 1100]], 6) };
    // the rings: each as far round as there's land for it, from the Jahra Road in the west to the
    // Gulf Road in the east (the Second ends on Al-Soor Street, at the old town's edge)
    RING_R.forEach((r, i) => {
      let best: P2[] = [], run: P2[] = [];
      for (let d = -115; d <= 115; d += 0.5) {
        const p = polar(r, d * DEG);
        const inTown = p[0] > CORE.x0 - 4 && p[0] < CORE.x1 + 4 && p[1] > CORE.z0 - 4 && p[1] < CORE.z1 + 4;
        if (this.land(p[0], p[1], 24, false) && !inTown) run.push(p);
        else { if (run.length > best.length) best = run; run = []; }
      }
      if (run.length > best.length) best = run;
      if (best.length <= 8) return;
      const len = lengths(best), total = len[len.length - 1]!;
      const west = crossings(best, this.jahra.pts).filter(s => s < total / 2), east = crossings(best, this.gulf.pts).filter(s => s > total / 2);
      const pts = slice(best, west.length ? Math.max(...west) : 0, east.length ? Math.min(...east) : total);
      this.rings.push({ ...ringName(i + 2), kind: "ring", pts, half: 13, no: i + 2 });
    });
  }

  /** Whether (x, z) is land the new town can be built on, `margin` metres clear of the sea. */
  land(x: number, z: number, margin: number, clearOfCore = true): boolean {
    if (x < 13262 || x > 16782 || z > 1786 || !this.map.contains(x, z)) return false;
    if (clearOfCore && x > CORE.x0 - 14 && x < CORE.x1 + 14 && z > CORE.z0 - 14 && z < CORE.z1 + 14) return false;
    return this.map.coastAt(x, z) > margin;
  }

  get all(): Artery[] { return [...this.rings, ...this.radials, this.jahra, this.gulf]; }
}
