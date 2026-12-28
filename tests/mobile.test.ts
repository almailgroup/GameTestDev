import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Input } from "../src/engine/core/Input";
import { measureRefresh, qualityFor, refreshFromFrames, snapRefresh, touchFirst } from "../src/engine/core/device";
import { angleStep, keepsLook, modeOf, springStep, WHEEL_FOLLOW, WHEEL_RETURN, onStickSide, STICK_RADIUS, stickReading, verbOf, WHEEL_LOCK, wheelSteer } from "../src/playground/ui/touch";
import { isPinch, noPageZoom } from "../src/playground/ui/noZoom";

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
    // (it starts with every pixel; one that can't keep up may go down to one for each CSS pixel, never blurrier)
    expect(q.maxPixelRatio).toBe(2);
    expect(q.minPixelRatio).toBe(1);
    expect(qualityFor(false, 1).minPixelRatio).toBe(1);
  });
  it("a phone draws less, but starts at its screen's own resolution and never drops below two thirds of it", () => {
    const q = qualityFor(true, 3, true);
    expect(q.pixelRatio).toBe(3);
    expect(q.minPixelRatio).toBe(2);
    expect(q.maxPixelRatio).toBe(3);
    expect(qualityFor(true, 2).minPixelRatio).toBe(1.5);
    expect(q.antialias).toBe(false);
    expect(qualityFor(true, 1.5).antialias).toBe(true);
    expect(q.shadowSize).toBeLessThan(2048);
    expect(q.crowd).toBeLessThan(40);
    expect(q.traffic).toBeLessThan(110);
    expect(q.lod[0]).toBeLessThan(420);
    expect(q.fogFar).toBeLessThan(q.viewFar);
  });
  it("a screen with fewer pixels draws just those", () => {
    expect(qualityFor(true, 1).maxPixelRatio).toBe(1);
    expect(qualityFor(true, 1).minPixelRatio).toBe(1);
  });
});

describe("the action button", () => {
  it("says what the prompt does, in its own verb, and nothing too long for it", () => {
    expect(verbOf("Take the coffee")).toBe("Take");
    expect(verbOf("Sit by the fire")).toBe("Sit");
    expect(verbOf("حط حطب على النار")).toBe("حط");
    expect(verbOf("Congratulate them")).toBe("Use");
    expect(verbOf("")).toBe("Use");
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


  it("a thumb looking round goes on looking round getting into a car and out, not onto the map or the phone", () => {
    expect(keepsLook("walk", "drive")).toBe(true);
    expect(keepsLook("drive", "walk")).toBe(true);
    expect(keepsLook("walk", "phone")).toBe(false);
    expect(keepsLook("map", "walk")).toBe(false);
    expect(keepsLook(null, "walk")).toBe(false);
  });});

describe("the screen's refresh", () => {
  it("snaps a measured rate to the screen it most likely is", () => {
    expect(snapRefresh(118.6)).toBe(120);
    expect(snapRefresh(61.4)).toBe(60);
    expect(snapRefresh(89)).toBe(90);
    expect(snapRefresh(200)).toBe(200);
  });
  it("reads it from frame times, past the odd slow one", () => {
    const f = (ms: number, n = 20) => Array.from({ length: n }, () => ms);
    expect(refreshFromFrames(f(8.33))).toBe(120);
    expect(refreshFromFrames(f(16.67))).toBe(60);
    expect(refreshFromFrames([...f(8.4, 16), 40, 33, 25])).toBe(120);
    expect(refreshFromFrames([])).toBe(60);
  });
  it("times blank frames to find it", async () => {
    let t = 0;
    const hz = await measureRefresh(24, f => queueMicrotask(() => f((t += 1000 / 120))));
    expect(hz).toBe(120);
  });
});

describe("the on-screen steering wheel", () => {
  it("turns the short way round", () => {
    expect(angleStep(0.2, 0.5)).toBeCloseTo(0.3);
    expect(angleStep(3, -3)).toBeCloseTo(2 * Math.PI - 6);
    expect(angleStep(-3, 3)).toBeCloseTo(6 - 2 * Math.PI);
  });
  it("steers nothing straight, full lock at its limit, and no more past it", () => {
    expect(wheelSteer(0)).toBe(0);
    expect(wheelSteer(WHEEL_LOCK)).toBeCloseTo(1);
    expect(wheelSteer(2 * WHEEL_LOCK)).toBeCloseTo(1);
    expect(wheelSteer(-WHEEL_LOCK)).toBeCloseTo(-1);
  });
  it("is finer about the middle, and always steers more the more it's turned", () => {
    expect(Math.abs(wheelSteer(WHEEL_LOCK * 0.25))).toBeLessThan(0.25);
    let last = -2;
    for (let a = -WHEEL_LOCK; a <= WHEEL_LOCK; a += 0.05) { const v = wheelSteer(a); expect(v).toBeGreaterThan(last); last = v; }
  });
  it("let go, it springs back straight within half a second, without swinging past", () => {
    let a = WHEEL_LOCK, v = 0, min = a;
    for (let i = 0; i < 60; i++) { [a, v] = springStep(a, v, 0, WHEEL_RETURN, 1 / 120); min = Math.min(min, a); }
    expect(Math.abs(a)).toBeLessThan(0.02);
    expect(min).toBeGreaterThanOrEqual(0);
    for (let i = 0; i < 120; i++) [a, v] = springStep(a, v, 0, WHEEL_RETURN, 1 / 120);
    expect(a).toBe(0);
    expect(v).toBe(0);
  });
  it("follows the thumb closely and smoothly: no jump, no overshoot, the same at 60 and 120 fps", () => {
    const run = (fps: number) => {
      let a = 0, v = 0, maxStep = 0, over = 0;
      for (let i = 0; i < fps * 0.25; i++) { const [n, nv] = springStep(a, v, 1, WHEEL_FOLLOW, 1 / fps); maxStep = Math.max(maxStep, Math.abs(n - a) * fps / 60); over = Math.max(over, n - 1); a = n; v = nv; }
      return { a, maxStep, over };
    };
    const r60 = run(60), r120 = run(120);
    expect(r60.a).toBeGreaterThan(0.98);
    expect(r60.over).toBeLessThanOrEqual(0);
    expect(r60.maxStep).toBeLessThan(0.3);
    expect(Math.abs(r60.a - r120.a)).toBeLessThan(0.01);
    // (a long, slow frame doesn't throw it)
    const [a] = springStep(0, 0, 1, WHEEL_FOLLOW, 0.05);
    expect(a).toBeGreaterThan(0.3);
    expect(a).toBeLessThanOrEqual(1);
  });
});

describe("a thumb on the pedals and a thumb on the wheel", () => {
  const deaf = () => ({ addEventListener() {} }) as unknown as HTMLElement;
  let input: Input;
  beforeEach(() => {
    vi.stubGlobal("window", deaf());
    vi.stubGlobal("document", { addEventListener() {}, pointerLockElement: null });
    input = new Input(deaf());
  });
  afterEach(() => vi.unstubAllGlobals());
  const steer = () => { const c = input.read(1 / 60); input.endFrame(); return c.steer; };

  for (const [name, pedal] of [["gas", "KeyW"], ["brake and reverse", "KeyS"], ["handbrake", "Space"]] as const) {
    it(`the wheel steers as far with the ${name} held as without`, () => {
      for (const turned of [-1, -0.6, -0.05, 0.05, 0.3, 1]) {
        input.touchSteer(turned);
        expect(steer()).toBe(turned);
        input.touchHold(pedal, true);
        expect(steer()).toBe(turned);
        expect(input.keyHeld(pedal)).toBe(true);
        // the wheel moved again with the pedal still down, then the pedal let go
        input.touchSteer(-turned);
        expect(steer()).toBe(-turned);
        input.touchHold(pedal, false);
        expect(steer()).toBe(-turned);
      }
    });
  }
  it("gas and brake together still steer, and letting go of everything straightens up", () => {
    input.touchHold("KeyW", true);
    input.touchHold("KeyS", true);
    input.touchSteer(0.8);
    expect(steer()).toBe(0.8);
    input.touchRelease();
    expect(steer()).toBe(0);
    expect(input.keyHeld("KeyW")).toBe(false);
  });
  it("the wheel doesn't walk anyone about, and the stick still does", () => {
    input.touchSteer(1);
    expect(input.read(1 / 60)).toMatchObject({ moveX: 0, moveY: 0, steer: 1 });
    input.touchSteer(0);
    input.touchMove(0.5, 0.5);
    expect(input.read(1 / 60)).toMatchObject({ moveX: 0.5, moveY: 0.5 });
  });
});

describe("the page doesn't zoom under the thumbs", () => {
  type On = { ev: string; f: (e: Event) => void; o: AddEventListenerOptions };
  const page = () => { const on: On[] = []; return { on, el: { addEventListener: (ev: string, f: On["f"], o: On["o"]) => on.push({ ev, f, o }) } }; };
  const sent = (on: On[], ev: string, more: object = {}) => {
    let stopped = false;
    for (const l of on.filter(l => l.ev === ev)) l.f({ cancelable: true, preventDefault: () => { stopped = true; }, ...more } as unknown as Event);
    return stopped;
  };
  it("a pinch is two fingers, or one Safari says has scaled", () => {
    expect(isPinch(1)).toBe(false);
    expect(isPinch(2)).toBe(true);
    expect(isPinch(1, 1.2)).toBe(true);
  });
  it("stops Safari's pinch, two fingers moving and a double tap, but lets one finger scroll a list", () => {
    const doc = page(), controls = page();
    noPageZoom(controls.el as unknown as HTMLElement, doc.el as unknown as Document);
    for (const ev of ["gesturestart", "gesturechange", "gestureend", "dblclick"]) expect(sent(doc.on, ev), ev).toBe(true);
    expect(sent(doc.on, "touchmove", { touches: { length: 2 } })).toBe(true);
    expect(sent(doc.on, "touchmove", { touches: { length: 1 } })).toBe(false);
    expect(sent(controls.on, "touchstart")).toBe(true);
    // (a listener the browser may take as passive can't stop anything)
    for (const l of [...doc.on, ...controls.on]) expect(l.o.passive, l.ev).toBe(false);
  });
});
