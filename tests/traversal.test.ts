import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { findLedge, type RayProbe } from "../src/engine/player/Mantle";
import { pickTraversal, TraversalMove, type TraversalClip } from "../src/engine/player/Traversal";

/** a world of boxes (and the ground at y = 0), for rays */
function world(boxes: THREE.Box3[]): RayProbe {
  const ray = new THREE.Ray();
  return (from, dir, far) => {
    ray.set(from, dir);
    let best: { point: THREE.Vector3; normal: THREE.Vector3; distance: number } | null = null;
    for (const b of boxes) {
      const p = ray.intersectBox(b, new THREE.Vector3());
      if (!p) continue;
      const d = p.distanceTo(from);
      if (d > far || d < 1e-6 || (best && d >= best.distance)) continue;
      const c = b.getCenter(new THREE.Vector3()), h = b.getSize(new THREE.Vector3()).multiplyScalar(0.5);
      const q = p.clone().sub(c);
      const ax = [Math.abs(q.x) / h.x, Math.abs(q.y) / h.y, Math.abs(q.z) / h.z];
      const i = ax.indexOf(Math.max(...ax));
      const normal = new THREE.Vector3();
      normal.setComponent(i, Math.sign(q.getComponent(i)));
      best = { point: p, normal, distance: d };
    }
    if (dir.y < 0 && from.y >= 0) {
      const t = -from.y / dir.y;
      if (t <= far && (!best || t < best.distance)) best = { point: from.clone().addScaledVector(dir, t), normal: new THREE.Vector3(0, 1, 0), distance: t };
    }
    return best;
  };
}

/** a made-up mantle clip: the root goes up 1 m and forward 1 m over 1 s; warp to the ledge 0.2–0.6 s */
function clip(height = 1): TraversalClip {
  const p: number[] = [], yaw: number[] = [];
  for (let i = 0; i <= 30; i++) {
    const u = i / 30;
    p.push(0, Math.min(1, u / 0.6) * height, u);
    yaw.push(0);
  }
  return {
    name: "test", kind: "mantle", height, from: "stand",
    data: { source: "ue-gasp", speed: 1, loops: false, fps: 30, root: { p, yaw }, warps: [{ target: "FrontLedge", start: 0.2, end: 0.6, ignoreZ: false, kind: "SkewWarp" }] },
  };
}

describe("traversal", () => {
  const box = new THREE.Box3(new THREE.Vector3(-2, 0, 0.6), new THREE.Vector3(2, 1.3, 3));
  const ray = world([box]);
  const foot = new THREE.Vector3(0, 0, 0), fwd = new THREE.Vector3(0, 0, 1);

  it("finds a 1.3 m ledge 0.6 m ahead as a climb", () => {
    const l = findLedge(ray, foot, fwd, 1.8, 0.3)!;
    expect(l.kind).toBe("climb");
    expect(l.rise).toBeCloseTo(1.3, 2);
    expect(l.dist).toBeCloseTo(0.6, 2);
  });

  it("bends the clip so the feet reach the ledge's edge at the warp's end", () => {
    const l = findLedge(ray, foot, fwd, 1.8, 0.3)!;
    const move = new TraversalMove(clip(1), foot, 0, l, 1);
    const at = move.at(0.6, new THREE.Vector3());
    expect(at.y).toBeCloseTo(1.3, 3);
    expect(at.z).toBeCloseTo(0.6, 3);
    // on the way: the clip's own motion, stretched to fit (it rises 1.3 m where it rose 1 m)
    expect(move.at(0.1, new THREE.Vector3()).y).toBeCloseTo(1.3 / 6, 3);
    // and never past the wall before it's up
    for (let t = 0; t <= 0.6; t += 0.05) {
      const p = move.at(t, new THREE.Vector3());
      if (p.y < 1.2) expect(p.z).toBeLessThanOrEqual(0.6 + 1e-6);
    }
    // after it: still on top, carrying on forward
    const end = move.at(1, new THREE.Vector3());
    expect(end.y).toBeCloseTo(1.3, 3);
    expect(end.z).toBeGreaterThan(0.6);
  });

  it("turns with the way the body faces", () => {
    const ray2 = world([new THREE.Box3(new THREE.Vector3(0.6, 0, -2), new THREE.Vector3(3, 1.3, 2))]);
    const l = findLedge(ray2, foot, new THREE.Vector3(1, 0, 0), 1.8, 0.3)!;
    const move = new TraversalMove(clip(1), foot, Math.PI / 2, l, 1);
    const at = move.at(0.6, new THREE.Vector3());
    expect(at.x).toBeCloseTo(0.6, 3);
    expect(at.z).toBeCloseTo(0, 3);
  });

  it("picks the nearest height, and nothing too far off", () => {
    const l = findLedge(ray, foot, fwd, 1.8, 0.3)!;
    const got = pickTraversal([clip(1), { ...clip(2), name: "two", height: 2 }], l, 0, 1.4);
    expect(got?.height).toBe(1);
    expect(pickTraversal([{ ...clip(2), height: 2.5 }], l, 0, 1.4)).toBeNull();
  });
});
