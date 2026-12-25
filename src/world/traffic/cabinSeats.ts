import type * as THREE from "three";
import { BACK_AT, type Seat, type V3 } from "../../engine/animation/Boarding";
import { surfacesAt } from "./doorShape";

/**
 * The seats a car really has besides its driver's, measured on its model: the one beside the driver,
 * the back row (two places or three), a third row where there is one. Looked for along three lines
 * down the car (behind the driver, down the middle, down the other side), from above: a seat is a
 * stretch of cushion at about the driver's height with a back rising behind it and room for a head
 * over it. A boot's floor has no head room; a pickup's bed has no roof; a van's load floor is too
 * low, and flat: none of them is a seat. (The driver's hip isn't measured: it's worked out from the steering
 * wheel. So the others' are put as high over their cushions as the driver's is over theirs.)
 */

/** how far apart the looks are taken along the car, m; and how far behind the driver's seat it looks */
const STEP = 0.04, BACK = 3.3;
/** a cushion: within this of the driver's hip in height (below it, above it), this long at the least, with this much room over it */
const UNDER = 0.3, OVER = 0.14, LONG = 0.26, ROOM = 0.78;
/** how far in front of a seat's back the hip point of whoever's sat against it is, m */
const HIPS_DEEP = 0.1;
/** the least room over a hip for anybody to sit there, however they bow their head, m */
const HEAD = 0.62;

interface Run { x: number; end: number; low: number; top: number; foot: number; long: number; slope: number }

/** The stretches of cushion along one line down the car (front to back): where each ends at its back, how high it is there, the roof over it, and the floor ahead of it. */
function runs(x: number, zs: readonly number[], at: readonly number[][], hipY: number): Run[] {
  const low = zs.map((_, i) => at[i]!.filter(y => y < hipY + 0.32 && y > hipY - 0.66).pop() ?? -Infinity);
  const top = zs.map((_, i) => at[i]!.find(y => y > hipY + 0.42) ?? Infinity);
  const out: Run[] = [];
  let from = -1, least = Infinity;
  const close = (to: number): void => {
    if (from < 0) return;
    // (its back end: the last of it no higher than its lowest by more than a little, with a back rising behind)
    // (a back behind it: something a good way higher than the cushion within a forearm's length. A footwell
    // ends in a cushion's front, a hand higher)
    let rises = false;
    for (let j = to; j < to + 8 && j < zs.length; j++) if (low[j]! > least + 0.22 || top[j]! < hipY + 0.72) rises = true;
    if (rises && (to - from) * STEP >= LONG) {
      let roof = Infinity, floor = Infinity;
      for (let i = Math.max(from, to - 4); i < to; i++) roof = Math.min(roof, top[i]!);
      // (the floor ahead of it: the lowest thing 0.3 … 0.62 m in front of where the hips go)
      for (let i = Math.max(0, to - 17); i <= to - 9 && i >= 0; i++) if (low[i]! > -Infinity) floor = Math.min(floor, low[i]!);
      out.push({ x, end: zs[to - 1]!, low: Math.min(low[to - 1]!, low[Math.max(from, to - 2)]!), top: roof, foot: floor, long: (to - from) * STEP, slope: Math.max(...low.slice(from, to)) - least });
    }
    from = -1; least = Infinity;
  };
  for (let i = 0; i < zs.length; i++) {
    const sits = low[i]! > hipY - UNDER && low[i]! < hipY + OVER && top[i]! < hipY + 1.6 && top[i]! - low[i]! >= ROOM;
    // (a cushion slopes down to its back: once it's rising again by more than a little, that's the next thing)
    if (sits && (from < 0 || low[i]! < least + 0.08)) { if (from < 0) from = i; least = Math.min(least, low[i]!); }
    else { close(i); if (sits) { from = i; least = low[i]!; } }
  }
  return out;
}

/**
 * Where the front of a seat's back is, at the middle of a back and at a head (`BACK_AT` over the hip
 * point): going back from the hips along its line, the first place what's there under the roof
 * stands that high. Nothing that high within reach behind: a forearm's length back (nothing to lean on).
 */
function backOf(zs: readonly number[], col: readonly number[][], hip: V3, roof: number): [number, number] {
  const face = (y: number): number => {
    let was = -Infinity;
    for (let i = 0; i < zs.length; i++) {
      const z = zs[i]!;
      if (z > hip[2] + 0.1) continue;
      if (z < hip[2] - 0.7) break;
      let h = -Infinity;
      for (const v of col[i]!) if (v < roof - 0.1 && v > h) h = v;
      // (between this look and the last: where it passes that height)
      if (h >= y) return Math.min(hip[2], z + (was > -Infinity && h > was ? STEP * Math.min(1, (h - y) / (h - was)) : 0));
      was = h;
    }
    return hip[2] - 0.32;
  };
  return [face(hip[1] + BACK_AT[0]), face(hip[1] + BACK_AT[1])];
}

/**
 * A car's seats besides the driver's (`hip`, `feet`, `roof`: the driver's, in the car's frame;
 * `solids`: its body's meshes under `root`), front to back. There's always one beside the driver.
 */
export function seatsOf(root: THREE.Object3D, solids: readonly THREE.Object3D[], hip: V3, feet: V3, roof: number): Seat[] {
  const zs: number[] = [];
  for (let z = hip[2] + 0.4; z > hip[2] - BACK; z -= STEP) zs.push(z);
  const xs = [hip[0], -hip[0], 0];
  const at = surfacesAt(root, solids, "y", xs.flatMap(x => zs.map(z => [x, z] as const)));
  const lines = xs.map((x, k) => runs(x, zs, at.slice(k * zs.length, (k + 1) * zs.length), hip[1]));
  // the driver's own: the first on their line (how far ahead of its back end the hip is, and how high over it)
  const own = lines[0]!.find(r => Math.abs(r.end - hip[2]) < 0.4);
  const ahead = own ? Math.max(-0.02, Math.min(0.14, hip[2] - own.end)) : 0.06, up = own ? Math.max(0.09, Math.min(0.2, hip[1] - own.low)) : 0.14;
  const seats: Seat[] = [];
  // beside the driver: theirs, the other way round (its cushion's back end may be slid a little forward or back of theirs)
  const beside = lines[1]!.find(r => Math.abs(r.end - hip[2]) < 0.45);
  const dz = own && beside ? Math.max(-0.2, Math.min(0.2, beside.end - own.end)) : 0;
  const col = (k: number) => at.slice(k * zs.length, (k + 1) * zs.length);
  const front: V3 = [-hip[0], hip[1], hip[2] + dz], over = beside ? beside.top : roof;
  seats.push({ hip: front, feet: [-feet[0], feet[1], feet[2] + dz - 0.06], row: 0, side: -1, roof: over, back: backOf(zs, col(1), front, over) });
  // behind: every stretch further back than the front seats that's a seat (sloped as a cushion is, or with a
  // footwell before it: a load floor is flat, and long), in rows
  const behind: Run[] = [];
  const seat = (r: Run): boolean => r.end < hip[2] - 0.5 && r.long <= 0.7 && (r.slope >= 0.04 || r.foot < r.low - 0.14) && r.top - (r.low + up) >= HEAD;
  lines.forEach((l, k) => { for (const r of l) if (seat(r) && (k < 2 || lines[0]!.some(o => seat(o) && Math.abs(o.end - r.end) < 0.3) || lines[1]!.some(o => seat(o) && Math.abs(o.end - r.end) < 0.3))) behind.push(r); });
  behind.sort((a, b) => b.end - a.end);
  let row = 0, rowZ = Infinity;
  for (const r of behind) {
    if (rowZ - r.end > 0.4) { row++; rowZ = r.end; }
    if (row > 2) break;
    // (a third row has a place either side, or it's something else back there)
    if (row === 2 && r.x !== 0 && !behind.some(o => o.x === -r.x && Math.abs(o.end - r.end) < 0.3)) continue;
    const y = r.low + up, z = r.end + ahead + 0.02;
    // (the feet on the floor ahead, no lower than a leg reaches)
    const floor = Number.isFinite(r.foot) ? Math.max(r.foot, y - 0.5) : y - 0.36;
    const here: V3 = [r.x, y, z];
    seats.push({ hip: here, feet: [r.x, Math.min(floor, y - 0.2), z + 0.4], row, side: Math.sign(r.x) * Math.sign(hip[0]), roof: r.top, back: backOf(zs, col(xs.indexOf(r.x)), here, r.top) });
  }
  // (nobody's hips in the seat's back: a hand's breadth clear of it, where it stands closer than a body's deep)
  for (const st of seats) {
    const over = st.back ? Math.min(0.1, st.back[0] + HIPS_DEEP - st.hip[2]) : 0;
    if (over > 0) { st.hip[2] += over; st.feet[2] += over; }
  }
  return seats;
}
