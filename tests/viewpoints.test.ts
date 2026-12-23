import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildViewpoints, type ViewWorld } from "../src/playground/photo/viewpoints";
import { applyLook, filterPixel, LOOKS } from "../src/playground/photo/filters";
import { realActivityWorld } from "../src/world/real/realActivities";
import { allSites } from "../src/world/real/sites";

/** the old small map's ground round Mutla Ridge, as the game had it: its own samples, every `cell` m */
interface MutlaGround {
  spots: ViewWorld["spots"]; places: ViewWorld["places"]; city: [number, number, number];
  ground: { x0: number; z0: number; cell: number; i0: number; j0: number; w: number; h: number; height: number[]; coast: number[]; abroad: number[] };
}
const map = JSON.parse(readFileSync(new URL("./fixtures/mutla-ground.json", import.meta.url), "utf8")) as MutlaGround;
const g = map.ground, inCity = (x: number, z: number) => { const [cx, cz, s] = map.city; return x >= cx && z >= cz && x <= cx + s && z <= cz + s; };
/** the nearest sample to a point (-1: off the snapshot) */
const near = (x: number, z: number) => {
  const i = Math.round((x - g.x0) / g.cell) - g.i0, j = Math.round((z - g.z0) / g.cell) - g.j0;
  return i < 0 || j < 0 || i >= g.w || j >= g.h ? -1 : j * g.w + i;
};
const world: ViewWorld = {
  spots: map.spots, places: map.places,
  height: (x, z) => (inCity(x, z) ? 0 : g.height[near(x, z)] ?? -1),
  dry: (x, z) => inCity(x, z) || (near(x, z) >= 0 && g.coast[near(x, z)]! > 2 && !g.abroad[near(x, z)]),
};

describe("the viewpoints", () => {
  it("stands one at the Kuwait Towers sphere, the Liberation Tower deck, Al Shaheed Park and the Mutla overlook", () => {
    const list = buildViewpoints(world, { towers: { x: 15419, z: -360 }, hamra: { x: 15228, z: -27 }, liberation: { x: 14741, z: 254 } }, world.height);
    expect(list.map(v => v.id)).toEqual(["towers", "liberation", "shaheed", "mutla"]);
    const [towers, lib, park, mutla] = list as [typeof list[0], typeof list[0], typeof list[0], typeof list[0]];
    expect(towers.eye[1]).toBeGreaterThan(80);
    expect(lib.eye[1]).toBeGreaterThan(150);
    // (the park's camera looks up at Al Hamra)
    expect(park.look[1]).toBeGreaterThan(park.eye[1]);
    // the overlook on the ridge's crest, high over the camp below
    const camp = map.spots.find(s => s.name === "Desert camp (Mutla Ridge)")!;
    expect(mutla.stand.y - camp.y).toBeGreaterThan(30);
    expect(world.dry(mutla.stand.x, mutla.stand.z)).toBe(true);
  });

  it("has the same four in real-size Kuwait, each named with where it is, and none without its landmark", () => {
    const flat = () => 5, w = realActivityWorld(allSites(), flat);
    const lay = (sites: typeof w.sites, marks = w.marks) => buildViewpoints({ height: flat, dry: () => true, ...marks }, sites, flat, w.viewpointWorld);
    const list = lay(w.sites);
    expect(list.map(v => v.id)).toEqual(["towers", "liberation", "shaheed", "mutla"]);
    for (const v of list) {
      expect(v.place.length, v.id).toBeGreaterThan(10);
      expect([...v.eye, ...v.look, v.stand.x, v.stand.y, v.stand.z].every(Number.isFinite), v.id).toBe(true);
      // (you stand by what the camera's at: a tower's foot, the park, the crest)
      expect(Math.hypot(v.eye[0] - v.stand.x, v.eye[2] - v.stand.z), v.id).toBeLessThan(160);
    }
    // (Al Hamra stands 413 m tall: the camera looks at the tower, not over it or into the ground)
    expect(list[2]!.look[1]).toBeGreaterThan(60);
    expect(list[2]!.look[1]).toBeLessThan(413);
    expect(lay({ ...w.sites, towers: undefined! }).map(v => v.id)).not.toContain("towers");
    // (the towers' need their places marked; the park and, at real size, the overlook are set by hand)
    expect(lay(w.sites, { spots: [], places: [] }).map(v => v.id)).toEqual(["shaheed", "mutla"]);
  });
});

describe("photo mode's looks", () => {
  it("leaves the picture alone when natural, and makes it grey in mono", () => {
    const nat = LOOKS.find(l => l.name === "Natural")!, mono = LOOKS.find(l => l.name === "Mono")!;
    expect(filterPixel(nat, [0.2, 0.5, 0.9])).toEqual([0.2, 0.5, 0.9]);
    const [r, g, b] = filterPixel(mono, [0.2, 0.5, 0.9]);
    expect(Math.abs(r - g)).toBeLessThan(1e-6);
    expect(Math.abs(g - b)).toBeLessThan(1e-6);
    const px = new Uint8ClampedArray([200, 40, 40, 255, 10, 200, 10, 255]);
    applyLook(mono, px, 2, 1);
    expect(px[0]).toBe(px[1]);
    expect(px[3]).toBe(255);
  });
});
