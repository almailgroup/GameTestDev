import type { Activity } from "../../life/rhythm";

/** What somebody goes to a place for (playground/crowd/agenda.ts: who, and when). */
export type What =
  | "shop" | "baqala" | "coop" | "mall" | "souq" | "cafe" | "eat"
  | "mosque" | "work" | "school" | "clinic" | "bus" | "park" | "corniche" | "home";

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
 * - `enter`: a way in: the point's its step, just off the wall (or a villa's gate), `heading` into the building;
 *   people go in, out of sight, and come out again later
 */
export interface Hangout {
  kind: "wait" | "queue" | "browse" | "chat" | "sit" | "stroll" | "enter";
  /** what people come for (worked out from the kind, if not given) */
  what?: What;
  x: number; y: number; z: number;
  /** radians, three.js yaw: facing (sin, cos) on the ground */
  heading: number;
  /** m: the room there is round the point */
  r: number;
  /** how many people it holds */
  room: number;
  /** `sit`: where the seat is (furniture the life layer sets out: no need to look for one) */
  seat?: [number, number];
  /** what they hold and sip now and then: a coffee or a glass of tea */
  cup?: "coffee" | "tea";
  /** a social pocket's: when it's wanted (see world/life/rhythm.ts `activityWeight`); with none, any hour */
  does?: Activity;
  /** the places one party takes together (a café table's chairs, a family's picnic): company draws company */
  group?: number;
  /** not open now (a picnic packed away): nobody's sent there */
  shut?: boolean;
}
