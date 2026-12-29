import * as THREE from "three";
import { buildFigure, drapeOf, type Figure } from "./build";
import { Drape } from "./cloak";
import { comb, type Coiffure, type HairJob } from "./groom";
import type { PeopleKit } from "./kit";

/**
 * Makes people's meshes out of the game's way. Somebody in a robe takes 50 ms or more to put together
 * (build.ts, and the net the robe hangs on), so in the game it's done in a Web Worker, which has the
 * kit's file too and sends back plain arrays; whoever it's for is drawn in the plainer shape they have
 * till it comes. In the tests there are no workers: made where it's asked for.
 */
export interface SewJob {
  figure: Figure;
  level: number;
  /** a robe hangs: how many points its net has round and down (null: it doesn't, or not at this level) */
  net: readonly [number, number] | null;
  /** and the net, if they have it already */
  drape: Drape | null;
  /** how much the body's drawn in under a robe (not said: as the crowd's is) */
  slim?: number;
}
export interface Sewn {
  streams: { name: string; array: THREE.TypedArray; size: number; norm: boolean }[];
  index: Uint16Array | Uint32Array;
  /** the net made for it (null: they don't wear a robe, or it was sent with the job) */
  drape: Drape | null;
}

/** put a job's mesh together, as plain arrays */
export function sew(kit: PeopleKit, job: SewJob): Sewn {
  const own = job.net && !job.drape ? drapeOf(kit, job.figure, job.net[0], job.net[1]) : null;
  const g = buildFigure(kit, job.figure, job.level, job.net ? own ?? (job.drape && whole(job.drape)) : null, job.slim);
  return {
    streams: Object.entries(g.attributes).map(([name, a]) => ({ name, array: (a as THREE.BufferAttribute).array, size: a.itemSize, norm: a.normalized })),
    index: g.index!.array as Uint16Array | Uint32Array,
    drape: own,
  };
}

/** a net that's come from another thread: its numbers came, not what it can do */
const whole = (d: Drape): Drape => Object.setPrototypeOf(d, Drape.prototype) as Drape;

/** what `sew` sent back, as a mesh and a net */
export function unpack(s: Sewn): { shape: THREE.BufferGeometry; drape: Drape | null } {
  const g = new THREE.BufferGeometry();
  for (const { name, array, size, norm } of s.streams) g.setAttribute(name, new THREE.BufferAttribute(array, size, norm));
  g.setIndex(new THREE.BufferAttribute(s.index, 1));
  // (as build.ts has it: never culled by their box)
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2);
  return { shape: g, drape: s.drape && whole(s.drape) };
}

/** the buffers that can be handed over rather than copied */
export const handedOver = (s: Sewn): Transferable[] => [...s.streams.map(a => a.array.buffer as ArrayBuffer), s.index.buffer as ArrayBuffer];

/** no answer for this long, with work to do: it's not coming, ms (a phone short of memory may end a worker without a word) */
const DEAD = 20000;

/** what a worker is asked for, and answers */
export type Asked = { file: ArrayBuffer; fine: boolean } | { more: ArrayBuffer } | { id: number; job: SewJob } | { id: number; hair: HairJob };
export type Answer = { id: number; sewn?: Sewn; hair?: Coiffure; error?: string };
/** hair grown, and its buffers to hand over */
export function combed(j: HairJob): { hair: Coiffure; over: Transferable[] } {
  const c = comb(j), h = c.hair;
  return { hair: c, over: [c.paint, h.pos, h.nrm, h.uv, h.bone, h.wgt, h.meta, h.shade, h.mime].map(a => a.buffer as ArrayBuffer) };
}

export class Tailor {
  private readonly w: Worker;
  private next = 1;
  private readonly waiting = new Map<number, (a: Answer | null) => void>();
  /** when it last had something new to do, or answered, ms */
  private heard = 0;
  /** it couldn't be started, or fell over: they're made here again */
  lost = false;

  constructor(kit: PeopleKit) {
    this.w = new Worker(new URL("./tailorWorker.ts", import.meta.url), { type: "module" });
    this.w.onmessage = (e: MessageEvent<Answer>) => {
      const done = this.waiting.get(e.data.id);
      this.heard = performance.now();
      this.waiting.delete(e.data.id);
      if (e.data.error) this.fail(e.data.error);
      done?.(e.data.error ? null : e.data);
    };
    this.w.onerror = e => this.fail(e.message);
    this.send({ file: kit.buffer, fine: kit.fine });
    for (const b of kit.joined) this.join(b);
  }

  /** done with for good */
  close(): void { this.w.terminate(); this.lost = true; for (const done of this.waiting.values()) done(null); this.waiting.clear(); }

  /** more pieces have come (PeopleKit.join) */
  join(more: ArrayBuffer): void { this.send({ more }); }

  private send(m: Asked): void { this.w.postMessage(m); }

  private fail(why: string): void {
    console.warn("people's meshes:", why);
    this.lost = true;
    for (const done of this.waiting.values()) done(null);
    this.waiting.clear();
  }

  /** takes another job now (two at a time: whoever's nearest needn't wait for a long line) */
  get free(): boolean {
    if (this.waiting.size && performance.now() - this.heard > DEAD) this.fail("no answer");
    return this.waiting.size < 2;
  }

  private ask(then: (a: Answer | null) => void): number {
    if (!this.waiting.size) this.heard = performance.now();
    this.waiting.set(this.next, then);
    return this.next++;
  }

  /** `then` is given the mesh, or null if it couldn't be made */
  make(job: SewJob, then: (s: Sewn | null) => void): void { this.send({ id: this.ask(a => then(a?.sewn ?? null)), job }); }

  /** hair alone, for somebody whose mesh is made here (the player); null if it couldn't be grown */
  comb(hair: HairJob, then: (c: Coiffure | null) => void): void { this.send({ id: this.ask(a => then(a?.hair ?? null)), hair }); }
}

/** one, where there are workers */
export function tailorFor(kit: PeopleKit): Tailor | null {
  try { return typeof Worker === "undefined" ? null : new Tailor(kit); } catch { return null; }
}
