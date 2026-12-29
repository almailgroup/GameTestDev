import type { Sex } from "../../engine/character/params";
import { rush, within } from "../life/rhythm";
import type { Category, RoadKind } from "./catalog";

/**
 * Who's in each vehicle of the traffic besides its driver: how many, who they are to each other, and
 * which seat each has. No two cars the same: a man alone on his way to work, a couple, a family
 * filling an SUV to its third row, friends, workmen three to a pickup's cab, somebody driven about
 * in the back of a big saloon with the seat beside the driver empty.
 *
 * How many is settled when the vehicle comes onto the road (`aboardFor`: from its own number, the
 * kind of vehicle, the kind of road and the hour: fuller in the evening and out of town, emptier in
 * the rush, and never more than the vehicle seats) and stays with it; who they are and where they sit is worked out from that and the
 * seats the vehicle really has (`partyOf`: Boarding.ts `Cabin.seats`, measured on its model), the
 * same each time it comes near. Parked vehicles have nobody in them.
 *
 * Plain numbers in and out: no three.js.
 */

/** a seat other than the driver's: its row (0 beside the driver, 1 behind, 2 the third row) and its side (1 the driver's, −1 the other, 0 the middle) */
export interface SeatAt { row: number; side: number }

/** what a vehicle's people are to each other */
export type PartyKind = "alone" | "couple" | "family" | "friends" | "workers" | "driven";

/** one of them: the seat they have (which of the vehicle's seats), their own seed, and what's known of them before they're made */
export interface Rider {
  seat: number;
  seed: number;
  sex?: Sex;
  elder?: boolean;
  /** where they'd be dressed for (people/look.ts `Place`) */
  place: "street" | "homes" | "works" | "offices";
  /** what they mostly do on the way (TrafficCabs: a rider's manner): 0 … 1 each, from their own seed */
  manner: number;
}

export interface Party { kind: PartyKind; riders: Rider[] }

/** a number 0 … 1 from two whole numbers, the same every time */
function toss(a: number, b: number): number {
  let t = (Math.imul(a ^ 0x3c6ef372, 0x9e3779b1) ^ Math.imul(b + 1, 0x85ebca6b)) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** how many are aboard each kind of vehicle, the driver counted: the share with one, with two, and so on */
const ABOARD: Record<Category, readonly number[]> = {
  suv: [34, 24, 15, 12, 8, 4, 3], luxury_suv: [36, 26, 14, 11, 7, 4, 2], pickup: [48, 28, 11, 8, 5], sedan: [45, 27, 13, 10, 5],
  hatchback: [50, 30, 12, 8], coupe: [58, 37, 4, 1], van: [38, 44, 18], taxi: [34, 36, 20, 10], bus: [100], truck: [70, 30], motorbike: [93, 7], sand: [100],
};

/** how many seats besides the driver's a vehicle has whose model isn't measured beforehand (measured.ts): the Cybertruck's four; anything else, the one beside the driver */
export const UNMEASURED_SEATS = { cyber: 4, other: 1 } as const;

/**
 * How many are in a vehicle, its driver counted, as it comes onto the road: by its own number, what
 * kind it is, the road and the hour (null: any). The rush is people on their own on the way to work;
 * the evening, and the highways and the desert's tracks, are families and friends going somewhere.
 */
export function aboardFor(uid: number, category: Category, road: RoadKind, hour: number | null, seats = Infinity): number {
  const all = ABOARD[category] ?? ABOARD.sedan;
  // (never more than it seats: `seats` besides the driver's. Those who'd have been more fill it: a cargo van's
  // two seats both taken, a coupe with nowhere to sit in the back two up)
  const shares = seats + 1 < all.length ? all.slice(0, Math.max(1, seats + 1)) : all;
  if (shares !== all) for (let i = shares.length; i < all.length; i++) (shares as number[])[shares.length - 1]! += all[i]!;
  // (how much of the "alone" share is left)
  const alone = (hour === null ? 1 : rush(hour) ? 1.4 : within(hour, 19.5, 1) ? 0.72 : within(hour, 1, 6) ? 1.2 : 1) * (road === "highway" ? 0.85 : road === "track" ? 0.6 : 1);
  let sum = 0;
  for (let i = 0; i < shares.length; i++) sum += shares[i]! * (i === 0 ? alone : 1);
  let at = toss(uid, 11) * sum;
  for (let i = 0; i < shares.length; i++) { at -= shares[i]! * (i === 0 ? alone : 1); if (at < 0) return i + 1; }
  return shares.length;
}

/** the seats in the order a party of each kind takes them: beside the driver first, then the back from the kerb's side in, then the third row; or the back first, for someone driven */
function order(seats: readonly SeatAt[], backFirst: boolean): number[] {
  const rank = (s: SeatAt): number => (backFirst ? (s.row === 1 ? 0 : s.row === 0 ? 5 : s.row) : s.row) * 10 + (s.side < 0 ? 0 : s.side > 0 ? 1 : 2);
  return seats.map((_, i) => i).sort((a, b) => rank(seats[a]!) - rank(seats[b]!));
}

/**
 * The people in vehicle `uid` besides its driver: `aboard` of them with the driver counted (as
 * `aboardFor` settled), or as many as it has `seats` for; who they are goes by the kind of vehicle
 * and whether its driver is a man or a woman.
 */
export function partyOf(uid: number, category: Category, seats: readonly SeatAt[], aboard: number, driver: Sex): Party {
  const n = Math.max(0, Math.min(aboard - 1, seats.length));
  if (n === 0) return { kind: "alone", riders: [] };
  const r = toss(uid, 23), man = driver === "male";
  const work = category === "pickup" || category === "van" || category === "truck", grand = category === "luxury_suv" || category === "sedan";
  const back = seats.filter(s => s.row > 0).length;
  // what they are to each other
  let kind: PartyKind;
  if (category === "taxi") kind = "driven";
  else if (work && man && r < (category === "van" ? 0.8 : 0.45)) kind = "workers";
  else if (grand && back > 0 && n <= 2 && man && r > 0.9) kind = "driven";
  else if (n === 1) kind = r < 0.5 ? "couple" : "friends";
  else kind = r < (category === "coupe" || category === "hatchback" ? 0.3 : 0.62) ? "family" : "friends";
  const take = order(seats, kind === "driven");
  const other: Sex = man ? "female" : "male";
  const riders: Rider[] = [];
  for (let i = 0; i < n; i++) {
    const a = toss(uid, 40 + i), seed = (Math.imul(uid ^ 0x51ed270b, 0x2c1b3c6d) ^ Math.imul(i + 1, 0x297a2d39)) >>> 1;
    const rider: Rider = { seat: take[i]!, seed, place: "street", manner: toss(uid, 60 + i) };
    if (kind === "workers") { rider.sex = "male"; rider.place = "works"; rider.elder = false; }
    else if (kind === "driven") { rider.place = category === "taxi" ? "street" : "offices"; if (a < 0.2) rider.elder = true; }
    else if (kind === "couple") { rider.sex = man || a < 0.35 ? other : "female"; rider.place = "homes"; }
    else if (kind === "friends") { rider.sex = driver; rider.elder = false; }
    else {
      // a family: husband or wife beside the driver (a woman driving: as often her mother or sister), the young ones behind, a grandparent now and then
      rider.place = "homes";
      if (i === 0) rider.sex = man || a < 0.4 ? other : "female";
      else if (a < 0.16) rider.elder = true;
      else rider.elder = false;
    }
    riders.push(rider);
  }
  return { kind, riders };
}

/**
 * Seeds for a vehicle's people such that no two of them look alike: any whose look (`keyOf`: what
 * tells one body from another) somebody before them in the list has is drawn again, up to a few times.
 */
export function unalike(seeds: readonly number[], keyOf: (seed: number, i: number) => string): number[] {
  const seen = new Set<string>(), out: number[] = [];
  seeds.forEach((s0, i) => {
    let s = s0, key = keyOf(s, i);
    for (let k = 1; k < 8 && seen.has(key); k++) { s = (Math.imul(s0 ^ k, 0x9e3779b1) ^ (k * 0x632be5ab)) >>> 1; key = keyOf(s, i); }
    seen.add(key);
    out.push(s);
  });
  return out;
}

/** What tells one person in a car from the next at a glance: a man or a woman, what they wear and its colour, how tall, how heavy, their skin. */
export function lookKey(p: { sex: string; height: number; weight: number; look: { skin: number; top: { color: string }; wear?: { dress: string } } }): string {
  return `${p.sex}|${p.look.wear?.dress ?? ""}|${p.look.top.color}|${Math.round(p.height / 4)}|${Math.round(p.weight * 2.5)}|${Math.round(p.look.skin * 8)}`;
}
