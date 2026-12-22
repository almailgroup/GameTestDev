// Builds public/assets/trees/reeds.glb: a stand of common reed (Phragmites australis) some 8 m across
// and 3 m tall, the plant the Jahra Pools' beds are made of. Ours: no download, everything's drawn here.
//
//   node tools/build-reeds.mjs
//
// Its picture (one, 1024 × 512, cut out by its alpha) is drawn as vectors from a seed: on the left a
// stand of reeds from the side (tan stems, long drooping leaves, the feathery plumes), on the right the
// same from above (a mat of leaves and plumes), for the cards that lie over the stand, so that it's as
// green from the air as from the bank. The model is cards: "lod0" (near) and "lod1" (farther), as the
// other trees' files are (tools/build-trees.mjs), WebP pictures and meshopt-compressed geometry.

import { writeFileSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Document, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTTextureWebP } from "@gltf-transform/extensions";
import { meshopt } from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";

const dst = join(dirname(fileURLToPath(import.meta.url)), "../public/assets/trees/reeds.glb");
const S = 512;

let seed = 965;
const r = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const css = c => `rgb(${c.join(",")})`;
const GREEN = [96, 122, 58], PALE = [150, 164, 92], TAN = [176, 154, 104], DARK = [58, 76, 38], PLUME = [142, 118, 96], SILVER = [198, 184, 156];

/** a leaf: a long thin blade from (x, y), out along `dx`, rising then drooping */
function leaf(x, y, len, dir, droop, w, col) {
  const mx = x + dir * len * 0.5, my = y - len * 0.72, ex = x + dir * len * 0.92, ey = y - len * 0.62 + droop;
  return `<path d="M${x} ${y} Q${mx} ${my - w} ${ex} ${ey} Q${mx} ${my + w} ${x} ${y + w * 0.6}Z" fill="${css(col)}"/>`;
}
/** a plume: fine strands leaning one way */
function plume(x, y, len, lean, col) {
  let s = "";
  for (let k = 0; k < 16; k++) {
    const t = k / 16, by = y + len * t, bx = x - lean * t * 0.35, L = len * (0.22 + 0.3 * Math.sin(Math.PI * Math.min(1, t + 0.15)));
    s += `<path d="M${bx} ${by} q${(lean * 0.5 + (r() - 0.5) * 10)} ${-L * 0.5} ${lean + (r() - 0.5) * 14} ${-L * 0.35 + r() * 8}" stroke="${css(mix(col, SILVER, r() * 0.6))}" stroke-width="${1.6 + r() * 1.6}" fill="none"/>`;
  }
  return s;
}
let side = "", tops = "";
for (let k = 0; k < 96; k++) {
  // (the ones behind first: darker, then the brighter ones in front)
  const f = k / 96, x = 14 + r() * (S - 28), h = S * (0.62 + r() * 0.33), lean = (r() - 0.5) * 34, top = S - h, dead = r() < 0.18;
  const stem = mix(mix(DARK, GREEN, f), TAN, dead ? 0.75 : 0.25 + r() * 0.25);
  side += `<path d="M${x} ${S} Q${x + lean * 0.2} ${S - h * 0.5} ${x + lean} ${top}" stroke="${css(stem)}" stroke-width="${2.4 + r() * 1.6}" fill="none"/>`;
  const n = 7 + Math.floor(r() * 4);
  for (let q = 0; q < n; q++) {
    const t = 0.1 + 0.8 * (q + r() * 0.6) / n, lx = x + lean * t * t, ly = S - h * t, dir = q % 2 ? 1 : -1;
    side += leaf(lx, ly, 34 + r() * 44, dir, 8 + r() * 30, 3 + r() * 2.6, dead ? mix(TAN, PALE, r() * 0.4) : mix(mix(DARK, GREEN, 0.3 + f * 0.7), PALE, r() * 0.55 * f));
  }
  if (r() < 0.62) side += plume(x + lean, Math.max(4, top - 18), 40 + r() * 26, (r() < 0.75 ? 1 : -1) * (9 + r() * 10), PLUME);
}
// from above: leaves every way from a hundred stems, a few plumes, holes between
for (let k = 0; k < 460; k++) {
  const f = k / 460, a = r() * Math.PI * 2, d = Math.pow(r(), 0.6) * S * 0.47, x = S * 1.5 + Math.cos(a) * d, y = S * 0.5 + Math.sin(a) * d, m = 4 + Math.floor(r() * 3);
  for (let q = 0; q < m; q++) {
    const b = r() * Math.PI * 2, L = 18 + r() * 34, ex = x + Math.cos(b) * L, ey = y + Math.sin(b) * L, w = 3 + r() * 2.4, nx = -Math.sin(b) * w, ny = Math.cos(b) * w;
    tops += `<path d="M${x} ${y} Q${(x + ex) / 2 + nx} ${(y + ey) / 2 + ny} ${ex} ${ey} Q${(x + ex) / 2 - nx} ${(y + ey) / 2 - ny} ${x} ${y}Z" fill="${css(mix(mix(DARK, GREEN, 0.25 + 0.75 * f), r() < 0.2 ? TAN : PALE, r() * 0.5))}"/>`;
  }
  if (r() < 0.22) tops += `<ellipse cx="${x + 6}" cy="${y}" rx="${8 + r() * 6}" ry="${3 + r() * 2}" transform="rotate(${r() * 360} ${x} ${y})" fill="${css(mix(PLUME, SILVER, r() * 0.7))}"/>`;
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${2 * S}" height="${S}"><clipPath id="l"><rect width="${S}" height="${S}"/></clipPath><clipPath id="t"><rect x="${S}" width="${S}" height="${S}"/></clipPath><g clip-path="url(#l)">${side}</g><g clip-path="url(#t)">${tops}</g></svg>`;
// (the clear parts given a leaf's colour, so its smaller copies don't darken at the edges)
const { data, info } = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
for (let i = 0; i < data.length; i += 4) if (data[i + 3] < 8) { data[i] = 104; data[i + 1] = 120; data[i + 2] = 62; }
const picture = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).webp({ quality: 82, alphaQuality: 90, exact: true }).toBuffer();

/** the stand: `n` upright cards round about (`half`: each shows half the picture's width), `m` lying over them; each corner's normal mostly up, so the light's soft */
function stand(n, m, R, wide, rowsUp, half) {
  const P = [], N = [], U = [], I = [];
  const at = (x, y, z, u, v, ox, oz) => { P.push(x, y, z); const l = Math.hypot(ox * 0.45, 1, oz * 0.45); N.push(ox * 0.45 / l, 1 / l, oz * 0.45 / l); U.push(u, v); };
  for (let k = 0; k < n; k++) {
    const a = k * 2.39996 + r() * 0.5, d = R * Math.sqrt((k + 0.3) / n), cx = Math.cos(a) * d, cz = Math.sin(a) * d, yaw = r() * Math.PI, w = wide * (0.9 + r() * 0.2), h = 2.6 + r() * 0.75;
    const dx = Math.cos(yaw) * w / 2, dz = Math.sin(yaw) * w / 2, lx = -Math.sin(yaw) * (r() - 0.5) * 0.9, lz = Math.cos(yaw) * (r() - 0.5) * 0.9, flip = r() < 0.5, o = d > 0.01 ? [cx / R, cz / R] : [0, 0];
    const b = P.length / 3, u0 = half ? Math.floor(r() * 2) * 0.25 : 0, u1 = u0 + (half ? 0.25 : 0.5);
    for (let q = 0; q <= rowsUp; q++) {
      const t = q / rowsUp, s = t * t;
      for (const e of [-1, 1]) at(cx + dx * e + lx * s, h * t - 0.05 * (1 - t), cz + dz * e + lz * s, (e < 0) === flip ? u1 - 0.002 : u0 + 0.002, 1 - t * 0.995, o[0], o[1]);
    }
    for (let q = 0; q < rowsUp; q++) { const c = b + q * 2; I.push(c, c + 1, c + 3, c, c + 3, c + 2); }
  }
  const upright = I.length;
  for (let k = 0; k < m; k++) {
    const a = k * 2.39996 + 1, d = R * 0.8 * Math.sqrt((k + 0.2) / m), cx = Math.cos(a) * d, cz = Math.sin(a) * d, yaw = r() * Math.PI * 2, w = (m > 4 ? 2.2 : 2.9) * (0.9 + r() * 0.2), y = 2.25 + r() * 0.45, tx = (r() - 0.5) * 0.5, tz = (r() - 0.5) * 0.5, b = P.length / 3;
    for (const [e, f] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const x = (Math.cos(yaw) * e - Math.sin(yaw) * f) * w, z = (Math.sin(yaw) * e + Math.cos(yaw) * f) * w;
      at(cx + x, y + x * tx * 0.3 + z * tz * 0.3, cz + z, 0.5 + (e + 1) / 4 * 0.996 + 0.002, (f + 1) / 2, 0, 0);
    }
    I.push(b, b + 2, b + 1, b, b + 3, b + 2);
  }
  // (each card's back is a card of its own, lit from above as its front is: a leaf's back turned from the light would be black)
  // (the ones lying over the stand have none: from the ground they'd be mats in the air)
  const c = P.length / 3, F = upright;
  for (let v = 0; v < c; v++) { P.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); N.push(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]); U.push(U[v * 2], U[v * 2 + 1]); }
  for (let t = 0; t < F; t += 3) I.push(I[t] + c, I[t + 2] + c, I[t + 1] + c);
  return { P: Float32Array.from(P), N: Float32Array.from(N), U: Float32Array.from(U), I: Uint16Array.from(I) };
}

const doc = new Document();
doc.createBuffer();
doc.createExtension(EXTTextureWebP).setRequired(true);
const color = doc.createTexture("color").setImage(picture).setMimeType("image/webp");
const mat = doc.createMaterial("reeds").setBaseColorTexture(color).setAlphaMode("MASK").setAlphaCutoff(0.42).setDoubleSided(false).setExtras({ twoFaced: true }).setMetallicFactor(0).setRoughnessFactor(0.95);
const scene = doc.createScene("reeds");
for (const [name, g] of [["lod0", stand(34, 6, 3.9, 1.7, 2, true)], ["lod1", stand(13, 3, 3.7, 2.8, 1, false)]]) {
  const prim = doc.createPrimitive()
    .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(g.P))
    .setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(g.N))
    .setAttribute("TEXCOORD_0", doc.createAccessor().setType("VEC2").setArray(g.U))
    .setIndices(doc.createAccessor().setType("SCALAR").setArray(g.I))
    .setMaterial(mat);
  scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
  console.log(name, g.I.length / 3, "triangles");
}
doc.getRoot().setDefaultScene(scene);
await doc.transform(meshopt({ encoder: MeshoptEncoder, level: "medium" }));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder });
writeFileSync(dst, await io.writeBinary(doc));
console.log("reeds.glb", (statSync(dst).size / 1e3).toFixed(0), "KB");
if (process.argv[2]) await sharp(picture).flatten({ background: "#c9c2a8" }).toFile(process.argv[2]);
