import * as THREE from "three";
import { MeshoptSimplifier } from "three/examples/jsm/libs/meshopt_simplifier.module.js";
import { beforeAll, describe, expect, it } from "vitest";
import { lighten, LIGHTER, lighterOf, makeLighter } from "../src/world/traffic/lighter";
import { nearSource, setNearSource } from "../src/world/traffic/modelCars";
import { buildRig } from "../src/world/traffic/vehicleRig";
import { vehicleKind } from "../src/world/traffic/vehicles";
import { readNear, useModelCars } from "./helpers/modelCars";

/** The near models drawn with fewer triangles from further off (world/traffic/lighter.ts). */
beforeAll(async () => {
  await useModelCars();
  for (const id of ["lc300", "rav4"]) setNearSource(id, await readNear(id));
  await MeshoptSimplifier.ready;
}, 120000);

const meshes = (o: THREE.Object3D) => { const out: THREE.Mesh[] = []; o.traverse(x => { const m = x as THREE.Mesh; if (m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh) out.push(m); }); return out; };
const count = (l: THREE.Mesh[]) => l.reduce((a, m) => a + m.geometry.index!.count / 3, 0);

/** how far each corner of `from` is from the nearest triangle of `to`, the worst of a sample, in the shape's own numbers; and how much `to`'s shading there leans from its own, degrees, all but the worst tenth */
function against(from: THREE.BufferGeometry, to: THREE.BufferGeometry, every: number): { far: number; bend: number } {
  const P = from.getAttribute("position"), N = from.getAttribute("normal"), I = from.index!, J = to.index!, tris: THREE.Triangle[] = [], grid = new Map<string, number[]>();
  const box = new THREE.Box3().setFromBufferAttribute(P as THREE.BufferAttribute), cell = box.getSize(new THREE.Vector3()).length() / 60;
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`, at = (v: number) => Math.floor(v / cell);
  const v = () => new THREE.Vector3();
  for (let t = 0; t < J.count; t += 3) {
    const T = new THREE.Triangle(v().fromBufferAttribute(P, J.getX(t)), v().fromBufferAttribute(P, J.getX(t + 1)), v().fromBufferAttribute(P, J.getX(t + 2)));
    const b = new THREE.Box3().setFromPoints([T.a, T.b, T.c]);
    for (let x = at(b.min.x); x <= at(b.max.x); x++) for (let y = at(b.min.y); y <= at(b.max.y); y++) for (let z = at(b.min.z); z <= at(b.max.z); z++) (grid.get(key(x, y, z)) ?? grid.set(key(x, y, z), []).get(key(x, y, z))!).push(tris.length);
    tris.push(T);
  }
  let worst = 0;
  const p = v(), q = v(), n = v(), part = v(), bends: number[] = [];
  for (let k = 0; k < I.count; k += every) {
    p.fromBufferAttribute(P, I.getX(k));
    n.fromBufferAttribute(N, I.getX(k));
    let best = cell, bend = 180;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (const t of grid.get(key(at(p.x) + dx, at(p.y) + dy, at(p.z) + dz)) ?? []) {
      const d = tris[t]!.closestPointToPoint(p, q).distanceTo(p);
      // (where several meet, the one that goes on as this does)
      if (d > best + cell * 1e-3 || !tris[t]!.getBarycoord(q, part)) continue;
      const lean = v().addScaledVector(q.fromBufferAttribute(N, J.getX(t * 3)), part.x).addScaledVector(q.fromBufferAttribute(N, J.getX(t * 3 + 1)), part.y).addScaledVector(q.fromBufferAttribute(N, J.getX(t * 3 + 2)), part.z).angleTo(n);
      bend = d < best - cell * 1e-3 ? lean : Math.min(bend, lean);
      best = Math.min(best, d);
    }
    worst = Math.max(worst, best);
    bends.push(THREE.MathUtils.radToDeg(bend));
  }
  return { far: worst, bend: bends.sort((a, b) => a - b)[Math.floor(bends.length * 0.9)]! };
}

describe("the near models, lighter further off", () => {
  it("each has fewer triangles than the one before, over the same corners, the surface where it was to within what's under a pixel", async () => {
    const src = nearSource("lc300")!, parts = [src.body, src.door!, src.steer!, src.wheel];
    await makeLighter(parts, async s => lighten(s, MeshoptSimplifier));
    const all = parts.flatMap(meshes), full = count(all), of = LIGHTER.map((_, k) => all.reduce((a, m) => a + lighterOf(m.geometry)![k]!.index!.count / 3, 0));
    expect(of[0]).toBeLessThan(full * 0.55);
    expect(of[1]).toBeLessThan(full * 0.4);
    expect(of[2]).toBeLessThan(full * 0.3);
    expect(of[2]).toBeGreaterThan(5000);
    for (const m of all) for (const g of lighterOf(m.geometry)!) for (const [name, a] of Object.entries(m.geometry.attributes)) expect(g.getAttribute(name)).toBe(a);
    // (the paintwork, what's most seen: no corner of the real one far from the lighter one's skin, and the sky in it where it was)
    const paint = meshes(src.body).find(m => (m.material as THREE.Material).name === "paint")!, scale = paint.getWorldScale(new THREE.Vector3()).x;
    LIGHTER.forEach(({ off }, k) => {
      const { far, bend } = against(paint.geometry, lighterOf(paint.geometry)![k]!, 97);
      expect(far * scale, `${k}`).toBeLessThan(off * 4);
      expect(bend, `${k}`).toBeLessThan([3, 6, 12][k]!);
    });
  }, 240000);

  it("a rig shows all of itself from up close, less further off, and all again as you come back", () => {
    const rig = buildRig(vehicleKind("lc300"), 0), its = meshes(rig.root), full = count(its), eye = new THREE.Vector3(), seen: number[] = [];
    expect(its.length).toBeGreaterThan(8);
    for (const d of [3, 6, 9, 14, 20, 40, 60, 24, 9, 3]) { eye.set(0, 1, d); rig.detail(eye); seen.push(count(its)); }
    expect(seen[0]).toBe(full);
    for (let i = 1; i < 7; i++) expect(seen[i]).toBeLessThanOrEqual(seen[i - 1]!);
    expect(seen[3]).toBeLessThan(full * 0.4);
    expect(seen[6]).toBeLessThan(full * 0.3);
    expect(seen[9]).toBe(full);
    // (at the edge between two: one or the other, not back and forth)
    const edge = LIGHTER[1].from + rig.root.position.x + vehicleKind("lc300").length / 2, there: number[] = [];
    for (let i = 0; i < 20; i++) { eye.set(0, 0, edge + (i % 2 ? 0.3 : -0.3)); rig.detail(eye); there.push(count(its)); }
    expect(new Set(there.slice(1)).size).toBe(1);
    rig.dispose();
  });

  it("shows all of itself while there's nothing lighter", () => {
    const rig = buildRig(vehicleKind("rav4"), 0), its = meshes(rig.root), full = count(its);
    rig.detail(new THREE.Vector3(0, 1, 40));
    expect(count(its)).toBe(full);
    rig.dispose();
  });
});
