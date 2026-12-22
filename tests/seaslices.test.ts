import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { makeWater, seaSlices } from "../src/world/kuwait/water";

/** Only the slices of the sea in view are drawn (world/kuwait/water.ts). */
const SEGS = 384, SEA = 0;

function look(x: number, y: number, z: number, yaw: number, pitch: number, fov = 60, aspect = 1.8): THREE.PerspectiveCamera {
  const c = new THREE.PerspectiveCamera(fov, aspect, 0.1, 9000);
  c.position.set(x, y, z);
  c.rotation.set(pitch, yaw, 0, "YXZ");
  c.updateMatrixWorld();
  return c;
}

/** the slice each point of the water seen at (u, v) of the picture is in, from the middle the rings are drawn round */
function sliceSeen(c: THREE.PerspectiveCamera, u: number, v: number): number | null {
  const d = new THREE.Vector3(u, v, 0.5).unproject(c).sub(c.position);
  if (d.y > -1e-4) return null;
  const t = (SEA - c.position.y) / d.y, mx = Math.round(c.position.x * 2) / 2, mz = Math.round(c.position.z * 2) / 2;
  const a = Math.atan2(c.position.z + d.z * t - mz, c.position.x + d.x * t - mx);
  return ((Math.floor(a / (Math.PI * 2) * SEGS) % SEGS) + SEGS) % SEGS;
}

const has = ([from, n]: [number, number], s: number) => ((s - from) % SEGS + SEGS) % SEGS < n;

describe("the sea's slices", () => {
  it("every bit of water in the picture is in a slice that's drawn, whichever way the eye looks", () => {
    let seed = 7, fewest = SEGS;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < 400; k++) {
      const c = look(rnd() * 100, 1.2 + rnd() ** 3 * 200, rnd() * 100, rnd() * 7, -1.4 + rnd() * 1.8, 35 + rnd() * 40, 0.5 + rnd() * 1.8), arc = seaSlices(c, SEA);
      expect(arc[1]).toBeGreaterThan(0);
      fewest = Math.min(fewest, arc[1]);
      for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) { const s = sliceSeen(c, i / 6 - 1, j / 6 - 1); if (s !== null) expect(has(arc, s), `${k}: ${i} ${j}`).toBe(true); }
    }
    expect(fewest).toBeLessThan(80);
  });

  it("a level look takes in about what it sees; straight down, all round", () => {
    expect(seaSlices(look(0, 10, 0, 0, 0), SEA)[1]).toBeLessThan(SEGS * 0.3);
    expect(seaSlices(look(0, 10, 0, 0, -Math.PI / 2), SEA)[1]).toBe(SEGS);
  });

  it("none where there's no sea out that way, and only as far round as there is", () => {
    // (looking to −z: a quarter turn back from +x)
    const c = look(0, 10, 0, 0, 0), all = seaSlices(c, SEA);
    expect(seaSlices(c, SEA, new Uint8Array(96))[1]).toBe(0);
    expect(seaSlices(c, SEA, new Uint8Array(96).fill(1))).toEqual(all);
    const half = new Uint8Array(96).fill(1, 72), some = seaSlices(c, SEA, half);
    expect(some[1]).toBeGreaterThan(0);
    expect(some[1]).toBeLessThan(all[1]);
    expect(some[0]).toBe(72 * 4);
  });

  it("the mesh draws them in one run, and round past the last to the first", () => {
    vi.spyOn(THREE.TextureLoader.prototype, "load").mockReturnValue(new THREE.Texture());
    const m = makeWater(new Float32Array(4), new Float32Array(4), 2, 0, 0, 1, SEA), g = m.geometry, I = g.index!, P = g.getAttribute("position");
    const ways = (c: THREE.PerspectiveCamera) => {
      m.onBeforeRender(null as never, null as never, c, null as never, null as never, null as never);
      const { start, count } = g.drawRange;
      expect(start + count).toBeLessThanOrEqual(I.count);
      return { start, count };
    };
    const ahead = ways(look(0, 5, 0, -Math.PI / 2, 0));
    expect(ahead.count).toBeLessThan(I.count / 2 * 0.3);
    // (looking to +x: on both sides of the first slice)
    let left = 0, right = 0;
    for (let i = ahead.start; i < ahead.start + ahead.count; i += 97) { const z = P.getZ(I.getX(i)); expect(P.getX(I.getX(i))).toBeGreaterThan(-1e-6); if (z > 1) right++; if (z < -1) left++; }
    expect(left).toBeGreaterThan(10);
    expect(right).toBeGreaterThan(10);
    // (all of it is what it was)
    expect(ways(look(0, 5, 0, 0, -Math.PI / 2)).count).toBe(I.count / 2);
    vi.restoreAllMocks();
  });
});
