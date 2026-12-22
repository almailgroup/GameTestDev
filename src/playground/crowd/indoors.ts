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
  stop?: { yaw: number; secs: number; seat?: [number, number]; still?: boolean };
}

/** somebody's time in a building: in, to each thing they came for, and back to inside the door */
export interface Visit {
  /** whose inside it is (see `there`) */
  at: unknown;
  legs: Leg[];
  /** at the end of it they're out of sight, and stay so for as long as such things take (up the stairs, home) */
  gone?: boolean;
  /** (they've been sent on from there already: see `further`) */
  home?: boolean;
}

export interface Indoors {
  /** the real door nearest (x, z), within `r` m: its middle, and the way out */
  door(x: number, z: number, r: number): { x: number; z: number; nx: number; nz: number } | null;
  /** somebody's at the door by (x, z), on their way in or out: open it for them (it shuts behind them). Is there an inside behind it? */
  open(x: number, z: number, y?: number): boolean;
  /** somebody's just inside a door, at (x, z), come for `what`: where they go (null: there's no inside to be seen, or nowhere free) */
  visit(x: number, z: number, what: string | null, rnd: () => number): Visit | null;
  /** somebody who's been out of sight in there is coming out by the door at (x, z): where they come from (a back room, the stairs) and the way to it (null: as `visit`) */
  from(x: number, z: number, rnd: () => number): { x: number; y: number; z: number; visit: Visit } | null;
  /** is the inside a visit's to still there? */
  there(v: Visit): boolean;
  /** somebody at the end of a visit that takes them out of sight (`gone`), but still in view: on from there (the rest of the stairs, in at a flat's own door); null: nowhere */
  further(v: Visit): Leg[] | null;
  /** can someone on that visit walk straight from a to b, clear of the furniture and the walls? (never on the stairs: `y`, the height they're at) */
  clear(v: Visit, y: number, ax: number, az: number, bx: number, bz: number): boolean;
  /** and a way there round somebody standing at (ox, oz), `r` m from their middle: its corners, where it starts first; null: there's no other way */
  round(v: Visit, y: number, ax: number, az: number, bx: number, bz: number, ox: number, oz: number, r: number): [number, number][] | null;
}
