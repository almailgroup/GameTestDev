import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CarScreen, parseYouTube, place, type Pick, type ScreenState, type TubeEvents } from "../src/playground/ui/CarScreen";
import { El, installDom } from "./helpers/fakeDom";

const ID = "aqz-KE-bpKQ", LIST = "PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI";

describe("a pasted YouTube link", () => {
  it("is read however it's written", () => {
    const v = (video: string | null, list: string | null = null, start = 0): Pick => ({ video, list, start });
    expect(parseYouTube(`https://www.youtube.com/watch?v=${ID}`)).toEqual(v(ID));
    expect(parseYouTube(`  youtu.be/${ID}?si=abcdef&t=75 `)).toEqual(v(ID, null, 75));
    expect(parseYouTube(`https://m.youtube.com/watch?v=${ID}&t=1h2m3s`)).toEqual(v(ID, null, 3723));
    expect(parseYouTube(`https://music.youtube.com/watch?v=${ID}&list=${LIST}`)).toEqual(v(ID, LIST));
    expect(parseYouTube(`https://www.youtube.com/playlist?list=${LIST}`)).toEqual(v(null, LIST));
    for (const k of ["shorts", "live", "embed"]) expect(parseYouTube(`https://youtube.com/${k}/${ID}`)).toEqual(v(ID));
    expect(parseYouTube(ID)).toEqual(v(ID));
  });
  it("and nothing else is", () => {
    for (const t of ["", "hello", "https://example.com/watch?v=" + ID, "https://youtube.com.example.com/watch?v=" + ID, "https://youtube.com/", "https://youtu.be/short", "javascript:alert(1)", `https://youtube.com/watch?v="><img>`]) expect(parseYouTube(t), t).toBeNull();
  });
});

describe("where the player goes", () => {
  const sizes = [[1920, 1080, false], [1280, 720, false], [2560, 1440, false], [852, 393, true], [393, 852, true], [667, 375, true]] as const;
  it("is never under 200 px either way, and all of it on the picture", () => {
    for (const [w, h, phone] of sizes) for (const dash of [null, { x: w * 0.62, y: h * 0.7, perMetre: w * 0.5 }, { x: -400, y: h / 2, perMetre: 500 }, { x: w * 0.6, y: h * 3, perMetre: 5000 }]) {
      const b = place(w, h, dash, phone), at = `${w}x${h} ${JSON.stringify(dash)} ${JSON.stringify(b)}`;
      expect(b.w, at).toBeGreaterThanOrEqual(200); expect(b.h, at).toBeGreaterThanOrEqual(200);
      expect(b.x, at).toBeGreaterThanOrEqual(0); expect(b.y, at).toBeGreaterThanOrEqual(0);
      expect(b.x + b.w, at).toBeLessThanOrEqual(w); expect(b.y + b.h, at).toBeLessThanOrEqual(h);
    }
  });
  it("is over the dash from the seat, clear of the dial from behind", () => {
    const d = { x: 1200, y: 700, perMetre: 900 }, b = place(1920, 1080, d, false);
    expect(Math.abs(b.x + b.w / 2 - d.x)).toBeLessThan(2); expect(d.y).toBeGreaterThan(b.y); expect(d.y).toBeLessThan(b.y + b.h);
    const s = place(1920, 1080, null, false);
    expect(s.y + s.h).toBeLessThan(1080 - 240);
    // (a phone's clear of its pedals, seat or not)
    for (const q of [null, { x: 560, y: 260, perMetre: 420 }]) { const p = place(852, 393, q, true); expect(p.y + p.h).toBeLessThan(393 - 16 - 132 + 20); }
  });
});

describe("the car's screen", () => {
  let back: () => void, on: TubeEvents, calls: string[], screen: CarScreen, made: number;
  const st = (o: Partial<ScreenState> = {}): ScreenState => ({ driving: true, going: true, dash: null, phone: false, on: true, ...o }), settle = () => new Promise(r => setTimeout(r, 0));
  beforeAll(() => {
    back = installDom().restore;
    const kept = new Map<string, string>(), w = window as unknown as Record<string, unknown>;
    w.addEventListener ??= () => {}; w.innerWidth = 1280; w.innerHeight = 720; w.focus ??= () => {};
    (globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } };
    (El.prototype as unknown as Record<string, unknown>).focus ??= () => {}; (El.prototype as unknown as Record<string, unknown>).blur ??= () => {};
  });
  afterAll(() => { back(); delete (globalThis as Record<string, unknown>).localStorage; });
  beforeEach(() => {
    calls = []; made = 0;
    screen = new CarScreen(new El("div") as unknown as HTMLElement, async (_m, first, e) => {
      made++; on = e; calls.push(`first ${first.video}`);
      return { load: p => { calls.push(`load ${p.video}`); }, play: () => { calls.push("play"); }, pause: () => { calls.push("pause"); }, step: () => {}, volume: () => {}, title: () => "A song" };
    });
  });

  it("fetches nothing till something's played; one player, whatever's played after", async () => {
    screen.update(st()); expect(made).toBe(0); expect(screen.el.hidden).toBe(true);
    screen.play({ video: ID, list: null, start: 0 }); await settle(); on.playing();
    screen.play({ video: "abcdefghijk", list: null, start: 0 }); await settle();
    expect(made).toBe(1); expect(calls).toEqual([`first ${ID}`, "load abcdefghijk"]);
    expect(screen.kept[0]!.title).toBe("A song");
  });

  it("pauses with the menu and out of the car, and goes on after", async () => {
    screen.update(st()); screen.play({ video: ID, list: null, start: 0 }); await settle(); on.playing(); screen.update(st()); calls.length = 0;
    screen.update(st({ going: false })); on.paused(); expect(calls).toEqual(["pause"]); expect(screen.el.hidden).toBe(true);
    screen.update(st()); on.playing(); expect(calls).toEqual(["pause", "play"]); expect(screen.el.hidden).toBe(false);
    screen.update(st({ driving: false })); on.paused(); screen.update(st({ driving: false })); expect(calls).toEqual(["pause", "play", "pause"]);
    screen.update(st()); expect(calls.at(-1)).toBe("play");
  });

  it("stays paused if they paused it themselves", async () => {
    screen.update(st()); screen.play({ video: ID, list: null, start: 0 }); await settle(); on.playing(); screen.update(st()); calls.length = 0;
    on.paused(); screen.update(st()); screen.update(st({ going: false })); screen.update(st());
    expect(calls).toEqual([]);
  });

  it("got out of while it's still loading, it doesn't play on", async () => {
    screen.update(st()); screen.play({ video: ID, list: null, start: 0 }); screen.update(st({ driving: false })); await settle(); screen.update(st({ driving: false }));
    expect(calls.at(-1)).toBe("pause");
  });

  it("opens only at the wheel and switched on, and goes away with the car", () => {
    screen.update(st({ driving: false })); screen.toggle(); expect(screen.open).toBe(false);
    screen.update(st({ on: false })); screen.toggle(); expect(screen.open).toBe(false);
    screen.update(st()); screen.toggle(); expect(screen.open).toBe(true);
    screen.update(st({ driving: false })); expect(screen.open).toBe(false);
  });
});
