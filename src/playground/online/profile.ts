import type { Account } from "./account";
import type { Asked } from "./AccountForm";
import { passwordForm, renameForm } from "./forms";

const day = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
const make = (tag: string, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

/** What there is to know of an account, line by line. */
export const facts = (a: Account): [string, string][] => [
  ...(a.email ? [["Email", a.email]] as [string, string][] : []),
  ...(a.since ? [["Playing since", day(a.since)]] as [string, string][] : []),
  ["Username change", a.nameWaits ? `From ${day(a.nameWaits)}` : "Available now"],
];

/** a letter for a face, and the full name: for a corner of a page */
export function badge(a: Account): HTMLElement {
  const e = make("span", "pf-badge");
  e.append(make("i", "pf-face", a.name[0]?.toUpperCase() ?? ""), nameOf(a));
  return e;
}
function nameOf(a: Account): HTMLElement {
  const n = make("strong", "pf-name", a.player?.username ?? "");
  n.append(make("em", "", `#${a.player?.tag ?? ""}`));
  return n;
}

/** Your profile: who you are, and the account behind it. */
export function profileCard(a: Account): HTMLElement {
  const e = make("section", "pf-card"), head = make("header"), who = make("div"), list = make("dl");
  who.append(nameOf(a), make("small", "", "Nation 965 player"));
  head.append(make("i", "pf-face", a.name[0]?.toUpperCase() ?? ""), who);
  for (const [k, v] of facts(a)) { const row = make("div"); row.append(make("dt", "", k), make("dd", "", v)); list.append(row); }
  e.append(head, list);
  return e;
}

/** The profile on its own, with what can be done to it; `home`: back to it, or away once signed out. */
export function profilePage(a: Account, show: (f: Asked) => void, leave: () => void): Asked {
  const again = () => (a.signedIn ? show(profilePage(a, show, leave)) : leave());
  return {
    title: "Your profile", body: () => profileCard(a), fields: [], go: "Done", back: leave,
    run: async () => { leave(); return { ok: true }; },
    others: [
      { label: "Change username", act: () => show({ ...renameForm(a), after: again }) },
      { label: "Change password", act: () => show({ ...passwordForm(a), after: again }) },
      { label: "Sign out", danger: true, act: () => { void a.signOut(); leave(); } },
    ],
  };
}
