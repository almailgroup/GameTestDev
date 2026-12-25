import { STATIONS } from "../../../../game/services/music";
import type { Settings } from "../../os/settings";
import { art, both, card, cell, col, fade, group, icon, progress, row, slider, spot, text, tint, type App, type Node } from "../../kit/index";
import { looking, serviceApp, type Services } from "../shared/going";

const mins = (t: number): string => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
/** a station's sign: a few bars in its colour (none of them moves: a page that's only listened to costs nothing) */
const BARS = [0.35, 0.7, 1, 0.55, 0.85, 0.4];
const sign = (accent: string, size: number, seed: number): Node => art({ w: size, h: size }, (b, w, h) => {
  const ink = tint(accent as `#${string}`), s = w / 60;
  b.box(0, 0, w, h, 16 * s, ink);
  for (let i = 0; i < 6; i++) { const t = BARS[(i + seed * 2) % 6]! * 34 * s; b.box((10.5 + i * 7) * s, (h - t) / 2, 4 * s, t, 2 * s, fade(0xffffffff, 0.95)); }
});

/** Music: three stations. A plays one, or stops it; what's on; how loud. */
export default serviceApp((app: App, s: Services) => {
  const m = s.music, set = app.use<Settings>("settings");
  return {
    title: app.card.name, watch: () => [m],
    // (once a second while it's looked at: how far along the song is)
    shown: page => looking(page, 1, () => { if (m.on) page.refresh(); }),
    build: page => {
      const quiet = !set.sound || set.volume <= 0;
      return col({ gap: 12 },
        ...STATIONS.map((x, i) => {
          const on = m.on && m.station.id === x.id, { track, at } = m.playing(x.id);
          return card({ key: `station-${x.id}`, name: x.name, first: x.id === m.station.id, on: () => { m.toggle(x.id); page.refresh(); }, gap: 10, pad: 14, edge: on ? tint(x.accent as `#${string}`) : undefined },
            row({ gap: 13 }, sign(x.accent, 60, i), col({ grow: 1, gap: 1 }, text(x.name, { weight: 700, size: 20, lines: 1 }), text(on ? track.title : x.line, { size: "note", ink: on ? "ink" : "soft", lines: 1 })), icon(on ? "pause" : "play", on ? "ink" : "soft", 30)),
            on && row({ gap: 10 }, col({ grow: 1 }, progress(at / track.secs, { h: 6, key: "along", ink: tint(x.accent as `#${string}`) })), text(mins(track.secs - at), { size: 16, ink: "soft" })));
        }),
        quiet ? group(cell(both("The sound's off", "الصوت مغلق"), { lead: spot("mute"), note: both("Press to turn it on", "اضغط لتشغيله"), key: "sound", on: () => { set.sound = true; if (set.volume <= 0) set.volume = 0.6; page.refresh(); } }))
          : slider(set.volume, v => { set.volume = v; page.refresh(); }, { icon: "volume", name: both("Volume", "مستوى الصوت"), key: "volume" }));
    },
  };
});
