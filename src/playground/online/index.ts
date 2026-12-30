import type { Input } from "../../engine/core/Input";
import type { Entry } from "../ui/menuModel";
import type { Account } from "./account";
import { AccountForm, type Asked } from "./AccountForm";
import { ALONE, createForm, forgotForm, passwordForm, renameForm, signedCard, signInForm } from "./forms";
import { badge, profileCard } from "./profile";
import { theAccount } from "./shared";

/** What the menu's Profile tab needs: its entries, and the form that opens over them. */
export interface Online { entries: readonly Entry[]; form: Pick<AccountForm, "el" | "open" | "update" | "close">; onChange: (f: () => void) => void; /** who's signed in, for the menu's corner */ badge: () => HTMLElement | null }

/** The Profile tab's entries: an account made or signed in to, or yours. */
export function onlineEntries(a: Account, ask: (f: Asked) => void, shut: () => void = () => {}, players: (() => HTMLElement | null) | null = null): Entry[] {
  const out = () => a.signedIn, away = () => !a.signedIn;
  const card = () => ask(signedCard(a, shut));
  return [
    { id: "online.you", title: "Your profile", about: "The account you'll join the online session with, once it's open.", hidden: away, show: { kind: "text", fill: at => at.append(profileCard(a)) } },
    { id: "online.players", title: "Players online", about: "Who's in the session with you, how far off they are, and their ping.", hidden: () => !players?.(), show: { kind: "text", fill: at => { const e = players?.(); if (e) at.append(e); } } },
    { id: "online.choose", title: "Choose a new password", about: "You came by the link for a forgotten password.", hidden: () => !a.choosing, act: () => ask(passwordForm(a)) },
    { id: "online.create", title: "Create account", about: `A username of your own, for playing online. ${ALONE}`, hidden: out, act: () => ask(createForm(a)) },
    { id: "online.signin", title: "Sign in", about: "With your email, or your username and its four numbers.", hidden: out, act: () => ask(signInForm(a, card)) },
    { id: "online.forgot", title: "Forgot password", about: "Sends a link to your email to choose a new one.", hidden: out, act: () => ask(forgotForm(a)) },
    { id: "online.rename", title: "Change username", about: "Once every 30 days. Your four numbers stay, unless somebody has them with that name.", hidden: away, act: () => ask(renameForm(a)) },
    { id: "online.password", title: "Change password", about: "At least 8 characters.", hidden: () => away() || a.choosing, act: () => ask(passwordForm(a)) },
    { id: "online.signout", title: "Sign out", about: "On this device only. You can still play alone.", hidden: away, act: () => { void a.signOut(); } },
  ];
}

/** The account, for the game's menu. */
export function startOnline(input: Input, toast: (t: string) => void, players: (() => HTMLElement | null) | null = null): Online {
  const { account, begun } = theAccount(), form = new AccountForm(input);
  void begun.then(b => { if (b.say && !b.said) { b.said = true; toast(b.say); } });
  return { entries: onlineEntries(account, f => form.show(f), () => form.close(), players), form, onChange: f => account.onChange(f), badge: () => (account.name ? badge(account) : null) };
}
