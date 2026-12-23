import { CATEGORIES, MIX, MODELS, seeded, type CatalogModel, type Category } from "./catalog";
import { forgetModel, loadFirst, loadModel, modelFailed } from "./modelCars";

/**
 * Which of the catalog's models are in play. The catalog has dozens; holding every one's traffic
 * shapes (half a megabyte to fetch each, three bodies and a wheel in memory, a draw call for each
 * body in sight) would cost more with every model added. So at any time only some are in play: new
 * traffic and newly parked cars are picked from those, and only those are fetched.
 *
 * - The set: every category the catalog has a model of has at least one, the rest shared out as the
 *   roads' traffic is (catalog.ts's MIX); within a category the models are drawn by their weights, so
 *   the common ones are in more often than the rare. A seed picks it: another each visit.
 * - The rare stay rare: a category's whole share of the traffic goes to its models in play, so two
 *   exotic ones alone would be every tenth car for minutes. No more than one of a category's rare
 *   models (`RARE`) is in at a time, beside common ones that take most of its share: a rare one that
 *   comes takes the last one's place.
 * - It turns over: every `every` seconds, and sooner once the player's gone `after` metres, the
 *   model that's been out longest comes in (its file fetched and its shapes made a bit at a time
 *   between frames: modelCars.ts `loadModel`), and the one of its category that's been in longest
 *   leaves: of those with no car parked about, if there's one (a model with one parked in range is
 *   held anyway, so it may as well stay in play; the traffic's drive off, and their model's shapes
 *   are free within the minute). (For its first few minutes the pool fills up instead: one comes
 *   in and none leaves.)
 *   Everything that isn't in play is in that queue, so every model has had its turn once as many
 *   have come in as weren't in the first set: within that many minutes, sooner travelling.
 * - One that leaves isn't taken off anything: no new car is made of it, and its shapes are given
 *   back once none of it is left on the road, parked in range, or being driven (`users`). Until
 *   then it lingers; while `spare` are lingering no more leave, so what's held never grows past
 *   in play + spare (and whatever `need` brought back). The last of those places is kept for one
 *   whose cars will drive off: standing among parked cars of every model in play, the pool goes on
 *   turning over the others, and a category whose models are all parked there waits till you move.
 * - A car that's already somewhere (parked earlier, the player's own left behind) whose model has
 *   gone is brought back when it's needed (`need`): held and drawn, not picked for new cars, and
 *   given back when it's no longer about.
 *
 * With no pool started (the tools, the tests) every model is in play, as it always was.
 */

/** how many models are in play: at the start (what's fetched before the traffic begins), once it's filled up, and how many more may linger */
export const POOL = {
  phone: { first: 10, size: 12, spare: 4 },
  desktop: { first: 13, size: 18, spare: 6 },
} as const;
/** seconds between one model coming in and the next; metres travelled that bring the next sooner, and no sooner than this many seconds */
export const SWAP_EVERY = 60, SWAP_AFTER = 1200, SWAP_GAP = 15;
/** a model with less than this share of its category's commonest one's weight is rare; a category with less than this much of the traffic (percent) is itself, and may be served by a rare one alone */
const RARE = 0.4, SMALL = 5;
/** a model that's left play and isn't in use for this long gives its shapes back, s */
const LET_GO = 4;
/** a model whose file didn't come (the line was down) is asked for again no sooner than this, s */
const RETRY = 30;

/** something that draws the models' traffic shapes (the traffic, the car parks, the driving) */
export interface PoolUser {
  /** its cars stay where they are (parked ones): a model it uses is held for as long as the player's about */
  readonly stays?: boolean;
  /** has it a car of this model on show, or one that may be any moment? */
  uses(id: string): boolean;
  /** let go of everything it made of this model's shapes (they're about to be given back) */
  forget(id: string): void;
}

export interface PoolOptions {
  /** the catalog (every model: those with no weight are never in play) */
  models?: readonly CatalogModel[];
  /** how many are in play at the start, and once it's filled up; how many more may linger */
  first: number;
  size: number;
  spare: number;
  /** the same seed, the same set and the same order of coming in */
  seed: number;
  every?: number;
  after?: number;
  /** fetch a model's traffic file and make its shapes; true once they're in */
  load: (id: string) => Promise<boolean>;
  /** give a model's shapes back */
  drop: (id: string) => void;
  /** has a model's file failed to come (one of the first set, which the start fetches itself)? */
  lost?: (id: string) => boolean;
}

type State = "in" | "coming" | "leaving";

/** the share of the roads' traffic each category has (the three kinds of road that carry nearly all of it) */
function roadShare(c: Category): number {
  return ((MIX.highway[c] ?? 0) + (MIX.main[c] ?? 0) + (MIX.street[c] ?? 0)) / 3;
}

/** the rare models of the categories that carry a good part of the traffic */
function rareOnes(models: readonly CatalogModel[]): Set<CatalogModel> {
  const top = new Map<Category, number>();
  for (const m of models) top.set(m.category, Math.max(top.get(m.category) ?? 0, m.weight));
  return new Set(models.filter(m => m.weight > 0 && m.weight < top.get(m.category)! * RARE && roadShare(m.category) >= SMALL));
}

/**
 * How many of each category are in play when `n` models are: one of every category that has a
 * model (then one more of those with rare ones, for a common one to be beside them), then each place more to the category furthest short of its share of the traffic, none
 * given more than it has.
 */
export function poolPlan(n: number, models: readonly CatalogModel[] = MODELS): Map<Category, number> {
  const have = new Map<Category, number>();
  for (const m of models) if (m.weight > 0) have.set(m.category, (have.get(m.category) ?? 0) + 1);
  const cats = CATEGORIES.filter(c => have.has(c)), plan = new Map<Category, number>(cats.map(c => [c, 1]));
  // (a kind no road's mix has: as a rare one)
  const share = (c: Category) => Math.max(roadShare(c), 0.5), total = cats.reduce((a, c) => a + share(c), 0);
  let left = n - cats.length;
  for (const c of new Set([...rareOnes(models)].map(m => m.category))) if (left > 0) { plan.set(c, 2); left--; }
  for (; left > 0; left--) {
    let best: Category | null = null, short = -Infinity;
    for (const c of cats) {
      const d = n * share(c) / total - plan.get(c)!;
      if (plan.get(c)! < have.get(c)! && d > short) { short = d; best = c; }
    }
    if (!best) break;
    plan.set(best, plan.get(best)! + 1);
  }
  return plan;
}

export class CarPool {
  /** the models new cars are picked from now (the same list throughout, changed as they come and go) */
  readonly playing: CatalogModel[] = [];
  /** whatever draws the models' shapes: asked before a model that's left gives them back */
  readonly users: PoolUser[] = [];
  /** how many times a model has come into play since the start (a readout, and tests) */
  swaps = 0;

  private readonly o: PoolOptions;
  private readonly models: readonly CatalogModel[];
  private readonly byId = new Map<string, CatalogModel>();
  private readonly state = new Map<string, State>();
  /** everything that isn't in play, the longest out first */
  private readonly queue: CatalogModel[] = [];
  /** held but not in play (left, or brought back for a car that's about), and how long each has been out of use */
  private readonly lingering: { id: string; idle: number }[] = [];
  /** every model that's been in play so far */
  private readonly met = new Set<string>();
  private readonly plan: Map<Category, number>;
  private readonly rare: Set<CatalogModel>;
  /** the models whose files didn't come, and when each may be asked for again (the pool's clock) */
  private readonly missed = new Map<string, number>();
  private coming = 0;
  private clock = 0;
  private since = 0;
  private tick = 0;
  private atX = NaN;
  private atZ = NaN;

  constructor(o: PoolOptions) {
    this.o = o;
    this.models = (o.models ?? MODELS).filter(m => m.weight > 0);
    for (const m of this.models) this.byId.set(m.id, m);
    this.plan = poolPlan(o.size, this.models);
    this.rare = rareOnes(this.models);
    // every model in an order of its own for this seed, the heavier weights mostly sooner
    // (each drawn with its weight, without putting any back: Efraimidis and Spirakis's keys)
    const key = new Map(this.models.map((m, i) => [m, Math.pow(Math.max(1e-9, seeded(o.seed * 7919 + i * 104729 + 17)), 1 / m.weight)]));
    const order = [...this.models].sort((a, b) => key.get(b)! - key.get(a)!);
    // the first set: each category's share of it, in that order; the rest queue up behind
    const first = poolPlan(Math.min(o.first, o.size), this.models), taken = new Map<Category, number>();
    // (no second rare one of a category, nor one with no place left for a common one)
    const full = (m: CatalogModel, n: number) => this.rare.has(m) && ((first.get(m.category) ?? 0) < 2 || this.playing.some(p => p.category === m.category && this.rare.has(p)) || n + 1 >= first.get(m.category)! && !this.playing.some(p => p.category === m.category && !this.rare.has(p)));
    for (const m of order) {
      const n = taken.get(m.category) ?? 0;
      if (n < (first.get(m.category) ?? 0) && !full(m, n)) { taken.set(m.category, n + 1); this.playing.push(m); this.state.set(m.id, "in"); this.met.add(m.id); }
      else this.queue.push(m);
    }
  }

  /** May new cars be this model? */
  inPlay(id: string): boolean {
    return this.state.get(id) === "in";
  }

  /** Are its shapes held (in play, or lingering)? */
  holds(id: string): boolean {
    const s = this.state.get(id);
    return s === "in" || s === "leaving";
  }

  /** Fetch the first set. (The game's start does it itself: modelCars.ts `modelsLoaded`, told which by `startCarPool`.) */
  async start(): Promise<void> {
    await Promise.all(this.playing.map(m => this.o.load(m.id).then(ok => { if (!ok) this.failed(m); })));
  }

  /** a model in play whose file never came: out, its place left for the next in the queue, which it joins at the end */
  private failed(m: CatalogModel): void {
    const i = this.playing.indexOf(m);
    if (i >= 0) { this.playing.splice(i, 1); this.queue.push(m); }
    this.miss(m.id);
  }

  /** its file didn't come: not held, and not asked for again for a while */
  private miss(id: string): void {
    this.state.delete(id);
    this.missed.set(id, this.clock + RETRY);
  }

  /** may its file be asked for (it hasn't just failed to come)? */
  private due(id: string): boolean {
    return this.clock >= (this.missed.get(id) ?? 0);
  }

  /** Fetch a model's file; one that failed before is forgotten first, so it's really fetched again. */
  private async fetch(id: string): Promise<boolean> {
    if (this.missed.delete(id)) this.o.drop(id);
    return this.o.load(id);
  }

  /**
   * Each frame: `dt` seconds on, the player at (x, z). Nothing's done but counting, except once a
   * second (what's lingering looked at) and when a swap's due.
   */
  update(dt: number, x: number, z: number): void {
    this.clock += dt;
    this.since += dt;
    if (Number.isNaN(this.atX)) { this.atX = x; this.atZ = z; }
    if ((this.tick -= dt) > 0) return;
    this.tick = 1;
    if (this.o.lost) for (let i = this.playing.length - 1; i >= 0; i--) if (this.o.lost(this.playing[i]!.id)) this.failed(this.playing[i]!);
    this.letGo(1);
    const far = (x - this.atX) ** 2 + (z - this.atZ) ** 2 > (this.o.after ?? SWAP_AFTER) ** 2;
    if (this.since >= (this.o.every ?? SWAP_EVERY) || (far && this.since >= SWAP_GAP)) this.swap(x, z);
  }

  /** what's lingering and out of use gives its shapes back */
  private letGo(dt: number): void {
    const L = this.lingering;
    for (let i = L.length - 1; i >= 0; i--) {
      const l = L[i]!;
      if (this.used(l.id)) { l.idle = 0; continue; }
      if ((l.idle += dt) < LET_GO) continue;
      L.splice(i, 1);
      this.state.delete(l.id);
      for (const u of this.users) u.forget(l.id);
      this.o.drop(l.id);
    }
  }

  private used(id: string): boolean {
    for (const u of this.users) if (u.uses(id)) return true;
    return false;
  }

  /** has it a car parked about (one that won't go away by itself)? */
  private parked(id: string): boolean {
    for (const u of this.users) if (u.stays && u.uses(id)) return true;
    return false;
  }

  /** a category's rare model in play, if it has one */
  private rareIn(c: Category): CatalogModel | undefined {
    return this.playing.find(m => m.category === c && this.rare.has(m));
  }

  /** who'd leave for a newcomer: the longest in of its category with no car parked about (for a rare one: the rare one that's in); `any`: or else the longest in (they're in the list in the order they came) */
  private leaver(by: CatalogModel, any: boolean): CatalogModel | undefined {
    let first: CatalogModel | undefined;
    const only = this.rare.has(by) ? this.rareIn(by.category) : undefined;
    for (const m of this.playing) {
      if (m.category !== by.category || only && m !== only) continue;
      if (!this.parked(m.id)) return m;
      first ??= m;
    }
    return any ? first : undefined;
  }

  /** how many of a category are in play */
  private count(c: Category): number {
    let n = 0;
    for (const m of this.playing) if (m.category === c) n++;
    return n;
  }

  /** The next model comes in, if one may: the longest out that has a place (while filling up) or whose category has one to leave in its stead. */
  private swap(x: number, z: number): void {
    if (this.coming) return;
    const filling = this.playing.length < this.o.size, room = this.o.spare - this.lingering.length;
    // (no more may leave while enough are lingering: it waits, and looks again in a second)
    if (!filling && room <= 0) return;
    for (const m of this.queue) {
      if (!this.due(m.id)) continue;
      const n = this.count(m.category);
      if (filling ? n >= (this.plan.get(m.category) ?? 0) : n < 1) continue;
      // (a rare one waits while the places fill up if its category has one in)
      if (filling && this.rare.has(m) && this.rareIn(m.category)) continue;
      // (the last place to linger in isn't given to one that would stay in it)
      if (!filling && room <= 1 && !this.leaver(m, false)) continue;
      this.since = 0;
      this.atX = x; this.atZ = z;
      this.bring(m, !filling);
      return;
    }
  }

  /** A model comes into play (fetched, unless it's still held), and, `swap`, the longest in of its category leaves once it's here. */
  private bring(m: CatalogModel, swap: boolean): void {
    const arrive = () => {
      const q = this.queue.indexOf(m);
      if (q >= 0) this.queue.splice(q, 1);
      const l = this.lingering.findIndex(e => e.id === m.id);
      if (l >= 0) this.lingering.splice(l, 1);
      const old = swap ? this.leaver(m, true) : undefined;
      if (old) this.leave(old);
      this.playing.push(m);
      this.state.set(m.id, "in");
      this.met.add(m.id);
      this.swaps++;
    };
    if (this.state.get(m.id) === "leaving") { arrive(); return; }
    this.state.set(m.id, "coming");
    this.coming++;
    void this.fetch(m.id).then(ok => {
      this.coming--;
      if (!ok) {
        // (to the queue's end: one that never comes doesn't keep the others waiting)
        this.miss(m.id);
        const q = this.queue.indexOf(m);
        if (q >= 0) this.queue.push(...this.queue.splice(q, 1));
        return;
      }
      arrive();
    });
  }

  /** A model leaves play: no new car is made of it; it lingers till none's about, and joins the queue's end. */
  private leave(m: CatalogModel): void {
    this.playing.splice(this.playing.indexOf(m), 1);
    this.state.set(m.id, "leaving");
    this.lingering.push({ id: m.id, idle: 0 });
    this.queue.push(m);
  }

  /**
   * A car of this model is about (parked earlier, the player's own) and its shapes aren't held:
   * they're fetched and held while it is, without the model coming into play.
   */
  need(id: string): void {
    if (this.state.has(id) || !this.byId.has(id) || !this.due(id)) return;
    this.state.set(id, "coming");
    this.coming++;
    void this.fetch(id).then(ok => {
      this.coming--;
      if (!ok) { this.miss(id); return; }
      this.state.set(id, "leaving");
      this.lingering.push({ id, idle: 0 });
    });
  }

  /** what it's doing (a readout, and tests) */
  debug(): { playing: string[]; lingering: string[]; queue: string[]; met: number; of: number; swaps: number; clock: number } {
    return {
      playing: this.playing.map(m => m.id), lingering: this.lingering.map(l => l.id), queue: this.queue.map(m => m.id),
      met: this.met.size, of: this.models.length, swaps: this.swaps, clock: Math.round(this.clock),
    };
  }
}

let pool: CarPool | null = null;

/** The game's pool, or null (none started: every model's in play). */
export function carPool(): CarPool | null {
  return pool;
}

/**
 * Start the game's pool (before anything's parked or loaded): a phone's or a computer's size, a seed
 * (none given: another each visit). The start then loads only its first set.
 */
export function startCarPool(o: { phone: boolean; seed?: number } & Partial<PoolOptions>): CarPool {
  const size = o.phone ? POOL.phone : POOL.desktop;
  pool = new CarPool({
    ...size, seed: o.seed ?? Math.floor(Math.random() * 2 ** 31),
    // (one that comes while the game's going: a bit at a time between frames)
    load: id => loadModel(id, true), drop: forgetModel, lost: modelFailed, ...o,
  });
  loadFirst(pool.playing.map(m => m.id));
  return pool;
}

/** No pool any more (tests). */
export function stopCarPool(): void {
  pool = null;
  loadFirst(null);
}

/** May new cars be this model now? (No pool: any.) */
export function inPlay(id: string): boolean {
  return pool ? pool.inPlay(id) : true;
}

/** The models new cars are picked from now. */
export function modelsInPlay(): readonly CatalogModel[] {
  return pool ? pool.playing : MODELS;
}

/** A car of this model is about: its shapes are fetched if they've been given back. */
export function wantModel(id: string): void {
  pool?.need(id);
}
