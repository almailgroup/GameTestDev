/**
 * Real-size Kuwait's map screen built from the game's own files, on the test page (fakeDom.ts): the
 * roads of the overview, the heights, the borders, the sites, the names and the land's outline, as
 * the game gives them to it. `view()` aims it and draws; the canvas keeps what was drawn.
 */
import { readFileSync } from "node:fs";
import { MapScreen } from "../../src/world/kuwait/MapScreen";
import { KIND_COLOUR, realMapScreen } from "../../src/world/real/realMap";
import { tileKey, tileOf, toWorld } from "../../src/world/real/geo";
import { buildPlaceNames, landmarkNames, type MapData } from "../../src/world/real/places";
import { allSites, type Site } from "../../src/world/real/sites";
import { decodeOverview, TerrainGrid } from "../../src/world/real/tiles";
import type { RealIndex } from "../../src/world/real/types";
import { installDom, type El } from "./fakeDom";

const DIR = "public/assets/real/";
/** the towns the game lists after the sites (game.ts's places, past the first three) */
const TOWNS: [string, number, number][] = [["Salmiya, Salem Al-Mubarak Street", 29.3361, 48.0763], ["The Avenues", 29.3036, 47.9361], ["Jahra", 29.3375, 47.6581], ["Mutla Ridge", 29.4196, 47.6826], ["Ahmadi", 29.0769, 48.0838], ["Fahaheel", 29.0825, 48.1303]];

export interface MapKit { screen: MapScreen; canvas: El; el: El; sites: Site[]; data: MapData; view(cx: number, cz: number, scale: number, W?: number, H?: number): El; restore(): void }

export function realMapKit(o: { dpr?: number; resolution?: number; mapJson?: string } = {}): MapKit {
  const { stage, restore } = installDom(o.dpr ?? 1);
  const index = JSON.parse(readFileSync(DIR + "index.json", "utf8")) as RealIndex;
  const grid = TerrainGrid.fromBytes(index.terrain, readFileSync(DIR + "terrain.bin"));
  const overview = decodeOverview(readFileSync(DIR + "overview.bin"));
  const data = JSON.parse(readFileSync(o.mapJson ?? DIR + "map.json", "utf8")) as MapData;
  const sites = allSites(overview.roads, index.borders);
  const listed = new Set(index.tiles.map(t => tileKey(t[0]!, t[1]!)));
  const abroadAt = (x: number, z: number) => { const [i, j] = tileOf(x, z); return !listed.has(tileKey(i, j)) && grid.heightAt(x, z) > 0; };
  const placeNames = buildPlaceNames(data.places, { abroadAt });
  const names = [...placeNames, ...landmarkNames(sites, KIND_COLOUR, placeNames)];
  const T = index.terrain;
  const { screen } = realMapScreen({
    stage: stage as unknown as HTMLElement, sites, overview, borders: index.borders, heightAt: (x, z) => grid.heightAt(x, z), abroadAt,
    bounds: { x0: T.x0, z0: T.z0, x1: T.x0 + (T.n - 1) * T.cell, z1: T.z0 + (T.m - 1) * T.cell },
    towns: TOWNS.map(([name, lat, lon]) => { const [x, z] = toWorld(lat, lon); return { name, x, z }; }), go: () => {}, resolution: o.resolution ?? 256,
    names, land: { rings: data.land, holes: data.holes }, green: data.parks ? { parks: data.parks, farms: data.farms ?? [] } : null, built: index.tiles,
  });
  const el = stage.children[0]!, canvas = el.querySelector("canvas")!;
  const view = (cx: number, cz: number, scale: number, W = 1280, H = 720) => {
    canvas.clientWidth = W; canvas.clientHeight = H;
    Object.assign(screen as unknown as Record<string, unknown>, { cx, cz, scale, open: true });
    canvas.getContext().clearRect(0, 0, 1e9, 1e9);
    screen.draw();
    return canvas;
  };
  return { screen, canvas, el, sites, data, view, restore };
}
