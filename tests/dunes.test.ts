import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DUNE_FIELDS, dunesAt } from "../src/world/real/dunes";
import { FINE } from "../src/world/real/ground";
import { allSites, footCentre, footRadius } from "../src/world/real/sites";
import { decodeOverview } from "../src/world/real/tiles";
import { LandAt } from "./helpers/landAt";

/** The dunes by the camps (world/real/dunes.ts): shaped as sand lies, off every road and site, and near a camp that hires buggies. */
const DIR = "public/assets/real/", index = JSON.parse(readFileSync(DIR + "index.json", "utf8"));
const SITES = allSites(decodeOverview(readFileSync(DIR + "overview.bin")).roads, index.borders), land = new LandAt(SITES);
const deg = (t: number) => (Math.atan(t) * 180) / Math.PI;

describe("the dunes", () => {
  it("climb gently from the north-west and fall away steeply, no steeper than dry sand lies", () => {
    for (const f of DUNE_FIELDS) {
      let top = 0, steepest = 0, up = 0, most = 0, slip = 0, flat = 0, all = 0, wrong = 0; const slopes: number[] = [];
      for (let x = f.x - f.r; x < f.x + f.r; x += 3) for (let z = f.z - f.r; z < f.z + f.r; z += 3) {
        const d = dunesAt(x, z), h = d.h, s = d.share; if (s < 0.02) continue;
        const gx = (dunesAt(x + 0.5, z).h - dunesAt(x - 0.5, z).h), gz = (dunesAt(x, z + 0.5).h - dunesAt(x, z - 0.5).h), g = Math.hypot(gx, gz), along = (gx + gz) * Math.SQRT1_2;
        top = Math.max(top, h); steepest = Math.max(steepest, g); most = Math.max(most, along); all++; slopes.push(g);
        if (along > 0.05) up++; if (deg(g) > 27) { slip++; if (along > 0) wrong++; } if (g < 0.05) flat++;
      }
      console.log(f.x, "top", top.toFixed(1), "steepest", deg(steepest).toFixed(1), "windward", deg(most).toFixed(1), "up", (up / all).toFixed(2), "slip", (slip / all).toFixed(3), "flat", (flat / all).toFixed(2));
      expect(top).toBeGreaterThan(f.high * 0.75); expect(wrong / slip).toBeLessThan(0.02); expect(deg(steepest)).toBeLessThan(35.5); expect(deg(most)).toBeLessThan(17); expect(slip / all).toBeGreaterThan(0.03);
    }
  });
  it("end smoothly, on no road nor site, and are a walk from a camp", () => {
    for (const f of DUNE_FIELDS) {
      for (let a = 0; a < 200; a++) expect(dunesAt(f.x + Math.cos(a) * f.r * 0.999, f.z + Math.sin(a) * f.r * 0.999).share).toBeLessThan(1e-3);
      let camp = Infinity;
      for (const s of SITES) { const [x, z] = footCentre(s), d = Math.hypot(x - f.x, z - f.z) - footRadius(s); expect(d, s.id).toBeGreaterThan(f.r); if (s.build === "camp") camp = Math.min(camp, d); }
      expect(camp).toBeLessThan(f.r + 80);
      for (let x = f.x - f.r; x <= f.x + f.r; x += 20) for (let z = f.z - f.r; z <= f.z + f.r; z += 20) if (Math.hypot(x - f.x, z - f.z) < f.r) { expect(land.onRoad(x, z, 25)).toBe(false); expect(land.coastAt(x, z)).toBeGreaterThan(80); }
    }
  });
  it("are the ground's own height, the same from any tile that asks", () => {
    for (const f of DUNE_FIELDS) {
      let n = 0;
      for (let x = Math.ceil((f.x - f.r) / FINE) * FINE; x < f.x + f.r; x += FINE * 16) for (let z = Math.ceil((f.z - f.r) / FINE) * FINE; z < f.z + f.r; z += FINE * 16) {
        const d = dunesAt(x, z).h; if (d < 2) continue; n++;
        expect(land.heightAt(x, z) - land.terrain.heightAt(x, z)).toBeGreaterThan(d - 1.6);
      }
      expect(n).toBeGreaterThan(20);
    }
  });
});
