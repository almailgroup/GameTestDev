import { PASSWORD_LEAST, type Account } from "./account";
import type { Asked, Field } from "./AccountForm";

/** Each of the account's forms: what it asks, and what it does with it. */

export const ALONE = "Only playing online needs an account. Playing solo never does.";
const email: Field = { id: "email", label: "Email", type: "email", fill: "email" };
const password = (label = "Password"): Field => ({ id: "password", label, type: "password", fill: "new-password", hint: `At least ${PASSWORD_LEAST} characters.` });
const username = (label = "Username"): Field => ({ id: "username", label, type: "text", fill: "off", hint: "3 to 16 small letters, no numbers or signs. Your four numbers are added for you, like ahmad#4478." });

export const createForm = (a: Account): Asked => ({ title: "Create your account", say: ALONE, fields: [username(), email, password()], go: "Create account", run: v => a.signUp(v.email!, v.password!, v.username!.trim()) });
/** `then`: once you're signed in (it shows whose account it is) */
export const signInForm = (a: Account, then: () => void): Asked => ({ title: "Sign in", fields: [
  { id: "who", label: "Email or username", type: "text", fill: "username", hint: "A username goes with its four numbers, like ahmad#4478." },
  { id: "password", label: "Password", type: "password", fill: "current-password" },
], go: "Sign in", run: async v => { const r = await a.signIn(v.who!, v.password!); if (r.ok && a.name) then(); return r; } });
export const forgotForm = (a: Account): Asked => ({ title: "Forgot your password?", say: "We'll send a link to your email to choose a new one.", fields: [email], go: "Send the link", run: v => a.forgot(v.email!) });
export const renameForm = (a: Account): Asked => ({ title: "Change your username", say: "You can do this once every 30 days.", fields: [username("New username")], go: "Change it", run: v => a.rename(v.username!.trim()) });
export const passwordForm = (a: Account): Asked => ({ title: "Choose a new password", fields: [password("New password")], go: "Save", run: v => a.newPassword(v.password!) });
/** You're signed in, and as whom. */
export const signedCard = (a: Account, then: () => void): Asked => ({ title: "Signed in", big: a.name, say: "Those four numbers are part of your name: sign in with all of it, or with your email.", fields: [], go: "OK", run: async () => { then(); return { ok: true }; } });
/** The session, open: joined once it answers. */
export const joinForm = (now: () => Promise<{ players: number; most: number } | null>, join: () => void, solo: () => void, back: () => void): Asked => ({ title: "Multiplayer", say: "One session, up to 48 players in the same Kuwait. You'll see each other walking and driving, with your names over you.", fields: [], go: "Join the session", back,
  run: async () => { const n = await now(); if (!n) return { ok: false, why: "The session can't be reached just now. Try again in a minute, or play solo." }; if (n.players >= n.most) return { ok: false, why: `The session is full: ${n.players} are playing. Try again in a while.` }; join(); return { ok: true }; }, others: [{ label: "Play solo", act: solo }, { label: "Back", act: back }] });
/** The online session, before it's open. */
export const onlineSoon = (solo: () => void, back: () => void): Asked => ({ title: "Multiplayer is coming", say: "One session, up to 48 players in the same Kuwait. It isn't open yet. Your account is ready for it, and solo play is open now.", fields: [], go: "Play solo", back, run: async () => { solo(); return { ok: true }; }, others: [{ label: "Back", act: back }] });
