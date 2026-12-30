// The session itself: who's in it, where they said they are, and who's told of what. No sockets here (server.mjs has
// them), so it can be tested by itself. A player is anything with `send(data)` and `close(code, why)`.

/** how many can play at once */
export const MOST = 48;
/** what the game and the server both speak; a page with another one is told to reload */
export const VERSION = 1;
/** bytes in one player's state (src/playground/online/wire.ts writes and reads them; here only the place is looked at) */
export const STATE = 40;
/** what the server sends: a kind, how many, then for each who (1 byte) and their state */
export const SNAPSHOT = 2;
/** those nearer than this are told of at every turn, the rest once a second: m */
export const NEAR = 1500;
/** what else is passed on as it came, to those near: the first byte of it (the game says what's in it), and the most of it, bytes */
export const NEARBY = 3, NEARBY_MOST = 6000;
/** what the whole session has in common (the hour and weather, how often there's a drill): each kept, and told to whoever comes */
export const SHARED = ["sky", "every"];
/** turns a second */
export const TURNS = 15;

export class Session {
  /** @type {Map<number, any>} */
  players = new Map();
  turn = 0;
  /** what's in common, and since when (the server's clock) */
  world = {};

  get size() { return this.players.size; }

  /**
   * Lets somebody in: their number in the session, or why not. The same account from somewhere else takes over from itself.
   * @param {{ send(d: any): void, close(code: number, why: string): void }} line
   * @param {{ user: string, name: string, look?: string }} who
   */
  join(line, who) {
    for (const p of this.players.values()) if (p.user === who.user) { this.leave(p.id); p.line.close(4001, "elsewhere"); }
    if (this.players.size >= MOST) return null;
    let id = 1;
    while (this.players.has(id)) id++;
    const p = { id, line, user: who.user, name: who.name, look: typeof who.look === "string" ? who.look.slice(0, 1500) : "", ping: 0, state: null, x: 0, z: 0, fresh: false };
    line.send(JSON.stringify({ t: "welcome", id, at: Date.now(), world: this.world, most: MOST, players: [...this.players.values()].map(q => this.card(q)) }));
    this.players.set(id, p);
    this.tell({ t: "in", player: this.card(p) }, id);
    return p;
  }

  leave(id) {
    if (this.players.delete(id)) this.tell({ t: "out", id });
    // (the next to come begin afresh)
    if (!this.players.size) this.world = {};
  }

  card(p) { return { id: p.id, name: p.name, ping: p.ping, look: p.look }; }

  /** a player's place and pose: kept as it came, if it's one */
  moved(p, /** @type {Buffer} */ b) {
    if (b.length !== STATE) return false;
    const x = b.readFloatLE(4), y = b.readFloatLE(8), z = b.readFloatLE(12);
    // (the whole map's within 150 km of its middle)
    if (![x, y, z].every(v => Number.isFinite(v) && Math.abs(v) < 150000)) return false;
    p.state = b; p.x = x; p.z = z; p.fresh = true;
    return true;
  }

  /** something done that the others are to see as well (a rocket sent, a shot): passed on as it is, with who and when; `near`: only to those this near, m */
  did(p, what, near) {
    if (!what || typeof what !== "object" || JSON.stringify(what).length > 1200) return;
    const s = JSON.stringify({ t: "do", from: p.id, at: Date.now(), what }), far = Number(near) > 0 ? Number(near) ** 2 : Infinity;
    for (const q of this.players.values()) if (q !== p && (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < far) q.line.send(s);
  }

  /** something the whole session has in common, changed */
  set(p, key, value) {
    if (!SHARED.includes(key) || value === undefined || JSON.stringify(value).length > 300) return;
    this.world[key] = { value, at: Date.now() };
    this.tell({ t: "world", from: p.id, key, ...this.world[key] }, p.id);
  }

  /** what goes on round a player (traffic, people), for those near them */
  nearby(p, /** @type {Buffer} */ b) {
    if (b[0] !== NEARBY || b.length < 2 || b.length > NEARBY_MOST) return;
    const out = Buffer.allocUnsafe(b.length + 1);
    out[0] = NEARBY; out[1] = p.id; b.copy(out, 2, 1);
    for (const q of this.players.values()) if (q !== p && (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < NEAR * NEAR) q.line.send(out);
  }

  /** new clothes */
  dressed(p, look) {
    if (typeof look !== "string" || look.length > 1500) return;
    p.look = look;
    this.tell({ t: "look", id: p.id, look }, p.id);
  }

  tell(message, but = 0) {
    const s = JSON.stringify(message);
    for (const p of this.players.values()) if (p.id !== but) p.line.send(s);
  }

  /** One turn: everybody's told where those round them are. */
  step() {
    const second = this.turn++ % TURNS === 0, all = [...this.players.values()], far = NEAR * NEAR;
    for (const p of all) {
      const seen = all.filter(q => q !== p && q.state && (second || (q.fresh && (!p.state || (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < far))));
      if (!seen.length) continue;
      const out = Buffer.allocUnsafe(2 + seen.length * (1 + STATE));
      out[0] = SNAPSHOT; out[1] = seen.length;
      let at = 2;
      for (const q of seen) { out[at++] = q.id; q.state.copy(out, at); at += STATE; }
      p.line.send(out);
    }
    for (const p of all) p.fresh = false;
    if (this.turn % (TURNS * 2) === 0 && all.length) this.tell({ t: "pings", of: all.map(p => [p.id, p.ping]) });
  }
}
