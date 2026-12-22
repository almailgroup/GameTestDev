/**
 * Real-size Kuwait's buildings: a tile's meshes, made from what draw.ts drew (here, or in a worker):
 * the joined mesh (the facade material) and the small things, instanced (the Kit's material).
 */
import * as THREE from "three";
import { Kit } from "../../kit/Kit";
import { TILE } from "../geo";
import type { BlockBuild } from "../blocks";
import { INST_KINDS, type BlockArrays, type InstKind } from "./draw";
import { facadeMaterial, propMaterial } from "./material";
import { geometryOf } from "./mesh";
import { drawParts } from "./parts";

const STEEL = "#5a6066";
let instGeo: Record<InstKind, THREE.BufferGeometry> | null = null;
let instTris: Record<InstKind, number> | null = null;

/** the small things' shapes (made once) */
function instGeometries(): Record<InstKind, THREE.BufferGeometry> {
  if (instGeo) return instGeo;
  const TANK = "#f3f1e8", PALM = "#5f7d45", PALM2 = "#6f8a4e", TRUNK = "#8a6f4d";
  instGeo = {
    // a white fibreglass water tank (unit: 1.2 m across, 1.5 m high)
    tank: Kit.geometry(k => { k.cyl(0, 0, 0, 0.6, 1.35, TANK, { seg: 6, caps: false, smooth: true }); k.cyl(0, 1.35, 0, 0.6, 0.16, "#e2e0d6", { seg: 6, top: 0.25, caps: false }); }),
    // a split-unit AC condenser
    ac: Kit.geometry(k => { k.box(0, 0, 0, 0.85, 0.6, 0.34, "#e3e1d8"); k.quad([-0.35, 0.08, 0.171], [0.11, 0.08, 0.171], [0.11, 0.54, 0.171], [-0.35, 0.54, 0.171], "#4b5055"); }),
    // a satellite dish on a stub
    dish: Kit.geometry(k => {
      k.quad([-0.04, 0, 0], [0.04, 0, 0], [0.04, 0.7, 0], [-0.04, 0.7, 0], STEEL, { both: true });
      const c = Math.cos(0.7), s = Math.sin(0.7), r = 0.55;
      const p = (i: number): [number, number, number] => { const a = i * Math.PI / 3, u = Math.cos(a) * r, v = Math.sin(a) * r; return [u, 0.75 + v * c, 0.1 - v * s]; };
      for (let i = 1; i < 5; i++) k.tri(p(0), p(i), p(i + 1), "#dcdcd6", { both: true });
    }),
    // a date palm (unit: 1 m to the crown; scaled per instance)
    palm: Kit.geometry(k => {
      k.cyl(0, 0, 0, 0.032, 1, TRUNK, { seg: 4, top: 0.021, caps: false });
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3 + 0.3, c = Math.cos(a), s = Math.sin(a), up = i % 2 ? 0.1 : 0.04, len = 0.36;
        k.quad([0, 0.99, 0], [c * len * 0.5 + s * 0.06, 1 + up, s * len * 0.5 - c * 0.06], [c * len, 0.9 + up * 0.5, s * len],
          [c * len * 0.5 - s * 0.06, 1 + up, s * len * 0.5 + c * 0.06], i % 2 ? PALM : PALM2, { both: true });
      }
    }),
    // a garden tree showing over a wall (unit: 1 m high)
    tree: Kit.geometry(k => { k.cyl(0, 0, 0, 0.05, 0.45, TRUNK, { seg: 4, caps: false }); k.ball(0, 0.62, 0, 0.42, "#6f8a4e", { seg: 6, squash: 0.8 }); }),
  };
  instTris = {} as Record<InstKind, number>;
  for (const kd of INST_KINDS) { const g = instGeo[kd]; instTris[kd] = (g.index ? g.index.count : g.getAttribute("position").count) / 3; }
  return instGeo;
}

const _o = new THREE.Object3D();

/** once a tile's buildings are on the graphics card, let go of this side's copy of them (all but the index, that opening a building changes: RealWorld.setOpen): on a phone the two together are most of what a town takes. (If the card loses everything they're drawn again: RealWorld.lostDrawing.) */
export function keepOneCopy(b: BlockBuild): void {
  const m = b.group.getObjectByName("buildings") as THREE.Mesh | undefined;
  if (m) for (const a of Object.values(m.geometry.attributes)) (a as THREE.BufferAttribute).onUpload(function (this: THREE.BufferAttribute) { (this as { array: unknown }).array = null; });
}

/** a tile's meshes (placed at its corner) from its drawn arrays; they're taken as they are, not copied */
export function finishBlocks(a: BlockArrays): BlockBuild {
  const group = new THREE.Group();
  group.name = `blocks ${a.i}_${a.j} lod${a.lod}`;
  group.position.set(a.i * TILE, 0, a.j * TILE);
  const geos: THREE.BufferGeometry[] = [];
  let triangles = 0;
  if (a.mesh) {
    const geo = geometryOf(a.mesh);
    const m = new THREE.Mesh(geo, facadeMaterial());
    m.castShadow = a.lod < 2;
    m.receiveShadow = true;
    m.name = "buildings";
    if (a.mesh.parts) drawParts(m, a.mesh.parts);
    group.add(m);
    geos.push(geo);
    triangles += a.triangles;
  }
  // (nothing here may hold on to `a`: its mesh's arrays are let go of once they're on the graphics card, see keepOneCopy)
  const inst = a.inst, solids = { boxes: a.boxes, tris: a.tris }, spots = a.spots, kinds = INST_KINDS.filter(k => inst[k]?.length);
  if (kinds.length) {
    const ig = instGeometries(), mat = propMaterial(), o = _o;
    for (const kd of kinds) {
      const v = inst[kd]!, n = v.length / 6;
      const im = new THREE.InstancedMesh(ig[kd], mat, n);
      for (let k = 0; k < n; k++) {
        o.position.set(v[k * 6]!, v[k * 6 + 1]!, v[k * 6 + 2]!);
        o.rotation.set(0, v[k * 6 + 3]!, 0);
        o.scale.set(v[k * 6 + 4]!, v[k * 6 + 5]!, v[k * 6 + 4]!);
        o.updateMatrix();
        im.setMatrixAt(k, o.matrix);
      }
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      im.castShadow = kd === "palm" || kd === "tree";
      im.receiveShadow = true;
      im.name = kd;
      group.add(im);
      triangles += n * instTris![kd];
    }
  }
  group.updateMatrixWorld(true);
  return {
    group, solids, spots, triangles,
    dispose(): void {
      for (const g of geos) g.dispose();
      for (const ch of group.children) if (ch instanceof THREE.InstancedMesh) ch.dispose();
      group.removeFromParent();
    },
  };
}
