import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { AIRLINER, airAt } from "../src/engine/flight/airliner";
import { FLIGHT_STEP, FlightModel, type Ground, type Wind } from "../src/engine/flight/FlightModel";
import { FlightLaw, wrap } from "../src/engine/flight/law";
import { onto, type Strip } from "../src/engine/flight/pilot";
import { Crew } from "../src/engine/flight/crew";
import { AIRFIELD } from "../src/world/real/airfield/data";

/** The airliner against published figures, and flown: by its own pilot and by somebody with ordinary thumbs. */
const D = Math.PI / 180, KT = 0.514444, W = 9.80665;
const flat: Ground = { height: () => 60, sea: () => false };
const still = () => new FlightModel(flat);
const blow = (x: number, z: number): Wind => (_x, _y, _z, h, o) => { const k = Math.min(2, (Math.max(h, 1) / 10) ** 0.16); o.set(x * k, 0, z * k); };
/** level (or up at `path`) with these levers for a while: what's left over */
function fly(mass: number, h: number, speed: number, thrust: number, secs = 25, path = 0, gust?: (m: FlightModel, t: number) => void): FlightModel {
  const m = still(), law = new FlightLaw(), st = { pitch: 0, roll: 0, yaw: 0 }; m.mass = mass; m.launch(0, h, 0, 0, speed); law.take(m); law.auto = { path, bank: 0 }; m.levers.thrust = thrust;
  for (let t = 0; t < secs; t += FLIGHT_STEP) { gust?.(m, t); law.step(FLIGHT_STEP, m, st); m.step(FLIGHT_STEP); }
  return m;
}
const near = (v: number, want: number, by: number) => { expect(v).toBeGreaterThan(want - by); expect(v).toBeLessThan(want + by); };

describe("the airliner's figures", () => {
  it("stalls and comes in at about the published speeds", () => {
    const m = still(); m.launch(0, 1000, 0, 0, 90);
    // (149 knots at the most it lands at, flaps out; lift-off near 170 with everything on board)
    m.mass = AIRLINER.landing; m.flapDeg = 35; near(m.stallSpeed() * 1.3 / KT, 149, 6);
    m.mass = AIRLINER.takeoff; m.flapDeg = 15; near(m.stallSpeed() * 1.14 / KT, 167, 8);
    m.flapDeg = 0; near(m.stallSpeed() / KT, 188, 10);
  });
  it("climbs as steeply as such a plane does, light and heavy", () => {
    const roc = (mass: number, h: number, kt: number) => { const m = fly(mass, h, kt * KT * Math.sqrt(1.225 / airAt(h).density), 1, 15, 0.04); return (m.push - m.drag) / (m.mass * W) * m.speed * 196.85; };
    near(roc(230e3, 500, 250), 4300, 900);
    expect(roc(180e3, 9000, 280)).toBeGreaterThan(1200);
    expect(roc(259e3, 9500, 290)).toBeLessThan(1500);
  });
  it("cruises at Mach 0.82, near 890 km/h, with some 16 of lift for one of drag", () => {
    const m = fly(200e3, 10000, 0.82 * airAt(10000).sound, 0.8, 40);
    near(m.mach, 0.82, 0.015); near(m.speed * 3.6, 886, 25); near(m.mass * W / m.drag, 16.5, 1.5); expect(m.push / 3).toBeLessThan(60_000);
  });
  it("runs up its engines in seconds, not at once", () => {
    const m = still(); m.stand(0, 0, 0); m.running = true; for (let t = 0; t < 12; t += FLIGHT_STEP) m.step(FLIGHT_STEP);
    m.levers.thrust = 1; let t = 0; while (m.engine < 0.95 && t < 20) { m.step(FLIGHT_STEP); t += FLIGHT_STEP; } near(t, 5.5, 2);
  });
  it("stands still on its wheels, sat as it's drawn", () => {
    const m = still(); m.stand(3, 4, 1); m.running = true; for (let t = 0; t < 20; t += FLIGHT_STEP) m.step(FLIGHT_STEP);
    const o = m.origin(new THREE.Vector3()); expect(Math.hypot(o.x - 3, o.z - 4)).toBeLessThan(0.05); near(o.y, 60, 0.06); near(m.pitch / D, -1.36, 0.4); expect(m.vel.length()).toBeLessThan(0.02);
  });
});

describe("its balance", () => {
  it("comes back to its nose by itself when the air pushes it, hands off and no computers", () => {
    // (trimmed; then a gust from below: the angle settles again in a few seconds and doesn't grow)
    const m = still(), law = new FlightLaw(), st = { pitch: 0, roll: 0, yaw: 0 }; m.launch(0, 3000, 0, 0, 170); law.take(m); law.auto = { path: 0, bank: 0 }; m.levers.thrust = 0.6;
    for (let t = 0; t < 20; t += FLIGHT_STEP) { law.step(FLIGHT_STEP, m, st); m.step(FLIGHT_STEP); }
    const a = m.alpha; m.vel.y -= 6; m.sense(); const first = Math.abs(m.alpha - a); let last = 0;
    for (let t = 0; t < 8; t += FLIGHT_STEP) { m.step(FLIGHT_STEP); if (t > 6) last = Math.max(last, Math.abs(m.alpha - a)); }
    expect(first).toBeGreaterThan(1.5 * D); expect(last).toBeLessThan(first * 0.2);
  });
  it("weathercocks into a sideslip, and lifts the wing it slips towards", () => {
    const m = still(); m.launch(0, 3000, 0, 0, 170); m.vel.x -= 12; m.sense(); // (to its right, so the air's from the right)
    expect(m.beta).toBeGreaterThan(0); expect(m.turning.y).toBeLessThan(0); // nose to the right
    expect(m.turning.z).toBeLessThan(0); // right wing up
  });
  it("neither makes nor loses energy that the air and the engines didn't", () => {
    const m = still(), law = new FlightLaw(), st = { pitch: 0, roll: 0, yaw: 0 }; m.launch(0, 3000, 0, 0, 170); law.take(m); m.levers.thrust = 0.5;
    const energy = () => m.mass * W * m.pos.y + 0.5 * m.mass * m.vel.lengthSq(); let work = 0; const from = energy();
    for (let t = 0; t < 30; t += FLIGHT_STEP) { st.pitch = Math.sin(t * 0.7) * 0.6; st.roll = Math.sin(t * 0.4); law.step(FLIGHT_STEP, m, st); m.step(FLIGHT_STEP); const nose = new THREE.Vector3(0, 0, 1).applyQuaternion(m.rot); work += (m.push * nose.dot(m.vel) - m.drag * m.air) * FLIGHT_STEP; }
    expect(Math.abs(energy() - from - work) / from).toBeLessThan(0.012);
  });
  it("stalls when it's held up too slow without help, and with help it isn't let", () => {
    for (const help of ["less", "full"] as const) {
      const m = still(), law = new FlightLaw(), st = { pitch: 0.7, roll: 0, yaw: 0 }; law.help = help; m.launch(0, 3000, 0, 0, 120); law.take(m); let shook = 0, most = -9, low = 1e9;
      for (let t = 0; t < 60; t += FLIGHT_STEP) { law.step(FLIGHT_STEP, m, st); m.step(FLIGHT_STEP); shook = Math.max(shook, m.buffet); most = Math.max(most, m.alpha - m.stall); low = Math.min(low, m.cas); }
      if (help === "less") { expect(shook).toBeGreaterThan(0.6); expect(most).toBeGreaterThan(0); }
      else { expect(most).toBeLessThan(-1 * D); expect(low).toBeGreaterThan(m.stallSpeed() * 1.0); expect(Math.abs(m.roll)).toBeLessThan(3 * D); }
    }
  });
});

describe("in the hand", () => {
  const steady = (help: "full" | "less" = "full", v = 170, mass = 178e3) => { const m = still(), law = new FlightLaw(); law.help = help; m.mass = mass; m.launch(0, 2000, 0, 0, v); law.take(m); m.levers.thrust = 0.5; const st = { pitch: 0, roll: 0, yaw: 0 }; const go = (secs: number, each?: () => void) => { for (let t = 0; t < secs; t += FLIGHT_STEP) { law.step(FLIGHT_STEP, m, st); m.step(FLIGHT_STEP); each?.(); } }; go(12); return { m, law, st, go }; };
  it("banks when the stick's over, holds it when it's let go, and never past what's comfortable", () => {
    for (const [v, mass] of [[90, 140e3], [170, 178e3], [215, 250e3]] as const) {
      const { m, st, go } = steady("full", v, mass); if (v === 90) { m.levers.flaps = 2; go(12); }
      let fastest = 0, over = 0; st.roll = 1; go(1.2, () => { fastest = Math.max(fastest, Math.abs(m.spin.z)); }); st.roll = 0; go(3); const held = m.roll;
      expect(held).toBeGreaterThan(5 * D); go(6, () => { over = Math.max(over, Math.abs(m.roll - held)); }); expect(over).toBeLessThan(1 * D); expect(fastest).toBeLessThan(19 * D);
      st.roll = 1; go(8); expect(m.roll).toBeLessThan(35 * D); near(m.roll / D, 33, 2.5); expect(Math.abs(m.beta)).toBeLessThan(1.5 * D);
      // (and it doesn't lose height in the turn)
      expect(Math.abs(m.path)).toBeLessThan(1.2 * D);
    }
  });
  it("answers without hunting: a bank and a climb asked for are come to once, not past and back", () => {
    const { m, st, go } = steady(); st.pitch = 1; go(2); st.pitch = 0; go(2.5); const p = m.path; expect(p).toBeGreaterThan(2 * D); let lo = 9, hi = -9; go(8, () => { lo = Math.min(lo, m.path); hi = Math.max(hi, m.path); }); expect(hi - lo).toBeLessThan(0.5 * D); near(m.path / D, p / D, 0.4);
  });
  it("is no rougher than an airline passenger would put up with", () => {
    const { m, st, go } = steady(); let lo = 9, hi = -9; const see = () => { lo = Math.min(lo, m.g); hi = Math.max(hi, m.g); }; st.pitch = 1; go(2, see); st.pitch = -1; go(3, see); st.pitch = 0; go(3, see); expect(lo).toBeGreaterThan(0.35); expect(hi).toBeLessThan(1.75);
  });
  it("with less help keeps the nose where it's put, and may be banked steeply", () => {
    const { m, st, go } = steady("less"); st.pitch = 0.8; go(1.5); st.pitch = 0; go(2); const p = m.pitch; go(3); near(m.pitch / D, p / D, 0.8); st.roll = 1; go(5); expect(m.roll).toBeGreaterThan(50 * D);
  });
});

const strip = (r: { a: { x: number; z: number }; b: { x: number; z: number }; length: number; width: number }, back: boolean, name = ""): Strip => { const [a, b] = back ? [r.b, r.a] : [r.a, r.b]; return { name, x: a.x, z: a.z, y: 60, yaw: Math.atan2(b.x - a.x, b.z - a.z), length: Math.hypot(b.x - a.x, b.z - a.z), width: r.width }; };
const runways = AIRFIELD.runways.map(r => ({ ...r, a: { x: r.a[0], z: r.a[1] }, b: { x: r.b[0], z: r.b[1] } }));

/** lined up at the start of `s`, engines running, flaps for it */
function lined(s: Strip, mass: number, wind: Wind | null = null): Crew {
  const c = new Crew(flat, wind); c.model.mass = mass; c.strips = [s];
  c.model.stand(s.x + Math.sin(s.yaw) * 60, s.z + Math.cos(s.yaw) * 60, s.yaw); c.model.running = true; c.model.levers.flaps = 2; c.take(); for (let t = 0; t < 10; t += FLIGHT_STEP) c.step(FLIGHT_STEP); return c;
}
describe("flown", () => {
  it("takes off from every runway, both ways, at every weight, well before its end", () => {
    for (const r of runways) for (const back of [false, true]) for (const [mass, wx] of [[140e3, 0], [178e3, 6], [250e3, -5]] as const) {
      const s = strip(r, back), c = lined(s, mass, blow(wx, 3)), m = c.model; let off = 0;
      for (let t = 0; t < 75 && !(m.above > 60); t += FLIGHT_STEP) { c.hands.up = 1; c.hands.pitch = m.cas > c.rotate && m.above < 3 ? 0.9 : 0; c.step(FLIGHT_STEP); if (!off && !m.grounded) off = onto(s, m.pos.x, 0, m.pos.z).along; }
      expect(m.broke).toBeNull(); expect(off).toBeGreaterThan(500); expect(off).toBeLessThan(s.length - 700); expect(Math.abs(onto(s, m.pos.x, 0, m.pos.z).right)).toBeLessThan(28); expect(m.above).toBeGreaterThan(60);
    }
  });
  it("goes round and lands itself on the middle line, softly, at several weights and winds", () => {
    for (const [mass, wx, wz] of [[135e3, 7, 5], [178e3, 0, 0], [192e3, -8, 6]] as const) {
      const s = strip(runways[0]!, false), c = lined(s, mass, blow(wx, wz)), m = c.model, p = c.pilot; let stage = 0;
      for (let t = 0; t < 900; t += FLIGHT_STEP) {
        if (stage === 0) { c.hands.up = 1; c.hands.pitch = m.cas > c.rotate && m.above < 3 ? 0.9 : 0; if (m.above > 30) m.levers.gear = false; if (m.above > 320) { c.hands.up = 0; c.toggle(); expect(p.on).toBe(true); p.height = 660; p.speed = 105; p.heading = s.yaw + 90 * D; m.levers.flaps = 1; stage = 1; } }
        else if (stage === 1 && Math.abs(onto(s, m.pos.x, 0, m.pos.z).right) > 4200) { p.heading = s.yaw + Math.PI; stage = 2; }
        else if (stage === 2 && onto(s, m.pos.x, 0, m.pos.z).out > 13000) { p.land(m, c.law, s); stage = 3; }
        c.step(FLIGHT_STEP); if (stage === 3 && m.settled && m.speed < 0.2) break;
      }
      const at = onto(s, m.pos.x, 0, m.pos.z); expect(m.broke).toBeNull(); expect(m.touch!.sink).toBeLessThan(1.8); expect(m.touch!.bounces).toBe(0); expect(Math.abs(at.right)).toBeLessThan(6); expect(at.along).toBeLessThan(2700); expect(m.speed).toBeLessThan(0.3);
    }
  });
  it("asked to land far too fast, slows down for it, or goes round if there isn't the room: never on to the runway like that", () => {
    const s = strip(runways[0]!, false), seen: string[] = [];
    for (const [out, h, v] of [[24000, 1100, 200], [18000, 1000, 170], [14000, 800, 170], [8500, 640, 195], [4000, 280, 150]] as const) {
      const c = new Crew(flat, blow(0, 0)), m = c.model; m.mass = 178e3; m.launch(s.x - Math.sin(s.yaw) * out, s.y + h, s.z - Math.cos(s.yaw) * out, s.yaw, v); m.levers.gear = false; m.gear = 0; m.levers.flaps = 0; m.flapDeg = 0; c.strips = [s]; c.take(); c.parked = false; c.step(FLIGHT_STEP);
      c.toggle(); expect(c.pilot.on).toBe(true); if (!c.pilot.strip) c.pilot.land(m, c.law, s); let least = 1e9;
      for (let t = 0; t < 420; t += FLIGHT_STEP) { c.step(FLIGHT_STEP); least = Math.min(least, m.above); if (m.settled && m.speed < 0.2 || c.pilot.wentRound && m.above > 450) break; }
      expect(m.broke).toBeNull(); seen.push(c.pilot.wentRound ? "round" : "down");
      if (c.pilot.wentRound) { expect(least).toBeGreaterThan(40); expect(m.levers.spoilers).toBe(0); expect(c.pilot.on).toBe(true); } else { expect(m.touch!.sink).toBeLessThan(1.9); expect(m.speed).toBeLessThan(0.3); }
    }
    expect(seen).toEqual(["down", "down", "round", "round", "round"]);
  });
  it("having broken off a landing it flies round by itself, clear of the ground and never steeply, and lands on the same runway", () => {
    for (const [k, back, out, h, v, right, mass, wx, wz] of [[0, false, 8500, 640, 195, 0, 178e3, 0, 0], [1, true, 4000, 280, 150, 300, 150e3, 6, -4], [2, false, 3000, 170, 90, -700, 190e3, -5, 5]] as const) {
      const s = strip(runways[k]!, back), c = new Crew(flat, blow(wx, wz)), m = c.model; m.mass = mass; m.launch(s.x - Math.sin(s.yaw) * out - Math.cos(s.yaw) * right, s.y + h, s.z - Math.cos(s.yaw) * out + Math.sin(s.yaw) * right, s.yaw, v); m.levers.gear = false; m.gear = 0; m.levers.flaps = 0; m.flapDeg = 0; c.strips = runways.flatMap(r => [strip(r, false), strip(r, true)]); c.take(); c.parked = false; c.step(FLIGHT_STEP);
      c.pilot.hold(m, c.law); c.pilot.land(m, c.law, s); let rounds = 0, low = 1e9, bank = 0, far = 0, t = 0; const legs: string[] = [];
      for (; t < 900 && !(m.settled && m.speed < 0.2); t += FLIGHT_STEP) {
        c.step(FLIGHT_STEP); if (c.pilot.wentRound) { c.pilot.wentRound = false; rounds++; } const R = c.pilot.round; if (R && legs.at(-1) !== R.leg) legs.push(R.leg);
        if (R) { low = Math.min(low, m.above); bank = Math.max(bank, Math.abs(m.roll)); far = Math.max(far, Math.hypot(m.pos.x - s.x, m.pos.z - s.z)); }
      }
      const at = `${s.name}: ${t.toFixed(0)} s, rounds ${rounds}, ${legs}, low ${low.toFixed(0)}, bank ${(bank / D).toFixed(0)}, far ${far.toFixed(0)}, sink ${m.touch?.sink.toFixed(2)}`;
      expect(m.broke, at).toBeNull(); expect(rounds, at).toBe(1); expect(legs, at).toEqual(["up", "across", "back"]); expect(low, at).toBeGreaterThan(35); expect(bank, at).toBeLessThan(29 * D); expect(far, at).toBeLessThan(15000); expect(t, at).toBeLessThan(620);
      expect(m.touch!.sink, at).toBeLessThan(1.9); const p = onto(s, m.pos.x, 0, m.pos.z); expect(Math.abs(p.right), at).toBeLessThan(6); expect(p.along, at).toBeGreaterThan(100); expect(p.along, at).toBeLessThan(s.length); if (process.env.SHOW) (globalThis as { shown?: string[] }).shown = [...((globalThis as { shown?: string[] }).shown ?? []), at];
    }
  });
  it("is brought in and set down softly by an ordinary player: late, coarse thumbs on the stick, nobody at the triggers", () => {
    const sinks: number[] = [];
    for (let i = 0; i < 6; i++) {
      const s = strip(runways[i % 3]!, i > 2), c = new Crew(flat, blow([0, 5, -6, 3, 0, -4][i]!, [0, 4, 3, -5, 2, 0][i]!)), m = c.model; c.strips = [s]; m.mass = [150e3, 178e3, 190e3][i % 3]!;
      const out = 9000, right = [350, -300, 200, -150, 400, 0][i]!; m.launch(s.x - Math.sin(s.yaw) * out - Math.cos(s.yaw) * right, 60 + 480 + i * 12, s.z - Math.cos(s.yaw) * out + Math.sin(s.yaw) * right, s.yaw + (i - 2) * 0.05, 90); m.levers.gear = true; m.gear = 1; m.levers.flaps = 4; m.flapDeg = 30; m.levers.thrust = 0.4; c.take();
      let seen: number[] = [], next = 0, noise = 7 + i; const rnd = () => (noise = (noise * 16807) % 2147483647) / 2147483647;
      const thumb = (v: number) => { const q = Math.round(v * 5) / 5; return Math.abs(q) < 0.15 ? 0 : Math.max(-1, Math.min(1, q)); };
      for (let t = 0; t < 240 && !(m.settled && m.speed < 1); t += FLIGHT_STEP) {
        if (t >= next) { // five looks a second, acted on a quarter of a second late, and not too exactly
          next = t + 0.2 + rnd() * 0.08; const p = onto(s, m.pos.x, m.pos.y - 4.7, m.pos.z);
          const drift = Math.sin(wrap(m.track - s.yaw)) * m.speed, wantBank = Math.max(-0.3, Math.min(0.3, -(p.right * 0.0011 - drift * 0.012))), low = m.above < 25;
          const wantPath = -3 * D - Math.max(-0.03, Math.min(0.035, p.over / 1500));
          seen = [low ? 0 : (wantPath - m.path) * 14 + (rnd() - 0.5) * 0.2, (wantBank - m.roll) * 2.4 + (rnd() - 0.5) * 0.2];
        }
        const h = c.hands; if (t > next - 0.02) { h.pitch = m.grounded ? 0 : thumb(seen[0] ?? 0); h.roll = m.grounded ? 0 : thumb(seen[1] ?? 0); }
        h.down = m.settled ? 1 : 0; c.step(FLIGHT_STEP);
      }
      const p = onto(s, m.touch!.x, 0, m.touch!.z); expect(m.broke).toBeNull(); sinks.push(m.touch!.sink); expect(Math.abs(p.right)).toBeLessThan(s.width / 2 - 10); expect(p.along).toBeGreaterThan(50); expect(p.along).toBeLessThan(1500); expect(m.speed).toBeLessThan(1.5);
    }
    expect(Math.max(...sinks)).toBeLessThan(1.4);
  });
  it("is pushed back off a stand, taxies and turns, and stops when it's let alone", () => {
    const c = new Crew(flat), m = c.model; m.stand(0, 0, 0); m.running = true; c.take(); const go = (secs: number) => { for (let t = 0; t < secs; t += FLIGHT_STEP) c.step(FLIGHT_STEP); };
    go(8); expect(m.speed).toBeLessThan(0.05); c.hands.down = 1; go(20); expect(c.pushed).toBe(true); expect(m.pos.z).toBeLessThan(-20); near(m.speed, 2.6, 0.6); c.hands.down = 0; go(5); expect(m.speed).toBeLessThan(0.15);
    c.hands.up = 0.5; go(14); expect(m.speed).toBeGreaterThan(2.5); c.hands.up = 0.32; c.hands.roll = 1; const y = m.yaw; go(12); expect(wrap(m.yaw - y)).toBeLessThan(-40 * D); expect(Math.abs(m.roll)).toBeLessThan(4 * D); c.hands.roll = 0; c.hands.up = 0; c.hands.down = 1; go(9); expect(m.speed).toBeLessThan(2.8);
  });
  it("turns back at the edge of the map, and doesn't come down on wings, nose or belly unbroken", () => {
    const c = new Crew(flat), m = c.model; m.launch(0, 3000, 0, 0.2, 240); m.levers.thrust = 0.7; c.bounds = { x0: -90000, x1: 90000, z0: -90000, z1: 3000 }; c.take(); let far = 0; for (let t = 0; t < 150; t += FLIGHT_STEP) { c.step(FLIGHT_STEP); far = Math.max(far, m.pos.z); }
    expect(far).toBeGreaterThan(3000); expect(far).toBeLessThan(19000); expect(Math.abs(wrap(m.track))).toBeGreaterThan(90 * D); expect(c.turningBack).toBe(false);
    for (const [pitch, path, why] of [[-0.15, -0.25, true], [0.1, -0.01, false]] as const) { const d = new Crew(flat), k = d.model; d.law.help = "less"; k.launch(0, why ? 70 : 61, 0, 0, why ? 80 : 90, pitch, path); d.take(); for (let t = 0; t < 12; t += FLIGHT_STEP) d.step(FLIGHT_STEP); expect(!!k.broke).toBe(why); if (!why) expect(k.scrape).toBeGreaterThan(0); }
  });
});
