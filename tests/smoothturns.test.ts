import { readFileSync } from "node:fs";
import * as THREE from "three";
import { expect, it } from "vitest";
import { readUnrealPack } from "../src/engine/character/unrealPack";

const Q = () => new THREE.Quaternion();

it("clips pass through their own frames, without a corner at each, and round a loop's end", async () => {
  const b = readFileSync("public/assets/characters/ue/walk-neutral.bin");
  const clips = await readUnrealPack(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
  const walk = clips.find(c => c.name === "M_Neutral_Walk_Loop_F")!;
  let smooth = 0, straight = 0;
  for (const t of walk.tracks) {
    if (!t.name.endsWith("quaternion")) continue;
    const n = t.times.length, turns = (t as unknown as { createInterpolant(r: Float32Array): THREE.Interpolant }).createInterpolant(new Float32Array(4)), at = (s: number) => Q().fromArray(turns.evaluate(s) as Float32Array), key = (f: number) => Q().fromArray(t.values, f * 4).normalize();
    // (written the same way round from each frame to the next, or the curve would go the long way)
    for (let f = 1; f < n; f++) expect(key(f).dot(key(f - 1)), `${t.name} ${f}`).toBeGreaterThan(0.5);
    for (let f = 0; f < n; f += 7) expect(at(t.times[f]!).angleTo(key(f)), `${t.name} ${f}`).toBeLessThan(2e-3);
    // how much its speed changes from one picture to the next at 120 a second, across a frame of the clip
    const h = 1 / 120, line = (s: number) => { const f = Math.min(n - 2, Math.floor(s * 30 + 1e-6)); return key(f).slerp(key(f + 1), s * 30 - f); };
    for (let f = 1; f < n - 1; f++) for (const [of, add] of [[at, (x: number) => (smooth += x)], [line, (x: number) => (straight += x)]] as const) {
      const s = t.times[f]!, p = of(s - h), q = of(s), r = of(s + h);
      add(Math.abs(q.angleTo(r) - p.angleTo(q)));
    }
    // round the end: no quicker over it than about it
    const e = walk.duration, over = at(e - h).angleTo(at(0)) , before = at(e - 2 * h).angleTo(at(e - h)), after = at(0).angleTo(at(h));
    expect(Math.abs(over - (before + after) / 2) * 57.3, t.name).toBeLessThan(2.5);
  }
  expect(smooth).toBeLessThan(straight * 0.45);
});
