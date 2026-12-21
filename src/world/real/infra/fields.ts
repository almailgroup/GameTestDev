/**
 * Real-size Kuwait's oil-field sites (sites.ts: the five gathering centres the small world puts in
 * Burgan, Magwa, Minagish, Raudhatain and Sabriya): where their wells and flares stand round the
 * gathering centre, in the site's own frame. siteBuilders.ts builds them from this; the flares' far
 * glow and flicker (RealInfra.ts) is put on these same stacks, so none is drawn twice.
 */
import { rng } from "../../kit/Kit";
import { sitePoint, type Site } from "../sites";

const TAU = Math.PI * 2;

export interface FieldPlan {
  wells: { u: number; v: number; yaw: number; pump: boolean; i: number }[];
  /** the flare stacks: where, and how tall (the flame's at h + 1.4) */
  flares: { u: number; v: number; h: number }[];
}

/** an oil-field site's wells and flares (its seed is its number of wells) */
export function oilFieldPlan(wells: number): FieldPlan {
  const rnd = rng(400 + wells), out: FieldPlan = { wells: [], flares: [] };
  for (let i = 0; i < wells; i++) {
    const a = i / wells * TAU + rnd(), r = 170 + rnd() * 260, u = Math.sin(a) * r, v = Math.cos(a) * r;
    out.wells.push({ u, v, yaw: rnd() * 6, pump: i % 3 === 0, i });
    if (i % 4 === 1) out.flares.push({ u: u + 60, v: v + 30, h: 44 + rnd() * 26 });
  }
  return out;
}

/** every oil-field site's flares in the world: x, z, the stack's height */
export function fieldFlares(sites: readonly Site[]): { x: number; z: number; h: number; site: string }[] {
  const out: { x: number; z: number; h: number; site: string }[] = [];
  for (const s of sites) {
    if (s.build !== "oilField") continue;
    for (const f of oilFieldPlan(s.seed ?? 5).flares) {
      const [x, z] = sitePoint(s, f.u * s.scale, f.v * s.scale);
      out.push({ x, z, h: f.h, site: s.id });
    }
  }
  return out;
}
