import { beforeAll, describe, expect, it } from "vitest";
import { dataOf, draftOf, navOf, type TerminalData } from "../src/world/real/airport/data";
import { lengthOf } from "../src/world/real/airport/escalator";
import { Flights } from "../src/world/real/airport/flights";
import { Folk, loop, zone, type Soul } from "../src/world/real/airport/folk";
import { G, toLocal, toWorld, TURN, U, type P2 } from "../src/world/real/airport/frame";
import { kerbSpots } from "../src/world/real/airport/kerb";
import { run, type NavFloor } from "../src/world/real/airport/nav";
import { Offers } from "../src/world/real/airport/offers";
import { Terminal } from "../src/world/real/airport/Terminal";
import { signBoards } from "../src/world/real/airport/signs";

let d: TerminalData, nav: NavFloor[];
beforeAll(() => { d = dataOf(draftOf()); nav = d.nav.map(navOf); }, 60000);
const portal = (id: string) => d.portals.find(p => p.id === id)!;
const way = (level: 0 | 1, a: P2, b: P2) => run(nav[level]!.way(a, b));

describe("Terminal 2's floors", () => {
  it("can be walked from the kerb to every gate, and from the planes to the taxis", () => {
    const up = d.movers.filter(m => m.run && m.yb > m.ya + 1), down = d.movers.filter(m => m.run && m.yb < m.ya - 1 && m.hall === "immi");
    expect(up.length).toBeGreaterThan(0); expect(down.length).toBeGreaterThan(0);
    const foot = (m: typeof up[0], end: boolean): P2 => { const L = lengthOf(m), a = end ? m.b : m.a, s = end ? 1.2 : -1; return [a[0] + (m.b[0] - m.a[0]) / L * s, a[1] + (m.b[1] - m.a[1]) / L * s]; };
    for (const k of ["kerb:1", "kerb:2", "kerb:3", "carpark", "metro"]) expect(way(0, portal(k).mouth, foot(up[0]!, false)), k).not.toBeNull();
    for (const g of ["gate:29", "gate:30", "gate:31", "gate:32", "west", "north", "south"]) expect(way(1, foot(up[0]!, true), portal(g).mouth), g).not.toBeNull();
    expect(way(1, portal("planes").mouth, foot(down[0]!, false))).not.toBeNull();
    for (const k of ["kerb:4", "kerb:5", "kerb:6", "metro"]) expect(way(0, foot(down[0]!, true), portal(k).mouth), k).not.toBeNull();
  });
  it("every queue's end, every counter and every seat can be got to", () => {
    const from: [P2, P2] = [[20, 150], [50, -20]], arrivals: P2 = [-140, 50];
    for (const q of d.queues) { const e = q.pts[q.pts.length - 1]!; expect(way(q.level, q.level ? (q.hall === "immi" ? arrivals : from[1]) : from[0], e), q.id).not.toBeNull(); }
    for (const p of d.places) if (/counter|tray|collect|belt|gate/.test(p.kind)) expect(nav[p.level]!.near(p.u, p.v, 1.6), `${p.of} ${p.kind}`).toBeGreaterThanOrEqual(0);
  });
});

describe("Terminal 2's halls", () => {
  it("are furnished: no floor inside where you'd stand 13 m from anything", () => {
    for (const n of nav) {
      // (how far each open square is from the nearest thing, wall or line of people)
      const { w, h, c } = n, D = new Float32Array(w * h).fill(1e9), near = (k: number, q: number, e: number) => { if (D[q]! + e < D[k]!) D[k] = D[q]! + e; };
      for (let k = 0; k < c.length; k++) if (c[k] !== 2 && c[k] !== 5) D[k] = 0;
      for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) { const k = j * w + i; near(k, k - 1, 1); near(k, k - w, 1); near(k, k - w - 1, 1.414); near(k, k - w + 1, 1.414); }
      for (let j = h - 2; j > 0; j--) for (let i = w - 2; i > 0; i--) { const k = j * w + i; near(k, k + 1, 1); near(k, k + w, 1); near(k, k + w - 1, 1.414); near(k, k + w + 1, 1.414); }
      for (let k = 0; k < c.length; k++) if (c[k] === 2 && D[k]! < 1e8) { const m = n.mid(k); if (D[k]! / 2 > 13) throw new Error(`bare at ${m[0].toFixed(0)},${m[1].toFixed(0)} (${zone(m[0], m[1], n.level)}): ${(D[k]! / 2).toFixed(1)} m`); }
    }
  });
  it("know themselves: a place to sit or stand is in a hall, and a gate's seats are by the gates", () => {
    const t = Terminal.prototype;
    for (const p of d.places) if (/seat|table|counter|desk/.test(p.kind) && p.hall !== "land") expect(t.hallAt.call(t, p.u, p.v, p.y), `${p.of} ${p.u.toFixed(0)},${p.v.toFixed(0)}`).toBe(p.hall);
    for (const p of d.places) if (p.of.startsWith("wait:")) expect(zone(p.u, p.v, p.level)).toBe("gate");
  });
  it("have nothing standing in the way from the road straight to a door", () => {
    const solids = draftOf().solids; // (the way out of a door is along its own yaw)
    for (const s of d.sliders) for (let q = 1; q < 25; q += 0.2) {
      const u = s.u + Math.sin(s.yaw) * q, v = s.v + Math.cos(s.yaw) * q;
      for (const b of solids) if (Math.abs(b.v - v) < 0.3 && b.w < 3 && b.d < 3) expect(Math.abs(b.u - u), `door ${s.u.toFixed(0)}, ${q.toFixed(1)} m out`).toBeGreaterThan(0.6 + b.w / 2);
    }
  });
  it("have all their signs in one picture, on a phone too", () => {
    const ctx = new Proxy({}, { get: (_t, k) => k === "measureText" ? () => ({ width: 10 }) : k === "createLinearGradient" || k === "createRadialGradient" ? () => ({ addColorStop() {} }) : () => {}, set: () => true });
    for (const phone of [false, true]) { const g = signBoards(d.signs, phone, (w, h) => ({ width: w, height: h, getContext: () => ctx }) as never); let r = g.next(); while (!r.done) r = g.next(); for (const [, m] of r.value.halls) for (const q of m.uv) { expect(q).toBeGreaterThanOrEqual(0); expect(q).toBeLessThanOrEqual(1); } }
  });
});

describe("the people in it", () => {
  // (the last two at gates the next pier has: nobody here waits at those)
  const planes = [0, 1, 2, 3, 4, 7].map(k => ({ id: k + 1, airline: "kuwait", stage: "parked", stand: k, wait: 70 + k * 100, d: 0 }));
  const live = (max: number, minutes: number, hour: number, look: (f: Folk, t: number) => void): Folk => {
    const flights = new Flights(), upd = () => { for (const p of planes) if (p.wait <= 0) { p.wait = 420; p.id += 10; } flights.update(planes as never, k => `2${29 + k}`, hour * 60, 1 / 60); };
    const f = new Folk(d, { max, flights, hour: () => hour, seen: () => false, ways: { ask: (l, a, b, t, then) => then(run(f.nav[l]!.way(a, b, t))) } });
    upd(); f.fill(); const dt = 1 / 20;
    for (let n = 0; n < minutes * 60 / dt; n++) { for (const p of planes) p.wait -= dt; if (n % 20 === 0) upd(); f.tick(dt, null); look(f, n * dt); }
    expect(f.wrong).toBe(false);
    return f;
  };
  it("nobody jumps, walks through anybody, waits for ever, or goes out onto the apron", { timeout: 120000 }, () => {
    const was = new Map<Soul, [number, number]>(), still = new Map<Soul, [number, number, number]>(); let n = 0, close = 0, seen = 0, jumps = 0; const stuck: string[] = [], out: string[] = [];
    const f = live(150, 7, 19, (f, t) => {
      const on = f.souls.filter(p => p.on);
      for (const p of on) {
        const w = was.get(p); if (w && Math.hypot(p.u - w[0], p.v - w[1]) > 0.17) jumps++; was.set(p, [p.u, p.v]);
        if (p.role === "clerk" || p.role === "keeper" || p.role === "officer" || p.sits || p.busy === "greets" || p.busy === "queue") { still.delete(p); continue; }
        const s = still.get(p); if (!s || Math.hypot(p.u - s[0], p.v - s[1]) > 0.5) still.set(p, [p.u, p.v, t]); else if (t - s[2] > 190) { stuck.push(`${p.role} ${p.u.toFixed(0)},${p.v.toFixed(0)}`); s[2] = 1e9; }
        // (outdoors only before the town's doors)
        if (p.level === 0 && p.v < 30) out.push(`${p.u},${p.v}`);
      }
      for (const p of f.souls) if (!p.on) was.delete(p);
      if (++n % 10 === 0) for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) { const a = on[i]!, b = on[j]!; if (Math.abs(a.y - b.y) > 1) continue; seen++; if (Math.hypot(a.u - b.u, a.v - b.v) < 0.36) close++; }
    });
    expect(jumps).toBe(0); expect(stuck).toEqual([]); expect(out).toEqual([]);
    // (of everybody's nearnesses, looked at twice a second over seven minutes: next to none)
    expect(close / (n / 10)).toBeLessThan(0.12); expect(seen).toBeGreaterThan(1000);
    for (const p of f.souls) if (p.on && p.ride < 0) expect(p.level ? Math.abs(p.y - U) : p.v < 163 ? Math.abs(p.y - G) : 0).toBeLessThan(0.05);
  });
  it("queues move up, and people get through them and to their planes", { timeout: 120000 }, () => {
    const through = new Set<string>(); const had = new Map<Soul, string>(); let boarded = 0;
    live(150, 6, 8, f => { for (const p of f.souls) { const q = p.q?.of.id, w = had.get(p); if (w && !q && p.on) { through.add(w.split(":")[0]!); if (w.startsWith("gate")) boarded++; } if (q) had.set(p, q); else had.delete(p); } });
    for (const q of ["checkin", "security", "passport", "in"]) expect(through, q).toContain(q);
    expect(boarded).toBeGreaterThan(0);
  });
  it("the fullest evening doesn't jam: security still lets them through, and few wait behind a line's end", { timeout: 120000 }, () => {
    const had = new Set<Soul>(); let through = 0, late = 0;
    live(340, 11, 19, (f, t) => {
      if (t < 420) return;
      for (const p of f.souls) { const q = p.q?.of.id === "security"; if (q) had.add(p); else if (had.delete(p) && p.on) through++; }
      late = Math.max(late, ...[...f.queues.values()].map(q => q.late.length));
    });
    expect(through).toBeGreaterThan(20); expect(late).toBeLessThan(30);
  });
  it("they're where you are: a hall fills with travellers from far off when you come into it, and none comes up before you", { timeout: 60000 }, () => {
    const flights = new Flights(), you = { u: 200, v: -30, y: U }, near = (p: Soul): number => Math.hypot(p.u - you.u, p.v - you.v), was = new Set<Soul>();
    const f = new Folk(d, { max: 340, flights, hour: () => 14, seen: (u, v, y) => Math.abs(y - U) < 2 && u < you.u && Math.hypot(u - you.u, v - you.v) < 60, ways: { ask: (l, a, b, t, then) => then(run(f.nav[l]!.way(a, b, t))) } }); f.fill();
    const air = (): number => f.souls.filter(p => p.on && p.sort !== "staff" && p.level === 1 && p.v <= -4 && p.u > -20).length;
    for (let n = 0; n < 20; n++) f.tick(0.05, null); const before = air(); for (const p of f.souls) if (p.on) was.add(p);
    for (let n = 0; n < 20 * 45; n++) { f.tick(0.05, you); for (const p of f.souls) { if (p.on && !was.has(p) && p.show > 0.5 && near(p) < (p.u < you.u ? 40 : 17) && Math.abs(p.y - you.y) < 3) throw new Error(`${p.role} from nowhere at ${p.u.toFixed(0)},${p.v.toFixed(0)}`); if (p.on) was.add(p); else was.delete(p); } }
    expect(air()).toBeGreaterThan(before + 15); expect(f.wrong).toBe(false);
  });
  it("the food court has people eating at its tables, duty free has shoppers, and somebody's asleep by the gates at night", { timeout: 60000 }, () => {
    const at = (u: number, v: number, hour: number): Folk => { const f: Folk = new Folk(d, { max: 340, flights: new Flights(), hour: () => hour, seen: () => false, ways: { ask: (l, a, b, t, then) => then(run(f.nav[l]!.way(a, b, t))) } }); f.fill(); for (let n = 0; n < 20 * 30; n++) f.tick(0.05, { u, v, y: U }); expect(f.wrong).toBe(false); return f; };
    expect(at(98, -60, 14).souls.filter(p => p.meal === "tray" && p.sits).length).toBeGreaterThan(30);
    expect(at(60, 16, 14).souls.filter(p => p.on && p.sort !== "staff" && zone(p.u, p.v, p.level) === "duty").length).toBeGreaterThan(22);
    expect(at(190, -30, 2).souls.some(p => p.stance === "doze")).toBe(true);
  });
  it("a seat you're offered is nobody's, and nobody takes it while you're on it", { timeout: 60000 }, () => {
    const at = d.places.find(p => p.kind === "seat" && zone(p.u, p.v, p.level) === "gate")!, you = { u: at.u, v: at.v, y: at.y }; let mine: ReturnType<Folk["spare"]>[number] | undefined;
    const f: Folk = new Folk(d, { max: 340, flights: new Flights(), hour: () => 19, seen: () => false, ways: { ask: (l, a, b, t, then) => then(run(f.nav[l]!.way(a, b, t))) } }); f.fill();
    for (let n = 0; n < 20 * 90; n++) {
      f.tick(0.05, you);
      if (n === 200) { mine = f.spare(at.u, at.v, at.y, 9)[0]; expect(mine).toBeDefined(); Object.assign(you, { u: mine!.u, v: mine!.v }); }
      if (n >= 200) { f.have(you); expect(f.souls.some(p => p.on && p.sits && Math.hypot(p.u - mine!.u, p.v - mine!.v) < 0.3)).toBe(false); }
    }
    expect(f.spare(you.u, you.v, you.y, 0.2)).toEqual([]); f.have(null); expect(f.spare(you.u, you.v, you.y, 0.2)).toContain(mine);
  });
  it("there are fewer in the small hours than in the evening", () => {
    const count = (h: number) => live(150, 0.2, h, () => {}).souls.filter(p => p.on && p.sort !== "staff").length;
    expect(count(4)).toBeLessThan(count(20) * 0.8);
  });
  it("a bag goes round its belt without a jump", () => { for (const b of [1, 2, 3]) { let a = loop(b, 0); for (let s = 0.05; s < 60; s += 0.05) { const q = loop(b, s); expect(Math.hypot(q[0] - a[0], q[1] - a[1])).toBeLessThan(0.06); a = q; } } });
});

describe("Terminal 2's counters and kerb", () => {
  it("sells a coffee to whoever's at the counter and turned to it, once at a time, and only if they can pay", () => {
    let now = 0, purse = 2000; const said: string[] = [], had: string[] = [];
    const o = new Offers(d, () => ({ pay: (_e, _a, f) => f <= purse && ((purse -= f), true), have: w => had.push(w), toast: t => said.push(t) }), () => now);
    expect(o.count).toBeGreaterThan(10);
    const c = d.places.find(p => p.kind === "counter" && p.of === "shop:coffee")!, [x, z] = toWorld(c.u, c.v), at = { x, y: c.y, z }, a = c.yaw + TURN, to = { x: Math.sin(a), z: Math.cos(a) };
    expect(o.what(at, { x: -to.x, z: -to.z })).toBeNull(); expect(o.what({ ...at, y: at.y + 6 }, to)).toBeNull();
    expect(o.what(at, to)).toMatch(/coffee/); o.act(); expect(purse).toBe(750); expect(had).toEqual(["drink"]);
    expect(o.what(at, to)).toBeNull(); now = 7000; expect(o.what(at, to)).toMatch(/coffee/); o.act(); expect(purse).toBe(750); expect(had).toHaveLength(1); expect(said).toHaveLength(2);
    // the hospitality corner's cup costs nothing
    now = 20000; const g = d.places.find(p => p.kind === "browse" && p.of.startsWith("welcome"))!, [gx, gz] = toWorld(g.u, g.v), b = g.yaw + TURN; expect(o.what({ x: gx, y: g.y, z: gz }, { x: Math.sin(b), z: Math.cos(b) })).toMatch(/qahwa/); o.act(); expect(purse).toBe(750); expect(had).toHaveLength(2);
  });
  it("has its taxis in a rank before the arrivals' doors, clear of each other", () => {
    const k = kerbSpots(), taxis = k.filter(q => q.category === "taxi"); expect(taxis.length).toBeGreaterThan(4);
    for (const q of taxis) expect(toLocal(q.x, q.z)[0]).toBeLessThan(-50);
    for (let i = 0; i < k.length; i++) for (let j = 0; j < i; j++) expect(Math.hypot(k[i]!.x - k[j]!.x, k[i]!.z - k[j]!.z)).toBeGreaterThan(6.5);
  });
});
