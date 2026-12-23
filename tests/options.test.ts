import { describe, expect, it } from "vitest";
import { qualityFor } from "../src/engine/core/device";
import { applyRows, choiceOf, OPTION_NAMES, OPTIONS_KEY, Options, ownChoice, PICTURE_ROWS, speedText } from "../src/engine/core/options";

const memory = (start: Record<string, unknown> = {}) => {
  const data = new Map<string, string>(Object.entries(start).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); } };
};
type Mem = ReturnType<typeof memory>;
const open = (store: Mem | null, query = "", working = true) => new Options(store, { query, calm: false, working });
const kept = (s: Mem) => JSON.parse(s.data.get(OPTIONS_KEY)!) as { set: Record<string, unknown>; boot?: number; parts?: unknown };

describe("the player's settings", () => {
  it("are the game's own until changed, and only what's changed is kept", () => {
    const s = memory(), o = open(s);
    expect(o.get("display.fov")).toBe(55);
    expect(o.get("graphics.shadows")).toBeNull();
    expect(s.data.size).toBe(0);
    o.set("sound.volume", 0.3);
    o.set("controls.invert", true);
    expect(kept(s).set).toEqual({ "sound.volume": 0.3, "controls.invert": true });
    const next = open(s);
    expect(next.get("sound.volume")).toBe(0.3);
    expect(next.get("controls.invert")).toBe(true);
    // (put back by hand to the game's own: not kept either)
    next.set("sound.volume", 0.8);
    expect(kept(s).set).toEqual({ "controls.invert": true });
  });

  it("nothing broken, of the wrong kind or out of range is read or set", () => {
    for (const bad of ["{not json", "3", "null", "[]", "\"x\"", { v: 1 }, { v: 1, set: 7, parts: 3, boot: "x" }]) expect(open(memory({ [OPTIONS_KEY]: bad })).get("sound.volume")).toBe(0.8);
    const o = open(memory({ [OPTIONS_KEY]: { v: 1, set: { "sound.volume": 9, "sound.on": "no", "graphics.shadows": "huge", "world.time": null, toString: 1, "display.fov": 60 } } }));
    expect(OPTION_NAMES.filter(n => o.has(n))).toEqual(["display.fov"]);
    o.set("display.fov", 300);
    expect(o.get("display.fov")).toBe(60);
  });

  it("carry on where the page can't keep anything", () => {
    const deaf = { getItem: () => { throw new Error("no"); }, setItem: () => { throw new Error("no"); } };
    const o = new Options(deaf, { query: "", calm: false });
    o.set("gameplay.speed", "mph");
    expect(o.get("gameplay.speed")).toBe("mph");
    expect(new Options(null, { query: "" }).get("gameplay.speed")).toBe("kmh");
  });

  it("tell who asked to know: one setting, a page, or any; and only of changes", () => {
    const o = open(memory()), told: string[] = [];
    o.on("sound.on", () => told.push("on"));
    o.on("sound", () => told.push("page"));
    o.on("", () => told.push("any"));
    o.set("sound.on", true);
    expect(told).toEqual([]);
    o.set("sound.on", false);
    expect(told).toEqual(["on", "page", "any"]);
    o.set("display.fov", 60);
    expect(told).toEqual(["on", "page", "any", "any"]);
  });

  it("one page is put back, or everything", () => {
    const o = open(memory()), told: number[] = [];
    o.set("sound.on", false); o.set("sound.volume", 0.1); o.set("display.fov", 70);
    o.on("sound", () => told.push(1));
    o.reset("sound");
    expect([o.get("sound.on"), o.get("sound.volume"), o.get("display.fov")]).toEqual([true, 0.8, 70]);
    expect(told.length).toBe(2);
    o.reset();
    expect(o.get("display.fov")).toBe(55);
  });

  it("the camera doesn't shake where the device asks for less movement, unless it's asked to", () => {
    const o = new Options(memory(), { query: "", calm: true });
    expect(o.get("access.shake")).toBe(0);
    o.set("access.shake", 1);
    expect(o.get("access.shake")).toBe(1);
  });
});

describe("the settings kept the old way", () => {
  it("move in once, and their keys go", () => {
    const s = memory({ "nation965.sound.v1": { on: false, volume: 0.35 }, "nation965.fog.v1": { on: false }, "nation965.sky.v1": { time: 18.25, day: 0, weather: "toz", clouds: "high" } });
    const o = open(s);
    expect([o.get("sound.on"), o.get("sound.volume"), o.get("graphics.fog"), o.get("world.time"), o.get("world.day"), o.get("world.weather"), o.get("graphics.clouds")]).toEqual([false, 0.35, false, 18.25, 0, "toz", "high"]);
    expect([...s.data.keys()]).toEqual([OPTIONS_KEY]);
    // (one kept by an older copy later on doesn't come back over it)
    s.data.set("nation965.fog.v1", JSON.stringify({ on: true }));
    expect(open(s).get("graphics.fog")).toBe(false);
  });

  it("of the developers' tuning only the width of the view comes over, within a player's range; the tuning stays", () => {
    const s = memory({ "nation965.settings.v7": { gravity: 3, camera: { fov: 98, distance: 9 }, move: { walkPace: 2 } } });
    const o = open(s);
    expect(o.get("display.fov")).toBe(75);
    expect(OPTION_NAMES.filter(n => o.has(n))).toEqual(["display.fov"]);
    expect(s.data.has("nation965.settings.v7")).toBe(true);
  });

  it("what isn't theirs is left out", () => {
    const o = open(memory({ "nation965.sound.v1": "{", "nation965.fog.v1": { on: "no" }, "nation965.sky.v1": { time: 99, weather: "snow", clouds: "" } }));
    expect(OPTION_NAMES.filter(n => o.has(n))).toEqual([]);
  });
});

describe("the address", () => {
  it("sets the hour, the weather, the fog and the sound for the visit, and nothing's kept of it", () => {
    const s = memory(), o = open(s, "?time=18.2&day=0&weather=toz&fog=0&sound=0&clouds=low");
    expect([o.get("world.time"), o.get("world.day"), o.get("world.weather"), o.get("graphics.fog"), o.get("sound.on"), o.get("graphics.clouds")]).toEqual([18.2, 0, "toz", false, false, "low"]);
    o.set("display.fov", 60);
    expect(kept(s).set).toEqual({ "display.fov": 60 });
    // (changed in the menu, it's the player's again)
    o.set("graphics.fog", true);
    expect(o.get("graphics.fog")).toBe(true);
    expect(open(s).get("world.weather")).toBe("clear");
  });
  it("only where it's a developer's to say, and only what makes sense", () => {
    expect(open(memory(), "?fog=0", false).get("graphics.fog")).toBe(true);
    expect(open(memory(), "?fog=0&dev=1", false).get("graphics.fog")).toBe(false);
    expect(open(memory(), "?fog=maybe&weather=snow").has("graphics.fog")).toBe(false);
  });
});

describe("the safety net", () => {
  const heavy = () => { const s = memory(); open(s).set("graphics.shadows", "ultra"); open(s).storeFor("graphics").setItem("k", "high"); open(s).set("sound.volume", 0.2); return s; };
  const start = (s: Mem, q = "") => { const o = open(s, q); o.starting(); return o; };

  it("two starts that never got to playing: the third leaves the saved picture out, and only that", () => {
    const s = heavy();
    expect(start(s).get("graphics.shadows")).toBe("ultra");
    expect(start(s).safe).toBeNull();
    const o = start(s);
    expect(o.safe).toBe("tries");
    expect(o.get("graphics.shadows")).toBeNull();
    expect(o.has("graphics.shadows")).toBe(false);
    expect(o.storeFor("graphics").getItem("k")).toBeNull();
    expect(o.get("sound.volume")).toBe(0.2);
    // (what the picture finds this visit isn't written over what was chosen)
    o.storeFor("graphics").setItem("k", "low");
    o.started();
    const again = start(s);
    expect([again.safe, again.get("graphics.shadows"), again.storeFor("graphics").getItem("k")]).toEqual([null, "ultra", "high"]);
    // (and one more that fails is enough)
    expect(start(s).safe).toBe("tries");
  });

  it("a start that gets there counts from nothing again; one with nothing to leave out isn't bothered", () => {
    const s = heavy();
    start(s); start(s).started();
    expect(kept(s).boot).toBeUndefined();
    start(s);
    expect(start(s).safe).toBeNull();
    const plain = memory();
    start(plain); start(plain);
    expect(start(plain).safe).toBeNull();
  });

  it("?safe=1 does it when asked, in every build; choosing the picture anew then starts from the game's own", () => {
    const s = heavy(), o = new Options(s, { query: "?safe=1", calm: false, working: false });
    o.starting();
    expect(o.safe).toBe("asked");
    expect(o.get("graphics.shadows")).toBeNull();
    o.set("graphics.trees", "near");
    expect(o.safe).toBeNull();
    expect(kept(s).set).toEqual({ "sound.volume": 0.2, "graphics.trees": "near" });
    expect(kept(s).parts).toBeUndefined();
  });
});

describe("a part's own shelf", () => {
  it("reads what it kept under its own key before, and keeps inside the one key", () => {
    const s = memory({ "nation965.graphics.v1": { choice: "low" } }), shelf = open(s).storeFor("graphics");
    expect(JSON.parse(shelf.getItem("nation965.graphics.v1")!)).toEqual({ choice: "low" });
    shelf.setItem("nation965.graphics.v1", "mine");
    expect(open(s).storeFor("graphics").getItem("nation965.graphics.v1")).toBe("mine");
    expect(open(s).storeFor("other").getItem("x")).toBeNull();
  });
});

describe("the picture's single rows", () => {
  it("untouched, leave a device's numbers as they are", () => {
    for (const mobile of [true, false]) {
      const q = qualityFor(mobile, 2), was = { ...q };
      applyRows(q, open(memory()));
      expect(q).toEqual(was);
    }
  });
  it("each changes what it says, and nothing else", () => {
    const o = open(memory()), q = qualityFor(true, 3);
    o.set("graphics.shadows", "ultra"); o.set("graphics.people", "crowded"); o.set("graphics.traffic", "none");
    applyRows(q, o);
    expect([q.shadowSize, q.crowd, q.traffic, q.treesNear]).toEqual([4096, 60, 0, 35]);
    o.reset("graphics");
    applyRows(q, o);
    expect(q).toEqual(qualityFor(true, 3));
  });
  it("read as the device's own until chosen", () => {
    const o = open(memory());
    expect(PICTURE_ROWS.map(r => choiceOf(r, o, false))).toEqual(PICTURE_ROWS.map(r => ownChoice(r, false)));
    o.set("graphics.view", "ultra");
    expect(choiceOf("view", o, true)).toBe("ultra");
  });
});

it("speeds in the player's units", () => {
  expect(speedText(-27.7778, "kmh")).toEqual({ n: 100, unit: "km/h" });
  expect(speedText(27.7778, "mph")).toEqual({ n: 62, unit: "mph" });
});
