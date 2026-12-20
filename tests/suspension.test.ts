import { describe, expect, it } from "vitest";
import { DRIVEABLE, driveSpec } from "../src/engine/vehicle/specs";
import { corner, damperForce, G, springForce, tyreSquash, type CornerState } from "../src/engine/vehicle/suspension";
import { describeSuspension, measureSuspension, type SuspensionTest } from "./helpers/handling";
import { CLASSES } from "./helpers/reference";
import { heaveHz, pitchBand, readBefore, writeReport } from "./helpers/report";

/**
 * The suspension (engine/vehicle/suspension.ts, docs/suspension.md): the model on its own, then
 * each vehicle on the headless test track, held to the real-world ranges for its kind. With
 * SUSPENSION_REPORT set (tools/suspension-report.mjs), it also draws the report's graphs.
 */

const ALL = DRIVEABLE.flatMap(n => [0, 1].map(v => driveSpec(n, v)));

describe("the suspension model", () => {
  it("springs push harder the more they're squashed, and the bump stop takes over progressively", () => {
    for (const s of ALL) for (const a of [s.suspension.front, s.suspension.rear]) {
      let last = -Infinity, lastK = 0;
      const end = a.droop + a.bump + a.stop;
      for (let x = 0; x <= end; x += 0.002) {
        const { f, k } = springForce(a, x);
        expect(f, s.name).toBeGreaterThan(last);
        expect(k, s.name).toBeGreaterThan(0);
        // (its slope matches its rise: but where the bump stop's touched, the slope steps up)
        const h = 1e-5, num = (springForce(a, x + h).f - springForce(a, x - h).f) / (2 * h);
        if (Math.abs(x - a.droop - a.bump) > 2 * h) expect(Math.abs(num - k) / k, `${s.name} at ${x}`).toBeLessThan(0.02);
        last = f; lastK = k;
      }
      // standing on it: the static load at its droop; fully on its bump stop: several times that, and much stiffer
      expect(springForce(a, a.droop).f / a.load).toBeCloseTo(1, 1);
      expect(springForce(a, end).f / a.load).toBeGreaterThan(a.stopForce);
      expect(lastK).toBeGreaterThan(springForce(a, a.droop).k * 4);
    }
  });

  it("dampers: digressive, rebound stiffer than bump, a leaf spring's friction", () => {
    for (const s of ALL) for (const a of [s.suspension.front, s.suspension.rear]) {
      const at = (v: number) => damperForce(a, v, a.droop);
      // (the friction aside) rebound pulls about twice what bump pushes at the same speed
      const fr = a.friction * a.load;
      expect((-at(-0.05) - fr) / (at(0.05) - fr)).toBeCloseTo(a.reboundZeta / a.bumpZeta, 1);
      // past the knee the slope falls
      const low = (at(a.knee) - at(a.knee / 2)) / (a.knee / 2), high = (at(a.knee + 0.4) - at(a.knee + 0.2)) / 0.2;
      expect(high).toBeLessThan(low * 0.6);
      expect(at(0)).toBeCloseTo(0, 6);
    }
    const leaf = driveSpec("pickup").suspension.rear, f = leaf.friction * leaf.load;
    expect(leaf.kind).toBe("leaf");
    // (it sticks: most of its friction there already at a slow 2 cm/s)
    expect(damperForce(leaf, 0.02, leaf.droop) - leaf.bumpZeta * leaf.critical * 0.02).toBeGreaterThan(0.7 * f);
    // long-travel bypass shocks: harder deep in their stroke
    const buggy = driveSpec("buggy").suspension.front;
    expect(damperForce(buggy, 1, buggy.droop + buggy.bump)).toBeGreaterThan(damperForce(buggy, 1, buggy.droop) * 2);
  });

  it("a corner: the suspension and the tyre in series, holding up the static load where it should", () => {
    const st: CornerState = { x: 0, f: 0, k: 0, share: 0 };
    for (const s of ALL) for (const a of [s.suspension.front, s.suspension.rear]) {
      corner(a, a.X0, a.droop, a.droop, st);
      expect(st.f / a.load, s.name).toBeCloseTo(1, 2);
      expect(st.x, s.name).toBeCloseTo(a.droop, 3);
      // the tyre's squash is the rest of the travel
      expect(st.x + tyreSquash(a, st.f), s.name).toBeCloseTo(a.X0, 4);
      // in series: softer than either, and the slope right
      const h = 1e-5, up: CornerState = { ...st }, dn: CornerState = { ...st };
      corner(a, a.X0 + h, a.droop, a.droop, up); corner(a, a.X0 - h, a.droop, a.droop, dn);
      expect(Math.abs((up.f - dn.f) / (2 * h) - st.k) / st.k).toBeLessThan(0.02);
      expect(st.k).toBeLessThan(a.tyre);
      // the spring and the tyre in series standing give its ride frequency
      const ks = springForce(a, a.droop).k, ride = (ks * a.tyre) / (ks + a.tyre);
      expect(Math.sqrt(ride / a.corner) / (2 * Math.PI) / a.hz, s.name).toBeCloseTo(1, 2);
      // the wheel off the ground: no push; on its top-out stop, only the tyre gives
      corner(a, 0, a.droop, a.droop, st);
      expect(st.f).toBe(0);
      corner(a, (a.preload * 0.5) / a.tyre, 0, a.droop, st);
      expect(st.x).toBe(0);
      expect(st.f).toBeCloseTo(a.preload * 0.5, 3);
      // the bar: the other wheel up pushes this one down less (a beam axle's inboard springs: the other way)
      corner(a, a.X0, a.droop + 0.05, a.droop, st);
      if (a.coupling > 1) expect(st.f).toBeLessThan(a.load);
      if (a.coupling < -1) expect(st.f).toBeGreaterThan(a.load);
    }
  });
});

// the measured road tests (and their numbers before this suspension: docs/suspension/before.json)
const CASES: [string, number][] = [["suv", 0], ["suv", 1], ["pickup", 0], ["pickup", 1], ["sedan", 0], ["taxi", 0], ["buggy", 0], ["quad", 0]];
const measured: Record<string, SuspensionTest> = {};
const DOCS = new URL("../docs/suspension", import.meta.url).pathname;

describe("the suspension on the test track, against real ones", () => {
  for (const [name, variant] of CASES) {
    it(`${name}${variant ? "/" + variant : ""}`, async () => {
      const s = await measureSuspension(name, variant), spec = driveSpec(name, variant);
      measured[`${name}-${variant}`] = s;
      console.log(describeSuspension(s));
      const ref = CLASSES.find(c => c.name === (name === "taxi" ? "sedan" : name) && c.variant === variant)!;
      // it leans as a real one of its kind does, and as its springs and bars were worked out to
      expect(s.rollGradient).toBeGreaterThan(ref.roll[0]);
      expect(s.rollGradient).toBeLessThan(ref.roll[1]);
      expect(s.rollGradient / spec.suspension.gradient).toBeGreaterThan(0.8);
      expect(s.rollGradient / spec.suspension.gradient).toBeLessThan(1.3);
      // it bounces at its ride frequency (within a road vehicle's), damped as a real one is
      expect(s.frequency / heaveHz(spec)).toBeGreaterThan(0.85);
      expect(s.frequency / heaveHz(spec)).toBeLessThan(1.15);
      expect(s.frequency).toBeGreaterThan(ref.hz[0]);
      expect(s.frequency).toBeLessThan(ref.hz[1] + 0.15);
      expect(s.overshoot).toBeGreaterThan(0.12);
      expect(s.overshoot).toBeLessThan(0.45);
      // it pitches under braking and accelerating within what a real one on its springs and geometry would
      const brake = pitchBand(spec, 0.8, [0, 0.5]), squat = pitchBand(spec, 0.3, [0, 0.7]);
      expect(s.pitchBrake).toBeGreaterThan(brake[0]);
      expect(s.pitchBrake).toBeLessThan(brake[1]);
      expect(s.pitchAccel).toBeGreaterThan(squat[0] * 0.5);
      expect(s.pitchAccel).toBeLessThan(squat[1]);
      // a 50 mm step settles in well under a second; a 100 mm bump at 30 km/h doesn't bottom it out
      expect(s.stepSettle).toBeLessThan(0.9);
      expect(s.bump30.travel).toBeLessThan(name === "pickup" ? 0.75 : 0.72);
      // (and it's a smoother ride over it than before)
      const was = readBefore(`${DOCS}/before.json`)[`${name}-${variant}`]!;
      expect(s.bump60.g).toBeLessThan(was.bump60.g * 0.85);
      expect(s.bump30.g).toBeLessThan(was.bump30.g);
      // standing: still, asleep
      expect(s.restSpeed).toBeLessThan(1e-3);
      expect(s.sleeps).toBe(true);
      // the long-travel buggy soaks up what the others feel: a bump at 60 and a landing from half a metre with travel to spare
      if (name === "buggy") {
        expect(s.bump60.travel).toBeLessThan(0.45);
        expect(s.landing.travel).toBeLessThan(0.85);
        expect(s.landing.g).toBeLessThan(3.5);
      }
    }, 120000);
  }

  it.runIf(process.env.SUSPENSION_REPORT)("draws the report", () => {
    expect(Object.keys(measured).length).toBe(CASES.length);
    writeReport(DOCS, measured, readBefore(`${DOCS}/before.json`));
    expect(G).toBeCloseTo(9.81);
  });
});
