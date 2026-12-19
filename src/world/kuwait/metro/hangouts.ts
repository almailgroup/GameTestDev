/**
 * Somewhere people gather: the district builder marks these as it places a bus shelter, a café
 * terrace, a co-op's doors, a souq alley … and the crowd fills them.
 *
 * - `wait`: stand about facing `heading`, for minutes (a bus stop, outside a mosque)
 * - `queue`: line up, the first at the point, the rest behind it (back along -heading)
 * - `browse`: stand facing `heading` a short while, then move on (a stall, a shop window)
 * - `chat`: two or three stand in a ring of `r` round the point, facing each other
 * - `sit`: a seat at the point, facing `heading` (a bench, a café chair)
 * - `stroll`: wander about inside `r` of the point (a park, a promenade, a market's walk)
 */
export interface Hangout {
  kind: "wait" | "queue" | "browse" | "chat" | "sit" | "stroll";
  x: number; y: number; z: number;
  /** radians, three.js yaw: facing (sin, cos) on the ground */
  heading: number;
  /** m: the room there is round the point */
  r: number;
  /** how many people it holds */
  room: number;
}
