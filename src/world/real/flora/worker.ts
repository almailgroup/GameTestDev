/**
 * Real-size Kuwait: a worker that plants tiles' trees and small things (see builder.ts). It fetches
 * each tile's streets, buildings and land cover itself and sends the planting back as plain arrays.
 */
import { fetchSource, runFlora, transferables, type FloraJob, type FloraSource } from "./builder";

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<{ type: "init"; base: string } | { type: "job"; id: number; job: FloraJob }>) => void) | null;
  postMessage(m: unknown, transfer?: Transferable[]): void;
};

let src: FloraSource = fetchSource("/assets/real/");

ctx.onmessage = async e => {
  const m = e.data;
  if (m.type === "init") { src = fetchSource(m.base); return; }
  try {
    const result = await runFlora(m.job, src);
    ctx.postMessage({ id: m.id, result }, transferables(result));
  } catch (err) {
    ctx.postMessage({ id: m.id, error: (err as Error).message });
  }
};
