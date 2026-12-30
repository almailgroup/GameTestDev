import { describe, expect, it, vi } from "vitest";
import { Account, nameProblem, type Store } from "../src/playground/online/account";
import { LETTERS, stepKey } from "../src/playground/online/AccountForm";
import { onlineEntries } from "../src/playground/online";

/** The account's side of the talk with its server (a made-up one). */
const memory = (): Store & { all: Map<string, string> } => { const all = new Map<string, string>(); return { all, getItem: k => all.get(k) ?? null, setItem: (k, v) => { all.set(k, v); }, removeItem: k => { all.delete(k); } }; };
type Call = { path: string; method: string; body: Record<string, unknown> | null; auth: string | null };
function setup(answers: Record<string, [number, unknown] | (() => [number, unknown])>, store = memory()) {
  const calls: Call[] = [];
  const ask = vi.fn(async (url: string, o: RequestInit) => {
    const u = new URL(url), h = o.headers as Record<string, string>, path = u.pathname + (u.searchParams.get("grant_type") ? `:${u.searchParams.get("grant_type")}` : "");
    calls.push({ path, method: o.method!, body: o.body ? JSON.parse(o.body as string) : null, auth: h.authorization ?? null });
    const a = answers[path];
    if (!a) throw new TypeError("no network");
    const [status, body] = typeof a === "function" ? a() : a;
    return new Response(JSON.stringify(body), { status });
  });
  return { calls, store, account: new Account(store, "https://game.test/", ask as unknown as typeof fetch) };
}
const pass = { access_token: "A", refresh_token: "R", expires_in: 3600 };
const PROFILE = "/rest/v1/profiles", CHECK = "/rest/v1/rpc/check_username";
const ahmad: [number, unknown] = [200, [{ username: "ahmad", tag: "4478" }]];

describe("an account", () => {
  it("asks nothing of the network for somebody playing alone", async () => {
    const { account, calls } = setup({});
    expect(await account.start("")).toBeNull();
    expect([account.signedIn, account.name, calls.length]).toEqual([false, "", 0]);
  });

  it("a username is 3 to 16 small letters", () => {
    for (const n of ["ahmad", "abc", "a".repeat(16)]) expect(nameProblem(n), n).toBeNull();
    for (const n of ["", "ab", "a".repeat(17), "Ahmad", "ahmad1", "ah_mad", "ah-mad", "ah mad", "أحمد"]) expect(nameProblem(n), n).toBeTruthy();
  });

  it("made, with a link to open first; or signed in at once where none is asked for", async () => {
    const waits = setup({ [CHECK]: [200, "ok"], "/auth/v1/signup": [200, { id: "x" }] }), r = await waits.account.signUp("a@b.co", "long enough", "ahmad");
    expect(r.ok && r.tell).toMatch(/email/);
    expect([waits.account.signedIn, waits.calls[1]!.body]).toEqual([false, { email: "a@b.co", password: "long enough", data: { username: "ahmad" } }]);
    const once = setup({ [CHECK]: [200, "ok"], "/auth/v1/signup": [200, pass], [PROFILE]: ahmad }), s = await once.account.signUp("a@b.co", "long enough", "ahmad");
    expect(s.ok && s.tell).toContain("ahmad#4478");
    expect(once.account.signedIn).toBe(true);
  });

  it("isn't made with a name that's refused, or a short password", async () => {
    const { account, calls } = setup({ [CHECK]: [200, "blocked"] });
    expect((await account.signUp("a@b.co", "short", "ahmad")).ok).toBe(false);
    expect((await account.signUp("a@b.co", "long enough", "Ahmad")).ok).toBe(false);
    expect(calls.length).toBe(0);
    expect(await account.signUp("a@b.co", "long enough", "admin")).toEqual({ ok: false, why: "That username isn't allowed. Try another." });
  });

  it("signed in to with the email, or the full username, and still so on the next visit", async () => {
    const byName = setup({ "/functions/v1/login": [200, pass], [PROFILE]: ahmad });
    expect((await byName.account.signIn(" Ahmad#4478 ", "pw")).ok).toBe(true);
    expect(byName.calls.map(c => [c.path, c.auth])).toEqual([["/functions/v1/login", null], [PROFILE, "Bearer A"]]);
    expect(byName.calls[0]!.body).toEqual({ username: "ahmad#4478", password: "pw" });
    const again = new Account(byName.store, "", (() => Promise.reject(new Error())) as unknown as typeof fetch);
    await again.start();
    expect([again.signedIn, again.name]).toEqual([true, "ahmad#4478"]);
    const byMail = setup({ "/auth/v1/token:password": [200, pass], [PROFILE]: ahmad });
    expect((await byMail.account.signIn("a@b.co", "pw")).ok).toBe(true);
    expect([...byMail.store.all.values()].join()).not.toContain("pw\"");
  });

  it("says why not", async () => {
    expect(await setup({}).account.signIn("ahmad", "pw")).toMatchObject({ ok: false, why: expect.stringContaining("four numbers") });
    expect(await setup({}).account.signIn("a@b.co", "pw")).toMatchObject({ ok: false, why: expect.stringContaining("connection") });
    expect(await setup({ "/functions/v1/login": [400, { error: "wrong_login" }] }).account.signIn("ahmad#4478", "pw")).toMatchObject({ why: "The name or the password isn't right." });
    expect(await setup({ "/auth/v1/token:password": [400, { code: 400, error_code: "email_not_confirmed", msg: "" }] }).account.signIn("a@b.co", "pw")).toMatchObject({ why: expect.stringContaining("Confirm") });
  });

  const kept = (until: number) => { const s = memory(); s.setItem("nation965.account.v1", JSON.stringify({ session: { access: "old", refresh: "R", until }, player: { username: "ahmad", tag: "4478" } })); return s; };
  it("renews its pass when it's run out; signed out if that's refused, not if nobody answers", async () => {
    const good = setup({ "/auth/v1/token:refresh_token": [200, pass], [PROFILE]: ahmad }, kept(0));
    await good.account.start();
    expect(good.calls.map(c => c.auth)).toEqual([null, "Bearer A"]);
    const bad = setup({ "/auth/v1/token:refresh_token": [400, { error_code: "refresh_token_not_found" }] }, kept(0));
    await bad.account.start();
    expect([bad.account.signedIn, bad.store.all.size]).toEqual([false, 0]);
    const nobody = setup({}, kept(0));
    await nobody.account.start();
    expect([nobody.account.signedIn, nobody.account.name]).toEqual([true, "ahmad#4478"]);
  });

  it("a new name once every 30 days", async () => {
    let n = 0;
    const s = setup({ "/rest/v1/rpc/change_username": () => (n++ ? [400, { code: "P0001", message: "username_too_soon" }] : [200, { id: "x", username: "yousef", tag: "4478" }]) }, kept(Date.now() + 1e7));
    expect((await s.account.rename("yousef")).ok).toBe(true);
    expect(s.account.name).toBe("yousef#4478");
    expect(await s.account.rename("fahad")).toMatchObject({ ok: false, why: expect.stringContaining("30 days") });
  });

  it("the link for a forgotten password lets a new one be chosen", async () => {
    const s = setup({ [PROFILE]: ahmad, "/auth/v1/user": [200, {}] });
    expect(await s.account.start("#access_token=A&refresh_token=R&expires_in=3600&type=recovery")).toMatch(/new password/);
    expect(s.account.choosing).toBe(true);
    expect((await s.account.newPassword("another one")).ok).toBe(true);
    expect([s.account.choosing, s.calls.at(-1)!.method]).toEqual([false, "PUT"]);
    expect(await setup({}).account.start("#error=access_denied&error_code=otp_expired")).toMatch(/run out/);
  });

  it("signing out forgets it here even when nobody answers", async () => {
    const s = setup({}, kept(Date.now() + 1e7));
    await s.account.signOut();
    expect([s.account.signedIn, s.account.name, s.store.all.size]).toEqual([false, "", 0]);
  });
});

describe("the Profile tab", () => {
  it("has what goes with being signed out, or in", async () => {
    const s = setup({ "/functions/v1/login": [200, pass], [PROFILE]: ahmad }), e = onlineEntries(s.account, () => {}), seen = () => e.filter(x => !x.hidden?.()).map(x => x.id);
    expect(seen()).toEqual(["online.create", "online.signin", "online.forgot"]);
    await s.account.signIn("ahmad#4478", "pw");
    expect(seen()).toEqual(["online.you", "online.rename", "online.password", "online.signout"]);
    expect(e[0]!.title).toBe("Your profile");
  });
});

describe("the controller's letters", () => {
  it("can write a full username, an email and a password; every key is reached and left again", () => {
    const has = new Set(LETTERS.flat());
    for (const c of "abcdefghijklmnopqrstuvwxyz0123456789#@.-_+!?") expect(has.has(c), c).toBe(true);
    for (const r of LETTERS) expect(r.length).toBe(10);
    const seen = new Set<string>(), go = (r: number, c: number) => { const k = `${r},${c}`; if (seen.has(k)) return; seen.add(k); for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) go(...stepKey(r, c, x, y)); };
    go(1, 0);
    expect(seen.size).toBe(LETTERS.length * 10 + 4);
  });
});

describe("opening the page", () => {
  it("the main menu's asked for as the page opens, and the way down waits for it", async () => {
    const { readFileSync } = await import("node:fs");
    const boot = readFileSync("src/boot.ts", "utf8"), arrival = readFileSync("src/intro/arrival.ts", "utf8");
    expect(boot).toContain("opening.gate = import(\"./playground/online/welcome\")");
    // (it can't keep anybody out: failing to load, it lets the game begin)
    expect(boot).toMatch(/welcome\(earth\)\)\.catch/);
    expect(arrival.match(/await this\.chosen\(\)/g)?.length).toBe(2);
  });
  it("says whose account it is once signed in", async () => {
    const { signedCard, signInForm } = await import("../src/playground/online/forms");
    const s = setup({ "/functions/v1/login": [200, pass], [PROFILE]: ahmad }), then = vi.fn(), f = signInForm(s.account, then);
    expect((await f.run({ who: "ahmad#4478", password: "pw" })).ok).toBe(true);
    expect(then).toHaveBeenCalledOnce();
    expect(signedCard(s.account, () => {})).toMatchObject({ title: "Signed in", big: "ahmad#4478" });
  });
});

describe("the profile", () => {
  const kept = (player: object, claims: object) => { const s = memory(); s.setItem("nation965.account.v1", JSON.stringify({ session: { access: `h.${btoa(JSON.stringify(claims))}.s`, refresh: "R", until: Date.now() + 1e7 }, player })); return setup({}, s).account; };
  it("says who you are, since when, and when the name may change again", async () => {
    const { facts } = await import("../src/playground/online/profile");
    const a = kept({ username: "ahmad", tag: "4478", created_at: "2026-12-30T10:00:00Z", username_changed_at: null }, { email: "a@b.co" });
    expect(facts(a)).toEqual([["Email", "a@b.co"], ["Playing since", "30 December 2026"], ["Username change", "Available now"]]);
    expect(a.nameWaits).toBeNull();
    const b = kept({ username: "ahmad", tag: "4478", username_changed_at: new Date(Date.now() - 86_400_000).toISOString() }, {});
    expect(b.nameWaits!.getTime() - Date.now()).toBeGreaterThan(28 * 86_400_000);
    expect([b.email, b.since]).toEqual(["", null]);
  });
});

describe("the main menu and the game behind it", () => {
  it("doesn't build the game until how to play is chosen, so a controller's never missed", async () => {
    const { readFileSync } = await import("node:fs"), main = readFileSync("src/main.ts", "utf8"), boot = readFileSync("src/boot.ts", "utf8");
    const begin = main.slice(main.indexOf("async function start()"));
    expect(begin.indexOf("await opening.chosen")).toBeGreaterThan(0);
    expect(begin.indexOf("await opening.chosen")).toBeLessThan(begin.indexOf("startReal("));
    // (chosen, or the menu couldn't be loaded: either way it goes on)
    expect(boot).toMatch(/const earth = \(\) => \{[^}]*go\(\);/);
  });
  it("doesn't count a page left from the menu as a start that failed", async () => {
    const { Options } = await import("../src/engine/core/options"), s = memory();
    for (let i = 0; i < 6; i++) { const o = new Options(s); o.set("graphics.shadows", "high"); o.starting(); expect(o.safe).toBeFalsy(); o.left(); }
  });
});
