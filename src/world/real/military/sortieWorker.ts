import { fly, WAYS, type Way } from "./sortie";
import type { JetId } from "./types";

/** Works a sortie's flight out away from the game (AirForce.ts). */
const here = self as unknown as { onmessage: ((e: MessageEvent<{ id: JetId; ways: readonly Way[]; w?: (typeof WAYS)[JetId] }>) => void) | null; postMessage(m: unknown, t: Transferable[]): void };
here.onmessage = e => { const track = fly(e.data.id, e.data.ways, e.data.w); here.postMessage({ id: e.data.id, track }, [track.at.buffer]); };
