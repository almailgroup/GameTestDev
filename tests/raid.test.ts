/** Iraq's answer to the HIMARS (src/world/real/military/raid.ts, Retaliation.ts): sirens over the whole base, Patriots there in time, and nobody near where one comes down. */
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { SIRENS } from "../src/world/real/military/base/edge";
import { BASE, BATTERY, toUV, toWorldUV } from "../src/world/real/military/base/layout";
import { Desert, mayAim } from "../src/world/real/military/desert";
import { LAUNCHERS, meeting, sirenLoud, whereAt } from "../src/world/real/military/drill";
import { Battery } from "../src/world/real/military/launchPanel";
import { PatriotDrill } from "../src/world/real/military/PatriotDrill";
import { aimPoint, arcAt, downAt, firedFrom, RAID } from "../src/world/real/military/raid";
import { Retaliation } from "../src/world/real/military/Retaliation";
import { reading } from "../src/world/real/military/RadarWarning";
import { inRegions } from "../src/world/real/realMap";

const index = JSON.parse(readFileSync("public/assets/real/index.json", "utf8")) as { regions: Parameters<typeof inRegions>[0] };
const of = (id: string) => inRegions(index.regions!.filter(r => r.id === id)), iraq = of("basra"), khafji = of("khafji");
const seeded = (s: number) => () => (s = (s * 48271) % 2147483647) / 2147483647;
// (a spot inside Iraq)
const ring = index.regions!.find(r => r.id === "basra")!.ring, r0 = seeded(5), spots: [number, number][] = [];
{ const xs = ring.map(p => p[0]), zs = ring.map(p => p[1]), a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...zs), d = Math.max(...zs); while (spots.length < 60) { const x = a + r0() * (b - a), z = c + r0() * (d - c); if (iraq(x, z)) spots.push([x, z]); } }

describe("where the HIMARS may be sent", () => {
  it("anywhere in Iraq; in Kuwait and Saudi Arabia only empty desert", () => {
    const may = mayAim(Desert.read(readFileSync("public/assets/real/desert.bin")), iraq); for (const [x, z] of spots) expect(may(x, z)).toBe(true);
    expect(may(0, 0)).toBe(false); expect(may(BASE.x, BASE.z)).toBe(false); const k = index.regions!.find(r => r.id === "khafji")!.ring, xs = k.map(p => p[0]), zs = k.map(p => p[1]), r = seeded(9);
    for (let n = 0; n < 400;) { const x = Math.min(...xs) + r() * (Math.max(...xs) - Math.min(...xs)), z = Math.min(...zs) + r() * (Math.max(...zs) - Math.min(...zs)); if (!khafji(x, z)) continue; n++; expect(may(x, z)).toBe(false); }
  });
});
describe("what comes back", () => {
  it("comes down on open ground of the base, clear of every launcher's crew", () => {
    const r = seeded(3); for (let i = 0; i < 800; i++) { const p = aimPoint(r), [u, v] = toUV(p[0], p[2]); expect(Math.abs(u)).toBeLessThan(1360); expect(v).toBeLessThan(-670); expect(v).toBeGreaterThan(-1130); for (const b of BATTERY) expect(Math.hypot(b.u - u, b.v - v)).toBeGreaterThan(250); }
  });
  it("is fired from Iraq, and a launcher can meet it from every way in", () => {
    const r = seeded(7); let met = 0, all = 0; for (const [x, z] of spots) {
      const [fx, fz] = firedFrom(x, z, iraq, r); expect(iraq(fx, fz)).toBe(true); const from = [fx, 5, fz] as const, to = aimPoint(r), at = RAID.met.map(h => downAt(from, to, h)) as [number, number], p = { x: 0, y: 0, z: 0 }, pts = at.map(t => { arcAt(from, to, t, p); return [p.x, p.y, p.z] as const; }) as [readonly [number, number, number], readonly [number, number, number]];
      let any = false; for (const l of LAUNCHERS) { all++; const m = meeting(l.name, pts, [25 + 0, 25 + at[1] - at[0]]); if (!m) continue; met++; any = true; for (const [i, f] of m.launch.shots.entries()) { whereAt(f, f.time, p); expect(Math.hypot(p.x - pts[i]![0], p.y - pts[i]![1], p.z - pts[i]![2])).toBeLessThan(61); } }
      expect(any).toBe(true);
    } console.log("launchers that can meet it", met, "of", all); expect(met / all).toBeGreaterThan(0.75);
  });
  it("the sirens are heard everywhere on the base", () => {
    const S = [...SIRENS.map(([u, v]) => toWorldUV(u, v)), ...LAUNCHERS.map(l => [l.x, l.z] as [number, number])]; let least = 9; for (let u = -BASE.hu; u <= BASE.hu; u += 90) for (let v = -BASE.hv; v <= BASE.hv; v += 90) { const [x, z] = toWorldUV(u, v); least = Math.min(least, S.reduce((a, s) => a + sirenLoud(Math.hypot(s[0] - x, s[1] - z)), 0)); }
    console.log("quietest", least.toFixed(2)); expect(least).toBeGreaterThan(1);
  });
  it("the radar says how many, how long and how far, by the one that's there first", () => {
    expect(reading([])).toBe(null); expect(reading([{ x: BASE.x, z: BASE.z - 64000, left: 65.2 }])).toEqual({ many: "Missile incoming", time: "1:06", far: "64 km from the base" });
    expect(reading([{ x: BASE.x, z: BASE.z - 64000, left: 65.2 }, { x: BASE.x + 9000, z: BASE.z, left: 9 }])).toEqual({ many: "2 missiles incoming", time: "0:09", far: "9 km from the base" });
  });
  it("a whole attack: sirens, Patriots up, most stopped, the end told, and none of it left over", () => {
    const scene = new THREE.Group(), cam = new THREE.PerspectiveCamera(60, 1, 0.1, 40000), you = { x: BASE.x, y: BASE.y, z: BASE.z }; cam.position.set(you.x, you.y + 2, you.z);
    const world = { scene, mobile: false, arms: { launcher: () => null } as never, flying: () => [], wind: () => ({ windX: 1, windZ: 1 }), push: () => {}, shake: () => {}, flash: () => {}, heightAt: () => BASE.y };
    let blasts = 0; const said: string[] = [], bat = new Battery(Array.from({ length: 12 }, () => new PatriotDrill(world, Infinity))), r = seeded(11); let sent = 0;
    const a = new Retaliation({ ...world, blast: () => { blasts++; }, iraq, meet: (p, t) => { const ok = bat.meet(p, t); if (ok) sent++; return ok; }, say: s => said.push(s) }, r); bat.alarm = () => a.alarm;
    a.landed(BASE.x, BASE.z); expect(a.flying).toBe(0);
    let fired = 0, burst = 0; for (let round = 0; round < 3; round++) {
      for (let i = 0; i < 6; i++) a.landed(...spots[round]!); expect(a.flying).toBe(RAID.most); expect(a.alarm).toBe(true);
      a.update(1 / 12, cam, you); expect(a.tracks.length).toBeGreaterThan(0); expect(reading(a.tracks)!.time).toBe("1:20");
      const seen = new Set<unknown>(); for (let t = 0; t < 200; t += 1 / 12) { bat.tick(); for (const d of bat.all) { d.update(1 / 12, cam, you); for (const b of d.heard?.bangs ?? []) if (!seen.has(b)) { seen.add(b); if (b.what === "launch") fired++; else burst++; } } a.update(1 / 12, cam, you); }
      expect(a.flying).toBe(0); expect(a.alarm).toBe(false); expect(a.heard).toBe(null);
    }
    console.log(JSON.stringify(a.stats), "patriots", sent, fired, burst, "blasts", blasts, said.slice(0, 4)); expect(a.stats.sent).toBe(15); expect(a.stats.stopped + a.stats.through).toBe(15); expect(blasts).toBe(a.stats.through); expect(a.stats.stopped).toBeGreaterThan(8); expect(sent).toBeGreaterThan(12); expect(burst).toBe(fired); expect(said.length).toBe(6);
  }, 60000);
});
