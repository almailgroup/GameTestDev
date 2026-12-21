// Builds the prop models in public/assets/props from Sketchfab models (CC BY 4.0, see PROPS below).
//
//   node tools/build-props.mjs <folder with the raw .glb downloads, named <uid>.glb> [name ...]
//
// The raw downloads are 0.5–15 MB each, 12 to 570k triangles in one to a dozen materials, in every
// size and turn. For each one this tool:
//
//   - keeps the parts asked for (some files hold two or three things: one is kept), joins them into
//     one mesh in metres, y up, its foot at the origin, its front to +z, scaled to its real size;
//   - packs all its pictures into one atlas (parts with no picture get their own colour in it), and
//     the normal maps into a second, half size;
//   - keeps one material (alpha-tested and double sided for the bushes and grass cut out of cards);
//   - simplifies it twice with meshoptimizer: "lod0" (near) and "lod1" (farther);
//   - writes it with WebP pictures and meshopt-compressed geometry (three.js reads both).
//
// Writes public/assets/props/<name>.glb (two nodes, "lod0" and "lod1") and CREDITS.md (the Kuwaiti
// flag picture already in that folder is ours and is left alone). The game (src/world/env/Props.ts)
// fits each model to the size of the thing it stands in for, so the sizes here are only typical.

import { writeFileSync, mkdirSync, existsSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Document, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTTextureWebP } from "@gltf-transform/extensions";
import { metalRough, meshopt } from "@gltf-transform/functions";
import { MeshoptSimplifier, MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "../public/assets/props");
const src = process.argv[2];
const only = new Set(process.argv.slice(3));
if (!src) {
  console.error("usage: node tools/build-props.mjs <folder with <uid>.glb downloads> [name ...]");
  process.exit(1);
}

/**
 * The props: file name, Sketchfab uid, title, author (and their Sketchfab name); `h` its height
 * (m); `yaw` the turn (degrees) that brings its front to +z; `atlas` the picture size (px); the
 * triangles wanted near (lod0) and farther (lod1); `cards`: cut out of its pictures (alpha test);
 * `keep`: which parts to keep, by the name of a node above them, or `half`: the pieces on one side
 * of the middle along an axis ("-x", "+x"); `drop`: parts left out (by node name); `smooth`: its
 * normals smoothed (see `smooth`); `sloppy`: a mesh that won't simplify edge by edge;
 * `gain`: its colours brightened; `cover`: patches of its picture painted over with the picture just
 * beside them (`[x0, y0, x1, y1, dx]`, in shares of the picture: stencilled marks taken off); `rough`/`metal`: the material.
 */
export const PROPS = [
  // the desert
  { name: "scrub-dry", uid: "5a5419c67770470586025bb2f2666397", title: "Dried-up-Bush", author: "sx-y-za", user: "sxyza", h: 0.9, atlas: 512, lod0: 12, lod1: 12, cards: true, cutoff: 0.4, gain: 1.6 },
  { name: "grass-dry", uid: "d1484537470441b999d37077aeb9b47a", title: "Dry grass", author: "Pixel-bit", user: "Pixel-bit", h: 0.7, atlas: 512, lod0: 112, lod1: 112, cards: true, cutoff: 0.4 },
  { name: "rock-tan", uid: "585b09b796e745be960f80fdb6bcd4a0", title: "Granite stone brown 02", author: "3dhdscan", user: "3dhdscan", h: 0.7, atlas: 512, lod0: 1200, lod1: 260, rough: 0.95 },
  { name: "rock-red", uid: "3b8de09bc6344f46a493d86e4e4d9678", title: "Rock Stone 14 .::RAWscan::.", author: "Andrea Spognetta (Spogna)", user: "spogna", h: 0.55, atlas: 512, lod0: 1000, lod1: 240, rough: 0.95 },
  { name: "rock-pale", uid: "98cfb014188245a984d174c294a494b7", title: "Rock Stone 11 .::RAWscan::.", author: "Andrea Spognetta (Spogna)", user: "spogna", h: 0.6, atlas: 512, lod0: 1000, lod1: 240, rough: 0.95 },
  { name: "camel", uid: "3e1ddd35d0f045ab84177f6f68678ef3", title: "Dromedary", author: "planeta-elefante", user: "planeta-elefante", h: 2.1, yaw: 0, atlas: 512, lod0: 3400, lod1: 900, rough: 0.9 },
  { name: "camel-dark", uid: "4431e22e592c4cf1a126c11c3771a811", title: "Camel", author: "local.yany", user: "local.yany", h: 2.2, yaw: 0, atlas: 512, lod0: 3400, lod1: 900, rough: 0.9 },
  { name: "bedouin-tent", uid: "7116751ea8244385ac9837bc919db50b", title: "Modern Bedouin Tent - Type 1 ( High Poly )", author: "Jamil_Khalili", user: "Jamil_Khalili", h: 4.1, atlas: 256, lod0: 4000, lod1: 1200, rough: 0.95 },
  { name: "generator", uid: "0fd0fdbd068d45ff9fd076ba5bf36a9f", title: "Power Generator thing", author: "tboiston", user: "tboiston", h: 1.55, atlas: 512, lod0: 2100, lod1: 500, rough: 0.6, metal: 0.3 },
  { name: "gas-cylinder", uid: "8b34f343620a446db693ffe9eb93449c", title: "Gas Cylinder_10MB", author: "Mehdi Shahsavan", user: "ahmagh2e", h: 0.62, atlas: 256, lod0: 700, lod1: 160, rough: 0.6, metal: 0.4, smooth: true },
  { name: "tyres", uid: "ee5c23e22d754841ab101fa3f6f55a9e", title: "Low-Poly Tires", author: "CommonSpence", user: "commonspence", h: 0.24, keep: /^TireCluster1$/, atlas: 512, lod0: 930, lod1: 300, cards: true, rough: 0.9 },
  // the city
  { name: "jersey", uid: "3064d9fb498c459e8f94e621dc7e9936", title: "Simple Jersey Barrier", author: "Blender3D", user: "Blender3D", h: 0.81, yaw: 90, atlas: 512, lod0: 810, lod1: 120, rough: 0.95 },
  { name: "ac-unit", uid: "842688f07aa44a3e8af07181848569d2", title: "Realistic Air Conditioning Unit", author: "LukeModels75", user: "lucss_3d", h: 0.66, yaw: 180, drop: /^(Cylinder_2|Cube(\.00[1-3])?_\d)$/, atlas: 512, lod0: 600, lod1: 160, rough: 0.6, metal: 0.2 },
  { name: "water-tank", uid: "1745c92e50b441c6bf6588e11cdba538", title: "Overhead Water tank", author: "Nodeaxis Interactive", user: "ar.jethin", h: 1.6, half: "-x", atlas: 512, lod0: 400, lod1: 160, rough: 0.7 },
  { name: "dish", uid: "65437bb826e1494d83e0e396fe798877", title: "Home TV Satellite Dish", author: "Lane Wallace", user: "lanewallace2623", h: 1.0, yaw: 0, gain: 2.1, atlas: 256, lod0: 1400, lod1: 300, rough: 0.5, metal: 0.4 },
  { name: "dumpster", uid: "3836ff67877248c2a820e6a969984aac", title: "Trash can", author: "bazz4r", user: "bazz4r", h: 1.3, keep: /^group$/, cover: [[0.03, 0.28, 0.115, 0.37, 0.13]], atlas: 512, lod0: 1500, lod1: 350, rough: 0.7, metal: 0.1 },
  { name: "plastic-chair", uid: "4a92b3b9964c446cb5ec9eff053d830c", title: "Aged Plastic Garden Chair", author: "Nikoleta.Zhecheva", user: "Nikoleta.Zhecheva", h: 0.83, yaw: 0, atlas: 512, lod0: 1400, lod1: 300, rough: 0.6 },
  { name: "traffic-cone", uid: "8cdac192abd044988c314eeb6377a3a0", title: "Traffic cone (Game ready)", author: "PT34", user: "PT34", h: 0.72, atlas: 256, lod0: 500, lod1: 120, rough: 0.6 },
  { name: "bench", uid: "01a5b64427984632bb44242da3813bb1", title: "Classic Park Bench (Low Poly)", author: "Berk Gedik", user: "berkgedik", h: 0.9, yaw: 0, atlas: 512, lod0: 1500, lod1: 300, rough: 0.8 },
  { name: "bus-shelter", uid: "32cc4c5f6aa147acabdb173e2d2373fa", title: "Standard Bus Stop", author: "Pukka Films", user: "pukkafilms", h: 2.9, yaw: 0, atlas: 512, lod0: 3000, lod1: 700, rough: 0.5, metal: 0.3 },
  // the shore
  { name: "beach-umbrella", uid: "bc2b553cf87142ada6a721e73d3d96b8", title: "Beach umbrella", author: "damien59492", user: "damien59492", h: 2.5, atlas: 256, lod0: 800, lod1: 200, rough: 0.8 },
  { name: "fishing-boat", uid: "2f894eb760ca49eca14c38c2d49058a1", title: "Fishing boat", author: "Aurélien Duval", user: "aurelien.d", h: 6.5, yaw: 90, atlas: 512, lod0: 4000, lod1: 900, rough: 0.7 },
];

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;
await MeshoptEncoder.ready;
io.registerDependencies({ "meshopt.encoder": MeshoptEncoder });

/** whether a node or anything above it is named so */
const under = (node, re) => { for (let n = node; n; n = n.getParentNode?.()) if (re.test(n.getName())) return true; return false; };

/** one prop: the parts kept, joined, in world terms */
async function gather(file, t) {
  const doc = await io.read(file);
  if (doc.getRoot().listExtensionsUsed().some(e => e.extensionName === "KHR_materials_pbrSpecularGlossiness")) await doc.transform(metalRough());
  // (gltf-transform's nodes don't know their parents: find them)
  const parent = new Map();
  for (const n of doc.getRoot().listNodes()) for (const c of n.listChildren()) parent.set(c, n);
  for (const n of doc.getRoot().listNodes()) n.getParentNode = () => parent.get(n) ?? null;
  const parts = [];
  const v = [0, 0, 0], n = [0, 0, 0], tt = [0, 0];
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh || (t.keep && !under(node, t.keep)) || (t.drop && under(node, t.drop))) continue;
    const M = node.getWorldMatrix();
    // the normal matrix: the inverse transpose of M's upper 3×3 (some files scale unevenly)
    const a = [M[0], M[1], M[2], M[4], M[5], M[6], M[8], M[9], M[10]];
    const det = a[0] * (a[4] * a[8] - a[5] * a[7]) - a[3] * (a[1] * a[8] - a[2] * a[7]) + a[6] * (a[1] * a[5] - a[2] * a[4]);
    const sgn = det < 0 ? -1 : 1;
    const Nm = [a[4] * a[8] - a[5] * a[7], a[5] * a[6] - a[3] * a[8], a[3] * a[7] - a[4] * a[6], a[2] * a[7] - a[1] * a[8], a[0] * a[8] - a[2] * a[6], a[1] * a[6] - a[0] * a[7], a[1] * a[5] - a[2] * a[4], a[2] * a[3] - a[0] * a[5], a[0] * a[4] - a[1] * a[3]];
    for (const p of mesh.listPrimitives()) {
      const pos = p.getAttribute("POSITION"), nor = p.getAttribute("NORMAL"), uv = p.getAttribute("TEXCOORD_0"), idx = p.getIndices();
      if (!pos || p.getMode() !== 4) continue;
      const count = pos.getCount();
      const P = new Float32Array(count * 3), N = new Float32Array(count * 3), U = new Float32Array(count * 2);
      for (let i = 0; i < count; i++) {
        pos.getElement(i, v);
        P[i * 3] = M[0] * v[0] + M[4] * v[1] + M[8] * v[2] + M[12];
        P[i * 3 + 1] = M[1] * v[0] + M[5] * v[1] + M[9] * v[2] + M[13];
        P[i * 3 + 2] = M[2] * v[0] + M[6] * v[1] + M[10] * v[2] + M[14];
        if (nor) nor.getElement(i, n); else n.splice(0, 3, 0, 1, 0);
        const nx = Nm[0] * n[0] + Nm[3] * n[1] + Nm[6] * n[2], ny = Nm[1] * n[0] + Nm[4] * n[1] + Nm[7] * n[2], nz = Nm[2] * n[0] + Nm[5] * n[1] + Nm[8] * n[2];
        const l = Math.hypot(nx, ny, nz) || 1;
        N[i * 3] = nx / l; N[i * 3 + 1] = ny / l; N[i * 3 + 2] = nz / l;
        if (uv) { uv.getElement(i, tt); U[i * 2] = tt[0]; U[i * 2 + 1] = tt[1]; } else { U[i * 2] = 0.5; U[i * 2 + 1] = 0.5; }
      }
      let I = idx ? Uint32Array.from(idx.getArray()) : Uint32Array.from({ length: count }, (_, i) => i);
      // (a mirrored node turns its triangles inside out)
      if (sgn < 0) for (let i = 0; i < I.length; i += 3) { const s = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = s; }
      const mat = p.getMaterial();
      const color = uv ? mat?.getBaseColorTexture() ?? null : null;
      const normal = uv ? mat?.getNormalTexture() ?? null : null;
      const f = mat?.getBaseColorFactor() ?? [1, 1, 1, 1];
      // (the colour of a part without a picture, or the tint of one with: linear factors, as sRGB bytes)
      const srgb = c => Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055));
      parts.push({ P, N, U, I, color, normal, tint: [srgb(f[0]), srgb(f[1]), srgb(f[2])], name: mat?.getName() ?? "" });
    }
  }
  return parts;
}

/** Pack every part's picture into one atlas; remap the parts' UVs to it. */
async function atlas(parts, size, gain = 1, cover = []) {
  // each distinct picture (and tint), with the run of UVs (in whole tiles) its parts use
  const pics = new Map();
  for (const p of parts) {
    const key = `${p.color ? parts.indexOf(parts.find(q => q.color === p.color)) : "none"}|${p.tint.join(",")}`;
    let e = pics.get(key);
    if (!e) pics.set(key, e = { tex: p.color, normal: p.normal, tint: p.tint, u0: Infinity, u1: -Infinity, v0: Infinity, v1: -Infinity, parts: [] });
    if (!e.normal && p.normal) e.normal = p.normal;
    for (let i = 0; i < p.U.length; i += 2) {
      e.u0 = Math.min(e.u0, p.U[i]); e.u1 = Math.max(e.u1, p.U[i]);
      e.v0 = Math.min(e.v0, p.U[i + 1]); e.v1 = Math.max(e.v1, p.U[i + 1]);
    }
    e.parts.push(p);
  }
  const list = [...pics.values()];
  for (const e of list) {
    e.fu = Math.floor(e.u0 + 1e-4); e.fv = Math.floor(e.v0 + 1e-4);
    e.nu = Math.max(1, Math.ceil(e.u1 - e.fu - 1e-4)); e.nv = Math.max(1, Math.ceil(e.v1 - e.fv - 1e-4));
    // (a plain colour needs only a little patch)
    const [w, h] = e.tex ? e.tex.getSize() : [24, 24];
    e.w = w; e.h = h;
    if (!e.tex) e.nu = e.nv = 1;
  }
  const PAD = 4;
  let k = 1, place;
  for (let tries = 0; tries < 60; tries++, k *= 0.9) {
    place = pack(list.map(e => ({ w: Math.max(4, Math.round(e.w * e.nu * (e.tex ? k : 1))) + PAD * 2, h: Math.max(4, Math.round(e.h * e.nv * (e.tex ? k : 1))) + PAD * 2 })), size);
    if (place) break;
  }
  if (!place) throw new Error("atlas does not fit");
  const S = size, colorLayers = [], normalLayers = [];
  for (let i = 0; i < list.length; i++) {
    const e = list[i], r = place[i];
    const iw = r.w - PAD * 2, ih = r.h - PAD * 2;
    e.rect = { x: r.x + PAD, y: r.y + PAD, w: iw, h: ih };
    const tile = async (tex, fallback, tint) => {
      const tw = Math.max(1, Math.round(iw / e.nu)), th = Math.max(1, Math.round(ih / e.nv));
      let one = tex ? await sharp(Buffer.from(tex.getImage())).ensureAlpha().resize(tw, th, { fit: "fill" }).raw().toBuffer() : null;
      if (one && tint && (tint.some(c => c < 250) || gain !== 1)) for (let j = 0; j < one.length; j += 4) for (let c = 0; c < 3; c++) one[j + c] = Math.min(255, Math.round(one[j + c] * tint[c] / 255 * gain));
      if (one && tint) for (const [x0, y0, x1, y1, dx] of cover) {
        const sx = Math.round(dx * tw);
        for (let y = Math.floor(y0 * th); y < Math.ceil(y1 * th); y++) for (let x = Math.floor(x0 * tw); x < Math.ceil(x1 * tw); x++) {
          const o = (y * tw + x) * 4, s = (y * tw + Math.min(tw - 1, x + sx)) * 4;
          one.copy(one, o, s, s + 4);
        }
      }
      const mu = Math.ceil(PAD / tw) + 1, mv = Math.ceil(PAD / th) + 1;
      const W = tw * (e.nu + 2 * mu), H = th * (e.nv + 2 * mv);
      const big = Buffer.alloc(W * H * 4);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const o = (y * W + x) * 4;
        if (one) { const s = ((y % th) * tw + (x % tw)) * 4; one.copy(big, o, s, s + 4); }
        else big.set(fallback, o);
      }
      const img = sharp(big, { raw: { width: W, height: H, channels: 4 } });
      const cut = await img.extract({ left: mu * tw - PAD, top: mv * th - PAD, width: tw * e.nu + PAD * 2, height: th * e.nv + PAD * 2 }).png().toBuffer();
      const fit = await sharp(cut).resize(iw + PAD * 2, ih + PAD * 2, { fit: "fill" }).png().toBuffer();
      return { input: fit, left: r.x, top: r.y };
    };
    colorLayers.push(await tile(e.tex, [...e.tint.map(c => Math.min(255, Math.round(c * gain))), 255], e.tint));
    normalLayers.push(await tile(e.normal, [128, 128, 255, 255], null));
    for (const p of e.parts) for (let j = 0; j < p.U.length; j += 2) {
      const u = e.tex ? (p.U[j] - e.fu) / e.nu : 0.5, vv = e.tex ? (p.U[j + 1] - e.fv) / e.nv : 0.5;
      p.U[j] = (e.rect.x + u * e.rect.w) / S;
      p.U[j + 1] = (e.rect.y + vv * e.rect.h) / S;
    }
  }
  const color = await sharp({ create: { width: S, height: S, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(colorLayers).webp({ quality: 82, alphaQuality: 90 }).toBuffer();
  const hasNormal = list.some(e => e.normal);
  const normalFull = await sharp({ create: { width: S, height: S, channels: 4, background: { r: 128, g: 128, b: 255, alpha: 1 } } }).composite(normalLayers).png().toBuffer();
  const normal = hasNormal ? await sharp(normalFull).removeAlpha().resize(S / 2, S / 2).webp({ quality: 80 }).toBuffer() : null;
  return { color, normal };
}

/** shelf packing of rectangles into a square; null if they don't fit */
function pack(rects, S) {
  const order = rects.map((r, i) => i).sort((a, b) => rects[b].h - rects[a].h);
  const res = [];
  let x = 0, y = 0, row = 0;
  for (const i of order) {
    const r = rects[i];
    if (r.w > S) return null;
    if (x + r.w > S) { x = 0; y += row; row = 0; }
    if (y + r.h > S) return null;
    res[i] = { x, y, w: r.w, h: r.h };
    x += r.w; row = Math.max(row, r.h);
  }
  return res;
}

/** the parts as one indexed mesh: position, normal, uv (8 floats a corner) */
function join_(parts) {
  let nv = 0, ni = 0;
  for (const p of parts) { nv += p.P.length / 3; ni += p.I.length; }
  const V = new Float32Array(nv * 8), I = new Uint32Array(ni);
  let vo = 0, io_ = 0;
  for (const p of parts) {
    const c = p.P.length / 3;
    for (let i = 0; i < c; i++) V.set([p.P[i * 3], p.P[i * 3 + 1], p.P[i * 3 + 2], p.N[i * 3], p.N[i * 3 + 1], p.N[i * 3 + 2], p.U[i * 2], p.U[i * 2 + 1]], (vo + i) * 8);
    for (let i = 0; i < p.I.length; i++) I[io_ + i] = p.I[i] + vo;
    vo += c; io_ += p.I.length;
  }
  return { V, I };
}

/**
 * Smooth normals for a rounded thing (an animal, a cylinder) whose download has them split face by
 * face: each corner gets the area-weighted normal of every face round its place (so the corners
 * at one place weld, and the simplifier can work across them).
 */
function smooth(V, I) {
  const key = i => `${V[i * 8].toFixed(5)},${V[i * 8 + 1].toFixed(5)},${V[i * 8 + 2].toFixed(5)}`;
  const acc = new Map();
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t], I[t + 1], I[t + 2]].map(i => i * 8);
    const ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2], vx = V[c] - V[a], vy = V[c + 1] - V[a + 1], vz = V[c + 2] - V[a + 2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const i of [I[t], I[t + 1], I[t + 2]]) { const k = key(i), e = acc.get(k) ?? [0, 0, 0]; e[0] += n[0]; e[1] += n[1]; e[2] += n[2]; acc.set(k, e); }
  }
  for (let i = 0, n = V.length / 8; i < n; i++) {
    const e = acc.get(key(i));
    if (!e) continue;
    const l = Math.hypot(...e) || 1;
    V[i * 8 + 3] = e[0] / l; V[i * 8 + 4] = e[1] / l; V[i * 8 + 5] = e[2] / l;
  }
}

/** weld corners that are the same in every way */
function weld(V, I) {
  const map = new Map(), res = [], remap = new Uint32Array(V.length / 8);
  for (let i = 0, n = V.length / 8; i < n; i++) {
    const key = Array.from(V.subarray(i * 8, i * 8 + 8), (x, j) => (j < 3 ? x.toFixed(5) : j < 6 ? x.toFixed(2) : x.toFixed(4))).join(",");
    let m = map.get(key);
    if (m === undefined) { m = res.length / 8; map.set(key, m); for (let j = 0; j < 8; j++) res.push(V[i * 8 + j]); }
    remap[i] = m;
  }
  return { V: Float32Array.from(res), I: I.map(i => remap[i]) };
}

/** keep the pieces (joined by shared places) whose middle is on one side of the whole's middle */
function half(V, I, side) {
  const axis = { x: 0, y: 1, z: 2 }[side[1]], s = side[0] === "+" ? 1 : -1;
  const n = V.length / 8, key = new Map(), pid = new Uint32Array(n);
  for (let i = 0; i < n; i++) { const k = `${V[i * 8].toFixed(4)},${V[i * 8 + 1].toFixed(4)},${V[i * 8 + 2].toFixed(4)}`; let q = key.get(k); if (q === undefined) key.set(k, q = key.size); pid[i] = q; }
  const up = Uint32Array.from({ length: key.size }, (_, i) => i), find = a => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
  for (let t = 0; t < I.length; t += 3) { const a = find(pid[I[t]]); up[find(pid[I[t + 1]])] = a; up[find(pid[I[t + 2]])] = a; }
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) { lo = Math.min(lo, V[i * 8 + axis]); hi = Math.max(hi, V[i * 8 + axis]); }
  const mid = (lo + hi) / 2, sum = new Map();
  for (let t = 0; t < I.length; t += 3) { const r = find(pid[I[t]]); const e = sum.get(r) ?? [0, 0]; e[0] += V[I[t] * 8 + axis]; e[1]++; sum.set(r, e); }
  const keep = [];
  for (let t = 0; t < I.length; t += 3) { const e = sum.get(find(pid[I[t]])); if ((e[0] / e[1] - mid) * s > 0) keep.push(I[t], I[t + 1], I[t + 2]); }
  return Uint32Array.from(keep);
}

/** a mesh of the corners `idx` uses (compacted) */
function compact(V, idx) {
  const map = new Int32Array(V.length / 8).fill(-1), keep = [], I = new Uint32Array(idx.length);
  for (let i = 0; i < idx.length; i++) {
    let m = map[idx[i]];
    if (m < 0) { m = map[idx[i]] = keep.length; keep.push(idx[i]); }
    I[i] = m;
  }
  const P = new Float32Array(keep.length * 3), N = new Float32Array(keep.length * 3), U = new Float32Array(keep.length * 2);
  keep.forEach((s, i) => { P.set(V.subarray(s * 8, s * 8 + 3), i * 3); N.set(V.subarray(s * 8 + 3, s * 8 + 6), i * 3); U.set(V.subarray(s * 8 + 6, s * 8 + 8), i * 2); });
  return { P, N, U, I };
}

/** simplified to about `target` triangles (no further than the error allows) */
function simplify(V, I, target, sloppy = false) {
  if (I.length / 3 <= target) return I;
  const n = V.length / 8, pos = new Float32Array(n * 3), attr = new Float32Array(n * 5);
  for (let i = 0; i < n; i++) { pos.set(V.subarray(i * 8, i * 8 + 3), i * 3); attr.set(V.subarray(i * 8 + 3, i * 8 + 8), i * 5); }
  // (a mesh too broken to simplify edge by edge: by clusters of corners instead)
  if (sloppy) return MeshoptSimplifier.simplifySloppy(I, pos, 3, null, target * 3, 1)[0];
  let [r] = MeshoptSimplifier.simplifyWithAttributes(I, pos, 3, attr, 5, [0.4, 0.4, 0.4, 1, 1], null, target * 3, 0.05, ["Prune"]);
  // (seams in a scan's pictures can hold it back: then let them go, a little)
  if (r.length / 3 > target * 1.6) [r] = MeshoptSimplifier.simplifyWithAttributes(I, pos, 3, attr, 5, [0.2, 0.2, 0.2, 0.3, 0.3], null, target * 3, 0.08, ["Prune", "Sparse"]);
  return r;
}

mkdirSync(out, { recursive: true });
const report = [];
for (const t of PROPS) {
  if (only.size && !only.has(t.name)) continue;
  const file = join(src, `${t.uid}.glb`);
  if (!existsSync(file)) { console.warn(`missing ${file}: skipped`); continue; }
  const parts = await gather(file, t);
  const rawTris = parts.reduce((s, p) => s + p.I.length / 3, 0);
  const pics = await atlas(parts, t.atlas, t.gain ?? 1, t.cover ?? []);
  let { V, I } = join_(parts);
  if (t.smooth) smooth(V, I);
  ({ V, I } = weld(V, I));
  if (t.half) I = half(V, I, t.half);
  // turn its front to +z, then scale it to its height, foot at the origin, middle over it
  const yaw = (t.yaw ?? 0) * Math.PI / 180, c = Math.cos(yaw), s = Math.sin(yaw);
  for (let i = 0; i < V.length; i += 8) for (const o of [0, 3]) {
    const x = V[i + o], z = V[i + o + 2];
    V[i + o] = x * c + z * s; V[i + o + 2] = -x * s + z * c;
  }
  const used = new Set(I);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const v of used) for (let j = 0; j < 3; j++) { lo[j] = Math.min(lo[j], V[v * 8 + j]); hi[j] = Math.max(hi[j], V[v * 8 + j]); }
  const k = t.h / (hi[1] - lo[1]), mx = (lo[0] + hi[0]) / 2, mz = (lo[2] + hi[2]) / 2;
  for (let i = 0; i < V.length; i += 8) { V[i] = (V[i] - mx) * k; V[i + 1] = (V[i + 1] - lo[1]) * k; V[i + 2] = (V[i + 2] - mz) * k; }
  const size = [(hi[0] - lo[0]) * k, t.h, (hi[2] - lo[2]) * k];

  const doc = new Document();
  doc.createBuffer();
  doc.createExtension(EXTTextureWebP).setRequired(true);
  const color = doc.createTexture("color").setImage(pics.color).setMimeType("image/webp");
  const mat = doc.createMaterial(t.name).setBaseColorTexture(color).setMetallicFactor(t.metal ?? 0).setRoughnessFactor(t.rough ?? 0.85);
  if (pics.normal) mat.setNormalTexture(doc.createTexture("normal").setImage(pics.normal).setMimeType("image/webp"));
  if (t.cards) mat.setAlphaMode("MASK").setAlphaCutoff(t.cutoff ?? 0.5).setDoubleSided(true);
  const scene = doc.createScene(t.name);
  const tris = [];
  for (const [name, target] of [["lod0", t.lod0], ["lod1", t.lod1]]) {
    const m = compact(V, simplify(V, I, target, t.sloppy));
    tris.push(m.I.length / 3);
    const prim = doc.createPrimitive()
      .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(m.P))
      .setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(m.N))
      .setAttribute("TEXCOORD_0", doc.createAccessor().setType("VEC2").setArray(m.U))
      .setIndices(doc.createAccessor().setType("SCALAR").setArray(m.P.length / 3 > 65535 ? m.I : Uint16Array.from(m.I)))
      .setMaterial(mat);
    scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
  }
  doc.getRoot().setDefaultScene(scene);
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  const dst = join(out, `${t.name}.glb`);
  writeFileSync(dst, await io.writeBinary(doc));
  const row = { name: t.name, rawMB: +(statSync(file).size / 1e6).toFixed(1), KB: +(statSync(dst).size / 1e3).toFixed(0), rawTris, lod0: tris[0], lod1: tris[1], size: size.map(x => +x.toFixed(2)) };
  report.push(row);
  console.log(JSON.stringify(row));
}

// the credits (CC BY 4.0 asks for the title, a link, the author, the licence and what was changed)
if (!only.size) {
  const lines = [
    "# Prop models: credits",
    "",
    "Every model in this folder but `flag-kuwait.png` (ours) is made from a model published on",
    "Sketchfab under **CC BY 4.0** (<https://creativecommons.org/licenses/by/4.0/>).",
    "Built by `tools/build-props.mjs` (see ASSETS.md).",
    "",
    "| File | Credit |",
    "|---|---|",
    ...PROPS.map(t => `| \`${t.name}.glb\` | "${t.title}" (<https://sketchfab.com/3d-models/${t.uid}>) by [${t.author}](https://sketchfab.com/${t.user}), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Modified: ${t.keep || t.half ? "one of the things in the file kept, " : ""}${t.drop ? "some parts left out, " : ""}${t.cover ? "a stencilled mark painted out, " : ""}${t.gain ? "colours brightened, " : ""}mesh simplified and rescaled, textures resized (packed into one atlas, re-encoded as WebP). |`),
    "",
  ];
  writeFileSync(join(out, "CREDITS.md"), lines.join("\n"));
}
writeFileSync(join(src, "build-report.json"), JSON.stringify(report, null, 1));
