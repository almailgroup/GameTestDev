import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Settings } from "../src/engine/phone/os/settings";
import { skyName } from "../src/engine/phone/os/sky";
import { setTongue } from "../src/engine/phone/kit/words";
import { Radio } from "../src/game/services/live/radio";
import { SAVE_KEY } from "../src/game/services/save";
import { SKY_NAMES } from "../src/game/services/weather";
import { fresh, Live } from "./helpers/services";

let shots = 0;
beforeEach(() => { shots = 0; fresh(); });
afterEach(() => { setTongue("en"); vi.unstubAllGlobals(); });
/** a camera that gives a picture, whose small copy as text is its own */
function lens(h: Live): void {
  const make = document.createElement.bind(document);
  (document as { createElement: unknown }).createElement = (k: string) => { const c = make(k as "canvas"); (c as { toDataURL: unknown }).toDataURL = () => `data:image/jpeg;base64,${shots}`; return c; };
  h.ui.onShutter = async () => { shots++; return { width: 600, height: 800, getContext: () => null, toBlob: (f: (b: null) => void) => f(null) } as never; };
}
const shoot = async (h: Live) => { await h.pad({ press: true }, 0.6); await new Promise(r => setTimeout(r, 90)); await h.run(0.1); };

describe("a picture, by a controller alone", () => {
  it("taken of the Towers with the camera, it's the one to post; posted, it's liked and talked about, and deleted", async () => {
    const h = new Live({ hour: 17.8 }); lens(h);
    const t = h.s.places.get("towers")!; Object.assign(h.world.me, { x: t.x, z: t.z - 300, yaw: 0 }); await h.pass(0.5);
    await h.open("camera"); expect(h.says("Kuwait Towers")).toBe(true);
    await shoot(h); expect(h.ui.photos.length).toBe(1); expect((h.ui.photos[0]!.place as { en: string }).en).toBe("Kuwait Towers");
    await h.back(); await h.icon("photos");
    expect(h.says("Your last picture")).toBe(true); expect(h.s.photos.ready!.thumb).toBe("data:image/jpeg;base64,1");
    await h.pad({ press: true });
    const mine = h.s.photos.feed().find(p => p.mine)!; expect(mine.scene.place).toBe("towers");
    // (one picture, not two: the camera's own is what's shown)
    expect(h.ui.photos.find(p => p.thumb === mine.thumb)).toBe(h.ui.photos[0]);
    h.s.clock.skip(600); h.ui.page!.refresh(); await h.run(0.3);
    await h.reach(`post-${mine.id}`); expect(h.said()[0]).toBe("You"); expect(h.s.photos.feed().find(p => p.mine)!.likes).toBeGreaterThan(50);
    // (one press too many keeps it)
    await h.reach("delete"); await h.pad({ press: true }, 0.8); expect(h.s.photos.feed().some(p => p.mine)).toBe(true);
    await h.reach("delete"); await h.reach("sure"); await h.pad({}, 0.5); expect(h.s.photos.feed().some(p => p.mine)).toBe(false);
    await h.back(); expect(h.ui.front).toBe(null);
  });
  it("somebody else's: liked, and the way there; a story leads there too", async () => {
    const h = new Live({ hour: 19 }); await h.open("photos");
    const p = h.s.photos.feed()[0]!; await h.reach(`post-${p.id}`); await h.pad({ press: true }); expect(h.s.photos.feed()[0]!.liked).toBe(true);
    await h.reach("action"); expect(h.world.marking?.name).toBe(p.place.en); await h.reach("Open the map", false); await h.pad({ press: false }); await h.back(); await h.back();
    h.world.marking = null; await h.reach("story-0"); await h.pad({ press: true }, 0.8); expect(h.world.marking).not.toBeNull();
  });
  it("with none taken, the camera's a press away; in Arabic, by touch", async () => {
    const h = new Live({ hour: 13 }); h.ui.settings.set("tongue", "ar"); await h.open("photos");
    const p = h.s.photos.feed()[0]!; await h.press(`post-${p.id}`); for (const s of h.said()) expect(s).not.toMatch(/[A-Za-z]{3}/);
    await h.press("like"); expect(h.s.photos.feed()[0]!.liked).toBe(true); await h.back();
    await h.press("take"); expect(h.ui.front).toBe("camera");
  });
});

describe("the weather", () => {
  it("says the sky there is, as the home screen does, and follows it", async () => {
    const h = new Live(); await h.open("weather");
    expect(h.says("Sunny")).toBe(true); expect(h.says(`${h.ui.weather().c}°`)).toBe(true); expect(h.s.weather.now.temp).toBe(h.ui.weather().c);
    h.world.sky2 = "toz"; await h.run(1.3); expect(h.says("Dust storm")).toBe(true); expect((h.ui.weather().words as { en: string }).en).toBe("Dust storm");
    // (each sky there is has the one name, on the phone and in the forecast)
    for (const [k, n] of Object.entries(SKY_NAMES)) if (k !== "clear") expect(skyName(k, 12)).toEqual(n);
    await h.back(); expect(h.ui.front).toBe(null);
  });
  it("changing weather: the sky takes the forecast's, and it's warned of", async () => {
    const h = new Live(); h.ui.settings.set("tongue", "ar"); await h.open("weather"); await h.press("auto"); expect(h.s.weather.auto).toBe(true);
    let warned = false;
    for (let i = 0; i < 40 * 8 && !warned; i++) { h.s.clock.skip(180); h.world.sky = h.s.clock.hour; h.s.weather.tick(3); warned = h.s.weather.warning !== null; }
    expect(warned).toBe(true); await h.run(1.3); expect(h.says(h.s.weather.warning!.title.ar)).toBe(true);
    for (const s of h.said()) expect(s).not.toMatch(/[A-Za-z]{3}/);
    await h.press("auto"); expect(h.s.weather.auto).toBe(false);
  });
});

describe("one truth for each setting", () => {
  it("the phone's own: the services speak its language, and keep quiet when it's told to", async () => {
    const h = new Live(), said = (n: number) => h.world.sounds.length > n;
    await h.open("settings");
    await h.reach("العربية"); expect(h.s.settings.pick({ en: "a", ar: "ب" })).toBe("ب"); await h.reach("English");
    let n = h.world.sounds.length; h.s.notices.post({ app: "jobs", title: { en: "x", ar: "x" }, text: { en: "y", ar: "y" } }); expect(said(n)).toBe(true);
    await h.run(5); await h.reach("Show them"); await h.reach("Their sound");
    n = h.world.sounds.length; h.s.notices.post({ app: "jobs", title: { en: "x", ar: "x" }, text: { en: "y", ar: "y" } }); expect(said(n)).toBe(false);
    expect(h.ui.count_("jobs")).toBe(2); expect(h.s.settings.state.banners).toBe(false);
    const again = new Settings(); expect([again.get("banners"), again.get("sounds"), again.get("tongue")]).toEqual([false, false, "en"]);
  });
  it("an old save still loads, its own settings let go; what wasn't seen is still marked", () => {
    fresh({ [SAVE_KEY]: JSON.stringify({ v: 1, parts: { settings: { wallpaper: 4, dark: false, sounds: false, volume: 0.2, lang: "ar", banners: false }, stuff: { n: { tent: 1 } }, notices: { list: [{ id: 3, app: "fines", at: 1, title: { en: "a", ar: "a" }, text: { en: "b", ar: "b" }, read: false, loud: true }] } } }) });
    const h = new Live(); expect(h.s.settings.state.lang).toBe("en"); expect(h.s.settings.state.sounds).toBe(true); expect(h.s.stuff.has("tent")).toBe(1); expect(h.ui.count_("fines")).toBe(1);
  });
});

describe("before the game has its services", () => {
  it("every one of these apps says one moment, and fills in by itself", async () => {
    for (const id of ["messages", "calls", "photos", "weather", "fines", "gov", "events", "jobs", "music"]) {
      fresh(); const h = new Live({ services: false }); await h.open(id); expect(h.says("One moment")).toBe(true);
      h.join(); await h.run(0.8); await h.there(); expect(h.says("One moment")).toBe(false); expect(h.ui.front).toBe(id); expect(h.said().length).toBeGreaterThan(1);
    }
  });
});

describe("the radio under the game's pause", () => {
  it("fades, stands still, and goes on", () => {
    vi.useFakeTimers();
    const log: string[] = [], param = (n: string) => ({ setTargetAtTime: (v: number) => void log.push(`${n} ${v.toFixed(3)}`) }), node = (n: string) => class { frequency = param("hz"); gain = param(n); connect(x: unknown) { return x; } };
    vi.stubGlobal("AudioContext", class { state = "running"; currentTime = 0; destination = {}; createMediaElementSource() { return { connect: (x: unknown) => x }; } });
    vi.stubGlobal("BiquadFilterNode", node("f")); vi.stubGlobal("GainNode", node("gain"));
    vi.stubGlobal("Audio", class { paused = true; src = ""; preload = ""; addEventListener() {} play() { this.paused = false; log.push("play"); return Promise.resolve(); } pause() { this.paused = true; log.push("pause"); } });
    vi.stubGlobal("document", { hidden: false });
    const r = new Radio(() => ({ on: true, volume: 1 }), "");
    r.play({ file: "a", at: 0, volume: 1, through: "car" }); expect(log).toContain("gain 0.600");
    log.length = 0; r.pause(true); expect(log).toEqual(["gain 0.000"]); vi.advanceTimersByTime(700); expect(log).toEqual(["gain 0.000", "pause"]);
    log.length = 0; r.pause(false); expect(log).toEqual(["gain 0.600", "play"]);
    vi.useRealTimers();
  });
});
