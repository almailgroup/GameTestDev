import type { CityLife, Party, Task } from "./CityLife";
import type { Crowd, Walker } from "./Crowd";
import type { P2 } from "./walks";

/**
 * People and each other: those who know one another and meet in the street stop to say hello. They
 * catch each other's eye, one maybe waves, they come up to each other and turn face to face; men shake
 * hands, and friends go nose to nose or cheek to cheek over it, a hand on the heart after; women cheek
 * to cheek; a man and a woman, a hand on the heart and a nod. Then they talk, by turns: one speaks,
 * with their hands as often as not, while the other looks at them and nods, both laugh now and then;
 * and with a last word they part, each on to where they were going. Somebody lost asks the way of
 * whoever's standing about, who points it out. And the same turn-taking for everyone standing talking
 * at a place, and for people out walking together.
 *
 * Whether two people know each other is settled by who they are: the same two always do, or never do.
 */

type How = "shake" | "nose" | "cheek" | "heart" | "ask";

interface Meet {
  a: Walker; b: Walker;
  how: How;
  phase: "close" | "greet" | "talk" | "part";
  /** when this phase began (the crowd's clock), and how long they'll talk, s */
  at: number;
  secs: number;
  /** where each stands (`b` stays put, asked the way), and the way a faces b */
  pa: P2; pb: P2;
  yaw: number;
  still: boolean;
  /** where they were going */
  toA: Task["goal"]; toB: Task["goal"];
  speaker?: Walker;
  turnAt: number;
  said: number;
  /** (asking the way: which way it is) */
  away: number;
}

/** talking round a place, or walking along: whose turn it is */
interface Talk { speaker?: Walker; turnAt: number }

/** how near they stand, by how they greet, m; and to talk */
const NEAR: Record<How, number> = { shake: 0.84, nose: 0.67, cheek: 0.62, heart: 1.15, ask: 1.2 }, APART = 1.0;
/** how long the greeting takes, s */
const GREET: Record<How, number> = { shake: 3, nose: 3.6, cheek: 3.5, heart: 1.9, ask: 1.1 };
/** the sample's clips for talking with the hands, full length (standing about) */
const GESTURES = ["LookAtPOI_test_relaxed_gesture_agree_v2", "LookAtPOI_test_relaxed_gesture_disagree_v2", "LookAtPOI_test_relaxed_gesture_come_on_in"];

/** a number 0 … 1 for two people, the same whichever way round */
export function bond(a: number, b: number): number {
  let h = Math.imul(Math.min(a, b) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(Math.max(a, b), 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/** How two people who know each other greet, by who they are and how well (`close`, 0 … 1). */
export function greeting(womanA: boolean, womanB: boolean, close: number): How {
  if (womanA !== womanB) return "heart";
  if (womanA) return close > 0.25 ? "cheek" : "heart";
  return close > 0.66 ? "nose" : close > 0.38 ? "cheek" : close > 0.1 ? "shake" : "heart";
}

export class Social {
  readonly meets: Meet[] = [];
  /** when each last stopped to talk */
  private readonly lastly = new WeakMap<Walker, number>();
  private scanIn = 0;
  private from = 0;

  constructor(private readonly crowd: Crowd, private readonly life: CityLife, private readonly rnd: () => number) {}

  private taskOf(w: Walker): Task | undefined { return w.task as Task | undefined; }
  private meetOf(w: Walker): Meet | undefined {
    for (const m of this.meets) if (m.a === w || m.b === w) return m;
    return undefined;
  }

  clear(): void {
    for (const m of this.meets) { this.letGo(m.a); this.letGo(m.b); }
    this.meets.length = 0;
    this.hails.length = 0;
  }
  private letGo(w: Walker): void {
    w.eyes = undefined;
    w.near2 = undefined;
    w.gaze = undefined;
  }

  /** Someone's gone (or been called away): whoever they were with goes on. */
  forget(w: Walker): void {
    const m = this.meetOf(w);
    if (m) this.end(m, w);
  }
  /** They couldn't get to each other. */
  abandon(w: Walker): void {
    const m = this.meetOf(w);
    if (m) this.end(m); else this.life.think(w);
  }

  private end(m: Meet, but?: Walker): void {
    this.meets.splice(this.meets.indexOf(m), 1);
    for (const w of [m.a, m.b]) {
      this.letGo(w);
      this.lastly.set(w, this.crowd.now);
      if (w === but || w.away || this.taskOf(w)?.kind !== "meet") continue;
      if (this.crowd.busy(w)) { w.task = undefined; continue; }
      this.life.resume(w, w === m.a ? m.toA : m.toB);
    }
  }

  /** A few times a second: those who've met, on through it; and anybody about to. */
  update(): void {
    const now = this.crowd.now;
    for (let i = this.meets.length - 1; i >= 0; i--) this.on(this.meets[i]!, now);
    for (let i = this.hails.length - 1; i >= 0; i--) if (now >= this.hails[i]!.at) this.answer(this.hails.splice(i, 1)[0]!);
    if (now >= this.scanIn) { this.scanIn = now + 0.3; this.scan(now); }
  }

  // ---- meeting -----------------------------------------------------------------------------------------

  /** free to stop and talk: out for a walk or on the way somewhere (not late for it), on the pavement, not just stopped */
  private free4(w: Walker, now: number): boolean {
    if (w.away || w.mode !== "walk" || w.hold || w.ghost || w.onRoad || w.fleeing || w.persona.kind === "jogger" || this.crowd.busy(w)) return false;
    const t = this.taskOf(w);
    if (t?.kind !== "trip" || t.thinking) return false;
    // (nearly there, or about to cross)
    if (!w.way || w.way.k >= w.way.n || w.way.road[w.way.k]) return false;
    return now - (this.lastly.get(w) ?? -99) > 40;
  }

  private scan(now: number): void {
    const people = this.crowd.people, n = people.length, me = this.crowd.avoid;
    if (this.meets.length >= Math.max(1, Math.round(n / 9))) return;
    // (a third of the people each time)
    for (let q = Math.ceil(n / 3); q > 0; q--) {
      const a = people[this.from++ % n]!;
      if (!this.free4(a, now)) continue;
      const pa = a.c.root.position;
      if (Math.hypot(pa.x - me.x, pa.z - me.z) > 75) continue;
      const fx = Math.sin(a.heading), fz = Math.cos(a.heading);
      for (const b of people) {
        if (b === a || b.away) continue;
        const pb = b.c.root.position, dx = pb.x - pa.x, dz = pb.z - pa.z, d = Math.hypot(dx, dz);
        if (d > 26 || d < 2.6 || dx * fx + dz * fz < d * (d > 8.5 ? 0.25 : 0.55)) continue;
        const k = bond(a.seed, b.seed);
        // (a friend across the street, or too far along it to stop for)
        if (d > 8.5) { if (d > 10 && k < 0.07 * (a.persona.social + b.persona.social) && this.hail(a, b, now)) break; continue; }
        if (this.free4(b, now)) {
          // (coming towards each other, and friends)
          if (dx * Math.sin(b.heading) + dz * Math.cos(b.heading) > -d * 0.3 || k > 0.5 * (a.persona.social + b.persona.social) * 0.85 || (a.party && a.party === b.party)) continue;
          if (this.meet(a, b, greeting(a.c.params.sex === "female", b.c.params.sex === "female", bond(a.seed + 7, b.seed + 7)), now)) return;
        } else if (k > 0.93 && d < 6) {
          // somebody standing about, asked the way
          const t = this.taskOf(b);
          if (b.mode !== "stand" || b.seat || !t || (t.kind !== "wait" && t.kind !== "idle") || this.crowd.busy(b) || now - (this.lastly.get(b) ?? -99) < 60) continue;
          if (this.meet(a, b, "ask", now)) return;
        }
      }
    }
  }

  /**
   * Somebody they know, seen from too far off to stop for (across the street, along it): a hand up and a look,
   * and the other's back in a moment, each as they are: a wave, a hand on the heart, a nod. False if they don't.
   */
  private hail(a: Walker, b: Walker, now: number): boolean {
    if (b.away || b.fleeing || b.seat || (b.mode !== "walk" && b.mode !== "stand") || this.crowd.busy(b) || a.carry || a.cup || a.phone || b.phone) return false;
    if (now - (this.hailed.get(a) ?? -999) < 200 || now - (this.hailed.get(b) ?? -999) < 60) return false;
    const pb = b.c.root.position;
    this.hailed.set(a, now);
    this.hailed.set(b, now);
    this.crowd.alertTo(a, pb.x, pb.z, 2.4, 0);
    this.crowd.mannersOf(a).start("wave", 1.5);
    this.hails.push({ w: b, to: a, at: now + 0.6 + this.rnd() * 0.7 });
    this.life.tally.hails++;
    return true;
  }
  private answer(h: { w: Walker; to: Walker }): void {
    const b = h.w, a = h.to;
    if (b.away || a.away || b.fleeing || this.crowd.busy(b)) return;
    const pa = a.c.root.position, m = this.crowd.mannersOf(b), r = this.rnd();
    this.crowd.alertTo(b, pa.x, pa.z, 2.2, 0);
    if (b.carry || b.cup || b.persona.social < 0.3) m.nod(1);
    else if (b.c.params.sex !== "female" && r < 0.35) m.start("heart", 1.4);
    else m.start("wave", 1.1 + 0.5 * b.persona.lively * r);
  }
  private readonly hails: { w: Walker; to: Walker; at: number }[] = [];
  private readonly hailed = new WeakMap<Walker, number>();

  private meet(a: Walker, b: Walker, how: How, now: number): boolean {
    const pa = a.c.root.position, pb = b.c.root.position, still = how === "ask";
    const s = this.spots(pa.x, pa.z, pb.x, pb.z, NEAR[how] * (a.c.scale + b.c.scale) / 2, still);
    if (!s) return false;
    const tb = this.taskOf(b)!, m: Meet = {
      a, b, how, phase: "close", at: now, secs: still ? 5.5 : 7 + this.rnd() * 22, ...s, still, toA: this.taskOf(a)!.goal, toB: still ? undefined : tb.goal,
      turnAt: 0, said: 0, away: this.rnd() * 6.28,
    };
    this.meets.push(m);
    this.life.tally.greetings++;
    this.lastly.set(a, now);
    this.lastly.set(b, now);
    a.task = { kind: "meet", until: 0 } satisfies Task;
    if (!still) b.task = { kind: "meet", until: 0 } satisfies Task;
    // eyes met, both slow, and come over to each other; one of them waves, from a way off
    a.match = b.match = undefined;
    this.crowd.go(a, [m.pa], 0.03, 0.85);
    if (!still) this.crowd.go(b, [m.pb], 0.03, 0.85);
    a.eyes = b; b.eyes = a;
    if (!still && Math.hypot(pa.x - pb.x, pa.z - pb.z) > 3.6 && this.rnd() < 0.6) this.crowd.mannersOf(this.rnd() < 0.5 ? a : b).start("wave", 1.3);
    return true;
  }

  /** Where the two of them stand, `gap` apart, between where they are now: clear ground, off the road; null if there isn't room. */
  private spots(ax: number, az: number, bx: number, bz: number, gap: number, still: boolean): { pa: P2; pb: P2; yaw: number } | null {
    const d = Math.hypot(bx - ax, bz - az) || 1, ux = (bx - ax) / d, uz = (bz - az) / d, f = this.life.footing;
    const mx = still ? bx - ux * gap / 2 : (ax + bx) / 2, mz = still ? bz - uz * gap / 2 : (az + bz) / 2;
    // (a step to one side of everybody else's way, if there's room)
    for (const off of still ? [0] : [0.5, -0.5, 0]) {
      const cx = mx - uz * off, cz = mz + ux * off;
      const pa: P2 = [cx - ux * gap / 2, cz - uz * gap / 2], pb: P2 = still ? [bx, bz] : [cx + ux * gap / 2, cz + uz * gap / 2];
      if (f.gap(...pa) < 0.4 || f.road(...pa) || this.life.cars.gap(pa[0], pa[1], 0.6) < 0.4) continue;
      if (!still && (f.gap(...pb) < 0.4 || f.road(...pb) || this.life.cars.gap(pb[0], pb[1], 0.6) < 0.4)) continue;
      return { pa, pb, yaw: Math.atan2(ux, uz) };
    }
    return null;
  }

  private there(w: Walker, p: P2): boolean {
    const q = w.c.root.position;
    return w.mode === "stand" && Math.hypot(q.x - p[0], q.z - p[1]) < 0.5 && w.v < 0.4;
  }

  private on(m: Meet, now: number): void {
    const { a, b } = m, crowd = this.crowd, t = now - m.at, ma = crowd.mannersOf(a), mb = crowd.mannersOf(b);
    if (a.away || b.away || crowd.busy(a) || crowd.busy(b)) { this.end(m); return; }
    const next = (p: Meet["phase"]) => { m.phase = p; m.at = now; };
    switch (m.phase) {
      case "close": {
        const pa = a.c.root.position, pb = b.c.root.position, wide = Math.hypot(pa.x - pb.x, pa.z - pb.z) > NEAR[m.how] * (a.c.scale + b.c.scale) / 2 + 0.17;
        // (near enough: a last half step, or it'll have to do)
        const ready = this.there(a, m.pa) && (m.still || this.there(b, m.pb)) && (!wide || t > 9);
        if (!ready) { if (t > 13) this.end(m); return; }
        a.near2 = b; b.near2 = a;
        if (m.still) { b.face = m.yaw + Math.PI; b.until = Math.max(b.until, now + 14); }
        // (turned to each other first)
        if (off(a.heading, m.yaw) > 0.4 || off(b.heading, m.yaw + Math.PI) > 0.4) { if (t > 15) this.end(m); return; }
        next("greet");
        if (m.how === "heart" || m.how === "ask") {
          ma.start("heart", 1.5); ma.nod(1);
          if (m.how === "heart") { mb.start("heart", 1.5); mb.nod(1.1); } else mb.nod(0.9);
        } else {
          ma.start("shake", m.how === "shake" ? 2.1 : 3, b.c);
          mb.start("shake", m.how === "shake" ? 2.1 : 3, a.c);
          if (m.how !== "shake") { ma.leanIn(m.how, m.how === "nose" ? 2.1 : 2.4, b.c); mb.leanIn(m.how, m.how === "nose" ? 2.1 : 2.4, a.c); }
          else { ma.nod(); mb.nod(); }
        }
        return;
      }
      case "greet":
        if (t < GREET[m.how]) return;
        // (a hand on the heart after it, the men often; and a small step back to talk)
        if (m.how === "shake" || m.how === "nose") { if (this.rnd() < 0.55) ma.start("heart", 1.2); if (this.rnd() < 0.55) mb.start("heart", 1.2); }
        if (!m.still) {
          const back = (APART * (a.c.scale + b.c.scale) / 2 - Math.hypot(m.pa[0] - m.pb[0], m.pa[1] - m.pb[1])) / 2;
          if (back > 0.03) { const s = Math.sin(m.yaw), c = Math.cos(m.yaw); m.pa = [m.pa[0] - s * back, m.pa[1] - c * back]; m.pb = [m.pb[0] + s * back, m.pb[1] + c * back]; }
          crowd.stay(b, m.secs + 6, m.yaw + Math.PI, m.pb, 0.07);
        }
        crowd.stay(a, m.secs + 6, m.yaw, m.pa, 0.07);
        a.near2 = b.near2 = undefined;
        next("talk");
        return;
      case "talk":
        if (m.how === "ask") { this.askTheWay(m, now, t); return; }
        this.converse(m, [a, b], true);
        if (t < m.secs) return;
        next("part");
        // a last word
        if (this.rnd() < 0.5) { ma.start("heart", 1.3); mb.start("heart", 1.3); } else { ma.start("wave", 1.2); mb.nod(1); }
        return;
      case "part":
        if (t > 1) this.end(m);
    }
  }

  /** One asks, the other thinks, points it out and says how; thanked with a hand on the heart. */
  private askTheWay(m: Meet, now: number, t: number): void {
    const { a, b } = m, ma = this.crowd.mannersOf(a), mb = this.crowd.mannersOf(b);
    if (m.said === 0) { m.said = 1; ma.start("talk", 1.9); }
    else if (m.said === 1 && t > 2) {
      m.said = 2;
      // (which way: off to one side of where the asker came from)
      m.away = m.yaw + Math.PI + (this.rnd() < 0.5 ? 1 : -1) * (0.5 + this.rnd() * 0.6);
      mb.start("point", 2.4, undefined, m.away);
      const p = b.c.root.position;
      for (const w of [a, b]) { w.eyes = undefined; const g = (w.gaze ??= b.gaze?.clone() ?? a.c.root.position.clone()); g.set(p.x + Math.sin(m.away) * 25, p.y + 1.5, p.z + Math.cos(m.away) * 25); }
    } else if (m.said === 2 && t > 4.2) { m.said = 3; a.gaze = b.gaze = undefined; a.eyes = b; b.eyes = a; ma.nod(1.2); }
    else if (m.said === 3 && t > m.secs) { m.said = 4; ma.start("heart", 1.3); mb.nod(0.9); m.phase = "part"; m.at = now; }
  }

  /** Someone reached where they were to stand: they turn to the other. */
  arrived(w: Walker): void {
    const m = this.meetOf(w);
    if (!m) { this.life.think(w); return; }
    const a = w === m.a;
    this.crowd.stay(w, 30, a ? m.yaw : m.yaw + Math.PI, a ? m.pa : m.pb, 0.1);
    w.eyes = a ? m.b : m.a;
  }

  /** Their time standing there's up before the talk is. */
  free(w: Walker): void {
    const m = this.meetOf(w);
    if (!m) { this.life.think(w); return; }
    this.arrived(w);
  }

  // ---- talking -------------------------------------------------------------------------------------------

  /** Standing talking, by turns: whoever's turn it is speaks, with their hands more often than not; the rest look at them, and nod, and laugh. */
  converse(talk: Talk, ring: readonly Walker[], pair = false): void {
    const now = this.crowd.now, rnd = this.rnd, crowd = this.crowd;
    const ok = (w: Walker) => w.mode === "stand" && !w.watch && !w.away && !(w.task as Task | undefined)?.coming;
    if (talk.speaker && now < talk.turnAt && ok(talk.speaker)) {
      // (somebody nods along)
      for (const w of ring) if (w !== talk.speaker && ok(w) && rnd() < 0.045) crowd.mannersOf(w).nod(0.8 + rnd() * 0.5);
      return;
    }
    // (whose turn: the talkers more often than the quiet, and they go on longer)
    let n = 0;
    for (const w of ring) if (ok(w) && w !== talk.speaker) n += 0.15 + w.persona.talkative;
    if (!n) return;
    let k = rnd() * n, speaker: Walker | null = null;
    for (const w of ring) if (ok(w) && w !== talk.speaker && (k -= 0.15 + w.persona.talkative) <= 0) { speaker = w; break; }
    if (!speaker) return;
    const was = talk.speaker;
    talk.speaker = speaker;
    talk.turnAt = now + (2.2 + rnd() * 4.5) * (0.55 + 0.9 * speaker.persona.talkative);
    // they look at somebody (whoever spoke last, most likely); everyone at them
    let to: Walker | null = was && ok(was) ? was : null;
    if (!to || rnd() < 0.25) for (const w of ring) if (w !== speaker && ok(w) && (!to || rnd() < 0.5)) to = w;
    for (const w of ring) if (ok(w)) { w.gaze = undefined; w.fidget = 0; w.eyes = w === speaker ? to ?? undefined : speaker; }
    const m = crowd.mannersOf(speaker);
    if (m.busy && m.doing !== "talk") return;
    const r = rnd();
    if (r < 0.12) for (const w of ring) { if (ok(w) && (w === speaker || rnd() < 0.8)) crowd.mannersOf(w).laugh(1.2 + rnd() * 0.9); }
    else if (r < 0.2 && !pair && !speaker.cup && speaker.carry !== "bag" && crowd.gesture(speaker, GESTURES[Math.floor(rnd() * GESTURES.length)]!)) { /* (the sample's own) */ }
    // (with their hands, as much as they're given to; or only the head going with the words)
    else if (r < 0.2 + 0.72 * Math.min(1, Math.max(0.2, speaker.persona.lively - 0.25))) m.start("talk", talk.turnAt - now + 0.2);
    else m.speak(talk.turnAt - now);
  }

  /** Out walking together: a word now and then, a look at whoever's speaking. */
  chatter(p: Party): void {
    const now = this.crowd.now, rnd = this.rnd, lead = p.who[0]!;
    if (lead.mode !== "walk" || lead.hold) {
      // (stood waiting for something together)
      if (lead.mode === "stand" && p.who.every(w => w.mode === "stand")) this.converse(p, p.who);
      return;
    }
    if (now < p.turnAt) return;
    const s = p.who[Math.floor(rnd() * p.who.length)]!;
    p.turnAt = now + 2.5 + rnd() * 5;
    if (rnd() < 0.3) return;
    p.speaker = s;
    const near = s === lead ? p.who[1]! : lead;
    const look = (w: Walker, at: Walker, secs: number) => { w.glance = at; w.glanceTill = now + secs; };
    look(s, near, 1 + rnd() * 1.6);
    for (const w of p.who) if (w !== s) look(w, s, 0.8 + rnd() * 1.4);
    if (rnd() < 0.2 + 0.45 * Math.min(1, s.persona.lively - 0.25)) this.crowd.mannersOf(s).start("talk", 1.6 + rnd() * 2);
    else if (rnd() < 0.5) this.crowd.mannersOf(s).speak(1.4 + rnd() * 2);
    else if (rnd() < 0.2) for (const w of p.who) this.crowd.mannersOf(w).laugh(1.2);
  }
}

/** how far apart two headings are, 0 … π */
const off = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
