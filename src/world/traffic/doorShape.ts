import * as THREE from "three";

/**
 * Where a car's door really is, measured from its shape: the side of the body as seen from the side
 * (how far out its skin is at each point), and from that the door's front edge (where it hinges: not
 * its mirror, nor a trim piece reaching on over the wing) and its outside handle (the part standing
 * proud of the skin near its back edge). For getting in by the door (engine/animation/Boarding.ts):
 * the door turns about its own edge, and the hand takes hold of the handle the model has.
 */

type P3 = readonly [number, number, number];

/** How far out (+x) a body's side is at each point (z along it, y up it), on a grid `step` m apart. */
export class SideSkin {
  readonly nz: number;
  readonly ny: number;
  private readonly x: Float32Array;

  constructor(readonly z0: number, readonly z1: number, readonly y0: number, readonly y1: number, readonly step = 0.01) {
    this.nz = Math.max(1, Math.round((z1 - z0) / step) + 1);
    this.ny = Math.max(1, Math.round((y1 - y0) / step) + 1);
    this.x = new Float32Array(this.nz * this.ny).fill(-Infinity);
  }

  /** Take in a triangle (its outermost points are kept). */
  add(a: P3, b: P3, c: P3): void {
    const { z0, y0, step, nz, ny } = this;
    if (Math.max(a[0], b[0], c[0]) < 0.3) return;
    const i0 = Math.max(0, Math.ceil((Math.min(a[2], b[2], c[2]) - z0) / step)), i1 = Math.min(nz - 1, Math.floor((Math.max(a[2], b[2], c[2]) - z0) / step));
    const j0 = Math.max(0, Math.ceil((Math.min(a[1], b[1], c[1]) - y0) / step)), j1 = Math.min(ny - 1, Math.floor((Math.max(a[1], b[1], c[1]) - y0) / step));
    if (i0 > i1 || j0 > j1) return;
    const d = (b[1] - c[1]) * (a[2] - c[2]) + (c[2] - b[2]) * (a[1] - c[1]);
    if (Math.abs(d) < 1e-12) return;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const z = z0 + i * step, y = y0 + j * step;
      const u = ((b[1] - c[1]) * (z - c[2]) + (c[2] - b[2]) * (y - c[1])) / d, v = ((c[1] - a[1]) * (z - c[2]) + (a[2] - c[2]) * (y - c[1])) / d;
      if (u < -1e-4 || v < -1e-4 || u + v > 1 + 1e-4) continue;
      const x = u * a[0] + v * b[0] + (1 - u - v) * c[0], k = i * ny + j;
      if (x > this.x[k]!) this.x[k] = x;
    }
  }

  /** How far out it is at (z, y), or −Infinity where there's nothing. */
  at(z: number, y: number): number {
    const i = Math.round((z - this.z0) / this.step), j = Math.round((y - this.y0) / this.step);
    return i < 0 || j < 0 || i >= this.nz || j >= this.ny ? -Infinity : this.x[i * this.ny + j]!;
  }

  /** How far out it is about z (the middle of what's there between heights `lo` and `hi`), or −Infinity if there's little there. */
  column(z: number, lo: number, hi: number): number {
    const v: number[] = [];
    let n = 0;
    for (let y = lo; y <= hi + 1e-9; y += this.step) { n++; const x = this.at(z, y); if (x > -Infinity) v.push(x); }
    if (v.length < n * 0.6) return -Infinity;
    v.sort((p, q) => p - q);
    return v[v.length >> 1]!;
  }
}

/**
 * Where a door's skin ends going from `z` toward `dir` (+1 its front, where it hinges; −1 its back),
 * between heights `lo` and `hi` (its lower part: under the mirror and the window), and how far out it
 * is there. A step in the skin or a gap is its edge. Null if there's no skin at `z`.
 */
export function skinEdge(skin: SideSkin, z: number, dir: 1 | -1, lo: number, hi: number): { z: number; x: number } | null {
  let x = skin.column(z, lo, hi), at = z, gap = 0;
  if (x === -Infinity) return null;
  for (let q = z + dir * skin.step; q >= skin.z0 - 1e-9 && q <= skin.z1 + 1e-9; q += dir * skin.step) {
    const c = skin.column(q, lo, hi);
    if (c === -Infinity || Math.abs(c - x) > 0.03) { if (++gap > 2) break; continue; }
    gap = 0;
    x = c;
    at = q;
  }
  return { z: at, x };
}

/**
 * The outside handle: a patch about the size of one standing proud of the skin round it (by half a
 * centimetre to 20 cm: a door whose outer skin is a piece of the body shows its inside behind it), within reach of where one would be (`like`: z and height); the likeliest if
 * there are several (a back door's, a badge, a bit of trim). Where it is and how far out, or null
 * (none stands out: one flush with the skin).
 */
export function findHandle(skin: SideSkin, like: { z: number; y: number }, reachZ: [number, number], reachY: [number, number]): THREE.Vector3 | null {
  const s = skin.step, z0 = like.z + reachZ[0], y0 = like.y + reachY[0];
  const nz = Math.round((reachZ[1] - reachZ[0]) / s) + 1, ny = Math.round((reachY[1] - reachY[0]) / s) + 1;
  const proud = new Float32Array(nz * ny);
  const near: number[] = [];
  for (let i = 0; i < nz; i++) for (let j = 0; j < ny; j++) {
    const z = z0 + i * s, y = y0 + j * s, x = skin.at(z, y);
    if (x === -Infinity) continue;
    // (the skin round it: the middle of what's a hand's width above and below)
    near.length = 0;
    for (const dy of [-0.12, -0.1, -0.08, 0.08, 0.1, 0.12]) { const q = skin.at(z, y + dy); if (q > -Infinity) near.push(q); }
    if (near.length < 4) continue;
    near.sort((a, b) => a - b);
    const out = x - near[near.length >> 1]!;
    if (out > 0.004 && out < 0.2) proud[i * ny + j] = out;
  }
  // the patches of it, and the likeliest
  let best: THREE.Vector3 | null = null, top = -Infinity;
  const stack: number[] = [];
  const take = (k: number) => { stack.push(k); const o = proud[k]!; proud[k] = 0; return o; };
  for (let k0 = 0; k0 < proud.length; k0++) {
    if (!(proud[k0]! > 0)) continue;
    let n = 0, sz = 0, sy = 0, out = take(k0), x = -Infinity, zl = Infinity, zh = -Infinity, yl = Infinity, yh = -Infinity;
    while (stack.length) {
      const k = stack.pop()!, i = Math.floor(k / ny), j = k % ny, z = z0 + i * s, y = y0 + j * s;
      n++; sz += z; sy += y; x = Math.max(x, skin.at(z, y));
      zl = Math.min(zl, z); zh = Math.max(zh, z); yl = Math.min(yl, y); yh = Math.max(yh, y);
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0]] as const) {
        const p = i + a, q = j + b;
        if (p >= 0 && q >= 0 && p < nz && q < ny && proud[p * ny + q]! > 0) out = Math.max(out, take(p * ny + q));
      }
    }
    const w = zh - zl, h = yh - yl;
    if (n * s * s < 0.0015 || Math.max(w, h) < 0.07 || Math.max(w, h) > 0.32 || Math.min(w, h) > 0.18) continue;
    const at = { z: sz / n, y: sy / n };
    const score = Math.min(out, 0.03) / 0.03 - Math.abs(at.y - like.y) / 0.25 - Math.abs(at.z - like.z) / 0.4;
    if (score > top) { top = score; best = new THREE.Vector3(x, at.y, at.z); }
  }
  return best;
}

/** Where the driver's door is on a car's side: its hinge, the outside handle, the top of its frame. */
export interface DoorPlaces {
  /** the door's front edge (just inside its skin), and its back edge; null for a car whose door doesn't open */
  hinge: { x: number; z: number } | null;
  /** the outside handle: where the model has it, or where one would be */
  handle: THREE.Vector3;
  /** the top of the door's frame, m (null: no door) */
  top: number | null;
}

/**
 * Measure the driver's door from the triangles of the door itself (`door`), or, for a car whose door
 * doesn't open, those of its body (then only the handle's known). `hip` is the driver's hip point.
 */
export function doorPlaces(tris: Iterable<{ a: P3; b: P3; c: P3 }>, hip: P3, door: boolean): DoorPlaces {
  const skin = new SideSkin(hip[2] - 0.8, hip[2] + 1.8, 0.25, 2.3);
  for (const t of tris) skin.add(t.a, t.b, t.c);
  // (the lower part of the door: under the mirror, the window and the handle)
  const lo = hip[1] - 0.25, from = hip[2] + 0.2;
  const front = door ? skinEdge(skin, from, 1, lo, lo + 0.2) : null, back = door ? skinEdge(skin, from, -1, lo, lo + 0.2) : null;
  const like = { z: back ? back.z + 0.16 : hip[2] + 0.02, y: hip[1] + 0.22 };
  let handle = findHandle(skin, like, door ? [-0.12, 0.16] : [-0.42, 0.24], [-0.24, 0.12]);
  if (!handle) {
    const c = skin.column(like.z, like.y - 0.03, like.y + 0.03);
    handle = new THREE.Vector3((c > -Infinity ? c : 0.92) + 0.02, like.y, like.z);
  }
  let top: number | null = null;
  if (door) {
    for (let z = hip[2]; z <= hip[2] + 0.4; z += 0.05) {
      let y = hip[1] + 0.2, gap = 0;
      for (let q = y; q <= skin.y1; q += skin.step) { if (skin.at(z, q) > -Infinity) { y = q; gap = 0; } else if (++gap > 3) break; }
      top = Math.max(top ?? 0, y);
    }
  }
  return { hinge: front && { x: front.x - 0.03, z: front.z - 0.02 }, handle, top };
}
