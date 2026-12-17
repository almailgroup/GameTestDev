import { describe, expect, it } from "vitest";
import { TUNING, gaitFor, gaitSpeeds, jumpSpeed, leanStep, moveStep, newMoveState, playRate, wantedSpeed, type GaitSpeeds } from "../src/engine/player/locomotion";

const GAITS: GaitSpeeds = { walk: 1.5, jog: 3.6, sprint: 6.2 };
const AVERAGE = { mass: 75, weight: 0 };
const DT = 1 / 60;

/** seconds until a body reaches 95% of `speed` going +z from standing */
function timeTo(speed: number, body = AVERAGE): number {
  const s = newMoveState();
  let t = 0;
  while (s.vz < speed * 0.95 && t < 10) { moveStep(s, 0, speed, DT, body, GAITS, true); t += DT; }
  return t;
}

describe("moving with weight", () => {
  it("gets up to a jog quickly but not instantly", () => {
    const t = timeTo(GAITS.jog);
    expect(t).toBeGreaterThan(0.2);
    expect(t).toBeLessThan(0.6);
  });

  it("heavier bodies take longer to get going", () => {
    expect(timeTo(GAITS.jog, { mass: 110, weight: 0.8 })).toBeGreaterThan(timeTo(GAITS.jog, { mass: 55, weight: -0.5 }));
  });

  it("stops in a short distance and doesn't overshoot", () => {
    const s = newMoveState();
    s.vz = GAITS.jog;
    let d = 0;
    for (let i = 0; i < 120; i++) { moveStep(s, 0, 0, DT, AVERAGE, GAITS, true); d += s.vz * DT; expect(s.vz).toBeGreaterThanOrEqual(0); }
    expect(s.vz).toBe(0);
    expect(d).toBeGreaterThan(0.3);
    expect(d).toBeLessThan(1);
  });

  it("has little control in the air", () => {
    const ground = newMoveState(), air = newMoveState();
    for (let i = 0; i < 12; i++) {
      moveStep(ground, 3, 0, DT, AVERAGE, GAITS, true);
      moveStep(air, 3, 0, DT, AVERAGE, GAITS, false);
    }
    expect(air.vx).toBeLessThan(ground.vx * 0.4);
  });

  it("a sprint turns much wider than a walk", () => {
    const radius = (speed: number) => {
      const s = newMoveState();
      s.vz = speed;
      let x = 0, z = 0;
      // ask to go +x (a right angle turn) until moving that way
      for (let i = 0; i < 600 && s.vx < speed * 0.9; i++) { moveStep(s, speed, 0, DT, AVERAGE, GAITS, true); x += s.vx * DT; z += s.vz * DT; }
      return z;
    };
    expect(radius(GAITS.sprint)).toBeGreaterThan(radius(GAITS.walk) * 4);
  });

  it("turns to face where it's asked to go", () => {
    const s = newMoveState(0);
    for (let i = 0; i < 60; i++) moveStep(s, -1.5, 0, DT, AVERAGE, GAITS, true);
    expect(s.heading).toBeCloseTo(-Math.PI / 2, 2);
  });

  it("leans forward speeding up, back stopping, and into a turn", () => {
    const go = newMoveState();
    for (let i = 0; i < 10; i++) { const a = moveStep(go, 0, GAITS.jog, DT, AVERAGE, GAITS, true); leanStep(go, a.ax, a.az, DT, GAITS, 9.81); }
    expect(go.leanFwd).toBeGreaterThan(0.05);
    const stop = newMoveState();
    stop.vz = GAITS.jog;
    for (let i = 0; i < 10; i++) { const a = moveStep(stop, 0, 0, DT, AVERAGE, GAITS, true); leanStep(stop, a.ax, a.az, DT, GAITS, 9.81); }
    expect(stop.leanFwd).toBeLessThan(-0.03);
    // running +z and turning towards +x (the body's left): leans left
    const turn = newMoveState();
    turn.vz = GAITS.jog;
    for (let i = 0; i < 10; i++) { const a = moveStep(turn, GAITS.jog, GAITS.jog, DT, AVERAGE, GAITS, true); leanStep(turn, a.ax, a.az, DT, GAITS, 9.81); }
    expect(turn.leanSide).toBeGreaterThan(0.03);
  });

  it("keys jog, walk caps at a walk, sprint sprints; heavy builds are a little slower", () => {
    expect(wantedSpeed(1, "run", GAITS, AVERAGE)).toBeCloseTo(GAITS.jog);
    expect(wantedSpeed(1, "walk", GAITS, AVERAGE)).toBeCloseTo(GAITS.walk);
    expect(wantedSpeed(1, "sprint", GAITS, AVERAGE)).toBeCloseTo(GAITS.sprint);
    expect(wantedSpeed(0.4, "run", GAITS, AVERAGE)).toBeLessThan(GAITS.walk);
    expect(wantedSpeed(0, "sprint", GAITS, AVERAGE)).toBe(0);
    expect(wantedSpeed(1, "run", GAITS, { mass: 110, weight: 1 })).toBeLessThan(GAITS.jog);
  });

  it("picks the animation for the speed without flickering at the edges", () => {
    expect(gaitFor(0, GAITS, "walk")).toBe("idle");
    expect(gaitFor(1.4, GAITS, "idle")).toBe("walk");
    expect(gaitFor(3.6, GAITS, "walk")).toBe("jog");
    expect(gaitFor(6, GAITS, "jog")).toBe("sprint");
    const edge = (GAITS.walk + GAITS.jog) / 2;
    expect(gaitFor(edge + 0.05, GAITS, "walk")).toBe("walk");
    expect(gaitFor(edge - 0.05, GAITS, "jog")).toBe("jog");
    expect(gaitFor(edge + 0.3, GAITS, "walk")).toBe("jog");
  });

  it("with two gaits, goes straight from walking to running and back", () => {
    const edge = (GAITS.walk + GAITS.sprint) / 2;
    expect(gaitFor(GAITS.walk, GAITS, "idle", false)).toBe("walk");
    expect(gaitFor(3.6, GAITS, "walk", false)).toBe(3.6 < edge ? "walk" : "sprint");
    expect(gaitFor(edge + 0.3, GAITS, "walk", false)).toBe("sprint");
    expect(gaitFor(edge - 0.05, GAITS, "sprint", false)).toBe("sprint");
    expect(gaitFor(edge - 0.3, GAITS, "sprint", false)).toBe("walk");
    // never the jog
    for (let v = 0; v < 8; v += 0.1) expect(gaitFor(v, GAITS, "walk", false)).not.toBe("jog");
  });

  it("plays animations at the speed of the feet", () => {
    expect(playRate(GAITS.jog, "jog", GAITS)).toBeCloseTo(1);
    expect(playRate(GAITS.jog * 1.2, "jog", GAITS)).toBeCloseTo(1.2);
    expect(playRate(0.1, "walk", GAITS)).toBe(0.4);
  });

  it("game speeds are the animations' own pace times the tuning's share", () => {
    const g = gaitSpeeds({ walk: 1, jog: 5, sprint: 8 }, { ...TUNING, walkPace: 1.2, jogPace: 0.7, sprintPace: 0.8 });
    expect(g.walk).toBeCloseTo(1.2);
    expect(g.jog).toBeCloseTo(3.5);
    expect(g.sprint).toBeCloseTo(6.4);
  });

  it("jumps about half a metre, heavier bodies a little less", () => {
    const v = jumpSpeed(75, 9.81);
    expect((v * v) / (2 * 9.81)).toBeCloseTo(0.5, 2);
    expect(jumpSpeed(115, 9.81)).toBeLessThan(v);
  });
});
