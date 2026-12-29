import { existsSync, readFileSync } from "node:fs";
import { inRows } from "../src/world/real/interiors/visits";
import { describe, expect, it, vi } from "vitest";
import { callersFor, CallToPrayer, CARRIES, clearTo, loudAt, RECORDINGS, type Recording } from "../src/engine/audio/CallToPrayer";
import { Today, savedDay } from "../src/game/season/today";
import { SAVE_KEY } from "../src/game/services/save";
import { atPrayer } from "../src/playground/crowd/agenda";
import { callFor, dayOf, leadFor, nextPrayer, prayerPull, PRAYERS, setToday, stayFor, timeText, TODAY } from "../src/world/life/prayer";
import { Mosques } from "../src/world/real/mosques";
import { PrayerCars } from "../src/world/real/life/prayerCars";

const LENGTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
/** a date as a day of the game's (day 0: the first of March) */
const on = (date: number, month: number): number => LENGTHS.slice(0, month - 1).reduce((a, b) => a + b, date - 1) - 59;
const minutes = (s: string): number => { const [h, m] = s.split(":").map(Number); return h! * 60 + m!; };

// Fajr, sunrise, Dhuhr, Asr, Maghrib, Isha in Kuwait City, as api.aladhan.com publishes them by Kuwait's own method (18°, 17.5°), 2026
const PUBLISHED: [number, number, string][] = [
  [1, 1, "05:18 06:43 11:52 14:42 17:01 18:23"], [1, 3, "04:55 06:14 12:00 15:18 17:47 19:04"], [21, 3, "04:32 05:51 11:55 15:22 18:00 19:17"],
  [15, 4, "04:00 05:22 11:48 15:22 18:15 19:35"], [21, 6, "03:13 04:49 11:50 15:24 18:51 20:23"], [1, 8, "03:39 05:08 11:54 15:31 18:40 20:06"],
  [23, 9, "04:18 05:37 11:40 15:08 17:44 19:01"], [3, 11, "04:42 06:02 11:32 14:39 17:00 18:19"], [21, 12, "05:13 06:38 11:46 14:35 16:54 18:17"],
];

describe("the prayers' times", () => {
  it("are Kuwait City's published ones, to two minutes, on nine days of the year", () => {
    for (const [date, month, said] of PUBLISHED) {
      const d = dayOf(on(date, month)), got = [d.times.fajr, d.rise, d.times.dhuhr, d.times.asr, d.times.maghrib, d.times.isha];
      said.split(" ").forEach((s, k) => expect(Math.abs(got[k]! * 60 - minutes(s)), `${date}/${month} ${k}: ${timeText(got[k]!)} for ${s}`).toBeLessThan(2.01));
    }
  });
  it("go on through the year without a jump, in their order, and Maghrib's the sunset", () => {
    for (let k = 0; k < 365; k++) {
      const a = dayOf(k), b = dayOf(k + 1);
      expect(a.times.maghrib).toBe(a.set);
      for (let i = 0; i < 5; i++) { expect(Math.abs(a.times[PRAYERS[i]!] - b.times[PRAYERS[i]!]) * 60).toBeLessThan(1.6); if (i) expect(a.times[PRAYERS[i]!]).toBeGreaterThan(a.times[PRAYERS[i - 1]!]); }
    }
    expect(dayOf(400).set).toBeCloseTo(dayOf(35).set, 9);
  });
  it("are written as a timetable has them, and the next one's the next one", () => {
    expect([timeText(17.783), timeText(4.92), timeText(12), timeText(0.01)]).toEqual(["5:47", "4:55", "12:00", "12:01"]);
    const { times } = dayOf(0);
    expect([2, 5, 13, 17, 18, 22].map(h => nextPrayer(h, times))).toEqual(["fajr", "dhuhr", "asr", "maghrib", "isha", "fajr"]);
  });
});

describe("the date", () => {
  it("is the one he left off on, whatever's in the store", () => {
    const store = (v: unknown) => ({ getItem: (k: string) => (k === SAVE_KEY ? (typeof v === "string" ? v : JSON.stringify(v)) : null) });
    expect(savedDay(null)).toBe(0);
    expect(savedDay(store({ v: 1, parts: { clock: { now: 5 * 1440 + 700 } } }))).toBe(5);
    for (const bad of ["{", "3", "null", { parts: 4 }, { parts: { clock: { now: "x" } } }, { parts: { clock: { now: -4 } } }]) expect(savedDay(store(bad))).toBe(0);
  });
  it("moves the sun, and everybody's times with it, and the boards are painted once a day", () => {
    const env = { sunDay: { tilt: 2, noon: 11.85, rise: 5.78, set: 17.92 } }, paint = vi.fn(), t = new Today(env, paint, 0);
    expect(env.sunDay.set * 60).toBeCloseTo(minutes("17:47"), -1);
    t.set(0); t.set(0);
    expect(paint).toHaveBeenCalledTimes(1);
    t.set(on(21, 6));
    expect(paint).toHaveBeenCalledTimes(2);
    expect(env.sunDay.set).toBe(TODAY.times.maghrib);
    expect(env.sunDay.set).toBeGreaterThan(18.8);
    expect(prayerPull(TODAY.set - 0.1).next).toBe("maghrib");
  });
});

describe("who goes, and for how long", () => {
  it("they come in as it's called, and are in there past the end of the call; for Maghrib and Isha together, when the day's quick", () => {
    const { times } = dayOf(0), s = 120, at = (h: number) => prayerPull(h, leadFor(s), times, callFor(s), stayFor(s));
    expect(stayFor(s) * s).toBeGreaterThan(202);
    for (const p of ["fajr", "dhuhr", "asr"] as const) {
      expect(at(times[p] + 0.3)).toMatchObject({ go: 1, pray: true, next: p });
      expect(at(times[p] + stayFor(s) + 0.02).pray, p).toBe(false);
    }
    for (let h = times.maghrib + 0.01; h < times.isha + stayFor(s) - 0.01; h += 0.05) expect(at(h).pray, `${h}`).toBe(true);
    expect(at(times.maghrib + 0.1).left).toBeCloseTo(times.isha - times.maghrib - 0.1 + stayFor(s), 5);
    // (a day as long as a day: a quarter of an hour or so, and home between the two)
    const slow = (h: number) => prayerPull(h, leadFor(3600), times, callFor(3600), stayFor(3600));
    expect(slow(times.maghrib + 0.5).pray).toBe(false);
  });
  it("some small shops are quiet while it's on, not the same ones each time; the co-op and the clinic never are", () => {
    const on = { go: 1, pray: true }, off = { go: 0, pray: false }, seeds = Array.from({ length: 300 }, (_, k) => k * 13 + 5);
    const shut = (p: number) => seeds.filter(q => atPrayer("baqala", q, p, on));
    expect(shut(1).length).toBeGreaterThan(90); expect(shut(1).length).toBeLessThan(180);
    expect(shut(1)).not.toEqual(shut(2));
    for (const q of seeds) { expect(atPrayer("shop", q, 1, off)).toBe(false); for (const w of ["coop", "clinic", "mall", "home", null] as const) expect(atPrayer(w, q, 1, on)).toBe(false); }
  });
  it("some come by car, by a mosque and at its time only", () => {
    setToday(0);
    const m = new Mosques([100, 0, 5000, 4000]), clock = { timeOfDay: TODAY.times.asr + 0.1, dayMinutes: 48 }, c = new PrayerCars(() => m, clock);
    expect(c.stops(120, 20)).toBeGreaterThan(5); expect(c.stops(400, 20)).toBe(1); expect(c.parked(120, 20)).toBeGreaterThan(0.2);
    clock.timeOfDay = 9.5;
    expect([c.stops(120, 20), c.parked(120, 20)]).toEqual([1, 0]);
    expect(new PrayerCars(() => null, clock).stops(0, 0)).toBe(1);
  });
});

const all = new Mosques(JSON.parse(readFileSync("public/assets/real/mosques.json", "utf8")) as number[]);
const LIST = [{ file: "a", secs: 240 }, { file: "b", secs: 230 }, { file: "c", secs: 180 }, { file: "d", secs: 200, dawn: true }];

describe("the call", () => {
  it("knows the country's mosques, north to south, the Grand Mosque among them", () => {
    expect(all.count).toBeGreaterThan(1200);
    // (29.37936 N, 47.97507 E)
    expect(all.near((47.97507 - 47.9758) * 97078.75, -(29.37936 - 29.3727) * 110600, 60).length).toBeGreaterThan(0);
    const l = all.near(3000, 2000, 1500);
    expect(l.length).toBeGreaterThan(3);
    for (let k = 1; k < l.length; k++) expect(l[k]!.d).toBeGreaterThanOrEqual(l[k - 1]!.d);
  });
  it("comes from the nearest, then from others well apart, each a voice of its own and in its own time", () => {
    for (let day = 0; day < 12; day++) for (const p of ["dhuhr", "asr", "isha"] as const) {
      const c = callersFor(p, all, 3000, 2000, { day, most: 3, quick: true, recordings: LIST });
      expect(c.length).toBe(3);
      expect(new Set(c.map(q => q.of.file)).size).toBe(3);
      expect(c.some(q => q.of.dawn)).toBe(false);
      expect(c[0]!.at.id).toBe(all.near(3000, 2000, 1500)[0]!.id);
      for (let i = 0; i < 3; i++) { expect(c[i]!.at.x).toBeDefined(); if (i) { expect(c[i]!.after - c[i - 1]!.after).toBeGreaterThan(3); for (let j = 0; j < i; j++) expect(Math.hypot(c[i]!.at.x - c[j]!.at.x, c[i]!.at.z - c[j]!.at.z)).toBeGreaterThan(259); } }
    }
    // (the nearest isn't always the same muezzin)
    expect(new Set(Array.from({ length: 6 }, (_, day) => callersFor("dhuhr", all, 3000, 2000, { day, most: 3, quick: true, recordings: LIST })[0]!.of.file)).size).toBe(3);
    // the dawn's own words are only said at dawn; Maghrib on a quick day is the shortest, alone; a phone has two at most
    expect(callersFor("fajr", all, 3000, 2000, { day: 1, most: 3, quick: true, recordings: LIST }).map(q => q.of.file)).toEqual(["d"]);
    expect(callersFor("maghrib", all, 3000, 2000, { day: 1, most: 3, quick: true, recordings: LIST }).map(q => q.of.file)).toEqual(["c"]);
    expect(callersFor("asr", all, 3000, 2000, { day: 1, most: 2, quick: true, recordings: LIST })).toHaveLength(2);
    // out in the desert, nobody's
    expect(callersFor("asr", all, -60000, 20000, { day: 1, most: 3, quick: true, recordings: LIST })).toHaveLength(0);
  });
  it("is faint and dull far off, and grows clear as you come nearer, with no step in it", () => {
    let was = Infinity, dull = Infinity;
    for (let d = 0; d <= CARRIES + 100; d += 10) { const l = loudAt(d), f = clearTo(d); expect(l).toBeLessThanOrEqual(was); if (d) expect(was - l).toBeLessThan(0.09); expect(f).toBeLessThanOrEqual(dull); was = l; dull = f; }
    expect(loudAt(20)).toBeGreaterThan(0.55); expect(loudAt(20)).toBeLessThan(0.8);
    expect(loudAt(300)).toBeGreaterThan(0.1); expect(loudAt(900)).toBeLessThan(0.08); expect(loudAt(900)).toBeGreaterThan(0.01); expect(loudAt(CARRIES)).toBe(0);
    expect(clearTo(1000)).toBeLessThan(1500);
  });

  /** a sound system that only counts */
  const rig = (list: readonly Recording[] = LIST) => {
    const param = () => ({ value: 0, setTargetAtTime(v: number) { this.value = v; } }), log: { at: number; from: number; rate: number }[] = [];
    const node = () => ({ connect: (n: unknown) => n, disconnect() {}, gain: param(), frequency: param(), Q: param(), pan: param() });
    const ctx = {
      currentTime: 0, createGain: node, createBiquadFilter: node, createStereoPanner: node,
      createBufferSource: () => { const s = { ...node(), buffer: null as unknown, playbackRate: { value: 1 }, onended: null as (() => void) | null, start(at: number, from: number) { log.push({ at, from, rate: s.playbackRate.value }); }, stop() {} }; return s; },
      decodeAudioData: (_: ArrayBuffer, ok: (b: unknown) => void) => { ok({ duration: 200 }); return undefined; },
    };
    const get = vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) }));
    vi.stubGlobal("fetch", get);
    const c = new CallToPrayer(ctx as unknown as AudioContext, "/", "ogg", {} as AudioNode, () => all, 3, list);
    const run = async (hour: number, secs: number, o: { paused?: boolean; x?: number } = {}) => { let h = hour; for (let t = 0; t < secs; t += 0.25) { c.update(0.25, { hour: h, dayMinutes: 48, x: o.x ?? 3000, z: 2000, panOf: () => 0, paused: !!o.paused, dull: 0 }); ctx.currentTime += 0.25; if (!o.paused) h += 0.25 / 120; await Promise.resolve(); if (t < 2) await new Promise(r => setTimeout(r, 0)); } return h; };
    return { c, ctx, log, get, run };
  };
  it("begins as its time comes, is played whole at its own pace, and the menu only holds it", async () => {
    setToday(0);
    const { c, log, run } = rig(), t = TODAY.times.asr;
    let h = await run(t - 0.05, 5);
    expect(c.calling).toHaveLength(0);
    h = await run(h, 60);
    expect(c.calling.length).toBe(3);
    expect(log.length).toBe(3);
    const heard = c.calling[0]!.heard;
    await run(h, 20, { paused: true });
    expect(c.calling[0]!.heard).toBeCloseTo(heard, 0);
    await run(h, 2);
    // (from where it was: each of the three)
    expect(log).toHaveLength(6);
    expect(log[3]!.from).toBeCloseTo(heard, 0);
    expect(log.every(l => l.rate === 1)).toBe(true);
    vi.unstubAllGlobals();
  });
  it("is there with the recordings and only with them: every one listed has its files, and with none nothing's fetched, played or in the menu", async () => {
    for (const q of RECORDINGS) for (const ext of ["ogg", "m4a"]) expect(existsSync(`public/assets/audio/${q.file}.${ext}`), q.file).toBe(true);
    setToday(0);
    const { c, get, log, run } = rig([]);
    for (const p of ["fajr", "dhuhr", "asr", "maghrib", "isha"] as const) await run(TODAY.times[p] - 0.05, 20);
    expect(c.calling).toHaveLength(0); expect(get).not.toHaveBeenCalled(); expect(log).toHaveLength(0);
    vi.unstubAllGlobals();
  });
  it("isn't called when the clock's set by hand, nor fetched with its volume at nothing, nor over one still going on", async () => {
    setToday(0);
    const { c, get, run } = rig(), { asr, maghrib, isha } = TODAY.times;
    await run(asr - 1, 1); await run(asr + 1, 5);
    expect(c.calling).toHaveLength(0);
    c.volume = 0;
    await run(asr - 0.05, 20);
    expect(get).not.toHaveBeenCalled();
    c.volume = 1;
    let h = await run(maghrib - 0.05, 20);
    expect(c.calling).toHaveLength(1);
    const first = c.calling[0]!.who;
    h = await run(h, (isha - h) * 120 + 5);
    expect(h).toBeGreaterThan(isha);
    expect(c.calling.map(q => q.who)).toEqual([first]);
    vi.unstubAllGlobals();
  });

  it("fills the hall in rows: one ahead of the rest by himself, then side by side from the middle", () => {
    const hall: { x: number; z: number; yaw: number }[] = [], yaw = -0.79, s = Math.sin(yaw), c = Math.cos(yaw);
    for (let j = 0; j < 4; j++) for (let k = j ? -8 : 0; k <= (j ? 8 : 0); k++) hall.push({ x: 40 + c * k * 0.75 - s * j * 1.2, z: -9 - s * k * 0.75 - c * j * 1.2, yaw });
    const l = inRows([...hall]).slice(0, 18), depth = (q: { x: number; z: number }) => q.x * s + q.z * c, side = (q: { x: number; z: number }) => q.x * c - q.z * s;
    for (const q of l.slice(1)) expect(depth(l[0]!) - depth(q)).toBeCloseTo(1.2, 4);
    // (each next to somebody already there)
    for (let k = 2; k < l.length; k++) expect(Math.min(...l.slice(1, k).map(o => Math.abs(side(o) - side(l[k]!))))).toBeCloseTo(0.75, 4);
    expect(Math.abs(side(l[1]!) - side(l[0]!))).toBeLessThan(0.01);
    // (nobody in the next row till this one's full)
    expect(depth(l[0]!) - depth(inRows([...hall])[18]!)).toBeCloseTo(2.4, 4);
  });
});
