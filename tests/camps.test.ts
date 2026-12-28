import { beforeAll, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { busyAt, CampLife, castOf, childOf } from "../src/game/camp/CampLife";
import { Kit, type KitSolid } from "../src/world/kit/Kit";
import { camp } from "../src/world/kit/lib/camp/build";
import { campPlan, SEAT, SIZES, tentAt, type CampKind } from "../src/world/kit/lib/camp/plan";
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
    for (let s = 0; s < 30; s++) { const c = childOf(s, "dishdashaBare", 125), w = c.look.wear!; expect(c.height).toBe(125); expect(w.paint.beard + w.paint.tache + w.figure.beard + w.figure.tache).toBe(0); expect(w.figure.parts.some(p => /glasses|shades/.test(p))).toBe(false); }
  });
});

describe("the fire", () => {
  it("burns of an evening, dies down by morning, and leaps up for a log", () => {
    expect(burnAt(20)).toBeGreaterThan(0.9); expect(burnAt(8)).toBeLessThan(0.2); expect(burnAt(24)).toBeCloseTo(burnAt(0));
    expect(fedBy(-1)).toBe(0); expect(fedBy(5)).toBeGreaterThan(0.6); expect(fedBy(400)).toBe(0); expect(fedBy(-1e9)).toBe(0); expect(fedBy(1e9)).toBe(0);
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
    const life = new CampLife({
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
    return { site, plan, life, player, prompts, said, held, run, fire, fed: () => fed };
  }
  it("is greeted, finds a seat nobody has, is brought coffee and then tea or karak for nothing, and wished well as he goes", () => {
    const v = visit("camp1");
    v.run(4);
    expect(v.life.who.filter(q => q.e).length).toBe(v.life.who.length);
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
});
