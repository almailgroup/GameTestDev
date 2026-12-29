import "./helpers/headless";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { BOATS } from "../src/engine/boat/boats";
import { StaticProbe } from "../src/engine/vehicle/probe";
import { Floats } from "../src/world/real/sea/floats";
import { Kit } from "../src/world/kit/Kit";
import { hull, making, shapeOf } from "../src/world/real/sea/models";
import { make } from "../src/world/real/sea/shapesWorker";
import { BERTHS, type Berth } from "../src/world/real/sea/moorings";
import { realGround } from "./helpers/realGround";

const at = (b: Berth, l: number, f: number): [number, number] => { const s = Math.sin(b.yaw), c = Math.cos(b.yaw); return [b.x + c * l + s * f, b.z - s * l + c * f]; };

/** The highest thing drawn over (x, z) between the sea and 5 m up, or null: the marinas' own yachts are drawn, but not solid. */
function drawn(scene: THREE.Scene, cx: number, cz: number, r: number): (x: number, z: number) => string | null {
  scene.updateMatrixWorld(true); const near: THREE.Mesh[] = [], ray = new THREE.Raycaster(), box = new THREE.Box3(), here = new THREE.Box3(new THREE.Vector3(cx - r, 0.25, cz - r), new THREE.Vector3(cx + r, 5, cz + r));
  scene.traverseVisible(o => { const m = o as THREE.Mesh; if (!m.isMesh || !m.geometry.getAttribute("position") || /^(ground|streets|flora|tree)/.test(m.name)) return; box.setFromObject(m); if (box.intersectsBox(here)) near.push(m); }); ray.far = 4.75;
  return (x, z) => { ray.set(new THREE.Vector3(x, 5, z), new THREE.Vector3(0, -1, 0)); const hit = ray.intersectObjects(near, false)[0]; return hit ? `${hit.object.name || hit.object.type} at ${hit.point.y.toFixed(1)}` : null; };
}
/** From a place in it: how deep the shallowest place is on the deepest way out to 420 m off (x, z) (a pier's deck: no way at all). */
function waysOut(depth: (x: number, z: number) => number, x: number, z: number): (bx: number, bz: number) => number {
  const R = 420, C = 3, N = 2 * R / C + 1, d = new Float32Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) d[j * N + i] = depth(x - R + i * C, z - R + j * C);
  return (bx, bz) => {
  const best = new Float32Array(N * N).fill(-99), open: number[][] = Array.from({ length: 200 }, () => []), slot = (v: number) => Math.max(0, Math.min(199, Math.floor(v * 40)));
  const k0 = Math.round((bz - z + R) / C) * N + Math.round((bx - x + R) / C); best[k0] = 9; open[199]!.push(k0); /* (where it lies was tried by itself) */ let out = -99;
  for (let b = 199; b >= 0; b--) while (open[b]!.length) { const k = open[b]!.pop()!, i = k % N, j = (k - i) / N; if (i === 0 || j === 0 || i === N - 1 || j === N - 1) { if (d[k]! > 1.4) out = Math.max(out, best[k]!); continue; } for (const n of [k + 1, k - 1, k + N, k - N]) { const v = Math.min(best[k]!, d[n]!); if (v > best[n]!) { best[n] = v; open[Math.min(b, slot(v))]!.push(n); } } }
  return out;
  };
}

describe("the boats' berths", () => {
  it("are far enough apart, each with a name of its own", () => {
    expect(new Set(BERTHS.map(b => b.id)).size).toBe(BERTHS.length);
    for (const a of BERTHS) for (const b of BERTHS) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z), `${a.id} ${b.id}`).toBeGreaterThan((BOATS[a.kind].length + BOATS[b.kind].length) / 2 + 1);
  });
  // (each place loaded once, as the game has it: the bed, the breakwaters, the piers and the landmarks)
  for (const place of [...new Set(BERTHS.map(b => b.place))]) it(`${place}: float there, clear of everything, and can be got onto`, async () => {
    const here = BERTHS.filter(b => b.place === place), x = here.reduce((s, b) => s + b.x, 0) / here.length, z = here.reduce((s, b) => s + b.z, 0) / here.length, { rw, physics, scene } = await realGround(x, z, false, true), p = new StaticProbe(physics); new Floats(new THREE.Scene(), physics, new THREE.MeshBasicMaterial(), 400).update(x, z);
    const over = drawn(scene, x, z, 160), out = waysOut((a, c) => (p.groundY(a, 2.6, c, 2.2) !== null ? 0 : -rw.heightAt(a, c)), x, z);
    for (const b of here) {
      const s = BOATS[b.kind], h = shapeOf(b.kind).board, least = Math.max(...[-0.4, 0, 0.4].flatMap(l => [-0.42, 0, 0.45].map(f => rw.heightAt(...at(b, l * s.beam, f * s.length))))); expect(least, `${b.id}: the bed under it`).toBeLessThan(-s.draft - 0.1);
      expect(p.boxHits({ x: b.x, y: 0.75, z: b.z }, s.beam, 1.2, s.length, b.yaw), `${b.id}: something's in it`).toBe(false);
      for (const l of [-0.45, 0, 0.45]) for (let f = -0.48; f <= 0.48; f += 0.08) { const [px, pz] = at(b, l * s.beam * (f > 0.25 ? 0.5 : 1), f * s.length); expect(over(px, pz), `${b.id}: drawn in it`).toBeNull(); }
      // room to come away: one way or the other, 12 m of open water as wide as it is
      const free = (way: number) => { for (let g = 0.4; g < 12; g += 0.8) for (const l of [-0.5, 0, 0.5]) { const [px, pz] = at(b, l * s.beam, way * (s.length / 2 + g)); if (over(px, pz) || rw.heightAt(px, pz) > -s.draft) return false; } return true; }; expect(free(1) || free(-1), `${b.id}: shut in`).toBe(true);
      expect(out(b.x, b.z), `${b.id}: the water on its way out to sea`).toBeGreaterThan(s.draft + 0.05);
      if (b.wade) { let shore = 99; for (let r = 2; r < 40; r++) for (let a = 0; a < 16; a++) if (rw.heightAt(b.x + Math.sin(a * 0.3927) * r, b.z + Math.cos(a * 0.3927) * r) > 0) shore = Math.min(shore, r); expect(shore, `${b.id}: from the beach`).toBeLessThan(22); continue; }
      const feet = [1, -1].flatMap(side => [0.36, 0.55, 0.8].map(g => { const [fx, fz] = at(b, side * (h.half + g), h.z), y = p.groundY(fx, 2.6, fz, 3.4); return y !== null && y > -0.35 && y < h.rail + 1 && !p.boxHits({ x: fx, y: y + 1.05, z: fz }, 0.4, 1.4, 0.4, b.yaw) ? y : null; })).filter(y => y !== null);
      expect(feet.length, `${b.id}: nowhere to step from`).toBeGreaterThan(0);
    }
    physics.dispose();
  }, 90000);
});

it("a hull made a piece at a time between frames is the whole of it", () => {
  for (const kind of ["speedboat", "skiff", "jetski", "dhow"] as const) { const whole = Kit.geometry(k => { hull(k, kind, 0, 0.6); }), run = making(kind, 0, 0.6); let r = run.next(), n = 0; while (!r.done) { n++; r = run.next(); } expect(n).toBeGreaterThan(8); expect(r.value.getAttribute("position").count, kind).toBe(whole.getAttribute("position").count); }
  // (and off the page's thread: the same thing, as plain arrays)
  const whole = Kit.geometry(k => { hull(k, "skiff", 1, 0.4); }), m = make({ key: "a", part: null, kind: "skiff", look: 1, fine: 0.4 }); expect(m.index!.length).toBe(whole.index!.count); expect(m.streams!.map(s => s.name).sort()).toEqual(Object.keys(whole.attributes).sort()); expect(m.round![3]).toBeGreaterThan(2);
});
