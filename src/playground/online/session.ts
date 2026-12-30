import { Track } from "./track";
import { NEARBY, readAbout, type About } from "./nearby";
import { snapshot, TURNS, VERSION, write, type Told } from "./wire";

export interface Mate { id: number; name: string; ping: number; look: string; track: Track }
export type Where = "joining" | "in" | "lost" | "over";
/** what's said when the session's over for good, by the server's reason */
const OVER: Record<number, string> = {
  4001: "You joined the session from somewhere else, so you've left it here", 4003: "The game has been updated: reload the page to play online", 4004: "Sign in again to play online", 4005: "The session is full (48 players). You're playing solo",
};
type Line = Pick<WebSocket, "send" | "close" | "readyState" | "bufferedAmount"> & { binaryType: string; onopen: (() => void) | null; onmessage: ((e: { data: unknown }) => void) | null; onclose: ((e: { code: number }) => void) | null; onerror: (() => void) | null };
export interface SessionOptions { address: string; pass: () => Promise<string | null>; look: () => string; say: (t: string) => void; line?: (address: string) => Line; now?: () => number }

/** Being in the one session there is: joined, told of the others, and joined again if the line drops. */
export class OnlineSession {
  readonly mates = new Map<number, Mate>();
  /** what the whole session has in common, each since when (the server's clock, ms) */
  readonly world: Record<string, { value: unknown; at: number } | undefined> = {};
  /** the server passes on what's done, too (an older one doesn't) */
  shares = false;
  /** told of what another's done, and of something in common changed */
  onDo: (what: Record<string, unknown>, at: number, from: Mate | null) => void = () => {}; onWorld: (key: string) => void = () => {}; onJoined: () => void = () => {};
  /** told of the traffic and the people round another player; and of anybody coming in */
  onAbout: (from: number, a: About) => void = () => {}; onMate: (m: Mate) => void = () => {};
  private readonly offs: { took: number; off: number }[] = []; private off = 0;
  where: Where = "joining"; most = 48; ping = 0; id = 0;
  private line: Line | null = null; private wait = 0; private tries = 0; private sent = -1e9; private pinged = -1e9; private n = 0; private readonly asked = new Map<number, number>(); private heard = 0; private worn = ""; private gone = false;
  private readonly now: () => number;
  constructor(private readonly o: SessionOptions) { this.now = o.now ?? (() => performance.now()); void this.join(); }

  private async join(): Promise<void> {
    this.where = this.tries ? "lost" : "joining"; this.wait = Infinity;
    const token = await this.o.pass().catch(() => null);
    if (this.gone) return;
    if (!token) { if (this.tries++ > 3) this.end(4004); else this.again(); return; }
    let line: Line;
    try { line = this.o.line?.(this.o.address) ?? new WebSocket(this.o.address) as unknown as Line; } catch { this.again(); return; }
    this.line = line; line.binaryType = "arraybuffer"; this.heard = this.now();
    line.onopen = () => { this.worn = this.o.look(); line.send(JSON.stringify({ t: "join", v: VERSION, token, look: this.worn })); };
    line.onmessage = e => { if (this.line === line) { this.heard = this.now(); if (typeof e.data === "string") this.told(e.data); else if (new Uint8Array(e.data as ArrayBuffer)[0] === NEARBY) { const n = readAbout(e.data as ArrayBuffer, this.clock); if (n && this.mates.has(n.from)) this.onAbout(n.from, n.about); } else snapshot(e.data as ArrayBuffer, (id, s) => this.mates.get(id)?.track.add(s, this.now())); } };
    line.onerror = () => {};
    line.onclose = e => { if (this.line !== line) return; this.line = null; this.mates.clear(); this.asked.clear(); if (this.gone) return; if (OVER[e.code]) this.end(e.code); else { if (this.where === "in") this.o.say("Lost the session: joining again"); this.tries++; this.again(); } };
  }
  private again(): void { this.where = "lost"; this.wait = this.now() + Math.min(30_000, 1500 * 2 ** Math.min(this.tries, 5)); }
  private end(code: number): void { this.where = "over"; this.wait = Infinity; this.o.say(OVER[code]!); }
  private mate(p: { id: number; name: string; ping?: number; look?: string }): void { this.mates.set(p.id, { id: p.id, name: String(p.name).slice(0, 24), ping: Number(p.ping) || 0, look: typeof p.look === "string" ? p.look : "", track: new Track() }); }
  private told(text: string): void {
    let m: { t?: string; at?: number; world?: Record<string, { value: unknown; at: number }>; from: number; what: Record<string, unknown>; key: string; value: unknown; id: number; most: number; players: Mate[]; player: Mate; look: string; of: [number, number][]; n: number };
    try { m = JSON.parse(text) as typeof m; } catch { return; }
    if (m.t === "welcome") { this.where = "in"; this.tries = 0; this.id = m.id; this.most = m.most; this.mates.clear(); m.players.forEach(p => this.mate(p)); this.pinged = -1e9; this.shares = !!m.world; for (const k of Object.keys(this.world)) delete this.world[k]; Object.assign(this.world, m.world); this.offs.length = 0; if (m.at) this.off = m.at - this.now(); this.onJoined(); this.o.say(m.players.length ? `You're online with ${m.players.length} other${m.players.length > 1 ? "s" : ""}` : "You're online. Nobody else is here yet"); }
    else if (m.t === "in") { this.mate(m.player); this.onMate(this.mates.get(m.player.id)!); this.o.say(`${this.mates.get(m.player.id)!.name} joined`); }
    else if (m.t === "out") { const p = this.mates.get(m.id); this.mates.delete(m.id); if (p) this.o.say(`${p.name} left`); }
    else if (m.t === "look") { const p = this.mates.get(m.id); if (p) p.look = String(m.look); }
    else if (m.t === "pings") for (const [id, ms] of m.of) { const p = this.mates.get(id); if (p) p.ping = ms; }
    else if (m.t === "do") { if (m.what && typeof m.what === "object") this.onDo(m.what, Number(m.at) || this.clock, this.mates.get(m.from) ?? null); }
    else if (m.t === "world") { this.world[m.key] = { value: m.value, at: Number(m.at) || this.clock }; this.onWorld(m.key); }
    else if (m.t === "pong") { const at = this.asked.get(m.n); this.asked.delete(m.n); if (at !== undefined) { const ms = this.now() - at; if (m.at) this.timed(ms, m.at - at - ms / 2); this.ping = this.ping ? this.ping + (ms - this.ping) * 0.4 : ms; } }
  }
  /** (the quickest answers say best what the server's clock is) */
  private timed(took: number, off: number): void { this.offs.push({ took, off }); if (this.offs.length > 12) this.offs.shift(); this.off = this.offs.reduce((a, b) => (b.took < a.took ? b : a)).off; }
  /** the server's clock, ms: the same for everybody */
  get clock(): number { return this.now() + this.off; }
  /** in the session, with a server that passes on what's done */
  get together(): boolean { return this.where === "in" && this.shares; }
  /** Tell the others of something done here (`near`: only those this near, m). */
  do(what: Record<string, unknown>, near?: number): void { if (this.together) this.line?.send(JSON.stringify({ t: "do", what, near })); }
  /** What goes on round here, for those near (nearby.ts); not to a line that's behind already. */
  about(b: ArrayBuffer): void { if (this.together && this.line && this.line.readyState === 1 && this.line.bufferedAmount < 8192) this.line.send(b); }
  /** Something in common, changed here. */
  set(key: string, value: unknown): void { if (!this.together) return; this.world[key] = { value, at: this.clock }; this.line?.send(JSON.stringify({ t: "set", key, value })); }
  /** Once a frame, paused or not: `me`, asked when it's time to tell the others again. */
  update(me: () => Told): void {
    const now = this.now(), line = this.line;
    if (now > this.wait) { void this.join(); return; }
    if (!line || this.where !== "in" || line.readyState !== 1) { if (line && now - this.heard > 20_000) line.close(); return; }
    // (nothing at all for this long: the line's dead, whatever it says)
    if (now - this.heard > 12_000) { line.close(); return; }
    if (now - this.pinged > 2000) { this.pinged = now; this.asked.set(++this.n, now); this.asked.delete(this.n - 8); line.send(JSON.stringify({ t: "ping", n: this.n, last: Math.round(this.ping) })); const look = this.o.look(); if (look !== this.worn) { this.worn = look; line.send(JSON.stringify({ t: "look", look })); } }
    if (now - this.sent > 1000 / TURNS - 3 && line.bufferedAmount < 4096) { this.sent = now; line.send(write({ ...me(), clock: now })); }
  }
  leave(): void { this.gone = true; this.wait = Infinity; this.line?.close(); this.mates.clear(); }
}
