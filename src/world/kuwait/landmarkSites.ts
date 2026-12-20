import type { Road } from "../traffic/roads";
import { RoadGrid } from "../traffic/roadnet";

/**
 * Where each landmark's piece goes in the old town. The marks are where the landmarks really
 * stand, but the pieces are bigger than the gaps the shrunken streets leave, so each one is
 * settled onto the nearest ground that's clear of every street (and made a little smaller, where
 * its piece can be, if nothing else fits). The town then leaves that ground free of buildings.
 */
export interface Site {
  /** the piece's own origin and heading */
  x: number; z: number; yaw: number;
  /** the lot it's built to (for the pieces that take one) */
  w: number; d: number;
  /** the ground it covers: the middle (in the world) and the size, along its own x and z */
  cx: number; cz: number; fw: number; fd: number;
}

/** each piece's ground: width, depth, where its middle is from its origin (own x, z), whether it can be made smaller */
const FOOT: Record<string, [number, number, number, number, boolean]> = {
  towers: [112, 112, 0, 0, false],
  hamra: [81, 81, 12, -8.2, false],
  liberation: [47, 47, 0, 0, false],
  mosque: [76, 64, 0, 0, true],
  seif: [76, 40, 0, 0, true],
  assembly: [96, 58, 0, 0, true],
  souq: [58, 47, 1, 0, false],
  // the skyline's towers (see kit/lib/skyline and skylineMarks), the tallest first
  nbk: [36, 36, 0, 0, false],
  arraya: [31, 31, 0, 0, false],
  assima: [70, 40, 0, 0, false],
  kipco: [42, 28, 0, 0, false],
  crystal: [28, 28, 0, 0, false],
  cbk: [52, 40, 0, 2, false],
  kia: [33, 33, 0, 0, false],
  tijaria: [36, 36, 0, 0, false],
  alshaya: [64, 32, 0, 0, false],
  awadi: [33, 22, 0, 0, false],
  panasonic: [26, 26, 0, 0, false],
  jon: [24, 24, 0, 0, false],
  // Souq Sharq, on the shore: its marina is built out over the sea beyond its front
  sharq: [100, 44, 0, 0, true],
  // (the heritage marks: see heritage)
  museum: [72, 58, 0, 0, true],
  sadu: [22, 20, 0, 0, false],
  fishmarket: [56, 24, 0, 0, true],
};

/**
 * The pieces whose look is set by the compass (a glass face to the north, stone to the sun, a cut
 * that turns from the south-west to the south-east): kept square to it, never squared to a street.
 */
const COMPASS = new Set(["hamra", "nbk", "cbk", "tijaria", "kipco", "assima", "arraya", "crystal", "kia", "alshaya", "awadi", "jon", "panasonic"]);

export function settleLandmarks(marks: Record<string, [number, number]>, roads: Road[], coastAt: ((x: number, z: number) => number) | null): Record<string, Site> {
  const grid = new RoadGrid(roads), out: Record<string, Site> = {}, taken: Site[] = [];
  // (Safat Square, which has no piece but its paving, is kept clear too)
  const sq = marks.safat;
  if (sq) taken.push({ x: sq[0], z: sq[1], yaw: 0, w: 52, d: 52, cx: sq[0], cz: sq[1], fw: 52, fd: 52 });
  // which way the sea is from a place
  const toSea = (x: number, z: number) => {
    let best = 0, least = Infinity;
    for (let i = 0; i < 16 && coastAt; i++) {
      const a = i / 16 * Math.PI * 2, d = coastAt(x + Math.sin(a) * 110, z + Math.cos(a) * 110);
      if (d < least) { least = d; best = a; }
    }
    return best;
  };
  for (const [name, foot] of Object.entries(FOOT)) {
    const m = marks[name];
    if (!m) continue;
    const [w0, d0, ox, oz, sized] = foot;
    const sea = name === "seif" || name === "assembly" || name === "sharq" || name === "fishmarket";
    const first = name === "towers" ? 0.6 : name === "mosque" ? Math.PI / 2 : sea ? toSea(m[0], m[1]) : 0;
    // (the ones that needn't face the sea can also be squared up to the nearest street, any way round)
    const near = grid.nearest(m[0], m[1], 120), turns = [first];
    if (near && !sea && name !== "towers" && !COMPASS.has(name)) {
      const pts = roads[near.road]!.pts;
      let lie = 0, least = Infinity;
      for (let i = 1; i < pts.length; i++) {
        const [ax, az] = pts[i - 1]!, dx = pts[i]![0] - ax, dz = pts[i]![1] - az, t = Math.max(0, Math.min(1, ((m[0] - ax) * dx + (m[1] - az) * dz) / (dx * dx + dz * dz || 1)));
        const d = Math.hypot(m[0] - ax - dx * t, m[1] - az - dz * t);
        if (d < least) { least = d; lie = Math.atan2(dx, dz); }
      }
      turns.push(first + Math.PI / 2, lie, lie + Math.PI / 2, lie + Math.PI, lie - Math.PI / 2);
    }
    let best: Site | null = null, least = Infinity;
    for (const k of sized ? [1, 0.92, 0.84, 0.76, 0.68, 0.6] : [1]) for (const yaw of turns) {
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const w = w0 * k, d = d0 * k;
      // (try the mark itself, then rings of places further and further from it)
      for (let ring = 0; ring <= (sized ? 14 : 22) && least > 0; ring++) for (let i = 0; i < (ring ? 12 : 1) && least > 0; i++) {
        const a = i / 12 * Math.PI * 2, x = m[0] + Math.sin(a) * ring * 3, z = m[1] + Math.cos(a) * ring * 3;
        const mx = x + ox * k * c + oz * k * s, mz = z - ox * k * s + oz * k * c;
        let on = 0;
        for (let u = -4; u <= 4; u++) for (let v = -4; v <= 4; v++) {
          const lx = u / 4 * w / 2, lz = v / 4 * d / 2;
          const px = mx + lx * c + lz * s, pz = mz - lx * s + lz * c;
          if (grid.on(px, pz, 1.2) >= 0) on++;
          // (nor on a piece settled before it)
          else if (taken.some(t => onSite(t, px, pz, 0, 2))) on += 2;
        }
        // (and not out to sea)
        if (coastAt && [[-1, -1], [1, -1], [1, 1], [-1, 1]].some(([u, v]) => coastAt(mx + u! * w / 2 * c + v! * d / 2 * s, mz - u! * w / 2 * s + v! * d / 2 * c) < (name === "towers" ? -60 : 2))) on += 50;
        // (and clear of the ones already settled)
        if (Object.values(out).some(o => [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]].some(([u, v]) => onSite(o, mx + u! * w / 2 * c + v! * d / 2 * s, mz - u! * w / 2 * s + v! * d / 2 * c, 0, 2)) || onSite({ x, z, yaw, w, d, cx: mx, cz: mz, fw: w, fd: d }, o.cx, o.cz, 0, 2))) on += 50;
        if (on < least) { least = on; best = { x, z, yaw, w, d, cx: mx, cz: mz, fw: w, fd: d }; }
      }
      if (least === 0) break;
    }
    if (best) { out[name] = best; taken.push(best); }
  }
  return out;
}

/** is (x, z), or anything within `r` of it, on a site's ground (grown by `margin`)? */
export function onSite(s: Site, x: number, z: number, r: number, margin = 3): boolean {
  const c = Math.cos(s.yaw), n = Math.sin(s.yaw), dx = x - s.cx, dz = z - s.cz;
  return Math.abs(dx * c - dz * n) < s.fw / 2 + margin + r && Math.abs(dx * n + dz * c) < s.fd / 2 + margin + r;
}
