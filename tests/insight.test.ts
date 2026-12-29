import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { InSight } from "../src/engine/core/inSight";
import { coverOf, SHADED, SIGHT } from "../src/engine/core/sight";

/** A tile's street lamps: only those that can be seen are drawn (engine/core/inSight.ts). */
describe("many of one thing, only those in sight", () => {
  const lamps = (at: [number, number][]) => {
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(0.4, 9, 0.4), new THREE.MeshBasicMaterial(), at.length);
    at.forEach(([x, z], k) => m.setMatrixAt(k, new THREE.Matrix4().makeTranslation(x, 4.5, z)));
    return m;
  };
  const places = (m: THREE.InstancedMesh) => Array.from({ length: m.count }, (_, k) => [m.instanceMatrix.array[k * 16 + 12], m.instanceMatrix.array[k * 16 + 14]]);
  const eye = new THREE.PerspectiveCamera(60, 1.7, 0.1, 3000), view = new THREE.Frustum();
  const look = (x: number, z: number) => {
    eye.position.set(0, 2, 0); eye.lookAt(x, 2, z); eye.updateMatrixWorld();
    view.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse));
  };

  it("keeps the ones in view and those near enough for their shadows, drops the rest, and gets them back", () => {
    const near: [number, number] = [-SHADED / 2, 0], m = lamps([[300, 0], [-300, 0], near, [500, 40], [0, 400]]), s = new InSight(m);
    look(100, 0);
    SIGHT.look(eye, []);
    s.update(view, eye.position);
    expect(places(m)).toEqual([[300, 0], near, [500, 40]]);
    // (nothing's sent to the card again while nothing changes)
    const v = m.instanceMatrix.version;
    s.update(view, eye.position);
    expect(m.instanceMatrix.version).toBe(v);
    look(-100, 0);
    s.update(view, eye.position);
    expect(places(m)).toEqual([[-300, 0], near]);
    look(0, 100);
    s.update(view, eye.position);
    expect(places(m)).toEqual([near, [0, 400]]);
    expect(s.total).toBe(5);
    SIGHT.forget();
  });

  it("leaves out those behind a building, and never one that stands clear over its roof", () => {
    const m = lamps([[300, 0], [300, 200]]), s = new InSight(m), wall = (top: number) => [coverOf(new Float32Array([1, 4, top, 60, -30, 80, -30, 80, 30, 60, 30]))];
    look(100, 20);
    SIGHT.look(eye, wall(12));
    s.update(view, eye.position);
    expect(places(m)).toEqual([[300, 200]]);
    SIGHT.look(eye, wall(3));
    s.update(view, eye.position);
    expect(places(m)).toEqual([[300, 0], [300, 200]]);
    SIGHT.forget();
  });
});
