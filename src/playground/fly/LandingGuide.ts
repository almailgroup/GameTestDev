import * as THREE from "three";
import { AIM, GLIDE, type Strip } from "../../engine/flight/pilot";

/**
 * The way down to a runway, drawn in the air: see-through gates along the glide path, each a little lower than the one
 * before, the next brightest. Fly through them and you're lined up and at the right height. They come up when the plane's
 * before a runway and pointing more or less along it, and go as it lands.
 */
const N = 14, FIRST = 700, EVERY = 750, WIDE = 74, HIGH = 34;

export class LandingGuide {
  readonly group = new THREE.Group();
  private readonly gates: THREE.Mesh[] = [];
  private readonly mats: THREE.MeshBasicMaterial[] = [];
  private strip: Strip | null = null;
  private shown = 0;

  constructor(scene: THREE.Scene) {
    this.group.name = "landing guide"; this.group.visible = false;
    // (four corners rather than a whole frame: less to look through)
    const s: number[] = [], w = WIDE / 2, h = HIGH / 2, t = 1.1, a = 15, b = 9;
    const bar = (x0: number, y0: number, x1: number, y1: number) => s.push(x0, y0, 0, x1, y0, 0, x1, y1, 0, x0, y0, 0, x1, y1, 0, x0, y1, 0);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) { const x = [sx * w, sx * (w - a)].sort((p, q) => p - q), y = [sy * h, sy * (h - b)].sort((p, q) => p - q), ey = [sy * h, sy * (h - t)].sort((p, q) => p - q), ex = [sx * w, sx * (w - t)].sort((p, q) => p - q); bar(x[0]!, ey[0]!, x[1]!, ey[1]!); bar(ex[0]!, y[0]!, ex[1]!, y[1]!); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(s, 3)); g.computeBoundingSphere();
    for (let i = 0; i < N; i++) {
      const m = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false });
      const q = new THREE.Mesh(g, m); q.renderOrder = 8; q.visible = false; this.gates.push(q); this.mats.push(m); this.group.add(q);
    }
    scene.add(this.group);
  }

  /** Each frame: the runway it's coming to (null: none), how far before its aim point it is (m). */
  update(dt: number, strip: Strip | null, out: number): void {
    if (strip && strip !== this.strip) {
      this.strip = strip; this.shown = 0;
      const ux = Math.sin(strip.yaw), uz = Math.cos(strip.yaw);
      this.gates.forEach((q, i) => { const d = FIRST + i * EVERY; q.position.set(strip.x + ux * (AIM - d), strip.y + d * Math.tan(GLIDE) + 5, strip.z + uz * (AIM - d)); q.rotation.set(0, strip.yaw, 0); q.userData.out = d; });
    }
    this.shown += ((strip ? 1 : 0) - this.shown) * Math.min(1, dt * 2.5);
    this.group.visible = this.shown > 0.01;
    if (!this.group.visible) { if (!strip) this.strip = null; return; }
    let next = true;
    for (let i = N; i--;) {
      const d = this.gates[i]!.userData.out as number, before = out - d, near = THREE.MathUtils.smoothstep(before, 30, 240), far = 1 - THREE.MathUtils.smoothstep(before, 6500, 9500);
      let k = near * far * (0.3 + 0.32 * Math.exp(-before / 2200)); if (before > 30 && next) { k = Math.max(k, near * 0.85); next = false; }
      this.mats[i]!.opacity = k * this.shown; this.gates[i]!.visible = k > 0.01;
    }
  }
}
