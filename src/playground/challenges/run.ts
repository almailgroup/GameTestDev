import type { Course, Gate } from "./course";

/**
 * A go at a challenge: the countdown, the clock, the gates taken in order (a gate further on
 * doesn't count until the ones before it are taken), the finish, and the best times kept.
 */

export type Phase = "countdown" | "running" | "finished";

/** how long the countdown is, s (3, 2, 1, go) */
export const COUNTDOWN = 3;
/** a gate counts within this much more than half its width of its middle, m, and this far above or below */
const SLACK = 2, RISE = 9;

/**
 * Whether a move from a to b (this frame) went through a gate: came within its reach of the
 * middle anywhere along the way (so a fast car doesn't skip over it between two frames).
 */
export function through(g: Gate, ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((g.x - ax) * dx + (g.z - az) * dz) / l2)) : 0;
  const px = ax + dx * t, pz = az + dz * t, py = ay + (by - ay) * t;
  return Math.hypot(g.x - px, g.z - pz) <= g.width / 2 + SLACK && Math.abs(py - g.y) <= RISE;
}

export interface Result {
  time: number;
  /** the time at each gate */
  splits: number[];
  /** the best before this go (null: the first time) */
  previous: number | null;
  record: boolean;
  medal: "gold" | "silver" | "bronze" | null;
}

export function medalFor(time: number, par: number): Result["medal"] {
  return time <= par ? "gold" : time <= par * 1.25 ? "silver" : time <= par * 1.5 ? "bronze" : null;
}

export class Run {
  phase: Phase = "countdown";
  /** seconds of the countdown left */
  count = COUNTDOWN;
  /** the clock, s (from the go) */
  time = 0;
  /** the next gate to take */
  next = 0;
  readonly splits: number[] = [];
  result: Result | null = null;

  constructor(readonly course: Course, private readonly best: number | null) {}

  /** The countdown and the clock move on (`dt` s); a move from `a` to `b` this frame, in the vehicle. Returns what happened. */
  update(dt: number, a: { x: number; y: number; z: number } | null, b: { x: number; y: number; z: number } | null): "go" | "gate" | "finish" | null {
    if (this.phase === "finished") return null;
    if (this.phase === "countdown") {
      this.count -= dt;
      if (this.count > 0) return null;
      // (the clock starts at the go: any of the countdown left over counts already)
      this.phase = "running";
      this.time = -this.count;
      this.count = 0;
      return "go";
    }
    this.time += dt;
    const g = this.course.gates[this.next];
    if (!g || !a || !b || !through(g, a.x, a.y, a.z, b.x, b.y, b.z)) return null;
    this.splits.push(this.time);
    this.next++;
    if (this.next < this.course.gates.length) return "gate";
    this.phase = "finished";
    const best = this.best, record = best === null || this.time < best;
    this.result = { time: this.time, splits: [...this.splits], previous: best, record, medal: medalFor(this.time, this.course.par) };
    return "finish";
  }

  /** the gate to make for (null once finished) */
  get gate(): Gate | null {
    return this.phase === "finished" ? null : this.course.gates[this.next] ?? null;
  }
}

/** somewhere to keep things between visits (localStorage, or a stand-in in the tests) */
export interface Store { getItem(k: string): string | null; setItem(k: string, v: string): void }

/** the store to use: the browser's, if it lets us, or one that forgets */
export function browserStore(): Store {
  try {
    const s = globalThis.localStorage;
    s.setItem("nation965.probe", "1");
    s.removeItem("nation965.probe");
    return s;
  } catch {
    const m = new Map<string, string>();
    return { getItem: k => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
  }
}

/** The best time on each challenge, kept. */
export class Records {
  static readonly KEY = "nation965.challenges.best";
  private readonly best: Record<string, number>;
  constructor(private readonly store: Store) {
    let b: Record<string, number> = {};
    try { b = JSON.parse(store.getItem(Records.KEY) ?? "{}") as Record<string, number>; } catch { /* (spoilt: start again) */ }
    this.best = typeof b === "object" && b ? b : {};
  }
  get(id: string): number | null {
    const v = this.best[id];
    return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null;
  }
  /** Keep a time if it's the best yet; true if it was. */
  offer(id: string, time: number): boolean {
    const b = this.get(id);
    if (b !== null && b <= time) return false;
    this.best[id] = time;
    try { this.store.setItem(Records.KEY, JSON.stringify(this.best)); } catch { /* (full, or not allowed) */ }
    return true;
  }
}

/** a time as a clock shows it: 1:23.4 */
export function clock(t: number): string {
  const s = Math.round(Math.max(0, t) * 10) / 10, m = Math.floor(s / 60), r = s - m * 60;
  return `${m}:${r < 10 ? "0" : ""}${r.toFixed(1)}`;
}
