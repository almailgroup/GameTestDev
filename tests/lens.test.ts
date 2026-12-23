import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { qualityFor } from "../src/engine/core/device";
import { drawnAs, ladder } from "../src/engine/core/graphics";
import { focusAt, isCut, Lens, SHUTTER, shutterFor, type Kept } from "../src/engine/core/lens";
import { LENS, LENS_GATHER, LENS_HALF } from "../src/engine/core/lensShaders";
import { Options } from "../src/engine/core/options";
import { passesFor, routeFor, samplesFor, sizesFor, targetBytes, type FramePipeline, type Picture } from "../src/engine/core/pipeline";
import { DriveLens, focusFor, type LensFrame } from "../src/playground/drive/driveLens";

/** The driving camera's lens (engine/core/lens.ts, playground/drive/driveLens.ts): its sums, and when it's there at all. */

const LENSES = ["lens-half", "lens-gather", "lens"];
const pic = (p: Partial<Picture>): Picture => ({ aa: "off", upscale: "off", sharpness: 0.85, ...p });

describe("the lens's place on the way to the screen", () => {
  it("off, there's nothing of it; on, it comes first, and the smoothing and the upscale after it", () => {
    for (const aa of ["off", "msaa"] as const) { expect(routeFor(pic({ aa }))).toBe("straight"); expect(routeFor(pic({ aa, lens: false }))).toBe("straight"); }
    const passes = (p: Partial<Picture>, k = 1) => passesFor(pic(p), sizesFor([1000, 500], 2, 2 * k, pic(p)));
    expect(passes({ lens: true })).toEqual(LENSES);
    expect(passes({ lens: true, aa: "msaa" })).toEqual(LENSES);
    expect(passes({ lens: true, aa: "fxaa" })).toEqual([...LENSES, "fxaa"]);
    expect(passes({ lens: true, aa: "smaa", upscale: "fsr1" }, 0.67)).toEqual([...LENSES, "smaa-edges", "smaa-weights", "smaa-blend", "easu", "rcas"]);
  });

  it("keeps the canvas's multisampling, in the target; and takes this much memory", () => {
    const mb = (css: [number, number], top: number, p: Partial<Picture>) => { const q = pic(p), s = sizesFor(css, top, top, q); return [samplesFor(q, s), Math.round(targetBytes(q, s) / 2 ** 20)]; };
    expect(mb([2560, 1440], 1, { lens: true, aa: "msaa" })).toEqual([4, 148]);
    expect(mb([2560, 1440], 1, { lens: true })).toEqual([0, 35]);
    expect(mb([3840, 2160], 1, { lens: true, aa: "msaa" })).toEqual([2, 206]);
    // (an iPhone 15 Pro, held sideways)
    expect(mb([852, 393], 3, { lens: true })).toEqual([0, 29]);
    expect(mb([2560, 1440], 1, { aa: "msaa" })).toEqual([0, 0]);
  });

  it("is what gives way as a device falls behind: less of it, then none", () => {
    const at = (mobile: boolean, dpr: number) => { const q = qualityFor(mobile, dpr); return ladder(q, 1e6).map(l => drawnAs(q, l).lens); };
    expect(at(false, 1)[0]).toBe(2);
    expect(at(true, 3)[0]).toBe(1);
    for (const l of [at(false, 1), at(false, 2), at(true, 3)]) { expect(l.at(-1)).toBe(0); for (let i = 1; i < l.length; i++) expect(l[i]!).toBeLessThanOrEqual(l[i - 1]!); }
  });

  it("the shaders ask for nothing an iPhone's browser hasn't: no floats to draw into, no reading between depths", () => {
    for (const s of [LENS_HALF, LENS_GATHER, LENS]) { expect(s).toContain("highp sampler2D uDepth"); expect(s).not.toMatch(/textureGather|imageLoad|#extension/); }
  });
});

const camera = () => { const c = new THREE.PerspectiveCamera(66, 16 / 9, 0.08, 10500); c.position.set(9523, 6, 22910); c.lookAt(9523, 4, 23910); c.updateProjectionMatrix(); c.updateMatrixWorld(); return c; };

describe("movement", () => {
  /** drive ahead at `v` m/s, turning at `w` rad/s, `fps` frames a second for half a second: what's drawn of these points in the last picture */
  const streaks = (fps: number, v: number, w: number, points: [number, number, number][]) => {
    const c = camera(), l = new Lens(), dt = 1 / fps, start = c.position.clone(), axis = new THREE.Vector3(0, 1, 0), q0 = c.quaternion.clone(), T = 0.5;
    l.motion = 1;
    // (all of them there at the same moment, whatever the frame rate)
    for (let i = Math.round(T * fps); i >= 0; i--) { const t = -i * dt; c.position.copy(start).add(new THREE.Vector3(0, 0, v * t)); c.quaternion.setFromAxisAngle(axis, w * t).multiply(q0); c.updateMatrixWorld(); l.frame(c, dt); }
    return points.map(p => l.streak(c, new THREE.Vector3(...p).add(start)));
  };
  const points: [number, number, number][] = [[4, -5, 14], [-7, 0, 20], [20, 3, 60], [-3, 1, 12], [200, 40, 900]];

  it("is drawn as long at 30, 60 and 120 frames a second", () => {
    for (const [v, w] of [[38.9, 0], [16.7, 0.35], [0, 0.8]] as const) {
      const a = streaks(60, v, w, points), b = streaks(30, v, w, points), c = streaks(120, v, w, points);
      a.forEach((s, i) => { for (const o of [b[i]!, c[i]!]) expect(s.distanceTo(o), `${v} m/s, point ${i}: ${s.length()} and ${o.length()}`).toBeLessThan(Math.max(4e-4, s.length() * 0.09)); });
    }
  });

  it("goes with speed: none standing still, twice as much twice as fast; and outward, from where it's going", () => {
    for (const s of streaks(60, 0, 0, points)) expect(s.length()).toBeLessThan(1e-9);
    const slow = streaks(60, 10, 0, points), fast = streaks(60, 20, 0, points);
    slow.forEach((s, i) => expect(fast[i]!.length() / s.length()).toBeCloseTo(2, 0));
    // a kerb 14 m ahead at 140 km/h: a hundredth of the picture or two; the road far off next to nothing
    const s = streaks(60, 38.9, 0, points);
    expect(s[0]!.length()).toBeGreaterThan(0.005);
    expect(s[0]!.length()).toBeLessThan(0.05);
    expect(s[4]!.length()).toBeLessThan(0.0006);
  });

  it("there's none over a cut, a teleport or a frame that took no time", () => {
    const c = camera(), l = new Lens();
    l.motion = 1;
    l.frame(c, 1 / 60);
    expect(l.shutter).toBe(0);
    c.position.z += 0.6; l.frame(c, 1 / 60);
    expect(l.shutter).toBeCloseTo(SHUTTER * 60);
    c.position.x += 800; l.frame(c, 1 / 60);
    expect(l.shutter).toBe(0);
    c.position.z += 0.6; l.frame(c, 1 / 60);
    expect(l.shutter).toBeGreaterThan(0);
    c.rotateY(1.5); l.frame(c, 1 / 60);
    expect(l.shutter).toBe(0);
    l.cut(); l.frame(c, 1 / 60);
    expect(l.shutter).toBe(0);
    expect(shutterFor(1, 0)).toBe(0);
    // (300 km/h isn't a cut at any frame rate, nor is a quick look round)
    for (const fps of [20, 30, 60, 120]) expect(isCut(84 / fps, 6 / fps, 1 / fps)).toBe(false);
  });

  it("each box is where its car is as the eye sees it, and only the others have a way of their own", () => {
    const c = camera(), l = new Lens(), k: Kept = { at: new THREE.Vector3(9523, 1, 22918), turn: new THREE.Quaternion(), half: new THREE.Vector3(1, 0.8, 2.4) };
    l.frame(c, 1 / 60); l.keep(c, k); l.keep(c, k, new THREE.Vector3(0, 0, 0.5));
    const b = l.boxes, middle = new THREE.Vector3(b[0], b[1], b[2]);
    expect(middle.distanceTo(k.at.clone().applyMatrix4(c.matrixWorldInverse))).toBeLessThan(0.02);
    expect([b[3], b[7], b[11]].map(v => +v!.toFixed(3))).toEqual([2.4, 1, 0.8]);
    expect([...b.slice(12, 15)]).toEqual([0, 0, 0]);
    expect(new THREE.Vector3(b[28], b[29], b[30]).length()).toBeCloseTo(0.5);
    for (let i = 0; i < 9; i++) l.keep(c, k);
    expect(l.count).toBe(5);
  });
});

describe("what's out of focus at the wheel", () => {
  const f = new THREE.Vector4();
  it("never the car, the road ahead for ten seconds, or what's on it", () => {
    for (const kmh of [0, 30, 60, 100, 140, 200]) {
      const v = kmh / 3.6, [near, far] = focusFor(v, 8, 5, f);
      for (const d of [5.2, 8, 11, 20, 60, 120, 200, Math.max(200, Math.min(380, v * 9.5))]) expect(Math.abs(focusAt(d, f, near, far)), `${d} m at ${kmh}`).toBeLessThan(0.02);
      expect(focusAt(9000, f, near, far)).toBeCloseTo(far);
      expect(focusAt(0.5, f, near, far)).toBeCloseTo(-near);
    }
  });
  it("the far city and what's right at the camera, more of both the faster it goes", () => {
    const at = (v: number) => { const [n, r] = focusFor(v, 8, 5, f); return [n, r]; };
    for (const i of [0, 1]) { expect(at(17)[i]).toBeGreaterThan(at(0)[i]!); expect(at(38)[i]).toBeGreaterThan(at(17)[i]!); }
  });
});

describe("when the game's seen through it", () => {
  const set = (o: { calm?: boolean; query?: string } = {}) => {
    const states: string[] = [], lens = new Lens(), warmed = { n: 0 };
    const pipeline = { lens, renderHeight: 1080, warmLens: () => { warmed.n++; }, setLens: (s: string) => { if (states.at(-1) !== s) states.push(s); } };
    const opts = new Options(null, { calm: o.calm ?? false, query: o.query ?? "" }), d = new DriveLens(pipeline as unknown as FramePipeline, opts, false);
    d.level = 2;
    let share = 0, speed = 0, photo: number | null = null, away = false;
    const c = camera(), out: number[] = [];
    const go = (s: number, dt = 1 / 60) => { for (let t = 0; t < s; t += dt) { c.position.z += speed * dt; d.update({ dt, camera: c, drive: { lensBox: k => { k.at.copy(c.position).add(new THREE.Vector3(0, -2, 8)); k.half.set(1, 0.8, 2.4); return share; }, status: { speed } }, traffic: null, heat: 1, night: 0, photo, away } satisfies LensFrame); out.push(lens.far); } };
    return { states, lens, opts, d, go, out, warmed, set share(v: number) { share = v; }, set speed(v: number) { speed = v; }, set photo(v: number | null) { photo = v; }, set away(v: boolean) { away = v; } };
  };

  it("on foot it isn't there; getting in it comes by degrees, getting out it goes, and what it needs is let go of later", () => {
    const g = set();
    g.go(2);
    expect(g.states).toEqual(["off"]);
    expect(g.warmed.n).toBe(1);
    g.share = 1; g.speed = 20; g.out.length = 0; g.go(3);
    expect(g.states.at(-1)).toBe("on");
    for (let i = 1; i < g.out.length; i++) expect(g.out[i]! - g.out[i - 1]!).toBeLessThan(0.25);
    expect(g.lens.motion).toBe(1);
    g.share = 0; g.go(5);
    expect(g.states.at(-1)).toBe("ready");
    g.go(45);
    expect(g.states).toEqual(["off", "on", "ready", "off"]);
  });

  it("each can be turned off by itself, and both are off when the device gives way: not at once", () => {
    const g = set();
    g.share = 1; g.speed = 30; g.go(4);
    g.opts.set("graphics.motionBlur", false); g.go(4);
    expect([g.lens.motion, g.lens.far > 2, g.states.at(-1)]).toEqual([0, true, "on"]);
    g.opts.set("graphics.motionBlur", true); g.opts.set("graphics.dof", false); g.go(4);
    expect([g.lens.motion, g.lens.far]).toEqual([1, 0]);
    g.opts.set("graphics.dof", true); g.go(4);
    g.d.level = 0; g.out.length = 0; g.go(0.3);
    expect(g.states.at(-1)).toBe("on");
    expect(g.out.at(-1)!).toBeLessThan(g.out[0]!);
    g.go(4);
    expect(g.states.at(-1)).toBe("off");
  });

  it("a device that asks for less movement has no movement blur unless it's asked for", () => {
    const g = set({ calm: true });
    g.share = 1; g.speed = 30; g.go(4);
    expect([g.lens.motion, g.lens.far > 2]).toEqual([0, true]);
    g.opts.set("graphics.motionBlur", true); g.go(4);
    expect(g.lens.motion).toBe(1);
  });

  it("photo mode has its own, only when it's asked for; over the map there's none", () => {
    const g = set();
    g.photo = 0; g.go(1);
    expect(g.states.at(-1)).toBe("off");
    g.photo = 0.5; g.go(0.1);
    expect([g.states.at(-1), g.lens.focus.x, g.lens.motion, g.lens.shutter]).toEqual(["on", -1, 0, 0]);
    g.photo = null; g.share = 1; g.speed = 30; g.away = true; g.go(3);
    expect(g.states.at(-1)).not.toBe("on");
  });
});
