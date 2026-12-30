import type { Told } from "./wire";

/** what's shown is this far behind what's been told, ms: enough that there's nearly always a later place to go to */
export const BEHIND = 130;
/** a jump further than this between two tellings isn't a movement, m (a teleport) */
const JUMP = 60;

/** One player's last few places, as they were told, and where that puts them at any moment: smooth, whatever the line does. */
export class Track {
  private readonly told: Told[] = [];
  /** our clock less theirs, ms: the least there's been, so the quickest message sets it (and slowly up: clocks drift) */
  private ahead = Infinity;
  /** the moment of theirs that's shown, and ours when it was: it runs evenly, and only leans toward where it should be */
  private shown = NaN; private then = 0;
  add(s: Told, now: number): void {
    const last = this.told[this.told.length - 1];
    // (started again: their clock's gone back)
    if (last && s.clock < last.clock - 3000) { this.told.length = 0; this.ahead = Infinity; }
    else if (last && s.clock <= last.clock) return;
    this.ahead = Math.min(this.ahead + 0.5, now - s.clock);
    this.told.push(s); if (this.told.length > 24) this.told.shift();
  }
  get last(): Told | null { return this.told[this.told.length - 1] ?? null; }
  /** as they are at `now` (null: nothing's been told of them) */
  at(now: number): Told | null {
    const T = this.told, n = T.length; if (!n) return null;
    const want = now - this.ahead - BEHIND, gone = Math.max(0, now - this.then), off = want - (this.shown + gone); this.then = now;
    const t = this.shown = Math.abs(off) < 500 ? this.shown + gone + off * Math.min(0.06, gone * 0.0012) : want;
    let i = n - 1; while (i > 0 && T[i]!.clock > t) i--;
    const a = T[i]!, b = T[i + 1];
    if (b && t > a.clock && Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) < JUMP) {
      const k = (t - a.clock) / (b.clock - a.clock), near = k < 0.5 ? a : b, sign = a.q[0] * b.q[0] + a.q[1] * b.q[1] + a.q[2] * b.q[2] + a.q[3] * b.q[3] < 0 ? -1 : 1, mix = (p: number, q: number) => p + (q - p) * k;
      const q = a.q.map((c, j) => mix(c, b.q[j]! * sign)) as Told["q"], len = Math.hypot(...q) || 1, h = (b.clock - a.clock) / 1000;
      // (a curve through both, leaving and arriving at the speeds they had: a corner stays round)
      const curve = (p: number, u: number, r: number, w: number) => { const k2 = k * k, k3 = k2 * k; return (2 * k3 - 3 * k2 + 1) * p + (k3 - 2 * k2 + k) * u * h + (3 * k2 - 2 * k3) * r + (k3 - k2) * w * h; };
      const round = h < 0.4;
      return { ...near, steer: mix(a.steer, b.steer), x: round ? curve(a.x, a.v[0], b.x, b.v[0]) : mix(a.x, b.x), y: mix(a.y, b.y), z: round ? curve(a.z, a.v[2], b.z, b.v[2]) : mix(a.z, b.z), q: q.map(c => c / len) as Told["q"],
        v: [mix(a.v[0], b.v[0]), mix(a.v[1], b.v[1]), mix(a.v[2], b.v[2])], at: a.at + (t - a.clock) / 1000, what: a.what === b.what ? a.what : near.what };
    }
    // (nothing later yet: on as they were going, for a moment)
    const s = Math.max(0, Math.min(0.3, (t - a.clock) / 1000));
    return { ...a, x: a.x + a.v[0] * s, y: a.y + a.v[1] * s, z: a.z + a.v[2] * s, at: a.at + s };
  }
}
