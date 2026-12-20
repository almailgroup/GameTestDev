/**
 * Islands too small for the country's survey grid (a cell there is 70 m across): Kubbar, a low
 * ring of sand 375 m across in life (about 95 m here), on its reef. Each is a shape of its own,
 * worked out at any point: a sandy mound whose shore wanders a little, and round it a shelf of
 * shallow reef that falls away to the sea floor. The map raises the grid's sea floor to the shelf
 * (so the sea's turquoise there, and you can wade), clears the walls out at sea over it, and its
 * heights and distances to the coast are this shape's wherever it's higher; the island's own top
 * is drawn and made solid apart (see Heritage's Kubbar), at the same heights.
 */
export interface Isle {
  name: string;
  x: number; z: number;
  /** the shore's radius (on average), m */
  r: number;
  /** how high its middle stands over the sea, m */
  top: number;
  /** the reef shelf's outer edge, m from the middle */
  shelf: number;
  /** how deep the water is at the shelf's edge, m */
  deep: number;
  seed: number;
}

const ss = (a: number, b: number, t: number) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };

/** the shore's radius on a bearing (the shore wanders by a tenth either way) */
export function shoreAt(s: Isle, a: number): number {
  return s.r * (1 + 0.07 * Math.sin(3 * a + s.seed) + 0.04 * Math.sin(5 * a + 2 * s.seed) + 0.025 * Math.sin(8 * a + 0.7 * s.seed));
}

/** The island's ground at (x, z) over the sea's level `sea` (−Infinity beyond its shelf). */
export function isleHeight(s: Isle, x: number, z: number, sea: number): number {
  const dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz);
  if (d > s.shelf) return -Infinity;
  const r = shoreAt(s, Math.atan2(dx, dz));
  if (d <= r) return sea + s.top * (1 - ss(r * 0.25, r, d)) - 0.25 * ss(r * 0.7, r, d);
  return sea - 0.25 - (s.deep - 0.25) * ss(r, s.shelf, d);
}

/** How far (x, z) is from the island's shore: + on it, − in the water round it (−Infinity beyond its shelf). */
export function isleCoast(s: Isle, x: number, z: number): number {
  const dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz);
  if (d > s.shelf + 60) return -Infinity;
  return shoreAt(s, Math.atan2(dx, dz)) - d;
}
