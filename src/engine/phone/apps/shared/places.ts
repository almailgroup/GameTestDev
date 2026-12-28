import type { Place } from "../../../../game/services/places";
import { both, type IconName, type Words } from "../../kit/index";

/** a kind of place, as an icon in a list */
export const placeIcon = (p: Pick<Place, "kind">): IconName => (p.kind === "saved" ? "star" : p.kind === "area" ? "home" : p.kind === "park" || p.kind === "desert" ? "sun" : p.kind === "tower" || p.kind === "border" ? "bank" : "pin");

/** its name in a list: without what's in brackets after it (which area it's in: how far it is says enough) */
export const shortName = (n: { en: string; ar: string }): Words => both(n.en.replace(/ *\(.*\)$/, ""), n.ar.replace(/ *\(.*\)$/, ""));
