import { both, button, cell, col, face, gap, group, icon, row, spot, spring, text, type App, type Node, type Page, type PageDef, type Words } from "../../kit/index";
import { looking, sorry, withServices, type Services } from "../shared";

/** The phone: 112 on top, the services, everybody; and the call itself. */
export default withServices((app: App, s: Services) => {
  const c = s.calls;
  const picture = (id: string, name: Words, size: number): Node =>
    id === "112" ? col({ w: size, h: size, r: size / 2, bg: 0xd9303aff, align: "center", spread: "center" }, text("112", { size: size * 0.36, weight: 800, ink: 0xffffffff }))
      : id === "taxi" ? spot("car", 0x1c1d20ff, size, 0xf5bd1fff) : id === "winch" ? spot("wrench", 0xffffffff, size, 0xd9472cff) : face(name, size);

  /** the call: who, what they say, what there is to say */
  const calling = (): PageDef => {
    // (it's closed once, whichever way it ends)
    let secs = -1, shut = false;
    const close = (page: Page): void => { if (!shut) { shut = true; page.pop(); } };
    return {
      bare: true, dark: true, watch: () => [c],
      // (seconds on the clock, and it closes by itself once it's over)
      shown: page => looking(page, 0.2, () => { if (c.state === "idle") close(page); else if (c.state === "talking" && Math.floor(c.secs) !== secs) { secs = Math.floor(c.secs); page.refresh(); } }),
      back: () => { shut = true; c.hangUp(); return false; },
      build: page => {
        const w = c.who, ringing = c.state === "ringing", on = c.state === "talking", t = Math.floor(c.secs);
        if (!w) return col({ grow: 1, bg: 0x0d1512ff });
        return col({ grow: 1, bg: 0x17251fff, bg2: 0x090d0cff, align: "center", pad: [16, 70, 16, 46] },
          picture(w.id, w.name, 104), gap(14),
          text(w.name, { size: "title", weight: 700, side: "center", lines: 1 }),
          text(ringing ? both("Ringing…", "يدق…") : on ? `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}` : both("Call ended", "انتهت المكالمة"), { ink: "soft", size: 20, side: "center" }),
          gap(22),
          !ringing && col({ w: 268, pad: [18, 16], r: 22, bg: 0xffffff1c }, text(c.says, { size: 22, weight: 600, side: "center" })),
          spring(),
          ...c.options.map((o, i) => col({ w: 268, pad: [0, 0, 10, 0] }, button(o, () => { c.say(i); page.refresh(); }, { kind: "main", first: i === 0, key: `option-${i}`, h: 58 }))),
          gap(8),
          col({ w: 74, h: 74, r: 37, bg: 0xe0343eff, align: "center", spread: "center", on: () => { c.hangUp(); close(page); }, name: both("Hang up", "أنهِ المكالمة"), key: `hang-${c.state}` }, icon("phone", 0xffffffff, 34)));
      },
    };
  };
  const ring = (page: Page, id: string): void => {
    const no = c.call(id);
    if (no) { sorry(page, no); return; }
    s.world.sound("ring");
    page.push(calling());
  };

  return {
    title: app.card.name, watch: () => [c],
    // (still talking, and back from another app)
    shown: page => { if (c.state !== "idle") page.push(calling()); },
    build: page => {
      const all = c.contacts(), h = c.helper;
      const line = (x: (typeof all)[number], first = false): Node => cell(x.name, { key: `call-${x.id}`, lead: picture(x.id, x.name, 46), note: x.line, first, end: icon("phone", "accent", 22), on: () => ring(page, x.id) });
      return col({ gap: 14 },
        h && row({ gap: 12, r: 20, pad: [16, 14], bg: "accent" }, icon(h.kind === "medic" ? "heart" : "car", 0xffffffff, 28), text(h.kind === "medic" ? both(`Ambulance, ${h.minutes} min away`, `الإسعاف بعد ${h.minutes} د`) : both(`Patrol, ${h.minutes} min away`, `الدورية بعد ${h.minutes} د`), { weight: 700, ink: 0xffffffff, grow: 1 })),
        group(line(all[0]!)), group(...all.slice(1).map((x, i) => line(x, i === 0))));
    },
  };
});
