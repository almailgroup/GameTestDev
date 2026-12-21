/**
 * Real-size Kuwait's map screen (Tab, or the controller's View button) and what the mini map shows of
 * the sites: the default game's MapScreen over the country's own ground (the terrain grid: desert by
 * its rises, the sea by its depth, a finer picture of the city and its suburbs), with the overview's
 * highways and main roads, the borders, every landmark and site marked where it stands, and the list
 * of places to go (each landmark's arrival, then the towns).
 */
import type { KuwaitMap } from "../kuwait/KuwaitMap";
import { MapScreen } from "../kuwait/MapScreen";
import { footCentre, footprint, footRadius, sitePoint, type Site, type SiteKind } from "./sites";
import type { RealOverview } from "./tiles";

export interface MapPlace {
  name: string;
  x: number;
  z: number;
  /** which way you face on arriving */
  heading: number;
  /** stand exactly there (an island, a pier), not beside the nearest road */
  exact: boolean;
  site: Site | null;
}

/** the kinds of site, in the list's order, and their colour on the maps */
export const KIND_COLOUR: Record<SiteKind, string> = {
  tower: "#3f6fd8", landmark: "#d23b3b", heritage: "#b8732e", park: "#2f9a4e", sport: "#8a4fc8", coast: "#1f8fb0", island: "#14a3a3", desert: "#c7922f", oil: "#4a4a4a", border: "#6b6b6b",
};
const ORDER: SiteKind[] = ["landmark", "tower", "heritage", "park", "coast", "sport", "island", "desert", "oil", "border"];

/**
 * Where you're put down coming to each listed site: its own spot if it has one, else just off its
 * footprint on whichever side is dry land (`heightAt`: the ground), facing it.
 */
export function mapPlaces(sites: readonly Site[], heightAt: ((x: number, z: number) => number) | null = null): MapPlace[] {
  const out: MapPlace[] = [];
  for (const kind of ORDER) for (const s of sites) {
    if (s.kind !== kind || s.listed === false) continue;
    const [cx, cz] = footCentre(s), [w, d, ox = 0, oz = 0] = s.foot;
    let at: [number, number] | null = s.spot ? sitePoint(s, s.spot[0], s.spot[1]) : null;
    if (!at) {
      const sides: [number, number][] = [[ox, oz + d / 2 + 14], [ox + w / 2 + 14, oz], [ox - w / 2 - 14, oz], [ox, oz - d / 2 - 14]];
      for (const [u, v] of sides) { const p = sitePoint(s, u, v); if (!heightAt || heightAt(p[0], p[1]) > 0.5) { at = p; break; } }
      at ??= sitePoint(s, ...sides[0]!);
    }
    out.push({ name: s.name, x: at[0], z: at[1], heading: Math.atan2(cx - at[0], cz - at[1]), exact: !!s.spot, site: s });
  }
  return out;
}

export interface RealMapOptions {
  stage: HTMLElement;
  /** the country's own ground (the terrain grid) and whether a point's abroad */
  heightAt(x: number, z: number): number;
  abroadAt(x: number, z: number): boolean;
  /** the terrain grid's square */
  bounds: { x0: number; z0: number; x1: number; z1: number };
  borders: readonly [number, number][][];
  overview: RealOverview | null;
  sites: readonly Site[];
  /** the towns and the like, after the sites */
  towns: readonly { name: string; x: number; z: number }[];
  go(p: MapPlace): void;
  resolution?: number;
}

/** A map screen for real-size Kuwait (see MapScreen for what it does). */
export function realMapScreen(o: RealMapOptions): { screen: MapScreen; places: MapPlace[] } {
  const places = [...mapPlaces(o.sites, o.heightAt), ...o.towns.map(t => ({ name: t.name, x: t.x, z: t.z, heading: 0, exact: false, site: null }))];
  const { x0, z0, x1, z1 } = o.bounds, size = Math.max(x1 - x0, z1 - z0);
  // (the coast's distance from its height: near enough for the picture's soft edge)
  const like = (X0: number, Z0: number, S: number) => ({
    info: {
      x0: X0, z0: Z0, sea: 0, cell: 200, n: Math.ceil(S / 200), shrink: 1, places: places.map(p => ({ name: p.name, x: p.x, z: p.z })), borders: o.borders,
      labels: [{ name: "KUWAIT", x: -20000, z: 30000 }, { name: "IRAQ", x: -60000, z: -110000 }, { name: "SAUDI ARABIA", x: -60000, z: 140000 }, { name: "Arabian Gulf", x: 55000, z: 25000 }],
    },
    size: S,
    heightAt: (x: number, z: number) => o.heightAt(x, z),
    coastAt: (x: number, z: number) => Math.max(-150, Math.min(150, o.heightAt(x, z) * 40)),
    abroadAt: (x: number, z: number) => o.abroadAt(x, z),
  }) as unknown as KuwaitMap;
  const byName = new Map(places.map(p => [p.name, p]));
  const roads = (o.overview?.roads ?? []).filter(r => r.pts.length >= 2);
  const screen = new MapScreen(o.stage, like(x0, z0, size), (x, z, name) => {
    const p = byName.get(name);
    o.go(p && p.x === x && p.z === z ? p : { name, x, z, heading: 0, exact: false, site: null });
  }, like(-9000, -7000, 26000), {
    resolution: o.resolution ?? 1536, maxScale: 220, scaleLabel: l => `${l} (real size)`,
    landAt: (x, z) => o.heightAt(x, z) > 0.3 && !o.abroadAt(x, z),
    overlay: (g, at, scale) => {
      // the highways and main roads (the streets too, close in)
      g.lineCap = g.lineJoin = "round";
      for (const pass of [0, 1, 2]) {
        g.strokeStyle = pass === 2 ? "rgba(255,214,120,0.95)" : pass === 1 ? "rgba(255,255,255,0.85)" : "rgba(255,255,255,0.5)";
        g.lineWidth = pass === 2 ? 2.4 : pass === 1 ? 1.6 : 1;
        g.beginPath();
        for (const r of roads) {
          const big = r.cls === "motorway" || r.cls === "trunk", main = r.cls === "primary" || r.cls === "secondary";
          if ((pass === 2) !== big || (pass === 1) !== (main && !big) || (pass === 0 && (big || main))) continue;
          if (pass === 0 && scale > 30) continue;
          if (pass === 1 && scale > 120) continue;
          r.pts.forEach(([x, z], k) => { const [sx, sy] = at(x, z); if (k) g.lineTo(sx, sy); else g.moveTo(sx, sy); });
        }
        g.stroke();
      }
      // the sites' ground, where it's big enough to see
      for (const s of o.sites) {
        if (footRadius(s) / scale < 2.5) continue;
        g.fillStyle = KIND_COLOUR[s.kind] + "88";
        g.beginPath();
        footprint(s).forEach(([x, z], k) => { const [sx, sy] = at(x, z); if (k) g.lineTo(sx, sy); else g.moveTo(sx, sy); });
        g.closePath();
        g.fill();
      }
    },
  });
  return { screen, places };
}

/** the sites on the mini map: their ground, and a dot with a letter for the landmarks (in world metres) */
export function drawSitesMini(g: CanvasRenderingContext2D, sites: readonly Site[], x: number, z: number, reach: number, s: number): void {
  for (const site of sites) {
    const [cx, cz] = footCentre(site), R = footRadius(site);
    if (Math.abs(cx - x) > reach + R || Math.abs(cz - z) > reach + R) continue;
    g.fillStyle = KIND_COLOUR[site.kind] + "66";
    g.beginPath();
    footprint(site).forEach(([px, pz], k) => (k ? g.lineTo(px, pz) : g.moveTo(px, pz)));
    g.closePath();
    g.fill();
    g.fillStyle = KIND_COLOUR[site.kind];
    g.strokeStyle = "rgba(255,255,255,0.9)";
    g.lineWidth = 1.5 / s;
    g.beginPath(); g.arc(cx, cz, 4 / s, 0, Math.PI * 2); g.fill(); g.stroke();
  }
}
