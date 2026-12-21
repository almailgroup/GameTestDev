// The pieces tools/build-model-cars.mjs is made of: reading a raw model into triangles in the
// vehicle frame (with each corner's colour from its material and texture), taking parts out
// (badges: whole loose pieces inside a box), finding what can be seen from outside (a z-buffer
// from many directions), welding and simplifying (meshoptimizer), and writing the game's file.
//
// Nothing here runs anything from the model: it's read as data (positions, indices, material
// numbers and its pictures' pixels, decoded by sharp).

import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import sharp from "sharp";

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

/** sRGB (0 … 1) to linear */
export const lin = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

async function decode(tex) {
  if (!tex) return null;
  const { data, info } = await sharp(Buffer.from(tex.getImage())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { w: info.width, h: info.height, data };
}

/** A picture's pixel at (u, v), wrapped: [r, g, b, a] (0 … 1, as stored: sRGB for colour pictures). */
export function texel(img, u, v) {
  if (!img) return [1, 1, 1, 1];
  let x = Math.floor((u - Math.floor(u)) * img.w), y = Math.floor((v - Math.floor(v)) * img.h);
  x = Math.min(img.w - 1, Math.max(0, x)); y = Math.min(img.h - 1, Math.max(0, y));
  const i = (y * img.w + x) * 4, d = img.data;
  return [d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, d[i + 3] / 255];
}

/**
 * Every triangle primitive of a model, in its own world frame times `scale`: corners, normals,
 * texture coordinates, indices, its node's name (with its parents', joined by "/"), and its
 * material (name, factors and decoded pictures).
 */
export { io };
export async function readModel(file, scale = 1) {
  const doc = await io.read(file);
  return readDoc(doc, scale);
}

/** The same, from a document already read (the primitives keep their material: `material`; the list its document: `doc`). */
export async function readDoc(doc, scale = 1) {
  const root = doc.getRoot();
  const parent = new Map();
  for (const n of root.listNodes()) for (const c of n.listChildren()) parent.set(c, n);
  const pathOf = n => { const a = []; for (let p = n; p; p = parent.get(p)) a.unshift(p.getName()); return a.join("/"); };
  const mats = new Map();
  const matOf = async m => {
    if (!m) return { name: "", base: [1, 1, 1, 1], emissive: [0, 0, 0], metal: 0, rough: 1, alpha: "OPAQUE" };
    if (mats.has(m)) return mats.get(m);
    const out = {
      name: m.getName(), base: m.getBaseColorFactor(), emissive: m.getEmissiveFactor(), metal: m.getMetallicFactor(), rough: m.getRoughnessFactor(), alpha: m.getAlphaMode(),
      baseTex: await decode(m.getBaseColorTexture()), emisTex: await decode(m.getEmissiveTexture()), mrTex: await decode(m.getMetallicRoughnessTexture()),
    };
    mats.set(m, out);
    return out;
  };
  const prims = [];
  const v = [0, 0, 0], nn = [0, 0, 0], uv = [0, 0];
  for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const M = node.getWorldMatrix();
    const a = [M[0], M[1], M[2], M[4], M[5], M[6], M[8], M[9], M[10]];
    const det = a[0] * (a[4] * a[8] - a[5] * a[7]) - a[3] * (a[1] * a[8] - a[2] * a[7]) + a[6] * (a[1] * a[5] - a[2] * a[4]);
    const Nm = [a[4] * a[8] - a[5] * a[7], a[5] * a[6] - a[3] * a[8], a[3] * a[7] - a[4] * a[6], a[2] * a[7] - a[1] * a[8], a[0] * a[8] - a[2] * a[6], a[1] * a[6] - a[0] * a[7], a[1] * a[5] - a[2] * a[4], a[2] * a[3] - a[0] * a[5], a[0] * a[4] - a[1] * a[3]];
    const name = pathOf(node);
    for (const p of mesh.listPrimitives()) {
      if (p.getMode() !== 4) continue;
      const pos = p.getAttribute("POSITION"), nor = p.getAttribute("NORMAL"), tc = p.getAttribute("TEXCOORD_0"), idx = p.getIndices();
      const n = pos.getCount();
      const P = new Float32Array(n * 3), N = new Float32Array(n * 3), UV = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        pos.getElement(i, v);
        for (let k = 0; k < 3; k++) P[i * 3 + k] = (M[k] * v[0] + M[4 + k] * v[1] + M[8 + k] * v[2] + M[12 + k]) * scale;
        if (nor) nor.getElement(i, nn); else { nn[0] = 0; nn[1] = 1; nn[2] = 0; }
        const x = Nm[0] * nn[0] + Nm[3] * nn[1] + Nm[6] * nn[2], y = Nm[1] * nn[0] + Nm[4] * nn[1] + Nm[7] * nn[2], z = Nm[2] * nn[0] + Nm[5] * nn[1] + Nm[8] * nn[2];
        const l = Math.hypot(x, y, z) || 1;
        N[i * 3] = x / l; N[i * 3 + 1] = y / l; N[i * 3 + 2] = z / l;
        if (tc) { tc.getElement(i, uv); UV[i * 2] = uv[0]; UV[i * 2 + 1] = uv[1]; }
      }
      const I = idx ? Uint32Array.from(idx.getArray()) : Uint32Array.from({ length: n }, (_, i) => i);
      if (det < 0) for (let i = 0; i < I.length; i += 3) { const s = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = s; }
      prims.push({ node: name, mat: await matOf(p.getMaterial()), material: p.getMaterial(), P, N, UV: tc ? UV : null, I });
    }
  }
  prims.doc = doc;
  return prims;
}

/** The bounds of some primitives' corners (or of the corners some triangles use). */
export function boundsOf(prims) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of prims) for (let t = 0; t < p.I.length; t++) {
    const i = p.I[t];
    for (let k = 0; k < 3; k++) { const x = p.P[i * 3 + k]; if (x < lo[k]) lo[k] = x; if (x > hi[k]) hi[k] = x; }
  }
  return { lo, hi };
}

/** Move every primitive's corners: x' = (x − c) · k (and its y from the ground). */
export function reframe(prims, c, k) {
  for (const p of prims) for (let i = 0; i < p.P.length; i += 3) for (let a = 0; a < 3; a++) p.P[i + a] = (p.P[i + a] - c[a]) * k;
}

/**
 * The loose pieces of a primitive (triangles joined by corners in the same place) whose every corner
 * is inside `box` ([x0, x1, y0, y1, z0, z1]): taken out. Returns how many triangles went.
 */
export function dropPieces(p, box, keep = () => false) {
  const n = p.P.length / 3;
  const key = i => `${Math.round(p.P[i * 3] * 1e4)},${Math.round(p.P[i * 3 + 1] * 1e4)},${Math.round(p.P[i * 3 + 2] * 1e4)}`;
  const weld = new Map(), id = new Int32Array(n);
  for (let i = 0; i < n; i++) { const k = key(i); let j = weld.get(k); if (j === undefined) weld.set(k, j = i); id[i] = j; }
  const up = Int32Array.from({ length: n }, (_, i) => i);
  const find = i => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
  for (let t = 0; t < p.I.length; t += 3) {
    const a = find(id[p.I[t]]), b = find(id[p.I[t + 1]]), c = find(id[p.I[t + 2]]);
    up[b] = a; up[find(c)] = a;
  }
  const inside = new Map();
  const isIn = i => { const x = p.P[i * 3], y = p.P[i * 3 + 1], z = p.P[i * 3 + 2]; return x >= box[0] && x <= box[1] && y >= box[2] && y <= box[3] && z >= box[4] && z <= box[5]; };
  for (let t = 0; t < p.I.length; t++) {
    const r = find(id[p.I[t]]);
    const ok = isIn(p.I[t]);
    inside.set(r, (inside.get(r) ?? true) && ok);
  }
  const out = [];
  let gone = 0;
  for (let t = 0; t < p.I.length; t += 3) {
    const r = find(id[p.I[t]]);
    if (inside.get(r) && !keep(t)) { gone++; continue; }
    out.push(p.I[t], p.I[t + 1], p.I[t + 2]);
  }
  p.I = Uint32Array.from(out);
  return gone;
}

// ---- seeing ---------------------------------------------------------------------------------------

/**
 * Which triangles can be seen: each "soup" triangle (corners a, b, c in one Float32Array, 9 a
 * triangle) drawn into a z-buffer from many directions, orthographic, `res` m a pixel; and from
 * `eyes` (points: a pinhole camera looking all six ways). `see[t]` false for the ones that are
 * drawn but don't hide anything (see-through glass: they're seen, things behind them too).
 */
export function visible(tris, count, opts) {
  const { res = 0.008, eyes = [], see = null, dirs = directions(opts.below ?? true) } = opts;
  const seen = new Uint8Array(count);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < count * 9; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], tris[i + k]); hi[k] = Math.max(hi[k], tris[i + k]); }
  const mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
  const rad = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + 0.05;
  const size = Math.ceil((rad * 2) / res);
  const zb = new Float32Array(size * size), ib = new Int32Array(size * size);
  const draw = (project, W, H) => {
    zb.fill(Infinity); ib.fill(-1);
    const glassHits = [];
    for (let t = 0; t < count; t++) {
      const o = t * 9;
      const A = project(tris[o], tris[o + 1], tris[o + 2]), B = project(tris[o + 3], tris[o + 4], tris[o + 5]), C = project(tris[o + 6], tris[o + 7], tris[o + 8]);
      if (!A || !B || !C) continue;
      const clear = see && !see[t];
      raster(A, B, C, W, H, (k, z) => {
        if (clear) { if (z < zb[k]) glassHits.push(k, z, t); return; }
        if (z < zb[k]) { zb[k] = z; ib[k] = t; }
      });
    }
    for (let k = 0; k < W * H; k++) if (ib[k] >= 0) seen[ib[k]] = 1;
    // (the see-through ones in front of what's nearest)
    for (let i = 0; i < glassHits.length; i += 3) if (glassHits[i + 1] <= zb[glassHits[i]] + 1e-4) seen[glassHits[i + 2]] = 1;
  };
  for (const d of dirs) {
    // an orthonormal frame: d into the screen
    const l = Math.hypot(...d), f = d.map(x => x / l);
    const upv = Math.abs(f[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const r = norm(cross(upv, f)), u = cross(f, r);
    draw((x, y, z) => {
      const px = x - mid[0], py = y - mid[1], pz = z - mid[2];
      return [(px * r[0] + py * r[1] + pz * r[2] + rad) / res, (px * u[0] + py * u[1] + pz * u[2] + rad) / res, px * f[0] + py * f[1] + pz * f[2]];
    }, size, size);
  }
  const E = 900;
  for (const e of eyes) {
    for (const f of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const upv = Math.abs(f[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      const r = norm(cross(upv, f)), u = cross(f, r);
      draw((x, y, z) => {
        const px = x - e[0], py = y - e[1], pz = z - e[2];
        const dz = px * f[0] + py * f[1] + pz * f[2];
        if (dz < 0.02) return null;
        return [((px * r[0] + py * r[1] + pz * r[2]) / dz + 1.05) * E / 2.1, ((px * u[0] + py * u[1] + pz * u[2]) / dz + 1.05) * E / 2.1, dz];
      }, E, E);
    }
  }
  return seen;
}

function directions(below) {
  const out = [];
  for (let a = 0; a < 16; a++) for (const el of below ? [-0.5, -0.2, 0.05, 0.35, 0.7, 1.2] : [0.05, 0.35, 0.7, 1.2]) {
    const ang = (a / 16) * Math.PI * 2 + (el > 0.6 ? 0.2 : 0);
    out.push([Math.sin(ang) * Math.cos(el), -Math.sin(el), Math.cos(ang) * Math.cos(el)]);
  }
  out.push([0, -1, 0]);
  if (below) out.push([0, 1, 0]);
  return out;
}

function raster(A, B, C, W, H, f) {
  const minx = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0]))), maxx = Math.min(W - 1, Math.ceil(Math.max(A[0], B[0], C[0])));
  const miny = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1]))), maxy = Math.min(H - 1, Math.ceil(Math.max(A[1], B[1], C[1])));
  if (minx > maxx || miny > maxy) return;
  const den = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1]);
  if (Math.abs(den) < 1e-12) {
    // (edge on: its corners' pixels, so thin parts still count)
    for (const P of [A, B, C]) { const x = Math.round(P[0]), y = Math.round(P[1]); if (x >= 0 && y >= 0 && x < W && y < H) f(y * W + x, P[2]); }
    return;
  }
  let any = false;
  for (let y = miny; y <= maxy; y++) for (let x = minx; x <= maxx; x++) {
    const px = x + 0.5, py = y + 0.5;
    const w0 = ((B[1] - C[1]) * (px - C[0]) + (C[0] - B[0]) * (py - C[1])) / den;
    const w1 = ((C[1] - A[1]) * (px - C[0]) + (A[0] - C[0]) * (py - C[1])) / den;
    const w2 = 1 - w0 - w1;
    if (w0 < 0 || w1 < 0 || w2 < 0) continue;
    any = true;
    f(y * W + x, w0 * A[2] + w1 * B[2] + w2 * C[2]);
  }
  if (!any) { const x = Math.round((A[0] + B[0] + C[0]) / 3), y = Math.round((A[1] + B[1] + C[1]) / 3); if (x >= 0 && y >= 0 && x < W && y < H) f(y * W + x, (A[2] + B[2] + C[2]) / 3); }
}

export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); };
