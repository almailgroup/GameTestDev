/**
 * The Sheikh Jaber Al-Ahmad Al-Sabah Causeway's navigation span: one sail-shaped pylon (a curved white
 * concrete leg and a yellow steel chord braced together, about 150 m over the sea), eight pairs of stays
 * down its single central plane to the 177 m main span, the deck lifted about 30 m over the shipping
 * channel. OSM marks the pylon (node 12475203641, bridge:support=pylon) between the two carriageways
 * (ways 687403816 and 687403818); the main span runs south-west from it, towards Shuwaikh.
 *
 * The street tiles' deck heights follow `deckAt` here (tools/kuwait/build_streets.py has the same
 * numbers in NAV_SPANS: change both together), the street piers keep out of the channel
 * (`clearOfChannel`), and the site model (siteBuildersExtra.ts `causewaySpan`) stands on it.
 */
import { toWorld } from "./geo";

export const SPAN = {
  /** the pylon (OSM) */
  lat: 29.4341441,
  lon: 47.9638029,
  /** along the causeway, from the pylon over the main span (south-west), x east and z south */
  dir: [-0.6212, 0.7837] as const,
  /** the main span: from the pylon's pier (s = 0) to the far pier */
  main: 177,
  /** the back span, behind the pylon */
  back: 88,
  /** the deck's crest (road surface, m over the sea) from `crest[0]` to `crest[1]` along s */
  deck: 30,
  crest: [-20, 190] as const,
  /** the approach: a vertical curve this long, then this grade down to the causeway's own deck */
  curve: 300,
  grade: 0.04,
  /** the causeway's deck elsewhere (the streets' bridge height over the sea) */
  low: 7.95,
} as const;

const [PX, PZ] = toWorld(SPAN.lat, SPAN.lon);

/** the pylon's world position */
export const PYLON: readonly [number, number] = [PX, PZ];

/** (s along the causeway from the pylon, t across it to the right of s) of a world point */
export function spanFrame(x: number, z: number): [number, number] {
  const dx = x - PX, dz = z - PZ, [ux, uz] = SPAN.dir;
  return [dx * ux + dz * uz, dx * uz - dz * ux];
}

/** the road surface's height at s along the causeway (never under its own low deck) */
export function deckAt(s: number): number {
  const x = Math.max(0, SPAN.crest[0] - s, s - SPAN.crest[1]);
  const L = SPAN.curve, g = SPAN.grade;
  const drop = x < L ? g * x * x / (2 * L) : g * L / 2 + g * (x - L);
  return Math.max(SPAN.low, SPAN.deck - drop);
}

/** false where a street pier would stand in the channel or in the pylon's and end piers' way */
export function clearOfChannel(x: number, z: number): boolean {
  const [s, t] = spanFrame(x, z);
  return !(Math.abs(t) < 30 && s > -8 && s < SPAN.main + 8);
}
