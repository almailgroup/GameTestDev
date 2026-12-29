/**
 * The air force's models (the user's own uploads; authors and licences in ASSETS.md): put in the game's frame for a plane, with every
 * triangle they came with, what moves on them cut free as parts of its own, and two lighter copies for further off.
 *
 *   node tools/build-military.mjs <folder of the source .glb files> <id | all> [geometry]
 *
 * Writes public/assets/military/<id>.glb (the parts, named; see src/world/real/military/jetModel.ts), <id>-far.glb, and its pictures:
 * <id>-{skin,orm,normal}.webp at the size they came (4096), the same at half that (-2k), and a small one for far off (-far).
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { Document, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTTextureWebP } from "@gltf-transform/extensions";
import { meshopt, prune } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";
import * as THREE from "three";
import { SPEC } from "./military/spec.mjs";
import { legsOf } from "./military/legs.mjs";

const [, , dir, which, only] = process.argv, OUT = "public/assets/military";
await MeshoptSimplifier.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder });

/** triangles in a heap: 3 corners each of 12 numbers (place 3, normal 3, tangent 4, picture 2) */
const N = 12;
class Heap { constructor() { this.v = []; } tri(a, b, c) { this.v.push(...a, ...b, ...c); } add(v) { for (const x of v) this.v.push(x); } get count() { return this.v.length / N / 3; } corner(i) { return this.v.slice(i * N, i * N + N); } }

function frameOf({ from, scale: s, y, z }) {
  const m = new THREE.Matrix4();
  return from === "x" ? m.set(0, 0, -s, 0, 0, s, 0, y, s, 0, 0, z, 0, 0, 0, 1) : m.set(-s, 0, 0, 0, 0, s, 0, y, 0, 0, -s, z, 0, 0, 0, 1);
}

/** a side of a plane: the corners cut where they cross it */
function split(tri, f) {
  const d = tri.map(f), inn = [], out = [];
  for (let i = 0; i < 3; i++) {
    const a = tri[i], b = tri[(i + 1) % 3], p = d[i], q = d[(i + 1) % 3];
    (p >= 0 ? inn : out).push(a);
    if (p >= 0 !== q >= 0) { const t = p / (p - q), m = a.map((x, k) => x + (b[k] - x) * t); m[9] = a[9]; inn.push(m); out.push(m); }
  }
  const fan = l => { const r = []; for (let i = 2; i < l.length; i++) r.push([l[0], l[i - 1], l[i]]); return r; };
  return [fan(inn), fan(out)];
}
/** the planes a cut lies inside: its box's walls, and behind the line of its hinge (not for a part that turns whole) */
function walls(cut, side) {
  const w = [], ax = { x: 0, y: 1, z: 2 };
  for (const [k, [lo, hi]] of Object.entries(cut.box)) {
    const [l, h] = k === "x" && side < 0 ? [-hi, -lo] : [lo, hi];
    w.push(v => v[ax[k]] - l, v => h - v[ax[k]]);
  }
  if (!cut.whole) {
    const [a, b] = [cut.a, cut.b], u = cut.name === "rudder" ? 1 : 0, sx = u ? 1 : side, k = (b[2] - a[2]) / (b[u] - a[u]);
    w.push(v => a[2] + (sx * v[u] - a[u]) * k - v[2]);
  }
  return w;
}
function cutOut(heap, planes) {
  const inside = new Heap(), rest = new Heap();
  for (let t = 0; t < heap.count; t++) {
    let mine = [[heap.corner(t * 3), heap.corner(t * 3 + 1), heap.corner(t * 3 + 2)]]; const theirs = [];
    // (whatever's nowhere near it stays whole)
    if (planes.some(f => mine[0].every(v => f(v) < 1e-5))) { rest.tri(...mine[0]); continue; }
    for (const f of planes) { const next = []; for (const tri of mine) { if (tri.every(v => f(v) >= -1e-5)) { next.push(tri); continue; } const [i, o] = split(tri, f); next.push(...i); theirs.push(...o); } mine = next; }
    for (const m of mine) inside.tri(...m);
    if (mine.length) for (const m of theirs) rest.tri(...m); else rest.tri(heap.corner(t * 3), heap.corner(t * 3 + 1), heap.corner(t * 3 + 2));
  }
  return [inside, rest];
}

/** corners that are the same made one */
function weld(heap) {
  const seen = new Map(), v = [], index = [];
  for (let i = 0; i < heap.v.length; i += N) {
    const c = heap.v.slice(i, i + N), k = c.map((x, j) => Math.round(x * (j < 3 ? 1e4 : j < 10 ? 500 : 2e4))).join();
    let at = seen.get(k); if (at === undefined) { at = v.length / N; seen.set(k, at); v.push(...c); } index.push(at);
  }
  const pick = (o, n) => { const a = new Float32Array(v.length / N * n); for (let i = 0; i < v.length / N; i++) for (let k = 0; k < n; k++) a[i * n + k] = v[i * N + o + k]; return a; };
  const nor = pick(3, 3), tan = pick(6, 4);
  for (const [a, n] of [[nor, 3], [tan, 4]]) for (let i = 0; i < a.length; i += n) { const l = Math.hypot(a[i], a[i + 1], a[i + 2]) || 1; for (let k = 0; k < 3; k++) a[i + k] /= l; if (n === 4) a[i + 3] = a[i + 3] < 0 ? -1 : 1; }
  return { pos: pick(0, 3), nor, tan, uv: pick(10, 2), index: new Uint32Array(index) };
}
/** pieces that hang together (by where their corners are), as heaps */
function pieces(heap) {
  const n = heap.v.length / N, id = new Map(), rep = new Int32Array(n), up = [];
  for (let i = 0; i < n; i++) { const k = `${heap.v[i * N].toFixed(3)},${heap.v[i * N + 1].toFixed(3)},${heap.v[i * N + 2].toFixed(3)}`; if (!id.has(k)) { id.set(k, up.length); up.push(up.length); } rep[i] = id.get(k); }
  const find = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let t = 0; t < n; t += 3) { up[find(rep[t + 1])] = find(rep[t]); up[find(rep[t + 2])] = find(rep[t]); }
  const all = new Map();
  for (let t = 0; t < n; t += 3) { const r = find(rep[t]); if (!all.has(r)) all.set(r, { heap: new Heap(), box: new THREE.Box3() }); const g = all.get(r); for (let k = 0; k < 3; k++) { const c = heap.corner(t + k); g.heap.v.push(...c); g.box.expandByPoint(new THREE.Vector3(...c.slice(0, 3))); } }
  return [...all.values()];
}

const file = p => readdirSync(dir).find(f => f.startsWith(p));
async function build(id) {
  const spec = SPEC[id]; if (PROPS[id]) return prop(id); const doc = await io.readBinary(new Uint8Array(readFileSync(`${dir}/${file(spec.src)}`))), root = doc.getRoot(), parts = new Map(), put = (n, h, m = "skin") => { const k = `${n}|${m}`; if (!parts.has(k)) parts.set(k, new Heap()); parts.get(k).add(h.v); };
  // (measured from the model's own middle; the ground's middle is under its wheels)
  if (spec.off) { spec.frame.z += spec.off; for (const c of spec.cuts) { c.a[2] += spec.off; c.b[2] += spec.off; if (c.box.z) c.box.z = c.box.z.map(z => z + spec.off); } }
  const F = frameOf(spec.frame);
  // ---- each source mesh, in the game's frame
  const meshes = [];
  const walk = (n, M, trail) => {
    const m = M.clone().multiply(new THREE.Matrix4().fromArray(n.getMatrix())), name = `${trail}/${n.getName()}`, Q = new THREE.Matrix3().getNormalMatrix(m), flip = m.determinant() < 0;
    for (const p of n.getMesh()?.listPrimitives() ?? []) {
      const P = p.getAttribute("POSITION"), R = p.getAttribute("NORMAL"), T = p.getAttribute("TANGENT"), U = p.getAttribute("TEXCOORD_0"), I = p.getIndices().getArray(), h = new Heap(), e = [], v = new THREE.Vector3();
      const at = i => { v.fromArray(P.getElement(i, e)).applyMatrix4(m); const c = [v.x, v.y, v.z]; v.fromArray(R.getElement(i, e)).applyMatrix3(Q).normalize(); c.push(v.x, v.y, v.z);
        if (T) { T.getElement(i, e); const w = e[3]; v.set(e[0], e[1], e[2]).transformDirection(m); c.push(v.x, v.y, v.z, w); } else c.push(1, 0, 0, 1);
        if (U) { U.getElement(i, e); c.push(e[0], e[1]); } else c.push(0, 0); return c; };
      for (let t = 0; t < I.length; t += 3) h.tri(at(I[t]), at(I[t + (flip ? 2 : 1)]), at(I[t + (flip ? 1 : 2)]));
      meshes.push({ name, heap: h, mat: p.getMaterial() });
    }
    n.listChildren().forEach(c => walk(c, m, name));
  };
  root.listScenes()[0].listChildren().forEach(n => walk(n, F, ""));

  let body = new Heap(), sheet = null;
  if (spec.sheet) { const s = await layOut(id, spec, meshes); sheet = s.pictures; body = s.body; for (const [n, h] of s.others) put(n, h, n === "glass" ? "glass" : "skin"); }
  else for (const { name, heap, mat } of meshes) {
    const kind = /glass/i.test(mat.getName()) ? "glass" : /hud/i.test(mat.getName()) ? "hud" : /landingLigh/i.test(mat.getName()) ? "lamp" : "skin", part = name.match(/(airframe|canopy|cockpit|hud|instrGlass|landingOff|landingOnLight|landingOn|rails)_\d+/)[1];
    if (part === "airframe") body.add(heap.v);
    else if (part === "landingOff") put("shut", heap);
    else if (part === "landingOn" || part === "landingOnLight") {
      // (a leg is whatever of the lowered gear reaches below its floor; the wells and hinges above it stay where they are)
      for (const g of pieces(heap)) { const c = g.box.getCenter(new THREE.Vector3()), nose = c.z > spec.gear.split; put(part === "landingOn" && g.box.min.y > spec.gear.floor ? "well" : nose ? "legNose" : c.x > 0 ? "legLeft" : "legRight", g.heap, kind); }
    } else put({ canopy: "canopy", cockpit: "cockpit", hud: "hud", instrGlass: "lens", rails: "rails" }[part], heap, kind);
  }
  const hinge = {};
  // (what opens of the canopy: its glass between `canopy`'s two places along the plane, not the windscreen; and whatever of its frame lies against that glass)
  if (spec.canopy) {
    const [from, to] = spec.canopy, opens = new Heap(), stays = new Heap(), frame = new Heap(), rest = new Heap(), box = new THREE.Box3(), v = new THREE.Vector3(), q = new THREE.Vector3(), faces = [];
    for (const p of pieces(parts.get("canopy|glass"))) { const z = p.box.getCenter(v).z, o = z > from && z < to; (o ? opens : stays).add(p.heap.v); if (o) box.union(p.box); }
    for (let i = 0; i < opens.count; i++) faces.push(new THREE.Triangle(...[0, 1, 2].map(k => new THREE.Vector3(...opens.corner(i * 3 + k).slice(0, 3)))));
    const C = parts.get("cockpit|skin"), near = c => { v.set(c[0], c[1], c[2]); return box.distanceToPoint(v) < 0.12 && faces.some(f => f.closestPointToPoint(v, q).distanceTo(v) < 0.12); };
    for (let i = 0; i < C.count; i++) { const t = [0, 1, 2].map(k => C.corner(i * 3 + k)); (t.every(near) ? frame : rest).tri(...t); }
    parts.set("canopy|glass", opens); if (stays.count) put("screen", stays, "glass"); parts.set("cockpit|skin", rest); if (frame.count) put("canopy", frame);
    hinge.canopy = { a: [0, box.min.y, box.min.z], b: [1, box.min.y, box.min.z], fold: 34 }; console.log(`  canopy: ${opens.count} of glass, ${frame.count} of its frame; ${stays.count} stay`);
  }
  for (const cut of spec.cuts) for (const side of cut.mid ? [1] : [1, -1]) {
    const [mine, rest] = cutOut(body, walls(cut, side)); body = rest; const n = cut.name + (cut.mid ? "" : side > 0 ? "Left" : "Right"), m = p => cut.mid ? p : [p[0] * side, p[1], p[2]];
    put(n, mine); hinge[n] = { a: m(cut.a), b: m(cut.b) }; console.log(`  ${n}: ${mine.count} triangles`);
  }
  put("body", body);
  if (spec.gear) for (const [n, l, s] of [["legNose", spec.gear.nose, 1], ["legLeft", spec.gear.main, 1], ["legRight", spec.gear.main, -1]]) hinge[n] = { a: [l.pin[0] * s, l.pin[1], l.pin[2]], b: [l.pin[0] * s + 1, l.pin[1], l.pin[2]], fold: l.fold };
  else for (const l of legsOf(id, k => spec.paint[k])) { const h = new Heap(); h.v = l.v; put(l.name, h); hinge[l.name] = { a: l.pin, b: l.axis.map((x, i) => x + l.pin[i]), fold: l.fold }; }

  // ---- the parts' file: a part that turns has its hinge for its own place, its own x along the hinge
  const size = new THREE.Box3(); for (const [k, h] of parts) if (!/^(leg|well|shut)/.test(k)) for (let i = 0; i < h.v.length; i += N) size.expandByPoint(new THREE.Vector3(h.v[i], h.v[i + 1], h.v[i + 2]));
  const { nodes, tris } = await save(`${OUT}/${id}.glb`, parts, hinge);
  // ---- further off: everything one skin, simplified; with its gear down, and up
  const far = new Map();
  for (const [lod, want, err] of [["mid", id.length > 3 || id === "b52" ? 14000 : 11000, 0.0006], ["far", 1500, 0.02]]) for (const [n, no] of [["Down", /^(shut|cockpit|lens|hud)/], ["Up", /^(leg|well|cockpit|lens|hud)/]]) {
    const all = new Heap(); for (const [k, h] of parts) if (!no.test(k)) { const g = new Heap(); g.v = h.v.slice(); if (!/skin$/.test(k)) for (let i = 0; i < g.v.length; i += N) { g.v[i + 10] = spec.glassAt?.[0] ?? GLASS[id][0]; g.v[i + 11] = spec.glassAt?.[1] ?? GLASS[id][1]; } for (const x of g.v) all.v.push(x); }
    const w = weld(all), at = new Float32Array(w.pos.length / 3 * 5); for (let i = 0; i < w.pos.length / 3; i++) at.set([w.nor[i * 3], w.nor[i * 3 + 1], w.nor[i * 3 + 2], w.uv[i * 2] * 8, w.uv[i * 2 + 1] * 8], i * 5);
    const [ix, e] = MeshoptSimplifier.simplifyWithAttributes(w.index, w.pos, 3, at, 5, [0.3, 0.3, 0.3, 0.6, 0.6], null, want * 3, err * 3, lod === "far" ? ["Prune"] : []);
    const h = new Heap(); for (const i of ix) h.v.push(...w.pos.slice(i * 3, i * 3 + 3), ...w.nor.slice(i * 3, i * 3 + 3), ...w.tan.slice(i * 4, i * 4 + 4), ...w.uv.slice(i * 2, i * 2 + 2));
    far.set(`${lod}${n}|skin`, h); console.log(`  ${lod}${n}: ${ix.length / 3} triangles of ${w.index.length / 3} (off by ${e.toFixed(4)})`);
  }
  await save(`${OUT}/${id}-far.glb`, far, {});
  const S = size.getSize(new THREE.Vector3()); console.log(id, `${tris} triangles in`, nodes.join(" "), "| wide, high, long", S.toArray().map(x => x.toFixed(2)).join(" "), "| z", size.min.z.toFixed(2), size.max.z.toFixed(2));
  if (only !== "geometry") await pictures(id, root, sheet);
}
/** the launcher and the weapons: as they came, in metres, nose (or launcher's front) +z; each weapon a part of its own about its own middle */
const PROPS = {
  patriot: { src: "b303", names: null, frame: [0, 0, -0.75, 0, 0, 0.75, 0, 0, 0.75, 0, 0, 1.8, 0, 0, 0, 1], ground: true },
  // (the soldiers' rifle: 84 cm, its muzzle +z, where the hand holds its grip at 0; and a light copy of it, `m4a1-far`)
  m4a1: { src: "6b5c", names: null, frame: [0, 0, 0.04474, 0, 0, 0.04474, 0, 0.1342, -0.04474, 0, 0, 0.1275, 0, 0, 0, 1], far: 2200 },
  weapons: { src: "37f8", names: { "JDAM (2)_0": "jdam2", JDAM_1: "jdam", "Kh-29_2": "kh29", "KAB-500L_3": "kab500", "AGM-65 Maverick_4": "maverick", "R-27 (2)_5": "r27b", "PL-11 (2)_6": "pl11b", "PL-11_7": "pl11", "AIM-7 Sparrow_8": "sparrow", "R-77_9": "r77", "GBU-12 Paveway II_10": "paveway", "R-27_11": "r27", "AIM-9 Sidewinder_12": "sidewinder", "TY-90_13": "ty90", "HJ-10_14": "hj10", "AGM-114 Hellfire_15": "hellfire" } },
};
async function prop(id) {
  const P = PROPS[id], doc = await io.readBinary(new Uint8Array(readFileSync(`${dir}/${file(P.src)}`))), root = doc.getRoot(), old = root.listScenes()[0], scene = doc.createScene(id), found = [];
  const walk = (n, M, key) => { const m = M.clone().multiply(new THREE.Matrix4().fromArray(n.getMatrix())), k = P.names?.[n.getName()] ?? key; if (n.getMesh()) found.push([k ?? id, n.getMesh(), m]); n.listChildren().forEach(c => walk(c, m, k)); };
  old.listChildren().forEach(n => walk(n, P.names ? new THREE.Matrix4() : new THREE.Matrix4().set(...P.frame), null));
  const box = new Map(); for (const [k, mesh, m] of found) for (const p of mesh.listPrimitives()) { const A = p.getAttribute("POSITION"), e = [], v = new THREE.Vector3(), b = box.get(k) ?? new THREE.Box3(); for (let i = 0; i < A.getCount(); i++) b.expandByPoint(v.fromArray(A.getElement(i, e)).applyMatrix4(m)); box.set(k, b); }
  for (const [k, mesh, m] of found) { const c = P.names ? box.get(k).getCenter(new THREE.Vector3()) : new THREE.Vector3(0, P.ground ? box.get(k).min.y : 0, 0), t = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); m.clone().setPosition(new THREE.Vector3().setFromMatrixPosition(m).sub(c)).decompose(t, q, s); const h = doc.createNode(k).setMesh(mesh); scene.addChild(P.names ? doc.createNode(k).addChild(h.setName("").setTranslation(t.toArray()).setRotation(q.toArray()).setScale(s.toArray())) : h.setTranslation(t.toArray()).setRotation(q.toArray()).setScale(s.toArray())); }
  for (const [k, b] of box) console.log(" ", k, b.getSize(new THREE.Vector3()).toArray().map(x => x.toFixed(2)).join(" "));
  if (P.far) for (const n of scene.listChildren()) {
    const mesh = doc.createMesh(`${id}-far`); for (const p of n.getMesh().listPrimitives()) {
      const pos = new Float32Array(p.getAttribute("POSITION").getArray()), ix = new Uint32Array(p.getIndices().getArray()), [out] = MeshoptSimplifier.simplify(ix, pos, 3, Math.round(P.far * ix.length / 27510) * 3, 0.004, ["Permissive"]);
      const q = doc.createPrimitive().setMaterial(p.getMaterial()).setIndices(doc.createAccessor().setArray(out).setType("SCALAR").setBuffer(root.listBuffers()[0])); for (const a of p.listSemantics()) q.setAttribute(a, p.getAttribute(a).clone()); mesh.addPrimitive(q); console.log(`  far: ${out.length / 3} triangles`);
    }
    scene.addChild(doc.createNode(`${id}-far`).setMesh(mesh).setTranslation(n.getTranslation()).setRotation(n.getRotation()).setScale(n.getScale())); n.setName(id);
  }
  old.dispose(); root.setDefaultScene(scene); for (const a of root.listAnimations()) a.dispose();
  for (const t of root.listTextures()) t.setImage(new Uint8Array(await sharp(t.getImage()).webp({ quality: 92, smartSubsample: true }).toBuffer())).setMimeType("image/webp");
  doc.createExtension(EXTTextureWebP).setRequired(true);
  await doc.transform(prune(), meshopt({ encoder: MeshoptEncoder, level: "high", quantizePosition: 16, quantizeNormal: 12, quantizeTexcoord: 14 }));
  const bytes = await io.writeBinary(doc); writeFileSync(`${OUT}/${id}.glb`, bytes); console.log(`  ${id}.glb: ${(bytes.length / 1024).toFixed(0)} KB`);
}
/** where on each jet's skin something as dark as its cockpit's glass is, for its canopy from far off */
const GLASS = { f16: [0.475, 0.611], f18: [0.923, 0.15], f15: [0.86, 0.1], a10: [0.47, 0.022], b52: [0, 0], e767: [0, 0] };

async function save(path, parts, hinge) {
  const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene(), mats = new Map(), nodes = new Map(), shapes = new Map(); let tris = 0;
  for (const [k, h] of parts) {
    if (!h.v.length) continue; const [name, m] = k.split("|"), H = hinge[name]; let node = nodes.get(name);
    const M = new THREE.Matrix4();
    if (H) { const x = new THREE.Vector3(...H.b).sub(new THREE.Vector3(...H.a)).normalize(); if (x.x < 0) x.negate(); if (Math.abs(x.x) < 0.5 && x.y < 0) x.negate(); const y = Math.abs(x.y) > 0.8 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0), z = new THREE.Vector3().crossVectors(x, y).normalize(); y.crossVectors(z, x); M.makeBasis(x, y, z).setPosition(...H.a); }
    if (!node) { node = doc.createNode(name); if (H) { const p = new THREE.Vector3(), q = new THREE.Quaternion(); M.decompose(p, q, new THREE.Vector3()); node.setTranslation(p.toArray()).setRotation(q.toArray()); if (H.fold) node.setExtras({ fold: -H.fold }); } scene.addChild(node);
      // (a part that turns: its shape in a node of its own inside its pivot, as packing the numbers moves the node a shape is in)
      const own = H ? doc.createNode("") : node; if (H) node.addChild(own); own.setMesh(doc.createMesh(name)); nodes.set(name, node); shapes.set(name, own.getMesh()); }
    if (!mats.has(m)) mats.set(m, doc.createMaterial(m).setDoubleSided(true));
    const w = weld(h); if (H) { const inv = M.clone().invert(), v = new THREE.Vector3(); for (let i = 0; i < w.pos.length; i += 3) { v.fromArray(w.pos, i).applyMatrix4(inv).toArray(w.pos, i); v.fromArray(w.nor, i).transformDirection(inv).toArray(w.nor, i); v.fromArray(w.tan, i / 3 * 4).transformDirection(inv).toArray(w.tan, i / 3 * 4); } }
    const acc = (a, t) => doc.createAccessor().setArray(a).setType(t).setBuffer(buf), prim = doc.createPrimitive().setMaterial(mats.get(m)).setIndices(acc(w.pos.length / 3 < 65536 ? new Uint16Array(w.index) : w.index, "SCALAR")).setAttribute("POSITION", acc(w.pos, "VEC3")).setAttribute("NORMAL", acc(w.nor, "VEC3"));
    if (m === "skin") prim.setAttribute("TANGENT", acc(w.tan, "VEC4")).setAttribute("TEXCOORD_0", acc(w.uv, "VEC2"));
    shapes.get(name).addPrimitive(prim); tris += w.index.length / 3;
  }
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: "high", quantizePosition: 16, quantizeNormal: 12, quantizeTexcoord: 16, quantizationVolume: "scene" }));
  const bytes = await io.writeBinary(doc); writeFileSync(path, bytes); console.log(`  ${path}: ${(bytes.length / 1024).toFixed(0)} KB`); return { nodes: [...nodes.keys()], tris };
}

async function pictures(id, root, sheet) {
  const m = root.listMaterials().find(m => m.getNormalTexture()), all = sheet ?? { skin: m.getBaseColorTexture().getImage(), orm: m.getMetallicRoughnessTexture().getImage(), normal: m.getNormalTexture().getImage() };
  for (const [k, img] of Object.entries(all)) {
    const q = k === "normal" ? 94 : k === "skin" ? 92 : 88, src = () => sharp(img, { limitInputPixels: false }).removeAlpha(), { width } = await sharp(img).metadata();
    await src().webp({ quality: q, smartSubsample: true, effort: 5 }).toFile(`${OUT}/${id}-${k}.webp`);
    await src().resize(Math.round(width / 2)).webp({ quality: q, smartSubsample: true, effort: 5 }).toFile(`${OUT}/${id}-${k}-2k.webp`);
    if (k === "skin") await src().resize(1024).webp({ quality: 90, smartSubsample: true, effort: 5 }).toFile(`${OUT}/${id}-far.webp`);
  }
}

/** the big ones' many small pictures laid in one sheet at the size they came, a rim round each so neighbours never bleed in */
async function layOut(id, spec, meshes) {
  const RIM = 16, tiles = new Map(), others = new Map([["glass", new Heap()]]), body = new Heap();
  for (const m of meshes) {
    const t = m.mat.getBaseColorTexture(), c = m.mat.getBaseColorFactor(), key = t ? t.getImage() : c.join();
    if (!tiles.has(key)) { const [w, h] = t ? t.getSize() : [32, 32]; tiles.set(key, { t, c, w, h, rough: m.mat.getRoughnessFactor() }); }
  }
  // (its landing gear's own paints)
  for (const [k, c, rough] of [["tyre", [0.018, 0.018, 0.02], 0.92], ["steel", [0.5, 0.51, 0.53], 0.4], ["white", [0.72, 0.72, 0.7], 0.5]]) tiles.set(k, { t: null, c, w: 32, h: 32, rough });
  // (one that repeats across its part is laid as many times over)
  for (const m of meshes) { const t = m.mat.getBaseColorTexture(); if (!t) continue; const T = tiles.get(t.getImage()); let u0 = 0, v0 = 0, u1 = 1, v1 = 1; for (let i = 0; i < m.heap.v.length; i += N) { const u = m.heap.v[i + 10], v = m.heap.v[i + 11]; u0 = Math.min(u0, Math.floor(u + 0.03)); u1 = Math.max(u1, Math.ceil(u - 0.03)); v0 = Math.min(v0, Math.floor(v + 0.03)); v1 = Math.max(v1, Math.ceil(v - 0.03)); } T.u0 = Math.min(T.u0 ?? 0, u0); T.v0 = Math.min(T.v0 ?? 0, v0); T.u1 = Math.max(T.u1 ?? 1, u1); T.v1 = Math.max(T.v1 ?? 1, v1); }
  for (const T of tiles.values()) if (((T.u1 ?? 1) - (T.u0 ?? 0)) * ((T.v1 ?? 1) - (T.v0 ?? 0)) > 3 && T.w > 512) { T.half = true; T.w /= 2; T.h /= 2; }
  const list = [...tiles.values()].map(t => ({ ...t, W: t.w * ((t.u1 ?? 1) - (t.u0 ?? 0)), H: t.h * ((t.v1 ?? 1) - (t.v0 ?? 0)), key: t })).sort((a, b) => b.H - a.H || b.W - a.W);
  const WIDE = 4 * (1024 + 2 * RIM); let x = 0, y = 0, row = 0; for (const t of list) { if (x + t.W + 2 * RIM > WIDE) { x = 0; y += row; row = 0; } t.key.x = x + RIM; t.key.y = y + RIM; t.key.W = t.W; t.key.H = t.H; x += t.W + 2 * RIM; row = Math.max(row, t.H + 2 * RIM); }
  const HIGH = Math.ceil((y + row) / 4) * 4, skin = [], orm = [];
  const srgb = c => Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));
  for (const t of tiles.values()) {
    let img = t.t ? await sharp(t.t.getImage()).resize(t.w, t.h).removeAlpha().raw().toBuffer({ resolveWithObject: true }) : { data: Buffer.from(Array(32 * 32).fill([0, 1, 2].map(k => srgb(t.c[k]))).flat()), info: { width: 32, height: 32, channels: 3 } };
    const { data, info } = img, ch = info.channels, W = t.W + 2 * RIM, H = t.H + 2 * RIM, o = Buffer.alloc(W * H * 3), rep = (t.u1 ?? 1) - (t.u0 ?? 0) > 1 || (t.v1 ?? 1) - (t.v0 ?? 0) > 1, near = (a, n) => rep ? ((a % n) + n) % n : Math.max(0, Math.min(n - 1, a));
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const s = (near(j - RIM, t.h) * t.w + near(i - RIM, t.w)) * ch, d = (j * W + i) * 3; for (let k = 0; k < 3; k++) o[d + k] = data[s + Math.min(k, ch - 1)]; }
    skin.push({ input: o, raw: { width: W, height: H, channels: 3 }, left: t.x - RIM, top: t.y - RIM });
    orm.push({ input: { create: { width: Math.max(1, Math.round(W / 8)), height: Math.max(1, Math.round(H / 8)), channels: 3, background: { r: 255, g: Math.round(255 * (spec.dull ? 0.62 : Math.max(0.28, Math.min(0.7, t.rough)))), b: 0 } } }, left: Math.floor((t.x - RIM) / 8), top: Math.floor((t.y - RIM) / 8) });
  }
  for (const m of meshes) {
    const t = m.mat.getBaseColorTexture(), T = tiles.get(t ? t.getImage() : m.mat.getBaseColorFactor().join()), glass = m.mat.getAlphaMode() === "BLEND", into = glass ? others.get("glass") : body;
    for (let i = 0; i < m.heap.v.length; i += N) { const c = m.heap.v.slice(i, i + N), e = 0.5; if (t) { c[10] = (T.x + Math.max(e, Math.min(T.W - e, (c[10] - (T.u0 ?? 0)) * T.w))) / WIDE; c[11] = (T.y + Math.max(e, Math.min(T.H - e, (c[11] - (T.v0 ?? 0)) * T.h))) / HIGH; } else { c[10] = (T.x + 16) / WIDE; c[11] = (T.y + 16) / HIGH; } into.v.push(...c); }
    if (glass) spec.glassAt = [(T.x + 16) / WIDE, (T.y + 16) / HIGH];
  }
  spec.paint = Object.fromEntries(["tyre", "steel", "white"].map(k => [k, [(tiles.get(k).x + 16) / WIDE, (tiles.get(k).y + 16) / HIGH]]));
  { const i = 0; spec.paint.skin = [body.v[i + 10], body.v[i + 11]]; if (id === "e767") spec.paint.skin = spec.paint.white; }
  console.log(`  ${tiles.size} pictures in a sheet ${WIDE} × ${HIGH}`);
  const base = await sharp({ create: { width: WIDE, height: HIGH, channels: 3, background: { r: 120, g: 122, b: 125 } } }).composite(skin).png({ compressionLevel: 2 }).toBuffer();
  const o = await sharp({ create: { width: WIDE / 8, height: Math.ceil(HIGH / 8), channels: 3, background: { r: 255, g: 150, b: 0 } } }).composite(orm).png().toBuffer();
  return { body, others, pictures: { skin: base, orm: o } };
}

for (const id of which === "all" ? [...Object.keys(SPEC), ...Object.keys(PROPS)] : which.split(",")) { console.log(`== ${id}`); await build(id); }
