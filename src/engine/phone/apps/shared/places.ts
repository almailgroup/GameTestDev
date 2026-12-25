import type { Place } from "../../../../game/services/places";
import type { IconName } from "../../kit/index";

/** a kind of place, as an icon in a list */
export const placeIcon = (p: Pick<Place, "kind">): IconName => (p.kind === "saved" ? "star" : p.kind === "area" ? "home" : p.kind === "park" || p.kind === "desert" ? "sun" : p.kind === "tower" || p.kind === "border" ? "bank" : "pin");
