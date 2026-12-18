// Build public/assets/characters/body-mannequin.glb: the orange mannequin from Epic's Game Animation
// Sample, moved onto the game's own skeleton so every clip the game has plays on it.
//
//   node tools/build-mannequin.mjs [export folder]     (default: unreal-sample/export)
//
// Needs, from tools/unreal/run-export.ps1:
//   meshes/UEFN_Mannequin.fbx                 (step "meshes")
//   look/T_UEFN_Mannequin_D.png and _N.png    (step "look"; tools/unreal/shrink-look.ps1 makes the
//                                              smaller .jpg copies this prefers)
//
// How: the game's skeleton (from body-male.glb) is re-posed so each joint sits where the mannequin's
// joint of the same name is, and each bone points where the mannequin's does (a swing from the game's
// bone direction to the mannequin's). Clips set each bone's turn relative to its parent, so they look
// the same on this skeleton as on the game's own; only the bone lengths and the skin are the
// mannequin's. The mannequin's extra bones (spine_04/05, neck_02, metacarpals, twist bones, ik_*)
// hand their skin to the nearest bone the game has.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { NodeIO } from "@gltf-transform/core";
import { prune } from "@gltf-transform/functions";

globalThis.self ??= globalThis;
// FBXLoader asks for the textures; there's no browser here, and the look comes from the "look" export
THREE.TextureLoader.prototype.load = function (url) { const t = new THREE.Texture(); t.name = String(url); return t; };

const repo = join(dirname(fileURLToPath(import.meta.url)), "..");
const exportDir = process.argv[2] ?? join(repo, "unreal-sample", "export");
const fbxFile = join(exportDir, "meshes", "UEFN_Mannequin.fbx");
const lookDir = join(exportDir, "look");
const gameFile = join(repo, "public", "assets", "characters", "body-male.glb");
const outFile = join(repo, "public", "assets", "characters", "body-mannequin.glb");

for (const f of [fbxFile, gameFile]) if (!existsSync(f)) throw new Error(`missing ${f}`);

// ---------------------------------------------------------------- the game's skeleton

const io = new NodeIO();
const doc = await io.read(gameFile);
const root = doc.getRoot();
const skin = root.listSkins()[0];
const joints = skin.listJoints();
const meshNode = root.listNodes().find(n => n.getMesh() && n.getSkin());
if (!skin || !meshNode) throw new Error("body-male.glb has no skinned mesh");

const parentOf = new Map();
const visit = (n, p) => { parentOf.set(n, p); for (const c of n.listChildren()) visit(c, n); };
for (const n of (root.getDefaultScene() ?? root.listScenes()[0]).listChildren()) visit(n, null);

const localOf = n => new THREE.Matrix4().compose(
  new THREE.Vector3(...n.getTranslation()), new THREE.Quaternion(...n.getRotation()), new THREE.Vector3(...n.getScale()));
const worlds = new Map();
const worldOf = n => {
  if (!worlds.has(n)) {
    const p = parentOf.get(n);
    worlds.set(n, p ? worldOf(p).clone().multiply(localOf(n)) : localOf(n));
  }
  return worlds.get(n);
};

/** per game joint: its node, where it is (G) and how it's turned (R), in the game's bind pose */
const game = new Map();
for (const node of joints) {
  const G = new THREE.Vector3(), R = new THREE.Quaternion(), s = new THREE.Vector3();
  worldOf(node).decompose(G, R, s);
  game.set(node.getName(), { node, G, R, s });
}
const meshWorld = worldOf(meshNode);

// ---------------------------------------------------------------- the mannequin

const buf = readFileSync(fbxFile);
const fbx = new FBXLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), "");
let mesh = null;
fbx.traverse(o => { if (o.isSkinnedMesh && !mesh) mesh = o; });
if (!mesh) throw new Error("the FBX has no skinned mesh");
mesh.skeleton.pose();
fbx.updateMatrixWorld(true);
const mBones = new Map();
fbx.traverse(o => { if (o.isBone) mBones.set(o.name, o); });

/** the mannequin's name for a game bone */
const mName = n => (n === "Head" ? "head" : n);
const matched = n => mBones.has(mName(n));
for (const n of ["pelvis", "spine_01", "Head", "thigh_l", "foot_l", "hand_l", "upperarm_l"]) {
  if (!matched(n)) throw new Error(`the mannequin has no ${mName(n)} bone`);
}

// the mannequin is in centimetres; scale it so its hips are as high as the game's (the clips move
// the hips to the game body's height), and line its hips up with the game's front to back
const rawPos = n => mBones.get(n).getWorldPosition(new THREE.Vector3()).multiplyScalar(0.01);
const mp = rawPos("pelvis"), gp = game.get("pelvis").G;
const fit = gp.y / mp.y;
const shift = new THREE.Vector3(gp.x - mp.x * fit, 0, gp.z - mp.z * fit);
const toGame = v => v.multiplyScalar(fit).add(shift); // from metres, mannequin space
console.log(`fit: scale ${fit.toFixed(4)}, shift ${shift.toArray().map(x => x.toFixed(3)).join(", ")} m`);

/** the skin of a mannequin bone goes to: the game bone of the same name, else the nearest one up */
const gameNames = new Set(game.keys());
const skinTarget = bone => {
  for (let b = bone; b && b.isBone; b = b.parent) {
    const n = b.name === "head" ? "Head" : b.name;
    if (gameNames.has(n)) return n;
  }
  return "root";
};

// ---------------------------------------------------------------- the new bind pose

/** which child a bone points at, where it has more than one */
const MAIN = { pelvis: "spine_01", spine_03: "neck_01", hand_l: "middle_01_l", hand_r: "middle_01_r" };
const P = new Map(); // where each joint goes
const S = new Map(); // the swing from the game's bone direction to the mannequin's
const K = new Map(); // how much longer the mannequin's bone (from its parent) is than the game's

for (const [n] of game) if (matched(n) && n !== "root") P.set(n, toGame(rawPos(mName(n))));
P.set("root", game.get("root").G.clone());

const solve = (node, parentName) => {
  const n = node.getName();
  const g = game.get(n);
  if (!P.has(n)) {
    // a bone the mannequin hasn't got (finger and toe tips): carry on from its parent the game's way
    const pg = game.get(parentName);
    P.set(n, P.get(parentName).clone().add(g.G.clone().sub(pg.G).applyQuaternion(S.get(parentName)).multiplyScalar(K.get(parentName) ?? 1)));
  }
  if (parentName) {
    const lg = g.G.distanceTo(game.get(parentName).G);
    K.set(n, lg > 1e-5 ? P.get(n).distanceTo(P.get(parentName)) / lg : 1);
  }
  const kids = node.listChildren().filter(c => game.has(c.getName()));
  const main = MAIN[n] ?? (kids.length === 1 ? kids[0].getName() : null);
  if (n !== "root" && main && matched(main)) {
    const from = game.get(main).G.clone().sub(g.G).normalize();
    const to = P.get(main).clone().sub(P.get(n)).normalize();
    S.set(n, new THREE.Quaternion().setFromUnitVectors(from, to));
  } else {
    S.set(n, parentName ? S.get(parentName).clone() : new THREE.Quaternion());
  }
  for (const c of kids) solve(c, n);
};
const top = joints.find(j => !game.has(parentOf.get(j)?.getName?.() ?? ""));
solve(top, null);

/** the new world matrix of each joint */
const W = new Map();
for (const [n, g] of game) W.set(n, new THREE.Matrix4().compose(P.get(n), S.get(n).clone().multiply(g.R), g.s));

for (const [n, g] of game) {
  const p = parentOf.get(g.node);
  const pw = game.has(p?.getName()) ? W.get(p.getName()) : worldOf(p);
  const local = pw.clone().invert().multiply(W.get(n));
  const t = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  local.decompose(t, q, s);
  g.node.setTranslation(t.toArray()).setRotation(q.toArray()).setScale(s.toArray());
}

// inverse bind matrices: from the mesh's own space into each joint's
const ibm = skin.getInverseBindMatrices();
const ibmArray = new Float32Array(joints.length * 16);
joints.forEach((j, i) => ibmArray.set(W.get(j.getName()).clone().invert().multiply(meshWorld).elements, i * 16));
ibm.setArray(ibmArray);

// ---------------------------------------------------------------- the skin

const src = mesh.geometry;
const count = src.attributes.position.count;
const jointIndex = new Map(joints.map((j, i) => [j.getName(), i]));
const boneTarget = mesh.skeleton.bones.map(b => jointIndex.get(skinTarget(b)));
const meshInv = meshWorld.clone().invert();
const meshInvN = new THREE.Matrix3().getNormalMatrix(meshInv);
const boneMats = mesh.skeleton.bones.map((b, i) => b.matrixWorld.clone().multiply(mesh.skeleton.boneInverses[i]));

const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), uv = new Float32Array(count * 2);
const ji = new Uint16Array(count * 4), jw = new Float32Array(count * 4);
const v = new THREE.Vector3(), nv = new THREE.Vector3(), F = new THREE.Matrix4(), N3 = new THREE.Matrix3();
const sum = new THREE.Matrix4();
const si = src.attributes.skinIndex, sw = src.attributes.skinWeight, su = src.attributes.uv, sn = src.attributes.normal;
for (let i = 0; i < count; i++) {
  // the vertex where it is in the FBX's bind pose
  sum.elements.fill(0);
  const per = new Map();
  for (let k = 0; k < 4; k++) {
    const w = sw.getComponent(i, k);
    if (w <= 0) continue;
    const b = si.getComponent(i, k);
    const e = boneMats[b].elements;
    for (let m = 0; m < 16; m++) sum.elements[m] += w * e[m];
    const t = boneTarget[b];
    per.set(t, (per.get(t) ?? 0) + w);
  }
  F.copy(mesh.matrixWorld).multiply(mesh.bindMatrixInverse).multiply(sum).multiply(mesh.bindMatrix);
  v.fromBufferAttribute(src.attributes.position, i).applyMatrix4(F).multiplyScalar(0.01);
  toGame(v).applyMatrix4(meshInv);
  pos.set([v.x, v.y, v.z], i * 3);
  nv.fromBufferAttribute(sn, i).applyMatrix3(N3.getNormalMatrix(F)).applyMatrix3(meshInvN).normalize();
  nor.set([nv.x, nv.y, nv.z], i * 3);
  // glTF's texture rows run top to bottom
  uv.set([su.getX(i), 1 - su.getY(i)], i * 2);
  // the four biggest weights, on the game's bones
  const best = [...per].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const total = best.reduce((s, [, w]) => s + w, 0) || 1;
  best.forEach(([t, w], k) => { ji[i * 4 + k] = t; jw[i * 4 + k] = w / total; });
}

let geo = new THREE.BufferGeometry();
geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
geo.setAttribute("skinIndex", new THREE.BufferAttribute(ji, 4));
geo.setAttribute("skinWeight", new THREE.BufferAttribute(jw, 4));
geo = mergeVertices(geo, 1e-5);
const nVerts = geo.attributes.position.count;
console.log(`skin: ${count} points in the FBX, ${nVerts} after joining, ${geo.index.count / 3} triangles`);

// ---------------------------------------------------------------- write

const buffer = root.listBuffers()[0];
const acc = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
const idx = geo.index.array;
const prim = doc.createPrimitive()
  .setAttribute("POSITION", acc("VEC3", new Float32Array(geo.attributes.position.array)))
  .setAttribute("NORMAL", acc("VEC3", new Float32Array(geo.attributes.normal.array)))
  .setAttribute("TEXCOORD_0", acc("VEC2", new Float32Array(geo.attributes.uv.array)))
  .setAttribute("JOINTS_0", acc("VEC4", new Uint16Array(geo.attributes.skinIndex.array)))
  .setAttribute("WEIGHTS_0", acc("VEC4", new Float32Array(geo.attributes.skinWeight.array)))
  .setIndices(acc("SCALAR", nVerts < 65536 ? new Uint16Array(idx) : new Uint32Array(idx)));

const texture = (name, slot) => {
  for (const [file, mime] of [[`${name}_1024.jpg`, "image/jpeg"], [`${name}.png`, "image/png"]]) {
    const f = join(lookDir, file);
    if (existsSync(f)) {
      console.log(`${slot}: ${file} (${(readFileSync(f).length / 1024).toFixed(0)} kB)`);
      return doc.createTexture(name).setImage(new Uint8Array(readFileSync(f))).setMimeType(mime).setURI(file);
    }
  }
  console.log(`${slot}: none (${name} not found in ${lookDir})`);
  return null;
};
const mat = doc.createMaterial("UEFN_Mannequin").setMetallicFactor(0).setRoughnessFactor(0.55);
const d = texture("T_UEFN_Mannequin_D", "colour");
const nTex = texture("T_UEFN_Mannequin_N", "normal");
if (d) mat.setBaseColorTexture(d);
else mat.setBaseColorFactor([0.85, 0.36, 0.12, 1]);
if (nTex) mat.setNormalTexture(nTex);
prim.setMaterial(mat);

const gMesh = meshNode.getMesh();
for (const p of gMesh.listPrimitives()) { gMesh.removePrimitive(p); p.dispose(); }
gMesh.addPrimitive(prim).setName("UEFN_Mannequin");
meshNode.setName("UEFN_Mannequin");
for (const m of root.listMaterials()) if (m !== mat) m.dispose();

await doc.transform(prune());
await io.write(outFile, doc);

const box = new THREE.Box3().setFromBufferAttribute(geo.attributes.position);
console.log(`height ${box.max.y.toFixed(3)} m (bind pose, mesh space), joints moved: ` +
  ["pelvis", "Head", "hand_l", "foot_l", "ball_leaf_l", "index_04_leaf_l"]
    .map(n => `${n} ${P.get(n).toArray().map(x => x.toFixed(2)).join(",")}`).join("; "));
console.log(`wrote ${outFile} (${(readFileSync(outFile).length / 1024).toFixed(0)} kB)`);
