import { appendFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AtTheWheel, type WheelNow } from "../src/playground/drive/AtTheWheel";
import { personaOf } from "../src/engine/character/persona";
import { whoDrives } from "../src/world/traffic/drivers";

/*
 * What a driver does besides steer (AtTheWheel.ts): the head into the turn, to the mirrors, over the
 * shoulder; the body going with the car; the right hand to the horn and the lever. All of it eased:
 * nothing jumps, whatever the frame rate.
 */

const DT = 1 / 60;
const still: WheelNow = { steer: 0, speed: 0, accel: 0, side: 0 };
const cruise: WheelNow = { steer: 0, speed: 20, accel: 0, side: 0 };
function run(w: AtTheWheel, secs: number, now: WheelNow | ((t: number) => WheelNow), dt = DT) {
  const out: { t: number; look: number; nod: number; leanX: number; leanY: number; horn: number; shift: number; twist: number }[] = [];
  for (let t = 0; t < secs; t += dt) {
    w.update(dt, typeof now === "function" ? now(t) : now);
    out.push({ t, look: w.look, nod: w.nod, leanX: w.leanX, leanY: w.leanY, horn: w.horn, shift: w.shift, twist: w.twist });
  }
  return out;
}
/** the biggest change from a frame to the next, and of that change (its speed's jump), per second */
function jumps(a: number[], dt = DT) {
  let d1 = 0, d2 = 0;
  for (let i = 1; i < a.length; i++) { d1 = Math.max(d1, Math.abs(a[i]! - a[i - 1]!) / dt); if (i > 1) d2 = Math.max(d2, Math.abs(a[i]! - 2 * a[i - 1]! + a[i - 2]!) / dt / dt); }
  return { d1, d2 };
}

describe("somebody at the wheel", () => {
  it("looks into the turn, more the more the wheel's over, and ahead again after", () => {
    const w = new AtTheWheel(5, 0);
    const left = run(w, 1.5, { ...cruise, steer: 0.8, side: 3 }).at(-1)!;
    expect(left.look).toBeGreaterThan(0.2); expect(left.look).toBeLessThan(0.4);
    const right = run(w, 1.5, { ...cruise, steer: -0.4, side: -2 }).at(-1)!;
    expect(right.look).toBeLessThan(-0.1); expect(right.look).toBeGreaterThan(left.look * -1);
    // (a careless one: no mirror in the next second and a half)
    expect(Math.abs(run(new AtTheWheel(5, 0), 1.5, { ...cruise, steer: 0 }).at(-1)!.look)).toBeLessThan(0.02);
  });

  it("glances at the mirrors now and then: the careful every few seconds, the careless far less; never in the middle of a turn or standing still", () => {
    const glances = (careful: number, now: WheelNow, seed = 9) => {
      const w = new AtTheWheel(seed, careful);
      let n = 0, up = false;
      for (const s of run(w, 240, now)) { const g = Math.abs(s.look) > 0.25; if (g && !up) n++; up = g; }
      return n;
    };
    const many = glances(1, cruise), few = glances(0, cruise);
    expect(many).toBeGreaterThan(30); expect(many).toBeLessThan(110);
    expect(few).toBeGreaterThan(8); expect(few).toBeLessThan(many * 0.6);
    expect(glances(1, still)).toBe(0);
    // (three mirrors: the middle one, up to the right; the door's; the far door's)
    const w = new AtTheWheel(3, 1), seen = new Set<string>();
    let peak = 0;
    for (const s of run(w, 300, cruise)) {
      if (Math.abs(s.look) > 0.2) { if (Math.abs(s.look) > Math.abs(peak)) peak = s.look; continue; }
      if (peak) seen.add(peak > 0.5 ? "door" : peak < -0.65 ? "far door" : peak < -0.25 && peak > -0.45 ? "middle" : "?");
      peak = 0;
    }
    expect([...seen].sort()).toEqual(["door", "far door", "middle"]);
    // (different people, different moments)
    const when = (seed: number) => run(new AtTheWheel(seed, 0.7), 60, cruise).findIndex(s => Math.abs(s.look) > 0.25);
    expect(new Set([1, 2, 3, 4, 5, 6].map(when)).size).toBeGreaterThan(4);
  });

  it("looks to the side they've signalled to before moving over, and round over the right shoulder going backwards", () => {
    const w = new AtTheWheel(4, 0.2);
    run(w, 1, cruise);
    const left = run(w, 0.5, { ...cruise, indicator: 1 });
    expect(Math.max(...left.map(s => s.look))).toBeGreaterThan(0.5);
    run(w, 2, { ...cruise, indicator: 0 });
    const right = run(w, 0.5, { ...cruise, indicator: -1 });
    expect(Math.min(...right.map(s => s.look))).toBeLessThan(-0.55);
    const back = run(new AtTheWheel(4, 0.2), 1.5, { steer: 0, speed: 2, reverse: true, accel: 0, side: 0 }).at(-1)!;
    expect(back.look).toBeLessThan(-0.95); expect(back.twist).toBeLessThan(-0.3);
  });

  it("goes with the car: forward under the brakes, back pulling away, out of the bend; a few degrees, no more", () => {
    const w = new AtTheWheel(2, 0.5);
    const brake = run(w, 1.2, { ...cruise, accel: -6 }).at(-1)!;
    expect(brake.leanY).toBeGreaterThan(0.05); expect(brake.leanY).toBeLessThan(0.11);
    const pull = run(w, 1.2, { ...cruise, accel: 3 }).at(-1)!;
    expect(pull.leanY).toBeLessThan(-0.01); expect(pull.leanY).toBeGreaterThan(-0.04);
    // (turning left the car pulls to its left: they're thrown to the right)
    const bend = run(w, 1.2, { ...cruise, steer: 0.5, side: 4 }).at(-1)!;
    expect(bend.leanX).toBeLessThan(-0.04); expect(bend.leanX).toBeGreaterThan(-0.08);
    expect(Math.abs(run(w, 1.5, { ...cruise, accel: -40, side: 40 }).at(-1)!.leanX)).toBeLessThan(0.09);
    const rest = run(w, 2, cruise).at(-1)!;
    expect(Math.abs(rest.leanX) + Math.abs(rest.leanY)).toBeLessThan(0.003);
  });

  it("the right hand goes to the horn while it sounds, to the lever pulling away and after standing a while, and back to the wheel", () => {
    const w = new AtTheWheel(8, 0.5);
    const hoot = run(w, 0.4, { ...cruise, horn: true });
    expect(hoot.find(s => s.horn > 0.9)!.t).toBeLessThan(0.2);
    const after = run(w, 1, cruise);
    expect(after.at(-1)!.horn).toBe(0);
    expect(after.find(s => s.horn < 0.1)!.t).toBeLessThan(0.5);
    // (stood at a light: a hand to the lever after a few seconds, for a moment; and again as they pull away)
    const stood = run(w, 9, still);
    expect(Math.max(...stood.map(s => s.shift))).toBeGreaterThan(0.9);
    expect(stood.at(-1)!.shift).toBe(0);
    expect(stood.find(s => s.shift > 0.5)!.t).toBeGreaterThan(2.4);
    const away = run(w, 3, t => ({ steer: 0, speed: 2 * t, accel: 2, side: 0 }));
    expect(Math.max(...away.map(s => s.shift))).toBeGreaterThan(0.9);
    expect(away.at(-1)!.shift).toBe(0);
    // (held: as long as it's held)
    expect(run(w, 2, { ...cruise, lever: true }).at(-1)!.shift).toBeGreaterThan(0.99);
  });

  it("nothing about it is sudden: the head, the lean and the hands, at 30, 60 and 165 frames a second", () => {
    for (const hz of [30, 60, 165]) {
      const w = new AtTheWheel(11, 1), dt = 1 / hz;
      // (a drive with everything in it: bends, a stop, a horn, a signal, backing up)
      const drive = (t: number): WheelNow => {
        const leg = Math.floor(t / 4) % 6;
        return {
          steer: leg === 1 ? 0.9 : leg === 4 ? -0.7 : 0, speed: leg === 2 ? 0 : leg === 5 ? 2 : 14, reverse: leg === 5, accel: leg === 2 ? -7 : leg === 3 ? 3 : 0, side: leg === 1 ? 5 : leg === 4 ? -4 : 0,
          indicator: leg === 3 ? 1 : 0, horn: leg === 0 && t % 4 > 2 && t % 4 < 2.5, lever: false, talker: leg === 0 ? -0.9 : null,
        };
      };
      const s = run(w, 48, drive, dt);
      const head = jumps(s.map(x => x.look), dt), lean = jumps(s.map(x => x.leanY), dt), sway = jumps(s.map(x => x.leanX), dt);
      // (a head turns at 4 rad/s at the most, and gets there without a jerk; the body sways slower still)
      expect(head.d1, `${hz}`).toBeLessThan(4.2); expect(head.d2, `${hz}`).toBeLessThan(62);
      expect(lean.d1, `${hz}`).toBeLessThan(0.3); expect(sway.d1, `${hz}`).toBeLessThan(0.3);
      expect(lean.d2, `${hz}`).toBeLessThan(4); expect(sway.d2, `${hz}`).toBeLessThan(4);
      for (const k of ["horn", "shift"] as const) expect(jumps(s.map(x => x[k]), dt).d1, `${k} ${hz}`).toBeLessThan(21);
    }
  });

  it("the hand sets off for the horn and the lever and arrives: no faster in the first frame than after, for the traffic's drivers at any frame time", () => {
    // (it went half the way in one frame at 30 a second: 9 cm of the hand. A fifth of the way at the most, now, and
    // never its fastest in the first frame)
    for (const hz of [20, 30, 60]) for (const uid of [3, 11, 40]) {
      const dt = 1 / hz, w = new AtTheWheel(whoDrives(uid), personaOf(whoDrives(uid)));
      run(w, 2, cruise, dt);
      const hoot = run(w, 0.8, { ...cruise, horn: true }, dt).map(x => x.horn);
      expect(hoot[0]!, `${hz} ${uid}`).toBeLessThan(0.3);
      expect(Math.max(...hoot.map((x, i) => x - (hoot[i - 1] ?? 0))), `${hz} ${uid}`).toBeLessThan(hz < 30 ? 0.42 : 0.31);
      expect(hoot.at(-1)!, `${hz} ${uid}`).toBeGreaterThan(0.97); expect(Math.max(...hoot)).toBeLessThanOrEqual(1);
      expect(hoot.findIndex(x => x > 0.9) * dt, `${hz} ${uid}`).toBeLessThan(0.45);
      const back = run(w, 0.8, cruise, dt).map(x => x.horn);
      expect(Math.max(...back.map((x, i) => (back[i - 1] ?? hoot.at(-1)!) - x)), `${hz} ${uid}`).toBeLessThan(hz < 30 ? 0.3 : 0.2);
      const lever = run(w, 1.2, { ...cruise, lever: true }, dt).map(x => x.shift);
      expect(Math.max(...lever.map((x, i) => x - (lever[i - 1] ?? 0))), `${hz} ${uid}`).toBeLessThan(hz < 30 ? 0.2 : 0.13);
      expect(lever.at(-1)!).toBeGreaterThan(0.98);
    }
    // (the player's: smarter, the horn's under the thumb; still not all at once)
    const mine = run(new AtTheWheel(1, 0.5), 0.4, { ...cruise, horn: true }).map(x => x.horn);
    expect(mine.findIndex(x => x > 0.9) * DT).toBeLessThan(0.2);
    expect(Math.max(...mine.map((x, i) => x - (mine[i - 1] ?? 0)))).toBeLessThan(0.14);
  });

  it("who's at the wheel shows: some sit forward over it, some back and to a side, most straight; only some take the lever at a light", () => {
    let forward = 0, aside = 0, straight = 0, lever = 0, left = 0;
    const N = 400, sits = new Set<string>();
    for (let uid = 1; uid <= N; uid++) {
      const seed = whoDrives(uid), p = personaOf(seed), w = new AtTheWheel(seed, p);
      // (sat so from the first frame: nobody sits up as they come into view)
      const first = { x: w.leanX, y: w.leanY };
      const rest = run(w, 3, cruise).at(-1)!;
      expect(rest.leanX).toBeCloseTo(first.x, 3); expect(rest.leanY).toBeCloseTo(first.y, 3);
      // (never back into the seat, never over far)
      expect(rest.leanY).toBeGreaterThanOrEqual(-1e-6); expect(rest.leanY).toBeLessThan(0.13); expect(Math.abs(rest.leanX)).toBeLessThan(0.075);
      if (rest.leanY > 0.03) forward++;
      if (Math.abs(rest.leanX) > 0.02) { aside++; if (rest.leanX > 0) left++; }
      if (rest.leanY < 0.012 && Math.abs(rest.leanX) < 0.01) straight++;
      sits.add(`${rest.leanX.toFixed(2)},${rest.leanY.toFixed(2)}`);
      // (in a hurry: over the wheel)
      if (p.hurry > 0.8) expect(rest.leanY, `${uid}`).toBeGreaterThan(0.015);
      if (p.hurry > 0.7) expect(Math.abs(rest.leanX), `${uid}`).toBeLessThan(1e-6);
      // stood at a light a good while, then away
      const stood = run(w, 7, still), away = run(w, 2, t => ({ steer: 0, speed: 2 * t, accel: 2, side: 0 }));
      const took = Math.max(...stood.map(x => x.shift)) > 0.9;
      if (took) { lever++; expect(Math.max(...away.map(x => x.shift))).toBeGreaterThan(0.9); }
      else { expect(Math.max(...stood.map(x => x.shift))).toBe(0); expect(Math.max(...away.map(x => x.shift))).toBe(0); }
      // (the car still moves them all, from however they sit)
      const braked = run(w, 1, { ...cruise, accel: -6 }).at(-1)!;
      expect(braked.leanY - rest.leanY).toBeGreaterThan(0.05);
      // (and backing up they come off the door to look round)
      if (Math.abs(rest.leanX) > 0.04) expect(Math.abs(run(w, 2, { steer: 0, speed: 2, reverse: true, accel: 0, side: 0 }).at(-1)!.leanX)).toBeLessThan(Math.abs(rest.leanX) * 0.5);
    }
    expect(forward / N).toBeGreaterThan(0.12); expect(forward / N).toBeLessThan(0.6);
    expect(aside / N).toBeGreaterThan(0.1); expect(aside / N).toBeLessThan(0.5);
    expect(left).toBeGreaterThan(aside * 0.35); expect(left).toBeLessThan(aside * 0.85);
    expect(straight / N).toBeGreaterThan(0.1);
    expect(lever / N).toBeGreaterThan(0.25); expect(lever / N).toBeLessThan(0.65);
    expect(sits.size).toBeGreaterThan(25);
    // (the player sits straight, and takes the lever: as before)
    const me = new AtTheWheel(1, 0.5);
    expect(me.leanX).toBe(0); expect(me.leanY).toBe(0);
    if (process.env.SAY) appendFileSync(process.env.SAY, `at the wheel, of ${N}: forward ${forward}, to a side ${aside} (left ${left}), straight ${straight}, take the lever ${lever}, ways of sitting ${sits.size}\n`);
  });
});
