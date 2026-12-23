/**
 * Real-size Kuwait: a worker that works out tiles' streets (see streetsBuilder.ts). Each tile's sent
 * once and kept, with its layout (streets/layout.ts keeps it by the tile), till it's let go of.
 */
import { runPacks, runSigns, runStreets, streetTransferables, unpackStreets, type StreetsMessage } from "./streetsBuilder";
import { TerrainGrid } from "./tiles";
import type { RealTile } from "./types";

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<StreetsMessage>) => void) | null;
  postMessage(m: unknown, transfer?: Transferable[]): void;
};

const tiles = new Map<number, RealTile>();
let ground = (_x: number, _z: number): number => 0, mobile = false;

ctx.onmessage = e => {
  const m = e.data;
  if (m.type === "init") { const g = new TerrainGrid(m.terrain, m.heights); ground = (x, z) => g.heightAt(x, z); mobile = m.mobile; return; }
  if (m.type === "tile") { tiles.set(m.tile, unpackStreets(m.data)); return; }
  if (m.type === "forget") { tiles.delete(m.tile); return; }
  try {
    const tile = tiles.get(m.tile)!;
    if (m.type === "packs") { const r = runPacks(tile, ground); ctx.postMessage({ id: m.id, result: r }, [r.corridors.buffer as ArrayBuffer, r.roads.buffer as ArrayBuffer]); }
    else if (m.type === "signs") ctx.postMessage({ id: m.id, result: runSigns(tile, m.job) });
    else { const r = runStreets(tile, m.lod, ground, m.ground, mobile, m.near.map(n => tiles.get(n)!)); ctx.postMessage({ id: m.id, result: r }, streetTransferables(r)); }
  } catch (err) {
    ctx.postMessage({ id: m.id, error: (err as Error).message });
  }
};
