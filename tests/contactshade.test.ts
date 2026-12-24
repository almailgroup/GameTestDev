import { describe, expect, test } from "vitest";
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
});
