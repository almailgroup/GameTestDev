/**
 * The map's icons: a small picture for each place, by its own name (the Kuwait Towers, Seif
 * Palace's clock tower…) or by its kind (a mall, a park, a desert camp). The drawings are
 * mapIconArt.ts's; each is drawn once into a bitmap at the screen's pixel density, the size asked
 * for, and stamped from then on: a pale halo and a thin dark outline round the whole of it, so it
 * reads on sand and on sea, and its shadow on the ground. The place picked and the one you're
 * going to are a little bigger, on a ringed disc.
 */
import { art, artFor, type Art, type Cmd } from "./mapIconArt";

const INK = "#2c2a35";
const RING = { picked: "#2f7df6", dest: "#f2b21f" };

interface Stamp { canvas: HTMLCanvasElement; w: number; h: number }
const stamps = new Map<string, Stamp>();

function trace(g: CanvasRenderingContext2D, d: readonly Cmd[]): void {
  g.beginPath();
  for (let i = 0; i < d.length;) {
    const n = (k: number) => d[i + k] as number;
    switch (d[i]) {
      case "M": g.moveTo(n(1), n(2)); i += 3; break;
      case "L": g.lineTo(n(1), n(2)); i += 3; break;
      case "Q": g.quadraticCurveTo(n(1), n(2), n(3), n(4)); i += 5; break;
      case "C": g.bezierCurveTo(n(1), n(2), n(3), n(4), n(5), n(6)); i += 7; break;
      case "E": g.moveTo(n(1) + n(3), n(2)); g.ellipse(n(1), n(2), n(3), n(4), 0, 0, Math.PI * 2); i += 5; break;
      default: g.closePath(); i += 1;
    }
  }
}

/** a drawing in a box `size` across with its top left at the origin */
function paint(g: CanvasRenderingContext2D, a: Art, size: number): void {
  const k = size / 100;
  // (the outline and the halo keep their width on the screen whatever the size, within reason)
  const edge = Math.min(2.4, Math.max(0.9, size * 0.034)) / k, halo = Math.min(2.6, Math.max(1, size * 0.04)) / k;
  g.save();
  g.scale(k, k);
  g.lineJoin = "round";
  if (a.shadow) { g.fillStyle = "rgba(24,22,34,0.26)"; g.beginPath(); g.ellipse(a.shadow[0], 91.5, a.shadow[1], 4.6, 0, 0, Math.PI * 2); g.fill(); }
  for (const [colour, grow] of [["rgba(255,255,255,0.92)", edge + halo], [INK, edge]] as const) {
    g.strokeStyle = colour;
    for (const p of a.parts) {
      if (p.flat) continue;
      g.lineCap = p.square ? "butt" : "round";
      g.lineWidth = (p.fill ? 0 : p.width ?? 0) + grow * 2;
      trace(g, p.d);
      g.stroke();
    }
  }
  for (const p of a.parts) {
    trace(g, p.d);
    if (p.fill) { g.fillStyle = p.fill; g.fill(); }
    if (p.line) { g.strokeStyle = p.line; g.lineWidth = p.width ?? 1.5; g.lineCap = p.square ? "butt" : "round"; g.stroke(); }
  }
  g.restore();
}

function stamp(name: string, a: Art, size: number, ring: "" | "picked" | "dest", dpr: number): Stamp {
  const key = `${name}|${size}|${ring}|${dpr}`;
  let s = stamps.get(key);
  if (s) return s;
  // (room round the box for the halo, and for the ring's disc)
  const pad = Math.ceil(size * (ring ? 0.24 : 0.1)) + 2, w = size + pad * 2;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.ceil(w * dpr);
  const g = canvas.getContext("2d")!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (ring) {
    g.fillStyle = "rgba(255,255,255,0.9)"; g.strokeStyle = RING[ring]; g.lineWidth = Math.max(2, size * 0.07);
    g.beginPath(); g.arc(w / 2, w / 2, size * 0.66, 0, Math.PI * 2); g.fill(); g.stroke();
  }
  g.translate(pad, pad);
  paint(g, a, size);
  // (a screen changed for one of another density: the old ones go)
  if (stamps.size > 600) stamps.clear();
  stamps.set(key, s = { canvas, w, h: w });
  return s;
}

/**
 * Draw the icon of a place centred at (x, y), about `size` CSS pixels tall: its own drawing (`id`:
 * a site's), else its kind's. The place picked, or the one you're going to, is a quarter bigger on
 * a ringed disc. Returns false if there's no drawing for it (nothing is drawn).
 */
export function drawPlaceIcon(g: CanvasRenderingContext2D, id: string, kind: string, x: number, y: number, size: number, state: { picked: boolean; dest: boolean }): boolean {
  const name = artFor(id, kind), a = name ? art(name) : null;
  if (!name || !a) return false;
  const ring = state.picked ? "picked" : state.dest ? "dest" : "";
  const dpr = Math.min(4, Math.max(1, Math.round((globalThis.devicePixelRatio || 1) * 4) / 4));
  const s = stamp(name, a, Math.max(8, Math.round(size * (ring ? 1.25 : 1))), ring, dpr);
  g.drawImage(s.canvas, x - s.w / 2, y - s.h / 2, s.w, s.h);
  return true;
}

/** the kinds of place with an icon of their own, and what to call each: for a legend (`like`: the place whose drawing stands for them) */
export function iconKinds(): { kind: string; label: string; like?: string }[] {
  return [
    { kind: "landmark", label: "Landmark", like: "towers" }, { kind: "tower", label: "Tower" }, { kind: "mosque", label: "Mosque" }, { kind: "museum", label: "Museum" },
    { kind: "heritage", label: "Old house" }, { kind: "ruins", label: "Ruins" }, { kind: "mall", label: "Mall" }, { kind: "market", label: "Souq" },
    { kind: "park", label: "Park" }, { kind: "sport", label: "Stadium" }, { kind: "coast", label: "Sea club" }, { kind: "ferry", label: "Ferry" },
    { kind: "island", label: "Island" }, { kind: "desert", label: "Desert camp" }, { kind: "oil", label: "Oil field" }, { kind: "farm", label: "Farms" },
    { kind: "port", label: "Port" }, { kind: "airport", label: "Airport" }, { kind: "border", label: "Border post" }, { kind: "roadside", label: "Fuel" }, { kind: "town", label: "Town" },
  ];
}
