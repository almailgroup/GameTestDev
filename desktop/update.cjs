// The game kept up to date by itself: the website says what files it's made of (`files.json`, written as it's built by
// tools/files-list.mjs), those that aren't here yet are fetched while you play, and the next start has them.
// Only the game's files: the program round it is as it was downloaded.
const { createHash } = require("node:crypto");
const { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");

const read = at => { try { const l = JSON.parse(readFileSync(at, "utf8")); return sane(l) ? l : null; } catch { return null; } };
/** `{ at: when it was built, files: { path: [hash, bytes] } }`, and nothing odd in it */
function sane(l) {
  return !!l && Number.isFinite(l.at) && !!l.files && !!l.files["index.html"] && Object.entries(l.files).every(([p, f]) =>
    !/^[/\\]|\\|:|(^|\/)\.\.?(\/|$)/.test(p) && Array.isArray(f) && /^[0-9a-f]{20}$/.test(f[0]) && Number.isFinite(f[1]));
}
const hash = b => createHash("sha256").update(b).digest("hex").slice(0, 20);

class Files {
  /** `own`: the game as it came with the program; `kept`: a folder for what's fetched; `get(path)`: a file of the website's */
  constructor(own, kept, get) {
    this.own = own; this.kept = kept; this.get = get; this.state = { doing: "none", done: 0 };
    this.first = read(join(own, "files.json"));
    const now = read(join(kept, "now.json"));
    // (a newer program downloaded by hand has the newer game)
    this.now = this.first && now && now.at > this.first.at && Object.values(now.files).length && this.whole(now) ? now : this.first;
    this.tidy();
  }
  has(h) { return existsSync(join(this.kept, h)); }
  ours(p, h) { return this.first?.files[p]?.[0] === h; }
  whole(l) { return Object.entries(l.files).every(([p, [h]]) => this.ours(p, h) || this.has(h)); }
  /** where a file of the game's is on this computer; null: it has none by that name */
  find(p) {
    if (!this.now) { const at = join(this.own, p); return existsSync(at) ? at : null; }
    const f = this.now.files[p]; if (!f) return null;
    return this.ours(p, f[0]) ? join(this.own, p) : join(this.kept, f[0]);
  }
  /** what's kept and used no more */
  tidy() {
    if (!existsSync(this.kept)) return;
    const used = new Set(Object.values(this.now?.files ?? {}).map(f => f[0]));
    for (const n of readdirSync(this.kept)) if ((/^[0-9a-f]{20}$/.test(n) && !used.has(n)) || n.endsWith(".part")) try { unlinkSync(join(this.kept, n)); } catch { /* another time */ }
  }
  say(doing, done = 0) { this.state = { doing, done }; this.onChange?.(this.state); return doing; }
  /** Fetch what's new. It's there from the next start on; anything wrong with it, and nothing changes. */
  async update() {
    if (!this.first) return this.say("none");
    try {
      const l = JSON.parse((await this.get("files.json")).toString("utf8"));
      if (!sane(l)) return this.say("failed");
      if (l.at <= this.now.at) return this.say("latest");
      mkdirSync(this.kept, { recursive: true });
      const want = new Map(); for (const [p, [h, n]] of Object.entries(l.files)) if (!this.ours(p, h) && !this.has(h)) want.set(h, [p, n]);
      const jobs = [...want], all = jobs.reduce((s, [, [, n]]) => s + n, 0) || 1; let got = 0; this.say("fetching", 0);
      const work = async () => { for (let j; (j = jobs.pop());) {
        const [h, [p]] = j, b = await this.get(p); if (hash(b) !== h) throw new Error(`${p} isn't what it should be`);
        const at = join(this.kept, h); writeFileSync(`${at}.part`, b); renameSync(`${at}.part`, at); got += b.length; this.say("fetching", Math.min(1, got / all));
      } };
      await Promise.all(Array.from({ length: 5 }, work));
      const at = join(this.kept, "now.json"); writeFileSync(`${at}.part`, JSON.stringify(l)); renameSync(`${at}.part`, at);
      return this.say("ready", 1);
    } catch (e) { this.why = String(e); return this.say("failed"); }
  }
}
module.exports = { Files, hash };
