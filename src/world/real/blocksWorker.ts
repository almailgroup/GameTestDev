/**
 * Real-size Kuwait: a worker that draws tiles' buildings (see blocksBuilder.ts). It fetches and reads
 * each tile's buildings' file itself (the last few kept: a tile's drawn again when its level of
 * detail changes), and sends the drawing back as plain arrays.
 */
import type { BuildingTile } from "./blocks/decode";
import { fetchBuildings, runBlocks, transferables, type BlocksJob } from "./blocksBuilder";

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<{ type: "init"; base: string } | { type: "job"; id: number; job: BlocksJob }>) => void) | null;
  postMessage(m: unknown, transfer?: Transferable[]): void;
};

let base = "/assets/real/";
const files = new Map<string, Promise<BuildingTile | null>>();

ctx.onmessage = async e => {
  const m = e.data;
  if (m.type === "init") { base = m.base; return; }
  try {
    const k = `${m.job.i}_${m.job.j}`;
    let p = files.get(k);
    if (p) files.delete(k);
    else p = fetchBuildings(base, m.job.i, m.job.j);
    files.set(k, p);
    if (files.size > 40) files.delete(files.keys().next().value!);
    const bt = await p;
    if (!bt) { ctx.postMessage({ id: m.id, result: null }); return; }
    const result = runBlocks(m.job, bt);
    ctx.postMessage({ id: m.id, result }, transferables(result));
  } catch (err) {
    ctx.postMessage({ id: m.id, error: (err as Error).message });
  }
};
