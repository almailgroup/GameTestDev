import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { PeopleKit, Sexed } from "./kit";

/** A skeleton ready for the kit's pieces: the game's bones, moved to where this body's joints are. */
export interface KitBody {
  /** holds the bones and one skinned mesh (without a shape yet: each person's own is put on it) */
  scene: THREE.Group;
  /** standing height, m */
  height: number;
}

/**
 * The kit's man or woman, from the game's own skeleton (`from`: a body's scene). Every bone keeps its
 * name, parent and turn at rest, so every clip plays on it; the places are the kit's.
 */
export function standKit(kit: PeopleKit, sex: Sexed, from: THREE.Object3D): KitBody {
  const scene = cloneSkinned(from) as THREE.Group;
  const old: THREE.SkinnedMesh[] = [];
  const bones = new Map<string, THREE.Bone>();
  scene.traverse(o => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) old.push(o as THREE.SkinnedMesh);
    if ((o as THREE.Bone).isBone) bones.set(o.name, o as THREE.Bone);
  });
  const first = old[0]!;
  const { bones: names, skeletons } = kit.header;
  const at = skeletons[sex];
  // each bone's turn at rest, from the skeleton it came with; its place, the kit's (in the mesh's own space)
  const rest = new Map(first.skeleton.bones.map((b, i) => {
    const m = first.skeleton.boneInverses[i]!.clone().invert();
    return [b.name, new THREE.Quaternion().setFromRotationMatrix(m)] as const;
  }));
  const where = new Map(names.map((n, i) => [n, new THREE.Matrix4().compose(new THREE.Vector3(...at.p[i]!), rest.get(n)!, new THREE.Vector3(1, 1, 1))] as const));
  const list = names.map(n => bones.get(n)!);
  const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  for (const b of list) {
    const parent = b.parent && where.get(b.parent.name);
    if (!parent) continue; // (the root stays)
    parent.clone().invert().multiply(where.get(b.name)!).decompose(p, q, s);
    b.position.copy(p);
    b.quaternion.copy(q);
  }
  const mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial());
  mesh.name = `person_${sex}`;
  mesh.position.copy(first.position);
  mesh.quaternion.copy(first.quaternion);
  mesh.scale.copy(first.scale);
  first.parent!.add(mesh);
  for (const m of old) m.removeFromParent();
  mesh.bind(new THREE.Skeleton(list, names.map(n => where.get(n)!.clone().invert())), new THREE.Matrix4());
  scene.updateMatrixWorld(true);
  return { scene, height: at.height };
}
