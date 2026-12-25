import { artMark } from "../../kit/icons";
import { both, card, code, col, art, gap, group, icon, iconButton, note, row, spot, spring, text, type App, type Node, type PageDef } from "../../kit/index";
import { serviceApp, type Services } from "../shared/going";

type Card = ReturnType<Services["gov"]["cards"]>[number];
const WHITE = 0xffffffff, QUIET = 0xffffffcc;
/** each kind's own colours, top and bottom (the game's own cards: like nobody's real ones) */
const LOOK = { civil: [0x1f8a8aff, 0x0f4d57ff], licence: [0x6a55c9ff, 0x33266fff], car: [0xc2703aff, 0x6e3517ff] } as const;
const kindOf = (id: string) => (id === "civil" || id === "licence" ? id : "car");

/** Your papers, one card each, and one of them the whole screen to be shown; what's waiting to be done over them. */
export default serviceApp((app: App, s: Services) => {
  const g = s.gov;
  /** somebody, nobody: a head and shoulders */
  const portrait = (size: number): Node => art({ w: size, h: size * 1.2, r: 14, clip: true }, (b, w, h) => { b.box(0, 0, w, h, 14, 0xffffff30); b.box(w * 0.32, h * 0.18, w * 0.36, w * 0.36, w * 0.18, 0xffffffd0); b.box(w * 0.14, h * 0.6, w * 0.72, h * 0.6, w * 0.34, 0xffffffd0); });
  const gate = (size: number): Node => art({ w: size, h: size }, (b, w) => { b.mark(artMark("gate", w), 0, 0, 0xffffff50); });

  const whole = (id: string): PageDef => ({
    bare: true, dark: true, watch: () => [s.fines, s.cars],
    build: page => {
      const c = g.cards().find(x => x.id === id), k = kindOf(id);
      if (!c) return col({ grow: 1 });
      return col({ grow: 1, bg: 0x0a0c0eff, pad: [50, 16, 62, 16] },
        col({ grow: 1, r: 26, bg: LOOK[k][0], bg2: LOOK[k][1], pad: 22, gap: 12, clip: true },
          row({ gap: 10 }, col({ grow: 1, gap: 2 }, text(both("Dirwaza", "دروازة"), { size: "note", weight: 600, ink: QUIET }), text(c.title, { size: 24, weight: 700, ink: WHITE, lines: 2 })), gate(54)),
          row({ gap: 16 }, k === "car" ? spot("car", WHITE, 72, 0xffffff2e) : portrait(72), col({ grow: 1, gap: 3 }, text(c.name, { size: 20, weight: 700, ink: WHITE, lines: 2 }), text(c.number, { size: "note", weight: 600, ink: WHITE, lines: 1 }))),
          col({ gap: 7 }, ...c.lines.map(l => row({ spread: "between", gap: 12 }, text(l.label, { size: "note", ink: QUIET, lines: 1 }), text(l.value, { size: "note", weight: 700, ink: WHITE, lines: 1 })))),
          spring(), col({ align: "center" }, code(c.id + c.number, 118)), spring(),
          // (the first says so in its own lines)
          c.id !== "civil" && text(both("For the game only", "للعبة فقط"), { size: 16, ink: QUIET, side: "center" })),
        gap(12), row({ spread: "center" }, iconButton("close", both("Close", "إغلاق"), () => page.pop(), { w: 54, bg: 0xffffff2e, ink: WHITE, key: "close" })));
    },
  });
  const small = (c: Card, first: boolean, push: () => void): Node => {
    const k = kindOf(c.id);
    return col({ key: `card-${c.id}`, name: c.title, first, on: push, r: 20, bg: LOOK[k][0], bg2: LOOK[k][1], pad: 16, gap: 14 },
      row({ gap: 10 }, col({ grow: 1, gap: 1 }, text(c.title, { size: 20, weight: 700, ink: WHITE, lines: 1 }), text(c.name, { size: "note", ink: QUIET, lines: 1 })), icon(k === "civil" ? "user" : k === "licence" ? "card" : "car", WHITE, 30)),
      row({ spread: "between", gap: 8 }, text(c.number, { size: "note", weight: 650, ink: WHITE, lines: 1 }), c.alert && row({ h: 28, r: 14, pad: [11, 0], bg: WHITE }, text(c.alert, { size: 16, weight: 700, ink: 0xb3261eff, lines: 1 }))));
  };

  return {
    title: app.card.name, watch: () => [s.fines, s.cars],
    build: page => {
      const n = g.notices();
      return col({ gap: 12 },
        n.length > 0 && group(...n.map((x, i) => row({ key: `notice-${i}`, name: x.text, pad: [14, 10], gap: 13, feel: "shade", on: () => app.open("fines", x.about) }, spot("bell", "bad"), text(x.text, { weight: 600, lines: 2, grow: 1 }), icon("next", "faint", 20)))),
        ...g.cards().map((c, i) => small(c, i === 0, () => page.push(whole(c.id)))),
        g.owned === 0 && card({}, note(both("Your cars' papers come here once you've bought one", "دفاتر سياراتك تظهر هنا بعد الشراء"), { side: "center" })));
    },
  };
});
