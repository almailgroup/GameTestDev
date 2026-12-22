// A near file in a few draw calls.
//
// A model comes with thirty or forty materials, each a draw call of its own for every piece (body,
// door, steering wheel, and four times for a wheel). Here they're made one: what differs from one to
// another is written on the corners (`_TINT`: its colour and how clear it is; `_LOOK`: how rough, how
// much a metal, what it is (paint, or which lamp), how much it glows of itself), and their pictures
// laid side by side in one (an atlas: colours; the surface's bumps; roughness, metal and glow). A
// piece is then one mesh of what's solid, one of what's cut out, one of what's see-through (and, on a
// desktop, one of paint, with its lacquer). src/world/traffic/packed.ts draws them.
//
// A picture that repeats across a face (leather's grain, carbon) can't repeat in an atlas: the face
// is cut where it does, a small picture first laid out several times over; one repeating too often
// for that keeps a material of its own (a phone: its mean colour, unless it's a mesh cut out of it).

import sharp from "sharp";
import { lin } from "./lib.mjs";

const srgb = c => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
/** what a face is (`_LOOK`'s third number); `inside`: in the cabin, which daylight comes into from all round */
export const KIND = { "": 0, paint: 1, head: 2, drl: 3, tail: 4, brake: 5, reverse: 6, indL: 7, indR: 8, inside: 9 };

/** the least a lamp's coloured cover hides of what's behind it */
export const LENS = { tail: 0.62, brake: 0.62, indL: 0.5, indR: 0.5 };

const lum = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/** a picture as numbers, at most `most` px a side */
async function pixels(tex, most) {
  let img = sharp(Buffer.from(tex.getImage())).ensureAlpha();
  const m = await img.metadata();
  if (Math.max(m.width, m.height) > most) img = img.resize({ width: Math.max(1, Math.round(m.width * most / Math.max(m.width, m.height))), height: Math.max(1, Math.round(m.height * most / Math.max(m.width, m.height))), fit: "fill" });
  const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
  return { d: data, w: info.width, h: info.height };
}

/** its colour (0 … 1) at u, v, between its dots, repeating */
function sample(p, u, v, out) {
  const x = (u - Math.floor(u)) * p.w - 0.5, y = (v - Math.floor(v)) * p.h - 0.5, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j;
  const at = (q, r) => (((r % p.h) + p.h) % p.h * p.w + ((q % p.w) + p.w) % p.w) * 4;
  const o = [at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)], w = [(1 - a) * (1 - b), a * (1 - b), (1 - a) * b, a * b];
  for (let k = 0; k < 4; k++) out[k] = (p.d[o[0] + k] * w[0] + p.d[o[1] + k] * w[1] + p.d[o[2] + k] * w[2] + p.d[o[3] + k] * w[3]) / 255;
  return out;
}

/** how many cells of `r` a triangle's places in its picture lie across */
function cells(U, i, j, k, r) {
  let n = 1;
  for (let a = 0; a < 2; a++) { const v = [U[i * 2 + a] / r, U[j * 2 + a] / r, U[k * 2 + a] / r]; n *= Math.max(1, Math.ceil(Math.max(...v) - 2e-3) - Math.floor(Math.min(...v) + 2e-3)); }
  return n;
}

/**
 * Make the document's near pieces of a few materials. `most`: the biggest a model's own picture may
 * be, `side`, `room`: the most the atlas may be a side, and in all (dots), `bumps`: with the pictures of bumps,
 * `lacquer`: paint kept apart with its clear coat, `tiles`: whether what repeats too often may keep
 * a material of its own, `fine`: with the little that's cut out on the wheels and the steering wheel (stitches,
 * a tyre's lettering: a draw call each); `car`: its size, wheels and steering wheel (where its cabin is). Returns how
 * many meshes each piece is now.
 */
export async function packNear(doc, { most = 2048, side = 4096, room = 6.3e6, bumps = true, lacquer = true, tiles = true, fine = true, car = null } = {}) {
  const root = doc.getRoot(), nodes = root.listNodes().filter(n => n.getMesh() && n.getName().startsWith("near."));
  // ---- every primitive, and the set of pictures it has
  const prims = [], sets = new Map();
  for (const n of nodes) for (const p of n.getMesh().listPrimitives()) {
    const m = p.getMaterial(), ex = m.getExtras() ?? {}, uv = p.getAttribute("TEXCOORD_0");
    const T = uv ? { base: m.getBaseColorTexture(), n: bumps ? m.getNormalTexture() : null, mr: m.getMetallicRoughnessTexture(), em: m.getEmissiveTexture() } : {};
    const q = { node: n, m, ex, mode: m.getAlphaMode(), P: p.getAttribute("POSITION").getArray(), N: p.getAttribute("NORMAL").getArray(), U: uv?.getArray() ?? null, I: p.getIndices().getArray(), set: null };
    if (T.base || T.n || T.mr || T.em) {
      const list = root.listTextures(), key = [T.base, T.n, T.mr, T.em].map(t => (t ? list.indexOf(t) : "")).join("|") + (T.em ? `|${m.getEmissiveFactor()}|${m.getBaseColorFactor()}` : "") + `|${T.n ? m.getNormalScale() : ""}`;
      q.set = sets.get(key) ?? sets.set(key, { T, m, prims: [], bump: m.getNormalScale() }).get(key);
      q.set.prims.push(q);
    }
    prims.push(q);
  }

  if (!fine) for (const n of nodes) {
    if (!/steer|wheel/.test(n.getName())) continue;
    const its = prims.filter(q => q.node === n), count = l => l.reduce((a, q) => a + q.I.length, 0), little = its.filter(q => q.mode === "MASK");
    if (count(little) < count(its) * 0.12) for (const q of little) { prims.splice(prims.indexOf(q), 1); if (q.set) q.set.prims.splice(q.set.prims.indexOf(q), 1); }
  }
  for (const [key, s] of sets) if (!s.prims.length) sets.delete(key);

  // ---- each set's pictures, and how it goes in the atlas: whole, laid out several times over, or not at all
  for (const s of sets.values()) {
    for (const k of ["base", "n", "mr", "em"]) if (s.T[k]) s[k] = await pixels(s.T[k], most);
    const big = s.base ?? s.em ?? s.n ?? s.mr, n = s.prims.reduce((a, q) => a + q.I.length / 3, 0);
    s.w = big.w; s.h = big.h;
    s.again = 0;
    for (const r of [1, 2, 4, 8, 16]) {
      if (r > 1 && Math.max(s.w, s.h) * r > 512) break;
      let pieces = 0;
      for (const q of s.prims) for (let t = 0; t < q.I.length; t += 3) pieces += cells(q.U, q.I[t], q.I[t + 1], q.I[t + 2], r);
      if (pieces <= n * 1.3 + 500) { s.again = r; break; }
    }
    // (its mean colour, for a phone's)
    if (s.base) { const c = [0, 0, 0, 0]; for (let i = 0; i < s.base.d.length; i += 4) { for (let a = 0; a < 3; a++) c[a] += lin(s.base.d[i + a] / 255); c[3] += s.base.d[i + 3] / 255; } s.mean = c.map(x => x / (s.base.d.length / 4)); }
  }

  // ---- the faces, cut where their picture repeats, their places in it brought into its first square
  for (const s of sets.values()) {
    s.lo = [Infinity, Infinity]; s.hi = [-Infinity, -Infinity];
    if (!s.again) continue;
    for (const q of s.prims) cut(q, s.again, s);
    // (at least a dot of it)
    for (let a = 0; a < 2; a++) { const least = 1.5 / (a ? s.h : s.w); if (s.hi[a] - s.lo[a] < least) { const m = (s.lo[a] + s.hi[a]) / 2; s.lo[a] = m - least / 2; s.hi[a] = m + least / 2; } }
  }

  // ---- the atlas: each set's part that's used, side by side
  const slots = [...sets.values()].filter(s => s.again), GAP = 6;
  let size = null, scale = 1;
  /** the set's places in rows W wide (the tallest first; a corner kept for the plain ones' white: whole blocks of it, so the packing of the picture leaves it white), and how high that is */
  const place = (W, k) => {
    let x = 48, y = 0, row = 48;
    for (const s of [...slots].sort((a, b) => (b.hi[1] - b.lo[1]) * b.h - (a.hi[1] - a.lo[1]) * a.h)) {
      const w = Math.max(2, Math.ceil((s.hi[0] - s.lo[0]) * s.w * k)) + GAP * 2, h = Math.max(2, Math.ceil((s.hi[1] - s.lo[1]) * s.h * k)) + GAP * 2;
      if (w > W) return Infinity;
      if (x + w > W) { x = 0; y += row; row = 0; }
      s.at = [x + GAP, y + GAP, w - GAP * 2, h - GAP * 2];
      x += w; row = Math.max(row, h);
    }
    return Math.ceil((y + row) / 32) * 32;
  };
  // (as little of it empty as may be)
  for (scale = 1; ; scale *= 0.94) {
    const at = [512, 768, 1024, 1536, 2048, 3072, 4096].map(W => [W, place(W, scale)]).filter(([W, H]) => W <= side && H <= side && W * H <= room).sort((a, b) => a[0] * a[1] - b[0] * b[1])[0];
    if (at) { size = at; place(at[0], scale); break; }
  }
  const [W, H] = size, half = 2, w2 = W / half, h2 = H / half;
  const base = Buffer.alloc(W * H * 4, 255), bump = Buffer.alloc(w2 * h2 * 4, 255), look = Buffer.alloc(w2 * h2 * 4, 255);
  for (let i = 0; i < bump.length; i += 4) { bump[i] = bump[i + 1] = 128; }
  for (const s of slots) {
    const [x, y, w, h] = s.at, c = [0, 0, 0, 0], e = [0, 0, 0, 0];
    const u = i => s.lo[0] + ((i + 0.5) / w) * (s.hi[0] - s.lo[0]), v = j => s.lo[1] + ((j + 0.5) / h) * (s.hi[1] - s.lo[1]);
    const ef = s.m.getEmissiveFactor(), bf = s.m.getBaseColorFactor(), glow = (i, j) => { sample(s.em, i, j, e); return [0, 1, 2].map(a => lin(e[a]) * ef[a]); };
    const clampU = i => u(Math.max(0, Math.min(w - 1, i))), clampV = j => v(Math.max(0, Math.min(h - 1, j)));
    for (let j = -GAP; j < h + GAP; j++) for (let i = -GAP; i < w + GAP; i++) {
      const o = ((y + j) * W + x + i) * 4, a = clampU(i), b = clampV(j);
      if (s.base) sample(s.base, a, b, c); else c.fill(1);
      if (s.em) {
        // (what glows on it is part of its colour, the colours' own strength worked in)
        const g = glow(a, b), col = [0, 1, 2].map(k => Math.max(lin(c[k]) * bf[k], g[k]));
        for (let k = 0; k < 3; k++) c[k] = srgb(Math.min(1, col[k]));
      }
      for (let k = 0; k < 4; k++) base[o + k] = Math.round(c[k] * 255);
    }
    for (let j = -GAP / half; j < (h + GAP) / half; j++) for (let i = -GAP / half; i < (w + GAP) / half; i++) {
      const X = Math.floor(x / half) + i, Y = Math.floor(y / half) + j;
      if (X < 0 || Y < 0 || X >= w2 || Y >= h2) continue;
      const o = (Y * w2 + X) * 4, a = clampU(i * half + half / 2), b = clampV(j * half + half / 2);
      if (s.n) { sample(s.n, a, b, c); for (let k = 0; k < 2; k++) bump[o + k] = Math.round((0.5 + (c[k] - 0.5) * s.bump) * 255); bump[o + 2] = Math.round(c[2] * 255); }
      if (s.mr) { sample(s.mr, a, b, c); look[o + 1] = Math.round(c[1] * 255); look[o + 2] = Math.round(c[2] * 255); }
      if (s.em) { const g = lum(glow(a, b)); if (s.base) sample(s.base, a, b, c); else c.fill(1); const all = Math.max(lum([0, 1, 2].map(k => lin(c[k]) * bf[k])), g, 1e-4); look[o] = Math.round(Math.min(1, g / all) * 255); }
    }
  }
  const png = (d, w, h) => sharp(d, { raw: { width: w, height: h, channels: 4 } });
  const texOf = async (name, d, w, h, keepAlpha) => doc.createTexture(name).setMimeType("image/png").setImage(new Uint8Array(await (keepAlpha ? png(d, w, h) : png(d, w, h).removeAlpha()).png().toBuffer()));
  const clear = prims.some(q => q.mode !== "OPAQUE" && q.set?.base);
  const texBase = slots.length ? await texOf("base", base, W, H, clear) : null, texBump = slots.some(s => s.n) ? await texOf("bump", bump, w2, h2) : null, texLook = slots.some(s => s.mr || s.em) ? await texOf("look", look, w2, h2) : null;

  // ---- where the cabin is: between the doors' skins, from the floor to the roof, from the dashboard back
  const cabin = car && (() => {
    const w = Math.max(...car.wheels.map(q => Math.abs(q.x))) + car.wheel.width / 2 - 0.11;
    return (x, y, z) => Math.abs(x) < w && y > 0.3 && y < car.size.height - 0.05 && z < car.steer.at[2] + 0.75 && z > 0.35 - car.size.length / 2;
  })();

  // ---- the materials, and what goes to each
  const mats = new Map(), out = new Map();
  const matFor = (cls, set) => {
    const key = `${cls}|${set ? [...sets.values()].indexOf(set) : ""}`;
    let m = mats.get(key);
    if (m) return m;
    m = doc.createMaterial(cls).setDoubleSided(true).setRoughnessFactor(1).setMetallicFactor(1);
    const T = set ? { base: set.T.base, n: set.T.n, mr: set.T.mr } : { base: texBase, n: texBump, mr: texLook };
    if (T.base) m.setBaseColorTexture(T.base);
    if (T.n) { m.setNormalTexture(T.n); if (set) m.setNormalScale(set.bump); }
    if (T.mr) m.setMetallicRoughnessTexture(T.mr);
    if (cls === "clear") m.setAlphaMode("BLEND"); else if (cls === "cut") m.setAlphaMode("MASK").setAlphaCutoff(0.5);
    if (cls === "paint") { const c = prims.find(q => q.ex.role === "paint" && q.m.getExtension("KHR_materials_clearcoat")); if (c) m.setExtension("KHR_materials_clearcoat", c.m.getExtension("KHR_materials_clearcoat")); }
    // (`packed`: drawn with what's on the corners; `lamps`: which lamps are in it)
    m.setExtras({ packed: true, role: cls === "clear" ? "glass" : cls === "paint" ? "paint" : undefined, lamps: [] });
    mats.set(key, m);
    return m;
  };
  for (const q of prims) {
    const tiled = q.set && !q.set.again && (tiles || q.mode === "MASK"), s = q.set, kind = q.ex.role === "paint" ? "paint" : q.ex.role === "lamp" ? q.ex.lamp : "";
    const cls = q.mode === "BLEND" ? "clear" : q.mode === "MASK" ? "cut" : kind === "paint" && lacquer ? "paint" : "solid";
    const m = matFor(cls, tiled ? s : null), key = `${q.node.getName()}|${[...mats.values()].indexOf(m)}`;
    const g = out.get(key) ?? out.set(key, { node: q.node, m, P: [], N: [], U: [], C: [], L: [], I: [] }).get(key);
    if (kind && kind !== "paint") { const e = m.getExtras(); if (!e.lamps.includes(kind)) m.setExtras({ ...e, lamps: [...e.lamps, kind] }); }
    // its colour, its roughness and metal, its glow
    let c = [...q.m.getBaseColorFactor()], rough = q.m.getRoughnessFactor(), metal = q.m.getMetallicFactor(), glow = 0;
    const strong = q.m.getExtension("KHR_materials_emissive_strength")?.getEmissiveStrength() ?? 1, ef = q.m.getEmissiveFactor(), spec = q.m.getExtension("KHR_materials_specular")?.getSpecularFactor() ?? 1;
    if (kind === "" && !(s?.em) && Math.max(...ef) > 0.01) { const t = [0, 1, 2].map(a => Math.max(c[a], ef[a])); glow = Math.min(4, strong * lum(ef) / Math.max(1e-3, lum(t))); c = [...t, c[3]]; }
    if (s?.em && s.again) { glow = kind === "" ? Math.min(4, strong) : 0; c = [1, 1, 1, c[3]]; }
    if (s && !s.again && !tiled && s.mean) c = c.map((x, a) => x * s.mean[a]);
    // (a tail lamp's, a reflector's or an indicator's coloured cover: it colours what's behind it, lit or not)
    if (cls === "clear") c[3] = Math.max(c[3], LENS[kind] ?? (!kind && q.ex.role !== "glass" && c[0] > 0.1 && c[0] > c[1] * 2 ? LENS.tail : 0));
    // (one that hardly shines at a glance, as cloth: rough)
    if (spec < 0.4 && !kind && cls !== "clear") rough = Math.max(rough, 0.95 - spec * 0.4);
    const tint = [srgb8(c[0]), srgb8(c[1]), srgb8(c[2]), Math.round(Math.min(1, c[3]) * 255)], its = [Math.round(rough * 255), Math.round(metal * 255), KIND[kind], Math.round(glow / 4 * 255)];
    const b = g.P.length / 3, n = q.P.length / 3, at = s?.at, inAtlas = s?.again, name = q.node.getName(), plain = !kind && cls !== "clear" && cabin;
    const inside = i => (plain && (name === "near.steer" || name !== "near.wheel" && cabin(q.P[i * 3], q.P[i * 3 + 1], q.P[i * 3 + 2])) ? KIND.inside : its[2]);
    for (let i = 0; i < n; i++) {
      for (let a = 0; a < 3; a++) { g.P.push(q.P[i * 3 + a]); g.N.push(q.N[i * 3 + a]); }
      if (inAtlas) g.U.push((at[0] + ((q.U[i * 2] - s.lo[0]) / (s.hi[0] - s.lo[0])) * at[2]) / W, (at[1] + ((q.U[i * 2 + 1] - s.lo[1]) / (s.hi[1] - s.lo[1])) * at[3]) / H);
      else if (tiled) g.U.push(q.U[i * 2], q.U[i * 2 + 1]);
      else g.U.push(16 / W, 16 / H);
      g.C.push(...tint); g.L.push(its[0], its[1], inside(i), its[3]);
    }
    for (const i of q.I) g.I.push(i + b);
  }

  // ---- the pieces again
  const buffer = root.listBuffers()[0], counts = {}, had = nodes.map(n => n.getMesh());
  const order = ["solid", "paint", "cut", "clear"];
  for (const n of nodes) {
    const mesh = doc.createMesh(n.getName()), list = [...out.values()].filter(g => g.node === n).sort((a, b) => order.indexOf(a.m.getName()) - order.indexOf(b.m.getName()));
    for (const g of list) {
      const acc = (type, a) => doc.createAccessor().setType(type).setArray(a).setBuffer(buffer);
      const p = doc.createPrimitive().setMaterial(g.m).setIndices(acc("SCALAR", g.P.length / 3 > 65535 ? Uint32Array.from(g.I) : Uint16Array.from(g.I)))
        .setAttribute("POSITION", acc("VEC3", Float32Array.from(g.P))).setAttribute("NORMAL", acc("VEC3", Float32Array.from(g.N)))
        .setAttribute("_TINT", acc("VEC4", Uint8Array.from(g.C)).setNormalized(true)).setAttribute("_LOOK", acc("VEC4", Uint8Array.from(g.L)).setNormalized(true));
      if (g.m.getBaseColorTexture() || g.m.getNormalTexture() || g.m.getMetallicRoughnessTexture()) p.setAttribute("TEXCOORD_0", acc("VEC2", Float32Array.from(g.U)));
      mesh.addPrimitive(p);
    }
    n.setMesh(mesh);
    counts[n.getName()] = list.length;
  }
  for (const m of had) { for (const p of m.listPrimitives()) p.dispose(); m.dispose(); }
  const keep = new Set(mats.values());
  for (const m of root.listMaterials()) if (!keep.has(m)) m.dispose();
  const used = new Set([...keep].flatMap(m => [m.getBaseColorTexture(), m.getNormalTexture(), m.getMetallicRoughnessTexture()]));
  for (const t of root.listTextures()) if (!used.has(t)) t.dispose();
  return { counts, atlas: slots.length ? [W, H] : null, scale, tiled: [...sets.values()].filter(s => !s.again).length };
}

/** a colour's strength as the corners keep it (0 … 255: its square root, so dark ones are told apart) */
const srgb8 = x => Math.round(Math.sqrt(Math.min(1, Math.max(0, x))) * 255);

/** Cut a primitive's faces along the lines its picture repeats at (every `r`), each piece moved into the first square; the set's used part grown to take them. */
function cut(q, r, s) {
  const { P, N, U, I } = q, oP = [], oN = [], oU = [], oI = [], map = new Map();
  const push = (p, n, u, v) => { oP.push(...p); oN.push(...n); oU.push(u, v); s.lo[0] = Math.min(s.lo[0], u); s.lo[1] = Math.min(s.lo[1], v); s.hi[0] = Math.max(s.hi[0], u); s.hi[1] = Math.max(s.hi[1], v); return oP.length / 3 - 1; };
  for (let t = 0; t < I.length; t += 3) {
    const id = [I[t], I[t + 1], I[t + 2]], uu = id.map(i => U[i * 2]), vv = id.map(i => U[i * 2 + 1]);
    const a0 = Math.floor(Math.min(...uu) / r + 2e-3), a1 = Math.max(a0 + 1, Math.ceil(Math.max(...uu) / r - 2e-3)), b0 = Math.floor(Math.min(...vv) / r + 2e-3), b1 = Math.max(b0 + 1, Math.ceil(Math.max(...vv) / r - 2e-3));
    if (a1 - a0 === 1 && b1 - b0 === 1) {
      for (const i of id) {
        const key = `${i},${a0},${b0}`;
        let j = map.get(key);
        if (j === undefined) map.set(key, j = push([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]], Math.min(r, Math.max(0, U[i * 2] - a0 * r)), Math.min(r, Math.max(0, U[i * 2 + 1] - b0 * r))));
        oI.push(j);
      }
      continue;
    }
    const whole = id.map(i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2], N[i * 3], N[i * 3 + 1], N[i * 3 + 2], U[i * 2], U[i * 2 + 1]]);
    for (let b = b0; b < b1; b++) for (let a = a0; a < a1; a++) {
      let poly = whole;
      for (const [k, side, at] of [[6, 1, a * r], [6, -1, (a + 1) * r], [7, 1, b * r], [7, -1, (b + 1) * r]]) {
        const next = [];
        for (let i = 0; i < poly.length; i++) { const x = poly[i], y = poly[(i + 1) % poly.length], dx = (x[k] - at) * side, dy = (y[k] - at) * side; if (dx >= 0) next.push(x); if (dx >= 0 !== dy >= 0) { const f = dx / (dx - dy); next.push(x.map((e, m) => e + (y[m] - e) * f)); } }
        poly = next;
        if (poly.length < 3) break;
      }
      if (poly.length < 3) continue;
      const j = poly.map(x => { const l = Math.hypot(x[3], x[4], x[5]) || 1; return push(x.slice(0, 3), [x[3] / l, x[4] / l, x[5] / l], Math.min(r, Math.max(0, x[6] - a * r)), Math.min(r, Math.max(0, x[7] - b * r))); });
      for (let i = 1; i + 1 < j.length; i++) oI.push(j[0], j[i], j[i + 1]);
    }
  }
  q.P = oP; q.N = oN; q.U = oU; q.I = oI;
}
