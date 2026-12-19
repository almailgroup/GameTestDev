import { describe, expect, it, beforeEach } from "vitest";
import * as THREE from "three";
import { Kit } from "../src/world/kit/Kit";
import { datePalm } from "../src/world/kit/lib/props";
import { clearTrees, TREE_OFFSET_SCALE, TREE_SPOTS } from "../src/world/env/treeSpots";

describe("planting trees", () => {
  beforeEach(() => clearTrees());

  it("writes each tree down where it stands, with its builder's group", () => {
    const k = new Kit("test");
    k.place(100, 2, -40, Math.PI / 2, () => k.place(0, 0, 10, 0, () => datePalm(k, 8, 3, "fan")));
    expect(TREE_SPOTS.list).toHaveLength(1);
    const s = TREE_SPOTS.list[0]!;
    expect(s.kind).toBe("fan");
    expect(s.h).toBe(8);
    // (yaw a quarter turn: the frame's +z is the world's +x)
    expect(s.x).toBeCloseTo(110);
    expect(s.y).toBeCloseTo(2);
    expect(s.z).toBeCloseTo(-40);
    expect(s.owner).toBe(k.group);
  });

  it("marks the plain tree's corners with the way to its foot, and nothing else's", () => {
    const k = new Kit("test");
    k.place(10, 0, 10, 0, () => {
      k.box(0, 0, 0, 1, 1, 1, "#888888");
      datePalm(k, 7, 1);
    });
    const g = k.build();
    let treeCorners = 0, others = 0;
    g.traverse(o => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const a = m.geometry.getAttribute("aTree"), p = m.geometry.getAttribute("position");
      // (only meshes holding trees run the hiding test: others never read the attribute)
      expect(!!(m.material as THREE.Material).userData.treeHide).toBe(!!a);
      if (!a) return;
      expect(m.customDepthMaterial).toBeDefined();
      for (let i = 0; i < a.count; i++) {
        if (a.getW(i) < 0.5) {
          treeCorners++;
          expect(p.getX(i) + a.getX(i) / TREE_OFFSET_SCALE).toBeCloseTo(10, 2);
          expect(p.getZ(i) + a.getZ(i) / TREE_OFFSET_SCALE).toBeCloseTo(10, 2);
          expect(p.getY(i) + a.getY(i) / TREE_OFFSET_SCALE).toBeCloseTo(0, 2);
        } else others++;
      }
    });
    expect(treeCorners).toBeGreaterThan(20);
    // (the box shares the palm's patch of ground: its corners are no tree's)
    expect(others).toBeGreaterThan(0);
  });

  it("plants nothing for shapes made on their own", () => {
    Kit.geometry(k => datePalm(k, 6, 2));
    expect(TREE_SPOTS.list).toHaveLength(0);
  });
});
