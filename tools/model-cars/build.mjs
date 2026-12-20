// Turns one raw model (a car from Sketchfab) into the game's file, as `cars.mjs` describes it.
// See tools/build-model-cars.mjs.

import { Document, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { meshopt } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import { boundsOf, dropPieces, lin, readModel, reframe, texel, visible } from "./lib.mjs";

/** what a face is: the numbers of src/world/traffic/carMesh.ts's PART */
export const PART = { BAKED: 0, PAINT: 1, GLASS: 2, HEAD: 3, DRL: 4, TAIL: 5, BRAKE: 6, REVERSE: 7, IND_L: 8, IND_R: 9, CHROME: 10, INTERIOR: 11, LENS: 12, SIGN: 13, STEEL: 14 };

const hex = h => { const n = parseInt(h.slice(1), 16); return [lin(((n >> 16) & 255) / 255), lin(((n >> 8) & 255) / 255), lin((n & 255) / 255)]; };

/**
 * The looks a role gives (`color`: a fixed colour; "sample": the material's colour times its
 * picture's at each corner; "base": the material's colour), what face it is, its gloss and glow.
 */
const LOOKS = {
  paint: { part: PART.PAINT, color: "base", gloss: 0.15 },
  glass: { part: PART.GLASS, color: "#10161a", gloss: 0.95 },
  chrome: { part: PART.CHROME, color: "#c5c9cd", gloss: 0.8 },
  darkchrome: { part: PART.CHROME, color: "#3a3d41", gloss: 0.8 },
  black: { part: PART.BAKED, color: "#121315", gloss: 0.65 },
  trim: { part: PART.BAKED, color: "#1a1b1d", gloss: 0.05 },
  under: { part: PART.BAKED, color: "#222324", gloss: 0 },
  interior: { part: PART.INTERIOR, color: "sample", gloss: 0.1 },
  wood: { part: PART.INTERIOR, color: "sample", gloss: 0.5 },
  screen: { part: PART.INTERIOR, color: "#0b0c0e", gloss: 0.9, glow: 0.25 },
  mirror: { part: PART.CHROME, color: "#d9dee2", gloss: 0.95 },
  lens: { part: PART.LENS, color: "#c9ced2", gloss: 0.8 },
  housing: { part: PART.CHROME, color: "#2a2c2f", gloss: 0.7 },
  tyre: { part: PART.BAKED, color: "#1b1c1e", gloss: 0.02 },
  rim: { part: PART.CHROME, color: "#b4b8bc", gloss: 0.6 },
  rimdark: { part: PART.CHROME, color: "#3b3e42", gloss: 0.6 },
  plate: { part: PART.BAKED, color: "#eceae4", gloss: 0.2 },
  // the lamps, as faces
  head: { part: PART.HEAD, color: "#f4f2ec", gloss: 0.8 },
  drl: { part: PART.DRL, color: "#eef2f4", gloss: 0.8 },
  tail: { part: PART.TAIL, color: "#a3121a", gloss: 0.8 },
  brake: { part: PART.BRAKE, color: "#a3121a", gloss: 0.8 },
  reverse: { part: PART.REVERSE, color: "#dfe3e6", gloss: 0.8 },
  indL: { part: PART.IND_L, color: "#d98a2a", gloss: 0.8 },
  indR: { part: PART.IND_R, color: "#d98a2a", gloss: 0.8 },
  redlens: { part: PART.TAIL, color: "#8e1016", gloss: 0.85 },
  // (a chrome tinted as the model has it; the cabin's own bright metal; an unlit red reflector)
  tinted: { part: PART.CHROME, color: "base", gloss: 0.8 },
  inchrome: { part: PART.INTERIOR, color: "#8f9398", gloss: 0.7 },
  reflector: { part: PART.BAKED, color: "#6e0a10", gloss: 0.85 },
};

/** a primitive's tag, to match the car's rules against: its node's path, "|", its material's name */
export const tagOf = p => `${p.node}|${p.mat.name}`;

/**
 * Build one car: returns the document's parts and the numbers measured (extras), and the
 * triangle counts.
 */
export async function buildCar(cfg, file) {
  const prims = await readModel(file, 1);
  // ---- what each primitive is
  for (const p of prims) p.role = cfg.role(tagOf(p), p);
  let kept = prims.filter(p => p.role);
  // ---- the frame: centred along and across, the tyres' bottoms on the ground, scaled to its real length
  const all = boundsOf(kept.filter(p => p.role !== "interior"));
  const tyres = boundsOf(kept.filter(p => p.role === "tyre"));
  const k = cfg.length / (all.hi[2] - all.lo[2]);
  reframe(kept, [(all.lo[0] + all.hi[0]) / 2, tyres.lo[1], (all.lo[2] + all.hi[2]) / 2], k);
  // ---- the badges, out
  let badges = 0;
  for (const b of cfg.logos ?? []) {
    let n = 0;
    for (const p of kept) if (b.match.test(tagOf(p))) n += dropPieces(p, b.box);
    if (process.env.VERBOSE) console.log(`  badge box ${b.box.join(" ")}: ${n} triangles out`);
    badges += n;
  }
  kept = kept.filter(p => p.I.length);

  // ---- every triangle: its corners, colours, what it is, and which piece it's in
  const T = [];
  const wheelTest = cfg.wheels;
  for (const p of kept) {
    const tag = tagOf(p);
    const piece = wheelTest?.test(tag) || p.role === "tyre" || p.role === "rim" ? "wheel" : cfg.door.test(tag) ? "door" : cfg.steer.match.test(tag) ? "steer?" : "body";
    for (let t = 0; t < p.I.length; t += 3) {
      const ia = p.I[t], ib = p.I[t + 1], ic = p.I[t + 2];
      const c = [0, 1, 2].map(a => (p.P[ia * 3 + a] + p.P[ib * 3 + a] + p.P[ic * 3 + a]) / 3);
      let role = p.role;
      if (role === "lamp" || role === "palette" || typeof cfg.refine === "function") {
        // (what a lamp's face is: by its colour where it is in the pictures, and where it is on the car)
        const uv = p.UV ? [(p.UV[ia * 2] + p.UV[ib * 2] + p.UV[ic * 2]) / 3, (p.UV[ia * 2 + 1] + p.UV[ib * 2 + 1] + p.UV[ic * 2 + 1]) / 3] : [0, 0];
        const e = p.mat.emisTex ? texel(p.mat.emisTex, uv[0], uv[1]) : null;
        const b = p.mat.baseTex ? texel(p.mat.baseTex, uv[0], uv[1]) : null;
        const mr = p.mat.mrTex ? texel(p.mat.mrTex, uv[0], uv[1]) : null;
        role = cfg.refine ? cfg.refine({ role, tag, c, e, b, mr, uv, mat: p.mat }) : role;
        if (!role) continue;
      }
      let pc = piece;
      if (pc === "steer?") {
        const a = cfg.steer.at, d = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        pc = Math.hypot(...d) < cfg.steer.r ? "steer" : "body";
        // (with `depth`: only what's within that of the rim's plane, along the column (towards the driver +): not the column's shroud)
        if (pc === "steer" && cfg.steer.depth) {
          const t = cfg.steer.tilt, along = d[1] * Math.sin(t) - d[2] * Math.cos(t);
          if (along < cfg.steer.depth[0] || along > cfg.steer.depth[1]) pc = "body";
        }
      }
      if (pc === "body" && cfg.doorBox && inBox(c, cfg.doorBox) && cfg.doorBoxMatch.test(tag)) pc = "door";
      const look = LOOKS[role];
      if (!look) throw new Error(`${cfg.name}: no look called ${role}`);
      const corner = i => {
        let col;
        if (look.color === "sample" || look.color === "base") {
          const f = p.mat.base;
          let s = [1, 1, 1];
          if (look.color === "sample" && p.mat.baseTex && p.UV) { const x = texel(p.mat.baseTex, p.UV[i * 2], p.UV[i * 2 + 1]); s = [lin(x[0]), lin(x[1]), lin(x[2])]; }
          col = [f[0] * s[0], f[1] * s[1], f[2] * s[2]];
          if (cfg.tint?.[role]) col = cfg.tint[role](col);
        } else col = hex((cfg.colors && cfg.colors[role]) || look.color);
        return { p: [p.P[i * 3], p.P[i * 3 + 1], p.P[i * 3 + 2]], n: [p.N[i * 3], p.N[i * 3 + 1], p.N[i * 3 + 2]], col };
      };
      T.push({ piece: pc, role, part: look.part, gloss: look.gloss ?? 0, glow: look.glow ?? 0, v: [corner(ia), corner(ib), corner(ic)], c });
    }
  }
  const of = pc => T.filter(t => t.piece === pc);

  // ---- the wheels: where the four are (each corner's tyre), and the front left one, in its own frame
  const wheelTris = of("wheel");
  const zMid = (Math.max(...wheelTris.map(t => t.c[2])) + Math.min(...wheelTris.map(t => t.c[2]))) / 2;
  const quad = t => (t.c[0] > 0 ? "L" : "R") + (t.c[2] > zMid ? "F" : "B");
  const spots = [];
  for (const q of ["LF", "RF", "LB", "RB"]) {
    const ty = wheelTris.filter(t => t.role === "tyre" && quad(t) === q);
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const t of ty) for (const v of t.v) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], v.p[a]); hi[a] = Math.max(hi[a], v.p[a]); }
    spots.push({ q, c: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2], r: (hi[1] - lo[1]) / 2, w: hi[0] - lo[0], lo, hi });
  }
  const fl = spots[0];
  const wheel = wheelTris.filter(t => quad(t) === "LF").map(t => ({ ...t, v: t.v.map(v => ({ ...v, p: [v.p[0] - fl.c[0], v.p[1] - fl.c[1], v.p[2] - fl.c[2]] })) }));

  // ---- the steering wheel: its middle, the way its column points (the rim's plane's normal, towards the driver), its rim's radius
  const steer = of("steer");
  const st = steerFrame(steer, cfg);

  // ---- the door: its triangles as they are (the game puts the hinge)
  const door = of("door"), body = of("body");

  // ---- what can be seen, from outside and from the seats
  const vis = (tris, o) => {
    const S = new Float32Array(tris.length * 9);
    tris.forEach((t, i) => t.v.forEach((v, j) => S.set(v.p, i * 9 + j * 3)));
    return visible(S, tris.length, o);
  };
  const eyes = cfg.eyes ?? [];
  const glassSee = tris => Uint8Array.from(tris, t => (t.part === PART.GLASS ? 0 : 1));
  const bodyNear = (() => { const all = [...body, ...steer]; const s = vis(all, { eyes, see: glassSee(all) }); return body.filter((_, i) => s[i]); })();
  const doorNear = (() => { const s = vis(door, { see: glassSee(door) }); return door.filter((_, i) => s[i]); })();
  const shell = [...body, ...door].filter(t => t.part !== PART.INTERIOR);
  const shellSeen = (() => { const s = vis(shell, { res: 0.012 }); return shell.filter((_, i) => s[i]); })();

  const B = cfg.budget;
  const near = {
    body: simplify(bodyNear, B.body, cfg.name + " near body"),
    door: simplify(doorNear, B.door, cfg.name + " near door"),
    steer: simplify(steer, B.steer, cfg.name + " steer"),
    wheel: simplify(wheel, B.wheel, cfg.name + " wheel"),
  };
  const mid = simplify(shellSeen, B.mid, cfg.name + " mid", { prune: true, error: 0.04 });
  const far = farLod(shellSeen, B.far, cfg.name + " far");

  // ---- the numbers the game wants
  const r3 = x => Math.round(x * 1000) / 1000;
  const box = tris => { const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (const t of tris) for (const v of t.v) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], v.p[a]); hi[a] = Math.max(hi[a], v.p[a]); } return { lo: lo.map(r3), hi: hi.map(r3) }; };
  const outer = box(shell);
  const extras = {
    source: `https://sketchfab.com/3d-models/${cfg.uid}`, title: cfg.title, author: cfg.author, licence: "CC BY-NC-SA 4.0 (non-commercial)",
    scale: Math.round(k * 1e5) / 1e5,
    size: { length: r3(outer.hi[2] - outer.lo[2]), width: r3(outer.hi[0] - outer.lo[0]), height: r3(outer.hi[1]) },
    wheels: spots.map(s => ({ x: r3(s.c[0]), y: r3(s.c[1]), z: r3(s.c[2]) })),
    wheel: { radius: r3(fl.r), width: r3(fl.w), outside: r3(fl.hi[0] - fl.c[0]), inside: r3(fl.lo[0] - fl.c[0]) },
    steer: { at: st.at.map(r3), tilt: Math.round(st.tilt * 1e4) / 1e4, radius: r3(st.radius) },
    door: box(door),
    badges,
  };
  return { near, mid, far, extras, stats: { source: prims.reduce((a, p) => a + p.I.length / 3, 0), badges } };
}

const inBox = (c, b) => c[0] >= b[0] && c[0] <= b[1] && c[1] >= b[2] && c[1] <= b[3] && c[2] >= b[4] && c[2] <= b[5];

/** the steering wheel's middle, its column's direction (towards the driver: −z and up), its rim's radius; its triangles moved into its own frame */
function steerFrame(steer, cfg) {
  // the rim: the corners furthest out from the middle; its plane's normal by least squares (covariance's smallest axis)
  let c = [0, 0, 0], n = 0;
  for (const t of steer) for (const v of t.v) { c[0] += v.p[0]; c[1] += v.p[1]; c[2] += v.p[2]; n++; }
  c = c.map(x => x / n);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const t of steer) for (const v of t.v) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], v.p[a]); hi[a] = Math.max(hi[a], v.p[a]); }
  const centre = cfg.steer.centre ?? [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
  // (the column's tilt, given or measured: rad up from level; the rim's plane's normal is the corners' spread's narrowest way)
  let tilt = cfg.steer.tilt;
  if (tilt === undefined) {
    const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (const t of steer) for (const v of t.v) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) C[a][b] += (v.p[a] - centre[a]) * (v.p[b] - centre[b]);
    const e = smallestAxis(C);
    // (towards the driver: back and up)
    const s = e[2] > 0 ? -1 : 1;
    tilt = Math.atan2(e[1] * s, -e[2] * s);
  }
  const axis = [0, Math.sin(tilt), -Math.cos(tilt)];
  // the rim's radius: in the plane square to the axis, the furthest corners (the 95th percentile)
  const ds = [];
  for (const t of steer) for (const v of t.v) {
    const d = [v.p[0] - centre[0], v.p[1] - centre[1], v.p[2] - centre[2]];
    const along = d[0] * axis[0] + d[1] * axis[1] + d[2] * axis[2];
    ds.push(Math.hypot(d[0] - axis[0] * along, d[1] - axis[1] * along, d[2] - axis[2] * along));
  }
  ds.sort((a, b) => a - b);
  // (the rim's middle line: the outermost corners less half the rim's thickness)
  const radius = ds[Math.floor(ds.length * 0.985)] - (cfg.steer.tube ?? 0.016);
  // into its own frame: the rim in x-y, +z along the column towards the driver, x the car's x
  const zf = axis, xf = [1, 0, 0], yf = [zf[1] * xf[2] - zf[2] * xf[1], zf[2] * xf[0] - zf[0] * xf[2], zf[0] * xf[1] - zf[1] * xf[0]];
  for (const t of steer) for (const v of t.v) {
    const d = [v.p[0] - centre[0], v.p[1] - centre[1], v.p[2] - centre[2]];
    v.p = [d[0] * xf[0] + d[1] * xf[1] + d[2] * xf[2], d[0] * yf[0] + d[1] * yf[1] + d[2] * yf[2], d[0] * zf[0] + d[1] * zf[1] + d[2] * zf[2]];
    const m = v.n;
    v.n = [m[0] * xf[0] + m[1] * xf[1] + m[2] * xf[2], m[0] * yf[0] + m[1] * yf[1] + m[2] * yf[2], m[0] * zf[0] + m[1] * zf[1] + m[2] * zf[2]];
  }
  return { at: centre, axis, radius, tilt };
}

/** a symmetric 3×3 matrix's eigenvector with the smallest eigenvalue (Jacobi rotations) */
function smallestAxis(A) {
  const a = A.map(r => [...r]), V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let it = 0; it < 50; it++) {
    let p = 0, q = 1;
    for (const [i, j] of [[0, 1], [0, 2], [1, 2]]) if (Math.abs(a[i][j]) > Math.abs(a[p][q])) { p = i; q = j; }
    if (Math.abs(a[p][q]) < 1e-12) break;
    const th = 0.5 * Math.atan2(2 * a[p][q], a[q][q] - a[p][p]), c = Math.cos(th), s = Math.sin(th);
    for (let k = 0; k < 3; k++) { const x = a[k][p], y = a[k][q]; a[k][p] = c * x - s * y; a[k][q] = s * x + c * y; }
    for (let k = 0; k < 3; k++) { const x = a[p][k], y = a[q][k]; a[p][k] = c * x - s * y; a[q][k] = s * x + c * y; }
    for (let k = 0; k < 3; k++) { const x = V[k][p], y = V[k][q]; V[k][p] = c * x - s * y; V[k][q] = s * x + c * y; }
  }
  let m = 0;
  for (let i = 1; i < 3; i++) if (a[i][i] < a[m][m]) m = i;
  return [V[0][m], V[1][m], V[2][m]];
}

/**
 * The far level: first the careful simplifier; what its separate panels' open edges hold back then
 * goes by a sloppy pass (one that ignores how the triangles join), run on the paint, the glass and
 * the rest apart so that a corner's colour never lands on the wrong kind of face.
 */
function farLod(tris, target, label) {
  const first = simplify(tris, target, label + " (careful)", { prune: true, error: 0.1 });
  if (first.I.length / 3 <= target * 1.15) return first;
  const back = [];
  for (let t = 0; t < first.I.length; t += 3) {
    const v = [0, 1, 2].map(k => { const i = first.I[t + k]; return { p: first.P.slice(i * 3, i * 3 + 3), n: first.N.slice(i * 3, i * 3 + 3), col: first.C.slice(i * 3, i * 3 + 3) }; });
    const i0 = first.I[t];
    back.push({ v, part: first.F[i0 * 3], gloss: first.F[i0 * 3 + 1], glow: first.F[i0 * 3 + 2] });
  }
  const groups = [t => t.part === PART.PAINT, t => t.part === PART.GLASS, t => t.part !== PART.PAINT && t.part !== PART.GLASS];
  const out = { P: [], N: [], C: [], F: [], I: [] };
  for (const g of groups) {
    const these = back.filter(g);
    if (!these.length) continue;
    const share = Math.max(12, Math.round(target * these.length / back.length));
    const m = simplify(these, share, label + " part", { sloppy: 0.03 });
    const base = out.P.length / 3;
    out.P.push(...m.P); out.N.push(...m.N); out.C.push(...m.C); out.F.push(...m.F); out.I.push(...m.I.map(i => i + base));
  }
  console.log(`  ${label}: ${out.I.length / 3} triangles`);
  return out;
}

/**
 * Weld some triangles into an indexed mesh (corners in the same place with the same normal,
 * colour and face kind shared) and simplify it to about `target` triangles.
 */
export function simplify(tris, target, label, o = {}) {
  const map = new Map(), P = [], A = [], F = [], I = [];
  const q = (x, s) => Math.round(x * s);
  for (const t of tris) for (const v of t.v) {
    const key = `${q(v.p[0], 1e4)},${q(v.p[1], 1e4)},${q(v.p[2], 1e4)}|${q(v.n[0], 50)},${q(v.n[1], 50)},${q(v.n[2], 50)}|${q(v.col[0], 255)},${q(v.col[1], 255)},${q(v.col[2], 255)}|${t.part},${t.gloss},${t.glow}`;
    let i = map.get(key);
    if (i === undefined) {
      i = P.length / 3;
      map.set(key, i);
      P.push(...v.p);
      A.push(v.n[0] * 0.5, v.n[1] * 0.5, v.n[2] * 0.5, v.col[0], v.col[1], v.col[2], t.part === PART.GLASS ? 3 : t.part * 0.2);
      F.push(t.part, t.gloss, t.glow);
    }
    I.push(i);
  }
  const pos = Float32Array.from(P), attrs = Float32Array.from(A);
  let idx = Uint32Array.from(I);
  const before = idx.length / 3;
  if (before > target) {
    const flags = [...(o.prune ? ["Prune"] : []), ...(o.permissive ? ["Permissive"] : [])];
    if (o.sloppy) idx = MeshoptSimplifier.simplifySloppy(idx, pos, 3, null, target * 3, o.sloppy)[0];
    else idx = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, attrs, 7, [1, 1, 1, 1.5, 1.5, 1.5, 4], null, target * 3, o.error ?? 0.2, flags)[0];
  }
  // compact
  const remap = new Map(), pp = [], nn = [], cc = [], ff = [], ii = [];
  for (const i of idx) {
    let j = remap.get(i);
    if (j === undefined) {
      j = pp.length / 3;
      remap.set(i, j);
      pp.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      nn.push(attrs[i * 7] * 2, attrs[i * 7 + 1] * 2, attrs[i * 7 + 2] * 2);
      cc.push(attrs[i * 7 + 3], attrs[i * 7 + 4], attrs[i * 7 + 5]);
      ff.push(F[i * 3], F[i * 3 + 1], F[i * 3 + 2]);
    }
    ii.push(j);
  }
  console.log(`  ${label}: ${before} → ${ii.length / 3} triangles, ${pp.length / 3} corners`);
  return { P: pp, N: nn, C: cc, F: ff, I: ii };
}

/** The car's file: one mesh for each piece at each level (named "near.body", "mid.body", …), the numbers in the scene's extras. */
export async function writeCar(name, built) {
  const doc = new Document();
  doc.createBuffer();
  const scene = doc.createScene(name);
  const add = (n, m) => {
    const nv = m.P.length / 3;
    // (each corner: its normal, its linear colour (as glTF's COLOR_0 is), and its "fx": glow, gloss, what face it is (÷ 255), 0)
    const nor = new Float32Array(nv * 3), col = new Uint8Array(nv * 4), fx = new Uint8Array(nv * 4);
    for (let i = 0; i < nv; i++) {
      const l = Math.hypot(m.N[i * 3], m.N[i * 3 + 1], m.N[i * 3 + 2]) || 1;
      for (let a = 0; a < 3; a++) {
        nor[i * 3 + a] = m.N[i * 3 + a] / l;
        col[i * 4 + a] = Math.round(Math.max(0, Math.min(1, m.C[i * 3 + a])) * 255);
      }
      col[i * 4 + 3] = 255;
      fx[i * 4] = Math.round(Math.min(1, m.F[i * 3 + 2] * 0.5) * 255);
      fx[i * 4 + 1] = Math.round(Math.min(1, m.F[i * 3 + 1]) * 255);
      fx[i * 4 + 2] = m.F[i * 3];
    }
    const prim = doc.createPrimitive()
      .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(Float32Array.from(m.P)))
      .setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(nor))
      .setAttribute("COLOR_0", doc.createAccessor().setType("VEC4").setArray(col).setNormalized(true))
      .setAttribute("_FX", doc.createAccessor().setType("VEC4").setArray(fx))
      .setIndices(doc.createAccessor().setType("SCALAR").setArray(nv > 65535 ? Uint32Array.from(m.I) : Uint16Array.from(m.I)))
      .setMaterial(doc.createMaterial(n.replace(".", "-")));
    scene.addChild(doc.createNode(n).setMesh(doc.createMesh(n).addPrimitive(prim)));
    return m.I.length / 3;
  };
  const tris = {};
  for (const [piece, m] of Object.entries(built.near)) tris[`near.${piece}`] = add(`near.${piece}`, m);
  tris["mid.body"] = add("mid.body", built.mid);
  tris["far.body"] = add("far.body", built.far);
  scene.setExtras({ ...built.extras, triangles: tris });
  await MeshoptEncoder.ready;
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: "medium", quantizeNormal: 8 }));
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder });
  return { bin: await io.writeBinary(doc), tris };
}
