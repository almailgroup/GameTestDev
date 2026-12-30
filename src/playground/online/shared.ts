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
