import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { sendFirst } from "../src/world/traffic/upload";

/** Buffers filled again every frame: only what's changed in them is sent (world/traffic/upload.ts). */
const ranges = (a: THREE.BufferAttribute) => a.updateRanges.map(r => [r.start, r.count]);
/** (what the renderer does as it draws one) */
const drawn = (a: THREE.BufferAttribute, card: Float32Array) => { for (const r of a.updateRanges) card.set(a.array.subarray(r.start, r.start + r.count), r.start); a.clearUpdateRanges(); };

describe("sending a buffer that's filled again every frame", () => {
  it("sends all of what's in use the first time, then nothing while it stays the same", () => {
    const a = new THREE.BufferAttribute(new Float32Array(40).map((_, i) => i), 4);
    sendFirst(a, 5);
    expect(ranges(a)).toEqual([[0, 20]]);
    drawn(a, new Float32Array(40));
    const v = a.version;
    sendFirst(a, 5);
    expect(ranges(a)).toEqual([]);
    expect(a.version).toBe(v);
  });

  it("sends only the stretch that changed, and more of it when more's in use", () => {
    const a = new THREE.BufferAttribute(new Float32Array(40), 4);
    sendFirst(a, 5);
    drawn(a, new Float32Array(40));
    a.array[9] = 3; a.array[13] = 4;
    sendFirst(a, 5);
    expect(ranges(a)).toEqual([[9, 5]]);
    a.array[30] = 1;
    sendFirst(a, 5);
    expect(ranges(a)).toEqual([[9, 5]]);
    sendFirst(a, 8);
    expect(ranges(a)).toEqual([[9, 5], [30, 1]]);
  });

  it("the card ends with what the buffer holds, whichever frames were drawn", () => {
    const a = new THREE.BufferAttribute(new Float32Array(64), 4), card = new Float32Array(64);
    let seed = 3;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let f = 0; f < 500; f++) {
      const n = 1 + Math.floor(rnd() * 16);
      for (let k = rnd() < 0.3 ? 0 : Math.floor(rnd() * 5); k > 0; k--) a.array[Math.floor(rnd() * n * 4)] = Math.floor(rnd() * 3);
      sendFirst(a, n);
      if (rnd() < 0.6) { drawn(a, card); expect([...card.subarray(0, n * 4)]).toEqual([...a.array.subarray(0, n * 4)]); }
    }
  });
});
