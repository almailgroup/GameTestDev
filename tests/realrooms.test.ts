import { describe, expect, it, vi } from "vitest";
import { DOOR, drawArrays, GATE_PAIR, HOME, liftRoom, porchOf, roadFinder } from "../src/world/real/blocks/draw";
import { distToRing, rectsMeet } from "../src/world/real/blocks/life";
import { inside, type P2 } from "../src/world/real/blocks/mesh";
import { edgeLength, edgeNormal, floorY, fromFrame, gatesOf, LANDING, outerDoors, POST, POST_OUT, yardAt, type Plan } from "../src/world/real/blocks/plan";
import { SIGNS } from "../src/world/real/blocks/signs";
import { NO_DOOR } from "../src/world/real/blocks/specs";
import { Layer } from "../src/world/real/blocks/textures";
import { packRoads, unpackRoads } from "../src/world/real/blocksBuilder";
import { TILE } from "../src/world/real/geo";
import { buildShell, buildStorey, shapeOf } from "../src/world/real/interiors/build";
import { Doors } from "../src/world/real/interiors/doors";
import { RealInteriors } from "../src/world/real/interiors/RealInteriors";
import { furnish, homeFor, type Furnished, type Shape } from "../src/world/real/interiors/furnish";
import { layoutStorey, THROUGH, type Room } from "../src/world/real/interiors/layout";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { env, planned, WalkWorld } from "./helpers/rooms";

/**
 * What a Kuwaiti would notice: a mosque that doesn't pray to Mecca, a flat without a kitchen, a bedroom
 * without a bed, a door to nowhere, a car parked in somebody's steps, a gate that changes as you come up to it.
 */

/** a building's rooms with what's in them */
function* rooms(p: Plan, s: number): Generator<{ r: Room; sh: Shape; f: Furnished }> {
  const st = layoutStorey(p, s);
  if (!st) return;
  for (const r of st.rooms) if (r.kind !== "void" && r.kind !== "lift") { const sh = shapeOf(st, r, p.seed); yield { r, sh, f: furnish(p, st, r, sh, homeFor(p, r.unit, s), false) }; }
}
/** a way in a building's frame, in the world's (x east, z south) */
const turned = (p: Plan, [x, z]: P2): P2 => { const [a, b] = fromFrame(p.frame, x, z), [c, d] = fromFrame(p.frame, 0, 0); return [a - c, b - d]; };

describe("the mosques", () => {
  // the great circle from Kuwait City to the Kaaba
  const R = Math.PI / 180, la = 29.35 * R, lb = 21.4225 * R, dl = (39.8262 - 47.98) * R;
  const bearing = Math.atan2(Math.sin(dl) * Math.cos(lb), Math.cos(la) * Math.sin(lb) - Math.sin(la) * Math.cos(lb) * Math.cos(dl)), mecca: P2 = [Math.sin(bearing), -Math.cos(bearing)];
  const off = (v: P2): number => Math.acos(Math.min(1, (v[0] * mecca[0] + v[1] * mecca[1]) / Math.hypot(v[0], v[1]))) / R;
  // (Rumaithiya, Hawalli, Jahra, the old town, and generated lots that go by the streets' grid)
  const all = [[9, 6], [4, 3], [-30, 3], [0, 0], [-12, 6], [-11, 9], [-15, 10]].flatMap(([i, j]) => planned(i!, j!).local.map((l, k) => ({ p: l.plan!, i: i!, j: j!, what: `mosque ${k} of ${i}_${j}` })).filter(q => q.p?.kind === "mosque" && q.p.enter));

  it("prays to Mecca: the rows, the carpet's niches, the mihrab before them and the minbar on its right", () => {
    expect(all.length).toBeGreaterThan(20);
    let turnedOnes = 0, mihrabs = 0, bars = 0;
    for (const { p, i, j, what } of all) {
      const hall = [...rooms(p, 0)].find(q => q.r.kind === "prayer");
      expect(hall, what).toBeDefined();
      const { f, sh } = hall!, to = f.rows!.to;
      expect(off(turned(p, to)), `${what}: its rows`).toBeLessThan(8.6);
      if (!sh.faces.some(e => -(e.nx * to[0] + e.nz * to[1]) > 0.999)) turnedOnes++;
      const mih = f.placed.find(q => q.item.w === 3 && q.item.d < 1), bar = f.placed.find(q => q.item.d === 3.2 && q.item.w === 1);
      if (mih) {
        mihrabs++;
        // (it looks back at the people, who are all behind its line)
        expect(Math.sin(mih.yaw) * to[0] + Math.cos(mih.yaw) * to[1], what).toBeLessThan(-0.999);
        if (bar) { const dx = bar.x - mih.x, dz = bar.z - mih.z; if (dx * -to[1] + dz * to[0] > 0) bars++; }
      }
      const b = buildStorey(p, 0, i * TILE, j * TILE, false)!, spots = b.spots.filter(q => q.kind === "prayer"), m = b.inner!;
      expect(spots.length, `${what}: places to pray`).toBeGreaterThan(3);
      for (const q of spots) expect(off([Math.sin(q.yaw), Math.cos(q.yaw)]), `${what}: somebody praying`).toBeLessThan(8.6);
      // the carpet's picture is up the way they pray (its niches point that way)
      let seen = 0;
      for (let k = 0; k < m.idx.length; k += 3) {
        const [u, v, w] = [m.idx[k]!, m.idx[k + 1]!, m.idx[k + 2]!];
        if (m.surf[u * 4] !== Layer.PrayerCarpet) continue;
        const ax = m.pos[v * 3]! - m.pos[u * 3]!, az = m.pos[v * 3 + 2]! - m.pos[u * 3 + 2]!, bx = m.pos[w * 3]! - m.pos[u * 3]!, bz = m.pos[w * 3 + 2]! - m.pos[u * 3 + 2]!, D = ax * bz - az * bx;
        if (Math.abs(D) < 0.05) continue;
        const va = m.uv[v * 2 + 1]! - m.uv[u * 2 + 1]!, vb = m.uv[w * 2 + 1]! - m.uv[u * 2 + 1]!;
        expect(off([(va * bz - vb * az) / D, (vb * ax - va * bx) / D]), `${what}: its carpet`).toBeLessThan(9.5);
        seen++;
      }
      expect(seen, what).toBeGreaterThan(0);
    }
    console.log(`${all.length} mosques, ${turnedOnes} with their rows across the hall, ${mihrabs} mihrabs, ${bars} minbars on the right`);
    expect(turnedOnes).toBeGreaterThan(3);
    expect(mihrabs / all.length).toBeGreaterThan(0.95);
    expect(bars / mihrabs).toBeGreaterThan(0.85);
  }, 120000);

  it("hangs the prayer times on a wall: no doorway behind them, no window", () => {
    let boards = 0, n = 0;
    for (const { p, what } of all) for (const { r, f } of rooms(p, 0)) {
      if (r.kind !== "prayer" && r.kind !== "vestibule") continue;
      n++;
      if (!f.board) continue;
      boards++;
      const { f: e, t0, t1 } = f.board;
      expect(["wall", "outer"], what).toContain(e.kind);
      expect(t0 >= 0 && t1 <= e.len, what).toBe(true);
      for (const d of e.doors) expect(t1 < d.t0 || t0 > d.t1, `${what}: over a doorway`).toBe(true);
      for (const w of e.windows) expect(t1 < w.t0 || t0 > w.t1 || w.y1 < 1.76 || w.y0 > 2.74, `${what}: over a window`).toBe(true);
    }
    expect(boards / n).toBeGreaterThan(0.9);
  }, 60000);
});

describe("homes", () => {
  it("have what a home has: every flat somewhere to live, to sleep, to cook and to wash", () => {
    let flats = 0;
    const lacking: string[] = [];
    for (const [i, j] of [[4, 3], [5, 4], [7, 4], [8, 4]] as const) planned(i, j).local.forEach(({ plan: p }, k) => {
      if (!p?.enter || p.kind !== "apartment" || !p.core) return;
      for (const s of [0, 1]) {
        const st = layoutStorey(p, s)!, units = new Map<number, Set<string>>();
        for (const r of st.rooms) if (r.kind !== "void" && r.unit > 0 && r.unit < 10) (units.get(r.unit) ?? units.set(r.unit, new Set()).get(r.unit)!).add(r.kind);
        for (const [u, has] of units) { flats++; if (!has.has("living") || !(has.has("bedroom") || has.has("master")) || !has.has("kitchen") || !has.has("bath")) lacking.push(`${i}_${j} ${k}, storey ${s}, flat ${u}: ${[...has]}`); }
      }
    });
    expect(flats).toBeGreaterThan(1000);
    expect(lacking.length / flats, lacking.slice(0, 5).join("; ")).toBeLessThan(0.004);
  }, 120000);

  it("have a bed in every bedroom and a toilet in every bathroom", () => {
    let beds = 0, baths = 0;
    for (const [i, j] of [[9, 6], [4, 3], [-15, 10]] as const) planned(i, j).local.forEach(({ plan: p }, k) => {
      if (k % 6 || !p?.enter || (p.kind !== "villa" && p.kind !== "apartment")) return;
      for (const s of [0, 1]) for (const { r, f } of rooms(p, s)) {
        if (r.kind === "bedroom" || r.kind === "master" || r.kind === "maid") { beds++; expect(f.placed.some(q => q.item.spots?.some(e => e.kind === "bed")), `${i}_${j} ${k}: the ${r.kind}`).toBe(true); }
        if (r.kind === "bath") { baths++; expect(f.placed.some(q => q.item.w === 0.42 && q.item.d === 0.7), `${i}_${j} ${k}: a bathroom`).toBe(true); }
      }
    });
    expect(beds).toBeGreaterThan(300);
    expect(baths).toBeGreaterThan(300);
  }, 120000);

  it("stop the camera at a kitchen's cupboards", () => {
    let n = 0;
    planned(9, 6).local.forEach(({ plan: p }, k) => {
      if (k % 25 || !p?.enter || p.kind !== "villa") return;
      const high = [...rooms(p, 0)].filter(q => q.r.kind === "kitchen").flatMap(q => q.f.placed.flatMap(e => e.item.solid?.filter(b => b.high) ?? []))[0];
      if (!high) return;
      n++;
      // (on the walls' layer, that the camera meets: the furniture's it looks past)
      const B = buildStorey(p, 0, 0, 0, false)!.boxes, found = [...Array(B.length / 7).keys()].some(q => Math.abs(B[q * 7 + 1]! - B[q * 7 + 4]! - p.f0 - high.y0!) < 0.01 && Math.abs(B[q * 7 + 4]! * 2 - high.h) < 0.01);
      expect(found, `villa ${k}`).toBe(true);
    });
    expect(n).toBeGreaterThan(8);
  }, 60000);
});

describe("the ways in", () => {
  it("lead somewhere: a block with storeys over it has stairs behind its street door, or shops and no such door", () => {
    let up = 0, shops = 0;
    for (const [i, j] of [[4, 3], [5, 4], [8, 4], [2, 1], [-1, -1]] as const) planned(i, j).local.forEach(({ plan: p }, k) => {
      if (!p?.enter || p.levels < 2 || !["apartment", "commercial", "tower", "civic", "hospital"].includes(p.kind)) return;
      if (p.low[p.front]!.door !== NO_DOOR) { up++; expect(p.core, `${p.kind} ${k} of ${i}_${j}, ${p.levels} storeys`).not.toBeNull(); expect(layoutStorey(p, 0)!.rooms.some(r => r.kind === "stairs"), `${p.kind} ${k} of ${i}_${j}`).toBe(true); }
      else { shops++; expect(p.shops.length, `${p.kind} ${k} of ${i}_${j}`).toBeGreaterThan(0); }
    });
    expect(up).toBeGreaterThan(600);
    expect(shops).toBeGreaterThan(20);
  }, 120000);

  it("take you up: from the street door of any block with stairs you can walk to them and to its lift, however narrow or bent it is", () => {
    // (3_3 to 5_4: Salmiya and Hawalli, the narrowest fronts there are; the two others have blocks with a wing before their front)
    let up = 0;
    for (const [i, j] of [[4, 3], [3, 3], [3, 4], [5, 4], [14, 24], [6, 7]] as const) planned(i, j).local.forEach(({ plan: p }, k) => {
      if (!p?.enter || !p.core?.cross) return;
      const st = layoutStorey(p, 0)!, w = p.low[p.front]!, in0 = st.doors.find(d => d.b < 0 && d.edge === p.front && d.open?.bay === w.door), who = `${p.kind} ${k} of ${i}_${j}, ${w.n} bays, ${p.shops.length} shops`;
      expect(in0, who).toBeDefined();
      const got = new Set([in0!.a]);
      for (let more = true; more;) {
        more = false;
        for (const [a, b] of [...st.doors.filter(d => d.b >= 0).map(d => [d.a, d.b] as const), ...st.shared.filter(o => o.open && o.len > THROUGH).map(o => [o.a, o.b] as const)]) if (got.has(a) !== got.has(b)) { got.add(a); got.add(b); more = true; }
      }
      const there = st.rooms.filter(r => r.kind === "stairs" || r.kind === "lift");
      expect(there.length, who).toBeGreaterThan(p.core.lift ? 1 : 0);
      for (const r of there) expect(got.has(r.id), `${who}: ${r.kind}`).toBe(true);
      up++;
    });
    expect(up).toBeGreaterThan(900);
  }, 180000);

  it("let a diwaniya's guests in from the street, through a way of its own in the lot's wall", () => {
    let n = 0;
    for (const [i, j] of [[9, 6], [5, 6], [-15, 10], [-11, 9], [-12, 6], [-30, 3]] as const) {
      const t = planned(i, j), a = drawArrays(t.tile, t.bt, env, 0);
      t.local.forEach(({ plan: p }, k) => {
        if (p?.kind !== "diwaniya" || !p.enter) return;
        n++;
        const d = outerDoors(p)[0]!;
        // (nothing between ankle and head on the way out of the door, till past the wall)
        for (let o = 0.6; o < Math.min(6, yardAt(p, d) + 1.4); o += 0.2) {
          const x = d.x + d.nx * o + i * TILE, z = d.z + d.nz * o + j * TILE, B = a.boxes;
          for (let q = 0; q < B.length; q += 7) if (a.boxOf[q / 7] !== k + 1 && Math.hypot(B[q]! - x, B[q + 2]! - z) < 30 && B[q + 1]! + B[q + 4]! > p.f0 + 0.3 && B[q + 1]! - B[q + 4]! < p.f0 + 1.9) expect(rectsMeet(x, z, 0.28, 0.28, 0, B[q]!, B[q + 2]!, B[q + 3]!, B[q + 5]!, B[q + 6]!), `diwaniya ${k} of ${i}_${j}, ${o.toFixed(1)} m out`).toBe(false);
        }
      });
    }
    expect(n).toBeGreaterThan(4);
  }, 60000);

  it("don't squeeze anybody: no room whose only way in is a slit, no terrace door against a wall's end", () => {
    let n = 0, terraces = 0;
    const slits: string[] = [];
    for (const [i, j] of [[4, 3], [9, 6], [8, 4]] as const) planned(i, j).local.forEach(({ plan: p }, k) => {
      if (!p?.enter || !p.core || (p.kind !== "apartment" && p.kind !== "villa")) return;
      for (const s of [1, p.levels - 1]) {
        const st = layoutStorey(p, s);
        if (!st) continue;
        for (const r of st.rooms) {
          if (["void", "stairs", "lift"].includes(r.kind)) continue;
          n++;
          const doors = st.doors.filter(d => d.a === r.id || d.b === r.id), open = st.shared.filter(q => q.open && (q.a === r.id || q.b === r.id));
          if (!doors.length && !open.some(q => q.len > 0.8)) slits.push(`${i}_${j} ${k}, storey ${s}: the ${r.kind}`);
        }
        if (!p.ann || s !== p.levels - 1) continue;
        for (const d of st.doors) if (d.kind === "side" && d.b < 0) {
          terraces++;
          // (all of the way through it in the one room)
          for (const e of [-0.4, 0, 0.4]) expect(inside(d.x + d.ux * e + d.uz * 0.4, d.z + d.uz * e - d.ux * 0.4, st.rooms[d.a]!.poly), `villa ${k} of ${i}_${j}: its terrace door`).toBe(true);
        }
      }
    });
    expect(n).toBeGreaterThan(5000);
    expect(terraces).toBeGreaterThan(50);
    expect(slits).toEqual([]);
  }, 120000);

  it("lead to every room of a house: from its door (upstairs, from its stairs), walked with the storey's own walls and furniture in the way", () => {
    // (a person 0.23 m round on a 0.1 m grid; the houses that once had a passage pinched by a notch of their outline, a door on a corner of it or an open side shut by an outside wall behind it, a block's flat too, and every seventh of two suburbs)
    const C = 0.1, R = 0.23, SOLID = new Set(["void", "lift", "stairs"]), lost: string[] = [];
    let storeys = 0, rooms = 0;
    const walk = (p: Plan, s: number, name: string): void => {
      const st = layoutStorey(p, s), B = st ? buildStorey(p, s, 0, 0, false) : null;
      if (!st || !B) return;
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (const q of st.ring) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[1]); z1 = Math.max(z1, q[1]); }
      x0 -= 1.5; z0 -= 1.5;
      const W = Math.ceil((x1 + 1.5 - x0) / C), H = Math.ceil((z1 + 1.5 - z0) / C), G = new Uint8Array(W * H), Y = p.f0 + st.y, fr = p.frame;
      const toF = (wx: number, wz: number): P2 => [(wx - fr.ox) * fr.ux + (wz - fr.oz) * fr.uz, -(wx - fr.ox) * fr.uz + (wz - fr.oz) * fr.ux];
      for (const A of [B.boxes, B.things, B.clear]) for (let q = 0; q + 6 < A.length; q += 7) {
        const cy = A[q + 1]!, hy = A[q + 4]!;
        if (cy + hy < Y + 0.4 || cy - hy > Y + 1.5) continue;
        const [fx, fz] = toF(A[q]!, A[q + 2]!), hx = A[q + 3]! + R, hz = A[q + 5]! + R, yaw = A[q + 6]!, ax = toF(fr.ox + Math.cos(yaw), fr.oz - Math.sin(yaw)), az = toF(fr.ox + Math.sin(yaw), fr.oz + Math.cos(yaw));
        const ex = Math.abs(ax[0]) * hx + Math.abs(az[0]) * hz, ez = Math.abs(ax[1]) * hx + Math.abs(az[1]) * hz;
        for (let gx = Math.max(0, Math.floor((fx - ex - x0) / C)); gx <= Math.min(W - 1, Math.ceil((fx + ex - x0) / C)); gx++) for (let gz = Math.max(0, Math.floor((fz - ez - z0) / C)); gz <= Math.min(H - 1, Math.ceil((fz + ez - z0) / C)); gz++) {
          const px = x0 + (gx + 0.5) * C - fx, pz = z0 + (gz + 0.5) * C - fz;
          if (Math.abs(px * ax[0] + pz * ax[1]) <= hx && Math.abs(px * az[0] + pz * az[1]) <= hz) G[gz * W + gx] = 1;
        }
      }
      const starts: P2[] = [], stairs = st.rooms.find(r => r.kind === "stairs");
      if (s === 0) { for (const d of st.doors) if (d.b < 0 && d.leaf === "outer") for (const o of [0.6, -0.6, 0.9, -0.9]) { const x = d.x + d.uz * o, z = d.z - d.ux * o; if (inside(x, z, st.ring)) { starts.push([x, z]); break; } } }
      else if (stairs) for (const q of st.shared) if (q.open && (q.a === stairs.id || q.b === stairs.id)) { const o = st.rooms[q.a === stairs.id ? q.b : q.a]!, ux = (q.q[0] - q.p[0]) / q.len, uz = (q.q[1] - q.p[1]) / q.len; for (const sd of [0.5, -0.5]) { const x = (q.p[0] + q.q[0]) / 2 - uz * sd, z = (q.p[1] + q.q[1]) / 2 + ux * sd; if (inside(x, z, o.poly)) { starts.push([x, z]); break; } } }
      if (!starts.length) return;
      const seen = new Uint8Array(W * H), Q: number[] = [];
      for (const [x, z] of starts) { let best = -1, bd = 1e9; const g0 = Math.floor((x - x0) / C), h0 = Math.floor((z - z0) / C); for (let a = -6; a <= 6; a++) for (let c = -6; c <= 6; c++) { const gx = g0 + a, gz = h0 + c; if (gx < 0 || gz < 0 || gx >= W || gz >= H || G[gz * W + gx] || a * a + c * c >= bd) continue; bd = a * a + c * c; best = gz * W + gx; } if (best >= 0 && !seen[best]) { seen[best] = 1; Q.push(best); } }
      while (Q.length) { const c = Q.pop()!, gx = c % W, gz = (c - gx) / W; for (const [a, e] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { const nx = gx + a, nz = gz + e, m = nz * W + nx; if (nx < 0 || nz < 0 || nx >= W || nz >= H || G[m] || seen[m] || !inside(x0 + (nx + 0.5) * C, z0 + (nz + 0.5) * C, st.ring)) continue; seen[m] = 1; Q.push(m); } }
      storeys++;
      for (const r of st.rooms) {
        if (SOLID.has(r.kind)) continue;
        let free = 0, got = 0, bx0 = 1e9, bx1 = -1e9, bz0 = 1e9, bz1 = -1e9;
        for (const q of r.poly) { bx0 = Math.min(bx0, q[0]); bx1 = Math.max(bx1, q[0]); bz0 = Math.min(bz0, q[1]); bz1 = Math.max(bz1, q[1]); }
        for (let gx = Math.max(0, Math.floor((bx0 - x0) / C)); gx <= Math.min(W - 1, Math.floor((bx1 - x0) / C)); gx++) for (let gz = Math.max(0, Math.floor((bz0 - z0) / C)); gz <= Math.min(H - 1, Math.floor((bz1 - z0) / C)); gz++) { const m = gz * W + gx; if (G[m] || !inside(x0 + (gx + 0.5) * C, z0 + (gz + 0.5) * C, r.poly)) continue; free++; if (seen[m]) got++; }
        // (a fifth of a square metre to stand on in it, and none of it come to)
        if (free > 20) { rooms++; if (!got) lost.push(`${name} storey ${s} ${r.kind} ${r.id}`); }
      }
    };
    for (const [i, j, these] of [[8, 10, [141, 144, 235, 316, 92, 313, 82, 124, 265]], [4, 5, [187]], [5, 6, [16]], [5, 4, [196]]] as const) {
      const l = planned(i, j).local, picked = new Set<number>(these);
      let n = 0;
      l.forEach((q, k) => { if (q.plan?.enter && q.plan.kind === "villa" && n++ % 7 === 0) picked.add(k); });
      for (const k of picked) { const p = l[k]?.plan; if (p?.enter) for (let s = 0; s < Math.min(3, p.core ? p.levels : 1); s++) walk(p, s, `${i}_${j} #${k}`); }
    }
    expect(storeys).toBeGreaterThan(150);
    expect(rooms).toBeGreaterThan(2000);
    expect(lost, "rooms nobody can walk into").toEqual([]);
  }, 240_000);

  it("have a rail at the top of the stairs, across the half of the well with no way down", () => {
    let n = 0;
    for (const [i, j] of [[9, 6], [4, 3]] as const) planned(i, j).local.forEach(({ plan: p }, k) => {
      if (k % 15 || !p?.enter || !p.core) return;
      const s = p.tower ? p.levels : p.levels - 1, b = buildStorey(p, s, 0, 0, false);
      if (!b || s < 1) return;
      n++;
      const q = p.core.stair, z = q.z1 - LANDING - 0.03, [x, y] = fromFrame(p.frame, (q.x0 + 0.08 + (q.x0 + q.x1) / 2) / 2, z), floor = floorY(p, s);
      const there = [...Array(b.boxes.length / 7).keys()].some(e => Math.hypot(b.boxes[e * 7]! - x, b.boxes[e * 7 + 2]! - y) < 0.05 && Math.abs(b.boxes[e * 7 + 1]! + b.boxes[e * 7 + 4]! - floor - 1.05) < 0.02);
      expect(there, `${p.kind} ${k} of ${i}_${j}`).toBe(true);
    });
    expect(n).toBeGreaterThan(30);
  }, 60000);

  it("open a gate for the car you're driving, and never shut one through a car", () => {
    let id = 0;
    const live = new Set<number>(), doors = new Doors({ addBox: () => { live.add(++id); return id; }, remove: (b: never) => { live.delete(b); } }, false);
    const gate = doors.add({ x: 0, y: 0, z: 0, nx: 0, nz: 1, w: 4.6, h: 2.6, leaf: "gate", pair: true, auto: false, into: "hall", outer: true, shop: null, seed: 1 });
    const car = (z: number, driven: boolean, yaw = 0) => ({ x: 0, y: 0, z, yaw, length: 4.9, width: 1.95, driven }), run = (secs: number, cars: ReturnType<typeof car>[]) => { for (let k = 0; k < secs * 60; k++) doors.update(1 / 60, [], cars); };
    run(1, [car(30, true)]);
    expect(gate.body, "shut, and solid").not.toBeNull();
    // driven up to it: it opens before you're at it
    run(2, [car(7.5, true)]);
    expect(gate.at).toBe(1);
    expect(gate.body).toBeNull();
    // left standing in it, for as long as you like
    run(30, [car(0.5, false)]);
    expect(gate.at).toBe(1);
    expect(live.size).toBe(0);
    // driven off: it shuts
    run(12, [car(40, true)]);
    expect(gate.at).toBe(0);
    expect(gate.body).not.toBeNull();
    // somebody else's, parked by it: it stays shut; driven past along the street: it stays shut
    run(4, [car(4, false), car(3, false, Math.PI / 2)]);
    expect(gate.at).toBe(0);
    // put there with a car already standing in it (you've turned in and got out): never solid through it, it opens for it
    const late = doors.add({ x: 50, y: 0, z: 0, nx: 0, nz: 1, w: 4.6, h: 2.6, leaf: "gate", pair: true, auto: false, into: "hall", outer: true, shop: null, seed: 1 }), there = { ...car(1.2, false), x: 50 };
    expect(late.body).toBeNull();
    for (let k = 0; k < 600; k++) { doors.update(1 / 60, [], [there]); expect(late.body).toBeNull(); }
    expect(late.at).toBe(1);
    // (and somebody standing in one, on foot)
    const third = doors.add({ x: 90, y: 0, z: 0, nx: 0, nz: 1, w: 1.15, h: 2.3, leaf: "gate", pair: false, auto: false, into: "hall", outer: true, shop: null, seed: 1 });
    for (let k = 0; k < 60; k++) { doors.update(1 / 60, [{ x: 90, y: 0, z: 0.2 }]); expect(third.body).toBeNull(); }
    for (let k = 0; k < 3; k++) doors.update(1 / 60, [{ x: 90, y: 0, z: 0.8 }]);
    expect(third.body, "solid once they're out of it").not.toBeNull();
    doors.dispose();
  });

  it("open the gate you turn in at, at the wheel: that house and no other, and none as you drive by", async () => {
    const world = await PhysicsWorld.create(), t = planned(9, 6), at = t.local.findIndex((l, k) => k > 20 && l.plan?.enter && l.plan.kind === "villa" && !!gatesOf(l.plan)?.car), w = new WalkWorld(world, t, at, { near: 17 }), D = w.drawn.doors, H = w.drawn.homes;
    let g = -1;
    for (let k = 0; k < D.length; k += DOOR.SIZE) if (D[k + DOOR.kind] === -2 && H[D[k]! * HOME.SIZE + HOME.index] === at) g = k;
    expect(g).toBeGreaterThanOrEqual(0);
    const [gx, gy, gz, nx, nz] = [D[g + 2]!, D[g + 3]!, D[g + 4]!, D[g + 5]!, D[g + 6]!], me = { x: 0, y: gy, z: 0 };
    // (along the street, `v` m/s; or straight at the gate)
    const drive = async (from: [number, number], dir: [number, number], v: number, secs: number): Promise<number> => {
      let most = 0;
      for (let k = 0; k < secs * 60; k++) {
        me.x = from[0] + dir[0] * v * k / 60; me.z = from[1] + dir[1] * v * k / 60;
        w.rooms.update(1 / 60, me, { x: dir[0], z: dir[1] }, false, 0, [], [{ ...me, yaw: Math.atan2(dir[0], dir[1]), length: 4.9, width: 1.95, driven: true }]);
        if (k % 3 === 0) await new Promise(r => setTimeout(r, 0));
        most = Math.max(most, w.rooms.stats.open);
      }
      return most;
    };
    expect(await drive([gx + nx * 5 - nz * 60, gz + nz * 5 + nx * 60], [nz, -nx], 14, 8), "driving by").toBe(0);
    expect(await drive([gx + nx * 22, gz + nz * 22], [-nx, -nz], 3.5, 4.4), "turning in").toBe(1);
    const gate = [...w.rooms.doors.all].find(d => d.leaf === "gate" && Math.hypot(d.x - gx, d.z - gz) < 0.1)!;
    expect(w.rooms.list.length).toBe(1);
    expect(gate.want, "open before you're at it").toBe(1);
    expect(gate.body).toBeNull();
    w.dispose(); world.dispose();
  }, 60000);

  it("settle with three homes' gates in reach of a phone's two places: the car's own opens and stays, no swapping about", async () => {
    const t = planned(-15, 10), dr = drawArrays(t.tile, t.bt, { ...env, mobile: true }, 0), H = dr.homes, D = dr.doors, gates: number[] = [];
    for (let k = 0; k < D.length; k += DOOR.SIZE) if (D[k + DOOR.kind] === -2) gates.push(k);
    // (a car stood 5 m before a gate, two other homes' gates within 15 m of it)
    const at = (k: number): [number, number] => [D[k + DOOR.x]! + D[k + DOOR.nx]! * 5, D[k + DOOR.z]! + D[k + DOOR.nz]! * 5];
    const homes = (k: number) => new Set(gates.filter(q => Math.hypot(D[q + DOOR.x]! - at(k)[0], D[q + DOOR.z]! - at(k)[1]) < 14).map(q => D[q]!)).size;
    const busy = gates.filter(k => homes(k) >= 3).slice(0, 6);
    expect(busy.length).toBeGreaterThan(2);
    for (const g of busy) {
      let clock = 0, swaps = 0;
      const wait: { at: number; go: () => void }[] = [], parts = new Map<string, unknown>();
      const world = {
        *homeTiles() { yield { i: -15, j: 10, dist: 0, homes: H, doors: D }; },
        setOpen: (_i: number, _j: number, _r: number, open: boolean) => { if (open) swaps++; return true; },
        // (a worker that takes 0.3 s)
        buildOpen: (_i: number, _j: number, k: number, q: { shell: boolean; storeys: number[]; focus: number }) => new Promise(done => wait.push({ at: clock + 0.3, go: () => {
          const pl = t.local[k]!.plan!, key = `${k}|${q.focus}|${q.shell}|${q.storeys}`;
          if (!parts.has(key)) parts.set(key, { shell: q.shell ? buildShell(pl, -15 * TILE, 10 * TILE) : null, storeys: q.storeys.map(n => buildStorey(pl, n, -15 * TILE, 10 * TILE, true, q.focus)).filter(b => !!b), ms: 0 });
          done(parts.get(key));
        } })),
      };
      const rooms = new RealInteriors({ scene: null as never, world: world as never, physics: { addBox: () => ({}), addBoxes: () => ({}), addMesh: () => ({}), remove() {} } as never, mobile: true, bare: true, budget: 1e9 } as never);
      const [x, z] = at(g), me = { x, y: D[g + DOOR.y]!, z }, dir = { x: -D[g + DOOR.nx]!, z: -D[g + DOOR.nz]! };
      for (let k = 0; k < 60 * 12; k++) {
        clock += 1 / 60;
        for (const e of wait.splice(0)) if (e.at <= clock) e.go(); else wait.push(e);
        rooms.update(1 / 60, me, dir, false, 0, [], [{ ...me, yaw: Math.atan2(dir.x, dir.z), length: 4.9, width: 1.95, driven: true }]);
        await new Promise(r => setImmediate(r));
      }
      expect(swaps, "homes opened in 12 s of standing still").toBeLessThan(5);
      const mine = [...rooms.doors.all].find(d => d.leaf === "gate" && Math.hypot(d.x - D[g + DOOR.x]!, d.z - D[g + DOOR.z]!) < 0.1);
      expect(mine?.want, "the gate before the car").toBe(1);
      rooms.dispose();
    }
  }, 120000);

  it("have shops only on a street, on the side that looks at it", () => {
    let given = 0, marked = 0, blind = 0, camps = 0;
    for (const [i, j] of [[8, 4], [4, 3], [5, 4], [0, 0], [-1, -1], [-3, 12], [-54, -37], [-54, -36]] as const) {
      const t = planned(i, j), road = roadFinder(t.tile);
      t.local.forEach(({ plan: p }, k) => {
        if (p?.kind !== "commercial" || !p.shops.length) return;
        if (i === -54) camps++;
        const sees = (e: number): boolean => { const a = p.ring[e]!, b = p.ring[(e + 1) % p.ring.length]!, n = edgeNormal(p.ring, e); for (const s of [0.1, 0.2, 0.5, 0.8, 0.9]) for (let o = 0; o <= 25; o++) if (road.gap(a[0] + (b[0] - a[0]) * s + n[0] * o + i * TILE, a[1] + (b[1] - a[1]) * s + n[1] * o + j * TILE) < 0.6) return true; return false; };
        if (!(p.b.flags & 16)) { given++; expect(sees(p.front), `block ${k} of ${i}_${j}: ${p.shops.length} shops looking at no street`).toBe(true); return; }
        // (the map's own: some have none by them at all; but not on the wrong side)
        marked++;
        if (!sees(p.front) && p.ring.some((_, e) => edgeLength(p.ring, e) > 8 && sees(e))) blind++;
      });
    }
    expect(given).toBeGreaterThan(30);
    expect(blind / marked).toBeLessThan(0.02);
    expect(camps, "shops in a camp in the desert").toBe(0);
  }, 60000);

  it("have names that aren't somebody's", () => {
    for (const s of SIGNS) expect(/aseel|house of oud|yasmin|shifa|الأصيل|الياسمين|الشفاء/i.test(`${s.en} ${s.ar}`), s.en).toBe(false);
  });
});

describe("the outsides", () => {
  // Jabriya, a suburb of villas, Hawalli
  const drawn = [[5, 6], [-15, 10], [4, 3]].map(([i, j]) => { const t = planned(i!, j!), roads = unpackRoads(packRoads(t.tile as never)); return { i: i!, j: j!, t, a: drawArrays(t.tile, t.bt, env, 0, roads) }; });

  it("keep their steps, porches and shades in their yards, and no car's parked in them or right before a door", () => {
    let cars = 0;
    for (const { i, j, t, a } of drawn) {
      const own: number[][] = [];
      for (let k = 0; k < a.boxOf.length; k++) if (!a.boxOf[k]) own.push([...a.boxes.subarray(k * 7, k * 7 + 7)]);
      const cell = new Map<string, number[][]>(), key = (x: number, z: number) => `${Math.floor(x / 16)}_${Math.floor(z / 16)}`;
      for (const b of own) { const k = key(b[0]!, b[2]!); (cell.get(k) ?? cell.set(k, []).get(k)!).push(b); }
      const near = (x: number, z: number): number[][] => [-16, 0, 16].flatMap(d => [-16, 0, 16].flatMap(e => cell.get(key(x + d, z + e)) ?? []));
      for (const c of a.spots.cars) {
        cars++;
        for (const b of near(c.x, c.z)) if (Math.hypot(b[0]! - c.x, b[2]! - c.z) > 0.1 && b[3]! < 6 && b[5]! < 6) expect(rectsMeet(c.x, c.z, 0.95, 2.5, c.yaw, b[0]!, b[2]!, b[3]!, b[5]!, b[6]!), `a car at ${c.x.toFixed(1)}, ${c.z.toFixed(1)} in ${i}_${j}`).toBe(false);
      }
      t.local.forEach(({ plan: p }, k) => {
        if (!p?.enter || p.kind !== "villa" || !p.lot) return;
        const d = outerDoors(p)[0]!, yard = yardAt(p, d), porch = porchOf(p, d);
        if (yard < 19 && porch.deep > 0) expect(porch.deep, `villa ${k} of ${i}_${j}: its porch, a yard of ${yard.toFixed(2)}`).toBeLessThan(yard + 0.05);
        // (on its lot's line: no yard, not a deep one)
        if (distToRing(d.x, d.z, p.lot) < 0.05) expect(yard).toBeLessThan(0.1);
        if (!gatesOf(p)) return;
        for (const b of near(d.x + i * TILE, d.z + j * TILE)) {
          const dx = b[0]! - d.x - i * TILE, dz = b[2]! - d.z - j * TILE, top = b[1]! + b[4]!;
          if (Math.hypot(dx, dz) > 3 || top > p.f0 || top < p.f0 - 1.2 || Math.abs(b[6]! - Math.atan2(d.nx, d.nz)) > 0.01) continue;
          expect(dx * d.nx + dz * d.nz + b[5]!, `villa ${k} of ${i}_${j}: its steps, a yard of ${yard.toFixed(2)}`).toBeLessThan(yard + 0.02);
        }
      });
    }
    expect(cars).toBeGreaterThan(1500);
  }, 120000);

  it("have their lift rooms inside their walls", () => {
    let n = 0;
    for (const { p, k } of drawn[2]!.t.local.map((l, k) => ({ p: l.plan, k }))) {
      if (p?.kind !== "apartment") continue;
      const r = liftRoom(p);
      if (!r) continue;
      n++;
      for (const a of [-0.5, 0.5]) for (const b of [-0.5, 0.5]) { const c = Math.cos(r.yaw), s = Math.sin(r.yaw), x = r.x + a * r.w * c + b * r.d * s, z = r.z - a * r.w * s + b * r.d * c; expect(inside(x, z, p.ring), `block ${k}`).toBe(true); }
    }
    expect(n).toBeGreaterThan(150);
  });

  it("lie in planes of their own: nothing flat in two colours at one height", () => {
    const clash: string[] = [];
    for (const { i, j, a } of drawn.slice(0, 2)) {
      const m = a.mesh!, cells = new Map<string, number[]>(), up: number[] = [];
      for (let k = 0; k < m.idx.length; k += 3) {
        const q = [m.idx[k]!, m.idx[k + 1]!, m.idx[k + 2]!] as const;
        if (m.nor[q[0] * 3 + 1]! < 120) continue;
        const x = (m.pos[q[0] * 3]! + m.pos[q[1] * 3]! + m.pos[q[2] * 3]!) / 3, z = (m.pos[q[0] * 3 + 2]! + m.pos[q[1] * 3 + 2]! + m.pos[q[2] * 3 + 2]!) / 3;
        up.push(k);
        const key = `${Math.floor(x / 12)}_${Math.floor(z / 12)}`;
        (cells.get(key) ?? cells.set(key, []).get(key)!).push(k);
      }
      const P = (k: number, c: number): [number, number, number] => { const v = m.idx[k + c]! * 3; return [m.pos[v]!, m.pos[v + 1]!, m.pos[v + 2]!]; };
      const paint = (k: number): string => { const v = m.idx[k]!; return `${m.col[v * 3]},${m.col[v * 3 + 1]},${m.col[v * 3 + 2]},${m.mat[v * 4]}`; };
      const on = (x: number, z: number, k: number): number | null => {
        const [A, B, C] = [P(k, 0), P(k, 1), P(k, 2)], D = (B[2] - C[2]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[2] - C[2]);
        if (Math.abs(D) < 1e-6) return null;
        const u = ((B[2] - C[2]) * (x - C[0]) + (C[0] - B[0]) * (z - C[2])) / D, v = ((C[2] - A[2]) * (x - C[0]) + (A[0] - C[0]) * (z - C[2])) / D;
        return u > 0.02 && v > 0.02 && u + v < 0.98 ? u * A[1] + v * B[1] + (1 - u - v) * C[1] : null;
      };
      for (const k of up) {
        const [A, B, C] = [P(k, 0), P(k, 1), P(k, 2)], x = (A[0] + B[0] + C[0]) / 3, z = (A[2] + B[2] + C[2]) / 3, y = (A[1] + B[1] + C[1]) / 3;
        if (Math.abs((B[0] - A[0]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[0] - A[0])) < 0.1) continue;
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const o of cells.get(`${Math.floor(x / 12) + dx}_${Math.floor(z / 12) + dz}`) ?? []) {
          if (o === k || paint(o) === paint(k)) continue;
          const h = on(x, z, o);
          if (h !== null && Math.abs(h - y) < 0.003) clash.push(`${i}_${j} at ${x.toFixed(1)}, ${y.toFixed(2)}, ${z.toFixed(1)}`);
        }
      }
    }
    expect(clash.length, clash.slice(0, 8).join("; ")).toBe(0);
  }, 120000);

  it("have gates in their walls you'd walk through without turning sideways: as wide as the front door, clear between the posts", () => {
    let seen = 0;
    for (const { t, i, j, a } of drawn.slice(0, 2)) t.local.forEach(({ plan: p }, k) => {
      const G = p?.enter && p.kind === "villa" ? gatesOf(p) : null;
      if (!p || !G?.door) return;
      const A = p.lot![p.gate]!, B = p.lot![(p.gate + 1) % p.lot!.length]!, L = Math.hypot(B[0] - A[0], B[1] - A[1]), what = `villa ${k} of ${i}_${j}`;
      const u: P2 = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
      expect((G.door[1] - G.door[0]) * L, what).toBeGreaterThan(1.45);
      if (G.car) {
        expect((G.car[1] - G.car[0]) * L, `${what}: its cars'`).toBeGreaterThan(2.25);
        // (a post each between them)
        expect(Math.max(G.car[0] - G.door[1], G.door[0] - G.car[1]) * L, `${what}: between its gates`).toBeGreaterThan(2 * (POST_OUT + POST / 2));
      }
      // its lamps stand on its posts: none over an opening
      for (const [lx, , lz] of a.spots.lamps) {
        const x = lx - i * TILE - A[0], z = lz - j * TILE - A[1], s = (x * u[0] + z * u[1]) / L;
        if (Math.abs(x * u[1] - z * u[0]) > 0.05) continue;
        for (const g of [G.door, G.car]) if (g) expect(s > g[0] + 0.1 / L && s < g[1] - 0.1 / L, `${what}: a lamp in its gateway`).toBe(false);
      }
      seen++;
    });
    expect(seen).toBeGreaterThan(200);
  }, 60000);

  it("have the same gates shut and opened: each leaf's colour written down with it, its picture once over it", () => {
    let gates = 0;
    for (const { t, a } of drawn.slice(0, 2)) {
      const m = a.mesh!, D = a.doors, H = a.homes;
      for (let k = 0; k < D.length; k += DOOR.SIZE) {
        if (D[k + DOOR.kind]! >= 0) { expect(D[k + DOOR.tint]).toBe(-1); continue; }
        const row = D[k + DOOR.home]! * HOME.SIZE, p = t.local[H[row + HOME.index]!]!.plan!, first = H[row + HOME.gateFirst]!, count = H[row + HOME.gateCount]!;
        gates++;
        expect(`#${D[k + DOOR.tint]!.toString(16).padStart(6, "0")}`).toBe(p.look.gate);
        expect(count, "its leaves in the mesh").toBeGreaterThan(0);
        const w = D[k + DOOR.w]!, leaves = w > GATE_PAIR ? 2 : 1;
        // (the piece of the index that's its gates: each leaf from 0 to 1 both ways)
        let mine = 0;
        for (let q = first; q < first + count; q += 6) {
          const vs = [...new Set([...m.idx.slice(q, q + 6)])], x = vs.reduce((s, v) => s + m.pos[v * 3]!, 0) / vs.length + a.i * TILE, z = vs.reduce((s, v) => s + m.pos[v * 3 + 2]!, 0) / vs.length + a.j * TILE;
          if (Math.hypot(x - D[k + DOOR.x]!, z - D[k + DOOR.z]!) > w / 2) continue;
          mine++;
          for (const c of [0, 2]) { const l = vs.map(v => Math.round(m.wal[v * 4 + c]! / 100)); expect(Math.min(...l)).toBe(0); expect(Math.max(...l)).toBe(1); }
          for (const v of vs) { expect(m.mat[v * 4]).toBe(Layer.Gate); expect(m.mat[v * 4 + 2]).toBe(1); }
        }
        expect(mine).toBe(leaves);
      }
    }
    expect(gates).toBeGreaterThan(1000);
  }, 60000);

  it("are as high as they're mapped, a mall and a stadium too", () => {
    let n = 0;
    for (const [i, j] of [[8, 4], [7, 4], [-6, 11], [0, 0]] as const) for (const { plan: p } of planned(i, j).local) if (p && (p.kind === "mall" || p.kind === "stadium") && p.b.height > 0) { n++; expect(Math.abs(p.top - p.f0 - p.b.height), `${p.kind} of ${i}_${j}, ${p.b.height} m`).toBeLessThan(2.6); }
    expect(n).toBeGreaterThan(0);
  }, 60000);
});

describe("a phone", () => {
  it("has the phone's textures, whatever asks for the first of them", async () => {
    vi.resetModules();
    const ctx: unknown = new Proxy(() => {}, { get: (_, k) => (k === "getImageData" ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : k === "measureText" ? () => ({ width: 10 }) : ctx), apply: () => ctx, set: () => true });
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) });
    vi.useFakeTimers();
    try {
      const THREE = await import("three"), { RealWorld } = await import("../src/world/real/RealWorld"), { InlineBuilder } = await import("../src/world/real/builder"), M = await import("../src/world/real/blocks/material");
      const none = () => ({}), physics = { addHeightField: none, addMesh: none, addBoxes: none, remove() {} };
      void new RealWorld({ scene: new THREE.Scene(), physics: physics as never, renderer: null, mobile: true, source: { index: { tiles: [], ground: [], terrain: { x0: 0, z0: 0, cell: 1000, n: 2, m: 2 } }, overview: null, bare: () => 0, grid: { heightAt: () => 0 } } as never, builder: new InlineBuilder(() => 0) });
      const t = M.buildingTextures();
      expect((t.surf.image as { width: number }).width).toBe(256);
      expect((t.signs.image as { width: number }).width).toBe(1024);
    } finally { vi.useRealTimers(); vi.unstubAllGlobals(); vi.resetModules(); }
  });
});
