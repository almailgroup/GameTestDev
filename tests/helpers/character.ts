import { readFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder as Decoder } from "meshoptimizer";
import type { Body, CharacterAssets } from "../../src/engine/character/assets";
import { Character } from "../../src/engine/character/Character";
import { fromSeed, type BodyParams } from "../../src/engine/character/params";
import { readUnrealPack } from "../../src/engine/character/unrealPack";
import { SEAT_CLIP, STAND_CLIP } from "../../src/playground/drive/DriverBody";

const DIR = "public/assets/characters";
const bufOf = (b: Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

/**
 * The player's body (the mannequin) without its pictures, and its clips, read as the game reads them:
 * the ones a driver's body uses, or (`all`) every one the game starts with, to walk about.
 */
async function assets(all: boolean): Promise<CharacterAssets> {
  await Decoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": Decoder });
  const doc = await io.read(`${DIR}/body-mannequin.glb`);
  for (const t of doc.getRoot().listTextures()) t.dispose();
  for (const e of doc.getRoot().listExtensionsUsed()) if (/meshopt|texture/.test(e.extensionName)) e.dispose();
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.parseAsync(bufOf(await io.writeBinary(doc)), "");
  gltf.scene.updateMatrixWorld(true);
  let top = 0;
  gltf.scene.traverse(o => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    m.skeleton.pose();
    m.computeBoundingBox();
    top = Math.max(top, m.boundingBox!.clone().applyMatrix4(m.matrixWorld).max.y);
  });
  const marks = { neckY: 1.5, neckZ: 0, waistY: 1, kneeY: 0.5, ankleY: 0.1, armX: 0.2, elbowX: 0.45, wristX: 0.7 };
  const body: Body = { sex: "male", scene: gltf.scene, height: top, marks, material: new THREE.MeshStandardMaterial() };
  const clips = new Map<string, THREE.AnimationClip>();
  const packs = all ? ["idle", "walk-neutral", "run-neutral", "sprint", "crouch", "interactions"] : ["idle", "interactions"];
  for (const pack of packs) for (const c of await readUnrealPack(bufOf(readFileSync(`${DIR}/ue/${pack}.bin`)))) if (all || c.name === STAND_CLIP || c.name === SEAT_CLIP) clips.set(c.name, c);
  return { bodies: { female: body, male: body }, mannequin: body, clips, more: Promise.resolve(), people: null, waiting: new Set() };
}

/** the player as the game makes them */
export const PLAYER: BodyParams = { ...fromSeed(1), mannequin: true, sex: "male", height: 180, weight: 0, muscle: 0.3, shoulders: 0, legs: 0, arms: 0, head: 0 };

export const playerAssets = (): Promise<CharacterAssets> => assets(true);

/** The player's body, standing. */
export async function player(): Promise<Character> {
  const c = new Character(await assets(false), PLAYER);
  c.play(STAND_CLIP, 0);
  c.update(1 / 60);
  c.root.updateMatrixWorld(true);
  return c;
}
