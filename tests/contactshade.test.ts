import { describe, expect, test, vi } from "vitest";
import * as THREE from "three";
import { ENV } from "../src/world/env/shared";
import { ContactShade, contactShade, skyShare } from "../src/playground/crowd/ContactShade";

const stander = (x: number, z: number, away = false) => { const root = new THREE.Object3D(); root.position.set(x, 0.3, z); return { c: { root }, away }; };

describe("the shade under people's feet", () => {
  test("is one draw for everybody on foot within sight, and nobody else", () => {
    const scene = new THREE.Scene(), shade = new ContactShade(scene);
    const hidden = stander(3, 0);
    hidden.c.root.visible = false;
    shade.update([stander(0, 0), stander(2, 1), stander(1, 1, true), hidden, stander(300, 0)], new THREE.Vector3(0, 1.6, -4));
    // (one mesh in the scene, whatever the number of people: the away one, the hidden one and the far one aren't in it)
    expect(scene.children).toEqual([shade.mesh]);
    expect(shade.mesh.count).toBe(2);
    const m = new THREE.Matrix4(), p = new THREE.Vector3();
    shade.mesh.getMatrixAt(1, m);
    p.setFromMatrixPosition(m);
    // (on the ground they stand on, a hair over it)
    expect(p.x).toBe(2);
    expect(p.y).toBeGreaterThan(0.3);
    expect(p.y).toBeLessThan(0.32);
    // (never writes depth, never fogged to the haze's colour, and is drawn before glass)
    const mat = shade.mesh.material as THREE.ShadowMaterial;
    expect(mat.depthWrite).toBe(false);
    expect(mat.fog).toBe(false);
    expect(shade.mesh.renderOrder).toBeLessThan(0);
    expect(shade.mesh.castShadow).toBe(false);
  });

  test("fades out with distance, and the player's joins the crowd's only on foot", () => {
    const scene = new THREE.Scene(), shade = contactShade(scene);
    expect(contactShade(scene)).toBe(shade);
    let onFoot = true;
    const me = new THREE.Object3D();
    shade.others.push({ root: me, onFoot: () => onFoot });
    const eye = new THREE.Vector3(0, 1.6, 0), k = shade.mesh.geometry.getAttribute("aStrength").array;
    shade.update([stander(0, 5), stander(0, 38), stander(0, 44.9)], eye);
    expect(shade.mesh.count).toBe(4);
    expect(k[0]).toBe(1);
    expect(k[1]).toBeGreaterThan(0.2);
    expect(k[1]).toBeLessThan(0.8);
    expect(k[2]).toBeLessThan(0.01);
    onFoot = false;
    shade.update([stander(0, 5)], eye);
    expect(shade.mesh.count).toBe(1);
  });

  test("is faint where the sun is most of the light and whole where there's only the sky", () => {
    const was = { col: ENV.lightCol.value.clone(), sky: ENV.lightSky.value.clone(), dir: ENV.lightDir.value.clone() };
    // (mid-afternoon: a sun of 2.7 at 50 degrees, a sky of 1.1; both as shared.ts has them, over pi)
    ENV.lightCol.value.setScalar(2.7 / Math.PI);
    ENV.lightSky.value.setScalar(1.1 * 0.85 / Math.PI);
    ENV.lightDir.value.set(0.5, Math.sin(50 * Math.PI / 180), 0.4);
    const day = skyShare();
    expect(day).toBeGreaterThan(0.2);
    expect(day).toBeLessThan(0.45);
    // (night: a faint moon)
    ENV.lightCol.value.setScalar(0.05 / Math.PI);
    ENV.lightSky.value.setScalar(0.2 / Math.PI);
    expect(skyShare()).toBeGreaterThan(0.75);
    ENV.lightCol.value.setScalar(0);
    ENV.lightSky.value.setScalar(0);
    expect(skyShare()).toBe(1);
    ENV.lightCol.value.copy(was.col); ENV.lightSky.value.copy(was.sky); ENV.lightDir.value.copy(was.dir);
  });

  test("takes nothing from the game's dice when it's made, in the middle of a game", () => {
    // (three.js names what it makes with Math.random; a crowd's seeded day was changed by it: tests/crowdways.test.ts)
    const dice = vi.spyOn(Math, "random");
    const scene = new THREE.Scene(), one = stander(0, 0), before = dice.mock.calls.length;
    contactShade(scene).update([one], new THREE.Vector3(0, 1.6, -4));
    expect(dice.mock.calls.length).toBe(before);
    // (and the dice are the game's own again)
    expect(Math.random).toBe(dice);
    dice.mockRestore();
    // (two of them are still told apart)
    expect(contactShade(new THREE.Scene()).mesh.uuid).not.toBe(contactShade(scene).mesh.uuid);
  });

  test("with more people than patches, the nearest have them", () => {
    const scene = new THREE.Scene(), shade = new ContactShade(scene), eye = new THREE.Vector3(0, 1.6, 0);
    // (ninety in a row, the furthest first: 44 m down to 0.5 m)
    const row = Array.from({ length: 90 }, (_, i) => stander(0, 44 - i * 0.49));
    shade.update(row, eye);
    expect(shade.mesh.count).toBe(64);
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), zs: number[] = [];
    for (let i = 0; i < 64; i++) { shade.mesh.getMatrixAt(i, m); zs.push(p.setFromMatrixPosition(m).z); }
    zs.sort((a, b) => a - b);
    expect(zs[0]).toBeCloseTo(44 - 89 * 0.49, 5);
    expect(zs[63]).toBeCloseTo(44 - 26 * 0.49, 5);
    expect(new Set(zs.map(z => z.toFixed(3))).size).toBe(64);
  });

  test("under somebody in the air the patch stays on the ground, fainter the higher they are", () => {
    const scene = new THREE.Scene(), shade = new ContactShade(scene), eye = new THREE.Vector3(0, 1.6, -3);
    const me = new THREE.Object3D();
    let up = 0;
    shade.others.push({ root: me, onFoot: () => true, up: () => up });
    const k = shade.mesh.geometry.getAttribute("aStrength").array, m = new THREE.Matrix4(), p = new THREE.Vector3();
    const at = (y: number, off: number) => { me.position.set(0, y, 0); up = off; shade.update([], eye); shade.mesh.getMatrixAt(0, m); return { y: p.setFromMatrixPosition(m).y, k: k[0]! }; };
    const stood = at(2, 0), jumped = at(2.7, 0.7), fell = at(6, 4);
    expect(stood.k).toBe(1);
    expect(jumped.y).toBeCloseTo(stood.y, 5);
    expect(jumped.k).toBeLessThan(0.8);
    expect(jumped.k).toBeGreaterThan(0.3);
    expect(fell.k).toBe(0);
  });
});
