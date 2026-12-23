import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { Traffic, type Seen } from "../src/world/traffic/Traffic";
import type { Road } from "../src/world/traffic/roads";
import { splitAtJunctions } from "../src/world/traffic/roadnet";
import { STOP_LINE, cycleFor, cycleLength, lightAt, phasesOf, type Cycle } from "../src/world/traffic/signals";
import { useModelCars } from "./helpers/modelCars";

// (the traffic is the catalog's vehicles: their models read as the game reads them)
beforeAll(() => useModelCars(), 60_000);

const DT = 1 / 30;

/** run the traffic for `seconds`, calling `each` after every step */
function run(t: Traffic, seconds: number, focus: THREE.Vector3, each?: (time: number) => void): void {
  for (let time = 0; time < seconds; time += DT) {
    t.update(DT, focus);
    each?.(time);
  }
}

const all = (t: Traffic): Seen[] => t.near(0, 0, 1e5);
/** a two-way road of `lanes` each way (3.5 m each) */
const road = (pts: [number, number][], lanes: number, kind: Road["kind"] = "main", speed = 14): Road => ({ pts, width: lanes * 7, lanes, oneWay: false, kind, speed });
/** two roads crossing at the origin: one along z, one along x */
const crossroads = (lanes = 2) => splitAtJunctions([road([[0, -600], [0, 600]], lanes), road([[-600, 0], [600, 0]], lanes)]);

describe("a junction's lights", () => {
  it("take turns: one phase at a time has green or amber, with red all round between", () => {
    const c: Cycle = { phases: 2, green: 20, amber: 3, clear: 1.5, offset: 0 };
    expect(cycleLength(c)).toBe(49);
    const seen = [new Set<string>(), new Set<string>()], time = [{ green: 0, amber: 0, red: 0 }, { green: 0, amber: 0, red: 0 }];
    let allRed = 0, last = "";
    const order: string[] = [];
    for (let t = 0; t < 49; t += 0.05) {
      const a = lightAt(c, 0, t), b = lightAt(c, 1, t);
      expect(a === "red" || b === "red").toBe(true);
      if (a === "red" && b === "red") allRed += 0.05;
      seen[0]!.add(a); seen[1]!.add(b);
      time[0]![a] += 0.05; time[1]![b] += 0.05;
      if (a + b !== last) order.push(last = a + b);
    }
    expect(order).toEqual(["greenred", "amberred", "redred", "redgreen", "redamber", "redred"]);
    for (const k of [0, 1]) {
      expect([...seen[k]!].sort()).toEqual(["amber", "green", "red"]);
      expect(time[k]!.green).toBeCloseTo(20, 0);
      expect(time[k]!.amber).toBeCloseTo(3, 0);
    }
    expect(allRed).toBeCloseTo(3, 0);
    // it comes round again, and an offset only moves it along
    expect(lightAt(c, 0, 49 + 5)).toBe(lightAt(c, 0, 5));
    expect(lightAt(c, 1, -10)).toBe(lightAt(c, 1, 39));
    expect(lightAt({ ...c, offset: 7 }, 1, 20)).toBe(lightAt(c, 1, 27));
  });

  it("are timed the same every time, and differently from junction to junction", () => {
    const a = cycleFor(100, 200, 2, 965), b = cycleFor(100, 200, 2, 965), c = cycleFor(400, -300, 2, 965);
    expect(a).toEqual(b);
    for (const k of [a, c, cycleFor(0, 0, 3, 1), cycleFor(14300.5, 911.25, 2, 7)]) {
      expect(k.green).toBeGreaterThanOrEqual(20);
      expect(k.green).toBeLessThanOrEqual(26);
      expect(k.amber).toBe(3);
      expect(k.clear).toBeGreaterThanOrEqual(1);
      expect(k.clear).toBeLessThanOrEqual(1.5);
      expect(k.offset).toBeGreaterThanOrEqual(0);
      expect(k.offset).toBeLessThan(cycleLength(k));
    }
    expect(Math.abs(a.offset - c.offset)).toBeGreaterThan(0.5);
    // (a lone phase still takes turns with an empty one)
    expect(cycleFor(0, 0, 1).phases).toBe(2);
  });

  it("pair the roads that face each other: two phases at a crossroads, the through road and the stem at a T", () => {
    const n = { hx: 0, hz: -1 }, s = { hx: 0, hz: 1 }, e = { hx: 1, hz: 0 }, w = { hx: -1, hz: 0 };
    expect(phasesOf([n, e, s, w])).toEqual([0, 1, 0, 1]);
    expect(phasesOf([e, w, s])).toEqual([0, 0, 1]);
    expect(phasesOf([s, { hx: 0.17, hz: -0.98 }, e])).toEqual([0, 0, 1]);
    // three roads at 120°: each its own
    expect(phasesOf([s, { hx: 0.87, hz: -0.5 }, { hx: -0.87, hz: -0.5 }])).toEqual([0, 1, 2]);
  });
});

describe("traffic at lights", () => {
  it("shows each road its own light, and nothing where there are no lights", () => {
    const t = new Traffic(new THREE.Scene(), crossroads(), { seed: 3, signals: [{ x: 0, z: 0 }], max: 0 });
    const focus = new THREE.Vector3(30, 0, 30);
    expect(t.signalAt(300, 0, 0)).toBeNull();
    expect(new Traffic(new THREE.Scene(), crossroads(), { max: 0 }).signalAt(0, 0, 0)).toBeNull();
    const seen = new Set<string>();
    run(t, 70, focus, () => {
      const ns = t.signalAt(2, -20, 0)!, ew = t.signalAt(-20, 3, Math.PI / 2)!;
      // (the opposite way sees the same; the two roads never go together)
      expect(t.signalAt(0, 20, Math.PI)).toBe(ns);
      expect(t.signalAt(20, 0, -Math.PI / 2)).toBe(ew);
      expect(ns === "red" || ew === "red").toBe(true);
      seen.add(`${ns} ${ew}`);
    });
    expect([...seen].sort()).toEqual(["amber red", "green red", "red amber", "red green", "red red"]);
    expect(t.time).toBeCloseTo(70, 0);
  });

  it("stops at the line on red, queues, and goes on green", () => {
    const t = new Traffic(new THREE.Scene(), crossroads(), { seed: 12, signals: [{ x: 0, z: 0 }], max: 60 });
    const focus = new THREE.Vector3(20, 0, 20), line = 7 + STOP_LINE;
    // each approach: which way it heads, and how far a vehicle is short of the junction's middle
    const approaches = [0, Math.PI / 2, Math.PI, -Math.PI / 2].map(yaw => ({ yaw, hx: Math.sin(yaw), hz: Math.cos(yaw), held: new Set<number>(), crossed: 0, waited: 0, queued: 0, red: 0 }));
    run(t, 240, focus, () => {
      const list = all(t);
      for (const a of approaches) {
        const light = t.signalAt(0, 0, a.yaw)!;
        if (light !== "red") { a.held.clear(); a.red = 0; } else a.red++;
        let waiting = 0;
        for (const v of list) {
          if (Math.sin(v.yaw) * a.hx + Math.cos(v.yaw) * a.hz < 0.95) continue;
          // (how far short of the middle its nose is, and how far to the right of the centre line it is)
          const short = -(v.x * a.hx + v.z * a.hz) - v.kind.length / 2, right = v.z * a.hx - v.x * a.hz;
          if (right < 0 || right > 7 || short < 7) continue;
          // whoever's behind the line at red stays behind it till the light changes (but for the odd one who took it for
          // a late amber, over the line within the second when it's red all round)
          if (light === "red" && a.red * DT > 1 && short > line - 0.3) a.held.add(v.id);
          else if (a.held.has(v.id) && short < line - 1.2) expect.fail(`a ${v.kind.name} ran the red light: ${short.toFixed(1)} m short of the middle`);
          if (light === "green" && short < line - 1.2 && v.speed > 1) a.crossed++;
          if (light === "red" && short > line - 0.3 && short < line + 40 && v.speed < 0.05) { waiting++; if (short < line + 2) a.waited++; }
        }
        a.queued = Math.max(a.queued, waiting);
      }
    });
    for (const a of approaches) {
      expect(a.waited, `waited at the line heading ${a.yaw.toFixed(2)}`).toBeGreaterThan(30);
      expect(a.crossed, `crossed on green heading ${a.yaw.toFixed(2)}`).toBeGreaterThan(30);
    }
    expect(Math.max(...approaches.map(a => a.queued))).toBeGreaterThan(1);
    t.dispose();
  });

  it("leaves nobody stuck: over five minutes everything keeps getting through", () => {
    const roads = splitAtJunctions([
      road([[0, -600], [0, 600]], 3, "highway", 15), road([[-600, 0], [600, 0]], 3, "highway", 15),
      road([[-600, 260], [600, 260]], 1), road([[250, -300], [250, 600]], 1, "street", 9),
    ]);
    const t = new Traffic(new THREE.Scene(), roads, { seed: 21, signals: [{ x: 0, z: 0 }], uturns: [{ x: 0, z: -220 }, { x: -230, z: 0 }], max: 70 });
    const focus = new THREE.Vector3(40, 0, 40);
    const still = new Map<number, { x: number; z: number; t: number }>();
    let worst = 0, through = 0;
    run(t, 300, focus, time => {
      for (const v of all(t)) {
        const s = still.get(v.id);
        if (!s || Math.hypot(v.x - s.x, v.z - s.z) > 1) { still.set(v.id, { x: v.x, z: v.z, t: time }); if (s && Math.hypot(v.x, v.z) < 6) through++; }
        else worst = Math.max(worst, time - s.t);
      }
    });
    // (a red light and the queue for it is the longest anything stands: a cycle and a bit)
    expect(worst).toBeLessThan(80);
    expect(through).toBeGreaterThan(50);
    expect(t.count).toBeGreaterThan(20);
    t.dispose();
  });
});

describe("turning back", () => {
  /** a divided highway along z: three lanes each way, an opening in its median at the origin */
  const highway = () => [road([[0, -700], [0, 700]], 3, "highway", 15)];

  it("takes some of the inside lane's traffic round through the opening, onto the other carriageway", () => {
    const t = new Traffic(new THREE.Scene(), highway(), { seed: 31, uturns: [{ x: 0, z: 0 }], max: 60 });
    const focus = new THREE.Vector3(60, 0, 0);
    // each vehicle seen heading up the road (+z, on the −x side) south of the opening, or down it north of it
    const before = new Map<number, number>();
    let turned = 0, passed = 0, inside = 0;
    const kinds = new Set<string>();
    run(t, 600, focus, () => {
      const list = all(t), here = new Set<number>();
      for (const v of list) {
        here.add(v.id);
        const along = Math.cos(v.yaw), came = before.get(v.id);
        // (through the opening it's across the road, and nowhere but in the opening)
        if (Math.abs(along) < 0.5) expect(Math.abs(v.z)).toBeLessThan(9);
        if (came === undefined) {
          if (Math.abs(along) > 0.95 && v.z * along < -20 && v.z * along > -80) before.set(v.id, Math.sign(along));
          continue;
        }
        // further on, the same way: it passed; back where it came from, the other way, on the other side: it turned
        if (along * came > 0.95 && v.z * came > 20) { passed++; if (Math.abs(v.x) < 3.5) inside++; before.delete(v.id); }
        else if (along * came < -0.95 && v.z * came < -12 && v.x * came > 0) { turned++; kinds.add(v.kind.name); before.delete(v.id); }
      }
      for (const id of before.keys()) if (!here.has(id)) before.delete(id);
    });
    expect(turned).toBeGreaterThan(3);
    expect(passed).toBeGreaterThan(turned * 3);
    // about one in ten of the inside lane's
    expect(turned / (turned + inside)).toBeGreaterThan(0.03);
    expect(turned / (turned + inside)).toBeLessThan(0.25);
    for (const k of ["bus", "tanker"]) expect(kinds.has(k)).toBe(false);
    t.dispose();
  });

  it("happens only at an opening: with none, nobody turns", () => {
    const t = new Traffic(new THREE.Scene(), highway(), { seed: 31, max: 60 });
    run(t, 120, new THREE.Vector3(60, 0, 0), () => {
      for (const v of all(t)) if (Math.abs(Math.cos(v.yaw)) < 0.7) expect.fail(`a ${v.kind.name} is across the road at z ${v.z.toFixed(0)}`);
    });
    t.dispose();
  });

  it("turns round at a highway's dead end, within the road, however far off the player is", () => {
    const t = new Traffic(new THREE.Scene(), [road([[0, -900], [0, 0]], 3, "highway", 15)], { seed: 33, max: 40 });
    const focus = new THREE.Vector3(30, 0, -300);
    let back = 0;
    run(t, 150, focus, time => {
      if (time < 20) return;
      for (const v of all(t)) {
        expect(v.z).toBeLessThan(2);
        expect(Math.abs(v.x)).toBeLessThan(10.5);
        if (Math.cos(v.yaw) < -0.95 && v.z > -60 && v.z < -12 && v.x > 0) back++;
      }
    });
    expect(back).toBeGreaterThan(0);
    t.dispose();
  });
});
