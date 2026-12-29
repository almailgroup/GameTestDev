/**
 * The airliners' models, made whole from their shapes in numbers (tools/fleet/shapes.mjs): skin, wings with flaps that run out, tail, engines with
 * fans that turn, undercarriage that folds, windows, doors and glass, in three levels of detail, as
 * src/world/real/airfield/planeModel.ts reads them.
 *
 *   node tools/build-fleet.mjs public/assets/planes [type,…]
 *
 * (The DC-10 is a finished model by somebody else: tools/build-planes.mjs.)
 */
import * as THREE from "three";
import { writePlane } from "./fleet/write.mjs";
import { layout, settle, SHAPES, uvBody, uvFin, uvPod, windowsOf } from "./fleet/shapes.mjs";

const [, , out, only] = process.argv, POSES = 28;
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), smooth = t => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const spread = n => Array.from({ length: n + 1 }, (_, i) => i / n);

/** a curve through points that never overshoots them (Fritsch and Carlson's) */
function curve(xs, ys) {
  const n = xs.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]));
  return x => {
    let i = 0; while (i < n - 2 && x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = clamp((x - xs[i]) / h, 0, 1), t2 = t * t, t3 = t2 * t;
    return ys[i] * (2 * t3 - 3 * t2 + 1) + m[i] * h * (t3 - 2 * t2 + t) + ys[i + 1] * (3 * t2 - 2 * t3) + m[i + 1] * h * (t3 - t2);
  };
}

// ---- looks: colour, roughness, metal ---------------------------------------------------------------------
const WING = [[0.7, 0.715, 0.73], 0.42, 0.12], TAIL = [[0.8, 0.81, 0.82], 0.38, 0.05], EDGE = [[0.8, 0.81, 0.83], 0.24, 0.85], GREY = [[0.55, 0.57, 0.59], 0.5, 0.2], LINE = [[0.36, 0.38, 0.4], 0.7, 0], DARK = [[0.025, 0.026, 0.03], 0.8, 0.1];
const LIP = [[0.86, 0.87, 0.88], 0.16, 0.95], DUCT = [[0.5, 0.51, 0.53], 0.5, 0.2], BLADE = [[0.17, 0.175, 0.19], 0.3, 0.75], CORE = [[0.42, 0.39, 0.36], 0.38, 0.8], PLUG = [[0.34, 0.31, 0.29], 0.42, 0.8], SPIN = [[0.06, 0.06, 0.065], 0.35, 0.3], WHITE = [[0.9, 0.9, 0.9], 0.4, 0];
const TYRE = [[0.032, 0.032, 0.034], 0.92, 0], HUB = [[0.62, 0.63, 0.65], 0.4, 0.5], LEG = [[0.66, 0.67, 0.68], 0.42, 0.25], CHROME = [[0.85, 0.86, 0.88], 0.12, 1], HOSE = [[0.1, 0.1, 0.11], 0.7, 0], PRIMER = [[0.62, 0.65, 0.58], 0.6, 0];
const GLASS = [[0.012, 0.016, 0.02], 0.05, 0], MASK = [[0.015, 0.015, 0.017], 0.3, 0], RED = [[0.7, 0.02, 0.02], 0.2, 0], GREEN = [[0.02, 0.55, 0.15], 0.2, 0], LAMP = [[0.95, 0.96, 1], 0.1, 0.2], APU = [[0.3, 0.29, 0.28], 0.45, 0.7];

function build(id) {
  const s = settle(id), L = layout(s), bones = [{ name: "plane" }], lods = [];
  // ---- the body's surface --------------------------------------------------------------------------------
  const rows = s.body, U = z => Math.sqrt(Math.max(0, s.tip[0] - z)), us = [0, ...rows.map(r => U(r[0]))];
  const col = (k, at0) => curve(us, [at0, ...rows.map(r => r[k])]), fw = col(1, 0), fb = col(2, s.tip[1]), fc = col(3, s.tip[1]), ft = col(4, s.tip[1]), fpu = col(5, 2), fpl = col(6, 2);
  const at = z => { const u = U(z); return { w: fw(u), b: fb(u), c: fc(u), t: ft(u), pu: fpu(u), pl: fpl(u) }; };
  const END = rows.at(-1)[0];
  /** how far out it is at a height; and its foot at a distance out */
  const reach = (z, y) => { const q = at(z), up = y >= q.c, h = clamp(up ? (y - q.c) / Math.max(1e-6, q.t - q.c) : (q.c - y) / Math.max(1e-6, q.c - q.b), 0, 1), p = up ? q.pu : q.pl; return q.w * (1 - h ** p) ** (1 / p); };
  const foot = (z, x) => { const q = at(z); return q.c - (q.c - q.b) * (1 - clamp(Math.abs(x) / q.w, 0, 1) ** q.pl) ** (1 / q.pl); };
  const ring = (z, a) => { const q = at(z), c = Math.cos(a), n = Math.sin(a), p = c >= 0 ? q.pu : q.pl; return [q.w * Math.sign(n) * Math.abs(n) ** (2 / p), q.c + (c >= 0 ? q.t - q.c : q.c - q.b) * Math.sign(c) * Math.abs(c) ** (2 / p), z]; };
  /** a place on its side (z, y), or on its front (x, y): where, and which way it faces */
  const onSide = (z, y, left, off) => { const e = 0.02, x = reach(z, y), n = unit([1, -(reach(z, y + e) - reach(z, y - e)) / (2 * e), -(reach(z + e, y) - reach(z - e, y)) / (2 * e)]), g = left ? 1 : -1; return { p: [(x + n[0] * off) * g, y + n[1] * off, z + n[2] * off], n: [n[0] * g, n[1], n[2]] }; };
  const face = (x, y) => { let a = s.tip[0] - 5, b = s.tip[0]; for (let i = 0; i < 34; i++) { const m = (a + b) / 2, q = at(m); if (y < q.t && y > q.b && reach(m, y) >= Math.abs(x)) a = m; else b = m; } return a; };
  const onFront = (x, y, off) => { const e = 0.02, z = face(x, y), n = unit([-(face(x + e, y) - face(x - e, y)) / (2 * e), -(face(x, y + e) - face(x, y - e)) / (2 * e), 1]); return { p: [x + n[0] * off, y + n[1] * off, z + n[2] * off], n }; };

  // ---- the wing's surface ----------------------------------------------------------------------------------
  /** a lifting surface through its rows ([along], front edge, back edge, thickness): a place on it by row, and by q: -1 its back edge from below, 0 its front, 1 its back from above */
  function lifting(le, te, th, upward, camber) {
    const n = le.length, mid = le.map((p, i) => add(p, sub(te[i], p), 0.4)), dir = le.map((p, i) => { const span = sub(mid[Math.min(n - 1, i + 1)], mid[Math.max(0, i - 1)]), d = unit(cross(sub(te[i], p), span)); return dot(d, upward) < 0 && Math.abs(dot(d, upward)) > 0.02 ? d.map(q => -q) : d; });
    const mix = (a, r) => { const i = clamp(Math.floor(r), 0, n - 2), t = r - i; return a[i].map((q, k) => lerp(q, a[i + 1][k], t)); }, num = (a, r) => { const i = clamp(Math.floor(r), 0, n - 2); return lerp(a[i], a[i + 1], r - i); };
    const place = (r, q) => {
      const l = mix(le, r), t = mix(te, r), d = unit(mix(dir, r)), c = Math.abs(q), x = c * c, h = num(th, r) * (0.2969 * c - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4) * 5, k = camber * Math.hypot(...sub(t, l)) * Math.sin(Math.PI * x ** 1.35);
      return add(add(l, sub(t, l), x), d, k + Math.sign(q) * h);
    };
    /** the row an x (or a height) is at */
    const rowAt = (axis, v) => { for (let i = 0; i < n - 1; i++) if (v <= le[i + 1][axis]) return i + clamp((v - le[i][axis]) / (le[i + 1][axis] - le[i][axis]), 0, 1); return n - 1; };
    return { place, rowAt, n, le: r => mix(le, r), te: r => mix(te, r), dir: r => unit(mix(dir, r)), chord: r => Math.hypot(...sub(mix(te, r), mix(le, r))) };
  }
  const wing = lifting(s.wing.map(r => [r[0], r[2], r[1]]), s.wing.map(r => [r[0], r[4], r[3]]), s.wing.map(r => r[5]), [0, 1, 0], 0.012);
  const plane = lifting(s.tailplane.map(r => [r[0], r[2], r[1]]), s.tailplane.map(r => [r[0], r[4], r[3]]), s.tailplane.map(r => r[5]), [0, 1, 0], 0);
  const fin = lifting(s.fin.map(r => [0, r[0], r[1]]), s.fin.map(r => [0, r[0], r[2]]), s.fin.map(r => r[3] * 2), [1, 0, 0], 0);
  const yWing = (x, z, up) => { const r = wing.rowAt(0, x), l = wing.le(r), t = wing.te(r), c = clamp((l[2] - z) / (l[2] - t[2]), 0, 1); return wing.place(r, Math.sqrt(c) * (up ? 1 : -1))[1]; };

  // ---- bones ---------------------------------------------------------------------------------------------
  const bone = b => bones.push(b) - 1, SF = Math.sqrt(0.72), SE = Math.sqrt(0.7), hinge = (S, r0, r1, sf, mirror) => { const a = lerp3(S.le(r0), S.te(r0), sf), b = lerp3(S.le(r1), S.te(r1), sf); if (mirror) { a[0] = -a[0]; b[0] = -b[0]; } return [a, b]; };
  const lerp3 = (a, b, t) => a.map((q, i) => lerp(q, b[i], t));
  const flaps = [], elevators = [];
  for (const m of [false, true]) {
    for (const [a, b] of s.flaps) {
      const r0 = wing.rowAt(0, a), r1 = wing.rowAt(0, b), [p, q] = hinge(wing, r0, r1, 0.72, m), axis = unit(sub(q, p)); if (axis[0] < 0) axis.forEach((_, i) => { axis[i] = -axis[i]; });
      const c = wing.chord((r0 + r1) / 2); flaps.push({ r0, r1, m, i: bone({ name: "flap", side: m ? -1 : 1, point: p, axis, back: +(c * 0.085).toFixed(3), down: +(c * 0.022).toFixed(3) }) });
    }
    const [p, q] = hinge(plane, 0, plane.n - 2, 0.7, m), axis = unit(sub(q, p)); if (axis[0] < 0) axis.forEach((_, i) => { axis[i] = -axis[i]; });
    elevators.push({ m, i: bone({ name: "elevator", side: m ? -1 : 1, point: p, axis }) });
  }
  const FR = [fin.rowAt(1, s.fin[0][0] + (s.fin.at(-1)[0] - s.fin[0][0]) * 0.13), fin.rowAt(1, s.fin.at(-3)[0])], [rp, rq] = hinge(fin, FR[0], FR[1], 0.7, false), rudder = bone({ name: "rudder", side: 0, point: rp, axis: unit(sub(rq, rp)) });
  const fans = s.engines.flatMap(e => [1, -1].map(g => ({ e, g, i: bone({ name: "fan", point: [e.x * g, e.y, e.z - e.fan * 0.9], axis: [0, 0, 1] }) })));
  // the gear: each leg folds about its own line; `from`, `to`: when in the whole movement (0 up … 1 down) it moves
  const legs = [], fold = (point, axis, angle, from = 0.25, to = 1) => bone({ name: "gear", fold: { point, axis, angle, from, to } });
  const N = s.gear.nose, ny = at(N.z).b + 0.35;
  const noseLeg = fold([0, ny, N.z], [1, 0, 0], -1.75), noseBay = fold([0, 0, 0], [1, 0, 0], 0), door = [1, -1].map(g => fold([g * 0.42, at(N.z + 0.6).b + 0.05, N.z], [0, 0, 1], -g * 1.45, 0, 0.3));
  for (const g of s.gear.legs) for (const m of [1, -1]) {
    const inside = g.fold === "back", y = inside ? s.belly[3] + 1.5 : yWing(g.x, g.z, false) + 0.25;
    legs.push({ g, m, y, inside, i: inside ? fold([g.x * m, y, g.z], [1, 0, 0], 1.6) : fold([(g.x + 0.25) * m, y, g.z], [0, 0, 1], -m * 1.5), wheels: null }); const q = legs.at(-1); q.wheels = q.i;
    // (its three axles kept level as the leg goes back)
    if (inside) { q.wheels = fold([g.x * m, y, g.z], [1, 0, 0], 1.6); bones[q.wheels].fold.level = [g.x * m, g.r, g.z]; }
  }

  // ---- three times over, ever simpler -----------------------------------------------------------------------
  for (let Q = 0; Q < 3; Q++) {
    const parts = new Map(), Z = n => n[Q];
    const tri = (group, bone, a, b, c) => { const k = `${bone}|${group}`; if (!parts.has(k)) parts.set(k, { bone, group, v: [] }); parts.get(k).v.push(a, b, c); };
    const px = (u, v) => [u / L.W, v / L.H];
    /** one corner: place, facing, place in the picture, look, how lit at night */
    const V = (p, n, uv, k, lit = 0) => [...p, ...n, ...uv, ...k[0], k[1], k[2], lit];
    /**
     * A surface over two numbers: `P(u, v)` for each of `us` by each of `vs`, smooth unless told its facings; `outward(p)` tells its outside.
     * o: group, bone, look (or look(u, v)), uv(p, u, v) in pixels, lit, mirror (the other wing's)
     */
    const sheet = (us, vs, P, outward, o = {}) => {
      const e = 1e-3, g = o.group ?? 1, su = (us.at(-1) - us[0]) * e, sv = (vs.at(-1) - vs[0]) * e, grid = us.map(u => vs.map(v => {
        const p = P(u, v), c = (a, b, x) => clamp(x, Math.min(a, b), Math.max(a, b)), lo = o.range ?? [us[0], us.at(-1), vs[0], vs.at(-1)];
        let n = unit(cross(sub(P(c(lo[0], lo[1], u + su), v), P(c(lo[0], lo[1], u - su), v)), sub(P(u, c(lo[2], lo[3], v + sv)), P(u, c(lo[2], lo[3], v - sv)))));
        const w = outward(p, u, v); if (Math.hypot(...n) < 0.5 || !Number.isFinite(n[0])) n = unit(w); if (dot(n, w) < 0) n = n.map(q => -q);
        const m = o.mirror ? -1 : 1, q = [p[0] * m, p[1], p[2]];
        return V(q, [n[0] * m, n[1], n[2]], o.uv ? px(...o.uv(q, u, v)) : [0.999, 0.999], typeof o.look === "function" ? o.look(u, v) : o.look ?? WHITE, o.lit ?? 0);
      }));
      for (let i = 0; i < us.length - 1; i++) for (let j = 0; j < vs.length - 1; j++) {
        const a = grid[i][j], b = grid[i + 1][j], c = grid[i + 1][j + 1], d = grid[i][j + 1];
        for (const t of [[a, b, c], [a, c, d]]) { const f = cross(sub(t[1], t[0]), sub(t[2], t[0])), k = Math.hypot(...f.slice(0, 3)); if (k < 1e-7) continue; const w = [0, 1, 2].map(q => t[0][3 + q] + t[1][3 + q] + t[2][3 + q]); if (dot(f, w) < 0) t.reverse(); tri(g, o.bone ?? 0, ...t); }
      }
    };
    /** a flat many-sided plate */
    const plate = (pts, n, look, bone = 0, group = 1, lit = 0, uv = [0.999, 0.999]) => { for (let i = 1; i < pts.length - 1; i++) { const t = [pts[0], pts[i], pts[i + 1]]; if (dot(cross(sub(t[1], t[0]), sub(t[2], t[0])), n) < 0) t.reverse(); tri(group, bone, ...t.map(p => V(p, n, uv, look, lit))); } };
    /** something turned about an axis along z: `prof` [z, r], from (cx, cy) */
    const turned = (prof, cx, cy, segs, inward, o = {}) => {
      const zs = prof.map(p => p[0]), rs = prof.map(p => p[1]), f = (u, v) => { const i = clamp(Math.floor(u), 0, prof.length - 2), t = u - i, r = lerp(rs[i], rs[i + 1], t); return [cx + Math.sin(v) * r, cy + Math.cos(v) * r, lerp(zs[i], zs[i + 1], t)]; };
      const [a, b] = o.arc ?? [0, Math.PI * 2];
      sheet(prof.map((_, i) => i), spread(segs).map(t => lerp(a, b, t)), f, p => { const d = [p[0] - cx, p[1] - cy, 0]; return inward ? d.map(q => -q) : o.toward ? add(d, [0, 0, o.toward]) : d; }, o);
    };
    const rod = (a, b, r, segs, look, bone, r2 = r) => { // a round bar from a to b, its ends shut
      const d = unit(sub(b, a)), x = unit(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), y = cross(d, x), P = (u, v) => add(add(lerp3(a, b, u), x, Math.cos(v) * lerp(r, r2, u)), y, Math.sin(v) * lerp(r, r2, u));
      sheet([0, 1], spread(segs).map(t => t * Math.PI * 2), P, p => sub(p, add(a, d, dot(sub(p, a), d))), { look, bone });
      for (const [c, n, q] of [[a, d.map(k => -k), 0], [b, d, 1]]) plate(spread(segs).slice(0, -1).map(t => P(q, t * Math.PI * 2)), n, look, bone);
    };
    const box = (c, size, look, bone, turn = 0) => { // turned about x
      const [a, b, d] = size.map(q => q / 2), R = ([x, y, z]) => add(c, [x, y * Math.cos(turn) - z * Math.sin(turn), y * Math.sin(turn) + z * Math.cos(turn)]);
      for (const [n, u, v, h] of [[[1, 0, 0], [0, b, 0], [0, 0, d], a], [[0, 1, 0], [a, 0, 0], [0, 0, d], b], [[0, 0, 1], [a, 0, 0], [0, b, 0], d]]) for (const g of [1, -1]) {
        const m = n.map(q => q * h * g); plate([[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([i, j]) => R(add(add(m, u, i), v, j))), sub(R(n.map(q => q * g)), c), look, bone);
      }
    };
    /** a line drawn on a surface: a thin strip through places `at(t)` = {p, n}, `w` wide */
    const line = (pts, w, look, closed = false, o = {}) => {
      const n = pts.length, edge = pts.map((a, i) => { const t = unit(sub(pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)].p, pts[closed ? (i + n - 1) % n : Math.max(0, i - 1)].p)), k = unit(cross(a.n, t)); return [add(a.p, k, w / 2), add(a.p, k, -w / 2), a.n]; });
      for (let i = 0; i < (closed ? n : n - 1); i++) { const a = edge[i], b = edge[(i + 1) % n], c = [a[0], a[1], b[1], b[0]].map((p, j) => V(p, j < 2 ? a[2] : b[2], [0.999, 0.999], look)); for (const t of [[c[0], c[1], c[2]], [c[0], c[2], c[3]]]) { if (dot(cross(sub(t[1], t[0]), sub(t[2], t[0])), a[2]) < 0) t.reverse(); tri(o.group ?? 1, o.bone ?? 0, ...t); } }
    };
    /** a patch lying on the body: a many-sided shape's corners, filled finely enough to follow it */
    const patch = (corners, on, look, fine, o = {}) => {
      const m = [0, 1].map(k => corners.reduce((a, c) => a + c[k], 0) / corners.length), pts = corners.flatMap((c, i) => { const d = corners[(i + 1) % corners.length]; return spread(fine).slice(0, -1).map(t => [lerp(c[0], d[0], t), lerp(c[1], d[1], t)]); });
      const V2 = ([a, b]) => { const q = on(a, b); return V(q.p, q.n, o.uv ? px(...o.uv) : [0.999, 0.999], look, o.lit ?? 0); }, rings = spread(fine).slice(1).map(t => pts.map(p => V2([lerp(m[0], p[0], t), lerp(m[1], p[1], t)]))), c = V2(m), n = pts.length;
      const put = t => { const f = cross(sub(t[1], t[0]), sub(t[2], t[0])); if (dot(f, [t[0][3], t[0][4], t[0][5]]) < 0) t.reverse(); tri(o.group ?? 1, 0, ...t); };
      for (let i = 0; i < n; i++) { const j = (i + 1) % n; put([c, rings[0][i], rings[0][j]]); for (let r = 0; r < fine - 1; r++) { put([rings[r][i], rings[r + 1][i], rings[r + 1][j]]); put([rings[r][i], rings[r + 1][j], rings[r][j]]); } }
    };
    const dense = (c, m) => c.flatMap((a, i) => { const b = c[(i + 1) % c.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / m)); return spread(n).slice(0, -1).map(t => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]); });
    const round = (z, y, w, h, r, k) => { const o = []; for (const [sx, sy, a] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i <= k; i++) { const t = (a + i / k) * Math.PI / 2; o.push([z + sx * (w / 2 - r) + Math.cos(t) * r, y + sy * (h / 2 - r) + Math.sin(t) * r]); } return o; };

    // ---- the body ------------------------------------------------------------------------------------------
    const cut = [...spread(Z([20, 9, 5])).map(t => t * U(s.tip[0] - 7) ), ...rows.map(r => U(r[0])).filter(u => u > U(s.tip[0] - 7) + 0.05)];
    const more = []; cut.forEach((u, i) => { more.push(u); const d = cut[i + 1] - u; if (Q < 2 && d > 0 && u > U(s.tip[0] - 7) - 0.01) { const n = Q === 0 ? Math.min(3, Math.ceil(d / 0.14)) : 1; for (let k = 1; k < n; k++) more.push(u + d * k / n); } });
    const zs = more.filter((u, i) => Q < 2 || i < 6 || i % 2 === 0 || i === more.length - 1).map(u => s.tip[0] - u * u), around = Z([22, 10, 5]);
    for (const left of [true, false]) sheet(zs, spread(around).map(t => t * Math.PI), (z, a) => ring(Math.max(END, z), left ? a : -a), (p, z, a) => { const q = at(z); return z > s.tip[0] - 0.01 ? [0, 0, 1] : [p[0], (p[1] - q.c) * q.w / Math.max(0.05, q.t - q.c), z > s.tip[0] - 3 ? 0.4 : 0]; }, { group: 0, look: [[1, 1, 1], 0.3, 0], uv: p => uvBody(L, left, p[1], p[2]), range: [s.tip[0] - 1e-5, END, 0, Math.PI] });
    { const q = at(END), k = Z([16, 10, 6]); plate(spread(k).slice(0, -1).map(t => ring(END, t * Math.PI * 2)), [0, 0, -1], DARK); if (Q === 0) turned([[END + 0.5, q.w * 1.6], [END, q.w * 1.04]].reverse(), 0, q.c, 16, false, { look: APU }); }
    // the fairing under the wing's middle, where the wheels go
    { const [z1, z0, bw, by, ty] = s.belly, mid = (by + ty) / 2, f = z => { const t = (z1 - z) / (z1 - z0), k = Math.min(smooth(t / 0.34), smooth((1 - t) / 0.38)), q = at(z); return { w: lerp(q.w * 0.86, bw, k), b: lerp(q.b + 0.16, by, k), t: ty }; };
      for (const left of [true, false]) sheet(spread(Z([22, 10, 5])).map(t => lerp(z1, z0, t)), spread(Z([16, 8, 4])).map(t => t * Math.PI / 2), (z, a) => { const q = f(z), p = 3; const y = q.t - (q.t - q.b) * Math.sin(a) ** (2 / p), x = q.w * Math.cos(a) ** (2 / p), own = reach(z, y) - 0.05; return [(left ? 1 : -1) * lerp(own, Math.max(x, y < by + 0.5 ? 0 : own), smooth((q.t - y) / 1.3)), y, z]; }, p => [p[0], p[1] - mid - 0.8, 0], { group: 0, look: [[1, 1, 1], 0.34, 0], uv: p => uvBody(L, left, p[1], p[2]) }); }

    // ---- windows, doors, glass ---------------------------------------------------------------------------------
    const off = Z([0.02, 0.035, 0.1]);
    if (Q < 2) {
      const fine = Z([4, 2]);
      if (s.panes.mask) { for (const g of [1, -1]) patch(s.panes.mask.front.map(([x, y]) => [x * g, y]), (x, y) => onFront(x, y, off * 0.65), MASK, fine); for (const left of [true, false]) patch(s.panes.mask.side, (z, y) => onSide(z, y, left, off * 0.65), MASK, fine); }
      const rim = (c, k) => { const m = [0, 1].map(i => c.reduce((a, q) => a + q[i], 0) / c.length); return c.map(q => { const d = Math.hypot(q[0] - m[0], q[1] - m[1]); return [m[0] + (q[0] - m[0]) * (1 + k / d), m[1] + (q[1] - m[1]) * (1 + k / d)]; }); };
      // (the windscreen's outer posts stand as far off the side panes all the way up)
      const edge = y => { const c = s.panes.side[0]; let z = -99; for (let i = 0; i < c.length; i++) { const a = c[i], b = c[(i + 1) % c.length]; if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) z = Math.max(z, lerp(a[0], b[0], (y - a[1]) / (b[1] - a[1]))); } return z; }, ys = s.panes.side[0].map(c => c[1]), hem = y => reach(edge(clamp(y, Math.min(...ys) + 0.01, Math.max(...ys) - 0.01)) + 0.09, y);
      for (const q of s.panes.front.map(p => p.map(([x, y]) => [x > 0.5 ? hem(y) : x, y]))) for (const g of [1, -1]) { const c = q.map(([x, y]) => [x * g, y]); if (Q === 0) patch(rim(c, 0.045), (x, y) => onFront(x, y, off * 0.82), LINE, fine); patch(c, (x, y) => onFront(x, y, off), GLASS, fine, { lit: 0.25 }); }
      for (const p of s.panes.side) for (const left of [true, false]) { if (Q === 0) patch(rim(p, 0.045), (z, y) => onSide(z, y, left, off * 0.82), LINE, fine); patch(p, (z, y) => onSide(z, y, left, off), GLASS, fine, { lit: 0.25 }); }
    }
    if (Q === 0) {
      const [ww, wh] = s.window;
      for (const left of [true, false]) {
        for (const [z, y] of windowsOf(s)) { const c = round(z, y, ww, wh, ww * 0.42, 2), on = (a, b) => onSide(a, b, left, off), uv = uvBody(L, left, y, z), m = on(z, y); const v = c.map(q => { const o = on(...q); return V(o.p, o.n, px(...uv), [[1, 1, 1], 0.08, 0]); }), mv = V(m.p, m.n, px(...uv), [[1, 1, 1], 0.08, 0]); v.forEach((a, i) => { const t = [mv, a, v[(i + 1) % v.length]]; if (dot(cross(sub(t[1], t[0]), sub(t[2], t[0])), m.n) < 0) t.reverse(); tri(0, 0, ...t); }); }
        for (const [z, y, h, w] of [...s.doors, ...s.exits]) { line(dense(round(z, y + h / 2, w, h, 0.13, 3), 0.24).map(q => onSide(...q, left, off)), 0.035, LINE, true); line([[z - w / 2, y - 0.03], [z, y - 0.03], [z + w / 2, y - 0.03]].map(q => onSide(...q, left, off)), 0.06, EDGE); if (h > 1.5) patch(round(z - w * 0.3 * (left ? 1 : 1), y + h * 0.66, 0.14, 0.2, 0.06, 2), (a, b) => onSide(a, b, left, off), GLASS, 1); }
        // the seam of the nose's radome, a few little ports, the pitot tubes
        line(spread(20).map(t => { const p = ring(s.tip[0] - 1.45, (left ? 1 : -1) * t * Math.PI), q = ring(s.tip[0] - 1.44, (left ? 1 : -1) * t * Math.PI), n = unit([p[0], p[1] - at(p[2]).c, 0.5 * Math.hypot(p[0], p[1] - at(p[2]).c)]); return { p: add(p, n, 0.008), n, q }; }), 0.022, LINE);
        const eyeY = s.eye[1]; for (const [d, h] of [[2.6, -0.75], [2.9, -0.95]]) { const o = onSide(s.tip[0] - d, eyeY + h, left, 0); rod(o.p, add(o.p, add(o.n, [0, 0, 0.35]), 0.16), 0.02, 6, EDGE, 0); }
      }
      // cargo doors are on the right
      for (const [z, y, h, w] of s.cargo) line(dense(round(z, y + h / 2, w, h, 0.15, 3), 0.24).map(q => onSide(...q, false, off)), 0.035, LINE, true);
      // aerials
      for (const [f, up] of [[0.18, 1], [0.42, 1], [0.3, -1]]) { const z = lerp(s.tip[0], END, f), q = at(z), y = up > 0 ? q.t : q.b; for (const g of [1, -1]) plate([[0, y, z + 0.2], [0, y, z - 0.25], [0, y + up * 0.38, z - 0.34], [0, y + up * 0.38, z - 0.16]].map(p => [p[0] + g * 0.012, p[1], p[2]]), [g, 0, 0], TAIL); }
      { const z = lerp(s.tip[0], END, 0.32), q = at(z); sheet(spread(8).map(t => t * 2 - 1), spread(6).map(t => t * 2 - 1), (a, b) => [b * 0.42, q.t - 0.12 + 0.3 * Math.sqrt(Math.max(0, 1 - a * a)) * (1 - b * b * b * b), z + a * 1.1], () => [0, 1, 0], { look: TAIL }); }
    }

    // ---- wings, tail ----------------------------------------------------------------------------------------------
    const qs = (a, b) => { const n = Z([22, 10, 6]); return spread(Math.max(2, Math.round(n * Math.abs(b - a) / 2))).map(t => lerp(a, b, t)); }, E1 = 0.17;
    /** a strip of a lifting surface between two rows, cut off at `sf` before its back edge if it's got something hinged there */
    const strip = (S, r0, r1, sf, look, o, edge) => {
      const rr = [r0, ...spread(S.n - 1).map(t => t * (S.n - 1)).filter(r => r > r0 + 0.02 && r < r1 - 0.02), r1], fine = Q === 0 ? rr.flatMap((r, i) => i < rr.length - 1 ? [r, (r + rr[i + 1]) / 2] : [r]) : rr, q1 = sf ?? 1, out2 = (p, r, q) => { const d = S.dir(r), l = S.le(r), t = S.te(r), f = unit(sub(l, t)); return add(d.map(k => k * Math.sign(q || 1) * Math.min(1, Math.abs(q) * 6)), f, Math.max(0, 1 - Math.abs(q) * 6)); }, R = { range: [0, S.n - 1, -1, 1] };
      if (edge && Q < 2) { sheet(fine, [-q1, ...qs(-q1, -E1).slice(1)], S.place, out2, { ...o, ...R, look }); sheet(fine, qs(-E1, E1).length < 5 ? spread(4).map(t => lerp(-E1, E1, t)) : qs(-E1, E1), S.place, out2, { ...o, ...R, look: edge }); sheet(fine, qs(E1, q1), S.place, out2, { ...o, ...R, look }); }
      else sheet(fine, [...qs(-q1, 0), ...qs(0, q1).slice(1)], S.place, out2, { ...o, ...R, look });
    };
    /** the hinged piece behind it */
    const tail = (S, r0, r1, sf, look, o) => {
      const rr = [r0, ...spread(S.n - 1).map(t => t * (S.n - 1)).filter(r => r > r0 + 0.02 && r < r1 - 0.02), r1], R = { range: [0, S.n - 1, -1, 1] };
      for (const g of [1, -1]) sheet(rr, spread(Z([4, 2, 1])).map(t => lerp(sf, 1, t) * g), S.place, (p, r) => S.dir(r).map(k => k * g), { ...o, ...R, look });
      const mir = p => o.mirror ? [-p[0], p[1], p[2]] : p;
      if (Q < 2) { sheet(rr, [-1, 0, 1], (r, t) => { const a = S.place(r, sf), b = S.place(r, -sf), c = lerp3(b, a, (t + 1) / 2), f = unit(sub(S.le(r), S.te(r))); return add(c, f, 0.35 * Math.hypot(...sub(a, b)) * (1 - t * t)); }, (p, r) => sub(S.le(r), S.te(r)), { ...o, look: GREY, group: 1, uv: null, lit: 0 });
        for (const [r, g] of [[r0, -1], [r1, 1]]) { const pts = [...spread(3).map(t => S.place(r, lerp(sf, 1, t))), ...spread(3).slice(0, -1).reverse().map(t => S.place(r, -lerp(sf, 1, t)))].map(mir), a = S.le(Math.min(S.n - 1, r1)), b = S.le(r0); plate(pts, unit(mir(sub(a, b)).map(k => k * g)), GREY, o.bone); } }
    };
    /** the hole it leaves: its front wall, and the ends */
    const cove = (S, r0, r1, sf, o) => { if (Q === 2) return; const mir = p => o.mirror ? [-p[0], p[1], p[2]] : p;
      sheet([r0, r1], [-sf, sf], (r, q) => S.place(r, q), (p, r) => sub(S.te(r), S.le(r)), { ...o, look: DARK, group: 1, uv: null, lit: 0 });
      for (const [r, g] of [[r0, 1], [r1, -1]]) { const pts = [...spread(3).map(t => S.place(r, lerp(sf, 1, t))), ...spread(3).slice(0, -1).reverse().map(t => S.place(r, -lerp(sf, 1, t)))].map(mir), a = S.le(r1), b = S.le(r0); plate(pts, unit(mir(sub(a, b)).map(k => k * g)), GREY); } };
    const rw = s.wing.findIndex(r => r[0] >= s.winglet), rTip = rw < 0 ? wing.n - 1 : rw;
    for (const mirror of [false, true]) {
      const F = flaps.filter(f => f.m === mirror); let r = 0;
      for (const f of F) { strip(wing, r, f.r0, null, WING, { mirror }, EDGE); strip(wing, f.r0, f.r1, SF, WING, { mirror }, EDGE); cove(wing, f.r0, f.r1, SF, { mirror }); tail(wing, f.r0, f.r1, SF, WING, { mirror, bone: f.i }); r = f.r1; }
      strip(wing, r, rTip, null, WING, { mirror }, EDGE);
      // (a turned-up tip takes the airline's colour)
      if (rTip < wing.n - 1) strip(wing, rTip, wing.n - 1, null, [[1, 1, 1], 0.32, 0], { mirror, group: 0, uv: () => [L.tip[0] + 60, L.tip[1] + 60] });
      if (s.fence) { const X = wing.te(wing.n - 1)[0] * (mirror ? -1 : 1); for (const g of [1, -1]) plate(s.fence.map(([z, y]) => [X + g * 0.05, y, z]), [g, 0, 0], [[1, 1, 1], 0.32, 0], 0, 0, 0, px(L.tip[0] + 60, L.tip[1] + 60)); }
      for (const [x, long, rad] of Q < 2 ? s.canoes : s.canoes.slice(0, 2)) { // the flaps' tracks, in their fairings
        const rr = wing.rowAt(0, x), te = wing.te(rr), z1 = te[2] + long * 0.68, z0 = te[2] - long * 0.32, yb = yWing(x, te[2] + long * 0.2, false), yy = z => (z > te[2] + long * 0.2 ? yWing(x, z, false) : yb - (te[2] + long * 0.2 - z) * 0.03) - rad * 0.45 * Math.sin(Math.PI * clamp((z1 - z) / long, 0, 1));
        sheet(spread(Z([12, 7, 3])), spread(Z([10, 6, 4])).map(t => t * Math.PI * 2), (t, a) => { const z = lerp(z1, z0, t), k = rad * Math.sin(Math.PI * t ** 0.8) ** 0.7; return [x + Math.sin(a) * k * 0.8, yy(z) + Math.cos(a) * k * 1.25, z]; }, (p, t) => [p[0] - x, p[1] - yy(p[2]), 0], { look: WING, mirror }); }
      if (Q === 0) { // the lines of its slats, its spoilers and ailerons
        const on = (r, q) => { const e = 0.02, p = wing.place(r, q), n = unit(cross(sub(wing.place(Math.min(wing.n - 1, r + e), q), p), sub(wing.place(r, q + e), p))), u = n[1] < 0 ? n.map(k => -k) : n, m = mirror ? -1 : 1; return { p: [(p[0] + u[0] * 0.01) * m, p[1] + u[1] * 0.01, p[2] + u[2] * 0.01], n: [u[0] * m, u[1], u[2]] }; };
        const a0 = wing.rowAt(0, 4), a1 = rTip - 0.3, along = (r0, r1, q, w) => line(spread(14).map(t => on(lerp(r0, r1, t), q)), w, LINE), across = (r, q0, q1) => line(spread(4).map(t => on(r, lerp(q0, q1, t))), 0.025, LINE);
        along(a0, a1, Math.sqrt(0.13), 0.025); for (const f of F) { along(f.r0, f.r1, Math.sqrt(0.6), 0.025); const n = Math.max(2, Math.round((wing.le(f.r1)[0] - wing.le(f.r0)[0]) / 2.1)); for (let i = 0; i <= n; i++) across(lerp(f.r0, f.r1, i / n), Math.sqrt(0.6), SF - 0.004); }
        const al = F.at(-1).r1 + 0.08, ab = Math.min(a1, wing.rowAt(0, lerp(wing.le(al)[0], wing.le(rTip)[0], 0.62))); along(al, ab, Math.sqrt(0.76), 0.03); across(al, Math.sqrt(0.76), 1); across(ab, Math.sqrt(0.76), 1); for (const x of [0.3, 0.55, 0.8]) across(lerp(a0, a1, x), 0.2, Math.sqrt(0.13));
      }
      // lamps: red to the left, green to the right, white behind
      if (Q < 2) { const r = s.fence ? wing.n - 1.2 : rTip - 0.35, p = wing.place(r, 0), m = mirror ? -1 : 1; box([p[0] * m, p[1], p[2] - 0.06], [0.34, 0.1, 0.2], mirror ? GREEN : RED, 0); }
      const el = elevators.find(e => e.m === mirror); strip(plane, 0, plane.n - 2, SE, TAIL, { mirror }, EDGE); strip(plane, plane.n - 2, plane.n - 1, null, TAIL, { mirror }); cove(plane, 0, plane.n - 2, SE, { mirror }); tail(plane, 0, plane.n - 2, SE, TAIL, { mirror, bone: el.i });
    }
    // (the fin: a side at a time, for each has its own picture)
    const finSide = left => ({ group: 0, look: [[1, 1, 1], 0.32, 0], lit: 0.5, uv: p => uvFin(L, left, p[1], p[2]) }), fdir = fin.dir(1)[0] > 0 ? 1 : -1;
    for (const left of [true, false]) {
      const g = (left ? 1 : -1) * fdir, half = (r0, r1, q1, o) => { const rr = [r0, ...spread(fin.n - 1).map(t => t * (fin.n - 1)).filter(r => r > r0 + 0.02 && r < r1 - 0.02), r1]; sheet(rr, spread(Z([9, 5, 3])).map(t => t * q1 * g), fin.place, (p, r, q) => [(left ? 1 : -1) * Math.min(1, Math.abs(q) * 6 + 0.02), 0, Math.max(0, 1 - Math.abs(q) * 6)], { ...finSide(left), range: [0, fin.n - 1, -1, 1], ...o }); };
      half(0, FR[0], 1); half(FR[0], FR[1], SE); half(FR[1], fin.n - 1, 1);
      sheet([FR[0], ...spread(fin.n - 1).map(t => t * (fin.n - 1)).filter(r => r > FR[0] + 0.02 && r < FR[1] - 0.02), FR[1]], spread(Z([4, 2, 1])).map(t => lerp(SE, 1, t) * g), fin.place, () => [left ? 1 : -1, 0, 0], { ...finSide(left), range: [0, fin.n - 1, -1, 1], bone: rudder });
      if (Q === 0) line(spread(8).map(t => { const p = fin.place(lerp(FR[0], FR[1], t), SE * g); return { p: add(p, [left ? 0.008 : -0.008, 0, 0]), n: [left ? 1 : -1, 0, 0] }; }), 0.03, LINE);
    }
    cove(fin, FR[0], FR[1], SE, {});
    if (Q < 2) sheet([FR[0], FR[1]], [-1, 0, 1], (r, t) => { const a = fin.place(r, SE), b = fin.place(r, -SE), c = lerp3(b, a, (t + 1) / 2); return add(c, [0, 0, 1], 0.3 * Math.hypot(...sub(a, b)) * (1 - t * t)); }, () => [0, 0, 1], { look: GREY, bone: rudder });

    // ---- engines ---------------------------------------------------------------------------------------------------
    for (const { e, g, i } of fans) {
      const X = e.x * g, Y = e.y, segs = Z([e.chevrons ? e.chevrons * 4 : 48, 20, 10]), far = e.r.at(-1)[0], rr = curve(e.r.map(q => Math.sqrt(q[0])), e.r.map(q => q[1])), R = d => rr(Math.sqrt(clamp(d, 0, far))), hi = e.r[0][1], th = e.fan * 1.005, lip = 0.3, zf = e.fan * 0.9;
      const inner = d => d < 0.5 ? hi - (hi - th * 0.985) * Math.sqrt(1 - (1 - d / 0.5) ** 2) : lerp(th * 0.985, th, smooth((d - 0.5) / (zf - 0.5)));
      // its lip, bright; its cowl, painted; the way in
      const ds = [...spread(Z([5, 3, 1])).map(t => 0.5 * (1 - t) ** 2).slice(0, -1).map(d => [-d, inner(d)]), ...spread(Z([4, 2, 1])).map(t => [-lip * t * t, R(lip * t * t)])];
      sheet(ds.map((_, k) => k), spread(segs).map(t => t * Math.PI * 2), (u, v) => { const k = clamp(Math.floor(u), 0, ds.length - 2), t = u - k, r = lerp(ds[k][1], ds[k + 1][1], t); return [X + Math.sin(v) * r, Y + Math.cos(v) * r, e.z + lerp(ds[k][0], ds[k + 1][0], t)]; }, (p, u) => { const d = [p[0] - X, p[1] - Y], r = Math.hypot(...d), k = (u - (ds.length - 1 - Z([4, 2, 1]))) / Z([4, 2, 1]); return [d[0] / r * Math.sign(k || 1) * Math.min(1, Math.abs(k)), d[1] / r * Math.sign(k || 1) * Math.min(1, Math.abs(k)), Math.max(0.05, 1 - Math.abs(k))]; }, { look: LIP });
      const step = Z([10, 5, 2]), dd = spread(step).map(t => lerp(lip, far, t)), tooth = (d, v) => e.chevrons && Q < 2 && d > far - 0.01 ? 0.2 * Math.abs(((v / (Math.PI * 2) * e.chevrons) % 1 + 1) % 1 - 0.5) * 2 : 0;
      for (const left of [true, false]) sheet(dd, spread(segs / 2).map(t => (left ? 1 : -1) * t * Math.PI), (d, v) => { const r = R(d); return [X + Math.sin(v) * r, Y + Math.cos(v) * r, e.z - d + tooth(d, v)]; }, p => [p[0] - X, p[1] - Y, 0], { group: 0, look: [[1, 1, 1], 0.3, 0], uv: (p) => uvPod(L, left, p[1] - Y, e.z - p[2]), range: [lip, far, -Math.PI, Math.PI] });
      turned([[e.z - 0.5, inner(0.5)], [e.z - zf - e.fan * 0.36, th]], X, Y, segs, true, { look: DUCT });
      // the fan: its blades, the spinner with its curl, dark behind
      const F = [X, Y, e.z - zf], spun = { bone: i };
      if (Q < 2) {
        const n = e.blades, rows = Z([5, 2]), across = Z([4, 1]);
        for (let b = 0; b < n; b++) for (const face of Q === 0 ? [1, -1] : [1]) sheet(spread(rows), spread(across).map(t => t - 0.5), (f, c) => { const r = lerp(0.28, 0.985, f) * e.fan, beta = lerp(0.42, 1.1, f ** 0.8), w = e.fan * lerp(0.36, 0.5, Math.sin(f * 2.2) * 0.9), a = b / n * Math.PI * 2 + 0.28 * f * f - c * w * Math.sin(beta) / r; return [F[0] + Math.sin(a) * r, F[1] + Math.cos(a) * r, F[2] - c * w * Math.cos(beta) - 0.05 * Math.sin(c * 6)]; }, () => [0, 0, face], { look: (f, c) => c < -0.42 && Q === 0 ? EDGE : BLADE, ...spun });
        turned([[F[2] + e.fan * 0.42, 0.01], [F[2] + e.fan * 0.3, e.fan * 0.12], [F[2] + e.fan * 0.12, e.fan * 0.235], [F[2] - 0.12, e.fan * 0.3]], X, Y, Z([20, 10]), false, { look: SPIN, toward: 0.4 * e.fan, ...spun });
        const cone = t => lerp(0.36, 0.14, t); if (Q === 0) line(spread(16).map(t => { const a = t * Math.PI * 1.7, r = e.fan * lerp(0.075, 0.225, t); return { p: [X + Math.sin(a) * (r + 0.012), Y + Math.cos(a) * (r + 0.012), F[2] + e.fan * cone(t) + 0.02], n: unit([Math.sin(a), Math.cos(a), 0.9]) }; }), e.fan * 0.045, WHITE, false, spun);
      }
      plate(spread(segs / 2).slice(0, -1).map(t => [X + Math.sin(t * Math.PI * 2) * th, Y + Math.cos(t * Math.PI * 2) * th, F[2] - e.fan * (Q < 2 ? 0.34 : 0)]), [0, 0, 1], Q < 2 ? DARK : [[0.07, 0.072, 0.08], 0.5, 0.4]);
      // behind: the cold air's way out round the hot core, and the core's round its plug
      const [cd, cr, ce] = e.core, [pd, pr] = e.plug, re = R(far), dk = far - 0.7;
      turned([[e.z - far + (e.chevrons ? 0.1 : 0), re - 0.02], [e.z - dk, re - 0.03]], X, Y, segs, true, { look: DUCT }); plate(spread(segs / 2).slice(0, -1).map(t => [X + Math.sin(t * Math.PI * 2) * (re - 0.02), Y + Math.cos(t * Math.PI * 2) * (re - 0.02), e.z - dk - 0.02]), [0, 0, -1], DARK);
      turned([[e.z - dk, cr], [e.z - lerp(far, cd, 0.35), lerp(cr, ce, 0.25)], [e.z - lerp(far, cd, 0.7), lerp(cr, ce, 0.62)], [e.z - cd, ce]], X, Y, Z([32, 14, 8]), false, { look: CORE });
      plate(spread(Z([20, 12, 8])).slice(0, -1).map(t => [X + Math.sin(t * Math.PI * 2) * ce, Y + Math.cos(t * Math.PI * 2) * ce, e.z - cd + (Q < 2 ? 0.25 : 0)]), [0, 0, -1], DARK);
      turned([[e.z - cd + 0.25, pr], [e.z - lerp(cd, pd, 0.35), pr * 0.86], [e.z - lerp(cd, pd, 0.7), pr * 0.48], [e.z - pd, 0.03]], X, Y, Z([20, 10, 6]), false, { look: PLUG });
      if (Q === 0) { turned([[e.z - cd, ce], [e.z - cd + 0.25, ce - 0.03]], X, Y, 32, true, { look: DUCT }); // and the little fin on its shoulder
        const a = -g * 0.95, r0 = R(1.6), f = (d, h) => [X + Math.sin(a) * (R(d) + h), Y + Math.cos(a) * (R(d) + h), e.z - d], sd = [Math.cos(a), -Math.sin(a), 0]; for (const k of [1, -1]) plate([f(1.1, -0.02), f(2.5, -0.02), f(2.5, 0.3), f(1.9, 0.27)].map(p => add(p, sd, 0.012 * k)), sd.map(q => q * k), WHITE, 0, 1, 0); void r0; }
      // the pylon it hangs from
      const rx = wing.rowAt(0, e.x), le = wing.le(rx), te = wing.te(rx), z1 = e.z - Math.min(1.3, far * 0.24), z0 = lerp(le[2], te[2], 0.62), pw = e.fan * 0.17 * e.pylon + 0.06, zt = le[2] - 0.35;
      const top = z => z < zt ? yWing(e.x, z, true) - 0.1 : (() => { const t = (z1 - z) / (z1 - zt), a = Y + R(e.z - z1) - 0.05, b = yWing(e.x, zt, true) - 0.06, own = Y + R(clamp(e.z - z, 0, far)) + 0.04; return Math.max(e.z - z < far ? Math.min(own + 0.5, own + 0.0 + t * 0.35) : -9, lerp(a, b, smooth(t) * 0.75 + t * 0.25)); })();
      const bottom = z => { const d = e.z - z; if (d < zf + e.fan * 0.45) return Y + R(Math.max(0, d)) - 0.07; if (d < far - 0.2) return Y + cr * 0.7; const t = (d - far + 0.2) / (e.z - z0 - far + 0.2); return Math.min(lerp(Y + cr * 0.72, yWing(e.x, z0, false) - 0.02, t ** 1.5), top(z) - 0.02); };
      sheet(spread(Z([16, 9, 5])).map(t => lerp(z1, z0, t)), spread(Z([12, 8, 4])).map(t => t * Math.PI * 2 + (Q === 2 ? Math.PI / 4 : 0)), (z, a) => { const t = (z1 - z) / (z1 - z0), w = pw * Math.min(1, Math.sqrt(t / 0.16)) * Math.min(1, ((1 - t) / 0.4) ** 0.7 + 0.04), A = top(z), B = bottom(z), p = 0.5; const c = Math.cos(a), n = Math.sin(a); return [X + w * Math.sign(n) * Math.abs(n) ** p, (A + B) / 2 + (A - B) / 2 * Math.sign(c) * Math.abs(c) ** p, z]; }, (p, z) => [p[0] - X, (p[1] - (top(z) + bottom(z)) / 2) * 0.4, 0], { look: TAIL });
    }

    // ---- undercarriage ----------------------------------------------------------------------------------------------
    const wheel = (c, r, w, bone, side) => {
      const seg = Z([22, 10, 6]), P = Q === 0 ? [[-0.5, 0.56], [-0.5, 0.82], [-0.42, 0.93], [-0.28, 0.985], [0, 1], [0.28, 0.985], [0.42, 0.93], [0.5, 0.82], [0.5, 0.56]] : Q === 1 ? [[-0.5, 0.56], [-0.46, 0.9], [-0.22, 1], [0.22, 1], [0.46, 0.9], [0.5, 0.56]] : [[-0.5, 0.92], [0, 1], [0.5, 0.92]];
      sheet(P.map((_, i) => i), spread(seg).map(t => t * Math.PI * 2), (u, a) => { const i = clamp(Math.floor(u), 0, P.length - 2), t = u - i, k = lerp(P[i][1], P[i + 1][1], t) * r; return [c[0] + lerp(P[i][0], P[i + 1][0], t) * w, c[1] + Math.cos(a) * k, c[2] + Math.sin(a) * k]; }, p => [(p[0] - c[0]) * 1.2, p[1] - c[1], p[2] - c[2]], { look: TYRE, bone });
      for (const g of [1, -1]) { const disc = (x, k) => spread(seg).slice(0, -1).map(t => [c[0] + g * x * w, c[1] + Math.cos(t * Math.PI * 2) * k * r, c[2] + Math.sin(t * Math.PI * 2) * k * r]);
        if (Q === 2) { if (g === side) plate(disc(0.5, 0.92), [g, 0, 0], TYRE, bone); continue; }
        plate(disc(0.36, 0.57), [g, 0, 0], HUB, bone); if (Q === 0) { plate(disc(0.4, 0.2), [g, 0, 0], GREY, bone); for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2, q = [c[0] + g * 0.365 * w, c[1] + Math.cos(a) * r * 0.39, c[2] + Math.sin(a) * r * 0.39]; plate(spread(6).slice(0, -1).map(t => add(q, [0, Math.cos(t * Math.PI * 2) * r * 0.06, Math.sin(t * Math.PI * 2) * r * 0.06])), [g, 0, 0], DARK, bone); } } }
    };
    const seg = Z([12, 6, 4]);
    { const b = noseLeg, r = N.r, y = r, Y = ny; for (const g of [1, -1]) wheel([g * N.twin, y, N.z], r, N.w, b, g);
      rod([-N.twin, y, N.z], [N.twin, y, N.z], r * 0.2, seg, LEG, b); rod([0, y, N.z], [0, lerp(y, Y, 0.45), N.z], r * 0.2, seg, CHROME, b); rod([0, lerp(y, Y, 0.36), N.z], [0, Y, N.z], r * 0.3, seg, LEG, b);
      if (Q < 2) { rod([0, lerp(y, Y, 0.62), N.z], [0, Y - 0.1, N.z + (Y - y) * 0.62], r * 0.13, seg, LEG, b); const k = lerp(y, Y, 0.4), m = [0, lerp(y, k, 0.55), N.z - r * 0.62]; box([0, (y + m[1]) / 2 + 0.03, N.z - r * 0.36], [r * 0.34, 0.05, r * 0.8], LEG, b, 0.62); box([0, (k + m[1]) / 2, N.z - r * 0.36], [r * 0.3, 0.05, r * 0.8], LEG, b, -0.62);
        for (const g of [1, -1]) { const c = [g * r * 0.55, lerp(y, Y, 0.72), N.z + r * 0.42]; rod(add(c, [0, 0, -0.1]), c, r * 0.24, Z([12, 8]), GREY, b); plate(spread(Z([12, 8])).slice(0, -1).map(t => [c[0] + Math.sin(t * Math.PI * 2) * r * 0.21, c[1] + Math.cos(t * Math.PI * 2) * r * 0.21, c[2] + 0.008]), [0, 0, 1], LAMP, b); } }
      const len = N.r * 4.4, z0 = N.z - len * 0.18, z1 = N.z + len * 0.82;
      if (Q < 2) { patch([[-0.4, z0], [0.4, z0], [0.4, z1], [-0.4, z1]], (x, z) => ({ p: [x, foot(z, x) - Z([0.012, 0.035]), z], n: [0, -1, 0] }), DARK, 3); parts.get("0|1") && (() => { const v = parts.get("0|1").v, n = 4 * 3 * (1 + 2 * 2) * 3, got = v.splice(v.length - n, n); parts.set(`${noseBay}|1`, { bone: noseBay, group: 1, v: got }); })();
        door.forEach((b, k) => { const g = k ? -1 : 1, x = g * 0.42, h = 0.62; for (const f of [1, -1]) plate([[x, foot(z0, 0.42), z0], [x, foot(z1, 0.42), z1], [x + g * 0.05, foot(z1, 0.42) - h, z1 - 0.12], [x + g * 0.05, foot(z0, 0.42) - h, z0 + 0.12]].map(p => [p[0] + f * 0.02, p[1], p[2]]), [f, 0, 0], f === g ? TAIL : PRIMER, b); }); } }
    for (const { g, m, y, inside, i: b, wheels: w3 } of legs) {
      const X = g.x * m, r = g.r, long = Math.max(...g.axles), top = inside ? [X, y, g.z] : [X + 0.25 * m, y, g.z];
      for (const a of g.axles) { for (const k of [1, -1]) wheel([X + k * g.twin, r, g.z + a], r, g.w, w3, k); rod([X - g.twin, r, g.z + a], [X + g.twin, r, g.z + a], r * 0.17, seg, LEG, w3); }
      if (long) rod([X, r, g.z + long], [X, r, g.z - long], r * 0.2, seg, LEG, w3);
      const k = lerp(r, y, 0.36), at2 = h => lerp3([X, r, g.z], top, (h - r) / (y - r)); rod([X, r, g.z], at2(lerp(r, y, 0.42)), r * 0.19, seg, CHROME, b); rod(at2(k), top, r * 0.27, seg, LEG, b);
      if (Q < 2) { rod(at2(lerp(r, y, 0.5)), inside ? [X, y, g.z - (y - r) * 0.7] : [X - m * (y - r) * 0.55, y - 0.1, g.z], r * 0.13, seg, LEG, b); rod(at2(lerp(r, y, 0.55)), [top[0], y - 0.1, g.z + (y - r) * 0.55], r * 0.11, seg, LEG, b);
        box([X, lerp(r, k, 0.35), g.z - r * 0.45], [r * 0.4, 0.06, r * 0.9], LEG, b, 0.55); box([X, lerp(r, k, 0.82), g.z - r * 0.45], [r * 0.34, 0.06, r * 0.9], LEG, b, -0.55);
        if (Q === 0) { rod(add(at2(k), [r * 0.3, 0, 0]), add(at2(lerp(k, y, 0.9)), [r * 0.3, 0, 0]), 0.025, 6, HOSE, b); rod([X + r * 0.2, r * 1.15, g.z + long * 0.7], add(at2(k), [r * 0.3, 0, 0]), 0.022, 6, HOSE, b); }
        // the door that goes with it
        if (!inside) { const dx = top[0] + m * (r * 0.34), h0 = lerp(r, y, 0.38), w = r * 1.5; for (const f of [1, -1]) plate([[dx, y - 0.02, g.z + w * 0.8], [dx, y - 0.02, g.z - w * 0.8], [dx - m * 0.2, h0, g.z - w * 0.55], [dx - m * 0.2, h0, g.z + w * 0.55]].map(p => [p[0] + f * 0.025, p[1], p[2]]), [f, 0, 0], f === m ? WING : PRIMER, b); } }
      if (inside && Q < 2) for (const f of [1, -1]) for (const e of [1, -1]) plate([[X + f * 0.75, s.belly[3] + 0.1, g.z + 1.2], [X + f * 0.75, s.belly[3] + 0.1, g.z - 1.4], [X + f * 0.95, s.belly[3] - 0.75, g.z - 1.2], [X + f * 0.95, s.belly[3] - 0.75, g.z + 1]].map(p => [p[0] + e * 0.02, p[1], p[2]]), [e, 0, 0], e === f ? TAIL : PRIMER, b);
    }

    // ---- joined up: bones in order, the gear's last ----------------------------------------------------------------------
    const verts = [], index = [], ranges = [];
    for (const group of [0, 1]) {
      const from = index.length, list = [...parts.values()].filter(p => p.group === group && p.v.length).sort((a, b) => (bones[a.bone].name === "gear") - (bones[b.bone].name === "gear")); let gear = -1;
      for (const { bone, v } of list) {
        if (bones[bone].name === "gear" && gear < 0) gear = index.length;
        const map = new Map(), idx = v.map(c => { const k = c.map((q, i) => Math.round(q * (i < 3 ? 1000 : i < 6 ? 60 : i < 8 ? 16384 : 100))).join(); let j = map.get(k); if (j === undefined) { j = verts.length; map.set(k, j); verts.push([...c, bone]); } return j; });
        for (let i = 0; i < idx.length; i += 3) if (idx[i] !== idx[i + 1] && idx[i + 1] !== idx[i + 2] && idx[i] !== idx[i + 2]) index.push(idx[i], idx[i + 1], idx[i + 2]);
      }
      ranges.push([from, index.length - from, (gear < 0 ? index.length : gear) - from]);
    }
    lods.push({ verts, index, ranges });
  }

  // ---- the gear's poses, from up to down ------------------------------------------------------------------------------
  const folding = bones.filter(b => b.name === "gear"), pose = new Float32Array(folding.length * POSES * 7); let o = 0; const T = new THREE.Vector3(), R = new THREE.Quaternion(), P = new THREE.Vector3();
  for (const b of folding) for (let k = 0; k < POSES; k++) { const f = b.fold, t = k / (POSES - 1), down = smooth((t - f.from) / (f.to - f.from)); R.setFromAxisAngle(P.set(...f.axis), f.angle * (1 - down)); P.set(...f.point); T.copy(P).applyQuaternion(R).negate().add(P); if (f.level) { T.set(...f.level).sub(P).applyQuaternion(R).add(P); T.x -= f.level[0]; T.y -= f.level[1]; T.z -= f.level[2]; R.identity(); } pose.set([T.x, T.y, T.z, R.x, R.y, R.z, R.w], o); o += 7; }
  const box = new THREE.Box3(); for (const v of lods[0].verts) box.expandByPoint(P.set(v[0], v[1], v[2])); const size = box.getSize(new THREE.Vector3());
  // where its lamps are
  const tipR = (() => { const rw = s.wing.findIndex(r => r[0] >= s.winglet); return s.fence ? s.wing.length - 1.2 : (rw < 0 ? s.wing.length - 1 : rw) - 0.35; })(), tl = wing.place(tipR, 0), top = at(6), f3 = v => v.map(q => +q.toFixed(3)), root = wing.place(wing.rowAt(0, at(8).w + 0.9), 0);
  const head = {
    type: id, bones: bones.map(({ fold, ...b }) => ({ ...b, ...(b.point ? { point: f3(b.point), axis: b.axis.map(q => +q.toFixed(4)) } : {}) })), poses: POSES, size: f3([size.z, size.x, size.y]),
    ground: +box.min.y.toFixed(3), nose: [+N.z.toFixed(2), 0], main: [0, 0], radius: +(Math.hypot(s.length / 2, s.span / 2) * 0.86).toFixed(1),
    lamps: { left: f3([tl[0], tl[1], tl[2] + 0.1]), right: f3([-tl[0], tl[1], tl[2] + 0.1]), tail: f3([0, at(END).c, END - 0.1]), top: f3([0, top.t + 0.12, 6]), belly: f3([0, s.belly[3] - 0.12, 4]), landing: f3([root[0], root[1], root[2] + 0.1]), taxi: f3([0, lerp(N.r, ny, 0.72), N.z + N.r * 0.5]) },
  };
  writePlane(`${out}/${id}.bin`, head, pose, lods, { places: 750 });
  const bad = lods[0].verts.filter(v => v.some(q => !Number.isFinite(q))).length;
  console.log(id, `${head.size.map(q => q.toFixed(2)).join(" x ")} (${s.length} x ${s.span} x ${s.height}) ground ${head.ground}`, lods.map(l => `${l.verts.length}/${l.index.length / 3}`).join("  "), bad ? `BAD ${bad}` : "", `bones ${bones.length}`);
}
for (const id of only ? only.split(",") : Object.keys(SHAPES)) build(id);
