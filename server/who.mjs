// Who's at the other end: the pass Supabase gave them when they signed in, checked with Supabase's public keys, and
// their username asked for with that same pass. There's no secret here to be kept or lost.
import { createPublicKey, verify } from "node:crypto";

const part = s => JSON.parse(Buffer.from(s, "base64url").toString("utf8"));

export class Who {
  keys = new Map();
  asked = 0;

  /** @param {{ url: string, key: string, fetch?: typeof fetch, now?: () => number }} o */
  constructor(o) { this.url = o.url; this.key = o.key; this.fetch = o.fetch ?? fetch; this.now = o.now ?? Date.now; }

  async keyOf(kid) {
    // (keys can be changed: an unknown one's looked up again, though not more than once every 30 s)
    if (!this.keys.has(kid) && this.now() - this.asked > 30_000) {
      const r = await this.fetch(`${this.url}/auth/v1/.well-known/jwks.json`, { signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error("keys");
      this.keys = new Map((await r.json()).keys.filter(k => k.kty === "EC" && k.alg === "ES256").map(k => [k.kid, createPublicKey({ key: k, format: "jwk" })]));
      this.asked = this.now();
    }
    return this.keys.get(kid);
  }

  /** the account's id, if the pass is a good one */
  async pass(token) {
    const p = typeof token === "string" && token.length < 4000 ? token.split(".") : [];
    if (p.length !== 3) return null;
    try {
      const head = part(p[0]), says = part(p[1]);
      if (head.alg !== "ES256") return null;
      const key = await this.keyOf(head.kid);
      if (!key || !verify("sha256", Buffer.from(`${p[0]}.${p[1]}`), { key, dsaEncoding: "ieee-p1363" }, Buffer.from(p[2], "base64url"))) return null;
      if (says.iss !== `${this.url}/auth/v1` || says.role !== "authenticated" || !says.sub || !(says.exp * 1000 > this.now())) return null;
      return says.sub;
    } catch (e) { if (e instanceof Error && e.message === "keys") throw e; return null; }
  }

  /** { user, name } of a pass, or null */
  async of(token) {
    const user = await this.pass(token);
    if (!user) return null;
    const r = await this.fetch(`${this.url}/rest/v1/profiles?select=username,tag&id=eq.${encodeURIComponent(user)}`, { headers: { apikey: this.key, Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) });
    const row = r.ok ? (await r.json())[0] : null;
    return row && /^[a-z]{3,16}$/.test(row.username) && /^\d{4}$/.test(row.tag) ? { user, name: `${row.username}#${row.tag}` } : null;
  }
}
