import type { RealTile } from "../../../world/real/types";
import type { Spot } from "../world";

/** a road's piece as this needs it */
export type StreetPiece = Pick<RealTile["roads"][number], "pts" | "ys" | "width" | "cls" | "oneWay" | "bridge" | "tunnel">;

/** the most a kerb's lane is taken to be, m: a car stands this far in from the edge */
const IN = 1.5;

/**
 * The nearest street a car can stand in by a point: at its kerb on the side the point's on (or, one
 * way, on the right), facing the way that side runs (Kuwait drives on the right). No motorways, no
 * bridges and no tunnels.
 */
export function streetNear(roads: Iterable<StreetPiece>, x: number, z: number, within: number): (Spot & { yaw: number; off: number }) | null {
  let best: { px: number; pz: number; dx: number; dz: number; half: number; oneWay: boolean; d: number } | null = null, least = within;
  for (const r of roads) {
    if (r.bridge || r.tunnel || r.cls === "motorway" || r.cls.endsWith("_link")) continue;
    for (let k = 0; k + 1 < r.pts.length; k++) {
      const [ax, az] = r.pts[k]!, [bx, bz] = r.pts[k + 1]!, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
      if (l2 < 1) continue;
      const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), px = ax + dx * u, pz = az + dz * u;
      // (a car park's lane or an alley only if there's nothing better about)
      const d = Math.max(0, Math.hypot(x - px, z - pz) - r.width / 2) + (r.cls === "service" ? 12 : 0);
      if (d < least) { const l = Math.sqrt(l2); least = d; best = { px, pz, dx: dx / l, dz: dz / l, half: r.width / 2, oneWay: r.oneWay, d }; }
    }
  }
  if (!best) return null;
  let { dx, dz } = best;
  const { px, pz, half } = best;
  // (heading along +z, the right is −x: a street's right-hand side is (−dz, dx))
  if (!best.oneWay && (x - px) * -dz + (z - pz) * dx < 0) { dx = -dx; dz = -dz; }
  const out = Math.max(0, half - IN), sx = px - dz * out, sz = pz + dx * out;
  return { x: sx, z: sz, yaw: Math.atan2(dx, dz), off: Math.hypot(x - sx, z - sz) };
}
