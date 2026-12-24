import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { Traffic } from "../src/world/traffic/Traffic";
import type { Road } from "../src/world/traffic/roads";
import { useModelCars } from "./helpers/modelCars";
import { TrafficLog, innerCars, type InnerCar } from "./helpers/trafficLog";

/** Flashed at by the player from close behind (Traffic.ts `sawFlash`): whoever it is signals, and only then makes way. */
type Inner = InnerCar & { y: number; sigWhy: number; alive: boolean; uid: number; lane: number; dir: number; sig: number; su: number; v: number; ind: number; lat: number; turning: boolean; halt: number; path: { lanes: number } | null; who: { signals: number }; kind: { length: number; width: number } };
const cars = (t: Traffic) => innerCars(t) as unknown as Inner[];
const road = (lanes: number, speed: number): Road => ({ pts: [[0, -1500], [0, 1500]], width: lanes * 7, lanes, oneWay: false, kind: "main", speed });

beforeAll(async () => { await useModelCars(); });

describe("a driver flashed at from behind", () => {
  it("signals first, then moves over to the next lane: at any speed, in any lane, whatever sort of driver", () => {
    let asked = 0, moved = 0, fromOutside = 0;
    const slow: string[] = [], kinds = new Set<number>();
    for (const [lanes, speed, seed] of [[2, 16, 3], [3, 27, 5], [3, 22, 8]] as const) {
      const t = new Traffic(new THREE.Scene(), [road(lanes, speed)], { seed, max: 30 }), focus = new THREE.Vector3(), log = new TrafficLog(t);
      const run = (n: number, each?: () => void) => { for (let i = 0; i < n; i++) { t.update(1 / 60, focus); log.read(1 / 60); each?.(); } };
      run(60 * 25);
      const tried = new Set<number>();
      for (let n = 0; n < 9; n++) {
        const c = cars(t).find(k => k.alive && !tried.has(k.uid) && k.sig === 0 && k.su >= 1 && !k.turning && !k.halt && k.v > 5 && k.kind.width > 1.4 && Math.abs(k.z) < 420);
        if (!c) { run(60 * 3); continue; }
        tried.add(c.uid);
        const from = c.lane, lat = c.lat, to = from + 1 < lanes ? from + 1 : from - 1, side = to > from ? -1 : 1, d = c.kind.length / 2 + 14;
        t.sawFlash(c.x - c.hx * d, c.z - c.hz * d, Math.atan2(c.hx, c.hz), c.y);
        asked++; kinds.add(c.who.signals); if (to < from) fromOutside++;
        const uid = c.uid;
        let gone = false, first = -1, shown = 0, on = -1, began = -1, there = -1, time = 0, wrong = 0;
        run(60 * 18, () => {
          time += 1 / 60;
          if (there >= 0 || !c.alive) return;
          if (c.ind !== 0 && c.ind !== shown) { shown = c.ind; on = time; }
          // (given up for want of a gap, and gone over later for its own reasons: that's not making way)
          if (began < 0 && c.lane !== from && c.sigWhy !== 3) gone = true;
          // (driven off the end: this is another car by now)
          if (gone || c.uid !== uid) return;
          if (began < 0 && c.lane !== from && Math.abs(c.lat - lat) > 0.25) { began = time; if (c.ind !== (c.lane > from ? -1 : 1)) wrong++; }
          if (first < 0 && c.ind === side) first = time;
          if (c.lane !== from && c.su >= 1) there = time;
        });
        if (there < 0) { if (c.uid !== uid) { asked--; continue; } slow.push(`${lanes} lanes, from ${from}${gone ? ' (gave up)' : ''} z ${c.z.toFixed(0)} sig ${c.sig} why ${c.sigWhy} v ${c.v.toFixed(1)}`); continue; }
        moved++;
        expect(wrong).toBe(0);
        expect(first, "the indicator, at once").toBeLessThan(0.1);
        expect(first).toBeGreaterThanOrEqual(0);
        expect(began - on, "and shown a good while before it moves").toBeGreaterThan(1.5);
      }
      // (nobody braked or swerved for it)
      expect(log.max("latSpeed", "lane")).toBeLessThan(2.6);
      expect(log.max("latAcc", "lane")).toBeLessThan(3.3);
      t.dispose();
    }
    expect(asked).toBeGreaterThan(18);
    expect(fromOutside).toBeGreaterThan(2);
    expect(kinds.size).toBeGreaterThan(1);
    // (now and then there's no gap to go into)
    expect(moved / asked, slow.join("; ")).toBeGreaterThan(0.8);
  }, 240_000);
});
