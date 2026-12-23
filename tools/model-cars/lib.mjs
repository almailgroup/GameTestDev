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

async function decode(tex, laid) {
  if (!tex) return null;
  // (only looked up at corners and faces' middles: 1024 px is plenty, and a big model's pictures don't fill the memory)
  const { data, info } = await sharp(Buffer.from(tex.getImage())).resize(1024, 1024, { fit: "inside", withoutEnlargement: true, kernel: "nearest" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  // (laid with an offset, a turn or a scale of its own (KHR_texture_transform: upside down, for one): looked up where it's drawn)
  const t = laid?.getExtension("KHR_texture_transform");
  return { w: info.width, h: info.height, data, xf: t ? { o: t.getOffset(), s: t.getScale(), c: Math.cos(t.getRotation()), n: Math.sin(t.getRotation()) } : null };
}

/**
 * A glow's picture laid out by a second set of corners (TEXCOORD_1: a game's sheet of lit dials and
 * lamps, not where the colours' picture has them) can't be read by the first, which is all that's
 * kept here: read so, a dashboard's lights smear across the seats. Left out, and the glow with it.
 */
function firstCornersOnly(doc) {
  for (const m of doc.getRoot().listMaterials()) {
    if (m.getEmissiveTexture() && m.getEmissiveTextureInfo().getTexCoord() !== 0) m.setEmissiveTexture(null).setEmissiveFactor([0, 0, 0]);
  }
}

/** A picture's pixel at (u, v), wrapped: [r, g, b, a] (0 … 1, as stored: sRGB for colour pictures). */
export function texel(img, u, v) {
  if (!img) return [1, 1, 1, 1];
  if (img.xf) { const { o, s, c, n } = img.xf, x = u * s[0], y = v * s[1]; u = c * x + n * y + o[0]; v = c * y - n * x + o[1]; }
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

/**
 * How a material lays its pictures (KHR_texture_transform: upside down, on some models), where it's the
 * same for all of them: [scale u, v, offset u, v], to go into the corners' own places in the picture, so
 * a colour looked up there is the one that's drawn; the extension's taken off.
 */
function pictureTurn(m) {
  const all = [[m.getBaseColorTexture(), m.getBaseColorTextureInfo()], [m.getNormalTexture(), m.getNormalTextureInfo()], [m.getMetallicRoughnessTexture(), m.getMetallicRoughnessTextureInfo()], [m.getEmissiveTexture(), m.getEmissiveTextureInfo()], [m.getOcclusionTexture(), m.getOcclusionTextureInfo()]].filter(x => x[0]).map(x => x[1]);
  const of = i => { const x = i.getExtension("KHR_texture_transform"); return x ? [...x.getScale(), ...x.getOffset(), x.getRotation(), x.getTexCoord() ?? 0] : [1, 1, 0, 0, 0, 0]; };
  if (!all.length || all.some(i => i.getTexCoord())) return null;
  const a = of(all[0]);
  if (a[4] || a[5] || all.some(i => of(i).some((x, k) => Math.abs(x - a[k]) > 1e-6))) return null;
  for (const i of all) i.setExtension("KHR_texture_transform", null);
  return a.slice(0, 4);
}

/** The same, from a document already read (the primitives keep their material: `material`; the list its document: `doc`). */
export async function readDoc(doc, scale = 1) {
  firstCornersOnly(doc);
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
      baseTex: await decode(m.getBaseColorTexture(), m.getBaseColorTextureInfo()), emisTex: await decode(m.getEmissiveTexture(), m.getEmissiveTextureInfo()), mrTex: await decode(m.getMetallicRoughnessTexture(), m.getMetallicRoughnessTextureInfo()),
    };
    mats.set(m, out);
    return out;
  };
  const turns = new Map(root.listMaterials().map(m => [m, pictureTurn(m)]));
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
      const n = pos.getCount(), turn = turns.get(p.getMaterial()) ?? [1, 1, 0, 0];
      const P = new Float32Array(n * 3), N = new Float32Array(n * 3), UV = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        pos.getElement(i, v);
        for (let k = 0; k < 3; k++) P[i * 3 + k] = (M[k] * v[0] + M[4 + k] * v[1] + M[8 + k] * v[2] + M[12 + k]) * scale;
        if (nor) nor.getElement(i, nn); else { nn[0] = 0; nn[1] = 1; nn[2] = 0; }
        const x = Nm[0] * nn[0] + Nm[3] * nn[1] + Nm[6] * nn[2], y = Nm[1] * nn[0] + Nm[4] * nn[1] + Nm[7] * nn[2], z = Nm[2] * nn[0] + Nm[5] * nn[1] + Nm[8] * nn[2];
        const l = Math.hypot(x, y, z) || 1;
        N[i * 3] = x / l; N[i * 3 + 1] = y / l; N[i * 3 + 2] = z / l;
        if (tc) { tc.getElement(i, uv); UV[i * 2] = uv[0] * turn[0] + turn[2]; UV[i * 2 + 1] = uv[1] * turn[1] + turn[3]; }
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

/** Each corner's first one in the same place (to 1 / `scale` m): corners [x, y, z, …] → their ids. */
export function weldIds(P, scale) {
  const n = P.length / 3, id = new Int32Array(n), bits = Math.max(8, Math.ceil(Math.log2(n + 1)) + 1), mask = (1 << bits) - 1, table = new Int32Array(1 << bits).fill(-1);
  const Q = new Int32Array(n * 3);
  for (let i = 0; i < n * 3; i++) Q[i] = Math.round(P[i] * scale);
  for (let i = 0; i < n; i++) {
    const a = Q[i * 3], b = Q[i * 3 + 1], c = Q[i * 3 + 2];
    let h = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791));
    h = (h ^ (h >>> 15)) & mask;
    for (;;) {
      const j = table[h];
      if (j < 0) { table[h] = i; id[i] = i; break; }
      if (Q[j * 3] === a && Q[j * 3 + 1] === b && Q[j * 3 + 2] === c) { id[i] = j; break; }
      h = (h + 1) & mask;
    }
  }
  return id;
}

/**
 * The loose pieces of a primitive (triangles joined by corners in the same place) whose every corner
 * is inside `box` ([x0, x1, y0, y1, z0, z1]): taken out. Returns how many triangles went.
 */
export function dropPieces(p, box, keep = () => false) {
  const n = p.P.length / 3;
  const id = weldIds(p.P, 1e4);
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
 * Returns `seen` (each triangle: 0 or 1) and `area` (how much of it shows, m², from the outside
 * direction that shows most of it, as it lies: turned square on).
 */
export function visible(tris, count, opts) {
  const { res = 0.008, eyes = [], see = null, dirs = directions(opts.below ?? true) } = opts;
  const seen = new Uint8Array(count), area = new Float32Array(count), px = new Uint32Array(count);
  // (how square on to the way it's looked at each triangle is)
  const facing = (t, f) => {
    const o = t * 9, n = norm(cross([tris[o + 3] - tris[o], tris[o + 4] - tris[o + 1], tris[o + 5] - tris[o + 2]], [tris[o + 6] - tris[o], tris[o + 7] - tris[o + 1], tris[o + 8] - tris[o + 2]]));
    return Math.max(0.1, Math.abs(n[0] * f[0] + n[1] * f[1] + n[2] * f[2]));
  };
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < count * 9; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], tris[i + k]); hi[k] = Math.max(hi[k], tris[i + k]); }
  const mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
  const rad = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + 0.05;
  const size = Math.ceil((rad * 2) / res);
  const zb = new Float32Array(size * size), ib = new Int32Array(size * size);
  /** a triangle's corners as they're drawn (x, y, depth of each): `project` fills it in, or says it isn't in view */
  const Q = new Float64Array(9);
  const draw = (project, W, H, f = null) => {
    zb.fill(Infinity); ib.fill(-1);
    const glassHits = [];
    let now = 0;
    const hides = (k, z) => { zb[k] = z; ib[k] = now; }, clear = (k, z) => { glassHits.push(k, z, now); };
    for (now = 0; now < count; now++) if (project(now * 9)) raster(Q, W, H, zb, see && !see[now] ? clear : hides);
    for (let k = 0; k < W * H; k++) if (ib[k] >= 0) { seen[ib[k]] = 1; px[ib[k]]++; }
    if (f) for (let t = 0; t < count; t++) if (px[t]) { area[t] = Math.max(area[t], px[t] * res * res / facing(t, f)); px[t] = 0; }
    // (the see-through ones in front of what's nearest)
    for (let i = 0; i < glassHits.length; i += 3) if (glassHits[i + 1] <= zb[glassHits[i]] + 1e-4) seen[glassHits[i + 2]] = 1;
  };
  for (const d of dirs) {
    // an orthonormal frame: d into the screen
    const l = Math.hypot(...d), f = d.map(x => x / l);
    const upv = Math.abs(f[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const r = norm(cross(upv, f)), u = cross(f, r);
    draw(o => {
      for (let k = 0; k < 9; k += 3) {
        const px = tris[o + k] - mid[0], py = tris[o + k + 1] - mid[1], pz = tris[o + k + 2] - mid[2];
        Q[k] = (px * r[0] + py * r[1] + pz * r[2] + rad) / res; Q[k + 1] = (px * u[0] + py * u[1] + pz * u[2] + rad) / res; Q[k + 2] = px * f[0] + py * f[1] + pz * f[2];
      }
      return true;
    }, size, size, f);
  }
  const E = 900;
  for (const e of eyes) {
    for (const f of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const upv = Math.abs(f[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      const r = norm(cross(upv, f)), u = cross(f, r);
      draw(o => {
        for (let k = 0; k < 9; k += 3) {
          const px = tris[o + k] - e[0], py = tris[o + k + 1] - e[1], pz = tris[o + k + 2] - e[2], dz = px * f[0] + py * f[1] + pz * f[2];
          if (dz < 0.02) return false;
          Q[k] = ((px * r[0] + py * r[1] + pz * r[2]) / dz + 1.05) * E / 2.1; Q[k + 1] = ((px * u[0] + py * u[1] + pz * u[2]) / dz + 1.05) * E / 2.1; Q[k + 2] = dz;
        }
        return true;
      }, E, E);
    }
  }
  return { seen, area };
}

function directions(below) {
  const out = [];
  for (let a = 0; a < 12; a++) for (const el of below ? [-0.4, -0.1, 0.15, 0.45, 0.95] : [0.05, 0.4, 0.9]) {
    const ang = ((a + (el === 0.45 || el === -0.1 ? 0.5 : 0)) / 12) * Math.PI * 2;
    out.push([Math.sin(ang) * Math.cos(el), -Math.sin(el), Math.cos(ang) * Math.cos(el)]);
  }
  out.push([0, -1, 0]);
  if (below) out.push([0, 1, 0]);
  return out;
}

/** draw a triangle (x, y, depth of each corner) into a z-buffer: `f(pixel, depth)` for each it covers that's nearer than what's there */
function raster(q, W, H, zb, f) {
  const ax = q[0], ay = q[1], az = q[2], bx = q[3], by = q[4], bz = q[5], cx = q[6], cy = q[7], cz = q[8];
  const minx = Math.max(0, Math.floor(Math.min(ax, bx, cx))), maxx = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)));
  const miny = Math.max(0, Math.floor(Math.min(ay, by, cy))), maxy = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
  if (minx > maxx || miny > maxy) return;
  const spot = (X, Y, z) => { const x = Math.round(X), y = Math.round(Y); if (x >= 0 && y >= 0 && x < W && y < H && z < zb[y * W + x]) f(y * W + x, z); };
  const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
  // (edge on: its corners' pixels, so thin parts still count)
  if (Math.abs(den) < 1e-12) { spot(ax, ay, az); spot(bx, by, bz); spot(cx, cy, cz); return; }
  const w0x = (by - cy) / den, w0y = (cx - bx) / den, w1x = (cy - ay) / den, w1y = (ax - cx) / den;
  let any = false;
  for (let y = miny; y <= maxy; y++) {
    let w0 = w0x * (minx + 0.5 - cx) + w0y * (y + 0.5 - cy), w1 = w1x * (minx + 0.5 - cx) + w1y * (y + 0.5 - cy), k = y * W + minx, in_ = false;
    for (let x = minx; x <= maxx; x++, k++, w0 += w0x, w1 += w1x) {
      const w2 = 1 - w0 - w1;
      if (w0 < 0 || w1 < 0 || w2 < 0) { if (in_) break; continue; }
      in_ = any = true;
      const z = w0 * az + w1 * bz + w2 * cz;
      if (z < zb[k]) f(k, z);
    }
  }
  if (!any) spot((ax + bx + cx) / 3, (ay + by + cy) / 3, (az + bz + cz) / 3);
}

export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); };
