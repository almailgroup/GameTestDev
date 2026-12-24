import type { RealTile, TileRoad } from "./types";

/** you're still on a street this far off its edge (its pavement), m; and one over or under you by this much is another */
const BESIDE = 4, OTHER_LEVEL = 3;

const DIGITS = "٠١٢٣٤٥٦٧٨٩";

/** a road's name for the bar over the mini map: its own, or its number; "" for one that has neither (a ramp, a lane) */
export function streetName(r: TileRoad): { en: string; ar: string } {
  if (r.name) return { en: r.name, ar: r.nameAr ?? "" };
  if (r.nameAr) return { en: r.nameAr, ar: "" };
  // (a ramp carries the number of the road it's off: you're not on that yet)
  if (r.ref && !r.cls.endsWith("_link")) return { en: `Route ${r.ref}`, ar: `طريق ${r.ref.replace(/\d/g, d => DIGITS[+d]!)}` };
  return { en: "", ar: "" };
}

/**
 * The street at (x, y, z) among the tiles round there (null: none, or one without a name). Where
 * streets cross you're on the one you were on (`was`) for as long as you're on it.
 */
export function streetAt(tiles: Iterable<RealTile>, x: number, y: number, z: number, was = ""): { en: string; ar: string } | null {
  let best: TileRoad | null = null, least = BESIDE;
  for (const t of tiles) {
    if (x < t.i * 1000 - 30 || x > t.i * 1000 + 1030 || z < t.j * 1000 - 30 || z > t.j * 1000 + 1030) continue;
    for (const r of t.roads) {
      if (r.cls === "service") continue;
      const half = r.width / 2, far = half + BESIDE;
      for (let k = 1; k < r.pts.length; k++) {
        const a = r.pts[k - 1]!, b = r.pts[k]!;
        if (Math.min(a[0], b[0]) - far > x || Math.max(a[0], b[0]) + far < x || Math.min(a[1], b[1]) - far > z || Math.max(a[1], b[1]) + far < z) continue;
        const dx = b[0] - a[0], dz = b[1] - a[1], u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
        if (Math.abs(r.ys[k - 1]! + (r.ys[k]! - r.ys[k - 1]!) * u - y) > OTHER_LEVEL) continue;
        // (how far off its edge; well inside it, how near its middle)
        const off = (Math.hypot(x - a[0] - dx * u, z - a[1] - dz * u) - half) - (was && streetName(r).en === was ? half + BESIDE : 0);
        if (off < least) { least = off; best = r; }
      }
    }
  }
  const n = best && streetName(best);
  return n && n.en ? n : null;
}
