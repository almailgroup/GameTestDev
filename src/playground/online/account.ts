/**
 * A player's nation965 account (Supabase): making one, signing in with the email or the full
 * username (ahmad#4478), a new name once every 30 days, a forgotten password. Playing alone needs
 * none of it: nothing here goes over the network until somebody signs in, or has before.
 */

/** where the accounts are, and the key every visitor's page may hold (the database's own rules guard what it opens) */
const HOME = "https://iisnswubgndzlhuxvdpo.supabase.co";
const KEY = "sb_publishable_-I-OT0nZRFtGTJNFiHWhnQ_LzhgxkU4";
const KEPT = "nation965.account.v1";
export const PASSWORD_LEAST = 8;

export interface Player { username: string; tag: string; /** when the account was made, and the name last changed */ created_at?: string; username_changed_at?: string | null }
/** days between one new username and the next (the database's own rule) */
const NAME_DAYS = 30;
interface Session { access: string; refresh: string; /** ms */ until: number }
export type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
/** done, done but there's something to be told, or what went wrong */
export type Outcome = { ok: true; tell?: string } | { ok: false; why: string };

const WHY: Record<string, string> = {
  username_letters: "A username is small letters only (a to z): no capitals, numbers, spaces or signs.",
  username_length: "A username has 3 to 16 letters.",
  username_blocked: "That username isn't allowed. Try another.",
  username_full: "Every number for that username is taken. Try another.",
  username_same: "That's your username already.",
  username_too_soon: "You can change your username once every 30 days.",
  not_signed_in: "Sign in first.",
  user_already_exists: "There's an account with that email already. Sign in instead.",
  email_exists: "There's an account with that email already. Sign in instead.",
  email_address_invalid: "That email address doesn't look right.",
  validation_failed: "That email address doesn't look right.",
  email_address_not_authorized: "Emails can't be sent to that address yet. Sign-up for everyone opens soon.",
  over_email_send_rate_limit: "Too many emails went out just now. Try again in an hour.",
  over_request_rate_limit: "Too many tries. Wait a few minutes.",
  too_many_tries: "Too many tries. Wait 15 minutes.",
  weak_password: "That password is too easy to guess. Make it longer.",
  same_password: "That's your password already. Choose a new one.",
  invalid_credentials: "The name or the password isn't right.",
  wrong_login: "The name or the password isn't right.",
  email_not_confirmed: "Confirm your email first: open the link we sent you.",
  signup_disabled: "New accounts are closed for now.",
  offline: "The account service can't be reached. Check your connection.",
};
const no = (code: string): Outcome => ({ ok: false, why: WHY[code] ?? "Something went wrong. Try again." });

/** What's wrong with a username before anybody's asked, or null. */
export const nameProblem = (n: string): string | null => (!/^[a-z]+$/.test(n) ? WHY.username_letters! : n.length < 3 || n.length > 16 ? WHY.username_length! : null);

export class Account {
  player: Player | null = null;
  /** a "forgot password" link brought you here: a new one is waiting to be chosen */
  choosing = false;
  private session: Session | null = null;
  private fresh: Promise<boolean> | null = null;
  private readonly told: (() => void)[] = [];

  /** `page`: the address the emails' links come back to */
  constructor(private readonly store: Store | null, private readonly page: string, private readonly ask: typeof fetch = (...a) => fetch(...a)) {
    try {
      const k = JSON.parse(store?.getItem(KEPT) ?? "null") as { session?: Session; player?: Player } | null;
      if (k?.session?.refresh) { this.session = k.session; this.player = k.player ?? null; }
    } catch { /* (nothing kept that can be read) */ }
  }

  get signedIn(): boolean { return !!this.session; }
  /** ahmad#4478 */
  get name(): string { return this.player ? `${this.player.username}#${this.player.tag}` : ""; }
  onChange(f: () => void): void { this.told.push(f); }
  /** as the pass itself says; "" when it doesn't */
  get email(): string {
    try { return (JSON.parse(atob(this.session!.access.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/"))) as { email?: string }).email ?? ""; } catch { return ""; }
  }
  /** when the account was made */
  get since(): Date | null { return this.player?.created_at ? new Date(this.player.created_at) : null; }
  /** when the username may be changed again; null: now */
  get nameWaits(): Date | null {
    const at = this.player?.username_changed_at;
    if (!at) return null;
    const next = new Date(new Date(at).getTime() + NAME_DAYS * 86_400_000);
    return next.getTime() > Date.now() ? next : null;
  }

  /** At the start of a visit: `hash`, what an email's link left in the address. What there is to say of it, or null. */
  async start(hash = ""): Promise<string | null> {
    const h = new URLSearchParams(hash.replace(/^#/, ""));
    if (h.get("access_token") && h.get("refresh_token")) {
      this.keep({ access: h.get("access_token")!, refresh: h.get("refresh_token")!, until: Date.now() + Number(h.get("expires_in") ?? 3600) * 1000 });
      this.choosing = h.get("type") === "recovery";
      await this.who();
      if (!this.signedIn) return "That link didn't work. Ask for a new one.";
      return this.choosing ? "Open the menu, then Profile, to choose your new password" : `You're signed in as ${this.name}`;
    }
    if (h.get("error_code")) return "That link has run out. Ask for a new one.";
    if (this.session) await this.who();
    return null;
  }

  async signUp(email: string, password: string, username: string): Promise<Outcome> {
    const wrong = nameProblem(username) ?? (password.length < PASSWORD_LEAST ? `A password has at least ${PASSWORD_LEAST} characters.` : null);
    if (wrong) return { ok: false, why: wrong };
    const may = await this.call("/rest/v1/rpc/check_username", { name: username });
    if (!may.ok) return no(may.code);
    if (may.body !== "ok") return no(`username_${String(may.body)}`);
    const r = await this.call(`/auth/v1/signup?redirect_to=${encodeURIComponent(this.page)}`, { email: email.trim(), password, data: { username } });
    if (!r.ok) return no(r.code);
    if (!this.take(r.body)) return { ok: true, tell: "Nearly there: open the link we sent to your email, then sign in." };
    await this.who();
    return { ok: true, tell: `Signed in as ${this.name}. Those four numbers are yours: you need them to sign in with your username.` };
  }

  /** With an email, or a full username. */
  async signIn(who: string, password: string): Promise<Outcome> {
    const w = who.trim();
    let r: Reply;
    if (w.includes("@")) r = await this.call("/auth/v1/token?grant_type=password", { email: w, password });
    else {
      if (!/^[a-z]+#\d{4}$/i.test(w)) return { ok: false, why: "Write your email, or your username with its four numbers, like ahmad#4478." };
      r = await this.call("/functions/v1/login", { username: w.toLowerCase(), password });
    }
    if (!r.ok) return no(r.code);
    if (!this.take(r.body)) return no("");
    await this.who();
    return { ok: true, tell: `Signed in as ${this.name}.` };
  }

  async rename(username: string): Promise<Outcome> {
    const wrong = nameProblem(username);
    if (wrong) return { ok: false, why: wrong };
    const r = await this.mine("/rest/v1/rpc/change_username", { name: username });
    if (!r.ok) return no(r.code);
    const p = r.body as Player;
    this.player = { ...this.player, username: p.username, tag: p.tag, username_changed_at: new Date().toISOString() };
    this.keep(this.session);
    return { ok: true, tell: `You're ${this.name} now.` };
  }

  async forgot(email: string): Promise<Outcome> {
    const r = await this.call(`/auth/v1/recover?redirect_to=${encodeURIComponent(this.page)}`, { email: email.trim() });
    return r.ok ? { ok: true, tell: "If there's an account with that email, a link is on its way to it." } : no(r.code);
  }

  async newPassword(password: string): Promise<Outcome> {
    if (password.length < PASSWORD_LEAST) return { ok: false, why: `A password has at least ${PASSWORD_LEAST} characters.` };
    const r = await this.mine("/auth/v1/user", { password }, "PUT");
    if (!r.ok) return no(r.code);
    this.choosing = false;
    this.changed();
    return { ok: true, tell: "Your password is changed." };
  }

  async signOut(): Promise<void> {
    const access = this.session?.access;
    this.player = null; this.choosing = false;
    this.keep(null);
    if (access) await this.call("/auth/v1/logout?scope=local", {}, "POST", access);
  }

  // ---- underneath ------------------------------------------------------------------------------------

  /** whose account this is */
  private async who(): Promise<void> {
    const r = await this.mine("/rest/v1/profiles?select=username,tag,created_at,username_changed_at", undefined, "GET");
    const p = r.ok ? (r.body as Player[])[0] : undefined;
    if (p) { this.player = p; this.keep(this.session); }
    // (the account itself is gone. Not reached is another matter: you stay signed in)
    else if (r.ok || r.status === 401) { this.player = null; this.keep(null); }
  }

  private take(body: unknown): boolean {
    const b = body as { access_token?: string; refresh_token?: string; expires_in?: number } | null;
    if (!b?.access_token || !b.refresh_token) return false;
    this.keep({ access: b.access_token, refresh: b.refresh_token, until: Date.now() + (b.expires_in ?? 3600) * 1000 });
    return true;
  }

  private keep(s: Session | null): void {
    this.session = s;
    try { if (s) this.store?.setItem(KEPT, JSON.stringify({ session: s, player: this.player })); else this.store?.removeItem(KEPT); } catch { /* (a browser that keeps nothing: signed in for this visit) */ }
    this.changed();
  }
  private changed(): void { for (const f of this.told) f(); }

  /** a call as the player signed in, their pass renewed first when it's running out */
  private async mine(path: string, body?: unknown, method = "POST"): Promise<Reply> {
    if (!this.session) return { ok: false, status: 401, code: "not_signed_in", body: null };
    if (this.session.until - Date.now() < 60_000) {
      this.fresh ??= this.renew().finally(() => { this.fresh = null; });
      if (!(await this.fresh)) return this.session ? { ok: false, status: 0, code: "offline", body: null } : { ok: false, status: 401, code: "not_signed_in", body: null };
    }
    return this.call(path, body, method, this.session!.access);
  }
  /** The pass to join the session with, good for a minute at least (null: signed out, or out of reach). */
  async pass(): Promise<string | null> {
    if (!this.session) return null;
    if (this.session.until - Date.now() < 60_000) { this.fresh ??= this.renew().finally(() => { this.fresh = null; }); if (!(await this.fresh)) return null; }
    return this.session?.access ?? null;
  }
  private async renew(): Promise<boolean> {
    const r = await this.call("/auth/v1/token?grant_type=refresh_token", { refresh_token: this.session!.refresh });
    if (r.ok && this.take(r.body)) return true;
    if (r.status >= 400 && r.status < 429) { this.player = null; this.keep(null); }
    return false;
  }

  private async call(path: string, body?: unknown, method = "POST", access?: string): Promise<Reply> {
    try {
      const r = await this.ask(HOME + path, { method, headers: { apikey: KEY, "content-type": "application/json", ...(access ? { authorization: `Bearer ${access}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      const b = (await r.json().catch(() => null)) as { error_code?: string; error?: string; message?: string; code?: unknown } | null;
      return r.ok ? { ok: true, status: r.status, code: "", body: b } : { ok: false, status: r.status, body: b, code: b?.error_code ?? b?.error ?? (b && WHY[b.message ?? ""] ? b.message! : String(b?.code ?? "")) };
    } catch { return { ok: false, status: 0, code: "offline", body: null }; }
  }
}
interface Reply { ok: boolean; status: number; code: string; body: unknown }
