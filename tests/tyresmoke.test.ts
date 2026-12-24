import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ENV } from "../src/world/env/shared";
import { SMOKE_SIZE, TyreSmoke } from "../src/world/traffic/tyreSmoke";

/** The tyre smoke's volume: where it's thick, how the light gets through it, and when there's none. */
describe("tyre smoke, a volume", () => {
  const was = ENV.lightDir.value.clone();
  beforeEach(() => { ENV.lightDir.value.set(1, 0.4, 0.2).normalize(); });
  afterEach(() => { ENV.lightDir.value.copy(was); });
  const cloud = (n = 60, q: "phone" | "computer" = "computer") => {
    const s = new TyreSmoke(new THREE.Scene(), SMOKE_SIZE[q]);
    for (let i = 0; i < n; i++) s.puff(20 + Math.sin(i * 7.1) * 0.7, 1 + Math.sin(i * 3.3) * 0.5, -40 + Math.cos(i * 5.7) * 0.7, 0, 0, 0, 0.3, 3, 0);
    s.update(0.8);
    return s;
  };
  /** the thickness and the light at a place in the world */
  const at = (s: TyreSmoke, x: number, y: number, z: number): [number, number] => {
    const [nx, ny] = s.quality.cells, k = (v: number, lo: number, size: number, n: number) => Math.min(n - 1, Math.max(0, Math.floor(((v - lo) / size) * n)));
    const o = 2 * ((k(z, s.min.z, s.size.z, s.quality.cells[2]) * ny + k(y, s.min.y, s.size.y, ny)) * nx + k(x, s.min.x, s.size.x, nx));
    return [s.cells[o]! / 255, s.cells[o + 1]! / 255];
  };
  it("is thick where it was thrown and nowhere else, and the block's edge is left empty", () => {
    for (const q of ["phone", "computer"] as const) {
      const s = cloud(60, q), [nx, ny, nz] = s.quality.cells;
      expect(at(s, 20, 1.2, -40)[0], q).toBeGreaterThan(0.4);
      expect(at(s, 23.2, 1.2, -40)[0], q).toBe(0);
      for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (const x of [0, nx - 1]) expect(s.cells[2 * ((z * ny + y) * nx + x)]).toBe(0);
    }
  });
  it("shades itself: bright towards the light, dim in its heart, dimmer behind", () => {
    const s = cloud(200), sun = at(s, 21.9, 1.9, -39.7)[1], heart = at(s, 20, 1.2, -40)[1], behind = at(s, 18.5, 0.6, -40.3)[1];
    expect(sun).toBeGreaterThan(0.75);
    expect(heart).toBeLessThan(sun * 0.6);
    expect(behind).toBeLessThan(heart);
    // (the light from the other side: the other way round)
    ENV.lightDir.value.set(-1, 0.4, -0.2).normalize();
    s.update(0.81);
    expect(at(s, 18.1, 1.9, -40.3)[1]).toBeGreaterThan(at(s, 21.5, 0.6, -39.7)[1] * 1.5);
  });
  it("is drawn while there's any, and not once it's gone", () => {
    const s = cloud();
    expect(s.mesh.visible).toBe(true);
    expect(s.full).toBeGreaterThan(0);
    s.update(4);
    expect(s.mesh.visible).toBe(false);
    expect(s.full).toBe(0);
    expect(new TyreSmoke(new THREE.Scene(), SMOKE_SIZE.phone).mesh.visible).toBe(false);
  });
  it("a phone's puffs are fewer and each is more: about as thick", () => {
    const phone = cloud(40, "phone"), desk = cloud(100);
    const sum = (s: TyreSmoke) => { let t = 0; for (let i = 0; i < s.cells.length; i += 2) t += s.cells[i]!; const [a, b, c] = s.quality.cells; return (t * s.size.x * s.size.y * s.size.z) / (a * b * c); };
    expect(sum(phone) / sum(desk)).toBeGreaterThan(0.6);
    expect(sum(phone) / sum(desk)).toBeLessThan(1.6);
  });
});
