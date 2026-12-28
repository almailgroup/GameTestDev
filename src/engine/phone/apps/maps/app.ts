import type { Services } from "../../../../game/services/index";
import { alongAt, type Way } from "../../../../game/services/roads";
import { distanceText, join, minutesText, T, type Text } from "../../../../game/services/text";
import { app, both, cell, col, flag, group, icon, note, row, toggle, type App, type MapName, type Page, type PageDef, type Spot, type Tint } from "../../kit/index";
import { countryMap, streetsIn } from "../shared/country";
import { OnWay } from "../shared/onway";
import { placeIcon, shortName } from "../shared/places";
import { withServices } from "../shared/ready";
import { big } from "../shared/say";

/**
 * Sikeek, "your roads": the maps.
 *  1  the map with you in it, the way you're going, the places you've kept, the cameras; Where to?
 *  2  places, areas, your own (the shoulder buttons)
 *  3  a place: the way there, how far, how long; Go
 * The line to follow is the game's own (its map and mini map draw it): this sets where it goes.
 */
interface Goal { id?: string; name: Text; x: number; z: number }

export default app((a: App) => withServices(a, s => pages(a, s)));

function pages(a: App, s: Services): PageDef {
  const { maps, taxi } = s;
  let tab = 0, kept: { to: Goal; way: Way | null } | null = null, here: readonly { x: number; z: number }[] = [];
  /** the sights, by their names, once they're near enough to have room */
  let sights: MapName[] | null = null;
  const names = () => (sights ??= s.places.landmarks.map(p => ({ x: p.x, z: p.z, text: p.name, far: 7000 })));
  /** The way to somewhere from here, by the streets, and what's left of it: looked for once, and again only when you're well off it (it's a few hundredths of a second's work). */
  function wayTo(to: Goal): { pts: readonly Spot[] | null; metres: number; minutes: number } {
    const you = s.world.you(), look = () => (kept = { to, way: s.roads.way(you, to, s.clock.hour) }).way;
    let w = kept?.to.x === to.x && kept.to.z === to.z && kept.way ? kept.way : look(), at = w && alongAt(w, you.x, you.z);
    if (at && at.off > 90 && s.roads.ready) { w = look(); at = w && alongAt(w, you.x, you.z); }
    if (!w || !at) { const r = maps.route(to); return { pts: null, metres: r.metres, minutes: r.minutes }; }
    return { pts: w.pts, metres: w.metres - at.m, minutes: w.secs * (1 - at.m / Math.max(1, w.metres)) / 60 };
  }
  const going = (): Goal | null => { const g = maps.going; return g && { x: g.x, z: g.z, name: s.places.landmarks.concat(s.places.areas).find(p => p.name.en === g.name)?.name ?? T(g.name, g.name) }; };

  const mine = () => maps.saved().map(r => ({ at: [r.place.x, r.place.z] as Spot, node: col({ w: 40, h: 40, r: 20, bg: 0xffffffff, shadow: true, align: "center", spread: "center", key: `pin-${r.place.id}`, name: r.place.name, on: () => open?.(r.place) }, icon("star", "#1f7f83", 24)) }));
  const camera = (at: { x: number; z: number }) => ({ at: [at.x, at.z] as Spot, node: col({ w: 28, h: 28, r: 14, bg: "#c9303a", align: "center", spread: "center" }, icon("camera", 0xffffffff, 17)) });
  let open: ((g: Goal) => void) | null = null;
  const main = new OnWay(a, s, { it: () => null, just: 1600, names, way: () => { const g = going(); return g && wayTo(g).pts; }, pins: () => {
    const g = going();
    return [...here.map(camera), ...mine(), ...(g ? [{ at: [g.x, g.z] as Spot, node: icon("pin", "bad", 40), foot: true }] : [])];
  } });

  const home: PageDef = {
    title: () => { const g = going(); return g ? join(T("To ", "إلى "), g.name) : both("Maps", "الخرائط"); },
    fixed: true, go: true,
    watch: () => [maps, streetsIn(s)],
    shown: page => { s.notices.seen("maps"); open = g => page.push(place(g)); main.start(page); const y = s.world.you(); here = countryMap(a, s).cameras(y.x, y.z, 6000); page.refresh(); },
    build: page => {
      const g = going(), r = g && wayTo(g);
      return col({ grow: 1, gap: 12 }, main.node({ grow: 1 }),
        r && row({ gap: 10 }, col({ grow: 1 }, big(minutesText(r.minutes), distanceText(r.metres))), stopIt(page)),
        !g && group(cell(both("The roads now", "حالة الطرق"), { lead: "car", more: true, on: () => page.push(roads) })));
    },
    action: page => ({ label: both("Where to?", "إلى أين؟"), on: () => page.push(places) }),
  };
  const stopIt = (page: Page) => row({ h: 50, r: 16, pad: [18, 0], bg: "well", name: both("Stop", "إيقاف"), key: "stop", on: () => { maps.stop(); kept = null; page.refresh(); } }, icon("close", "bad", 22));

  const places: PageDef = {
    title: both("Where to?", "إلى أين؟"),
    tabs: page => ({ names: [both("Places", "أماكن"), both("Areas", "مناطق"), both("Mine", "أماكني")], at: tab, go: i => { tab = i; page.refresh(); } }),
    watch: () => [maps],
    build: page => {
      const list = tab === 0 ? maps.landmarks(24) : tab === 1 ? maps.areas(30) : maps.saved();
      const rows = list.map((r, i) => cell(shortName(r.place.name), { key: `to-${r.place.id}`, first: !i && tab < 2, lead: icon(placeIcon(r.place), "accent"), note: distanceText(r.metres * 1.3), more: true, on: () => page.push(place(r.place)) }));
      return tab < 2 ? group(...rows) : col({ gap: 14 }, group(cell(both("Save where I am", "احفظ مكاني الآن"), { lead: "plus", key: "keep", first: true, on: () => { maps.keep(); } })), rows.length ? group(...rows) : note(both("The places you save are kept here", "الأماكن التي تحفظها تكون هنا"), { side: "center", pad: [20, 10] }));
    },
  };

  /** somewhere: the way there on a map, how far; Go */
  function place(p: Goal): PageDef {
    const map = new OnWay(a, s, { it: () => p, names, way: () => wayTo(p).pts, pins: () => [{ at: [p.x, p.z] as Spot, node: icon("pin", "bad", 40), foot: true }] });
    const saved = () => maps.saved().find(r => Math.hypot(r.place.x - p.x, r.place.z - p.z) < 5)?.place;
    return {
      title: p.name, fixed: true, go: true,
      watch: () => [maps, streetsIn(s)],
      shown: page => map.start(page),
      build: () => {
        const r = wayTo(p), k = saved();
        return col({ grow: 1, gap: 12 }, map.node({ grow: 1 }), row({ gap: 10 }, col({ grow: 1 }, big(minutesText(r.minutes), distanceText(r.metres))),
          row({ h: 50, r: 16, pad: [16, 0], gap: 8, bg: "well", /* (another thing once it's saved: A pressed again doesn't forget it) */ key: k ? "forget" : "save", name: k ? both("Forget it", "احذفه") : both("Save it", "احفظه"), on: () => { if (k) maps.forget(k.id); else maps.keep(p); } }, icon(k ? "check" : "star", k ? "good" : "accent", 24))));
      },
      action: page => ({ label: both("Go", "انطلق"), on: () => { maps.go(p); page.first(); } }),
      also: () => (taxi.state === "idle" ? { label: both("Taxi", "تاكسي"), on: () => a.open("taxi", p) } : null),
    };
  }

  const roads: PageDef = {
    title: both("The roads now", "حالة الطرق"), watch: () => [maps],
    build: page => col({ gap: 14 },
      group(...maps.roadsNow().map(r => row({ pad: [14, 0], gap: 10, h: 66 }, note(r.name, { ink: "ink", weight: 600, grow: 1, lines: 2 }), flag(r.text, (r.busy > 0.6 ? "bad" : r.busy > 0.3 ? "warn" : "good") as Tint)))),
      group(toggle(both("Camera alerts", "نبهني للكاميرات"), maps.warnings, on => { maps.warnings = on; page.refresh(); }, { lead: "camera" })),
      note("© OpenStreetMap contributors", { side: "center" })),
  };

  // (opened with somewhere: a car of yours, a place sent in a chat)
  const given = a.given as Partial<Goal> | undefined;
  if (given && typeof given === "object" && given.name && given.x !== undefined && given.z !== undefined) { const shown = home.shown!; let once = true; home.shown = page => { shown(page); if (once) { once = false; page.push(place(given as Goal)); } }; }
  return home;
}
