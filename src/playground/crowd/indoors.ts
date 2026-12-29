/**
 * What the people's director (CityLife.ts) asks of a world whose buildings have insides: where its real
 * doors are, to have one opened, and where somebody goes once in at it, if the inside's there to be seen
 * (real-size Kuwait's: src/world/real/interiors/visits.ts). A world without any gives none, and people go
 * in at a door and are gone.
 */

/** one straight bit of the way inside: to (x, z), a door on it to have opened first (x, z; a flat's own: x, z and its height), and what's done there */
export interface Leg {
  x: number;
  z: number;
  door?: [number, number] | [number, number, number];
  /** there: stand (or sit, on the seat at `seat`) for `secs`, facing `yaw`; `still`: with nothing in hand (at prayer) */
  stop?: { yaw: number; secs: number; seat?: [number, number]; still?: boolean; /** in the rows, at prayer */ pray?: boolean; /** at the racks: out of their shoes, or into them; and where the pair's left (world) */ shoes?: "off" | "on"; shelf?: [number, number, number] };
}

/** whose inside it is, and which floor of it (see `there`) */
export interface Inside { at: unknown }

/** somebody's time in a building: in, to each thing they came for, and back to inside the door */
export interface Visit extends Inside {
  legs: Leg[];
  /** at the end of it they're out of sight, and stay so for as long as such things take (up the stairs, home) */
  gone?: boolean;
  /** (they've been sent on from there already: see `further`) */
  home?: boolean;
}

/** how somebody comes in: from the step in front of the door at `front`; with somebody who's in there before them, and is making for (or at) `beside`; on through, to a room at the back (`aside`) */
export interface Coming { front?: [number, number]; beside?: [number, number]; aside?: boolean; /** how long they'll be at what they came for, s (not said: as long as people are) */ secs?: number }

export interface Indoors {
  /** the real door nearest (x, z), within `r` m: its middle, and the way out */
  door(x: number, z: number, r: number): { x: number; z: number; nx: number; nz: number } | null;
  /** somebody's on their way in at a place, from the step at `front` to (x, z) inside, or `out` again: open the doors on the way (they shut behind them). Whose inside is it? (null: there's none behind it) */
  enter(x: number, z: number, front: [number, number], out?: boolean): Inside | null;
  /** somebody's come to a door on their way about in there: the one by (x, z), or right at (x, z) at the height `y` */
  open(x: number, z: number, y?: number): boolean;
  /** somebody's just inside a door, at (x, z), come for `what`: where they go (null: there's no inside to be seen, or nowhere free) */
  visit(x: number, z: number, what: string | null, rnd: () => number, how?: Coming): Visit | null;
  /** somebody who's been out of sight in there is coming out by the door at (x, z): where they come from (a back room, the stairs) and the way to it (null: as `visit`) */
  from(x: number, z: number, rnd: () => number, front?: [number, number]): { x: number; y: number; z: number; visit: Visit } | null;
  /** the real floor's height just inside a door, at (x, z) (null: there's none open) */
  floor(x: number, z: number, front: [number, number]): number | null;
  /** somebody's done praying (they're to go on to `leg` of their visit): their way out worked out afresh, never before anybody who still is (false: they can't be got past just now) */
  leave(v: Visit, leg: number): boolean;
  /** is the inside a visit's to there, now (at (x, z), if it's asked)? (let go of, and opened again, it's the same one) */
  there(v: Inside, x?: number, z?: number): boolean;
  /** somebody at the end of a visit that takes them out of sight (`gone`), but still in view: on from there (the rest of the stairs, in at a flat's own door); null: nowhere */
  further(v: Visit): Leg[] | null;
  /** can someone in there walk straight from a to b, clear of the furniture and the walls? (never on the stairs: `y`, the height they're at) */
  clear(v: Inside, y: number, ax: number, az: number, bx: number, bz: number): boolean;
  /** and a way there round somebody standing at (ox, oz), `r` m from their middle: its corners, where it starts first; null: there's no other way */
  round(v: Inside, y: number, ax: number, az: number, bx: number, bz: number, ox: number, oz: number, r: number): [number, number][] | null;
}
