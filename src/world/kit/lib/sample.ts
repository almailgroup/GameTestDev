import { Kit } from "../Kit";

/** One piece showing how the kit's used: a small kiosk with a lit sign, a lamp and a wall. */
export function sampleKiosk(k: Kit): void {
  k.box(0, 0, 0, 4, 2.8, 3, "#e6d8bd");
  k.box(0, 2.8, 0.2, 4.4, 0.15, 3.6, "#8a5a3c");
  k.lod(1);
  k.box(0, 0.9, 1.51, 2.2, 1.3, 0.06, "#7fb4c9", { night: 0.6, gloss: 0.8 });
  k.sign(0, 2.95, 1.75, 3.6, 0.7, { ar: "بقالة", en: "Baqala", style: "shop", bg: "#c8102e", fg: "#ffffff" });
  k.lod(2);
  k.cyl(3, 0, 1, 0.06, 3.2, "#5a6066");
  k.ball(3, 3.3, 1, 0.16, "#ffe2a8", { night: 1 });
  k.roof(-3.5, 0, 0, 2, 1.2, 2, "#b5523a");
  k.cyl(-3.5, 1.6, -3, 0.4, 2, "#f1f0ea", { axis: "x" });
  k.beam(-2, 0, 3, 2, 2, 3, 0.1, "#333");
  k.solid(0, 0, 4, 3, 0, 2.8);
}

export const CATALOG = { kiosk: sampleKiosk };
