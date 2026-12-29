import type { Kit, Col } from "../../Kit";
import { cable, chair, cone, face, flat, gasCylinder, generator, pickup, suv, tube, waterTank, type V3 as V } from "../desert";
import { Cloth, type Piece } from "./cloth";
import { benches, rideBulbs, seeded, signBulbs, stringOf, stringsOf, type CampPlan, type Fire, type Thing } from "./plan";
import { dallah, flask, tent, tray } from "./tents";

/**
 * A winter camp, drawn from its plan (plan.ts): the fence and its gate, the tents and what's in them (tents.ts), the hearth
 * and its ring of chairs, the bulbs on their poles, and all that's stood about. The fire's flames, its smoke and
 * its light are the game's to draw (real/campFires.ts); here it's laid, with its embers.
 */
const POLE = "#7a8084", TIMBER = "#8f6f47", WIRE = "#1f1f22", SAND = "#c9b184", LIT = "#ffdc98";
const span = (r: () => number, a: number, b: number): number => a + (b - a) * r();
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** the sides of the plot as runs, the gate left out of the front */
export function fenceRuns(p: CampPlan): [number, number, number, number][] {
  const x = p.w / 2, z = p.d / 2, a = p.gate - p.gap / 2, b = p.gate + p.gap / 2;
  return [[x, z, x, -z], [x, -z, -x, -z], [-x, -z, -x, z], [-x, z, a, z], [b, z, x, z]];
}

function fence(k: Kit, c: Cloth, p: CampPlan, r: () => number): void {
  if (p.fence === "none") return;
  const high = p.fence === "tin" ? 2 : p.fence === "link" ? 1.9 : 1.75;
  for (const [ax, az, bx, bz] of fenceRuns(p)) {
    const L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L, nx = -dz, nz = dx;
    if (L < 0.5) continue;
    if (p.fence === "berm") { berm(k, ax, az, bx, bz, r); continue; }
    k.solid((ax + bx) / 2, (az + bz) / 2, Math.abs(bx - ax) + 0.16, Math.abs(bz - az) + 0.16, 0, high);
    const every = p.fence === "tin" ? 2.5 : 3, n = Math.max(1, Math.round(L / every)), lean: number[] = Array.from({ length: n + 1 }, () => span(r, -0.05, 0.05)), tall = Array.from({ length: n + 1 }, () => high + span(r, -0.07, 0.07));
    const at = (u: number, v: number): V => { const q = Math.min(n - 1e-6, u * n), i = Math.floor(q), t = q - i, off = mix(lean[i]!, lean[i + 1]!, t) * v, sag = p.fence === "tin" ? 0 : 0.1 * Math.sin(t * Math.PI) * v, y = (mix(tall[i]!, tall[i + 1]!, t) - sag) * v; const f = p.fence === "tin" ? 0 : 0.03 * Math.sin(u * L * 4 + v * 3); return [mix(ax, bx, u) + nx * (off + f), y, mix(az, bz, u) + nz * (off + f)]; };
    // (its outside is on the plot's right hand, going round it: the way its cloth faces)
    const step = p.fence === "tin" ? 1 : 1.4, parts = Math.ceil(L / step / 30);
    for (let q = 0; q < parts; q++) {
      const piece = (across: number): Piece => p.fence === "tin" ? { weave: "tin", dye: p.fenceDye, across } : p.fence === "net" ? { weave: "net", dye: p.fenceDye, across } : p.fence === "link" ? { weave: "link", across: across * 2, up: 2 } : { weave: "canvas", dye: p.fenceDye, across };
      const nu = Math.max(1, Math.round(n / parts) * (p.fence === "tin" ? 1 : 2)), ac = Math.max(1, Math.round(L / step / parts)), w = piece(ac);
      c.sheet({ ...w, both: p.fence !== "link" }, nu, p.fence === "tin" || p.fence === "link" ? 1 : 2, (u, v) => at((q + u) / parts, v));
    }
    c.put(p.fence === "link" ? 1 : 0, p.fence === "link" ? "camplink" : "camp");
    if (p.fence === "cloth") { c.sheet({ weave: "saduB", across: Math.min(31, Math.round(L / 1.4)), both: true }, n * 2, 1, (u, v) => { const a = at(u, 0.7 + v * 0.16); return [a[0] - nx * 0.02, a[1], a[2] - nz * 0.02]; }); c.put(1); }
    k.lod(1);
    for (let i = 0; i <= n; i++) {
      const a = at(i / n, 1), wood = p.fence === "net" || p.fence === "cloth", y = a[1] + (wood ? span(r, 0.05, 0.4) : 0.06), s = 0.06;
      tube(k, [mix(ax, bx, i / n) - nx * s, 0, mix(az, bz, i / n) - nz * s], [a[0] - nx * s, y, a[2] - nz * s], wood ? 0.075 : 0.06, wood ? TIMBER : POLE, 4);
    }
    if (p.fence === "link") for (const v of [1, 0.02]) tube(k, at(0, v), at(1, v), 0.045, POLE);
    else if (p.fence === "tin") { k.lod(2); for (const v of [0.22, 0.86]) { const a = at(0, v), b = at(1, v); tube(k, [a[0] - nx * 0.05, a[1], a[2] - nz * 0.05], [b[0] - nx * 0.05, b[1], b[2] - nz * 0.05], 0.06, TIMBER, 4); } }
  }
  // the gate: its posts, and its two leaves stood open
  if (p.fence === "berm") return;
  for (const s of [-1, 1]) {
    const x = p.gate + s * p.gap / 2, h = p.kind === "hire" ? 3.6 : high + 0.45;
    k.lod(1);
    k.box(x, 0, p.d / 2, 0.14, h, 0.14, p.fence === "tin" || p.fence === "link" ? POLE : TIMBER); k.solid(x, p.d / 2, 0.16, 0.16, 0, h);
    const a = span(r, 0.15, 0.5), w = p.gap / 2 - 0.15, ex = x + s * Math.sin(a) * w * 0.5, ez = p.d / 2 - Math.cos(a) * w;
    if (p.fence === "link") c.quad({ weave: "link", across: 2, up: 2 }, [x, 0.12, p.d / 2], [ex, 0.12, ez], [ex, high, ez], [x, high, p.d / 2]);
    else c.quad({ weave: p.fence === "net" ? "net" : p.fence === "cloth" ? "canvas" : "tin", dye: p.fenceDye, across: 2, both: true }, [x, 0.12, p.d / 2], [ex, 0.12, ez], [ex, high, ez], [x, high, p.d / 2]);
    c.put(1, p.fence === "link" ? "camplink" : "camp");
    for (const y of [0.12, high]) tube(k, [x, y, p.d / 2], [ex, y, ez], 0.05, POLE, 4);
    tube(k, [ex, 0.05, ez], [ex, high, ez], 0.05, POLE, 4); tube(k, [x, 0.12, p.d / 2], [ex, high, ez], 0.035, POLE);
    k.solid((x + ex) / 2, (p.d / 2 + ez) / 2, 0.1, w, 0, high, -s * a * 0.5);
  }
}

/** a bank of sand pushed up by a loader: soft-topped, never level */
function berm(k: Kit, ax: number, az: number, bx: number, bz: number, r: () => number): void {
  const L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L, nx = -dz, nz = dx, n = Math.max(3, Math.round(L / 1.8)), rows = [-1.9, -1.15, -0.45, 0.05, 0.6, 1.25, 1.95], prof = [-0.12, 0.42, 0.93, 1.05, 0.9, 0.4, -0.12];
  const bump = Array.from({ length: n + 1 }, () => [span(r, 0.74, 1.14), span(r, -0.3, 0.3)] as const), pos: number[] = [], nor: number[] = [], col: number[] = [], fx: number[] = [], idx: number[] = [], P: V[][] = [];
  for (let i = 0; i <= n; i++) {
    const [h, o] = bump[i]!, t = i / n, end = Math.min(1, Math.min(t, 1 - t) * n * 0.55 + 0.12), wide = 0.65 + 0.35 * end;
    P.push(rows.map((q, j) => [mix(ax, bx, t) + nx * (q * wide + o * 0.6), prof[j]! * (prof[j]! > 0 ? h * end : 1), mix(az, bz, t) + nz * (q * wide + o * 0.6)] as V));
  }
  const c = [0.58, 0.44, 0.255] as const;
  for (let i = 0; i <= n; i++) for (let j = 0; j < rows.length; j++) {
    const a = P[i]![j]!, l = P[Math.max(0, i - 1)]![j]!, q = P[Math.min(n, i + 1)]![j]!, d = P[i]![Math.max(0, j - 1)]!, u = P[i]![Math.min(rows.length - 1, j + 1)]!;
    const x1 = q[0] - l[0], y1 = q[1] - l[1], z1 = q[2] - l[2], x2 = u[0] - d[0], y2 = u[1] - d[1], z2 = u[2] - d[2];
    let x = y1 * z2 - z1 * y2, y = z1 * x2 - x1 * z2, z = x1 * y2 - y1 * x2; const g = (y < 0 ? -1 : 1) / (Math.hypot(x, y, z) || 1); x *= g; y *= g; z *= g;
    const m = 0.92 + 0.16 * bump[i]![0] * (j === 3 ? 1.03 : 0.96) - 0.08;
    pos.push(...a); nor.push(x, y, z); col.push(c[0] * m, c[1] * m, c[2] * m); fx.push(0, 0);
  }
  const w = rows.length;
  for (let i = 0; i < n; i++) for (let j = 0; j + 1 < w; j++) { const a = i * w + j, b = a + w; idx.push(a, a + 1, b + 1, a, b + 1, b); }
  // (the way it's wound: up)
  const A = P[0]![2]!, B = P[1]![2]!, C = P[0]![3]!, up = (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]);
  if (up > 0) for (let i = 0; i < idx.length; i += 3) { const q = idx[i + 1]!; idx[i + 1] = idx[i + 2]!; idx[i + 2] = q; }
  k.lod(0); k.mesh(pos, nor, col, fx, idx, "sand");
  for (const [q, h] of [[2.6, 0.3], [1.7, 0.6], [0.9, 0.9]] as const) k.solid((ax + bx) / 2, (az + bz) / 2, Math.abs(bx - ax) + q * Math.abs(nx) , Math.abs(bz - az) + q * Math.abs(nz), 0, h);
}

/** where the fire's laid: its ring, the ash, the logs across it, embers under them */
export function hearth(k: Kit, f: Fire, seed: number): void {
  const r = seeded(seed + 3), R = f.r;
  k.place(f.x, 0, f.z, 0, () => {
    k.lod(1);
    let y = 0.05;
    if (f.kind === "bricks") {
      const n = Math.round(R * 6.28 / 0.225);
      for (let row = 0; row < 3; row++) for (let i = 0; i < n; i++) {
        if (row === 2 && r() < 0.12) continue;
        const a = ((i + (row & 1) * 0.5) / n) * 6.283, q = R + span(r, -0.012, 0.012);
        k.box(Math.sin(a) * q, row * 0.098, Math.cos(a) * q, 0.2, 0.09, 0.1, ["#a4583c", "#94492f", "#b56a48", "#8a4a38", "#7a4434"][Math.floor(r() * 5)]!, { yaw: a, grain: undefined });
      }
      k.cyl(0, 0, 0, R - 0.03, 0.12, "#4a4038", { seg: 14, smooth: false }); y = 0.12;
    } else if (f.kind === "stones") {
      const n = Math.round(R * 6.28 / 0.36);
      for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + span(r, -0.05, 0.05), s = span(r, 0.15, 0.23); k.prop("rock", Math.sin(a) * R, 0, Math.cos(a) * R, r() * 6, [s * 2, 0, s * 1.8], Math.floor(r() * 1e5), () => k.ball(Math.sin(a) * R, s * 0.3, Math.cos(a) * R, s, ["#a89272", "#8f7c60", "#b7a383"][i % 3]!, { seg: 5, squash: 0.75 })); }
      k.cyl(0, 0, 0, R - 0.05, 0.05, "#4d443a", { seg: 12, smooth: false });
    } else if (f.kind === "drum") {
      // half an oil drum on its side, on legs, let to rust
      k.place(0, 0.34, 0, 0.3, () => {
        const n = 7, q = 0.3, L = 0.92;
        for (let i = 0; i < n; i++) { const a0 = Math.PI + (i / n) * Math.PI, a1 = Math.PI + ((i + 1) / n) * Math.PI; k.quad([-L / 2, q + Math.sin(a0) * q, Math.cos(a0) * q], [L / 2, q + Math.sin(a0) * q, Math.cos(a0) * q], [L / 2, q + Math.sin(a1) * q, Math.cos(a1) * q], [-L / 2, q + Math.sin(a1) * q, Math.cos(a1) * q], i & 1 ? "#6d4430" : "#7c4f36", { both: true }); }
        for (const s of [-1, 1]) for (let i = 1; i < n; i++) { const a0 = Math.PI + (i / n) * Math.PI, a1 = Math.PI + ((i + 1) / n) * Math.PI; k.tri([s * L / 2, q, -q], [s * L / 2, q + Math.sin(a0) * q, Math.cos(a0) * q], [s * L / 2, q + Math.sin(a1) * q, Math.cos(a1) * q], "#6a4330", { both: true }); }
        for (const a of [-1, 1]) for (const b of [-1, 1]) tube(k, [a * 0.38, 0.1, b * 0.16], [a * 0.42, -0.34, b * 0.28], 0.04, "#4a4644", 4);
        flat(k, 0, q * 0.62, 0, L - 0.06, q * 1.7, "#4a4038");
      });
      y = 0.54;
    } else {
      cone(k, 0, 0.012, 0, R + 0.25, 0, "#8f7a58", 14); cone(k, 0, 0.02, 0, R, 0.03, "#463d34", 14);
      for (let i = 0; i < 9; i++) { const a = r() * 6.28; k.ball(Math.sin(a) * (R + 0.2), 0.02, Math.cos(a) * (R + 0.2), span(r, 0.08, 0.16), SAND, { seg: 5, squash: 0.5 }); }
    }
    // the logs, leant in on each other; the coals under them
    const s = f.kind === "drum" ? 0.55 : Math.min(1, R / 0.8);
    k.lod(2);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283 + span(r, -0.2, 0.2), q = 0.44 * s; tube(k, [Math.sin(a) * q, y + 0.02, Math.cos(a) * q], [Math.sin(a + 2.7) * 0.1 * s, y + 0.3 * s, Math.cos(a + 2.7) * 0.1 * s], 0.085 * s, i % 3 === 0 ? "#2a211c" : "#4c3626", 5); }
    for (let i = 0; i < 26; i++) { const a = r() * 6.28, q = Math.sqrt(r()) * 0.46 * s, g = span(r, 0.035, 0.075); k.box(Math.sin(a) * q, y, Math.cos(a) * q, g * 1.4, g, g, r() < 0.62 ? "#ff5214" : "#3d3632", { yaw: r() * 3, always: r() < 0.62 ? 0.4 + 0.35 * r() : undefined }); }
    k.lod(1); cone(k, 0, y + 0.005, 0, 0.42 * s, 0.05, "#e8480e", 8, { always: 0.3 });
    if (f.kind !== "drum") k.solid(0, 0, R * 1.7, R * 1.7, 0, 0.3); else k.solid(0, 0, 1, 0.7, 0, 0.94, 0.3);
    // a kettle by it, black from use
    k.lod(2); dallah(k, R * 0.6, f.kind === "bricks" ? 0.3 : y, R * 0.62, 0.34, 2.2, "#3c3a3a");
  });
  k.sound("fire", f.x, 0.4, f.z);
}

function woodPile(k: Kit, r: () => number): void {
  k.lod(1); k.box(0, 0, 0, 1.6, 0.36, 0.7, "#5d4531");
  k.lod(2);
  for (let i = 0; i < 26; i++) { const y = 0.06 + Math.floor(i / 7) * 0.13, z = ((i % 7) - 3) * 0.13 + (Math.floor(i / 7) & 1) * 0.06, L = span(r, 0.75, 1), x = span(r, -0.12, 0.12); tube(k, [x - L, y + span(r, -0.02, 0.02), z], [x + L, y, z + span(r, -0.05, 0.05)], span(r, 0.09, 0.14), ["#7a5b3e", "#6a4c33", "#8a6a48", "#5a4230"][i & 3]!, 5); }
  tube(k, [1.15, 0, 0.3], [0.8, 0.62, 0.36], 0.035, "#a5814f", 5); k.box(0.77, 0.6, 0.36, 0.05, 0.1, 0.2, "#6c7276", { gloss: 0.5 });
  k.solid(0, 0, 1.9, 0.8, 0, 0.5);
}

function toilets(k: Kit, c: Cloth, t: Thing): void {
  const n = t.n ?? 1, w = n * 1.25;
  // (panelled cabins up on blocks, a step to each door, a basin on the end)
  const P: Piece = { weave: "panel", dye: t.dye, across: Math.max(1, Math.round(w)) }, y0 = 0.22, y1 = 2.5, W = w / 2, D = 0.68;
  c.quad(P, [-W, y0, D], [W, y0, D], [W, y1, D], [-W, y1, D]); c.quad(P, [W, y0, -D], [-W, y0, -D], [-W, y1, -D], [W, y1, -D]);
  c.quad({ ...P, across: 1 }, [W, y0, D], [W, y0, -D], [W, y1, -D], [W, y1, D]); c.quad({ ...P, across: 1 }, [-W, y0, -D], [-W, y0, D], [-W, y1, D], [-W, y1, -D]); c.put(0);
  k.lod(0); k.box(0, y1, 0, w + 0.2, 0.07, D * 2 + 0.2, "#d9dad6");
  k.lod(1);
  for (let i = 0; i < n; i++) { const x = (i + 0.5) * 1.25 - W; k.box(x, y0, D + 0.01, 0.74, 1.98, 0.04, "#f1efe8"); k.box(x, 0, D + 0.3, 0.8, 0.14, 0.4, "#a7a39a"); k.box(x, 2.24, D + 0.03, 0.2, 0.12, 0.06, LIT, { night: 0.9 }); }
  k.lod(2);
  for (let i = 0; i < n; i++) { const x = (i + 0.5) * 1.25 - W; k.cyl(x + 0.28, 1.18, D + 0.06, 0.02, 0.09, "#8d9498", { seg: 5, gloss: 0.5 }); face(k, x, 1.8, D + 0.036, 0.3, 0.16, "#8fa3a8"); }
  for (const x of [-W + 0.15, W - 0.15]) for (const z of [-0.5, 0.5]) k.box(x, 0, z, 0.3, y0, 0.25, "#9b968b");
  k.box(W + 0.36, 0.72, 0, 0.5, 0.16, 0.42, "#eceae4", { gloss: 0.4 }); tube(k, [W + 0.36, 0, 0], [W + 0.36, 0.72, 0], 0.08, POLE, 5); tube(k, [W + 0.12, 0.95, 0], [W + 0.3, 1.02, 0], 0.03, "#b9bfc3", 4);
  k.solid(0, 0, w, D * 2, 0, y1);
}

function volley(k: Kit, w: number): void {
  k.lod(1);
  for (const s of [-1, 1]) { tube(k, [s * w / 2, 0, 0], [s * w / 2, 2.5, 0], 0.08, POLE, 5); k.solid(s * w / 2, 0, 0.1, 0.1, 0, 2.5); k.cyl(s * w / 2, 0, 0, 0.27, 0.2, "#2b2a2c", { seg: 9 }); }
  for (const y of [2.42, 1.45]) cable(k, [-w / 2, y, 0], [w / 2, y, 0], 0.07, 6, 0.035, "#f4f1e8");
  k.lod(2);
  for (let i = 1; i < w * 4; i++) { const x = -w / 2 + i / 4, d = 0.07 * 4 * (i / (w * 4)) * (1 - i / (w * 4)); tube(k, [x, 1.45 - d, 0], [x, 2.42 - d, 0], 0.012, "#d9d6cc"); }
  for (let j = 1; j < 5; j++) cable(k, [-w / 2, 1.45 + j * 0.194, 0], [w / 2, 1.45 + j * 0.194, 0], 0.07, 6, 0.012, "#d9d6cc");
  for (const s of [-1, 1]) for (const z of [-1.4, 1.4]) tube(k, [s * w / 2, 2.45, 0], [s * (w / 2 + 1), 0, z], 0.02, "#cfc3a4");
  // its lines: tape pegged down on the sand
  for (const s of [-1, 1]) { flat(k, 0, 0.015, s * w * 0.72, w, 0.05, "#e9e6dc"); flat(k, s * w / 2, 0.015, 0, 0.05, w * 1.44, "#e9e6dc"); }
  k.ball(w * 0.3, 0.1, w * 0.4, 0.105, "#f0d255", { seg: 8 });
}

function goals(k: Kit, w: number): void {
  k.lod(1);
  for (const s of [-1, 1]) for (const z of [-1.5, 1.5]) { tube(k, [s * w / 2, 0, z], [s * w / 2, 2, z], 0.075, "#f4f1e8", 5); tube(k, [s * w / 2, 2, z], [s * (w / 2 + 0.9), 0, z], 0.05, "#e2dfd6", 4); }
  for (const s of [-1, 1]) { tube(k, [s * w / 2, 2, -1.54], [s * w / 2, 2, 1.54], 0.075, "#f4f1e8", 5); tube(k, [s * (w / 2 + 0.9), 0.03, -1.5], [s * (w / 2 + 0.9), 0.03, 1.5], 0.05, "#e2dfd6", 4); }
  k.lod(2);
  for (const s of [-1, 1]) for (let i = 1; i < 12; i++) { const z = -1.5 + i * 0.25; tube(k, [s * w / 2, 2, z], [s * (w / 2 + 0.9), 0.03, z], 0.01, "#d9d6cc"); if (i < 9) { const t = i / 9; tube(k, [s * (w / 2 + 0.9 * t), 2 - 1.97 * t, -1.5], [s * (w / 2 + 0.9 * t), 2 - 1.97 * t, 1.5], 0.01, "#d9d6cc"); } }
  k.ball(0.4, 0.11, 0.5, 0.11, "#f2f0ea", { seg: 8 });
}

function swings(k: Kit): void {
  k.lod(1);
  const bar = "#c2452f";
  for (const s of [-1, 1]) { for (const z of [-0.95, 0.95]) tube(k, [s * 1.7, 2.25, 0], [s * 1.95, 0, z], 0.07, s > 0 ? "#2f6f9a" : "#d8a52f", 5); k.solid(s * 1.85, 0, 0.3, 1.9, 0, 1.2); }
  tube(k, [-1.75, 2.25, 0], [1.75, 2.25, 0], 0.08, bar, 6);
  k.lod(2);
  for (const [x, a] of [[-0.85, 0.12], [0.05, -0.2], [0.95, 0.03]] as const) { const y = 2.25 - Math.cos(a) * 1.75, z = Math.sin(a) * 1.75; for (const q of [-0.2, 0.2]) tube(k, [x + q, 2.22, 0], [x + q, y, z], 0.018, "#6f7478"); k.box(x, y - 0.03, z, 0.46, 0.04, 0.2, "#2b2a2c"); }
}
function slide(k: Kit): void {
  k.lod(1);
  for (const s of [-1, 1]) { tube(k, [s * 0.26, 0, -1.25], [s * 0.26, 2.05, -0.6], 0.06, "#2f6f9a", 5); }
  for (let i = 1; i < 6; i++) { const t = i / 6; tube(k, [-0.26, t * 1.45, -1.25 + t * 0.46], [0.26, t * 1.45, -1.25 + t * 0.46], 0.045, "#2f6f9a", 4); }
  k.box(0, 1.42, -0.55, 0.6, 0.05, 0.5, "#d8a52f");
  const at = (t: number): [number, number] => [1.44 * (1 - t) ** 1.25 + 0.16, -0.3 + 2.3 * t];
  for (let i = 0; i < 6; i++) { const [y0, z0] = at(i / 6), [y1, z1] = at((i + 1) / 6); k.quad([-0.25, y1, z1], [0.25, y1, z1], [0.25, y0, z0], [-0.25, y0, z0], "#d23b2c", { both: true, gloss: 0.4 }); for (const s of [-1, 1]) k.quad([s * 0.25, y0, z0], [s * 0.25, y1, z1], [s * 0.27, y1 + 0.14, z1], [s * 0.27, y0 + 0.14, z0], "#d23b2c", { both: true, gloss: 0.4 }); }
  k.solid(0, 0.35, 0.6, 3.1, 0, 0.9);
}
function trampoline(k: Kit): void {
  const R = 1.55, n = 12;
  k.lod(1);
  k.cyl(0, 0.62, 0, R - 0.25, 0.012, "#1d1d20", { seg: 20 });
  for (let i = 0; i < n * 2; i++) { const a = (i / n / 2) * 6.283, b = ((i + 1) / n / 2) * 6.283; k.quad([Math.sin(a) * R, 0.64, Math.cos(a) * R], [Math.sin(b) * R, 0.64, Math.cos(b) * R], [Math.sin(b) * (R - 0.27), 0.645, Math.cos(b) * (R - 0.27)], [Math.sin(a) * (R - 0.27), 0.645, Math.cos(a) * (R - 0.27)], i & 2 ? "#2f7fb5" : "#3f9a5a"); }
  for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; tube(k, [Math.sin(a) * R, 0, Math.cos(a) * R], [Math.sin(a) * R, 2.3, Math.cos(a) * R], 0.05, "#8d9498", 5); }
  k.lod(2);
  for (let i = 0; i < 48; i++) { const a = (i / 48) * 6.283; tube(k, [Math.sin(a) * R, 0.7, Math.cos(a) * R], [Math.sin(a) * R, 2.25, Math.cos(a) * R], 0.009, "#2b2a2c"); }
  for (const y of [0.7, 1.2, 1.7, 2.25]) for (let i = 0; i < 18; i++) { const a = (i / 18) * 6.283, b = ((i + 1) / 18) * 6.283; tube(k, [Math.sin(a) * R, y, Math.cos(a) * R], [Math.sin(b) * R, y, Math.cos(b) * R], y > 2 ? 0.03 : 0.01, "#2b2a2c"); }
  k.solid(0, 0, R * 1.6, R * 1.6, 0, 0.62);
}
function grill(k: Kit, n: number, r: () => number): void {
  for (let i = 0; i < n; i++) k.place(i * 1.35, 0, span(r, -0.2, 0.2), span(r, -0.15, 0.15), () => {
    k.lod(1);
    for (const s of [-1, 1]) { k.box(0, 0.72, s * 0.19, 1.05, 0.16, 0.02, "#6a4a38"); k.box(s * 0.52, 0.72, 0, 0.02, 0.16, 0.38, "#6a4a38"); for (const z of [-0.17, 0.17]) tube(k, [s * 0.48, 0, z * 1.2], [s * 0.48, 0.74, z], 0.03, "#4a3a32", 4); }
    k.box(0, 0.73, 0, 1.02, 0.07, 0.36, "#38302b");
    k.lod(2);
    for (let j = 0; j < 14; j++) k.box(span(r, -0.45, 0.45), 0.8, span(r, -0.13, 0.13), 0.05, 0.03, 0.04, j & 1 ? "#ff5a18" : "#55504c", { yaw: r() * 3, always: j & 1 ? 0.35 : undefined });
    for (let j = 0; j < 7; j++) { const x = -0.4 + j * 0.13; tube(k, [x, 0.895, -0.27], [x, 0.895, 0.27], 0.008, "#b9bfc3"); for (let q = 0; q < 5; q++) k.box(x, 0.875, -0.13 + q * 0.065, 0.036, 0.034, 0.05, ["#7a3a22", "#8f4a28", "#5f2c1a"][(j + q) % 3]!); }
  });
  k.solid((n - 1) * 0.67, 0, n * 1.2, 0.5, 0, 0.9);
}
function dish(k: Kit): void {
  k.lod(1);
  tube(k, [0, 0, 0], [0, 0.9, 0], 0.06, POLE, 5);
  k.place(0, 1.05, 0.05, 0, () => { const n = 14, R = 0.45, y = (q: number, a: number) => Math.cos(a) * q * R * 0.86, z = (q: number, a: number) => q * q * 0.12 - Math.cos(a) * q * R * 0.5; for (const [q0, q1] of [[0, 0.55], [0.55, 1]] as const) for (let i = 0; i < n; i++) { const a = i / n * 6.283, b = (i + 1) / n * 6.283, P = (q: number, t: number): V => [Math.sin(t) * q * R, y(q, t), z(q, t)]; k.quad(P(q0, a), P(q1, a), P(q1, b), P(q0, b), "#d5d6d2", { both: true }); } tube(k, [0, -0.36, 0.3], [0, 0.02, 0.62], 0.025, POLE); k.box(0, 0, 0.6, 0.07, 0.07, 0.1, "#e9e6dc"); });
  k.solid(0, 0, 0.3, 0.3, 0, 1.2);
}
function cabin(k: Kit, c: Cloth, w: number, d: number): void {
  const W = w / 2, D = d / 2, y0 = 0.3, y1 = 2.85, P: Piece = { weave: "panel", dye: "white", across: Math.round(w / 1.2) };
  c.quad(P, [-W, y0, D], [W, y0, D], [W, y1, D], [-W, y1, D]); c.quad(P, [W, y0, -D], [-W, y0, -D], [-W, y1, -D], [W, y1, -D]);
  c.quad({ ...P, across: 2 }, [W, y0, D], [W, y0, -D], [W, y1, -D], [W, y1, D]); c.quad({ ...P, across: 2 }, [-W, y0, -D], [-W, y0, D], [-W, y1, D], [-W, y1, -D]); c.put(0);
  k.lod(0); k.box(0, y1, 0, w + 0.24, 0.12, d + 0.24, "#c9cbc6"); k.box(0, y0 - 0.14, 0, w, 0.14, d, "#565a5c");
  k.lod(1);
  k.box(-W * 0.45, y0, D + 0.01, 0.86, 2.05, 0.05, "#7d5b3c"); k.box(W * 0.4, 1.3, D + 0.01, 1.1, 0.8, 0.05, "#fff0cc", { night: 0.55, gloss: 0.3 }); k.box(-W * 0.45, 2.45, D + 0.05, 0.3, 0.12, 0.1, LIT, { night: 0.95 });
  k.box(W - 0.5, 2.05, -D - 0.2, 0.8, 0.5, 0.4, "#e2e2dd");
  k.lod(2);
  for (let i = 0; i < 2; i++) k.box(-W * 0.45, i * 0.15, D + 0.62 - i * 0.3, 1.1, 0.15, 0.32, "#a7a39a");
  for (const x of [-W + 0.3, 0, W - 0.3]) for (const z of [-D + 0.2, D - 0.2]) k.box(x, 0, z, 0.4, y0 - 0.14, 0.3, "#9b968b");
  for (const s of [-1, 0, 1]) k.box(W * 0.4 + s * 0.36, 1.3, D + 0.045, 0.03, 0.8, 0.02, "#d9d9d4");
  k.solid(0, 0, w, d, 0, y1 + 0.1);
}
function floodlight(k: Kit): void {
  k.lod(1);
  tube(k, [0, 0, 0], [0, 6.4, 0], 0.11, POLE, 6); k.box(0, 6.3, 0, 1.2, 0.07, 0.07, POLE);
  for (const s of [-1, 1]) k.box(s * 0.42, 6.36, 0.12, 0.5, 0.36, 0.14, "#fff3d8", { night: 1 });
  k.solid(0, 0, 0.16, 0.16, 0, 6);
}

function put(k: Kit, c: Cloth, p: CampPlan, t: Thing, r: () => number, lamps?: [number, number, number][] | null): void {
  k.place(t.x, 0, t.z, t.yaw, () => {
    c.lamps = [];
    if (t.what === "tank") for (let i = 0; i < (t.n ?? 1); i++) k.place(0, 0, i * 2.9, 0, () => waterTank(k, 1.05, 1.6, 2.4, i ? "#2f3338" : "#e9e6dc"));
    else if (t.what === "toilets") toilets(k, c, t);
    else if (t.what === "generator") generator(k, ["#c9a53a", "#3f6b8c", "#8d9498", "#4f7a4c"][Math.floor(r() * 4)]!);
    else if (t.what === "wood") woodPile(k, r);
    else if (t.what === "net") volley(k, t.w ?? 8);
    else if (t.what === "goals") goals(k, t.w ?? 9);
    else if (t.what === "swings") swings(k);
    else if (t.what === "slide") slide(k);
    else if (t.what === "trampoline") trampoline(k);
    else if (t.what === "grill") grill(k, t.n ?? 1, r);
    else if (t.what === "dish") { dish(k); k.place(0.95, 0, 0.3, -0.5, () => dish(k)); }
    else if (t.what === "cabin") { cabin(k, c, t.w ?? 5, t.d ?? 2.5); k.lampLight(lamps, 0, 2.5, (t.d ?? 2.5) / 2 + 0.3); }
    else if (t.what === "floodlight") { floodlight(k); k.lampLight(lamps, 0, 6.2, 0.4); }
    else if (t.what === "flag") { k.flag(0, 0, 0, 7.5); k.solid(0, 0, 0.12, 0.12, 0, 7); }
    else if (t.what === "gas") for (let i = 0; i < 3; i++) k.place(i * 0.4, 0, (i & 1) * 0.25, 0, () => gasCylinder(k));
    else if (t.what === "jugs") {
      // a table with the water, the cool box and what's for tea
      k.lod(1); k.box(0, 0.7, 0, 1.5, 0.04, 0.7, "#e6e3da"); k.solid(0, 0, 1.5, 0.7, 0, 0.74);
      k.lod(2); for (const a of [-1, 1]) for (const b of [-1, 1]) tube(k, [a * 0.68, 0, b * 0.3], [a * 0.66, 0.7, b * 0.28], 0.03, "#9aa0a4");
      k.cyl(-0.45, 0.74, 0, 0.17, 0.42, "#d8662c", { seg: 12, top: 0.18, gloss: 0.3 }); k.cyl(-0.45, 1.16, 0, 0.185, 0.05, "#efece2", { seg: 12 }); k.box(-0.45, 0.8, 0.19, 0.05, 0.05, 0.05, "#efece2");
      flask(k, -0.12, 0.74, 0.12, "#2f6f9a"); flask(k, 0.06, 0.74, -0.1, "#c9ccd0"); tray(k, 0.42, 0, 0.74, 7, p.seed + 5);
      k.box(0.2, 0, 1, 0.75, 0.42, 0.42, "#2f6ea5", { gloss: 0.3 }); k.box(0.2, 0.42, 1, 0.77, 0.07, 0.44, "#f0eee6", { gloss: 0.3 });
    } else if (t.what === "line") {
      const w = t.w ?? 5; k.lod(2); for (const s of [-1, 1]) tube(k, [s * w / 2, 0, 0], [s * w / 2, 1.8, 0], 0.06, TIMBER, 4); cable(k, [-w / 2, 1.75, 0], [w / 2, 1.75, 0], 0.1, 6, 0.012, "#e9e6dc");
      for (let i = 0; i < 6; i++) { const x = -w / 2 + 0.6 + i * (w - 1.2) / 5, hh = span(r, 0.5, 1.05), y = 1.66, ww = span(r, 0.35, 0.6); c.sheet({ weave: i % 3 === 0 ? "stripes" : "canvas", dye: (["plain", "white", "sky", "plain", "cream", "wine"] as const)[i], both: true }, 3, 2, (u, v) => [x + (u - 0.5) * ww, y - (1 - v) * hh, 0.05 * Math.sin(u * 7 + i) * (1 - v)]); } c.put(2);
    } else if (t.what === "rides") rides(k, c, t, p, r, lamps); else if (t.what === "sign") sign(k, c, p);
    else if (t.what === "tyres") { k.lod(2); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) k.place(s * (t.w! / 2 + 0.1), 0, -1 - i * 0.95, 0, () => k.cyl(0, -0.02, 0, 0.36, 0.2, "#26262a", { axis: "x", seg: 10 })); }
    else if (t.what === "mat") { c.rug({ weave: "mat", dye: "red", across: 5, up: 5 }, 0, 0.012, 0, t.w!, t.d!, 0.1, 4, 4); c.rug({ weave: "stripes", across: 2, up: 1 }, -t.w! * 0.3, 0.022, -0.6, 2.7, 1.8, 1.45, 2, 2); c.rug({ weave: "kilim", across: 2, up: 1 }, t.w! * 0.3, 0.022, 0.4, 2.7, 1.8, 1.7, 2, 2); c.put(1); }
    else if (t.what === "trailer") {
      k.lod(1); k.box(0, 0.46, 0, 1.7, 0.08, 2.7, "#7c8286"); for (const s of [-1, 1]) { k.box(s * 0.85, 0.54, 0, 0.05, 0.28, 2.7, "#8f9599"); k.cyl(s * 0.98 - 0.09, 0.3, -0.2, 0.3, 0.18, "#26262a", { axis: "x", seg: 10 }); }
      k.box(0, 0.54, -1.35, 1.7, 0.28, 0.05, "#8f9599"); for (const s of [-1, 1]) tube(k, [s * 0.6, 0.48, 1.35], [0, 0.42, 2.5], 0.07, "#7c8286", 4); tube(k, [0, 0, 2.3], [0, 0.45, 2.3], 0.05, "#5a5f62", 4);
      k.lod(2); for (let i = 0; i < 4; i++) k.box(span(r, -0.5, 0.5), 0.54, span(r, -1, 1), 0.5, 0.3, 0.4, ["#2f6ea5", "#8a6a48", "#d9d0b8", "#4a4a4e"][i]!, { yaw: r() });
      k.solid(0, 0, 1.9, 2.7, 0, 0.85);
    }
  });
}

/** where its buggies and quads are hired: a table under a bit of canvas, a board, helmets, fuel; and behind the row of them old tyres and a line of pennants and bulbs */
function rides(k: Kit, c: Cloth, t: Thing, p: CampPlan, r: () => number, lamps?: [number, number, number][] | null): void {
  const s = t.n ?? 1, W = t.w!, end = s * W;
  k.lod(1);
  // the canvas over the table, on four poles, and its ropes
  for (const x of [-1.15, 1.15]) for (const z of [-1.05, 1.05]) { const y = z > 0 ? 2.45 : 2.2; tube(k, [x, 0, z], [x, y, z], 0.06, TIMBER, 5); k.solid(x, z, 0.1, 0.1, 0, y); }
  c.sheet({ weave: "canvas", dye: "white", across: 2, up: 2, both: true }, 4, 4, (u, v) => [(u - 0.5) * 2.6, 2.2 + 0.27 * v - 0.12 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI), (v - 0.5) * 2.4]);
  c.sheet({ weave: "saduA", across: 3, both: true, glow: 0.2 }, 4, 1, (u, v) => [(u - 0.5) * 2.6, 2.27 + 0.2 * v, 1.2]);
  c.put(1);
  // the table, its cloth, the cash box, two helmets, a flask
  c.block({ weave: "saduB", across: 2, up: 1 }, 0, 0, -0.1, 1.5, 0.76, 0.62, 0, 0.01); c.put(1);
  k.lod(2);
  k.box(-0.5, 0.77, -0.12, 0.3, 0.13, 0.22, "#3d5a45"); k.cyl(0.05, 0.77, -0.2, 0.05, 0.24, "#a8262a", { seg: 9 });
  for (const [x, z, col] of [[0.32, -0.12, "#e8e4da"], [0.58, -0.02, "#1f2226"]] as const) { k.ball(x, 0.9, z, 0.135, col, { seg: 10 }); k.box(x, 0.86, z + 0.09, 0.19, 0.09, 0.09, "#0f1012"); }
  k.solid(0, -0.1, 1.5, 0.62, 0, 0.78);
  k.place(-s * 0.1, 0, -0.85, 0.2, () => chair(k));
  for (let i = 0; i < 3; i++) k.box(-s * 1.0 + s * i * 0.24, 0, -0.75, 0.18, 0.46, 0.34, i === 1 ? "#4d5a34" : "#a5241c", { yaw: span(r, -0.12, 0.12) });
  // the board: what's for hire
  k.lod(1);
  const bx = -s * 1.95;
  for (const e of [-1, 1]) tube(k, [bx + e * 0.62, 0, 0.55], [bx + e * 0.62, 1.95, 0.4], 0.055, TIMBER, 5);
  k.sign(bx, 0.95, 0.53, 1.5, 0.92, { ar: "تأجير بقيات وكوادات", en: "Buggies & quads for hire", style: "shop" }, { double: true, night: 0.35 });
  k.solid(bx, 0.47, 1.4, 0.16, 0, 1.95);
  // behind the row: tyres sunk in the sand, a line between two posts with pennants and bulbs on it
  k.lod(2);
  for (const q of p.rides) k.cyl(q.x - t.x - 0.1, -0.1, q.z - t.z - 2.1, 0.34, 0.2, "#26262a", { axis: "x", seg: 10 });
  k.lod(1);
  const a: V = [s * 1.2, 2.35, -1.15], b: V = [end, 2.35, -1.15];
  for (const q of [a, b]) { tube(k, [q[0], 0, q[2]], q, 0.07, TIMBER, 5); k.solid(q[0], q[2], 0.1, 0.1, 0, 2.35); }
  cable(k, a, b, 0.3, 10, 0.012, WIRE);
  k.lod(2);
  const flags = Math.round(W * 1.9), COLS = ["#c23a2b", "#e8e2d2", "#2f7a4b", "#26262a", "#d99a22"] as const;
  for (let i = 1; i < flags; i++) { const u = i / flags, x = a[0] + (b[0] - a[0]) * u, y = 2.35 - 1.2 * u * (1 - u), n = span(r, -0.06, 0.06); k.quad([x - 0.01, y - 0.27, -1.15 + n], [x + 0.01, y - 0.27, -1.15 + n], [x + 0.1, y, -1.15], [x - 0.1, y, -1.15], COLS[i % 5]!, { both: true }); }
  rideBulbs(t).forEach(([x, y, z], i) => { k.ball(x, y, z, 0.038, LIT, { night: 1, seg: 6 }); if (i % 2 === 0) k.lampLight(lamps, x, y, z); });
}

/** its name over the gate, bulbs along it */
function sign(k: Kit, c: Cloth, p: CampPlan): void {
  const w = p.gap, y = 3.3;
  k.lod(1);
  k.box(0, y + 0.25, 0, w + 0.2, 0.1, 0.1, POLE); k.box(0, y - 0.85, 0, w + 0.2, 0.08, 0.08, POLE);
  k.sign(0, y - 0.75, 0.08, w - 0.5, 0.92, { ar: p.name.ar, en: p.name.en, style: "shop" }, { double: true, night: 0.7 });
  c.sheet({ weave: "saduA", across: Math.round(w / 0.9), both: true, glow: 0.35 }, 6, 1, (u, v) => [(u - 0.5) * w, y - 1.22 + v * 0.36, 0.02]); c.put(1);
  k.lod(2);
  for (const x of signBulbs(p)) k.ball(x, y + 0.4, 0, 0.045, LIT, { night: 1, seg: 5 });
}

/** the bulbs on their poles, fed by a cable from the generator outside */
function bulbs(k: Kit, p: CampPlan, lamps?: [number, number, number][] | null): void {
  const { tops, bulbs: all } = stringsOf(p);
  k.lod(1);
  p.poles.forEach(([x, z], i) => { const t = tops[i]!; tube(k, [x, 0, z], t, 0.075, POLE, 5); k.solid(x, z, 0.12, 0.12, 0, t[1]); k.cyl(x, 0, z, 0.2, 0.16, "#a7a08f", { seg: 7, top: 0.15 }); });
  const wire = (a: V, b: V): void => { const { n, sag } = stringOf(a, b); k.lod(2); cable(k, a, b, sag, Math.min(8, n), 0.014, WIRE); k.lod(1); };
  for (const [a, b] of p.strings) wire(tops[a]!, tops[b]!);
  // (every one of them glows, all alike: campFires.ts draws that; every other one's on the lamps' map, and lights the sand under it)
  all.forEach(([x, y, z], i) => { k.ball(x, y, z, 0.038, LIT, { night: 1, seg: 6 }); if (i % 2) k.lampLight(lamps, x, y, z); });
  const g = p.things.find(t => t.what === "generator");
  if (!g) return;
  let near = tops[0]!, far = Infinity;
  for (const t of tops) { const d = Math.hypot(t[0] - g.x, t[2] - g.z); if (d < far) { far = d; near = t; } }
  const e = Math.sign(g.x) * (p.w / 2 - 0.4), post: V = [e, 3.6, g.z * 0.8];
  k.lod(1); tube(k, [post[0], 0, post[2]], post, 0.08, POLE, 5); k.lod(2);
  tube(k, [g.x - Math.sign(g.x) * 0.7, 0.5, g.z], [post[0] + Math.sign(g.x) * 0.1, 0.04, post[2]], 0.035, WIRE); tube(k, [post[0], 0.04, post[2]], post, 0.03, WIRE); wire(post, near);
  k.box(post[0], 1.3, post[2] + 0.08, 0.34, 0.46, 0.14, "#9aa0a4");
}

/** The whole camp, its middle at the origin and its gate on +z. `lamps`: where they are, in the world. */
export function camp(k: Kit, p: CampPlan, lamps?: [number, number, number][] | null): void {
  const c = new Cloth(k), r = seeded(p.seed * 13 + 7);
  fence(k, c, p, r);
  for (const t of p.tents) tent(k, t, lamps);
  hearth(k, p.fire, p.seed);
  k.lampLight(lamps, p.fire.x, 1.1, p.fire.z);
  // the ring round it: plastic chairs, a mat with a cushion here and there, a low table with the tea
  k.lod(1);
  for (const s of p.seats) if (s.tent < 0) k.place(s.x, 0, s.z, s.yaw, () => {
    if (s.on === "chair") { chair(k); return; }
    c.lamps = [];
    c.rug({ weave: "stripes", across: 1, up: 1 }, 0, 0.022, 0.1, 1.1, 1, 0); c.block({ weave: "cushion", across: 1, up: 1 }, 0, 0.02, -0.02, 0.62, 0.16, 0.62, 0, 0.04); c.put(1);
  });
  const f = p.fire;
  k.lod(1); k.box(f.x + f.r + 0.75, 0, f.z - 0.55, 0.62, 0.4, 0.42, "#7a5638", { gloss: 0.15 }); k.lod(2); tray(k, f.x + f.r + 0.72, f.z - 0.55, 0.4, 5, p.seed); k.solid(f.x + f.r + 0.75, f.z - 0.55, 0.62, 0.42, 0, 0.42);
  for (const t of p.things) put(k, c, p, t, r, lamps);
  bulbs(k, p, lamps);
  k.lod(1);
  for (const v of p.cars) k.place(v.x, 0, v.z, v.yaw, () => { if (v.what === "suv") suv(k, v.paint as Col); else pickup(k, v.paint as Col); });
  // sandals left by the doors of the tents they've gone into
  k.lod(2);
  for (const t of p.tents) if (benches(t).length) k.place(t.x, 0, t.z, t.yaw, () => { for (let i = 0; i < 7; i++) { const x = t.off + (t.kind === "hair" ? span(r, -3, 3) : span(r, -t.door / 2 + 0.3, t.door / 2 - 0.3)), z = t.d / 2 + (t.kind === "hair" ? 2.3 : 0.25) + r() * 0.45, a = span(r, -0.6, 0.6) + Math.PI, col = ["#3a2a20", "#6b4a30", "#22201f", "#8a6a48"][i & 3]!; for (const s of [-1, 1]) k.box(x + s * 0.06 * Math.cos(a), 0.005, z - s * 0.06 * Math.sin(a), 0.085, 0.022, 0.25, col, { yaw: a + s * 0.12 }); } });
}
