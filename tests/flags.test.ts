import { beforeEach, describe, expect, it } from "vitest";
import * as THREE from "three";
import { Kit } from "../src/world/kit/Kit";
import { flagpole } from "../src/world/kit/lib/props";
import { clearFlags, FLAG_SPOTS } from "../src/world/env/flagSpots";
import { FLAG_WAVE, Flags } from "../src/world/env/Flags";

const camera = (x: number, y: number, z: number, at: THREE.Vector3): THREE.PerspectiveCamera => {
  const c = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 5000);
  c.position.set(x, y, z);
  c.lookAt(at);
  c.updateMatrixWorld(true);
  return c;
};

describe("the waving flags", () => {
  beforeEach(() => clearFlags());

  it("a flagpole writes its flag down where it stands, and draws no cloth of its own", () => {
    const k = new Kit("test");
    k.place(100, 2, -40, Math.PI / 2, () => k.place(0, 0, 5, 0, () => flagpole(k, 12)));
    const g = k.build();
    expect(FLAG_SPOTS.list).toHaveLength(1);
    const f = FLAG_SPOTS.list[0]!;
    // (the inner frame's 5 m along +z, turned a quarter: 5 m along +x in the world)
    expect(f.x).toBeCloseTo(105, 5);
    expect(f.z).toBeCloseTo(-40, 5);
    expect(f.y).toBeCloseTo(2 + 12 - 0.15, 5);
    expect(f.len).toBeCloseTo(3.6, 5);
    expect(f.owner).toBe(g);
    // (just the pole, its foot and its ball: a handful of triangles, not a flag of quads)
    expect(k.triangles).toBeLessThan(80);
  });

  it("draws the flags near the eye, flying downwind, and not the far ones or those hidden", () => {
    const scene = new THREE.Scene(), owner = new THREE.Group();
    scene.add(owner);
    const settings = { wind: 3.5, gusts: 0.4, direction: 90 };
    const near = { x: 0, y: 10, z: -30, off: 0.1, len: 3.6, owner };
    FLAG_SPOTS.list.push(near, { x: 0, y: 10, z: -3000, off: 0.1, len: 3.6, owner });
    const flags = new Flags(scene, settings, { range: 200, max: 8 });
    const cam = camera(0, 5, 0, new THREE.Vector3(0, 10, -30));
    flags.update(cam, 1 / 60);
    expect(flags.mesh.count).toBe(1);
    // (90°: the wind blows north, -z; the flag's fly runs that way from the pole)
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    flags.mesh.getMatrixAt(0, m);
    m.decompose(p, q, s);
    const fly = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    expect(fly.z).toBeCloseTo(-1, 5);
    expect(p.z).toBeCloseTo(-30.1, 5);
    expect(s.x).toBeCloseTo(3.6, 5);
    // (the shader's wind is the settings')
    expect(FLAG_WAVE.uFlagWind.value).toBe(3.5);
    // (hidden with its builder's group)
    owner.visible = false;
    flags.update(cam, 1 / 60);
    expect(flags.mesh.count).toBe(0);
    owner.visible = true;
    // (behind the eye: not drawn)
    flags.update(camera(0, 5, 0, new THREE.Vector3(0, 5, 30)), 1 / 60);
    expect(flags.mesh.count).toBe(0);
    flags.dispose();
  });

  it("at most `max` at once: the nearest", () => {
    const scene = new THREE.Scene();
    for (let i = 0; i < 20; i++) FLAG_SPOTS.list.push({ x: (i % 2 ? 1 : -1) * 2, y: 8, z: -10 - i * 10, off: 0.05, len: 2.4, owner: null });
    const flags = new Flags(scene, { wind: 2, gusts: 0, direction: 0 }, { range: 200, max: 5 });
    flags.update(camera(0, 6, 0, new THREE.Vector3(0, 6, -100)), 1 / 60);
    expect(flags.mesh.count).toBe(5);
    const m = new THREE.Matrix4(), p = new THREE.Vector3();
    for (let i = 0; i < 5; i++) {
      flags.mesh.getMatrixAt(i, m);
      p.setFromMatrixPosition(m);
      expect(p.z).toBeGreaterThan(-55);
    }
    flags.dispose();
  });
});
