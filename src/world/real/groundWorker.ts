/**
 * Real-size Kuwait: a worker that works out tiles' ground (see builder.ts and ground.ts).
 */
import { buildGrid, Ground, unpackInput, type Bare } from "./ground";
import { TerrainGrid } from "./tiles";
import { fixtureBare } from "./fixture";
import type { BareSpec, GroundJob } from "./builder";

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<{ type: "init"; spec: BareSpec } | { type: "job"; id: number; job: GroundJob }>) => void) | null;
  postMessage(m: unknown, transfer?: Transferable[]): void;
};

let bare: Bare = () => 0;

ctx.onmessage = e => {
  const m = e.data;
  if (m.type === "init") {
    if (m.spec.kind === "fixture") bare = fixtureBare;
    else { const g = new TerrainGrid(m.spec.terrain, m.spec.heights); bare = (x, z) => g.heightAt(x, z); }
    return;
  }
  try {
    const grid = buildGrid(new Ground(unpackInput(m.job.input), bare), m.job.step, m.job.apron, m.job.shore ?? 0);
    const t: Transferable[] = [grid.heights.buffer, grid.normals.buffer, grid.colors.buffer, grid.biome.buffer, grid.road.buffer, grid.coast.buffer];
    if (grid.low) t.push(grid.low.buffer);
    if (grid.shore) t.push(grid.shore.buffer);
    ctx.postMessage({ id: m.id, grid }, t);
  } catch (err) {
    ctx.postMessage({ id: m.id, error: (err as Error).message });
  }
};
