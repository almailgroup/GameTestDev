/**
 * The HIMARS (the user's upload; author and licence in ASSETS.md): in metres, its cab towards +z, on the ground, every triangle it came
 * with but for its broken spares and its plates; what moves cut free, each part about its own hinge (src/world/real/military/himarsParts.ts).
 *
 *   node tools/build-himars.mjs <the source .glb> <folder with desert.png, orm.png (tools/himars/paint.py) and t1.png (the cab's inside)>
 */
import { readFileSync, writeFileSync } from "node:fs";
import { Document, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTTextureWebP } from "@gltf-transform/extensions";
import { meshopt, weld } from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";
import * as THREE from "three";

const [, , src, dir] = process.argv, OUT = "public/assets/military/himars.glb"; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder });
/** the hinge at the pod's foot and the turntable's middle: [y, z] (himarsParts.ts has them too) */
const PIN = [1.36, -3.05], TURN = -1.9;
const PIVOT = { truck: [0, 0], pod: PIN };
const root = (await io.readBinary(new Uint8Array(readFileSync(src)))).getRoot(), heaps = new Map();
const heap = (part, mat) => { const k = `${part}|${mat}`; if (!heaps.has(k)) heaps.set(k, { p: [], n: [], u: [] }); return heaps.get(k); };
const F = new THREE.Matrix4().set(-1000, 0, 0, 0, 0, 1000, 0, 1.5, 0, 0, -1000, 0, 0, 0, 0, 1);
const walk = (node, M) => {
  const m = M.clone().multiply(new THREE.Matrix4().fromArray(node.getMatrix())), name = node.getName();
  if (node.getMesh() && !/_dam|Object01/.test(name)) for (const p of node.getMesh().listPrimitives()) {
    const part = name.startsWith("misc_a") ? "pod" : "truck", mat = /glass|03 - Default/.test(name) ? "glass" : /#148/.test(name) ? "cab" : "skin", h = heap(part, mat), P = p.getAttribute("POSITION"), N = p.getAttribute("NORMAL"), U = p.getAttribute("TEXCOORD_0"), I = p.getIndices().getArray(), e = [], v = new THREE.Vector3(), Q = new THREE.Matrix3().getNormalMatrix(m), [y, z] = PIVOT[part];
    const flip = m.determinant() < 0; for (let t = 0; t < I.length; t += 3) for (const k of flip ? [0, 2, 1] : [0, 1, 2]) { const i = I[t + k]; v.fromArray(P.getElement(i, e)).applyMatrix4(m); h.p.push(v.x, v.y - y, v.z - z); v.fromArray(N.getElement(i, e)).applyMatrix3(Q).normalize(); h.n.push(v.x, v.y, v.z); if (U) { U.getElement(i, e); h.u.push(e[0], e[1]); } else h.u.push(0, 0); }
  }
  node.listChildren().forEach(c => walk(c, m));
};
root.listScenes()[0].listChildren().forEach(n => walk(n, F));
// the turntable under the pod, its two arms and the rams (the model has none, as its pod never moved): painted from a plain bit of its sand
const own = (part, g, y, z, uv = [0.5, 0.375]) => { const h = heap(part, "skin"), q = g.toNonIndexed(), P = q.getAttribute("position"), N = q.getAttribute("normal"); for (let i = 0; i < P.count; i++) { h.p.push(P.getX(i), P.getY(i) - y, P.getZ(i) - z); h.n.push(N.getX(i), N.getY(i), N.getZ(i)); h.u.push(uv[0] + P.getX(i) * 0.012, uv[1] + P.getZ(i) * 0.006); } };
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
own("turn", new THREE.CylinderGeometry(0.92, 0.98, 0.16, 40).translate(0, 1.2, TURN), 0, TURN); for (const s of [-1, 1]) { own("turn", box(0.16, 0.14, 2.35, s * 0.62, 1.3, -2.1), 0, TURN); own("turn", box(0.1, 0.24, 0.24, s * 0.62, 1.36, PIN[1]), 0, TURN); }
own("turn", box(1.4, 0.12, 0.2, 0, 1.29, -1.05), 0, TURN); own("turn", new THREE.CylinderGeometry(0.05, 0.05, 1.5, 14).rotateZ(Math.PI / 2).translate(0, PIN[0], PIN[1]), 0, TURN, [0.7, 0.72]);
for (const s of [-1, 1]) { own("barrel", new THREE.CylinderGeometry(0.085, 0.085, 1.0, 16).rotateX(Math.PI / 2).translate(s * 0.4, 0, 0.5), 0, 0); own("rod", new THREE.CylinderGeometry(0.05, 0.05, 1.05, 14).rotateX(Math.PI / 2).translate(s * 0.4, 0, -0.52), 0, 0, [0.7, 0.72]); }

const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene("himars"), nodes = new Map(), pic = async (f, q, size) => { let s = sharp(`${dir}/${f}`).removeAlpha(); if (size) s = s.resize(size); return doc.createTexture(f).setMimeType("image/webp").setImage(new Uint8Array(await s.webp({ quality: q, smartSubsample: true, effort: 5 }).toBuffer())); };
doc.createExtension(EXTTextureWebP).setRequired(true);
const mats = { skin: doc.createMaterial("skin").setBaseColorTexture(await pic("desert.png", 93)).setMetallicRoughnessTexture(await pic("orm.png", 88)).setMetallicFactor(0).setDoubleSided(true), cab: doc.createMaterial("cab").setBaseColorTexture(await pic("t1.png", 92)).setRoughnessFactor(0.85).setMetallicFactor(0).setDoubleSided(true), glass: doc.createMaterial("glass").setBaseColorFactor([0.03, 0.04, 0.045, 1]).setRoughnessFactor(0.12).setMetallicFactor(0).setDoubleSided(true) };
let tris = 0;
for (const [k, h] of heaps) { const [part, mat] = k.split("|"), acc = (a, t) => doc.createAccessor().setArray(new Float32Array(a)).setType(t).setBuffer(buf); let n = nodes.get(part); if (!n) { n = doc.createNode(part).setMesh(doc.createMesh(part)); scene.addChild(doc.createNode(`${part}_`).addChild(n)); nodes.set(part, n); } n.getMesh().addPrimitive(doc.createPrimitive().setMaterial(mats[mat]).setAttribute("POSITION", acc(h.p, "VEC3")).setAttribute("NORMAL", acc(h.n, "VEC3")).setAttribute("TEXCOORD_0", acc(h.u, "VEC2"))); tris += h.p.length / 9; }
await doc.transform(weld(), meshopt({ encoder: MeshoptEncoder, level: "high", quantizePosition: 16, quantizeNormal: 12, quantizeTexcoord: 14 }));
const b = await io.writeBinary(doc); writeFileSync(OUT, b); console.log(`${tris} triangles, ${(b.length / 1024).toFixed(0)} KB, ${[...nodes.keys()].join(" ")}`);
