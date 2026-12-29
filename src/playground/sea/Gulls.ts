import * as THREE from "three";
import { gullGeometry, gullMaterial } from "../../world/real/sea/gullShape";

/**
 * The gulls behind a dhow, for what goes over the side: each on a loop of its own behind and above it, wide while it's under way, round about
 * it and lower while it lies over its traps, now and then down to the water and up again. They fly: turned by leaning, never slower than they
 * can, beating to climb and to catch up, gliding down. They come in from off over the sea and go off over it. One draw for all.
 */
export interface Fed { at: THREE.Vector3; yaw: number; v: number }
interface Flock { of: object | null; gulls: Gull[] }
interface Gull {
  at: THREE.Vector3; vel: THREE.Vector3; lean: number; beat: number; deep: number; fold: number; from: Flock; here: boolean; wait: number;
  /** its loop: how far behind and to the side, how high, how wide, how fast and which way round, where on it */ back: number; side: number; high: number; wide: number; pace: number; k: number; dip: number; size: number;
}
const CAN = { least: 5.2, most: 13.5 }, V = new THREE.Vector3(), W = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, "YXZ"), S = new THREE.Vector3(), clamp = THREE.MathUtils.clamp;

export class Gulls {
  readonly mesh: THREE.InstancedMesh; readonly flocks: Flock[] = []; private readonly fly: THREE.InstancedBufferAttribute; private clock = 0; private seed = 7;
  /** how near the nearest of them is, m (the sound of them) */ near = 1e9;
  constructor(scene: THREE.Scene, private readonly surface: (x: number, z: number) => number, mobile: boolean) {
    const each = mobile ? 6 : 13, many = mobile ? 1 : 2, g = gullGeometry(mobile ? 0.7 : 1); g.setAttribute("aFly", this.fly = new THREE.InstancedBufferAttribute(new Float32Array(each * many * 3), 3).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute);
    this.mesh = new THREE.InstancedMesh(g, gullMaterial(), each * many); this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.name = "gulls"; scene.add(this.mesh);
    for (let f = 0; f < many; f++) { const k: Flock = { of: null, gulls: [] }; for (let i = 0; i < each; i++) k.gulls.push({ at: new THREE.Vector3(), vel: new THREE.Vector3(), lean: 0, beat: this.r() * 6, deep: 0.3, fold: 0, from: k, here: false, wait: 0, back: 0, side: 0, high: 0, wide: 0, pace: 0, k: 0, dip: 0, size: 0.88 + 0.22 * this.r() }); this.flocks.push(k); }
  }
  private r(): number { this.seed = (this.seed + 0x6d2b79f5) | 0; let t = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  private loop(g: Gull, lying: boolean): void { g.back = lying ? 1 + 7 * this.r() : 7 + 20 * this.r(); g.side = (this.r() - 0.5) * (lying ? 12 : 16); g.high = lying ? 2.6 + 5.5 * this.r() : 4 + 8 * this.r(); g.wide = (lying ? 8 : 7) + 9 * this.r(); g.pace = ((6.2 + 1.8 * this.r()) / g.wide) * (this.r() < 0.5 ? 1 : -1); }

  /** Once a frame: the dhows near enough to see birds by, nearest first (`day`: they're abroad by day). */
  update(dt: number, fed: readonly { key: object; to: Fed }[], eye: THREE.Vector3, day: boolean): void {
    this.clock += dt; const far = 340; for (const f of this.flocks) if (f.of && (!day || !fed.some(q => q.key === f.of))) f.of = null;
    if (day) for (const q of fed) { if (this.flocks.some(f => f.of === q.key)) continue; const f = this.flocks.find(f => !f.of && f.gulls.every(g => !g.here)); if (!f) break; f.of = q.key; const seen = q.to.at.distanceTo(eye) < 260; f.gulls.forEach((g, i) => { g.wait = seen ? 1 + i * 1.7 * (0.6 + 0.8 * this.r()) : 0; this.loop(g, q.to.v < 0.8); }); }
    let n = 0; this.near = 1e9; for (const f of this.flocks) {
      const to = f.of ? fed.find(q => q.key === f.of)!.to : null; for (const g of f.gulls) {
        if (!g.here) { if (!to || (g.wait -= dt) > 0) continue; g.here = true; const a = this.r() * 6.283, d = to.at.distanceTo(eye) < 260 ? 190 + 60 * this.r() : 12 + 20 * this.r(); g.at.set(to.at.x + Math.sin(a) * d, to.at.y + 6 + d * 0.1, to.at.z + Math.cos(a) * d); g.vel.set(-Math.sin(a) * 8, 0, -Math.cos(a) * 8); g.lean = 0; g.k = this.r() * 6.283; }
        if (dt > 0) this.go(g, to, f, dt); const d = g.at.distanceTo(eye); if (!to && d > far) { g.here = false; continue; } this.near = Math.min(this.near, d);
        // (none pops in or out: the last of the way they're smaller, a dot by then)
        const yaw = Math.atan2(g.vel.x, g.vel.z), v = Math.hypot(g.vel.x, g.vel.z); E.set(-Math.atan2(g.vel.y, v) * 0.7 - 0.06, yaw, g.lean); this.mesh.setMatrixAt(n, M.compose(g.at, Q.setFromEuler(E), S.setScalar(g.size * clamp((far + 60 - d) / 100, 0.01, 1)))); this.fly.setXYZ(n, g.beat, g.deep, g.fold); n++;
      }
    }
    this.mesh.visible = n > 0; this.mesh.count = n; if (n) for (const a of [this.mesh.instanceMatrix, this.fly]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
  }
  private go(g: Gull, to: Fed | null, f: Flock, dt: number): void {
    const v = V, was = Math.atan2(g.vel.x, g.vel.z); if (to) {
      const lying = to.v < 0.8, s = Math.sin(to.yaw), c = Math.cos(to.yaw); g.k += g.pace * dt; if (this.r() < dt / 16) this.loop(g, lying);
      g.dip = Math.max(0, g.dip - dt / 3.4); if (g.dip === 0 && this.r() < dt / (lying ? 11 : 22)) g.dip = 1; const x = g.side + Math.cos(g.k) * g.wide, z = -g.back + Math.sin(g.k) * g.wide * (lying ? 1 : 0.75), down = Math.sin(g.dip * Math.PI) ** 2;
      let y = to.at.y + (g.high + Math.sin(this.clock * 0.43 + g.size * 40) * 1.3) * (1 - down) + 0.5 * down; const px = to.at.x + c * x + s * z, pz = to.at.z - s * x + c * z;
      // (over the boat itself, clear of its mast and its people)
      if (Math.hypot(px - to.at.x, pz - to.at.z) < 11 || Math.hypot(g.at.x + g.vel.x - to.at.x, g.at.z + g.vel.z - to.at.z) < 11) y = Math.max(y, to.at.y + 10.5);
      const wx = -Math.sin(g.k) * g.wide * g.pace, wz = Math.cos(g.k) * g.wide * g.pace * (lying ? 1 : 0.75); v.set(s * to.v + c * wx + s * wz + (px - g.at.x) * 0.55, (y - g.at.y) * 0.9, c * to.v - s * wx + c * wz + (pz - g.at.z) * 0.55);
      // (lower than that, it goes round it)
      const ox = g.at.x + g.vel.x * 0.5 - to.at.x, oz = g.at.z + g.vel.z * 0.5 - to.at.z, o = Math.hypot(ox, oz); if (g.at.y < to.at.y + 10 && o < 8.5) { v.x += (ox / Math.max(0.5, o)) * (8.5 - o) * 2.2; v.z += (oz / Math.max(0.5, o)) * (8.5 - o) * 2.2; }
    } else { v.set(g.at.x - 0, 0, g.at.z).set(Math.sin(g.size * 90), 0, Math.cos(g.size * 90)).multiplyScalar(10); v.y = g.at.y < 24 ? 1.4 : 0; }
    // (two about to cross: whichever's higher goes over, the other under)
    for (const q of f.gulls) if (q !== g && q.here) { const rx = q.at.x - g.at.x, rz = q.at.z - g.at.z, ux = q.vel.x - g.vel.x, uz = q.vel.z - g.vel.z, uu = ux * ux + uz * uz + 0.01, t = clamp(-(rx * ux + rz * uz) / uu, 0, 1.6), miss = Math.hypot(rx + ux * t, rz + uz * t), dy = g.at.y - q.at.y; if (miss < 1.8 && Math.abs(dy) < 1.7) v.y += (dy > 0 || (dy === 0 && g.size > q.size) ? 1 : -1) * (1.7 - Math.abs(dy)) * 3; }
    for (const q of f.gulls) if (q !== g && q.here) { W.subVectors(g.at, q.at); const d = W.length(); if (d < 3.4 && d > 1e-3) v.addScaledVector(W, ((3.4 - d) * 4.5) / d); }
    const flat = Math.hypot(v.x, v.z), want = clamp(flat, CAN.least, CAN.most), now = Math.hypot(g.vel.x, g.vel.z); let d = Math.atan2(v.x, v.z) - was; d = Math.atan2(Math.sin(d), Math.cos(d)); const most = 15 / Math.max(5, now), turn = clamp(d * 2.2, -most, most);
    // (it leans first, and the lean turns it)
    const lean = Math.atan((turn * now) / 9.81); g.lean += (-lean - g.lean) * (1 - Math.exp(-dt * 4)); const w = (-Math.tan(clamp(g.lean, -1.1, 1.1)) * 9.81) / Math.max(4, now), y = was + w * dt, sp = now + clamp(want - now, -3 * dt, 4 * dt), up = clamp(v.y, -4.2, 2.6); g.vel.y += clamp(up - g.vel.y, -5 * dt, 5 * dt); g.vel.x = Math.sin(y) * sp; g.vel.z = Math.cos(y) * sp;
    g.at.addScaledVector(g.vel, dt); const low = this.surface(g.at.x, g.at.z) + 0.35; if (g.at.y < low) { g.at.y += (low - g.at.y) * (1 - Math.exp(-dt * 9)); if (g.vel.y < 0) g.vel.y *= Math.exp(-dt * 6); }
    // beating to climb, to speed up and going slowly; gliding down and round
    const hard = clamp(0.28 + g.vel.y * 0.32 + (want - now) * 0.12 + (6.4 - sp) * 0.14 + 0.24 * Math.sin(this.clock * 0.9 + g.size * 60), 0, 1), deep = hard < 0.2 ? 0.03 : 0.22 + 0.42 * hard; g.deep += (deep - g.deep) * (1 - Math.exp(-dt * 2.6)); g.fold += (clamp(-g.vel.y * 0.22, 0, 0.8) - g.fold) * (1 - Math.exp(-dt * 2.5)); g.beat = (g.beat + dt * (13.5 + 7 * hard) * (0.94 + 0.12 * g.size)) % 6283.185307;
  }
}
