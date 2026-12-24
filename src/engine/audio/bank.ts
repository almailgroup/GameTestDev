import clips from "./clips.json";

/**
 * The recordings (public/assets/audio, built by tools/audio/build.py): each file fetched the first
 * time something in it is wanted, decoded one after another at a modest rate (so they take little
 * memory on a phone), and its clips started from here. clips.json says where in its file each is.
 */
/** `rpm`: an engine's revs in a loop; `meets`: how much it has in common with the one it's crossed with (0 … 1); `catch`: how long a starter turns before the engine takes, s */
export interface Clip { at: number; secs: number; loop?: number; rpm?: number; meets?: number; catch?: number }
export const CLIPS = clips as Record<string, Record<string, Clip>>;

/** the beds are kept at this rate, Hz; the rest at the other */
const BED_RATE = 24000, RATE = 32000;

export class Bank {
  private readonly got = new Map<string, AudioBuffer | null>();
  private readonly asked = new Map<string, Promise<AudioBuffer | null>>();
  /** decoded one at a time: a dozen at once would hold the game up as it starts */
  private line: Promise<unknown> = Promise.resolve();

  constructor(private readonly ctx: BaseAudioContext, private readonly base: string, private readonly ext: "ogg" | "m4a") {}

  /** the file, if it's here; if not it's sent for */
  ready(file: string): AudioBuffer | null {
    const b = this.got.get(file);
    if (b === undefined) void this.load(file);
    return b ?? null;
  }

  load(file: string): Promise<AudioBuffer | null> {
    let p = this.asked.get(file);
    if (!p) {
      const get = (ext: string) => fetch(`${this.base}${file}.${ext}`).then(r => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
      const rate = CLIPS[file]?.loop ? BED_RATE : RATE;
      const first = get(this.ext);
      p = this.line.then(() => first).then(ab => this.decode(ab, rate))
        // (if this browser can't decode the one, the other)
        .then(b => b ?? get(this.ext === "ogg" ? "m4a" : "ogg").then(ab => this.decode(ab, rate)))
        .then(b => { this.got.set(file, b); return b; });
      this.asked.set(file, p);
      this.line = p;
    }
    return p;
  }

  private decode(ab: ArrayBuffer | null, rate: number): Promise<AudioBuffer | null> {
    if (!ab) return Promise.resolve(null);
    let by: BaseAudioContext = this.ctx;
    try { by = new OfflineAudioContext(1, 1, rate); } catch { /* (at the context's own rate, then) */ }
    return new Promise(res => { void by.decodeAudioData(ab, b => res(b), () => res(null))?.catch(() => res(null)); });
  }

  /** Start a clip into `out` (null: its file isn't here yet). A loop goes on till it's stopped, from `from` (0 … 1) of the way through it. */
  start(file: string, key: string, out: AudioNode, o: { rate?: number; at?: number; from?: number } = {}): AudioBufferSourceNode | null {
    const buf = this.ready(file), c = CLIPS[file]?.[key];
    if (!buf || !c) return null;
    const s = this.ctx.createBufferSource(), t = o.at ?? 0;
    s.buffer = buf;
    s.playbackRate.value = o.rate ?? 1;
    s.connect(out);
    if (c.loop) { s.loop = true; s.loopStart = c.at; s.loopEnd = c.at + c.secs; s.start(t, c.at + c.secs * (o.from ?? 0)); }
    else s.start(t, c.at, c.secs + 0.05);
    return s;
  }
}
