/**
 * The animals of the real places: the terns and gulls over Kubbar, over Failaka's harbour and the Jahra
 * pools, the camels in the heritage village's paddock and the sheep in its pens. (../life/Wildlife.ts
 * moves and draws them; here's only where they live. Nothing's made until you're near one of them.)
 */
import * as THREE from "three";
import { Wildlife, type Den } from "../life/Wildlife";
import { SEA } from "./ground";
import { PADDOCK, PENS } from "./siteFailaka";
import { inRing, ringOf } from "./wildLand";
import { sitePoint, type P2, type Site } from "./sites";

interface Land { heightAt(x: number, z: number): number; coastAt(x: number, z: number): number }

/** nearer than this to one of them, they're made, m */
const NEAR = 700;

/** the paddock less a stride inside its rails */
const YARD = ringOf(PADDOCK.map(([u, v]) => [u + (u < -40 ? 3 : -3), v + (v < 0 ? 3 : -3)] as P2));

/** where they live, for the sites there are */
export function dens(sites: readonly Site[], land: Land): Den[] {
  const out: Den[] = [], of = (id: string) => sites.find(s => s.id === id), floor = (x: number, z: number) => land.heightAt(x, z);
  const birds = (s: Site | undefined, at: P2, over: P2, r: number, gulls: number, seed: number) => {
    if (!s) return;
    const [x, z] = sitePoint(s, ...at), sea = sitePoint(s, ...over);
    // (they stand on the open sand by the water, not among the bushes)
    out.push({ kind: "gulls", x, z, r, gulls, over: sea, seed, ground: { ok: (a, b) => { const c = land.coastAt(a, b); return c > 1.5 && c < 34; }, floor, sea: SEA } });
  };
  const kubbar = of("kubbar"), port = of("ferry-failaka"), pools = of("reserve"), village = of("failaka-village");
  birds(kubbar, [-120, 60], [-150, 110], 60, 12, 71); birds(kubbar, [60, -140], [90, -200], 60, 9, 72);
  birds(port, [-60, 6], [-40, -60], 26, 8, 73);
  // (fresh water: they circle, and settle on the bank)
  if (pools) out.push({ kind: "gulls", x: pools.x, z: pools.z, r: 24, gulls: 5, over: [pools.x + 40, pools.z + 40], seed: 74, ground: { ok: () => false, floor, sea: SEA } });
  if (village) {
    const local = (x: number, z: number): P2 => { const dx = x - village.x, dz = z - village.z, c = Math.cos(village.yaw), n = Math.sin(village.yaw); return [dx * c - dz * n, dx * n + dz * c]; };
    const [px, pz] = sitePoint(village, -40, -12), pad = (p: P2) => inRing(YARD, p[0], p[1]) && !(p[0] > -48 && p[0] < -28 && p[1] > -36 && p[1] < -24);
    out.push({ kind: "herd", x: px, z: pz, r: 58, camels: 7, seed: 75, ground: { ok: (x, z) => pad(local(x, z)), floor } });
    PENS.forEach(([u, v, w, d], i) => {
      const [x, z] = sitePoint(village, u, v);
      out.push({ kind: "herd", x, z, r: 9, sheep: 9 - i * 2, seed: 76 + i, ground: { ok: (a, b) => { const q = local(a, b); return Math.abs(q[0] - u) < w / 2 - 1.2 && q[1] > v - d / 2 + 1.2 && q[1] < v + d / 2 - 6; }, floor } });
    });
  }
  return out;
}

export class RealWildlife {
  private readonly dens: Den[];
  private herd: Wildlife | null = null;
  private readonly last = new THREE.Vector3(Infinity, 0, 0);

  constructor(private readonly o: { scene: THREE.Scene; sites: readonly Site[]; world: Land; mobile: boolean }) { this.dens = dens(o.sites, o.world); }

  /** every animal about (for looking into it) */
  get about(): number { return this.herd?.list().length ?? 0; }

  update(dt: number, focus: THREE.Vector3, camera: THREE.Camera): void {
    if (!this.herd) {
      if (!this.dens.some(d => Math.hypot(d.x - focus.x, d.z - focus.z) < NEAR)) return;
      this.herd = new Wildlife(this.o.scene, { mobile: this.o.mobile });
      for (const d of this.dens) this.herd.add(d);
    }
    // (just come there from the map: they're there already, in view or not)
    const jumped = this.last.distanceToSquared(focus) > 150 * 150;
    this.last.copy(focus);
    this.herd.update(dt, focus, jumped ? null : camera);
  }
}
