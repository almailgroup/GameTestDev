import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Minimap } from "../src/playground/ui/Minimap";

/**
 * The mini map (playground/ui/Minimap.ts) moves on every frame the screen shows, and does it cheaply: the roads are
 * drawn on a sheet now and then, and each frame only lays that under the rim.
 */
const G = globalThis as unknown as Record<string, unknown>, was = { document: G.document, window: G.window, Path2D: G.Path2D };
let strokes = 0, laid: number[][] = [];
beforeAll(() => {
  const ctx = () => new Proxy({} as Record<string, unknown>, { get: (o, k: string) => k in o ? o[k] : (...a: unknown[]) => { if (k === "stroke" && a.length) strokes++; if (k === "drawImage") laid.push(a.slice(1) as number[]); }, set: (o, k: string, v) => { o[k] = v; return true; } });
  G.document = { createElement: () => { const g = ctx(); return { style: {}, clientWidth: 200, width: 0, height: 0, appendChild() {}, getContext: () => g }; } };
  G.window = { devicePixelRatio: 2 };
  G.Path2D = class { moveTo() {} lineTo() {} };
});
afterAll(() => Object.assign(G, was));

describe("the mini map", () => {
  const roads = Array.from({ length: 40 }, (_, i) => ({ pts: [[i * 60 - 1200, -3000], [i * 60 - 1200, 3000]] as [number, number][], width: 8, lanes: 1, oneWay: false, kind: "main" as const, speed: 16 }));

  it("moves on every frame, at any frame rate, drawing the roads only now and then", () => {
    for (const hz of [60, 165]) {
      const m = new Minimap({ appendChild() {} } as unknown as HTMLElement, roads as never);
      const secs = 10, v = 25;
      strokes = 0; laid = [];
      for (let i = 0; i < secs * hz; i++) m.update(1 / hz, 0, i * v / hz, Math.sin(i / hz) * 0.3, v);
      expect(m.count.frames, `${hz} Hz`).toBeGreaterThan(secs * hz - 3);
      expect(m.count.sheets).toBeLessThan(secs * 2.5);
      expect(strokes).toBeLessThan(m.count.sheets * roads.length + 1);
    }
  });

  it("isn't drawn at all while nothing changes, nor while it's hidden", () => {
    const m = new Minimap({ appendChild() {} } as unknown as HTMLElement, roads as never);
    for (let i = 0; i < 300; i++) m.update(1 / 60, 0, 0, 0, 0);
    // (once a second, for what may have come in round you)
    expect(m.count.frames).toBeLessThan(12);
    const n = m.count.frames;
    for (let i = 0; i < 300; i++) m.update(1 / 60, i, 0, 0, 0, false);
    expect(m.count.frames).toBe(n);
  });
});
