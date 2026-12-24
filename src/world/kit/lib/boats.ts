import { rng, type Kit, type Shape } from "../Kit";

/** the pleasure boats in the marinas: one hull for all of them, flared and pointed, not a box with a wedge on it */

type V3 = [number, number, number];

/** a flat facing up, whichever way round it's given */
function upQuad(k: Kit, a: V3, b: V3, c: V3, d: V3, col: string, o?: Shape): void {
  const s = (a[0] * b[2] - b[0] * a[2]) + (b[0] * c[2] - c[0] * b[2]) + (c[0] * d[2] - d[0] * c[2]) + (d[0] * a[2] - a[0] * d[2]);
  if (s < 0) k.quad(a, b, c, d, col, o); else k.quad(d, c, b, a, col, o);
}

/** a boat's hull, bow along +z, its waterline at 0: five stations from the transom to the stem, flaring to the rail; the deck sunk a little in it, bare boards aft */
function hullOf(k: Kit, L: number, B: number, H: number, hull: string, decks: readonly string[] = ["#b98f5c", "#c9ad82", "#ebe8e0"]): void {
  const st = [[-0.5, 0.92, 0], [-0.2, 1, 0.02], [0.12, 0.96, 0.1], [0.34, 0.6, 0.24], [0.5, 0.02, 0.42]] as const;
  k.lod(0);
  for (let i = 0; i + 1 < st.length; i++) for (const s of [-1, 1]) {
    const a = st[i]!, b = st[i + 1]!, p: V3 = [s * B * a[1] * 0.78, -0.5, a[0] * L * 0.96], q: V3 = [s * B * b[1] * 0.78, -0.5, b[0] * L * 0.96], u: V3 = [s * B * b[1], H + b[2], b[0] * L], v: V3 = [s * B * a[1], H + a[2], a[0] * L];
    if (s > 0) k.quad(q, p, v, u, hull); else k.quad(p, q, u, v, hull);
  }
  k.quad([-B * 0.72, -0.5, -L * 0.48], [-B * 0.92, H, -L / 2], [B * 0.92, H, -L / 2], [B * 0.72, -0.5, -L * 0.48], hull, { both: true });
  for (let i = 0; i + 1 < st.length; i++) { const a = st[i]!, b = st[i + 1]!; upQuad(k, [-B * a[1], H + a[2] - 0.12, a[0] * L], [B * a[1], H + a[2] - 0.12, a[0] * L], [B * b[1], H + b[2] - 0.12, b[0] * L], [-B * b[1], H + b[2] - 0.12, b[0] * L], decks[Math.min(i, 2)]!); }
}

/** a day boat under 10 m, bow along +z: an open cockpit with its seats, a console and screen under a hard top on posts, the outboard on the stern */
export function dayBoat(k: Kit, L: number, colour: string): void {
  const B = L * 0.165, H = 0.78;
  hullOf(k, L, B, H, "#f1f0ea", ["#e2ddcf", "#e2ddcf", "#efece3"]);
  k.lod(1);
  // (the hull's stripe under the rail, following it to the bow)
  for (const s of [-1, 1]) for (const [z0, b0, r0, z1, b1, r1] of [[-0.5, 0.92, 0, -0.2, 1, 0.02], [-0.2, 1, 0.02, 0.12, 0.96, 0.1], [0.12, 0.96, 0.1, 0.34, 0.6, 0.24]] as const) {
    const at = (z: number, b: number, r: number, t: number): V3 => [s * (B * b * (0.78 + 0.22 * t) + 0.02), -0.5 + (H + r + 0.5) * t, z * L * (0.96 + 0.04 * t)];
    k.quad(at(z0, b0, r0, 0.68), at(z1, b1, r1, 0.68), at(z1, b1, r1, 0.86), at(z0, b0, r0, 0.86), colour, { both: true });
  }
  k.box(0, H - 0.12, L * 0.02, B * 0.9, 0.95, L * 0.09, "#f4f3ee");
  k.quad([-B * 0.45, H + 0.8, L * 0.085], [B * 0.45, H + 0.8, L * 0.085], [B * 0.42, H + 1.3, L * 0.045], [-B * 0.42, H + 1.3, L * 0.045], "#24323c", { gloss: 0.9, both: true });
  k.box(0, H + 1.75, -L * 0.03, B * 1.5, 0.08, L * 0.24, colour);
  k.box(0, H - 0.12, -L * 0.14, B * 1.1, 0.5, 0.5, "#e9e2d0"); k.box(0, H - 0.12, -L * 0.4, B * 1.5, 0.42, 0.5, "#e9e2d0");
  k.box(0, H - 0.45, -L * 0.5 - 0.3, 0.42, 1.0, 0.6, "#26292d"); k.box(0, -0.75, -L * 0.5 - 0.3, 0.12, 1.1, 0.22, "#26292d");
  k.lod(2);
  for (const s of [-1, 1]) for (const z of [L * 0.07, -L * 0.13]) k.beam(s * B * 0.66, H - 0.1, z, s * B * 0.62, H + 1.76, z, 0.05, "#c9cdd0");
  for (const s of [-1, 1]) k.beam(s * B * 0.9, H + 0.45, L * 0.14, s * B * 0.08, H + 0.75, L * 0.48, 0.035, "#dfe3e5");
  k.solid(0, 0, B * 2, L, -0.5, H);
  k.lod(0);
}

/** what's on a boat's deck: the seams of its teak in the cockpit, a bench across the stern, the wheel, cushions and a hatch forward, cleats */
function boatDeck(k: Kit, L: number, B: number, H: number, sail: boolean): void {
  const y = H - 0.12;
  k.lod(1);
  k.box(0, y, -L * 0.44, B * 1.4, 0.48, 0.55, sail ? "#3b5a7a" : "#d8c9a8");
  k.quad([-B * 0.3, H + 0.2, L * 0.36], [B * 0.3, H + 0.2, L * 0.36], [B * 0.42, H + 0.12, L * 0.25], [-B * 0.42, H + 0.12, L * 0.25], "#e6dcc4");
  k.lod(2);
  for (let i = -2; i <= 2; i++) k.quad([i * B * 0.3 - 0.02, y + 0.032, -L * 0.24], [i * B * 0.3 + 0.02, y + 0.032, -L * 0.24], [i * B * 0.3 + 0.02, y + 0.02, -L * 0.42], [i * B * 0.3 - 0.02, y + 0.02, -L * 0.42], "#6f5334");
  if (sail) { k.box(0, y, -L * 0.3, 0.16, 0.9, 0.16, "#d8dadb"); k.cyl(0, y + 0.9, -L * 0.3, 0.3, 0.07, "#c9cccd", { seg: 8 }); }
  k.lod(0);
}

/** a boat at its berth, `len` m long (or as it comes), bow along +z: a motor yacht with a raked wheelhouse, its bigger sister with a flying bridge, or a sailing boat under bare poles */
export function craft(k: Kit, seed: number, len?: number): void {
  const r = rng(seed), kind = r(), L = len ?? (kind < 0.24 ? 12 + r() * 4 : 11 + r() * 10), B = L * (kind < 0.24 ? 0.135 : 0.15), hull = r() < 0.78 ? "#f4f4f1" : r() < 0.5 ? "#22324a" : "#7d1f25", H = kind < 0.24 ? 1.1 : 1.35 + L * 0.02, trim = ["#274d7a", "#8a2a2a", "#2c6e63", "#3a3d42"][Math.floor(r() * 4)]!;
  hullOf(k, L, B, H, hull);
  boatDeck(k, L, B, H, kind < 0.24);
  if (kind < 0.24) {
    // (a sailing boat: a low coachroof, the mast and boom, the sail furled along it)
    k.box(0, H - 0.1, L * 0.04, B * 1.0, 0.55, L * 0.34, "#f2f1ec");
    k.beam(0, H, L * 0.1, 0, L * 1.18, L * 0.1, 0.14, "#d5d8d9"); k.lod(1); k.beam(0, H + 1.3, L * 0.09, 0, H + 1.4, -L * 0.34, 0.26, trim);
    for (const z of [L * 0.49, -L * 0.48]) k.beam(0, L * 1.16, L * 0.1, 0, H, z, 0.03, "#b8bcbe");
    for (const s of [-1, 1]) k.beam(0, L * 1.0, L * 0.1, s * B, H, L * 0.06, 0.03, "#b8bcbe");
  } else {
    const h1 = 1.55, z0 = -L * 0.3, z1 = L * 0.2, w = B * 0.8;
    // the deckhouse: raked glass forward, a dark band of windows along its sides
    const lo: V3[] = [[-w, H - 0.1, z0], [w, H - 0.1, z0], [w * 0.8, H, z1], [-w * 0.8, H, z1]], hi: V3[] = [[-w * 0.92, H + h1, z0], [w * 0.92, H + h1, z0], [w * 0.74, H + h1, z1 - L * 0.12], [-w * 0.74, H + h1, z1 - L * 0.12]];
    k.quad(lo[1]!, lo[0]!, hi[0]!, hi[1]!, "#33434d", { gloss: 0.8 }); k.quad(lo[2]!, lo[1]!, hi[1]!, hi[2]!, "#f4f4f1"); k.quad(lo[0]!, lo[3]!, hi[3]!, hi[0]!, "#f4f4f1"); k.quad(lo[3]!, lo[2]!, hi[2]!, hi[3]!, "#24323c", { gloss: 0.9, night: 0.2 }); k.quad(hi[3]!, hi[2]!, hi[1]!, hi[0]!, "#eceae4");
    k.lod(1);
    for (const s of [-1, 1]) { const g = (t: number, y: number): V3 => { const bx = w + (w * 0.8 - w) * t, tx = w * 0.92 + (w * 0.74 - w * 0.92) * t, zz = z0 + (z1 - L * 0.12 * y - z0) * t; return [s * (bx + (tx - bx) * y + 0.05), H + h1 * y, zz]; }; const q = [g(0.08, 0.42), g(0.9, 0.42), g(0.86, 0.8), g(0.08, 0.8)] as const; if (s > 0) k.quad(q[1], q[0], q[3], q[2], "#24323c", { gloss: 0.9, night: 0.35 }); else k.quad(q[0], q[1], q[2], q[3], "#24323c", { gloss: 0.9, night: 0.35 }); }
    if (L > 15) { k.box(0, H + h1, z0 + L * 0.16, w * 1.3, 0.75, L * 0.2, "#f4f4f1"); k.quad([-w * 0.62, H + h1 + 0.75, z0 + L * 0.26], [w * 0.62, H + h1 + 0.75, z0 + L * 0.26], [w * 0.5, H + h1 + 1.3, z0 + L * 0.22], [-w * 0.5, H + h1 + 1.3, z0 + L * 0.22], "#24323c", { both: true, gloss: 0.9 }); for (const s of [-1, 1]) k.beam(s * w * 0.7, H + h1, z0 + 0.5, s * w * 0.5, H + h1 + 1.9, z0 + 1.0, 0.14, "#eceae4"); k.box(0, H + h1 + 1.9, z0 + 1.0, w * 1.2, 0.16, 0.8, "#eceae4"); }
    k.lod(2);
    for (const s of [-1, 1]) k.quad([s * (B + 0.015), H - 0.42, -L * 0.3], [s * (B + 0.015), H - 0.42, L * 0.1], [s * (B + 0.015), H - 0.28, L * 0.1], [s * (B + 0.015), H - 0.28, -L * 0.3], trim, { both: true });
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { const t = 0.16 + i * 0.09, w0 = B * (t < 0.34 ? 0.96 + (0.6 - 0.96) * (t - 0.12) / 0.22 : 0.6 + (0.02 - 0.6) * (t - 0.34) / 0.16); k.box(s * w0 * 0.95, H + 0.1, t * L, 0.04, 0.6, 0.04, "#c9cccd"); }
  }
  k.lod(0);
}
