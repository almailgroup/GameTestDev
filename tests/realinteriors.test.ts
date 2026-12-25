import { describe, expect, it } from "vitest";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { inside, ringArea, triangulate, type P2 } from "../src/world/real/blocks/mesh";
import { ENTERABLE, floorY, frameYaw, fromFrame, outerDoors, OUTER_T, type Plan } from "../src/world/real/blocks/plan";
import { bayAt, bayCount, DOORS, openingsOf, SPEC, SPEC_NAMES, SPECS, windowHash } from "../src/world/real/blocks/specs";
import { SIGNS, SHOP_TYPES, signFor } from "../src/world/real/blocks/signs";
import { wallFaces } from "../src/world/real/blocks/draw";
import { TILE } from "../src/world/real/geo";
import { PhysicsStream } from "../src/world/real/physicsStream";
import { FootMap } from "../src/playground/crowd/footmap";
import { buildShell, buildStorey, round, shapeOf } from "../src/world/real/interiors/build";
import { furnish, homeFor } from "../src/world/real/interiors/furnish";
import { flightOf, layoutStorey, PARADE, THROUGH, type Storey } from "../src/world/real/interiors/layout";
import { drawIn, edgeDistance, splitPoly } from "../src/world/real/interiors/poly";
import { buildStreets } from "../src/world/real/streets";
import { Decks } from "../src/world/real/decks";
import { env, planned, WalkWorld } from "./helpers/rooms";

/**
 * The insides of real-size Kuwait's buildings (src/world/real/interiors/): laid out over real outlines of
 * every kind and size, every storey: the rooms fill the outline and don't overlap, every room can be
 * walked to from the front door or the stairs, doors and windows are where the outside has them, nothing
 * stands in a doorway, the same building's the same inside every time; and a person walks through some.
 */

// Rumaithiya, Hawalli, Salmiya, the old town, Jahra, Shuwaikh Industrial, Fahaheel, Wafra's farms
const TILES: [number, number][] = [[9, 6], [4, 3], [8, 4], [0, 0], [-1, -1], [-30, 3], [-4, 5], [14, 32], [2, 86]];

interface Case { plan: Plan; i: number; j: number; k: number; what: string }
/** some of every kind of building you can go into: up to `n` a kind a tile, spread over the tile, the smallest and the oddest outlines among them */
function cases(n: number): Case[] {
  const out: Case[] = [];
  for (const [i, j] of TILES) {
    const t = planned(i, j), by = new Map<string, Case[]>();
    t.local.forEach((l, k) => { if (l.plan?.enter) (by.get(l.plan.kind) ?? by.set(l.plan.kind, []).get(l.plan.kind)!).push({ plan: l.plan, i, j, k, what: `${l.plan.kind} ${k} of ${i}_${j}` }); });
    for (const list of by.values()) {
      const pick = new Set<Case>(), size = [...list].sort((a, b) => ringArea(a.plan.ring) - ringArea(b.plan.ring)), odd = [...list].sort((a, b) => b.plan.ring.length - a.plan.ring.length);
      for (const c of [size[0], size[1], size[size.length - 1], odd[0], odd[1]]) if (c) pick.add(c);
      for (let k = 0; k < n; k++) pick.add(list[Math.floor((k + 0.5) * list.length / n)]!);
      out.push(...pick);
    }
  }
  return out;
}
const storeysOf = (p: Plan): number[] => [...new Set([0, 1, Math.floor(p.levels / 2), p.levels - 1, p.levels])].filter(s => s <= p.levels);
const ALL = cases(7);

describe("the facades' table", () => {
  it("lays a wall's windows out in whole bays, inside its ends", () => {
    for (let spec = 0; spec < SPECS.length; spec++) for (const L of [1, 2.4, 3.1, 5, 7.77, 12, 19.3, 48]) {
      const n = bayCount(L, spec);
      for (const s of [0, 1, 3]) {
        let last = 0;
        for (const o of openingsOf({ L, spec, n, door: n >> 1, doorKind: "villa", balcony: true }, s, 3.4)) {
          expect(o.u0, `${SPEC_NAMES[spec]} ${L}`).toBeGreaterThanOrEqual(last - 1e-9);
          expect(o.u1).toBeGreaterThan(o.u0);
          expect(o.u1).toBeLessThanOrEqual(L);
          expect(o.y1).toBeGreaterThan(o.y0);
          last = o.u1;
          const b = bayAt(L, n, spec, o.bay);
          expect(Math.abs((o.u0 + o.u1) / 2 - b.c)).toBeLessThan(1e-9);
        }
      }
    }
  });
  it("has a door kind for every leaf, wide enough to walk through, and a sign for every trade", () => {
    for (const d of Object.values(DOORS)) { expect(d.w).toBeGreaterThanOrEqual(1); expect(d.h).toBeGreaterThan(2.05); }
    for (const t of SHOP_TYPES) for (const s of [0, 7, 1e9]) expect(SIGNS[signFor(t, s)]!.type).toBe(t);
    expect(SPEC.none).toBe(0);
    const lit = Array.from({ length: 400 }, (_, k) => windowHash(k % 20, k >> 4, k * 7 & 255).lit);
    expect(lit.filter(v => v < 0.4).length / 400).toBeGreaterThan(0.25);
    expect(lit.filter(v => v < 0.4).length / 400).toBeLessThan(0.55);
  });
});

describe("cutting an outline into rooms", () => {
  it("loses nothing and doubles nothing, on odd shapes too", () => {
    const L: P2[] = [[0, 0], [10, 0], [10, -4], [4, -4], [4, -12], [0, -12]], U: P2[] = [[0, 0], [12, 0], [12, -9], [8, -9], [8, -3], [4, -3], [4, -9], [0, -9]];
    for (const r of [L, U]) for (const axis of ["x", "z"] as const) for (let at = -13; at < 13; at += 0.7) {
      const { lo, hi } = splitPoly(r, axis, at), sum = [...lo, ...hi].reduce((a, q) => a + ringArea(q), 0);
      expect(sum).toBeCloseTo(ringArea(r), 6);
      for (const q of lo) for (const p of q) expect(p[axis === "x" ? 0 : 1]).toBeLessThanOrEqual(at + 1e-3);
      for (const q of hi) for (const p of q) expect(p[axis === "x" ? 0 : 1]).toBeGreaterThanOrEqual(at - 1e-3);
    }
    // (across both legs of the U: two pieces on one side)
    expect(splitPoly(U, "z", -6).lo.length).toBe(2);
  });
  it("cuts a round hole in a ceiling of any shape and leaves all the rest", () => {
    // (a hall with a corner out of it, and one like a U: pieces either side of a gap)
    const shapes: [P2[], number, number, number][] = [[[[0, 0], [20, 0], [20, -8], [14, -8], [14, -18], [0, -18]], 7, -9, 4], [[[0, 0], [24, 0], [24, -20], [16, -20], [16, -14], [8, -14], [8, -20], [0, -20]], 12, -7, 4]];
    for (const [poly, x, z, R] of shapes) {
      const l = round(poly, x, z, R), hole = 24 * 0.5 * R * R * Math.sin(Math.PI / 12);
      expect(l.reduce((a, r) => a + ringArea(r), 0)).toBeCloseTo(ringArea(poly) - hole, 1);
      // (and each piece's triangles cover it)
      for (const r of l) { const t = triangulate(r); let sum = 0; for (let k = 0; k < t.length; k += 3) sum += ringArea([r[t[k]!]!, r[t[k + 1]!]!, r[t[k + 2]!]!]); expect(sum).toBeCloseTo(ringArea(r), 2); }
    }
  });

  it("draws a room in from its walls, the wall's end showing where an opening meets it", () => {
    const r: P2[] = [[0, 0], [6, 0], [6, -4], [0, -4]], sides = r.map((a, k) => ({ a, b: r[(k + 1) % 4]!, inset: k === 0 ? 0.3 : 0.08 }));
    const { pts } = drawIn(sides);
    expect(ringArea(pts)).toBeCloseTo((6 - 0.16) * (4 - 0.38), 6);
    const cut = drawIn([{ a: [0, 0], b: [3, 0], inset: 0.08 }, { a: [3, 0], b: [6, 0], inset: 0 }, ...sides.slice(1)]);
    expect(cut.from).toContain(-1);
  });
});

describe("every kind of building's inside, over real outlines", () => {
  it("has every kind there is", () => {
    const kinds = new Set(ALL.map(c => c.plan.kind));
    for (const k of ENTERABLE) if (k !== "tower" && k !== "hospital" && k !== "shed" && k !== "hangar" && k !== "civic") expect(kinds.has(k), k).toBe(true);
    console.log(`${ALL.length} buildings: ${[...kinds].map(k => `${k} ${ALL.filter(c => c.plan.kind === k).length}`).join(", ")}`);
    // most buildings of the kinds with an inside can be gone into
    let can = 0, of = 0;
    for (const [i, j] of TILES) for (const l of planned(i, j).local) if (l.plan && ENTERABLE.has(l.plan.kind)) { of++; if (l.plan.enter) can++; }
    console.log(`${can} of ${of} buildings in ${TILES.length} tiles have a way in`);
    expect(can / of).toBeGreaterThan(0.85);
  });

  it("fills the outline with rooms that don't overlap, every one of them reached, its doors and windows where the outside has them", () => {
    let storeys = 0, rooms = 0, windows = 0, shut = 0, area = 0;
    for (const { plan: p, what } of ALL) for (const s of storeysOf(p)) {
      const st = layoutStorey(p, s);
      if (!st) continue;
      const at = `${what}, storey ${s}`;
      storeys++;
      // whole and once
      const own = ringArea(st.ring), sum = st.rooms.reduce((a, r) => a + ringArea(r.poly), 0);
      expect(Math.abs(sum - own) / own, at).toBeLessThan(0.006);
      for (const r of st.rooms) for (const [x, z] of r.poly) expect(inside(x, z, st.ring) || edgeDistance(x, z, st.ring) < 0.01, at).toBe(true);
      for (let a = 0; a < st.rooms.length; a++) for (let b = a + 1; b < st.rooms.length; b++) expect(overlapArea(st.rooms[a]!.poly, st.rooms[b]!.poly), `${at}: rooms ${a} and ${b}`).toBeLessThan(0.05);
      // reached: from the outside doors, the stairs and the lift, by the doorways and where there's no wall
      const got = new Set<number>();
      for (const d of st.doors) if (d.b < 0) got.add(d.a);
      st.rooms.forEach(r => { if (r.kind === "stairs") got.add(r.id); });
      for (let more = true; more;) {
        more = false;
        const link = (a: number, b: number) => { if (got.has(a) !== got.has(b)) { got.add(a); got.add(b); more = true; } };
        for (const d of st.doors) if (d.b >= 0) link(d.a, d.b);
        for (const q of st.shared) if (q.open && q.len > THROUGH) link(q.a, q.b);
      }
      for (const r of st.rooms) { if (r.kind === "void") { shut++; continue; } rooms++; area += ringArea(r.poly); expect(got.has(r.id), `${at}: the ${r.kind} (${r.id})`).toBe(true); }
      // the outside's doors, where the outside has them
      if (s === 0) for (const d of outerDoors(p)) {
        const mine = st.doors.find(q => { if (q.b >= 0) return false; const [x, z] = fromFrame(p.frame, q.x, q.z); return Math.hypot(x - d.x, z - d.z) < 0.02; });
        expect(mine, `${at}: the ${d.kind} door`).toBeDefined();
        expect(Math.abs(mine!.w - d.w)).toBeLessThan(0.01);
      }
      // its windows in its own outside wall
      for (const w of st.windows) {
        windows++;
        const side = st.outer.find(q => q.room === w.room && q.edge === w.edge && q.u0 < w.open.u1 && q.u1 > w.open.u0);
        expect(side, at).toBeDefined();
        expect(openingsOf(st.walls[w.edge]!, s, s === 0 ? p.gh : p.sh).some(o => o.u0 === w.open.u0 && o.u1 === w.open.u1), at).toBe(true);
      }
    }
    console.log(`${storeys} storeys, ${rooms} rooms (${(area / rooms).toFixed(1)} m² each), ${windows} windows, ${shut} places shut`);
    expect(rooms / storeys).toBeGreaterThan(3);
  }, 120000);

  it("has the street door of a block open on its lobby, not in somebody's flat", () => {
    const odd: string[] = [];
    let n = 0;
    for (const [i, j] of [[4, 3], [8, 4], [-1, -1]] as const) planned(i, j).local.forEach(({ plan: p }, k) => {
      if (!p?.enter || !p.core || p.kind === "villa") return;
      const st = layoutStorey(p, 0)!, d = st.doors.find(q => q.b < 0 && q.edge === p.front && q.open?.bay === p.low[p.front]!.door);
      if (!d) return;
      n++;
      if (st.rooms[d.a]!.unit !== 0) odd.push(`${p.kind} ${k} of ${i}_${j}: the ${st.rooms[d.a]!.kind}`);
    });
    expect(n).toBeGreaterThan(600);
    expect(odd.length / n, odd.join("; ")).toBeLessThan(0.004);
  }, 60000);

  it("has no sill below the pavement outside it", () => {
    let paved = 0;
    for (const [i, j] of [[9, 6], [4, 3], [8, 4]] as const) {
      const t = planned(i, j), laid = buildStreets(t.tile, { ground: env.ground, mobile: false }, 0).laidTris!, top = new Decks(laid);
      t.local.forEach(({ plan: p }, k) => {
        if (!p?.enter) return;
        for (const d of outerDoors(p)) for (const out of [0.15, 0.4, 0.8, 1.2]) {
          const y = top.top(d.x + d.nx * out + i * TILE, d.z + d.nz * out + j * TILE, p.f0 + 2);
          if (y === null) continue;
          paved++;
          expect(p.f0 - y, `${p.kind} ${k} of ${i}_${j}, ${out} m out`).toBeGreaterThan(-0.005);
        }
      });
    }
    expect(paved).toBeGreaterThan(60);
  }, 120000);

  it("stands nothing in a doorway or outside its room, and gives the same inside every time", () => {
    let things = 0, bare = 0, spots = 0;
    for (const { plan: p, what } of ALL.filter((_, k) => k % 2 === 0)) for (const s of storeysOf(p).slice(0, 3)) {
      const st = layoutStorey(p, s), again = layoutStorey(p, s);
      if (!st) continue;
      expect(JSON.stringify(again!.rooms), what).toBe(JSON.stringify(st.rooms));
      for (const r of st.rooms) {
        if (r.kind === "void" || r.kind === "lift") continue;
        const sh = shapeOf(st, r, p.seed), f = furnish(p, st, r, sh, homeFor(p, r.unit, s), false), g = furnish(p, st, r, shapeOf(st, r, p.seed), homeFor(p, r.unit, s), false);
        expect(g.placed.map(q => [q.x, q.z, q.yaw]), `${what} ${r.kind}`).toEqual(f.placed.map(q => [q.x, q.z, q.yaw]));
        if (!f.placed.length && !["stairs", "corridor", "passage"].includes(r.kind) && sh.area > 6) bare++;
        for (const q of f.placed) {
          spots += q.item.spots?.length ?? 0;
          const c = Math.cos(q.yaw), sn = Math.sin(q.yaw), so = q.item.solid === undefined ? [{ x: 0, z: q.item.d / 2, w: q.item.w, d: q.item.d }] : q.item.solid ?? [];
          for (const b of so) {
            if (b.w < 0.02) continue;
            things++;
            const x = q.x + b.x * c + b.z * sn, z = q.z - b.x * sn + b.z * c;
            for (const [a, e] of [[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
              const px = x + a * b.w / 2 * c + e * b.d / 2 * sn, pz = z - a * b.w / 2 * sn + e * b.d / 2 * c;
              expect(inside(px, pz, sh.pts) || edgeDistance(px, pz, sh.pts) < 0.08, `${what} storey ${s}: something out of the ${r.kind}`).toBe(true);
              // (clear of the doorways: the strip a person comes through)
              for (const w of sh.faces) for (const d of w.doors) {
                const t = (px - w.a[0]) * w.ux + (pz - w.a[1]) * w.uz, o = (px - w.a[0]) * w.nx + (pz - w.a[1]) * w.nz;
                expect(t > d.t0 + 0.02 && t < d.t1 - 0.02 && o < 0.8 && o > -0.3, `${what} storey ${s}: something in a doorway of the ${r.kind}`).toBe(false);
              }
            }
          }
        }
      }
    }
    console.log(`${things} solid things, ${spots} places to stand or sit, ${bare} rooms left bare`);
    expect(things).toBeGreaterThan(3000);
  }, 120000);

  it("builds each storey the same twice, its holes in the drawn wall, in a few milliseconds", () => {
    const ms: number[] = [];
    let tris = 0, most = 0, n = 0;
    for (const { plan: p, i, j, what } of ALL.filter((_, k) => k % 5 === 1)) {
      const shell = buildShell(p, i * TILE, j * TILE);
      expect(shell.parts.length, what).toBe(p.levels + (p.tower ? 1 : 0));
      expect(shell.shut.length).toBe(shell.parts.length);
      const drawn = wallFaces(p).reduce((a, w) => a + (w.y1 - w.y0) * Math.hypot(w.ring[w.edge]![0] - w.ring[(w.edge + 1) % w.ring.length]![0], w.ring[w.edge]![1] - w.ring[(w.edge + 1) % w.ring.length]![1]), 0);
      expect(drawn).toBeGreaterThan(0);
      for (const s of storeysOf(p).slice(0, 2)) {
        // (a long parade's shops as the game builds them: the ones about the door somebody's at; RealInteriors openUp)
        const last = Math.max(0, ...p.shops.map(q => q.bay)), focus = s === 0 && last > 2 * PARADE ? last >> 1 : -1;
        const a = buildStorey(p, s, i * TILE, j * TILE, false, focus), b = buildStorey(p, s, i * TILE, j * TILE, false, focus);
        if (!a) continue;
        ms.push(b!.ms); n++;
        const t = (a.inner?.idx.length ?? 0) / 3;
        tris += t; most = Math.max(most, t);
        expect(b!.inner?.idx.length).toBe(a.inner?.idx.length);
        expect(Buffer.from(b!.inner!.pos.buffer).equals(Buffer.from(a.inner!.pos.buffer)), what).toBe(true);
        for (const v of a.inner!.pos) if (!Number.isFinite(v)) throw new Error(`${what}: not a number`);
        for (const l of [a.boxes, a.things]) for (let k = 0; k < l.length; k += 7) expect(l[k + 3]! > 0 && l[k + 4]! > 0 && l[k + 5]! > 0, what).toBe(true);
        // the wall's holes: the area drawn is the wall less its openings
        expect(a.doors.filter(d => d.outer).length).toBe(layoutStorey(p, s, focus)!.doors.filter(d => d.b < 0).length);
      }
    }
    ms.sort((x, y) => x - y);
    console.log(`${n} storeys: ${(tris / n).toFixed(0)} triangles each, most ${most} · built in ${ms[ms.length >> 1]!.toFixed(1)} ms (median), ${ms[Math.floor(ms.length * 0.95)]!.toFixed(1)} (95 %), in the worker`);
    expect(most).toBeLessThan(90000);
    expect(tris / n).toBeLessThan(25000);
  }, 120000);

  it("keeps each open shop of a long row the shop it was, whichever part of the row is open", () => {
    // (19 bays, 18 shops: those within four of the one you've come up to are open, and they change as you walk along)
    const t = planned(2, 3), p = t.local.find(l => (l.plan?.low[l.plan.front]?.n ?? 0) === 19 && l.plan!.shops.length === 18)!.plan!, ox = 2 * TILE, oz = 3 * TILE;
    const whole = layoutStorey(p, 0)!, all = buildStorey(p, 0, ox, oz, false)!, at = 20, near = (v: ArrayLike<number>) => Array.from(v, q => Math.round(q * at)).join();
    const within = (r: { ring: Float32Array }, x: number, z: number) => inside(x, z, Array.from({ length: r.ring.length / 2 }, (_, k): P2 => [r.ring[k * 2]!, r.ring[k * 2 + 1]!]));
    /** what's in a room: where you could sit or stand and the furniture that's solid; its lamps */
    const holds = (b: NonNullable<ReturnType<typeof buildStorey>>, r: { ring: Float32Array }): string[] => {
      const out = b.spots.filter(q => within(r, q.x, q.z)).map(q => `${q.kind} ${near([q.x, q.z, q.yaw])}`);
      for (let k = 0; k < b.things.length; k += 7) if (within(r, b.things[k]!, b.things[k + 2]!)) out.push(`thing ${near(b.things.subarray(k, k + 7))}`);
      return out.sort();
    };
    const lit = (b: NonNullable<ReturnType<typeof buildStorey>>, r: { ring: Float32Array }): string[] => {
      const out: string[] = [];
      for (let k = 0; k < b.lamps.length; k += 3) if (within(r, b.lamps[k]!, b.lamps[k + 2]!)) out.push(near(b.lamps.subarray(k, k + 3)));
      return out.sort();
    };
    expect(whole.rooms.filter(r => r.kind === "stock").length, "shops with a room behind: the row's cut up unevenly").toBeGreaterThan(0);
    let shops = 0, things = 0, lamps = 0, before = new Map<string, string[]>();
    for (const f of [0, 3, 6, 9, 12, 15, 18]) {
      const part = layoutStorey(p, 0, f)!, b = buildStorey(p, 0, ox, oz, false, f)!, open = part.rooms.filter(r => r.kind === "shop");
      expect(b.part).toBe(true);
      expect(open.length, `at bay ${f}: some open, not all`).toBeGreaterThan(3);
      expect(open.length).toBeLessThan(18);
      for (const r of part.rooms) {
        if (r.kind !== "shop" && r.kind !== "stock") continue;
        // (the same room of the whole row, by number: what it's furnished from)
        const same = whole.rooms[r.id]!;
        expect([same.kind, same.unit, same.seed], `at bay ${f}: shop ${r.unit}`).toEqual([r.kind, r.unit, r.seed]);
      }
      for (const r of b.rooms) {
        if (!r.shop) continue;
        const same = all.rooms.find(q => q.shop && near(q.ring) === near(r.ring));
        expect(same, `at bay ${f}: shop ${r.unit} of the whole row`).toBeDefined();
        const had = holds(all, same!);
        expect(holds(b, r), `at bay ${f}: what's in shop ${r.unit}`).toEqual(had);
        shops++; things += had.length;
      }
      // (and its lamps, where the one real light may hang: those it had three bays back; the whole row at once has more than are kept)
      const now = new Map(b.rooms.filter(r => r.shop).map(r => [near(r.ring), lit(b, r)]));
      for (const [k, l] of now) { lamps += l.length; expect(l.length, `at bay ${f}: lamps in each shop`).toBeGreaterThan(0); if (before.has(k)) expect(l, `at bay ${f}: a shop's lamps`).toEqual(before.get(k)); }
      before = now;
    }
    expect(shops).toBeGreaterThan(40);
    expect(things / shops, "things in a shop").toBeGreaterThan(4);
    expect(lamps / shops, "lamps in a shop").toBeGreaterThanOrEqual(1);
  }, 60000);
});

/** how much of a's area b covers too (sampled) */
function overlapArea(a: P2[], b: P2[]): number {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of a) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  let bx0 = Infinity, bx1 = -Infinity, bz0 = Infinity, bz1 = -Infinity;
  for (const [x, z] of b) { bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); bz0 = Math.min(bz0, z); bz1 = Math.max(bz1, z); }
  x0 = Math.max(x0, bx0); x1 = Math.min(x1, bx1); z0 = Math.max(z0, bz0); z1 = Math.min(z1, bz1);
  if (x1 - x0 < 0.02 || z1 - z0 < 0.02) return 0;
  const n = 12;
  let hit = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const x = x0 + (i + 0.5) * (x1 - x0) / n, z = z0 + (j + 0.5) * (z1 - z0) / n; if (inside(x, z, a) && inside(x, z, b) && edgeDistance(x, z, a) > 0.01 && edgeDistance(x, z, b) > 0.01) hit++; }
  return hit / (n * n) * (x1 - x0) * (z1 - z0);
}

describe("walking through", () => {
  /** in at the front door, through every room of every storey (up to `most`), up the stairs and down again, and out */
  async function through(world: PhysicsWorld, i: number, j: number, k: number, most: number): Promise<{ rooms: number; missed: string[]; climbed: number; out: boolean }> {
    const w = new WalkWorld(world, planned(i, j), k), p = w.plan, d = w.door(), missed: string[] = [];
    let rooms = 0, climbed = 0;
    await w.settle(12);
    expect(w.rooms.list[0]?.shown, "opened as you come up to it").toBe(true);
    await w.go(d.x + d.nx, d.z + d.nz);
    await w.go(d.x - d.nx * 1.1, d.z - d.nz * 1.1);
    expect(w.rooms.inside, "in").not.toBeNull();
    const W = (x: number, z: number): P2 => { const [a, b] = fromFrame(p.frame, x, z); return [a + i * TILE, b + j * TILE]; };
    const top = Math.min(most, p.core ? (p.tower ? p.levels : p.levels - 1) : 0);
    const line = async (pts: P2[]): Promise<void> => { for (const [x, z] of pts) for (let n = 0; n < 420; n++) { const b = w.body.position, L = Math.hypot(x - b.x, z - b.z); if (L < 0.12) break; w.step((x - b.x) / L * 1.4, (z - b.z) / L * 1.4); if (n % 60 === 0) await new Promise(r => setTimeout(r, 0)); } };
    const flight = (s: number): P2[] => { const st = layoutStorey(p, s)!, f = flightOf(st.up!, st.h), a = (f.x0 + f.mid) / 2, b = (f.mid + f.x1) / 2; return [W(a, f.zA + 0.6), W(a, f.zB - 0.5), W(b, f.zB - 0.5), W(b, f.zA + 0.55)]; };
    for (let s = 0; s <= top; s++) {
      await w.settle(5);
      for (const r of w.storey(s)) {
        if (r.kind === "stairs" || r.kind === "lift") continue;
        rooms++;
        let ok = false;
        for (const [x, z] of w.places(r)) { if (!w.canGo(x, z)) continue; if (await w.go(x, z) < 0.3) { ok = true; break; } }
        if (!ok || Math.abs(w.body.position.y - r.y0) > 0.2) missed.push(`${r.kind} on ${s}`);
      }
      if (s < top) {
        const f = flight(s);
        await w.go(...f[0]!);
        await line(f.slice(1));
        climbed = Math.max(climbed, w.body.position.y - p.f0);
        expect(Math.abs(w.body.position.y - floorY(p, s + 1)), `up to storey ${s + 1}`).toBeLessThan(0.15);
      }
    }
    for (let s = top - 1; s >= 0; s--) { const f = flight(s).reverse(); await w.go(...f[0]!); await line(f.slice(1)); await w.settle(4); }
    const left = await w.go(d.x + d.nx * 2.2, d.z + d.nz * 2.2), out = left < 0.3 && !w.rooms.inside;
    w.dispose();
    return { rooms, missed, climbed, out };
  }

  const SAMPLE: [string, number, number, string, number, number][] = [
    ["a villa in Rumaithiya, up to its roof", 9, 6, "villa", 13, 9], ["another", 9, 6, "villa", 310, 9], ["a corner baqala", 9, 6, "baqala", 0, 0], ["a block of flats in Hawalli", 4, 3, "apartment", 15, 3],
    ["a mosque", 9, 6, "mosque", 0, 0], ["a warehouse in Shuwaikh", -4, 5, "warehouse", 4, 0], ["a workshop", -4, 5, "workshop", 4, 0], ["an office block", -1, -1, "commercial", 8, 2], ["a school", 9, 6, "school", 0, 0], ["a co-op", -4, 5, "coop", 0, 0], ["a diwaniya, from the street", 9, 6, "diwaniya", 0, 0], ["another", -12, 6, "diwaniya", 0, 0],
  ];
  for (const [name, i, j, kind, at, most] of SAMPLE) it(`goes in at the door of ${name}, through every room, and out again`, async () => {
    const world = await PhysicsWorld.create(), t = planned(i, j), had = world.count;
    let k = at;
    if (t.local[k]?.plan?.kind !== kind) { const l = t.local.map((q, n) => ({ q, n })).filter(o => o.q.plan?.enter && o.q.plan.kind === kind); k = l[Math.min(at, l.length - 1)]!.n; }
    const r = await through(world, i, j, k, most);
    console.log(`${name}: ${r.rooms} rooms, ${r.climbed.toFixed(1)} m up`);
    expect(r.missed).toEqual([]);
    expect(r.out).toBe(true);
    // (nothing of it left in the physics)
    expect(world.count).toBe(had);
    world.dispose();
  }, 180000);

  it("opens its door by hand, lets nobody through it shut, and tells whoever asks where the doors and the counters are", async () => {
    const world = await PhysicsWorld.create(), t = planned(9, 6), k = t.local.findIndex(l => l.plan?.kind === "villa" && l.plan.enter && l.plan.low[l.plan.front]!.door < 60), w = new WalkWorld(world, t, k), d = w.door();
    const before = w.rooms.doorsNear(d.x, d.z, 6);
    expect(before.some(q => q.kind === "villa" && Math.hypot(q.x - d.x, q.z - d.z) < 0.1 && !q.isOpen)).toBe(true);
    await w.settle(12);
    // walked at it shut: it stops you
    w.body.teleport({ x: d.x + d.nx * 1.2, y: d.y + 0.1, z: d.z + d.nz * 1.2 });
    for (let n = 0; n < 120; n++) w.step(-d.nx * 1.5, -d.nz * 1.5);
    const deep = (w.body.position.x - d.x) * d.nx + (w.body.position.z - d.z) * d.nz;
    expect(deep).toBeGreaterThan(-OUTER_T);
    expect(w.rooms.prompt).toMatch(/open the door/);
    expect(w.rooms.act(w.body.position)).toBe(true);
    for (let n = 0; n < 160; n++) w.step(-d.nx * 1.5, -d.nz * 1.5);
    expect((w.body.position.x - d.x) * d.nx + (w.body.position.z - d.z) * d.nz).toBeLessThan(-1);
    expect(w.rooms.inside?.kind).toBe("villa");
    expect(w.rooms.doorsNear(d.x, d.z, 1)[0]!.ready).toBe(true);
    const seats = w.rooms.spotsNear(d.x, d.z, 30);
    expect(seats.length).toBeGreaterThan(5);
    expect(w.rooms.roomAt(w.body.position.x, w.body.position.y, w.body.position.z)?.building).toBe("villa");
    // left alone, it shuts
    for (let n = 0; n < 90; n++) w.step(-d.nx * 1.2, -d.nz * 1.2);
    for (let n = 0; n < 700; n++) w.step();
    expect(w.rooms.doorsNear(d.x, d.z, 1)[0]!.isOpen).toBe(false);
    void frameYaw;
    w.dispose();
    world.dispose();
  }, 60000);
});

describe("what the rest of the world makes of it", () => {
  it("keeps the people's map as it was while a building's open, and clears it when its patch goes", () => {
    let id = 0;
    const live = new Set<number>(), put = (): number => { live.add(++id); return id; };
    const foot = new FootMap(() => 0), tap = foot.tap({ addHeightField: put, addMesh: put, addBoxes: put, remove: (b: never) => { live.delete(b); } });
    let changes = 0;
    foot.onChange = () => { changes++; };
    // (a patch of two houses, one of them opened, then the patch let go)
    const boxes = new Float32Array([10, 3, 5, 4, 3, 4, 0, 30, 3, 5, 4, 3, 4, 0]);
    const solids = [{ boxes, tris: new Float32Array(0), boxOf: Uint32Array.from([1, 2]), triOf: new Uint32Array(0) }], open = new Set<number>();
    const stream = new PhysicsStream(tap as never, 200, 300), grid = { i: 0, j: 0, cells: 512, apron: 0, heights: new Float32Array(513 * 513) };
    const src = { fine: (i: number, j: number) => (i === 0 && j === 0 ? grid : null), decks: () => null, solids: () => solids, opened: () => open };
    stream.update([{ x: 20, z: 5 }], src as never, () => true);
    expect(foot.gap(10, 5)).toBe(0);
    expect(foot.gap(30, 5)).toBe(0);
    changes = 0;
    open.add(1);
    stream.refresh(src as never, 10, 5, 5);
    expect(foot.gap(10, 5), "still a house on the people's map").toBe(0);
    open.delete(1);
    stream.refresh(src as never, 10, 5, 5);
    expect(changes, "nothing redrawn").toBe(0);
    stream.clear();
    expect(live.size).toBe(0);
    expect(foot.gap(10, 5)).toBeGreaterThan(0.9);
  });
});

describe("the lift", () => {
  it("comes when it's called, takes you to a floor and lets you out there, and down again", async () => {
    const world = await PhysicsWorld.create(), t = planned(4, 3), l = t.local.map((q, n) => ({ p: q.plan, n })).filter(o => o.p?.enter && o.p.kind === "apartment" && o.p.core?.lift && o.p.levels >= 6 && !o.p.shops.length), k = l[0]!.n;
    const had = world.count, w = new WalkWorld(world, t, k), p = w.plan, d = w.door(), q = p.core!.lift!, W = (x: number, z: number): P2 => { const [a, b] = fromFrame(p.frame, x, z); return [a + 4 * TILE, b + 3 * TILE]; };
    const mid = (q.x0 + q.x1) / 2, before = W(mid, q.z1 + 0.9), inCar = W(mid, (q.z0 + q.z1) / 2), lift = (): { target: number | null; choose(k: number): void } => [...(w.rooms as unknown as { opens: Map<string, { lift: { target: number | null; choose(k: number): void } }> }).opens.values()][0]!.lift;
    const to = async ([x, z]: P2, n = 240): Promise<number> => { let L = 9; for (let i = 0; i < n; i++) { const b = w.body.position; L = Math.hypot(x - b.x, z - b.z); if (L < 0.12) break; w.step((x - b.x) / L * 1.3, (z - b.z) / L * 1.3); if (i % 60 === 0) await new Promise(r => setTimeout(r, 0)); } return L; };
    const wait = async (s: number): Promise<void> => { for (let i = 0; i < s * 60; i++) { w.step(); if (i % 30 === 0) await new Promise(r => setTimeout(r, 0)); } };
    await w.settle(12);
    await w.go(d.x - d.nx * 1.3, d.z - d.nz * 1.3);
    await w.go(...before);
    // (shut, there's no walking into the shaft)
    await to(inCar, 120);
    const [ax, az] = before, dx = inCar[0] - ax, dz = inCar[1] - az, L = Math.hypot(dx, dz), deep = ((w.body.position.x - ax) * dx + (w.body.position.z - az) * dz) / L;
    expect(deep, "stopped by its doors").toBeLessThan(0.9);
    for (const floor of [3, 0]) {
      await w.go(...before);
      w.facing = { x: dx / L, z: dz / L };
      w.step();
      if (floor) { expect(w.rooms.prompt).toBe("call the lift"); expect(w.rooms.act(w.body.position)).toBe(true); }
      await wait(2.5);
      expect(await to(inCar), "in").toBeLessThan(0.2);
      w.step();
      expect(w.rooms.inside?.room.kind).toBe("lift");
      expect(w.rooms.prompt).toBe("choose a floor");
      lift().choose(floor);
      let most = 0;
      for (let i = 0; i < 40 * 60 && (i < 180 || lift().target !== null); i++) { const y = w.body.position.y; w.step(); most = Math.max(most, Math.abs(w.body.position.y - y)); if (i % 30 === 0) await new Promise(r => setTimeout(r, 0)); }
      expect(Math.abs(w.body.position.y - floorY(p, floor)), `at floor ${floor}`).toBeLessThan(0.06);
      // (carried smoothly)
      expect(most).toBeLessThan(0.05);
      await wait(2);
      expect(await to(before), "out").toBeLessThan(0.2);
      w.step();
      expect(w.rooms.inside?.room.kind).toBe("corridor");
      expect(Math.abs(w.body.position.y - floorY(p, floor))).toBeLessThan(0.06);
    }
    await w.go(d.x + d.nx * 2.2, d.z + d.nz * 2.2);
    w.dispose();
    expect(world.count).toBe(had);
    world.dispose();
  }, 180000);
});

export type { Storey };
