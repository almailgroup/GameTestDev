import * as THREE from "three";

/**
 * A steering wheel's rim as hands feel it: measured once from the wheel that's drawn, all the way round, so that a
 * hand can be laid on it and its fingers closed round it (engine/animation/Grasp.ts).
 *
 * In the wheel's own frame (its axle z, toward the driver; angles about it from x, the driver's left): at each angle
 * the middle of the tube, how thick it is every way round, and the spoke that joins it there, if one does.
 */
const ROUND = 96, WAYS = 16, DEEP = 0.075;
/** how far inside the rim its spokes are measured, m: a fingertip goes that far in behind one */
const IN = [0.009, 0.022, 0.036, 0.052];
const TAU = Math.PI * 2;

export interface RimShape {
  /** the tube's middle at an angle round the wheel: how far out, and how far toward the driver */
  middle(angle: number, out: { r: number; z: number }): void;
  /** how far a place (the wheel's frame) is from the rim and its spokes, m (inside them: less than nothing) */
  distance(x: number, y: number, z: number): number;
  /** the tube's half thickness, most ways, there */
  thick(angle: number): number;
  /** whether a spoke joins the rim there */
  spoke(angle: number): boolean;
}

const known = new WeakMap<object, RimShape>();

/** The rim of a wheel drawn by what's under `spin` (the group that's turned; its own frame), kept for every rig of the same model. `round`: how far out it's thought to be, for a wheel with none to be found. */
export function rimOfWheel(spin: THREE.Object3D, round: number): RimShape {
  let first: THREE.BufferGeometry | undefined;
  spin.traverse(o => { first ??= (o as THREE.Mesh).isMesh ? (o as THREE.Mesh).geometry : undefined; });
  const had = first && known.get(first);
  if (had) return had;
  const r = measure(spin, round);
  if (first) known.set(first, r);
  return r;
}

/** where a line across a slice (from (r, z), along (dr, dz)) meets it: how far along, all of them in order */
function hits(slice: number[], r: number, z: number, dr: number, dz: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < slice.length; i += 4) {
    const ar = slice[i]! - r, az = slice[i + 1]! - z, br = slice[i + 2]! - r, bz = slice[i + 3]! - z;
    const a = ar * dz - az * dr, b = br * dz - bz * dr;
    if ((a > 0) === (b > 0)) continue;
    const k = a / (a - b);
    out.push((ar + (br - ar) * k) * dr + (az + (bz - az) * k) * dz);
  }
  return out.sort((a, b) => a - b);
}

function measure(spin: THREE.Object3D, round: number): RimShape {
  // the wheel cut through at every angle: each cut a list of lines (how far out, how far toward the driver)
  const slices: number[][] = Array.from({ length: ROUND }, () => []);
  spin.updateWorldMatrix(true, true);
  const inv = spin.matrixWorld.clone().invert(), m = new THREE.Matrix4(), v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  spin.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const g = mesh.geometry, pos = g.getAttribute("position"), ix = g.index, n = ix ? ix.count : pos.count;
    m.multiplyMatrices(inv, mesh.matrixWorld);
    for (let t = 0; t + 2 < n; t += 3) {
      for (let c = 0; c < 3; c++) v[c]!.fromBufferAttribute(pos, ix ? ix.getX(t + c) : t + c).applyMatrix4(m);
      if (Math.max(...v.map(p => Math.hypot(p.x, p.y))) < round - DEEP) continue;
      const a = v.map(p => Math.atan2(p.y, p.x)), lo = a[0]!, span = a.map(x => { const d = x - lo; return d - Math.round(d / TAU) * TAU; });
      const from = Math.ceil((lo + Math.min(...span)) / TAU * ROUND), to = Math.floor((lo + Math.max(...span)) / TAU * ROUND);
      if (to - from > ROUND / 3) continue;
      for (let k = from; k <= to; k++) {
        const w = k / ROUND * TAU, cx = Math.cos(w), sy = Math.sin(w), cut: number[] = [];
        for (let c = 0; c < 3 && cut.length < 4; c++) {
          const p = v[c]!, q = v[(c + 1) % 3]!, d = p.y * cx - p.x * sy, e = q.y * cx - q.x * sy;
          if ((d > 0) === (e > 0)) continue;
          const f = d / (d - e), x = p.x + (q.x - p.x) * f, y = p.y + (q.y - p.y) * f;
          cut.push(x * cx + y * sy, p.z + (q.z - p.z) * f);
        }
        if (cut.length === 4 && cut[0]! > 0) slices[((k % ROUND) + ROUND) % ROUND]!.push(...cut);
      }
    }
  });
  const R = new Float32Array(ROUND), Z = new Float32Array(ROUND), thick = new Float32Array(ROUND * WAYS), low = new Float32Array(ROUND * IN.length), high = new Float32Array(ROUND * IN.length).fill(-1), inner = new Float32Array(ROUND);
  // the tube's outside, top and bottom; its inside where there's no spoke in the way
  const outer = slices.map(s => { let r = 0; for (let i = 0; i < s.length; i += 2) r = Math.max(r, s[i]!); return r; });
  const wide: number[] = [];
  const found = slices.map((s, k) => {
    if (s.length < 12 || outer[k]! < round * 0.6) return null;
    const out = outer[k]!, across = hits(s, out - 0.011, 0, 0, 1);
    if (across.length < 2) return null;
    // (the lines that belong together: another part of the wheel further back is no part of its rim)
    let a = 0, b = 1, best = 0;
    for (let i = 0; i + 1 < across.length; i++) for (let j = i + 1; j < across.length; j++) { const d = across[j]! - across[i]!; if (d < 0.055 && d > best) { best = d; a = i; b = j; } }
    if (!best) return null;
    const z = (across[a]! + across[b]!) / 2, back = hits(s, out + 0.01, z, -1, 0).map(x => x - 0.01), through = back.filter(x => x > 0.012);
    const width = through.length && through[0]! < 0.05 ? through[0]! : null;
    if (width) wide.push(width);
    return { out, z, half: best / 2, width };
  });
  // (and what's away from the rim either side of it isn't the rim: the column's cover showing past it)
  const zs = found.filter(f => !!f).map(f => f!.z).sort((a, b) => a - b), level = zs[zs.length >> 1] ?? 0;
  found.forEach((f, k) => { if (f && Math.abs(f.z - level) > 0.034) found[k] = null; });
  wide.sort((a, b) => a - b);
  const usual = wide.length ? wide[wide.length >> 1]! : 0.032;
  const halves = found.filter(f => !!f).map(f => f!.half).sort((a, b) => a - b), half = halves.length ? halves[halves.length >> 1]! : 0.016;
  for (let k = 0; k < ROUND; k++) {
    let f = found[k]!;
    for (let d = 1; !f && d < ROUND / 2; d++) f = found[(k + d) % ROUND] ?? found[(k - d + ROUND) % ROUND]!;
    const width = Math.min(usual * 1.35, f?.width ?? usual), out = found[k] ? f!.out : f ? f.out : round + half;
    R[k] = out - width / 2; Z[k] = f?.z ?? 0; inner[k] = out - width;
    const s = found[k] ? slices[k]! : [];
    for (let w = 0; w < WAYS; w++) {
      const a = w / WAYS * TAU, all = hits(s, R[k]!, Z[k]!, Math.cos(a), Math.sin(a)).filter(x => x > 0.004), oval = 1 / Math.hypot(Math.cos(a) / (width / 2), Math.sin(a) / Math.min(half * 1.3, f?.half ?? half));
      const far = all.filter(x => x < oval * 1.35).pop();
      thick[k * WAYS + w] = far !== undefined && far > oval * 0.6 ? far : oval;
    }
    // a spoke: something there a finger's breadth inside the rim
    if (s.length) IN.forEach((d, i) => {
      const at = hits(s, inner[k]! - d, 0, 0, 1).filter(z => Math.abs(z - Z[k]!) < 0.06);
      if (at.length >= 2) { low[k * IN.length + i] = at[0]!; high[k * IN.length + i] = at[at.length - 1]!; }
    });
  }
  const angle = (a: number) => { const k = (a / TAU) * ROUND; return ((k % ROUND) + ROUND) % ROUND; };
  const mix = (of: Float32Array, k: number) => { const i = Math.floor(k), f = k - i, a = i % ROUND; return of[a]! * (1 - f) + of[(a + 1) % ROUND]! * f; };
  const width = (i: number, w: number) => { const j = Math.floor(w), f = w - j; return thick[i * WAYS + (j % WAYS)]! * (1 - f) + thick[i * WAYS + ((j + 1) % WAYS)]! * f; };
  return {
    middle(a, out) { const k = angle(a); out.r = mix(R, k); out.z = mix(Z, k); },
    thick(a) { const i = Math.round(angle(a)) % ROUND; let s = 0; for (let w = 0; w < WAYS; w++) s += thick[i * WAYS + w]!; return s / WAYS; },
    spoke(a) { const k = (Math.round(angle(a)) % ROUND) * IN.length; return high[k]! > low[k]!; },
    distance(x, y, z) {
      const k = angle(Math.atan2(y, x)), r = Math.hypot(x, y), i = Math.floor(k) % ROUND, f = k - Math.floor(k), j = (i + 1) % ROUND;
      const dr = r - (R[i]! * (1 - f) + R[j]! * f), dz = z - (Z[i]! * (1 - f) + Z[j]! * f), far = Math.hypot(dr, dz);
      let w = (Math.atan2(dz, dr) / TAU) * WAYS;
      if (w < 0) w += WAYS;
      let d = far - (width(i, w) * (1 - f) + width(j, w) * f);
      if (dr > 0 || far > 0.09) return d;
      for (let o = -2; o <= 3; o++) {
        const n = (i + o + ROUND) % ROUND;
        // (as thick as it's this far in: between the two places it was measured, or the one there is)
        const deep = Math.max(0, inner[n]! - r - IN[0]!), i0 = n * IN.length;
        let q = 0;
        while (q < IN.length - 2 && deep > IN[q + 1]! - IN[0]!) q++;
        const m0 = i0 + q, m1 = m0 + 1, is0 = high[m0]! >= low[m0]!, is1 = high[m1]! >= low[m1]!;
        if (!is0 && !is1) continue;
        const u = !is0 ? 1 : !is1 ? 0 : Math.min(1, (deep - (IN[q]! - IN[0]!)) / (IN[q + 1]! - IN[q]!)), lo = low[m0]! * (1 - u) + low[m1]! * u, hi = high[m0]! * (1 - u) + high[m1]! * u;
        // (a slab as wide as the angles between two cuts, from the rim in toward the hub)
        const a = Math.max(0, Math.abs(k - Math.floor(k) - o) - 0.5) * (TAU / ROUND) * r, b = Math.abs(z - (lo + hi) / 2) - (hi - lo) / 2, c = r - inner[n]! - 0.002;
        const e = Math.hypot(a, Math.max(0, b), Math.max(0, c)) + Math.min(0, a > 0 ? 0 : Math.max(b, c));
        if (e < d) d = e;
      }
      return d;
    },
  };
}
