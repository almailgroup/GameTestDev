import { HEIGHT, massOf, SKIN, type BodyParams, type BottomStyle, type TopStyle } from "../character/params";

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
  /** everything's speed, 0.05 … 1 */
  slowMotion(v: number): void;
  crowd(count: number): void;
  newCrowd(): void;
  lineUp(): void;
  /** choose the person in the middle again */
  backToMiddle(): void;
}

type El = HTMLElement;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") e.className = String(v);
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v as EventListener);
    else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? "" : String(v));
  }
  e.append(...kids);
  return e;
};

export function createPanel(host: El, clips: string[], ev: PanelEvents) {
  let p: BodyParams | null = null;
  const send = () => { if (p) { ev.change(structuredClone(p)); info(); } };

  const title = el("div", { class: "pn-title" });
  const meta = el("div", { class: "pn-meta" });
  const back = el("button", { class: "pn-btn pn-small", type: "button", onclick: () => ev.backToMiddle() }, "Back to the middle");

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

  const sexBtns = (["female", "male"] as const).map(s => el("button", { type: "button", class: "pn-seg-btn", "data-sex": s, onclick: () => { if (p) { p.sex = s; send(); refresh(); } } }, s === "female" ? "Female" : "Male"));
  sliders.push(() => sexBtns.forEach(b => b.setAttribute("aria-pressed", String(p?.sex === b.dataset.sex))));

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

  const slow = el("input", { type: "range", min: 0.05, max: 1, step: 0.05, value: 1, "aria-label": "Speed of everything" }) as HTMLInputElement;
  const slowOut = el("output", {}, "100%");
  slow.addEventListener("input", () => { slowOut.textContent = `${Math.round(Number(slow.value) * 100)}%`; ev.slowMotion(Number(slow.value)); });

  const count = el("input", { type: "range", min: 0, max: 60, step: 1, value: 30, "aria-label": "People in the crowd" }) as HTMLInputElement;
  const countOut = el("output", {}, "30");
  count.addEventListener("input", () => { countOut.textContent = count.value; });
  count.addEventListener("change", () => ev.crowd(Number(count.value)));
  const lineBtn = el("button", { class: "pn-btn", type: "button", onclick: () => ev.lineUp() }, "Line up by height");

  const section = (name: string, ...kids: Node[]) => el("section", { class: "pn-sec" }, el("h2", {}, name), ...kids);

  const body = el("div", { class: "pn-body" },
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
          select<TopStyle>("Top style", [["plain", "Plain"], ["stripes", "Stripes"], ["twoTone", "Two colours"], ["check", "Check"]], q => q.look.top.style, (q, v) => { q.look.top.style = v; }).querySelector("select")!,
          colour("Top colour", q => q.look.top.color, (q, v) => { q.look.top.color = v; }),
          colour("Second colour", q => q.look.top.color2, (q, v) => { q.look.top.color2 = v; }))),
      el("div", { class: "pn-row" }, el("span", { class: "pn-label" }, "Sleeves"), sleeve),
      el("div", { class: "pn-row" }, el("span", { class: "pn-label" }, "Bottoms"),
        el("div", { class: "pn-line" },
          select<BottomStyle>("Bottoms style", [["jeans", "Jeans"], ["plain", "Trousers"], ["shorts", "Shorts"], ["skirt", "Skirt"]], q => q.look.bottom.style, (q, v) => { q.look.bottom.style = v; q.look.bottom.length = v === "shorts" || v === "skirt" ? 0.42 : 1; }).querySelector("select")!,
          colour("Bottoms colour", q => q.look.bottom.color, (q, v) => { q.look.bottom.color = v; }))),
      el("div", { class: "pn-row" }, el("span", { class: "pn-label" }, "Shoes"), el("div", { class: "pn-line" }, colour("Shoes colour", q => q.look.shoes, (q, v) => { q.look.shoes = v; }))),
      el("button", { class: "pn-btn", type: "button", onclick: () => ev.randomise() }, "Someone new"),
    ),
    section("Animation",
      el("label", { class: "pn-row" }, el("span", { class: "pn-label" }, "Play"), clipSel),
      el("label", { class: "pn-row" }, el("span", { class: "pn-label" }, "Speed of everything", slowOut), slow, el("span", { class: "pn-ends" }, el("span", {}, "slow motion"), el("span", {}, "normal"))),
    ),
    section("Crowd",
      el("label", { class: "pn-row" }, el("span", { class: "pn-label" }, "People", countOut), count),
      el("div", { class: "pn-line" }, lineBtn, el("button", { class: "pn-btn", type: "button", onclick: () => ev.newCrowd() }, "New crowd")),
      el("p", { class: "pn-hint" }, "Click anyone to choose them. Drag to look around, scroll or pinch to zoom."),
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
    meta.textContent = `${p.sex === "female" ? "Female" : "Male"} · ${(p.height / 100).toFixed(2)} m · ${massOf(p)} kg`;
  };
  const refresh = () => { for (const f of sliders) f(); info(); };

  return {
    /** show this person's settings */
    show(params: BodyParams, label: string, inMiddle: boolean): void {
      p = structuredClone(params);
      title.textContent = label;
      back.parentElement!.hidden = inMiddle;
      clipSel.value = "";
      refresh();
    },
    setLinedUp(on: boolean): void {
      lineBtn.textContent = on ? "Let them walk" : "Line up by height";
    },
  };
}

