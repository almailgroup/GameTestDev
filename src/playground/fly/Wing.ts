import * as THREE from "three";

/**
 * A plane's wing made to work. The airport's models (world/real/airfield/planeModel.ts) have gear, flaps, fans, elevators and
 * rudder that move; for the one the player flies, its wing is cut here along the lines real ones are: slats off the
 * leading edge, ailerons off the trailing one, spoilers out of its back, each closed where it was cut and free to turn. And
 * all of the wing is tied to a row of stations along it, so it bends. Only numbers in, only numbers out.
 *
 * Places in the model's own frame, `u` out from its middle, z toward the nose, the same for both wings.
 */
export type Uz = readonly [number, number];
type Line = readonly Uz[];
export type PanelKind = "slat" | "aileron" | "inner" | "spoiler";
/** a panel from `u0` to `u1` out, between two lines across the chord (z at each end) */
export interface Panel { kind: PanelKind; u0: number; u1: number; /** z at u0 and at u1: its foremost edge, its rearmost */ front: Uz; back: Uz }
export interface WingPlan {
  /** where its middle is across the file; where the wing leaves the body, and its tip; between which z it all lies */
  middle: number; root: number; tip: number; from: number; to: number;
  /** the leading edge's z and the underside's y, at some places out */
  lead: Line; under: Line;
  /** engines hung from it: middle, half their breadth */
  engines: readonly Uz[];
  panels: readonly Panel[];
  /** how far its tip rises from standing to flying (m) */
  bend: number;
}
export const lineAt = (l: Line, u: number): number => { let i = 1; while (i < l.length - 1 && u > l[i]![0]) i++; const a = l[i - 1]!, b = l[i]!; return a[1] + (b[1] - a[1]) * (u - a[0]) / (b[0] - a[0]); };

/** The DC-10's, measured off the model, its panels where the real one's are: slats, an aileron near the tip and one between the flaps, five spoilers. */
const LEAD: Line = [[3.4, 5.75], [24.85, -11.13]], FLAP: Line = [[9.6, -5.32], [17.4, -9.44]];
const slat = (u0: number, u1: number): Panel => { const l = (u: number) => lineAt(LEAD, u), deep = (u: number) => 1.02 - (u - 3.4) * 0.021; return { kind: "slat", u0, u1, front: [l(u0) + 0.4, l(u1) + 0.4], back: [l(u0) - deep(u0), l(u1) - deep(u1)] }; };
const spoiler = (u0: number, u1: number, l: Line, deep: number): Panel => ({ kind: "spoiler", u0, u1, front: [lineAt(l, u0) + deep, lineAt(l, u1) + deep], back: [lineAt(l, u0) + 0.14, lineAt(l, u1) + 0.14] });
export const DC10_WING: WingPlan = {
  middle: -0.25, root: 3.05, tip: 24.95, from: -15, to: 9, lead: LEAD, under: [[3.4, 3.37], [6, 4.02], [10, 4.67], [17.4, 5.13], [24.8, 5.54]], engines: [[8.23, 1.55]], bend: 1.5,
  panels: [
    slat(3.5, 7.5), slat(8.75, 12.6), slat(12.6, 16.5), slat(16.5, 20.35), slat(20.35, 24.2),
    { kind: "aileron", u0: 17.72, u1: 23.9, front: [-9.72, -12.72], back: [-11.6, -14.6] }, { kind: "inner", u0: 7.5, u1: 9.05, front: [-4.98, -5.3], back: [-8, -8] },
    spoiler(3.9, 6.8, [[3.4, -3.9], [7, -4.43]], 0.98), spoiler(10.15, 11.9, FLAP, 1.12), spoiler(11.96, 13.7, FLAP, 1.12), spoiler(13.76, 15.5, FLAP, 1.12), spoiler(15.56, 17.25, FLAP, 1.12),
  ],
};

/** how many stations there are along each wing */
export const STATIONS = 11;
/** how a wing held at its root bends when it's lifted all along: how high it is and how steep, `e` of the way out, for 1 at the tip */
export const bent = (e: number): number => { const k = Math.min(1.05, Math.max(0, e)); return k * k * (3 - k) / 2; }, steep = (e: number): number => { const k = Math.min(1.05, Math.max(0, e)); return (6 * k - 3 * k * k) / 2; };

/** what corners are tied to: which moving part (the model's own bones first, then each panel, the left wing's and then the right's), and at which station of which wing (−1: the body) */
export interface Tie { part: number; station: number; side: 1 | -1 }
export interface Worked {
  geometry: THREE.BufferGeometry; ties: Tie[];
  /** its two parts' triangles (painted, bare): from, all of them, how many without the gear's (which come last) */
  ranges: [number, number, number][];
  /** each panel's line it turns about: a point on it, and the way along it (outward), left wing's and then the right's */
  hinges: { panel: Panel; side: 1 | -1; at: THREE.Vector3; axis: THREE.Vector3 }[];
  /** the model's own bones that are legs with wheels: which of the plane's legs (0 nose, 1 left, 2 right, 3 middle; −1: not one) */
  legs: Int8Array;
}
/** a corner: which of the model's it is (−1: a new one), and all it carries: place 3, normal 3, picture 2, colour 4, surface 3 */
interface Corner { id: number; d: number[] }
const mix = (a: Corner, b: Corner, k: number): Corner => ({ id: -1, d: a.d.map((v, i) => v + (b.d[i]! - v) * k) });
/** cut by a line in (u, z): what's on the side where a·u + b·z ≥ c, and what's on the other */
function cut(poly: Corner[], s: 1 | -1, mid: number, a: number, b: number, c: number): [Corner[], Corner[]] {
  const far = poly.map(q => a * (q.d[0]! - mid) * s + b * q.d[2]! - c), on: Corner[] = [], off: Corner[] = [];
  if (far.every(f => f >= -1e-6)) return [poly, off]; if (far.every(f => f <= 1e-6)) return [on, poly];
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length, p = poly[i]!, f = far[i]!, g = far[j]!;
    if (f >= -1e-6) on.push(p); if (f <= 1e-6) off.push(p);
    if ((f > 1e-6 && g < -1e-6) || (f < -1e-6 && g > 1e-6)) { const q = mix(p, poly[j]!, f / (f - g)); on.push(q); off.push(q); }
  }
  return [on, off];
}
const DARK = [52, 54, 57, 255], METAL = [150, 153, 156, 255];

export function work(g: THREE.BufferGeometry, bones: readonly { name: string }[], plan: WingPlan, lite = false): Worked {
  const P = g.getAttribute("position"), N = g.getAttribute("normal"), U = g.getAttribute("uv"), C = g.getAttribute("color"), S = g.getAttribute("aSurf"), B = g.getAttribute("skinIndex"), I = g.getIndex()!;
  const { middle: mid, root, tip } = plan, step = (tip - root) / (STATIONS - 1), panels = plan.panels.flatMap(p => [1, -1].map(side => ({ panel: p, side: side as 1 | -1 }))).sort((a, b) => b.side - a.side);
  // (told only of those that are cut: most aren't)
  const all: (Corner | undefined)[] = new Array(P.count), corner = (i: number): Corner => all[i] ??= { id: i, d: read(i) }, body = new Int32Array(P.count).fill(-1), read = (i: number): number[] => ([P.getX(i), P.getY(i), P.getZ(i), N.getX(i), N.getY(i), N.getZ(i), U.getX(i), U.getY(i), C.getX(i) * 255, C.getY(i) * 255, C.getZ(i) * 255, C.getW(i) * 255, S.getX(i) * 255, S.getY(i) * 255, S.getZ(i) * 255]);
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], surf: number[] = [], skin: number[] = [], weight: number[] = [], ties: Tie[] = [], tie = new Map<number, number>(), had = new Map<number, number>();
  const tied = (part: number, station: number, side: 1 | -1): number => { const k = part * 64 + (station + 1) * 2 + (station < 0 || side > 0 ? 1 : 0); let i = tie.get(k); if (i === undefined) { i = ties.length; ties.push({ part, station, side }); tie.set(k, i); } return i; };
  /** a corner of the finished one, `part`'s, on wing `side`, between station `i` and the next (−1: the body's; `held`: all of it as at this far out) */
  const put = (q: Corner, part: number, side: 1 | -1, i: number, held = -1): number => {
    const key = q.id < 0 ? -1 : (q.id * 256 + part) * 32 + i + 1 + (held >= 0 ? 16 : 0); if (key >= 0) { const h = had.get(key); if (h !== undefined) return h; }
    const n = pos.length / 3, d = q.d, u = held >= 0 ? held : (d[0]! - mid) * side; pos.push(d[0]!, d[1]!, d[2]!); nor.push(d[3]!, d[4]!, d[5]!); uv.push(d[6]!, d[7]!); col.push(d[8]!, d[9]!, d[10]!, d[11]!); surf.push(d[12]!, d[13]!, d[14]!, 0);
    if (i < 0) { skin.push(tied(part, -1, 1), 0, 0, 0); weight.push(255, 0, 0, 0); }
    else { const k = Math.round(255 * Math.min(1, Math.max(0, (u - root) / step - i))); skin.push(tied(part, i, side), k ? tied(part, i + 1, side) : 0, 0, 0); weight.push(255 - k, k, 0, 0); }
    if (key >= 0) had.set(key, n); return n;
  };
  const out: [number[], number[]][] = [[[], []], [[], []]], at = (u: number) => Math.min(STATIONS - 2, Math.max(0, Math.floor((u - root) / step + 1e-6)));
  const fan = (into: number[], poly: Corner[], part: number, side: 1 | -1, i: number, held = -1): void => { const n = poly.map(q => put(q, part, side, i, held)); for (let k = 2; k < n.length; k++) if (n[0] !== n[k - 1] && n[k - 1] !== n[k] && n[k] !== n[0]) into.push(n[0]!, n[k - 1]!, n[k]!); };
  /** a piece of wing, cut at each station it crosses */
  const lay = (into: number[], poly: Corner[], part: number, side: 1 | -1): void => {
    let near = Infinity, far = -Infinity; for (const q of poly) { const u = (q.d[0]! - mid) * side; if (u < near) near = u; if (u > far) far = u; }
    const lo = at(near + 1e-4), hi = at(far - 1e-4); let rest = poly;
    for (let i = lo; i <= hi && rest.length > 2; i++) { let here = rest; if (i < hi) [rest, here] = cut(rest, side, mid, 1, 0, root + step * (i + 1)); if (here.length > 2) fan(into, here, part, side, i); }
  };
  const part0 = bones.length, plain = out[1]![0];
  /** the edges each panel was cut along: 0 front, 1 back, 2 inboard, 3 outboard; pieces of line, for the closing of them */
  const edges = panels.map(() => [[], [], [], []] as [Corner, Corner][][]), sides = panels.map(({ panel: p }) => {
    const du = p.u1 - p.u0, f = (p.front[1] - p.front[0]) / du, b = (p.back[1] - p.back[0]) / du;
    return [[f, -1, f * p.u0 - p.front[0]], [-b, 1, p.back[0] - b * p.u0], [1, 0, p.u0], [-1, 0, -p.u1]] as [number, number, number][];
  });
  const legs = new Int8Array(bones.length).fill(-1), low = bones.map(() => [9, 0, 0, 0] as [number, number, number, number]);
  for (let i = 0; i < P.count; i++) { const b = B.getX(i), l = low[b]!; if (bones[b]!.name !== "gear") continue; l[0] = Math.min(l[0], P.getY(i)); l[1] += P.getX(i) - mid; l[2] += P.getZ(i); l[3]++; }
  low.forEach((l, i) => { if (l[3] && l[0] < 1.5) legs[i] = l[2] / l[3] > 10 ? 0 : l[1] / l[3] > 2 ? 1 : l[1] / l[3] < -2 ? 2 : 3; });

  g.groups.forEach((r, m) => {
    for (let t = r.start; t < r.start + r.count; t += 3) {
      const a = I.getX(t), b = I.getX(t + 1), c = I.getX(t + 2), bone = B.getX(a), name = bones[bone]!.name, x = (P.getX(a) + P.getX(b) + P.getX(c)) / 3 - mid, y = (P.getY(a) + P.getY(b) + P.getY(c)) / 3, z = (P.getZ(a) + P.getZ(b) + P.getZ(c)) / 3, side = x < 0 ? -1 : 1, u = Math.abs(x), into = out[m]![name === "gear" ? 1 : 0]!;
      if (name === "gear" || name === "elevator" || name === "rudder" || u < root || z < plan.from || z > plan.to || y > 8) { for (const i of [a, b, c]) into.push(body[i]! >= 0 ? body[i]! : (body[i] = put(corner(i), bone, 1, -1))); continue; }
      // (what hangs under it goes where its pylon goes, all of a piece)
      const under = lineAt(plan.under, u) - 0.1, e = plan.engines.find(q => Math.abs(u - q[0]) < q[1] && (y < under || z > lineAt(plan.lead, u) + 0.12));
      if (e || name === "fan") { const h = (e ?? plan.engines.find(q => Math.abs(u - q[0]) < 2) ?? [u])[0]; fan(into, [corner(a), corner(b), corner(c)], bone, side, at(h), h); continue; }
      let rest: Corner[][] = [[corner(a), corner(b), corner(c)]];
      if (name === "plane") {
        const [A, Bq, Cq] = rest[0]! as [Corner, Corner, Corner], up = (Bq.d[2]! - A.d[2]!) * (Cq.d[0]! - A.d[0]!) - (Bq.d[0]! - A.d[0]!) * (Cq.d[2]! - A.d[2]!);
        const uA = (A.d[0]! - mid) * side, uB = (Bq.d[0]! - mid) * side, uC = (Cq.d[0]! - mid) * side, uMin = Math.min(uA, uB, uC), uMax = Math.max(uA, uB, uC), zMin = Math.min(A.d[2]!, Bq.d[2]!, Cq.d[2]!), zMax = Math.max(A.d[2]!, Bq.d[2]!, Cq.d[2]!);
        panels.forEach(({ panel: p, side: s }, k) => {
          if (s !== side || y < under - 0.2 || (p.kind === "spoiler" && (up <= 0 || A.d[4]! < 0.35)) || uMax < p.u0 || uMin > p.u1 || zMin > Math.max(...p.front) || zMax < Math.min(...p.back)) return;
          const next: Corner[][] = [];
          for (const poly of rest) {
            let here = poly; const parts: Corner[][] = [];
            for (const [ka, kb, kc] of sides[k]!) { const [on, off] = cut(here, side, mid, ka, kb, kc); if (off.length > 2) parts.push(off); here = on; if (here.length < 3) break; }
            if (here.length < 3) { next.push(poly); continue; }
            next.push(...parts); lay(into, here, part0 + k, side); if (p.kind === "spoiler") beneath(here, k, side);
            sides[k]!.forEach(([ka, kb, kc], w) => { for (let i = 0; i < here.length; i++) { const q = here[i]!, r2 = here[(i + 1) % here.length]!, d = (v: Corner) => Math.abs(ka * (v.d[0]! - mid) * side + kb * v.d[2]! - kc); if (d(q) < 2e-5 && d(r2) < 2e-5 && Math.hypot(q.d[0]! - r2.d[0]!, q.d[1]! - r2.d[1]!, q.d[2]! - r2.d[2]!) > 1e-4) edges[k]![w]!.push([q, r2]); } });
          }
          rest = next;
        });
      }
      for (const poly of rest) lay(into, poly, bone, side);
    }
  });
  /** what a lifted spoiler shows: its own underside, and the well it lay in */
  function beneath(poly: Corner[], k: number, side: 1 | -1): void {
    const sunk = (by: number, flip: boolean, c: number[]): Corner[] => { const q = poly.map(v => ({ id: -1, d: [v.d[0]!, v.d[1]! - by, v.d[2]!, flip ? -v.d[3]! : v.d[3]!, flip ? -v.d[4]! : v.d[4]!, flip ? -v.d[5]! : v.d[5]!, 0, 0, ...c, 180, 20, 0] })); return flip ? q.reverse() : q; };
    lay(plain, sunk(0.03, true, METAL), part0 + k, side); lay(plain, sunk(0.05, false, DARK), 0, side);
  }
  // ---- closed where they were cut ----
  const V = new THREE.Vector3(), A = new THREE.Vector3(), E = new THREE.Vector3();
  /** rows across the thickness, each along the edge; which way round by where it should face */
  const strip = (rows: THREE.Vector3[][], part: number, side: 1 | -1, c: number[], away: THREE.Vector3): void => {
    for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i + 1 < rows[j]!.length; i++) {
      const q = [rows[j]![i]!, rows[j]![i + 1]!, rows[j + 1]![i + 1]!, rows[j + 1]![i]!]; A.subVectors(q[2]!, q[0]!).cross(E.subVectors(q[3]!, q[1]!)); if (A.lengthSq() < 1e-12) continue; A.normalize(); if (A.dot(away) < 0) { A.negate(); q.reverse(); }
      const n = A.clone(); lay(plain, q.map(v => ({ id: -1, d: [v.x, v.y, v.z, n.x, n.y, n.z, 0, 0, ...c, 170, 30, 0] })), part, side);
    }
  };
  const hinges = panels.map(({ panel: p, side }, k) => {
    const place = (u: number, z: number, y: number) => new THREE.Vector3(mid + side * u, y, z);
    /** the wing's top and bottom along an edge: at places along it */
    const outline = (w: number): { q: number; hi: number; lo: number }[] => {
      const along = (v: Corner) => (w < 2 ? (v.d[0]! - mid) * side : v.d[2]!), seg = edges[k]![w]!.map(([a, b]) => (along(a) < along(b) ? [along(a), a.d[1]!, along(b), b.d[1]!] : [along(b), b.d[1]!, along(a), a.d[1]!]) as [number, number, number, number]); if (!seg.length) return [];
      const q0 = Math.min(...seg.map(s => s[0])), q1 = Math.max(...seg.map(s => s[2])), n = w < 2 ? Math.max(2, Math.ceil((q1 - q0) / (lite ? 2.2 : 0.8))) : lite ? 4 : 7, rows: { q: number; hi: number; lo: number }[] = [];
      for (let i = 0; i <= n; i++) { const q = q0 + (q1 - q0) * i / n, qq = Math.min(q1 - 1e-4, Math.max(q0 + 1e-4, q)); let hi = -99, lo = 99; for (const [a, ya, b, yb] of seg) if (a <= qq && b >= qq) { const y = b - a < 1e-6 ? ya : ya + (yb - ya) * (qq - a) / (b - a); hi = Math.max(hi, y); lo = Math.min(lo, y); } if (hi > -99) rows.push({ q, hi, lo }); }
      return rows;
    };
    const spoil = p.kind === "spoiler", part = part0 + k, zOn = (w: number, u: number) => { const e = w ? p.back : p.front; return e[0] + (e[1] - e[0]) * (u - p.u0) / (p.u1 - p.u0); };
    for (const w of [0, 1, 2, 3]) {
      const o = outline(w); if (o.length < 2) continue;
      const pt = (r: { q: number }, y: number) => (w < 2 ? place(r.q, zOn(w, r.q), y) : place(w === 2 ? p.u0 : p.u1, r.q, y)), away = w < 2 ? new THREE.Vector3(0, 0, w ? -1 : 1) : new THREE.Vector3(side * (w === 2 ? -1 : 1), 0, 0), hinge = p.kind === "slat" ? 1 : 0;
      if (spoil) { strip([o.map(r => pt(r, r.hi)), o.map(r => pt(r, r.hi - 0.03))], part, side, METAL, away); strip([o.map(r => pt(r, r.hi)), o.map(r => pt(r, r.hi - 0.05))], 0, side, DARK, away.clone().negate()); continue; }
      // (where it turns, one of the two is rounded: the aileron's nose, or the wing behind a slat)
      const round = (grow: number): THREE.Vector3[][] => Array.from({ length: lite ? 4 : 7 }, (_, i) => { const a = i / (lite ? 3 : 6) * Math.PI; return o.map(r => { const v = pt(r, (r.hi + r.lo) / 2 + Math.cos(a) * (r.hi - r.lo) / 2); v.z += Math.sin(a) * (r.hi - r.lo) / 2 * grow; return v; }); });
      const flat = [o.map(r => pt(r, r.hi)), o.map(r => pt(r, r.lo))];
      if (w === hinge && p.kind === "slat") { strip(round(1.1), 0, side, METAL, new THREE.Vector3(0, 0, 1)); strip(round(1.15), part, side, DARK, new THREE.Vector3(0, 0, -1)); }
      else if (w === hinge) { strip(round(1), part, side, METAL, new THREE.Vector3(0, 0, 1)); strip(round(1.05), 0, side, DARK, new THREE.Vector3(0, 0, -1)); }
      else { strip(flat, part, side, METAL, away); /* (no wing to close where the next one begins) */ if (w < 2 || !plan.panels.some(q => q !== p && q.kind === p.kind && Math.abs(w === 2 ? q.u1 - p.u0 : q.u0 - p.u1) < 0.01)) strip(flat, 0, side, DARK, away.clone().negate()); }
    }
    const e = p.kind === "slat" ? 1 : 0, o = outline(e), y = (r: { hi: number; lo: number } | undefined) => (r ? spoil ? r.hi : (r.hi + r.lo) / 2 : lineAt(plan.under, p.u0)), a = place(p.u0, zOn(e, p.u0), y(o[0])), b = place(p.u1, zOn(e, p.u1), y(o.at(-1)));
    return { panel: p, side, at: a, axis: V.subVectors(b, a).normalize().clone() };
  });

  const index: number[] = [], ranges = out.map(([body, gear]): [number, number, number] => { const from = index.length; for (const i of body) index.push(i); for (const i of gear) index.push(i); return [from, body.length + gear.length, body.length]; });
  const w = new THREE.BufferGeometry(); w.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); w.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); w.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  const bytes = (a: number[], n: number, norm: boolean) => new THREE.BufferAttribute(Uint8Array.from(a, v => Math.round(Math.min(255, Math.max(0, v)))), n, norm); w.setAttribute("color", bytes(col, 4, true)); w.setAttribute("aSurf", bytes(surf, 4, true)); w.setAttribute("skinIndex", bytes(skin, 4, false)); w.setAttribute("skinWeight", bytes(weight, 4, true));
  w.setIndex(pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(index, 1) : new THREE.Uint16BufferAttribute(index, 1)); ranges.forEach(([from, all], m) => w.addGroup(from, all, m)); w.boundingSphere = g.boundingSphere?.clone() ?? null; w.name = "flown";
  return { geometry: w, ties, ranges, hinges, legs };
}
