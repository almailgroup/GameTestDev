import { describe, expect, it } from "vitest";
import { nextPixelRatio, qualityFor, ResolutionScaler, touchFirst } from "../src/engine/core/device";
import { modeOf, onStickSide, STICK_RADIUS, stickReading } from "../src/playground/ui/touch";

describe("touch-first devices", () => {
  const mm = (coarse: boolean, fine: boolean) => (q: string) => (q === "(pointer: coarse)" ? coarse : q === "(any-pointer: fine)" ? fine : false);
  it("a phone (coarse pointer, no mouse) is touch first", () => {
    expect(touchFirst("", mm(true, false))).toBe(true);
  });
  it("a laptop with a touch screen and a trackpad isn't", () => {
    expect(touchFirst("", mm(true, true))).toBe(false);
    expect(touchFirst("", mm(false, true))).toBe(false);
  });
  it("the address can force either", () => {
    expect(touchFirst("?mobile=1", mm(false, true))).toBe(true);
    expect(touchFirst("?mobile=0", mm(true, false))).toBe(false);
  });
});

describe("the picture for a device", () => {
  it("a desktop keeps everything", () => {
    const q = qualityFor(false, 2);
    expect(q.antialias).toBe(true);
    expect(q.pixelRatio).toBe(2);
    expect(q.crowd).toBe(40);
    expect(q.traffic).toBe(110);
    expect(q.minPixelRatio).toBe(q.maxPixelRatio);
  });
  it("a phone draws less, and its resolution can move", () => {
    const q = qualityFor(true, 3, true);
    expect(q.antialias).toBe(false);
    expect(q.pixelRatio).toBeLessThanOrEqual(q.maxPixelRatio);
    expect(q.maxPixelRatio).toBeLessThanOrEqual(1.5);
    expect(q.minPixelRatio).toBeLessThan(q.pixelRatio);
    expect(q.shadowSize).toBeLessThan(2048);
    expect(q.crowd).toBeLessThan(40);
    expect(q.traffic).toBeLessThan(110);
    expect(q.lod[0]).toBeLessThan(420);
    expect(q.fogFar).toBeLessThan(q.viewFar);
  });
  it("a screen with fewer pixels than it could use never goes above its own", () => {
    expect(qualityFor(true, 1).maxPixelRatio).toBe(1);
  });
});

describe("keeping the frame rate up", () => {
  it("steps down when slow, faster when very slow, up when easy, and holds in between", () => {
    expect(nextPixelRatio(1, 35, 0.6, 1.5)).toBe(0.9);
    expect(nextPixelRatio(1, 20, 0.6, 1.5)).toBe(0.8);
    expect(nextPixelRatio(1, 60, 0.6, 1.5)).toBe(1.1);
    expect(nextPixelRatio(1, 48, 0.6, 1.5)).toBe(1);
  });
  it("stays within its limits", () => {
    expect(nextPixelRatio(0.6, 10, 0.6, 1.5)).toBe(0.6);
    expect(nextPixelRatio(1.5, 60, 0.6, 1.5)).toBe(1.5);
  });
  it("measures for a while before it changes anything, then applies the change", () => {
    const seen: number[] = [];
    const s = new ResolutionScaler(r => seen.push(r), 1, 0.6, 1.5);
    // 20 fps: nothing in the first four seconds, then a step down every two
    for (let i = 0; i < 20 * 4; i++) s.update(0.05);
    expect(seen).toEqual([]);
    for (let i = 0; i < 20 * 2 + 1; i++) s.update(0.05);
    expect(seen).toEqual([0.8]);
    expect(s.ratio).toBe(0.8);
  });
  it("does nothing where its limits are the same (a desktop)", () => {
    const seen: number[] = [];
    const s = new ResolutionScaler(r => seen.push(r), 2, 2, 2);
    for (let i = 0; i < 600; i++) s.update(0.1);
    expect(seen).toEqual([]);
  });
});

describe("the on-screen stick", () => {
  it("reads nothing in its dead middle", () => {
    expect(stickReading(3, 2)).toMatchObject({ x: 0, y: 0 });
  });
  it("up the screen is forward, right is right", () => {
    const up = stickReading(0, -STICK_RADIUS);
    expect(up.y).toBeCloseTo(1);
    expect(up.x).toBeCloseTo(0);
    const right = stickReading(STICK_RADIUS, 0);
    expect(right.x).toBeCloseTo(1);
  });
  it("goes no further than its edge, and the knob stays on the ring", () => {
    const r = stickReading(300, 400);
    expect(Math.hypot(r.x, r.y)).toBeCloseTo(1);
    expect(Math.hypot(r.kx, r.ky)).toBeCloseTo(STICK_RADIUS);
  });
  it("half way out is a walk", () => {
    const r = stickReading(0, -STICK_RADIUS / 2);
    expect(r.y).toBeGreaterThan(0.3);
    expect(r.y).toBeLessThan(0.92);
  });
  it("the left of the screen is the stick's, the rest looks", () => {
    expect(onStickSide(100, 800)).toBe(true);
    expect(onStickSide(500, 800)).toBe(false);
  });
});

describe("which buttons show", () => {
  const base = { driving: false, prompting: false, phone: false, map: false, hover: false, paused: false };
  it("on foot, at the wheel, on the phone, flying, on the map", () => {
    expect(modeOf(base)).toBe("walk");
    expect(modeOf({ ...base, driving: true })).toBe("drive");
    expect(modeOf({ ...base, phone: true })).toBe("phone");
    expect(modeOf({ ...base, hover: true })).toBe("hover");
    expect(modeOf({ ...base, map: true, hover: true })).toBe("map");
  });
});
