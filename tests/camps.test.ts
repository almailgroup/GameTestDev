import { beforeAll, describe, expect, it, vi } from "vitest";
import { busyAt, castOf, childOf } from "../src/game/camp/CampLife";
import { Kit, type KitSolid } from "../src/world/kit/Kit";
import { camp } from "../src/world/kit/lib/camp/build";
import { campPlan, SEAT, SIZES, tentAt, type CampKind } from "../src/world/kit/lib/camp/plan";
import { burnAt, fedBy } from "../src/world/real/campFires";
import { campOf, moreCamps } from "../src/world/real/camps";
import { allSites, footCentre, footprint, footRadius, polysOverlap } from "../src/world/real/sites";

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
      const p = campOf(s)!, cast = castOf(p, most, 1), seats = cast.flatMap(c => c.seat ? [c.seat] : []);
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
  it("is quiet before dawn and full of an evening", () => { expect(castOf(campPlan("family", 100), 14, busyAt(5))).toEqual([]); expect(busyAt(20)).toBeGreaterThan(0.9); expect(busyAt(12)).toBeLessThan(0.5); });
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
