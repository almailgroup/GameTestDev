/** The terminal laid out and drawn off the page's thread: first what the page walks by, then each hall's meshes as they're done. */
import { buildHall } from "./build";
import { dataOf, draftOf } from "./data";
import { HALLS } from "./draft";

const ctx = self as unknown as { onmessage: ((e: MessageEvent<{ lite: boolean }>) => void) | null; postMessage(m: unknown, transfer?: Transferable[]): void };
ctx.onmessage = e => {
  try {
    const d = draftOf(), data = dataOf(d);
    ctx.postMessage({ data }, [data.wall.buffer, data.low.buffer, data.glass.buffer, ...data.floors.map(f => f.tris.buffer), ...data.nav.map(n => n.c.buffer)]);
    for (const h of HALLS) for (const c of buildHall(d, h, e.data.lite)) { const a = c.arrays; ctx.postMessage({ chunk: c }, [a.pos.buffer, a.nor.buffer, a.col.buffer, a.uv.buffer, a.surf.buffer, a.lit.buffer, a.idx.buffer]); }
    ctx.postMessage({ done: true });
  } catch (err) { ctx.postMessage({ error: String((err as Error).stack ?? err) }); }
};
