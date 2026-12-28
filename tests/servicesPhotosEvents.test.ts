import { describe, expect, it } from "vitest";
import { Camera, LOOK_NAMES } from "../src/game/services/camera";
import { Events, FILMS } from "../src/game/services/events";
import { Gatherings } from "../src/game/services/gatherings";
import { Photos } from "../src/game/services/photos";
import { Settings } from "../src/game/services/settings";
import { LOOKS } from "../src/playground/photo/filters";
import { bench } from "./services/fake";

const make = (from?: Record<string, string>) => {
  const b = bench(from, { real: true }), g = new Gatherings(b.shared), camera = new Camera(b.shared), photos = new Photos(b.shared, camera, g), events = new Events(b.shared, g);
  b.fake.runs = false;
  return { ...b, g, camera, photos, events, go: (secs: number, each?: number) => b.run(secs, dt => { g.tick(); photos.tick(dt); events.tick(); }, each) };
};
const by = (b: ReturnType<typeof make>, id: string, off = 200) => { const p = b.places.get(id)!; Object.assign(b.fake.me, { x: p.x, z: p.z - off, yaw: 0 }); };

describe("the camera and the settings", () => {
  it("know the photo mode's looks, and the landmark in front", () => {
    expect(LOOK_NAMES.map(l => l.en)).toEqual(LOOKS.map(l => l.name));
    const b = make(); by(b, "towers", 800);
    expect(b.camera.inView()!.id).toBe("towers");
    b.fake.me.yaw = Math.PI; expect(b.camera.inView()?.id).not.toBe("towers");
    b.camera.nextLook(-1); b.camera.nextShape();
    const s = new Settings(b.shared); s.set("lang", "ar"); s.louder(1); s.nextWallpaper(-1);
    const c = make(b.saved()), t = new Settings(c.shared);
    expect([c.camera.lookName.en, c.camera.shape, t.state.lang, t.state.volume, t.state.wallpaper]).toEqual(["Noir", 1, "ar", 0.8, 5]);
    for (let i = 0; i < 20; i++) t.louder(-1); expect(t.state.volume).toBe(0);
  });
});

describe("pictures", () => {
  it("do well at the Towers at sunset, worse in the same place again, and people say why", () => {
    const b = make(); expect(b.photos.post()).not.toBeNull();
    const goal = (id: string, hour: number, sky = "clear") => { const c = make(); by(c, id, 100); c.clock.now = hour * 60; c.fake.sky2 = sky; c.photos.took(); c.photos.post(); c.clock.skip(3000); return c.photos.feed(60).find(p => p.mine)!; };
    const sunset = goal("towers", 17.9), noon = goal("towers", 12);
    expect(sunset.likes).toBeGreaterThan(noon.likes);
    expect(sunset.comments.length).toBeGreaterThan(1);
    expect(sunset.comments.some(c => /light/.test(c.text.en))).toBe(true);
    expect(goal("towers", 12, "toz").comments[0]!.text.en).toMatch(/dust/);
    by(b, "towers"); b.photos.took(); b.photos.post(); b.photos.took(); b.photos.post(); b.clock.skip(3000);
    const [two, one] = b.photos.feed(60).filter(p => p.mine);
    expect(two!.likes).toBeLessThan(one!.likes);
  });
  it("likes come in over hours; a few small pictures are kept, not big ones", () => {
    const b = make(); by(b, "souq");
    for (let i = 0; i < 9; i++) { b.photos.took(`data:image/jpeg;base64,${"a".repeat(1000)}`); b.photos.post(); }
    b.photos.took("data:image/jpeg;base64," + "a".repeat(40_000)); b.photos.post();
    const mine = b.photos.feed(60).filter(p => p.mine);
    expect(mine.filter(p => p.thumb).length).toBe(5);
    expect(mine[0]!.likes).toBe(0); b.clock.skip(60); const some = b.photos.feed(60).find(p => p.id === mine[0]!.id)!.likes; b.clock.skip(600);
    expect(b.photos.feed(60).find(p => p.id === mine[0]!.id)!.likes).toBeGreaterThan(some);
    expect(JSON.stringify(b.saved()).length).toBeLessThan(40_000);
    b.go(20); b.go(20);
    expect(b.notices.state.list.filter(n => n.app === "photos").length).toBeLessThanOrEqual(20);
    expect(make(b.saved()).photos.feed(60).filter(p => p.mine).length).toBe(10);
  });
  it("the feed's the same each time it's opened, with somewhere to go", () => {
    const b = make(); b.clock.now = 1440 + 20 * 60;
    expect(b.photos.feed()).toEqual(b.photos.feed());
    expect(b.photos.feed().length).toBeGreaterThan(5);
    expect(b.photos.trending().length).toBe(3);
    const [p] = b.photos.feed(); b.photos.like(p!.id); expect(b.photos.feed()[0]!.likes).toBe(p!.likes + 1); b.photos.like(p!.id); expect(b.photos.feed()[0]!.likes).toBe(p!.likes);
  });
});

describe("what's on", () => {
  it("a programme for every day, the same each time, at places on the map, with every film's turn", () => {
    const b = make(), films = new Set<string>();
    for (let d = 0; d < 30; d++) {
      const l = b.events.on(d);
      expect(l).toEqual(b.events.on(d));
      expect(l.length).toBeGreaterThanOrEqual(3); expect(l.length).toBeLessThanOrEqual(8);
      for (const e of l) { expect(e.name.ar).toMatch(/[ء-ي]/); if (e.kind === "film") films.add(e.name.en); }
      expect(new Set(l.filter(e => e.kind === "film").map(e => e.name.en)).size).toBe(3);
    }
    expect(films.size).toBe(FILMS.length);
  });
  it("a ticket: paid once, given back before it starts, not after; there's a crowd, and the evening goes by", () => {
    const b = make(), had = b.balance(), e = b.events.on().find(e => e.kind === "film")!;
    expect(b.events.buy(e.id)).toBeNull(); expect(b.events.buy(e.id)).not.toBeNull();
    expect(had - b.balance()).toBe(e.price);
    expect(b.events.giveBack(e.id)).toBeNull(); expect(b.events.giveBack(e.id)).not.toBeNull();
    expect(b.balance()).toBe(had);
    b.events.buy(e.id); b.go(1);
    const c = make(b.saved()); c.clock.now = e.from - 30; c.go(1);
    expect(c.notices.state.list.some(n => /Starts in an hour/.test(n.title.en))).toBe(true);
    Object.assign(c.fake.me, { x: e.place.x, z: e.place.z }); c.clock.now = e.from + 5; c.go(1);
    expect(c.fake.gathered.get(`event:${e.id}`)).toBe(8);
    expect(c.events.giveBack(e.id)).not.toBeNull();
    c.fake.prompts.get("event")!.act();
    expect(c.clock.now).toBeGreaterThanOrEqual(e.to);
    expect(c.events.attend()).not.toBeNull();
    c.go(1);
    expect(c.fake.gathered.has(`event:${e.id}`)).toBe(false); expect(c.fake.prompts.size).toBe(0);
    expect(had - c.balance()).toBe(e.price);
    expect(c.events.buy(e.id)!.en).toMatch(/over/);
  });
});
