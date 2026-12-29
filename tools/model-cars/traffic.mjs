// The traffic's shapes of a car (`<id>.lods.glb`), made from its own near file: so its colours, its
// shine, its lamps and its rims from afar are the ones it has close by, corner for corner.
//
//   node tools/model-cars/traffic.mjs [id…]      (none: every model but the Cybertruck)
//
// Three bodies of its outside, its windows closed (the cabin behind them is drawn by the glass's own
// shader: src/world/traffic/cabins.ts, in the colours measured here), and its wheel at three levels.
// Each corner has its colour (COLOR_0, as its square root) and in _FX how much it glows at night (on
// paint: how deep in a gap it lies), how rough it is, what it is (carMesh.ts's PART), how much of a metal.
//
// Where two panels meet, a real car has a gap a few millimetres wide: from across the street that's
// far less than a dot of the screen, and what showed through it came and went as specks and dashes.
// Here each panel's edge has a lip turned in under its neighbour, in its own paint, a little shaded:
// the gap's a fine line close by and fades away with distance.

import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Document } from "@gltf-transform/core";
import { meshopt } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";
import { cross, io, lin, norm, visible } from "./lib.mjs";
import { compareBodies, holesText, plugs } from "./compare.mjs";
import { nearest, skin } from "./shell.mjs";
import { drawnWheel } from "./wheel.mjs";
import { versionOf } from "./catalog.mjs";

const PART = { BAKED: 0, PAINT: 1, GLASS: 2, CHROME: 10, INTERIOR: 11 };
/** a near corner's kind (pack.mjs's KIND) → what a traffic face is */
const KINDS = [0, 1, 3, 4, 5, 6, 7, 8, 9, 11];
const LAMP = p => p >= 3 && p <= 9;

/** the triangles of each level: a body's, and a wheel's (wheelShapes.ts's WHEEL_TRIANGLES has room for them) */
export const SIZES = { lod: 26000, mid: 11000, far: 3300, wheel: { lod: 2300, mid: 600, far: 130 } };

async function pixels(tex) {
  if (!tex) return null;
  const { data, info } = await sharp(Buffer.from(tex.getImage())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { d: data, w: info.width, h: info.height };
}
const wrap = (x, n) => ((x % n) + n) % n;
function look(p, u, v) {
  const o = (wrap(Math.floor(v * p.h), p.h) * p.w + wrap(Math.floor(u * p.w), p.w)) * 4;
  return [p.d[o] / 255, p.d[o + 1] / 255, p.d[o + 2] / 255, p.d[o + 3] / 255];
}

/** A near file's piece as triangles as they're drawn there (packed.ts), in the vehicle's frame: { v: [{ p, n, col: [r, g, b, rough, metal] }], part, glow, clear }. */
export async function piece(doc, name, pics) {
  const node = doc.getRoot().listNodes().find(n => n.getName() === name), out = [];
  if (!node) return out;
  const M = node.getWorldMatrix(), P = [0, 0, 0], N = [0, 0, 0], T = [0, 0, 0, 0], L = [0, 0, 0, 0], U = [0, 0];
  for (const prim of node.getMesh().listPrimitives()) {
    const mat = prim.getMaterial(), glass = mat.getExtras().role === "glass", cut = mat.getAlphaMode() === "MASK";
    const get = async t => { if (!t) return null; if (!pics.has(t)) pics.set(t, await pixels(t)); return pics.get(t); };
    const base = await get(mat.getBaseColorTexture()), mr = await get(mat.getMetallicRoughnessTexture()), f = mat.getBaseColorFactor(), rf = mat.getRoughnessFactor(), mf = mat.getMetallicFactor();
    const pos = prim.getAttribute("POSITION"), nor = prim.getAttribute("NORMAL"), tint = prim.getAttribute("_TINT"), its = prim.getAttribute("_LOOK"), uv = prim.getAttribute("TEXCOORD_0"), idx = prim.getIndices().getArray();
    const n = pos.getCount(), corner = new Array(n);
    for (let i = 0; i < n; i++) {
      pos.getElement(i, P); nor.getElement(i, N); tint.getElement(i, T); its.getElement(i, L); if (uv) uv.getElement(i, U); else U.fill(0);
      corner[i] = { p: [0, 1, 2].map(k => M[k] * P[0] + M[4 + k] * P[1] + M[8 + k] * P[2] + M[12 + k]), n: norm([0, 1, 2].map(k => M[k] * N[0] + M[4 + k] * N[1] + M[8 + k] * N[2])),
        t: [T[0] * T[0], T[1] * T[1], T[2] * T[2], T[3]], l: [...L], u: [...U] };
    }
    for (let t = 0; t < idx.length; t += 3) {
      const c = [corner[idx[t]], corner[idx[t + 1]], corner[idx[t + 2]]], kind = Math.round(c[0].l[2] * 255) % 10;
      // (the near one's lips (gaps.mjs): it has its own)
      if (kind === 1 && Math.max(...c.map(q => q.t[3])) < 0.9) continue;
      const mid = [0, 1].map(k => (c[0].u[k] + c[1].u[k] + c[2].u[k]) / 3);
      let shows = 0;
      const v = c.map(q => {
        // (its picture there and a little in from there: a face's own part of it, not the line where another's starts)
        const s = [0, 0, 0, 0], r = [0, 0];
        let r0 = 0;
        for (const k of [0.12, 0.45, 0.8]) {
          const x = q.u[0] + (mid[0] - q.u[0]) * k, y = q.u[1] + (mid[1] - q.u[1]) * k, a = base ? look(base, x, y) : [1, 1, 1, 1], b = mr ? look(mr, x, y) : [1, 1, 1];
          for (let e = 0; e < 3; e++) s[e] += lin(a[e]) / 3;
          s[3] += a[3] / 3; r[0] += b[1] / 3; r[1] += b[2] / 3; r0 += b[0] / 3;
        }
        const alpha = s[3] * f[3] * q.t[3], cover = cut ? Math.min(1, s[3] * 1.1) : 1;
        shows += alpha / 3;
        // (what's cut out shows the dark behind it)
        return { p: q.p, n: q.n, col: [...[0, 1, 2].map(e => Math.min(1, s[e] * f[e] * q.t[e] * cover)), Math.min(1, Math.max(0.05, r[0] * rf * q.l[0])), Math.min(1, r[1] * mf * q.l[1] * cover), 0], at: q, gr: r0 };
      });
      if (cut && shows < 0.2) continue;
      let part = KINDS[kind];
      if (glass && !LAMP(part)) part = PART.GLASS;
      const glow = Math.max(...c.map(q => q.l[3])) * 4;
      // (a lamp lit: how much of its light each corner gives, as the near one's shader has it (packed.ts); through its own clear cover, as much as that's there)
      if (LAMP(part)) for (const q of v) {
        const b = Math.max(q.col[0], q.col[1], q.col[2]), own = q.at.l[3] * 4 * q.gr, a = glass ? 0.35 + 0.65 * Math.min(1, q.at.t[3] * f[3]) : 1;
        q.col[5] = a * Math.min(1, q.at.l[3] > 0 ? b * own : kind === 2 || kind === 6 ? 0.05 + 0.95 * Math.min(1, 1.3 * b * b) : 0.12 + 0.88 * Math.min(1, 1.8 * b));
      }
      if (!part && v[0].col[4] > 0.5 && v[0].col[3] < 0.45) part = PART.CHROME;
      out.push({ v, part, glow: LAMP(part) ? 0 : glow, clear: glass && !LAMP(part), lens: glass && LAMP(part) });
    }
  }
  return out;
}

const area = v => Math.hypot(...cross([0, 1, 2].map(a => v[1].p[a] - v[0].p[a]), [0, 1, 2].map(a => v[2].p[a] - v[0].p[a]))) / 2;
const middle = v => [0, 1, 2].map(a => (v[0].p[a] + v[1].p[a] + v[2].p[a]) / 3);

/** The outside as it's seen with its windows closed: which triangles, the lamps' clear covers left out. */
function outside(tris, info) {
  const H = info.size.height, L = info.size.length;
  // (a clear cover, not a window: low, at an end of the car; a headlamp's own clear glass: what's lit is behind it)
  const cover = t => { const m = middle(t.v); return t.clear && m[1] < H * 0.66 && Math.abs(m[2]) > L * 0.32; }, WHITE = p => p === 3 || p === 4 || p === 7;
  const lens = tris.filter(t => t.lens && WHITE(t.part)), kept = tris.filter(t => !cover(t) && !(t.lens && WHITE(t.part)));
  const S = new Float32Array(kept.length * 9), see = new Uint8Array(kept.length);
  kept.forEach((t, i) => { for (let k = 0; k < 3; k++) S.set(t.v[k].p, i * 9 + k * 3); see[i] = 1; });
  // (a tail lamp's red cover hides what's behind it: drawn solid)
  const { seen, area: shown } = visible(S, kept.length, { res: 0.007, see });
  // (whole panels: a face among those that are seen, its corners all on theirs, is one of them)
  const key = p => `${Math.round(p[0] * 2500)},${Math.round(p[1] * 2500)},${Math.round(p[2] * 2500)}`, on = new Set();
  const good = kept.map((t, i) => !!seen[i] && (t.lens || shown[i] > 2.5e-5 || shown[i] > area(t.v) * 0.08));
  kept.forEach((t, i) => { if (good[i]) for (const v of t.v) on.add(key(v.p)); });
  // (what shows of the cabin past the windows' edges: part of the body)
  const out = kept.filter((t, i) => good[i] || area(t.v) < 4e-4 && t.v.every(v => on.has(key(v.p)))).map(t => (t.part === PART.INTERIOR ? { ...t, part: PART.BAKED } : t));
  // (what's behind a lamp's clear cover: as much darker as the cover's tint makes it close by)
  const covers = tris.filter(t => cover(t) || t.lens && WHITE(t.part)).map(t => { const [A, B, C] = t.v.map(v => v.p); return { A, e: [0, 1, 2].map(k => B[k] - A[k]), f: [0, 1, 2].map(k => C[k] - A[k]), lo: [0, 1, 2].map(k => Math.min(A[k], B[k], C[k]) - 0.3), hi: [0, 1, 2].map(k => Math.max(A[k], B[k], C[k]) + 0.3) }; });
  const under = (p, d) => covers.some(({ A, e, f, lo, hi }) => {
    if (p[0] < lo[0] || p[1] < lo[1] || p[2] < lo[2] || p[0] > hi[0] || p[1] > hi[1] || p[2] > hi[2]) return false;
    const h = cross(d, f), det = e[0] * h[0] + e[1] * h[1] + e[2] * h[2];
    if (Math.abs(det) < 1e-12) return false;
    const q = [p[0] - A[0], p[1] - A[1], p[2] - A[2]], u = (q[0] * h[0] + q[1] * h[1] + q[2] * h[2]) / det, g = cross(q, e), v = (d[0] * g[0] + d[1] * g[1] + d[2] * g[2]) / det, w = (f[0] * g[0] + f[1] * g[1] + f[2] * g[2]) / det;
    return u >= 0 && v >= 0 && u + v <= 1 && w > 0 && w < 0.3;
  });
  if (covers.length) for (const t of out) {
    const m = middle(t.v);
    if (t.part === PART.PAINT || t.part === PART.GLASS || t.lens || Math.abs(m[2]) < L * 0.3) continue;
    if (!under(m, norm([Math.sign(m[0]) * 0.25, 0.1, Math.sign(m[2])]))) continue;
    t.v = t.v.map(v => ({ ...v, col: v.col.map((x, k) => (k < 3 ? x * 0.58 : x)) }));
  }
  // a lamp whose glass was all there was to light: what's bright behind it is its light
  for (const p of [3, 4, 7]) for (const side of [1, -1]) {
    const its = lens.filter(t => t.part === p && middle(t.v)[0] * side > 0);
    if (!its.length) continue;
    const box = [0, 1, 2].map(a => { let lo = Infinity, hi = -Infinity; for (const t of its) for (const v of t.v) { lo = Math.min(lo, v.p[a]); hi = Math.max(hi, v.p[a]); } return [lo - 0.03, hi + 0.03]; });
    const behind = out.filter(t => { const m = middle(t.v); return m[0] * side > 0 && t.part !== PART.PAINT && t.part !== PART.GLASS && m.every((x, a) => x > box[a][0] - (a === 2 ? 0.12 : 0) && x < box[a][1] + (a === 2 ? 0.12 : 0)); });
    const lit = behind.filter(t => t.part === p).reduce((a, t) => a + area(t.v), 0);
    if (lit > 0.002) continue;
    const plain = behind.filter(t => !LAMP(t.part)).map(t => ({ t, a: area(t.v), b: t.v.reduce((q, v) => q + v.col[1] / 3, 0) + t.v[0].col[4] * 0.3 }))
      // (not the end of a panel that runs on far past it)
      .filter(x => x.a < Math.max(0.004, its.reduce((a, t) => a + area(t.v), 0) * 0.3)).sort((x, y) => y.b - x.b);
    const all = plain.reduce((a, x) => a + x.a, 0);
    const whole = its.reduce((a, t) => a + area(t.v), 0) * 1.2;
    let sum = 0;
    if (all < 0.003) { out.push(...its); continue; }
    for (const x of plain) { if (sum > Math.max(0.006, Math.min(all * 0.3, whole))) break; sum += x.a; x.t.part = p; }
  }
  return out;
}

/** triangles as one mesh, the corners that are the same made one: places, and beside each its shading, colour, surface and part as the simplifier weighs them */
function indexed(tris) {
  const at = new Map(), P = [], A = [], F = [], I = [];
  for (const t of tris) for (const v of t.v) {
    const k = `${Math.round(v.p[0] * 4000)},${Math.round(v.p[1] * 4000)},${Math.round(v.p[2] * 4000)}|${v.n.map(x => Math.round(x * 14)).join()}|${v.col.map(x => Math.round(Math.sqrt(x) * 24)).join()}|${t.part}|${Math.round(t.glow * 8)}|${Math.round(v.col[5] * 8)}`;
    let i = at.get(k);
    if (i === undefined) {
      at.set(k, i = F.length / 3);
      P.push(...v.p.map(x => Math.round(x * 4000) / 4000));
      A.push(v.n[0], v.n[1], v.n[2], ...v.col.slice(0, 3).map(Math.sqrt), v.col[3], v.col[4], t.part === PART.GLASS ? 3 : t.part * 0.25);
      F.push(t.part, t.glow, v.col[5] ?? 0);
    }
    I.push(i);
  }
  return { P: Float32Array.from(P), A: Float32Array.from(A), F, I: Uint32Array.from(I) };
}

/** a mesh's triangles again */
function loose(m) {
  const out = [];
  for (let t = 0; t < m.I.length; t += 3) out.push({ part: m.F[m.I[t] * 3], glow: m.F[m.I[t] * 3 + 1], v: [0, 1, 2].map(k => { const i = m.I[t + k]; return { p: [...m.P.subarray(i * 3, i * 3 + 3)], n: [...m.A.subarray(i * 9, i * 9 + 3)], col: [...[3, 4, 5].map(a => m.A[i * 9 + a] ** 2), m.A[i * 9 + 6], m.A[i * 9 + 7], m.F[i * 3 + 2]] }; }) });
  return out.filter(t => area(t.v) > 1e-9);
}

/** Simplified to about `target` triangles (crumbs under `crumb` m gone first; no surface moved over `most` m, if that's enough). */
function simpler(tris, target, crumb, most, weights) {
  const m = indexed(tris), W = weights ?? [0.6, 0.6, 0.6, 0.7, 0.7, 0.7, 0.2, 0.3, 4];
  let I = m.I;
  if (I.length / 3 > target) I = MeshoptSimplifier.simplifyWithAttributes(I, m.P, 3, m.A, 9, W, null, target * 3, crumb, ["Prune", "ErrorAbsolute"])[0];
  // (first with every line between two colours or two shadings kept; if that won't do, across the fainter ones)
  for (const [e, f] of [[most, []], [most * 2, ["Permissive"]], [most * 6, ["Permissive"]]]) if (I.length / 3 > target * 1.02) I = MeshoptSimplifier.simplifyWithAttributes(I, m.P, 3, m.A, 9, W, null, target * 3, e, ["ErrorAbsolute", ...f])[0];
  return loose({ ...m, I });
}

/**
 * The same shape cast again as one skin (shell.mjs), its gaps closed over, in about `target` triangles: the skin's
 * simplified as one surface with no seams in it (so it stays whole), and each face then looks up what it is and how it
 * shades from the skin it came from.
 */
function shelled(tris, target, size, gap, errors) {
  const s = evened(skin(tris.map(t => ({ ...t, gloss: 0 })), { size, gap, thick: t => t.part === PART.PAINT })), at = new Map(), P = [], A = [], N = [], F = [], I = [], S = new Float32Array(s.length * 9);
  s.forEach((t, i) => t.v.forEach((v, c) => {
    S.set(v.p, i * 9 + c * 3);
    // (one corner for each kind of face that meets there: where two kinds meet is a line that's kept as one)
    const k = `${v.p.map(x => Math.round(x * 5000)).join()}|${t.part}`;
    let j = at.get(k);
    if (j === undefined) { at.set(k, j = N.length); P.push(...v.p); A.push(0, 0, 0, 0); N.push(0); F.push(t.part); }
    N[j]++;
    [v.n[0], v.n[1], v.n[2], Math.sqrt(0.2 * v.col[0] + 0.7 * v.col[1] + 0.1 * v.col[2])].forEach((x, a) => { A[j * 4 + a] += x; });
    I.push(j);
  }));
  for (let j = 0; j < N.length; j++) for (let a = 0; a < 4; a++) A[j * 4 + a] /= N[j];
  const src = Uint32Array.from(I), pos = Float32Array.from(P), its = Float32Array.from(A);
  let out = src;
  for (const e of errors) { out = MeshoptSimplifier.simplifyWithAttributes(src, pos, 3, its, 4, [0.12, 0.12, 0.12, 0.25], null, target * 3, e, [])[0]; if (out.length / 3 <= target * 1.05) break; }
  // how each face's corners look
  const ends = f => [0, 1, 2].map(a => { let m = a < 3 ? P[a] : 0; for (let i = a; i < P.length; i += 3) m = f(m, P[i]); return m; });
  const find = nearest(S, s.length, ends(Math.min).map(x => x - 0.1), ends(Math.max).map(x => x + 0.1), size * 2), p = i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], faces = [], corner = new Map();
  for (let t = 0; t < out.length; t += 3) {
    const c = [out[t], out[t + 1], out[t + 2]], q = c.map(p), m = [0, 1, 2].map(a => (q[0][a] + q[1][a] + q[2][a]) / 3);
    faces.push({ c, q, m, g: norm(cross([0, 1, 2].map(a => q[1][a] - q[0][a]), [0, 1, 2].map(a => q[2][a] - q[0][a]))), part: F[c[0]] });
  }
  for (const f of faces) f.c.forEach((i, k) => {
    const key = `${i}|${f.part}`, e = corner.get(key) ?? corner.set(key, { n: [0, 0, 0], g: [0, 0, 0], col: [0, 0, 0, 0, 0, 0], w: 0 }).get(key);
    const x = f.q[k].map((y, a) => y * 0.85 + f.m[a] * 0.15), h = find(...x, 0.09, (t, d) => d + (s[t].part === f.part ? 0 : 0.01) + (s[t].v[0].n[0] * f.g[0] + s[t].v[0].n[1] * f.g[1] + s[t].v[0].n[2] * f.g[2] < 0.2 ? 0.003 : 0));
    const w = Math.max(1e-6, area([{ p: f.q[0] }, { p: f.q[1] }, { p: f.q[2] }]));
    for (let a = 0; a < 3; a++) e.g[a] += f.g[a] * w;
    if (!h) return;
    const v = s[h[0]].v, b = [1 - h[1] - h[2], h[1], h[2]], same = s[h[0]].part === f.part ? 1 : 0.01;
    e.w += w * same;
    for (let a = 0; a < 6; a++) e.col[a] += (v[0].col[a] * b[0] + v[1].col[a] * b[1] + v[2].col[a] * b[2]) * w * same;
    for (let a = 0; a < 3; a++) e.n[a] += (v[0].n[a] * b[0] + v[1].n[a] * b[1] + v[2].n[a] * b[2]) * w;
  });
  return faces.map(f => ({ part: f.part, glow: 0, v: f.c.map((i, k) => {
    const e = corner.get(`${i}|${f.part}`), g = norm(e.g), n = norm(e.n), flat = g[0] * f.g[0] + g[1] * f.g[1] + g[2] * f.g[2] < 0.55 ? f.g : g;
    return { p: f.q[k], n: n[0] * flat[0] + n[1] * flat[1] + n[2] * flat[2] > 0.7 ? n : flat, col: calm(e.w > 0 ? e.col.map(x => x / e.w) : [0.05, 0.05, 0.05, 0.6, 0, 0], f.part) };
  }) }));
}

/** (a grille's or a vent's dark blades drawn as one flat thing would mirror the sky: they face every way, and shade each other) */
const calm = (c, part) => (part === PART.BAKED && c[1] < 0.12 ? [c[0], c[1], c[2], Math.max(c[3], 0.55), c[4] * 0.3, c[5]] : c);

/** A skin's lines between two kinds of face (a window's edge, a lamp's), stepped as its grid is, drawn even: each corner on one towards the middle of its two neighbours along it, a few times over. */
function evened(tris) {
  const at = new Map(), P = [], key = p => p.map(x => Math.round(x * 5000)).join(), id = v => { const k = key(v.p); let i = at.get(k); if (i === undefined) { at.set(k, i = P.length); P.push([...v.p]); } return i; };
  const I = tris.map(t => t.v.map(id)), edge = new Map(), next = new Map();
  I.forEach((c, t) => { for (let e = 0; e < 3; e++) { const a = c[e], b = c[(e + 1) % 3], k = a < b ? a * 4194304 + b : b * 4194304 + a, o = edge.get(k); if (o === undefined) edge.set(k, t); else if (tris[o].part !== tris[t].part) for (const [x, y] of [[a, b], [b, a]]) (next.get(x) ?? next.set(x, []).get(x)).push(y); } });
  for (let it = 0; it < 8; it++) {
    const to = [];
    for (const [i, l] of next) if (l.length === 2) to.push([i, P[i].map((x, a) => x * 0.4 + 0.3 * (P[l[0]][a] + P[l[1]][a]))]);
    for (const [i, q] of to) P[i] = q;
  }
  return tris.map((t, k) => ({ ...t, v: t.v.map((v, c) => ({ ...v, p: P[I[k][c]] })) }));
}

/** Shading that's turned away from a face it's on (a corner kept from a sliver round an edge) brought back to it. */
function straight(tris) {
  for (const t of tris) {
    const g = norm(cross([0, 1, 2].map(a => t.v[1].p[a] - t.v[0].p[a]), [0, 1, 2].map(a => t.v[2].p[a] - t.v[0].p[a])));
    let s = 0;
    for (const v of t.v) s += Math.sign(v.n[0] * g[0] + v.n[1] * g[1] + v.n[2] * g[2]);
    // (drawn from its front only: turned the way its shading says)
    if (s < 0) { [t.v[1], t.v[2]] = [t.v[2], t.v[1]]; for (let a = 0; a < 3; a++) g[a] = -g[a]; }
    t.v = t.v.map(v => { const d = v.n[0] * g[0] + v.n[1] * g[1] + v.n[2] * g[2]; return d > 0.35 ? v : { ...v, n: norm(v.n.map((x, a) => (d < -0.2 ? 0 : x) + g[a] * 1.2)) }; });
  }
  return tris;
}

/** Lips along the panels' open edges, turned in under their neighbours: `wide` m across the gap, `deep` m in, as dark as `shade` (0 … 1). */
function lips(tris, wide, deep, shade) {
  const key = p => `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)},${Math.round(p[2] * 1000)}`, edges = new Map(), its = tris.filter(t => t.part === PART.PAINT);
  for (const t of its) { const k = t.v.map(v => key(v.p)); for (let e = 0; e < 3; e++) { const a = k[e], b = k[(e + 1) % 3]; if (a === b) continue; const q = a < b ? `${a}|${b}` : `${b}|${a}`; edges.set(q, edges.has(q) ? null : [t, e]); } }
  const out = [];
  // (each corner's way in: the same for both edges that meet there, so the lip has no breaks)
  const way = new Map(), list = [...edges.values()].filter(Boolean);
  for (const [t, e] of list) {
    const a = t.v[e], b = t.v[(e + 1) % 3], c = t.v[(e + 2) % 3], n = norm(a.n.map((x, k) => x + b.n[k])), u = norm([0, 1, 2].map(k => b.p[k] - a.p[k]));
    let s = cross(u, n);
    const m = [0, 1, 2].map(k => c.p[k] - a.p[k]);
    if (s[0] * m[0] + s[1] * m[1] + s[2] * m[2] > 0) s = s.map(x => -x);
    for (const v of [a, b]) { const k = key(v.p), w = way.get(k) ?? way.set(k, { s: [0, 0, 0], n: [0, 0, 0] }).get(k); for (let q = 0; q < 3; q++) { w.s[q] += s[q]; w.n[q] += n[q]; } }
  }
  for (const [t, e] of list) {
    const a = t.v[e], b = t.v[(e + 1) % 3];
    if (Math.hypot(...[0, 1, 2].map(k => a.p[k] - b.p[k])) < 0.004) continue;
    const under = v => { const w = way.get(key(v.p)), s = norm(w.s), n = norm(w.n); return { p: v.p.map((x, k) => x + s[k] * wide - n[k] * deep), n: v.n, col: v.col }; };
    const c = under(b), d = under(a), top = 0.002, inn = v => ({ ...v, p: v.p.map((x, k) => x - v.n[k] * top) });
    out.push({ part: PART.PAINT, glow: shade, v: [inn(a), d, c] }, { part: PART.PAINT, glow: shade, v: [inn(a), c, inn(b)] });
  }
  // (seen from outside: turned the way their shading says)
  for (const t of out) { const g = cross([0, 1, 2].map(k => t.v[1].p[k] - t.v[0].p[k]), [0, 1, 2].map(k => t.v[2].p[k] - t.v[0].p[k])), n = t.v[0].n; if (g[0] * n[0] + g[1] * n[1] + g[2] * n[2] < 0) [t.v[1], t.v[2]] = [t.v[2], t.v[1]]; }
  return out;
}

/** Sheets where a line of sight goes right through it, or far into it, that the near one stops: as dark as what's there on the near one. */
function plugged(tris, near, closed) {
  const mesh = l => { const P = [], I = []; for (const t of l) for (const v of t.v) { I.push(P.length / 3); P.push(...v.p); } return { P, I, double: true }; };
  const out = [], solid = near.filter(t => !t.lens), S = new Float32Array(solid.length * 9), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  solid.forEach((t, i) => t.v.forEach((v, k) => { S.set(v.p, i * 9 + k * 3); for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], v.p[a]); hi[a] = Math.max(hi[a], v.p[a]); } }));
  const find = nearest(S, solid.length, lo.map(x => x - 0.1), hi.map(x => x + 0.1), 0.06), A = [mesh(near)];
  for (const h of plugs(A, [mesh(tris)], { step: 0.03, behind: 0.012, closed })) {
    const m = [0, 1, 2].map(a => (h.p[0][a] + h.p[2][a]) / 2);
    const f = find(...m, 0.08, (_, d) => d), s = f && solid[f[0]];
    const col = s && s.part !== PART.GLASS && s.part !== PART.PAINT && !LAMP(s.part) ? [...[0, 1, 2].map(a => Math.min(0.25, s.v[0].col[a] * 0.5)), 0.75, 0] : [0.012, 0.012, 0.013, 0.8, 0];
    const c = h.p.map(p => ({ p, n: h.n, col }));
    // (a hole in a much simpler one where the near one's painted: paint, as it's shaded there)
    const paint = closed && s && s.part === PART.PAINT, look = paint ? { n: s.v[0].n, col: s.v[0].col } : {}, part = paint ? PART.PAINT : PART.BAKED;
    for (const x of c) Object.assign(x, look);
    out.push({ part, glow: 0, v: [c[0], c[1], c[2]] }, { part, glow: 0, v: [c[0], c[2], c[3]] });
  }
  return { out, text: holesText(compareBodies(A, [mesh([...tris, ...out])])) };
}

/** its cabin's colours as they're drawn close by: the seats' (about the front seats' backs), the dashboard's, the rest's */
function cabinColours(tris, info) {
  const at = info.steer.at, sum = { seat: [0, 0, 0, 0], dash: [0, 0, 0, 0], trim: [0, 0, 0, 0] };
  for (const t of tris) {
    if (t.part !== PART.INTERIOR) continue;
    const m = middle(t.v), a = area(t.v), n = Math.abs(t.v[0].n[1]);
    const to = m[2] < at[2] - 0.35 && m[2] > at[2] - 1.0 && Math.abs(Math.abs(m[0]) - Math.abs(at[0])) < 0.26 && m[1] > at[1] - 0.45 && m[1] < at[1] + 0.12 ? "seat"
      : m[2] > at[2] + 0.02 && m[1] > at[1] - 0.25 && m[1] < at[1] + 0.2 ? "dash" : Math.abs(m[0]) > info.size.width * 0.3 && n < 0.5 && m[1] < at[1] + 0.1 ? "trim" : null;
    if (!to) continue;
    const s = sum[to], c = [0, 1, 2].map(k => (t.v[0].col[k] + t.v[1].col[k] + t.v[2].col[k]) / 3);
    for (let k = 0; k < 3; k++) s[k] += c[k] * a;
    s[3] += a;
  }
  const mean = (s, d) => (s[3] > 0.01 ? s.slice(0, 3).map(x => Math.round(Math.max(0.02, x / s[3]) * 1e4) / 1e4) : d);
  const seat = mean(sum.seat, [0.05, 0.048, 0.045]);
  return { seat, dash: mean(sum.dash, [0.024, 0.024, 0.026]), trim: mean(sum.trim, seat), roof: [0.2, 0.19, 0.175] };
}

/** a wheel's face darker the further back behind the spokes it is, as they shade it */
function shaded(tris) {
  let R = 0;
  for (const t of tris) for (const v of t.v) R = Math.max(R, Math.hypot(v.p[1], v.p[2]));
  const front = new Float32Array(24).fill(-Infinity), ring = v => Math.min(23, Math.floor(Math.hypot(v.p[1], v.p[2]) / R * 24));
  for (const t of tris) for (const v of t.v) { const k = ring(v); front[k] = Math.max(front[k], v.p[0]); }
  for (const t of tris) for (const v of t.v) { const d = front[ring(v)] - v.p[0], r = Math.hypot(v.p[1], v.p[2]) / R; if (r < 0.8) { const s = Math.max(0.3, 1 - Math.max(0, d - 0.025) / 0.11); v.col = [v.col[0] * s, v.col[1] * s, v.col[2] * s, v.col[3], v.col[4]]; } }
  return tris;
}

/** the wheel's own shape made simpler, closed (`turned`: see below); null if it can't be had whole and small enough */
function spokes(tris, turned) {
  // (what's seen of it from outside: its back closed dark by the drawn one's)
  const S = new Float32Array(tris.length * 9);
  tris.forEach((t, i) => { for (let k = 0; k < 3; k++) S.set(t.v[k].p, i * 9 + k * 3); });
  const { seen } = visible(S, tris.length, { res: 0.003, dirs: [[-1, 0, 0], [-1, 0.45, 0], [-1, -0.45, 0], [-1, 0, 0.45], [-1, 0, -0.45], [-0.6, 0, 1], [-0.6, 0, -1], [-0.6, 1, 0], [-0.6, -1, 0], [0.6, 0.7, 0.7], [0.6, -0.7, 0.7], [0.6, 0.7, -0.7], [0.6, -0.7, -0.7], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]] });
  // (a face seen from outside that's turned away from there, as the inside of a barrel often is: turned round. It can part it from its neighbours, which some don't stand)
  if (turned) {
    const { seen: ahead } = visible(S, tris.length, { res: 0.003, dirs: [[-1, 0, 0]] });
    tris = tris.map((t, i) => {
      const g = norm(cross([0, 1, 2].map(k => t.v[1].p[k] - t.v[0].p[k]), [0, 1, 2].map(k => t.v[2].p[k] - t.v[0].p[k])));
      return ahead[i] && g[0] < -0.03 ? { ...t, v: [t.v[0], t.v[2], t.v[1]].map(v => ({ ...v, n: v.n[0] < 0 ? v.n.map(x => -x) : v.n })) } : t;
    });
  }
  const its = shaded(tris.filter((_, i) => seen[i]).map(t => ({ ...t, glow: 0, part: 0, v: t.v.map(v => ({ ...v })) })));
  let lo = Infinity;
  const W = [0.3, 0.3, 0.3, 1, 1, 1, 0.3, 0.6, 0];
  let R = 0;
  for (const t of its) for (const v of t.v) R = Math.max(R, Math.hypot(v.p[1], v.p[2]));
  // what closes it: its inner side, and a plain band just inside its tread (some makers' tyres are walls drawn from one side only)
  let hi = -Infinity;
  lo = Infinity;
  for (const t of its) for (const v of t.v) if (Math.hypot(v.p[1], v.p[2]) > R * 0.85) { lo = Math.min(lo, v.p[0]); hi = Math.max(hi, v.p[0]); }
  // (a hub or a drum that stands further in than the tyre: a lid over it)
  let low = lo + 0.003, wide = R * 0.3;
  for (const t of its) for (const v of t.v) { const r = Math.hypot(v.p[1], v.p[2]); if (r <= R * 0.85 && v.p[0] < lo + 0.004) { low = Math.min(low, v.p[0] - 0.001); wide = Math.max(wide, r); } }
  const ends = [[0, low], [wide, low], [Math.max(wide + 0.01, R * 0.93), lo + 0.004], [R * 0.985, lo + 0.025], [R * 0.985, hi - 0.025]];
  /** the same in `K` corners round */
  const lid = K => {
    const closed = [];
    for (let e = 0; e + 1 < ends.length; e++) for (let i = 0; i < K; i++) {
      const [r0, x0] = ends[e], [r1, x1] = ends[e + 1], w = e === 3 ? [0, 1] : norm([-(r1 - r0), x1 - x0, 0]);
      const q = (r, x, k) => { const a = k / K * Math.PI * 2, c = Math.cos(a), z = Math.sin(a); return { p: [x, c * r, z * r], n: norm([w[0], c * w[1], z * w[1]]), col: [0.014, 0.014, 0.015, 0.9, 0] }; };
      const A = q(r0, x0, i), B = q(r0, x0, i + 1), C = q(r1, x1, i + 1), D = q(r1, x1, i);
      if (r0) closed.push({ part: 0, glow: 0, v: [A, B, C] });
      closed.push({ part: 0, glow: 0, v: [A, C, D] });
    }
    for (const t of closed) { const g = cross([0, 1, 2].map(k => t.v[1].p[k] - t.v[0].p[k]), [0, 1, 2].map(k => t.v[2].p[k] - t.v[0].p[k])), n = t.v[1].n; if (g[0] * n[0] + g[1] * n[1] + g[2] * n[2] < 0) [t.v[1], t.v[2]] = [t.v[2], t.v[1]]; }
    // (and the dark it is between the spokes from outside)
    for (const t of closed.slice(0, K * 3)) closed.push({ ...t, v: [t.v[0], t.v[2], t.v[1]].map(v => ({ ...v, n: v.n.map(x => -x) })) });
    return closed;
  };
  let lod = null;
  // (rounder if there's room; wheels of many loose nuts and lugs have less)
  for (const K of [20, 12, 8]) {
    const closed = lid(K), most = SIZES.wheel.lod - closed.length;
    let t = null;
    for (const [n, e] of [[1, 1], [0.9, 1], [0.75, 1], [0.6, 1], [0.95, 2], [0.8, 2]]) if (!t || t.length > most) t = straight(simpler(its, Math.floor(most * n), 0.004 * e, 0.01 * e, W));
    if (t.length <= most) { lod = [...t, ...closed]; break; }
  }
  // (some makers' tyres are walls drawn from one side only: a wheel that can be seen through from anywhere is drawn again too)
  if (!lod) return null;
  const P = [], I = [];
  for (const t of lod) for (const v of t.v) { I.push(P.length / 3); P.push(...v.p); }
  return Object.values(compareBodies([{ P, I, double: true }], [{ P, I }], { step: 0.02 })).some(r => r.hole > 0.035) ? null : lod;
}

export function wheels(tris) {
  const lod = spokes(tris, true) ?? spokes(tris, false), out = lod ? { lod } : {};
  // (from further off, drawn again in rings: wheel.mjs)
  for (const level of out.lod ? ["mid", "far"] : ["lod", "mid", "far"]) {
    const f = drawnWheel(tris.map(t => ({ ...t, gloss: 0 })), level), faces = [];
    for (let t = 0; t < f.I.length; t += 3) faces.push({ part: 0, glow: 0, v: [0, 1, 2].map(k => { const i = f.I[t + k]; return { p: f.P.slice(i * 3, i * 3 + 3), n: f.N.slice(i * 3, i * 3 + 3), col: [...f.C.slice(i * 3, i * 3 + 3), ...f.S.slice(i * 2, i * 2 + 2)] }; }) });
    out[level] = smooth(faces, 0.6);
  }
  return out;
}

/** shading worked out from the faces themselves (those that turn less than `crease` from each other) */
function smooth(tris, crease) {
  const at = new Map(), key = p => p.map(x => Math.round(x * 5000)).join(), g = tris.map(t => cross([0, 1, 2].map(a => t.v[1].p[a] - t.v[0].p[a]), [0, 1, 2].map(a => t.v[2].p[a] - t.v[0].p[a]))), u = g.map(norm);
  tris.forEach((t, i) => t.v.forEach(v => { const k = key(v.p); (at.get(k) ?? at.set(k, []).get(k)).push(i); }));
  tris.forEach((t, i) => { t.v = t.v.map(v => { const n = [0, 0, 0]; for (const j of at.get(key(v.p))) if (u[j][0] * u[i][0] + u[j][1] * u[i][1] + u[j][2] * u[i][2] > crease) for (let a = 0; a < 3; a++) n[a] += g[j][a]; return { ...v, n: norm(n) }; }); });
  return tris;
}

/**
 * Its headlamps and its tail lamps still there on a simpler one: where one's mostly gone (small, or
 * down a slot the skin closed over), a round one like it on the skin where it was.
 */
function lampsKept(tris, near, L) {
  const out = [], its = (l, part, side) => l.filter(t => { if (t.part !== part) return false; const m = middle(t.v); return m[0] * side > 0.2 && m[2] * (part === 3 ? 1 : -1) > L / 2 - 1; });
  for (const part of [3, 5]) for (const side of [1, -1]) {
    const from = its(near, part, side), sum = l => l.reduce((a, t) => a + area(t.v), 0), all = sum(from), left = sum(its(tris, part, side));
    if (all < 0.001 || left > Math.max(0.004, Math.min(0.01, all * 0.25))) continue;
    const at = [0, 0, 0], col = [0, 0, 0, 0, 0, 0];
    for (const t of from) { const m = middle(t.v), a = area(t.v) / all; for (let k = 0; k < 3; k++) at[k] += m[k] * a; for (const v of t.v) for (let k = 0; k < 6; k++) col[k] += (v.col[k] ?? 0) * a / 3; }
    // (its middle may be between its parts: the nearest of them)
    const to = from.map(t => middle(t.v)).sort((p, q) => Math.hypot(...p.map((x, k) => x - at[k])) - Math.hypot(...q.map((x, k) => x - at[k])))[0];
    // straight out from it, and a little up and to its side: the skin over it
    const d = norm([side * 0.25, 0.08, part === 3 ? 1 : -1]), o = to.map((x, k) => x + d[k] * 0.25);
    let best = null;
    for (const t of tris) {
      const [A, B, C] = t.v.map(v => v.p), e = [0, 1, 2].map(k => B[k] - A[k]), f = [0, 1, 2].map(k => C[k] - A[k]), n = norm(cross(e, f)), r = d.map(x => -x), h = cross(r, f), det = e[0] * h[0] + e[1] * h[1] + e[2] * h[2];
      if (Math.abs(det) < 1e-12 || n[0] * d[0] + n[1] * d[1] + n[2] * d[2] < 0.2) continue;
      const q = [0, 1, 2].map(k => o[k] - A[k]), u = (q[0] * h[0] + q[1] * h[1] + q[2] * h[2]) / det, g = cross(q, e), v = (r[0] * g[0] + r[1] * g[1] + r[2] * g[2]) / det, w = (f[0] * g[0] + f[1] * g[1] + f[2] * g[2]) / det;
      if (u >= 0 && v >= 0 && u + v <= 1 && w > 0 && w < 0.5 && (!best || w < best.w)) best = { w, n };
    }
    const n = best?.n ?? d, c = best ? o.map((x, k) => x - d[k] * best.w + n[k] * 0.008) : to.map((x, k) => x + d[k] * 0.01);
    const R = Math.min(0.06, Math.max(0.04, Math.sqrt(all * 0.4 / Math.PI))), a = norm(cross(Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], n)), b = cross(n, a), v = k => ({ p: c.map((x, i) => x + (a[i] * Math.cos(k * Math.PI / 4) + b[i] * Math.sin(k * Math.PI / 4)) * R), n, col: [...col.slice(0, 5), Math.max(0.7, col[5])] });
    for (let k = 1; k < 7; k++) out.push({ part, glow: 0, v: [v(0), v(k), v(k + 1)] });
  }
  return out;
}

/** a mesh of these triangles put in the document */
function put(doc, scene, buffer, mat, name, tris) {
  const at = new Map(), P = [], N = [], C = [], F = [], I = [];
  const byte = x => Math.round(Math.max(0, Math.min(1, x)) * 255);
  for (const t of tris) for (const v of t.v) {
    const c = v.col.slice(0, 3).map(x => byte(Math.sqrt(x))), f = [byte(LAMP(t.part) ? v.col[5] ?? 0 : t.glow), byte(v.col[3]), t.part, byte(v.col[4])], n = v.n.map(x => Math.round(x * 100) / 100), k = `${v.p.map(x => Math.round(x * 5000)).join()}|${n.join()}|${c.join()}|${f.join()}`;
    let i = at.get(k);
    if (i === undefined) { at.set(k, i = P.length / 3); P.push(...v.p); N.push(...norm(v.n)); C.push(...c, 255); F.push(...f); }
    I.push(i);
  }
  const acc = (type, a) => doc.createAccessor().setType(type).setArray(a).setBuffer(buffer);
  const prim = doc.createPrimitive().setAttribute("POSITION", acc("VEC3", Float32Array.from(P))).setAttribute("NORMAL", acc("VEC3", Float32Array.from(N)))
    .setAttribute("COLOR_0", acc("VEC4", Uint8Array.from(C)).setNormalized(true)).setAttribute("_FX", acc("VEC4", Uint8Array.from(F)))
    .setIndices(acc("SCALAR", P.length / 3 > 65535 ? Uint32Array.from(I) : Uint16Array.from(I))).setMaterial(mat);
  scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
  return I.length / 3;
}

/** Make a model's traffic file from its near one (`near`: the file's path); returns the bytes, and the triangles of each piece. */
export async function trafficFile(near, log = console.log) {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  io.registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });
  const src = await io.read(near), info = src.getRoot().listScenes()[0].getExtras(), pics = new Map();
  const whole = [...await piece(src, "near.body", pics), ...await piece(src, "near.door", pics)], roll = await piece(src, "near.wheel", pics);
  const skinT = outside(whole, info);
  log(`  ${whole.length} triangles, ${skinT.length} of them its outside`);
  const doc = new Document(), scene = doc.createScene("car"), buffer = doc.createBuffer(), mat = doc.createMaterial("baked"), triangles = {};
  doc.getRoot().setDefaultScene(scene);
  const lod = straight(simpler(skinT, SIZES.lod * 0.85, 0.008, 0.03));
  // (one of many loose bits stays above its budget, or gets very rough: rather a skin on a coarser grid, without the smallest of them)
  const cast = (target, size, gap, errors) => { let t; for (const k of [1, 1.35, 1.8, 2.4]) { t = shelled(skinT, target, size * k, gap * k, k < 2.4 ? errors.slice(0, -1) : errors); if (t.length <= target * 1.05) break; } return t; };
  const midT = cast(Math.min(SIZES.mid, Math.floor(lod.length * 0.55)), 0.016, 0.03, [0.01, 0.02, 0.04, 0.08]);
  const farT = cast(Math.min(SIZES.far, Math.floor(midT.length * 0.45)), 0.024, 0.05, [0.02, 0.04, 0.08, 0.15]);
  for (const [name, t, l] of [["lod.body", lod, [0.012, 0.007, 0.58]], ["mid.body", midT, null], ["far.body", farT, null]]) {
    t.push(...lampsKept(t, whole, info.size.length));
    const edge = l ? lips(t, ...l) : [], p = plugged([...t, ...edge], whole, !l);
    triangles[name] = put(doc, scene, buffer, mat, name, [...t, ...edge, ...p.out]);
    log(`  ${name}: ${triangles[name]} triangles (${edge.length} in its gaps, ${p.out.length} dark sheets); holes: ${p.text}`);
  }
  const wheel = wheels(roll);
  for (const level of ["lod", "mid", "far"]) { const t = wheel[level]; triangles[`${level}.wheel`] = put(doc, scene, buffer, mat, `${level}.wheel`, t); }
  scene.setExtras({ ...info, cabin: cabinColours(whole, info), triangles });
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: "medium", quantizeNormal: 8 }));
  return { bin: await io.writeBinary(doc), triangles };
}

if (process.argv[1]?.endsWith("traffic.mjs")) {
  const root = new URL("../..", import.meta.url).pathname, dir = join(root, "public/assets/vehicles"), list = join(root, "src/world/traffic/catalog.json");
  const cat = JSON.parse(readFileSync(list, "utf8")), want = process.argv.slice(2);
  for (const m of cat.models) {
    if (m.format !== "model" || want.length && !want.includes(m.id)) continue;
    const file = join(dir, m.lods), was = existsSync(file) ? readFileSync(file).length : 0, t0 = Date.now();
    console.log(m.id);
    const r = await trafficFile(join(dir, m.file));
    writeFileSync(`${file}.new`, r.bin); renameSync(`${file}.new`, file);
    // (its mark in the catalog, so browsers fetch the new one)
    const text = readFileSync(list, "utf8"), at = text.indexOf(`"id": "${m.id}"`), v = text.indexOf('"v": "', at) + 6, end = text.indexOf('"', v);
    writeFileSync(list, text.slice(0, v) + [...text.slice(v, end).split(" ").slice(0, 2), versionOf(file)].join(" ") + text.slice(end));
    console.log(`  ${(was / 1024).toFixed(0)} → ${(r.bin.length / 1024).toFixed(0)} KB, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
}
