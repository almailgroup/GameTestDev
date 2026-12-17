import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { addBodyShapes } from "./bodyShapes";
import type { Landmarks } from "./outfit";
import type { Sex } from "./params";

/**
 * The character files, loaded once: the two bodies (one skeleton) and every animation clip.
 * Made by tools/build-characters.mjs from Quaternius's CC0 packs (see ASSETS.md), plus any clips
 * tools/import-mixamo.mjs made from Mixamo downloads (mixamo.glb).
 */

export interface Body {
  sex: Sex;
  scene: THREE.Group;
  /** standing height of the model as made, metres */
  height: number;
  marks: Landmarks;
}

export interface CharacterAssets {
  bodies: Record<Sex, Body>;
  clips: Map<string, THREE.AnimationClip>;
}

const url = (f: string) => `${import.meta.env.BASE_URL}assets/characters/${f}`;

/** Where the body's landmarks are in its resting pose, in the mesh's own coordinates. */
function landmarks(mesh: THREE.SkinnedMesh): Landmarks {
  const inv = mesh.bindMatrix.clone().invert();
  const at = (name: string) => {
    const i = mesh.skeleton.bones.findIndex(b => b.name === name);
    if (i < 0) throw new Error(`the body has no ${name} bone`);
    return new THREE.Vector3().setFromMatrixPosition(mesh.skeleton.boneInverses[i]!.clone().invert()).applyMatrix4(inv);
  };
  return {
    neckY: at("neck_01").y - 0.005,
    neckZ: at("neck_01").z,
    waistY: at("spine_01").y + 0.01,
    kneeY: at("calf_l").y,
    ankleY: at("foot_l").y,
    armX: Math.abs(at("upperarm_l").x) - 0.01,
    elbowX: Math.abs(at("lowerarm_l").x),
    wristX: Math.abs(at("hand_l").x),
  };
}

async function body(loader: GLTFLoader, sex: Sex, file: string): Promise<Body> {
  const gltf = await loader.loadAsync(url(file));
  const meshes: THREE.SkinnedMesh[] = [];
  gltf.scene.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh); });
  if (!meshes.length) throw new Error(`${file} has no body`);
  gltf.scene.updateMatrixWorld(true);
  for (const m of meshes) addBodyShapes(m);
  // height is the top of the skinned body in its bind pose (raw vertex bounds can sit above it)
  let top = 0;
  for (const m of meshes) {
    m.skeleton.pose();
    m.computeBoundingBox();
    top = Math.max(top, m.boundingBox!.clone().applyMatrix4(m.matrixWorld).max.y);
  }
  return { sex, scene: gltf.scene, height: top, marks: landmarks(meshes[0]!) };
}

let loading: Promise<CharacterAssets> | null = null;

export function loadCharacters(): Promise<CharacterAssets> {
  loading ??= (async () => {
    const loader = new GLTFLoader();
    const [female, male, anims, mixamo] = await Promise.all([
      body(loader, "female", "body-female.glb"),
      body(loader, "male", "body-male.glb"),
      loader.loadAsync(url("animations.glb")),
      // clips moved over from Mixamo by tools/import-mixamo.mjs (optional: the game runs without them)
      loader.loadAsync(url("mixamo.glb")).catch(() => null),
    ]);
    const clips = new Map(anims.animations.map(c => [c.name, c]));
    for (const c of mixamo?.animations ?? []) clips.set(c.name, c);
    return { bodies: { female, male }, clips };
  })();
  return loading;
}
