import { beforeAll, describe, expect, it } from "vitest";
import { ServiceClock } from "../src/game/services/clock";
import { HiredCars } from "../src/game/services/live/HiredCars";
import { Trip } from "../src/game/services/runs";
import { toWorld } from "../src/world/real/geo";
import { VEHICLES } from "../src/world/traffic/vehicles";
import { useModelCars } from "./helpers/modelCars";
import { REAL, realRoads, Streets } from "./services/streets";

/** Hired vehicles (hire.ts) on the real map's streets: they get to where they're sent, in ordinary traffic, and pull up there. */
const PLACES = { Salmiya: [29.3361, 48.0763], downtown: [29.3736, 47.9729], Jabriya: [29.3195, 48.0325] } as const;
beforeAll(async () => { await useModelCars(); }, 120_000);
const car = () => VEHICLES.find(k => k.category === "sedan")!.name;

describe.skipIf(!REAL)("vehicles for hire", () => {
  for (const [name, [lat, lon]] of Object.entries(PLACES)) it(`${name}: come to where they're sent for, and stand by the kerb`, () => {
    let came = 0, sent = 0, off = 0, worst = 0;
    const say: string[] = [];
    for (let k = 0; k < 6; k++) {
      const st = new Streets(11 + k, 60), t = st.traffic, focus = st.focus, [px, pz] = toWorld(lat, lon);
      st.at(px, pz);
      const kerb = st.kerb(px, pz);
      st.at(kerb.x, kerb.z);
      t.update(1 / 20, focus);
      const a = k / 6 * Math.PI * 2, from = { x: focus.x + Math.sin(a) * 280, z: focus.z + Math.cos(a) * 280 };
      let uid: number | null = null;
      for (let tries = 0; tries < 30 && uid === null; tries++) { uid = t.hire({ kind: car(), variant: 0, ...from, within: 450, aim: { x: focus.x, z: focus.z, stop: true } }); t.update(1 / 20, focus); }
      if (uid === null) { say.push(`${k}: no room`); continue; }
      sent++;
      let secs = 0;
      for (; secs < 240 && t.errand(uid) && t.errand(uid)!.state !== "there"; secs += 1 / 20) t.update(1 / 20, focus);
      const c = t.find(uid);
      if (c && t.errand(uid)!.state === "there") {
        came++;
        const d = Math.hypot(c.x - focus.x, c.z - focus.z), g = t.errand(uid)!.goal!;
        off = Math.max(off, Math.abs(d - g.off)); worst = Math.max(worst, secs);
        expect(c.speed).toBe(0);
        say.push(`${k}: ${secs.toFixed(0)} s, ${d.toFixed(0)} m off (street ${g.off.toFixed(0)})`);
        // (waits as long as it's asked to, and drives off when it's let go)
        for (let i = 0; i < 20 * 20; i++) t.update(1 / 20, focus);
        expect(t.find(uid)!.speed).toBe(0);
        t.dismiss(uid);
        for (let i = 0; i < 20 * 12; i++) t.update(1 / 20, focus);
        const gone = t.find(uid);
        expect(!gone || Math.hypot(gone.x - c.x, gone.z - c.z) > 3, say.join("; ")).toBe(true);
      } else say.push(`${k}: ${c ? `still ${t.errandLeft(uid).toFixed(0)} m to go${t.errand(uid)!.lost ? " (lost)" : ""}` : "gone"}`);
      t.dispose();
    }
    console.log(name, say.join("; "));
    expect(sent, say.join("; ")).toBeGreaterThanOrEqual(5);
    expect(came, say.join("; ")).toBeGreaterThanOrEqual(sent - 1);
    expect(off, say.join("; ")).toBeLessThan(22);
  }, 240_000);

  // (a taxi ride: the streets come and go round the car as it goes)
  const TRIPS = [["Salmiya to Jabriya", [29.3361, 48.0763], [29.3195, 48.0325]], ["the city to Shuwaikh", [29.3736, 47.9729], [29.3365, 47.935]], ["Hawalli to the Gulf Road", [29.3327, 48.0287], [29.3895, 48.003]]] as const;
  for (const [name, a, b] of TRIPS) it(`${name}: takes somebody right across town by the real roads`, async () => {
    const st = new Streets(5, 30), [x0, z0] = toWorld(a[0], a[1]), [x1, z1] = toWorld(b[0], b[1]), clock = new ServiceClock(11 * 60), hired = new HiredCars(st.traffic);
    st.at(x0, z0); st.step(0.05);
    let c = null;
    for (let k = 0; k < 40 && !c; k++) { c = hired.hire({ model: car(), variant: 0 }, { x: x0, z: z0 }, 400, { x: x1 > x0 ? x0 + 200 : x0 - 200, z: z0, stop: true }, true); st.step(0.05); }
    expect(c).not.toBeNull();
    const trip = new Trip(c!, { x: x1, z: z1 }, await realRoads(), clock), told = trip.secs;
    let secs = 0, odo = 0, px = c!.x, pz = c!.z;
    for (let k = 0; secs < 1500 && !trip.there && !trip.failed; k++, secs += 1 / 15) {
      st.step(1 / 15); hired.update();
      odo += Math.hypot(c!.x - px, c!.z - pz); px = c!.x; pz = c!.z;
      if (k % 5 === 0) trip.tick(1 / 3);
      if (k % 15 === 0) st.at(c!.x, c!.z);
    }
    const say = `${name}: ${trip.there ? "there" : trip.failed ? "lost" : "still going"} in ${secs.toFixed(0)} s (told ${told.toFixed(0)}), ${(odo / 1000).toFixed(1)} km of ${(trip.metres / 1000).toFixed(1)}, ${Math.hypot(c!.x - x1, c!.z - z1).toFixed(0)} m from it`;
    console.log(say);
    expect(trip.there, say).toBe(true);
    expect(Math.hypot(c!.x - x1, c!.z - z1), say).toBeLessThan(150);
    st.traffic.dispose();
  }, 300_000);
});
