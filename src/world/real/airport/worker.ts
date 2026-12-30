/** The terminal laid out and drawn off the page's thread: first what the page walks by, then each hall's meshes as they're done; after that it stays, and finds its people their ways (ways.ts). */
import { buildHall } from "./build";
import { dataOf, draftOf, navOf } from "./data";
import { HALLS, type Level } from "./draft";
import { floorMap } from "./floormap";
import type { P2, TerminalId } from "./frame";
import { run, type NavFloor } from "./nav";
import { signBoards } from "./signs";
import { stand } from "./sites";
import { render } from "./sound";

type Ask = { id: number; level: Level; a: P2; b: P2; taste: number };
const ctx = self as unknown as { onmessage: ((e: MessageEvent<{ id?: TerminalId; lite?: boolean; ask?: Ask }>) => void) | null; postMessage(m: unknown, transfer?: Transferable[]): void };
let nav: NavFloor[] = [];
ctx.onmessage = e => {
  const q = e.data.ask;
  if (q) { const w = nav[q.level] ? run(nav[q.level]!.way(q.a, q.b, q.taste)) : null; ctx.postMessage({ way: { id: q.id, pts: w } }); return; }
  try {
    stand(e.data.id ?? "t2");
    const d = draftOf(), data = dataOf(d);
    nav = data.nav.map(n => navOf({ ...n, c: n.c.slice() }));
    ctx.postMessage({ data }, [data.wall.buffer, data.low.buffer, data.glass.buffer, ...data.floors.map(f => f.tris.buffer), ...data.nav.map(n => n.c.buffer)]);
    const under = floorMap(d, e.data.lite ? 0.6 : 0.4); ctx.postMessage({ under }, [under.px.buffer]);
    // (the signs: drawn here too, where there's a canvas to be had off the page)
    let made: { bitmap: ImageBitmap; halls: unknown } | null = null;
    try { if (typeof OffscreenCanvas !== "undefined") { const s = run(signBoards(data.signs, !!e.data.lite, (w, h) => new OffscreenCanvas(w, h))); made = { bitmap: s.canvas.transferToImageBitmap(), halls: [...s.halls] }; } } catch { made = null; }
    ctx.postMessage({ signs: made }, made ? [made.bitmap] : []);
    for (const h of HALLS) for (const c of buildHall(d, h, !!e.data.lite)) { const a = c.arrays; ctx.postMessage({ chunk: c }, [a.pos.buffer, a.nor.buffer, a.col.buffer, a.uv.buffer, a.surf.buffer, a.lit.buffer, a.idx.buffer]); }
    ctx.postMessage({ done: true });
    const w = run(render()); ctx.postMessage({ sounds: w }, [w.murmur.buffer, w.hum.buffer, ...w.calls.map(c => c.buffer)]);
  } catch (err) { ctx.postMessage({ error: String((err as Error).stack ?? err) }); }
};
