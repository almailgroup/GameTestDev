import { desktop, updateText } from "../ui/desktop";
import "../ui/settingsMenu.css";
import { touchFirst } from "../../engine/core/device";
import { Input } from "../../engine/core/Input";
import { keysHtml } from "../ui/notices";
import { AccountForm, type Asked } from "./AccountForm";
import "./mainMenu.css";
import { createForm, forgotForm, joinForm, onlineSoon, passwordForm, signInForm } from "./forms";
import { badge, profilePage } from "./profile";
import { play as play_, sessionNow, theAccount } from "./shared";

/** how long the Earth's seen before the way down, at least, ms: the menu's own going included */
const EARTH = 2600;

/** the orbs' pictures, drawn in a 24 by 24 box */
const ICONS: Record<string, string> = {
  solo: "M12 12.2a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20.5c.6-4 3.6-6 7.5-6s6.9 2 7.5 6",
  online: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3Z",
  profile: "M3.5 5h17v14h-17zM8.5 11.500a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.600ZM5.8 16c.3-1.7 1.3-2.5 2.7-2.500s2.4.8 2.7 2.500M14 9.500h4M14 13h4",
  create: "M10 12a3.8 3.8 0 1 0 0-7.6 3.8 3.8 0 0 0 0 7.600ZM3 20c.6-3.7 3.3-5.6 7-5.6 1.3 0 2.5.2 3.5.7M18 14v7M14.5 17.500h7",
  signin: "M13.5 4H19v16h-5.500M4 12h10.500M10.5 8l4 4-4 4",
  quit: "M12 3.5v8M7.2 6.6a7.6 7.6 0 1 0 9.600 0",
  out: "M10.5 4H5v16h5.500M9.5 12H20M16 8l4 4-4 4",
};

/** One way on from the main menu. */
export interface Choice { id: string; title: string; about: string; tag?: string; act: () => void }

/**
 * The main menu: what the page opens with. Solo or multiplayer, your profile or a way to have one.
 * The game's fetched behind it all the while; once you've chosen how to play, it gives way to the
 * Earth. Resolves when the way down may begin. `play`: told as it goes.
 */
export async function welcome(play: () => void): Promise<void> {
  const program = desktop(), { account: a, begun } = theAccount(), make = (tag: string, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const el = make("div", "gm mm"), page = make("main"), top = make("header", "mm-top"), room = make("div", "mm-room"), foot = make("div", "mm-foot"), said = make("p", "mm-said"), logo = document.createElement("img"), list = make("nav", "mm-list"), about = make("p", "mm-about"), me = document.createElement("button"), hints = make("span", "mm-hints");
  logo.src = `${import.meta.env.BASE_URL}assets/ui/logo.webp`; logo.alt = "Nation 965"; logo.width = 1100; logo.height = 527; logo.draggable = false;
  me.type = "button"; me.className = "mm-me"; me.tabIndex = -1;
  list.setAttribute("role", "menu"); list.setAttribute("aria-label", "Main menu");
  about.setAttribute("role", "status");
  room.append(make("i"), make("i"), make("i"));
  top.append(logo, me);
  page.append(top, list, about);
  const line = make("span", "", "Kuwait, at real size");
  foot.append(line, hints);
  program?.onUpdate?.(s => { line.textContent = updateText(s) ?? "Kuwait, at real size"; });
  said.setAttribute("role", "status");
  el.append(room, page, foot, said);
  document.body.append(el);

  const input = new Input(el), form = new AccountForm(input);
  el.append(form.el);
  // (a press doesn't take the keys from the menu: one press of Enter is one choice)
  el.addEventListener("mousedown", e => { if (!(e.target as HTMLElement).closest(".acct")) e.preventDefault(); });

  await new Promise<void>(chosen => {
    let gone = false, at = 0, choices: Choice[] = [], boxes: HTMLButtonElement[] = [], last = performance.now(), hinted = "", typed = !touchFirst();
    window.addEventListener("keydown", () => { typed = true; }, { once: true });
    const begin = () => { if (gone) return; gone = true; form.close(); chosen(); };
    const shut = () => { form.close(); draw(); };
    const ask = (f: Asked) => form.show(f);
    const signIn = (then: () => void) => ask({ ...signInForm(a, then), back: shut, others: [{ label: "Forgot password", act: () => ask(forgotForm(a)) }, { label: "Back", act: shut }] });
    const profile = () => ask(profilePage(a, ask, shut));
    const online = () => {
      if (a.signedIn) ask(play_.address ? joinForm(sessionNow, () => { play_.online = true; begin(); }, begin, shut) : onlineSoon(begin, shut));
      else ask({ title: "Multiplayer", say: "Playing online needs a Nation 965 account. It's free, and takes a minute.", fields: [], go: "Create account", back: shut,
        run: async () => { ask(createForm(a)); return { ok: true }; }, others: [{ label: "Sign in", act: () => signIn(shut) }, { label: "Back", act: shut }] });
    };
    // (−1: the button in the corner)
    const mark = (i: number) => {
      at = i;
      boxes.forEach((b, k) => b.classList.toggle("on", k === i));
      me.classList.toggle("on", i < 0);
      about.textContent = i < 0 ? (a.signedIn ? "Your username, your password and your account." : "With your email or your username.") : choices[i]!.about;
    };
    const draw = () => {
      const corner = at < 0, was = choices[at]?.id;
      choices = [
        { id: "solo", title: "Play solo", about: a.signedIn ? "The whole of Kuwait, on your own." : "The whole of Kuwait, on your own. No account needed.", act: begin },
        { id: "online", title: "Multiplayer", tag: play_.address ? undefined : "Coming soon", about: "Up to 48 players in one Kuwait.", act: online },
        ...(a.signedIn ? [
          { id: "profile", title: "Profile", about: "Your username, your password and your account.", act: profile },
          { id: "out", title: "Sign out", about: "On this device only.", act: () => { void a.signOut(); } },
        ] : [
          { id: "create", title: "Create account", about: "A username of your own, for playing online.", act: () => ask(createForm(a)) },
          { id: "signin", title: "Sign in", about: "With your email or your username.", act: () => signIn(shut) },
        ]),
        ...(program ? [{ id: "quit", title: "Quit game", about: "Close Nation 965.", act: () => program.quit() }] : []),
      ];
      boxes = choices.map((c, i) => {
        const b = document.createElement("button");
        b.type = "button"; b.tabIndex = -1; b.setAttribute("role", "menuitem"); const orb = make("span", "mm-orb");
        orb.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[c.id]}"/></svg>`;
        b.append(orb, make("span", "mm-cap", c.title));
        if (c.tag) b.append(make("small", "", c.tag));
        b.addEventListener("click", () => { mark(i); c.act(); });
        b.addEventListener("pointermove", () => { if (at !== i) mark(i); });
        return b;
      });
      list.replaceChildren(...boxes);
      me.replaceChildren(a.signedIn && a.name ? badge(a) : "Sign in");
      me.title = a.signedIn ? "Your profile" : "Sign in";
      mark(corner ? -1 : Math.max(0, choices.findIndex(c => c.id === was)));
    };
    const corner = () => { mark(-1); if (a.signedIn) profile(); else signIn(shut); };
    me.addEventListener("click", corner);
    me.addEventListener("pointermove", () => { if (at >= 0) mark(-1); });
    let named = a.name;
    a.onChange(() => {
      if (gone) return;
      if (a.name && !named) { said.textContent = `Signed in as ${a.name}`; said.classList.remove("up"); void said.offsetWidth; said.classList.add("up"); }
      named = a.name;
      draw();
    });
    draw();
    // (come by an email's link: a new password to choose, or what became of it)
    void begun.then(b => {
      if (gone) return;
      if (a.choosing) { b.said = true; ask(passwordForm(a)); } else if (b.say) { b.said = true; ask({ title: a.signedIn ? "Welcome" : "Sorry", say: `${b.say}${/[.!?]$/.test(b.say) ? "" : "."}`, fields: [], go: "OK", run: async () => ({ ok: true }) }); }
    });

    // (its own look at the keys and the controller: the game's may not be there yet)
    const each = (t: number) => {
      if (gone) return;
      const dt = Math.min(0.1, Math.max(0, t - last) / 1000);
      last = t;
      input.poll();
      if (form.open) form.update(dt);
      else {
        const n = input.nav(dt);
        // (two by two on a phone held upright: up and down go by a row)
        const wide = boxes.filter(b => b.offsetTop === boxes[0]!.offsetTop).length, all = choices.length;
        // (over the first row there's the corner's button)
        if (at < 0) { if (n.dy > 0 || n.dx) mark(n.dx > 0 ? 0 : wide - 1); }
        else if (n.dx) mark((at + n.dx + all) % all);
        else if (n.dy) { const to = at + n.dy * wide; if (to < 0) mark(-1); else if (to < all) mark(to); }
        if (n.select || input.padTapped("Menu")) { if (at < 0) corner(); else choices[at]!.act(); }
      }
      const d = input.lastDevice === "keyboard" && !typed ? "touch" : input.lastDevice, how = `${d}|${input.padId}`;
      if (how !== hinted) {
        hinted = how;
        hints.hidden = d === "touch";
        hints.innerHTML = d === "touch" ? "" : (d === "controller" ? [["A", "Select"], ["← →", "Choose"]] : [["Enter", "Select"], ["← →", "Choose"]]).map(([k, w]) => `<span>${w} ${keysHtml([k!], d, input.padId)}</span>`).join("");
      }
      el.classList.toggle("asking", form.open);
      input.endFrame();
      requestAnimationFrame(each);
    };
    requestAnimationFrame(each);
  });
  play();
  el.classList.add("leaving");
  setTimeout(() => el.remove(), 700);
  await new Promise(r => setTimeout(r, EARTH));
}
