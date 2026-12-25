import { describe, expect, it } from "vitest";
import { Bank } from "../src/engine/phone/bank";
import { createServices } from "../src/game/services";
import { STATIONS } from "../src/game/services/music";
import { allSites } from "../src/world/real/sites";
import { SAVE_KEY } from "../src/game/services/save";
import { existsSync } from "node:fs";
import { FakeWorld, memory } from "./services/fake";

const names = [["Salmiya", "السالمية", 0, 0], ["Hawally", "حولي", -4000, 300], ["Sharq", "شرق", -8000, -2500], ["Fahaheel", "الفحيحيل", 6000, 28000], ["Jahra", "الجهراء", -38000, 0]].map(([en, ar, x, z]) => ({ en, ar, x, z, tier: 1, kind: "city", pop: 0 }) as never);
function game(from: Record<string, string> = {}) {
  const store = memory(from), world = new FakeWorld(), g = createServices({ world, store, bank: new Bank(store), names, sites: allSites(), streets: async () => null, random: () => 0.5 });
  const run = (secs: number, dt = 1 / 30) => { for (let t = 0; t < secs; t += dt) { world.step(dt); g.tick(dt); } };
  return { g, world, store, run };
}

describe("the services together", () => {
  it("cost next to nothing while nobody uses them", () => {
    const { g, run } = game();
    run(20);
    const t0 = performance.now(), n = 6000;
    for (let i = 0; i < n; i++) g.tick(1 / 60);
    const each = (performance.now() - t0) / n;
    // (a hundredth of a millisecond or two on a desk; ten times that allowed for a crowded machine)
    expect(each).toBeLessThan(0.2);
  });
  it("no frame has more than two of them to see to at 60 frames a second, and all are seen to four times a second", () => {
    const { g } = game();
    let ticks = 0, most = 0;
    const each = [g.taxi, g.food, g.coffee, g.grocery, g.winch, g.cars, g.calls, g.jobs, g.fines, g.maps, g.weather, g.gatherings, g.messages, g.camp, g.energy, g.photos, g.events, g.music];
    let now = 0;
    for (const s of each) { const was = s.tick.bind(s); s.tick = (dt: number) => { now++; ticks++; was(dt); }; }
    for (let i = 0; i < 600; i++) { now = 0; g.tick(1 / 60); most = Math.max(most, now); }
    expect(most).toBeLessThanOrEqual(2);
    expect(ticks / each.length / 10).toBeGreaterThan(3.4);
    ticks = 0;
    for (let i = 0; i < 200; i++) g.tick(1 / 20);
    expect(ticks / each.length / 10).toBeGreaterThan(3.3);
  });
  it("a paused game stands still", () => {
    const { g } = game(), at = g.clock.now;
    g.food.orderUsual();
    for (let i = 0; i < 100; i++) g.tick(0);
    expect(g.clock.now).toBe(at); expect(g.food.state).toBe("making");
  });
  it("closed and opened again: the hour, the money, the order under way and all the rest", () => {
    const a = game();
    a.run(5); a.g.food.orderUsual(); a.g.settings.set("lang", "ar"); a.g.maps.keep(); a.run(5);
    a.g.leave();
    const b = game(a.store.dump());
    expect(b.g.clock.now).toBeCloseTo(a.g.clock.now, 5);
    expect(b.g.money.balance).toBe(a.g.money.balance);
    expect(b.g.food.state).not.toBe("idle"); expect(b.g.settings.state.lang).toBe("ar"); expect(b.g.maps.saved().length).toBe(1);
    b.run(500, 0.1);
    b.world.take(); b.run(5);
    expect(b.g.food.state).toBe("idle");
  });
  it("any nonsense in the save is put right, and never charged for twice", () => {
    const a = game(); a.run(5); a.g.food.orderUsual(); a.g.leave();
    const good = JSON.parse(a.store.dump()[SAVE_KEY]!) as { v: number; parts: Record<string, unknown> };
    for (const bad of [null, 7, "x", [], {}, { list: 3 }, { own: [{ id: 5 }], posts: [null], chats: { a: 1 }, order: { at: "x" }, ride: { x: null }, job: {}, tickets: [{}] }]) {
      const parts = Object.fromEntries(Object.keys(good.parts).map(k => [k, bad]));
      const b = game({ ...a.store.dump(), [SAVE_KEY]: JSON.stringify({ v: 1, parts }) });
      b.run(20, 0.1);
      const had = b.g.money.balance;
      expect(b.g.food.state).toBe("idle");
      // (the counter's gone with the save, but the bank knows which references it's had)
      expect(b.g.food.orderUsual()).toBeNull();
      expect(b.g.money.balance).toBeLessThan(had);
    }
    for (const raw of ["", "{", "null", "[]", '{"v":99,"parts":{"later":{"a":1}}}']) {
      const b = game({ [SAVE_KEY]: raw }); b.run(5, 0.1); b.g.leave();
      expect(b.g.clock.hour).toBeGreaterThan(8);
      // (what a later version kept that this one doesn't know is left as it was)
      if (raw.includes("later")) expect(b.store.dump()[SAVE_KEY]).toContain('"later":{"a":1}');
    }
  });
  it("the same whatever the frame rate", () => {
    const at = [1 / 120, 1 / 30, 0.1].map(dt => { const a = game(); a.run(2, dt); a.g.food.orderUsual(); a.run(100, dt); a.world.take(); a.run(100, dt); a.world.take(); a.run(10, dt); return [a.g.food.state, a.g.money.balance, a.g.clock.now] as const; });
    for (const a of at) { expect(a.slice(0, 2)).toEqual(at[0]!.slice(0, 2)); expect(Math.abs(a[2] - at[0]![2])).toBeLessThan(0.5); }
  });
});

describe("the radio", () => {
  it("each station goes on by the clock, whoever listens, through every piece and round again", () => {
    const { g } = game();
    for (const s of STATIONS) {
      const heard = new Set<string>(), all = s.tracks.reduce((n, t) => n + t.secs + 2, 0);
      const from = g.clock.now;
      let last = g.music.playing(s.id);
      for (let t = 0; t < all; t += 1) {
        g.clock.now = from + t / 2;
        const p = g.music.playing(s.id);
        heard.add(p.track.file);
        if (p.track === last.track && t) expect(p.at === p.track.secs || Math.abs(p.at - last.at - 1) < 1e-6).toBe(true);
        last = p;
      }
      expect(heard.size).toBe(s.tracks.length);
      g.clock.now = from + all / 2; const again = g.music.playing(s.id); g.clock.now = from; expect(again.track).toBe(g.music.playing(s.id).track);
    }
  });
  it("its recordings are there, long enough and credited", async () => {
    const { readFileSync } = await import("node:fs");
    const credits = readFileSync("public/assets/audio/CREDITS.md", "utf8");
    for (const t of STATIONS.flatMap(s => s.tracks)) { expect(existsSync(`public/assets/audio/${t.file}.mp3`), t.file).toBe(true); expect(t.secs).toBeGreaterThan(30); expect(credits).toContain(t.by); expect(credits).toContain(t.file); }
  });
  it("carries from the hand to the car, and is quiet while somebody talks", () => {
    const { g, world, run } = game();
    run(1); expect(world.radio).toBeNull();
    g.music.play("desert"); expect(world.radio?.through).toBe("hand"); const loud = world.radio!.volume;
    world.me.driving = true; run(1); expect(world.radio?.through).toBe("car");
    world.me.driving = false; g.calls.call("112"); run(4); expect(world.radio!.volume).toBeLessThan(loud * 0.4);
    g.calls.hangUp(); run(1); expect(world.radio!.volume).toBe(loud);
    g.music.stop(); expect(world.radio).toBeNull();
    g.leave();
  });
});
