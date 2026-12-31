/** Bombs coming down in the war: a ball of fire, dark smoke, sand thrown up and the blow of it running out along the ground, and its noise when it gets to you. The pieces are the HIMARS' own (drillAir.ts, launchCloud.ts). */
import * as THREE from "three";
import type { Bang, DrillHeard } from "../../../engine/audio/DrillSound";
import { ENV } from "../../env/shared";
import { Bits, Burst, Glows, Shock } from "./drillAir";
import type { HimarsWorld } from "./Himars";
import { HitCloud } from "./launchCloud";

const SOUND = 343, SEEN = 16000;
interface Blow { x: number; y: number; z: number; at: number; b: Burst | null; bits: Bits | null; shock: Shock | null }
export class WarBlows {
  private t = 0; private readonly group = new THREE.Group(); private readonly all: Blow[] = []; private glows: Glows | null = null; private dust: HitCloud | null = null;
  private readonly bursts: { b: Burst; bits: Bits }[] = []; private readonly shocks: Shock[] = []; private readonly waits: { at: number; k: number }[] = [];
  private readonly bangs: Bang[] = []; private readonly told = { n: 0, t: 0, sirens: [], fired: [], bangs: this.bangs }; private began = 0; private last = -1e9;
  constructor(private readonly o: HimarsWorld) { this.group.name = "bombs"; o.scene.add(this.group); }
  get heard(): DrillHeard | null { return this.t < this.last + 70 && this.told.n ? this.told : null; }

  /** one's gone off there; `full`: with all of it (else, among others, only its flash and its hole) */
  hit(x: number, y: number, z: number, full: boolean, eye: THREE.Vector3, you: { x: number; y: number; z: number }): void {
    const d = Math.hypot(x - eye.x, y - eye.y, z - eye.z); if (this.t > this.last + 70) { this.began = this.t; this.bangs.length = 0; this.told.n++; } this.last = this.t; if (d > SEEN) return; this.o.blast(x, y, z);
    if (full) this.bangs.push({ t: this.t - this.began, x, y, z, what: "hit" }); if (d < 6000) this.waits.push({ at: this.t + d / SOUND, k: (full ? 2 : 1.1) * Math.exp(-d / 1100) });
    const dx = you.x - x, dz = you.z - z, h = Math.hypot(dx, dz); if (h < 110 && Math.abs(you.y - y) < 30) this.o.push(dx / (h || 1), dz / (h || 1), 1.4 - h / 130);
    const q: Blow = { x, y, z, at: this.t, b: null, bits: null, shock: null }; if (full && d < 9000) {
      if (d < 5000) (this.dust ??= new HitCloud(this.group, this.o.mobile)).hit(x, y, z, this.t);
      const p = this.bursts.pop() ?? (this.all.filter(e => e.b).length < (this.o.mobile ? 2 : 6) ? { b: new Burst(this.group, this.o.mobile), bits: new Bits(this.group, this.o.mobile) } : null); if (p) { q.b = p.b; q.bits = p.bits; }
      const s = this.shocks.pop() ?? (this.all.filter(e => e.shock).length < 2 ? new Shock(this.group, this.o.mobile) : null); if (s) { q.shock = s; s.lay([x, y, z], this.o.heightAt); }
    } this.all.push(q);
  }
  update(dt: number, camera: THREE.PerspectiveCamera): void {
    this.t += dt; this.told.t = this.t - this.began; const far = camera.far * 0.96, eye = camera.position, { windX, windZ } = this.o.wind();
    for (let i = this.waits.length; i--;) if (this.t >= this.waits[i]!.at) { const k = this.waits.splice(i, 1)[0]!.k; if (k > 0.02) this.o.shake(Math.min(1, k)); }
    if (this.dust) this.dust.update(this.t, windX * 0.8, windZ * 0.8); if (!this.all.length) { if (this.glows?.mesh.visible) { this.glows.begin(far); this.glows.done(); } return; }
    const g = this.glows ??= new Glows(this.group), night = ENV.night.value; let lit = 0; g.begin(far);
    for (let i = this.all.length; i--;) {
      const q = this.all[i]!, b = this.t - q.at, { x, y, z } = q;
      if (q.b) { q.b.update(x, y + 44 + Math.min(b, 14) * 6 + 34 * (1 - Math.exp(-b * 2)), z, b, windX, windZ, far, 0.8, 0.34); q.bits!.update(x, y + 3, z, 0, 420, 0, b < 9 ? b : 99, windX, windZ, far); }
      if (q.shock) { q.shock.update(b, far, windX, windZ); if (b > Shock.LASTS) { q.shock.hide(); this.shocks.push(q.shock); q.shock = null; } }
      if (b < 1.6) { const k = Math.exp(-b * 3.2); g.add("ring", x, y + 4, z, 14 + SOUND * b, 0.07 * (1 - b / 1.6) ** 2, 0); g.add("star", x, y + 14, z, 90 + 60 * Math.min(1, b * 8), 4 * Math.exp(-b * 8), 0.55); g.add("pool", x, y + 0.2, z, 520, 3 * k * (0.3 + night), 0.6); lit = Math.max(lit, 0.4 * k * Math.exp(-Math.hypot(x - eye.x, y - eye.y, z - eye.z) / 2500)); }
      if (b > 47) { if (q.b) { q.b.hide(); q.bits!.hide(); this.bursts.push({ b: q.b, bits: q.bits! }); } this.all.splice(i, 1); }
    }
    g.done(); if (lit * night > 0.02 && dt > 0) this.o.flash(lit * night);
  }
}
