/**
 * Real-size Kuwait: where the tiles' ground is worked out. In the game, in Web Workers (a fine tile
 * is a quarter of a million samples: a couple of hundred milliseconds that mustn't hold up a frame);
 * in the tests, right here.
 */
import { buildGrid, Ground, unpackInput, type Bare, type GroundGrid, type PackedInput } from "./ground";
import type { RealIndex } from "./types";

export interface GroundJob {
  input: PackedInput;
  /** 1: every fine cell (near); 16: every 16th (far) */
  step: number;
  apron: number;
  /** the shore field's samples along the side (shore.ts; 0: none) */
  shore?: number;
}

/** how the bare ground is sampled, as a worker can be told */
export type BareSpec = { kind: "grid"; terrain: RealIndex["terrain"]; heights: Float32Array } | { kind: "fixture" };

export interface GroundBuilder {
  /** how many more jobs it takes now */
  readonly free: number;
  build(job: GroundJob): Promise<GroundGrid>;
  dispose(): void;
}

/** works each job out at once (tests, and anywhere without workers) */
export class InlineBuilder implements GroundBuilder {
  free = 4;
  constructor(private readonly bare: Bare) {}
  build(job: GroundJob): Promise<GroundGrid> {
    return Promise.resolve(buildGrid(new Ground(unpackInput(job.input), this.bare), job.step, job.apron, job.shore ?? 0));
  }
  dispose(): void {}
}

/** a pool of workers, each taking a couple of jobs at a time */
export class WorkerBuilder implements GroundBuilder {
  private readonly workers: { w: Worker; busy: number }[] = [];
  private readonly waiting = new Map<number, { resolve: (g: GroundGrid) => void; reject: (e: Error) => void; worker: { busy: number } }>();
  private next = 1;
  private static readonly PER = 2;

  constructor(spec: BareSpec, count: number) {
    for (let k = 0; k < count; k++) {
      const w = new Worker(new URL("./groundWorker.ts", import.meta.url), { type: "module" });
      const slot = { w, busy: 0 };
      w.onmessage = (e: MessageEvent<{ id: number; grid?: GroundGrid; error?: string }>) => {
        const p = this.waiting.get(e.data.id);
        if (!p) return;
        this.waiting.delete(e.data.id);
        p.worker.busy--;
        if (e.data.grid) p.resolve(e.data.grid);
        else p.reject(new Error(e.data.error ?? "ground worker failed"));
      };
      w.onerror = e => console.error("ground worker", e.message);
      // (each worker gets its own copy of the bare ground's grid)
      w.postMessage({ type: "init", spec: spec.kind === "grid" ? { ...spec, heights: spec.heights.slice() } : spec });
      this.workers.push(slot);
    }
  }

  get free(): number {
    let n = 0;
    for (const s of this.workers) n += WorkerBuilder.PER - s.busy;
    return n;
  }

  build(job: GroundJob): Promise<GroundGrid> {
    const slot = this.workers.reduce((a, b) => (b.busy < a.busy ? b : a));
    slot.busy++;
    const id = this.next++;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject, worker: slot });
      slot.w.postMessage({ type: "job", id, job });
    });
  }

  dispose(): void {
    for (const s of this.workers) s.w.terminate();
    for (const p of this.waiting.values()) p.reject(new Error("disposed"));
    this.waiting.clear();
  }
}
