import "./helpers/headless";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { BOATS } from "../src/engine/boat/boats";
import { StaticProbe } from "../src/engine/vehicle/probe";
import { Floats } from "../src/world/real/sea/floats";
import { Kit } from "../src/world/kit/Kit";
import { hull, making, shapeOf } from "../src/world/real/sea/models";
import { BERTHS, type Berth } from "../src/world/real/sea/moorings";
import { realGround } from "./helpers/realGround";

const at = (b: Berth, l: number, f: number): [number, number] => { const s = Math.sin(b.yaw), c = Math.cos(b.yaw); return [b.x + c * l + s * f, b.z - s * l + c * f]; };

describe("the boats' berths", () => {
  it("are far enough apart, each with a name of its own", () => {
    expect(new Set(BERTHS.map(b => b.id)).size).toBe(BERTHS.length);
    for (const a of BERTHS) for (const b of BERTHS) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z), `${a.id} ${b.id}`).toBeGreaterThan((BOATS[a.kind].length + BOATS[b.kind].length) / 2 + 1);
  });
  // (each place loaded once, as the game has it: the bed, the breakwaters, the piers and the landmarks)
  for (const place of [...new Set(BERTHS.map(b => b.place))]) it(`${place}: float there, clear of everything, and can be got onto`, async () => {
    const here = BERTHS.filter(b => b.place === place), x = here.reduce((s, b) => s + b.x, 0) / here.length, z = here.reduce((s, b) => s + b.z, 0) / here.length, { rw, physics } = await realGround(x, z, false, true), p = new StaticProbe(physics); new Floats(new THREE.Scene(), physics, new THREE.MeshBasicMaterial(), 400).update(x, z);
    for (const b of here) {
      const s = BOATS[b.kind], h = shapeOf(b.kind).board, least = Math.max(...[-0.4, 0, 0.4].flatMap(l => [-0.42, 0, 0.45].map(f => rw.heightAt(...at(b, l * s.beam, f * s.length))))); expect(least, `${b.id}: the bed under it`).toBeLessThan(-s.draft - 0.1);
      expect(p.boxHits({ x: b.x, y: 0.75, z: b.z }, s.beam, 1.2, s.length, b.yaw), `${b.id}: something's in it`).toBe(false);
      if (b.wade) { let shore = 99; for (let r = 2; r < 40; r++) for (let a = 0; a < 16; a++) if (rw.heightAt(b.x + Math.sin(a * 0.3927) * r, b.z + Math.cos(a * 0.3927) * r) > 0) shore = Math.min(shore, r); expect(shore, `${b.id}: from the beach`).toBeLessThan(22); continue; }
      const feet = [1, -1].flatMap(side => [0.36, 0.55, 0.8].map(g => { const [fx, fz] = at(b, side * (h.half + g), h.z), y = p.groundY(fx, 2.6, fz, 3.4); return y !== null && y > -0.35 && y < h.rail + 1 && !p.boxHits({ x: fx, y: y + 1.05, z: fz }, 0.4, 1.4, 0.4, b.yaw) ? y : null; })).filter(y => y !== null);
      expect(feet.length, `${b.id}: nowhere to step from`).toBeGreaterThan(0);
    }
    physics.dispose();
  }, 90000);
});

it("a hull made a piece at a time between frames is the whole of it", () => {
  for (const kind of ["speedboat", "skiff", "jetski", "dhow"] as const) { const whole = Kit.geometry(k => { hull(k, kind, 0, 0.6); }), run = making(kind, 0, 0.6); let r = run.next(), n = 0; while (!r.done) { n++; r = run.next(); } expect(n).toBeGreaterThan(8); expect(r.value.getAttribute("position").count, kind).toBe(whole.getAttribute("position").count); }
});
