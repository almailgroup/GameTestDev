import * as THREE from "three";

/**
 * The street lamps' light on the ground at night. Every lamp glows (its head is lit by the
 * materials), but only the few nearest the player throw real light: a handful of lights move from
 * lamp to lamp as you go, fading in and out with distance so the hand-over doesn't show.
 */
export class NightLights {
  private readonly lights: THREE.PointLight[] = [];
  private readonly at: [number, number, number][] = [];
  private readonly near: { d: number; i: number }[] = [];
  private wait = 0;
  private readonly cells = new Map<string, number[]>();

  constructor(scene: THREE.Scene, count = 6) {
    for (let i = 0; i < count; i++) {
      const l = new THREE.PointLight("#ffc98a", 0, 46, 1.7);
      this.lights.push(l);
      scene.add(l);
    }
  }

  /** More lamps: x, y, z of each head. */
  add(list: [number, number, number][]): void {
    for (const p of list) {
      const key = `${Math.floor(p[0] / 64)},${Math.floor(p[2] / 64)}`;
      (this.cells.get(key) ?? this.cells.set(key, []).get(key)!).push(this.at.length);
      this.at.push(p);
    }
  }

  update(dt: number, focus: THREE.Vector3, night: number): void {
    if (night < 0.02) { for (const l of this.lights) l.intensity = 0; return; }
    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = 0.2;
      this.near.length = 0;
      const ci = Math.floor(focus.x / 64), cj = Math.floor(focus.z / 64);
      for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (const k of this.cells.get(`${i},${j}`) ?? []) {
        const p = this.at[k]!;
        this.near.push({ d: Math.hypot(p[0] - focus.x, p[2] - focus.z), i: k });
      }
      this.near.sort((a, b) => a.d - b.d);
    }
    for (let n = 0; n < this.lights.length; n++) {
      const l = this.lights[n]!, hit = this.near[n];
      if (!hit) { l.intensity = 0; continue; }
      const p = this.at[hit.i]!;
      l.position.set(p[0], p[1] - 0.4, p[2]);
      // (full within 30 m, gone by 62: a lamp that's about to lose its light has already dimmed)
      const t = THREE.MathUtils.clamp((62 - Math.hypot(p[0] - focus.x, p[2] - focus.z)) / 32, 0, 1);
      l.intensity = 150 * night * t * t * (3 - 2 * t);
    }
  }
}
