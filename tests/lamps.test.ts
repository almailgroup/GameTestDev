import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { Kit } from "../src/world/kit/Kit";
import { highwayLamp, streetLamp } from "../src/world/kit/lib/props";
import "../src/world/env/fog3d";
import { LAMP, LAMPS, lampHalves, lampLightAt, lampOn, lampPower, lampReach, lampWrites, lampWritesLow, type LampKind, type LampTexel } from "../src/world/env/lampMap";
import { lampMapFor, NightLights } from "../src/world/env/NightLights";
import { RINGS } from "../src/world/real/ring";

/** the glowing faces' corners of everything a Kit built, in the world (what lights up at night) */
function glowing(g: THREE.Group): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  g.updateMatrixWorld(true);
  g.traverse(o => {
    const m = o as THREE.Mesh;
    const fx = m.geometry?.getAttribute?.("aFx") as THREE.BufferAttribute | undefined;
    if (!fx) return;
    const pos = m.geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) if (fx.getX(i) > 0.05 && fx.getX(i) < 0.75) out.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld));
  });
  return out;
}

/** the glowing corners within `r` (plan) of a point, and how they sit round it */
function around(points: THREE.Vector3[], p: [number, number, number], r = 1.2) {
  const near = points.filter(v => Math.hypot(v.x - p[0], v.z - p[2]) < r);
  const box = new THREE.Box3().setFromPoints(near), c = box.getCenter(new THREE.Vector3());
  return { n: near.length, cx: c.x, cz: c.z, bottom: box.min.y };
}

describe("the street lamps' light", () => {
  for (const [name, build, bulbs] of [["street lamp", streetLamp, 1], ["highway lamp", highwayLamp, 2]] as const) {
    it(`a ${name}'s light is written down on its bulb, however it stands`, () => {
      for (const [x, y, z, yaw] of [[0, 0, 0, 0], [120, 3.5, -40, 0.7], [-8, 1, 15, 2.6]] as const) {
        const k = new Kit("test"), lights: [number, number, number][] = [];
        k.place(x, y, z, yaw, () => build(k, lights));
        const lit = glowing(k.build());
        expect(lights).toHaveLength(bulbs);
        for (const p of lights) {
          const b = around(lit, p);
          // (the bulb's glowing face is right there: its middle under the light, the light on its underside)
          expect(b.n).toBeGreaterThan(3);
          expect(Math.hypot(b.cx - p[0], b.cz - p[2])).toBeLessThan(0.02);
          expect(Math.abs(b.bottom - p[1])).toBeLessThan(0.02);
        }
      }
    });
  }

  it("glows on the bulb of every lamp, as far as the world is drawn, and the card's told only of the lamps that change", () => {
    const scene = new THREE.Scene(), lamps = new NightLights(scene, { range: 10000, map: null });
    const list: [number, number, number][] = [];
    for (let i = 0; i < 4000; i++) list.push([(i % 80) * 100, 8.5, Math.floor(i / 80) * 100]);
    lamps.add(list, () => 0.5);
    lamps.addGroup("tile", [50, 9, 50, 60, 9, 50], () => 0);
    const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 9000);
    lamps.update(cam.position, 1, cam);
    const lit = () => {
      const g = lamps.glows.geometry, p = g.getAttribute("position"), k = g.getAttribute("aK"), out: [number, number, number][] = [];
      for (let n = 0; n < Math.min(p.count, g.drawRange.count); n++) if (k.getX(n) > 0) out.push([p.getX(n), p.getY(n), p.getZ(n)]);
      return out;
    };
    expect(lit().slice(0, 4000)).toEqual(list);
    expect(lamps.stats.lamps).toBe(4002);
    expect(lamps.glows.visible).toBe(true);
    // (a tile's lamps gone, others in their places)
    const at = lamps.glows.geometry.getAttribute("position") as THREE.BufferAttribute;
    at.clearUpdateRanges();
    lamps.addGroup("tile", [70, 9, 70], () => 0);
    expect(at.updateRanges.length).toBeGreaterThan(0);
    for (const r of at.updateRanges) expect(r.count).toBeLessThanOrEqual(6);
    expect(lit().slice(4000)).toEqual([[70, 9, 70]]);
    lamps.update(cam.position, 0, cam);
    expect(lamps.glows.visible).toBe(false);
  });

  it("tells the small lamps' glow from the street lamps': fainter far off, by nothing but how far off it is", () => {
    const lamps = new NightLights(new THREE.Scene(), { range: 3800, map: null });
    lamps.addGroup("street", [0, 7.9, 0, 30, 11.8, 0], () => 0);
    lamps.addGroup("gate", [0, 3.4, 10, 3, 4.2, 10], () => 0);
    lamps.add([[5, 3, 5]], () => 0, false);
    expect(Array.from((lamps.glows.geometry.getAttribute("aK").array as Float32Array).slice(0, 5))).toEqual([1, 1, 2, 2, 0]);
    // (faint before the ring where the houses that hide them near by stop being drawn: they don't dim as the houses come)
    const m = /smoothstep\((\d+\.\d), (\d+\.\d), off\)/.exec(lamps.glows.material.vertexShader)!;
    expect(Number(m[2])).toBeLessThanOrEqual(RINGS.phone.near);
    expect(Number(m[2])).toBeLessThanOrEqual(RINGS.desktop.near);
    expect(Number(m[2]) - Number(m[1])).toBeGreaterThan(400);
  });

  it("leaves a group alone that's put in again just as it stands: nothing's sent to the card, no new map's drawn", () => {
    const { lamps, map, eye, step } = lit(true), ground = () => 0, flat = [...tileOfLamps(0, 0, 200, 1), 20, 3.4, 30, 23, 3.4, 30];
    eye.position.set(0, 2, 0);
    lamps.addGroup("street", flat, ground);
    step();
    expect(map.stats.passes).toBe(1);
    const at = lamps.glows.geometry.getAttribute("position") as THREE.BufferAttribute, version = at.version;
    // (as a tile's far lamps and the ones on its posts are: the same, to within a hair)
    lamps.addGroup("street", flat.map(v => v + 0.002), ground);
    for (let f = 0; f < 20; f++) step();
    expect(at.version).toBe(version);
    expect(map.stats.passes).toBe(1);
    // one that stands elsewhere, or higher over what it's on, is another
    for (const [next, on] of [[flat.map((v, k) => (k === 300 ? v + 0.5 : v)), ground], [flat, ground], [flat, () => 1]] as const) {
      const v = at.version, p = map.stats.passes;
      lamps.addGroup("street", next, on);
      for (let f = 0; f < 20; f++) step();
      expect(at.version).toBeGreaterThan(v);
      expect(map.stats.passes).toBe(p + 1);
    }
    lamps.dispose();
  });

  it("puts a tile's lamps back where they were when the same ones come again (its far lamps giving way to its near ones)", () => {
    const lamps = new NightLights(new THREE.Scene(), { range: 3000, map: null });
    lamps.addGroup("a", tileOfLamps(0, 0, 40, 1));
    lamps.addGroup("street", tileOfLamps(1000, 0, 300, 2));
    lamps.addGroup("b", tileOfLamps(0, 1000, 40, 3));
    const was = lamps.data.slice(), glow = (lamps.glows.geometry.getAttribute("position").array as Float32Array).slice();
    lamps.addGroup("street", tileOfLamps(1000, 0, 300, 2));
    expect(lamps.data).toEqual(was);
    expect(lamps.glows.geometry.getAttribute("position").array).toEqual(glow);
    expect(lamps.stats.lamps).toBe(380);
  });

  it("draws no more glows than there are lamps, or few more, once you're out of a district dense with them: and no lamp moves, nor is the map drawn again for it", () => {
    const { lamps, map, eye, step, shown } = lit(true);
    // (a small town, thirty tiles dense with lamps, and another small town come after them)
    lamps.addGroup("first", tileOfLamps(-500, 0, 900, 1));
    for (let k = 0; k < 30; k++) lamps.addGroup(`dense ${k}`, tileOfLamps((k % 6) * 100, k * 20, 1500, k));
    for (let k = 0; k < 6; k++) lamps.addGroup(`last ${k}`, tileOfLamps(300, k * 40, 700, 50 + k));
    eye.position.set(0, 2, 0);
    step();
    for (let k = 0; k < 30; k++) lamps.removeGroup(`dense ${k}`);
    const glows = () => { const g = lamps.glows.geometry, p = g.getAttribute("position"), a = g.getAttribute("aK"), out: string[] = []; for (let i = 0; i < g.drawRange.count; i++) if (a.getX(i)) out.push([p.getX(i), p.getY(i), p.getZ(i)].join(" ")); return out.sort(); };
    const was = glows();
    for (let f = 0; f < 400 && (f < 60 || map.stats.passes < 2); f++) step();
    const passes = map.stats.passes, seen = shown(1);
    for (let f = 0; f < 60; f++) step();
    expect(map.stats.passes).toBe(passes);
    expect(lamps.stats.lamps).toBe(5100);
    expect(was).toHaveLength(5100);
    expect(glows()).toEqual(was);
    expect(lamps.glows.geometry.drawRange.count).toBeLessThan(5100 + 1100);
    // the lamps that moved are still their group's, and their squares': one put out, the rest are as they were; put back, all are
    lamps.removeGroup("last 3");
    for (let f = 0; f < 200 && map.stats.passes === passes; f++) step();
    expect(glows()).toHaveLength(4400);
    expect(shown(1)).toHaveLength(4400);
    lamps.addGroup("last 3", tileOfLamps(300, 120, 700, 53));
    for (let f = 0; f < 200 && map.stats.passes === passes + 1; f++) step();
    expect(glows()).toEqual(was);
    expect(shown(1)).toEqual(seen);
    lamps.dispose();
  });
});

/** three.js's own point light: its strength `d` off (a street lamp's: 150 cd, 1/d^1.7) */
const pointLight = (power: number, d: number) => power / Math.pow(d, LAMP.decay);

/** lamps: [x, z, height above the ground, the ground's, what it's on] */
type Lamps = [number, number, number, number, LampKind?][];

/** what the map holds `at` (x, z), of some lamps */
function texel(lamps: Lamps, x: number, z: number): LampTexel {
  const s = [0, 0, 0, 0, 0] as [number, number, number, number, number];
  for (const [lx, lz, h, g, kind] of lamps) {
    const r = Math.hypot(lx - x, lz - z), e = lampWrites(lampPower(h, kind), lampReach(h, kind), r);
    s[0] += (lx - x) * e; s[1] += (lz - z) * e; s[2] += e; s[3] += (g + h) * e; s[4] += lampWritesLow(e, r);
  }
  return s;
}

/** what real lights where the lamps are put on a face at (x, y, z) whose normal is `n`, one by one (as far as each reaches) */
function real(lamps: Lamps, x: number, y: number, z: number, n: readonly [number, number, number]): number {
  let sum = 0;
  for (const [lx, lz, h, g, kind] of lamps) {
    const dx = lx - x, dy = g + h - y, dz = lz - z, d = Math.hypot(dx, dy, dz), q = (Math.hypot(dx, dz) / lampReach(h, kind)) ** 2;
    if (q < 1) sum += pointLight(lampPower(h, kind), d) * (1 - q * q) ** 2 * Math.max(0, (dx * n[0] + dy * n[1] + dz * n[2]) / d);
  }
  return sum;
}

/** and what the map puts there */
const mapped = (lamps: Lamps, x: number, y: number, z: number, n: readonly [number, number, number]) => lampOn(lampLightAt(texel(lamps, x, z), y), n);

describe("the map of the lamps' light", () => {
  it("lights the road, the cars and the walls by a lamp as a real light there would", () => {
    // (on a hill 80 m up; at the lamp's foot, across the road, on a car's roof, up a wall)
    for (const [r, up] of [[0, 0], [4, 0], [9, 0], [14, 0], [5, 1.5], [8, 3], [6, 5.5]] as const) {
      const s = texel([[10, 20, 7.6, 80]], 10 - r, 20), l = lampLightAt(s, 80 + up), d = Math.hypot(r, 7.6 - up);
      expect(l.to[0]).toBeCloseTo(r, 4);
      expect(l.to[1]).toBeCloseTo(7.6 - up, 4);
      expect(l.to[2]).toBeCloseTo(0, 4);
      // (all of one lamp's light comes from the lamp)
      expect(l.round / l.e).toBeLessThan(1e-3);
      expect(l.e / pointLight(lampPower(7.6), d), `${r} m off, ${up} m up`).toBeGreaterThan(0.93);
      expect(l.e / pointLight(lampPower(7.6), d), `${r} m off, ${up} m up`).toBeLessThan(1.01);
    }
  });

  it("gives a small lamp on a gate a small light, and a tall floodlight one that reaches the ground", () => {
    const under = (h: number, kind: LampKind = "post") => lampLightAt(texel([[0, 0, h, 0, kind]], 0, 0), 0).e;
    expect(under(3) / pointLight(LAMP.power * (3 / 7.9) ** 2.7, 3)).toBeCloseTo(1, 1);
    // (a gate lamp 2.2 m up, the wall a metre beside it: villa walls are near white, and at 0.57 of what the road gets under a street lamp they glared)
    const wall = lampLightAt(texel([[0, 0, 2.2, 0]], 1, 0), 1.6).e / under(7.9);
    expect(wall).toBeLessThan(0.4);
    expect(wall).toBeGreaterThan(0.15);
    expect(under(30, "mast") / under(7.9)).toBeCloseTo(1, 1);
    expect(lampReach(30, "mast")).toBeGreaterThan(80);
    // (the tallest stadium's masts, 54 m up; and a highway's lamp on its 11.8 m post, no mast)
    expect(under(54, "mast") / under(7.9)).toBeGreaterThan(0.85);
    expect(under(11.8) / under(7.9)).toBeCloseTo(1, 1);
  });

  it("takes a lamp far up a building for a small one: a minaret's is no floodlight", () => {
    const street = lampLightAt(texel([[0, 0, 7.9, 0]], 0, 0), 0).e;
    // (a minaret's lamp is 15 to 20 m over the ground, a tower's higher; as a street lamp that high it had 446 to 728 of power)
    for (const h of [15, 17.5, 20, 40, 120]) {
      expect(lampPower(h), `${h} m up`).toBeLessThan(30);
      expect(lampReach(h), `${h} m up`).toBeLessThan(20);
      // the wall beside it, at its height: no brighter than the road under a street lamp
      for (const r of [1.2, 2, 4]) expect(lampLightAt(texel([[0, 0, h, 0]], r, 0), h).e / street, `${h} m up, the wall ${r} m off`).toBeLessThan(1.1);
    }
    // none stronger than a highway's lamp, whatever height it's told; and no jump in strength from one height to the next
    for (let h = 1.5; h < 150; h += 0.05) {
      expect(lampPower(h), `${h.toFixed(2)} m up`).toBeLessThan(2.2 * LAMP.power);
      expect(Math.abs(lampPower(h + 0.05) - lampPower(h)), `${h.toFixed(2)} m up`).toBeLessThan(0.08 * LAMP.power);
    }
  });

  it("takes each lamp's height over what it's told it stands on, and a mast's as a mast's", () => {
    const lamps = new NightLights(new THREE.Scene(), { range: 3800, map: null }), asked: number[][] = [];
    // (a deck 12 m up at x under 50, the seabed at -3 elsewhere)
    const ground = (x: number, z: number, y: number) => { asked.push([x, z, y]); return x < 50 ? 12 : -3; };
    lamps.add([[10, 15, 0], [90, 5, 0]], ground);
    lamps.addGroup("masts", [200, 37, 0], () => 7, "mast");
    lamps.addGroup("tower", [300, 37, 0], () => 7);
    expect(asked).toEqual([[10, 0, 15], [90, 0, 5]]);
    const of = (i: number) => Array.from(lamps.data.subarray(i * 5, i * 5 + 5));
    // on the deck, 3 m over it: a small lamp; over the water, 8 m: a street lamp's
    expect(of(0)[4]).toBeCloseTo(lampPower(3), 3);
    expect(of(0)[3]).toBeCloseTo(lampReach(3), 3);
    expect(of(1)[4]).toBeCloseTo(lampPower(8), 3);
    expect(of(2)[4]).toBeCloseTo(lampPower(30, "mast"), 1);
    expect(of(2)[4]).toBeGreaterThan(1000);
    expect(of(3)[4]).toBeLessThan(30);
    lamps.dispose();
  });

  it("keeps a street evenly lit from lamp to lamp, dark behind the houses, and little of it above the lamps", () => {
    const street: Lamps = [];
    for (let k = -4; k <= 4; k++) street.push([k * 32, k % 2 ? 4 : -4, 7.6, 0]);
    const on = (x: number, z: number, n: [number, number, number], y = 0) => mapped(street, x, y, z, n);
    let most = 0, least = Infinity;
    for (let x = -32; x <= 32; x += 1) { const e = on(x, 0, [0, 1, 0]); most = Math.max(most, e); least = Math.min(least, e); }
    expect(least / most).toBeGreaterThan(0.12);
    // a wall 10 m back from the kerb: lit on the street's side, not on the other
    expect(on(0, 14, [0, 0, -1], 2)).toBeGreaterThan(0.25);
    expect(on(0, 14, [0, 0, 1], 2)).toBeLessThan(0.02 * on(0, 14, [0, 0, -1], 2));
    // and a tower's upper floors stay dark
    expect(on(0, 14, [0, 0, -1], 30)).toBeLessThan(0.05 * on(0, 14, [0, 0, -1], 2));
    expect(on(0, 60, [0, 1, 0])).toBeLessThan(0.001);
  });

  it("lights what's between lamps that face each other as the lamps themselves would: the road, a car's roof, a lorry's, a sign, a lorry's side", () => {
    // (two rows 16 m apart, a lamp every 36 m: a dual carriageway's)
    const rows: Lamps = [];
    for (let k = -6; k <= 6; k++) for (const x of [-8, 8]) rows.push([x, k * 36, 7.6, 0]);
    const UP = [0, 1, 0] as const, under = real([[0, 0, 7.6, 0]], 0, 0, 0, UP);
    // upward faces, at four heights: by a pair of lamps, half way to the next pair, and in the right-hand lane
    // (the ways to the lamps cancel there: taken for one lamp right overhead, a lorry's roof was up to 14 times too bright)
    for (const [what, y] of [["the road", 0], ["a car's roof", 1.4], ["a lorry's roof", 3.5], ["a sign's top", 6.2]] as const) {
      for (const [x, z] of [[0, 0], [0, 18], [0, 9], [4, 10], [-3, 30]] as const) {
        const k = mapped(rows, x, y, z, UP) / real(rows, x, y, z, UP);
        expect(k, `${what} at ${x}, ${z}`).toBeGreaterThan(0.9);
        expect(k, `${what} at ${x}, ${z}`).toBeLessThan(1.15);
      }
      // (and nothing up there is brighter than the road right under a lamp, but what is right by one)
      expect(mapped(rows, 0, y, 18, UP), what).toBeLessThan(0.4 * under);
    }
    // a sign over the road, facing the pair of lamps 5 m off: lit by them, not by one hanging in front of it
    const sign = mapped(rows, 0.3, 6.2, 5.3, [0, 0, -1]) / real(rows, 0.3, 6.2, 5.3, [0, 0, -1]);
    expect(sign).toBeGreaterThan(0.8);
    expect(sign).toBeLessThan(1.3);
    // and its back isn't: they're behind it (with the light from all round on every face alike it had five times too much)
    expect(mapped(rows, 0.3, 6.2, 5.3, [0, 0, 1])).toBeLessThan(0.08 * under);
    // a lorry's side that faces a lamp isn't dark (it was black: the two rows' light came out as one lamp's from above)
    for (const [x, z, nx] of [[1.25, 0.3, 1], [-1.25, 0.3, -1], [2.75, 6, -1], [0.9, 36, 1]] as const) {
      const k = mapped(rows, x, 2.4, z, [nx, 0, 0]) / real(rows, x, 2.4, z, [nx, 0, 0]);
      expect(k, `a side at ${x}, ${z}`).toBeGreaterThan(0.4);
      expect(k, `a side at ${x}, ${z}`).toBeLessThan(1.6);
    }
    // and its back, between the pairs
    const back = mapped(rows, 0, 2.4, 18, [0, 0, 1]) / real(rows, 0, 2.4, 18, [0, 0, 1]);
    expect(back).toBeGreaterThan(0.6);
    expect(back).toBeLessThan(1.6);
    // half way to the next pair its sides face none, and are as dim as they should be
    const side = mapped(rows, 1.25, 2.4, 18, [1, 0, 0]) / real(rows, 1.25, 2.4, 18, [1, 0, 0]);
    expect(side).toBeGreaterThan(0.6);
    expect(side).toBeLessThan(1.6);
    // a flyover's deck between two lamps of the road below, their heads just over it: no glaring patch
    const deck: Lamps = [[-5.3, 0, 7.6, 0], [5.4, 2, 7.6, 0]];
    for (const x of [-2, 0, 2]) {
      const k = mapped(deck, x, 6.7, 1, UP) / real(deck, x, 6.7, 1, UP);
      expect(k, `the deck ${x} m off its middle`).toBeGreaterThan(0.7);
      expect(k, `the deck ${x} m off its middle`).toBeLessThan(1.5);
      expect(mapped(deck, x, 6.7, 1, UP)).toBeLessThan(under);
    }
  });

  it("leaves a man between the lamps his shape: some of him is lit and some isn't, wherever he stands on the street", () => {
    // (lamps on both sides, a pair every 36 m, or by turns every 18; how much the light round him differs from its mean)
    const pairs: Lamps = [], turns: Lamps = [];
    for (let k = -6; k <= 6; k++) { for (const x of [-7, 7]) pairs.push([x, k * 36, 7.6, 0]); turns.push([k % 2 ? 7 : -7, k * 18, 7.6, 0]); }
    const round = (f: typeof mapped, lamps: Lamps, x: number, z: number) => {
      const e = Array.from({ length: 24 }, (_, k) => f(lamps, x, 1.2, z, [Math.cos(k * Math.PI / 12), 0, Math.sin(k * Math.PI / 12)])), mean = e.reduce((a, b) => a + b) / 24;
      return { mean, spread: Math.sqrt(e.reduce((a, b) => a + (b - mean) ** 2, 0) / 24) / mean };
    };
    const got: number[] = [], want: number[] = [];
    let light = 0, right = 0;
    for (const lamps of [pairs, turns]) for (let x = -5.75; x < 6; x += 0.5) for (let z = 0.25; z < 36; z += 1) {
      const m = round(mapped, lamps, x, z), q = round(real, lamps, x, z);
      got.push(m.spread); want.push(q.spread); light += m.mean; right += q.mean;
    }
    const at = (l: number[], f: number) => [...l].sort((a, b) => a - b)[Math.floor(l.length * f)]!;
    // (the same light on every face, as he had it, is a spread of 0.17 at a tenth of the spots; a robe's folds were gone)
    expect(at(got, 0.1), `lamps one by one ${at(want, 0.1).toFixed(2)}`).toBeGreaterThan(0.25);
    expect(at(got, 0.5), `lamps one by one ${at(want, 0.5).toFixed(2)}`).toBeGreaterThan(0.45);
    expect(light / right).toBeGreaterThan(0.85);
    expect(light / right).toBeLessThan(1.2);
    // and it doesn't turn round him all at once where the lamps' middle passes from one side of him to the other
    for (const n of [[1, 0, 0], [0.6, 0, 0.8], [0, 0, 1]] as const) for (let x = -0.5; x < 0.5; x += 0.05) {
      const a = mapped(pairs, x, 1.2, 0, n), b = mapped(pairs, x + 0.05, 1.2, 0, n);
      expect(Math.abs(a - b) / Math.max(a, b), `${n}, ${x.toFixed(2)}`).toBeLessThan(0.12);
    }
  });

  it("lights the floor of a deck, a pier or a terrace by its own low lamps, without burning it", () => {
    const road = lampLightAt(texel([[0, 0, 7.6, 0]], 0, 0), 0).e, floor = (h: number, r: number, kind: LampKind) => mapped([[0, 0, h, 12, kind]], r, 12, 0, [0, 1, 0]) / road;
    for (const h of [2.6, 3, 4, 5, 7, 9]) {
      expect(floor(h, 0, "deck"), `${h} m over it`).toBeGreaterThan(0.9);
      expect(floor(h, 0, "deck"), `${h} m over it`).toBeLessThan(1.6);
      // (a gate's or a garden's lamp as low as that is a small one)
      if (h < 5) expect(floor(h, 0, "post")).toBeLessThan(0.75);
      expect(lampReach(h, "deck")).toBeGreaterThan(24);
    }
    expect(floor(3, 5, "deck")).toBeGreaterThan(3 * floor(3, 5, "post"));
    // and a street lamp's height or more: a street lamp
    expect(lampPower(7.9, "deck")).toBeCloseTo(LAMP.power, 6);
    expect(lampPower(9.5, "deck")).toBeCloseTo(lampPower(9.5), 6);
  });

  it("is read by every lit material, and no light in the scene has to be worked out for it", () => {
    const scene = new THREE.Scene();
    new NightLights(scene, { range: 3800, map: null });
    scene.traverse(o => expect((o as THREE.Light).isLight).toBeFalsy());
    expect(THREE.ShaderChunk.lights_fragment_begin).toContain("lampMapAt( lampP.xz, lampLow, lampFar )");
    expect(THREE.ShaderChunk.lights_pars_begin).toContain("uniform sampler2D uLampMap, uLampLow");
    for (const M of [THREE.MeshStandardMaterial, THREE.MeshLambertMaterial, THREE.MeshPhongMaterial, THREE.MeshPhysicalMaterial]) {
      const m = new M(), sh = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: "", fragmentShader: "" };
      m.onBeforeCompile(sh as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
      expect(sh.uniforms.uLampMap).toBe(LAMPS.uLampMap);
      expect(sh.uniforms.uLampLow).toBe(LAMPS.uLampLow);
      expect(sh.uniforms.uLampNear).toBe(LAMPS.uLampNear);
    }
  });
});

/** a lamp as the map's drawn from it: x, z, height, reach, power */
type Drawn = [number, number, number, number, number];

/**
 * A renderer that only writes down what's drawn into each of the map's textures: the lamps in its near half and in its far one
 * (what a graphics card would add up there). `canvas` is what it would draw on: it tells of the card losing everything.
 */
function recorder() {
  let target: THREE.WebGLRenderTarget | null = null;
  const held = new Map<THREE.WebGLRenderTarget, [Drawn[], Drawn[]]>(), canvas = new EventTarget();
  const half = () => (target!.viewport.x > 0 ? 1 : 0);
  const of = (t: THREE.WebGLRenderTarget) => held.get(t) ?? held.set(t, [[], []]).get(t)!;
  const renderer = {
    autoClear: true, domElement: canvas,
    getRenderTarget: () => target, setRenderTarget: (t: THREE.WebGLRenderTarget | null) => { target = t; },
    getClearColor: (c: THREE.Color) => c, getClearAlpha: () => 1, setClearColor: () => {},
    clear: () => { of(target!)[half()] = []; },
    render: (scene: THREE.Scene) => {
      const g = (scene.children[0] as THREE.Mesh<THREE.InstancedBufferGeometry>).geometry, a = (g.getAttribute("aLamp") as THREE.InterleavedBufferAttribute).data.array;
      for (let i = 0; i < g.instanceCount; i++) of(target!)[half()].push([a[i * 5]!, a[i * 5 + 1]!, a[i * 5 + 2]!, a[i * 5 + 3]!, a[i * 5 + 4]!]);
    },
  };
  return { renderer: renderer as unknown as THREE.WebGLRenderer, canvas, held, /** the card's lost all it held */ wipe: () => held.clear() };
}

/** night lights with their map, somebody to look at them, and the map as it's read now: the lamps in each half, in order */
function lit(mobile: boolean) {
  const range = mobile ? 2600 : 3800, lamps = new NightLights(new THREE.Scene(), { range, map: lampMapFor(mobile, range) }), rec = recorder();
  const eye = new THREE.PerspectiveCamera(), map = lamps.map!;
  const step = () => lamps.update(eye.position, 1, eye, 720, rec.renderer);
  const shown = (h: 0 | 1): string[] => {
    const t = [...rec.held.keys()].find(q => q.texture === LAMPS.uLampMap.value);
    return (t ? rec.held.get(t)![h] : []).map(l => l.map(v => v.toFixed(2)).join(" ")).sort();
  };
  /** frames till the pass under way (or the one that's due) is done */
  const finish = () => { const p = map.stats.passes; let n = 0; while (map.stats.passes === p) { step(); if (++n > 500) throw new Error("the map's never done"); } return n; };
  // the map as a material reads it: each half's texels on their grid in the world, added up from the lamps drawn into that
  // half (nothing beyond its edge), the four round a spot mixed as the card mixes them, and the two halves as the shader does
  const texels = [new Map<number, LampTexel>(), new Map<number, LampTexel>()];
  let of: Drawn[][] | undefined;
  const texelAt = (h: 0 | 1, i: number, j: number): LampTexel => {
    const t = h ? map.o.far : map.o.near, x = (i + 0.5) * t, z = (j + 0.5) * t, key = (i + 40000) * 80000 + j + 40000, mid = h ? LAMPS.uLampFar.value : LAMPS.uLampNear.value;
    let v = texels[h]!.get(key);
    if (v) return v;
    const sum = [0, 0, 0, 0, 0] as [number, number, number, number, number];
    if (Math.max(Math.abs(x - mid.x), Math.abs(z - mid.y)) < (map.o.size * t) / 2) for (const [lx, lz, lh, reach, power] of of![h]!) {
      const dx = lx - x, dz = lz - z;
      if (Math.abs(dx) >= reach || Math.abs(dz) >= reach) continue;
      const r = Math.hypot(dx, dz), e = lampWrites(power, reach, r);
      sum[0] += dx * e; sum[1] += dz * e; sum[2] += e; sum[3] += lh * e; sum[4] += lampWritesLow(e, r);
    }
    texels[h]!.set(key, v = sum);
    return v;
  };
  /** what a material reads of the map at (x, z), you being where `eye` is */
  const read = (x: number, z: number): LampTexel => {
    const held = [...rec.held.entries()].find(([q]) => q.texture === LAMPS.uLampMap.value)?.[1];
    if (held !== of) { of = held; texels[0]!.clear(); texels[1]!.clear(); }
    const out = [0, 0, 0, 0, 0] as [number, number, number, number, number];
    if (!of) return out;
    lampHalves(x, z, eye.position.x, eye.position.z, LAMPS.uLampNear.value, LAMPS.uLampFar.value).forEach((w, h) => {
      if (w <= 0) return;
      const t = h ? map.o.far : map.o.near, u = x / t - 0.5, v = z / t - 0.5, i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
      for (const [di, dj, k] of [[0, 0, (1 - fu) * (1 - fv)], [1, 0, fu * (1 - fv)], [0, 1, (1 - fu) * fv], [1, 1, fu * fv]] as const) { const q = texelAt(h as 0 | 1, i + di, j + dj); for (let c = 0; c < 5; c++) out[c]! += q[c]! * k * w; }
    });
    return out;
  };
  /** the lamps' light on the ground there, face up */
  const ground = (x: number, z: number): number => lampOn(lampLightAt(read(x, z), 0, lampHalves(x, z, eye.position.x, eye.position.z, LAMPS.uLampNear.value, LAMPS.uLampFar.value)[1] * LAMPS.uLampFar.value.w), [0, 1, 0]);
  return { lamps, map, eye, rec, step, shown, finish, ground };
}

/** a tile's worth of street lamps round (x, z): x, y, z of each, flat */
function tileOfLamps(x: number, z: number, n: number, seed: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(x + ((i * 7919 + seed * 131) % 1000) - 500, 8.2, z + ((i * 104729 + seed * 977) % 1000) - 500);
  return out;
}

/** those lamps as the map draws them */
const drawn = (flat: number[]): string[] => {
  const out: string[] = [];
  for (let k = 0; k < flat.length; k += 3) out.push([flat[k]!, flat[k + 2]!, flat[k + 1]! - 0.3, lampReach(7.6), lampPower(7.6)].map(v => Math.fround(v).toFixed(2)).join(" "));
  return out.sort();
};

describe("the map of the lamps' light, as it's drawn", () => {
  for (const mobile of [false, true]) {
    const on = mobile ? "a phone" : "a computer";

    it(`shows a tile's lamps once each, on ${on}, when they're swapped for others while it's being drawn over several frames`, () => {
      const { lamps, map, eye, step, shown, finish } = lit(mobile);
      // 25 tiles round you, as the far ones are lit: their street lamps, and no more
      const tiles = new Map<string, number[]>();
      for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) tiles.set(`street ${i}_${j}`, tileOfLamps(i * 1000, j * 1000, mobile ? 420 : 1000, (i + 2) * 5 + j + 2));
      for (const [k, flat] of tiles) lamps.addGroup(k, flat);
      eye.position.set(30, 10, -40);
      step();
      expect(map.stats.passes).toBe(1);
      const all = () => drawn([...tiles.values()].flat());
      expect(shown(1)).toEqual(all());
      let seed = 100;
      for (const key of ["street 0_0", "street 1_-1", "street -2_2", "street 0_1"]) for (const at of [1, 2, 3, 5, 8]) {
        // (a lamp somewhere comes on: the map's drawn again, a share of the lamps a frame)
        lamps.addGroup("one more", [2000 + seed, 8.2, 2000]);
        const was = all(), p = map.stats.passes;
        for (let f = 0; f < at; f++) step();
        expect(map.stats.passes, "the pass is still under way").toBe(p);
        // the tile comes near: its far lamps give way to its posts' own, the same lamps in another order (and one more, one fewer)
        const flat = tiles.get(key)!, next: number[] = [];
        for (let k = flat.length - 3; k >= 3; k -= 3) next.push(flat[k]!, flat[k + 1]!, flat[k + 2]!);
        next.push(flat[0]! + 3 + seed++, 8.2, flat[2]!);
        lamps.addGroup(key, next);
        tiles.set(key, next);
        // the pass that was under way shows what there was when it began: no lamp twice, none missing
        finish();
        const one = [2000 + seed - 1, 2000, 7.9, lampReach(7.6), lampPower(7.6)].map(v => Math.fround(v).toFixed(2)).join(" ");
        expect(shown(1), `${key} swapped ${at} frames into a pass`).toEqual([...was, one].sort());
        // and the next one, the new lamps
        expect(finish()).toBeGreaterThan(3);
        expect(shown(1), `${key}, the pass after`).toEqual([...all(), one].sort());
        // (and the near half holds the nearer of them, once each too)
        const near = shown(0), far = new Set(shown(1));
        expect(near.length).toBeGreaterThan(200);
        expect(new Set(near).size).toBe(near.length);
        expect(near.every(l => far.has(l))).toBe(true);
        lamps.removeGroup("one more");
        finish();
      }
    }, 240000);

    it(`shows a gate's pillars and the shops beside each other as one lamp in its far half, on ${on}, as bright as they are; and never two street lamps`, () => {
      const { lamps, map, eye, step, shown, rec } = lit(mobile);
      // villas' gates along a street, two pillars 2.4 m apart and the door's 1.2 m on; and pairs of street lamps as close, back to back on a median
      const gates: number[] = [], posts: number[] = [], ground = () => 0;
      for (let k = 0; k < 40; k++) { for (const a of [0, 2.4, 11, 12.2]) gates.push(k * 25 + a, 3.5, 700 + (k % 3)); posts.push(k * 32, 8.2, 650, k * 32, 8.2, 651.5); }
      lamps.addGroup("gates", gates, ground);
      lamps.addGroup("posts", posts, ground);
      step();
      const far = [...rec.held.entries()].find(([t]) => t.texture === LAMPS.uLampMap.value)![1][1], small = far.filter(l => l[3] < 24), tall = far.filter(l => l[3] >= 24);
      expect(tall).toHaveLength(80);
      // (a pair on either side of the line between two of the lamps' squares stays two)
      expect(small.length).toBeGreaterThanOrEqual(80);
      expect(small.length).toBeLessThanOrEqual(82);
      // (all their light's there, and none of it's further off than the lamps are from each other)
      const sum = (l: Drawn[]) => l.reduce((n, q) => n + q[4], 0);
      expect(sum(small) / (160 * lampPower(3.5))).toBeCloseTo(1, 4);
      for (const l of small) expect(Math.min(...Array.from({ length: 160 }, (_, k) => Math.hypot(gates[k * 3]! - l[0], gates[k * 3 + 2]! - l[1])))).toBeLessThan(1.3);
      // the light on the ground round a gate, two texels of the far half off and more: the same as each lamp's own put together
      const each: Lamps = [0, 2.4, 11, 12.2].map(a => [a, 0, 3.5, 0]), both: Lamps = [[1.2, 0, 3.5, 0], [11.6, 0, 3.5, 0]];
      for (const [x, z] of [[1.2, 6], [6, 5], [-8, 3], [12, -9]] as const) {
        const one = mapped(both, x, 0, z, [0, 1, 0]) * 2, all = mapped(each, x, 0, z, [0, 1, 0]);
        expect(one / all, `${x}, ${z}`).toBeGreaterThan(0.9);
        expect(one / all, `${x}, ${z}`).toBeLessThan(1.1);
      }
      // near by, in the fine half, each of them is there
      eye.position.set(620, 2, 600);
      step();
      expect(map.stats.passes).toBe(2);
      expect(shown(0)).toHaveLength(240);
      lamps.dispose();
    });

    it(`draws no more lamps in a frame than its share, on ${on}, and starts a map without a pause, however many there are`, () => {
      const { lamps, map, eye, step, rec } = lit(mobile);
      const n = mobile ? 50 : 100;
      for (let k = 0; k < n; k++) lamps.addGroup(`t${k}`, tileOfLamps((k % 10) * 500 - 2250, Math.floor(k / 10) * 500 - 2000, 1000, k), k % 4 ? () => 4.7 : undefined);
      eye.position.set(0, 2, 0);
      step();
      lamps.addGroup("one more", [100, 8.2, 100]);
      // (what a frame draws: the lamps put into either half in it)
      const drawnNow = () => [...rec.held.values()].reduce((s, h) => s + h[0].length + h[1].length, 0), p = map.stats.passes;
      let most = 0, frames = 0;
      while (map.stats.passes === p && frames < 500) {
        const was = frames ? drawnNow() : 0;
        if (!frames) for (const h of rec.held.values()) h[0] = [], h[1] = [];
        step();
        most = Math.max(most, drawnNow() - was);
        frames++;
      }
      expect(most).toBeLessThanOrEqual(map.o.share * 4);
      expect(frames).toBeLessThan(50);
      lamps.dispose();
    });

    it(`has the lamps 15 m, 500 m and 2.5 km away alight in it, on ${on}, before you've gone a step, and no more alight for going nearer`, () => {
      const { lamps, map, eye, step, shown, ground } = lit(mobile);
      // three lamps along a road, and a town's worth round about
      const road = [[15, 8.2, 0], [500, 8.2, 0], [2500, 8.2, 0]], town = [...tileOfLamps(0, 1500, 900, 1), ...tileOfLamps(1500, -1200, 900, 2)];
      lamps.addGroup("street a", road.flat());
      lamps.addGroup("street b", town);
      eye.position.set(0, 1.7, 0);
      step();
      // the first frame's map is whole: every lamp as far as they're drawn, each written as strong as the others
      expect(map.lit).toBe(true);
      expect(map.stats.passes).toBe(1);
      expect(LAMPS.uLampNear.value.w).toBe(1);
      const far0 = shown(1), near0 = shown(0);
      for (const l of road) expect(far0, `the lamp ${l[0]} m off`).toContain(drawn(l)[0]);
      for (const l of road.slice(0, 2)) expect(near0, `the lamp ${l[0]} m off`).toContain(drawn(l)[0]);
      expect(far0).toEqual(drawn([...road.flat(), ...town]));
      // and each lights the road under it: the nearest as a street lamp does, the furthest still, where the map's about to end
      const under = lampPower(7.6) / 7.6 ** LAMP.decay, before = road.map(l => ground(l[0]!, 0) / under);
      expect(before[0]).toBeGreaterThan(0.9);
      expect(before[0]).toBeLessThan(1.1);
      expect(before[1]).toBeGreaterThan(0.6);
      expect(before[1]).toBeLessThan(1.1);
      expect(before[2]).toBeGreaterThan(mobile ? 0.2 : 0.6);
      // walking 15 m towards them: no new map, not a lamp more in it, and the road under each as bright as it was
      // (within a few parts in a hundred: the lamp half a kilometre off is where the fine half begins to be read)
      for (let k = 1; k <= 15; k++) { eye.position.x = k; step(); }
      expect(map.stats.passes).toBe(1);
      expect(shown(1)).toEqual(far0);
      expect(shown(0)).toEqual(near0);
      road.forEach((l, q) => expect(Math.abs(ground(l[0]!, 0) / under - before[q]!), `the lamp ${l[0]} m off`).toBeLessThan(q === 1 ? 0.04 : 0.005));
      // and on, till the map's been drawn again a few times: the same lamps in it, as strong, the far one's road never less lit
      let least = before[2]!;
      for (let k = 16; k <= 400; k++) { eye.position.x = k; step(); least = Math.min(least, ground(2500, 0) / under); }
      expect(map.stats.passes).toBeGreaterThan(3);
      expect(shown(1)).toEqual(far0);
      expect(least).toBeGreaterThan(before[2]! - 0.005);
      // (a phone's fine half has 2 m to a texel: right between four of them, the brightest spot under a lamp is a tenth short)
      expect(ground(500, 0) / under).toBeGreaterThan(0.85);
      // (and the first, 385 m behind you now, is read from the coarse half in part, where its brightest spot is spread wider)
      expect(ground(15, 0) / under).toBeGreaterThan(0.7);
      lamps.dispose();
    });

    it(`lights a street, and the ground by a gate, nearly as brightly in its coarse half as in its fine one, on ${on}`, () => {
      const { lamps, map, eye, step, ground } = lit(mobile), n = 40;
      // (a gate's pillars, a pair each; a street's lamps; each on another part of the texels)
      const gates: number[] = [], posts: number[] = [];
      for (let k = 0; k < n; k++) { const x = k * 51.7; gates.push(x, 3.4, k * 3.1, x + 2.4, 3.4, k * 3.1); posts.push(x, 8.2, 300 + k * 2.3); }
      lamps.addGroup("gates", gates, () => 0);
      lamps.addGroup("street", posts, () => 0.6);
      const light = (dx: number, z: (k: number) => number, k0: number, k1: number) => { let e = 0; for (let k = k0; k < k1; k++) e += ground(k * 51.7 + dx, z(k)); return e; };
      // the same spots, you 1200 m off and right there
      const by = [[1.2, (k: number) => k * 3.1 + 1.5], [4, (k: number) => k * 3.1], [0, (k: number) => 300 + k * 2.3], [5, (k: number) => 300 + k * 2.3]] as const;
      eye.position.set(-1200, 2, 150);
      step();
      const off = by.map(([dx, z]) => light(dx, z, 0, 5));
      eye.position.set(100, 2, 150);
      step();
      expect(map.stats.passes).toBe(2);
      const here = by.map(([dx, z]) => light(dx, z, 0, 5));
      // (a gate's was under half, and grew as you came)
      off.forEach((e, q) => { expect(e / here[q]!, `spot ${q}`).toBeGreaterThan(0.7); expect(e / here[q]!, `spot ${q}`).toBeLessThan(1.25); });
      lamps.dispose();
    });

    it(`doesn't step the light under a lamp, on ${on}, when the map moves on as you come`, () => {
      const { lamps, map, eye, step, ground } = lit(mobile);
      // a street, a lamp every 32 m on alternate sides; and a town's worth of lamps round it, so the map takes the frames it does
      const street: number[] = [], town: number[] = [];
      for (let k = -6; k <= 6; k++) street.push(k * 32, 8.2, k % 2 ? 4 : -4);
      for (let i = 0; i < 10000; i++) town.push(((i * 7919) % 6000) - 3000, 8.2, (i % 2 ? 300 : -300) + ((i * 104729) % 2500) * (i % 2 ? 1 : -1));
      lamps.addGroup("street", street);
      lamps.addGroup("town", town);
      // the road under each of the middle lamps, beside it and between two
      const spots: [number, number][] = [];
      for (let k = -3; k <= 3; k++) spots.push([k * 32, k % 2 ? 4 : -4], [k * 32 + 3, 0], [k * 32 + 16, 0]);
      // coming along it from 1300 m, fast (4 m a frame), and on past
      const was = spots.map(() => NaN);
      let worst = 0, where = 0, first = 0, least = 1e9, most = 0;
      for (let x = -1300; x <= 500; x += 4) {
        eye.position.set(x, 1.7, 0.3 * Math.sin(x / 50));
        step();
        if (x === -1200) first = map.stats.passes;
        spots.forEach(([sx, sz], q) => {
          const e = ground(sx, sz);
          if (x > -1200) { const d = Math.abs(e - was[q]!) / Math.max(e, was[q]!); if (d > worst) { worst = d; where = Math.hypot(sx - x, sz); } }
          if (q === 9) { least = Math.min(least, e); most = Math.max(most, e); }
          was[q] = e;
        });
      }
      // (the map moved on many times meanwhile; and the coarse half does show a lamp's road less bright than the fine one: there is something to step)
      expect(map.stats.passes - first).toBeGreaterThan(10);
      expect(most / least).toBeGreaterThan(1.15);
      // (as the fine half gave way round the map's middle, which goes on 80 m or more at once, this was a quarter)
      expect(worst, `${(worst * 100).toFixed(1)}% in a frame, ${where.toFixed(0)} m off`).toBeLessThan(0.03);
      lamps.dispose();
    });

    it(`reads the fine half, on ${on}, only where it has something: never by its edge, wherever you are on it`, () => {
      const o = lampMapFor(mobile, mobile ? 2600 : 3800), side = o.size * o.near, near = { x: 4000, y: -2000, z: 1 / side }, far = { x: 4000, y: -2000, z: 1 / (o.size * o.far) };
      for (let k = 0; k < 20000; k++) {
        const r = (n: number) => ((k * n) % 1000) / 1000 - 0.5;
        // (you anywhere on the fine half, even where you never are but for a moment: right at its edge)
        const ex = near.x + r(7919) * side, ez = near.y + r(104729) * side, x = near.x + r(611953) * side * 1.3, z = near.y + r(15485863) * side * 1.3;
        const [fine, coarse] = lampHalves(x, z, ex, ez, near, far), off = Math.max(Math.abs(x - near.x), Math.abs(z - near.y)) / side;
        if (off >= 0.49) expect(fine).toBe(0);
        expect(fine + coarse).toBeCloseTo(1, 6);
        // (and all of it round you, when you're where you are as a rule: within an eighth of its side of its middle)
        if (Math.hypot(ex - near.x, ez - near.y) < side / 8 && Math.hypot(x - ex, z - ez) < side * 0.24) expect(fine).toBe(1);
      }
    });

    it(`draws the whole map again, on ${on}, the frame after the graphics card has lost everything and come back`, () => {
      const { lamps, map, eye, rec, step, shown } = lit(mobile);
      const flat = [...tileOfLamps(0, 0, 900, 1), ...tileOfLamps(1000, 1000, 900, 2), ...tileOfLamps(-1000, 0, 900, 3), ...tileOfLamps(0, -2000, 900, 4)];
      lamps.addGroup("street", flat);
      eye.position.set(-20, 10, 60);
      step();
      expect(shown(1)).toEqual(drawn(flat));
      // standing where you are, nothing's drawn again
      for (let f = 0; f < 120; f++) step();
      expect(map.stats.passes).toBe(1);
      // the card loses the map (a phone does that to a page that's been away), and comes back with nothing in it
      rec.wipe();
      rec.canvas.dispatchEvent(new Event("webglcontextrestored"));
      expect(map.lit).toBe(false);
      step();
      expect(map.stats.passes).toBe(2);
      expect(map.lit).toBe(true);
      expect(LAMPS.uLampNear.value.w).toBe(1);
      expect(shown(1)).toEqual(drawn(flat));
      expect(shown(0).length).toBeGreaterThan(300);
      // and a pass that was half way through when it went isn't finished on top of nothing: all of it is drawn anew, at once
      lamps.addGroup("one more", [1500, 8.2, -700]);
      step(); step();
      expect(map.stats.passes).toBe(2);
      rec.wipe();
      rec.canvas.dispatchEvent(new Event("webglcontextrestored"));
      step();
      expect(map.stats.passes).toBe(3);
      expect(shown(1)).toEqual(drawn([...flat, 1500, 8.2, -700]));
      // the map let go of, it listens no more
      lamps.dispose();
      expect(LAMPS.uLampMap.value).toBe(null);
      rec.canvas.dispatchEvent(new Event("webglcontextrestored"));
      expect(map.lit).toBe(true);
    });
  }
});
