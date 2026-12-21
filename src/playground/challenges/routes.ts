import type { Road } from "../../world/traffic/roads";
import { placeGates, RoadRouter, trail, type Course, type P2, type PathPoint, type WorldData } from "./course";

/**
 * The driving challenges, laid on the map from its own data: where the named roads run and meet,
 * the places marked on the map, and the lie of the ground.
 *
 * - Gulf Road Loop: from the Gulf Road by Kuwait Towers, along the shore road west past the Seif
 *   Palace, south through the old town onto King Fahd Road, east round the Third Ring Road to the
 *   coast, and back up Arabian Gulf Street to the towers.
 * - Causeway Run: the Sheikh Jaber Al-Ahmad Causeway, end to end, from Shuwaikh over Kuwait Bay
 *   to the Subiya shore.
 * - Mutla Ridge Trail: off the road from the desert camp under the ridge, up onto Jal Az-Zor's
 *   crest, along it, down across the dunes to the west and back to camp.
 */

export interface MapMarks {
  /** the places to go to (the teleport spots), with their ground height */
  spots: { name: string; x: number; y: number; z: number; heading: number }[];
  /** the places named on the map of Kuwait */
  places: { name: string; x: number; z: number }[];
  /** where the old town's landmarks stand (their marks, as surveyed) */
  marks: Record<string, [number, number]> | null;
}

export type ChallengeWorld = WorldData & MapMarks;

/** a course's line failed to be laid (a road missing, no way through): which, and why */
export class CourseError extends Error {}

const near = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** the roads with a name */
function named(roads: Road[], name: string): Road[] {
  return roads.filter(r => r.name === name);
}

/** where two named roads meet (their nearest points) */
function meet(roads: Road[], a: string, b: string): P2 {
  const A = named(roads, a), B = named(roads, b);
  if (!A.length || !B.length) throw new CourseError(`no ${A.length ? b : a}`);
  let best: P2 | null = null, least = Infinity;
  for (const ra of A) for (const [x, z] of ra.pts) for (const rb of B) for (const [u, v] of rb.pts) {
    const d = Math.hypot(x - u, z - v);
    if (d < least) { least = d; best = [(x + u) / 2, (z + v) / 2]; }
  }
  if (!best || least > 40) throw new CourseError(`${a} and ${b} don't meet`);
  return best;
}

/** the end of a named road furthest from (or nearest to) a point */
function endOf(roads: Road[], name: string, from: P2, furthest: boolean): P2 {
  const R = named(roads, name);
  if (!R.length) throw new CourseError(`no ${name}`);
  let best: P2 = R[0]!.pts[0]!, score = furthest ? -Infinity : Infinity;
  for (const r of R) for (const p of [r.pts[0]!, r.pts[r.pts.length - 1]!]) {
    const d = Math.hypot(p[0] - from[0], p[1] - from[1]);
    if (furthest ? d > score : d < score) { score = d; best = p; }
  }
  return best;
}

function spot(w: MapMarks, name: string): MapMarks["spots"][number] {
  const s = w.spots.find(s => s.name === name);
  if (!s) throw new CourseError(`no ${name}`);
  return s;
}

function place(w: MapMarks, name: string): { x: number; z: number } {
  const p = w.places.find(p => p.name === name);
  if (!p) throw new CourseError(`no ${name}`);
  return p;
}

function mark(w: MapMarks, name: string): P2 {
  const m = w.marks?.[name];
  if (!m) throw new CourseError(`no ${name}`);
  return m;
}

/**
 * A course along the roads through each point in turn (each snapped to the nearest big road, or the
 * named one), back to the first if it's a loop.
 */
function roadCourse(router: RoadRouter, pts: { at: P2; road?: string }[], loop: boolean, heading?: number): PathPoint[] {
  const big = (name?: string) => (r: Road) => (name ? r.name === name : r.kind === "highway" || r.kind === "main");
  const on = pts.map(p => {
    const o = router.nearest(p.at[0], p.at[1], 160, big(p.road)) ?? router.nearest(p.at[0], p.at[1], 160);
    if (!o) throw new CourseError(`no road near ${p.at.map(Math.round).join(", ")}`);
    return o;
  });
  if (loop) on.push(on[0]!);
  const path: PathPoint[] = [];
  for (let i = 1; i < on.length; i++) {
    // (setting off the way the start faces)
    const prev = i === 1 ? heading : undefined;
    // (and if there's no way on from facing that way, any way)
    const leg = router.route(on[i - 1]!, on[i]!, prev) ?? router.route(on[i - 1]!, on[i]!);
    if (!leg) throw new CourseError(`no way from ${Math.round(on[i - 1]!.x)}, ${Math.round(on[i - 1]!.z)} to ${Math.round(on[i]!.x)}, ${Math.round(on[i]!.z)}`);
    path.push(...(path.length ? leg.slice(1) : leg));
  }
  // (points closer than a metre are one)
  return path.filter((p, i) => i === 0 || near(p, path[i - 1]!) > 1);
}

function finish(c: Omit<Course, "gates" | "length" | "start" | "par">, spacing: number, speed: number): Course {
  const p = c.path;
  let length = 0;
  for (let i = 1; i < p.length; i++) length += near(p[i]!, p[i - 1]!);
  const k = Math.min(p.length - 1, 3);
  const start = { x: p[0]!.x, y: p[0]!.y, z: p[0]!.z, heading: Math.atan2(p[k]!.x - p[0]!.x, p[k]!.z - p[0]!.z) };
  return { ...c, gates: placeGates(p, spacing), length, start, par: Math.round(length / speed) };
}

export function gulfRoadLoop(w: ChallengeWorld, router: RoadRouter): Course {
  const roads = w.roads;
  const gulf = spot(w, "Gulf Road"), towers = spot(w, "Kuwait Towers");
  const path = roadCourse(router, [
    { at: [gulf.x, gulf.z] },
    { at: [towers.x, towers.z] },
    { at: mark(w, "assembly") },
    { at: meet(roads, "King Fahd Road", "2nd Ring Road"), road: "King Fahd Road" },
    { at: meet(roads, "King Fahd Road", "3rd Ring Road"), road: "3rd Ring Road" },
    { at: meet(roads, "Arabian Gulf Street", "3rd Ring Road"), road: "Arabian Gulf Street" },
    { at: endOf(roads, "Arabian Gulf Street", [gulf.x, gulf.z], false), road: "Arabian Gulf Street" },
  ], true, gulf.heading);
  return finish({ id: "gulf-loop", name: "Gulf Road Loop", blurb: "A lap of the corniche, the old town and the Third Ring", kind: "road", loop: true, path, vehicle: "sedan" }, 320, 19);
}

export function causewayRun(w: ChallengeWorld, router: RoadRouter): Course {
  const roads = w.roads;
  const s = spot(w, "Causeway");
  const far = endOf(roads, "Sheikh Jaber Causeway", [s.x, s.z], true);
  const path = roadCourse(router, [
    { at: [s.x, s.z], road: "Causeway" },
    { at: meet(roads, "Causeway", "Sheikh Jaber Causeway"), road: "Sheikh Jaber Causeway" },
    { at: far, road: "Sheikh Jaber Causeway" },
  ], false, s.heading);
  return finish({ id: "causeway", name: "Causeway Run", blurb: "Sheikh Jaber Al-Ahmad Causeway, Shuwaikh to Subiya", kind: "road", loop: false, path, vehicle: "sedan" }, 480, 28);
}

/** the highest dry ground within `r` m of a point (sampled every 10 m) */
export function summit(w: WorldData, at: { x: number; z: number }, r: number): P2 {
  let best: P2 = [at.x, at.z], top = -Infinity;
  for (let dx = -r; dx <= r; dx += 10) for (let dz = -r; dz <= r; dz += 10) {
    if (dx * dx + dz * dz > r * r) continue;
    const x = at.x + dx, z = at.z + dz, y = w.height(x, z);
    if (y > top && w.dry(x, z)) { top = y; best = [x, z]; }
  }
  return best;
}

/** the lowest dry ground within `r` m of a point */
function hollow(w: WorldData, at: { x: number; z: number }, r: number): P2 {
  let best: P2 = [at.x, at.z], low = Infinity;
  for (let dx = -r; dx <= r; dx += 10) for (let dz = -r; dz <= r; dz += 10) {
    if (dx * dx + dz * dz > r * r) continue;
    const x = at.x + dx, z = at.z + dz, y = w.height(x, z);
    if (y < low && w.dry(x, z)) { low = y; best = [x, z]; }
  }
  return best;
}

/** where the Mutla Ridge overlook is: the top of Jal Az-Zor's crest above the camp */
export function mutlaCrest(w: ChallengeWorld): P2 {
  const camp = spot(w, "Desert camp (Mutla Ridge)"), ridge = place(w, "Jal Az-Zor ridge");
  // (the crest between the camp and the ridge's mark, on the escarpment's edge)
  return summit(w, { x: (camp.x + ridge.x) / 2, z: (camp.z + ridge.z) / 2 - 250 }, 420);
}

export function mutlaTrail(w: ChallengeWorld): Course {
  const camp = spot(w, "Desert camp (Mutla Ridge)");
  const crest = mutlaCrest(w);
  // along the ridge, north-east (the way Jal Az-Zor runs), then down west into the dune valley,
  // over the dune ridge beyond it, and back south down the valley to camp
  const ne = summit(w, { x: crest[0] + 420, z: crest[1] - 700 }, 260);
  const valley = hollow(w, { x: camp.x - 520, z: camp.z - 1000 }, 220);
  const dune = summit(w, { x: camp.x - 780, z: camp.z - 650 }, 200);
  const south = hollow(w, { x: camp.x - 560, z: camp.z - 120 }, 200);
  // (lined up clear of the camp's tents and pickups: the first stretch of the way up, 90 m out)
  const up = trail(w, [[camp.x, camp.z], crest]);
  if (!up) throw new CourseError("no way up the ridge");
  const out = up.find(p => Math.hypot(p.x - camp.x, p.z - camp.z) >= 90) ?? up[0]!;
  const line = trail(w, [[out.x, out.z], crest, ne, valley, dune, south, [out.x, out.z]]);
  if (!line) throw new CourseError("no way over the ridge");
  return finish({ id: "mutla", name: "Mutla Ridge Trail", blurb: "Off-road over Jal Az-Zor's crest and the dunes", kind: "offroad", loop: true, path: line, vehicle: "desert" }, 300, 13);
}

/** Every challenge that can be laid on this map (the ones whose roads or places are missing are left out). */
export function buildCourses(w: ChallengeWorld): { courses: Course[]; errors: string[] } {
  const router = new RoadRouter(w.roads);
  const courses: Course[] = [], errors: string[] = [];
  for (const make of [() => gulfRoadLoop(w, router), () => causewayRun(w, router), () => mutlaTrail(w)]) {
    try { courses.push(make()); } catch (e) { if (e instanceof CourseError) errors.push(e.message); else throw e; }
  }
  return { courses, errors };
}
