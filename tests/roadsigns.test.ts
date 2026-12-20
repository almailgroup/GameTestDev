import { describe, expect, it, vi, afterEach } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import * as THREE from "three";
import { Kit } from "../src/world/kit/Kit";
import { signPost } from "../src/world/kit/lib/props";
import { Clearance, limitSign, ROAD_SIGN_STRIP, ROAD_SIGNS, signOutline, signUV, speedLimit, type RoadSignId } from "../src/world/kit/roadSigns";
import { Country } from "../src/world/kuwait/country/Country";
import { planCountry } from "../src/world/kuwait/country/plan";
import { RoadGrid } from "../src/world/traffic/roadnet";
import type { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";

const IDS = Object.keys(ROAD_SIGNS) as RoadSignId[];

/** the Kit draws its signs' pictures on a canvas: any will do here */
function stubCanvas(): void {
  const ctx: object = new Proxy({}, { get: (_t, k) => (k === "canvas" ? undefined : () => ({ width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 })), set: () => true });
  const el = () => ({ width: 0, height: 0, getContext: () => ctx, style: {}, addEventListener: () => {}, removeEventListener: () => {} });
  vi.stubGlobal("document", { createElement: el, createElementNS: el });
  // (and the ground's asphalt asks what it's running on)
  vi.stubGlobal("location", { search: "" });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
}

describe("road signs: the atlas", () => {
  it("is a power-of-two strip as wide as the Kit's sign picture, and its file is there", () => {
    expect(ROAD_SIGN_STRIP.w).toBe(2048);
    expect(Math.log2(ROAD_SIGN_STRIP.h) % 1).toBe(0);
    expect(ROAD_SIGN_STRIP.h).toBeLessThanOrEqual(512);
    expect(existsSync(`public/assets/signs/${ROAD_SIGN_STRIP.file}`)).toBe(true);
  });

  it("keeps every sign's picture inside the strip, none over another", () => {
    for (const id of IDS) {
      const s = ROAD_SIGNS[id];
      expect(s.x, id).toBeGreaterThanOrEqual(1);
      expect(s.y, id).toBeGreaterThanOrEqual(1);
      expect(s.x + s.pw, id).toBeLessThanOrEqual(ROAD_SIGN_STRIP.w - 1);
      expect(s.y + s.ph, id).toBeLessThanOrEqual(ROAD_SIGN_STRIP.h - 1);
    }
    for (const a of IDS) for (const b of IDS) {
      if (a >= b) continue;
      const p = ROAD_SIGNS[a], q = ROAD_SIGNS[b];
      const apart = p.x + p.pw <= q.x || q.x + q.pw <= p.x || p.y + p.ph <= q.y || q.y + q.ph <= p.y;
      expect(apart, `${a} and ${b}`).toBe(true);
    }
  });

  it("gives each sign a real size in its picture's proportions", () => {
    for (const id of IDS) {
      const s = ROAD_SIGNS[id];
      expect(s.w, id).toBeGreaterThan(0.4);
      expect(s.w, id).toBeLessThan(1.3);
      expect(s.h / s.w, id).toBeCloseTo(s.ph / s.pw, 2);
      if (s.shape === "round" || s.shape === "octagon") expect(s.pw, id).toBe(s.ph);
    }
  });

  it("has the signs the roads need, each credited", () => {
    const credits = readFileSync("public/assets/signs/CREDITS.md", "utf8");
    for (const kmh of [45, 60, 80, 100, 120] as const) expect(IDS).toContain(limitSign(kmh));
    for (const id of ["stop", "give-way", "keep-right", "no-u-turn", "u-turn", "roundabout", "crossing", "turn-right"]) expect(IDS).toContain(id);
    for (const id of IDS) expect(credits, id).toContain(`\`${id}\``);
    expect(readFileSync("README.md", "utf8")).toContain("public/assets/signs/CREDITS.md");
  });

  it("maps a sign into the strip along the bottom of the Kit's picture", () => {
    const S = 2048, floor = ROAD_SIGN_STRIP.h / S;
    for (const id of IDS) {
      const [u0, v0, u1, v1] = signUV(id, S);
      expect(u0).toBeGreaterThanOrEqual(0);
      expect(u1).toBeLessThanOrEqual(1);
      expect(u1).toBeGreaterThan(u0);
      // (v up: the strip is the picture's bottom rows)
      expect(v0).toBeGreaterThanOrEqual(0);
      expect(v1).toBeLessThanOrEqual(floor + 1e-9);
      expect(v1).toBeGreaterThan(v0);
    }
  });
});

describe("road signs: their shapes", () => {
  it("outlines each shape inside its box, anticlockwise from the front", () => {
    for (const shape of ["round", "triangle", "give-way", "octagon", "rect"] as const) {
      const pts = signOutline(shape, 0.9, 0.8);
      let area = 0;
      pts.forEach(([x, y], i) => {
        const [nx, ny] = pts[(i + 1) % pts.length]!;
        area += x * ny - nx * y;
        expect(Math.abs(x)).toBeLessThanOrEqual(0.45 + 1e-9);
        expect(y).toBeGreaterThanOrEqual(-1e-9);
        expect(y).toBeLessThanOrEqual(0.8 + 1e-9);
      });
      expect(area / 2, shape).toBeGreaterThan(0);
    }
    expect(signOutline("octagon", 1, 1)).toHaveLength(8);
    expect(signOutline("give-way", 1, 1)[0]).toEqual([0, 0]);
  });
});

describe("road signs: the rules", () => {
  it("posts Kuwait's limits by the kind of road", () => {
    expect(speedLimit({ kind: "highway" })).toBe(120);
    expect(speedLimit({ kind: "radial" })).toBe(100);
    expect(speedLimit({ kind: "ring", no: 2 })).toBe(80);
    expect(speedLimit({ kind: "ring", no: 6 })).toBe(100);
    expect(speedLimit({ kind: "coast" })).toBe(80);
    expect(speedLimit({ kind: "country-main" })).toBe(80);
    expect(speedLimit({ kind: "town", highway: true })).toBe(80);
    expect(speedLimit({ kind: "town", highway: false })).toBe(60);
    expect(speedLimit({ kind: "main" })).toBe(60);
    expect(speedLimit({ kind: "street" })).toBe(45);
  });

  it("keeps the furniture's room: nothing stands where something else does", () => {
    const c = new Clearance();
    c.mark(10, 10, 1);
    expect(c.clear(11.2, 10, 0.4)).toBe(false);
    expect(c.clear(12.1, 10, 1)).toBe(true);
    // (across a cell's edge too)
    c.mark(15.9, 0, 0.5);
    expect(c.clear(16.3, 0, 0.5)).toBe(false);
    expect(c.take(30, 30, 1)).toBe(true);
    expect(c.take(30.5, 30, 1)).toBe(false);
    expect(c.count).toBe(3);
  });
});

describe("road signs: on their posts", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("stands a sign at its real height, facing the way the post faces, in the signs' one mesh", () => {
    stubCanvas();
    const k = new Kit("test");
    k.place(100, 0, 50, Math.PI, () => { k.lod(2); signPost(k, ["speed-60", "no-through-road"], { clear: 2.1, rear: ["keep-right", null] }); });
    const meshes: THREE.Mesh[] = [];
    k.build().traverse(o => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    const faces = meshes.filter(m => m.geometry.getAttribute("uv"));
    expect(faces).toHaveLength(1);
    const g = faces[0]!.geometry, pos = g.getAttribute("position"), uv = g.getAttribute("uv"), nor = g.getAttribute("normal");
    let lo = Infinity, hi = -Infinity, front = 0, back = 0;
    for (let i = 0; i < pos.count; i++) {
      lo = Math.min(lo, pos.getY(i)); hi = Math.max(hi, pos.getY(i));
      expect(uv.getY(i)).toBeLessThanOrEqual(ROAD_SIGN_STRIP.h / 2048 + 1e-6);
      // (turned half round: its front faces −z)
      if (nor.getZ(i) < -0.5) front++; else if (nor.getZ(i) > 0.5) back++;
    }
    const s60 = ROAD_SIGNS["speed-60"], ntr = ROAD_SIGNS["no-through-road"];
    expect(lo).toBeGreaterThan(2.1 - 0.01);
    expect(hi).toBeCloseTo(2.1 + ntr.h + 0.08 + s60.h, 1);
    expect(front).toBeGreaterThan(back);
    expect(back).toBeGreaterThan(0);
  });
});

describe("road signs: out across the country", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("stands every post off the roads, clear of the others, with the limits, junctions and towns signed", () => {
    stubCanvas();
    const probe = { coastAt: () => 1e4, abroadAt: () => false } as unknown as Parameters<typeof planCountry>[0];
    // (the city's highways leave it round a circle, each the way it goes)
    const names = ["Jahra Road", "King Fahd Road", "Fahaheel Expressway", "Arabian Gulf Street", "Riyadh Street", "Airport Road", "Ghazali Road"];
    const exits = names.map((en, i) => {
      const a = -1.2 + i * 0.45, dir: [number, number] = [Math.sin(a), Math.cos(a)];
      return { en, at: [15000 + dir[0] * 2400, dir[1] * 2400] as [number, number], dir, half: 14 };
    });
    const plan = planCountry(probe, exits);
    const world = { addBoxes: () => {} } as unknown as PhysicsWorld;
    const c = new Country(new THREE.Scene(), plan, () => 0, () => true, world);
    const posts = c.signPosts;
    expect(posts.length).toBeGreaterThan(150);
    const grid = new RoadGrid(c.roads);
    const median = posts.filter(p => p.signs.includes("keep-right"));
    for (const p of posts) {
      // (a median's sign stands on its own road's middle: off every other)
      const on = grid.on(p.x, p.z, 0.3);
      if (!median.includes(p)) expect(on, `${p.signs.join("+")} at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`).toBe(-1);
    }
    for (let i = 0; i < posts.length; i++) for (let j = i + 1; j < posts.length; j++) {
      const a = posts[i]!, b = posts[j]!;
      expect(Math.hypot(a.x - b.x, a.z - b.z), `${a.signs} and ${b.signs}`).toBeGreaterThan(0.8);
    }
    const count = (id: RoadSignId) => posts.filter(p => p.signs.includes(id)).length;
    expect(count("speed-120")).toBeGreaterThan(20);
    expect(count("speed-80")).toBeGreaterThan(5);
    expect(count("give-way")).toBeGreaterThan(10);
    expect(count("stop")).toBeGreaterThan(5);
    expect(count("keep-right")).toBeGreaterThan(5);
    expect(count("warn-animals")).toBeGreaterThan(3);
    expect(count("warn-crossroads") + count("warn-side-left") + count("warn-side-right") + count("warn-signals")).toBeGreaterThan(5);
    // (building the whole country takes a while)
  }, 60000);
});
