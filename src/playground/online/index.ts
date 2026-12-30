import type { Input } from "../../engine/core/Input";
import type { Entry } from "../ui/menuModel";
import { Account, PASSWORD_LEAST, type Store } from "./account";
import { AccountForm, type Asked, type Field } from "./AccountForm";

/** What the menu's Online tab needs: its entries, and the form that opens over them. */
export interface Online { entries: readonly Entry[]; form: Pick<AccountForm, "el" | "open" | "update" | "close">; onChange: (f: () => void) => void }

const ALONE = "Only playing online needs an account. Playing alone never does.";
const email: Field = { id: "email", label: "Email", type: "email", fill: "email" };
const password = (label = "Password"): Field => ({ id: "password", label, type: "password", fill: "new-password", hint: `At least ${PASSWORD_LEAST} characters.` });
const username = (label = "Username"): Field => ({ id: "username", label, type: "text", fill: "off", hint: "3 to 16 small letters, no numbers or signs. Your four numbers are added for you, like ahmad#4478." });

/** The Online tab's entries: an account made or signed in to, or yours. */
export function onlineEntries(a: Account, ask: (f: Asked) => void): Entry[] {
  const out = () => a.signedIn, away = () => !a.signedIn;
  return [
    { id: "online.you", get title() { return a.name || "Your account"; }, about: "You're signed in. The online session isn't open yet: this is the account you'll join it with.", hidden: away },
    { id: "online.choose", title: "Choose a new password", about: "You came by the link for a forgotten password.", hidden: () => !a.choosing, act: () => ask({ title: "Choose a new password", fields: [password("New password")], go: "Save", run: v => a.newPassword(v.password!) }) },
    { id: "online.create", title: "Create account", about: `A username of your own, for playing online. ${ALONE}`, hidden: out, act: () => ask({ title: "Create your account", say: ALONE, fields: [username(), email, password()], go: "Create account", run: v => a.signUp(v.email!, v.password!, v.username!.trim()) }) },
    { id: "online.signin", title: "Sign in", about: "With your email, or your username and its four numbers.", hidden: out, act: () => ask({ title: "Sign in", fields: [
      { id: "who", label: "Email or username", type: "text", fill: "username", hint: "A username goes with its four numbers, like ahmad#4478." },
      { id: "password", label: "Password", type: "password", fill: "current-password" },
    ], go: "Sign in", run: v => a.signIn(v.who!, v.password!) }) },
    { id: "online.forgot", title: "Forgot password", about: "Sends a link to your email to choose a new one.", hidden: out, act: () => ask({ title: "Forgot your password?", say: "We'll send a link to your email to choose a new one.", fields: [email], go: "Send the link", run: v => a.forgot(v.email!) }) },
    { id: "online.rename", title: "Change username", about: "Once every 30 days. Your four numbers stay, unless somebody has them with that name.", hidden: away, act: () => ask({ title: "Change your username", say: "You can do this once every 30 days.", fields: [username("New username")], go: "Change it", run: v => a.rename(v.username!.trim()) }) },
    { id: "online.signout", title: "Sign out", about: "On this device only. You can still play alone.", hidden: away, act: () => { void a.signOut(); } },
  ];
}

/** The account for this visit. */
export function startOnline(input: Input, toast: (t: string) => void): Online {
  let store: Store | null = null;
  try { store = localStorage; } catch { /* (a browser that keeps nothing) */ }
  const a = new Account(store, location.origin + location.pathname), form = new AccountForm(input), hash = location.hash;
  // (what an email's link brought isn't left in the address bar)
  if (/access_token=|error_code=/.test(hash)) history.replaceState(null, "", location.pathname + location.search);
  void a.start(hash).then(t => { if (t) toast(t); });
  return { entries: onlineEntries(a, f => form.show(f)), form, onChange: f => a.onChange(f) };
}
