import { existsSync, readFileSync } from "node:fs";
import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { tileOf, toWorld } from "../src/world/real/geo";
import { trafficRoads } from "../src/world/real/life/roads";
import { decodeTile } from "../src/world/real/tiles";
import { Traffic } from "../src/world/traffic/Traffic";
import { BLEN, BMAX, bendSet } from "../src/world/traffic/glide";
import { useModelCars } from "./helpers/modelCars";
import { innerCars, type InnerCar } from "./helpers/trafficLog";

/**
 * The traffic on the real map's own roads, where junctions are close together, pieces of road short
 * and few have lights: that it keeps moving, takes its turns at the speed they're made for, and
 * hardly ever has to stand on its brakes.
 */

const PLACES = { "The Avenues": [29.3036, 47.9361], Salmiya: [29.3361, 48.0763], downtown: [29.3736, 47.9729] } as const;

/** the nine tiles round a place, and the traffic on them */
function place(lat: number, lon: number, seed: number) {
  const t = new Traffic(new THREE.Scene(), [], { seed, max: 90 }), [x, z] = toWorld(lat, lon), [i, j] = tileOf(x, z);
  for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) {
    const file = `public/assets/real/tiles/${a}_${b}.bin`;
    if (!existsSync(file)) continue;
    const r = trafficRoads(decodeTile(readFileSync(file)));
    t.addRoads(`${a}_${b}`, r.roads, r.signals);
  }
  return { t, focus: new THREE.Vector3(x, 0, z) };
}

beforeAll(async () => { await useModelCars(); }, 120_000);

/** how far two cars are into each other, m (under 0: apart) */
function into(a: InnerCar, b: InnerCar): number {
  const dx = b.x - a.x, dz = b.z - a.z, la = a.kind.length / 2, lb = b.kind.length / 2, wa = a.kind.width / 2, wb = b.kind.width / 2;
  const c = Math.abs(a.hx * b.hx + a.hz * b.hz), s = Math.abs(a.hx * b.hz - a.hz * b.hx);
  return Math.min(la + lb * c + wb * s - Math.abs(dx * a.hx + dz * a.hz), wa + lb * s + wb * c - Math.abs(dx * a.hz - dz * a.hx),
    lb + la * c + wa * s - Math.abs(dx * b.hx + dz * b.hz), wb + la * s + wa * c - Math.abs(dx * b.hz - dz * b.hx));
}

describe("traffic on the real map's roads", () => {
  for (const [name, [lat, lon]] of Object.entries(PLACES)) it(`${name}: keeps moving, with few emergencies and no turn crawled round or swung round`, () => {
    const { t, focus } = place(lat, lon, 11), HZ = 30, SECS = 120;
    type Seen = { v: number; hx: number; hz: number; braking: boolean; crawl: number };
    const was = new Map<number, Seen>();
    let emergencies = 0, dead = 0, spun = 0, crawled = 0, far = 0, secs = 0;
    let through = 0;
    for (let i = 0; i < SECS * HZ; i++) {
      t.update(1 / HZ, focus);
      if (i % 6 === 0) {
        const all = innerCars(t).filter(c => c.alive && !c.wreck);
        for (let m = 0; m < all.length; m++) for (let n = m + 1; n < all.length; n++) { const a = all[m]!, b = all[n]!; if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 < 60 && Math.abs(a.y - b.y) < 2.5 && into(a, b) > 0.3) through += 6 / HZ; }
      }
      for (const c of innerCars(t)) {
        if (!c.alive || c.wreck) continue;
        let w = was.get(c.uid);
        if (!w) { was.set(c.uid, w = { v: c.v, hx: c.hx, hz: c.hz, braking: false, crawl: 0 }); continue; }
        const acc = (c.v - w.v) * HZ, turn = Math.abs(Math.atan2(w.hx * c.hz - w.hz * c.hx, w.hx * c.hx + w.hz * c.hz)) * HZ;
        if (acc < -6 && !w.braking) emergencies++;
        w.braking = acc < -3;
        if (acc < -15) dead++;
        if (turn > 2) spun++;
        // (in a turn, moving, and hardly getting anywhere)
        w.crawl = c.turning && c.v > 0.01 && c.v < 0.45 ? w.crawl + 1 / HZ : 0;
        if (w.crawl > 6) crawled++;
        far += c.v / HZ; secs += 1 / HZ;
        w.v = c.v; w.hx = c.hx; w.hz = c.hz;
      }
    }
    expect(through, `${name}: seconds two cars were well into each other`).toBeLessThan(6);
    const say = `${name}: ${emergencies} emergencies, ${dead} dead stops, ${spun} steps spun, ${crawled} crawled, ${(far / secs).toFixed(1)} m/s`;
    expect(dead, say).toBe(0);
    expect(spun, say).toBe(0);
    expect(crawled, say).toBe(0);
    // (it was over 70 at The Avenues and Salmiya)
    expect(emergencies, say).toBeLessThan(45);
    expect(far / secs, say).toBeGreaterThan(6);
    t.dispose();
  }, 240_000);

  it("a turn between ends close together, or off its line, is a curve that never folds back on itself", () => {
    const b = new Float64Array(12);
    for (const deg of [40, 60, 90, 120]) for (const [ahead, aside] of [[8, 8], [5, 10], [11, 4], [6, 6], [14, 9]] as const) {
      const a = (deg * Math.PI) / 180;
      bendSet(b, 0, 0, 0, 1, aside, ahead, Math.sin(a), Math.cos(a));
      const dist = Math.hypot(ahead, aside);
      // (no sharper than a car can turn, and not much longer than the way straight across)
      if (Math.abs(Math.atan2(aside, ahead) - a / 2) < 0.35) expect(BMAX, `${deg} ${ahead} ${aside}`).toBeLessThan(3.8 / dist);
      expect(BLEN).toBeLessThan(dist * 1.6);
    }
  });
});
