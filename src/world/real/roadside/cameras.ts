/**
 * The speed cameras as things that watch: where they are, which way the traffic they're for goes, how
 * fast it may, and who's just gone past one too fast. No three.js and no drawing here (cameraFlash.ts and
 * cameraPicture.ts do that): the tests drive cars through it.
 *
 * `SPEED_CAMERAS.near(x, z, r)` is for anyone who wants to know of them (drivers who slow down for them,
 * the mini map). RealRoadside puts a tile's in as its signs are built and takes them out as they go.
 *
 * A camera's line is across its road, `LINE` metres before it. Set off by a vehicle that crosses the line
 * the way the camera watches, on its carriageway, faster than the limit and `TOLERANCE`. It's the way it
 * moves that counts, not the way it points: a car reversed fast past it is caught, one going the wrong
 * way never is, nor one parked on the line. Once past, a vehicle has to be `CLEAR` metres away from it
 * before that camera looks at it again: shunting to and fro over the line, it's caught once at most.
 */

/** a speed camera, for whoever's near it */
export interface SpeedCamera {
  /** its own number, the same every visit */
  readonly id: number;
  readonly x: number;
  readonly z: number;
  /** the way the traffic it watches goes (unit) */
  readonly dirX: number;
  readonly dirZ: number;
  /** the limit, km/h */
  readonly limit: number;
}

/** what the camera itself needs besides */
export interface WatchingCamera extends SpeedCamera {
  readonly y: number;
  /** how far its watch reaches across the road from it, m */
  readonly reach: number;
  readonly kind: "column" | "pole";
  /** its road's name */
  readonly road: { ar: string; en: string };
}

/** its line, before the camera, m; how much over the limit is let pass, km/h; how far a vehicle must have gone from the line to be looked at anew, m */
export const LINE = 15, TOLERANCE = 5, CLEAR = 40;
/** further than this between two looks at a vehicle, it's been put somewhere else rather than driven, m */
const JUMP = 45;

export class CameraList {
  private readonly tiles = new Map<string, readonly WatchingCamera[]>();
  /** goes up each time the list changes */
  version = 0;

  set(tile: string, cams: readonly WatchingCamera[] | null): void {
    if (cams?.length) this.tiles.set(tile, cams);
    else if (!this.tiles.delete(tile)) return;
    this.version++;
  }

  /** the cameras within r of (x, z), into `out` (emptied first) */
  near<T extends Omit<SpeedCamera, "id"> = SpeedCamera>(x: number, z: number, r: number, out: T[] = []): T[] {
    out.length = 0;
    for (const t of this.tiles.values()) for (const c of t) if ((c.x - x) ** 2 + (c.z - z) ** 2 < r * r) out.push(c as unknown as T);
    return out;
  }
  get count(): number { let n = 0; for (const t of this.tiles.values()) n += t.length; return n; }
}

/** the cameras of the tiles about */
export const SPEED_CAMERAS = new CameraList();

interface Track { x: number; z: number; /** the look it was last seen at */ look: number; /** the camera it's gone past and isn't yet clear of (0: none) */ past: number }

/** Watches vehicles pass the cameras: one of these for each lot of vehicles looked at together. */
export class CameraWatch {
  private readonly tracks = new Map<number, Track>();
  private look = 0;

  /** before each round of `pass`: vehicles not seen in the last few rounds are forgotten */
  begin(): void {
    this.look++;
    if (this.look % 16 === 0) for (const [k, t] of this.tracks) if (this.look - t.look > 2) this.tracks.delete(k);
  }

  /** forget a vehicle (the player's got out of it, or been put somewhere else) */
  forget(who: number): void { this.tracks.delete(who); }

  /**
   * Vehicle `who` is at (x, y, z) now, going `speed` m/s (either way: how fast is all): the camera it has
   * just set off, if it has.
   */
  pass(who: number, x: number, y: number, z: number, speed: number, cams: readonly WatchingCamera[]): WatchingCamera | null {
    const t = this.tracks.get(who);
    if (!t) { this.tracks.set(who, { x, z, look: this.look, past: 0 }); return null; }
    const x0 = t.x, z0 = t.z, missed = this.look - t.look > 2, mx = x - x0, mz = z - z0;
    t.x = x; t.z = z; t.look = this.look;
    if (missed || mx * mx + mz * mz > JUMP * JUMP) { t.past = 0; return null; }
    let hit: WatchingCamera | null = null;
    for (const c of cams) {
      const lx = c.x - c.dirX * LINE, lz = c.z - c.dirZ * LINE;
      const a = (x0 - lx) * c.dirX + (z0 - lz) * c.dirZ, b = (x - lx) * c.dirX + (z - lz) * c.dirZ;
      if (t.past === c.id) { if (Math.hypot(x - lx, z - lz) > CLEAR + c.reach) t.past = 0; else continue; }
      if (!(a < 0 && b >= 0)) continue;
      // (more along the road than across it: not one turning over the line)
      if (b - a < 0.5 * Math.hypot(mx, mz)) continue;
      // (where it crossed, to the left of the camera; and on its road, not over or under it)
      const k = a / (a - b), cx = x0 + mx * k - lx, cz = z0 + mz * k - lz, left = cx * c.dirZ - cz * c.dirX;
      if (left < 0 || left > c.reach || Math.abs(y - c.y) > 4) continue;
      t.past = c.id;
      if (speed * 3.6 > c.limit + TOLERANCE) hit = c;
    }
    return hit;
  }
}

/**
 * Kuwait's own fines for going over the limit, in dinars, by how far over: Ministerial Resolution 5 of
 * 2025 under the traffic law's amendment (Decree-Law 5 of 2025), in force since 22 April 2025, as the Arab
 * Times printed it (https://arabtimesonline.com/news/kuwait-increases-fines-for-speeding-with-new-ministerial-resolution).
 */
export const FINES: readonly (readonly [upTo: number, kwd: number])[] = [[20, 70], [30, 80], [40, 90], [50, 100], [60, 120], [70, 130], [Infinity, 150]];

/** the fine for `speed` where `limit` is allowed (both km/h), KD */
export function fineFor(speed: number, limit: number): number {
  const over = Math.round(speed) - limit;
  return over <= 0 ? 0 : FINES.find(([to]) => over <= to)![1];
}

/** the limit posted on a road whose traffic goes at `speed` m/s: the lowest of Kuwait's that allows it (a few km/h given) */
export function postedLimit(speed: number): 45 | 60 | 80 | 100 | 120 {
  const k = speed * 3.6;
  for (const l of [45, 60, 80, 100] as const) if (k <= l + 4) return l;
  return 120;
}
