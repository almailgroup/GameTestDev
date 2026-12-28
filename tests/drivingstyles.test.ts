import { appendFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import * as THREE from "three";
import { personaOf } from "../src/engine/character/persona";
import { Traffic } from "../src/world/traffic/Traffic";
import { Driver, NEVER_SIGNALS, SIGNALS, SIGNALS_LATE, drawDriver, laneLiked, pushy, speedLiked, whoDrives } from "../src/world/traffic/drivers";
import { measuresOf } from "../src/world/traffic/measures";
import { aboardFor, UNMEASURED_SEATS } from "../src/world/traffic/occupants";
import { splitAtJunctions } from "../src/world/traffic/roadnet";
import { lightAt } from "../src/world/traffic/signals";
import type { Category } from "../src/world/traffic/catalog";
import type { Road } from "../src/world/traffic/roads";
import { useModelCars } from "./helpers/modelCars";

/*
 * Driving styles (drivers.ts): everybody at the wheel is a person (persona.ts), and drives as that
 * person would. Over a great many of them: how far apart the fastest and the slowest are, the ones
 * who sit close and the ones who leave room, who signals, who hoots, where they stop at a light;
 * that it all goes with who they are; and that no two cars one after another are alike.
 */

const N = 6000;
const CARS: Category[] = ["suv", "luxury_suv", "pickup", "sedan", "hatchback", "coupe", "van"];
const draw = (uid: number, category: Category = "sedan", seed = 7): Driver => drawDriver(new Driver(), seed, uid, category);
const at = (a: number[], p: number): number => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))]!;
const mean = (a: number[]): number => a.reduce((x, y) => x + y, 0) / a.length;
/** how far two lists go together, −1 … 1 */
function goesWith(a: number[], b: number[]): number {
  const ma = mean(a), mb = mean(b);
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) { ab += (a[i]! - ma) * (b[i]! - mb); aa += (a[i]! - ma) ** 2; bb += (b[i]! - mb) ** 2; }
  return ab / Math.sqrt(aa * bb);
}

describe("driving styles: one for each person at the wheel", () => {
  const all = Array.from({ length: N }, (_, i) => draw(i + 1, CARS[i % CARS.length]!));
  const who = all.map(d => personaOf(d.person));

  it("the driver is the person who's seen in the seat (the same seed), and the same one every time", () => {
    for (let uid = 1; uid < 300; uid++) {
      const d = draw(uid);
      expect(d.person).toBe(whoDrives(uid));
      expect(d.kind).toBe(personaOf(d.person).kind);
      expect(draw(uid)).toEqual(d);
    }
    // (and different people in different cars: hardly two seeds the same in thousands)
    expect(new Set(all.map(d => d.person)).size).toBeGreaterThan(N - 3);
  });

  it("a wide spread of each habit: the tenth and the ninetieth driver in a hundred are far apart", () => {
    const spread = (f: (d: Driver) => number): [number, number] => { const a = all.map(f); return [at(a, 0.1), at(a, 0.9)]; };
    // cruising speed, against the limit: from well under it to well over
    const [slow, fast] = spread(d => speedLiked(d, "highway"));
    expect(slow).toBeLessThan(0.9); expect(fast).toBeGreaterThan(1.12);
    const [slowT, fastT] = spread(d => speedLiked(d, "street"));
    expect(slowT).toBeLessThan(0.88); expect(fastT).toBeGreaterThan(1.08);
    // seconds behind the one ahead: under one for the pushers, nearer two for the careful
    const [near, far] = spread(d => d.headway);
    expect(near).toBeLessThan(1.05); expect(far).toBeGreaterThan(1.6);
    // braking they come up to things with; pulling away; reacting
    const [soft, firm] = spread(d => d.brake);
    expect(soft).toBeLessThan(2.85); expect(firm).toBeGreaterThan(3.75);
    const [lazy, quick] = spread(d => d.pull);
    expect(lazy).toBeLessThan(0.82); expect(quick).toBeGreaterThan(1.12);
    const [sharp, dull] = spread(d => d.react);
    expect(sharp).toBeLessThan(0.75); expect(dull).toBeGreaterThan(1.25);
    // the horn, the stop line, the bends, the wait before going round somebody
    const [mute, loud] = spread(d => d.horn);
    expect(mute).toBeLessThan(0.25); expect(loud).toBeGreaterThan(0.65);
    const [over, short] = spread(d => d.line);
    expect(over).toBeLessThan(-0.3); expect(short).toBeGreaterThan(1.5);
    // (a nose over the line is a few people's habit, not everybody's)
    const noses = all.filter(d => d.line < 0).length / N;
    expect(noses).toBeGreaterThan(0.12); expect(noses).toBeLessThan(0.35);
    expect(all.filter(d => d.line <= -0.6).length / N).toBeLessThan(0.12);
    const [wide, tight] = spread(d => d.corner);
    expect(wide).toBeLessThan(0.74); expect(tight).toBeGreaterThan(0.9);
    const [restless, patient] = spread(d => d.patience);
    expect(restless).toBeLessThan(2.1); expect(patient).toBeGreaterThan(3.9);
    // nobody outside what the traffic's tested to do smoothly
    for (const d of all) {
      expect(d.corner).toBeGreaterThanOrEqual(0.62); expect(d.corner).toBeLessThanOrEqual(1.0001);
      expect(d.line).toBeGreaterThanOrEqual(-0.6); expect(d.line).toBeLessThanOrEqual(2.6);
      expect(d.horn).toBeGreaterThanOrEqual(0); expect(d.horn).toBeLessThanOrEqual(1);
      expect(d.react).toBeGreaterThanOrEqual(0.6); expect(d.react).toBeLessThanOrEqual(1.8);
      expect(d.headway).toBeGreaterThanOrEqual(0.72);
      if (d.signals === SIGNALS) expect(d.notice).toBeGreaterThanOrEqual(1.6);
    }
  });

  it("signalling: most in good time (some for much longer than others), a good many only as they move, a few never", () => {
    const share = (k: number): number => all.filter(d => d.signals === k).length / N;
    expect(share(SIGNALS)).toBeGreaterThan(0.6); expect(share(SIGNALS)).toBeLessThan(0.88);
    expect(share(SIGNALS_LATE)).toBeGreaterThan(0.09); expect(share(SIGNALS_LATE)).toBeLessThan(0.3);
    expect(share(NEVER_SIGNALS)).toBeGreaterThan(0.015); expect(share(NEVER_SIGNALS)).toBeLessThan(0.09);
    const notice = all.filter(d => d.signals === SIGNALS).map(d => d.notice);
    expect(at(notice, 0.9) - at(notice, 0.1)).toBeGreaterThan(0.9);
  });

  it("it's the person: the hurried and the sure of themselves fast, close, late on the brakes and loud; the careful slow, well back, signalling; the old slow to react", () => {
    const p = (f: (x: (typeof who)[number]) => number) => who.map(f);
    expect(goesWith(p(x => x.hurry), all.map(d => d.keen))).toBeGreaterThan(0.3);
    expect(goesWith(p(x => x.hurry), all.map(d => d.headway))).toBeLessThan(-0.3);
    expect(goesWith(p(x => x.bold), all.map(d => d.brake))).toBeGreaterThan(0.2);
    expect(goesWith(p(x => x.careful), all.map(d => d.line))).toBeGreaterThan(0.5);
    expect(goesWith(p(x => x.careful), all.map(d => d.headway))).toBeGreaterThan(0.3);
    expect(goesWith(p(x => x.careful), all.map(d => (d.signals === SIGNALS ? 1 : 0)))).toBeGreaterThan(0.25);
    expect(goesWith(p(x => x.hurry), all.map(d => d.horn))).toBeGreaterThan(0.4);
    expect(goesWith(p(x => x.age), all.map(d => d.react))).toBeGreaterThan(0.3);
    expect(goesWith(p(x => x.energy), all.map(d => d.pull))).toBeGreaterThan(0.2);
    expect(goesWith(p(x => x.sociable), all.map(d => d.phone))).toBeGreaterThan(0.25);
    // (how bold at the wheel, among the drivers of one kind of vehicle)
    const saloons = all.filter((_, i) => CARS[i % CARS.length] === "sedan");
    expect(goesWith(saloons.map(d => pushy(personaOf(d.person))), saloons.map(d => d.bold))).toBeGreaterThan(0.8);
    // the same told by the one word for them
    const of = (kind: string, f: (d: Driver) => number): number => mean(all.filter(d => d.kind === kind).map(f));
    expect(of("hurried", d => d.keen)).toBeGreaterThan(of("careful", d => d.keen) + 0.12);
    expect(of("hurried", d => d.headway)).toBeLessThan(of("careful", d => d.headway) - 0.35);
    expect(of("careful", d => d.line)).toBeGreaterThan(of("hurried", d => d.line) + 1);
    expect(of("proud", d => d.horn)).toBeGreaterThan(of("shy", d => d.horn) + 0.25);
    expect(of("easygoing", d => d.patience)).toBeGreaterThan(of("hurried", d => d.patience) + 0.8);
  });

  it("and the kind of vehicle: a sports car's drivers the fastest and closest, a small hatchback's the gentlest, a lorry's slow, well back and to the rule", () => {
    const of = (c: Category) => Array.from({ length: 1500 }, (_, i) => draw(i + 1, c));
    const coupe = of("coupe"), hatch = of("hatchback"), truck = of("truck"), taxi = of("taxi"), van = of("van");
    expect(mean(coupe.map(d => d.keen))).toBeGreaterThan(mean(hatch.map(d => d.keen)) + 0.1);
    expect(mean(coupe.map(d => d.headway))).toBeLessThan(mean(hatch.map(d => d.headway)) - 0.25);
    expect(mean(truck.map(d => d.keen))).toBeLessThan(mean(van.map(d => d.keen)) - 0.04);
    expect(mean(truck.map(d => d.headway))).toBeGreaterThan(1.8);
    expect(truck.every(d => d.line >= 0.4 && d.corner === 0.75)).toBe(true);
    expect(truck.filter(d => d.signals === SIGNALS).length / truck.length).toBeGreaterThan(0.95);
    expect(mean(taxi.map(d => d.keen))).toBeGreaterThan(mean(hatch.map(d => d.keen)));
    // (and to the slow lanes: of three, most of a lane further out than a saloon's driver)
    const lane = (ds: Driver[]): number[] => ds.map((d, i) => laneLiked(d, 3, (i * 0.37) % 1));
    const saloon = of("sedan");
    expect(lane(saloon).filter(l => l === 0).length / saloon.length).toBeGreaterThan(0.15);
    expect(mean(lane(truck))).toBeGreaterThan(mean(lane(saloon)) + 0.5);
    // (but the same person is recognisably themselves in anything)
    expect(goesWith(coupe.map(d => d.bold), hatch.map(d => d.bold))).toBeGreaterThan(0.6);
  });

  it("two cars one after another are hardly ever alike (under five pairs in a thousand) in speed, the room they leave, how they brake and signal, where they stop and how many are aboard at once", () => {
    // (what you'd tell one from another by, following them a while)
    const alike = (a: Driver, b: Driver, na: number, nb: number): boolean =>
      Math.abs(a.keen - b.keen) < 0.02 && Math.abs(a.headway - b.headway) < 0.08 && Math.abs(a.brake - b.brake) < 0.15 && a.signals === b.signals && Math.abs(a.line - b.line) < 0.25 && na === nb;
    for (const seed of [1, 7, 23]) {
      let same = 0, sameCount = 0, run = 0, longest = 0;
      for (let uid = 1; uid < 3000; uid++) {
        const c = CARS[(uid * 7 + seed) % CARS.length]!, c2 = CARS[((uid + 1) * 7 + seed) % CARS.length]!;
        const na = aboardFor(uid, c, "main", 17), nb = aboardFor(uid + 1, c2, "main", 17);
        if (alike(draw(uid, c, seed), draw(uid + 1, c2, seed), na, nb)) same++;
        if (na === nb) { sameCount++; run++; longest = Math.max(longest, run); } else run = 0;
      }
      expect(same / 3000, `seed ${seed}`).toBeLessThan(0.005);
      // (how many are aboard changes from one car to the next more often than not; a run of the same is a run of people on their own, and short)
      expect(sameCount / 3000).toBeLessThan(0.45);
      expect(longest).toBeLessThan(16);
    }
    // and of any twenty together, the fastest is a good way faster than the slowest
    for (let from = 1; from < 2000; from += 20) {
      const v = Array.from({ length: 20 }, (_, i) => speedLiked(draw(from + i), "main"));
      expect(Math.max(...v) - Math.min(...v)).toBeGreaterThan(0.2);
    }
  });
});

describe("driving styles, on the road", () => {
  beforeAll(async () => { await useModelCars(); });
  interface Inner { alive: boolean; uid: number; v: number; acc: number; accel: number; s: number; dir: number; lane: number; sig: number; ind: number; turning: boolean; aboard: number; bendK: number; who: Driver; kind: { length: number; category: Category }; path: { stops: ({ s: number; phase: number; signal: { cycle: never } } | null)[] } | null }
  const cars = (t: Traffic): Inner[] => (t as unknown as { cars: Inner[] }).cars;
  const way = (pts: [number, number][], lanes: number, kind: Road["kind"], speed: number): Road => ({ pts, width: 2 * lanes * 3.5, lanes, kind, speed, oneWay: false });

  it("at a red light the careful pull up well short of the line and the restless on it, some brake for it early and gently and some late and hard", () => {
    const first = new Map<number, [line: number, q: number]>(), braked: [habit: number, hardest: number][] = [];
    for (const seed of [4, 9]) {
      const t = new Traffic(new THREE.Scene(), splitAtJunctions([way([[-500, 0], [500, 0]], 2, "main", 16), way([[0, -500], [0, 500]], 2, "main", 16)]), { seed, max: 60, signals: [{ x: 0, z: 0 }] });
      const me = new THREE.Vector3(30, 0, 30);
      /** each car coming up to the light: the speed it came at, the hardest it's braked for it, and whether anybody was in front */
      const seen = new Map<number, { hardest: number; alone: boolean; from: number }>();
      for (let i = 0; i < 30 * 300; i++) {
        t.update(1 / 30, me);
        const clock = (t as unknown as { clock: number }).clock;
        for (const c of cars(t)) {
          if (!c.alive) continue;
          let w = seen.get(c.uid);
          if (!w) seen.set(c.uid, w = { hardest: 0, alone: true, from: 0 });
          const st = !c.turning ? c.path!.stops[c.dir > 0 ? 1 : 0] : null, q = st ? (st.s - c.s) * c.dir - c.kind.length / 2 : -1;
          if (!st || q < -1) continue;
          const red = lightAt(st.signal.cycle, st.phase, clock) === "red";
          if (q < 90 && c.v > 0.5 && red) {
            if (w.from === 0) w.from = c.v;
            if (-c.acc > w.hardest) w.hardest = -c.acc;
            if (cars(t).some(o => o !== c && o.alive && o.path === c.path && o.dir === c.dir && o.lane === c.lane && (o.s - c.s) * c.dir > 0 && (o.s - c.s) * c.dir < q + 3)) w.alone = false;
          }
          if (q > 5 || c.v > 0.01) continue;
          if (w.from > 9 && w.alone && w.hardest > 0) braked.push([c.who.brake, w.hardest]);
          w.from = 0; w.hardest = 0; w.alone = true;
          // (where they end up: the restless stop short at first and creep up to their place)
          if (red) first.set(seed * 1e5 + c.uid, [c.who.line, Math.min(q, first.get(seed * 1e5 + c.uid)?.[1] ?? 9)]);
        }
      }
      t.dispose();
    }
    const stops = [...first.values()], q = stops.map(s => s[1]), b = braked.map(x => x[1]);
    if (process.env.SAY) appendFileSync(process.env.SAY, `line ${at(q, 0.1).toFixed(2)}..${at(q, 0.9).toFixed(2)} m (n ${q.length}, with habit ${goesWith(stops.map(s => s[0]), q).toFixed(2)}); braking ${at(b, 0.1).toFixed(2)}..${at(b, 0.9).toFixed(2)} m/s2 (n ${b.length}, with habit ${goesWith(braked.map(x => x[0]), b).toFixed(2)})\n`);
    expect(stops.length).toBeGreaterThan(24);
    // (some a nose from the line, some a car's bonnet back)
    expect(at(q, 0.9) - at(q, 0.1)).toBeGreaterThan(1.5);
    expect(goesWith(stops.map(s => s[0]), q)).toBeGreaterThan(0.6);
    // braking up to it with nobody in front, from town speed: the gentlest tenth hardly a third as hard as the firmest, and it's their habit
    expect(braked.length).toBeGreaterThan(12);
    expect(at(b, 0.9) / at(b, 0.1)).toBeGreaterThan(1.8);
    expect(goesWith(braked.map(x => x[0]), b)).toBeGreaterThan(0.5);
  }, 240_000);

  it("on a motorway, by what the cars do: far apart in speed and in the room they leave, the pushy changing lane many times as often, each signalling their own way, no two in a row alike, and hardly any hard braking", () => {
    const free = new Map<number, number[]>(), close = new Map<number, number[]>(), bold = new Map<number, number>(), moves = new Map<number, [secs: number, n: number]>();
    const shown: [signals: number, secs: number][] = [];
    let pairs = 0, same = 0, hard = 0, all = 0;
    for (const seed of [3, 11, 29]) {
      // (three lanes each way, 100 km/h, and whoever's watching well off the road: nobody's braking for them)
      const t = new Traffic(new THREE.Scene(), [way([[0, -1500], [0, 1500]], 3, "highway", 27.8)], { seed, max: 46 }), me = new THREE.Vector3(-80, 0, 0);
      const was = new Map<number, [sig: number, lit: number]>();
      for (let i = 0; i < 30 * 150; i++) {
        t.update(1 / 30, me);
        const on = cars(t).filter(c => c.alive);
        for (const c of on) {
          const key = seed * 1e5 + c.uid, w = was.get(key) ?? [0, 0], m = moves.get(key) ?? [0, 0];
          // (how long the indicator's been on when they start across)
          if (c.sig === 2 && w[0] !== 2) { shown.push([c.who.signals, w[1]]); m[1]++; }
          was.set(key, [c.sig, c.sig === 1 ? w[1] + (c.ind !== 0 ? 1 / 30 : 0) : c.sig === 0 ? 0 : w[1]]);
          m[0] += 1 / 30; moves.set(key, m); bold.set(key, c.who.bold);
        }
        if (i < 30 * 30 || i % 6) continue;
        for (const c of on) {
          if (c.turning || c.sig) continue;
          let gap = Infinity, lv = 0;
          for (const o of on) if (o !== c && o.lane === c.lane && o.dir === c.dir && o.path === c.path) { const d = (o.s - c.s) * c.dir - (o.kind.length + c.kind.length) / 2; if (d > 0 && d < gap) { gap = d; lv = o.v; } }
          const key = seed * 1e5 + c.uid;
          all++; if (c.acc < -3) hard++;
          if (gap > 120 && Math.abs(c.acc) < 0.15 && c.v > 14) (free.get(key) ?? free.set(key, []).get(key)!).push(c.v / 27.8);
          else if (gap < 60 && Math.abs(c.acc) < 0.25 && c.v > 14 && Math.abs(lv - c.v) < 1) (close.get(key) ?? close.set(key, []).get(key)!).push(gap / c.v);
        }
        // (one after another in a lane, as you'd come up behind them)
        if (i % 900 === 0) for (const dir of [1, -1]) for (let lane = 0; lane < 3; lane++) {
          const row = on.filter(c => c.dir === dir && c.lane === lane && !c.sig).sort((a, b) => a.s - b.s);
          for (let k = 1; k < row.length; k++) { pairs++; if (row[k]!.kind === row[k - 1]!.kind && row[k]!.aboard === row[k - 1]!.aboard) same++; }
        }
      }
      t.dispose();
    }
    const mid = (m: Map<number, number[]>, lo = 0, hi = 2): number[] => [...m.entries()].filter(([k, a]) => a.length > 8 && bold.get(k)! >= lo && bold.get(k)! < hi).map(([, a]) => at(a, 0.5));
    const speeds = mid(free), gaps = mid(close);
    expect(speeds.length).toBeGreaterThan(150); expect(gaps.length).toBeGreaterThan(100);
    // cruising with the road clear: the slowest tenth under three quarters of the limit, the fastest over it
    expect(at(speeds, 0.1)).toBeLessThan(0.75); expect(at(speeds, 0.9)).toBeGreaterThan(1.02);
    // settled behind somebody: a second and a half for some, two and a half for others
    expect(at(gaps, 0.1)).toBeLessThan(1.6); expect(at(gaps, 0.9)).toBeGreaterThan(2.4);
    // and it's who they are: the pushy third a third faster than the careful one, and most of a second closer
    expect(at(mid(free, 0.6), 0.5)).toBeGreaterThan(at(mid(free, 0, 0.35), 0.5) + 0.22);
    expect(at(mid(close, 0.6), 0.5)).toBeLessThan(at(mid(close, 0, 0.35), 0.5) - 0.5);
    // changing lane: the pushy many times as often as the careful
    const rate = (lo: number, hi: number): number => { let n = 0, secs = 0; for (const [k, m] of moves) if (bold.get(k)! >= lo && bold.get(k)! < hi) { secs += m[0]; n += m[1]; } return n / secs * 60; };
    expect(rate(0.6, 2)).toBeGreaterThan(rate(0, 0.35) * 4);
    expect(rate(0.6, 2)).toBeGreaterThan(0.6);
    // signalling: those who do, for a good second and a half before they move, some for twice as long; the rest not before they're moving
    const good = shown.filter(x => x[0] === SIGNALS).map(x => x[1]), not = shown.filter(x => x[0] !== SIGNALS);
    expect(good.length).toBeGreaterThan(80);
    expect(at(good, 0.02)).toBeGreaterThan(1.4);
    expect(at(good, 0.9)).toBeGreaterThan(at(good, 0.1) * 1.6);
    expect(not.length / shown.length).toBeGreaterThan(0.05);
    for (const x of not) expect(x[1]).toBeLessThan(0.1);
    // no two in a row the same model with as many aboard
    expect(pairs).toBeGreaterThan(300);
    expect(same / pairs).toBeLessThan(0.03);
    // and for all that, nobody stands on the brakes: under one sample in two thousand harder than 3 m/s²
    expect(hard / all).toBeLessThan(0.0005);
    if (process.env.SAY) appendFileSync(process.env.SAY, `cruising ${at(speeds, 0.1).toFixed(2)}..${at(speeds, 0.9).toFixed(2)} x the limit (n ${speeds.length}; careful third ${at(mid(free, 0, 0.35), 0.5).toFixed(2)}, pushy third ${at(mid(free, 0.6), 0.5).toFixed(2)}); behind somebody ${at(gaps, 0.1).toFixed(2)}..${at(gaps, 0.9).toFixed(2)} s (n ${gaps.length}; ${at(mid(close, 0, 0.35), 0.5).toFixed(2)}, ${at(mid(close, 0.6), 0.5).toFixed(2)}); lane changes a minute ${rate(0, 0.35).toFixed(2)} / ${rate(0.35, 0.6).toFixed(2)} / ${rate(0.6, 2).toFixed(2)}; indicator ${at(good, 0.02).toFixed(2)} / ${at(good, 0.1).toFixed(2)}..${at(good, 0.9).toFixed(2)} s (n ${good.length}), ${not.length} of ${shown.length} late or never; in a row ${same} of ${pairs} alike; hard braking ${hard} of ${all}\n`);
  }, 240_000);

  it("every car on the road has its own number aboard, and its own way round a bend, from the moment it's there", () => {
    const t = new Traffic(new THREE.Scene(), [way([[0, -900], [0, 900]], 3, "highway", 28)], { seed: 9, max: 70 });
    const me = new THREE.Vector3(0, 0, 0);
    for (let i = 0; i < 30 * 30; i++) t.update(1 / 30, me);
    const on = cars(t).filter(c => c.alive);
    expect(on.length).toBeGreaterThan(40);
    for (const c of on) {
      // (as many as its person's day would have, but never more than the model seats)
      const kind = c.kind as unknown as { name: string; model?: { format?: string } };
      const seats = measuresOf(kind.name)?.cabin.cabin.seats?.length ?? (kind.model?.format === "cyber" ? UNMEASURED_SEATS.cyber : UNMEASURED_SEATS.other);
      expect(c.aboard).toBe(aboardFor(c.uid, c.kind.category, "highway", null, seats));
      expect(c.aboard).toBeLessThanOrEqual(aboardFor(c.uid, c.kind.category, "highway", null));
      expect(c.bendK).toBeCloseTo(Math.sqrt(c.who.corner), 6);
    }
    const counts = new Set(on.map(c => c.aboard));
    expect(counts.size).toBeGreaterThan(3);
    t.dispose();
  });
});
