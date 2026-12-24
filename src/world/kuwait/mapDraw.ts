/**
 * The map screen's furniture and lettering, each a small drawing on its canvas: the sea's name set
 * along the water, the countries' names, the borders' dashed line, the compass, the scale bar, the
 * arrow that is you and the pin where you're going. (CSS pixels throughout; the caller has set the
 * canvas' pixel density.)
 */
import type { LabelBox } from "../real/places";

type Ctx = CanvasRenderingContext2D & { letterSpacing: string };

/** the map's colours (the ground's own are painted from these in MapScreen) */
export const MAP = {
  seaDeep: [24, 84, 134], seaMid: [44, 128, 172], seaShallow: [112, 192, 206],
  sand: [236, 221, 186], sandHigh: [222, 201, 160], beach: [246, 236, 208], abroad: [221, 214, 198], beyond: [225, 214, 190], built: [206, 190, 166],
  park: "rgba(158,205,134,0.92)", farm: "rgba(196,214,150,0.9)",
  ink: "#2c2a35", glass: "rgba(52,58,66,0.72)", glassLine: "rgba(232,236,240,0.32)",
} as const;
export const rgb = (c: readonly number[]) => `rgb(${c[0]},${c[1]},${c[2]})`;

/** is this a body of water's name (the others are countries')? */
export const isSea = (name: string): boolean => /\b(gulf|sea|bay|ocean)\b/i.test(name);

/** where each letter of the sea's name goes, and its turn: along an arc of a big circle, its middle at (x, y), the whole of it turned by `tilt`; `stacked`: a word a line, for narrow water */
export function seaLetters(name: string, x: number, y: number, size: number, tilt: number, stacked = false): { ch: string; x: number; y: number; turn: number }[] {
  const words = name.split(" ");
  if (stacked && words.length > 1) return words.flatMap((w, k) => { const d = (k - (words.length - 1) / 2) * size * 1.5; return seaLetters(w, x - d * Math.sin(tilt), y + d * Math.cos(tilt), size, tilt); });
  const letters = [...name.toUpperCase()], step = size * 1.02, R = size * 24.8, total = (letters.length - 1) * step;
  return letters.map((ch, k) => {
    const a = (k * step - total / 2) / R, lx = Math.sin(a) * R, ly = (1 - Math.cos(a)) * R;
    return { ch, x: x + lx * Math.cos(tilt) - ly * Math.sin(tilt), y: y + lx * Math.sin(tilt) + ly * Math.cos(tilt), turn: a + tilt };
  }).filter(l => l.ch !== " ");
}

/**
 * The sea's name: pale blue italic letters set wide along a gentle curve, middle at (x, y). Each
 * letter is turned to the curve. Returns the boxes it covers (one for every few letters: the name's
 * long and bowed, and a place may show in its crook).
 */
export function seaName(g: Ctx, name: string, x: number, y: number, size = 21, tilt = -0.2, stacked = false): LabelBox[] {
  g.save();
  g.font = `italic 600 ${size}px Georgia, "Times New Roman", serif`;
  g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
  const boxes: LabelBox[] = [];
  seaLetters(name, x, y, size, tilt, stacked).forEach(({ ch, x: px, y: py, turn }, k) => {
    const last = boxes[boxes.length - 1];
    if (last && k % 3) { last.x0 = Math.min(last.x0, px - size * 0.7); last.x1 = Math.max(last.x1, px + size * 0.7); last.y0 = Math.min(last.y0, py - size * 0.8); last.y1 = Math.max(last.y1, py + size * 0.8); }
    else boxes.push({ x0: px - size * 0.7, y0: py - size * 0.8, x1: px + size * 0.7, y1: py + size * 0.8 });
    g.save();
    g.translate(px, py);
    g.rotate(turn);
    g.lineWidth = Math.min(3, size / 6); g.strokeStyle = "rgba(14,58,100,0.55)";
    g.strokeText(ch, 0, 0);
    g.fillStyle = "rgba(206,232,248,0.96)";
    g.fillText(ch, 0, 0);
    g.restore();
  });
  g.restore();
  return boxes;
}

/** A country's name, quiet and spaced wide: this country's a little larger and darker than its neighbours'. */
export function countryName(g: Ctx, name: string, x: number, y: number, own: boolean): LabelBox {
  const size = own ? 19 : 14;
  g.save();
  g.font = `${own ? 700 : 600} ${size}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  g.letterSpacing = own ? "7px" : "5px";
  g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
  g.lineWidth = 3; g.strokeStyle = own ? "rgba(255,250,236,0.7)" : "rgba(255,252,244,0.5)";
  g.strokeText(name, x, y);
  g.fillStyle = own ? "rgba(112,84,46,0.78)" : "rgba(128,112,90,0.62)";
  g.fillText(name, x, y);
  const w = g.measureText(name).width;
  g.restore();
  return { x0: x - w / 2, y0: y - size * 0.7, x1: x + w / 2, y1: y + size * 0.7 };
}

/** The land borders: a soft band of colour under a fine dash-and-dot line. */
export function borders(g: CanvasRenderingContext2D, lines: readonly (readonly [number, number][])[], at: (x: number, z: number) => [number, number]): void {
  const line = (pts: readonly [number, number][]) => { g.beginPath(); pts.forEach(([x, z], k) => { const [sx, sy] = at(x, z); if (k) g.lineTo(sx, sy); else g.moveTo(sx, sy); }); g.stroke(); };
  g.save();
  g.lineJoin = "round"; g.lineCap = "round";
  g.strokeStyle = "rgba(176,120,150,0.2)"; g.lineWidth = 7;
  for (const b of lines) line(b);
  g.lineCap = "butt";
  g.strokeStyle = "rgba(108,70,96,0.82)"; g.lineWidth = 1.3; g.setLineDash([9, 4, 2, 4]);
  for (const b of lines) line(b);
  g.setLineDash([]);
  g.restore();
}

/** The compass: north is up. A glass disc, a needle red to the north, an N over it. */
export function compass(g: CanvasRenderingContext2D, x: number, y: number, r = 21): void {
  g.save();
  g.translate(x, y);
  g.fillStyle = MAP.glass; g.strokeStyle = MAP.glassLine; g.lineWidth = 1.2;
  g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill(); g.stroke();
  g.strokeStyle = "rgba(255,255,255,0.5)"; g.lineWidth = 1.2;
  for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, r0 = r - (k % 2 ? 3 : 5); g.beginPath(); g.moveTo(Math.sin(a) * r0, -Math.cos(a) * r0); g.lineTo(Math.sin(a) * (r - 1), -Math.cos(a) * (r - 1)); g.stroke(); }
  g.fillStyle = "#e5483d"; g.beginPath(); g.moveTo(0, -r + 12); g.lineTo(4.6, 2); g.lineTo(-4.6, 2); g.closePath(); g.fill();
  g.fillStyle = "#eef1f4"; g.beginPath(); g.moveTo(0, r - 6); g.lineTo(4.6, 2); g.lineTo(-4.6, 2); g.closePath(); g.fill();
  g.fillStyle = "#fff"; g.font = "700 9px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText("N", 0, -r + 6.5);
  g.restore();
}

/** The scale bar: a length in two tones with its words over it, on a pill of glass; its left end at (x, y). */
export function scaleBar(g: CanvasRenderingContext2D, x: number, y: number, bar: number, label: string): void {
  g.save();
  g.font = "600 11.5px system-ui, sans-serif";
  const w = Math.max(bar, g.measureText(label).width) + 20;
  g.fillStyle = MAP.glass; g.strokeStyle = MAP.glassLine; g.lineWidth = 1;
  g.beginPath(); g.roundRect(x - 10, y - 26, w, 38, 10); g.fill(); g.stroke();
  g.fillStyle = "#fff"; g.textAlign = "left"; g.textBaseline = "middle";
  g.fillText(label, x, y - 13);
  g.fillStyle = "rgba(255,255,255,0.95)"; g.fillRect(x, y, bar, 4);
  g.fillStyle = "rgba(30,34,40,0.9)"; g.fillRect(x + bar / 4, y + 0.8, bar / 4, 2.4); g.fillRect(x + bar * 3 / 4, y + 0.8, bar / 4 - 0.8, 2.4);
  g.fillStyle = "rgba(255,255,255,0.95)"; g.fillRect(x - 0.6, y - 3, 1.6, 7); g.fillRect(x + bar - 1, y - 3, 1.6, 7);
  g.restore();
}

/** You: a blue arrow on a white disc with a soft blue glow round it, so it's found at any zoom and over anything; `turn` radians clockwise from north. */
export function youArrow(g: CanvasRenderingContext2D, x: number, y: number, turn: number): void {
  g.save();
  g.translate(x, y);
  g.fillStyle = "rgba(47,125,246,0.24)";
  g.beginPath(); g.arc(0, 0, 20, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#fff"; g.strokeStyle = "#2f7df6"; g.lineWidth = 1.8;
  g.beginPath(); g.arc(0, 0, 13, 0, Math.PI * 2); g.fill(); g.stroke();
  g.rotate(turn);
  g.lineJoin = "round";
  g.fillStyle = "#2f7df6";
  g.beginPath(); g.moveTo(0, -9.5); g.lineTo(7, 7); g.lineTo(0, 3.2); g.lineTo(-7, 7); g.closePath(); g.fill();
  g.restore();
}

/** A view's spot, and which way it looks: a wedge of light `R` long towards `a` */
export function viewSpot(g: CanvasRenderingContext2D, x: number, y: number, a: number, R: number): void {
  const glow = g.createRadialGradient(x, y, 4, x, y, R);
  glow.addColorStop(0, "rgba(47,125,246,0.6)"); glow.addColorStop(1, "rgba(47,125,246,0)");
  g.fillStyle = glow;
  g.beginPath(); g.moveTo(x, y); g.arc(x, y, R, a - 0.45, a + 0.45); g.closePath(); g.fill();
  g.fillStyle = "#2f7df6"; g.strokeStyle = "#fff"; g.lineWidth = 2.5;
  g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.fill(); g.stroke();
}

/** Where you're going: a gold pin standing on the spot. */
export function destPin(g: CanvasRenderingContext2D, x: number, y: number): void {
  g.save();
  g.translate(x, y);
  g.fillStyle = "rgba(24,22,34,0.28)"; g.beginPath(); g.ellipse(0, 0, 6, 2.6, 0, 0, Math.PI * 2); g.fill();
  g.lineJoin = "round";
  g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-3, -8, -10, -11, -10, -18); g.arc(0, -18, 10, Math.PI, 0); g.bezierCurveTo(10, -11, 3, -8, 0, 0); g.closePath();
  g.strokeStyle = "#fff"; g.lineWidth = 3.4; g.stroke();
  g.fillStyle = "#f2b21f"; g.fill();
  g.strokeStyle = MAP.ink; g.lineWidth = 1.1; g.stroke();
  g.fillStyle = "#fff"; g.beginPath(); g.arc(0, -18, 3.8, 0, Math.PI * 2); g.fill();
  g.restore();
}

/** The credit, small, its right end at `right` and its middle at `y`. */
export function credit(g: CanvasRenderingContext2D, text: string, right: number, y: number): LabelBox {
  g.save();
  g.font = "500 10.5px system-ui, sans-serif";
  const w = g.measureText(text).width;
  g.fillStyle = "rgba(255,255,255,0.62)";
  g.beginPath(); g.roundRect(right - w - 12, y - 8.5, w + 12, 17, 5); g.fill();
  g.fillStyle = "#3a3f47"; g.textAlign = "left"; g.textBaseline = "middle";
  g.fillText(text, right - w - 6, y + 0.5);
  g.restore();
  return { x0: right - w - 14, y0: y - 10, x1: right, y1: y + 10 };
}
