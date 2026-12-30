import type { Input } from "../../engine/core/Input";
import type { Entry } from "../ui/menuModel";
import type { Account } from "./account";
import { AccountForm, type Asked } from "./AccountForm";
import { ALONE, createForm, forgotForm, passwordForm, renameForm, signedCard, signInForm } from "./forms";
import { theAccount } from "./shared";

/** What the menu's Online tab needs: its entries, and the form that opens over them. */
export interface Online { entries: readonly Entry[]; form: Pick<AccountForm, "el" | "open" | "update" | "close">; onChange: (f: () => void) => void }

/** The Online tab's entries: an account made or signed in to, or yours. */
export function onlineEntries(a: Account, ask: (f: Asked) => void, shut: () => void = () => {}): Entry[] {
  const out = () => a.signedIn, away = () => !a.signedIn;
  const card = () => ask({ ...signedCard(a, "OK", shut), others: undefined });
  return [
    { id: "online.you", get title() { return a.name || "Your account"; }, about: "You're signed in. The online session isn't open yet: this is the account you'll join it with.", hidden: away },
    { id: "online.choose", title: "Choose a new password", about: "You came by the link for a forgotten password.", hidden: () => !a.choosing, act: () => ask(passwordForm(a)) },
    { id: "online.create", title: "Create account", about: `A username of your own, for playing online. ${ALONE}`, hidden: out, act: () => ask(createForm(a)) },
    { id: "online.signin", title: "Sign in", about: "With your email, or your username and its four numbers.", hidden: out, act: () => ask(signInForm(a, card)) },
    { id: "online.forgot", title: "Forgot password", about: "Sends a link to your email to choose a new one.", hidden: out, act: () => ask(forgotForm(a)) },
    { id: "online.rename", title: "Change username", about: "Once every 30 days. Your four numbers stay, unless somebody has them with that name.", hidden: away, act: () => ask(renameForm(a)) },
    { id: "online.signout", title: "Sign out", about: "On this device only. You can still play alone.", hidden: away, act: () => { void a.signOut(); } },
  ];
}

/** The account, for the game's menu. */
export function startOnline(input: Input, toast: (t: string) => void): Online {
  const { account, begun } = theAccount(), form = new AccountForm(input);
  void begun.then(b => { if (b.say && !b.said) { b.said = true; toast(b.say); } });
  return { entries: onlineEntries(account, f => form.show(f), () => form.close()), form, onChange: f => account.onChange(f) };
}
