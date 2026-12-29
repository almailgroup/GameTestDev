import { describe, expect, it } from "vitest";
import { OPTION_NAMES, Options } from "../src/engine/core/options";
import type { GraphicsEngine, GraphicsValues } from "../src/playground/ui/engine";
import { RECORDINGS } from "../src/engine/audio/CallToPrayer";
import { buildPages, clock, hzText, resetPage, restartWatch, stepRow, type MenuFacts, type PickRow } from "../src/playground/ui/settingsModel";
import { kitHas } from "../src/engine/character/people/look";
import { ringsFor, RINGS } from "../src/world/real/ring";

/** a picture that can be set in every way (what the frame pipeline brings), or only its quality */
const engine = (full: boolean, hz = 120): GraphicsEngine & { v: GraphicsValues } => {
  const first: GraphicsValues = { quality: "auto", scale: null, aa: "smaa", upscale: "off", sharpness: 0.5, limit: null }, v = { ...first };
  return {
    v, get: () => (full ? { ...v } : { quality: v.quality }), set: p => { Object.assign(v, p); }, redraw: () => {}, ...(full ? { reset: () => { Object.assign(v, first); } } : {}),
    status: () => ({ hz, limits: [30, 60, 120], render: [100, 50], display: [100, 50], passes: 1, restart: v.aa === "msaa", phone: true }),
  };
};
const setup = (o: { full?: boolean; facts?: Partial<MenuFacts>; hz?: number } = {}) => {
  const opts = new Options(null, { query: "", calm: false }), e = engine(o.full ?? true, o.hz);
  let hour = 13.5, screen = false;
  const facts: MenuFacts = { phone: false, apple: false, distance: true, pad: () => false, buzz: false, fullScreen: { on: () => screen, set: v => { screen = v; } }, wakeLock: true, hour: { get: () => hour, set: h => { hour = h; opts.set("world.time", h); } }, controls: () => {}, ...o.facts };
  const pages = buildPages(opts, e, facts), rows = () => pages.flatMap(p => p.rows).filter((r): r is PickRow => r.kind !== "note");
  return { opts, e, pages, rows, row: (id: string) => rows().find(r => r.id === id)!, seen: () => rows().filter(r => !r.hidden?.()) };
};
const reads = (r: PickRow) => (r.kind === "action" ? null : r.get());

describe("the settings' rows", () => {
  it("every one does something: a step changes what it reads, and what's kept or drawn", () => {
    const { rows, opts, e } = setup();
    for (const r of rows()) {
      if (r.kind === "action") continue;
      if (r.id === "graphics.sharpness") e.set({ upscale: "fsr1" });
      const was = reads(r), before = JSON.stringify([OPTION_NAMES.map(n => opts.get(n)), e.v]);
      expect(stepRow(r, 1) || stepRow(r, -1), r.id).toBe(true);
      expect(reads(r), r.id).not.toBe(was);
      if (r.id !== "display.fullScreen") expect(JSON.stringify([OPTION_NAMES.map(n => opts.get(n)), e.v]), r.id).not.toBe(before);
    }
  });

  it("every setting that's kept has its row, and its reset", () => {
    const { rows, opts, e } = setup();
    const has = new Set(rows().map(r => r.id));
    for (const n of OPTION_NAMES) expect(has.has(n), n).toBe(true);
    for (const r of rows()) if (r.kind !== "action") stepRow(r, 1) || stepRow(r, -1);
    resetPage(undefined, opts, e);
    expect(OPTION_NAMES.filter(n => opts.has(n))).toEqual([]);
    expect(e.v).toEqual({ quality: "auto", scale: null, aa: "smaa", upscale: "off", sharpness: 0.5, limit: null });
  });

  it("each says what it does", () => {
    for (const r of setup().rows()) expect((typeof r.about === "function" ? r.about() : r.about).length, r.id).toBeGreaterThan(10);
  });

  it("what the picture can't be set to isn't there; nor what this device hasn't", () => {
    const ids = (s: ReturnType<typeof setup>) => s.seen().map(r => r.id);
    const plain = ids(setup({ full: false }));
    for (const id of ["graphics.scale", "graphics.aa", "graphics.upscale", "graphics.sharpness", "graphics.limit"]) { expect(plain).not.toContain(id); expect(setup().row(id)).toBeTruthy(); }
    expect(plain).toContain("graphics.quality");
    expect(ids(setup({ facts: { distance: false } }))).not.toContain("graphics.view");
    const iphone = ids(setup({ facts: { phone: true, fullScreen: null, wakeLock: false } }));
    for (const id of ["controls.mouse", "controls.stick", "controls.vibration", "display.fullScreen", "display.awake"]) expect(iphone).not.toContain(id);
    expect(iphone).toContain("controls.touch");
    // (a controller paired with the phone)
    expect(ids(setup({ facts: { phone: true, pad: () => true } }))).toEqual(expect.arrayContaining(["controls.stick", "controls.deadZone", "controls.vibration", "controls.hints"]));
  });
});

describe("quality", () => {
  it("says Custom once a row under it is changed; stepped from there it's back to what it was, the rows with it", () => {
    const { row, opts, e } = setup(), q = row("graphics.quality");
    if (q.kind !== "choice") throw new Error();
    expect(q.instead!()).toBeNull();
    stepRow(row("graphics.shadows"), 1);
    expect(q.instead!()).toBe("Custom");
    stepRow(q, 1);
    expect(q.instead!()).toBeNull();
    expect(opts.get("graphics.shadows")).toBeNull();
    expect(e.v.quality).toBe("auto");
    e.set({ limit: 60 });
    stepRow(row("graphics.scale"), -1);
    expect(q.instead!()).toBe("Custom");
    q.set("low");
    // (the frame rate's limit isn't the picture's: it stays)
    expect(e.v).toMatchObject({ quality: "low", scale: null, limit: 60 });
  });

  it("a row put on the device's own choice isn't kept", () => {
    const { row, opts } = setup();
    stepRow(row("graphics.shadows"), 1); stepRow(row("graphics.shadows"), -1);
    expect(opts.has("graphics.shadows")).toBe(false);
  });
});

describe("what waits for a restart", () => {
  it("the people, the view distance, more cars than there were, multisampled edges; put back, nothing does", () => {
    const { row, opts, e } = setup(), waits = restartWatch(opts, e, false);
    expect(waits()).toBe(false);
    stepRow(row("graphics.traffic"), -1);
    expect(waits()).toBe(false);
    for (const id of ["graphics.people", "graphics.view", "graphics.traffic"]) {
      const r = row(id);
      if (r.kind !== "choice") throw new Error();
      const was = r.get();
      r.set(r.choices().at(-1)!.value);
      expect(waits(), id).toBe(true);
      r.set(was);
      expect(waits(), id).toBe(false);
    }
    e.set({ aa: "msaa" });
    expect(waits()).toBe(true);
  });
});

it("has the call to prayer's volume only with recordings of it in the game", () => {
  for (const phone of [false, true]) expect(!setup({ facts: { phone } }).row("sound.prayer").hidden?.()).toBe(RECORDINGS.length > 0);
});

describe("stepping", () => {
  it("a slider stops at its ends, and the hour goes round", () => {
    const { row } = setup(), v = row("sound.volume"), t = row("world.time");
    for (let i = 0; i < 40; i++) stepRow(v, 1);
    expect(reads(v)).toBe(1);
    expect(stepRow(v, 1)).toBe(false);
    if (t.kind !== "slider") throw new Error();
    t.set(23.9);
    stepRow(t, 1);
    expect(t.get()).toBeLessThan(1);
    stepRow(t, -1); stepRow(t, -1);
    expect(t.get()).toBeGreaterThan(23);
  });
  it("a switch goes the way it's pushed, or over", () => {
    const { row } = setup(), s = row("controls.invert");
    expect(stepRow(s, -1)).toBe(false);
    expect(stepRow(s, 1)).toBe(true);
    expect(reads(s)).toBe(true);
    stepRow(s, 0);
    expect(reads(s)).toBe(false);
  });
});

it("an iPhone held to 60 is told how to let its screen go faster; one that isn't, isn't", () => {
  expect(hzText(engine(true, 60), { phone: true, apple: true })).toMatch(/60 frames a second.*Feature Flags.*near 60fps/s);
  expect(hzText(engine(true, 120), { phone: true, apple: true })).not.toMatch(/Safari/);
  expect(hzText(engine(true, 60), { phone: false, apple: true })).not.toMatch(/Safari/);
});
it("the clock", () => { expect([clock(5.6), clock(13.5), clock(23.999)]).toEqual(["05:36", "13:30", "00:00"]); });
it("the view distances grow, the device's own among them", () => {
  const far = (["near", "medium", "far", "ultra"] as const).map(v => ringsFor(v).far);
  expect(far).toEqual([...far].sort((a, b) => a - b));
  expect(ringsFor("near")).toBe(RINGS.phone);
  expect(ringsFor("far")).toBe(RINGS.desktop);
});

describe("the wardrobe", () => {
  it("shows a dishdasha's rows with a dishdasha and an outfit's with an outfit; the drape and the watch once the kit has them", () => {
    const { opts, seen, row } = setup(), ids = () => seen().map(r => r.id).filter(id => id.startsWith("you."));
    kitHas(() => false);
    expect(ids()).toEqual(["you.wears", "you.head", "you.colour", "you.shoes", "you.beard", "you.eyewear"]);
    kitHas(n => n === "ghutra_back" || n === "watch_m");
    expect(ids()).toEqual(["you.wears", "you.head", "you.cloth", "you.drape", "you.agal", "you.colour", "you.shoes", "you.beard", "you.eyewear", "you.watch"]);
    opts.set("you.head", "cap");
    for (const id of ["you.cloth", "you.drape", "you.agal"]) expect(ids()).not.toContain(id);
    // (wound as a turban or just laid on, there's no cord to choose; a red check has other cloths than a white)
    opts.set("you.head", "shemagh");
    opts.set("you.drape", "turban");
    expect(ids()).not.toContain("you.agal");
    opts.set("you.cloth", "selfCheck");
    const cloth = row("you.cloth");
    if (cloth.kind !== "choice") throw new Error("you.cloth");
    expect(cloth.get()).toBe("own");
    for (const head of ["shemagh", "ghutra"] as const) { opts.set("you.head", head); for (const c of cloth.choices()) { cloth.set(c.value); expect(cloth.get()).toBe(c.value); } }
    opts.set("you.drape", "classic");
    opts.set("you.wears", "polo");
    expect(ids()).toEqual(["you.wears", "you.set", "you.shoes", "you.beard", "you.eyewear", "you.watch"]);
    // every choice offered is one the option takes, and is kept
    for (const id of ["you.wears", "you.drape", "you.agal", "you.head", "you.colour", "you.set", "you.shoes", "you.beard", "you.eyewear"] as const) {
      const r = row(id);
      if (r.kind !== "choice") throw new Error(id);
      for (const c of r.choices()) { r.set(c.value); expect(opts.get(id), `${id} ${c.value}`).toBe(c.value); }
      expect(r.choices().length).toBeGreaterThan(2);
      // (and a stick or the arrows come by every one of them, there and back)
      r.set(r.choices()[0]!.value);
      const went = [r.get()], all = r.choices().map(c => c.value);
      while (stepRow(r, 1)) went.push(r.get());
      expect(went, id).toEqual(all);
      while (stepRow(r, -1)) went.pop();
      expect(went.length, id).toBe(1);
    }
    kitHas(null);
  });
});
