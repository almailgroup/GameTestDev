import * as THREE from "three";
import type { PhysicsWorld } from "../../engine/physics/PhysicsWorld";

/**
 * A flag on a pole, waving in the wind with real-time cloth physics.
 *
 * The cloth is a grid of particles (Verlet integration) held together by stretch, shear and bend
 * links, pinned along the hoist edge to the pole. Each frame it feels gravity and the wind: the
 * wind pushes on every small triangle of cloth by how squarely it meets it (aerodynamic drag on a
 * flat plate), so the flag lifts, ripples and flaps on its own rather than playing a canned loop.
 * The wind gusts and has a little turbulence that travels down the flag.
 */

export interface FlagSettings {
  /** m/s, the steady wind */
  wind: number;
  /** 0 … 1, how much the wind gusts */
  gusts: number;
  /** degrees, where the wind blows towards (0 = east, 90 = north) */
  direction: number;
}

export const FLAG: FlagSettings = { wind: 3.5, gusts: 0.4, direction: 20 };

/** the cloth's grid: along the fly, and up the hoist */
const NX = 32;
const NY = 16;
/** metres: a 1 : 2 flag */
const W = 2.4;
const H = 1.2;
/** kg/m² (flag polyester) */
const AREAL_DENSITY = 0.17;
/** kg/m³ */
const AIR = 1.2;
/** plate drag coefficient for wind square on, and a little skin friction along the cloth */
const CD = 1.1;
const CF = 0.02;
const SUB = 1 / 120;
const ITERATIONS = 6;
const POLE_HEIGHT = 7;
const POLE_RADIUS = 0.05;


export class Flag {
  readonly group = new THREE.Group();
  private readonly n = NX * NY;
  private readonly pos = new Float32Array(this.n * 3);
  private readonly prev = new Float32Array(this.n * 3);
  private readonly force = new Float32Array(this.n * 3);
  private readonly pinned = new Uint8Array(this.n);
  /** the links, flat: a, b (particle × 3), rest length, stiffness */
  private links = new Float32Array(0);
  private linkCount = 0;
  private readonly tris: Uint32Array;
  private readonly geometry = new THREE.BufferGeometry();
  private readonly mass = (AREAL_DENSITY * W * H) / (NX * NY);
  private t = 0;
  private acc = 0;
  /** the pole's axis */
  private readonly px: number;
  private readonly pz: number;
  gravity = 9.81;

  constructor(scene: THREE.Scene, world: PhysicsWorld, at: THREE.Vector3, readonly settings: FlagSettings = FLAG) {
    this.px = at.x;
    this.pz = at.z;
    this.group.name = "flag";
    scene.add(this.group);

    // the pole: a painted steel tube with a gold ball on top, solid to bodies and balls
    const steel = new THREE.MeshStandardMaterial({ color: 0xd9dde2, metalness: 0.8, roughness: 0.35 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(POLE_RADIUS * 0.8, POLE_RADIUS, POLE_HEIGHT, 20), steel);
    pole.position.set(at.x, at.y + POLE_HEIGHT / 2, at.z);
    const gold = new THREE.MeshStandardMaterial({ color: 0xd4a62a, metalness: 0.9, roughness: 0.25 });
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.09, 20, 14), gold);
    ball.position.set(at.x, at.y + POLE_HEIGHT + 0.07, at.z);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.12, 24), new THREE.MeshStandardMaterial({ color: 0x8c8c88, roughness: 0.9 }));
    base.position.set(at.x, at.y + 0.06, at.z);
    for (const m of [pole, ball, base]) { m.castShadow = m.receiveShadow = true; this.group.add(m); }
    world.addCylinder(POLE_RADIUS, POLE_HEIGHT, { x: at.x, y: at.y + POLE_HEIGHT / 2, z: at.z });
    world.addCylinder(0.2, 0.12, { x: at.x, y: at.y + 0.06, z: at.z });

    // the cloth, laid out flat downwind of the pole to start
    const top = at.y + POLE_HEIGHT - 0.12;
    const a = (this.settings.direction * Math.PI) / 180;
    const dx = Math.cos(a), dz = -Math.sin(a);
    const uv = new Float32Array(this.n * 2);
    for (let j = 0; j < NY; j++) {
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i;
        const x = (i / (NX - 1)) * W, y = (j / (NY - 1)) * H;
        this.pos[k * 3] = at.x + POLE_RADIUS * dx + x * dx;
        this.pos[k * 3 + 1] = top - H + y;
        this.pos[k * 3 + 2] = at.z + POLE_RADIUS * dz + x * dz;
        uv[k * 2] = i / (NX - 1);
        uv[k * 2 + 1] = j / (NY - 1);
        if (i === 0) this.pinned[k] = 1;
      }
    }
    this.prev.set(this.pos);

    const dw = W / (NX - 1), dh = H / (NY - 1);
    const L: number[] = [];
    const link = (a: number, b: number, rest: number, stiff: number) => L.push(a * 3, b * 3, rest, stiff);
    for (let j = 0; j < NY; j++) {
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i;
        if (i + 1 < NX) link(k, k + 1, dw, 1);
        if (j + 1 < NY) link(k, k + NX, dh, 1);
        if (i + 1 < NX && j + 1 < NY) {
          const d = Math.hypot(dw, dh);
          link(k, k + NX + 1, d, 0.7);
          link(k + 1, k + NX, d, 0.7);
        }
        // bending: cloth resists folding a little, which gives the flag its rolling waves
        if (i + 2 < NX) link(k, k + 2, 2 * dw, 0.15);
        if (j + 2 < NY) link(k, k + 2 * NX, 2 * dh, 0.15);
      }
    }

    this.links = new Float32Array(L);
    this.linkCount = L.length / 4;

    const idx: number[] = [];
    for (let j = 0; j < NY - 1; j++) {
      for (let i = 0; i < NX - 1; i++) {
        const k = j * NX + i;
        idx.push(k, k + 1, k + NX + 1, k, k + NX + 1, k + NX);
      }
    }
    this.tris = new Uint32Array(idx);
    this.geometry.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    this.geometry.setIndex(new THREE.BufferAttribute(this.tris, 1));
    this.geometry.computeVertexNormals();

    const tex = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}assets/props/flag-kuwait.png`);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const cloth = new THREE.Mesh(this.geometry, new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.85, metalness: 0 }));
    cloth.castShadow = cloth.receiveShadow = true;
    cloth.frustumCulled = false;
    this.group.add(cloth);
  }

  /** The wind at a point (m/s), with gusts and turbulence that travel downwind. */
  private gust = 1;

  private wind(x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    const s = this.settings, t = this.t;
    const a = (s.direction * Math.PI) / 180;
    const dx = Math.cos(a), dz = -Math.sin(a);
    const gust = this.gust;
    const along = x * dx + z * dz;
    const swirl = s.gusts * 0.35 * Math.sin(along * 2.1 - t * 5.3 + y * 1.7);
    const lift = s.gusts * 0.2 * Math.sin(along * 1.3 - t * 3.1 + 2);
    const v = Math.max(0, s.wind * gust);
    // the swirl is sideways to the wind, so the flag flutters instead of only streaming out
    return out.set(dx * v - dz * swirl * s.wind, lift * s.wind, dz * v + dx * swirl * s.wind);
  }

  update(dt: number): void {
    if (dt <= 0) return;
    this.acc = Math.min(this.acc + dt, SUB * 6);
    while (this.acc >= SUB) {
      this.step(SUB);
      this.acc -= SUB;
    }
    (this.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    this.geometry.computeVertexNormals();
    this.geometry.computeBoundingSphere();
  }

  private readonly w = new THREE.Vector3();

  private step(h: number): void {
    this.t += h;
    const t0 = this.t, g = this.settings.gusts;
    this.gust = 1 + g * (0.55 * Math.sin(t0 * 0.63) + 0.3 * Math.sin(t0 * 1.71 + 1.3) + 0.15 * Math.sin(t0 * 3.9 + 0.4));
    const { pos, prev, force, tris } = this;
    force.fill(0);

    // the wind on each triangle: drag on a flat plate, by how squarely the air meets it
    for (let t = 0; t < tris.length; t += 3) {
      const a = tris[t]! * 3, b = tris[t + 1]! * 3, c = tris[t + 2]! * 3;
      const e1x = pos[b]! - pos[a]!, e1y = pos[b + 1]! - pos[a + 1]!, e1z = pos[b + 2]! - pos[a + 2]!;
      const e2x = pos[c]! - pos[a]!, e2y = pos[c + 1]! - pos[a + 1]!, e2z = pos[c + 2]! - pos[a + 2]!;
      let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
      const len = Math.hypot(nx, ny, nz);
      if (len < 1e-9) continue;
      const area = len / 2;
      nx /= len; ny /= len; nz /= len;
      const cx = (pos[a]! + pos[b]! + pos[c]!) / 3, cy = (pos[a + 1]! + pos[b + 1]! + pos[c + 1]!) / 3, cz = (pos[a + 2]! + pos[b + 2]! + pos[c + 2]!) / 3;
      const w = this.wind(cx, cy, cz, this.w);
      // the cloth's own velocity
      const vx = (pos[a]! - prev[a]! + pos[b]! - prev[b]! + pos[c]! - prev[c]!) / (3 * h);
      const vy = (pos[a + 1]! - prev[a + 1]! + pos[b + 1]! - prev[b + 1]! + pos[c + 1]! - prev[c + 1]!) / (3 * h);
      const vz = (pos[a + 2]! - prev[a + 2]! + pos[b + 2]! - prev[b + 2]! + pos[c + 2]! - prev[c + 2]!) / (3 * h);
      const rx = w.x - vx, ry = w.y - vy, rz = w.z - vz;
      const speed = Math.hypot(rx, ry, rz);
      const vn = rx * nx + ry * ny + rz * nz;
      const q = 0.5 * AIR * area * speed;
      // pressure along the normal, plus a little friction along the cloth
      let fx = q * (CD * vn * nx + CF * (rx - vn * nx));
      let fy = q * (CD * vn * ny + CF * (ry - vn * ny));
      let fz = q * (CD * vn * nz + CF * (rz - vn * nz));
      fx /= 3; fy /= 3; fz /= 3;
      force[a] += fx; force[a + 1] += fy; force[a + 2] += fz;
      force[b] += fx; force[b + 1] += fy; force[b + 2] += fz;
      force[c] += fx; force[c + 1] += fy; force[c + 2] += fz;
    }

    // move (Verlet), with a touch of damping
    const im = 1 / this.mass, h2 = h * h, damp = 0.998;
    for (let k = 0; k < this.n; k++) {
      if (this.pinned[k]) continue;
      const i = k * 3;
      for (let d = 0; d < 3; d++) {
        const p = pos[i + d]!;
        const g = d === 1 ? -this.gravity : 0;
        pos[i + d] = p + (p - prev[i + d]!) * damp + (force[i + d]! * im + g) * h2;
        prev[i + d] = p;
      }
    }

    // hold the cloth together
    for (let it = 0; it < ITERATIONS; it++) {
      const Ls = this.links, pin = this.pinned;
      for (let li = 0; li < this.linkCount * 4; li += 4) {
        const a = Ls[li]!, b = Ls[li + 1]!;
        const pa = pin[a / 3], pb = pin[b / 3];
        if (pa && pb) continue;
        const dx = pos[b]! - pos[a]!, dy = pos[b + 1]! - pos[a + 1]!, dz = pos[b + 2]! - pos[a + 2]!;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d < 1e-9) continue;
        const diff = ((d - Ls[li + 2]!) / d) * Ls[li + 3]!;
        const wa = pa ? 0 : pb ? 1 : 0.5, wb = pb ? 0 : pa ? 1 : 0.5;
        pos[a] += dx * diff * wa; pos[a + 1] += dy * diff * wa; pos[a + 2] += dz * diff * wa;
        pos[b] -= dx * diff * wb; pos[b + 1] -= dy * diff * wb; pos[b + 2] -= dz * diff * wb;
      }
    }

    // long-range attachments: no point may be further from a pin than it is across the flat
    // cloth, so the cloth doesn't sag and stretch under its own weight or a strong wind
    const dw = W / (NX - 1), dh = H / (NY - 1);
    for (let k = 0; k < this.n; k++) {
      if (this.pinned[k]) continue;
      const i = k * 3, ci = k % NX, cj = (k / NX) | 0;
      for (let r = 0; r < 3; r++) {
        const pj = r === 0 ? cj : r === 1 ? 0 : NY - 1;
        const pi = pj * NX * 3;
        const dx = pos[i]! - pos[pi]!, dy = pos[i + 1]! - pos[pi + 1]!, dz = pos[i + 2]! - pos[pi + 2]!;
        const d = Math.hypot(dx, dy, dz);
        const max = Math.hypot(ci * dw, (cj - pj) * dh);
        if (d > max && d > 1e-9) {
          const f = max / d;
          pos[i] = pos[pi]! + dx * f; pos[i + 1] = pos[pi + 1]! + dy * f; pos[i + 2] = pos[pi + 2]! + dz * f;
        }
      }
    }

    // keep the cloth out of the pole
    const r = POLE_RADIUS + 0.015;
    for (let k = 0; k < this.n; k++) {
      if (this.pinned[k]) continue;
      const i = k * 3;
      const dx = pos[i]! - this.px, dz = pos[i + 2]! - this.pz;
      const d = Math.hypot(dx, dz);
      if (d < r && d > 1e-6) { pos[i] = this.px + (dx / d) * r; pos[i + 2] = this.pz + (dz / d) * r; }
    }
  }

  /** for tests: the farthest the fly end is from the pole, sideways */
  get reach(): number {
    let best = 0;
    for (let j = 0; j < NY; j++) {
      const i = (j * NX + NX - 1) * 3;
      best = Math.max(best, Math.hypot(this.pos[i]! - this.px, this.pos[i + 2]! - this.pz));
    }
    return best;
  }

  /** for tests: the cloth's area now over its area flat (stretch) */
  get stretch(): number {
    let s = 0;
    const L = this.links;
    for (let li = 0; li < this.linkCount * 4; li += 4) {
      if (L[li + 3]! < 1) continue;
      const a = L[li]!, b = L[li + 1]!;
      s = Math.max(s, Math.hypot(this.pos[b]! - this.pos[a]!, this.pos[b + 1]! - this.pos[a + 1]!, this.pos[b + 2]! - this.pos[a + 2]!) / L[li + 2]!);
    }
    return s;
  }
}
