import type { BoatKind } from "../../../engine/boat/boats";
import { making, makingPart } from "./models";

/** Boats' shapes, made off the page's thread (BoatViews.ts asks for them): each goes back as plain arrays. */
export interface ShapeJob { key: string; part: "helm" | "drive" | "glass" | null; kind: BoatKind; look: number; fine: number }
export interface ShapeMade { key: string; streams?: { name: string; array: ArrayBufferView; size: number; norm: boolean }[]; index?: Uint16Array | Uint32Array; round?: [number, number, number, number]; error?: string }

/** the whole of one, in one go */
export function make(j: ShapeJob): ShapeMade {
  const run = j.part ? makingPart(j.part, j.kind, j.look) : making(j.kind, j.look, j.fine); let r = run.next(); while (!r.done) r = run.next();
  const g = r.value; if (!g.boundingSphere) g.computeBoundingSphere(); const s = g.boundingSphere!;
  return { key: j.key, streams: Object.entries(g.attributes).map(([name, a]) => ({ name, array: a.array as ArrayBufferView, size: a.itemSize, norm: a.normalized })), index: g.index!.array as Uint16Array | Uint32Array, round: [s.center.x, s.center.y, s.center.z, s.radius] };
}

const ctx = globalThis as unknown as { onmessage: ((e: MessageEvent<ShapeJob>) => void) | null; postMessage(m: ShapeMade, over?: Transferable[]): void };
// (the tests take `make` by itself, with no worker about it)
if (typeof document === "undefined" && typeof ctx.postMessage === "function") ctx.onmessage = e => {
  try { const m = make(e.data); ctx.postMessage(m, [...new Set([...m.streams!.map(s => s.array.buffer), m.index!.buffer])] as Transferable[]); } catch (err) { ctx.postMessage({ key: e.data.key, error: String(err) }); }
};
