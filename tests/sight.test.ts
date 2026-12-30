import * as THREE from "three";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PART } from "../src/engine/core/cells";
import { across, coverOf, fitSight, SHADED, Sight, SIGHT } from "../src/engine/core/sight";
import { decodeBuildings, drawArrays } from "../src/world/real/blocks";
import { packRoads, unpackRoads } from "../src/world/real/blocksBuilder";
import { TILE, tileOf, toWorld } from "../src/world/real/geo";
import { decodeTile } from "../src/world/real/tiles";
import { realTiles } from "./helpers/realplace";
import { seeded } from "./helpers/puppets";

/** Only what the player can see is drawn (engine/core/sight.ts): what's wholly behind buildings isn't. */

/** a house 20 m wide, as the builder writes it down */
const house = (x: number, z: number, top: number, whose = 1, half = 10) => [whose, 4, top, x - half, z - half, x + half, z - half, x + half, z + half, x - half, z + half];
const looking = (x: number, y: number, z: number, tx: number, ty: number, tz: number) => {
  const c = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 3000);
  c.position.set(x, y, z); c.lookAt(tx, ty, tz); c.updateMatrixWorld();
  return c;
};

describe("what's behind the buildings", () => {
  const cam = looking(0, 2, 0, 100, 2, 0), rows = new Float32Array([...house(40, 0, 9, 1), ...house(200, 300, 9, 2)]);

  it("is hidden from the player's camera, and from no other", () => {
    const s = new Sight();
    s.look(cam, [coverOf(rows)]);
    expect(s.of(cam)!.hides(120, 0, 2, 4)).toBe(true);
    expect(s.of(cam)!.hides(120, 60, 2, 4)).toBe(false);
    expect(s.of(looking(0, 2, 0, 100, 2, 0))).toBe(null);
    s.enabled = false;
    expect(s.of(cam)).toBe(null);
    s.look(cam, [coverOf(rows)]);
    s.enabled = true;
    expect(s.of(cam)).toBe(null);
  });

  it("isn't known any more once the camera's been moved", () => {
    const s = new Sight(), c = looking(0, 2, 0, 100, 2, 0);
    s.look(c, [coverOf(rows)]);
    expect(s.of(c)).not.toBe(null);
    c.position.z = 1; c.updateMatrixWorld();
    expect(s.of(c)).toBe(null);
  });

  it("isn't, once the building's opened, and nothing is from high up", () => {
    const s = new Sight();
    s.look(cam, [coverOf(rows, new Set([1]))]);
    expect(s.of(cam)).toBe(null);
    s.look(cam, [coverOf(rows)], 200);
    expect(s.of(cam)).toBe(null);
  });

  it("is still drawn near you when its shadow may show, and left out further off", () => {
    const s = new Sight(), ball = (x: number) => new THREE.Sphere(new THREE.Vector3(x, 1, 0), 1.5);
    s.look(cam, [coverOf(rows)]);
    expect(s.of(cam)!.hides(60, 0, 1.5, 2.5)).toBe(true);
    expect(s.far(ball(60))).toBe(false);
    expect(s.far(ball(SHADED + 10))).toBe(true);
  });

  it("is left out of three.js's picture, but not of the shadows or another camera's picture", () => {
    const scene = new THREE.Scene(), before = SIGHT.enabled;
    let told = 0;
    scene.onBeforeRender = () => { told++; };
    fitSight(scene);
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 6, 4)), seen = new THREE.Mesh(mesh.geometry), view = new THREE.Frustum(), sun = new THREE.Frustum(), no = null as never;
    mesh.position.set(120, 1, 0); mesh.updateMatrixWorld();
    seen.position.set(20, 1, 0); seen.updateMatrixWorld();
    for (const f of [view, sun]) f.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const asks = (m: THREE.Mesh, f: THREE.Frustum) => (m as unknown as { intersectsFrustum(f: THREE.Frustum): boolean }).intersectsFrustum(f);
    SIGHT.look(cam, [coverOf(rows)]);
    scene.onBeforeRender(no, scene, cam, no, no, no);
    expect(told).toBe(1);
    expect([asks(seen, view), asks(mesh, view), asks(mesh, sun)]).toEqual([true, false, true]);
    scene.onAfterRender(no, scene, cam, no, no, no);
    expect(asks(mesh, view)).toBe(true);
    scene.onBeforeRender(no, scene, looking(0, 2, 0, 100, 2, 0), no, no, no);
    expect(asks(mesh, view)).toBe(true);
    scene.onAfterRender(no, scene, cam, no, no, no);
    SIGHT.forget();
    SIGHT.enabled = before;
  });

  it("goes by a wide flat thing's own box, not the ball round it, and by the ball where the box isn't all of it", () => {
    const scene = new THREE.Scene(), view = new THREE.Frustum(), no = null as never;
    fitSight(scene);
    const plate = (y: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(60, 1, 60).translate(0, y, 0)); m.position.set(250, 0, 0); m.updateMatrixWorld(); return m; };
    view.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const asks = (m: THREE.Mesh) => (m as unknown as { intersectsFrustum(f: THREE.Frustum): boolean }).intersectsFrustum(view);
    const wide = plate(0), many = new THREE.InstancedMesh(wide.geometry.clone(), wide.material, 1), spread = plate(0);
    many.setMatrixAt(0, wide.matrixWorld);
    spread.geometry.computeBoundingBox();
    spread.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 90);
    SIGHT.look(cam, [coverOf(new Float32Array(house(60, 0, 7, 1, 25)))]);
    scene.onBeforeRender(no, scene, cam, no, no, no);
    expect([asks(wide), asks(plate(60)), asks(many), asks(spread)]).toEqual([false, true, true, true]);
    scene.onAfterRender(no, scene, cam, no, no, no);
    SIGHT.forget();
  });

  it("knows how wide a camera sees: all that's in its picture is within", () => {
    const rnd = seeded(4), F = new THREE.Frustum(), p = new THREE.Vector3();
    for (let k = 0; k < 300; k++) {
      const c = looking(0, 5, 0, rnd() - 0.5, 5 + (rnd() - 0.5) * 1.2, rnd() - 0.5), [mid, half] = across(c);
      F.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
      for (let q = 0; q < 60; q++) {
        p.set((rnd() - 0.5) * 300, 5 + (rnd() - 0.5) * 300, (rnd() - 0.5) * 300);
        if (!F.containsPoint(p)) continue;
        let a = Math.abs(Math.atan2(p.z, p.x) - mid);
        if (a > Math.PI) a = 2 * Math.PI - a;
        expect(a).toBeLessThanOrEqual(half + 1e-9);
      }
    }
  });
});

/** does a straight line from a to b meet any of a tile's triangles? (the tile's own coordinates) */
function meets(m: { pos: Float32Array; idx: ArrayLike<number>; parts?: Float32Array }, a: THREE.Vector3, b: THREE.Vector3): boolean {
  const P = m.parts!, box = new THREE.Box3(), d = b.clone().sub(a), L = d.length(), ray = new THREE.Ray(a, d.normalize()), hit = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  for (let p = 0; p < P.length; p += PART) {
    box.min.set(P[p + 2]!, P[p + 3]!, P[p + 4]!); box.max.set(P[p + 5]!, P[p + 6]!, P[p + 7]!);
    if (!box.containsPoint(a) && (!ray.intersectBox(box, hit) || hit.distanceTo(a) > L)) continue;
    for (let o = P[p]!; o < P[p]! + P[p + 1]!; o += 3) {
      A.fromArray(m.pos, m.idx[o]! * 3); B.fromArray(m.pos, m.idx[o + 1]! * 3); C.fromArray(m.pos, m.idx[o + 2]! * 3);
      if (ray.intersectTriangle(A, B, C, true, hit) && hit.distanceTo(a) < L) return true;
    }
  }
  return false;
}

describe.runIf(realTiles)("in Kuwait's own streets", () => {
  for (const [name, la, lo, lod] of [["Jabriya", 29.319, 48.029, 0], ["Sharq", 29.379, 47.9905, 0], ["Salmiya, drawn plainer", 29.3361, 48.0763, 1]] as const) {
    it(`${name}: a drawn wall or roof stands in the way of everything that's called hidden`, () => {
      const [X, Z] = toWorld(la, lo), [i, j] = tileOf(X, Z), dir = "public/assets/real/", tile = decodeTile(readFileSync(`${dir}tiles/${i}_${j}.bin`)), rnd = seeded(9);
      const b = drawArrays(tile, decodeBuildings(readFileSync(`${dir}buildings/${i}_${j}.bin`)), { ground: () => 0, mobile: false } as never, lod, unpackRoads(packRoads(tile)));
      const cover = coverOf(b.covers), ox = i * TILE, oz = j * TILE, roads = tile.roads.filter(r => r.cls !== "service").flatMap(r => r.pts).filter(p => tileOf(p[0]!, p[1]!).join() === `${i},${j}`);
      expect(cover.n).toBeGreaterThan(50);
      let hidden = 0, asked = 0;
      for (let k = 0; k < 40; k++) {
        const e = roads[Math.floor(rnd() * roads.length)]!, y = [1.7, 2.6, 7, 15, 45][k % 5]!, turn = rnd() * 6.3, s = new Sight(), c = looking(e[0]!, y, e[1]!, e[0]! + Math.cos(turn), y - 0.1, e[1]! + Math.sin(turn));
        s.look(c, [cover]);
        const from = new THREE.Vector3(e[0]! - ox, y, e[1]! - oz);
        for (let q = 0; q < 160; q++) {
          const a = turn + (rnd() - 0.5), d = 15 + rnd() * 400, x = e[0]! + Math.cos(a) * d, z = e[1]! + Math.sin(a) * d, r = 0.3 + rnd() * 3, top = rnd() * 9 + 0.5;
          asked++;
          if (!s.of(c)?.hides(x, z, r, top)) continue;
          hidden++;
          for (let n = 0; n < 2; n++) {
            const u = rnd() * 6.3, to = new THREE.Vector3(x - ox + Math.cos(u) * r * 0.98, rnd() * top, z - oz + Math.sin(u) * r * 0.98);
            if (!meets(b.mesh!, from, to)) throw new Error(`seen though hidden: from ${e} at ${y} m, a thing at ${x.toFixed(1)}, ${z.toFixed(1)}`);
          }
        }
      }
      expect(hidden / asked).toBeGreaterThan(0.2);
    }, 60_000);
  }
});
