/**
 * The Gulf's coast past the survey's edge, for the map screen zoomed right out. The outline of the
 * land stops a few kilometres past Kuwait's borders and runs on straight north and south; here the
 * neighbours' shores go on from there, by eye: a few points each, enough for a map of a country.
 */
import { toWorld } from "./geo";

/** from the outline's north-east end: Khor Musa, then the shore down to Bushehr and on (longitude, latitude) */
const NORTH: readonly [number, number][] = [[48.8, 30.03], [48.92, 30.07], [48.97, 30.2], [48.99, 30.36], [49.05, 30.4], [49.09, 30.28], [49.17, 30.16], [49.34, 30.06], [49.52, 30], [49.68, 30.03], [49.86, 30.1], [50.06, 30.07], [50.16, 29.98], [50.26, 29.82], [50.4, 29.64], [50.56, 29.52], [50.66, 29.36], [50.65, 29.16], [50.82, 29.08], [50.84, 28.88], [50.92, 28.76], [51.06, 28.58], [51.12, 28.3], [51.28, 28.04], [51.42, 27.9], [51.95, 27.8], [52.5, 27.5]];
/** to its south end, from the south: Jubail, Safaniya, Khafji */
const SOUTH: readonly [number, number][] = [[50.2, 26.3], [50.08, 26.62], [49.98, 26.75], [49.76, 26.95], [49.6, 27.1], [49.42, 27.17], [49.26, 27.42], [49.1, 27.5], [48.98, 27.62], [48.86, 27.7], [48.86, 27.84], [48.77, 27.96], [48.74, 28.08], [48.62, 28.2], [48.54, 28.33], [48.51, 28.41]];

/** the land's rings with those shores in place of the mainland's straight sides (as they are, where it has none) */
export function withCoasts(rings: readonly (readonly number[])[]): (readonly number[])[] {
  const flat = (l: readonly [number, number][]) => l.flatMap(([lon, lat]) => toWorld(lat, lon));
  return rings.map(r => {
    // (its two corners far out over the sea: straight north of one end of the shore, straight south of the other)
    const far = (k: number) => Math.abs(r[k + 1]!) > 2e5 && r[k]! > 0;
    let north = -1, south = -1;
    for (let k = 0; k < r.length; k += 2) if (far(k)) { if (r[k + 1]! < 0) north = k; else south = k; }
    if (north < 0 || south < 0) return r;
    const out: number[] = [], far0 = r[north + 1]!, n = flat(NORTH);
    for (let k = 0; k < r.length; k += 2) {
      if (k === north) out.push(...n, 4e5, n[n.length - 1]!, 4e5, far0);
      else if (k === south) out.push(toWorld(26.3, 50.2)[0], r[k + 1]!, ...flat(SOUTH));
      else out.push(r[k]!, r[k + 1]!);
    }
    return out;
  });
}
