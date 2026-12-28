/** The worker that makes people's meshes (tailor.ts): it's sent the kit's file once, then a job at a time. */
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { PeopleKit } from "./kit";
import { handedOver, sew, type SewJob } from "./tailor";

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<{ file: ArrayBuffer; fine: boolean } | { more: ArrayBuffer } | { id: number; job: SewJob }>) => void) | null;
  postMessage(m: unknown, transfer?: Transferable[]): void;
};

let kit: Promise<PeopleKit> | null = null;

ctx.onmessage = async e => {
  const m = e.data;
  if ("file" in m) { kit = MeshoptDecoder.ready.then(() => PeopleKit.read(m.file, null, m.fine)); return; }
  if ("more" in m) { kit = kit!.then(k => { k.join(m.more); return k; }); return; }
  try {
    const sewn = sew(await kit!, m.job);
    ctx.postMessage({ id: m.id, sewn }, handedOver(sewn));
  } catch (err) {
    ctx.postMessage({ id: m.id, error: (err as Error).message });
  }
};
