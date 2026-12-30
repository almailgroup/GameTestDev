/** The HIMARS (src/world/real/military/rocket.ts): its rockets come down where they're sent, near and far, all the way round. */
import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { aimFor, FAR, liftFor, NEAR, POD, rocketFlight, slew, STANDS, tubeAt, type P3 } from "../src/world/real/military/rocket";
import { STEP } from "../src/world/real/military/drill";

describe("the HIMARS", () => {
  it("comes down on its target from every way round, near and far, smoothly and steeply", () => {
    const out: string[] = [];
    for (const d of [NEAR, 7000, 12000, 20000, 35000, 60000, 90000, 125000, FAR]) for (const a of d < 21000 ? [0, 1.7, 3.1, -2.2] : [0.9]) {
      const to: P3 = [STANDS.x + Math.sin(a) * d, 90, STANDS.z + Math.cos(a) * d], aim = aimFor(to[0], to[2]), up = liftFor(to), f = rocketFlight(2, aim, up, to), p = f.at, n = f.n; let bend = 0, high = 0, jump = 0;
      for (let k = 1; k + 2 < n; k++) { const v = [0, 1, 2].map(q => p[k * 3 + q]! - p[k * 3 - 3 + q]!), w = [0, 1, 2].map(q => p[k * 3 + 3 + q]! - p[k * 3 + q]!), l = Math.hypot(...v), m = Math.hypot(...w); if (l > 0.5) { bend = Math.max(bend, Math.acos(Math.min(1, (v[0]! * w[0]! + v[1]! * w[1]! + v[2]! * w[2]!) / l / m)) / STEP); jump = Math.max(jump, Math.abs(m - l)); } high = Math.max(high, p[k * 3 + 1]!); }
      const e = (n - 12) * 3, down = Math.atan2(p[e + 1]! - to[1], Math.hypot(p[e]! - to[0], p[e + 2]! - to[2]));
      out.push(`${d} ${a} up ${(up * 57.3).toFixed(1)} time ${f.time.toFixed(0)} high ${high.toFixed(0)} top ${f.top.toFixed(0)} miss ${f.miss.toFixed(1)} down ${(down * 57.3).toFixed(0)} bend ${bend.toFixed(2)}`); if (process.env.TELL) writeFileSync(process.env.TELL, out.join("\n"));
      expect(f.miss, `${d}`).toBeLessThan(30); expect(down, `${d}`).toBeGreaterThan(0.5); expect(bend).toBeLessThan(0.75); expect(jump).toBeLessThan(0.9);
    }
  });
  it("leaves its tube along it, whichever way it's turned", () => {
    const to: P3 = [STANDS.x - 9000, 60, STANDS.z + 9000], aim = aimFor(to[0], to[2]), up = liftFor(to); for (let i = 0; i < 6; i++) { const f = rocketFlight(i, aim, up, to), m = tubeAt(i, POD.to, aim, up), a = tubeAt(i, 1.7, aim, up); let near = 9; for (let k = 0; k < 40; k++) near = Math.min(near, Math.hypot(f.at[k * 3]! - m[0], f.at[k * 3 + 1]! - m[1], f.at[k * 3 + 2]! - m[2])); expect(near).toBeLessThan(0.45); expect(Math.hypot(f.at[0]! - a[0], f.at[1]! - a[1], f.at[2]! - a[2])).toBeLessThan(0.01); }
  });
  it("turns and lifts with weight, and stops where it's told", () => {
    const m = { at: 0, v: 0 }; let most = 0, t = 0; while (m.at !== 2.5 && t < 30) { slew(m, 2.5, "turn", 1 / 60); most = Math.max(most, m.v); expect(m.at).toBeLessThan(2.52); t += 1 / 60; } expect(t).toBeLessThan(14); expect(most).toBeLessThan(0.43);
  });
});
