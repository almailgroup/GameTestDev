/**
 * The rules of driving that don't need a screen or a physics world: what the pedals and the wheel
 * do with what the player presses, which vehicle is the one to get into, where to get out, when a
 * vehicle is on its roof, when it's in the sea, and where a parked one can go. Tested on its own.
 *
 * Headings: 0 faces +z, and a vehicle facing `yaw` points along (sin yaw, cos yaw), as everywhere
 * in the game. A vehicle's own frame has +x on its left.
 */

/** What the driver asks for this frame (keyboard, controller). */
export interface DriverWish {
  /** 0 … 1: accelerator */
  throttle: number;
  /** 0 … 1: brake (and reverse, once stopped) */
  brake: number;
  /** -1 … 1: right (+) or left */
  steer: number;
  handbrake: boolean;
}

/** What goes to the vehicle's controller (Jolt's WheeledVehicleController.SetDriverInput). */
export interface DriverInput {
  /** -1 … 1: engine forward (+) or in reverse */
  forward: number;
  /** -1 … 1: wheel turned right (+) */
  right: number;
  /** 0 … 1 */
  brake: number;
  handBrake: number;
  /** a burnout: one axle's held by the brakes, the driven one spins (see `burnout`) */
  burn?: boolean;
}

/** Below this, m/s, the brake pedal means reverse (and the accelerator, going backwards, means go). */
export const CREEP = 1.2;
/** a trigger pulled less than this (a worn one never quite comes back up) isn't a foot on the pedal */
export const REST = 0.1;

/**
 * The pedals: the accelerator drives forward, the brake brakes; stopped (or nearly), the brake
 * pedal drives backwards, and going backwards the accelerator brakes first. `forwardSpeed` is the
 * vehicle's speed along its own nose, m/s (negative backwards). Above `topSpeed` the engine's let off.
 */
export function pedals(wish: DriverWish, forwardSpeed: number, topSpeed = Infinity): { forward: number; brake: number } {
  const t = clamp01(wish.throttle), b = clamp01(wish.brake);
  let forward = 0, brake = 0;
  if (t > 0 && forwardSpeed < -CREEP) brake = t;
  else if (b > 0 && forwardSpeed > CREEP) brake = b;
  else forward = t - b;
  // (past its top speed it coasts: no more push)
  if (forward > 0 && forwardSpeed > topSpeed) forward = 0;
  if (forward < 0 && -forwardSpeed > Math.min(topSpeed, 12)) forward = 0;
  return { forward, brake };
}

/** What of a car its steering goes by (a DriveSpec has them all): its lock (rad), its wheels, its steering wheel's turns lock to lock, the most it corners at (g), and how much its steering gives (rad/g). */
export interface Steers { steer: number; turns: number; pad: number; give: number; wheels: readonly { z: number }[] }

/** how fast a driver turns the steering wheel, turns/s (and how much quicker it comes back) */
const HANDS = 2.3, BACK = 2.1;

/**
 * The steering wheel: it turns towards what's asked at a steady rate (a keyboard's all-or-nothing
 * becomes a smooth turn), comes back to the middle faster than it goes out, and turns less at
 * speed (a full lock at 100 km/h would spin anything). Returns the new position, -1 … 1. With
 * `car`, as fast as hands turn its wheel (a truck's three and a half turns take longer than a
 * muscle car's two and a half), as far as it can use.
 */
export function steerToward(current: number, wish: number, speed: number, dt: number, car?: Steers): number {
  const limit = steerLimit(speed, car);
  const target = Math.max(-1, Math.min(1, wish)) * limit;
  // (back towards the middle, or over to the other side: quicker)
  const back = Math.abs(target) < Math.abs(current) || target * current < 0;
  const out = car ? Math.min(3.2, Math.max(1, (2 * HANDS) / car.turns)) : 2.6;
  const rate = !car ? (back ? 5.5 : 2.6) : back ? Math.min(6, out * BACK) : out;
  const d = target - current, step = rate * dt;
  return Math.abs(d) <= step ? target : current + Math.sign(d) * step;
}

/**
 * How much of full lock is allowed at `speed` m/s: all of it slow, about a quarter at 30 m/s. With
 * `car`: what turns it as hard as its tyres hold at that speed and a little over, so a key held down
 * takes it to its limit, not far past it with its front tyres scrubbing.
 */
export function steerLimit(speed: number, car?: Steers): number {
  const v = Math.abs(speed);
  if (!car) return 1 / (1 + Math.max(0, v - 4) / 9);
  let front = -Infinity, back = Infinity;
  for (const w of car.wheels) { front = Math.max(front, w.z); back = Math.min(back, w.z); }
  // (the bend's own angle, L · a / v²; what its steering gives at that g; and the front tyres' slip beyond the back ones')
  const want = Math.atan(((front - back) * car.pad * 9.81) / Math.max(1, v * v)) + car.give * car.pad + OVER;
  return Math.min(1, want / car.steer);
}

/** rad of steering past what the bend itself needs, at the limit */
const OVER = 0.055;

/** Put it together: the pedals, the wheel and the handbrake, for this frame. */
export function driverInput(wish: DriverWish, forwardSpeed: number, steerNow: number, dt: number, topSpeed = Infinity, car?: Steers): DriverInput {
  const p = pedals(wish, forwardSpeed, topSpeed);
  return { forward: p.forward, brake: p.brake, right: steerToward(steerNow, wish.steer, forwardSpeed, dt, car), handBrake: wish.handbrake ? 1 : 0 };
}

// ---- nothing sudden ---------------------------------------------------------------------------

/** a pedal under a key: seconds from nothing to the floor, and back up (a foot's own time) */
export const FOOT = { gasDown: 0.2, gasUp: 0.12, brakeDown: 0.2, brakeUp: 0.12 };

/**
 * A pedal worked by a key: held, it goes down over `down` s, let go it comes up over `up` s, at a
 * steady pace (a key's all-or-nothing would be a kick in the back each time). Where it is now, 0 … 1.
 * A trigger's own pull needs none of this: it's passed as it is.
 */
export function easePedal(now: number, held: boolean, dt: number, down: number, up: number): number {
  return held ? Math.min(1, now + dt / down) : Math.max(0, now - dt / up);
}

/** a steering wheel in a driver's hands: where it is (−1 … 1 of its lock, + right) and how fast it's turning (1/s) */
export interface Hands { at: number; rate: number }

/** s: the hands getting the wheel up to speed; and, at speed, how long they take out to as far as it's let go, and back (for hands of 1.5 locks a second: quicker ones are quicker) */
const HANDS_EASE = 0.08, SWEEP_OUT = 0.3, SWEEP_BACK = 0.22;

/**
 * `steerToward` with nothing sudden in it, for the car being driven: the wheel gathers speed and
 * slows into where it's going (no start or stop in a single step), and at speed, where only a
 * little of the lock is any use, it sweeps that little in the time hands take, not in a blink: a key
 * held still takes the car to its limit, but leaning into it, and letting go lets it out as gently.
 * `hands` is kept from step to step. Each car's own quickness stays (`car.turns`).
 * With `slide` (the way it's going, off its nose: rad, + to the right) the wheel turns into a slide
 * as a real one does (see `intoSlide`).
 */
export function steerSmooth(hands: Hands, wish: number, speed: number, dt: number, car?: Steers, slide = 0): number {
  const limit = steerLimit(speed, car), asked = Math.max(-1, Math.min(1, wish)), self = car && speed > 0 ? intoSlide(asked, slide, speed) / car.steer : 0;
  const target = Math.max(-1, Math.min(1, asked * limit + self));
  const d = target - hands.at;
  const back = Math.abs(target) < Math.abs(hands.at) || target * hands.at < 0;
  const out = car ? Math.min(3.2, Math.max(1, (2 * HANDS) / car.turns)) : 2.6;
  const top = !car ? (back ? 5.5 : 2.6) : back ? Math.min(6, out * BACK) : out;
  const reach = Math.max(limit, Math.abs(hands.at), Math.abs(target));
  // (a slide's caught as fast as hands go)
  const most = self * d > 0 ? Math.min(6, out * BACK) : Math.min(top, (reach / (back ? SWEEP_BACK : SWEEP_OUT)) * (out / 1.5));
  const gain = most / HANDS_EASE, step = gain * dt;
  // (no faster than can still slow, a step at a time, to stop on the mark)
  const want = Math.sign(d) * Math.min(most, Math.sqrt(2 * gain * Math.abs(d) + step * step * 0.25) - step * 0.5);
  const dv = want - hands.rate;
  hands.rate = Math.abs(dv) <= step ? want : hands.rate + Math.sign(dv) * step;
  const next = hands.at + hands.rate * dt;
  // (on the mark: the last of the way there, and there it stays)
  if ((target - next) * d <= 0) { hands.rate = d / dt; hands.at = target; }
  else hands.at = next;
  return hands.at;
}

/** a car's nose is this far off its way in any fast bend, rad: it isn't a slide till it's more; and how much of the rest the front wheels take up by themselves */
const SET = 0.07, SELF = 0.85;
/**
 * How far the front wheels turn into a slide of themselves, rad: a car's steering is made to trail
 * the way it's going (its castor), so with the tail out the wheel spins round to the way it's
 * sliding through the driver's hands, and what the driver steers is on top of that. That's what
 * makes a slide something to hold and to catch: held to its limit at speed alone, the wheel has nowhere
 * near the lock it takes. Steered the other way (kept in the bend, to hang the tail out), hands hold it against that.
 */
export function intoSlide(wish: number, slide: number, speed: number): number {
  const over = Math.max(0, Math.min(1.1, Math.abs(slide)) - SET) * Math.sign(slide);
  return over * SELF * (wish * slide < 0 ? 1 - Math.abs(wish) : 1) * Math.min(1, Math.max(0, (speed - 3) / 4));
}

/** a stop's eased from this speed down, m/s; rolling slower than `STOPPED` it's as good as stopped: the other gear's taken */
export const SOFT = 3, STOPPED = 0.25;
/** the share of the brakes still on as it comes to rest (enough on any road; not on a steep ramp or bank: see `Roll`) */
const LAST = 0.3;
/** eased brakes that haven't slowed it by this much (m/s) in this long (s) aren't going to stop it: it's on a steep slope */
const SLOWS = 0.05, STEEP = 0.3;

/** kept from step to step by `settleStop`: the slowest it's been rolling (m/s), and how long since it last got slower (s) */
export interface Roll { v: number; t: number }

/**
 * The last of a stop, and the turn from braking into going the other way. `pedals` holds the brakes
 * full on down to `CREEP`, lets them go there and takes the other gear with the car still rolling:
 * the nose dives, then springs up. Here, for the car being driven, the brakes ease off with the last
 * few km/h (as a chauffeur stops: about a quarter of a metre further), stay on until it's all but
 * still, and fade out as the other gear takes up. Changes `d` (what `driverInput` gave) and returns it.
 * With `roll`: on a slope too steep for the eased brakes to stop it, the pedals are left as they
 * were (brakes full on, then the other gear), till it's going the way it's asked to.
 */
export function settleStop(d: DriverInput, forwardSpeed: number, dt = 0, roll?: Roll): DriverInput {
  const v = Math.abs(forwardSpeed);
  // (asked to go against the way it's rolling: the pedal that stopped it, still held)
  const against = d.forward * forwardSpeed < 0;
  if (v >= SOFT || (!against && (d.forward !== 0 || d.brake <= 0))) {
    if (roll) { roll.v = v; roll.t = 0; }
    return d;
  }
  if (roll) {
    if (roll.t >= STEEP) return d;
    if (v < roll.v - SLOWS) { roll.v = v; roll.t = 0; } else roll.t += dt;
  }
  const pedal = against ? Math.abs(d.forward) : d.brake;
  if (v > STOPPED) {
    d.brake = pedal * (LAST + (1 - LAST) * ((v - STOPPED) / (SOFT - STOPPED)));
    d.forward = 0;
  } else d.brake = pedal * LAST * (v / STOPPED);
  return d;
}

/** a burnout is begun slower than this, m/s, and goes on till it's crept or slid faster than that */
const BURN_IN = 1.6, BURN_OUT = 5;
/** kept from step to step by `burnout`: it's doing one; it's over but the brake's still down */
export interface Burn { on: boolean; after: boolean }

/**
 * Standing (or nearly), the accelerator and the brake both down: a burnout. The brakes hold the one
 * axle and let the driven one spin, as hard as the accelerator's pressed; the brake let go, it's off
 * with them alight. Let go of the accelerator first and the brake pedal only holds it still: it isn't
 * reverse till it's been up. Changes `d` (what `driverInput` gave) and returns it.
 */
export function burnout(d: DriverInput, wish: DriverWish, forwardSpeed: number, b: Burn): DriverInput {
  const v = Math.abs(forwardSpeed), both = wish.throttle > 0.2 && wish.brake > 0.2;
  if (both && v < (b.on ? BURN_OUT : BURN_IN)) {
    b.on = b.after = true;
    d.forward = wish.throttle; d.brake = 1; d.burn = true;
    return d;
  }
  b.on = false;
  if (wish.brake <= REST) b.after = false;
  if (b.after && !both) { d.forward = 0; d.brake = wish.brake; }
  return d;
}

/**
 * A vehicle's horn by its weight (kg): the lower of its two notes, Hz. A small car's is high and
 * thin, a big pickup's or a 4x4's low (about 540 Hz at a tonne, 350 at three).
 */
export function hornNote(mass: number): number {
  return Math.round(540 - 95 * Math.max(-0.7, Math.min(2.2, (mass - 1000) / 1000)));
}

// ---- the gearbox ------------------------------------------------------------------------------

/** An automatic gearbox's state: the gear (−1 reverse, 0 neutral), the clutch (0 out … 1 in), seconds since it last changed, and seconds left of a change. */
export interface Gearbox { gear: number; clutch: number; since: number; shifting: number }

export function gearbox(): Gearbox {
  return { gear: 1, clutch: 1, since: 10, shifting: 0 };
}

/** seconds a change takes with the clutch out, then letting it in; and the least time between changes (no hunting) */
export const SHIFT_OUT = 0.14, SHIFT_IN = 0.2, SHIFT_WAIT = 0.8;

/**
 * Drive an automatic gearbox one step: up a gear near the top of the revs on full throttle (sooner
 * on less, as a real one does, but never so soon the next gear would be below where it changes down), down one low down (only
 * if the lower gear wouldn't be over the top at once), down for a kick of the accelerator when the
 * lower gear has the room, reverse on the brake pedal when stopped. The clutch is out while a gear
 * changes and while braking (the engine doesn't fight the brakes, or stall), in when driving.
 * `wheelRpm`: the driven wheels' revs (+ forward); `forward`, `brake`: what's asked (as the controller takes them).
 */
export function shiftGears(b: Gearbox, o: { forward: number; brake: number; wheelRpm: number; gears: readonly number[]; final: number; shiftUp: number; shiftDown: number; dt: number; /** seconds a change takes in all (this box's) */ shift?: number }): Gearbox {
  const { forward, gears, final, shiftUp, shiftDown, dt } = o;
  const shift = o.shift ?? SHIFT_OUT + SHIFT_IN, shiftIn = (shift * SHIFT_IN) / (SHIFT_OUT + SHIFT_IN), wait = Math.min(SHIFT_WAIT, 0.35 + shift * 1.4);
  b.since += dt;
  const revs = (g: number) => Math.abs(o.wheelRpm) * Math.abs(g > 0 ? gears[g - 1]! : g < 0 ? gears[0]! : 0) * final;
  const change = (g: number) => { if (g !== b.gear) { b.gear = g; b.since = 0; b.shifting = shift; } };
  if (forward < 0 && b.gear >= 0) change(-1);
  else if (forward > 0 && b.gear <= 0) change(1);
  else if (b.gear > 0 && b.since > wait && b.shifting <= 0) {
    const g = b.gear, now = revs(g);
    const early = g < gears.length ? shiftDown * 1.3 * gears[g - 1]! / gears[g]! : shiftUp;
    const up = Math.min(shiftUp, early + (shiftUp - early) * Math.max(0, Math.min(1, (forward - 0.3) / 0.7)) ** 2);
    if (now > up && g < gears.length) change(g + 1);
    else if (g > 1 && now < shiftDown && revs(g - 1) < shiftUp * 0.92) change(g - 1);
    // (a kick of the accelerator: down one, if the engine has room in it)
    else if (g > 1 && forward > 0.95 && now < shiftUp * 0.45 && revs(g - 1) < shiftUp * 0.82) change(g - 1);
  }
  if (b.shifting > 0) b.shifting = Math.max(0, b.shifting - dt);
  const target = forward !== 0 ? 1 : o.brake > 0 ? 0 : 0.6;
  // (a quick box never quite lets go)
  b.clutch = b.shifting > shiftIn ? Math.max(0, target * (0.5 - shift * 1.6)) : b.shifting > 0 ? target * Math.max(0.5 - shift * 1.6, 1 - b.shifting / shiftIn) : target;
  return b;
}

// ---- getting in and out -----------------------------------------------------------------------

/** A vehicle as the rules see it: where it is, which way it faces, its size and its speed. */
export interface VehicleSpot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  length: number;
  width: number;
  /** m/s */
  speed: number;
}

/** How near its side the player must be to get in, m (from the body, not its middle). */
export const REACH = 2.2;
/** The fastest a vehicle can be going for the player to get in, m/s. */
export const BOARD_SPEED = 3;
/** The fastest it can be going for the driver to get out (it brakes until then), m/s. */
export const ALIGHT_SPEED = 2.5;

/** How far a point is from a vehicle's outline (0 inside it), m, on the ground. */
export function distanceToBox(px: number, pz: number, v: Pick<VehicleSpot, "x" | "z" | "yaw" | "length" | "width">): number {
  const dx = px - v.x, dz = pz - v.z, s = Math.sin(v.yaw), c = Math.cos(v.yaw);
  // along its nose, and across it
  const along = dx * s + dz * c, across = dx * c - dz * s;
  const ox = Math.max(0, Math.abs(across) - v.width / 2), oz = Math.max(0, Math.abs(along) - v.length / 2);
  return Math.hypot(ox, oz);
}

/**
 * The vehicle to get into: of those the player (at px, py, pz, facing `heading`) could reach, the
 * nearest, counting one in front of them a little nearer than one behind. -1 if none.
 */
export function nearestVehicle(px: number, py: number, pz: number, heading: number, list: readonly VehicleSpot[], reach = REACH): number {
  let best = -1, score = Infinity;
  const fx = Math.sin(heading), fz = Math.cos(heading);
  for (let i = 0; i < list.length; i++) {
    const v = list[i]!;
    if (Math.abs(v.y - py) > 2.5 || v.speed > BOARD_SPEED) continue;
    const d = distanceToBox(px, pz, v);
    if (d > reach) continue;
    const toX = v.x - px, toZ = v.z - pz, n = Math.hypot(toX, toZ) || 1;
    const facing = (toX * fx + toZ * fz) / n;
    const s = d - 0.35 * facing;
    if (s < score) { score = s; best = i; }
  }
  return best;
}

/** the movement controls as they stood when the player asked to get in (a direction, or none) */
export interface HeldPush { x: number; y: number }

/** The movement controls (x, y: −1 … 1 each) held as the button's pressed: what doesn't yet count as changing their mind (`pushedAway`). */
export function heldPush(x: number, y: number): HeldPush {
  const p = Math.hypot(x, y);
  return p > 0.3 ? { x: x / p, y: y / p } : { x: 0, y: 0 };
}

/**
 * Walking up to a vehicle's door by itself: does the player's push at the controls take them back?
 * Any push does, but one they were already giving when they pressed the button (they ran up to it):
 * that counts once it's let go (`held` is noted so), or turned well away.
 */
export function pushedAway(held: HeldPush, x: number, y: number): boolean {
  const p = Math.hypot(x, y);
  if (p < 0.2) held.x = held.y = 0;
  return p > 0.3 && (x * held.x + y * held.y) / p < 0.6;
}

/** Whether someone can get in now (on their feet, not knocked down or busy, the vehicle slow enough). */
export function canBoard(o: { onFeet: boolean; busy: boolean; vehicleSpeed: number }): boolean {
  return o.onFeet && !o.busy && o.vehicleSpeed <= BOARD_SPEED;
}

/**
 * Where to try putting the driver down on getting out, best first (in the world, x and z): beside
 * the driver's door (its left), then the other side, then behind, then in front. `seatAlong` is how
 * far forward the seat is from the vehicle's middle.
 */
export function exitSpots(v: Pick<VehicleSpot, "x" | "z" | "yaw" | "length" | "width">, seatAlong = 0): [number, number][] {
  const s = Math.sin(v.yaw), c = Math.cos(v.yaw);
  // its left (+x of its own frame) is (cos yaw, -sin yaw) in the world
  const lx = c, lz = -s, fx = s, fz = c;
  const side = v.width / 2 + 0.55, end = v.length / 2 + 0.7;
  const at = (across: number, along: number): [number, number] => [v.x + lx * across + fx * along, v.z + lz * across + fz * along];
  return [at(side, seatAlong), at(-side, seatAlong), at(side, seatAlong - 1.2), at(-side, seatAlong - 1.2), at(0, -end), at(0, end), at(side + 1, 0), at(-side - 1, 0)];
}

// ---- trouble ----------------------------------------------------------------------------------

/** How far its roof is from pointing up: the up axis's y (1 upright, 0 on its side, -1 on its roof). */
export function uprightness(q: { x: number; y: number; z: number; w: number }): number {
  return 1 - 2 * (q.x * q.x + q.z * q.z);
}

/** On its side or roof (more than about 55° over) and not moving much: it wants putting back on its wheels. */
export function stranded(up: number, speed: number): boolean {
  return up < 0.57 && speed < 2;
}

/** How deep the water is over ground at `groundY` (0 on land), m. */
export function waterDepth(groundY: number, sea: number): number {
  return Math.max(0, sea - groundY);
}

/** Deeper than this ahead, the shore stops a vehicle, m. */
export const WADE = 0.45;

/**
 * Keep a vehicle out of the sea: given its velocity on the ground (vx, vz) and the water's depth a
 * little ahead of it in that direction, the velocity it may keep. Going into deep water, the part
 * of its speed taking it there is taken away (it stops at the water's edge, as at a wall); along the
 * shore or back out, nothing changes.
 */
export function shoreStop(vx: number, vz: number, depthAhead: number, wade = WADE): { vx: number; vz: number; stopped: boolean } {
  if (depthAhead <= wade) return { vx, vz, stopped: false };
  // (deeper ahead than it can wade: no speed that way, a little bounce back)
  return { vx: -vx * 0.1, vz: -vz * 0.1, stopped: true };
}

// ---- parking ----------------------------------------------------------------------------------

/**
 * Places to try parking vehicles round a spot (x, z, facing `heading`), nearest first: a ring of
 * points `r0` … `r1` m out, each with the heading a parked vehicle there would face (lined up with
 * the spot's own way, or across it). Deterministic for a given `seed`.
 */
export function parkingCandidates(x: number, z: number, heading: number, r0: number, r1: number, seed: number, count = 28): { x: number; z: number; yaw: number }[] {
  const out: { x: number; z: number; yaw: number }[] = [];
  let s = (seed * 2654435761) >>> 0;
  const rand = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (let i = 0; i < count; i++) {
    const r = r0 + (r1 - r0) * (i / Math.max(1, count - 1));
    const a = heading + Math.PI / 2 + (i % 2 ? Math.PI : 0) + (rand() - 0.5) * 1.6;
    const yaw = heading + (rand() < 0.7 ? 0 : Math.PI / 2) + (rand() < 0.5 ? 0 : Math.PI);
    out.push({ x: x + Math.sin(a) * r, z: z + Math.cos(a) * r, yaw });
  }
  return out;
}

/** Whether two parked vehicles (as circles of their half-length, plus a gap) would overlap. */
export function crowded(a: { x: number; z: number; r: number }, others: readonly { x: number; z: number; r: number }[], gap = 0.8): boolean {
  return others.some(o => Math.hypot(o.x - a.x, o.z - a.z) < a.r + o.r + gap);
}

/** The distance from (px, pz) to a polyline's nearest point, m. */
export function distanceToLine(px: number, pz: number, pts: readonly (readonly [number, number])[]): number {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1]!, [bx, bz] = pts[i]!;
    const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
    const t = L2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / L2)) : 0;
    best = Math.min(best, Math.hypot(px - ax - dx * t, pz - az - dz * t));
  }
  if (pts.length === 1) best = Math.hypot(px - pts[0]![0], pz - pts[0]![1]);
  return best;
}

// ---- the chase camera -------------------------------------------------------------------------

/**
 * Where the chase camera wants to look from: behind the vehicle's heading of travel (its nose,
 * or its tail while reversing fast), swung by the player's look offset. Returns the yaw it looks
 * along (the camera sits at -that direction from the vehicle).
 */
export function chaseYaw(vehicleYaw: number, forwardSpeed: number, lookOffset: number): number {
  return vehicleYaw + (forwardSpeed < -4 ? Math.PI : 0) + lookOffset;
}

/** Turn `from` towards `to` (radians) the short way round by a share `k` (0 … 1). */
export function turnToward(from: number, to: number, k: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return from + d * k;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
