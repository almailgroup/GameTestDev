// Builds the small things of Kuwait's streets that we make ourselves: public/assets/props/{bollard,
// power-box, litter-bin, planter, water-cooler, skip, tree-pit, end-board, mupi-a, mupi-b, billboard-a,
// billboard-b}.glb. Ours: no download; the adverts are for businesses that don't exist, drawn here.
//
//   node tools/build-street-props.mjs [a picture of the adverts to look at.png]
//
// Each is a "lod0" and a "lod1" as the other props' files are (flora/catalog.ts), the plain ones coloured by
// vertex (no pictures: a few KB each). Measures in metres, the front to +z, the foot at y = 0.

import { statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Document, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTTextureWebP } from "@gltf-transform/extensions";
import { meshopt } from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";

const out = join(dirname(fileURLToPath(import.meta.url)), "../public/assets/props");
const lin = h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));

/** a mesh being made: flat-shaded quads, each its colour, or its piece of a picture */
class M {
  P = []; N = []; C = []; U = []; I = [];
  quad(a, b, c, d, col, uv, n) {
    const k = this.P.length / 3, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const m = n ?? [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const c3 = lin(col ?? "#ffffff"), t = uv ?? [0, 0, 0, 0];
    [a, b, c, d].forEach((p, i) => {
      const q = Array.isArray(m[0]) ? m[i] : m, l = Math.hypot(...q) || 1;
      this.P.push(...p); this.N.push(q[0] / l, q[1] / l, q[2] / l); this.C.push(...c3); this.U.push(i === 0 || i === 3 ? t[0] : t[2], i < 2 ? t[3] : t[1]);
    });
    this.I.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  /** a box from (x0, y0, z0) to (x1, y1, z1); `skip` leaves faces out ("b" its bottom); the top `t` drawn in from the foot */
  box(x0, y0, z0, x1, y1, z1, col, { skip = "b", t = 0, side = col, uv } = {}) {
    const a = [x0, y0, z1], b = [x1, y0, z1], c = [x1, y0, z0], d = [x0, y0, z0], e = [x0 + t, y1, z1 - t], f = [x1 - t, y1, z1 - t], g = [x1 - t, y1, z0 + t], h = [x0 + t, y1, z0 + t];
    if (!skip.includes("f")) this.quad(a, b, f, e, side, uv);
    if (!skip.includes("k")) this.quad(c, d, h, g, side, uv);
    this.quad(b, c, g, f, side, uv); this.quad(d, a, e, h, side, uv);
    if (!skip.includes("t")) this.quad(e, f, g, h, col, uv);
    if (!skip.includes("b")) this.quad(d, c, b, a, col, uv);
  }
  /** a round post of `n` sides through [height, radius, colour of the piece above] rings */
  round(x, z, rings, n, cap, uv) {
    for (let r = 0; r + 1 < rings.length; r++) for (let k = 0; k < n; k++) {
      const a = k * 2 * Math.PI / n, b = (k + 1) * 2 * Math.PI / n, [y0, r0, col] = rings[r], [y1, r1] = rings[r + 1];
      const p = (t, y, q) => [x + Math.sin(t) * q, y, z + Math.cos(t) * q], up = (r0 - r1) / Math.max(1e-3, y1 - y0), n1 = [Math.sin(a), up, Math.cos(a)], n2 = [Math.sin(b), up, Math.cos(b)];
      this.quad(p(a, y0, r0), p(b, y0, r0), p(b, y1, r1), p(a, y1, r1), col, uv, [n1, n2, n2, n1]);
    }
    if (cap) { const [y, r] = rings[rings.length - 1]; for (let k = 0; k < n; k += 2) { const p = t => [x + Math.sin(t) * r, y, z + Math.cos(t) * r], w = 2 * Math.PI / n; this.quad([x, y, z], p(k * w), p((k + 1) * w), p((k + 2) * w), cap, uv, [0, 1, 0]); } }
  }
}
const both = f => [f(new M(), true), f(new M(), false)].map((m, k, a) => m ?? a[0]);

const CONCRETE = "#b3aa9b", CONC2 = "#9f9688", STEEL = "#8d9296", DARK = "#3b3e41";
const models = {
  /** a concrete bollard with a reflecting band */
  bollard: both((m, hi) => { m.round(0, 0, [[0, 0.13, CONCRETE], [0.56, 0.12, "#e8e2d2"], [0.66, 0.118, CONCRETE], [0.74, 0.115, CONCRETE], [0.8, 0.07, CONCRETE]], hi ? 12 : 6, CONCRETE); return m; }),
  /** the electricity's street cabinet: grey-beige steel, two doors, louvres, its warning, on a concrete foot */
  "power-box": both((m, hi) => {
    m.box(-0.66, 0, -0.27, 0.66, 0.16, 0.27, CONC2);
    m.box(-0.6, 0.16, -0.21, 0.6, 1.36, 0.21, "#a9a694");
    m.box(-0.64, 1.36, -0.25, 0.64, 1.42, 0.25, "#97947f", { skip: "" });
    if (hi) {
      m.quad([-0.004, 0.2, 0.214], [0.004, 0.2, 0.214], [0.004, 1.33, 0.214], [-0.004, 1.33, 0.214], "#4d4b42");
      for (const x of [-0.3, 0.3]) for (let k = 0; k < 5; k++) m.quad([x - 0.17, 0.3 + k * 0.045, 0.214], [x + 0.17, 0.3 + k * 0.045, 0.214], [x + 0.17, 0.318 + k * 0.045, 0.214], [x - 0.17, 0.318 + k * 0.045, 0.214], "#5b594e");
      m.box(0.03, 0.72, 0.21, 0.055, 0.86, 0.235, DARK, { skip: "" });
    }
    // (the triangle: yellow in black)
    m.quad([-0.42, 0.93, 0.2145], [-0.18, 0.93, 0.2145], [-0.295, 1.14, 0.2145], [-0.305, 1.14, 0.2145], "#1c1c1a");
    m.quad([-0.385, 0.95, 0.216], [-0.215, 0.95, 0.216], [-0.297, 1.1, 0.216], [-0.303, 1.1, 0.216], "#e0b021");
    return m;
  }),
  /** a litter bin on a post */
  "litter-bin": both((m, hi) => {
    const n = hi ? 12 : 6;
    m.round(0, -0.16, [[0, 0.035, STEEL], [1.1, 0.035, STEEL]], hi ? 8 : 4, STEEL);
    m.round(0, 0.04, [[0.36, 0.15, "#3f6a4a"], [0.86, 0.19, "#355a40"], [0.9, 0.2, "#355a40"], [0.905, 0.17, "#1b211d"], [0.82, 0.16, "#1b211d"]], n, "#1b211d");
    return m;
  }),
  /** a concrete planter, earth in it (what grows in it is planted there) */
  planter: both(m => {
    m.box(-0.65, 0, -0.28, 0.65, 0.5, 0.28, CONCRETE, { skip: "bt", t: -0.03 });
    const o = [0.68, 0.31], i = [0.58, 0.21];
    for (const [a, b, c, d] of [[-o[0], i[1], o[0], o[1]], [-o[0], -o[1], o[0], -i[1]], [-o[0], -i[1], -i[0], i[1]], [i[0], -i[1], o[0], i[1]]]) m.quad([a, 0.5, d], [c, 0.5, d], [c, 0.5, b], [a, 0.5, b], "#c0b7a7");
    m.quad([-i[0], 0.45, i[1]], [i[0], 0.45, i[1]], [i[0], 0.45, -i[1]], [-i[0], 0.45, -i[1]], "#5a4634");
    return m;
  }),
  /** the charity water cooler by a villa's wall or a mosque's: a steel cooler on a tiled step, a roof of its own */
  "water-cooler": both((m, hi) => {
    m.box(-0.75, 0, -0.4, 0.75, 0.14, 0.62, "#c9bba0", { side: "#b4a487" });
    m.box(-0.5, 0.14, -0.32, 0.5, 1.42, 0.22, "#b9bfc3", { side: "#a9b0b5" });
    m.box(-0.44, 0.74, 0.22, 0.44, 0.8, 0.5, "#8f979c", { skip: "" });
    m.quad([-0.44, 0.86, 0.2235], [0.44, 0.86, 0.2235], [0.44, 1.34, 0.2235], [-0.44, 1.34, 0.2235], "#d6dde1");
    m.quad([-0.36, 1.16, 0.226], [0.36, 1.16, 0.226], [0.36, 1.3, 0.226], [-0.36, 1.3, 0.226], "#2f6f9c");
    if (hi) for (const x of [-0.28, 0, 0.28]) { m.box(x - 0.018, 0.97, 0.22, x + 0.018, 1.0, 0.33, "#d9dee0", { skip: "" }); m.box(x - 0.016, 0.92, 0.3, x + 0.016, 0.97, 0.33, "#d9dee0", { skip: "" }); m.round(x + 0.09, 0.42, [[0.8, 0.03, "#5e8fb0"], [0.89, 0.035, "#5e8fb0"]], 6, "#27414f"); }
    for (const x of [-0.7, 0.66]) m.box(x, 0.14, 0.5, x + 0.04, 2.12, 0.54, "#6d6a60");
    m.box(-0.85, 2.1, -0.42, 0.85, 2.17, 0.78, "#8a5a3a", { skip: "" });
    for (const x of [-0.7, 0.66]) m.box(x, 0.14, -0.38, x + 0.04, 2.12, -0.34, "#6d6a60");
    return m;
  }),
  /** a builder's skip: steel, worn, half full of rubble */
  skip: both((m, hi) => {
    const c = "#a77c22", d = "#7d5c1b", a = [1.35, 0.8], b = [1.9, 0.92], h = 1.25;
    const p = (s, y, sx, sz) => [sx * s[0], y, sz * s[1]];
    const wall = (sx0, sz0, sx1, sz1, col) => { m.quad(p(a, 0.12, sx0, sz0), p(a, 0.12, sx1, sz1), p(b, h, sx1, sz1), p(b, h, sx0, sz0), col); m.quad(p(a, 0.12, sx1, sz1), p(a, 0.12, sx0, sz0), p(b, h, sx0, sz0), p(b, h, sx1, sz1), "#4e3c17"); };
    wall(-1, 1, 1, 1, c); wall(1, 1, 1, -1, d); wall(1, -1, -1, -1, c); wall(-1, -1, -1, 1, d);
    for (const x of hi ? [-1, -0.5, 0, 0.5, 1] : [0]) for (const s of [1, -1]) m.box(x * 1.35 - 0.04, 0.12, s > 0 ? 0.8 : -0.95, x * 1.35 + 0.04, 1.2, s > 0 ? 0.95 : -0.8, d);
    m.box(-1.2, 0, -0.7, 1.2, 0.12, 0.7, DARK);
    // (the rubble: a low heap, block by block)
    let q = 7; const r = () => (q = (q * 16807) % 2147483647) / 2147483647;
    m.quad([-1.65, 0.8, 0.83], [1.65, 0.8, 0.83], [1.65, 0.8, -0.83], [-1.65, 0.8, -0.83], "#948873");
    for (let k = 0; k < (hi ? 34 : 9); k++) { const x = (r() * 2 - 1) * 1.35, z = (r() * 2 - 1) * 0.55, s = 0.09 + r() * (hi ? 0.18 : 0.3), y = 0.78 + r() * 0.12 + 0.3 * (1 - Math.abs(x) / 1.6); m.box(x - s, y - 0.2, z - s * 0.7, x + s, y + s * 0.7, z + s * 0.7, ["#a79a84", "#8f8576", "#9b6f55", "#bdb3a1"][k % 4], { t: s * 0.25 }); }
    return m;
  }),
  /** the kerb round a street tree's foot, and its watered earth */
  "tree-pit": both(m => {
    const o = 0.72, i = 0.58, h = 0.07;
    for (const [a, b, c, d] of [[-o, i, o, o], [-o, -o, o, -i], [-o, -i, -i, i], [i, -i, o, i]]) m.box(a, -0.06, b, c, h, d, "#b9b0a0");
    m.quad([-i, 0.02, i], [i, 0.02, i], [i, 0.02, -i], [-i, 0.02, -i], "#4f3f2f");
    return m;
  }),
  /** the board across a street that goes no further: red and white, on two legs */
  "end-board": both(m => {
    for (const x of [-1.15, 1.07]) m.box(x, 0, -0.04, x + 0.08, 1.2, 0.04, STEEL);
    const n = 10, w = 3 / n;
    for (const [y, f] of [[0.42, 0.05], [0.84, 0.05]]) for (let k = 0; k < n; k++) {
      const x0 = -1.5 + k * w, s = 0.09, a = (x, t) => Math.max(-1.5, Math.min(1.5, x + t)), c = k % 2 ? "#ded8c9" : "#a8322a";
      m.quad([a(x0, -s), y, f], [a(x0 + w, -s), y, f], [a(x0 + w, s), y + 0.27, f], [a(x0, s), y + 0.27, f], c);
      m.quad([a(x0 + w, -s), y, 0.042], [a(x0, -s), y, 0.042], [a(x0, s), y + 0.27, 0.042], [a(x0 + w, s), y + 0.27, 0.042], "#9a978f");
    }
    return m;
  }),
};

// ---- the adverts: businesses that aren't ----------------------------------------------------------

const F = "font-family='DejaVu Sans'", T = (x, y, s, t, fill, o = "") => `<text x="${x}" y="${y}" font-size="${s}" fill="${fill}" ${F} ${o}>${t}</text>`, MID = "text-anchor='middle'", BOLD = "font-weight='bold'";
/** wide ones, 640 × 320 */
const wide = [
  `<defs><linearGradient id="a" x2="1" y2="1"><stop stop-color="#0d3b4f"/><stop offset="1" stop-color="#1b7f86"/></linearGradient></defs><rect width="640" height="320" fill="url(#a)"/><path d="M0 250 Q160 200 320 245 T640 235 V320 H0Z" fill="#e9d3a2"/><circle cx="520" cy="92" r="46" fill="#f4c65a"/>${T(600, 200, 62, "شاليهات النوخذة", "#fff", `${BOLD} direction='rtl'`)}${T(36, 84, 34, "Nokhatha Chalets", "#fff", BOLD)}${T(36, 116, 19, "By the sea, all year", "#cfeef0")}${T(36, 296, 20, "Opening this spring", "#3d3014", BOLD)}`,
  `<rect width="640" height="320" fill="#f1e8d8"/><rect x="0" width="236" height="320" fill="#7b2230"/><g transform="translate(118 168)"><path d="M-46 -20 Q-46 52 0 52 T46 -20Z" fill="#f1e8d8"/><path d="M44 -8 q34 0 30 26 q-4 22 -40 20" stroke="#f1e8d8" stroke-width="9" fill="none"/><ellipse cy="-20" rx="46" ry="12" fill="#5a3219"/><path d="M-18 -46 q-10 -16 0 -30 q10 -14 0 -30 M12 -46 q-10 -16 0 -30 q10 -14 0 -30" stroke="#f1e8d8" stroke-width="6" fill="none"/></g>${T(610, 130, 58, "قهوة الضحى", "#7b2230", `${BOLD} direction='rtl'`)}${T(264, 196, 40, "Dhuha Coffee", "#3a2a20", BOLD)}${T(264, 236, 22, "Roasted here every day", "#7a6856")}`,
  `<rect width="640" height="320" fill="#16325c"/><path d="M640 0 L640 320 L330 320 L470 0Z" fill="#e5662b"/><g transform="translate(500 176)" fill="#fff"><rect x="-86" y="-22" width="172" height="44" rx="10"/><path d="M-58 -22 l22 -34 h66 l30 34Z"/><circle cx="-48" cy="24" r="19" fill="#16325c" stroke="#fff" stroke-width="6"/><circle cx="50" cy="24" r="19" fill="#16325c" stroke="#fff" stroke-width="6"/></g>${T(390, 120, 58, "تأمين الدرب", "#fff", `${BOLD} direction='rtl'`)}${T(34, 184, 36, "Darb Insurance", "#fff", BOLD)}${T(34, 222, 21, "Your car, sorted in minutes", "#b9c9e4")}${T(34, 284, 24, "darb965.example", "#f3a27c", BOLD)}`,
  `<rect width="640" height="320" fill="#dfe9dd"/><path d="M0 210 h640 v110 h-640Z" fill="#2f6b45"/><g fill="#8d6a4a"><rect x="60" y="96" width="90" height="140"/><rect x="164" y="60" width="74" height="176"/><rect x="250" y="120" width="104" height="116"/></g><g fill="#dfe9dd">${Array.from({ length: 24 }, (_, k) => `<rect x="${70 + (k % 8) * 35}" y="${132 + Math.floor(k / 8) * 28}" width="14" height="16"/>`).join("")}</g>${T(606, 92, 36, "مفروشات البيت", "#24432f", `${BOLD} direction='rtl'`)}${T(376, 160, 28, "Al Bait Homes", "#24432f", BOLD)}${T(34, 284, 34, "Up to 40% off, this week only", "#f3efdf", BOLD)}`,
];
/** tall ones, 256 × 384 */
const tall = [
  `<rect width="256" height="384" fill="#e98a2c"/><circle cx="128" cy="222" r="78" fill="#f7c948"/><path d="M128 150 q-20 -30 6 -46 q8 28 -6 46" fill="#3c7a3a"/>${T(128, 72, 38, "عصير ساري", "#fff", `${BOLD} ${MID}`)}${T(128, 336, 26, "Sari Juice", "#fff", `${BOLD} ${MID}`)}${T(128, 362, 14, "cold, fresh, near you", "#fff3dc", MID)}`,
  `<rect width="256" height="384" fill="#202b3a"/><rect x="74" y="98" width="108" height="196" rx="14" fill="#0d131b" stroke="#8fd3e8" stroke-width="4"/><path d="M96 240 l24 -46 l20 26 l24 -58" stroke="#8fd3e8" stroke-width="7" fill="none"/>${T(128, 66, 38, "شبكة موج", "#fff", `${BOLD} ${MID}`)}${T(128, 336, 24, "Mowj Mobile", "#8fd3e8", `${BOLD} ${MID}`)}${T(128, 361, 14, "one wave for all of us", "#b6c3cf", MID)}`,
  `<rect width="256" height="384" fill="#efe7f0"/><path d="M128 122 c-60 40 -60 130 0 160 c60 -30 60 -120 0 -160" fill="#7c4a86"/><rect x="112" y="98" width="32" height="26" fill="#c7a04a"/>${T(128, 66, 31, "عطور الياسمين", "#5a3162", `${BOLD} ${MID}`)}${T(128, 336, 24, "Yasmin Perfumes", "#5a3162", `${BOLD} ${MID}`)}${T(128, 361, 14, "since our grandmother", "#8a6b90", MID)}`,
  `<rect width="256" height="384" fill="#0f5b4a"/><path d="M40 270 h176 l-22 34 h-132Z" fill="#d9b36a"/><path d="M128 110 v160 M128 118 q74 60 70 140 h-70" stroke="#f2ead6" stroke-width="5" fill="#f2ead6"/>${T(128, 68, 32, "مهرجان البحر", "#fff", `${BOLD} ${MID}`)}${T(128, 338, 24, "Sea Festival", "#f0d59a", `${BOLD} ${MID}`)}${T(128, 362, 14, "every Friday, on the shore", "#cfe5dc", MID)}`,
];
const picture = async (items, w, h) => sharp(await sharp({ create: { width: w * items.length, height: h + 16, channels: 3, background: "#6d7176" } })
  .composite(await Promise.all(items.map(async (s, k) => ({ input: await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${s}</svg>`)).png().toBuffer(), left: k * w, top: 0 })))).png().toBuffer()).webp({ quality: 80 }).toBuffer();

/** a street-side panel of two adverts; an advert board on its post, both ways */
const mupi = both((m, hi) => {
  const H = 384 / 400, g = [0.5, 0.985, 0.5, 0.985], uv = { uv: g };
  m.box(-0.12, 0, -0.07, 0.12, 0.62, 0.07, "#8f9498", uv);
  m.box(-0.66, 0.6, -0.1, 0.66, 2.5, 0.1, "#8f9498", { ...uv, skip: hi ? "" : "b" });
  m.quad([-0.59, 0.67, 0.104], [0.59, 0.67, 0.104], [0.59, 2.43, 0.104], [-0.59, 2.43, 0.104], null, [0, 0, 0.5, H]);
  m.quad([0.59, 0.67, -0.104], [-0.59, 0.67, -0.104], [-0.59, 2.43, -0.104], [0.59, 2.43, -0.104], null, [0.5, 0, 1, H]);
  return m;
});
const billboard = both((m, hi) => {
  const H = 320 / 336, uv = { uv: [0.5, 0.98, 0.5, 0.98] };
  m.round(0, 0, [[0, 0.3, "#9a9fa3"], [6.2, 0.24, "#9a9fa3"]], hi ? 14 : 7, null, uv.uv);
  m.box(-0.5, 0, -0.5, 0.5, 0.35, 0.5, "#c9c3b6", uv);
  m.box(-4.1, 6, -0.32, 4.1, 10.2, 0.32, "#8b9095", { ...uv, skip: "" });
  m.quad([-4, 6.1, 0.33], [4, 6.1, 0.33], [4, 10.1, 0.33], [-4, 10.1, 0.33], null, [0, 0, 0.5, H]);
  m.quad([4, 6.1, -0.33], [-4, 6.1, -0.33], [-4, 10.1, -0.33], [4, 10.1, -0.33], null, [0.5, 0, 1, H]);
  if (hi) for (const s of [1, -1]) { m.box(-4, 5.86, s > 0 ? 0.3 : -1.1, 4, 5.92, s > 0 ? 1.1 : -0.3, "#6d7276", { ...uv, skip: "" }); for (const x of [-2.6, 0, 2.6]) m.box(x - 0.18, 5.92, s * 1.0 - 0.1, x + 0.18, 6.05, s * 1.0 + 0.1, "#44484c", uv); }
  return m;
});

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder });
async function write(name, levels, pic) {
  const doc = new Document(); doc.createBuffer();
  const mat = doc.createMaterial(name).setMetallicFactor(0).setRoughnessFactor(pic ? 0.6 : 0.85);
  if (pic) { doc.createExtension(EXTTextureWebP).setRequired(true); mat.setBaseColorTexture(doc.createTexture("adverts").setImage(pic).setMimeType("image/webp")); }
  const scene = doc.createScene(name);
  ["lod0", "lod1"].forEach((l, k) => {
    const g = levels[k], prim = doc.createPrimitive().setMaterial(mat).setIndices(doc.createAccessor().setType("SCALAR").setArray(Uint16Array.from(g.I)))
      .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(Float32Array.from(g.P))).setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(Float32Array.from(g.N)))
      .setAttribute("COLOR_0", doc.createAccessor().setType("VEC3").setNormalized(true).setArray(Uint8Array.from(g.C, v => Math.round(v * 255))));
    if (pic) prim.setAttribute("TEXCOORD_0", doc.createAccessor().setType("VEC2").setArray(Float32Array.from(g.U)));
    scene.addChild(doc.createNode(l).setMesh(doc.createMesh(l).addPrimitive(prim)));
  });
  doc.getRoot().setDefaultScene(scene);
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  const f = join(out, `${name}.glb`);
  writeFileSync(f, await io.writeBinary(doc));
  console.log(name, levels.map(g => g.I.length / 3).join(" / "), "triangles", (statSync(f).size / 1e3).toFixed(1), "KB");
}
for (const [name, levels] of Object.entries(models)) await write(name, levels);
const pics = [await picture(tall.slice(0, 2), 256, 384), await picture(tall.slice(2), 256, 384), await picture(wide.slice(0, 2), 640, 320), await picture(wide.slice(2), 640, 320)];
await write("mupi-a", mupi, pics[0]); await write("mupi-b", mupi, pics[1]);
await write("billboard-a", billboard, pics[2]); await write("billboard-b", billboard, pics[3]);
if (process.argv[2]) await sharp({ create: { width: 1280, height: 1100, channels: 3, background: "#888" } }).composite([{ input: pics[2], left: 0, top: 0 }, { input: pics[3], left: 0, top: 340 }, { input: pics[0], left: 0, top: 690 }, { input: pics[1], left: 540, top: 690 }]).png().toFile(process.argv[2]);
