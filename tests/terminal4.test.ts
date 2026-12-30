import { beforeAll, describe, expect, it } from "vitest";
import * as THREE from "three";
import { buildHall } from "../src/world/real/airport/build";
import { dataOf, draftOf, navOf, type TerminalData } from "../src/world/real/airport/data";
import { HALLS, type Draft } from "../src/world/real/airport/draft";
import { lengthOf } from "../src/world/real/airport/escalator";
import { Flights } from "../src/world/real/airport/flights";
import { Folk, zone, type Soul } from "../src/world/real/airport/folk";
import { FRAMES, G, localOf, toWorld, U, type P2 } from "../src/world/real/airport/frame";
import { run, type NavFloor } from "../src/world/real/airport/nav";
import { signBoards } from "../src/world/real/airport/signs";
import { off, SITE, SITES, stand } from "../src/world/real/airport/sites";
import { REACH, Terminal } from "../src/world/real/airport/Terminal";

let plan: Draft, d: TerminalData, nav: NavFloor[];
beforeAll(() => { stand("t4"); plan = draftOf(); d = dataOf(plan); nav = d.nav.map(navOf); }, 60000);
const portal = (id: string) => { const p = d.portals.find(p => p.id === id); if (!p) throw new Error(`no ${id}`); return p; };
const way = (level: 0 | 1, a: P2, b: P2) => run(nav[level]!.way(a, b));

describe("Terminal 4's floors", () => {
  it("can be walked from the kerb to every gate, and from the planes to the taxis", () => {
    const up = d.movers.filter(m => m.run && m.yb > m.ya + 1), down = d.movers.filter(m => m.run && m.yb < m.ya - 1 && m.hall === "immi"), foot = (m: typeof up[0], end: boolean): P2 => { const L = lengthOf(m), a = end ? m.b : m.a, s = end ? 1.2 : -1; return [a[0] + (m.b[0] - m.a[0]) / L * s, a[1] + (m.b[1] - m.a[1]) / L * s]; };
    for (const k of ["kerb:1", "kerb:2", "kerb:3", "carpark", "metro"]) expect(way(0, portal(k).mouth, foot(up[0]!, false)), k).not.toBeNull();
    for (const g of ["gate:41", "gate:42", "gate:43", "gate:44", "west", "north"]) expect(way(1, foot(up[0]!, true), portal(g).mouth), g).not.toBeNull();
    expect(way(1, portal("planes").mouth, foot(down[0]!, false))).not.toBeNull();
    for (const k of ["kerb:4", "kerb:5", "kerb:6", "metro"]) expect(way(0, foot(down[0]!, true), portal(k).mouth), k).not.toBeNull();
    // (nobody gets round security, the passports or customs: the only ways are through them)
    const F = SITE.folk; for (const [l, p] of [[1, F.crewIn(() => 0.5)], [1, F.dutyOut], [1, F.land.below.length ? F.land.past : F.dutyOut], [1, F.land.at], [0, F.land.below], [0, F.land.meet(() => 0.5)], [0, F.crewUp], [0, F.byKiosk(1)], [0, F.byKiosk(5)], [0, F.land.hall(() => 0.5)], [1, F.upThere(2)], [1, F.egate.wait], [1, F.egate.past(() => 0.5)], [1, F.land.booths(() => 0.5)]] as [0 | 1, P2][]) expect(nav[l]!.near(p[0], p[1], 1), `${l} ${p}`).toBeGreaterThanOrEqual(0);
  });
  it("every queue's end, every counter and every seat can be got to", () => {
    const land: P2 = [62, 60], air: P2 = [20, -47], immi: P2 = [-131, -47], sec: P2 = [-8, 18], bad: string[] = [];
    for (const q of d.queues) { const e = q.pts[q.pts.length - 1]!; if (!way(q.level, q.level ? (q.hall === "immi" ? immi : q.hall === "sec" ? sec : air) : land, e)) bad.push(q.id); }
    for (const p of d.places) if (/counter|tray|collect|belt|gate|browse|greet/.test(p.kind) && nav[p.level]!.near(p.u, p.v, 1.6) < 0) bad.push(`${p.of} ${p.kind} ${p.u.toFixed(0)},${p.v.toFixed(0)}`);
    expect(bad).toEqual([]);
  });
});

describe("Terminal 4's halls", () => {
  it("know themselves: a place to sit or stand is in its hall, a gate's seats are by the gates, all of it's within its walls", () => {
    const bad: string[] = [];
    for (const p of d.places) { if (/seat|table|counter|desk/.test(p.kind) && !(p.hall === "land" && p.v > 73) && SITE.hallAt(p.u, p.v, p.y + 0.2) !== p.hall) bad.push(`${p.of} ${p.kind} ${p.u.toFixed(0)},${p.v.toFixed(0)} ${p.hall}`); if (p.of.startsWith("wait:") && zone(p.u, p.v, p.level) !== "gate") bad.push(p.of); }
    expect(bad).toEqual([]);
    for (const h of HALLS) for (const c of buildHall(plan, h, true)) { const a = c.arrays.pos; for (let k = 0; k < a.length; k += 3) { const p = localOf("t4", a[k]! + FRAMES.t4.mid[0], a[k + 2]! + FRAMES.t4.mid[1]); if (Math.abs(p[0]) > 143.5 || p[1] < -73.2 || p[1] > (h === "land" ? 89 : 33.6)) throw new Error(`${c.key}: ${p[0].toFixed(1)},${p[1].toFixed(1)}`); if (a[k + 1]! > G + 15.7 || a[k + 1]! < G - 0.8) throw new Error(`${c.key}: ${a[k + 1]! - G} high`); } }
  });
  it("are furnished: no floor inside where you'd stand 12 m from anything", () => {
    for (const n of nav) {
      const { w, h, c } = n, D = new Float32Array(w * h).fill(1e9), near = (k: number, q: number, e: number) => { if (D[q]! + e < D[k]!) D[k] = D[q]! + e; };
      for (let k = 0; k < c.length; k++) if (c[k] !== 2 && c[k] !== 5) D[k] = 0;
      for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) { const k = j * w + i; near(k, k - 1, 1); near(k, k - w, 1); near(k, k - w - 1, 1.414); near(k, k - w + 1, 1.414); }
      for (let j = h - 2; j > 0; j--) for (let i = w - 2; i > 0; i--) { const k = j * w + i; near(k, k + 1, 1); near(k, k + w, 1); near(k, k + w - 1, 1.414); near(k, k + w + 1, 1.414); }
      for (let k = 0; k < c.length; k++) if (c[k] === 2 && D[k]! < 1e8) { const m = n.mid(k); if (D[k]! / 2 > 12) throw new Error(`bare at ${m[0].toFixed(0)},${m[1].toFixed(0)} (${zone(m[0], m[1], n.level)}): ${(D[k]! / 2).toFixed(1)} m`); }
    }
  });
  it("have nothing standing in the way from the road straight to a door", () => {
    for (const s of d.sliders) for (const b of plan.solids) if (b.v > s.v + 0.5 && b.y1 > G + 0.2 && Math.abs(b.u - s.u) < 0.6 + b.w / 2) throw new Error(`door ${s.u}: ${b.u.toFixed(1)},${b.v.toFixed(1)}`);
  });
  it("have all their signs in one picture, a small one on a phone; and what it takes there is under 15 MB", () => {
    const ctx = new Proxy({}, { get: (_t, k) => k === "measureText" ? () => ({ width: 10 }) : k === "createLinearGradient" || k === "createRadialGradient" ? () => ({ addColorStop() {} }) : () => {}, set: () => true });
    const g = signBoards(d.signs, true, (w, h) => ({ width: w, height: h, getContext: () => ctx }) as never); let r = g.next(); while (!r.done) r = g.next(); expect((r.value.canvas as unknown as { height: number }).height).toBeLessThanOrEqual(1024);
    let bytes = 0; const by: Record<string, number> = {}; for (const h of HALLS) for (const c of buildHall(plan, h, true)) { const a = c.arrays, n = [a.pos, a.nor, a.col, a.uv, a.surf, a.lit, a.idx].reduce((s, q) => s + q.byteLength, 0); bytes += n; by[h] = (by[h] ?? 0) + n; }
    expect(bytes / 1e6, JSON.stringify(by)).toBeLessThan(15);
  });
});

describe("the people in Terminal 4", () => {
  const planes = [0, 1, 2, 3].map(k => ({ id: k + 1, airline: "kuwait", stage: "parked", stand: k, wait: 70 + k * 100, d: 0 }));
  const live = (max: number, minutes: number, hour: number, look: (f: Folk, t: number) => void): Folk => {
    const flights = new Flights(), upd = () => { for (const p of planes) if (p.wait <= 0) { p.wait = 420; p.id += 10; } flights.update(planes as never, k => `${401 + k}`, hour * 60, 1 / 60); };
    const f = new Folk(d, { max, flights, hour: () => hour, seen: () => false, ways: { ask: (l, a, b, t, then) => then(run(f.nav[l]!.way(a, b, t))) } });
    upd(); f.fill(); const dt = 1 / 20;
    for (let n = 0; n < minutes * 60 / dt; n++) { for (const p of planes) p.wait -= dt; if (n % 20 === 0) upd(); f.tick(dt, null); look(f, n * dt); }
    expect(f.wrong).toBe(false); return f;
  };
  it("nobody jumps, walks through anybody, waits for ever, or goes out onto the apron", { timeout: 160000 }, () => {
    const was = new Map<Soul, [number, number]>(), still = new Map<Soul, [number, number, number]>(); let n = 0, close = 0, seen = 0; const jumps: string[] = [], stuck: string[] = [], out: string[] = [];
    const f = live(150, 7, 19, (f, t) => {
      const on = f.souls.filter(p => p.on);
      for (const p of on) {
        const w = was.get(p); if (w && Math.hypot(p.u - w[0], p.v - w[1]) > 0.17) jumps.push(`${p.role} ${w} ${p.u},${p.v}`); was.set(p, [p.u, p.v]);
        if (p.role === "clerk" || p.role === "keeper" || p.role === "officer" || p.sits || p.busy === "greets" || p.busy === "queue") { still.delete(p); continue; }
        const s = still.get(p); if (!s || Math.hypot(p.u - s[0], p.v - s[1]) > 0.5) still.set(p, [p.u, p.v, t]); else if (t - s[2] > 190) { stuck.push(`${p.role} ${p.sort} ${p.u.toFixed(0)},${p.v.toFixed(0)} ${p.level}`); s[2] = 1e9; }
        if (p.v < -73 || Math.abs(p.u) > 143.2) out.push(`${p.u},${p.v}`);
      }
      for (const p of f.souls) if (!p.on) was.delete(p);
      if (++n % 10 === 0) for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) { const a = on[i]!, b = on[j]!; if (Math.abs(a.y - b.y) > 1) continue; seen++; if (Math.hypot(a.u - b.u, a.v - b.v) < 0.36) close++; }
    });
    expect(jumps.slice(0, 5)).toEqual([]); expect(stuck).toEqual([]); expect(out).toEqual([]); expect(close / (n / 10)).toBeLessThan(0.12); expect(seen).toBeGreaterThan(1000);
    for (const p of f.souls) if (p.on && p.ride < 0) expect(p.level ? Math.abs(p.y - U) : p.v < 79 ? Math.abs(p.y - G) : 0).toBeLessThan(0.05);
  });
  it("queues move up, and people get through them, to their planes, and out with their bags", { timeout: 160000 }, () => {
    const through = new Map<string, number>(), had = new Map<Soul, string>(); let late = 0;
    live(260, 9, 19, (f, t) => { for (const p of f.souls) { const q = p.q?.of.id, w = had.get(p); if (w && !q && p.on) { const k = w.split(":")[0]!; through.set(k, (through.get(k) ?? 0) + 1); } if (q) had.set(p, q); else had.delete(p); } if (t > 400) late = Math.max(late, ...[...f.queues.values()].map(q => q.late.length)); });
    for (const q of ["checkin", "security", "passport", "in", "gate"]) expect(through.get(q) ?? 0, q).toBeGreaterThan(2);
    expect(late).toBeLessThan(30);
  });
  it("people eat at the tables, shop, and wait at the gates", { timeout: 60000 }, () => {
    const at = (u: number, v: number): Folk => { const f: Folk = new Folk(d, { max: 260, flights: new Flights(), hour: () => 14, seen: () => false, ways: { ask: (l, a, b, t, then) => then(run(f.nav[l]!.way(a, b, t))) } }); f.fill(); for (let n = 0; n < 20 * 30; n++) f.tick(0.05, { u, v, y: U }); expect(f.wrong).toBe(false); return f; }, on = (f: Folk) => f.souls.filter(p => p.on && p.sort !== "staff"), food = on(at(30, -26)), duty = on(at(95, -20)), gate = on(at(60, -60));
    expect(food.filter(p => p.meal === "tray" && p.sits).length).toBeGreaterThan(12); expect(duty.filter(p => zone(p.u, p.v, p.level) === "duty").length).toBeGreaterThan(8); expect(gate.filter(p => zone(p.u, p.v, p.level) === "gate").length).toBeGreaterThan(12);
  });
});

describe("one terminal's inside at a time", () => {
  it("nothing's asked for till you're at a phone's reach of its door, all of it's let go when you've left, and the next one only then", () => {
    const made: { id: string; over: boolean }[] = [], g = globalThis as unknown as { Worker: unknown }, had = g.Worker;
    g.Worker = class { onmessage = null; me = { id: "", over: false }; postMessage(m: { id?: string }) { if (m.id) { this.me.id = m.id; made.push(this.me); } } terminate() { this.me.over = true; } };
    try {
      const t = new Terminal({ scene: new THREE.Scene(), physics: {} as never, mobile: true, lamps: null, planes: null, furniture: 0, hour: () => 12 }), cam = new THREE.PerspectiveCamera();
      const be = (id: "t2" | "t4", m: number, y = 2) => { stand(id); const b = SITES[id].box, p = toWorld((b[0] + b[1]) / 2, b[3] + m); expect(off(id, p[0], p[1])).toBeCloseTo(m, 3); if (t.id) stand(t.id); cam.position.set(p[0], FRAMES[id].g + y, p[1]); for (let k = 0; k < 40; k++) t.update(1 / 30, { x: p[0], y: FRAMES[id].g + y, z: p[1] }, { x: 0, z: 1 }, false, 0, cam); };
      be("t4", REACH.phone.near + 15); expect(made).toHaveLength(0); expect(t.id).toBeNull();
      be("t4", 40, 200); expect(made).toHaveLength(0);
      be("t4", 40); expect(made.map(m => m.id)).toEqual(["t4"]); expect(t.id).toBe("t4");
      be("t4", REACH.phone.far - 10); expect(made).toHaveLength(1); expect(made[0]!.over).toBe(false);
      be("t4", REACH.phone.far + 10); expect(made[0]!.over).toBe(true); expect(t.id).toBeNull(); expect(t.data).toBeNull(); expect(t.group.children).toHaveLength(0);
      be("t2", 40); expect(made.map(m => m.id)).toEqual(["t4", "t2"]); expect(t.id).toBe("t2"); expect(SITE.id).toBe("t2"); t.dispose(); expect(made[1]!.over).toBe(true);
    } finally { g.Worker = had; }
  });
});
