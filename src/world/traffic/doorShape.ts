import * as THREE from "three";

/**
 * Where a car's door really is, measured from its shape: the side of the body as seen from the side
 * (how far out its skin is at each point), and from that the door's front edge (where it hinges: not
 * its mirror, nor a trim piece reaching on over the wing) and its outside handle (the part standing
 * proud of the skin near its back edge). For getting in by the door (engine/animation/Boarding.ts):
 * the door turns about its own edge, and the hand takes hold of the handle the model has.
 */

type P3 = readonly [number, number, number];

/**
 * A mesh's corners, moved by `m`: three numbers each. (As three's own fromBufferAttribute and
 * applyMatrix4 would, but in one go: a car's body has a couple of hundred thousand, and it's gone
 * over half a dozen times when the first of its kind is seen close by.)
 */
export function cornersOf(g: THREE.BufferGeometry, m: THREE.Matrix4): Float32Array {
  const p = g.getAttribute("position") as THREE.BufferAttribute | THREE.InterleavedBufferAttribute, n = p.count, out = new Float32Array(n * 3), e = m.elements;
  const woven = (p as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ? p as THREE.InterleavedBufferAttribute : null;
  const from = p.array, step = woven ? woven.data.stride : p.itemSize, first = woven ? woven.offset : 0;
  // (whole numbers standing for −1..1, as the files have them)
  const unit = !p.normalized ? 1 : from instanceof Int16Array ? 32767 : from instanceof Int8Array ? 127 : from instanceof Uint16Array ? 65535 : from instanceof Uint8Array ? 255 : 1;
  const [a, b, c, , d, f, h, , i, j, k, , x0, y0, z0] = e as unknown as number[];
  for (let v = 0, o = first; v < n; v++, o += step) {
    const x = Math.max(from[o]! / unit, unit > 1 ? -1 : -Infinity), y = Math.max(from[o + 1]! / unit, unit > 1 ? -1 : -Infinity), z = Math.max(from[o + 2]! / unit, unit > 1 ? -1 : -Infinity);
    out[v * 3] = a! * x + d! * y + i! * z + x0!;
    out[v * 3 + 1] = b! * x + f! * y + j! * z + y0!;
    out[v * 3 + 2] = c! * x + h! * y + k! * z + z0!;
  }
  return out;
}

/** Every triangle of an object's meshes (but the lips in the gaps between its panels: tools/model-cars/gaps.mjs), as nine numbers in the frame of `root` (a car's body is a couple of hundred thousand of them: no objects made). */
export function eachTriangle(root: THREE.Object3D, meshes: readonly THREE.Object3D[], f: (ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number) => void): void {
  const m = new THREE.Matrix4(), inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  for (const o of meshes) {
    const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
    if (!g) continue;
    m.multiplyMatrices(inv, o.matrixWorld);
    const P = cornersOf(g, m), I = g.index?.array, count = I ? I.length - ((g.userData.lips as number | undefined) ?? 0) : P.length / 3;
    for (let t = 0; t + 2 < count; t += 3) {
      const a = (I ? I[t]! : t) * 3, b = (I ? I[t + 1]! : t + 1) * 3, c = (I ? I[t + 2]! : t + 2) * 3;
      f(P[a]!, P[a + 1]!, P[a + 2]!, P[b]!, P[b + 1]!, P[b + 2]!, P[c]!, P[c + 1]!, P[c + 2]!);
    }
  }
}

/** an object's own meshes, and those under it */
export function meshesOf(o: THREE.Object3D): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  o.traverse(x => { if ((x as THREE.Mesh).isMesh) out.push(x); });
  return out;
}

/**
 * Every surface met going straight along x or y (`axis`) through each of some points (the other two
 * coordinates: y and z, or x and z), in one pass over the meshes: how far along each is, in order.
 */
export function surfacesAt(root: THREE.Object3D, meshes: readonly THREE.Object3D[], axis: "x" | "y", points: readonly (readonly [number, number])[]): number[][] {
  const out: number[][] = points.map(() => []);
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const [u, v] of points) { u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  const alongX = axis === "x";
  eachTriangle(root, meshes, (ax, ay, az, bx, by, bz, cx, cy, cz) => {
    if (az < v0 && bz < v0 && cz < v0 || az > v1 && bz > v1 && cz > v1) return;
    const au = alongX ? ay : ax, bu = alongX ? by : bx, cu = alongX ? cy : cx;
    if (au < u0 && bu < u0 && cu < u0 || au > u1 && bu > u1 && cu > u1) return;
    const d = (bu - cu) * (az - cz) + (cz - bz) * (au - cu);
    if (Math.abs(d) < 1e-12) return;
    for (let i = 0; i < points.length; i++) {
      const pu = points[i]![0], pv = points[i]![1];
      const s = ((bu - cu) * (pv - cz) + (cz - bz) * (pu - cu)) / d, t = ((cu - au) * (pv - cz) + (az - cz) * (pu - cu)) / d;
      if (s < -1e-5 || t < -1e-5 || s + t > 1 + 1e-5) continue;
      out[i]!.push(alongX ? s * ax + t * bx + (1 - s - t) * cx : s * ay + t * by + (1 - s - t) * cy);
    }
  });
  for (const l of out) l.sort((a, b) => a - b);
  return out;
}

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
  readonly add = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number): void => {
    if (ax < 0.3 && bx < 0.3 && cx < 0.3) return;
    const { z0, y0, step, nz, ny } = this;
    const i0 = Math.max(0, Math.ceil((Math.min(az, bz, cz) - z0) / step)), i1 = Math.min(nz - 1, Math.floor((Math.max(az, bz, cz) - z0) / step));
    const j0 = Math.max(0, Math.ceil((Math.min(ay, by, cy) - y0) / step)), j1 = Math.min(ny - 1, Math.floor((Math.max(ay, by, cy) - y0) / step));
    if (i0 > i1 || j0 > j1) return;
    const d = (by - cy) * (az - cz) + (cz - bz) * (ay - cy);
    if (Math.abs(d) < 1e-12) return;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const z = z0 + i * step, y = y0 + j * step;
      const u = ((by - cy) * (z - cz) + (cz - bz) * (y - cy)) / d, v = ((cy - ay) * (z - cz) + (az - cz) * (y - cy)) / d;
      if (u < -1e-4 || v < -1e-4 || u + v > 1 + 1e-4) continue;
      const x = u * ax + v * bx + (1 - u - v) * cx, k = i * ny + j;
      if (x > this.x[k]!) this.x[k] = x;
    }
  };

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
 * A door's back edge at even heights up to its `top`: how far from its hinge it comes, seen from
 * above, and how far in (x) its inside is about there. (All its meshes: its window's frame leans in over the seat,
 * and reaches further back than its handle.)
 */
export function backEdge(root: THREE.Object3D, meshes: readonly THREE.Object3D[], hinge: THREE.Vector3, top: number, dy = 0.05): { y0: number; dy: number; r: number[]; x: number[] } {
  const n = Math.max(1, Math.floor(top / dy)), r: number[] = new Array(n).fill(0), x: number[] = new Array(n).fill(0);
  const y0 = top - (n - 1) * dy - 0.01, at: number[][] = r.map(() => []);
  const side = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
    const j0 = Math.max(0, Math.ceil((Math.min(ay, by) - y0) / dy)), j1 = Math.min(n - 1, Math.floor((Math.max(ay, by) - y0) / dy));
    if (ay === by) return;
    for (let j = j0; j <= j1; j++) {
      const u = (y0 + j * dy - ay) / (by - ay), px = ax + (bx - ax) * u, pz = az + (bz - az) * u, q = Math.hypot(px - hinge.x, pz - hinge.z);
      if (pz > hinge.z - 0.3) continue;
      at[j]!.push(q, px);
      if (q > r[j]!) r[j] = q;
    }
  };
  eachTriangle(root, meshes, (ax, ay, az, bx, by, bz, cx, cy, cz) => { side(ax, ay, az, bx, by, bz); side(bx, by, bz, cx, cy, cz); side(cx, cy, cz, ax, ay, az); });
  // (from the lowest there is, any gap as the one under it)
  for (let j = 0; j < n; j++) {
    let least = Infinity;
    for (let i = 0; i < at[j]!.length; i += 2) if (at[j]![i]! > r[j]! - 0.45) least = Math.min(least, at[j]![i + 1]!);
    x[j] = least;
  }
  const first = r.findIndex(v => v > 0);
  if (first < 0) return { y0, dy, r: [], x: [] };
  for (let j = first + 1; j < n; j++) if (!r[j]) { r[j] = r[j - 1]!; x[j] = x[j - 1]!; }
  return { y0: y0 + first * dy, dy, r: r.slice(first), x: x.slice(first) };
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
    // (one that runs right across what's looked at is a crease along the door, not a handle)
    if (zl < z0 + s && zh > z0 + (nz - 2) * s) continue;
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
 * Measure the driver's door from the shape of the door itself (`of` it, in the car's frame), or, for a
 * car whose door doesn't open (`door` false), of its body (then only the handle's known). `hip` is
 * the driver's hip point.
 */
export function doorPlaces(of: THREE.Object3D, hip: P3, door: boolean): DoorPlaces {
  const skin = new SideSkin(hip[2] - 0.8, hip[2] + 1.8, 0.25, 2.3);
  of.updateMatrixWorld(true);
  eachTriangle(of, meshesOf(of), skin.add);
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
