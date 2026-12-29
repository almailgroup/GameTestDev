import { readFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { CharacterAssets } from "../../src/engine/character/assets";
import { PeopleKit } from "../../src/engine/character/people/kit";
import { kitHas } from "../../src/engine/character/people/look";
import { standKit } from "../../src/engine/character/people/stand";
import { readUnrealPack } from "../../src/engine/character/unrealPack";

const dir = "public/assets/characters/";
const buf = (f: string) => { const b = readFileSync(dir + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };

/** People as they are in the game (the kit's bodies, clothes and clips), without their pictures; `lite`: a phone's. */
export async function kitAssets(lite = false, packs = ["idle", "interactions"]): Promise<CharacterAssets> {
  await MeshoptDecoder.ready;
  const scene = (await new GLTFLoader().parseAsync(buf("body-male.glb"), "")).scene, clips = new Map<string, THREE.AnimationClip>();
  for (const g of packs) for (const c of await readUnrealPack(buf(`ue/${g}.bin`))) clips.set(c.name, c);
  const blank = new THREE.Texture(), kit = PeopleKit.read(buf(`people/people${lite ? "-lite" : ""}.bin`), { colour: blank, normal: blank, mask: blank });
  // (as in the game: without this everybody wears the plainer pieces the newer ones stand in for)
  kitHas(n => kit.wears(n));
  const body = { sex: "male" as const, scene, height: 1.8, marks: { neckY: 1.5, neckZ: 0, waistY: 1, kneeY: 0.5, ankleY: 0.1, armX: 0.2, elbowX: 0.45, wristX: 0.7 }, material: new THREE.MeshStandardMaterial() };
  return {
    bodies: { male: body, female: { ...body, sex: "female" } }, mannequin: null, clips, more: Promise.resolve(), waiting: new Set(),
    people: { kit, finest: lite ? 1 : 0, m: standKit(kit, "m", scene), f: standKit(kit, "f", scene) },
  } as CharacterAssets;
}
