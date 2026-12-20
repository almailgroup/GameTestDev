import { ROAD_SIGNS, ROAD_SIGN_STRIP, type RoadSignId } from "./roadSignAtlas";

/**
 * Kuwait's real road signs (the Commons SVGs, see public/assets/signs/CREDITS.md), baked by
 * tools/build-signs.mjs into one strip of pictures that sits along the bottom of the Kit's sign
 * picture (so the signs draw with everything else on boards: no draw of their own), and the rules
 * for which sign stands where.
 */

export type { RoadSignId } from "./roadSignAtlas";
export { ROAD_SIGNS, ROAD_SIGN_STRIP } from "./roadSignAtlas";

export type RoadSignShape = "round" | "triangle" | "give-way" | "octagon" | "rect";

/** a road sign's outline, anticlockwise seen from its front: (x, y) from its bottom middle, m */
export function signOutline(shape: RoadSignShape, w: number, h: number): [number, number][] {
  const hw = w / 2, hh = h / 2;
  switch (shape) {
    case "round": return Array.from({ length: 20 }, (_, i) => { const a = (i / 20) * Math.PI * 2 - Math.PI / 2; return [Math.cos(a) * hw, hh + Math.sin(a) * hh]; });
    case "octagon": return Array.from({ length: 8 }, (_, i) => { const a = ((i + 0.5) / 8) * Math.PI * 2 - Math.PI / 2; const r = 1 / Math.cos(Math.PI / 8); return [Math.cos(a) * hw * r, hh + Math.sin(a) * hh * r]; });
    case "triangle": return [[-hw, 0], [hw, 0], [0, h]];
    case "give-way": return [[0, 0], [hw, h], [-hw, h]];
    case "rect": return [[-hw, 0], [hw, 0], [hw, h], [-hw, h]];
  }
}

/**
 * Where a sign's picture is in the Kit's sign picture (`atlas` px wide, `high` px high, the strip
 * along its bottom): u0, v0, u1, v1 (v up, as three.js reads a canvas).
 */
export function signUV(id: RoadSignId, atlas: number, high = atlas): [number, number, number, number] {
  const s = ROAD_SIGNS[id], top = high - ROAD_SIGN_STRIP.h;
  return [s.x / atlas, 1 - (top + s.y + s.ph) / high, (s.x + s.pw) / atlas, 1 - (top + s.y) / high];
}

/** what kind of road a speed limit's for */
export type LimitRoad =
  | { kind: "ring"; no: number } | { kind: "radial" } | { kind: "coast" }
  | { kind: "main" } | { kind: "street" }
  | { kind: "highway" } | { kind: "country-main" } | { kind: "town"; highway: boolean };

/**
 * The speed limit on a road, km/h, as Kuwait posts them: 120 on the highways out across the
 * country, 100 on the radial expressways and the outer ring roads, 80 on the inner rings, the Gulf
 * Road, the two-lane country roads and a highway through a town, 60 on the city's main streets and
 * the other roads through the towns, 45 in the residential blocks.
 */
export function speedLimit(r: LimitRoad): 45 | 60 | 80 | 100 | 120 {
  switch (r.kind) {
    case "highway": return 120;
    case "radial": return 100;
    case "ring": return r.no >= 4 ? 100 : 80;
    case "coast": case "country-main": return 80;
    case "town": return r.highway ? 80 : 60;
    case "main": return 60;
    case "street": return 45;
  }
}

/** the sign for a speed limit */
export function limitSign(kmh: 45 | 60 | 80 | 100 | 120): RoadSignId {
  return `speed-${kmh}` as RoadSignId;
}

/**
 * Room taken beside the roads by the furniture (lamps, lights, signs, shelters…), so that no sign
 * stands on another thing: each a circle on the ground, kept in 16 m cells.
 */
export class Clearance {
  private readonly cells = new Map<string, [number, number, number][]>();
  /** how many have been marked */
  count = 0;

  mark(x: number, z: number, r: number): void {
    const key = `${Math.floor(x / 16)},${Math.floor(z / 16)}`;
    (this.cells.get(key) ?? this.cells.set(key, []).get(key)!).push([x, z, r]);
    this.count++;
  }

  /** is a circle of radius r at (x, z) clear of everything marked? */
  clear(x: number, z: number, r: number): boolean {
    const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) {
      for (const [ox, oz, or] of this.cells.get(`${i},${j}`) ?? []) if (Math.hypot(ox - x, oz - z) < or + r) return false;
    }
    return true;
  }

  /** mark it if it's clear; whether it was */
  take(x: number, z: number, r: number): boolean {
    if (!this.clear(x, z, r)) return false;
    this.mark(x, z, r);
    return true;
  }
}
