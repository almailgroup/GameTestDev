/** What builds each part of Al-Bariq (sites.ts's areas), for the table in siteBuilders.ts. */
import { flightLine, hangar, shades, shelters } from "./flight";
import { barracks, gate, homes, works } from "./homes";
import { BATTERY, HANGARS } from "./layout";
import { builders } from "./sites";
import { battery, beds, rifles, weapons } from "./store";
import { fuel } from "./flight";

export const BASE_BUILDERS = builders({
  "airbase": (k, c, at) => gate(k, c.life, at), "airbase-barracks": (k, c, at) => barracks(k, c.life, at), "airbase-homes": (k, c, at) => homes(k, c.life, at), "airbase-works": (k, c, at) => works(k, c.life, at),
  "airbase-tower": (k, c, at) => flightLine(k, c.life, at), "airbase-fuel": (k, c, at) => fuel(k, c.life, at), "airbase-shades": (k, c, at) => shades(k, c.life, at),
  // (a hangar's front is on the plan's line, facing the apron: its steps come one at a time, each put where it stands)
  "airbase-hangars": function* (k, c, at) { for (const h of HANGARS) { let more = true; const s = hangar(k, c.life, h, h.name === "N1"); while (more) { at(h.u, h.v, Math.PI, () => { more = !s.next().done; }); yield; } } },
  "airbase-shelters-e": function* (k, c, at) { yield* shelters(k, c.life, at, [0, 1, 2, 3, 7, 8, 9]); beds(k, at, b => b.u < 0 && b.u > -1045); }, "airbase-shelters-w": function* (k, c, at) { yield* shelters(k, c.life, at, [4, 5, 6, 10, 11]); beds(k, at, b => b.u < -1045); },
  "airbase-rifles": (k, c, at) => rifles(k, c.life, at), "airbase-store": (k, c, at) => weapons(k, c.life, at),
  ...Object.fromEntries(BATTERY.map(b => [`airbase-${b.name.toLowerCase()}`, (k, c, at) => battery(k, c.life, at, b.name)] as [string, Parameters<typeof builders>[0][string]])),
});
