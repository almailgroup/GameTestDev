import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { Kit } from "../src/world/kit/Kit";
import { highwayLamp, streetLamp } from "../src/world/kit/lib/props";
import "../src/world/env/fog3d";
import { LAMP, LAMPS, lampLightAt, lampOn, lampPower, lampReach, lampWrites, lampWritesLow, type LampTexel } from "../src/world/env/lampMap";
import { NightLights } from "../src/world/env/NightLights";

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
});

/** three.js's own point light: its strength `d` off (a street lamp's: 150 cd, 1/d^1.7) */
const pointLight = (power: number, d: number) => power / Math.pow(d, LAMP.decay);

/** lamps: [x, z, height above the ground, the ground's] */
type Lamps = [number, number, number, number][];

/** what the map holds `at` (x, z), of some lamps */
function texel(lamps: Lamps, x: number, z: number): LampTexel {
  const s = [0, 0, 0, 0, 0] as [number, number, number, number, number];
  for (const [lx, lz, h, g] of lamps) {
    const r = Math.hypot(lx - x, lz - z), e = lampWrites(lampPower(h), lampReach(h), r);
    s[0] += (lx - x) * e; s[1] += (lz - z) * e; s[2] += e; s[3] += (g + h) * e; s[4] += lampWritesLow(e, r);
  }
  return s;
}

/** what real lights where the lamps are put on a face at (x, y, z) whose normal is `n`, one by one (as far as each reaches) */
function real(lamps: Lamps, x: number, y: number, z: number, n: readonly [number, number, number]): number {
  let sum = 0;
  for (const [lx, lz, h, g] of lamps) {
    const dx = lx - x, dy = g + h - y, dz = lz - z, d = Math.hypot(dx, dy, dz), q = (Math.hypot(dx, dz) / lampReach(h)) ** 2;
    if (q < 1) sum += pointLight(lampPower(h), d) * (1 - q * q) ** 2 * Math.max(0, (dx * n[0] + dy * n[1] + dz * n[2]) / d);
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
    const under = (h: number) => lampLightAt(texel([[0, 0, h, 0]], 0, 0), 0).e;
    expect(under(3) / pointLight(150 * (3 / 7.9) ** 2.5, 3)).toBeCloseTo(1, 1);
    // (a gate lamp 2.2 m up, the wall a metre beside it: villa walls are near white, and at 0.57 of what the road gets under a street lamp they glared)
    const wall = lampLightAt(texel([[0, 0, 2.2, 0]], 1, 0), 1.6).e / under(7.9);
    expect(wall).toBeLessThan(0.4);
    expect(wall).toBeGreaterThan(0.15);
    expect(under(30) / under(7.9)).toBeCloseTo(1, 1);
    expect(lampReach(30)).toBeGreaterThan(80);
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
    expect(on(0, 14, [0, 0, 1], 2)).toBe(0);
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
    // a lorry's side that faces a lamp isn't dark (it was black: the two rows' light came out as one lamp's from above)
    for (const [x, z, nx] of [[1.25, 0.3, 1], [-1.25, 0.3, -1], [2.75, 6, -1], [0.9, 36, 1]] as const) {
      const k = mapped(rows, x, 2.4, z, [nx, 0, 0]) / real(rows, x, 2.4, z, [nx, 0, 0]);
      expect(k, `a side at ${x}, ${z}`).toBeGreaterThan(0.6);
      expect(k, `a side at ${x}, ${z}`).toBeLessThan(1.6);
    }
    // and its back, between the pairs
    const back = mapped(rows, 0, 2.4, 18, [0, 0, 1]) / real(rows, 0, 2.4, 18, [0, 0, 1]);
    expect(back).toBeGreaterThan(0.6);
    expect(back).toBeLessThan(1.6);
    // a flyover's deck between two lamps of the road below, their heads just over it: no glaring patch
    const deck: Lamps = [[-5.3, 0, 7.6, 0], [5.4, 2, 7.6, 0]];
    for (const x of [-2, 0, 2]) {
      const k = mapped(deck, x, 6.7, 1, UP) / real(deck, x, 6.7, 1, UP);
      expect(k, `the deck ${x} m off its middle`).toBeGreaterThan(0.7);
      expect(k, `the deck ${x} m off its middle`).toBeLessThan(1.5);
      expect(mapped(deck, x, 6.7, 1, UP)).toBeLessThan(under);
    }
  });

  it("is read by every lit material, and no light in the scene has to be worked out for it", () => {
    const scene = new THREE.Scene();
    new NightLights(scene, { range: 3800, map: null });
    scene.traverse(o => expect((o as THREE.Light).isLight).toBeFalsy());
    expect(THREE.ShaderChunk.lights_fragment_begin).toContain("lampMapAt( lampP.xz, lampLow )");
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
