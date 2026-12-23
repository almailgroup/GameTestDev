import { describe, expect, it } from "vitest";
import { CameraList, CameraWatch, CLEAR, fineFor, FINES, LINE, postedLimit, TOLERANCE, type WatchingCamera } from "../src/world/real/roadside/cameras";
import { flashAt, FLASH_FOR } from "../src/world/real/roadside/cameraFlash";
import { clock, grade } from "../src/world/real/roadside/cameraPicture";

/** The speed cameras: who sets them off, once a pass, at any frame rate; what it costs; how their flash and picture are. */

/** traffic goes north (−z) past it on its left; its line at z = LINE */
const cam: WatchingCamera = { id: 7, x: 10, y: 0, z: 0, dirX: 0, dirZ: -1, limit: 100, reach: 18, kind: "pole", road: { ar: "", en: "" } };
const kmh = (v: number) => v / 3.6;

/** drive along `path` (z at each second, straight between) at `fps`: how often it's caught */
function drive(at: (t: number) => { x: number; z: number; v: number; y?: number }, secs: number, fps: number, cams: WatchingCamera[] = [cam], watch = new CameraWatch()): number {
  let n = 0;
  for (let i = 0; i <= secs * fps; i++) {
    const p = at(i / fps);
    watch.begin();
    if (watch.pass(1, p.x, p.y ?? 0, p.z, Math.abs(p.v), cams)) n++;
  }
  return n;
}
/** straight past at a steady speed, `way` 1: the way it watches */
const past = (speed: number, x = 0, way = 1, y = 0) => (t: number) => ({ x, y, z: way * (120 - kmh(speed) * t), v: kmh(speed) });

describe("a speed camera", () => {
  it("catches each car over the limit once, at any frame rate from 15 to 120 and any speed it can go", () => {
    for (const fps of [15, 24, 30, 60, 90, 120]) for (const v of [106, 130, 180, 260, 320]) expect(drive(past(v), 12, fps), `${v} at ${fps}`).toBe(1);
  });

  it("lets those at the limit by, and a little over it", () => {
    for (const fps of [15, 60, 120]) for (const v of [40, 99, 100, 100 + TOLERANCE - 0.5]) expect(drive(past(v), 24, fps)).toBe(0);
    expect(drive(past(100 + TOLERANCE + 1), 12, 60)).toBe(1);
  });

  it("looks only the way it faces, and only on its own road", () => {
    expect(drive(past(180, 0, -1), 12, 60)).toBe(0);
    // (behind it on the verge; past its reach, on the other carriageway; on a bridge over it)
    expect(drive(past(180, 13), 12, 60)).toBe(0);
    expect(drive(past(180, 10 - cam.reach - 2), 12, 60)).toBe(0);
    expect(drive(past(180, 0, 1, 7), 12, 60)).toBe(0);
    // (across the road, over its line at a slant)
    expect(drive(t => ({ x: -8 + kmh(120) * t, z: LINE + 1 - 0.2 * kmh(120) * t, v: kmh(120) }), 1, 60)).toBe(0);
  });

  it("goes by the way a car moves: one reversed fast past it is caught, one reversed away isn't", () => {
    // (the speed's the car's own: minus, in reverse)
    expect(drive(t => ({ ...past(130)(t), v: -kmh(130) }), 12, 60)).toBe(1);
    expect(drive(t => ({ ...past(130, 0, -1)(t), v: -kmh(130) }), 12, 60)).toBe(0);
  });

  it("catches no parked car, nor one shunting over its line more than once", () => {
    expect(drive(() => ({ x: 0, z: LINE, v: 0 }), 20, 60)).toBe(0);
    // (to and fro over the line, 12 m each way, fast enough each time)
    expect(drive(t => ({ x: 0, z: LINE + 12 * Math.cos(t * 3), v: 40 }), 20, 60)).toBe(1);
    // (well past, round, and past again: caught again)
    const far = LINE + CLEAR + cam.reach + 30;
    expect(drive(t => ({ x: 0, z: LINE + far * Math.cos(t), v: 60 }), 4 * Math.PI, 60)).toBe(2);
  });

  it("isn't fooled by a car that's put somewhere else, or out of its sight for a while", () => {
    expect(drive(t => ({ x: 0, z: t < 1 ? 100 : -100, v: 60 }), 2, 60)).toBe(0);
    const w = new CameraWatch();
    w.begin(); w.pass(1, 0, 0, LINE + 5, 60, [cam]);
    for (let i = 0; i < 5; i++) w.begin();
    expect(w.pass(1, 0, 0, LINE - 5, 60, [cam])).toBeNull();
    // (got out in front of the line, and into another past it)
    w.begin(); w.pass(2, 0, 0, LINE + 2, 60, [cam]);
    w.forget(2); w.begin();
    expect(w.pass(2, 0, 0, LINE - 2, 60, [cam])).toBeNull();
  });

  it("catches the traffic too, looked at six times a second, and each of two cars side by side", () => {
    expect(drive(past(140), 12, 6)).toBe(1);
    const w = new CameraWatch(); let n = 0;
    for (let i = 0; i < 70; i++) { w.begin(); for (const [who, x] of [[1, 0], [2, -4]] as const) if (w.pass(who, x, 0, 100 - kmh(140) * i / 6, kmh(140), [cam])) n++; }
    expect(n).toBe(2);
  });

  it("is on a list anyone can ask: near a place, its way and its limit", () => {
    const l = new CameraList();
    l.set("a", [cam, { ...cam, id: 8, x: 500 }]);
    const v = l.version;
    expect(l.near(0, 0, 60).map(c => c.id)).toEqual([7]);
    expect(l.near(0, 0, 900).length).toBe(2);
    expect(l.near(0, 0, 60)[0]).toMatchObject({ x: 10, z: 0, dirX: 0, dirZ: -1, limit: 100 });
    l.set("a", null);
    expect(l.count).toBe(0);
    expect(l.version).toBeGreaterThan(v);
  });
});

describe("what it costs", () => {
  it("goes by Kuwait's own scale of 2025", () => {
    expect([1, 20, 21, 30, 31, 40, 45, 55, 65, 70, 71, 200].map(o => fineFor(100 + o, 100))).toEqual([70, 70, 80, 80, 90, 90, 100, 120, 130, 130, 150, 150]);
    expect(fineFor(100, 100)).toBe(0);
    expect(FINES.at(-1)![0]).toBe(Infinity);
  });
  it("goes by the limit that's posted", () => {
    expect([45, 50, 60, 80, 100, 120].map(v => postedLimit(v / 3.6))).toEqual([45, 60, 60, 80, 100, 120]);
  });
});

describe("its flash and its picture", () => {
  it("flashes twice, sharp; or once, low and slow, where flashes are to be gentle", () => {
    const peaks = (gentle: boolean) => { let n = 0, most = 0; const v = [0, ...Array.from({ length: 500 }, (_, i) => flashAt(i / 1000, gentle))]; v.forEach((k, i) => { most = Math.max(most, k); if (i && k > 0.1 && k > v[i - 1]! && k >= (v.slice(i + 1).find(q => q !== k) ?? 0)) n++; }); return { n, most }; };
    expect(peaks(false).n).toBe(2);
    expect(peaks(false).most).toBe(1);
    expect(peaks(true).n).toBe(1);
    expect(peaks(true).most).toBeLessThan(0.2);
    expect(flashAt(FLASH_FOR, false)).toBe(0);
  });
  it("makes its picture grey, the right way up", () => {
    const w = 4, h = 2, from = new Uint8Array(w * h * 4).fill(20), to = new Uint8ClampedArray(w * h * 4);
    for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) from[(w + x) * 4 + c] = 230;
    grade(from, to, w, h, 0, h);
    expect(to[0]!).toBeGreaterThan(to[w * 4]! + 100);
    for (let i = 0; i < w * h; i++) { expect(Math.abs(to[i * 4]! - to[i * 4 + 1]!)).toBeLessThan(8); expect(to[i * 4 + 3]).toBe(255); }
  });
  it("tells the time", () => { expect(clock(17.0755)).toBe("17:04:31"); expect(clock(24)).toBe("00:00:00"); });
});
