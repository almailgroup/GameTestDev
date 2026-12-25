import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setTongue } from "../src/engine/phone/kit/words";
import { fresh, Live } from "./helpers/services";

beforeEach(() => fresh());
afterEach(() => { setTongue("en"); vi.unstubAllGlobals(); });

describe("what's on, by a controller alone", () => {
  it("a film's ticket bought, the way there, given back", async () => {
    const h = new Live(); await h.pass(1); await h.open("events");
    const film = h.s.events.on().find(e => e.kind === "film")!, had = h.ui.bank.state.balances.current;
    await h.reach(`event-${film.id}`); expect(h.says(film.name.en)).toBe(true);
    await h.pad({ press: true }); // (the button's lit)
    expect(h.s.events.tickets().map(t => t.id)).toEqual([film.id]); expect(h.ui.bank.state.balances.current).toBe(had - film.price); expect(h.says("Your ticket")).toBe(true);
    await h.reach("action"); expect(h.world.marking?.name).toBe(film.name.en); expect(h.says("Marked on your map")).toBe(true); await h.pad({ press: true }, 0.8);
    await h.reach("return"); await h.pad({ press: true }, 0.8); expect(h.s.events.tickets()).toEqual([]); expect(h.ui.bank.state.balances.current).toBe(had);
    await h.back(); await h.back(); expect(h.ui.front).toBe(null);
  });
  it("other days with the shoulder buttons; there and on, it's gone into", async () => {
    const h = new Live(); await h.pass(1); await h.open("events");
    await h.tab(1); const t = h.s.events.on(h.s.clock.day + 1)[0]!; expect(h.says(t.name.en)).toBe(true); await h.tab(1); await h.tab(1); await h.tab(-1); await h.tab(-1); await h.tab(-1);
    const f = h.s.events.on().find(e => e.kind === "film")!; expect(h.s.events.buy(f.id)).toBeNull();
    Object.assign(h.world.me, { x: f.place.x, z: f.place.z }); h.world.sky = (f.from % 1440) / 60 + 0.1; await h.pass(3);
    h.ui.page!.focus = null; h.ui.page!.refresh(); await h.run(0.2);
    expect(h.says("Go in")).toBe(true); await h.reach("in"); expect(h.s.events.here).toBeNull(); expect(h.world.sky).toBeGreaterThan((f.to % 1440) / 60 - 0.2);
  });
  it("in Arabic, by touch; and too dear says so", async () => {
    const h = new Live(); h.ui.settings.set("tongue", "ar"); h.ui.bank.state.balances.current = 0; await h.pass(1); await h.open("events");
    const film = h.s.events.on().find(e => e.kind === "film")!; await h.press(`event-${film.id}`);
    for (const s of h.said()) expect(s).not.toMatch(/[A-Za-z]{3}/);
    await h.press("action"); expect(h.says("الرصيد ما يكفي")).toBe(true); expect(h.s.events.tickets()).toEqual([]);
  });
});

describe("jobs, the camp and swaps", () => {
  it("a job's taken in three presses, shown on the map, done, and paid", async () => {
    const h = new Live(); await h.open("jobs");
    const r = h.s.jobs.board().find(j => j.kind === "parcel" || j.kind === "order" || j.kind === "cat")!, had = h.ui.bank.state.balances.current;
    await h.reach(`job-${r.id}`); expect(h.says(r.line.en)).toBe(true);
    await h.pad({ press: true }, 0.8);
    expect(h.s.jobs.current!.row.id).toBe(r.id); expect(h.said()[0]).toBe("Dabberha"); expect(h.world.marking).not.toBeNull();
    h.world.marking = null; await h.reach("action"); expect(h.world.marking).not.toBeNull(); await h.pad({ press: true }, 0.8);
    for (let k = 0; k < 2; k++) { const n = h.s.jobs.current!.next; Object.assign(h.world.me, n); await h.pass(2); h.world.prompts.get("job")!.act(); }
    await h.pass(1); expect(h.s.jobs.count).toBe(1); expect(h.ui.bank.state.balances.current).toBe(had + r.fils);
    expect(h.s.jobs.current).toBeNull();
  });
  it("dropped, with a question first", async () => {
    const h = new Live(); h.s.jobs.take(h.s.jobs.board()[0]!.id); await h.open("jobs"); await h.reach("Drop this job"); await h.pad({ press: true }, 0.8); expect(h.s.jobs.current).toBeNull();
  });
  it("gear bought, the camp set up, the fire lit, tea made, packed away", async () => {
    const h = new Live(); await h.open("jobs"); await h.tab(1);
    await h.reach("Fire pit"); await h.pad({ press: true }); expect(h.s.stuff.has("fire")).toBe(1); expect(h.says("Yours")).toBe(true); await h.back();
    await h.reach("action"); expect(h.says("Out in the desert")).toBe(true); await h.pad({ press: true }, 0.8);
    h.world.streets = false; await h.reach("action"); expect(h.s.camp.at).not.toBeNull(); await h.pass(1.5); expect(h.world.shown.has("camp:fire:0:fire")).toBe(true);
    await h.reach("light"); expect(h.says("No firewood")).toBe(true); await h.back();
    h.s.stuff.add("firewood"); h.s.stuff.add("tea"); h.s.stuff.add("water"); await h.run(0.2);
    await h.reach("light"); expect(h.s.camp.burning).toBe(true); await h.reach("tea"); expect(h.says("Tea's ready")).toBe(true); await h.pad({ press: true }, 0.8);
    h.world.me.x += 3000; h.ui.page!.refresh(); await h.run(0.2); await h.reach("action"); expect(h.world.marking?.name).toBe("Your camp"); await h.pad({ press: true }, 0.8); h.world.me.x -= 3000; h.ui.page!.refresh(); await h.run(0.2);
    await h.reach("pack"); await h.pad({ press: true }, 0.8); expect(h.s.camp.at).toBeNull();
  });
  it("a swap with what you have; in Arabic, by touch", async () => {
    const h = new Live(); h.ui.settings.set("tongue", "ar"); const o = h.s.camp.swaps()[0]!; h.s.stuff.add(o.want); const had = h.ui.bank.state.balances.current;
    await h.open("jobs"); await h.press("Swap"); for (const s of h.said()) expect(s).not.toMatch(/[A-Za-z]{3}/);
    await h.press("swap-0"); await h.pad({ press: true }, 0.8); expect(h.s.stuff.has(o.want)).toBe(0); expect(h.ui.bank.state.balances.current).toBe(had + o.fils);
  });
});

describe("music", () => {
  it("plays each song through, however long a day is and whatever hour's chosen", async () => {
    const h = new Live(), m = h.s.music; m.play("sea"); await h.pass(1);
    const a = m.playing(); h.s.clock.now += 300; await h.pass(5); const b = m.playing();
    if (a.track === b.track) expect(b.at - a.at).toBeCloseTo(5, 0); else expect(b.at).toBeLessThan(6);
  });
  it("A plays the station last heard, and stops it; it plays on with the phone away; the volume's the phone's own", async () => {
    const h = new Live(); await h.open("music");
    await h.pad({ press: true }); expect(h.world.radio?.file).toBe(h.s.music.playing().track.file); expect(h.says(h.s.music.playing().track.title.en)).toBe(true);
    await h.back(); expect(h.ui.front).toBe(null); h.ui.sleep(); h.out = false; await h.pass(5); expect(h.world.radio).not.toBeNull();
    h.world.me.driving = true; await h.pass(1); expect(h.world.radio!.through).toBe("car");
    h.out = true; await h.open("music"); await h.reach("Darb Al-Barr"); expect(h.s.music.station.id).toBe("desert");
    await h.reach("volume", false); const was = h.ui.settings.volume; await h.pad({ dx: -1 }); expect(h.ui.settings.volume).toBeCloseTo(was - 0.1, 5);
    await h.reach("Darb Al-Barr"); expect(h.world.radio).toBeNull();
  });
  it("says it when the sound's off; in Arabic, by touch", async () => {
    const h = new Live(); h.ui.settings.set("tongue", "ar"); h.ui.settings.sound = false; await h.open("music");
    expect(h.says("الصوت مغلق")).toBe(true); await h.press("sound"); expect(h.ui.settings.sound).toBe(true);
    await h.press("Layl Al-Deera"); expect(h.s.music.station.id).toBe("night"); for (const s of h.said()) expect(s).not.toMatch(/[A-Za-z]{3}/);
  });
});
