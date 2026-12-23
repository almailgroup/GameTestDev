// A near file in a few draw calls.
//
// A model comes with thirty or forty materials, each a draw call of its own for every piece (body,
// door, steering wheel, and four times for a wheel). Here they're made one: what differs from one to
// another is written on the corners (`_TINT`: its colour and how clear it is; `_LOOK`: how rough, how
// much a metal, what it is (paint, or which lamp) and how much it shines at a glance (SHINE: what isn't
// metal, cloth next to nothing), how much it glows of itself), and their pictures
// laid side by side in one (an atlas: colours; the surface's bumps; roughness, metal and glow). A
// piece is then one mesh of what's solid, one of what's cut out, one of what's see-through (and, on a
// desktop, one of paint, with its lacquer). src/world/traffic/packed.ts draws them.
//
// A picture that repeats across a face (leather's grain, carbon) can't repeat in an atlas: the face
// is cut where it does, a small picture first laid out several times over; one repeating too often
// for that keeps a material of its own (a phone: its mean colour, unless it's a mesh cut out of it), and
// so does one whose pictures repeat differently (a seat's quilting, twenty times to its colour's once).
// Each picture's own offset, turn and scale (KHR_texture_transform) is worked into where the corners
// are in it.

import sharp from "sharp";
import { lin } from "./lib.mjs";

const srgb = c => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
/** what a face is (`_LOOK`'s third number); `inside`: in the cabin, which daylight comes into from all round */
export const KIND = { "": 0, paint: 1, head: 2, drl: 3, tail: 4, brake: 5, reverse: 6, indL: 7, indR: 8, inside: 9 };

/** a corner's third number is what it is and, SHINE steps of it, how much what isn't metal shines (KHR_materials_specular's strength, 0 … 1): kind + 10 · step */
export const SHINE = 24;

/** how many of a desktop's pieces may keep a material of their own, for a picture that repeats too often */
const MOST = 13;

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

/** where a picture's offset, turn and scale take its corners (as three's loader has it), [a, b, c, d, x, y]: u' = a u + b v + x, v' = c u + d v + y; null: nowhere */
function moved(info) {
  const t = info?.getExtension("KHR_texture_transform");
  if (!t) return null;
  const [x, y] = t.getOffset(), [sx, sy] = t.getScale(), c = Math.cos(t.getRotation()), s = Math.sin(t.getRotation());
  const m = [sx * c, sx * s, -sy * s, sy * c, x, y].map(v => (Math.abs(v) < 1e-7 ? 0 : v));
  return m.every((v, i) => v === [1, 0, 0, 1, 0, 0][i]) ? null : m;
}
const through = (m, u, v) => (m ? [m[0] * u + m[1] * v + m[4], m[2] * u + m[3] * v + m[5]] : [u, v]);
/** from a place in one picture to the same corner's in another (`main` undone, then `m`); null: the same place */
function across(main, m) {
  if (JSON.stringify(main) === JSON.stringify(m)) return null;
  const [a, b, c, d, x, y] = main ?? [1, 0, 0, 1, 0, 0], det = a * d - b * c || 1e-9, i = [d / det, -b / det, -c / det, a / det], n = m ?? [1, 0, 0, 1, 0, 0];
  const l = [n[0] * i[0] + n[1] * i[2], n[0] * i[1] + n[1] * i[3], n[2] * i[0] + n[3] * i[2], n[2] * i[1] + n[3] * i[3]];
  return [...l, n[4] - l[0] * x - l[1] * y, n[5] - l[2] * x - l[3] * y];
}

/** how many cells of `r` a triangle's places in its picture lie across */
function cells(U, i, j, k, r) {
  let n = 1;
  for (let a = 0; a < 2; a++) { const v = [U[i * 2 + a] / r, U[j * 2 + a] / r, U[k * 2 + a] / r]; n *= Math.max(1, Math.ceil(Math.max(...v) - 2e-3) - Math.floor(Math.min(...v) + 2e-3)); }
  return n;
}

/**
 * Make the document's near pieces of a few materials. `most`: the biggest a model's own picture may
 * be, `side`, `room`: the most the atlas may be a side, and in all (dots), `dots`: the most of all its
 * pictures together (each takes 5.3 bytes of memory drawn: 45 MB), `bumps`: with the pictures of bumps,
 * `lacquer`: paint kept apart with its clear coat, `tiles`: whether what repeats too often may keep
 * a material of its own (a number: only the so many pieces whose bumps show most, and no more than
 * their colour and their bumps), `fine`: with the little that's cut out on the wheels and the steering wheel (stitches,
 * a tyre's lettering: a draw call each; `little`: the pieces that lose it otherwise); `car`: its size, wheels and steering wheel (where its cabin is). Returns how
 * many meshes each piece is now.
 */
export async function packNear(doc, { most = 2048, side = 4096, room = 6.3e6, dots = 8.4e6, bumps = true, lacquer = true, tiles = true, fine = true, little: small = /steer|wheel/, car = null } = {}) {
  const root = doc.getRoot(), nodes = root.listNodes().filter(n => n.getMesh() && n.getName().startsWith("near."));
  // ---- every primitive, and the set of pictures it has
  const prims = [], sets = new Map();
  for (const n of nodes) for (const p of n.getMesh().listPrimitives()) {
    const m = p.getMaterial(), ex = m.getExtras() ?? {}, uv = p.getAttribute("TEXCOORD_0");
    const T = uv ? { base: m.getBaseColorTexture(), n: bumps ? m.getNormalTexture() : null, mr: m.getMetallicRoughnessTexture(), em: m.getEmissiveTexture() } : {};
    const X = { base: T.base && moved(m.getBaseColorTextureInfo()), n: T.n && moved(m.getNormalTextureInfo()), mr: T.mr && moved(m.getMetallicRoughnessTextureInfo()), em: T.em && moved(m.getEmissiveTextureInfo()) };
    const q = { node: n, m, ex, mode: m.getAlphaMode(), P: p.getAttribute("POSITION").getArray(), N: p.getAttribute("NORMAL").getArray(), U: uv?.getArray() ?? null, I: p.getIndices().getArray(), set: null };
    if (T.base || T.n || T.mr || T.em) {
      const list = root.listTextures(), key = [T.base, T.n, T.mr, T.em].map(t => (t ? list.indexOf(t) : "")).join("|") + (T.em ? `|${m.getEmissiveFactor()}|${m.getBaseColorFactor()}` : "") + `|${T.n ? m.getNormalScale() : ""}|${JSON.stringify(X)}`;
      q.set = sets.get(key) ?? sets.set(key, { T, X, m, prims: [], bump: m.getNormalScale() }).get(key);
      q.set.prims.push(q);
    }
    prims.push(q);
  }

  if (!fine) for (const n of nodes) {
    if (!small.test(n.getName())) continue;
    const its = prims.filter(q => q.node === n), count = l => l.reduce((a, q) => a + q.I.length, 0), little = its.filter(q => q.mode === "MASK");
    if (count(little) < count(its) * 0.12) for (const q of little) { prims.splice(prims.indexOf(q), 1); if (q.set) q.set.prims.splice(q.set.prims.indexOf(q), 1); }
  }
  for (const [key, s] of sets) if (!s.prims.length) sets.delete(key);

  // ---- each set's pictures, and how it goes in the atlas: whole, laid out several times over, or not at all
  for (const s of sets.values()) {
    for (const k of ["base", "n", "mr", "em"]) if (s.T[k]) s[k] = await pixels(s.T[k], most);
    // (the places are the main one's; the others' looked up from there)
    const main = ["base", "em", "n", "mr"].find(k => s[k]), n = s.prims.reduce((a, q) => a + q.I.length / 3, 0);
    s.w = s[main].w; s.h = s[main].h;
    s.from = Object.fromEntries(["base", "em", "n", "mr"].filter(k => s[k]).map(k => [k, across(s.X[main], s.X[k])]));
    for (const q of s.prims) { q.raw = q.U; if (s.X[main]) { q.U = Float32Array.from(q.raw); for (let i = 0; i < q.U.length; i += 2) { const [u, v] = through(s.X[main], q.raw[i], q.raw[i + 1]); q.U[i] = u; q.U[i + 1] = v; } } }
    // (one far finer than the main one can't lie in its square with it; one that's only bigger, and there may be one, sets how big the square is: a colour's sixteen dots with a thousand for its shine)
    const fine = Object.entries(s.from).some(([k, m]) => m && Math.max(Math.hypot(m[0], m[2]) * s[k].w / s.w, Math.hypot(m[1], m[3]) * s[k].h / s.h) > 2);
    for (const [k, m] of Object.entries(s.from)) if (!m) { s.w = Math.max(s.w, s[k].w); s.h = Math.max(s.h, s[k].h); }
    s.again = 0;
    // (how much of the car a square of it covers, m²: a mesh of dots a finger wide can't be put together of pieces, its joins would show as lines)
    let world = 0, flat = 0;
    for (const q of s.prims) for (let t = 0; t < q.I.length; t += 3) { const [i, j, k] = [q.I[t], q.I[t + 1], q.I[t + 2]], U = q.U; world += areaOf({ P: q.P, I: [i, j, k] }); flat += Math.abs((U[j * 2] - U[i * 2]) * (U[k * 2 + 1] - U[i * 2 + 1]) - (U[k * 2] - U[i * 2]) * (U[j * 2 + 1] - U[i * 2 + 1])) / 2; }
    const square = flat > 0 ? world / flat : Infinity;
    if (!fine) for (const r of [1, 2, 4, 8, 16]) {
      if (r > 1 && Math.max(s.w, s.h) * r > 512) break;
      let pieces = 0;
      for (const q of s.prims) for (let t = 0; t < q.I.length; t += 3) pieces += cells(q.U, q.I[t], q.I[t + 1], q.I[t + 2], r);
      if (pieces > n * 1.3 + 500 || pieces > n * 1.02 + 4 && square * r * r < 0.012) continue;
      // (a small picture that repeats: laid out to a fair size, with a wide margin, so there are few joins and none shows from a step away)
      if (r === 1) s.joins = pieces > n;
      s.again = r; s.joins ||= r > 1;
      if (!s.joins || Math.max(s.w, s.h) * r >= 256) break;
    }
    // (its mean colour, roughness and metal, for a phone's; how strong its bumps are)
    // (their broad shapes first, a quilting's; the grain, too fine to see a step away, a little)
    if (s.n) {
      const strength = async px => { const b = await sharp(s.n.d, { raw: { width: s.n.w, height: s.n.h, channels: 4 } }).resize(px, px, { fit: "fill" }).raw().toBuffer(); let c = 0; for (let i = 0; i < b.length; i += 4) c += Math.hypot(b[i] - 128, b[i + 1] - 128); return c / 128 / (px * px); };
      s.relief = (await strength(16) + 0.2 * await strength(64)) * s.bump;
    }
    if (s.mr) { const c = [0, 0]; for (let i = 0; i < s.mr.d.length; i += 4) { c[0] += s.mr.d[i + 1]; c[1] += s.mr.d[i + 2]; } s.means = c.map(x => x / 255 / (s.mr.d.length / 4)); }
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

  // ---- which of the pictures stay as they are
  // which, of those that can't go in the atlas, get a material of their own: a draw call each, so the biggest
  // (MOST of them), a phone's the few whose bumps show most; none for a hand's breadth of it
  const areas = new Map(), areaKey = q => `${q.node.getName()}|${[...sets.values()].indexOf(q.set)}`;
  for (const q of prims) if (q.set && !q.set.again) areas.set(areaKey(q), (areas.get(areaKey(q)) ?? 0) + areaOf(q));
  const lite = typeof tiles === "number", show = q => (lite ? Math.min(2, areas.get(areaKey(q))) * (q.set.relief ?? 0) : areas.get(areaKey(q)));
  // (a car with something cut out on more than one of its pieces has those draws already)
  const cutOut = new Set(prims.filter(q => q.mode === "MASK").map(q => q.node)).size;
  const best = tiles ? [...new Map(prims.filter(q => q.set && !q.set.again && q.mode !== "MASK" && areas.get(areaKey(q)) > 0.04).map(q => [areaKey(q), show(q)])).entries()].filter(([, v]) => v > 0.003).sort((a, b) => b[1] - a[1]).slice(0, lite ? Math.max(1, tiles - Math.max(0, cutOut - 1)) : MOST).map(([k]) => k) : [];
  const ownOf = q => q.mode === "MASK" || best.includes(areaKey(q));

  // (all a car's pictures together within `dots`: what stays as it is no more than two fifths of it, the biggest halved till it is; the atlas has the rest)
  const stay = new Map();
  for (const q of prims) if (q.set && !q.set.again && ownOf(q)) for (const t of [q.set.T.base, q.set.T.n, ...(lite ? [] : [q.set.T.mr, q.set.m.getOcclusionTexture()])]) if (t && !stay.has(t)) { const at = await sharp(t.getImage()).metadata(), k = Math.min(1, most / Math.max(at.width, at.height)); stay.set(t, { w: Math.round(at.width * k), h: Math.round(at.height * k), k }); }
  const took = () => [...stay.values()].reduce((a, t) => a + t.w * t.h, 0);
  while (took() > dots * 0.4) { const t = [...stay.values()].sort((a, b) => b.w * b.h - a.w * a.h)[0]; t.w = Math.round(t.w / 2); t.h = Math.round(t.h / 2); t.k /= 2; }
  for (const [t, { w, h, k }] of stay) if (k < 1) t.setImage(new Uint8Array(await sharp(t.getImage()).resize(w, h, { fit: "fill" }).png().toBuffer())).setMimeType("image/png");
  room = Math.min(room, (dots - took()) / 1.5);

  // ---- the atlas: each set's part that's used, side by side
  const slots = [...sets.values()].filter(s => s.again);
  for (const s of slots) s.gap = s.joins ? 16 : 8;
  let size = null, scale = 1;
  /** the set's places in rows W wide (the tallest first; a corner kept for the plain ones' white: whole blocks of it, so the packing of the picture leaves it white), and how high that is */
  const place = (W, k) => {
    let x = 48, y = 0, row = 48;
    for (const s of [...slots].sort((a, b) => (b.hi[1] - b.lo[1]) * b.h - (a.hi[1] - a.lo[1]) * a.h)) {
      const w = Math.max(2, Math.ceil((s.hi[0] - s.lo[0]) * s.w * k)) + s.gap * 2, h = Math.max(2, Math.ceil((s.hi[1] - s.lo[1]) * s.h * k)) + s.gap * 2;
      if (w > W) return Infinity;
      if (x + w > W) { x = 0; y += row; row = 0; }
      s.at = [x + s.gap, y + s.gap, w - s.gap * 2, h - s.gap * 2];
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
    const [x, y, w, h] = s.at, GAP = s.gap, c = [0, 0, 0, 0], e = [0, 0, 0, 0];
    const u = i => s.lo[0] + ((i + 0.5) / w) * (s.hi[0] - s.lo[0]), v = j => s.lo[1] + ((j + 0.5) / h) * (s.hi[1] - s.lo[1]);
    const ef = s.m.getEmissiveFactor(), bf = s.m.getBaseColorFactor(), at = (k, i, j) => through(s.from[k], i, j), glow = (i, j) => { sample(s.em, ...at("em", i, j), e); return [0, 1, 2].map(a => lin(e[a]) * ef[a]); };
    for (let j = -GAP; j < h + GAP; j++) for (let i = -GAP; i < w + GAP; i++) {
      // (its margin: how the picture goes on there)
      const o = ((y + j) * W + x + i) * 4, a = u(i), b = v(j);
      if (s.base) sample(s.base, ...at("base", a, b), c); else c.fill(1);
      if (s.em) {
        // (what glows on it is part of its colour, the colours' own strength worked in; where it glows well, all of it: an amber strip's white by day but for that)
        const g = glow(a, b), most = Math.max(...g), col = [0, 1, 2].map(k => Math.max(lin(c[k]) * bf[k], g[k]));
        if (most > 0.2) { const m = Math.max(...col) / most, t = Math.max(...bf.slice(0, 3), 1e-3); for (let k = 0; k < 3; k++) col[k] = g[k] * m * bf[k] / t; }
        for (let k = 0; k < 3; k++) c[k] = srgb(Math.min(1, col[k]));
      }
      for (let k = 0; k < 4; k++) base[o + k] = Math.round(c[k] * 255);
    }
    for (let j = -GAP / half; j < (h + GAP) / half; j++) for (let i = -GAP / half; i < (w + GAP) / half; i++) {
      const X = Math.floor(x / half) + i, Y = Math.floor(y / half) + j;
      if (X < 0 || Y < 0 || X >= w2 || Y >= h2) continue;
      const o = (Y * w2 + X) * 4, a = u(i * half + half / 2), b = v(j * half + half / 2);
      if (s.n) { sample(s.n, ...at("n", a, b), c); for (let k = 0; k < 2; k++) bump[o + k] = Math.round((0.5 + (c[k] - 0.5) * s.bump) * 255); bump[o + 2] = Math.round(c[2] * 255); }
      if (s.mr) { sample(s.mr, ...at("mr", a, b), c); look[o + 1] = Math.round(c[1] * 255); look[o + 2] = Math.round(c[2] * 255); }
      if (s.em) { const g = lum(glow(a, b)); if (s.base) sample(s.base, ...at("base", a, b), c); else c.fill(1); const all = Math.max(lum([0, 1, 2].map(k => lin(base[(Math.min(H - 1, y + j * half + 1) * W + Math.min(W - 1, x + i * half + 1)) * 4 + k] / 255))), 1e-4); look[o] = Math.round(Math.min(1, g / all) * 255); }
    }
  }
  // (what's empty takes the colours nearest it: smaller copies of the picture, for faces seen from far, would mix it in)
  const own = [[0, 0, 48, 48], ...slots.map(s => [s.at[0] - s.gap, s.at[1] - s.gap, s.at[2] + s.gap * 2, s.at[3] + s.gap * 2])];
  spread(base, W, H, own); for (const d of [bump, look]) spread(d, w2, h2, own.map(b => b.map(x => Math.round(x / half))));
  const png = (d, w, h) => sharp(d, { raw: { width: w, height: h, channels: 4 } });
  const texOf = async (name, d, w, h, keepAlpha) => doc.createTexture(name).setMimeType("image/png").setImage(new Uint8Array(await (keepAlpha ? png(d, w, h) : png(d, w, h).removeAlpha()).png().toBuffer()));
  const clear = prims.some(q => q.mode !== "OPAQUE" && q.set?.base);
  const texBase = slots.length ? await texOf("base", base, W, H, clear) : null, texBump = slots.some(s => s.n) ? await texOf("bump", bump, w2, h2) : null, texLook = slots.some(s => s.mr || s.em) ? await texOf("look", look, w2, h2) : null;

  // ---- where the cabin is: between the doors' skins, from the floor to the roof, from the dashboard back
  const cabin = car && (() => {
    const w = Math.max(...car.wheels.map(q => Math.abs(q.x))) + car.wheel.width / 2 - 0.11;
    // (its back where the roof ends: a pickup's bed isn't in it)
    const at = car.steer.at[2], every = f => { for (const q of prims) if (q.node.getName() === "near.body") for (let i = 0; i < q.P.length; i += 3) if (Math.abs(q.P[i]) < 0.6) f(q.P[i + 1], q.P[i + 2]); };
    let roof = 0, back = at;
    every((y, z) => { if (z < at - 0.3 && z > at - 1) roof = Math.max(roof, y); });
    every((y, z) => { if (y > roof - 0.16) back = Math.min(back, z); });
    back = Math.max(back - 0.1, 0.35 - car.size.length / 2);
    return (x, y, z) => Math.abs(x) < w && y > 0.3 && y < roof + 0.1 && z < at + 0.75 && z > back;
  })();

  // ---- the materials, and what goes to each
  const mats = new Map(), out = new Map();
  const matFor = (cls, set) => {
    const key = `${cls}|${set ? [...sets.values()].indexOf(set) : ""}`;
    let m = mats.get(key);
    if (m) return m;
    m = doc.createMaterial(cls).setDoubleSided(true).setRoughnessFactor(1).setMetallicFactor(1);
    const T = set ? { base: set.T.base, n: set.T.n, mr: typeof tiles === "number" ? null : set.T.mr } : { base: texBase, n: texBump, mr: texLook };
    if (T.base) m.setBaseColorTexture(T.base);
    if (T.n) { m.setNormalTexture(T.n); if (set) m.setNormalScale(set.bump); }
    if (T.mr) m.setMetallicRoughnessTexture(T.mr);
    // (one of its own keeps how its pictures lie, and its shade in the seams)
    if (set) {
      const ao = typeof tiles === "number" ? null : set.m.getOcclusionTexture();
      if (ao) m.setOcclusionTexture(ao).setOcclusionStrength(set.m.getOcclusionStrength());
      for (const k of ["BaseColor", "Normal", "MetallicRoughness", "Occlusion"]) {
        const t = m[`get${k}Texture`]() && set.m[`get${k}TextureInfo`]()?.getExtension("KHR_texture_transform");
        if (t) m[`get${k}TextureInfo`]().setExtension("KHR_texture_transform", t);
      }
    }
    if (cls === "clear") m.setAlphaMode("BLEND"); else if (cls === "cut") m.setAlphaMode("MASK").setAlphaCutoff(0.5);
    if (cls === "paint") { const c = prims.find(q => q.ex.role === "paint" && q.m.getExtension("KHR_materials_clearcoat")); if (c) m.setExtension("KHR_materials_clearcoat", c.m.getExtension("KHR_materials_clearcoat")); }
    // (`packed`: drawn with what's on the corners; `lamps`: which lamps are in it)
    m.setExtras({ packed: true, ...(set ? { own: true } : {}), role: cls === "clear" ? "glass" : cls === "paint" ? "paint" : undefined, lamps: [] });
    mats.set(key, m);
    return m;
  };
  for (const q of prims) {
    const tiled = q.set && !q.set.again && ownOf(q), s = q.set, kind = q.ex.role === "paint" ? "paint" : q.ex.role === "lamp" ? q.ex.lamp : "";
    const cls = q.mode === "BLEND" ? "clear" : q.mode === "MASK" ? "cut" : kind === "paint" && lacquer ? "paint" : "solid";
    const m = matFor(cls, tiled ? s : null), key = `${q.node.getName()}|${[...mats.values()].indexOf(m)}`;
    const g = out.get(key) ?? out.set(key, { node: q.node, m, P: [], N: [], U: [], C: [], L: [], I: [] }).get(key);
    if (kind && kind !== "paint") { const e = m.getExtras(); if (!e.lamps.includes(kind)) m.setExtras({ ...e, lamps: [...e.lamps, kind] }); }
    // its colour, its roughness and metal, its glow
    let c = [...q.m.getBaseColorFactor()], rough = q.m.getRoughnessFactor(), metal = q.m.getMetallicFactor(), glow = 0;
    const strong = q.m.getExtension("KHR_materials_emissive_strength")?.getEmissiveStrength() ?? 1, ef = q.m.getEmissiveFactor(), spec = q.m.getExtension("KHR_materials_specular")?.getSpecularFactor() ?? 1;
    if (kind === "" && !(s?.em) && Math.max(...ef) > 0.01) { const t = [0, 1, 2].map(a => Math.max(c[a], ef[a])); glow = Math.min(4, strong * lum(ef) / Math.max(1e-3, lum(t))); c = [...t, c[3]]; }
    // (a lamp with a picture of its light: that says it has one, and how much stronger than there it is lit)
    if (s?.em && s.again) { glow = Math.min(4, kind === "" ? strong : 1 / Math.max(0.25, ...ef)); c = [1, 1, 1, c[3]]; }
    if (s && !s.again && !tiled && s.mean) c = c.map((x, a) => x * s.mean[a]);
    if (s?.means && !s.again && (!tiled || lite)) { rough *= s.means[0]; metal *= s.means[1]; }
    // (a tail lamp's, a reflector's or an indicator's coloured cover: it colours what's behind it, lit or not)
    if (cls === "clear") c[3] = Math.max(c[3], LENS[kind] ?? (!kind && q.ex.role !== "glass" && c[0] > 0.1 && c[0] > c[1] * 2 ? LENS.tail : 0));
    const tint = [srgb8(c[0]), srgb8(c[1]), srgb8(c[2]), Math.round(Math.min(1, c[3]) * 255)], its = [Math.round(rough * 255), Math.round(metal * 255), KIND[kind], Math.round(glow / 4 * 255)], shine = 10 * Math.round(Math.min(1, spec) * SHINE);
    const b = g.P.length / 3, n = q.P.length / 3, at = s?.at, inAtlas = s?.again, name = q.node.getName(), plain = !kind && cls !== "clear" && cabin;
    const inside = i => (plain && (name === "near.steer" || name !== "near.wheel" && name !== "near.caliper" && cabin(q.P[i * 3], q.P[i * 3 + 1], q.P[i * 3 + 2])) ? KIND.inside : its[2]);
    // (what glows of itself is a screen or a dial, in the cabin: outside, only the lamps light)
    const lit = i => (kind || inside(i) === KIND.inside ? its[3] : 0);
    for (let i = 0; i < n; i++) {
      for (let a = 0; a < 3; a++) { g.P.push(q.P[i * 3 + a]); g.N.push(q.N[i * 3 + a]); }
      if (inAtlas) g.U.push((at[0] + ((q.U[i * 2] - s.lo[0]) / (s.hi[0] - s.lo[0])) * at[2]) / W, (at[1] + ((q.U[i * 2 + 1] - s.lo[1]) / (s.hi[1] - s.lo[1])) * at[3]) / H);
      else if (tiled) g.U.push(q.raw[i * 2], q.raw[i * 2 + 1]);
      else g.U.push(16 / W, 16 / H);
      g.C.push(...tint); g.L.push(its[0], its[1], inside(i) + shine, lit(i));
    }
    for (const i of q.I) g.I.push(i + b);
  }

  // ---- the pieces again
  const buffer = root.listBuffers()[0], counts = {}, had = nodes.map(n => n.getMesh());
  const order = ["solid", "paint", "cut", "clear"], drawn = new Set();
  for (const n of nodes) {
    // (a phone's file: a cut-out of less than a hand's breadth, a few stitches or a button's sign, isn't worth a draw call)
    const mesh = doc.createMesh(n.getName()), list = [...out.values()].filter(g => g.node === n && !(lite && g.m.getName() === "cut" && areaOf(g) < 0.04)).sort((a, b) => order.indexOf(a.m.getName()) - order.indexOf(b.m.getName()));
    for (const g of list) {
      drawn.add(g.m);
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
  const keep = drawn;
  for (const m of root.listMaterials()) if (!keep.has(m)) m.dispose();
  const used = new Set([...keep].flatMap(m => [m.getBaseColorTexture(), m.getNormalTexture(), m.getMetallicRoughnessTexture(), m.getOcclusionTexture()]));
  for (const t of root.listTextures()) if (!used.has(t)) t.dispose();
  return { counts, atlas: slots.length ? [W, H] : null, scale, tiled: [...sets.values()].filter(s => !s.again).length };
}

/** a colour's strength as the corners keep it (0 … 255: its square root, so dark ones are told apart) */
const srgb8 = x => Math.round(Math.sqrt(Math.min(1, Math.max(0, x))) * 255);

/** Fill what of a picture (four numbers a dot) isn't in any of `boxes` (x, y, w, h) with the colours nearest it: averaged down till they meet, and back up. */
function spread(d, w, h, boxes) {
  const levels = [{ w, h, c: new Float32Array(w * h * 4), n: new Float32Array(w * h) }];
  for (const [x, y, bw, bh] of boxes) for (let j = Math.max(0, y); j < Math.min(h, y + bh); j++) for (let i = Math.max(0, x); i < Math.min(w, x + bw); i++) levels[0].n[j * w + i] = 1;
  for (let i = 0; i < w * h; i++) if (levels[0].n[i]) for (let k = 0; k < 4; k++) levels[0].c[i * 4 + k] = d[i * 4 + k];
  for (let l = levels[0]; l.w > 1 || l.h > 1;) {
    const m = { w: Math.ceil(l.w / 2), h: Math.ceil(l.h / 2) };
    m.c = new Float32Array(m.w * m.h * 4); m.n = new Float32Array(m.w * m.h);
    for (let j = 0; j < l.h; j++) for (let i = 0; i < l.w; i++) { const o = j * l.w + i, p = (j >> 1) * m.w + (i >> 1); if (l.n[o]) { m.n[p]++; for (let k = 0; k < 4; k++) m.c[p * 4 + k] += l.c[o * 4 + k]; } }
    for (let p = 0; p < m.n.length; p++) if (m.n[p]) { for (let k = 0; k < 4; k++) m.c[p * 4 + k] /= m.n[p]; m.n[p] = 1; }
    levels.push(m); l = m;
  }
  for (let q = levels.length - 2; q >= 0; q--) { const l = levels[q], m = levels[q + 1]; for (let j = 0; j < l.h; j++) for (let i = 0; i < l.w; i++) { const o = j * l.w + i, p = (j >> 1) * m.w + (i >> 1); if (!l.n[o]) for (let k = 0; k < 4; k++) l.c[o * 4 + k] = m.c[p * 4 + k]; } }
  const c = levels[0].c, n = levels[0].n;
  for (let i = 0; i < w * h; i++) if (!n[i]) for (let k = 0; k < 4; k++) d[i * 4 + k] = Math.round(c[i * 4 + k]);
}

/** a primitive's faces, m² */
function areaOf({ P, I }) {
  let a = 0;
  for (let t = 0; t < I.length; t += 3) { const [i, j, k] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3], u = [0, 1, 2].map(x => P[j + x] - P[i + x]), v = [0, 1, 2].map(x => P[k + x] - P[i + x]); a += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; }
  return a;
}

/** Cut a primitive's faces along the lines its picture repeats at (every `r`), each piece moved into the first square; the set's used part grown to take them. */
function cut(q, r, s) {
  const { P, N, U, I } = q, oP = [], oN = [], oU = [], oI = [], map = new Map();
  const push = (p, n, u, v) => { oP.push(...p); oN.push(...n); oU.push(u, v); s.lo[0] = Math.min(s.lo[0], u); s.lo[1] = Math.min(s.lo[1], v); s.hi[0] = Math.max(s.hi[0], u); s.hi[1] = Math.max(s.hi[1], v); return oP.length / 3 - 1; };
  for (let t = 0; t < I.length; t += 3) {
    const id = [I[t], I[t + 1], I[t + 2]], uu = id.map(i => U[i * 2]), vv = id.map(i => U[i * 2 + 1]);
    // (a hair over a square's edge isn't across it; but one that's all within that hair of the edge is on the side its middle's on)
    const [[a0, a1], [b0, b1]] = [uu, vv].map(w => { const a = Math.min(Math.floor(Math.min(...w) / r + 2e-3), Math.floor((w[0] + w[1] + w[2]) / 3 / r)); return [a, Math.max(a + 1, Math.ceil(Math.max(...w) / r - 2e-3))]; });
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
