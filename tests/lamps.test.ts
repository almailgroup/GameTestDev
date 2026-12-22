import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { Kit } from "../src/world/kit/Kit";
import { highwayLamp, streetLamp } from "../src/world/kit/lib/props";
import "../src/world/env/fog3d";
import { LAMP, LAMPS, lampLightAt, lampPower, lampReach, lampWrites } from "../src/world/env/lampMap";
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

/** what the map holds `at` (x, z), of some lamps: [x, z, height above the ground, the ground's] */
function texel(lamps: [number, number, number, number][], x: number, z: number): [number, number, number, number] {
  const s: [number, number, number, number] = [0, 0, 0, 0];
  for (const [lx, lz, h, g] of lamps) {
    const e = lampWrites(lampPower(h), lampReach(h), Math.hypot(lx - x, lz - z));
    s[0] += (lx - x) * e; s[1] += (lz - z) * e; s[2] += e; s[3] += (g + h) * e;
  }
  return s;
}

describe("the map of the lamps' light", () => {
  it("lights the road, the cars and the walls by a lamp as a real light there would", () => {
    // (on a hill 80 m up; at the lamp's foot, across the road, on a car's roof, up a wall)
    for (const [r, up] of [[0, 0], [4, 0], [9, 0], [14, 0], [5, 1.5], [8, 3], [6, 5.5]] as const) {
      const s = texel([[10, 20, 7.6, 80]], 10 - r, 20), l = lampLightAt(s, 80 + up), d = Math.hypot(r, 7.6 - up);
      expect(l.to[0]).toBeCloseTo(r, 4);
      expect(l.to[1]).toBeCloseTo(7.6 - up, 4);
      expect(l.to[2]).toBeCloseTo(0, 4);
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
    const street: [number, number, number, number][] = [];
    for (let k = -4; k <= 4; k++) street.push([k * 32, k % 2 ? 4 : -4, 7.6, 0]);
    const on = (x: number, z: number, n: [number, number, number], y = 0) => {
      const l = lampLightAt(texel(street, x, z), y), d = Math.hypot(...l.to);
      return l.e * Math.max(0, (l.to[0] * n[0] + l.to[1] * n[1] + l.to[2] * n[2]) / d);
    };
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

  it("is read by every lit material, and no light in the scene has to be worked out for it", () => {
    const scene = new THREE.Scene();
    new NightLights(scene, { range: 3800, map: null });
    scene.traverse(o => expect((o as THREE.Light).isLight).toBeFalsy());
    expect(THREE.ShaderChunk.lights_fragment_begin).toContain("lampMapAt( lampP.xz )");
    expect(THREE.ShaderChunk.lights_pars_begin).toContain("uniform sampler2D uLampMap");
    for (const M of [THREE.MeshStandardMaterial, THREE.MeshLambertMaterial, THREE.MeshPhongMaterial, THREE.MeshPhysicalMaterial]) {
      const m = new M(), sh = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: "", fragmentShader: "" };
      m.onBeforeCompile(sh as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
      expect(sh.uniforms.uLampMap).toBe(LAMPS.uLampMap);
      expect(sh.uniforms.uLampNear).toBe(LAMPS.uLampNear);
    }
  });
});
