import { describe, expect, it } from "vitest";
import { Calls } from "../src/game/services/calls";
import { Energy } from "../src/game/services/energy";
import { Gatherings } from "../src/game/services/gatherings";
import { Messages } from "../src/game/services/messages";
import { awake, GROUPS, PEOPLE, person } from "../src/game/services/people";
import { Places } from "../src/game/services/places";
import { STORIES } from "../src/game/services/stories";
import { Stuff } from "../src/game/services/stuff";
import { Taxi } from "../src/game/services/taxi";
import { Winch } from "../src/game/services/winch";
import { allSites } from "../src/world/real/sites";
import { bench } from "./services/fake";

const make = (from?: Record<string, string>) => {
  const b = bench(from), energy = new Energy(b.shared), stuff = new Stuff(b.shared), g = new Gatherings(b.shared), m = new Messages(b.shared, g, energy, stuff);
  const taxi = new Taxi(b.shared), winch = new Winch(b.shared), calls = new Calls(b.shared, { taxi, winch, energy, write: id => { const st = STORIES.find(s => s.chat === id); return !!st && m.begin(st.id); }, goHome: () => b.places.get("towers") });
  b.money.onSent = (id, fils) => m.thank(id, fils);
  b.fake.runs = false;
  return { ...b, energy, stuff, g, m, taxi, winch, calls, go: (secs: number, each?: number) => b.run(secs, dt => { g.tick(); m.tick(dt); calls.tick(dt); taxi.tick(dt); winch.tick(dt); }, each) };
};

describe("the stories", () => {
  it("are told by people who are in the phone, short, in both languages, with two or three answers", () => {
    const ids = new Set<string>();
    for (const s of STORIES) {
      expect(ids.has(s.id)).toBe(false); ids.add(s.id);
      const who = GROUPS[s.chat]?.who ?? [s.chat];
      expect(s.replies.length).toBeGreaterThanOrEqual(2); expect(s.replies.length).toBeLessThanOrEqual(3);
      // (one that's always there: not only for those who've got what's asked for)
      expect(s.replies.some(r => !r.take)).toBe(true);
      for (const l of [...s.opens, ...s.replies.flatMap(r => r.then ?? [])]) { expect(who, s.id).toContain(l.who); expect(l.text.ar).toMatch(/[ء-ي]/); expect(l.text.en.length).toBeLessThan(140); }
      for (const r of s.replies) { expect(r.say.en.length).toBeLessThan(45); expect(r.say.ar).toMatch(/[ء-ي]/); }
      expect(s.to).toBeGreaterThan(s.from);
    }
    for (const p of PEOPLE) { expect(STORIES.some(s => s.chat === p.id || GROUPS[s.chat]?.who.includes(p.id)), p.id).toBe(true); expect(awake(p, 12)).toBe(true); expect(awake(p, 4)).toBe(false); }
  });
  it("send you to places that are on the real map, all of which have their names in Arabic", () => {
    const places = new Places([], allSites());
    for (const p of places.landmarks) expect(p.name.ar, p.id).toMatch(/[ء-ي]/);
    for (const s of STORIES) for (const r of s.replies) for (const at of r.invite?.at ?? []) if (!at.includes(":")) expect(places.get(at), at).not.toBeNull();
  });
});

describe("messages", () => {
  it("somebody writes, now and then, never a crowd at once, and the same at any tick", () => {
    const seen = [0.25, 1].map(each => {
      const b = make(); const said: string[] = [];
      for (let h = 0; h < 24 * 6; h++) { b.clock.skip(60); b.go(6, each); for (const c of b.m.chats()) if (c.lines.at(-1) && !said.includes(c.lines.at(-1)!.text.en)) said.push(c.lines.at(-1)!.text.en); expect(b.m.chats().filter(c => c.replies.length).length).toBeLessThanOrEqual(3); }
      return said;
    });
    expect(seen[0]!.length).toBeGreaterThan(3);
    expect(seen[1]!.length).toBeGreaterThan(3);
  });
  it("an answer brings theirs, a pin for the map, and a gathering that's there at its hour, and then's over", () => {
    const b = make(); b.m.begin("camp"); b.go(8);
    let c = b.m.read("camp");
    expect(c.replies.length).toBe(2);
    expect(b.m.reply("camp", 0)).toBeNull();
    expect(b.m.reply("camp", 0)).not.toBeNull();
    b.go(8); c = b.m.read("camp");
    const pin = c.lines.find(l => l.pin)!.pin!, [plan] = b.m.plans();
    b.m.goTo(pin);
    expect(b.fake.marking!.name).toMatch(/Khaled's camp/);
    expect(plan!.from % 1440).toBe(19 * 60);
    expect(b.fake.gathered.size).toBe(0);
    const d = make(b.saved());
    d.clock.now = plan!.from - 60; d.go(8);
    expect(d.notices.state.list.filter(n => /Starting soon/.test(n.title.en)).length).toBe(1);
    Object.assign(d.fake.me, { x: plan!.at.x, z: plan!.at.z });
    d.clock.now = plan!.from + 5; d.go(3);
    expect(d.fake.gathered.get(pin)).toBe(7);
    expect(d.energy.now).toBeGreaterThan(1);
    d.clock.now = plan!.from + 400; d.go(8);
    expect(d.fake.gathered.size).toBe(0);
    expect(d.m.read("camp").lines.at(-1)!.text.en).toMatch(/Good to see you/);
    expect(d.m.plans().length).toBe(0);
  });
  it("missed, they're kind about it", () => {
    const b = make(); b.m.begin("diwaniya"); b.go(8); b.m.reply("diwaniya", 0); b.go(8);
    b.clock.now = b.m.plans()[0]!.from + 500; b.go(8);
    expect(b.m.read("diwaniya").lines.at(-1)!.text.en).toMatch(/missed you/);
  });
  it("gifts, loans and things: once each, and only what you have", () => {
    const b = make(), had = b.balance();
    b.m.begin("pearl"); b.go(6); b.m.reply("dhow-captain", 0); b.go(5);
    expect(b.stuff.has("pearl")).toBe(1);
    b.m.begin("lens"); b.go(6); b.m.reply("photographer", 0);
    expect(b.balance()).toBe(had - 20_000);
    const c = make(b.saved()); c.clock.now = b.clock.now + 3 * 1440; c.go(8); c.go(8);
    expect(c.balance()).toBe(had);
    c.m.begin("camp-wood"); c.go(8);
    expect(c.m.read("camp").replies.length).toBe(1);
    c.stuff.add("firewood");
    expect(c.m.read("camp").replies.length).toBe(2);
    c.m.reply("camp", 0);
    expect(c.stuff.has("firewood")).toBe(0);
    expect(c.balance()).toBe(had + 4_000);
    c.money.pay("x:1", person("walker")!.name, c.balance());
    c.m.begin("lift"); c.go(8);
    expect(c.m.reply("building", 0)!.en).toMatch(/enough/);
  });
  it("money sent to somebody is thanked for", () => {
    const b = make(), p = PEOPLE[5]!;
    b.money.send(p.name, 5_000, p.id); b.go(6);
    expect(b.m.read(p.id).lines.at(-1)!.text.en).toMatch(/5\.000 KD/);
  });
});

describe("calls", () => {
  it("are answered by day, not at night, and what's said is done", () => {
    const b = make(); let day = 0;
    for (const p of PEOPLE) { b.clock.now = 12 * 60; b.calls.call(p.id); b.go(4); if (b.calls.state === "talking") { day++; expect(b.calls.options.length).toBe(2); b.calls.say(0); } b.go(15); expect(b.calls.state).toBe("idle"); }
    expect(day).toBeGreaterThan(8);
    b.clock.now = 1440 + 4 * 60; b.calls.call(PEOPLE[0]!.id); b.go(10);
    expect(b.calls.says.en).toMatch(/asleep/);
  });
  it("a taxi and the winch can be rung for", () => {
    const b = make(); b.calls.call("taxi"); b.go(4); b.calls.say(0);
    expect(b.taxi.state).toBe("coming"); b.go(5);
    b.fake.last = { key: "a", x: 40, z: 0, yaw: 0, over: true, sunk: false, bogged: false, wrecked: false, driven: false, upright: false, speed: 0 };
    b.calls.call("winch"); b.go(4); expect(b.calls.says.en).toMatch(/Overturned/); b.calls.say(0);
    expect(b.winch.state).toBe("coming");
  });
  it.each([true, false])("112: help comes, and goes again (streets: %s)", streets => {
    const b = make(); b.fake.streets = streets;
    b.calls.call("112"); b.go(4); b.calls.say(0);
    expect(b.calls.helper!.kind).toBe("medic");
    b.go(120);
    expect(b.notices.state.list.some(n => /ambulance is here/.test(n.title.en))).toBe(true);
    b.go(60);
    expect(b.calls.helper).toBeNull();
    expect(b.fake.cars.every(c => c.gone)).toBe(true);
  });
});
