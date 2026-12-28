// The gaps between a near model's panels closed with lips (`<id>.glb`, `<id>.phone.glb`).
//
//   node tools/model-cars/gaps.mjs [id…]      (none: every model but the Cybertruck)
//
// Where two panels meet, a model is open: its panels are sheets, and between them one looks past
// their edges into the black inside. A real gap's 3 or 4 mm: from a few metres off that's less than a
// dot of the screen, so it came and went along its length as black dashes and specks, crawling as the
// car moved. Here each panel's edge that has another beside it has a lip, as pressed steel does:
// turned in under its neighbour, in its own paint and in shade (the corner's alpha, which paint has
// no other use for: packed.ts). Close by the gap's still a dark line; from afar it fades into the paint.

import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import { cross, io, norm } from "./lib.mjs";
import { nearest } from "./shell.mjs";
import { versionOf } from "./catalog.mjs";

/** how light a lip is (1: as its panel), how far off a neighbour may be, and how far in the lip goes, m */
const SHADE = 0.42, REACH = 0.013, DEEP = 0.005, PAST = 0.004;
/** pack.mjs's KIND */
const PAINT = 1;

const inverse = M => {
  const a = [M[0], M[1], M[2], M[4], M[5], M[6], M[8], M[9], M[10]], [a0, a1, a2, a3, a4, a5, a6, a7, a8] = a;
  const b = [a4 * a8 - a5 * a7, a2 * a7 - a1 * a8, a1 * a5 - a2 * a4, a5 * a6 - a3 * a8, a0 * a8 - a2 * a6, a2 * a3 - a0 * a5, a3 * a7 - a4 * a6, a1 * a6 - a0 * a7, a0 * a4 - a1 * a3], d = a0 * b[0] + a3 * b[1] + a6 * b[2];
  return b.map(x => x / d);
};
const into = (m, p) => [0, 1, 2].map(k => m[k] * p[0] + m[3 + k] * p[1] + m[6 + k] * p[2]);

/** Is there a face of these over a point, within `far` along a direction? (`S`: nine numbers a face; looked up by where they are, in cells of 3 cm.) */
function over(S, n) {
  const C = 0.03, cells = new Map(), at = (x, y, z) => (Math.floor(x / C) + 512) * 1048576 + (Math.floor(y / C) + 512) * 1024 + Math.floor(z / C) + 512;
  for (let t = 0; t < n; t++) {
    const lo = [0, 1, 2].map(a => Math.min(S[t * 9 + a], S[t * 9 + 3 + a], S[t * 9 + 6 + a])), hi = [0, 1, 2].map(a => Math.max(S[t * 9 + a], S[t * 9 + 3 + a], S[t * 9 + 6 + a]));
    for (let x = Math.floor(lo[0] / C); x <= Math.floor(hi[0] / C); x++) for (let y = Math.floor(lo[1] / C); y <= Math.floor(hi[1] / C); y++) for (let z = Math.floor(lo[2] / C); z <= Math.floor(hi[2] / C); z++) {
      const k = (x + 512) * 1048576 + (y + 512) * 1024 + z + 512, l = cells.get(k);
      if (l) l.push(t); else cells.set(k, [t]);
    }
  }
  return (p, d, far) => {
    for (const k of new Set([0, 0.25, 0.5, 0.75, 1].map(q => at(p[0] + d[0] * far * q, p[1] + d[1] * far * q, p[2] + d[2] * far * q)))) for (const t of cells.get(k) ?? []) {
      const o = t * 9, e = [S[o + 3] - S[o], S[o + 4] - S[o + 1], S[o + 5] - S[o + 2]], f = [S[o + 6] - S[o], S[o + 7] - S[o + 1], S[o + 8] - S[o + 2]], h = cross(d, f), det = e[0] * h[0] + e[1] * h[1] + e[2] * h[2];
      if (Math.abs(det) < 1e-12) continue;
      const q = [p[0] - S[o], p[1] - S[o + 1], p[2] - S[o + 2]], u = (q[0] * h[0] + q[1] * h[1] + q[2] * h[2]) / det;
      if (u < -0.02 || u > 1.02) continue;
      const g = cross(q, e), v = (d[0] * g[0] + d[1] * g[1] + d[2] * g[2]) / det;
      if (v < -0.02 || u + v > 1.02) continue;
      const w = (f[0] * g[0] + f[1] * g[1] + f[2] * g[2]) / det;
      if (w > 0 && w < far) return true;
    }
    return false;
  };
}

/** Give a near file its lips; returns the bytes (null: it has them), and how many triangles they are. */
export async function closeGaps(file, log = console.log) {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  io.registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });
  const doc = await io.read(file), scene = doc.getRoot().listScenes()[0], info = scene.getExtras();
  if (info.lips !== undefined) return null;
  const nodes = ["near.body", "near.door"].map(n => doc.getRoot().listNodes().find(x => x.getName() === n)).filter(Boolean), prims = [], T = [];
  for (const node of nodes) {
    const M = node.getWorldMatrix(), Mi = inverse(M);
    for (const prim of node.getMesh().listPrimitives()) {
      const pos = prim.getAttribute("POSITION"), nor = prim.getAttribute("NORMAL"), its = prim.getAttribute("_LOOK"), idx = prim.getIndices().getArray(), n = pos.getCount(), P = new Float64Array(n * 3), N = new Float64Array(n * 3), K = new Uint8Array(n), v = [0, 0, 0], l = [0, 0, 0, 0];
      const glass = prim.getMaterial().getExtras().role === "glass";
      for (let i = 0; i < n; i++) {
        pos.getElement(i, v);
        for (let k = 0; k < 3; k++) P[i * 3 + k] = M[k] * v[0] + M[4 + k] * v[1] + M[8 + k] * v[2] + M[12 + k];
        nor.getElement(i, v);
        const q = norm([0, 1, 2].map(k => M[k] * v[0] + M[4 + k] * v[1] + M[8 + k] * v[2]));
        for (let k = 0; k < 3; k++) N[i * 3 + k] = q[k];
        its.getElement(i, l); K[i] = Math.round(l[2] * 255) % 10;
      }
      const g = { node, prim, M, Mi, P, N, K, idx, glass, add: [] };
      prims.push(g);
      if (!glass) for (let t = 0; t < idx.length; t += 3) T.push([g, t, K[idx[t]] === PAINT]);
    }
  }
  const at = (g, i) => [g.P[i * 3], g.P[i * 3 + 1], g.P[i * 3 + 2]], S = new Float32Array(T.length * 9), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  T.forEach(([g, t], i) => { for (let c = 0; c < 3; c++) { const p = at(g, g.idx[t + c]); for (let a = 0; a < 3; a++) { S[i * 9 + c * 3 + a] = p[a]; lo[a] = Math.min(lo[a], p[a]); hi[a] = Math.max(hi[a], p[a]); } } });
  const find = nearest(S, T.length, lo.map(x => x - 0.1), hi.map(x => x + 0.1), 0.03);
  const covered = over(S, T.length), mid = info.size.height * 0.45;
  // the painted panels' open edges (corners that lie together counted as one, however their shading or their picture's place differ)
  const key = p => `${Math.round(p[0] * 2500)},${Math.round(p[1] * 2500)},${Math.round(p[2] * 2500)}`;
  let made = 0, looked = 0;
  for (const node of nodes) {
    const edges = new Map();
    for (const g of prims) if (g.node === node && !g.glass) for (let t = 0; t < g.idx.length; t += 3) {
      const c = [g.idx[t], g.idx[t + 1], g.idx[t + 2]], k = c.map(i => key(at(g, i)));
      for (let e = 0; e < 3; e++) { const a = k[e], b = k[(e + 1) % 3]; if (a === b) continue; const q = a < b ? `${a}|${b}` : `${b}|${a}`; edges.set(q, edges.has(q) ? null : [g, c[e], c[(e + 1) % 3], c[(e + 2) % 3]]); }
    }
    const list = [...edges.values()].filter(x => x && x[0].K[x[1]] === PAINT), way = new Map(), lips = [];
    for (const [g, ia, ib, ic] of list) {
      const a = at(g, ia), b = at(g, ib), c = at(g, ic), len = Math.hypot(...[0, 1, 2].map(k => b[k] - a[k]));
      if (len < 0.002) continue;
      let n = norm([0, 1, 2].map(k => g.N[ia * 3 + k] + g.N[ib * 3 + k]));
      // (out from the car, whichever way the model has it turned)
      const z = Math.sign(a[2]) * Math.max(0, Math.abs(a[2]) - info.size.length * 0.32);
      if (n[0] * a[0] + n[1] * (a[1] - mid) + n[2] * z < 0) n = n.map(x => -x);
      const u = norm([0, 1, 2].map(k => b[k] - a[k]));
      let s = cross(u, n);
      if (s[0] * (c[0] - a[0]) + s[1] * (c[1] - a[1]) + s[2] * (c[2] - a[2]) > 0) s = s.map(x => -x);
      looked++;
      // (how far across to the next panel, at about its own height: none beside it, no lip)
      let gap = 0;
      for (const d of [0.0012, 0.003, 0.005, 0.0075, 0.0105, REACH]) {
        const m = [0, 1, 2].map(k => (a[k] + b[k]) / 2 + s[k] * d), h = find(...m, 0.0022 + d * 0.15, (_, q) => q);
        if (h && T[h[0]][2]) { gap = d; break; }
        if (h && d > 0.0012) break;
      }
      if (!gap) continue;
      // (a gap that's seen: nothing over it. Not where a panel's edge is folded in, or a frame's under its skin)
      const m = [0, 1, 2].map(k => (a[k] + b[k]) / 2 + s[k] * gap * 0.4 - n[k] * 0.002);
      if (covered(m, n, 0.03)) continue;
      for (const p of [a, b]) { const k = key(p), w = way.get(k) ?? way.set(k, { p, s: [0, 0, 0], n: [0, 0, 0], gap: 0 }).get(k); for (let q = 0; q < 3; q++) { w.s[q] += s[q]; w.n[q] += n[q]; } w.gap = Math.max(w.gap, gap); }
      lips.push([g, ia, ib]);
    }
    for (const w of way.values()) { w.u = norm(w.s); w.o = norm(w.n); }
    // (its far edge goes in under the next panel, further where it has to; where it can't, it stops short of it: it would show on the skin)
    for (const w of way.values()) w.to = w.p.map((x, k) => x + w.u[k] * w.gap * 0.8 - w.o[k] * DEEP * 0.7);
    for (const w of way.values()) for (const [past, deep] of [[PAST, DEEP], [PAST * 2, DEEP], [PAST * 2, DEEP * 1.8], [PAST * 3, DEEP * 1.8]]) {
      const p = w.p.map((x, k) => x + w.u[k] * (w.gap + past) - w.o[k] * deep);
      if (covered(p, w.o, 0.03)) { w.to = p; break; }
    }
    for (const [g, ia, ib] of lips) {
      const corner = (i, under) => { const p = at(g, i), { o: n, to } = way.get(key(p)); return { i, p: under ? to : p.map((x, k) => x - n[k] * 0.0004), n: [g.N[i * 3], g.N[i * 3 + 1], g.N[i * 3 + 2]] }; };
      const a = corner(ia, false), b = corner(ib, false), c = corner(ib, true), d = corner(ia, true), f = cross([0, 1, 2].map(k => b.p[k] - a.p[k]), [0, 1, 2].map(k => c.p[k] - a.p[k]));
      const out = f[0] * a.n[0] + f[1] * a.n[1] + f[2] * a.n[2] > 0;
      g.add.push(...(out ? [a, b, c, a, c, d] : [a, c, b, a, d, c]));
      made += 2;
    }
  }
  // written on the end of each piece's own corners
  for (const g of prims) {
    if (!g.add.length) continue;
    const n = g.P.length / 3, same = new Map(), fresh = [], I = [];
    for (const c of g.add) { const k = `${c.i}|${key(c.p)}`; let j = same.get(k); if (j === undefined) { same.set(k, j = n + fresh.length); fresh.push(c); } I.push(j); }
    for (const name of g.prim.listSemantics()) {
      const acc = g.prim.getAttribute(name), size = acc.getElementSize(), was = acc.getArray(), out = new was.constructor((n + fresh.length) * size), e = new Array(size).fill(0);
      out.set(was);
      const next = acc.clone().setArray(out);
      fresh.forEach((c, j) => {
        acc.getElement(c.i, e);
        if (name === "POSITION") { const p = into(g.Mi, [0, 1, 2].map(k => c.p[k] - g.M[12 + k])); for (let k = 0; k < 3; k++) e[k] = p[k]; }
        if (name === "_TINT") e[3] = SHADE;
        next.setElement(n + j, e);
      });
      g.prim.setAttribute(name, next);
    }
    const all = new Uint32Array(g.idx.length + I.length);
    all.set(g.idx); all.set(I, g.idx.length);
    // (how many of its faces' corners are lips, the last ones: what's measured on a car's shape leaves them out: doorShape.ts)
    g.prim.setExtras({ ...g.prim.getExtras(), lips: I.length });
    g.prim.setIndices(g.prim.getIndices().clone().setArray(n + fresh.length > 65535 ? all : Uint16Array.from(all)));
  }
  for (const a of doc.getRoot().listAccessors()) if (!a.listParents().some(p => p.propertyType !== "Root")) a.dispose();
  scene.setExtras({ ...info, lips: made });
  log(`  ${made} triangles of lips (${looked} open edges)`);
  return { bin: await io.writeBinary(doc), made };
}

if (process.argv[1]?.endsWith("gaps.mjs")) {
  const root = new URL("../..", import.meta.url).pathname, dir = join(root, "public/assets/vehicles"), list = join(root, "src/world/traffic/catalog.json");
  const want = process.argv.slice(2);
  for (const m of JSON.parse(readFileSync(list, "utf8")).models) {
    if (m.format !== "model" || want.length && !want.includes(m.id)) continue;
    for (const [k, f] of [[0, m.file], [1, m.phone]]) {
      if (!f) continue;
      const path = join(dir, f), was = readFileSync(path).length, r = await closeGaps(path);
      if (!r) { console.log(`${f}: has them`); continue; }
      writeFileSync(`${path}.new`, r.bin); renameSync(`${path}.new`, path);
      const text = readFileSync(list, "utf8"), at = text.indexOf(`"id": "${m.id}"`), v = text.indexOf('"v": "', at) + 6, end = text.indexOf('"', v), marks = text.slice(v, end).split(" ");
      marks[k] = versionOf(path);
      writeFileSync(list, text.slice(0, v) + marks.join(" ") + text.slice(end));
      console.log(`${f}: ${(was / 1024).toFixed(0)} → ${(r.bin.length / 1024).toFixed(0)} KB`);
    }
  }
}
