import { describe, expect, it } from "vitest";
import { qualityFor } from "../src/engine/core/device";
import { cost, drawnAs, Governor, GraphicsSetting, ladder, placeOf, usual, type GpuClock, type Look } from "../src/engine/core/graphics";

const desktop = (dpr: number, area = 1_300_000) => ladder(qualityFor(false, dpr), area);
const phone = (dpr: number) => ladder(qualityFor(true, dpr), 390 * 844);

/** a made-up device: its screen, and what a frame costs its script and its graphics card (ms, at the best look) */
interface Device { hz: number; gpu: number; script: number; looks: Look[]; told?: boolean; start?: { at?: number; thin?: 0 | 1 | 2; every?: number }; rnd?: () => number }

function run(d: Device) {
  const seen: { t: number; look: Look; every: number }[] = [], settled: [number, number, number][] = [];
  let t = 0, now = 0, last = 0;
  const gpu = { time: null as number | null, begin() {}, end() {} };
  const g = new Governor(d.looks, look => seen.push({ t: t / 1000, look, every: g.every }), {
    target: d.hz, ...d.start, now: () => now, gpu: d.told ? gpu as unknown as GpuClock : null, settled: (...a) => settled.push(a),
  });
  let free = 0;
  return {
    g, seen, settled, d,
    get secs() { return t / 1000; },
    /** the refreshes from here to `secs` later; how many frames were drawn, a second */
    go(secs: number, each?: (i: number) => number) {
      const end = t + secs * 1000;
      let n = 0;
      for (; t < end; t += 1000 / d.hz) {
        // (the page is asked for a frame at each refresh, unless it's still at the last one: its script, or a graphics card two frames behind)
        if (t < free - 1e-6) continue;
        now = t;
        if (!g.begin(t)) continue;
        const real = (t - last) / 1000, extra = each?.(n) ?? 0;
        last = t;
        n++;
        const script = d.script * [1, 0.85, 0.75][g.look.full]! + extra, card = d.gpu * cost(g.look, d.looks[0]!.ratio);
        gpu.time = card / 1000;
        g.update(real);
        now = t + script;
        g.end();
        free = t + Math.max(script, card);
      }
      return n / secs;
    },
  };
}

describe("the ladder", () => {
  it("each step costs clearly less than the last, and none but the last few show much", () => {
    for (const l of [desktop(2), desktop(1), desktop(1.5), desktop(2, 3e6), phone(3), phone(2), phone(2.6), phone(1)]) {
      for (let i = 1; i < l.length; i++) {
        expect(cost(l[i]!, l[0]!.ratio)).toBeLessThan(cost(l[i - 1]!, l[0]!.ratio) * 0.97);
        expect(l[i]!.ratio).toBeLessThanOrEqual(l[i - 1]!.ratio);
        expect(l[i]!.fine).toBeGreaterThanOrEqual(l[i - 1]!.fine);
      }
      expect(l.length).toBeLessThanOrEqual(10);
    }
  });
  it("a phone never draws fewer than two thirds of its screen's pixels each way", () => {
    for (const dpr of [2.25, 2.6, 3, 3.5, 4]) for (const l of phone(dpr)) expect(l.ratio / dpr).toBeGreaterThan(0.65);
    expect(Math.min(...phone(2).map(l => l.ratio))).toBe(1.5);
  });
  it("a computer goes down to one pixel for each CSS pixel, below that only in a large window", () => {
    expect(Math.min(...desktop(2).map(l => l.ratio))).toBe(1);
    expect(Math.min(...desktop(1).map(l => l.ratio))).toBe(1);
    expect(Math.min(...desktop(1, 1920 * 1080).map(l => l.ratio))).toBe(0.75);
  });
  it("the best look is the device's own numbers", () => {
    for (const q of [qualityFor(false, 2), qualityFor(true, 3)]) expect(drawnAs(q, ladder(q)[0]!)).toEqual(q);
  });
  it("further down there's never more of anything", () => {
    const q = qualityFor(false, 2), all = ladder(q).map(l => drawnAs(q, l));
    for (let i = 1; i < all.length; i++) for (const k of ["shadowSize", "traffic", "crowd", "treesNear", "treesFar"] as const) expect(all[i]![k]).toBeLessThanOrEqual(all[i - 1]![k]);
  });
  it("the player's choices stand in order on it", () => {
    for (const l of [desktop(1), desktop(2), phone(3), phone(1)]) {
      expect(placeOf("high", l)).toBe(0);
      expect(placeOf("medium", l)).toBeGreaterThan(0);
      expect(placeOf("low", l)).toBeGreaterThan(placeOf("medium", l));
    }
  });
});

describe("the usual frame", () => {
  it("isn't changed by a hitch now and then, but is by every tenth frame dropped", () => {
    expect(usual(Array.from({ length: 100 }, (_, i) => (i % 30 ? 1 : 9)))).toBe(1);
    expect(usual(Array.from({ length: 100 }, (_, i) => (i % 8 ? 1 : 2)))).toBeGreaterThan(1.05);
  });
});

describe("finding the best picture a device can hold", () => {
  it("one that keeps up is left alone", () => {
    const r = run({ hz: 60, gpu: 9, script: 6, looks: desktop(2) });
    r.go(60);
    expect(r.seen).toEqual([]);
    expect(r.g.at).toBe(0);
  });

  it("a graphics card that's too slow: down in a step or two within some seconds, and then it stays", () => {
    for (const told of [true, false]) for (const [hz, gpu, looks] of [[60, 30, desktop(2)], [60, 24, phone(3)], [120, 15, phone(3)], [120, 22, desktop(2)]] as const) {
      const r = run({ hz, gpu, script: 3, looks, told });
      r.go(8);
      const early = r.seen.length;
      expect(early, `${hz} Hz, ${gpu} ms`).toBeGreaterThan(0);
      expect(early).toBeLessThanOrEqual(2);
      const fps = r.go(300);
      expect(fps).toBeGreaterThan(hz * 0.97);
      // (five minutes: hardly a change; where the card's own time is known it needn't even try)
      expect(r.seen.length - early).toBeLessThanOrEqual(told ? 2 : 10);
      // (and nothing better on the ladder would have held)
      if (r.g.at > 0) expect(gpu * cost(looks[r.g.at - 1]!, looks[0]!.ratio)).toBeGreaterThan(1000 / hz * 0.84);
    }
  });

  it("a slow script: the picture keeps its pixels, and the world's thinned out instead", () => {
    const r = run({ hz: 60, gpu: 5, script: 19, looks: desktop(2) });
    const fps = (r.go(20), r.go(60));
    expect(r.g.look.ratio).toBe(2);
    expect(r.g.look.full).toBeGreaterThan(0);
    expect(fps).toBeGreaterThan(58);
  });

  it("something else slow, that nobody can tell: tries fewer pixels, sees they don't help, and gives them back", () => {
    // (half the frame is the script's, the other half the browser's own work)
    const d = { hz: 60, gpu: 4, script: 11, looks: desktop(2) }, r = run(d);
    const real = r.g.update.bind(r.g);
    r.g.update = () => real(0.021);
    r.go(40);
    expect(Math.min(...r.seen.map(s => s.look.ratio))).toBeLessThan(2);
    expect(r.g.look.ratio).toBe(2);
    // (looked at again a minute on, then two: each time one step, and back within seconds)
    const n = r.seen.length;
    r.go(180);
    const later = r.seen.slice(n);
    expect(later.length).toBeLessThanOrEqual(6);
    for (let i = 0; i < later.length; i += 2) { expect(later[i]!.look.ratio).toBe(1.68); expect(later[i + 1]!.look.ratio).toBe(2); expect(later[i + 1]!.t - later[i]!.t).toBeLessThan(4); }
  });

  it("a script that's only held up by the graphics card: the picture gives way after all", () => {
    const d = { hz: 60, gpu: 28, script: 4, looks: phone(3) }, r = run(d);
    // (what the script's timed at: all but a little of the frame, waiting)
    const end = r.g.end.bind(r.g);
    let extra = 0;
    (r.g as unknown as { o: { now: () => number } }).o.now = ((now: () => number) => () => now() + extra)((r.g as unknown as { o: { now: () => number } }).o.now);
    r.g.end = () => { extra = Math.max(0, d.gpu * cost(r.g.look, 3) * 0.95 - d.script); end(); extra = 0; };
    r.go(40);
    expect(r.g.look.ratio).toBeLessThan(3);
    expect(r.go(60)).toBeGreaterThan(57);
  });

  it("a fast screen it can't fill, even at its least: every second refresh, evenly, and the picture back up", () => {
    const r = run({ hz: 120, gpu: 5, script: 13, looks: phone(3) });
    r.go(60);
    expect(r.g.every).toBe(2);
    expect(r.go(60)).toBeCloseTo(60, 0);
    expect(r.g.at).toBe(0);
  });

  it("slowed to a third of a fast screen's rate (a heavy street, or the last visit), it comes back a step at a time: 82, 165", () => {
    const after = (d: Omit<Device, "hz" | "looks" | "start">, secs = 240) => { const r = run({ hz: 165, looks: desktop(1), start: { every: 3 }, ...d }); r.go(secs); return r; };
    // (what it was: only ever tried 165, which it couldn't have, and stayed at 55)
    const mid = after({ gpu: 6, script: 7, told: true });
    expect(mid.g.every).toBe(2);
    expect(mid.go(30)).toBeGreaterThan(80);
    // not told what the graphics card takes: tried, and kept
    expect(after({ gpu: 6, script: 7 }).g.every).toBe(2);
    // with time enough, all of it
    expect(after({ gpu: 2.5, script: 2, told: true }).g.every).toBe(1);
    // truly too slow for it: it's let run as it can, never held under 60
    const slow = after({ gpu: 5, script: 14, told: true });
    expect(slow.seen.every(x => x.every < 3)).toBe(true);
    expect(slow.go(30)).toBeGreaterThan(54);
    // and not told: tried ever more rarely
    const blind = after({ gpu: 15.5, script: 3 }, 600);
    expect(blind.seen.filter((x, k, a) => x.every !== a[k - 1]?.every).length).toBeLessThan(14);
  });

  it("under 60 a second, some of the picture goes to be smooth again", () => {
    const r = run({ hz: 165, gpu: 13, script: 5, looks: desktop(2), told: true, start: { every: 3 } });
    r.go(240);
    expect(r.g.every).toBe(2);
    expect(r.g.at).toBeGreaterThan(0);
    expect(r.go(60)).toBeGreaterThan(80);
  });

  it("a 60 Hz screen is never slowed to 30: more frames, uneven, are worth more there", () => {
    const r = run({ hz: 60, gpu: 5, script: 24, looks: desktop(1) });
    r.go(120);
    expect(r.g.every).toBe(1);
  });

  it("a hitch now and then costs nothing", () => {
    const r = run({ hz: 120, gpu: 4, script: 4, looks: phone(3) });
    r.go(60, i => (i % 40 === 0 ? 45 : 0));
    expect(r.seen).toEqual([]);
  });

  it("a step up that doesn't hold is taken back at once, and tried ever more rarely", () => {
    const r = run({ hz: 60, gpu: 24, script: 3, looks: desktop(2) });
    r.go(600);
    const ups = r.seen.filter((s, i) => i > 0 && s.look.ratio > r.seen[i - 1]!.look.ratio);
    expect(ups.length).toBeLessThanOrEqual(6);
    for (const [i, s] of r.seen.entries()) {
      const next = r.seen[i + 1];
      if (next && i > 0 && s.look.ratio > r.seen[i - 1]!.look.ratio && next.look.ratio < s.look.ratio) expect(next.t - s.t).toBeLessThan(3);
    }
  });

  it("where it starts as it was left, it stays, and says so again", () => {
    const first = run({ hz: 60, gpu: 30, script: 3, looks: desktop(2) });
    first.go(30);
    const [at, thin, every] = first.settled.at(-1)!;
    const next = run({ hz: 60, gpu: 30, script: 3, looks: desktop(2), start: { at, thin: thin as 0, every } });
    expect(next.go(12)).toBeGreaterThan(59);
    expect(next.seen).toEqual([]);
    expect(next.settled.at(-1)).toEqual([at, thin, every]);
  });

  it("a screen quicker than it was told is found out, at its own pace too", () => {
    const g = new Governor(desktop(2), () => {}, { target: 60 });
    for (let i = 0; i < 120 * 6; i++) g.update(1 / 120);
    expect(g.target).toBe(120);
  });

  it("the player's own choice holds the look, whatever the frames", () => {
    const r = run({ hz: 60, gpu: 50, script: 10, looks: desktop(2) });
    r.g.hold(0);
    r.go(60);
    expect(r.g.at).toBe(0);
    expect(r.g.look).toEqual({ ratio: 2, fine: 0, full: 0 });
    r.g.hold(null);
    r.go(20);
    expect(r.g.at).toBeGreaterThan(0);
  });

  it("a machine that takes over a second for every frame isn't taken for a page that was away", () => {
    const d = run({ hz: 60, gpu: 1300, script: 40, looks: desktop(1) });
    d.go(60);
    expect(d.g.at).toBeGreaterThan(2);
  });
  it("a page that was away isn't slow", () => {
    const g = new Governor(desktop(2), () => { throw new Error("changed"); }, { target: 60 });
    for (let k = 0; k < 20; k++) { for (let i = 0; i < 60; i++) g.update(1 / 60); g.update(30); }
    expect(g.at).toBe(0);
  });
});

describe("the screen itself slowing down (a phone saving its battery)", () => {
  it("is found out: nothing's taken from the picture for it, and the old rate's back when the screen's is", () => {
    for (const [hz, slow] of [[120, 60], [60, 30], [144, 60]] as const) for (const at of [0, 2]) {
      const looks = phone(3), d: Device = { hz, gpu: 3, script: 200 / hz, looks, start: { at } }, r = run(d);
      r.go(12);
      const n = r.seen.length;
      d.hz = slow; d.script = 200 / slow;
      r.go(10);
      expect(r.g.target, `${hz} to ${slow}`).toBe(slow);
      expect([r.g.at, r.g.thin, r.g.every]).toEqual([at, 0, 1]);
      expect(r.seen.length - n).toBeLessThanOrEqual(2);
      d.hz = hz; d.script = 200 / hz;
      r.go(6);
      expect(r.g.target).toBe(hz);
      expect(r.go(5)).toBeCloseTo(hz, 0);
    }
  });
  it("isn't seen in a slow graphics card, nor in a page that was away", () => {
    const r = run({ hz: 60, gpu: 30, script: 2, looks: desktop(2) });
    r.go(40);
    expect(r.g.target).toBe(60);
    expect(r.go(20)).toBeGreaterThan(58);
    // (a last step that's still too slow: asked now and then, and never taken for the screen's)
    const s = run({ hz: 60, gpu: 90, script: 2, looks: desktop(1) });
    s.go(400);
    expect(s.g.target).toBe(60);
  });
});

describe("the player's limit", () => {
  const frames = (hz: number, limit: number | null, looks = phone(3)) => { const r = run({ hz, gpu: 2, script: 2, looks }); r.g.limit = limit; r.go(5); return { r, n: r.go(10) * 10 }; };
  it("draws just so many frames, below the game's own least pace too", () => {
    expect(Math.abs(frames(120, 60).n - 600)).toBeLessThanOrEqual(1);
    expect(Math.abs(frames(60, 30).n - 300)).toBeLessThanOrEqual(1);
    expect(Math.abs(frames(120, 40).n - 400)).toBeLessThanOrEqual(1);
    expect(Math.abs(frames(120, null).n - 1200)).toBeLessThanOrEqual(1);
  });
  it("costs the picture nothing, isn't kept as what Auto found, and can be lifted", () => {
    const { r } = frames(120, 60);
    r.go(60);
    expect(r.seen).toEqual([]);
    expect(r.settled.at(-1)).toEqual([0, 0, 1]);
    r.g.limit = null;
    expect(r.go(10)).toBeCloseTo(120, 0);
  });
  it("on a screen that turns out quicker or slower stays the same rate", () => {
    const r = run({ hz: 120, gpu: 2, script: 2, looks: phone(3) });
    r.g.limit = 60;
    r.g.target = 60;
    expect(r.g.every).toBe(1);
    r.g.target = 120;
    expect(r.g.every).toBe(2);
    expect(r.g.period).toBeCloseTo(1 / 60, 3);
  });
});

describe("the Graphics setting", () => {
  const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
  const q = qualityFor(false, 2), area = 1_300_000, no = () => false;

  it("is Auto until chosen, goes round, and is kept", () => {
    const s = store(), g = new GraphicsSetting(s, "");
    expect(g.choice).toBe("auto");
    const seen: string[] = [];
    g.onChange = c => seen.push(c);
    for (let i = 0; i < 4; i++) g.toggle();
    expect(seen).toEqual(["high", "medium", "low", "auto"]);
    g.set({ quality: "medium" });
    expect(new GraphicsSetting(s, "").choice).toBe("medium");
  });

  it("the address sets it for the visit only", () => {
    const s = store();
    new GraphicsSetting(s, "").set({ quality: "low" });
    const g = new GraphicsSetting(s, "?graphics=high");
    expect(g.choice).toBe("high");
    g.start(q, area, no);
    g.settled(3, 0, 1);
    expect(new GraphicsSetting(s, "").choice).toBe("low");
    expect(new GraphicsSetting(s, "?graphics=nonsense").choice).toBe("low");
  });

  it("Auto starts where it was left, on the same screen only", () => {
    const s = store(), g = new GraphicsSetting(s, "");
    expect(g.start(q, area, no)).toMatchObject({ at: 0, thin: 0, every: 1 });
    g.settled(4, 1, 2);
    expect(new GraphicsSetting(s, "").start(q, area, no)).toMatchObject({ at: 4, thin: 1, every: 2 });
    expect(new GraphicsSetting(s, "").start(qualityFor(false, 1), area, no)).toMatchObject({ at: 0, thin: 0, every: 1 });
    // (asked for again, it looks again)
    const again = new GraphicsSetting(s, "");
    again.set({ quality: "high" }); again.set({ quality: "auto" });
    expect(again.start(q, area, no).at).toBe(0);
  });

  it("smooths edges on a plain screen, on a fine one only where it's nearly free, asked for, or there was time to spare", () => {
    const start = (dpr: number, tiled = false, s = store(), query = "") => { const g = new GraphicsSetting(s, query); return { g, s, ...g.start(qualityFor(false, dpr), area, () => tiled) }; };
    expect(start(1).smooth).toBe(true);
    expect(start(2).smooth).toBe(false);
    expect(start(2, true).smooth).toBe(true);
    expect(start(2, false, store(), "?graphics=high").smooth).toBe(true);
    expect(start(1, false, store(), "?graphics=low").smooth).toBe(false);
    expect(new GraphicsSetting(store(), "").start(qualityFor(true, 3), area, () => true).smooth).toBe(false);
    // held its best without: with, the next time; and if that was too much, never again
    const a = start(2);
    a.g.settled(0, 0, 1);
    const b = start(2, false, a.s);
    expect(b.smooth).toBe(true);
    b.g.settled(1, 0, 1);
    const c = start(2, false, a.s);
    expect(c.smooth).toBe(false);
    c.g.settled(0, 0, 1);
    expect(start(2, false, a.s).smooth).toBe(false);
    // a plain screen on a machine down among the last steps
    const d = start(1);
    d.g.settled(d.looks.length - 1, 0, 1);
    expect(start(1, false, d.s).smooth).toBe(false);
  });

  it("a phone's first visit starts a step below every pixel; a computer's doesn't", () => {
    const p = qualityFor(true, 3), first = new GraphicsSetting(store(), "").start(p, 390 * 844, no);
    expect(first.at).toBe(1);
    expect(first.looks[1]!.ratio).toBeCloseTo(2.45, 1);
    expect(new GraphicsSetting(store(), "").start(q, area, no).at).toBe(0);
    // (and climbs, with time to spare)
    const r = run({ hz: 60, gpu: 6, script: 3, looks: first.looks, start: { at: 1 } });
    r.go(40);
    expect(r.g.at).toBe(0);
  });

  it("reads what the first version kept", () => {
    const kept = { getItem: (k: string) => (k.endsWith(".v1") ? '{"choice":"medium","found":{"at":3,"of":9,"top":2,"thin":0,"every":1}}' : null), setItem: () => {} };
    const g = new GraphicsSetting(kept, "");
    expect(g.get()).toEqual({ quality: "medium", scale: null, aa: "off", upscale: "off", sharpness: 0.85, limit: null });
    expect(g.found?.at).toBe(3);
  });

  it("keeps every one of its values, and nonsense out", () => {
    const s = store(), g = new GraphicsSetting(s, ""), v = { quality: "high", scale: 0.67, aa: "smaa", upscale: "fsr1", sharpness: 0.4, limit: 60 } as const;
    g.set(v);
    expect(new GraphicsSetting(s, "").get()).toEqual(v);
    g.set({ scale: 3, aa: "x" as "off", limit: Number.NaN, sharpness: -1 });
    expect(g.get()).toEqual({ ...v, scale: 1, sharpness: 0 });
    g.set({ scale: null, limit: null });
    expect(new GraphicsSetting(s, "").get()).toMatchObject({ scale: null, limit: null });
    g.reset();
    expect(new GraphicsSetting(s, "").get()).toEqual(new GraphicsSetting(store(), "").get());
  });

  it("the address sets any of them for the visit, till they're changed", () => {
    const s = store(), g = new GraphicsSetting(s, "?aa=fxaa&upscale=sharp&scale=0.67&sharp=0.3&fps=30");
    expect(g.get()).toEqual({ quality: "auto", aa: "fxaa", upscale: "sharp", scale: 0.67, sharpness: 0.3, limit: 30 });
    g.set({ upscale: "fsr1" });
    expect(g.get()).toMatchObject({ aa: "fxaa", upscale: "fsr1" });
    expect(new GraphicsSetting(s, "").get()).toMatchObject({ aa: "off", upscale: "fsr1", scale: null, limit: null });
    expect(g.picture.viaTarget).toBe(false);
    expect(new GraphicsSetting(s, "?route=target").picture.viaTarget).toBe(true);
  });

  it("a scale of the player's own is kept on every step, whatever the frames", () => {
    const g = new GraphicsSetting(store(), "?scale=0.5"), began = g.start(q, area, no);
    expect(began.looks.map(l => l.ratio)).toEqual([1, 1, 1, 1]);
    expect(g.start(qualityFor(true, 3), 390 * 844, no).at).toBe(0);
    const r = run({ hz: 60, gpu: 40, script: 3, looks: began.looks });
    r.go(60);
    expect(r.g.at).toBe(3);
    expect(r.g.look.ratio).toBe(1);
  });

  it("multisampled edges only where the scene's drawn on the canvas itself, and only from the next start", () => {
    const at = (query: string, dpr = 1) => { const g = new GraphicsSetting(store(), query); return { g, smooth: g.start(qualityFor(false, dpr), area, no).smooth }; };
    expect(at("").smooth).toBe(true);
    expect(at("").g.get().aa).toBe("msaa");
    expect(at("?aa=msaa", 2).smooth).toBe(true);
    for (const o of ["?aa=off", "?aa=smaa", "?aa=msaa&upscale=sharp", "?upscale=fsr1"]) expect(at(o).smooth, o).toBe(false);
    // (enlarged, FXAA stands in for it)
    expect(at("?upscale=fsr1").g.picture.aa).toBe("fxaa");
    expect(at("?upscale=fsr1", 2).g.picture.aa).toBe("off");
    const { g } = at("");
    expect(g.status().restart).toBe(false);
    for (const aa of ["off", "fxaa", "smaa"] as const) { g.set({ aa }); expect(g.status().restart, aa).toBe(true); }
    g.set({ aa: "msaa" });
    expect(g.status().restart).toBe(false);
    const h = at("", 2).g;
    for (const aa of ["off", "fxaa", "smaa"] as const) { h.set({ aa }); expect(h.status().restart, aa).toBe(false); }
    h.set({ aa: "msaa" });
    expect(h.status().restart).toBe(true);
  });

  it("tells what draws the game and what paces it, at once", () => {
    const g = new GraphicsSetting(store(), "?fps=60"), b = g.start(q, area, no), looks: Look[] = [], s = new Governor(b.looks, l => looks.push(l), { target: 120 });
    const pictures: string[] = [], pipeline = { sizes: { canvasRatio: 2, render: [10, 5], display: [20, 10] }, passes: ["easu", "rcas"] };
    g.run(s, pipeline as unknown as Parameters<typeof g.run>[1]);
    g.onPicture = () => pictures.push(`${g.picture.aa} ${g.picture.upscale}`);
    expect(s.every).toBe(2);
    expect(g.status()).toMatchObject({ hz: 120, limits: [30, 40, 60, 120], render: [10, 5], display: [20, 10], passes: 2, restart: false, phone: false });
    g.set({ aa: "smaa" });
    g.set({ limit: 30 });
    expect(pictures).toEqual(["smaa off"]);
    expect(s.every).toBe(4);
    g.set({ scale: 0.5 });
    expect(looks.at(-1)!.ratio).toBe(1);
    g.set({ quality: "low" });
    s.hold(g.place);
    expect(looks.at(-1)).toEqual({ ratio: 1, fine: 2, full: 1 });
    g.set({ scale: null });
    expect(looks.at(-1)!.ratio).toBe(ladder(q, area)[g.place!]!.ratio);
  });

  it("nothing kept, or nonsense, is Auto from the top", () => {
    for (const kept of ["", "{", "7", '{"choice":"x","found":{"at":"y"}}', '{"found":{"at":-1,"of":2,"top":1,"thin":0,"every":1}}']) {
      const g = new GraphicsSetting({ getItem: () => kept, setItem: () => { throw new Error("full"); } }, "");
      expect(g.start(q, area, no).at).toBe(0);
      expect(() => g.settled(2, 0, 1)).not.toThrow();
    }
  });
});
