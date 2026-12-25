import { describe, expect, it } from "vitest";
import { drawArrays } from "../src/world/real/blocks/draw";
import { BADGE_CELL, SHOP_TYPES, SIGN_COLS, SIGN_PAGES, SIGN_ROWS } from "../src/world/real/blocks/signs";
import { grilleOf, SPEC, SPECS, SPEC_NAMES, windowHash } from "../src/world/real/blocks/specs";
import { TILE } from "../src/world/real/geo";
import { buildStorey, shapeOf } from "../src/world/real/interiors/build";
import { furnish, homeFor } from "../src/world/real/interiors/furnish";
import { sofa, palette } from "../src/world/real/interiors/items";
import { layoutStorey } from "../src/world/real/interiors/layout";
import { Mesher } from "../src/world/real/interiors/mesher";
import { env, planned } from "./helpers/rooms";

/** How the city's ordinary buildings are dressed, and what that may cost: shutters, grilles, awnings, what's on a room's walls. */
const verts = (i: number, j: number, lod: 0 | 1 | 2, mobile = false): number => { const t = planned(i, j); return (drawArrays(t.tile, t.bt, { ...env, mobile }, lod).mesh?.pos.length ?? 0) / 3; };

describe("a facade's dressing", () => {
  it("has every trade's badge in the signs' picture", () => {
    expect(BADGE_CELL + SHOP_TYPES.length).toBeLessThanOrEqual(SIGN_COLS * SIGN_ROWS * SIGN_PAGES);
  });

  it("lets some of the shutters down, and those windows show nothing else", () => {
    const n = 4000, all = Array.from({ length: n }, (_, k) => windowHash(k % 23, 1 + (k >> 5) % 9, k * 13 & 255, 0.3));
    expect(all.filter(h => h.down > 0).length / n).toBeGreaterThan(0.2);
    expect(all.filter(h => h.down > 0).length / n).toBeLessThan(0.4);
    for (const h of all) expect(h.down === 0 || (h.down >= 0.2 && h.down <= 1)).toBe(true);
    expect(Array.from({ length: 200 }, (_, k) => windowHash(k, 1, 7, 0).down).every(d => d === 0)).toBe(true);
    // (no grille over a storey up in the air)
    for (let spec = 0; spec < SPECS.length; spec++) for (let seed = 0; seed < 40; seed++) expect(grilleOf(spec, 2, seed), SPEC_NAMES[spec]).toBe(false);
  });

  it("has the same shutters down on a storey opened as on the building shut", () => {
    const t = planned(8, 4);
    let down = 0, seen = 0;
    for (const { plan: p } of t.local.filter(l => l.plan?.enter && l.plan.kind === "apartment").slice(0, 12)) {
      const st = layoutStorey(p!, 1), b = buildStorey(p!, 1, 8 * TILE, 4 * TILE, false);
      if (!st || !b?.outer) continue;
      const want = new Set<string>();
      p!.high.forEach((w, e) => { const sp = SPECS[w.spec]!; if (!sp.shut) return; for (const o of st.windows.filter(q => q.edge === e)) if (!o.open.balcony && !o.open.arch && windowHash(o.open.bay, 1, p!.seed, sp.shut).down > 0) want.add(`${e}:${o.open.bay}`); });
      let faces = 0;
      for (let k = 0; k < b.outer.win.length; k += 3) if (b.outer.win[k] === SPEC.slats) faces++;
      down += want.size; seen += faces / 4;
    }
    expect(down).toBeGreaterThan(10);
    expect(seen).toBe(down);
  }, 60000);

  // (what these two cost before the buildings were dressed: 9_4 115 193 and 10 408, 5_4 221 491 and 30 846)
  it("costs a dense tile no more than it did, near or far, and a phone's less", () => {
    for (const [i, j, near, far] of [[9, 4, 115193, 10408], [5, 4, 221491, 30846]] as const) {
      expect(verts(i, j, 0)).toBeLessThan(near * 1.05);
      expect(verts(i, j, 1)).toBeLessThan(far * 1.02);
      expect(verts(i, j, 0, true)).toBeLessThan(near * 0.8);
    }
  }, 60000);
});

describe("a room's dressing", () => {
  it("hangs nothing on a wall over anything else, over a window or a door", () => {
    let n = 0;
    for (const [i, j] of [[4, 3], [0, 0]] as const) for (const { plan: p } of planned(i, j).local.filter((l, k) => l.plan?.enter && k % 9 === 0).slice(0, 40)) for (const s of [0, 1]) {
      const st = layoutStorey(p!, s);
      if (!st) continue;
      for (const room of st.rooms) {
        if (room.kind === "void" || room.kind === "lift") continue;
        const f = furnish(p!, st, room, shapeOf(st, room, p!.seed), homeFor(p!, room.unit, s), false), at = `${p!.kind} ${room.kind}`;
        f.high.forEach((q, k) => {
          n++;
          expect(q.t - q.w / 2, at).toBeGreaterThan(-0.01);
          expect(q.t + q.w / 2, at).toBeLessThan(q.f.len + 0.01);
          for (const d of q.f.doors) expect(q.t + q.w / 2 <= d.t0 || q.t - q.w / 2 >= d.t1, `${at}: over a door`).toBe(true);
          for (const w of q.f.windows) expect(q.t + q.w / 2 <= w.t0 || q.t - q.w / 2 >= w.t1 || q.y0 >= w.y1 || q.y1 <= w.y0, `${at}: over a window`).toBe(true);
          for (const o of f.high.slice(k + 1)) expect(o.f !== q.f || Math.abs(o.t - q.t) >= (o.w + q.w) / 2 - 0.02 || o.y0 >= q.y1 || o.y1 <= q.y0, `${at}: two in one place`).toBe(true);
        });
      }
    }
    expect(n).toBeGreaterThan(300);
  }, 60000);

  it("gives a phone's rooms plainer things", () => {
    const P = palette(() => 0.4), size = (lite: boolean): number => { const m = new Mesher(0, 0, 1, 0, 0, 64); m.lite = lite; sofa(P, 3, () => 0.4).draw(m); return m.ni; };
    expect(size(true)).toBeLessThan(size(false) * 0.7);
    const t = planned(4, 3), p = t.local.find(l => l.plan?.enter && l.plan.kind === "apartment")!.plan!, tri = (lite: boolean): number => buildStorey(p, 1, 4 * TILE, 3 * TILE, lite)!.inner!.idx.length;
    expect(tri(true)).toBeLessThan(tri(false) * 0.95);
  });

  it("stuffs a cushion smooth: facing out all over, inside its size", () => {
    const m = new Mesher(0, 0, 1, 0, 0, 64);
    m.puff(0, 0, 0, 0.7, 0.2, 0.6, palette(() => 0.4).cloth);
    for (let k = 0; k < m.nv; k++) {
      const [x, y, z] = m.pos.subarray(k * 3, k * 3 + 3), [a, b, c] = m.nor.subarray(k * 3, k * 3 + 3);
      expect(Math.abs(x!) <= 0.3501 && Math.abs(z!) <= 0.3001 && y! > -1e-4 && y! < 0.2001).toBe(true);
      expect(Math.hypot(a!, b!, c!)).toBeGreaterThan(120);
      expect(a! * x! + b! * (y! - 0.1) + c! * z!).toBeGreaterThan(0);
    }
  });
});
