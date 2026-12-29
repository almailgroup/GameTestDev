import * as THREE from "three";
import type { Look } from "../../engine/character/params";

/** What's left on a step: sandals, shoes, trainers, each a pair in one shape, its toes towards +z, standing on y = 0. The strap's or the leather's own colour is the instance's; the sole's darker. */
type Ring = readonly [z: number, half: number, top: number];

function builder() {
  const pos: number[] = [], col: number[] = [];
  const tri = (a: number[], b: number[], c: number[], k: number): void => { pos.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) col.push(k, k, k); };
  const quad = (a: number[], b: number[], c: number[], d: number[], k: number): void => { tri(a, b, c, k); tri(a, c, d, k); };
  return { quad, tri, done(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  } };
}
type Build = ReturnType<typeof builder>;
/** where a foot's own (x, z) comes to, one of a pair a little apart and turned out: `s` −1 the right one, 1 the left */
const place = (s: number, turn: number) => (x: number, y: number, z: number): number[] => { const c = Math.cos(turn * s), n = Math.sin(turn * s); return [s * 0.062 + x * c + z * n, y, -x * n + z * c]; };

/** a slab the shape of a foot: its sides, its top */
function sole(m: Build, P: ReturnType<typeof place>, rings: readonly Ring[], y0: number, side: number, top: number): void {
  for (let k = 0; k + 1 < rings.length; k++) {
    const [z0, h0, t0] = rings[k]!, [z1, h1, t1] = rings[k + 1]!;
    m.quad(P(-h0, t0, z0), P(-h1, t1, z1), P(h1, t1, z1), P(h0, t0, z0), top);
    m.quad(P(h0, y0, z0), P(h0, t0, z0), P(h1, t1, z1), P(h1, y0, z1), side);
    m.quad(P(-h0, y0, z0), P(-h1, y0, z1), P(-h1, t1, z1), P(-h0, t0, z0), side);
  }
  const a = rings[0]!, b = rings[rings.length - 1]!;
  m.quad(P(-a[1], y0, a[0]), P(-a[1], a[2], a[0]), P(a[1], a[2], a[0]), P(a[1], y0, a[0]), side);
  m.quad(P(b[1], y0, b[0]), P(b[1], b[2], b[0]), P(-b[1], b[2], b[0]), P(-b[1], y0, b[0]), side);
}
const FOOT: readonly Ring[] = [[-0.132, 0.02, 0.02], [-0.115, 0.034, 0.022], [-0.06, 0.036, 0.021], [0, 0.036, 0.018], [0.06, 0.046, 0.017], [0.1, 0.043, 0.018], [0.128, 0.024, 0.02]];
/** the na'al: a flat sole, a broad band over the foot and a narrower one crossing it, a loop for the toe */
function sandals(): THREE.BufferGeometry {
  const m = builder();
  for (const s of [-1, 1]) {
    const P = place(s, 0.1);
    sole(m, P, FOOT, 0, 0.22, 0.62);
    const band = (z0: number, z1: number, w: number, high: number, slant: number): void => {
      const n = 6;
      for (let k = 0; k < n; k++) {
        const A = (i: number, z: number): number[] => { const a = Math.PI * i / n; return P(-Math.cos(a) * w, 0.014 + Math.sin(a) * high, z + (i / n - 0.5) * slant * s); };
        m.quad(A(k, z0), A(k, z1), A(k + 1, z1), A(k + 1, z0), 1);
      }
    };
    band(0.028, 0.072, 0.047, 0.05, 0.02); band(-0.012, 0.012, 0.041, 0.06, -0.03);
    m.quad(P(0.012 * s - 0.014, 0.034, 0.088), P(0.012 * s - 0.014, 0.034, 0.1), P(0.012 * s + 0.014, 0.034, 0.1), P(0.012 * s + 0.014, 0.034, 0.088), 1);
    for (const e of [-1, 1]) m.quad(P(0.012 * s + e * 0.014, 0.016, 0.088), P(0.012 * s + e * 0.014, 0.034, 0.088), P(0.012 * s + e * 0.014, 0.034, 0.1), P(0.012 * s + e * 0.014, 0.016, 0.1), 1);
  }
  return m.done();
}
/** a shoe: a sole, the leather over it rising to the ankle, open and dark within */
function shut(high: number, white: boolean): THREE.BufferGeometry {
  const m = builder(), up: readonly [number, number, number, number][] = [[-0.136, 0.026, high, 0.016], [-0.11, 0.038, high * 0.96, 0.024], [-0.05, 0.038, high * 0.9, 0.026], [0, 0.039, high * 0.86, 0.016], [0.05, 0.046, high * 0.62, 0.02], [0.1, 0.044, high * 0.46, 0.018], [0.138, 0.022, high * 0.3, 0.008]];
  for (const s of [-1, 1]) {
    const P = place(s, 0.08);
    sole(m, P, FOOT.map(([z, h]) => [z * 1.06, h + 0.004, white ? 0.026 : 0.016] as const), 0, white ? 1.5 : 0.2, 0.2);
    for (let k = 0; k + 1 < up.length; k++) {
      const [z0, h0, t0, i0] = up[k]!, [z1, h1, t1, i1] = up[k + 1]!, y = white ? 0.024 : 0.014;
      for (const e of [-1, 1]) {
        const a = [P(e * h0, y, z0), P(e * h1, y, z1), P(e * h1 * 0.94, y + (t1 - y) * 0.62, z1), P(e * h0 * 0.94, y + (t0 - y) * 0.62, z0)] as const, b = [a[3], a[2], P(e * i1, t1, z1), P(e * i0, t0, z0)] as const;
        for (const q of [a, b]) if (e > 0) m.quad(q[0], q[3], q[2], q[1], 1); else m.quad(q[0], q[1], q[2], q[3], 1);
      }
      m.quad(P(-i0, t0 - (k < 3 ? 0.012 : 0), z0), P(-i1, t1 - (k < 2 ? 0.012 : 0), z1), P(i1, t1 - (k < 2 ? 0.012 : 0), z1), P(i0, t0 - (k < 3 ? 0.012 : 0), z0), k < 3 ? 0.12 : 0.85);
    }
    const [z, h, t, i] = up[0]!; m.quad(P(-h, 0.014, z), P(-i, t, z), P(i, t, z), P(h, 0.014, z), 0.9);
    const [zz, hh, tt, ii] = up[up.length - 1]!; m.quad(P(hh, 0.014, zz), P(ii, tt, zz), P(-ii, tt, zz), P(-hh, 0.014, zz), 0.9);
  }
  return m.done();
}

const ON_FEET = /^(sandals|slides|shoes|oxford|monk|loafers|sneakers|boots|flats|heels|pumps)(_|$)/;
/** somebody as they are, with nothing on their feet */
export function unshod(look: Look): Look {
  const l = structuredClone(look), f = l.wear?.figure;
  if (f) f.parts = f.parts.filter(n => !ON_FEET.test(n));
  return l;
}

export const SHOES = ["sandals", "shoes", "trainers"] as const;
export type Shoe = (typeof SHOES)[number];
const LEATHER: Record<Shoe, readonly string[]> = {
  sandals: ["#6b4226", "#2a1e18", "#8a5a34", "#1c1b1d", "#b08a5c", "#4a2f20", "#c9b490"],
  shoes: ["#1a1919", "#3b2618", "#5a3a26", "#20222a"],
  trainers: ["#e4e3df", "#33363d", "#5f6f86", "#8c2f2a", "#c9c3b4", "#2f4a3c"],
};
const C = new THREE.Color();

/** The pairs lying about, a drawing of each kind: put down in one go each time any of them changes. */
export class ShoePile {
  readonly group = new THREE.Group();
  private readonly mesh: Record<Shoe, THREE.InstancedMesh>;
  private readonly n: Record<Shoe, number> = { sandals: 0, shoes: 0, trainers: 0 };
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly s = new THREE.Vector3();
  private readonly p = new THREE.Vector3();
  constructor(scene: THREE.Object3D, private readonly most: number) {
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.7, vertexColors: true, side: THREE.DoubleSide });
    const make = (kind: Shoe, g: THREE.BufferGeometry): THREE.InstancedMesh => {
      const m = new THREE.InstancedMesh(g, mat, most);
      m.setColorAt(0, C.set("#fff")); m.count = 0; m.visible = false; m.frustumCulled = false; m.receiveShadow = true; m.name = `left at the door: ${kind}`;
      this.group.add(m);
      return m;
    };
    this.mesh = { sandals: make("sandals", sandals()), shoes: make("shoes", shut(0.075, false)), trainers: make("trainers", shut(0.088, true)) };
    scene.add(this.group);
  }
  clear(): void { for (const k of SHOES) this.n[k] = 0; }
  put(kind: Shoe, tone: number, x: number, y: number, z: number, yaw: number, size = 1): void {
    const m = this.mesh[kind], i = this.n[kind];
    if (i >= this.most) return;
    this.n[kind]++;
    m.setMatrixAt(i, this.m.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(0, yaw, 0)), this.s.set(size, size, size)));
    const l = LEATHER[kind];
    m.setColorAt(i, C.set(l[Math.floor(tone * l.length) % l.length]!));
  }
  done(): void {
    for (const k of SHOES) { const m = this.mesh[k]; m.count = this.n[k]; m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }
  dispose(): void { for (const k of SHOES) { this.mesh[k].geometry.dispose(); this.mesh[k].dispose(); } (this.mesh.sandals.material as THREE.Material).dispose(); this.group.removeFromParent(); }
}
