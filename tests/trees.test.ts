import { describe, expect, it, beforeEach } from "vitest";
import * as THREE from "three";
import { Kit } from "../src/world/kit/Kit";
import { datePalm } from "../src/world/kit/lib/props";
import { clearTrees, plantTree, TREE_OFFSET_SCALE, TREE_SPOTS } from "../src/world/env/treeSpots";
import { Trees } from "../src/world/env/Trees";
import { shrub } from "../src/world/env/shrub";
import { bed } from "../src/world/real/parkProps";
import { rng } from "../src/world/kit/Kit";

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

  it("draws a new place's trees though as many of the last one's went in the same frame", async () => {
    const t = new Trees(new THREE.Scene(), 60, 190, "none/"), was = new THREE.Group(), now = new THREE.Group(), box = { geo: new THREE.BoxGeometry(), mat: new THREE.MeshBasicMaterial() };
    // (no models to be had here: a box for each)
    const inside = t as unknown as { lods: unknown[]; ready: boolean };
    await new Promise(r => setTimeout(r, 50));
    inside.lods = Array.from({ length: 40 }, () => [box, box]); inside.ready = true;
    const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 500), plant = (owner: THREE.Group, n: number) => { for (let i = 0; i < n; i++) plantTree({ kind: "shade", x: i * 3 - 9, y: 0, z: -40, h: 8, yaw: 0, seed: i, owner }); };
    plant(was, 6); t.update(cam);
    expect(t.stats.near).toBe(6);
    // one site taken down and another put up between two frames
    TREE_SPOTS.list.splice(0, 6); TREE_SPOTS.version++; was.visible = false;
    plant(now, 7); t.update(cam);
    expect(t.stats.near).toBe(7);
    // one set down again lower: its trees go with it
    for (const p of TREE_SPOTS.list) p.y -= 200;
    TREE_SPOTS.version++; t.update(cam);
    expect(t.stats.near).toBe(0);
  });

  it("gives the park walks' orchid trees their own model, in blossom", async () => {
    clearTrees();
    const t = new Trees(new THREE.Scene(), 60, 190, "none/"), box = { geo: new THREE.BoxGeometry(), mat: new THREE.MeshBasicMaterial() }, inside = t as unknown as { lods: unknown[]; ready: boolean };
    await new Promise(r => setTimeout(r, 50));
    inside.lods = inside.lods.map(() => [box, box]); inside.ready = true;
    for (let i = 0; i < 5; i++) plantTree({ kind: "orchid", x: i * 3 - 6, y: 0, z: -30, h: 5, yaw: 0, seed: i * 77, owner: null });
    t.update(new THREE.PerspectiveCamera(60, 1, 0.1, 500));
    expect(t.stats.near).toBe(5);
    expect(t.group.children.map(c => c.name)).toEqual(["tree bauhinia-bloom lod0"]);
  });

  it("hides every part of a plain shape under its model, those with a surface of their own too", () => {
    const k = new Kit("test"), nor = [0, 1, 0, 0, 1, 0, 0, 1, 0], one = Array<number>(9).fill(1);
    k.tree("orchid", 0, 0, 5, 1, () => { k.box(0, 0, 0, 1, 2, 1, "#6b5a4d", { grain: "leaf" }); k.mesh([0, 3, 0, 1, 3, 0, 0, 3, 1], nor, one, [0, 0, 0, 0, 0, 0], [0, 2, 1], "leaf"); });
    k.prop("bollard", 4, 0, 0, 0, 1, 1, () => k.box(4, 0, 0, 0.2, 1, 0.2, "#888888", { grain: "stone" }));
    const meshes: THREE.Mesh[] = [];
    k.build().traverse(o => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    expect(meshes.length).toBeGreaterThan(0);
    for (const m of meshes) expect(m.geometry.getAttribute("aTree"), m.name).toBeTruthy();
  });

  it("plants a bed: uneven low cover to the ground at its edge, on the ground's own fall, and bushes in it", () => {
    clearTrees();
    const fall = (x: number, z: number) => 0.05 * x - 0.02 * z, k = new Kit("test");
    bed(k, 9, 7, 0.3, ["#7c8f4c", "#9a9a5a"], rng(5), 4, fall);
    expect(TREE_SPOTS.list.map(t => t.kind)).toEqual(["bush", "bush", "bush", "bush"]);
    for (const t of TREE_SPOTS.list) { expect(Math.abs(t.x)).toBeLessThan(4.5); expect(Math.abs(t.z)).toBeLessThan(3.5); expect(t.y - fall(t.x, t.z)).toBeCloseTo(0.12, 5); expect(t.h).toBeLessThan(1.7); }
    const high: number[] = [];
    k.build().traverse(o => {
      const m = o as THREE.Mesh, p = m.isMesh ? m.geometry.getAttribute("position") : null;
      if (!p || m.geometry.getAttribute("aTree")) return;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), y = p.getY(i) - fall(x, z);
        // (the bushes' own leaves stand over the cover)
        if (TREE_SPOTS.list.some(t => Math.hypot(t.x - x, t.z - z) < 0.8)) continue;
        expect(y).toBeLessThan(0.45);
        if (Math.abs(x) > 4.2 || Math.abs(z) > 3.2) expect(y).toBeLessThan(0); else if (Math.abs(x) < 2 && Math.abs(z) < 2) high.push(y);
      }
    });
    expect(Math.max(...high) - Math.min(...high)).toBeGreaterThan(0.08);
  });

  it("draws the beds' bushes as shrubs made in code: whole, standing on the ground, few triangles", () => {
    for (const [d, most] of [[4, 500], [2, 180]] as const) {
      const g = shrub(d), p = g.getAttribute("position"), n = g.getAttribute("normal"), at = new Set<string>();
      expect(g.index!.count / 3).toBeLessThanOrEqual(most);
      g.computeBoundingBox();
      expect(g.boundingBox!.min.y).toBeCloseTo(0, 2);
      expect(g.boundingBox!.max.y).toBeGreaterThan(0.9); expect(g.boundingBox!.max.y).toBeLessThan(1.1);
      // (closed: every edge has a face on each side; its top looks up)
      for (let i = 0; i < g.index!.count; i += 3) for (let e = 0; e < 3; e++) at.add(`${g.index!.getX(i + e)},${g.index!.getX(i + (e + 1) % 3)}`);
      for (const e of at) expect(at.has(e.split(",").reverse().join(","))).toBe(true);
      for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.9) expect(n.getY(i)).toBeGreaterThan(0.5);
    }
  });
});
