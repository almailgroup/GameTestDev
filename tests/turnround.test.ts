import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { AIRFIELD } from "../src/world/real/airfield/data";
import { TYPES } from "../src/world/real/airfield/fleet";
import { fits, Ops, standsOf } from "../src/world/real/airfield/ops";
import { bridges, reach, toward, type P2 } from "../src/world/real/airfield/bridges";
import { KINDS, room, SIZE, spots, standing, Turnround, Turnrounds } from "../src/world/real/airfield/turnround";
import { inPoly } from "../src/world/real/sites";

/** What's round the planes at their stands: the bridges to their doors, the ground crew's vehicles (turnround.ts). */
const random = (k: number) => () => (k = (k * 16807) % 2147483647) / 2147483647;
describe("the jet bridges", () => {
  it("reach the front door of every type that can stand there, square to it, no further than their tunnels go, and draw back clear of the plane", () => {
    expect(bridges().length).toBeGreaterThan(50);
    for (const b of bridges()) {
      const s = standsOf().find(q => q.name === b.stand)!;
      for (const { t: id } of fits(s)) {
        const t = TYPES[id], out = reach(b, t, 1), back = reach(b, t, 0), at = (r: typeof out): P2 => [b.pivot[0] + Math.sin(r.yaw) * r.long, b.pivot[1] + Math.cos(r.yaw) * r.long], c = at(out), d = t.doors[0]!;
        const door: P2 = [s.x + Math.cos(s.yaw) * d[0] + Math.sin(s.yaw) * (d[2] - t.base), s.z - Math.sin(s.yaw) * d[0] + Math.cos(s.yaw) * (d[2] - t.base)];
        expect(Math.hypot(c[0] - door[0], c[1] - door[1]), `${b.stand} ${id}`).toBeCloseTo(2.35, 1); expect(Math.abs(out.floor - d[1])).toBeLessThan(0.1);
        for (const r of [out, back]) { expect(r.long, `${b.stand} ${id}`).toBeGreaterThan(8.5); expect(r.long, `${b.stand} ${id}`).toBeLessThan(19.4); }
        const q = at(back); for (const ring of standing(t, s)) for (let a = 0; a < 6.3; a += 0.4) expect(inPoly(q[0] + Math.cos(a) * 3, q[1] + Math.sin(a) * 3, ring), `${b.stand} ${id} drawn back`).toBe(false);
      }
    }
  });
});
describe("the stands", () => {
  it("fit what may stand on them: nobody's wing within four metres of a neighbour's, three at Terminal 2", () => {
    const gap = (a: P2[], b: P2[]): number => { let d = 1e9; for (const [p, q] of [[a, b], [b, a]] as const) for (const v of p) { if (inPoly(v[0], v[1], q)) return 0; for (let k = 0; k < q.length; k++) d = Math.min(d, toward(v, q[k]!, q[(k + 1) % q.length]!).d); } return d; };
    const all = standsOf(), of = all.map(s => [...new Set(fits(s).map(q => q.t))].map(id => ({ id, rings: standing(TYPES[id], s) }))); let pairs = 0;
    all.forEach((s, i) => all.forEach((q, j) => {
      if (j <= i || Math.hypot(s.x - q.x, s.z - q.z) > 160) return; const t2 = s.name[0] === "2" && s.name.length === 3 && q.name[0] === "2";
      for (const a of of[i]!) for (const b of of[j]!) {
        // (ops.ts never puts two of the widest side by side there)
        if (t2 && (TYPES[a.id].size[1] + TYPES[b.id].size[1]) / 2 >= Math.hypot(s.x - Math.sin(s.yaw) * 34 - q.x + Math.sin(q.yaw) * 34, s.z - Math.cos(s.yaw) * 34 - q.z + Math.cos(q.yaw) * 34) - 8) continue;
        pairs++; let d = 1e9; for (const u of a.rings) for (const v of b.rings) d = Math.min(d, gap(u, v)); expect(d, `${s.name} ${a.id}, ${q.name} ${b.id}`).toBeGreaterThan(t2 ? 3 : 4);
      }
    }));
    expect(pairs).toBeGreaterThan(200);
  });
  it("have no floodlight mast in a plane's way there, or a vehicle's", () => {
    const M = AIRFIELD.masts; let by = 0;
    for (const s of standsOf()) for (let k = 0; k < M.length; k += 2) {
      const m: P2 = [M[k]!, M[k + 1]!]; if (Math.hypot(m[0] - s.x, m[1] - s.z) > 110) continue; by++;
      for (const t of new Set(fits(s).map(q => q.t))) for (const r of standing(TYPES[t], s)) { expect(inPoly(m[0], m[1], r), `${s.name} ${t}`).toBe(false); r.forEach((v, i) => expect(toward(m, v, r[(i + 1) % r.length]!).d, `${s.name} ${t}`).toBeGreaterThan(3)); }
      const t = new Turnround(s); for (const v of t.vehicles) for (let u = 0; u <= v.track.long; u += 1) { const p = v.track.at(u); expect(Math.hypot(p[0] - m[0], p[1] - m[1]), `${s.name} ${v.job.kind}`).toBeGreaterThan(2.4); }
    }
    expect(by).toBeGreaterThan(60);
  });
});
describe("the vehicles round a plane", () => {
  it("have their places worked out beforehand, as they'd be worked out now", () => {
    const now = Object.fromEntries(standsOf().map(s => { const q = room(s); return [s.name, [q.line, ...q.free]]; })), file = "src/world/real/airfield/rooms.json";
    if (process.env.UPDATE_ROOMS) fs.writeFileSync(file, `{\n${Object.entries(now).map(([k, v]) => `  "${k}": ${JSON.stringify(v)}`).join(",\n")}\n}\n`);
    expect(JSON.parse(fs.readFileSync(file, "utf8"))).toEqual(now);
  }, 60000);
  it("find their places at nearly every stand", () => {
    const left: string[] = []; let n = 0;
    for (const s of standsOf()) { const t = new Turnround(s), had = new Set<string>(); t.each(d => had.add(d.kind)); for (const k of ["power", "tractor", "fuel", s.len < 50 ? "belt" : "loader"]) { n++; if (!had.has(k)) left.push(`${s.name} ${k}`); } n++; if (!had.has("tug") && !had.has("lowtug")) left.push(`${s.name} tug`); if (!s.bridge && !had.has("steps")) left.push(`${s.name} steps`); }
    expect(left.length, left.join(", ")).toBeLessThan(n * 0.05);
  });
  it("stay at a plane till it's called to go: an hour on, most have their bridge on, and planes still leave", () => {
    let k = 77; const o = new Ops({ planes: 58, busy: 9, heightAt: () => 3, random: () => (k = (k * 16807) % 2147483647) / 2147483647 }), all = new Turnrounds(), was = new Map<number, string>(); let gone = 0, on = 0, n = 0;
    for (let t = 0; t < 2700; t += 0.1) {
      o.update(0.1); all.step(0.1, o);
      for (const p of o.planes) { if (all.ready && p.stage === "push" && was.get(p.id) === "parked") { gone++; expect(all.all[p.stand]!.out, "pushed off its bridge").toBe(0); } was.set(p.id, p.stage); }
      if (t > 900 && Math.round(t * 10) % 600 === 0) for (const p of o.planes) if (p.stage === "parked" && all.all[p.stand]!.bridge) { n++; on += Number(all.all[p.stand]!.out > 0.99); }
    }
    expect(on / n).toBeGreaterThan(0.65); expect(gone).toBeGreaterThan(14);
  }, 120000);
  it("touch neither the plane nor each other, waiting, coming, working or leaving", () => {
    const bad = new Set<string>();
    for (const s of standsOf().filter(q => ["1", "4", "6", "401", "404", "804", "210", "229", "405", "501", "503", "602", "801", "802"].includes(q.name))) for (const id of new Set(fits(s).map(q => q.t))) { const a = fits(s).find(q => q.t === id)!.a;
      const t = new Turnround(s), plane = { stage: "parked", type: id, airline: a, thrust: 0, yaw: s.yaw, x: s.x - Math.sin(s.yaw) * TYPES[id].base, z: s.z - Math.cos(s.yaw) * TYPES[id].base, speed: 0 } as never, rings = standing(TYPES[id], s);
      const look = (when: number): void => {
        const all: { kind: string; x: number; z: number; yaw: number }[] = []; t.each(d => all.push({ kind: d.kind, x: d.x, z: d.z, yaw: d.yaw }));
        const boxes = all.map(d => { const [L, W] = SIZE[d.kind as "fuel"], q = (l: number, w: number): P2 => [d.x + Math.sin(d.yaw) * l + Math.cos(d.yaw) * w, d.z + Math.cos(d.yaw) * l - Math.sin(d.yaw) * w]; return [q(L / 2, W / 2), q(L / 2, -W / 2), q(-L / 2, -W / 2), q(-L / 2, W / 2)]; });
        // (the fuel stands under the wing, the tug under the nose: with room over them)
        all.forEach(d => { if (d.kind !== "fuel" && !/tug/.test(d.kind)) for (const p of spots(d.x, d.z, d.yaw, SIZE[d.kind as "fuel"][0], SIZE[d.kind as "fuel"][1])) rings.forEach((r, n) => { if (inPoly(p[0], p[1], r)) bad.add(`${id}: ${d.kind} in ring ${n}`); }); });
        all.forEach((d, i) => { for (const p of spots(d.x, d.z, d.yaw, SIZE[d.kind as "fuel"][0], SIZE[d.kind as "fuel"][1])) boxes.forEach((r, n) => { if (n !== i && !(/tractor|cart|dolly/.test(d.kind) && /tractor|cart|dolly/.test(all[n]!.kind)) && inPoly(p[0], p[1], r)) bad.add(`${s.len < 50 ? "small" : "big"} ${id}: ${d.kind} in ${all[n]!.kind} (${when < 100 ? "coming" : "leaving"})`); }); });
      };
      for (let k = 0; k < 90; k++) { t.step(1, plane, 1000, false, false); if (k % 3 === 0) look(k); }
      for (let k = 0; k < 90; k++) { t.step(1, plane, 90 - k, false, false); if (k % 3 === 0) look(100 + k); }
      t.each(d => { if (!/tug/.test(d.kind)) expect(d.moving, `${s.name} ${id} ${d.kind} away in time`).toBe(false); }); expect(t.out).toBe(0);
    }
    expect([...bad].slice(0, 40)).toEqual([]);
  }, 60000);
  it("stop for somebody in their way, and go on when he's gone", () => {
    const s = standsOf().find(q => q.name === "405")!, t = new Turnround(s), id = fits(s)[0]!.t, plane = { stage: "parked", type: id, airline: fits(s)[0]!.a, thrust: 0, yaw: s.yaw, x: s.x, z: s.z, speed: 0 } as never, v = (): { s: number; track: { long: number; at(s: number): P2 } } => t.vehicles.find(q => q.job.kind === "catering")!;
    t.step(0.1, plane, 1000, false, false); const m = v().track.at(v().track.long * 0.6), who = [{ x: m[0], z: m[1] }];
    for (let k = 0; k < 900; k++) t.step(0.1, plane, 1000, false, false, who); const at = v().track.at(v().s); expect(Math.hypot(at[0] - m[0], at[1] - m[1])).toBeGreaterThan(5);
    for (let k = 0; k < 600; k++) t.step(0.1, plane, 1000, false, false); expect(v().s).toBeCloseTo(v().track.long, 1);
  });
  it("keep up with the traffic without a jump: the tug pushes, lets go and comes home; everybody's away before a plane moves", () => {
    const o = new Ops({ planes: 58, busy: 9, heightAt: () => 3, random: random(3) }), all = new Turnrounds(); o.warm(300);
    const was = new Map<string, { x: number; z: number; yaw: number; type: string }>(); let worst = 0, turn = 0, pushed = 0, home = 0, at = "", tat = "";
    for (let t = 0; t < 3000; t += 0.1) {
      o.update(0.1); all.step(0.1, o); if (!all.ready) continue;
      all.all.forEach((q, i) => {
        let n = 0; q!.each(d => { const k = `${i}:${n++}`, w = was.get(k), go = w ? Math.hypot(d.x - w.x, d.z - w.z) : 0, y = w ? Math.abs(Math.atan2(Math.sin(d.yaw - w.yaw), Math.cos(d.yaw - w.yaw))) : 0; if (w && w.type === q!.type) { if (go > worst) { worst = go; at = `${q!.stand.name} ${d.kind} ${q!.plane?.stage} ${t.toFixed(0)}`; } if (y > turn) { turn = y; tat = `${q!.stand.name} ${d.kind} ${q!.plane?.stage} ${t.toFixed(0)}`; } } was.set(k, { x: d.x, z: d.z, yaw: d.yaw, type: q!.type }); });
        const p = q!.plane; if (p?.stage === "push") { pushed++; expect(q!.out, q!.stand.name).toBeLessThan(0.02); for (const v of q!.vehicles) expect(v.s, `${q!.stand.name} ${v.job.kind}`).toBeLessThan(0.05); }
        if (q!.away) home++;
      });
    }
    expect(pushed).toBeGreaterThan(100); expect(home).toBeGreaterThan(100); expect(worst, at).toBeLessThan(0.62); expect(turn, tat).toBeLessThan(0.15);
    expect(KINDS.length).toBe(11);
  }, 120000);
});
