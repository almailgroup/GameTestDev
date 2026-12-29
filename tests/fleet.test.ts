import * as THREE from "three";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BoatModel } from "../src/engine/boat/BoatModel";
import { BOATS } from "../src/engine/boat/boats";
import { crewOf } from "../src/playground/sea/crew";
import { Gulls } from "../src/playground/sea/Gulls";
import { course, Pilot, type Thing } from "../src/playground/sea/pilot";
import { waveAt } from "../src/world/kuwait/waves";
import { isOut, LANES, Round } from "../src/world/real/sea/lanes";
import { BERTHS } from "../src/world/real/sea/moorings";
import { decodeShore } from "../src/world/real/shore";
import { allSites } from "../src/world/real/sites";
import { TerrainGrid } from "../src/world/real/tiles";

const DIR = "public/assets/real/", index = JSON.parse(readFileSync(DIR + "index.json", "utf8")), grid = TerrainGrid.fromBytes(index.terrain, readFileSync(DIR + "terrain.bin")), map = JSON.parse(readFileSync(DIR + "map.json", "utf8")) as { land: (number[] | number[][])[] }, shore = decodeShore(readFileSync(DIR + "shore.bin"));
const lane = (id: string, errand: string) => LANES.find(l => l.id === id && l.errand === errand)!;
/** every stretch of the coast, the breakwaters and the piers */
const HARD = (() => { const out: number[][] = [], add = (r: readonly (number | readonly number[])[], shut: boolean) => { const p: number[][] = []; if (typeof r[0] === "number") for (let i = 0; i < r.length; i += 2) p.push([r[i] as number, r[i + 1] as number]); else for (const q of r as number[][]) p.push(q); for (let i = shut ? 0 : 1; i < p.length; i++) { const a = p[(i || p.length) - 1]!, b = p[i]!; out.push([a[0]!, a[1]!, b[0]!, b[1]!]); } }; for (const r of map.land) add(r, true); for (const p of shore.piers) add(p.pts, false); for (const m of (shore as { moles?: { pts: number[][] }[] }).moles ?? []) add(m.pts, false); return out; })();
const clear = (x: number, z: number): number => { let d = 1e9; for (const [ax, az, bx, bz] of HARD as [number, number, number, number][]) { if (Math.min(ax, bx) - x > 700 || x - Math.max(ax, bx) > 700 || Math.min(az, bz) - z > 700 || z - Math.max(az, bz) > 700) continue; const ux = bx - ax, uz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1))); d = Math.min(d, Math.hypot(ax + ux * t - x, az + uz * t - z)); } return d; };

describe("the rounds of the boats that go about by themselves", () => {
  it("keep to open water, deep enough, clear of the coast, the piers, what's built over the sea and the boats that lie there", () => {
    const sites = allSites([], index.borders), q = { x: 0, z: 0, yaw: 0 };
    for (const l of LANES) {
      const r = new Round(l.by), lies = l.errand === "anchor", least = lies ? 24 : 75; for (let s = 0; s <= r.length; s += 24) {
        r.at(s, q); const at = `${l.id} ${l.errand} at ${q.x | 0}, ${q.z | 0}`; expect(-grid.heightAt(q.x, q.z), `${at}: deep`).toBeGreaterThan(BOATS[l.kind].draft + (lies ? 2 : 3.5)); expect(clear(q.x, q.z), `${at}: the coast`).toBeGreaterThan(least);
        for (const b of BERTHS) expect(Math.hypot(b.x - q.x, b.z - q.z), `${at}: ${b.id}`).toBeGreaterThan(lies ? 24 : 80); for (const w of sites) if (w.kind !== "island") expect(Math.hypot(w.x - q.x, w.z - q.z), `${at}: ${w.id}`).toBeGreaterThan(120); if (!r.length) break;
      }
    }
  });
  it("are smooth, closed, and the same length however they're walked", () => { const r = new Round(lane("bay", "trip").by), a = { x: 0, z: 0, yaw: 0 }, b = { x: 0, z: 0, yaw: 0 }; let sum = 0; for (let s = 0; s < r.length; s += 5) { r.at(s, a); r.at(s + 5, b); const d = Math.hypot(b.x - a.x, b.z - a.z); expect(d).toBeLessThan(5.02); expect(Math.abs(Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw)))).toBeLessThan(0.35); sum += d; } expect(sum / r.length).toBeCloseTo(1, 1); r.at(0, a); r.at(r.length, b); expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(0.1); });
  it("are sailed when they would be: fishermen early, families and jet skis most of all at the weekend, few in a storm", () => {
    const count = (h: number, w: boolean, rough = false, errand?: string) => { let n = 0; for (let d = 0; d < 20; d++) for (const l of LANES) if ((!errand || l.errand === errand) && isOut(l, d, h, w, rough)) n++; return n / 20; };
    expect(count(6, false, false, "dhow")).toBeGreaterThan(6); expect(count(6, false, false, "ski")).toBe(0); expect(count(16, true, false, "ski")).toBeGreaterThan(count(16, false, false, "ski") * 1.6); expect(count(16, true, false, "trip")).toBeGreaterThanOrEqual(count(11, false, false, "trip") * 1.5);
    expect(count(23, true, false, "trip")).toBe(0); expect(count(23, true, false, "dhow")).toBeGreaterThan(1); expect(count(13, true, true)).toBeLessThan(5); expect(count(13, false)).toBeLessThan(count(16, true));
  });
});

/** some boats at sea on their own water for so long; how near each ever came to another, hull to hull as circles */
function sail(who: { id: string; errand: string; x: number; z: number; yaw: number; v: number }[], secs: number, more: (t: number) => Thing[] = () => [], each?: (t: number, i: number, m: BoatModel) => void): { near: number; off: number; jerk: number; thing: number } {
  let clock = 0; const water = { surface: (x: number, z: number) => waveAt(x, z, clock, 1), bed: () => -9 }, all = who.map(w => { const l = lane(w.id, w.errand), s = BOATS[l.kind], m = new BoatModel(s, water), r = new Round(l.by), p = new Pilot(l, r, s, 0); m.put(w.x, w.z, w.yaw); m.vel.set(Math.sin(w.yaw) * w.v, 0, Math.cos(w.yaw) * w.v); m.running = true; p.takeOver(w.v); let best = 1e9; const q = { x: 0, z: 0, yaw: 0 }; for (let k = 0; k < r.length; k += 6) { r.at(k, q); const d = Math.hypot(q.x - w.x, q.z - w.z); if (d < best) { best = d; p.s = k; } } return { m, p, s, was: w.v }; });
  let near = 1e9, off = 0, jerk = 0, thing = 1e9; const dt = 1 / 60; for (let t = 0; t < secs; t += dt) {
    const out = more(t); for (const [i, b] of all.entries()) { b.p.steer(dt, b.m.pos.x, b.m.pos.z, b.m.yaw, b.m.ahead, () => [...all.filter(q => q !== b).map(q => ({ x: q.m.pos.x, z: q.m.pos.z, vx: q.m.vel.x, vz: q.m.vel.z, r: q.s.length / 2 })), ...out]); b.p.helm(dt, b.m.yaw, b.m.ahead, b.m.turning, b.m.helm); off = Math.max(off, b.p.off.d); each?.(t, i, b.m); for (const q of out) thing = Math.min(thing, Math.hypot(q.x - b.m.pos.x, q.z - b.m.pos.z) - q.r - b.s.length / 2); }
    const c0 = clock; for (const b of all) { clock = c0; b.m.update(dt, () => { clock += 1 / 120; }); jerk = Math.max(jerk, Math.abs(b.m.speed - b.was) / dt); b.was = b.m.speed; } clock = c0 + dt;
    for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) near = Math.min(near, all[i]!.m.pos.distanceTo(all[j]!.m.pos) - (all[i]!.s.length + all[j]!.s.length) / 2);
  } return { near, off, jerk, thing };
}
const on = (id: string, errand: string, k: number, back = false) => { const l = lane(id, errand), r = new Round(l.by), q = { x: 0, z: 0, yaw: 0 }; r.at(k * r.length, q); return { id, errand, x: q.x, z: q.z, yaw: q.yaw + (back ? Math.PI : 0), v: l.pace * 0.9 }; };

describe("whoever steers them", () => {
  it("goes round the round, each kind of boat, at its pace, without a jolt", () => {
    for (const [id, e] of [["bay", "trip"], ["towers", "ski"], ["bay", "dhow"], ["bay", "lines"]] as const) { const v: number[] = [], r = sail([on(id, e, 0.12)], 70, undefined, (t, _i, m) => { if (t > 20) v.push(m.ahead); }); expect(r.off, `${id} ${e}: off its round`).toBeLessThan(16); expect(r.jerk, `${id} ${e}`).toBeLessThan(6); const mean = v.reduce((a, b) => a + b, 0) / v.length; if (e !== "dhow") expect(mean, `${id} ${e}: pace`).toBeGreaterThan(lane(id, e).pace * 0.6); }
  });
  it("lies where it lies a while, and goes on", () => {
    const l = lane("bay", "lines"), s = BOATS.skiff, m = new BoatModel(s, { surface: () => 0, bed: () => -9 }), r = new Round(l.by), p = new Pilot(l, r, s, 0.28), q = { x: 0, z: 0, yaw: 0 }; r.at(p.s, q); m.put(q.x, q.z, q.yaw); m.running = true; let slow = 0, went = 0; for (let t = 0; t < 260; t += 1 / 30) { p.steer(1 / 30, m.pos.x, m.pos.z, m.yaw, m.ahead, () => []); p.helm(1 / 30, m.yaw, m.ahead, m.turning, m.helm); m.update(1 / 30); if (m.speed < 0.6) slow += 1 / 30; else if (slow > 100) went += 1 / 30; } expect(slow).toBeGreaterThan(110); expect(went).toBeGreaterThan(20);
  });
  it("passes others clear: two meeting head on, one lying across the way, and one that cuts across at speed", () => {
    const a = on("bay", "trip", 0.3), f = { x: Math.sin(a.yaw), z: Math.cos(a.yaw) };
    expect(sail([a, { ...a, x: a.x + f.x * 240, z: a.z + f.z * 240, yaw: a.yaw + Math.PI }], 26).near).toBeGreaterThan(5);
    const still = sail([a], 30, () => [{ x: a.x + f.x * 150, z: a.z + f.z * 150, vx: 0, vz: 0, r: 4 }]); expect(still.thing).toBeGreaterThan(4);
    const side = { x: f.z, z: -f.x }; expect(sail([a], 20, t => [{ x: a.x + f.x * 100 + side.x * (170 - 18 * t), z: a.z + f.z * 100 + side.z * (170 - 18 * t), vx: -side.x * 18, vz: -side.z * 18, r: 8 }]).thing).toBeGreaterThan(1);
  });
  it("keeps to the way it picked, all being well: nothing about, straight on", () => { const out = { yaw: 0, speed: 0, pick: 0 }; course({ x: 0, z: 0, yaw: 0, v: 10, r: 3, turn: 0.6, slow: 2 }, { yaw: 0.1, speed: 10 }, 0, [], () => 0, 30, out); expect(out).toEqual({ yaw: 0.1, speed: 10, pick: 0 }); course({ x: 0, z: 0, yaw: 0, v: 10, r: 3, turn: 0.6, slow: 2 }, { yaw: 0, speed: 10 }, 0, [{ x: 0, z: 90, vx: 0, vz: 0, r: 4 }], () => 0, 60, out); expect(out.yaw).toBeLessThan(0); expect(out.speed).toBeGreaterThan(4); });
});

describe("who's aboard", () => {
  it("one at the helm, everyone in a place of their own, no two crews alike, others another day", () => {
    const say = (id: string, d: number) => LANES.filter(l => l.id + l.errand === id).map(l => crewOf(l, d, false).map(m => `${m.params.look.wear!.dress}${m.params.height}`).join())[0]!; const seen = new Set<string>();
    for (const l of LANES) { const c = crewOf(l, 3, false); expect(c[0]!.place.how, l.id).toBe("helm"); expect(c.length).toBeGreaterThan(l.kind === "jetski" ? 0 : 1); const at = c.map(m => m.place.at.join()); expect(new Set(at).size, l.id).toBe(at.length); const k = say(l.id + l.errand, 3); if (l.kind !== "jetski") expect(seen.has(k), l.id).toBe(false); seen.add(k); }
    expect(say("baytrip", 3)).not.toBe(say("baytrip", 4)); expect(say("baydhow", 3)).toBe(say("baydhow", 3));
  });
});

describe("the gulls behind a dhow", () => {
  it("fly after it, clear of the water, its mast and each other, leaning into turns with no jerk; go off when it's gone, and none by night", () => {
    let t = 0; const sea = (x: number, z: number) => waveAt(x, z, t, 1), g = new Gulls(new THREE.Scene(), sea, false), at = new THREE.Vector3(), to = { at, yaw: 0.6, v: 3.6 }, key = {}, eye = new THREE.Vector3(30, 5, 0), dt = 1 / 60, was = new Map<object, THREE.Vector3>(); let far = 0, low = 1e9, jerk = 0, hit = 1e9, slow = 1e9, on = 0, lean = 0, inMast = 1e9;
    const step = (fed: boolean, day = true): void => { t += dt; to.v = t > 70 ? 0 : 3.6; at.x += Math.sin(0.6) * to.v * dt; at.z += Math.cos(0.6) * to.v * dt; eye.set(at.x + 30, 5, at.z); at.y = sea(at.x, at.z); g.update(dt, fed ? [{ key, to }] : [], eye, day); };
    for (let i = 0; i < 60 * 130; i++) { step(true); const l = g.flocks[0]!.gulls.filter(q => q.here); on = l.length; for (const q of l) { const w = was.get(q); if (w) jerk = Math.max(jerk, w.distanceTo(q.vel) / dt); was.set(q, (w ?? new THREE.Vector3()).copy(q.vel)); lean = Math.max(lean, Math.abs(q.lean)); if (t < 45) continue; far = Math.max(far, q.at.distanceTo(at)); low = Math.min(low, q.at.y - sea(q.at.x, q.at.z)); slow = Math.min(slow, Math.hypot(q.vel.x, q.vel.z)); if (Math.hypot(q.at.x - at.x, q.at.z - at.z) < 1.5) inMast = Math.min(inMast, q.at.y - at.y); for (const o of l) if (o !== q) hit = Math.min(hit, o.at.distanceTo(q.at)); } }
    expect(on).toBe(13); expect(far).toBeLessThan(75); expect(low).toBeGreaterThan(0.1); expect(jerk).toBeLessThan(26); expect(slow).toBeGreaterThan(4); expect(lean).toBeLessThan(1.15); expect(inMast).toBeGreaterThan(9.4); expect(hit).toBeGreaterThan(0.25);
    for (let i = 0; i < 60 * 70; i++) step(false); expect(g.flocks[0]!.gulls.some(q => q.here)).toBe(false); expect(g.mesh.visible).toBe(false); for (let i = 0; i < 300; i++) step(true, false); expect(g.mesh.visible).toBe(false);
  });
});
