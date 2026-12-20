import { describe, expect, it, beforeEach, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import * as THREE from "three";
import { Kit } from "../src/world/kit/Kit";
import { jersey, dumpster } from "../src/world/kit/lib/props";
import * as desert from "../src/world/kit/lib/desert";
import { clearProps, PROP_KINDS, PROP_SPOTS, type PropKind } from "../src/world/env/propSpots";
import { fitScale, MODELS } from "../src/world/env/Props";
import { CAMPS, Outskirts } from "../src/world/kuwait/Outskirts";
import type { KuwaitMap } from "../src/world/kuwait/KuwaitMap";
import type { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";

describe("props: real models over the plain shapes", () => {
  beforeEach(() => clearProps());

  it("has a model file, and its credit, for every kind", () => {
    const credits = readFileSync("public/assets/props/CREDITS.md", "utf8");
    for (const kind of Object.keys(PROP_KINDS) as PropKind[]) expect(MODELS.some(m => m.kind === kind), kind).toBe(true);
    for (const m of MODELS) {
      expect(existsSync(`public/assets/props/${m.file}.glb`), m.file).toBe(true);
      expect(credits).toContain(`\`${m.file}.glb\``);
    }
  });

  it("fits a model to the size asked, keeping its proportions on axes left 0", () => {
    const size = new THREE.Vector3(2, 1, 4);
    expect(fitScale(size, 4, 0.5, 2).toArray()).toEqual([2, 0.5, 0.5]);
    expect(fitScale(size, 0, 2, 0).toArray()).toEqual([2, 2, 2]);
    expect(fitScale(size, 1, 0, 1).toArray()).toEqual([0.5, 0.375, 0.25]);
    expect(fitScale(size, 0, 0, 0).toArray()).toEqual([1, 1, 1]);
  });

  it("writes each prop down where it stands, and marks its plain shape's corners with its kind's range", () => {
    const k = new Kit("test");
    k.place(50, 3, 20, Math.PI / 2, () => k.place(0, 0, 4, 0, () => dumpster(k, "green")));
    expect(PROP_SPOTS.list).toHaveLength(1);
    const s = PROP_SPOTS.list[0]!;
    expect(s.kind).toBe("dumpster");
    expect([s.x, s.y, s.z]).toEqual([expect.closeTo(54), expect.closeTo(3), expect.closeTo(20)]);
    expect(s.yaw).toBeCloseTo(Math.PI / 2);
    expect(s.owner).toBe(k.group);
    let marked = 0;
    k.build().traverse(o => {
      const a = (o as THREE.Mesh).isMesh ? (o as THREE.Mesh).geometry.getAttribute("aTree") : null;
      if (a) for (let i = 0; i < a.count; i++) if (a.getW(i) === PROP_KINDS.dumpster.range) marked++;
    });
    expect(marked).toBeGreaterThan(20);
  });

  it("lays a jersey barrier block by block along its whole run", () => {
    const k = new Kit("test");
    k.place(0, 0, 0, 0, () => jersey(k, 28));
    const xs = PROP_SPOTS.list.map(s => s.x).sort((a, b) => a - b);
    expect(PROP_SPOTS.list.every(s => s.kind === "jersey" && Math.abs(s.z) < 1e-6)).toBe(true);
    expect(xs).toHaveLength(14);
    expect(xs[0]! - PROP_SPOTS.list[0]!.w / 2).toBeCloseTo(-14);
    expect(xs[13]! + PROP_SPOTS.list[0]!.w / 2).toBeCloseTo(14);
  });

  it("plants nothing for shapes made on their own", () => {
    Kit.geometry(k => { desert.bedouinTent(k); dumpster(k, "yellow"); });
    expect(PROP_SPOTS.list).toHaveLength(0);
  });

  it("puts nothing of the desert's on a road", () => {
    // (the signs on the trucks out there are drawn on a canvas: any will do here)
    const ctx: object = new Proxy({}, { get: (_t, k) => (k === "canvas" ? undefined : () => ({ width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 })), set: () => true });
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }) });
    // (flat land everywhere, and a road running north–south through the first camp)
    const map = { contains: () => true, coastAt: () => 1e4, abroadAt: () => false, heightAt: () => 7, info: { sea: 0 } } as unknown as KuwaitMap;
    const world = { addBoxes: () => {} } as unknown as PhysicsWorld;
    const roadX = CAMPS[0]![0] + 100, half = 6;
    new Outskirts(new THREE.Scene(), map, world, (x, _z, r) => Math.abs(x - roadX) < half + r);
    const list = PROP_SPOTS.list;
    expect(list.filter(s => s.kind === "tent").length).toBeGreaterThan(10);
    expect(list.filter(s => s.kind === "shrub" || s.kind === "rock").length).toBeGreaterThan(1000);
    for (const s of list) expect(Math.abs(s.x - roadX), `${s.kind} at ${s.x}, ${s.z}`).toBeGreaterThan(half);
    // (and stood on the ground)
    expect(list.filter(s => ["tent", "shrub", "grass", "rock", "camel"].includes(s.kind)).every(s => Math.abs(s.y - 7) < 1e-6)).toBe(true);
    vi.unstubAllGlobals();
  }, 60000);

  it("builds every camp, even though each one's own track runs from its gate", () => {
    const ctx: object = new Proxy({}, { get: (_t, k) => (k === "canvas" ? undefined : () => ({ width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 })), set: () => true });
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }) });
    const map = { contains: () => true, coastAt: () => 1e4, abroadAt: () => false, heightAt: () => 7, info: { sea: 0 } } as unknown as KuwaitMap;
    const world = { addBoxes: () => {} } as unknown as PhysicsWorld;
    // a track leaves each camp 36 m from its middle: within the camp's own reach, but its own
    const track = (x: number, z: number, r: number, site?: string) =>
      CAMPS.some(([cx, cz], i) => site !== `camp ${i + 1}` && Math.hypot(x - cx, z - cz) < 37 + r && Math.hypot(x - cx, z - cz) > 35 - r);
    new Outskirts(new THREE.Scene(), map, world, track);
    const gens = PROP_SPOTS.list.filter(s => s.kind === "generator");
    for (const [cx, cz] of CAMPS) expect(gens.some(g => Math.hypot(g.x - cx, g.z - cz) < 60), `camp at ${cx}, ${cz}`).toBe(true);
    vi.unstubAllGlobals();
  }, 60000);
});
