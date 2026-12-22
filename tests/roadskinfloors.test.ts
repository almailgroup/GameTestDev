import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { TILE } from "../src/world/real/geo";
import { siteFloors, type FloorSites } from "../src/world/real/roadSkin";

// the landmarks' floors for wheels: found once each, in slices, whatever comes and goes round them
describe("the floors of built sites", () => {
  type B = FloorSites["built"] extends ReadonlyMap<string, infer V> ? V : never;
  const site = (x: number, z: number, n: number): B => {
    const g = new THREE.PlaneGeometry(60, 60, n, n).rotateX(-Math.PI / 2), group = new THREE.Group();
    group.position.set(x, 4, z);
    group.add(new THREE.Mesh(g), new THREE.Mesh(new THREE.BoxGeometry(8, 30, 8).translate(0, 20, 0)));
    return { site: { x, z, foot: [60, 60] }, y: 4, dy: 0, fine: true, group };
  };

  it("are found once each, over every square they lie on and when another site's built", () => {
    const a = site(TILE, 500, 40), built = new Map([["a", a]]), at = siteFloors({ built });
    const [one] = at(0, 0)!.pieces(), [two] = at(1, 0)!.pieces();
    expect(one!.triangles).toBe(40 * 40 * 2);
    expect(two).toBe(one);
    built.set("b", site(TILE - 200, 500, 4));
    const all = at(0, 0)!.pieces();
    expect(all.length).toBe(2);
    expect(all[0]).toBe(one);
    expect([one!.ox, one!.oz]).toEqual([TILE, 500]);
    // set down again: found again
    a.dy = 0.5; a.group.position.y += 0.5;
    const again = at(0, 0)!.pieces()[0]!;
    expect(again).not.toBe(one);
    expect(again.pos[1]).toBeCloseTo(4.5, 5);
  });

  it("take a slice at a time, and end up whole", () => {
    const at = siteFloors({ built: new Map([["a", site(500, 500, 60)]]) });
    let n = 0;
    while (!at(0, 0)!.find!(0)) n++;
    expect(n).toBe(7);
    expect(at(0, 0)!.pieces()[0]!.triangles).toBe(60 * 60 * 2);
  });
});
