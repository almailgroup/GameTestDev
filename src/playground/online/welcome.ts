import "../ui/settingsMenu.css";
import { Input } from "../../engine/core/Input";
import { AccountForm, type Asked } from "./AccountForm";
import { createForm, forgotForm, passwordForm, signedCard, signInForm } from "./forms";
import { theAccount } from "./shared";

/** how long a visitor who's signed in already waits, at most, to hear that they still are, ms */
const ASK = 4000;

/**
 * The pop-up over the Earth as the page opens: an account made, signed in to, or none and playing solo.
 * Somebody signed in from before isn't stopped: their name's there while the game loads. Resolves when
 * it's settled and the game may begin.
 */
export async function welcome(over: HTMLElement): Promise<void> {
  const { account: a, begun } = theAccount(), was = a.signedIn && !a.choosing;
  const as = document.createElement("div"), who = document.createElement("b");
  as.className = "acct-as";
  as.append("Signed in as ", who);
  const name = () => { who.textContent = a.name; if (a.name) over.append(as); else as.remove(); };
  a.onChange(name);
  name();
  const first = await Promise.race([begun, new Promise<null>(r => { setTimeout(() => r(null), was ? ASK : 15_000); })]);
  if (a.signedIn && !a.choosing && !first?.say) return;

  const gate = document.createElement("div");
  gate.className = "gm acct-gate";
  document.body.append(gate);
  const input = new Input(gate), form = new AccountForm(input);
  gate.append(form.el);
  await new Promise<void>(play => {
    const back = (f: Asked): Asked => ({ ...f, after: () => home() });
    const signIn = () => form.show({ ...back(signInForm(a, () => home())), others: [{ label: "Forgot password", act: () => form.show(back(forgotForm(a))) }, { label: "Back", act: () => home() }] });
    const home = (note = ""): void => {
      if (a.choosing) { form.show(back(passwordForm(a))); return; }
      if (a.signedIn && a.name) { form.show({ ...signedCard(a, "Play", play), others: [{ label: "Sign out", act: () => { void a.signOut(); home(); } }] }); return; }
      form.show({
        title: "Welcome to Nation 965", say: note || "Create an account for playing online, or play solo without one.", fields: [], go: "Create account",
        run: async () => { form.show(back(createForm(a))); return { ok: true }; },
        others: [{ label: "Sign in", act: signIn }, { label: "Play solo", act: play }],
      });
    };
    if (first) first.said = true;
    home(a.signedIn ? "" : first?.say ?? "");
    // (its own look at the keys and the controller: the game's may not be there yet)
    let last = performance.now();
    const each = (t: number) => {
      if (!gate.isConnected) return;
      input.poll();
      form.update(Math.min(0.1, Math.max(0, t - last) / 1000));
      last = t;
      input.endFrame();
      requestAnimationFrame(each);
    };
    requestAnimationFrame(each);
  });
  gate.remove();
}
