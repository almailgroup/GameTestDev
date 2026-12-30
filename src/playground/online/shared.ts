import { Account, type Store } from "./account";

/** what an email's link brought: what there is to say of it, and whether that's been said */
export interface Begun { say: string | null; said: boolean }
let one: { account: Account; begun: Promise<Begun> } | null = null;

/** The page's one account: begun by whichever asks first, the pop-up over the Earth or the game's menu. */
export function theAccount(): { account: Account; begun: Promise<Begun> } {
  if (one) return one;
  let store: Store | null = null;
  try { store = localStorage; } catch { /* (a browser that keeps nothing) */ }
  const account = new Account(store, location.origin + location.pathname), hash = location.hash;
  // (what an email's link brought isn't left in the address bar)
  if (/access_token=|error_code=/.test(hash)) history.replaceState(null, "", location.pathname + location.search);
  return (one = { account, begun: account.start(hash).then(say => ({ say, said: false })) });
}

/** Where the session server is (server/deploy; "": not open, and the main menu says so). */
const ADDRESS: string = "wss://srv477337.hstgr.cloud/play";
/** The server to join, and whether that was chosen. A server on this computer may be named in the address bar (`?server=ws://127.0.0.1:7100/play&pass=…`), to try it; nobody else's: it'd be given your pass. */
export const play = { online: false, address: ADDRESS, pass: null as string | null };
{
  const q = typeof location === "undefined" ? null : new URLSearchParams(location.search), own = q?.get("server");
  if (own && /^ws:\/\/(127\.0\.0\.1|localhost):\d+\/play$/.test(own) && /^(127\.0\.0\.1|localhost)$/.test(location.hostname)) { play.address = own; play.pass = q!.get("pass"); play.online = !!play.pass; }
}
/** how many are in the session now (null: it can't be reached) */
export async function sessionNow(): Promise<{ players: number; most: number } | null> {
  try { const r = await fetch(play.address.replace(/^ws/, "http").replace(/\/play$/, "/status"), { signal: AbortSignal.timeout(9000) }); return r.ok ? await r.json() as { players: number; most: number } : null; } catch { return null; }
}
