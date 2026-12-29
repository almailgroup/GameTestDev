import { skyIcon, skyName } from "../../os/sky";
import { both, card, col, group, icon, note, row, text, toggle, type App, type IconName, type Ink, type Tint } from "../../kit/index";
import { looking, serviceApp, type Services } from "../shared/going";

const INK: Partial<Record<IconName, Ink | Tint>> = { sun: "#e8940c", moon: "#7f93bd", cloud: "soft", rain: "#3a86d8", flash: "#8a63e8", wind: "accent" };
/** 3 pm, 15 of a day's hours */
const hourOf = (h: number) => both(`${h % 12 || 12} ${h < 12 ? "am" : "pm"}`, `${h % 12 || 12} ${h < 12 ? "ص" : "م"}`);

/** The weather: now, the hours ahead, five days, and what to look out for. Only to be looked at. */
export default serviceApp((_app: App, s: Services) => {
  const w = s.weather;
  const sky = (k: string, hour: number, size: number) => { const i = skyIcon(k, hour); return icon(i, INK[i] ?? "ink", size); };
  /** what it all hangs on: the sky, the hour, the forecast's own word */
  const key = () => `${w.now.sky}|${w.prayer.name.en}|${w.now.temp}|${Math.floor(s.clock.now / 60)}|${w.warning?.at !== undefined}`;
  let was = key();
  return {
    watch: () => [w],
    shown: page => { was = key(); looking(page, 1, () => { const k = key(); if (k !== was) { was = k; page.refresh(); } }); },
    build: page => {
      const n = w.now, pray = w.prayer, h = s.clock.hour, days = w.days(5), bad = w.warning;
      return col({ gap: 8 },
        col({ align: "center", gap: 0 },
          note(s.places.nameOf(s.world.you()), { lines: 1, side: "center" }),
          row({ gap: 12 }, sky(n.sky, h, 56), text(`${n.temp}°`, { size: 64, weight: 650 })),
          text(skyName(n.sky, h), { size: 20, weight: 650, side: "center", lines: 1 }),
          note(both(`Wind ${n.wind} km/h`, `الرياح ${n.wind} كم/س`), { lines: 1 }),
          note(both(`${pray.name.en} at ${pray.at.en}`, `أذان ${pray.name.ar} ${pray.at.ar}`), { lines: 1 })),
        bad && row({ gap: 12, r: 20, pad: [14, 12], bg: "warn" }, icon("bell", "page", 28), col({ grow: 1, gap: 1 }, text(bad.title, { weight: 700, ink: "page" }), text(bad.text, { size: "note", ink: "page" }))),
        card({ pad: [6, 11] }, row({}, ...w.hours(5, 2).map(x => { const at = Math.floor(x.at / 60) % 24; return col({ grow: 1, align: "center", gap: 5 }, text(hourOf(at), { size: 16, ink: "soft", lines: 1 }), sky(x.sky, at, 28), text(`${x.temp}°`, { weight: 700, lines: 1 })); }))),
        card({ pad: [15, 5], gap: 0 }, ...days.map(d => row({ h: 35, gap: 8 }, text(d.name, { weight: 600, grow: 1, lines: 1 }), sky(d.sky, 12, 26), row({ w: 80, spread: "end", gap: 10 }, text(`${d.low}°`, { ink: "soft" }), text(`${d.high}°`, { weight: 700 }))))),
        group(toggle(both("Changing weather", "طقس متغيّر"), w.auto, on => { w.auto = on; page.refresh(); }, { key: "auto" })));
    },
  };
});
