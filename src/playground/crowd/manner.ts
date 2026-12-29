import { gaitOf, OLD, type Gait, type GaitBody } from "../../engine/character/gait";
import { rng } from "../../engine/character/params";
import { personaOf, type Persona as Self } from "../../engine/character/persona";

/**
 * How one person goes about in the street, all of it from who they are (engine/character/persona.ts), so that it
 * adds up: the one who's always late walks fast, stops for nobody, paces at the bus stop and looks at the time;
 * the sociable one ambles, looks at everybody and stops to talk; the shy keep their distance and their eyes down.
 * The crowd (Crowd.ts) moves them by it, the director (CityLife.ts) picks what they go out for by `kind`.
 */
export interface Persona {
  /** what they're out for, mostly: the director's sorts of people (agenda.ts) */
  kind: Role;
  /** chance of stopping a while on arriving somewhere */
  stops: number;
  /** how long a stop lasts, s */
  stand: [number, number];
  /** at least this far to the next place they head for, m */
  far: number;
  /** room they keep from others (centre to centre), m */
  space: number;
  /** 0 … 1: how much they look at someone passing close */
  look: number;
  /** a fight near them: run off, stop and watch, or carry on */
  onFight: "flee" | "watch" | "ignore";
  /** how fast they walk, m/s (a jogger: how fast they run) */
  speed: number;
  /** getting on: slower, and readier to sit */
  elder: boolean;
  /** 0 … 1: how readily they stop and talk */
  social: number;
  /** how far to the right of the middle of the pavement they like to keep, m */
  side: number;
  /** who they are, and how they walk and run (engine/character) */
  is: Self;
  gait: Gait;
  /** how big and quick their gestures are when they talk, 0.5 (hardly a hand lifted) … 1.5 (the whole arm in it) */
  lively: number;
  /** 0 … 1: how much of the talking they do in company (and how long they go on) */
  talkative: number;
  /** looks about them (a shop front, the other side of the street, the sky) this many times a minute */
  glances: number;
  /** kept waiting: stands still, shifts from foot to foot, walks up and down, or keeps looking at the time */
  waits: Waits;
  /** standing about: fidgets (the sample's idle breaks) a second */
  fidget: number;
  /** what the hands do when there's nothing to do: standing, this often (times a second); a restless person's are never still */
  busy: number;
  /** walking with nothing in them: behind the back, folded in front, or (null) swinging */
  walks: "behind" | "clasp" | null;
  /** what's theirs to hold: prayer beads run through the fingers, a phone (`reads`: looked at as they walk; `calls`: more at the ear than in the hand) */
  own: "beads" | "phone" | null;
  reads: boolean;
  calls: boolean;
  /** sitting: how far forward (+, on the edge of the seat) or back (−, at their ease) they lean from the seat's own clip, radians */
  sits: number;
  /** 0 … 1: hit, they fight back if this is under the panel's "fight back" share (the bold do) */
  temper: number;
}

export const ROLES = ["stroller", "commuter", "loiterer", "jogger", "nervous"] as const;
export type Role = (typeof ROLES)[number];
export const WAITS = ["still", "shifts", "paces", "clock"] as const;
export type Waits = (typeof WAITS)[number];

const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));

/** What somebody's out for, mostly, from who they are (`walking`: not a jogger, whatever they'd rather). */
export function roleOf(p: Self, walking = false): Role {
  const r = rng((Math.imul(p.seed | 0, 0xc2b2ae35) ^ 0x51ab) >>> 0)();
  if (!walking && r < 0.27 && p.energy > 0.5 && p.age < 0.55 && p.heavy < 0.62) return "jogger";
  if (p.hurry > 0.56) return "commuter";
  if (p.bold < 0.36 && p.sociable < 0.6) return "nervous";
  if (p.hurry < 0.45 && p.sociable > 0.45) return "loiterer";
  return "stroller";
}

/**
 * The person with this seed, as they go about. What's known of their body makes it fit: `woman`, `build`
 * (−1 thin … 1 heavy), `height` (cm), `robe` (anything long that hangs to the feet), `shoes`: what their walk's
 * made in (gait.ts); `robed` (a dishdasha and headdress: the men who carry prayer beads); `beads`: he has some on him; `walking`: not out
 * for a run; `age` (0 … 1, old from gait.ts's OLD up) where the body was made by somebody else and looks it.
 */
export function mannerOf(seed: number, o: { woman?: boolean; build?: number; robed?: boolean; beads?: boolean; walking?: boolean; age?: number; height?: number; robe?: boolean; shoes?: GaitBody["shoes"] } = {}): Persona {
  const is = personaOf(seed, o.age === undefined ? {} : { age: o.age }), kind = roleOf(is, o.walking);
  // (their one walk and run, in the body they have: out for a run, a runner's)
  const gait = gaitOf(is, { height: o.height, weight: o.build, woman: o.woman, robe: o.robe, shoes: o.shoes, doing: kind === "jogger" ? "jog" : undefined });
  const r = rng((Math.imul(seed | 0, 0x27d4eb2f) ^ 0x3c6e) >>> 0);
  const H = is.hurry - 0.5, S = is.sociable - 0.5, elder = is.age >= OLD, jog = kind === "jogger";
  // (how much time they have for standing about)
  const idle = clamp(0.5 - 1.1 * H + 0.5 * S);
  const waits: Waits = elder || is.heavy > 0.66 ? (r() < 0.75 ? "still" : "clock")
    : is.hurry > 0.56 ? (is.energy > 0.5 ? "paces" : "clock") : is.energy > 0.58 ? "shifts" : r() < 0.45 ? "still" : r() < 0.6 ? "shifts" : "clock";
  const man = !o.woman, x = r(), y = r();
  // (prayer beads: men in a dishdasha, the older the likelier, and now and then an older man in anything else; a phone: mostly the young)
  const own = jog ? null : o.beads ? "beads" : man && x < (o.robed ? 0.1 + 0.45 * is.age : is.age > 0.45 ? 0.12 * is.age : 0) ? "beads" : y < 0.5 - 0.5 * is.age + 0.1 * S ? "phone" : null;
  return {
    kind,
    stops: jog ? 0.1 : clamp(0.08 + 0.85 * idle, 0.05, 0.9),
    stand: [1.5 + 6 * idle, 3 + 14 * idle],
    far: jog ? 16 : 3 + 12 * clamp(is.hurry + 0.3 * (is.energy - 0.5)),
    space: clamp(0.56 + 0.34 * (1 - is.bold) + 0.2 * is.careful - 0.12 * is.sociable + (kind === "nervous" ? 0.2 : 0), 0.58, 1.15),
    look: clamp(0.12 + 0.8 * is.sociable - 0.35 * H + (kind === "nervous" ? 0.25 : 0), 0.05, 0.95),
    onFight: kind === "nervous" ? "flee" : jog || is.hurry > 0.62 ? "ignore" : is.bold > 0.38 ? "watch" : "flee",
    speed: jog ? gait.jog : gait.walk,
    elder,
    social: clamp((0.08 + 0.85 * is.sociable - 0.35 * Math.max(0, H)) * (jog ? 0.2 : 1)),
    side: 0.05 + r() * 0.5,
    is, gait,
    lively: clamp(0.5 + 0.55 * is.energy + 0.4 * is.bold + 0.15 * is.sociable - 0.25 * Math.max(0, is.age - 0.6) + 0.1 * (r() - 0.5), 0.5, 1.5),
    talkative: clamp(0.15 + 0.6 * is.sociable + 0.3 * is.bold - 0.1 * is.careful, 0.05, 1),
    glances: jog ? 1.5 : clamp(1.5 + 9 * is.sociable + 5 * (is.energy - 0.5) - 7 * Math.max(0, H) - 4 * Math.max(0, 0.4 - is.bold), 1, 14),
    waits,
    fidget: (0.03 + 0.14 * is.energy) * (waits === "still" ? 0.5 : waits === "shifts" ? 1.6 : 1),
    busy: clamp(0.06 + 0.2 * is.energy - 0.08 * is.careful + 0.05 * (r() - 0.5), 0.04, 0.3),
    walks: jog || is.hurry > 0.55 ? null : man ? (r() < (elder ? 0.6 : is.kind === "proud" || is.kind === "easygoing" ? 0.25 : 0.07) ? "behind" : null) : r() < (is.kind === "shy" || is.kind === "careful" ? 0.4 : 0.12) ? "clasp" : null,
    own,
    reads: own === "phone" && is.careful < 0.5 && is.hurry < 0.6,
    calls: own === "phone" && is.sociable > 0.55,
    sits: clamp(0.11 * H * 2 - 0.07 * (is.heavy - 0.3) + 0.05 * (is.careful - 0.5) - 0.03, -0.16, 0.12),
    temper: kind === "nervous" ? 1 : clamp(1.15 - 1.3 * is.bold + 0.2 * (r() - 0.5)),
  };
}
