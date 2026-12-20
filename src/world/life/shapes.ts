import * as THREE from "three";

/**
 * Small low-poly shapes for the city's life, built once and drawn instanced: café tables and
 * plastic chairs, picnic rugs, a dallah (the coffee pot) and a grass patch; and the animals
 * (animals.ts) from the same parts. Each part is coloured per vertex and may carry a number
 * (`aPart`) a shader moves it by (a leg, a wing, the tail).
 */

export interface Part {
  g: THREE.BufferGeometry;
  color: THREE.ColorRepresentation;
  /** which moving part it is (0: none) */
  part?: number;
}

const C = new THREE.Color();

/** Merge parts into one geometry: position, normal, colour, `aPart` (no index). */
export function build(parts: Part[]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], tag: number[] = [];
  for (const p of parts) {
    const g = p.g.index ? p.g.toNonIndexed() : p.g;
    g.computeVertexNormals();
    const a = g.getAttribute("position"), n = g.getAttribute("normal");
    C.set(p.color);
    for (let i = 0; i < a.count; i++) {
      pos.push(a.getX(i), a.getY(i), a.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      col.push(C.r, C.g, C.b);
      tag.push(p.part ?? 0);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  out.setAttribute("aPart", new THREE.Float32BufferAttribute(tag, 1));
  out.computeBoundingSphere();
  return out;
}

/** a box of size (w, h, d) with its middle at (x, y, z), turned `rx` about x (radians) */
export function box(w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, rz = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  if (rz) g.rotateZ(rz);
  return g.translate(x, y, z);
}

/** a cylinder of radii (top, bottom), height `h`, foot at (x, y, z) */
export function cyl(rt: number, rb: number, h: number, x: number, y: number, z: number, seg = 8): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(rt, rb, h, seg, 1).translate(x, y + h / 2, z);
}

/** A round café table, 0.74 m high, 0.76 across. */
export function tableShape(): THREE.BufferGeometry {
  return build([
    { g: cyl(0.38, 0.38, 0.03, 0, 0.71, 0, 12), color: "#d8cfbd" },
    { g: cyl(0.025, 0.025, 0.71, 0, 0, 0, 5), color: "#2b2b2d" },
    { g: cyl(0.2, 0.22, 0.03, 0, 0, 0, 8), color: "#2b2b2d" },
  ]);
}

/** A white plastic garden chair facing +z, its seat 0.45 m up. */
export function chairShape(): THREE.BufferGeometry {
  const parts: Part[] = [
    { g: box(0.46, 0.04, 0.44, 0, 0.43, 0.01), color: "#efede6" },
    { g: box(0.46, 0.42, 0.035, 0, 0.66, -0.22, -0.16), color: "#efede6" },
  ];
  for (const x of [-0.2, 0.2]) for (const z of [-0.18, 0.2]) parts.push({ g: box(0.04, 0.43, 0.04, x * 1.08, 0.215, z * 1.1), color: "#e3e0d7" });
  for (const x of [-0.24, 0.24]) parts.push({ g: box(0.04, 0.035, 0.42, x, 0.62, 0.01), color: "#e3e0d7" });
  return build(parts);
}

/** A picnic rug, 2.6 × 1.9 m, lying on the ground (its pattern from `rugTexture`). */
export function rugShape(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(2.6, 1.9, 1, 1).rotateX(-Math.PI / 2).translate(0, 0.025, 0);
  const n = g.getAttribute("position").count;
  g.setAttribute("color", new THREE.Float32BufferAttribute(new Array(n * 3).fill(1), 3));
  return g;
}

/** A woven Sadu pattern: bands of red, black and cream with a row of diamonds. */
export function rugTexture(): THREE.DataTexture {
  const W = 64, H = 32, d = new Uint8Array(W * H * 4);
  const red = [150, 28, 30], dark = [32, 24, 22], cream = [222, 206, 176], ochre = [196, 140, 54];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = Math.abs(y - H / 2), band = v > 13 ? dark : v > 11 ? cream : v > 9 ? red : v > 7 ? dark : red;
    // the diamonds down the middle
    const dx = Math.abs(((x + 4) % 8) - 4), diamond = v + dx < 5;
    const c = diamond ? (v + dx < 2 ? ochre : cream) : band;
    d.set([c[0]!, c[1]!, c[2]!, 255], (y * W + x) * 4);
  }
  const t = new THREE.DataTexture(d, W, H);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}

/** A brass dallah (the Arabic coffee pot) and a flask, as set out on a rug or a table, about 0.3 m. */
export function dallahShape(): THREE.BufferGeometry {
  const pts = [[0, 0], [0.07, 0], [0.08, 0.04], [0.06, 0.12], [0.035, 0.17], [0.05, 0.2], [0.03, 0.27], [0.012, 0.31], [0, 0.31]].map(([x, y]) => new THREE.Vector2(x, y));
  return build([
    { g: new THREE.LatheGeometry(pts, 8), color: "#c79a3c" },
    { g: box(0.02, 0.02, 0.13, 0, 0.16, 0.1, -0.6), color: "#b88a32" },
    { g: cyl(0.05, 0.05, 0.26, 0.22, 0, 0.05, 8), color: "#2f6f8f" },
    { g: cyl(0.03, 0.05, 0.04, 0.22, 0.26, 0.05, 8), color: "#e8e4da" },
  ]);
}

/** A patch of grass, 1 m across (scaled per patch), its edge ragged. */
export function grassShape(): THREE.BufferGeometry {
  const N = 18, pos: number[] = [], col: number[] = [];
  const edge = Array.from({ length: N }, (_, i) => 0.82 + 0.18 * Math.sin(i * 2.7) * Math.cos(i * 1.3));
  const mid = new THREE.Color("#6d8c3a"), rim = new THREE.Color("#8a9a52");
  for (let i = 0; i < N; i++) {
    const a = i / N * Math.PI * 2, b = (i + 1) / N * Math.PI * 2, ra = edge[i]!, rb = edge[(i + 1) % N]!;
    pos.push(0, 0.03, 0, Math.sin(b) * rb, 0.03, Math.cos(b) * rb, Math.sin(a) * ra, 0.03, Math.cos(a) * ra);
    col.push(mid.r, mid.g, mid.b, rim.r, rim.g, rim.b, rim.r, rim.g, rim.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
