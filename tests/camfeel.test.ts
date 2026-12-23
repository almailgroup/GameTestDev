import * as THREE from "three";
import { afterEach, describe, expect, it } from "vitest";
import { COMFORT } from "../src/engine/core/FollowCamera";
import { CamFeel, hum, humOf } from "../src/playground/drive/camFeel";
import { ChaseCam } from "../src/playground/drive/ChaseCam";

/** What the driving camera feels of the road (playground/drive/camFeel.ts): smooth, small, the same at any frame rate, and none when it's not wanted. */

/** drive for `secs` at `fps`: what's felt each frame */
function drive(fps: number, secs: number, speed: (t: number) => number, turn = 0, loose = 0, much = 1) {
  const f = new CamFeel(), out: { t: number; pitch: number; yaw: number; roll: number; off: number; lift: number }[] = [];
  let yaw = 0;
  for (let i = 1; i <= secs * fps; i++) { yaw += turn / fps; f.update(1 / fps, speed(i / fps), yaw, loose, much); out.push({ t: i / fps, pitch: f.pitch, yaw: f.yaw, roll: f.roll, off: f.off, lift: f.lift }); }
  return out;
}
const rms = (v: number[]) => Math.sqrt(v.reduce((s, x) => s + x * x, 0) / v.length);

describe("the road felt in the camera", () => {
  it("is nothing standing still, grows with speed, and is far more on sand", () => {
    expect(rms(drive(60, 3, () => 0).map(o => o.pitch))).toBe(0);
    expect(humOf(8, 0)).toBe(0);
    expect(humOf(39, 0)).toBeGreaterThan(humOf(25, 0) * 2);
    expect(humOf(12, 1)).toBeGreaterThan(humOf(39, 0));
    // at 140 km/h a pixel or two of 1080 (66° of view), at any speed never ten
    const px = (v: number, loose: number) => Math.max(...drive(60, 20, () => v, 0, loose).map(o => Math.abs(o.pitch))) / (66 * Math.PI / 180) * 1080;
    expect(px(38.9, 0)).toBeGreaterThan(0.8);
    expect(px(38.9, 0)).toBeLessThan(3.5);
    expect(px(80, 0)).toBeLessThan(8);
    expect(px(20, 1)).toBeLessThan(8);
  });

  it("is the same at 30, 60 and 120 frames a second, and never jitters: no frame goes back and forth against the last", () => {
    const at = (fps: number) => drive(fps, 12, () => 45);
    const a = at(60), b = at(30), c = at(120);
    for (let i = 60; i < b.length; i++) for (const k of ["pitch", "yaw", "roll"] as const) { expect(Math.abs(b[i]![k] - a[i * 2 + 1]![k])).toBeLessThan(1e-4); expect(Math.abs(b[i]![k] - c[i * 4 + 3]![k])).toBeLessThan(1e-4); }
    // (smooth: from one frame to the next its pace changes by a small part of what it's got)
    const v = c.map(o => o.pitch), most = Math.max(...v.map(Math.abs));
    let jolt = 0;
    for (let i = 2; i < v.length; i++) jolt = Math.max(jolt, Math.abs(v[i]! - 2 * v[i - 1]! + v[i - 2]!));
    expect(jolt).toBeLessThan(most * 0.12);
    for (let t = 0; t < 9; t += 0.37) expect(Math.abs(hum(t, 1) - hum(t + 1e-4, 1))).toBeLessThan(1e-3);
  });

  it("leans out of a corner and comes in under braking, a little, the same at any frame rate", () => {
    for (const fps of [30, 60, 120]) {
      const left = drive(fps, 3, () => 15, 0.4).at(-1)!, right = drive(fps, 3, () => 15, -0.4).at(-1)!;
      expect(left.roll * right.roll).toBeLessThan(0);
      expect(Math.abs(left.roll)).toBeGreaterThan(0.008);
      expect(Math.abs(left.roll)).toBeLessThan(0.03);
      const stop = drive(fps, 3, t => 30 - 8 * t).at(-1)!, go = drive(fps, 3, t => 4 * t).at(-1)!;
      expect(stop.off).toBeLessThan(-0.03); expect(stop.off).toBeGreaterThan(-0.06);
      expect(go.off).toBeGreaterThan(0.01); expect(go.off).toBeLessThan(0.04);
    }
    // (a whole turn round is no jump of the heading)
    const f = new CamFeel();
    f.update(1 / 60, 20, 3.14, 0, 1); f.update(1 / 60, 20, -3.14, 0, 1);
    expect(Math.abs(f.roll)).toBeLessThan(0.002);
  });

  it("dips at a landing, harder the harder it comes down, and it's over in a second", () => {
    const land = (v: number, fps = 60) => { const f = new CamFeel(); f.update(1 / fps, 10, 0, 0, 1); f.land(v); const out: number[] = []; for (let i = 0; i < fps * 1.5; i++) { f.update(1 / fps, 10, 0, 0, 1); out.push(f.lift); } return out; };
    expect(Math.min(...land(4))).toBeLessThan(Math.min(...land(2)));
    expect(Math.min(...land(4))).toBeLessThan(-0.04);
    expect(Math.min(...land(30))).toBeGreaterThan(-0.21);
    expect(Math.abs(land(4).at(-1)!)).toBeLessThan(0.002);
    for (const fps of [30, 120]) expect(Math.min(...land(4, fps))).toBeCloseTo(Math.min(...land(4)), 1);
  });
});

describe("in the driving camera", () => {
  const was = { ...COMFORT };
  afterEach(() => { Object.assign(COMFORT, was); });
  /** driving along +z for a while: how far off the middle of the car the middle of the picture is, sideways, m */
  const offs = (v: number, shake: number) => {
    COMFORT.shake = shake;
    const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 1000), chase = new ChaseCam(cam), at = new THREE.Vector3(120, 3, -40), dir = new THREE.Vector3(), out: number[] = [];
    chase.snap(0);
    for (let i = 0; i < 900; i++) { at.z += v / 60; chase.update(1 / 60, at, 0, v, 7.6, 2.6, () => null, () => 0); cam.getWorldDirection(dir); out.push(((at.x - cam.position.x) * dir.z - (at.z - cam.position.z) * dir.x) / Math.hypot(dir.x, dir.z)); }
    return out;
  };
  it("it's still the car's middle it looks at: about it, never off to one side; and exactly it with the shake off", () => {
    const o = offs(38.9, 1), mean = o.reduce((s, x) => s + x, 0) / o.length;
    expect(Math.abs(mean)).toBeLessThan(0.004);
    expect(Math.max(...o.map(Math.abs))).toBeLessThan(0.03);
    expect(Math.max(...o.map(Math.abs))).toBeGreaterThan(0.001);
    expect(Math.max(...offs(38.9, 0).map(Math.abs))).toBeLessThan(1e-6);
  });
});
