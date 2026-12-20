import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { placeGates, RoadRouter, steepest, TRAIL_GRADE, type Course, type Gate, type PathPoint } from "../src/playground/challenges/course";
import { fixtureWorld, type Fixture } from "../src/playground/challenges/fixture";
import { buildCourses } from "../src/playground/challenges/routes";
import { clock, COUNTDOWN, medalFor, Records, Run, through, type Store } from "../src/playground/challenges/run";
import { buildViewpoints, ViewpointLog } from "../src/playground/photo/viewpoints";
import { applyLook, filterPixel, LOOKS } from "../src/playground/photo/filters";
import type { Road } from "../src/world/traffic/roads";

/** a store that forgets (localStorage's stand-in) */
const memory = (): Store & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: k => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
};

// the map's own data round the routes, as the game had it (see src/playground/challenges/fixture.ts)
const fixture = JSON.parse(readFileSync(new URL("./fixtures/challenge-world.json", import.meta.url), "utf8")) as Fixture;
const world = fixtureWorld(fixture);
const { courses, errors } = buildCourses(world);
const byId = (id: string) => courses.find(c => c.id === id)!;

/** the nearest road's centre line to a point, and that road */
function nearestRoad(roads: Road[], x: number, z: number): { d: number; road: Road } {
  let best = { d: Infinity, road: roads[0]! };
  for (const r of roads) for (let k = 1; k < r.pts.length; k++) {
    const [ax, az] = r.pts[k - 1]!, [bx, bz] = r.pts[k]!, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
    const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < best.d) best = { d, road: r };
  }
  return best;
}

describe("the driving challenges, laid on the map's own roads and ground", () => {
  it("lays all three: the Gulf Road loop, the causeway run, the Mutla Ridge trail", () => {
    expect(errors).toEqual([]);
    expect(courses.map(c => c.id)).toEqual(["gulf-loop", "causeway", "mutla"]);
    const g = byId("gulf-loop"), c = byId("causeway"), m = byId("mutla");
    expect(g.loop && m.loop && !c.loop).toBe(true);
    // (lengths and gates: a few km each, a gate every few hundred metres)
    expect(g.length).toBeGreaterThan(3500); expect(g.length).toBeLessThan(7000);
    expect(c.length).toBeGreaterThan(5000); expect(c.length).toBeLessThan(7500);
    expect(m.length).toBeGreaterThan(2000); expect(m.length).toBeLessThan(6000);
    for (const k of courses) {
      expect(k.gates.length).toBeGreaterThanOrEqual(8);
      for (let i = 1; i < k.gates.length; i++) expect(k.gates[i]!.at - k.gates[i - 1]!.at).toBeGreaterThan(150);
    }
  });

  it("keeps the Gulf Road loop and the causeway run on the roads, gates and all", () => {
    for (const id of ["gulf-loop", "causeway"]) {
      const c = byId(id);
      // every point of the line, and every gate, on a road's carriageway
      for (const p of c.path) { const n = nearestRoad(world.roads, p.x, p.z); expect(n.d).toBeLessThan(n.road.width / 2 + 9.5); }
      for (const g of c.gates) { const n = nearestRoad(world.roads, g.x, g.z); expect(n.d).toBeLessThan(n.road.width / 2); }
    }
    // the loop runs along Arabian Gulf Street, and comes back to where it started
    const g = byId("gulf-loop");
    const onGulf = g.path.filter(p => nearestRoad(world.roads, p.x, p.z).road.name === "Arabian Gulf Street").length;
    expect(onGulf).toBeGreaterThan(5);
    const last = g.gates[g.gates.length - 1]!;
    expect(Math.hypot(last.x - g.start.x, last.z - g.start.z)).toBeLessThan(15);
    // the causeway run goes over the bay on the deck (its gates up on it), from Shuwaikh to Subiya
    const c = byId("causeway");
    const deck = c.gates.filter(k => k.y > 10).length;
    expect(deck).toBeGreaterThan(c.gates.length / 2);
    const end = c.gates[c.gates.length - 1]!;
    expect(Math.hypot(end.x - c.start.x, end.z - c.start.z)).toBeGreaterThan(4500);
  });

  it("can drive from each gate to the next along the roads, the right way down one-way streets", () => {
    const router = new RoadRouter(world.roads);
    for (const id of ["gulf-loop", "causeway"]) {
      const c = byId(id);
      const pts = [c.start, ...c.gates];
      for (let i = 1; i < pts.length; i++) {
        const a = router.nearest(pts[i - 1]!.x, pts[i - 1]!.z, 30)!, b = router.nearest(pts[i]!.x, pts[i]!.z, 30)!;
        expect(a && b).toBeTruthy();
        const way = router.route(a, b);
        expect(way, `${id}: gate ${i - 1} to ${i}`).not.toBeNull();
        // (and no long way round: within a few times the straight line)
        let len = 0;
        for (let k = 1; k < way!.length; k++) len += Math.hypot(way![k]!.x - way![k - 1]!.x, way![k]!.z - way![k - 1]!.z);
        expect(len).toBeLessThan(3 * Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.z - pts[i - 1]!.z) + 150);
      }
    }
  });

  it("finds no way the wrong way down a one-way road", () => {
    const one: Road = { pts: [[0, 0], [100, 0]], width: 8, lanes: 1, oneWay: true, kind: "main", speed: 10 };
    const r = new RoadRouter([one]);
    expect(r.route(r.nearest(10, 0)!, r.nearest(90, 0)!)).not.toBeNull();
    expect(r.route(r.nearest(90, 0)!, r.nearest(10, 0)!)).toBeNull();
  });

  it("lays the Mutla Ridge trail over dry desert, up onto the crest and never up anything a 4×4 couldn't climb", () => {
    const m = byId("mutla");
    for (let i = 1; i < m.path.length; i++) {
      const a = m.path[i - 1]!, b = m.path[i]!;
      expect(steepest(world.height, a.x, a.z, b.x, b.z, 2)).toBeLessThanOrEqual(TRAIL_GRADE + 0.03);
      expect(world.dry(b.x, b.z)).toBe(true);
    }
    // its gates on the ground (not floating, not buried)
    for (const g of m.gates) expect(Math.abs(g.y - world.height(g.x, g.z))).toBeLessThan(0.5);
    // up over the ridge: from the camp it climbs 40 m and more
    const top = Math.max(...m.path.map(p => p.y));
    expect(top - m.start.y).toBeGreaterThan(40);
  });
});

/** a straight course 1 km long with a gate every 200 m */
function straight(): Course {
  const path: PathPoint[] = [{ x: 0, z: 0, y: 0, w: 10 }, { x: 0, z: 1000, y: 0, w: 10 }];
  const gates = placeGates(path, 200);
  return { id: "t", name: "Test", blurb: "", kind: "road", loop: false, start: { x: 0, y: 0, z: 0, heading: 0 }, gates, path, length: 1000, vehicle: "sedan", par: 50 };
}

describe("a go at a challenge", () => {
  it("places the gates evenly, the last at the finish, each across the road", () => {
    const c = straight();
    expect(c.gates.map(g => Math.round(g.at))).toEqual([200, 400, 600, 800, 999]);
    expect(c.gates.every(g => g.heading === 0 && g.width === 12)).toBe(true);
  });

  it("counts down, then times from the go", () => {
    const r = new Run(straight(), null);
    expect(r.update(1, null, null)).toBeNull();
    expect(r.phase).toBe("countdown");
    r.update(COUNTDOWN - 1.5, null, null);
    expect(r.update(0.75, null, null)).toBe("go");
    // (the half second past the go already on the clock)
    expect(r.time).toBeCloseTo(0.25, 5);
    r.update(1, null, null);
    expect(r.time).toBeCloseTo(1.25, 5);
  });

  it("takes the gates in order only: driving through a later one first doesn't count", () => {
    const r = new Run(straight(), null);
    r.update(COUNTDOWN, null, null);
    // straight to gate 3's place (600 m) from 550: nothing (gate 1 is next)
    expect(r.update(0.1, { x: 0, y: 0, z: 550 }, { x: 0, y: 0, z: 650 })).toBeNull();
    expect(r.next).toBe(0);
    // gate 1, then gate 2: each counted, the time at each kept
    expect(r.update(0.1, { x: 0, y: 0, z: 150 }, { x: 0, y: 0, z: 250 })).toBe("gate");
    expect(r.update(0.1, { x: 3, y: 0, z: 390 }, { x: 3, y: 0, z: 410 })).toBe("gate");
    expect(r.next).toBe(2);
    expect(r.splits.length).toBe(2);
    expect(r.splits[1]!).toBeGreaterThan(r.splits[0]!);
    // missing a gate by driving round it (12 m wide: 9 m off the middle is out)
    expect(r.update(0.1, { x: 9, y: 0, z: 590 }, { x: 9, y: 0, z: 610 })).toBeNull();
  });

  it("catches a gate passed between two frames, and not one passed far above or below", () => {
    const g: Gate = { x: 0, y: 0, z: 100, heading: 0, width: 12, at: 100 };
    // (both ends of the move far from it, the move itself through it)
    expect(through(g, 0, 0, 60, 0, 0, 140)).toBe(true);
    expect(through(g, 0, 0, 60, 0, 0, 90)).toBe(false);
    expect(through(g, 0, 30, 60, 0, 30, 140)).toBe(false);
  });

  it("finishes at the last gate, with the time, the splits and a medal", () => {
    const c = straight();
    const r = new Run(c, 70);
    r.update(COUNTDOWN, null, null);
    let z = 0;
    for (let t = 0; t < 200 && r.phase !== "finished"; t++) { const a = { x: 0, y: 0, z }; z += 25; r.update(1, a, { x: 0, y: 0, z }); }
    expect(r.phase).toBe("finished");
    expect(r.result!.splits.length).toBe(c.gates.length);
    expect(r.result!.time).toBeCloseTo(40, 0);
    expect(r.result!.record).toBe(true);
    expect(r.result!.previous).toBe(70);
    expect(r.result!.medal).toBe("gold");
    expect(r.gate).toBeNull();
    // (nothing more once it's over)
    expect(r.update(1, { x: 0, y: 0, z: 990 }, { x: 0, y: 0, z: 1000 })).toBeNull();
    expect(medalFor(60, 50)).toBe("silver");
    expect(medalFor(74, 50)).toBe("bronze");
    expect(medalFor(76, 50)).toBeNull();
  });

  it("keeps the best time, only when it's better, between visits", () => {
    const s = memory();
    const a = new Records(s);
    expect(a.get("gulf-loop")).toBeNull();
    expect(a.offer("gulf-loop", 200)).toBe(true);
    expect(a.offer("gulf-loop", 210)).toBe(false);
    expect(a.offer("gulf-loop", 190.5)).toBe(true);
    const b = new Records(s);
    expect(b.get("gulf-loop")).toBe(190.5);
    // (a spoilt store starts again)
    s.setItem(Records.KEY, "{oops");
    expect(new Records(s).get("gulf-loop")).toBeNull();
  });

  it("shows times as a clock does", () => {
    expect(clock(0)).toBe("0:00.0");
    expect(clock(83.44)).toBe("1:23.4");
    expect(clock(59.96)).toBe("1:00.0");
  });
});

describe("the viewpoints", () => {
  const sites = { towers: { x: 15419, z: -360 }, hamra: { x: 15228, z: -27 }, liberation: { x: 14741, z: 254 } };
  const list = buildViewpoints(world, sites, world.height);

  it("stands one at the Kuwait Towers sphere, the Liberation Tower deck, Al Shaheed Park and the Mutla overlook", () => {
    expect(list.map(v => v.id)).toEqual(["towers", "liberation", "shaheed", "mutla"]);
    const [towers, lib, park, mutla] = list as [typeof list[0], typeof list[0], typeof list[0], typeof list[0]];
    expect(towers.eye[1]).toBeGreaterThan(80);
    expect(lib.eye[1]).toBeGreaterThan(150);
    // (the park's camera looks up at Al Hamra)
    expect(park.look[1]).toBeGreaterThan(park.eye[1]);
    // the overlook on the ridge's crest, high over the camp below
    const camp = fixture.spots.find(s => s.name === "Desert camp (Mutla Ridge)")!;
    expect(mutla.marker.y - camp.y).toBeGreaterThan(30);
    expect(world.dry(mutla.marker.x, mutla.marker.z)).toBe(true);
  });

  it("finds a viewpoint by going to it, once, and remembers it", () => {
    const s = memory();
    const log = new ViewpointLog(s);
    const t = list[0]!;
    expect(log.visit(list, t.marker.x + 40, t.marker.y, t.marker.z)).toEqual([]);
    expect(log.visit(list, t.marker.x + 5, t.marker.y, t.marker.z).map(v => v.id)).toEqual(["towers"]);
    // (not found again)
    expect(log.visit(list, t.marker.x, t.marker.y, t.marker.z)).toEqual([]);
    expect(new ViewpointLog(s).has("towers")).toBe(true);
    expect(new ViewpointLog(s).has("mutla")).toBe(false);
    // (high above it, in hover mode, doesn't count)
    const m = list[3]!;
    expect(log.visit(list, m.marker.x, m.marker.y + 200, m.marker.z)).toEqual([]);
  });
});

describe("photo mode's looks", () => {
  it("leaves the picture alone when natural, and makes it grey in mono", () => {
    const nat = LOOKS.find(l => l.name === "Natural")!, mono = LOOKS.find(l => l.name === "Mono")!;
    expect(filterPixel(nat, [0.2, 0.5, 0.9])).toEqual([0.2, 0.5, 0.9]);
    const [r, g, b] = filterPixel(mono, [0.2, 0.5, 0.9]);
    expect(Math.abs(r - g)).toBeLessThan(1e-6);
    expect(Math.abs(g - b)).toBeLessThan(1e-6);
    const px = new Uint8ClampedArray([200, 40, 40, 255, 10, 200, 10, 255]);
    applyLook(mono, px, 2, 1);
    expect(px[0]).toBe(px[1]);
    expect(px[3]).toBe(255);
  });
});
