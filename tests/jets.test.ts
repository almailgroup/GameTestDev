import { describe, expect, it } from "vitest";
import { airAt } from "../src/engine/flight/airliner";
import { Crew } from "../src/engine/flight/crew";
import { FLIGHT_STEP as DT, FlightModel, type Ground } from "../src/engine/flight/FlightModel";
import { jetSpec, published } from "../src/world/real/military/flown";
import { JET_IDS, type JetId } from "../src/world/real/military/types";
import { onto, takeoffFlaps, type Strip } from "../src/engine/flight/pilot";

/** The six of the air force: each against its published figures (world/real/military/types.ts), and flown. */
const D = Math.PI / 180, KT = 0.514444, W = 9.80665, flat: Ground = { height: () => 0, sea: () => false };
const near = (v: number, want: number, by: number, what = "") => { expect(v, what).toBeGreaterThan(want - by); expect(v, what).toBeLessThan(want + by); };
const FIGHTERS = JET_IDS.filter(id => jetSpec(id).jet!.fights);

/** level at this Mach and height, everything pushed forward, carrying `n` times its weight: how fast it could climb (m/s); null: its wing can't */
function spare(id: JetId, mach: number, h: number, n = 1): number | null {
  const a = airAt(h), m = new FlightModel(flat); m.spec = jetSpec(id); m.mass = m.spec.usual; m.launch(0, h, 0, 0, mach * a.sound); m.levers.thrust = m.engine = 1; if (m.spec.jet!.burner) m.levers.burner = m.burner = 1; m.sense();
  const q = 0.7 * a.pressure * 101325 * mach * mach * m.spec.area, w = m.mass * W, up = (c: number) => q * m.liftAt(c) + m.push * Math.sin(c); let lo = -0.05, hi = Math.min(m.stall - 0.03, m.spec.jet!.alpha);
  if (up(hi) < w * n) return null; for (let i = 0; i < 30; i++) { const c = (lo + hi) / 2; if (up(c) < w * n) lo = c; else hi = c; }
  m.rot.set(-Math.sin(lo / 2), 0, 0, Math.cos(lo / 2)); m.step(1e-6); return (m.push * Math.cos(lo) - m.drag) / w * mach * a.sound;
}
const fastest = (id: JetId, h: number): number => { let top = 0; for (let m = 0.25; m < 3.2; m += 0.005) if ((spare(id, m, h) ?? -1) > 0) top = m; return top; };
const inAir = (id: JetId, h: number, mach: number): Crew => { const c = new Crew(flat), m = c.model; m.spec = jetSpec(id); m.mass = m.spec.usual; m.launch(0, h, 0, 0, mach * airAt(h).sound); m.levers.thrust = m.engine = 1; c.take(); c.parked = false; return c; };
const go = (c: Crew, s: number, each?: (t: number) => void) => { for (let t = 0; t < s; t += DT) { c.step(DT); each?.(t); } };

describe("each by its published figures", () => {
  for (const id of JET_IDS) it(id, () => {
    const p = published(id), s = jetSpec(id);
    expect(s.usual).toBeGreaterThan(p.empty); expect(s.usual).toBeLessThan(p.takeoff);
    // as fast as it's said to go, high up and low down, and no faster
    near(fastest(id, p.high[1]), p.high[0], p.high[0] * 0.05, "top speed high up"); near(fastest(id, p.low[1]), p.low[0], p.low[0] * 0.05, "top speed low down");
    for (const h of [0, 3000, 6000, 9000, 12000, 15000]) expect(fastest(id, h)).toBeLessThan(p.high[0] * 1.1);
    let best = 0; for (let m = 0.2; m < 1; m += 0.01) best = Math.max(best, spare(id, m, 0) ?? 0);
    // (what an E-767 climbs at isn't published: about as its airliner's said to)
    if (p.climb) near(best, p.climb, p.climb * 0.05, "climb at sea level"); else near(best, 33, 8);
    let top = 0; for (let h = 9000; h < 21000; h += 100) { let any = false; for (let m = 0.4; m < 2.6 && !any; m += 0.05) any = (spare(id, m, h) ?? 0) > 0.5; if (any) top = h; } near(top, p.ceiling, p.ceiling * 0.05, "ceiling");
  }, 60000);
  it("stalls and comes in at the speeds it should", () => {
    const slow = (id: JetId, mass: number, flaps: number) => { const m = new FlightModel(flat); m.spec = jetSpec(id); m.mass = mass; m.flapDeg = m.spec.flaps.at(flaps)!.deg; return m.stallSpeed() / KT; };
    // (published: 120 kt at 30,000 lb; 129 kt at 47,000 lb)
    near(slow("a10", 13_608, 0), 120, 6); near(slow("f18", 21_320, 0), 129, 6.5);
    for (const [id, kt] of [["f16", 143], ["f15", 147], ["f18", 140], ["a10", 128], ["b52", 128], ["e767", 132]] as const) near(slow(id, jetSpec(id).landing, -1) * 1.3, kt, 9, id);
  });
  it("turns as hard as it may where it's said to, and can keep up most of that only at its best speed", () => {
    for (const [id, least, most] of [["f16", 8.2, 10], ["f15", 7.5, 9.6], ["f18", 6.5, 8.5], ["a10", 3, 4.6]] as const) {
      let held = 0; for (let m = 0.3; m < 1.2; m += 0.05) for (let n = 1; n < 11; n += 0.2) if ((spare(id, m, 0, n) ?? -1) > 0) held = Math.max(held, n); near(held, (least + most) / 2, (most - least) / 2 + 0.01, id);
    }
  });
  it("reaches its top speed by flying there", () => {
    for (const [id, h, from] of [["f16", 12_200, 1.7], ["f18", 12_200, 1.35], ["a10", 100, 0.45]] as const) {
      const c = inAir(id, h, from), m = c.model, p = published(id); m.levers.burner = m.spec.jet!.burner ? 1 : 0; m.burner = m.levers.burner; c.law.path = 0; let most = 0; go(c, 420, () => { most = Math.max(most, m.mach); m.pos.x = m.pos.z = 0; });
      near(most, p.high[0], p.high[0] * 0.06, id); near(m.mach, p.high[0], p.high[0] * 0.06, id); expect(Math.abs(m.pos.y - h)).toBeLessThan(400);
    }
  }, 60000);
});

describe("in the hand, a jet", () => {
  for (const id of FIGHTERS) for (const help of ["full", "less"] as const) it(`${id}, ${help} help`, () => {
    const s = jetSpec(id), j = s.jet!, start = id === "a10" ? 0.5 : 0.85; let c = inAir(id, 4000, start), m = c.model; c.help = help; go(c, 2);
    // rolls as fast as asked, and stops where it's let go
    let quick = 0; c.hands.roll = 1; go(c, 1.2, () => { quick = Math.max(quick, m.spin.z); }); near(quick, j.roll * (help === "full" ? 0.8 : 1), j.roll * 0.05, "roll"); c.hands.roll = 0; go(c, 0.45); expect(Math.abs(m.spin.z), "stops rolling").toBeLessThan(14 * D); expect(Math.abs(m.beta)).toBeLessThan(2.5 * D);
    // pulls to its limit, quickly, not past it, nor past the angle its wing holds at
    c = inAir(id, 4000, start); m = c.model; c.help = help; go(c, 1); let g = 0, a = 0, t90 = 9; const can = Math.min(j.most, 5); c.hands.pitch = 1; go(c, 2.5, t => { g = Math.max(g, m.g); a = Math.max(a, m.alpha); if (m.g > can * 0.9 && t < t90) t90 = t; });
    expect(g).toBeGreaterThan(can * 0.93); expect(g).toBeLessThan(j.most * 1.03); expect(t90).toBeLessThan(0.95); go(c, 20, () => { a = Math.max(a, m.alpha); }); expect(a).toBeLessThan(j.alpha + 2 * D); expect(m.broke).toBeNull(); expect(Math.abs(m.beta)).toBeLessThan(2 * D);
    // held right back with no power: it sinks, and answers; it doesn't fall off
    c = inAir(id, 4000, 0.35); m = c.model; c.help = help; m.levers.thrust = 0; c.hands.pitch = 1; a = 0; go(c, 14, () => { a = Math.max(a, m.alpha); }); expect(a).toBeLessThan(m.stall + 1 * D); c.hands.pitch = -0.4; m.levers.thrust = 1; go(c, 9); c.hands.pitch = 0; go(c, 2); expect(m.cas).toBeGreaterThan(m.stallSpeed());
    if (help === "full") {
      // banked and let go, it goes round at its height
      c = inAir(id, 4000, start); m = c.model; go(c, 2); c.hands.roll = 1; go(c, id === "a10" ? 0.8 : 0.36); c.hands.roll = 0; go(c, 1.5); const b = m.roll, h = m.pos.y, yaw = m.yaw; expect(b).toBeGreaterThan(30 * D); expect(b).toBeLessThan(75 * D); go(c, 10); expect(Math.abs(m.pos.y - h)).toBeLessThan(45); near(m.roll, b, 4 * D); expect(Math.abs(m.yaw - yaw)).toBeGreaterThan(0.2);
      // dived at the ground from any way up, it's out again by itself
      for (const over of [0, 2.4]) { c = inAir(id, 2500, start); m = c.model; go(c, 1); c.hands.roll = over ? 1 : 0; go(c, over ? 1 : 0.1); c.hands.roll = 0; c.hands.pitch = over ? 0.5 : -1; go(c, 3.5); c.hands.pitch = 0; let low = 9e9; go(c, 45, () => { low = Math.min(low, m.above); }); expect(m.broke, `${over}`).toBeNull(); expect(low).toBeGreaterThan(6); }
    }
  }, 60000);
  it("lights its burner a moment after the stop, and puts it out before the throttle comes back", () => {
    const c = inAir("f16", 3000, 0.8), m = c.model, seen: boolean[] = []; c.onStop = l => { seen.push(l); }; m.levers.thrust = 0.8; go(c, 0.2); c.hands.up = 1; let at = 0; go(c, 3, t => { if (!at && m.levers.burner > 0) { at = t; expect(m.levers.thrust).toBeGreaterThan(0.99); } }); expect(at).toBeGreaterThan(0.5); expect(m.burner).toBeGreaterThan(0.95); expect(m.push).toBeGreaterThan(jetSpec("f16").thrust * 0.75);
    c.hands.up = 0; go(c, 2); expect(m.burner).toBeGreaterThan(0.95); c.hands.down = 1; go(c, 0.7); expect(m.levers.burner).toBe(0); expect(m.levers.thrust).toBeGreaterThan(0.9); go(c, 1); expect(m.levers.thrust).toBeLessThan(0.6); expect(seen).toEqual([true, false]);
    const a = inAir("a10", 3000, 0.4); a.hands.up = 1; go(a, 4); expect(a.model.levers.burner).toBe(0);
  });
  it("neither makes nor loses energy that the air and the engine didn't", () => {
    const c = inAir("f16", 5000, 0.8), m = c.model, e = () => m.mass * W * m.pos.y + 0.5 * m.mass * m.vel.lengthSq(), from = e(); let work = 0;
    go(c, 30, t => { c.hands.pitch = Math.sin(t * 0.9) * 0.6; c.hands.roll = Math.sin(t * 0.7); work += (m.push * Math.cos(m.alpha) * Math.cos(m.beta) - m.drag) * m.air * DT; }); expect(Math.abs(e() - from - work) / from).toBeLessThan(0.02);
  });
});

describe("off the ground and back on it", () => {
  const s: Strip = { name: "33", x: 0, z: 0, y: 0, yaw: 0.6, length: 3500, width: 60 };
  // (as published at the most each may weigh, where it is: an A-10 off in 1,220 m, a B-52 in about 2,900; the others' as such planes do)
  const RUN: Record<JetId, readonly [usual: number, heavy: number]> = { f16: [560, 1150], f15: [520, 1100], f18: [480, 1000], a10: [600, 1280], b52: [750, 2600], e767: [980, 1600] };
  for (const id of JET_IDS) it(id, () => {
    for (const heavy of [true, false]) {
      const c = new Crew(flat), m = c.model, spec = m.spec = jetSpec(id); m.mass = heavy ? spec.takeoff : spec.usual; m.stand(Math.sin(s.yaw) * 60, Math.cos(s.yaw) * 60, s.yaw); m.running = true; m.levers.flaps = takeoffFlaps(m); c.strips = [s]; c.take(); go(c, 10); expect(Math.hypot(m.pos.y - spec.cg.up)).toBeLessThan(0.25); expect(m.speed).toBeLessThan(0.05);
      let off = 0, stage = 0;
      for (let t = 0; t < 900; t += DT) {
        const at = onto(s, m.pos.x, 0, m.pos.z);
        if (stage === 0) { c.hands.up = 1; c.hands.pitch = m.cas > c.rotate && m.above < 3 ? 0.8 : 0; if (!off && !m.grounded) off = at.along - 60; if (m.above > 30) m.levers.gear = false; if (m.above > 320) { if (heavy) break; c.hands.up = c.hands.pitch = 0; c.toggle(); expect(c.pilot.on).toBe(true); c.pilot.height = 660; c.pilot.speed = 105; c.pilot.heading = s.yaw + Math.PI / 2; m.levers.flaps = spec.flaps.length < 5 ? 0 : 1; stage = 1; } }
        else if (stage === 1 && Math.abs(at.right) > 4200) { c.pilot.heading = s.yaw + Math.PI; stage = 2; } else if (stage === 2 && at.out > 13000) { c.pilot.land(m, c.law, s); stage = 3; }
        c.step(DT); expect(m.broke, `${stage} ${t}`).toBeNull(); if (stage === 3 && m.settled && m.speed < 0.2) break;
      }
      const run = RUN[id][heavy ? 1 : 0]; near(off, run, run * 0.12, `run ${heavy}`);
      if (!heavy) { const at = onto(s, m.pos.x, 0, m.pos.z), down = onto(s, m.touch!.x, 0, m.touch!.z).along; expect(stage).toBe(3); expect(m.speed).toBeLessThan(0.3); expect(m.touch!.sink).toBeLessThan(2.1); expect(m.touch!.bounces).toBe(0); expect(Math.abs(at.right)).toBeLessThan(5); expect(at.along - down).toBeLessThan(2100); }
    }
  }, 60000);
});
