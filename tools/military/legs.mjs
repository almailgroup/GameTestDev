/**
 * Landing gear for the two big ones, whose models have none that's down: wheels, legs, struts and doors at their real places, each leg a
 * part of its own on its pin. `uv(kind)`: where on the sheet its paint is ("tyre", "steel", "white", "skin"). fold: degrees, + forwards
 * (or, for a leg that swings sideways, + towards the plane's right).
 */
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); };
function maker(uv) {
  const v = [], put = (p, n, k) => v.push(...p, ...n, 1, 0, 0, 1, ...uv(k));
  const quad = (p, n, k) => { for (const i of [0, 1, 2, 0, 2, 3]) put(p[i], n[i], k); };
  /** turned about the line from a along d: [how far along, how far out] … */
  const lathe = (a, d, shape, k, seg = 20) => {
    d = norm(d); const u = norm(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), w = cross(d, u), at = (s, r, q) => a.map((x, i) => x + d[i] * s + (u[i] * Math.cos(q) + w[i] * Math.sin(q)) * r);
    for (let j = 1; j < shape.length; j++) { const [s0, r0, kk] = shape[j - 1], [s1, r1] = shape[j], l = Math.hypot(s1 - s0, r1 - r0); if (l < 1e-6) continue; const nr = (s1 - s0) / l, ns = -(r1 - r0) / l;
      for (let i = 0; i < seg; i++) { const q0 = i / seg * 2 * Math.PI, q1 = (i + 1) / seg * 2 * Math.PI, n = q => d.map((x, c) => x * ns + (u[c] * Math.cos(q) + w[c] * Math.sin(q)) * nr); quad([at(s0, r0, q0), at(s0, r0, q1), at(s1, r1, q1), at(s1, r1, q0)], [n(q0), n(q1), n(q1), n(q0)], kk ?? k); } }
  };
  const rod = (a, b, r, k = "steel", r1 = r) => { const d = b.map((x, i) => x - a[i]), l = Math.hypot(...d); lathe(a, d, [[0, 0], [0, r], [l, r1], [l, 0]], k, 14); };
  const wheel = ([x, y, z], r, w) => lathe([x - w / 2, y, z], [1, 0, 0], [[w * 0.3, 0, "steel"], [w * 0.22, r * 0.2, "steel"], [w * 0.26, r * 0.42, "steel"], [w * 0.06, r * 0.52, "steel"], [w * 0.05, r * 0.57, "tyre"], [0, r * 0.74, "tyre"], [w * 0.06, r * 0.9, "tyre"], [w * 0.2, r * 0.985, "tyre"], [w * 0.4, r, "tyre"], [w * 0.6, r, "tyre"], [w * 0.8, r * 0.985, "tyre"], [w * 0.94, r * 0.9, "tyre"], [w, r * 0.74, "tyre"], [w * 0.95, r * 0.57, "steel"], [w * 0.94, r * 0.52, "steel"], [w * 0.74, r * 0.42, "steel"], [w * 0.78, r * 0.2, "steel"], [w * 0.7, 0]], "tyre", 32);
  const box = (c, h, k) => { for (let a = 0; a < 3; a++) for (const s of [1, -1]) { const b = (a + 1) % 3, e = (a + 2) % 3, n = [0, 0, 0]; n[a] = s; const P = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([p, q]) => { const r = c.slice(); r[a] += s * h[a]; r[b] += p * h[b] * s; r[e] += q * h[e]; return r; }); quad(P, [n, n, n, n], k); } };
  return { v, rod, wheel, box };
}
export function legsOf(id, uv) {
  const legs = [], leg = (name, pin, axis, fold, make) => { const m = maker(uv); make(m); legs.push({ name, pin, axis, fold, v: m.v }); };
  if (id === "e767") {
    leg("legNose", [0, 2.6, 19.7], [1, 0, 0], 95, m => {
      for (const s of [1, -1]) m.wheel([s * 0.31, 0.47, 19.7], 0.47, 0.32);
      m.rod([-0.45, 0.47, 19.7], [0.45, 0.47, 19.7], 0.07); m.rod([0, 0.47, 19.7], [0, 1.5, 19.7], 0.075); m.rod([0, 1.15, 19.7], [0, 2.9, 19.7], 0.13, "white"); m.rod([0, 1.5, 19.75], [0, 2.7, 20.9], 0.06, "white"); m.rod([0, 0.6, 19.6], [0, 1.0, 19.35], 0.035); m.rod([0, 1.0, 19.35], [0, 1.4, 19.6], 0.035);
      for (const s of [1, -1]) { m.box([s * 0.56, 2.0, 19.4], [0.02, 0.36, 0.85], "white"); m.rod([s * 0.13, 1.75, 19.84], [s * 0.17, 1.75, 19.95], 0.1, "steel"); }
    });
    for (const s of [1, -1]) leg(s > 0 ? "legLeft" : "legRight", [s * 4.65, 3.3, 0], [0, 0, 1], s * 88, m => {
      const x = s * 4.65; for (const z of [0.71, -0.71]) { for (const q of [1, -1]) m.wheel([x + q * 0.57, 0.58, z], 0.58, 0.44); m.rod([x - 0.75, 0.58, z], [x + 0.75, 0.58, z], 0.09); }
      m.rod([x, 0.58, 0.85], [x, 0.58, -0.85], 0.12, "white"); m.rod([x, 0.6, 0], [x, 1.7, 0], 0.13); m.rod([x, 1.4, 0], [x, 3.6, 0], 0.21, "white"); m.rod([x, 1.7, 0], [x - s * 1.9, 3.3, 0], 0.08, "white"); m.rod([x, 1.9, 0.1], [x, 3.5, 1.3], 0.08, "white"); m.rod([x, 0.75, -0.18], [x, 1.2, -0.52], 0.045); m.rod([x, 1.2, -0.52], [x, 1.65, -0.18], 0.045);
      m.box([x + s * 0.36, 2.55, 0], [0.025, 0.75, 0.6], "white");
    });
  }
  if (id === "b52") {
    for (const [n, z, f] of [["Front", 7.7, 92], ["Back", -7.6, -92]]) for (const s of [1, -1]) leg(`leg${n}${s > 0 ? "Left" : "Right"}`, [s * 0.95, 1.95, z], [1, 0, 0], f, m => {
      const x = s * 1.25; for (const q of [1, -1]) m.wheel([x + q * 0.43, 0.7, z], 0.7, 0.46); m.rod([x - 0.6, 0.7, z], [x + 0.6, 0.7, z], 0.11); m.rod([x, 0.7, z], [s * 1.0, 1.5, z], 0.12); m.rod([s * 1.1, 1.15, z], [s * 0.92, 2.3, z], 0.19, "white"); m.rod([s * 1.08, 1.2, z], [s * 0.9, 1.9, z + 1.1], 0.07, "white");
      m.box([s * 1.62, 1.15, z + Math.sign(f) * 1.35], [0.03, 0.42, 0.8], "skin");
    });
    for (const s of [1, -1]) leg(s > 0 ? "legTipLeft" : "legTipRight", [s * 21.6, 4.75, -5.2], [0, 0, 1], s * -86, m => {
      const x = s * 21.6; m.wheel([x, 0.42, -5.2], 0.42, 0.26); m.rod([x - 0.2, 0.42, -5.2], [x + 0.2, 0.42, -5.2], 0.05); m.rod([x + s * 0.2, 0.42, -5.2], [x + s * 0.1, 1.1, -5.2], 0.05); m.rod([x, 1.0, -5.2], [x, 2.9, -5.2], 0.075); m.rod([x, 2.3, -5.2], [x, 4.9, -5.2], 0.13, "white"); m.rod([x, 2.9, -5.2], [x - s * 1.0, 4.8, -5.2], 0.05, "white"); m.box([x + s * 0.17, 3.7, -5.2], [0.02, 0.9, 0.24], "skin");
    });
  }
  return legs;
}
