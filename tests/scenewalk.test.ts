import * as THREE from "three";
import { describe, expect, it } from "vitest";
import "../src/world/env/darkLights";
import { walkShown } from "../src/engine/core/sceneWalk";

/** Where the scene's things are, worked out before each picture (engine/core/sceneWalk.ts). */
const at = (o: THREE.Object3D) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).toArray();

describe("the walk over the scene", () => {
  it("puts everything shown where three.js would", () => {
    const make = () => {
      const scene = new THREE.Scene(), a = new THREE.Group(), b = new THREE.Mesh(), c = new THREE.Object3D(), cam = new THREE.PerspectiveCamera();
      a.position.set(1, 2, 3); a.rotation.y = 0.4; a.scale.setScalar(2);
      b.position.set(4, 0, 0); b.rotation.x = 1;
      // (one put by its matrix, and never told)
      c.matrixAutoUpdate = false; c.matrix.makeTranslation(0, 5, 0);
      cam.position.set(0, 1, 0);
      scene.add(a); a.add(b); b.add(c); b.add(cam);
      return { scene, all: [a, b, c, cam], cam };
    };
    const his = make(), mine = make();
    walkShown(mine.scene);
    for (let k = 0; k < 2; k++) {
      his.scene.updateMatrixWorld(); mine.scene.updateMatrixWorld();
      mine.all.forEach((o, i) => o.matrixWorld.elements.forEach((v, j) => expect(v).toBeCloseTo(his.all[i]!.matrixWorld.elements[j]!, 10)));
      mine.cam.matrixWorldInverse.elements.forEach((v, j) => expect(v).toBeCloseTo(his.cam.matrixWorldInverse.elements[j]!, 10));
      his.all[0]!.position.x = mine.all[0]!.position.x = 9;
    }
  });

  it("leaves what's hidden, and puts it right as soon as it shows", () => {
    const scene = new THREE.Scene(), room = new THREE.Group(), chair = new THREE.Object3D(), cup = new THREE.Object3D();
    cup.matrixAutoUpdate = false; cup.matrix.makeTranslation(0, 1, 0);
    scene.add(room); room.add(chair); chair.add(cup);
    walkShown(scene);
    scene.updateMatrixWorld();
    expect(at(cup)).toEqual([0, 1, 0]);
    room.visible = false;
    room.position.x = 5; chair.position.z = 2;
    scene.updateMatrixWorld();
    expect(at(cup)).toEqual([0, 1, 0]);
    // (asked for, it's right)
    expect(chair.getWorldPosition(new THREE.Vector3()).toArray()).toEqual([5, 0, 2]);
    room.visible = true;
    scene.updateMatrixWorld();
    expect(at(cup)).toEqual([5, 1, 2]);
  });
});

describe("the light code", () => {
  it("skips a lamp whose light is nothing where it's looked at", () => {
    const s = THREE.ShaderChunk.lights_fragment_begin, all = s.match(/RE_Direct\( directLight/g)!.length;
    expect(all).toBeGreaterThanOrEqual(3);
    expect(s.match(/if \( directLight\.visible \) RE_Direct\( directLight/g)).toHaveLength(all);
  });
});
