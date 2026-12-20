import { readFileSync, writeFileSync } from "node:fs";
import { driveSpec, type DriveSpec } from "../../src/engine/vehicle/specs";
import { damperForce, G, springForce, type Axle } from "../../src/engine/vehicle/suspension";
import { COLOURS, figure, type Band, type LegendItem, type Panel, type Pt } from "./graphs";
import type { SuspensionTest } from "./handling";
import { ANTI, CLASSES, type RefClass } from "./reference";

/**
 * The suspension report: the graphs in docs/suspension/ (springs, dampers, roll, heave), drawn
 * from the model (suspension.ts), the road tests' measurements now, and the measurements made on
 * the suspension as it was before (docs/suspension/before.json), against the real-world ranges.
 */

export type Before = SuspensionTest & { spec: { hz: number; damping: number; min: number; max: number; rollBars: [number, number] } };

export function readBefore(path: string): Record<string, Before> {
  return JSON.parse(readFileSync(path, "utf8")) as Record<string, Before>;
}

const LEGEND_SPRING: LegendItem[] = [
  { label: "game now: front", colour: COLOURS.game, kind: "line" },
  { label: "game now: rear", colour: COLOURS.rear, kind: "line" },
  { label: "before (both axles)", colour: COLOURS.before, kind: "dash" },
  { label: "real: ride-frequency range", colour: COLOURS.band, kind: "band" },
];

/** the old suspension as a linear spring per corner: from its measured heave frequency */
function oldRate(spec: DriveSpec, b: Before): number {
  return (spec.mass / 4) * (2 * Math.PI * b.frequency) ** 2;
}

/** the old one's droop and bump room from standing (Jolt squeezed its spring by g/(2πf)² from its longest) */
function oldTravel(b: Before): { droop: number; room: number } {
  const s = b.spec, rest = Math.max(s.min + 0.02, s.max - G / (2 * Math.PI * s.hz) ** 2);
  return { droop: s.max - rest, room: rest - s.min };
}

function range(lo: number, hi: number, n: number): number[] {
  return Array.from({ length: n + 1 }, (_, i) => lo + ((hi - lo) * i) / n);
}

function springPanel(c: RefClass, b: Before): Panel {
  const spec = driveSpec(c.name, c.variant), f = spec.suspension.front, r = spec.suspension.rear;
  const curve = (a: Axle): Pt[] => range(0, a.droop + a.bump + a.stop, 90).map(x => [(x - a.droop) * 1000, springForce(a, x).f / 1000]);
  const lo = -Math.max(f.droop, r.droop) * 1000, hi = Math.max(f.bump + f.stop, r.bump + r.stop) * 1000;
  const m = (f.corner + r.corner) / 2, W = m * G;
  const band = (hz: number): Pt[] => range(lo, hi, 4).map(x => [x, (W + m * (2 * Math.PI * hz) ** 2 * (x / 1000)) / 1000]);
  const kOld = oldRate(spec, b), t = oldTravel(b);
  const old: Pt[] = range(-t.droop, t.room, 4).map(x => [x * 1000, (W + kOld * x) / 1000]);
  const top = Math.max(...curve(f).map(p => p[1]), ...curve(r).map(p => p[1]));
  return {
    title: c.label, x: [lo, hi], y: [0, Math.ceil(top / 5) * 5],
    bands: [{ lower: band(c.hz[0]), upper: band(c.hz[1]) }],
    lines: [{ pts: curve(f), colour: COLOURS.game }, { pts: curve(r), colour: COLOURS.rear }, { pts: old, colour: COLOURS.before, dash: true }],
    marks: [{ x: f.bump * 1000, label: "bump stop" }],
  };
}

function damperPanel(c: RefClass, b: Before): Panel {
  const spec = driveSpec(c.name, c.variant), f = spec.suspension.front, r = spec.suspension.rear;
  const vs = range(-1, 1, 160);
  const curve = (a: Axle): Pt[] => vs.map(v => [v, damperForce(a, v, a.droop) / 1000]);
  // OptimumG's baseline: the mean slope 4πζ·f·m; bump 2/3 and rebound 3/2 of it below 0.1 m/s, a half of those above
  const base = (zeta: number): Pt[] => vs.map(v => {
    const c0 = zeta * f.critical, s = v >= 0 ? (2 / 3) * c0 : 1.5 * c0, knee = 0.1, a = Math.abs(v);
    const F = a <= knee ? s * a : s * knee + (s / 2) * (a - knee);
    return [v, (v >= 0 ? F : -F) / 1000];
  });
  const kOld = oldRate(spec, b), w = 2 * Math.PI * b.frequency, cOld = (2 * b.spec.damping * kOld) / w;
  const old: Pt[] = [[-1, -cOld / 1000], [1, cOld / 1000]];
  const all = [...curve(f), ...curve(r), ...base(c.zeta[1]), ...old].map(p => Math.abs(p[1]));
  const lim = Math.ceil(Math.max(...all) * 1.05);
  return {
    title: c.label, x: [-1, 1], y: [-lim, lim],
    bands: [{ lower: base(c.zeta[0]), upper: base(c.zeta[1]) }],
    lines: [{ pts: curve(f), colour: COLOURS.game }, { pts: curve(r), colour: COLOURS.rear }, { pts: old, colour: COLOURS.before, dash: true }],
    notes: [`rebound ←   → bump`],
  };
}

function rollPanel(c: RefClass, now: SuspensionTest, b: Before): Panel {
  const pts = (s: SuspensionTest): Pt[] => s.roll.filter(([a]) => a > 0.02 && a < 0.95);
  const hi = 0.9;
  return {
    title: c.label, x: [0, hi], y: [0, Math.ceil(c.roll[1] * hi)],
    bands: [{ polygon: [[0, 0], [hi, c.roll[1] * hi], [hi, c.roll[0] * hi]] }],
    lines: [{ pts: pts(now), colour: COLOURS.game, dots: true }, { pts: pts(b), colour: COLOURS.before, dots: true }],
    notes: [`band: ${c.rollNote} ${c.roll[0]}–${c.roll[1]} °/g`, `now ${now.rollGradient.toFixed(1)} °/g · before ${b.rollGradient.toFixed(1)} °/g`],
  };
}

/** a body on a spring and damper, moved from `x0` (free) or by its wheels' ground `ground(t)` (m) */
function oneMass(hz: number, zeta: number, t1: number, x0: number, ground: (t: number) => number): Pt[] {
  const w = 2 * Math.PI * hz, dt = 1 / 600, out: Pt[] = [];
  let x = x0, v = 0;
  for (let t = 0; t <= t1; t += dt) {
    const g = ground(t), gv = (ground(t + dt) - g) / dt;
    const a = -w * w * (x - g) - 2 * zeta * w * (v - gv);
    v += a * dt; x += v * dt;
    if (Math.round(t / dt) % 6 === 0) out.push([t, x]);
  }
  return out;
}

/** the envelope of a family of curves over the same times */
function envelope(curves: Pt[][]): Band {
  const n = Math.min(...curves.map(c => c.length));
  const lower: Pt[] = [], upper: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const ys = curves.map(c => c[i]![1]);
    lower.push([curves[0]![i]![0], Math.min(...ys)]);
    upper.push([curves[0]![i]![0], Math.max(...ys)]);
  }
  return { lower, upper };
}

function family(c: RefClass, f: (hz: number, zeta: number) => Pt[]): Band {
  const curves: Pt[][] = [];
  for (const hz of range(c.hz[0], c.hz[1], 4)) for (const z of range(c.zeta[0], c.zeta[1], 4)) curves.push(f(hz, z));
  return envelope(curves);
}

function dropPanel(c: RefClass, now: SuspensionTest, b: Before): Panel {
  const mm = (s: Pt[]): Pt[] => s.filter(([t]) => t <= 2).map(([t, y]) => [t, y * 1000]);
  const band = family(c, (hz, z) => mm(oneMass(hz, z, 2, 0.04, () => 0)));
  return {
    title: c.label, x: [0, 2], y: [-25, 45], bands: [band],
    lines: [{ pts: mm(b.drop), colour: COLOURS.before, dash: true }, { pts: mm(now.drop), colour: COLOURS.game }],
    notes: [`now ${now.frequency.toFixed(2)} Hz, ${Math.round(now.overshoot * 100)} % over · before ${b.frequency.toFixed(2)} Hz, ${Math.round(b.overshoot * 100)} %`],
  };
}

function stepPanel(c: RefClass, now: SuspensionTest, b: Before): Panel {
  const spec = driveSpec(c.name, c.variant), lag = (spec.wheels[0]!.z - spec.wheels[2]!.z) / (30 / 3.6);
  const mm = (s: Pt[]): Pt[] => s.filter(([t]) => t <= 2.5).map(([t, y]) => [t, y * 1000]);
  // (the front wheels up the step at 0, the back ones `lag` later: the body's middle between)
  const ramp = (t: number) => Math.max(0, Math.min(1, t / 0.04)) * 0.05;
  const band = family(c, (hz, z) => {
    const fr = oneMass(hz, z, 2.6, 0, ramp), bk = oneMass(hz, z, 2.6, 0, t => ramp(t - lag));
    return mm(fr.map(([t, y], i) => [t, (y + bk[i]![1]) / 2]));
  });
  return {
    title: c.label, x: [0, 2.5], y: [-10, 80], bands: [band],
    lines: [{ pts: mm(b.step), colour: COLOURS.before, dash: true }, { pts: mm(now.step), colour: COLOURS.game }],
    notes: [`settles: now ${now.stepSettle.toFixed(2)} s · before ${b.stepSettle.toFixed(2)} s`],
  };
}

function bumpPanel(c: RefClass, now: SuspensionTest, b: Before): Panel {
  const mm = (s: Pt[]): Pt[] => s.filter(([t]) => t <= 2).map(([t, y]) => [t, y * 1000]);
  const top = Math.max(80, ...mm(b.bump60.heave).map(p => p[1]), ...mm(now.bump60.heave).map(p => p[1]));
  return {
    title: c.label, x: [0, 2], y: [-40, Math.ceil(top / 20) * 20], bands: [],
    lines: [{ pts: mm(b.bump60.heave), colour: COLOURS.before, dash: true }, { pts: mm(now.bump60.heave), colour: COLOURS.game }],
    notes: [`before: ${b.bump60.g.toFixed(2)} g`, `peak now: ${now.bump60.g.toFixed(2)} g, ${Math.round(now.bump60.travel * 100)} % of bump travel`],
  };
}

const NOW_BEFORE: LegendItem[] = [
  { label: "game now", colour: COLOURS.game, kind: "line" },
  { label: "before", colour: COLOURS.before, kind: "dash" },
];

/** Draw every graph into `dir` and write the numbers (`data.json`). */
export function writeReport(dir: string, now: Record<string, SuspensionTest>, before: Record<string, Before>): void {
  const write = (file: string, svg: string) => writeFileSync(`${dir}/${file}`, svg + "\n");
  const each = <T>(f: (c: RefClass, n: SuspensionTest, b: Before) => T) => CLASSES.map(c => f(c, now[c.key]!, before[c.key]!));
  write("spring.svg", figure({
    title: "Spring force at the wheel vs suspension travel",
    subtitle: "Coil or leaf spring plus bump stop, per wheel; travel from standing (− droop, + bump). Band: linear rates for the class's real ride frequencies (road vehicles 1.0–1.5 Hz) through the static load.",
    xLabel: "travel from standing (mm)", yLabel: "force (kN)", panels: each((c, _n, b) => springPanel(c, b)), legend: LEGEND_SPRING,
  }));
  write("damper.svg", figure({
    title: "Damper force vs damper velocity",
    subtitle: "Bump positive, rebound negative. Band: OptimumG baseline curves for a mean damping ratio of 0.25–0.5 (bump 2/3, rebound 3/2, halved above 0.1 m/s).",
    xLabel: "velocity (m/s)", yLabel: "force (kN)", panels: each((c, _n, b) => damperPanel(c, b)),
    legend: [LEGEND_SPRING[0]!, LEGEND_SPRING[1]!, { label: "before (linear, both ways)", colour: COLOURS.before, kind: "dash" }, { label: "real: baseline range", colour: COLOURS.band, kind: "band" }],
  }));
  write("roll.svg", figure({
    title: "Body roll vs lateral acceleration",
    subtitle: "A slow ramp of steer at a steady 60 km/h on the headless test track. Band: published roll gradients for the class (OptimumG).",
    xLabel: "lateral acceleration (g)", yLabel: "roll (deg)", panels: each(rollPanel),
    legend: [{ label: "game now", colour: COLOURS.game, kind: "dots" }, { label: "before", colour: COLOURS.before, kind: "dots" }, { label: "real: roll gradient range", colour: COLOURS.band, kind: "band" }],
  }));
  write("heave-drop.svg", figure({
    title: "Drop test: body heave after letting go 40 mm above standing",
    subtitle: "The free response gives the natural frequency and the damping. Band: a body on a spring and damper at the class's ride frequencies and damping ratios 0.25–0.5.",
    xLabel: "time (s)", yLabel: "heave (mm)", panels: each(dropPanel),
    legend: [...NOW_BEFORE, { label: "real: 1-mass model range", colour: COLOURS.band, kind: "band" }],
  }));
  write("heave-step.svg", figure({
    title: "Step response: body heave driving up a 50 mm step at 30 km/h",
    subtitle: "Time from the front wheels reaching the step. Band: front and back 1-mass models (the class's frequencies, damping 0.25–0.5), averaged at the body's middle.",
    xLabel: "time (s)", yLabel: "heave (mm)", panels: each(stepPanel),
    legend: [...NOW_BEFORE, { label: "real: 1-mass model range", colour: COLOURS.band, kind: "band" }],
  }));
  write("bump-60.svg", figure({
    title: "A 100 mm × 1 m bump at 60 km/h: body heave",
    subtitle: "Height of the body's middle over its cruising height, from the front wheels reaching the bump.",
    xLabel: "time (s)", yLabel: "heave (mm)", panels: each(bumpPanel), legend: NOW_BEFORE,
  }));
  // the numbers, for the doc's tables (without the long series)
  const brief = (s: SuspensionTest) => ({
    rollGradient: s.rollGradient, pitchBrake: s.pitchBrake, pitchAccel: s.pitchAccel, frequency: s.frequency, zeta: s.zeta, overshoot: s.overshoot,
    stepOvershoot: s.stepOvershoot, stepSettle: s.stepSettle, landing: s.landing,
    bump30: { ...s.bump30, heave: undefined }, bump60: { ...s.bump60, heave: undefined }, restSpeed: s.restSpeed, sleeps: s.sleeps,
  });
  const data: Record<string, unknown> = {};
  for (const c of CLASSES) {
    const spec = driveSpec(c.name, c.variant);
    data[c.key] = { label: c.label, now: brief(now[c.key]!), before: brief(before[c.key]!), design: design(spec), pitchBand: pitchBand(spec, 0.8, ANTI), squatBand: pitchBand(spec, 0.3, [0, 0.7]) };
  }
  writeFileSync(`${dir}/data.json`, JSON.stringify(data, null, 1) + "\n");
}

/** the designed numbers, per axle */
export function design(spec: DriveSpec): unknown {
  const ax = (a: Axle) => ({
    kind: a.kind, hz: a.hz, cornerKg: a.corner, unsprungKg: a.unsprung, rideRate: a.ride, springRate: a.spring, realWheelRate: a.realSpring, preload: a.preload,
    bar: a.bar, coupling: a.coupling, springBase: a.springBase, droop: a.droop, bump: a.bump, stop: a.stop, stopForce: a.stopForce, rise: a.rise,
    bumpZeta: a.bumpZeta, reboundZeta: a.reboundZeta, knee: a.knee, digress: a.digress, bypass: a.bypass, friction: a.friction,
    critical: a.critical, rc: a.rc, anti: a.anti, tyre: a.tyre, tyreTravel: a.tyreTravel, X0: a.X0, Xhard: a.Xhard,
  });
  const s = spec.suspension;
  return { mass: spec.mass, massY: spec.massY, gradient: s.gradient, front: ax(s.front), rear: ax(s.rear), heaveHz: heaveHz(spec) };
}

/** the body's bounce frequency on all four springs and tyres, Hz */
export function heaveHz(spec: DriveSpec): number {
  const f = spec.suspension.front, r = spec.suspension.rear;
  return Math.sqrt((2 * f.ride + 2 * r.ride) / spec.mass) / (2 * Math.PI);
}

/**
 * The pitch a real vehicle of this weight, centre of mass and wheelbase would have at `g` (deg):
 * on ride rates for 1.0–1.5 Hz, its anti-dive/squat over `anti`. [least, most].
 */
export function pitchBand(spec: DriveSpec, g: number, anti: [number, number]): [number, number] {
  const fw = spec.wheels[0]!, bw = spec.wheels[2]!, f = spec.suspension.front, r = spec.suspension.rear;
  const at = (hz: number, k: number) => {
    const w2 = (2 * Math.PI * hz) ** 2, K = 2 * f.corner * w2 * fw.z ** 2 + 2 * r.corner * w2 * bw.z ** 2;
    return ((spec.mass * g * G * spec.massY * (1 - k)) / K) * (180 / Math.PI);
  };
  return [at(1.5, anti[1]), at(1.0, anti[0])];
}
