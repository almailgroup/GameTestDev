import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { seen, type View } from "../src/playground/crowd/walks";
import type { Task } from "../src/playground/crowd/CityLife";
import type { Walker } from "../src/playground/crowd/Crowd";
import { seeded, street, type Street } from "./helpers/puppets";
import { realPlace, realTiles, type RealPlace } from "./helpers/realplace";

/**
 * The people out in real-size Kuwait, watched for minutes at a time at several places (points moving,
 * no bodies: helpers/puppets.ts): they get where they're going, through nothing solid and not along
 * the road; they cross with the lights; nobody's stuck, and nobody comes or goes in plain view.
 */
const DT = 1 / 20;

// (chance the same every run)
beforeEach(() => { vi.spyOn(Math, "random").mockImplementation(seeded(77)); });
afterEach(() => { vi.restoreAllMocks(); });

const task = (w: Walker) => w.task as Task | undefined;

const F = new THREE.Vector3();
const view = (s: Street): View => { s.camera.getWorldDirection(F); const l = Math.hypot(F.x, F.z); return { x: s.camera.position.x, z: s.camera.position.z, fx: F.x / l, fz: F.z / l, cos: Math.cos(0.75) }; };

/** what's seen of everyone over `secs` */
function watch(s: Street, place: RealPlace, secs: number, hour: number, each?: (t: number) => void) {
  const people = s.crowd.people, L = s.life, was = people.map(() => ({ away: true, x: 0, z: 0, still: 0, kerb: false, on: false }));
  const r = { out: 0, frames: 0, solid: 0, stray: 0, parked: 0, samples: 0, stuck: 0, moved: new Map<Walker, number>(), jumps: [] as string[], onto: 0, touch: 0 };
  // (the parked cars by 20 m cell)
  const cells = new Map<string, RealPlace["parked"]>(), cell = (x: number, z: number) => `${Math.floor(x / 20)},${Math.floor(z / 20)}`;
  for (const c of place.parked) for (const [dx, dz] of [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]] as const) { const k = cell(c.x + dx, c.z + dz), l = cells.get(k); if (l) { if (!l.includes(c)) l.push(c); } else cells.set(k, [c]); }
  for (let t = 0; t < secs; t += DT) {
    s.step(DT, hour);
    each?.(t);
    // (the first few seconds they turn up anywhere: you've only just come)
    if (t < 4) { people.forEach((w, i) => { const p = w.c.root.position; Object.assign(was[i]!, { away: !!w.away, x: p.x, z: p.z }); }); continue; }
    r.frames++;
    people.forEach((w, i) => {
      const p = w.c.root.position, o = was[i]!, k = task(w);
      // (nobody's there one moment and not the next, but in a doorway, a good way off, or behind something or you)
      const plain = (x: number, z: number) => Math.hypot(x - s.me.x, z - s.me.z) < 80 && seen(view(s), x, z) && !L.hidden(x, z);
      if (o.away !== !!w.away) { if (plain(w.away ? o.x : p.x, w.away ? o.z : p.z)) r.jumps.push(`${t.toFixed(1)} ${w.away ? "gone" : "came"} ${k?.kind ?? "-"} ${(w.away ? o.x : p.x).toFixed(1)} ${(w.away ? o.z : p.z).toFixed(1)}`); }
      else if (!w.away) {
        const d = Math.hypot(p.x - o.x, p.z - o.z);
        // (nobody goes faster than a run)
        if (d > 1.8 && (plain(p.x, p.z) || plain(o.x, o.z))) r.jumps.push(`${t.toFixed(1)} leapt ${d.toFixed(1)}`);
        r.moved.set(w, (r.moved.get(w) ?? 0) + d);
      }
      const trip = !w.away && w.mode === "walk" && !w.hold && w.v < 0.1;
      o.still = trip ? o.still + DT : 0;
      if (o.still > 6 && o.still <= 6 + DT) r.stuck++;
      o.away = !!w.away; o.x = p.x; o.z = p.z;
      if (w.away) return;
      r.out++;
      if (w.ghost) return;
      r.samples++;
      if (place.foot.gap(p.x, p.z) < 0.05) r.solid++;
      for (const c of cells.get(cell(p.x, p.z)) ?? []) {
        const dx = p.x - c.x, dz = p.z - c.z, cs = Math.cos(c.yaw), sn = Math.sin(c.yaw);
        if (Math.abs(dx * cs - dz * sn) < 0.9 && Math.abs(dx * sn + dz * cs) < 2.35) { r.parked++; break; }
      }
      // on the road without crossing it: further out than along the gutter, past a parked car
      if (L.net.onRoad(p.x, p.z, -1.1)) {
        const y = w.way, on = !!y && ((y.k < y.n && !!y.road[y.k]) || (y.k > 0 && !!y.road[y.k - 1]));
        const lead = w.party ? people.find(q => q !== w && q.party === w.party && !q.away && (q.onRoad || q.hold)) : undefined;
        if (!on && !lead && !w.fleeing) r.stray++;
        if (!o.on) r.onto++;
        o.on = true;
      } else o.on = false;
    });
  }
  return r;
}

const PLACES: [string, number, number][] = [
  ["Kuwait City (Mubarakiya)", 29.3731, 47.9779], ["Salmiya", 29.33535, 48.07536], ["Jahra", 29.3463, 47.6748], ["Fahaheel", 29.0829, 48.1298], ["Rumaithiya, a suburb of villas", 29.3125, 48.075],
];

describe.runIf(realTiles)("people about in real-size Kuwait", () => {
  // (four crowds together: in one of some 130 trips, a single walker who's hemmed in and tries again and again is over the limit alone)
  for (const [name, lat, lon] of PLACES) {
    it(`${name}: hardly anybody gives up on the way`, () => {
      const place = realPlace(lat, lon), said: string[] = [];
      let trips = 0, gaveUp = 0;
      for (const seed of [11, 12, 13, 14]) {
        const me = new THREE.Vector3(place.x, place.floor(place.x, place.z), place.z), s = street(40, { foot: place.foot, floor: place.floor, paved: place.paved, sense: place.sense }, seed, me);
        place.fill(s.life);
        watch(s, place, 240, 18.6);
        trips += s.life.tally.trips; gaveUp += s.life.tally.gaveUp; said.push(`${s.life.tally.gaveUp}/${s.life.tally.trips}`);
      }
      console.info(name, said.join(" "));
      expect(gaveUp, said.join(" ")).toBeLessThan(trips * 0.05);
    }, 240_000);
  }

  for (const [name, lat, lon] of PLACES) {
    it(`${name}: four minutes of an evening`, () => {
      const place = realPlace(lat, lon), me = new THREE.Vector3(place.x, place.floor(place.x, place.z), place.z);
      const s = street(40, { foot: place.foot, floor: place.floor, paved: place.paved, sense: place.sense }, 11, me);
      place.fill(s.life);
      const r = watch(s, place, 240, 18.6), y = s.life.tally, what = JSON.stringify({ ...r, moved: 0, jumps: r.jumps.slice(0, 5), tally: y, want: s.life.want });
      console.info(name, what);
      // there are people about, as many as the hour and the place want
      expect(r.out / r.frames, what).toBeGreaterThan(Math.min(s.life.want, 40) * 0.8);
      expect(s.life.want).toBeGreaterThan(14);
      // through nothing solid, no parked car, and not along the road
      expect(r.solid / r.samples, what).toBeLessThan(0.0005);
      expect(r.parked, what).toBe(0);
      expect(r.stray / r.samples, what).toBeLessThan(0.002);
      // on their way somewhere, and getting there
      expect(y.trips, what).toBeGreaterThan(40);
      expect(y.arrived, what).toBeGreaterThan(15);
      // (in Jahra one of them comes up against the same parked car twice, setting out)
      expect(r.stuck, what).toBeLessThanOrEqual(2);
      expect(y.ins + y.outs, what).toBeGreaterThan(10);
      // no leaps, and nobody there one moment and not the next (but at a door, or left far behind)
      expect(r.jumps, what).toEqual([]);
    }, 120_000);
  }
});
