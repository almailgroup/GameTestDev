import { describe, expect, it } from "vitest";
import { CONTROLS, type Control } from "../src/playground/ui/controls";
import { CREEP, driverInput, easePedal, FOOT, hornNote, settleStop, SOFT, steerLimit, steerSmooth, STOPPED, type Hands, type Roll } from "../src/engine/vehicle/logic";
import { driveSpec } from "../src/engine/vehicle/specs";
import { padIcon } from "../src/playground/ui/padIcons";

/**
 * Nothing sudden at the wheel (engine/vehicle/logic.ts): a pedal under a key eased down and up, the
 * steering gathering way and slowing into its mark, the last of a stop let off gently; and the
 * driver's other switches named on the help lines.
 */

const STEP = 1 / 60;

describe("a pedal under a key", () => {
  it("goes down and comes up over a foot's time, never in a step, and stops at the floor and the top", () => {
    for (const [down, up] of [[FOOT.gasDown, FOOT.gasUp], [FOOT.brakeDown, FOOT.brakeUp]] as const) {
      let p = 0, most = 0, t = 0;
      while (p < 1) { const was = p; p = easePedal(p, true, STEP, down, up); most = Math.max(most, p - was); t += STEP; expect(t).toBeLessThan(1); }
      expect(p).toBe(1);
      // (a short, natural time: a tenth to a quarter of a second, each step a small share of it)
      expect(t).toBeGreaterThan(0.1);
      expect(t).toBeLessThan(0.26);
      expect(most).toBeLessThan(0.15);
      t = 0; most = 0;
      while (p > 0) { const was = p; p = easePedal(p, false, STEP, down, up); most = Math.max(most, was - p); t += STEP; expect(t).toBeLessThan(1); }
      expect(p).toBe(0);
      expect(t).toBeGreaterThan(0.08);
      expect(t).toBeLessThan(0.2);
      expect(most).toBeLessThan(0.2);
    }
  });
});

describe("the steering in a driver's hands", () => {
  /** the wheel driven for `secs` at `speed` with the key (or stick) at `wish`: where it got to, its fastest, and the biggest change of its speed in a step */
  const turn = (h: Hands, wish: number, speed: number, secs: number, car = driveSpec("lc300")) => {
    let fastest = 0, kick = 0, reached = Infinity;
    const limit = steerLimit(speed, car) * Math.abs(wish);
    for (let t = 0; t < secs; t += STEP) {
      const rate = h.rate;
      steerSmooth(h, wish, speed, STEP, car);
      fastest = Math.max(fastest, Math.abs(h.rate));
      kick = Math.max(kick, Math.abs(h.rate - rate));
      if (reached === Infinity && Math.abs(Math.abs(h.at) - limit) < 1e-6) reached = t + STEP;
    }
    return { fastest, kick, reached };
  };

  it("starts and stops without a step, at every speed, and lands on its mark", () => {
    for (const kind of ["lc300", "charger-hellcat", "silverado", "cybertruck"] as const) for (const kmh of [5, 30, 60, 120, 200]) {
      const car = driveSpec(kind), v = kmh / 3.6, h: Hands = { at: 0, rate: 0 };
      const out = turn(h, 1, v, 2, car);
      expect(h.at, `${kind} ${kmh}`).toBeCloseTo(steerLimit(v, car), 6);
      expect(h.rate).toBe(0);
      // (the wheel's speed changes by a small share of itself each step: it was all of it at once)
      expect(out.kick, `${kind} ${kmh}`).toBeLessThan(out.fastest * 0.35 + 1e-6);
      const back = turn(h, 0, v, 2, car);
      expect(h.at).toBe(0);
      expect(back.kick, `${kind} ${kmh}`).toBeLessThan(back.fastest * 0.35 + 1e-6);
      // and straight over to the other side, the same
      turn(h, 1, v, 2, car);
      const over = turn(h, -1, v, 2, car);
      expect(h.at, `${kind} ${kmh}`).toBeCloseTo(-steerLimit(v, car), 6);
      expect(over.kick, `${kind} ${kmh}`).toBeLessThan(over.fastest * 0.35 + 1e-6);
    }
  });

  it("at speed a held key leans the car into the turn in the time hands take, not a blink; and is still quick", () => {
    for (const kmh of [60, 100, 140]) {
      const h: Hands = { at: 0, rate: 0 }, v = kmh / 3.6;
      const out = turn(h, 1, v, 1.5);
      expect(out.reached, `${kmh} out`).toBeGreaterThan(0.25);
      expect(out.reached, `${kmh} out`).toBeLessThan(0.6);
      const back = turn(h, 0, v, 1.5);
      expect(back.reached, `${kmh} back`).toBeGreaterThan(0.15);
      expect(back.reached, `${kmh} back`).toBeLessThan(0.45);
    }
  });

  it("slow, it's as quick lock to lock as the car's own steering always was, and each car its own", () => {
    const time = (kind: string) => turn({ at: 0, rate: 0 }, 1, 2, 3, driveSpec(kind)).reached;
    // (a pickup's wheel takes more turning than a muscle car's)
    expect(time("silverado")).toBeGreaterThan(time("charger-hellcat") * 1.2);
    for (const kind of ["lc300", "charger-hellcat", "silverado"]) {
      const car = driveSpec(kind);
      // the old way: a steady pace from the first step
      let at = 0, t = 0;
      while (at < 1) { at = driverInput({ throttle: 0, brake: 0, steer: 1, handbrake: false }, 2, at, STEP, Infinity, car).right; t += STEP; }
      expect(time(kind), kind).toBeLessThan(t + 0.12);
    }
  });

  it("follows a stick moved gently as it's moved", () => {
    const h: Hands = { at: 0, rate: 0 }, car = driveSpec("lc300"), v = 60 / 3.6;
    let worst = 0;
    for (let t = 0; t < 4; t += STEP) {
      const wish = 0.5 * Math.sin(t * 1.5);
      steerSmooth(h, wish, v, STEP, car);
      if (t > 0.5) worst = Math.max(worst, Math.abs(h.at - wish * steerLimit(v, car)));
    }
    expect(worst).toBeLessThan(0.01);
  });
});

describe("the last of a stop", () => {
  const car = driveSpec("lc300");
  const at = (v: number, wish: { throttle?: number; brake?: number }) =>
    settleStop(driverInput({ throttle: wish.throttle ?? 0, brake: wish.brake ?? 0, steer: 0, handbrake: false }, v, 0, STEP, Infinity, car), v);

  it("leaves the brakes alone at speed, eases them off with the last few km/h, and never lets go while it's rolling", () => {
    expect(at(20, { brake: 1 })).toMatchObject({ forward: 0, brake: 1 });
    expect(at(SOFT, { brake: 1 }).brake).toBe(1);
    let was = 1;
    for (let v = SOFT; v > STOPPED; v -= 0.01) {
      const d = at(v, { brake: 1 });
      // (no drive against the way it's rolling yet, and no step in the brakes: not at `CREEP` either)
      expect(d.forward, `${v}`).toBe(0);
      expect(d.brake).toBeLessThanOrEqual(was + 1e-9);
      expect(was - d.brake).toBeLessThan(0.01);
      expect(d.brake).toBeGreaterThan(0.25);
      was = d.brake;
    }
    expect(at(CREEP + 0.01, { brake: 1 }).brake).toBeCloseTo(at(CREEP - 0.01, { brake: 1 }).brake, 1);
  });

  it("takes the other gear only once it's all but still, the brakes fading out as it does", () => {
    const d = at(STOPPED * 0.8, { brake: 1 });
    expect(d.forward).toBe(-1);
    expect(d.brake).toBeGreaterThan(0.15);
    expect(at(STOPPED * 0.1, { brake: 1 }).brake).toBeLessThan(0.05);
    // stopped, and going backwards: reverse, no brake
    expect(at(0, { brake: 1 })).toMatchObject({ forward: -1, brake: 0 });
    expect(at(-3, { brake: 1 })).toMatchObject({ forward: -1, brake: 0 });
  });

  it("is the same rolling backwards onto the accelerator, and passes a trigger's part pull as a part", () => {
    expect(at(-20, { throttle: 1 })).toMatchObject({ forward: 0, brake: 1 });
    const d = at(-1, { throttle: 1 });
    expect(d.forward).toBe(0);
    expect(d.brake).toBeGreaterThan(0.3);
    expect(d.brake).toBeLessThan(0.7);
    expect(at(-STOPPED * 0.5, { throttle: 1 }).forward).toBe(1);
    expect(at(2, { brake: 0.5 }).brake).toBeCloseTo(at(2, { brake: 1 }).brake / 2, 6);
    // driving on, or coasting: nothing changed
    expect(at(2, { throttle: 1 })).toMatchObject({ forward: 1, brake: 0 });
    expect(at(2, {})).toMatchObject({ forward: 0, brake: 0 });
  });

  it("on a slope too steep for the eased brakes, takes the gear asked for, up it or down it", () => {
    // (a point on a slope: brakes of 0.9 g, a drive of 0.5 g either way)
    const roll = (grade: number, v: number, wish: { throttle?: number; brake?: number }, secs: number) => {
      const kept: Roll = { v: 0, t: 0 };
      for (let t = 0; t < secs; t += STEP) {
        const d = settleStop(driverInput({ throttle: wish.throttle ?? 0, brake: wish.brake ?? 0, steer: 0, handbrake: false }, v, 0, STEP, Infinity, car), v, STEP, kept);
        v += (d.forward * 0.5 - grade) * 9.81 * STEP;
        const slow = d.brake * 0.9 * 9.81 * STEP;
        v = Math.abs(v) <= slow ? 0 : v - Math.sign(v) * slow;
      }
      return v;
    };
    for (const grade of [0, 0.1, 0.2, 0.25, 0.3, 0.35]) for (const from of [0, -0.4, -1.5, -2.5]) {
      expect(roll(grade, from, { throttle: 1 }, 5), `${grade} from ${from}`).toBeGreaterThan(4);
      expect(roll(-grade, -from, { brake: 1 }, 5), `nose down ${grade} from ${-from}`).toBeLessThan(-4);
    }
  });
});

describe("the horn's note", () => {
  it("is lower for a heavy pickup or 4x4 than for a small car", () => {
    expect(hornNote(driveSpec("silverado").mass)).toBeLessThan(hornNote(driveSpec("charger-hellcat").mass));
    expect(hornNote(driveSpec("lc300").mass)).toBeLessThan(hornNote(1100) - 60);
    for (const kg of [150, 900, 1500, 2600, 4000, 12000]) {
      expect(hornNote(kg)).toBeGreaterThanOrEqual(300);
      expect(hornNote(kg)).toBeLessThanOrEqual(620);
    }
  });
});

describe("the controls listed at the wheel", () => {
  const listed = (device: "keyboard" | "controller", title: string) => CONTROLS[device].find(g => g.title === title)!.controls;
  const by = (list: readonly Control[]) => Object.fromEntries(list.flatMap(([keys, what]) => keys.map(k => [k, what])));
  it("name the horn, the flash, the indicators and the hazard lights for the controller", () => {
    const what = (button: string) => by([...listed("controller", "At the wheel"), ...listed("controller", "Anywhere")])[button] ?? "";
    expect(what("L3")).toMatch(/horn/i);
    expect(what("R3")).toMatch(/flash/i);
    expect(what("←")).toMatch(/left turn signal/i);
    expect(what("→")).toMatch(/right turn signal/i);
    expect(what("↓")).toMatch(/hazard/i);
    // (what was there is still there)
    for (const b of ["RT", "LT", "LS", "A", "Y", "RS", "View", "Menu"]) expect(what(b), b).not.toBe("");
    // each with an icon of its own: the sticks pressed in, the D-pad's arm lit
    for (const [keys] of listed("controller", "At the wheel")) for (const b of keys) expect(padIcon(b), b).toMatch(/^<svg /);
    expect(padIcon("L3")).toMatch(/left stick pressed/);
    expect(padIcon("R3")).toMatch(/right stick pressed/);
    expect(padIcon("L3")).not.toBe(padIcon("LS"));
    expect(padIcon("←")).toMatch(/D-pad left/);
    expect(padIcon("→")).toMatch(/D-pad right/);
    expect(padIcon("↓")).toMatch(/D-pad down/);
  });

  it("and for the keyboard; on foot the buttons are named as they were", () => {
    const keys = by(listed("keyboard", "At the wheel"));
    expect(keys.B).toMatch(/horn/i);
    expect(keys.F).toMatch(/flash/i);
    expect(keys.Z).toMatch(/left turn signal/i);
    expect(keys.C).toMatch(/right turn signal/i);
    expect(keys.X).toMatch(/hazard/i);
    const foot = by(listed("controller", "On foot"));
    expect(foot.L3).toMatch(/crouch/i);
    expect(foot.R3).toMatch(/camera behind/i);
  });
});
