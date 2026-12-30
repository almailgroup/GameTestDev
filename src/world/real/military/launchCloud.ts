/**
 * The cloud at a launcher as a missile or a rocket goes: the blast hits the ground behind the tube and bursts out along it every way
 * there is, a wall of sand torn up running ahead of it; smoke after it, all round, further where the blast points; more of it boiling
 * up over the middle; and for as long as the motor's low its jet goes on stirring it. All of it's balls of smoke and dust thrown into
 * one volume, lit through (traffic/tyreSmoke.ts).
 */
import type * as THREE from "three";
import { TyreSmoke } from "../../traffic/tyreSmoke";

/** where a launch's cloud is made: the launcher's middle, where the blast meets the ground, and which way it points along it; `k`: how much of a blast it is (1: a Patriot's) */
export interface BlastAt { x: number; y: number; z: number; hx: number; hz: number; bx: number; bz: number; k: number }
/** stirred for this long, s */
export const BLOWS = 2.6;
const SMOKY = [1.5, 1.46, 1.4] as const, SANDY = [1.2, 0.92, 0.62] as const;

export class LaunchCloud {
  readonly smoke: TyreSmoke; private owed = 0;
  constructor(parent: THREE.Object3D, private readonly mobile: boolean) {
    this.smoke = new TyreSmoke(parent, mobile ? { puffs: 210, cells: [36, 16, 36], layers: 18, each: 5.2, scale: 4.6, tint: SMOKY, dust: SANDY } : { puffs: 820, cells: [60, 26, 60], layers: 52, each: 2.1, scale: 4.2, tint: SMOKY, dust: SANDY });
  }
  /** a new one's gone */
  begin(): void { this.owed = 0; }
  /** `a` s after it went; `mouth`: the tube's front, where some of it hangs */
  blow(o: BlastAt, a: number, dt: number, now: number, mouth: readonly [number, number, number]): void {
    if (a >= BLOWS) return; const r = Math.random, { x, z, hx, hz, bx, bz, k } = o, y0 = o.y, S = this.smoke;
    this.owed += dt * (this.mobile ? 0.26 : 1) * k * (a < 0.2 ? 1300 : a < 1 ? 330 : 85 * (1 - (a - 1) / (BLOWS - 1)));
    while (this.owed >= 1) {
      this.owed--; const w = r(), t = r() * 2 * Math.PI, dx = Math.sin(t), dz = Math.cos(t), on = dx * bx + dz * bz;
      // (under the launcher as much as behind it: it comes out on every side)
      const q = r() < 0.55 ? 0.15 + 0.5 * r() : 1, cx = x + (hx - x) * q, cz = z + (hz - z) * q;
      if (a < 1 && w < 0.42) {
        const v = (16 + 27 * r()) * (1 + 0.2 * on) * (0.6 + 0.4 * k), at = 3 + r() * 5; S.puff(cx + dx * at, y0 + 0.5 + r(), cz + dz * at, dx * v, 0.8 + r() * 3.2, dz * v, 2.1 + r() * 2.1, 14 + r() * 18, now, 0.75 + 0.25 * r());
      } else if (w < 0.8) {
        const v = (5 + 25 * r()) * (0.8 + 0.5 * Math.max(0, on) ** 2) * (0.6 + 0.4 * k), at = r() * 4; S.puff(cx + dx * at, y0 + 0.8 + r() * 2, cz + dz * at, dx * v, 0.8 + r() * 4.5, dz * v, 1.9 + r() * 2.2, 15 + r() * 20, now, 0.32 * r());
      } else if (w < 0.93) {
        const v = 1 + 6 * r(); S.puff(hx + dx * r() * 4, y0 + 1.5 + r() * 3, hz + dz * r() * 4, dx * v, (5 + r() * 13) * k, dz * v, 2 + r() * 2.4, 14 + r() * 18, now, 0.12 * r());
      } else S.puff(mouth[0] + (r() - 0.5), mouth[1] + (r() - 0.5), mouth[2] + (r() - 0.5), -bx * r() * 9 + (r() - 0.5) * 7, r() * 5 - 1, -bz * r() * 9 + (r() - 0.5) * 7, 0.8 + r(), 6 + r() * 8, now);
    }
  }
}

/** The sand a rocket throws up where it comes down: a skirt of dust running out all round, and the column over it; one volume for however many fall there. */
export class HitCloud {
  readonly smoke: TyreSmoke;
  constructor(parent: THREE.Object3D, private readonly mobile: boolean) {
    this.smoke = new TyreSmoke(parent, mobile ? { puffs: 170, cells: [34, 18, 34], layers: 18, each: 34, scale: 9.5, tint: [1.0, 0.92, 0.82], dust: SANDY } : { puffs: 640, cells: [58, 28, 58], layers: 50, each: 22, scale: 9, tint: [1.0, 0.92, 0.82], dust: SANDY });
  }
  hit(x: number, y: number, z: number, now: number): void {
    const r = Math.random, n = this.mobile ? 85 : 300;
    for (let i = 0; i < n; i++) {
      const t = r() * 2 * Math.PI, dx = Math.sin(t), dz = Math.cos(t), w = i / n;
      if (w < 0.6) { const v = 14 + 38 * r(), at = 20 + 105 * Math.sqrt(r()); this.smoke.puff(x + dx * at, y + 1 + r() * 4, z + dz * at, dx * v, 1 + r() * 6, dz * v, 11 + r() * 9, 16 + r() * 22, now, 0.8 + 0.2 * r()); }
      else { const v = 2 + 9 * r(); this.smoke.puff(x + dx * r() * 7, y + 2 + r() * 5, z + dz * r() * 7, dx * v, 6 + 26 * r(), dz * v, 8 + r() * 6, 18 + r() * 24, now, 0.35 + 0.5 * r()); }
    }
  }
  update(now: number, windX: number, windZ: number): void { this.smoke.update(now, windX, windZ); }
}
