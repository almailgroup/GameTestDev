/**
 * The airliners' model: "DC-10-30 FedEx" by mudkipz321 (Sketchfab, CC BY 4.0), its hundred-odd parts made
 * one mesh of two paints, in three levels of detail, with what moves on it as bones: the landing gear
 * and its doors (from the model's own animation), the fans, the flaps, the elevators and the rudder.
 *
 *   node tools/build-planes.mjs <model.glb> public/assets/planes/dc10.bin
 *
 * The painted parts (body, tail, engines' cowls) take a new picture: each side of the plane as seen
 * from beside it, 36.4 pixels a metre, the left over the right, the engines' in the strip below
 * (tools/plane-liveries.html paints it, one for each airline). See src/world/real/airfield/planeModel.ts.
 */
import { readFileSync } from "node:fs";
import { writePlane } from "./fleet/write.mjs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptSimplifier } from "meshoptimizer";
import * as THREE from "three";

const [, , src, out] = process.argv;
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.readBinary(new Uint8Array(readFileSync(src)));
const root = doc.getRoot(), scene = root.listScenes()[0];

// ---- the model's own movement, at any moment of its clip: gear up at UP, down at DOWN --------------------
const UP = 0.05, DOWN = 2.5, POSES = 28;
const clip = root.listAnimations()[0], tracks = new Map();
for (const c of clip.listChannels()) {
  const s = c.getSampler(), k = c.getTargetPath() === "rotation" ? 4 : 3;
  const T = c.getTargetPath() === "rotation" ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack;
  const n = c.getTargetNode();
  if (!tracks.has(n)) tracks.set(n, {});
  tracks.get(n)[c.getTargetPath()] = { f: new T("x", Array.from(s.getInput().getArray()), Array.from(s.getOutput().getArray())).createInterpolant(), k };
}
const FAN = /^En(gine|gne) [CLR]_/;
function local(n, t) {
  const tr = tracks.get(n);
  if (!tr) return new THREE.Matrix4().fromArray(n.getMatrix());
  const get = (p, d) => tr[p] ? Array.from(tr[p].f.evaluate(t)) : d;
  return new THREE.Matrix4().compose(new THREE.Vector3(...get("translation", n.getTranslation())), new THREE.Quaternion(...get("rotation", n.getRotation())).normalize(), new THREE.Vector3(...get("scale", n.getScale())));
}
const parents = new Map();
for (const n of root.listNodes()) for (const c of n.listChildren()) parents.set(c, n);
/** the model's frame to the plane's: nose along +z, its left +x, the wheels on y = 0 (the model's own nose is along -x) */
const FRAME = new THREE.Matrix4().set(0, 0, 1, 0, 0, 1, 0, -2.814, -1, 0, 0, 0, 0, 0, 0, 1);
function world(n, t) {
  let m = local(n, t);
  for (let p = parents.get(n); p; p = parents.get(p)) m = local(p, t).multiply(m);
  return m.premultiply(FRAME);
}
const path = n => { const r = []; for (let p = n; p; p = parents.get(p)) r.push(p); return r; };

// ---- bones: 0 the plane itself; each moving node; the control surfaces, a side at a time ------------------
const bones = [{ name: "plane" }], boneOf = new Map();
for (const n of tracks.keys()) {
  boneOf.set(n, bones.length);
  if (FAN.test(n.getName())) {
    const m = world(n, DOWN), p = new THREE.Vector3().setFromMatrixPosition(m);
    bones.push({ name: "fan", point: p.toArray(), axis: [0, 0, 1] });
  } else bones.push({ name: "gear", node: n });
}
const SURFACE = { "Flaps Inner": "flap", "Flaps Outer": "flap", "Ailerons Outer": "elevator", "Ailerons Inner": "elevator", "Rudder": "rudder" };
const surfaces = new Map();
function surface(kind, name, side) {
  const k = `${name}|${kind === "rudder" ? 0 : side}`;
  if (!surfaces.has(k)) { surfaces.set(k, { i: bones.length, pts: [] }); bones.push({ name: kind, side: kind === "rudder" ? 0 : side }); }
  return surfaces.get(k);
}

// ---- paints ------------------------------------------------------------------------------------------
// [colour, roughness, metalness]
const PAINT = {
  Metal_Wings: [[0.78, 0.79, 0.8], 0.42, 0.35], Metal: [[0.62, 0.63, 0.65], 0.45, 0.4], Metal_Rear_Wings: [[0.78, 0.79, 0.8], 0.42, 0.35], Metal_White: [[0.8, 0.8, 0.8], 0.5, 0],
  Engine_Cone: [[0.1, 0.095, 0.105], 0.45, 0.7], Burnt_Metal: [[0.3, 0.28, 0.27], 0.4, 0.8], Burnt_Metal_2: [[0.34, 0.33, 0.33], 0.4, 0.75], Burnt_Metal_2_Detail: [[0.34, 0.33, 0.33], 0.4, 0.75],
  Deicing_Metal: [[0.82, 0.83, 0.85], 0.2, 0.95], Landing_Gear_Metal: [[0.62, 0.63, 0.64], 0.45, 0.4], Copper: [[0.6, 0.35, 0.2], 0.4, 0.8], Tire: [[0.035, 0.035, 0.037], 0.9, 0], Tire_2: [[0.035, 0.035, 0.037], 0.9, 0], Tire_nose: [[0.035, 0.035, 0.037], 0.9, 0],
  Spiral: [[0.09, 0.09, 0.1], 0.35, 0.5], Fan_Blades: [[0.2, 0.2, 0.22], 0.35, 0.8], Engine_Black: [[0.02, 0.022, 0.026], 0.12, 0], Inner_Engine: [[0.03, 0.03, 0.032], 0.7, 0.3], Glass: [[0.02, 0.025, 0.03], 0.06, 0],
  Light: [[1, 0.98, 0.9], 0.2, 0], Light_Red: [[0.8, 0.03, 0.02], 0.2, 0], Light_Green: [[0.02, 0.7, 0.2], 0.2, 0], Body_Gray: [[0.62, 0.63, 0.64], 0.4, 0], Body_Gray_Nose_Gear_Detail: [[0.62, 0.63, 0.64], 0.4, 0],
};
/** painted by the airline's picture: how each vertex finds its place on it */
const PX = 2048, PM = 36.4, Y0 = 0, ROW = 690;                        // pixels, pixels a metre, the picture's foot, a side's height
const side = (x, y, z) => { const left = x > 0; return [(left ? 28.13 - z : z + 28.13) * PM, (left ? 0 : ROW) + ROW - (y - Y0) * PM]; };
const POD = { z0: 0, z1: 0, y0: 0, y1: 0, k: 80 };                        // the wing engines' cowls (measured below): the strip of the picture under the sides, 80 pixels a metre
const pod = (left, y, z) => [(left ? 0 : 640) + (left ? POD.z1 - z : z - POD.z0) * POD.k + 20, 2 * ROW + 20 + (POD.y1 - y) * POD.k];
const WHITE = [1700, 1900];
const white = new Set(["Body_White", "Body_White_Wing_Section"]);

// ---- every triangle, in the plane's own frame with its gear down ----------------------------------------
const parts = new Map();                                                 // bone|paint -> triangles
for (const n of root.listNodes()) for (const prim of n.getMesh()?.listPrimitives() ?? []) if (prim.getMaterial().getName() === "Body_Nacelle") {
  const m = world(n, DOWN), P = prim.getAttribute("POSITION"), b = new THREE.Box3();
  for (let i = 0; i < P.getCount(); i++) b.expandByPoint(new THREE.Vector3().fromArray(P.getElement(i, [])).applyMatrix4(m));
  Object.assign(POD, { z0: b.min.z, z1: b.max.z, y0: b.min.y, y1: b.max.y }); console.log("cowl", b.min.toArray().map(q => q.toFixed(2)), b.max.toArray().map(q => q.toFixed(2)));
}
const V = new THREE.Vector3(), N = new THREE.Vector3(), nm = new THREE.Matrix3();
for (const n of root.listNodes()) {
  const mesh = n.getMesh(); if (!mesh) continue;
  const m = world(n, DOWN); nm.getNormalMatrix(m);
  const line = path(n), moving = line.find(q => boneOf.has(q)), names = line.map(q => q.getName().replace(/_\d+$/, ""));
  const surf = names.find(q => SURFACE[q]), flip = m.determinant() < 0;
  for (const prim of mesh.listPrimitives()) {
    const mat = prim.getMaterial().getName(), P = prim.getAttribute("POSITION"), Q = prim.getAttribute("NORMAL"), T = prim.getAttribute("TEXCOORD_0"), I = prim.getIndices();
    const body = mat.startsWith("Body_White") || mat === "Body_Purple" || mat === "Body_Nacelle";
    const paint = body ? null : PAINT[mat]; if (!body && !paint) throw new Error(`no paint for ${mat}`);
    const v = [], u = [], nn = [];
    for (let i = 0; i < P.getCount(); i++) {
      V.fromArray(P.getElement(i, [])).applyMatrix4(m); N.fromArray(Q.getElement(i, [])).applyMatrix3(nm).normalize(); if (flip) N.negate();
      v.push(V.toArray()); nn.push(N.toArray()); u.push(T ? T.getElement(i, []) : [0, 0]);
    }
    for (let i = 0; i < I.getCount(); i += 3) {
      const t = [I.getScalar(i), I.getScalar(i + 1), I.getScalar(i + 2)]; if (flip) t.reverse();
      const cx = (v[t[0]][0] + v[t[1]][0] + v[t[2]][0]) / 3, cn = nn[t[0]][0] + nn[t[1]][0] + nn[t[2]][0];
      let bone = moving ? boneOf.get(moving) : 0, s = null;
      if (surf) { s = surface(SURFACE[surf], surf, Math.sign(cx)); bone = s.i; }
      const key = `${bone}|${body ? 0 : 1}`;
      if (!parts.has(key)) parts.set(key, { bone, group: body ? 0 : 1, v: [] });
      const list = parts.get(key).v;
      for (const k of t) {
        const [x, y, z] = v[k]; let uv, col = [1, 1, 1], sf = [0.3, 0];
        if (body) {
          if (mat === "Body_Nacelle") uv = pod(cx > 0 ? cn > 0 : cn >= 0, y, z);
          else if (white.has(mat) && moving) uv = WHITE;
          else uv = side(Math.abs(cx) < 0.02 ? cn : cx, y, z);
          uv = [uv[0] / PX, uv[1] / PX];
        } else {
          [col, ...sf] = paint;
          uv = mat === "Metal_Wings" ? u[k] : [0.99, 0.99];                // (the wings' own picture has its panel lines; everything else a plain corner of it)
        }
        s?.pts.push([x, y, z]);
        list.push([x, y, z, ...nn[k], ...uv, ...col, ...sf]);
      }
    }
  }
}

// ---- where each control surface hinges: along its front edge -------------------------------------------
for (const { i, pts } of surfaces.values()) {
  const b = bones[i], rud = b.name === "rudder", span = rud ? 1 : 0;
  const at = pts.map(p => Math.abs(p[span])), lo = Math.min(...at), hi = Math.max(...at);
  const edge = (a, c) => { const q = pts.filter(p => Math.abs(p[span]) >= a && Math.abs(p[span]) <= c), z = Math.max(...q.map(p => p[2])), f = q.filter(p => p[2] > z - 0.12); return new THREE.Vector3(...[0, 1, 2].map(k => f.reduce((s, p) => s + p[k], 0) / f.length)); };
  const w = (hi - lo) * 0.12, a = edge(lo, lo + w), c = edge(hi - w, hi);
  b.point = a.toArray(); b.axis = c.sub(a).normalize().toArray();
  if (!rud && b.axis[0] < 0) b.axis = b.axis.map(q => -q);
  if (rud && b.axis[1] < 0) b.axis = b.axis.map(q => -q);
}

// ---- the levels of detail ------------------------------------------------------------------------------
const STRIDE = 13;
function weld(list) {
  const map = new Map(), v = [], idx = [];
  for (const p of list) {
    const k = p.map((q, i) => Math.round(q * (i < 3 ? 500 : i < 6 ? 40 : i < 8 ? 4096 : 100))).join();
    let j = map.get(k); if (j === undefined) { j = v.length; map.set(k, j); v.push(p); }
    idx.push(j);
  }
  const t = []; for (let i = 0; i < idx.length; i += 3) if (idx[i] !== idx[i + 1] && idx[i + 1] !== idx[i + 2] && idx[i] !== idx[i + 2]) t.push(idx[i], idx[i + 1], idx[i + 2]);
  return { v, idx: new Uint32Array(t) };
}
const SMALL = [0, 0.35, 1.6];                                            // parts smaller than this left out (m), by level
const ERR = [0.006, 0.05, 0.22];                                         // how far a surface may move (m)
const lods = [];
for (let L = 0; L < 3; L++) {
  const groups = [[], []];
  for (const { bone, group, v: list } of parts.values()) {
    if (L === 2 && bones[bone].name === "fan") { /* kept: the engine's face */ }
    const { v, idx } = weld(list);
    // (loose pieces too small to see from there left out)
    const p = new Float32Array(v.length * 3), a = new Float32Array(v.length * 5);
    v.forEach((q, i) => { p.set(q.slice(0, 3), i * 3); a.set([q[3], q[4], q[5], q[6] * 2, q[7] * 2], i * 5); });
    const box = new THREE.Box3().setFromArray(p), size = box.getSize(new THREE.Vector3()).length();
    if (size < SMALL[L]) continue;
    const scale = MeshoptSimplifier.getScale(p, 3), w = L === 2 ? 0.02 : 0.12;
    let keep = idx;
    // (the paint's picture must not slide: the texture's place weighs as much as the shape)
    const [r] = MeshoptSimplifier.simplifyWithAttributes(idx, p, 3, a, 5, [w, w, w, 1, 1], null, 0, ERR[L] / scale, L === 2 ? ["Prune"] : ["Prune"]);
    keep = r;
    groups[group].push({ bone, v, idx: keep });
  }
  const verts = [], index = [], ranges = [];
  for (const g of groups) {
    const from = index.length;
    // (bones in order, the gear's last: from far off it's drawn or not by the range alone)
    g.sort((a, b) => (bones[a.bone].name === "gear") - (bones[b.bone].name === "gear"));
    let gear = -1;
    for (const { bone, v, idx } of g) {
      if (bones[bone].name === "gear" && gear < 0) gear = index.length;
      const map = new Map();
      for (const i of idx) { let j = map.get(i); if (j === undefined) { j = verts.length; map.set(i, j); verts.push([...v[i], bone]); } index.push(j); }
    }
    ranges.push([from, index.length - from, (gear < 0 ? index.length : gear) - from]);
  }
  lods.push({ verts, index, ranges });
  console.log(`level ${L}: ${verts.length} corners, ${index.length / 3} triangles, painted ${ranges[0][1] / 3}, metal ${ranges[1][1] / 3}, without gear ${(ranges[0][2] + ranges[1][2]) / 3}`);
}

// ---- the gear's movement: each bone from where it is, down, at POSES moments from up to down ---------------
const pose = new Float32Array(bones.filter(b => b.name === "gear").length * POSES * 7); let o = 0;
const T = new THREE.Vector3(), R = new THREE.Quaternion(), Sc = new THREE.Vector3();
for (const b of bones) if (b.name === "gear") {
  const back = world(b.node, DOWN).invert();
  for (let k = 0; k < POSES; k++) {
    world(b.node, UP + (DOWN - UP) * k / (POSES - 1)).multiply(back).decompose(T, R, Sc);
    if (o % (POSES * 7) && R.dot(new THREE.Quaternion().fromArray(pose, o - 4)) < 0) R.set(-R.x, -R.y, -R.z, -R.w);
    pose.set([...T.toArray(), ...R.toArray()], o); o += 7;
  }
}
// where the wheels touch, and the lights
const low = lods[0].verts.reduce((m, v) => Math.min(m, v[1]), 9);
const wheel = (test) => { const q = lods[0].verts.filter(v => bones[v[13]].name === "gear" && test(v[2])), y = Math.min(...q.map(v => v[1])), f = q.filter(v => v[1] < y + 0.08); return { y, z: f.reduce((s, v) => s + v[2], 0) / f.length }; };
const nose = wheel(z => z > 12), main = wheel(z => z < 4);
// (its fin stands 1.3 m too tall: 17.7 m from the ground to its top, as the maker has it, sat on all its wheels; drawn in above the engine through it)
const LEAN = Math.atan2(nose.y - main.y, nose.z - main.z), stood = v => v[1] * Math.cos(LEAN) - (v[2] - main.z) * Math.sin(LEAN), ENGINE = 12.4;
{
  const top = lods[0].verts.reduce((a, v) => (stood(v) > stood(a) ? v : a)), k = (17.7 - stood([0, ENGINE, top[2]])) / (stood(top) - stood([0, ENGINE, top[2]])), down = y => (y > ENGINE ? ENGINE + (y - ENGINE) * k : y);
  for (const l of lods) for (const v of l.verts) if (v[2] < -10) v[1] = down(v[1]);
  for (const b of bones) if (b.name === "rudder") { const q = b.point.map((p, i) => p + b.axis[i] * 4), a = [b.point[0], down(b.point[1]), b.point[2]], c = [q[0], down(q[1]), q[2]], d = c.map((p, i) => p - a[i]), L = Math.hypot(...d); b.point = a; b.axis = d.map(p => p / L); }
}
const box = [0, 1, 2].map(k => lods[0].verts.reduce((a, v) => [Math.min(a[0], v[k]), Math.max(a[1], v[k])], [99, -99])), find = (f, test = () => true) => lods[0].verts.filter(test).reduce((a, v) => (f(v) > f(a) ? v : a)).slice(0, 3), fixed = v => v[13] === 0 && Math.abs(v[0] + 0.25) < 0.9 && v[2] > -8 && v[2] < 13;
const at = (v, dy = 0) => [v[0], v[1] + dy, v[2]].map(q => +q.toFixed(3)), crown = find(v => v[1], fixed), foot = find(v => (v[1] > 2 ? -v[1] : -99), fixed);
const head = {
  type: "dc10", size: [box[2][1] - box[2][0], box[0][1] - box[0][0], Math.max(...lods[0].verts.map(stood))].map(q => +q.toFixed(3)), radius: 34,
  lamps: { left: at(find(v => v[0])), right: at(find(v => -v[0])), tail: at(find(v => -v[2])), top: at(crown, 0.12), belly: at(foot, -0.12), landing: [4.85, 4.2, 3.1], taxi: [-0.25, 1.9, 16.8] },
  bones: bones.map(({ node, ...b }) => ({ ...b, ...(b.point ? { point: b.point.map(q => +q.toFixed(3)), axis: b.axis.map(q => +q.toFixed(4)) } : {}) })), poses: POSES, scale: 1 / 1100,
  lods: lods.map(l => ({ verts: l.verts.length, index: l.index.length, ranges: l.ranges })), ground: +low.toFixed(3), nose: [+nose.z.toFixed(2), +nose.y.toFixed(3)], main: [+main.z.toFixed(2), +main.y.toFixed(3)],
};
writePlane(out, head, pose, lods, { places: 1100, small: true });
console.log(JSON.stringify({ size: head.size, ground: head.ground, nose: head.nose, main: head.main, bones: bones.length }));
console.log(head.bones.filter(b => b.point).map(b => `${b.name} ${b.side ?? ""} ${b.point} | ${b.axis}`).join("\n"));
