import { beforeAll, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { BOYISH } from "../src/engine/character/people/build";
import { childOf } from "../src/engine/character/people/child";
import { busyAt, CampLife, castOf } from "../src/game/camp/CampLife";
import { Kit, type KitSolid } from "../src/world/kit/Kit";
import { camp } from "../src/world/kit/lib/camp/build";
import { bulbsOf, campPlan, SEAT, stringOf, stringsOf, SIZES, tentAt, type CampKind } from "../src/world/kit/lib/camp/plan";
import { burnAt, fedBy } from "../src/world/real/campFires";
import { campOf, moreCamps } from "../src/world/real/camps";
import { allSites, footCentre, footprint, footRadius, polysOverlap, sitePoint } from "../src/world/real/sites";

const KINDS = Object.keys(SIZES) as CampKind[], SITES = allSites(), CAMPS = SITES.filter(s => s.build === "camp");

beforeAll(() => {
  const ctx: object = new Proxy({}, { get: (_t, k) => (k === "canvas" ? undefined : () => ({ width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 })), set: () => true });
  vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }) });
});

describe("the winter camps", () => {
  it("stand clear of each other and of every other site", () => {
    expect(CAMPS.length).toBe(12 + moreCamps().length);
    for (const c of CAMPS) for (const s of SITES) {
      if (s === c || Math.hypot(...(footCentre(s).map((v, i) => v - footCentre(c)[i]!) as [number, number])) > footRadius(s) + footRadius(c) + 4) continue;
      expect(polysOverlap(footprint(c, 2), footprint(s, 2)), `${c.id} and ${s.id}`).toBe(false);
    }
  });

  it("are no two alike, and every one the same again from its seed", () => {
    const seen = new Set(CAMPS.map(s => JSON.stringify({ ...campOf(s)!, seed: 0 })));
    expect(seen.size).toBe(CAMPS.length);
    for (const s of CAMPS) { const p = campOf(s)!; expect(campPlan(p.kind, p.seed)).toEqual(p); }
    expect(new Set(CAMPS.map(s => campOf(s)!.kind)).size).toBe(KINDS.length);
  });

  it("have room to sit, in the tents and round the fire, and keep to their ground", () => {
    for (const kind of KINDS) for (let seed = 100; seed < 140; seed++) {
      const p = campPlan(kind, seed), { foot } = SIZES[kind], say = `${kind} ${seed}`;
      expect(p.seats.filter(s => s.tent < 0).length, say).toBeGreaterThanOrEqual(5);
      expect(p.seats.filter(s => s.tent >= 0).length, say).toBeGreaterThanOrEqual(5);
      for (const s of p.seats) {
        expect(tentAt(p, s.x, s.z), say).toBe(s.tent);
        if (s.tent < 0) expect(Math.hypot(s.x - p.fire.x, s.z - p.fire.z), say).toBeGreaterThan(p.fire.r + 0.8);
        if (s.on === "cushion" && s.tent >= 0) expect(s.high).toBeCloseTo(SEAT.high + 0.05);
      }
      expect(tentAt(p, p.tea.x, p.tea.z), say).toBe(0);
      for (const c of [...p.cars, ...p.things]) expect(Math.abs(c.x) < foot[0] / 2 + 0.5 && Math.abs(c.z - foot[3]) < foot[1] / 2 + 0.5, `${say} ${c.what} ${c.x.toFixed(1)} ${c.z.toFixed(1)}`).toBe(true);
    }
  });

  it("nothing that's set out stands in a tent, or pokes through its cloth", () => {
    const reach: Record<string, [number, number]> = { dish: [0.5, 1.45], tank: [1, 1], generator: [0.9, 0.9], wood: [1, 1], toilets: [0.8, 0.8], flag: [0.2, 0.2], swings: [2, 2], jugs: [0.3, 0.3] };
    for (const kind of KINDS) for (let seed = 100; seed < 140; seed++) { const p = campPlan(kind, seed); for (const t of p.things) { const q = reach[t.what]; if (!q) continue; const c = Math.cos(t.yaw), s = Math.sin(t.yaw); for (let u = -q[0]; u <= q[1]; u += 0.25) expect(tentAt(p, t.x + u * c, t.z - u * s), `${kind} ${seed} ${t.what}`).toBe(-1); } }
  });
  it("nobody has to sit in a wall: what's solid leaves the seats, the way in and the children's ground free", () => {
    for (const kind of KINDS) for (const seed of [100, 107, 113, 121]) {
      const p = campPlan(kind, seed), solids: KitSolid[] = [], k = new Kit("camp", s => solids.push(s), 1e9);
      camp(k, p);
      const inside = (x: number, z: number, y: number, r = 0) => solids.some(b => { const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = x - b.x, dz = z - b.z; return b.y1 > y && b.y0 < 1.5 && Math.abs(dx * c - dz * s) < b.w / 2 + r && Math.abs(dx * s + dz * c) < b.d / 2 + r; });
      for (const s of p.seats) expect(inside(s.x, s.z, 0.6), `${kind} ${seed} seat ${s.x.toFixed(1)},${s.z.toFixed(1)}`).toBe(false);
      expect(inside(p.gate, p.d / 2, 0.3, 0.5), `${kind} ${seed} gate`).toBe(false);
      expect(inside(p.play[0], p.play[1], 0.3, 0.8), `${kind} ${seed} play`).toBe(false);
      expect(inside(p.tea.x, p.tea.z, 0.5), `${kind} ${seed} tea`).toBe(false);
    }
  }, 60_000);
});

describe("who's there", () => {
  it("has a host who pours, others on seats of their own, and leaves you one", () => {
    for (const s of CAMPS) for (const most of [8, 14]) {
      const p = campOf(s)!, cast = castOf(p, most, 19.5), seats = cast.flatMap(c => c.seat ? [c.seat] : []);
      expect(cast[0]!.host).toBe(true);
      expect(cast.length).toBeLessThanOrEqual(most);
      expect(cast.length).toBeGreaterThan(4);
      expect(new Set(seats).size).toBe(seats.length);
      expect(p.seats.filter(q => q.tent < 0 && !seats.includes(q)).length, s.id).toBeGreaterThanOrEqual(1);
      expect(p.seats.filter(q => q.tent >= 0 && !seats.includes(q)).length, s.id).toBeGreaterThanOrEqual(1);
      if (p.who === "men") expect(cast.every(c => c.who === "man")).toBe(true); else expect(cast.some(c => c.who === "child")).toBe(true);
      expect(cast.filter(c => c.who === "woman").every(c => c.dress === "abaya" || c.dress === "dress")).toBe(true);
    }
  });
  it("is quiet before dawn and full of an evening", () => { expect(castOf(campPlan("family", 100), 14, 5)).toEqual([]); expect(busyAt(20)).toBeGreaterThan(0.9); expect(busyAt(12)).toBeLessThan(0.5); });
  it("the same ones as the evening goes on, more of them or fewer, and the children away to bed", () => {
    const p = campPlan("family", 107), at = (h: number) => castOf(p, 14, h), grown = (h: number) => at(h).filter(q => q.who !== "child").map(q => q.seed), most = [10, 14, 16.5, 19, 21, 23.5, 1].map(grown).sort((a, b) => b.length - a.length);
    for (const h of most) expect(most[0]!.slice(0, h.length)).toEqual(h);
    expect(at(21).some(q => q.who === "child")).toBe(true); expect(at(23).some(q => q.who === "child")).toBe(false);
  });
  it("children are small, and have no beards or glasses", () => {
    for (let s = 0; s < 30; s++) { const c = childOf(s, "dishdashaBare", 125), w = c.look.wear!; expect(c.height).toBe(125); expect(w.paint.beard + w.paint.tache + w.figure.beard + w.figure.tache).toBe(0); expect(w.figure.parts.some(p => /glasses|shades|beard|tache/.test(p))).toBe(false); expect(w.figure.brow).toBeUndefined(); expect(Math.max(w.paint.grey ?? 0, w.paint.beardGrey ?? 0)).toBeLessThan(0.05); }
    // (a boy's skin: no pores, lines, moles or stubble's shadow, on the smoothest of the faces; and a slight build)
    for (let s = 0; s < 30; s++) { const c = childOf(s, "teeJeans", 130), w = c.look.wear!; expect(w.paint.smooth).toBeGreaterThan(4); expect(w.paint.moles! + w.paint.marks!).toBe(0); expect([BOYISH, BOYISH + 1, BOYISH + 2]).toContain(w.figure.face); expect(c.muscle! + c.belly!).toBe(0); expect(w.figure.parts.join(" ")).not.toMatch(/_fit|beard|tache/); }
  });
});

describe("the fire", () => {
  it("burns of an evening, dies down by morning, and leaps up for a log", () => {
    expect(burnAt(20)).toBeGreaterThan(0.9); expect(burnAt(8)).toBeLessThan(0.2); expect(burnAt(24)).toBeCloseTo(burnAt(0));
    expect(fedBy(-1)).toBe(0); expect(fedBy(5)).toBeGreaterThan(0.6); expect(fedBy(400)).toBe(0); expect(fedBy(-1e9)).toBe(0); expect(fedBy(1e9)).toBe(0);
  });
});

describe("a camp's bulbs", () => {
  it("each glow, as many as are hung, evenly along their strings, clear of the ground and of anybody's head", () => {
    for (const s of CAMPS) {
      const p = campOf(s)!, { tops, bulbs } = stringsOf(p), all = bulbsOf(p);
      expect(all.length, s.id).toBeGreaterThan(bulbs.length); let n = 0;
      for (const [i, j] of p.strings) {
        const k = stringOf(tops[i]!, tops[j]!).n - 1, on = bulbs.slice(n, n + k); n += k;
        const gaps = on.slice(1).map((b, q) => Math.hypot(b[0] - on[q]![0], b[2] - on[q]![2]));
        for (const g of gaps) { expect(g).toBeCloseTo(gaps[0]!, 4); expect(g).toBeGreaterThan(0.6); expect(g).toBeLessThan(1.7); }
        for (const b of on) expect(b[1], s.id).toBeGreaterThan(1.95);
      }
      expect(n).toBe(bulbs.length);
      // (no bulb twice: but where two strings cross)
      expect(all.filter(b => all.some(q => q !== b && Math.hypot(q[0] - b[0], q[1] - b[1], q[2] - b[2]) < 0.1)).length, s.id).toBeLessThanOrEqual(2);
    }
  });
});

describe("a guest", () => {
  /** a camp with stand-ins for its people, who go where they're sent at once */
  function visit(id: string) {
    const site = CAMPS.find(s => s.id === id)!, plan = campOf(site)!, [fx, fz] = sitePoint(site, plan.fire.x, plan.fire.z), prompts = new Map<string, { text: { en: string }; act: () => void }>(), said: string[] = [], held: string[] = [];
    let fed = 1e9;
    const fire = { site, plan, x: fx, y: 10, z: fz, size: 1, foot: 0, fed: -1e9, burn: 1 }, people: Record<string, never>[] = [];
    const player = { character: { root: { position: new THREE.Vector3(fx + 60, 10, fz), rotation: { y: 0 } } }, move: { vx: 0, vz: 0 }, perch: null as { sat: boolean } | null, cupLeft: 0, takeCup(n: number) { this.cupLeft = n; return true; }, manners: { start: () => {} } };
    const manners = { busy: false, leftFree: true, start: () => {}, speak: () => {}, nod: () => {}, laugh: () => {}, drop: () => {} };
    const arms = { busy: false, carrying: null as string | null, give(k: string) { this.carrying = k; this.busy = true; return true; }, use() { this.carrying = null; this.busy = false; } };
    const life = new CampLife({
      things: () => arms as never,
      fires: { at: (x: number, z: number, r: number) => Math.hypot(x - fx, z - fz) < r ? fire : null, feed: () => { fed = 0; }, fedFor: () => fed } as never,
      crowd: { people, mannersOf: () => manners, place: (w: { c: { root: { position: THREE.Vector3 } }; heading: number }, x: number, z: number, h: number, y: number) => { w.c.root.position.set(x, y, z); w.heading = h; }, sit: () => true } as never,
      player: player as never, foot: { gap: () => 5 } as never, prompt: (k, p) => { if (p) prompts.set(k, p as never); else prompts.delete(k); },
      come: (at, face, women) => {
        const w = { mode: "stand", away: false, heading: face, c: { scale: 1, params: { sex: women ? "female" : "male" }, root: { position: new THREE.Vector3(at.x, 10, at.z) }, wear: () => {}, apply: () => {}, bone: () => undefined } } as never as Record<string, never> & { c: { root: { position: THREE.Vector3 } } };
        people.push(w);
        const e = { w, here: true, busy: false, get x() { return w.c.root.position.x; }, get z() { return w.c.root.position.z; }, walk: (to: { x: number; z: number }) => { w.c.root.position.x = to.x; w.c.root.position.z = to.z; return true; }, stand: () => {}, sit: () => {}, give: () => {}, leave: () => { e.here = false; } };
        return e as never;
      },
      tell: (_w, t) => { said.push(t.en); }, hour: () => 20, mobile: false, seen: () => false, hold: w => { held.push(w); },
    });
    const run = (secs: number) => { for (let t = 0; t < secs; t += 1 / 30) life.update(1 / 30, true); };
    return { site, plan, life, player, arms, prompts, said, held, run, fire, fed: () => fed };
  }
  it("is greeted, finds a seat nobody has, is brought coffee and then tea or karak for nothing, and wished well as he goes", () => {
    const v = visit("camp1");
    v.run(4);
    expect(v.life.who.filter(q => q.e).length).toBe(v.life.who.length);
    // (the children, boys and girls, are nobody's to harm: Walker.cared)
    for (const q of v.life.who) expect(!!(q.e!.w as { cared?: object }).cared).toBe(q.part.who === "child");
    expect(v.said).toEqual([]);
    const { x, z } = v.fire;
    let seat = null as ReturnType<CampLife["seat"]>;
    for (let r = 1; r < 5 && !seat; r += 0.5) seat = v.life.seat(x + r, z, 2.5);
    expect(seat).not.toBe(null);
    v.player.character.root.position.set(seat!.x, 10, seat!.z);
    v.run(1);
    expect(v.said.length).toBe(1);
    v.player.perch = { sat: true };
    for (let i = 0; i < 3; i++) {
      for (let t = 0; t < 40 && !v.prompts.has("camp-tea"); t++) v.run(0.5);
      expect(v.life.offering, `glass ${i}`).toBe(true);
      expect(v.prompts.get("camp-tea")!.text.en).toMatch(/^Take the/);
      expect(v.prompts.get("camp-tea")!.text.en).not.toMatch(/fils|KD/);
      v.prompts.get("camp-tea")!.act();
      expect(v.player.cupLeft).toBeGreaterThan(0); expect(v.prompts.has("camp-tea")).toBe(false);
      v.run(3); v.player.cupLeft = 0;
    }
    expect(v.held[0]).toBe("gahwa"); expect(new Set(v.held).size).toBe(3);
    v.player.perch = null;
    v.player.character.root.position.set(x + 45, 10, z);
    v.run(1);
    expect(v.said.at(-1)).toMatch(/Go safely|Come again/);
    v.player.character.root.position.set(x + 400, 10, z);
    v.run(1.2);
    expect(v.life.who.length).toBe(0); expect(v.prompts.size).toBe(0);
  });
  it("may put a log on the fire", () => {
    const v = visit("camp3");
    v.player.character.root.position.set(v.fire.x + v.plan.fire.r + 1, 10, v.fire.z);
    v.run(1);
    v.prompts.get("camp-fire")!.act();
    v.run(2);
    expect(v.fed()).toBe(0); expect(v.prompts.has("camp-fire")).toBe(false);
  });
  it("finds it from where people stand by a fire, at every camp, unless there's a chair at his knees; or carries an armful from the pile", () => {
    for (const s of CAMPS.slice(0, 16)) {
      const v = visit(s.id), me = v.player.character.root.position; let any = 0;
      for (let a = 0; a < 12; a++) { me.set(v.fire.x + Math.cos(a * Math.PI / 6) * (v.plan.fire.r + 1.5), 10, v.fire.z + Math.sin(a * Math.PI / 6) * (v.plan.fire.r + 1.5)); v.run(0.4); if (v.prompts.get("camp-fire")?.text.en === "Put wood on the fire") any++; }
      expect(any, s.id).toBeGreaterThanOrEqual(3);
    }
    const v = visit(CAMPS.find(s => campOf(s)!.things.some(t => t.what === "wood"))!.id), pile = v.plan.things.find(t => t.what === "wood")!, [x, z] = sitePoint(v.site, pile.x, pile.z), me = v.player.character.root.position;
    me.set(x + 0.9, 10, z); v.run(0.6); expect(v.prompts.get("camp-wood")!.text.en).toBe("Take some firewood");
    v.prompts.get("camp-wood")!.act(); expect(v.arms.carrying).toBe("wood"); v.run(0.6); expect(v.prompts.has("camp-wood")).toBe(false);
    me.set(v.fire.x + v.plan.fire.r + 1.5, 10, v.fire.z); v.run(0.6); v.prompts.get("camp-fire")!.act(); expect(v.arms.carrying).toBeNull(); v.run(2); expect(v.fed()).toBe(0);
  });
  it("hears them talk, near them and not from the road", () => {
    const v = visit("camp1"); v.run(4); v.player.character.root.position.set(v.fire.x + 2, 10, v.fire.z); v.run(1);
    expect(v.life.company).toBeGreaterThan(0.2); v.player.character.root.position.x += 50; v.run(1); expect(v.life.company).toBe(0);
  });
});
