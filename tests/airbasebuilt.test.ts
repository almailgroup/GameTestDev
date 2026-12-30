/**
 * Al-Bariq Air Base as it's built (src/world/real/military/base): every part of it builds, stands inside its own area and inside the
 * fence, keeps out of the way of a jet's wings from every stand to the runway, of the roads and of the shelters' and stands' floors,
 * and doesn't cost more to draw than it may.
 */
import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { Kit, type KitSolid } from "../src/world/kit/Kit";
import { newLife } from "../src/world/kit/lib/places";
import { BEDS, LYING, SIZE } from "../src/world/real/military/base/racks";
import { BASE_BUILDERS } from "../src/world/real/military/base/builders";
import { planIn, planOut } from "../src/world/real/military/base/field";
import { BASE, GATE, ROADS, STANDS_AT, toUV, type P2 } from "../src/world/real/military/base/layout";
import { BASE_SITES } from "../src/world/real/military/base/sites";
import { resolve } from "../src/world/real/sites";
import type { SiteCtx } from "../src/world/real/siteBuilders";

// (a page's canvas, for the signs)
const ctx: unknown = new Proxy({}, { get: (_t, k) => (k === "measureText" ? (t: string) => ({ width: t.length * 20, actualBoundingBoxAscent: 20, actualBoundingBoxDescent: 5, actualBoundingBoxLeft: 0, actualBoundingBoxRight: t.length * 20 }) : k === "getImageData" ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => ctx), set: () => true });
vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }) });
interface Got { id: string; solids: (KitSolid & { u: number; v: number })[]; triangles: number; draws: number; box: THREE.Box3; ms: number; lamps: number }
const got: Got[] = BASE_SITES.map(def => {
  const site = resolve(def), solids: Got["solids"] = [], k = new Kit(site.id, s => { const [u, v] = toUV(s.x, s.z); solids.push({ ...s, u, v }); }), life = newLife(), t0 = performance.now();
  const c: SiteCtx = { site, ground: () => 0, sea: -21, coast: () => 5000, onRoad: () => false, life };
  for (const _ of k.steps(site.x, BASE.y, site.z, site.yaw, BASE_BUILDERS[site.build]!(k, c))) void _;
  const g = k.build(); g.updateMatrixWorld(true);
  let draws = 0; g.traverse(o => { if (o instanceof THREE.Mesh) draws++; });
  // (in the site's own frame)
  const box = new THREE.Box3(), p = new THREE.Vector3(); g.traverse(o => { if (!(o instanceof THREE.Mesh)) return; const a = o.geometry.getAttribute("position"); if (!a) return; for (let i = 0; i < a.count; i += 3) { p.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld); const [u, v] = toUV(p.x, p.z); box.expandByPoint(new THREE.Vector3(u, p.y - BASE.y, v)); } });
  return { id: site.id, solids, triangles: k.triangles, draws, box, ms: performance.now() - t0, lamps: life.lamps.length };
});
const all = got.flatMap(g => g.solids.map(s => ({ ...s, id: g.id })));
/** how far a point is from a solid, on the ground */
const off = (s: (typeof all)[number], [u, v]: P2): number => { const t = s.yaw - BASE.yaw, x = u - s.u, z = v - s.v, a = Math.abs(x * Math.cos(t) - z * Math.sin(t)) - s.w / 2, b = Math.abs(x * Math.sin(t) + z * Math.cos(t)) - s.d / 2; return Math.hypot(Math.max(0, a), Math.max(0, b)); };

describe("Al-Bariq as built", () => {
  it("builds every part, whole numbers all through", () => {
    for (const g of got) { expect(g.triangles, g.id).toBeGreaterThan(300); expect([...g.box.min.toArray(), ...g.box.max.toArray()].every(Number.isFinite), g.id).toBe(true); expect(g.solids.every(s => [s.x, s.z, s.w, s.d, s.y0, s.y1, s.yaw].every(Number.isFinite) && s.w > 0 && s.d > 0 && s.y1 > s.y0), g.id).toBe(true); }
  });
  it("stands in its own area", () => {
    for (const g of got) { const s = resolve(BASE_SITES.find(q => q.id === g.id)!), [u, v] = toUV(s.x, s.z), [w, d] = s.foot; expect(g.box.min.x, `${g.id} west`).toBeGreaterThan(u - w / 2 - 25); expect(g.box.max.x, `${g.id} east`).toBeLessThan(u + w / 2 + 25); expect(g.box.min.z, `${g.id} south`).toBeGreaterThan(v - d / 2 - 25); expect(g.box.max.z, `${g.id} north`).toBeLessThan(v + d / 2 + 25); }
  });
  it("keeps clear of the wings, from every stand to the runway and back", () => {
    const bad: string[] = [];
    // (a shut shelter's jet stays in it)
    for (const s of STANDS_AT) {
      if (s.shelter && !s.open) continue;
      const half = s.size === "heavy" ? 29.5 : 9.6, low = s.size === "heavy" ? 1.6 : 1.0;
      for (const [k, path] of [["out", planOut(s, "32")], ["out14", planOut(s, "14")], ["in", planIn(s, "32")]] as const) for (const p of path) for (const o of all) {
        const y0 = o.y0 - BASE.y, y1 = o.y1 - BASE.y; if (y1 < low || y0 > (s.size === "heavy" ? 17 : 6) || Math.abs(o.u - p[0]) + Math.abs(o.v - p[1]) > 150) continue;
        // (in a shelter's own mouth: between its walls)
        if (s.shelter && Math.hypot(p[0] - s.u, p[1] - s.v) < 42) { if (off(o, p) < 8) bad.push(`${s.name} ${k} ${o.id} at ${o.u | 0},${o.v | 0}`); continue; }
        if (off(o, p) < half) bad.push(`${s.name} ${k} ${o.id} at ${o.u | 0},${o.v | 0} (${off(o, p).toFixed(1)} m)`);
      }
    }
    expect([...new Set(bad)]).toEqual([]);
  });
  it("leaves the roads open", () => {
    const bad: string[] = [];
    for (const r of ROADS) for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1]!, b = r.pts[i]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let q = 0; q <= L; q += 2) { const p: P2 = [a[0] + (b[0] - a[0]) * q / L, a[1] + (b[1] - a[1]) * q / L]; if (r.name === "avenue" && p[1] > GATE.v - 30) continue; for (const o of all) if (o.y1 - BASE.y > 0.4 && o.y0 - BASE.y < 4.2 && Math.abs(o.u - p[0]) + Math.abs(o.v - p[1]) < 90 && off(o, p) < r.width / 2) bad.push(`${r.name}: ${o.id} at ${o.u | 0},${o.v | 0}`); }
    }
    expect([...new Set(bad)]).toEqual([]);
    // (a car can weave through the gate and its chicane: a lane's width free on one side or the other all the way)
    for (let v = GATE.v - 20; v < GATE.v + 120; v += 1) { const free = [-6.6, -5.4, -4.2, -3.2, 3.2, 4.2, 5.4, 6.6].filter(x => all.every(o => o.y1 - BASE.y < 0.3 || o.y0 - BASE.y > 3 || off(o, [GATE.u + x, v]) > 1.15)); expect(free.length, `at v ${v}`).toBeGreaterThan(0); }
  });
  it("lays every weapon on a rack or a trolley, none through another", () => {
    expect(LYING.length).toBeGreaterThan(90);
    for (const b of BEDS) { const mine = LYING.filter(l => l.what === b.what && Math.hypot(l.u - b.u, l.v - b.v) < b.wide); expect(mine.length, `${b.what}`).toBeGreaterThanOrEqual(b.across * b.shelves); }
    for (let i = 0; i < LYING.length; i++) for (let j = i + 1; j < LYING.length; j++) { const a = LYING[i]!, b = LYING[j]!; if (Math.abs(a.y - b.y) > 0.3 || a.turn !== b.turn) continue; const c = Math.cos(a.turn), s = Math.sin(a.turn), x = Math.abs((a.u - b.u) * c - (a.v - b.v) * s), z = Math.abs((a.u - b.u) * s + (a.v - b.v) * c); expect(x >= SIZE[a.what][1] + SIZE[b.what][1] || z >= SIZE[a.what][0] + SIZE[b.what][0], `${a.what} ${b.what}`).toBe(true); }
  });
  it("costs no more than it may", () => {
    const sum = got.reduce((s, g) => s + g.triangles, 0);
    if (process.env.SHOW) process.stdout.write(got.map(g => `${g.id.padEnd(22)} ${(g.triangles / 1000).toFixed(0).padStart(5)}k  ${String(g.draws).padStart(4)} meshes  ${String(g.solids.length).padStart(5)} solids ${String(g.lamps).padStart(4)} lamps ${g.ms.toFixed(0).padStart(5)} ms`).join("\n") + `\n${sum}\n`);
    for (const g of got) expect(g.triangles, g.id).toBeLessThan(420_000);
    expect(sum).toBeLessThan(1_900_000);
  });
});
