/** Real-size Kuwait: a worker that builds the landmarks and sites (see sitesBuilder.ts). */
import { runSite, siteTransferables, type SitesMessage } from "./sitesBuilder";
import { TerrainGrid } from "./tiles";

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<SitesMessage>) => void) | null;
  postMessage(m: unknown, transfer?: Transferable[]): void;
};

let terrain = (_x: number, _z: number): number => 0;
const flags = new Map<string, number>();

ctx.onmessage = e => {
  const m = e.data;
  if (m.type === "init") {
    const g = new TerrainGrid(m.terrain, m.heights);
    terrain = (x, z) => g.heightAt(x, z);
    for (const [i, j, f] of m.ground) flags.set(`${i}_${j}`, f);
    return;
  }
  try {
    const r = runSite(m.job, terrain, flags);
    ctx.postMessage({ id: m.id, result: r }, siteTransferables(r));
  } catch (err) {
    ctx.postMessage({ id: m.id, error: (err as Error).message });
  }
};
