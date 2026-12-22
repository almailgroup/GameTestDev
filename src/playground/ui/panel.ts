import { HEIGHT, massOf, newSeed, SKIN, type BodyParams, type BottomStyle, type TopStyle } from "../../engine/character/params";
import { personFor } from "../../engine/character/people/look";

/**
 * The testing panel: sliders for the chosen person's body and clothes, the animation they play,
 * slow motion, and the crowd. Plain DOM, no framework.
 */

export interface PanelEvents {
  /** the chosen person's body or clothes changed */
  change(p: BodyParams): void;
  /** make the chosen person someone new */
  randomise(): void;
  /** play a clip on the chosen person ("" = back to what they were doing) */
  clip(name: string): void;
  crowd(count: number): void;
  newCrowd(): void;
  lineUp(): void;
  /** choose the player again */
  backToYou(): void;
}

type El = HTMLElement;
export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") e.className = String(v);
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v as EventListener);
    else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? "" : String(v));
  }
  e.append(...kids);
  return e;
};

/** `tools` are sections that go first (the playtest tools). */
export function createPanel(host: El, clips: string[], ev: PanelEvents, tools: HTMLElement[] = []) {
  let p: BodyParams | null = null;
  const send = () => { if (p) { ev.change(structuredClone(p)); info(); } };

  const title = el("div", { class: "pn-title" });
  const meta = el("div", { class: "pn-meta" });
  const back = el("button", { class: "pn-btn pn-small", type: "button", onclick: () => ev.backToYou() }, "Back to you");

  /** a labelled slider; `get`/`set` read and write the value in the current person */
  const sliders: (() => void)[] = [];
  const slider = (label: string, min: number, max: number, step: number, get: (p: BodyParams) => number, set: (p: BodyParams, v: number) => void, show: (v: number) => string, ends?: [string, string]) => {
    const out = el("output");
    const input = el("input", { type: "range", min, max, step, "aria-label": label }) as HTMLInputElement;
    input.addEventListener("input", () => { if (!p) return; set(p, Number(input.value)); out.textContent = show(Number(input.value)); send(); });
    sliders.push(() => { if (!p) return; input.value = String(get(p)); out.textContent = show(get(p)); });
    return el("label", { class: "pn-row" },
      el("span", { class: "pn-label" }, label, out),
      input,
      ...(ends ? [el("span", { class: "pn-ends" }, el("span", {}, ends[0]), el("span", {}, ends[1]))] : []));
  };
  const pct = (v: number) => (v === 0 ? "average" : `${v > 0 ? "+" : ""}${Math.round(v * 100)}`);

  const sexBtns = (["female", "male", "mannequin"] as const).map(s => el("button", {
    type: "button", class: "pn-seg-btn", "data-sex": s,
    onclick: () => {
      if (!p) return;
      if (s === "mannequin") { p.mannequin = true; p.sex = "male"; } else {
        // (they need clothes, and a face, of their own to be changed bit by bit)
        if (p.sex !== s || !p.look.wear) p.look = personFor(newSeed(), { sex: s }).look;
        p.mannequin = false; p.sex = s;
      }
      send(); refresh();
    },
  }, s === "female" ? "Female" : s === "male" ? "Male" : "Mannequin"));
  sliders.push(() => sexBtns.forEach(b => b.setAttribute("aria-pressed", String(p?.mannequin ? b.dataset.sex === "mannequin" : p?.sex === b.dataset.sex))));

  const select = <T extends string>(label: string, options: [T, string][], get: (p: BodyParams) => T, set: (p: BodyParams, v: T) => void) => {
    const s = el("select", { "aria-label": label }) as HTMLSelectElement;
    for (const [v, t] of options) s.append(el("option", { value: v }, t));
    s.addEventListener("change", () => { if (p) { set(p, s.value as T); send(); } });
    sliders.push(() => { if (p) s.value = get(p); });
    return el("label", { class: "pn-row pn-inline" }, el("span", { class: "pn-label" }, label), s);
  };
  const colour = (label: string, get: (p: BodyParams) => string, set: (p: BodyParams, v: string) => void) => {
    const c = el("input", { type: "color", "aria-label": label }) as HTMLInputElement;
    c.addEventListener("input", () => { if (p) { set(p, c.value); send(); } });
    sliders.push(() => { if (p) c.value = get(p); });
    return el("label", { class: "pn-swatch", title: label }, c);
  };

  /** a control for painted-on clothes only: real ones (look.wear) have their own cut and pattern */
  const painted = <T extends HTMLElement>(e: T): T => { sliders.push(() => { e.hidden = !!p?.look.wear && !p.mannequin; }); return e; };
  const skinRow = slider("Skin tone", 0, 1, 0.01, q => q.look.skin, (q, v) => { q.look.skin = v; }, () => "", ["light", "dark"]);
  (skinRow.querySelector("input") as HTMLInputElement).style.background = `linear-gradient(90deg, ${SKIN.join(",")})`;
  skinRow.querySelector("input")!.classList.add("pn-skin");

  const sleeveOpts: [string, string][] = [["0", "No sleeves"], ["0.3", "Short sleeves"], ["1", "Long sleeves"]];
  const sleeve = el("select", { "aria-label": "Sleeves" }) as HTMLSelectElement;
  for (const [v, t] of sleeveOpts) sleeve.append(el("option", { value: v }, t));
  sleeve.addEventListener("change", () => { if (p) { p.look.top.sleeve = Number(sleeve.value); send(); } });
  sliders.push(() => { if (p) sleeve.value = p.look.top.sleeve <= 0.02 ? "0" : p.look.top.sleeve < 0.7 ? "0.3" : "1"; });

  const clipSel = el("select", { "aria-label": "Animation" }) as HTMLSelectElement;
  clipSel.append(el("option", { value: "" }, "What they were doing"));
  for (const c of clips) clipSel.append(el("option", { value: c }, c.replace(/_Loop$/, "").replace(/_RM$/, "").replace(/_/g, " ")));
  clipSel.addEventListener("change", () => ev.clip(clipSel.value));


  const count = el("input", { type: "range", min: 0, max: 60, step: 1, value: 40, "aria-label": "People in the crowd" }) as HTMLInputElement;
  const countOut = el("output", {}, "40");
  count.addEventListener("input", () => { countOut.textContent = count.value; });
  count.addEventListener("change", () => ev.crowd(Number(count.value)));
  const lineBtn = el("button", { class: "pn-btn", type: "button", onclick: () => ev.lineUp() }, "Line up by height");

  const section = (name: string, ...kids: Node[]) => el("section", { class: "pn-sec" }, el("h2", {}, name), ...kids);

  const body = el("div", { class: "pn-body" },
    ...tools,
    section("Body",
      el("div", { class: "pn-seg", role: "group", "aria-label": "Body" }, ...sexBtns),
      slider("Height", HEIGHT.min, HEIGHT.max, 1, q => q.height, (q, v) => { q.height = v; }, v => `${(v / 100).toFixed(2)} m`),
      slider("Build", -1, 1, 0.01, q => q.weight, (q, v) => { q.weight = v; }, pct, ["thin", "heavy"]),
      slider("Muscle", 0, 1, 0.01, q => q.muscle, (q, v) => { q.muscle = v; }, v => `${Math.round(v * 100)}`, ["soft", "muscular"]),
      slider("Shoulders", -1, 1, 0.01, q => q.shoulders, (q, v) => { q.shoulders = v; }, pct, ["narrow", "broad"]),
      slider("Legs", -1, 1, 0.01, q => q.legs, (q, v) => { q.legs = v; }, pct, ["shorter", "longer"]),
      slider("Arms", -1, 1, 0.01, q => q.arms, (q, v) => { q.arms = v; }, pct, ["shorter", "longer"]),
      slider("Head", -1, 1, 0.01, q => q.head, (q, v) => { q.head = v; }, pct, ["smaller", "bigger"]),
    ),
    section("Look",
      skinRow,
      el("div", { class: "pn-row" }, el("span", { class: "pn-label" }, "Top"),
        el("div", { class: "pn-line" },
          painted(select<TopStyle>("Top style", [["plain", "Plain"], ["stripes", "Stripes"], ["twoTone", "Two colours"], ["check", "Check"]], q => q.look.top.style, (q, v) => { q.look.top.style = v; }).querySelector("select")!),
          colour("Top colour", q => q.look.top.color, (q, v) => { q.look.top.color = v; }),
          painted(colour("Second colour", q => q.look.top.color2, (q, v) => { q.look.top.color2 = v; })))),
      painted(el("div", { class: "pn-row" }, el("span", { class: "pn-label" }, "Sleeves"), sleeve)),
      el("div", { class: "pn-row" }, el("span", { class: "pn-label" }, "Bottoms"),
        el("div", { class: "pn-line" },
          painted(select<BottomStyle>("Bottoms style", [["jeans", "Jeans"], ["plain", "Trousers"], ["shorts", "Shorts"], ["skirt", "Skirt"]], q => q.look.bottom.style, (q, v) => { q.look.bottom.style = v; q.look.bottom.length = v === "shorts" || v === "skirt" ? 0.42 : 1; }).querySelector("select")!),
          colour("Bottoms colour", q => q.look.bottom.color, (q, v) => { q.look.bottom.color = v; }))),
      el("div", { class: "pn-row" }, el("span", { class: "pn-label" }, "Shoes"), el("div", { class: "pn-line" }, colour("Shoes colour", q => q.look.shoes, (q, v) => { q.look.shoes = v; }))),
      el("button", { class: "pn-btn", type: "button", onclick: () => ev.randomise() }, "Someone new"),
    ),
    section("Animation",
      el("label", { class: "pn-row" }, el("span", { class: "pn-label" }, "Play"), clipSel),
      el("p", { class: "pn-hint" }, "For you, it plays while you stand still."),
    ),
    section("Crowd",
      el("label", { class: "pn-row" }, el("span", { class: "pn-label" }, "People", countOut), count),
      el("div", { class: "pn-line" }, lineBtn, el("button", { class: "pn-btn", type: "button", onclick: () => ev.newCrowd() }, "New crowd")),
      el("p", { class: "pn-hint" }, "Right-click anyone to see and change them."),
    ),
  );

  const toggle = el("button", { class: "pn-toggle", type: "button", "aria-expanded": "true", onclick: () => {
    const open = panel.classList.toggle("closed") === false;
    toggle.setAttribute("aria-expanded", String(open));
    toggle.textContent = open ? "Hide" : "Edit";
  } }, "Hide");
  const panel = el("aside", { class: "panel", "aria-label": "Character testing panel" },
    el("header", { class: "pn-head" }, el("div", { class: "pn-who" }, title, meta), toggle),
    el("div", { class: "pn-back" }, back),
    body);
  host.append(panel);

  const info = () => {
    if (!p) return;
    meta.textContent = `${p.mannequin ? "Mannequin" : p.sex === "female" ? "Female" : "Male"} · ${(p.height / 100).toFixed(2)} m · ${massOf(p)} kg`;
  };
  const refresh = () => { for (const f of sliders) f(); info(); };

  // A button, a dropdown or a swatch that's been used gives the keyboard back to the game: left with
  // it, a dropdown swallows WASD and Enter presses the last button again (Enter lands, in hover mode).
  panel.addEventListener("click", e => { (e.target as HTMLElement | null)?.closest("button")?.blur(); });
  panel.addEventListener("change", e => {
    const t = e.target as HTMLElement | null;
    if (t instanceof HTMLSelectElement || (t instanceof HTMLInputElement && t.type !== "text" && t.type !== "number")) t.blur();
  });

  return {
    /** show this person's settings */
    show(params: BodyParams, label: string, isPlayer: boolean): void {
      p = structuredClone(params);
      title.textContent = label;
      back.parentElement!.hidden = isPlayer;
      clipSel.value = "";
      refresh();
    },
    setLinedUp(on: boolean): void {
      lineBtn.textContent = on ? "Let them walk" : "Line up by height";
    },
  };
}

