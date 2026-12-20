// Builds the driveable vehicle models in public/assets/vehicles from Sketchfab models (CC BY 4.0,
// see VEHICLES below).
//
//   node tools/build-vehicles.mjs <folder with the raw .glb downloads, named <uid>.glb>
//
// A raw download comes in its maker's own size, turn and place (the Cybertruck's: about 0.58 of
// real size, off to one side of the origin, its wheels hanging 0.18 m under it) with its parts split
// by material and every wheel a copy of the same one. For each vehicle this tool:
//
//   - puts every part in the game's vehicle frame: metres, front +z, +x the vehicle's left, y up,
//     the bottom of its tyres on y = 0, centred along and across; scaled evenly to its real length;
//   - joins the body's parts into one mesh per material, named for what it is (the stainless
//     "steel", the "glass", the glossy "gloss" (window frames, the bed's cover), the matt "trim",
//     the "front" and "rear" lamps), drops the pictures' UVs (it has none);
//   - keeps one wheel (its tyre and rim), in its own frame: its axle along x, the outside face
//     towards +x, its middle at the origin; and writes where the four go, with the scale and the
//     model's size, in the file's extras;
//   - writes it meshopt-compressed (three.js reads it with its MeshoptDecoder).
//
// The game cuts the driver's door out of the body, builds the cabin and lights the lamps from these
// parts when it loads the file (src/world/traffic/cybertruck.ts), so nothing here knows about
// driving. Writes public/assets/vehicles/<name>.glb and CREDITS.md.

import { writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Document, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { meshopt } from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "../public/assets/vehicles");
const src = process.argv[2];
if (!src) {
  console.error("usage: node tools/build-vehicles.mjs <folder with <uid>.glb downloads>");
  process.exit(1);
}

/**
 * The vehicles: file name, Sketchfab uid, title, author (and their Sketchfab name); `length` its
 * real length (m: the scale); `parts`: the source's materials, by what each is; `wheel`: the
 * material names of a wheel's tyre and rim, and the node of the one kept (the front left).
 */
export const VEHICLES = [
  {
    name: "cybertruck", uid: "f12e67159f75486bb21213e573520612", title: "Tesla Cybertruck", author: "Lexyc16", user: "Lexyc16",
    // (Tesla: 5,683 mm long, 3,807 mm between the axles; the model's own proportions give 3.67 m at that length)
    length: 5.683,
    parts: { "Material": "steel", "Material.001": "glass", "Material.002": "gloss", "Material.003": "trim", "Material.004": "front", "Material.005": "rear" },
    wheel: { tyre: "Material.006", rim: "Material.007", keep: "Circle.001_8" },
  },
];

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptEncoder.ready;
io.registerDependencies({ "meshopt.encoder": MeshoptEncoder });

/** every triangle of the file in world terms, with the material and the node it came from */
async function gather(file) {
  const doc = await io.read(file);
  const parent = new Map();
  for (const n of doc.getRoot().listNodes()) for (const c of n.listChildren()) parent.set(c, n);
  const nodeOf = n => { for (let p = n; p; p = parent.get(p)) if (/^Circle/.test(p.getName())) return p; return null; };
  const parts = [];
  const v = [0, 0, 0], nn = [0, 0, 0];
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const M = node.getWorldMatrix();
    // (the normal matrix: the inverse transpose of M's upper 3×3; the wheels are scaled unevenly)
    const a = [M[0], M[1], M[2], M[4], M[5], M[6], M[8], M[9], M[10]];
    const det = a[0] * (a[4] * a[8] - a[5] * a[7]) - a[3] * (a[1] * a[8] - a[2] * a[7]) + a[6] * (a[1] * a[5] - a[2] * a[4]);
    const Nm = [a[4] * a[8] - a[5] * a[7], a[5] * a[6] - a[3] * a[8], a[3] * a[7] - a[4] * a[6], a[2] * a[7] - a[1] * a[8], a[0] * a[8] - a[2] * a[6], a[1] * a[6] - a[0] * a[7], a[1] * a[5] - a[2] * a[4], a[2] * a[3] - a[0] * a[5], a[0] * a[4] - a[1] * a[3]];
    const wheelNode = nodeOf(node);
    for (const p of mesh.listPrimitives()) {
      const pos = p.getAttribute("POSITION"), nor = p.getAttribute("NORMAL"), idx = p.getIndices();
      if (!pos || p.getMode() !== 4) continue;
      const count = pos.getCount();
      const P = new Float32Array(count * 3), N = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        pos.getElement(i, v);
        for (let k = 0; k < 3; k++) P[i * 3 + k] = M[k] * v[0] + M[4 + k] * v[1] + M[8 + k] * v[2] + M[12 + k];
        if (nor) nor.getElement(i, nn); else nn.splice(0, 3, 0, 1, 0);
        const nx = Nm[0] * nn[0] + Nm[3] * nn[1] + Nm[6] * nn[2], ny = Nm[1] * nn[0] + Nm[4] * nn[1] + Nm[7] * nn[2], nz = Nm[2] * nn[0] + Nm[5] * nn[1] + Nm[8] * nn[2];
        const l = Math.hypot(nx, ny, nz) || 1;
        N[i * 3] = nx / l; N[i * 3 + 1] = ny / l; N[i * 3 + 2] = nz / l;
      }
      const I = idx ? Uint32Array.from(idx.getArray()) : Uint32Array.from({ length: count }, (_, i) => i);
      // (a mirrored node turns its triangles inside out)
      if (det < 0) for (let i = 0; i < I.length; i += 3) { const s = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = s; }
      const centre = wheelNode ? wheelNode.getWorldTranslation() : null;
      parts.push({ P, N, I, material: p.getMaterial()?.getName() ?? "", node: wheelNode?.getName() ?? null, centre });
    }
  }
  return parts;
}

/** the bounds of some parts' corners */
function bounds(parts) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) for (let i = 0; i < p.P.length; i += 3) for (let k = 0; k < 3; k++) {
    lo[k] = Math.min(lo[k], p.P[i + k]); hi[k] = Math.max(hi[k], p.P[i + k]);
  }
  return { lo, hi };
}

/** some parts as one mesh, each corner moved by `f` (position) */
function joined(parts, f) {
  let nv = 0, ni = 0;
  for (const p of parts) { nv += p.P.length / 3; ni += p.I.length; }
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), I = new Uint32Array(ni);
  let vo = 0, io_ = 0;
  const q = [0, 0, 0];
  for (const p of parts) {
    const c = p.P.length / 3;
    for (let i = 0; i < c; i++) {
      f(p.P[i * 3], p.P[i * 3 + 1], p.P[i * 3 + 2], q);
      P.set(q, (vo + i) * 3);
      N.set([p.N[i * 3], p.N[i * 3 + 1], p.N[i * 3 + 2]], (vo + i) * 3);
    }
    for (let i = 0; i < p.I.length; i++) I[io_ + i] = p.I[i] + vo;
    vo += c; io_ += p.I.length;
  }
  return { P, N, I };
}

const r3 = x => Math.round(x * 1000) / 1000;

async function build(t) {
  const file = join(src, `${t.uid}.glb`);
  if (!existsSync(file)) { console.warn(`missing ${file}: ${t.name} not built`); return null; }
  const parts = await gather(file);
  const body = parts.filter(p => !p.node), wheels = parts.filter(p => p.node);
  const unknown = [...new Set(body.map(p => p.material))].filter(m => !t.parts[m]);
  if (unknown.length) throw new Error(`${t.name}: no role for ${unknown.join(", ")}`);
  // the frame: centred along and across on the body, the tyres' bottom on the ground, scaled to its real length
  const b = bounds(body), tyres = bounds(wheels.filter(p => p.material === t.wheel.tyre));
  const k = t.length / (b.hi[2] - b.lo[2]);
  const cx = (b.lo[0] + b.hi[0]) / 2, cz = (b.lo[2] + b.hi[2]) / 2, gy = tyres.lo[1];
  const toFrame = (x, y, z, o) => { o[0] = (x - cx) * k; o[1] = (y - gy) * k; o[2] = (z - cz) * k; };
  const doc = new Document();
  doc.createBuffer();
  const scene = doc.createScene(t.name);
  const add = (name, m) => {
    const prim = doc.createPrimitive()
      .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(m.P))
      .setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(m.N))
      .setIndices(doc.createAccessor().setType("SCALAR").setArray(m.I))
      .setMaterial(doc.createMaterial(name).setDoubleSided(true));
    scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
    return m.I.length / 3;
  };
  let tris = 0;
  for (const [material, role] of Object.entries(t.parts)) tris += add(role, joined(body.filter(p => p.material === material), toFrame));
  // one wheel, in its own frame (the node's middle at the origin: what it turns about)
  const keep = wheels.filter(p => p.node === t.wheel.keep), c = keep[0].centre;
  const toWheel = (x, y, z, o) => { o[0] = (x - c[0]) * k; o[1] = (y - c[1]) * k; o[2] = (z - c[2]) * k; };
  const wt = add("tyre", joined(keep.filter(p => p.material === t.wheel.tyre), toWheel));
  const wr = add("rim", joined(keep.filter(p => p.material === t.wheel.rim), toWheel));
  const tb = bounds(keep.filter(p => p.material === t.wheel.tyre).map(p => ({ P: joined([p], toWheel).P })));
  // where the four wheels go (each node's middle), and how big a wheel is
  const spots = [...new Set(wheels.map(p => p.node))].map(n => {
    const w = wheels.find(p => p.node === n).centre, q = [0, 0, 0];
    toFrame(w[0], w[1], w[2], q);
    return { x: r3(q[0]), y: r3(q[1]), z: r3(q[2]) };
  });
  const fb = bounds(body.map(p => ({ P: joined([p], toFrame).P })));
  scene.setExtras({
    source: `https://sketchfab.com/3d-models/${t.uid}`, author: t.author, licence: "CC BY 4.0",
    scale: Math.round(k * 1e5) / 1e5,
    size: { length: r3(fb.hi[2] - fb.lo[2]), width: r3(fb.hi[0] - fb.lo[0]), height: r3(fb.hi[1]) },
    wheels: spots, wheel: { radius: r3(-tb.lo[1]), width: r3(tb.hi[0] - tb.lo[0]), outside: r3(tb.hi[0]), inside: r3(tb.lo[0]) },
  });
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  const dst = join(out, `${t.name}.glb`);
  const bin = await io.writeBinary(doc);
  writeFileSync(dst, bin);
  console.log(`${t.name}: ${tris} triangles in the body, ${wt + wr} a wheel, ${(bin.length / 1024).toFixed(0)} KB; scale ${k.toFixed(4)}`, JSON.stringify(scene.getExtras()));
  return t;
}

mkdirSync(out, { recursive: true });
const built = [];
for (const t of VEHICLES) { const r = await build(t); if (r) built.push(r); }
if (built.length === VEHICLES.length) {
  const lines = [
    "# Vehicle models: credits", "",
    "Every model in this folder is made from a model published on Sketchfab under **CC BY 4.0**",
    "(<https://creativecommons.org/licenses/by/4.0/>). Built by `tools/build-vehicles.mjs` (see ASSETS.md).", "",
    "| File | Credit |", "|---|---|",
    ...VEHICLES.map(t => `| \`${t.name}.glb\` | "${t.title}" (<https://sketchfab.com/3d-models/${t.uid}>) by [${t.author}](https://sketchfab.com/${t.user}), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Modified: rescaled to real size and moved into the game's frame, parts joined by material, one wheel kept for all four; in the game the driver's door is cut out of the body and a cabin built inside it. |`),
    "",
  ];
  writeFileSync(join(out, "CREDITS.md"), lines.join("\n"));
}
