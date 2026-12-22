// Builds the tree models in public/assets/trees from PlantCatalog's Sketchfab models (CC BY 4.0).
//
//   node tools/build-trees.mjs <folder with the raw .glb downloads, named <uid>.glb>
//
// The raw downloads ("Realistic HD …" by PlantCatalog, https://sketchfab.com/PlantCatalog) are
// 3–14 MB each, 15k–170k triangles in 4–10 materials: far too heavy to draw hundreds of. For each
// one this tool:
//
//   - joins every part into one mesh in metres, y up, the trunk's foot at the origin;
//   - packs all its pictures into one atlas (tiling bark is repeated in its patch of the atlas as
//     often as its UVs run, so nothing needs to wrap), and the normal maps into a second, half size;
//   - keeps one material: alpha-tested, double sided (leaves are cut out of their pictures);
//   - simplifies it twice with meshoptimizer: "lod0" (near) and "lod1" (a quarter of that, farther):
//     trunk and branches together, each leaf (or leaflet, or spray) on its own so it keeps its width,
//     and if there are still too many, only some leaves kept, each widened to cover for the rest;
//   - writes it with WebP pictures and meshopt-compressed geometry (three.js reads both).
//
// Writes public/assets/trees/<name>.glb (two nodes, "lod0" and "lod1") and CREDITS.md.

import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Document, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTTextureWebP } from "@gltf-transform/extensions";
import { metalRough, meshopt } from "@gltf-transform/functions";
import { MeshoptSimplifier, MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "../public/assets/trees");
const src = process.argv[2];
if (!src) {
  console.error("usage: node tools/build-trees.mjs <folder with <uid>.glb downloads>");
  process.exit(1);
}

/**
 * The trees: file name, Sketchfab uid and title, the atlas size (px), the triangles wanted near
 * (lod0) and farther (lod1); `cards`: which materials are leaves (default: those whose pictures cut
 * anything out); `soft`: light the leaves as one crown; `drop`: parts left out; `cutoff`: alpha cut;
 * `err`: how far (a share of the tree's size) the trunk and branches may be simplified, near and farther.
 */
export const TREES = [
  { name: "date-palm-infant", uid: "30722ba1ab6e4373bdf2d68e7f263279", title: "Realistic HD Date palm (9/78)", atlas: 512, lod0: 2500, lod1: 900, cards: /dact_lft/ },
  { name: "date-palm-juvenile", uid: "18be79cb272f42aab63d2f816efcbf00", title: "Realistic HD Date palm (10/78)", atlas: 1024, lod0: 5000, lod1: 2000, cards: /dact_lft/ },
  { name: "date-palm-adult", uid: "28fb3114ae82495e859ae3cfda213d19", title: "Realistic HD Date palm (12/78)", atlas: 1024, lod0: 7000, lod1: 2700, cards: /dact_lft/ },
  { name: "date-palm-old", uid: "2f34e3f54bef40eb8d94ca6507c2f822", title: "Realistic HD Date palm (16/78)", atlas: 1024, lod0: 7500, lod1: 2800, cards: /dact_lft/ },
  { name: "date-palm-dead", uid: "36c4347320fc4ab88ce47505e4f9eb86", title: "Realistic HD Date palm (71/78)", atlas: 512, lod0: 3500, lod1: 900 },
  { name: "fan-palm-juvenile", uid: "3a7986af93024e7c927369883e061851", title: "Realistic HD California fan palm (17/25)", atlas: 1024, lod0: 6000, lod1: 2200, cards: /Wash_leaf_0/ },
  { name: "fan-palm-adult", uid: "34e9f5f3a4f14381aa0c8a2b94216160", title: "Realistic HD California fan palm (18/25)", atlas: 1024, lod0: 6500, lod1: 2400, cards: /Wash_leaf_0/ },
  { name: "fan-palm-old", uid: "17d6502be5df4fe5aa074e071f4a25e0", title: "Realistic HD California fan palm (20/25)", atlas: 1024, lod0: 6500, lod1: 2400, cards: /Wash_leaf_0/ },
  { name: "tamarisk-infant", uid: "b290cf50d8cb4cd1a479520cf063e9e7", title: "Realistic HD French tamarisk (16/20)", atlas: 512, lod0: 2000, lod1: 500, cutoff: 0.15, soft: true },
  { name: "tamarisk-adult", uid: "9f728a36facb4c6eabbc67e010d03555", title: "Realistic HD French tamarisk (18/20)", atlas: 1024, lod0: 6000, lod1: 1500, cutoff: 0.15, soft: true },
  { name: "tamarisk-old", uid: "22a1d762dbb048b6b8d2221d6635b298", title: "Realistic HD French tamarisk (20/20)", atlas: 1024, lod0: 7000, lod1: 1800, cutoff: 0.15, soft: true },
  { name: "frangipani", uid: "ecbf9e24b5414fcda33ffc821925aae3", title: "Realistic HD Frangipani tree (48/50)", atlas: 1024, lod0: 5000, lod1: 1300, soft: true, drop: /leaf_stalk/ },
  { name: "bauhinia", uid: "38c85e1273ba4ab3b91c543541a19e6a", title: "Realistic HD Hong Kong orchid tree (28/40)", atlas: 1024, lod0: 8000, lod1: 2000, soft: true },
  { name: "bottlebrush", uid: "5fa741bcda4c4c269f7fc1374e5fa544", title: "Realistic HD Bottlebrush rigidus (12/20)", atlas: 512, lod0: 2500, lod1: 600, soft: true, drop: /fruits/ },
  { name: "fig", uid: "d4bf107f273c414cb7dc4b6c934f62a9", title: "Realistic HD Common fig tree (23/30)", atlas: 1024, lod0: 5500, lod1: 1400, soft: true, drop: /lf_stk/ },
  { name: "canary-palm", uid: "d8c5c6c23fb64d22928539cad2270bec", title: "Realistic HD Canary Island date palm (19/40)", atlas: 1024, lod0: 5000, lod1: 1800, err: [0.01, 0.04] },
  { name: "hibiscus", uid: "ef986d46d304495ca8b262901d6d58e8", title: "Realistic HD Chinese hibiscus (4/20)", atlas: 512, lod0: 3000, lod1: 800, soft: true, err: [0.012, 0.05] },
  { name: "duranta", uid: "e45a6783fecd40f9acef109022df263a", title: "Realistic HD Golden dewberry (3/20)", atlas: 512, lod0: 3000, lod1: 800, soft: true, err: [0.03, 0.1] },
  { name: "willow-hedge", uid: "9ce85f7d511c4e59a303f7bc4f9e8abc", title: "Realistic HD Rosemary willow (45/99)", atlas: 512, lod0: 3500, lod1: 900, soft: true, err: [0.012, 0.05] },
];

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;
await MeshoptEncoder.ready;
io.registerDependencies({ "meshopt.encoder": MeshoptEncoder });

/** a material's colour picture (metal/rough, or converted from spec/gloss) and normal map */
const pictures = m => ({ color: m.getBaseColorTexture(), normal: m.getNormalTexture() });

/** one tree: the parts joined, in world terms */
async function gather(file) {
  const doc = await io.read(file);
  if (doc.getRoot().listExtensionsUsed().some(e => e.extensionName === "KHR_materials_pbrSpecularGlossiness")) await doc.transform(metalRough());
  const parts = [];
  const v = [0, 0, 0], n = [0, 0, 0], t = [0, 0];
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const M = node.getWorldMatrix();
    // (the normal matrix: these are rotations and uniform scales only)
    for (const p of mesh.listPrimitives()) {
      const pos = p.getAttribute("POSITION"), nor = p.getAttribute("NORMAL"), uv = p.getAttribute("TEXCOORD_0"), idx = p.getIndices();
      if (!pos || !uv || p.getMode() !== 4) continue;
      const count = pos.getCount();
      const P = new Float32Array(count * 3), N = new Float32Array(count * 3), U = new Float32Array(count * 2);
      for (let i = 0; i < count; i++) {
        pos.getElement(i, v);
        P[i * 3] = M[0] * v[0] + M[4] * v[1] + M[8] * v[2] + M[12];
        P[i * 3 + 1] = M[1] * v[0] + M[5] * v[1] + M[9] * v[2] + M[13];
        P[i * 3 + 2] = M[2] * v[0] + M[6] * v[1] + M[10] * v[2] + M[14];
        if (nor) nor.getElement(i, n); else n.splice(0, 3, 0, 1, 0);
        const nx = M[0] * n[0] + M[4] * n[1] + M[8] * n[2], ny = M[1] * n[0] + M[5] * n[1] + M[9] * n[2], nz = M[2] * n[0] + M[6] * n[1] + M[10] * n[2];
        const l = Math.hypot(nx, ny, nz) || 1;
        N[i * 3] = nx / l; N[i * 3 + 1] = ny / l; N[i * 3 + 2] = nz / l;
        uv.getElement(i, t);
        U[i * 2] = t[0]; U[i * 2 + 1] = t[1];
      }
      const I = idx ? Uint32Array.from(idx.getArray()) : Uint32Array.from({ length: count }, (_, i) => i);
      const mat = p.getMaterial();
      const { color, normal } = pictures(mat);
      // (does its picture cut anything out?)
      const alpha = color ? (await sharp(Buffer.from(color.getImage())).stats()).channels[3]?.min < 128 : false;
      parts.push({ P, N, U, I, color, normal, alpha, name: mat?.getName() ?? "" });
    }
  }
  return parts;
}

/** Pack every part's picture into one atlas; remap the parts' UVs to it. */
async function atlas(parts, size) {
  // each distinct picture, with the run of UVs (in whole tiles) its parts use
  const pics = new Map();
  for (const p of parts) {
    const key = p.color ?? null;
    let e = pics.get(key);
    if (!e) pics.set(key, e = { tex: p.color, normal: p.normal, u0: Infinity, u1: -Infinity, v0: Infinity, v1: -Infinity, parts: [] });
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
    const [w, h] = e.tex ? e.tex.getSize() : [8, 8];
    e.w = w; e.h = h;
  }
  // scale all pictures by one factor until they fit, packed in shelves
  const PAD = 4;
  let k = 1, place;
  for (let tries = 0; tries < 40; tries++, k *= 0.9) {
    place = pack(list.map(e => ({ w: Math.max(4, Math.round(e.w * e.nu * k)) + PAD * 2, h: Math.max(4, Math.round(e.h * e.nv * k)) + PAD * 2 })), size);
    if (place) break;
  }
  if (!place) throw new Error("atlas does not fit");
  const S = size;
  const colorLayers = [], normalLayers = [];
  for (let i = 0; i < list.length; i++) {
    const e = list[i], r = place[i];
    const iw = r.w - PAD * 2, ih = r.h - PAD * 2;
    e.rect = { x: r.x + PAD, y: r.y + PAD, w: iw, h: ih };
    const tile = async (tex, fallback) => {
      // the picture repeated (nu + 2) × (nv + 2) times, cut to its patch plus the padding round it
      const tw = Math.max(1, Math.round(iw / e.nu)), th = Math.max(1, Math.round(ih / e.nv));
      const one = tex ? await sharp(Buffer.from(tex.getImage())).ensureAlpha().resize(tw, th, { fit: "fill" }).raw().toBuffer() : null;
      // (enough whole tiles round it to cut the padding from, however small a tile has become)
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
    colorLayers.push(await tile(e.tex, [200, 200, 200, 255]));
    normalLayers.push(await tile(e.normal, [128, 128, 255, 255]));
    // the UVs into the patch: glTF's v runs down the picture, as the atlas's y does
    for (const p of e.parts) for (let j = 0; j < p.U.length; j += 2) {
      const u = (p.U[j] - e.fu) / e.nu, vv = (p.U[j + 1] - e.fv) / e.nv;
      p.U[j] = (e.rect.x + u * e.rect.w) / S;
      p.U[j + 1] = (e.rect.y + vv * e.rect.h) / S;
    }
  }
  const color = await sharp({ create: { width: S, height: S, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(colorLayers).webp({ quality: 82, alphaQuality: 90 }).toBuffer();
  const normalFull = await sharp({ create: { width: S, height: S, channels: 4, background: { r: 128, g: 128, b: 255, alpha: 1 } } }).composite(normalLayers).png().toBuffer();
  const normal = await sharp(normalFull).removeAlpha().resize(S / 2, S / 2).webp({ quality: 80 }).toBuffer();
  return { color, normal };
}

/** shelf packing of rectangles into a square; null if they don't fit */
function pack(rects, S) {
  const order = rects.map((r, i) => i).sort((a, b) => rects[b].h - rects[a].h);
  const out = [];
  let x = 0, y = 0, row = 0;
  for (const i of order) {
    const r = rects[i];
    if (r.w > S) return null;
    if (x + r.w > S) { x = 0; y += row; row = 0; }
    if (y + r.h > S) return null;
    out[i] = { x, y, w: r.w, h: r.h };
    x += r.w; row = Math.max(row, r.h);
  }
  return out;
}

/** the parts as one indexed mesh: position, normal, uv (8 floats a corner) */
function join_(parts) {
  let nv = 0, ni = 0;
  for (const p of parts) { nv += p.P.length / 3; ni += p.I.length; }
  const V = new Float32Array(nv * 8), I = new Uint32Array(ni), card = new Uint8Array(ni / 3);
  let vo = 0, io_ = 0;
  for (const p of parts) {
    const c = p.P.length / 3;
    for (let i = 0; i < c; i++) {
      V.set([p.P[i * 3], p.P[i * 3 + 1], p.P[i * 3 + 2], p.N[i * 3], p.N[i * 3 + 1], p.N[i * 3 + 2], p.U[i * 2], p.U[i * 2 + 1]], (vo + i) * 8);
    }
    for (let i = 0; i < p.I.length; i++) I[io_ + i] = p.I[i] + vo;
    card.fill(p.card ? 1 : 0, io_ / 3, (io_ + p.I.length) / 3);
    vo += c; io_ += p.I.length;
  }
  return { V, I, card };
}

/** the foot of the trunk: the middle of the lowest 40 cm of the mesh */
function foot(V) {
  let y0 = Infinity;
  for (let i = 0; i < V.length; i += 8) y0 = Math.min(y0, V[i + 1]);
  let sx = 0, sz = 0, c = 0;
  for (let i = 0; i < V.length; i += 8) if (V[i + 1] < y0 + 0.4) { sx += V[i]; sz += V[i + 2]; c++; }
  return { x: sx / c, z: sz / c, y0 };
}

/** The mesh's pieces (triangles joined by shared corners): each a list of triangle starts in I. */
function pieces(V, I) {
  // (by shared corners, not shared places: a leaf spray touching its twig is still a piece of its own)
  const n = V.length / 8, pid = Uint32Array.from({ length: n }, (_, i) => i), key = { size: n };
  const up = Uint32Array.from({ length: key.size }, (_, i) => i);
  const find = a => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
  for (let t = 0; t < I.length; t += 3) {
    const a = find(pid[I[t]]), b = find(pid[I[t + 1]]);
    up[b] = a; up[find(pid[I[t + 2]])] = a;
  }
  const by = new Map();
  for (let t = 0; t < I.length; t += 3) { const r = find(pid[I[t]]); let l = by.get(r); if (!l) by.set(r, l = []); l.push(t); }
  return [...by.values()];
}

/** a leaf card: a small piece (a leaflet, a leaf, a spray of needles), of at most this many triangles */
const CARD = 250;

/**
 * Leaves lit as one soft crown: each leaf corner's normal is bent out from the middle of the crown
 * (a lone leaf's own normal makes half the leaves black from most sides).
 */
function soften(V, I, card) {
  const vs = new Set();
  for (let t = 0; t < I.length; t += 3) if (card[t / 3]) for (let j = 0; j < 3; j++) vs.add(I[t + j]);
  let cx = 0, cy = 0, cz = 0;
  for (const v of vs) { cx += V[v * 8]; cy += V[v * 8 + 1]; cz += V[v * 8 + 2]; }
  cx /= vs.size; cy /= vs.size; cz /= vs.size;
  for (const v of vs) {
    let rx = V[v * 8] - cx, ry = V[v * 8 + 1] - cy + 0.6, rz = V[v * 8 + 2] - cz;
    const rl = Math.hypot(rx, ry, rz) || 1;
    rx /= rl; ry /= rl; rz /= rl;
    const nx = V[v * 8 + 3] * 0.3 + rx * 0.7, ny = V[v * 8 + 4] * 0.3 + ry * 0.7, nz = V[v * 8 + 5] * 0.3 + rz * 0.7;
    const l = Math.hypot(nx, ny, nz) || 1;
    V[v * 8 + 3] = nx / l; V[v * 8 + 4] = ny / l; V[v * 8 + 5] = nz / l;
  }
}

/** Simplify one small piece on its own, to `want` triangles (so it keeps its width) */
function simplifyCard(V, I, list, want) {
  const local = new Map(), pos = [], attr = [], idx = [];
  for (const t of list) for (let j = 0; j < 3; j++) {
    const v = I[t + j];
    let m = local.get(v);
    if (m === undefined) { local.set(v, m = pos.length / 3); pos.push(V[v * 8], V[v * 8 + 1], V[v * 8 + 2]); attr.push(V[v * 8 + 6], V[v * 8 + 7]); }
    idx.push(m);
  }
  if (list.length <= want) return list.flatMap(t => [I[t], I[t + 1], I[t + 2]]);
  const back = [...local.keys()];
  const [r] = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(idx), Float32Array.from(pos), 3, Float32Array.from(attr), 2, [0.5, 0.5], null, want * 3, 0.5);
  // (never let a piece vanish: if it would, keep it whole)
  if (r.length < 3) return list.flatMap(t => [I[t], I[t + 1], I[t + 2]]);
  return Array.from(r, m => back[m]);
}

/** Widen a card across its length about its middle by `k` (to make up for the cards left out) */
function widen(V, verts, k) {
  if (k <= 1.001) return;
  let cx = 0, cy = 0, cz = 0;
  for (const v of verts) { cx += V[v * 8]; cy += V[v * 8 + 1]; cz += V[v * 8 + 2]; }
  cx /= verts.length; cy /= verts.length; cz /= verts.length;
  // its length: the main axis of its corners (power iteration on their spread)
  const C = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (const v of verts) {
    const d = [V[v * 8] - cx, V[v * 8 + 1] - cy, V[v * 8 + 2] - cz];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i * 3 + j] += d[i] * d[j];
  }
  let a = [1, 0.7, 0.3];
  for (let it = 0; it < 12; it++) {
    const b = [0, 1, 2].map(i => C[i * 3] * a[0] + C[i * 3 + 1] * a[1] + C[i * 3 + 2] * a[2]);
    const l = Math.hypot(...b) || 1;
    a = b.map(x => x / l);
  }
  for (const v of verts) {
    const d = [V[v * 8] - cx, V[v * 8 + 1] - cy, V[v * 8 + 2] - cz];
    const al = d[0] * a[0] + d[1] * a[1] + d[2] * a[2];
    for (let i = 0; i < 3; i++) V[v * 8 + i] = [cx, cy, cz][i] + a[i] * al + (d[i] - a[i] * al) * k;
  }
}

/**
 * One level of detail of about `target` triangles. A simplifier run over the whole tree would make
 * every leaflet a sliver first (narrowing a strip costs it almost nothing) and every twig a line, so:
 * the big pieces (trunk, branches, stalks) are simplified together, no further than `maxErr` (of
 * the tree's size), into about a third of the budget; each leaf card is simplified on its own to
 * share the rest; and if even that is too many, only some cards are kept, each widened to cover for
 * those left out. Returns new corners and triangles.
 */
function lod(V0, I, card, list, target, maxErr, seed) {
  const V = V0.slice();
  const isCard = l => card[l[0] / 3] && l.length <= CARD;
  const cards = list.filter(isCard), big = list.filter(l => !isCard(l));
  const bigI = Uint32Array.from(big.flatMap(l => l.flatMap(t => [I[t], I[t + 1], I[t + 2]])));
  const pos = new Float32Array(V.length / 8 * 3), attr = new Float32Array(V.length / 8 * 5);
  for (let i = 0, n = V.length / 8; i < n; i++) { pos.set(V.subarray(i * 8, i * 8 + 3), i * 3); attr.set(V.subarray(i * 8 + 3, i * 8 + 8), i * 5); }
  const cardTris = cards.reduce((s, l) => s + l.length, 0);
  const bigWant = cardTris ? Math.round(target * 0.35) : target;
  let bigOut = bigI;
  if (bigI.length && bigI.length / 3 > bigWant) {
    [bigOut] = MeshoptSimplifier.simplifyWithAttributes(bigI, pos, 3, attr, 5, [0.3, 0.3, 0.3, 1, 1], null, bigWant * 3, maxErr, ["Prune"]);
  }
  const room = Math.max(target * 0.4, target - bigOut.length / 3);
  // per card: shrink each by the same share, down to 2 triangles; past that, keep fewer cards
  const share = Math.min(1, room / Math.max(1, cardTris));
  const least = cards.reduce((s, l) => s + Math.min(l.length, 2), 0);
  const keep = Math.min(1, room / Math.max(1, least));
  let r = seed >>> 0;
  const rnd = () => { r = (r * 1664525 + 1013904223) >>> 0; return r / 4294967296; };
  const out = Array.from(bigOut);
  for (const l of cards) {
    if (keep < 1 && rnd() > keep) continue;
    const want = Math.max(2, Math.round(l.length * share));
    const tri = simplifyCard(V, I, l, want);
    if (keep < 1) widen(V, [...new Set(tri)], Math.min(2, 1 / keep));
    for (const v of tri) out.push(v);
  }
  return { V, I: Uint32Array.from(out) };
}

/** a mesh of the corners `idx` uses (compacted) */
function compact(V, idx) {
  const map = new Int32Array(V.length / 8).fill(-1);
  const keep = [];
  const I = new Uint32Array(idx.length);
  for (let i = 0; i < idx.length; i++) {
    let m = map[idx[i]];
    if (m < 0) { m = map[idx[i]] = keep.length; keep.push(idx[i]); }
    I[i] = m;
  }
  const P = new Float32Array(keep.length * 3), N = new Float32Array(keep.length * 3), U = new Float32Array(keep.length * 2);
  keep.forEach((s, i) => {
    P.set(V.subarray(s * 8, s * 8 + 3), i * 3);
    N.set(V.subarray(s * 8 + 3, s * 8 + 6), i * 3);
    U.set(V.subarray(s * 8 + 6, s * 8 + 8), i * 2);
  });
  return { P, N, U, I };
}

/** weld corners that are the same in every way (the downloads repeat them per triangle at seams) */
function weld(V, I) {
  const map = new Map(), out = [], remap = new Uint32Array(V.length / 8);
  for (let i = 0, n = V.length / 8; i < n; i++) {
    const key = Array.from(V.subarray(i * 8, i * 8 + 8), (x, j) => (j < 3 ? x.toFixed(4) : j < 6 ? x.toFixed(2) : x.toFixed(4))).join(",");
    let m = map.get(key);
    if (m === undefined) { m = out.length / 8; map.set(key, m); for (let j = 0; j < 8; j++) out.push(V[i * 8 + j]); }
    remap[i] = m;
  }
  return { V: Float32Array.from(out), I: I.map(i => remap[i]) };
}

mkdirSync(out, { recursive: true });
const report = [];
for (const t of TREES) {
  const file = join(src, `${t.uid}.glb`);
  if (!existsSync(file)) { console.warn(`missing ${file}: skipped`); continue; }
  const all = await gather(file), rawTris = all.reduce((s, p) => s + p.I.length / 3, 0);
  // (parts too small to see from a few metres, left out: leaf stalks, seed capsules)
  const parts = all.filter(p => !(t.drop && t.drop.test(p.name)));
  for (const p of parts) p.card = t.cards ? t.cards.test(p.name) : p.alpha;
  const pics = await atlas(parts, t.atlas);
  let { V, I, card } = join_(parts);
  ({ V, I } = weld(V, I));
  if (t.soft) soften(V, I, card);
  const f = foot(V);
  for (let i = 0; i < V.length; i += 8) { V[i] -= f.x; V[i + 2] -= f.z; }
  let y1 = -Infinity;
  for (let i = 0; i < V.length; i += 8) y1 = Math.max(y1, V[i + 1]);

  const doc = new Document();
  doc.createBuffer();
  doc.createExtension(EXTTextureWebP).setRequired(true);
  const color = doc.createTexture("color").setImage(pics.color).setMimeType("image/webp");
  const normal = doc.createTexture("normal").setImage(pics.normal).setMimeType("image/webp");
  const mat = doc.createMaterial(t.name).setBaseColorTexture(color).setNormalTexture(normal)
    .setAlphaMode("MASK").setAlphaCutoff(t.cutoff ?? 0.5).setDoubleSided(true).setMetallicFactor(0).setRoughnessFactor(0.9);
  const scene = doc.createScene(t.name);
  const tris = [];
  const list = pieces(V, I);
  for (const [name, target, maxErr] of [["lod0", t.lod0, t.err?.[0] ?? 0.004], ["lod1", t.lod1, t.err?.[1] ?? 0.015]]) {
    const l = lod(V, I, card, list, target, maxErr, 7);
    const m = compact(l.V, l.I);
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
  const row = { name: t.name, rawMB: +(statSync(file).size / 1e6).toFixed(1), MB: +(statSync(dst).size / 1e6).toFixed(2), rawTris, lod0: tris[0], lod1: tris[1], height: +y1.toFixed(2) };
  report.push(row);
  console.log(JSON.stringify(row));
}

// the credits (CC BY 4.0 asks for the title, a link, the author, the licence and what was changed)
const lines = [
  "# Tree models: credits",
  "",
  "Every tree model in this folder but `reeds.glb` (ours, drawn by `tools/build-reeds.mjs`) is made from a model by **PlantCatalog**",
  "(<https://sketchfab.com/PlantCatalog>), published on Sketchfab under",
  "**CC BY 4.0** (<https://creativecommons.org/licenses/by/4.0/>).",
  "Built by `tools/build-trees.mjs` (see ASSETS.md).",
  "",
  "| File | Credit |",
  "|---|---|",
  ...TREES.map(t => `| \`${t.name}.glb\` | "${t.title}" (<https://sketchfab.com/3d-models/${t.uid}>) by [PlantCatalog](https://sketchfab.com/PlantCatalog), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Modified: mesh simplified, textures resized (and packed into one atlas, re-encoded as WebP). |`),
  "",
];
writeFileSync(join(out, "CREDITS.md"), lines.join("\n"));
writeFileSync(join(src, "build-report.json"), JSON.stringify(report, null, 1));
