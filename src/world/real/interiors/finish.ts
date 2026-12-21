/** An opened building's arrays (build.ts) made into meshes: the outside walls in the buildings' own material, the rooms, the glass. */
import * as THREE from "three";
import { facadeMaterial } from "../blocks/material";
import { geometryOf } from "../blocks/mesh";
import type { BuiltStorey } from "./build";
import type { InteriorArrays } from "./mesher";
import { paneMaterial, roomMaterial } from "./material";

export function roomGeometry(a: InteriorArrays): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(a.pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(a.nor, 3, true));
  g.setAttribute("color", new THREE.BufferAttribute(a.col, 3, true));
  g.setAttribute("aUv", new THREE.BufferAttribute(a.uv, 2));
  g.setAttribute("aSurf", new THREE.BufferAttribute(a.surf, 4));
  g.setAttribute("aLit", new THREE.BufferAttribute(a.lit, 4, true));
  g.setIndex(new THREE.BufferAttribute(a.idx, 1));
  const b = a.box;
  g.boundingBox = new THREE.Box3(new THREE.Vector3(b[0], b[1], b[2]), new THREE.Vector3(b[3], b[4], b[5]));
  g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
  return g;
}

export interface StoreyMeshes { group: THREE.Group; triangles: number; dispose(): void }

/** a storey's meshes, in the tile's coordinates; `slot`: whose room material */
export function storeyMeshes(b: BuiltStorey, slot: number): StoreyMeshes {
  const group = new THREE.Group(), geos: THREE.BufferGeometry[] = [];
  let triangles = 0;
  const add = (g: THREE.BufferGeometry, m: THREE.Material, name: string, cast: boolean, order = 0) => {
    const e = new THREE.Mesh(g, m);
    e.name = name; e.castShadow = cast; e.receiveShadow = true; e.renderOrder = order;
    e.matrixAutoUpdate = false;
    geos.push(g); group.add(e);
    triangles += g.index!.count / 3;
  };
  if (b.outer) add(geometryOf(b.outer), facadeMaterial(), `storey ${b.s} walls`, true);
  // (the rooms cast no shadow of their own: the walls round them do; the sun through a window lies on the floor as it should)
  if (b.inner) add(roomGeometry(b.inner), roomMaterial(slot), `storey ${b.s} rooms`, false);
  if (b.glass) add(roomGeometry(b.glass), paneMaterial(), `storey ${b.s} glass`, false, 1);
  return { group, triangles, dispose: () => { for (const g of geos) g.dispose(); group.removeFromParent(); } };
}
