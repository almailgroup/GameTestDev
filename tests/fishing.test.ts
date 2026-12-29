import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { about, BOX, comes, FISH, FISH_IDS, longOf, partOf, perKilo, ROD_FILS, waitFor, weighs, worthOf } from "../src/game/fishing/fish";
import { Tackle, type Hand } from "../src/game/fishing/Tackle";
import { monthOf, spotAt } from "../src/game/fishing/Fishing";
import { FishStalls, type StallWorld } from "../src/game/fishing/FishStall";
import { modeOf, type TouchState } from "../src/playground/ui/touch";
import { Bank } from "../src/engine/phone/bank";
import { Money } from "../src/game/services/money";
import { Notices } from "../src/game/services/notices";
import { ServiceSave } from "../src/game/services/save";
import { memory } from "./services/fake";

const rng = (s: number) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/** One cast, from a pier's edge, with the fish that takes it; `reel` says when the reel's wound. */
function fished(id: (typeof FISH_IDS)[number], kg: number, seed: number, reel: (t: Tackle, time: number) => boolean, beach = 0) {
  const sea = { top: (x: number, z: number) => 0.15 * Math.sin(x + z), bed: () => -3, wet: (_: number, z: number) => z > 0.6 }, t = new Tackle(beach ? { ...sea, bed: (_, z) => 0.1 - beach * z, wet: (x, z) => z > 0.4 && 0.1 - beach * z < sea.top(x, z) - 0.28 } : sea, rng(seed)), tip = new THREE.Vector3(0, beach ? 3 : 4.5, 1.8), did: string[] = [], last = new THREE.Vector3(); t.begin(tip); t.next = () => ({ fish: { id, kg }, wait: 3 }); t.on = e => { did.push(e); };
  let held = false, was = false, time = 0, quick = 0, sound = true; const over = ["ready"], lost = ["broke", "off", "missed"];
  while (time < 200 && !over.includes(t.stage) && !did.some(e => lost.includes(e))) { const dt = 1 / 60; time += dt; const st = t.stage; held = st === "up" ? time > 1 && !did.includes("whoosh") : st === "back" ? t.draw < 0.8 : st === "out" ? t.taken : st === "fight" ? reel(t, time) : false; const h: Hand = { pull: held, pressed: held && !was, let: !held && was, lean: 0 }; was = held; last.copy(t.end); t.update(dt, h, tip, 0); if (st === "fight" && t.stage === "fight") quick = Math.max(quick, t.end.distanceTo(last) / dt); sound &&= Number.isFinite(t.end.x + t.end.y + t.end.z + t.tension); }
  return { end: t.stage === "ready" ? "caught" : did[did.length - 1], time, quick, sound, did };
}

describe("the Gulf's fish", () => {
  it("each has a price, a weight, a place and a length that's a fish's", () => { expect(FISH_IDS.length).toBeGreaterThanOrEqual(10); for (const id of FISH_IDS) { const f = FISH[id]; expect(f.kg[0]).toBeLessThan(f.kg[1]); expect(f.kg[1]).toBeLessThanOrEqual(f.kg[2]); for (const kg of f.kg) { const l = longOf({ id, kg }); expect(l).toBeGreaterThan(8); expect(l).toBeLessThan(130); } } });
  it("no zubaidi while its season's closed, and there's always something else about", () => { for (const on of ["harbour", "rocks", "sand", "reef", "deep"] as const) for (const part of ["dawn", "day", "dusk", "night"] as const) for (let m = 0; m < 12; m++) expect(about(on, part, m).filter(a => a.k > 0).length).toBeGreaterThan(1); for (const on of ["harbour", "sand", "deep"] as const) expect(about(on, "dawn", 5).some(a => a.id === "zubaidi" && a.k > 0)).toBe(false); });
  it("where it's fished changes what comes", () => { const most = (on: "reef" | "harbour") => { const r = rng(4), n: Record<string, number> = {}; for (let i = 0; i < 1500; i++) { const c = comes(on, "day", 2, r); expect(c.kg).toBeGreaterThan(0); n[c.id] = (n[c.id] ?? 0) + 1; } return n; }; const reef = most("reef"), harbour = most("harbour"); expect((reef.hamour ?? 0)).toBeGreaterThan((harbour.hamour ?? 0)); });
  it("a bite takes 8 to 25 s", () => { const r = rng(2); for (let i = 0; i < 400; i++) { const w = waitFor("sand", i % 2 ? "dawn" : "day", i % 12, r); expect(w).toBeGreaterThanOrEqual(8); expect(w).toBeLessThanOrEqual(25); } });
  it("prices go up and down a little by the day, the same all day", () => { const all = new Set<number>(); for (let d = 0; d < 30; d++) { const p = perKilo("hamour", d); expect(p).toBe(perKilo("hamour", d)); expect(p / FISH.hamour.fils).toBeGreaterThan(0.8); expect(p / FISH.hamour.fils).toBeLessThan(1.3); all.add(p); } expect(all.size).toBeGreaterThan(5); expect(worthOf([{ id: "hamour", kg: 2 }, { id: "maid", kg: 0.3 }], 3)).toBeGreaterThan(perKilo("hamour", 3)); expect(BOX).toBeGreaterThan(5); expect(weighs(0.42).en).toBe("420 g"); });
  it("dawn, day, dusk and night by the sun; the first day's in March", () => { const sun = { rise: 6, set: 18 }; expect([5.5, 12, 18.4, 23].map(h => partOf(h, sun))).toEqual(["dawn", "day", "dusk", "night"]); expect(monthOf(0)).toBe(2); expect(monthOf(306)).toBe(0); });
});

describe("the line", () => {
  it("a small fish comes in however it's wound; nothing jumps", () => { for (let i = 0; i < 6; i++) { const r = fished("safi", 0.35, i * 31 + 1, () => true); expect(r.end).toBe("caught"); expect(r.time).toBeLessThan(60); expect(r.quick).toBeLessThan(9); expect(r.sound).toBe(true); expect(r.did).toEqual(expect.arrayContaining(["whoosh", "plop", "take", "set", "clear"])); } });
  it("from a beach, however gently it shelves, it's drawn up the wet sand and landed, never thrown about", () => { for (const slope of [0.03, 0.06, 0.12]) for (const [id, kg] of [["nagroor", 0.78], ["hamour", 1.9]] as const) for (let i = 0; i < 4; i++) { const r = fished(id, kg, i * 53 + 7, t => t.tension < 26, slope); expect(r.end, `${id} ${slope}`).toBe("caught"); expect(r.time).toBeLessThan(110); expect(r.quick).toBeLessThan(9); } });
  it("a big one parts it if it's never let run, and is landed if it is", () => { let hard = 0, calm = 0; for (let i = 0; i < 8; i++) { if (fished("hamour", 5.5, i * 77 + 5, () => true).end === "broke") hard++; if (fished("hamour", 5.5, i * 77 + 5, t => t.tension < 22).end === "caught") calm++; } expect(hard).toBeGreaterThan(4); expect(calm).toBeGreaterThan(5); });
  it("a bite that's not struck is lost, and he can cast again", () => { const t = new Tackle({ top: () => 0, bed: () => -3, wet: (_, z) => z > 0.6 }, rng(3)), tip = new THREE.Vector3(0, 4, 1.8); let missed = false; t.next = () => ({ fish: { id: "maid", kg: 0.3 }, wait: 1 }); t.on = e => { missed ||= e === "missed"; }; t.begin(tip); let was = false; for (let i = 0; i < 1500 && !missed; i++) { const held = i > 30 && i < 70; t.update(1 / 60, { pull: held, pressed: held && !was, let: !held && was, lean: 0 }, tip, 0); was = held; } expect(missed).toBe(true); t.windIn(); for (let i = 0; i < 1500 && t.stage !== "up"; i++) t.update(1 / 60, { pull: false, pressed: false, let: false, lean: 0 }, tip, 0); expect(t.stage).toBe("up"); });
});

describe("where it can be done", () => {
  const sea = { bed: (_: number, z: number) => (z > 0 ? -2.5 : 1.2), coast: (_: number, z: number) => -z, cast: () => null, soft: () => true, reef: () => false };
  it("facing the water from its edge, not with your back to it, nor from far inland or high over it", () => { const at = (z: number, y = 1.2) => new THREE.Vector3(0, y, z); expect(spotAt(sea, at(-1), 0)?.yaw).toBeCloseTo(0); expect(spotAt(sea, at(-1), Math.PI)).toBeNull(); expect(spotAt(sea, at(-30), 0)).toBeNull(); expect(spotAt(sea, at(-1, 12), 0)).toBeNull(); });
  it("from the top of a stone bank or a wall's very edge, never on the steep of it, where he'd slide in", () => { const bank = { ...sea, bed: (_: number, z: number) => Math.max(-3, Math.min(1.6, -1.1 * z)), coast: (_: number, z: number) => -z }, wall = { ...sea, bed: (_: number, z: number) => (z < 0 ? 1.9 : -2.5), coast: (_: number, z: number) => -z }, at = (y: number, z: number) => new THREE.Vector3(0, y, z);
    expect(spotAt(bank, at(0.77, -0.7), 0)).toBeNull(); expect(spotAt(bank, at(1.6, -1.6), 0)).not.toBeNull(); expect(spotAt(wall, at(1.9, -0.2), 0)).not.toBeNull(); expect(spotAt(bank, at(1.6, -0.7), 0), "a pier over it").not.toBeNull(); });
  it("not through a wall, nor in a puddle", () => { expect(spotAt({ ...sea, cast: () => 3 }, new THREE.Vector3(0, 1.2, -1), 0)).toBeNull(); expect(spotAt({ ...sea, bed: (_, z) => (z > 0 ? -0.2 : 1) }, new THREE.Vector3(0, 1.2, -1), 0)).toBeNull(); });
});

describe("on a phone", () => {
  const s = (o: Partial<TouchState>) => ({ driving: false, prompting: false, ...o }) as TouchState;
  it("fishing has its own buttons, on foot and on the boat; the ferry its own", () => { const fish = { reel: "Cast", busy: false, held: false, room: true }; expect(modeOf(s({ fish }))).toBe("fish"); expect(modeOf(s({ fish, boat: { off: false } }))).toBe("fish"); expect(modeOf(s({ boat: { off: true } }))).toBe("boat"); expect(modeOf(s({ ferry: true }))).toBe("ferry"); expect(modeOf(s({ ferry: true, phone: true }))).toBe("phone"); });
});

describe("the stall by the fish market", () => {
  it("sells a rod and buys the whole box, once, for the price it says, in the account's own money", () => {
    const store = memory(), save = new ServiceSave(store), money = new Money(new Bank(store), save, new Notices(save, () => 0)); let box = [{ id: "hamour" as const, kg: 1.4 }, { id: "safi" as const, kg: 0.4 }], rods = 0, day = 3; let prompt: { text: { en: string }; act: () => void } | null = null;
    const o = { stalls: [], player: { manners: { start: () => {} } }, tell: () => {}, toast: () => {}, prompt: (_: string, p: typeof prompt) => { prompt = p; }, day: () => day, hour: () => 9, catch: () => box, sold: () => { const all = box; box = []; return all; }, rods: () => rods, rod: () => { rods++; }, pay: (w: never, f: number) => money.pay(money.ref("fish"), w, f), earn: (w: never, f: number) => { money.earn(money.ref("fish"), w, f); } } as unknown as StallWorld;
    const s = new FishStalls(o) as unknown as { offer(s: object): void; put(): void }; s.put = () => {}; const at = { x: 0, z: 0, yaw: 0, who: null, fish: [] }, seen = () => prompt as { text: { en: string }; act: () => void } | null;
    const v = worthOf(box, day), before = money.balance; s.offer(at); const sell = seen()!; expect(sell.text.en).toContain("Sell your 2 fish"); expect(sell.text.en).toContain((v / 1000).toFixed(3)); sell.act(); expect(money.balance - before).toBe(v); sell.act(); expect(money.balance - before).toBe(v); expect(box).toHaveLength(0);
    s.offer(at); const buy = seen()!; expect(buy.text.en).toContain("Buy a rod"); buy.act(); expect(rods).toBe(1); expect(money.balance - before).toBe(v - ROD_FILS); s.offer(at); expect(seen()).toBeNull(); void (day = 4);
  });
});
