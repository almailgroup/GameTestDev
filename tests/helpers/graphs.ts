/**
 * Small, static SVG charts for the suspension report (docs/suspension/*.svg): a grid of panels,
 * one per vehicle class, sharing a legend; lines, dashed lines, points and shaded reference bands,
 * with labelled axes. Light background, recessive grid, the series in fixed colours.
 */

export const COLOURS = {
  game: "#257de0",
  rear: "#00a383",
  before: "#f47230",
  band: "#8c8c8c",
  text: "#191919",
  muted: "#666666",
  grid: "#e6e6e6",
  axis: "#b3b3b3",
};

export type Pt = [number, number];
export interface Line { pts: Pt[]; colour: string; dash?: boolean; dots?: boolean; width?: number }
/** a shaded band between two curves (same x's), or a closed polygon */
export interface Band { lower?: Pt[]; upper?: Pt[]; polygon?: Pt[]; label?: string }
export interface Panel { title: string; lines: Line[]; bands: Band[]; x: [number, number]; y: [number, number]; notes?: string[]; marks?: { x: number; label: string }[] }
export interface LegendItem { label: string; colour: string; kind: "line" | "dash" | "band" | "dots" }
export interface Figure { title: string; subtitle: string; xLabel: string; yLabel: string; panels: Panel[]; legend: LegendItem[]; columns?: number }

const PW = 250, PH = 168, ML = 52, MR = 14, MT = 30, MB = 40;

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** round tick steps (1, 2, 5 × 10ⁿ) for a range */
export function ticks(lo: number, hi: number, n = 5): number[] {
  const span = hi - lo, raw = span / n, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => span / s <= n) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + 1e-9; v += step) out.push(Math.abs(v) < step * 1e-6 ? 0 : v);
  return out;
}

function fmt(v: number): string {
  const a = Math.abs(v);
  return a >= 100 || Number.isInteger(v) ? String(Math.round(v)) : a >= 10 ? v.toFixed(0) : a >= 1 ? v.toFixed(1).replace(/\.0$/, "") : v.toFixed(2).replace(/0$/, "");
}

export function figure(f: Figure): string {
  const cols = f.columns ?? 4, rows = Math.ceil((f.panels.length + 1) / cols);
  const cw = ML + PW + MR, ch = MT + PH + MB, head = 58;
  const W = cols * cw + 20, H = head + rows * ch + 10;
  const o: string[] = [];
  o.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="system-ui, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif">`);
  o.push(`<rect width="${W}" height="${H}" fill="#ffffff"/>`);
  o.push(`<text x="16" y="24" font-size="17" font-weight="600" fill="${COLOURS.text}">${esc(f.title)}</text>`);
  o.push(`<text x="16" y="44" font-size="12" fill="${COLOURS.muted}">${esc(f.subtitle)}</text>`);
  f.panels.forEach((p, k) => {
    const ox = 10 + (k % cols) * cw + ML, oy = head + Math.floor(k / cols) * ch + MT;
    o.push(panel(p, ox, oy, f.xLabel, f.yLabel, k % cols === 0));
  });
  // the legend in the next free cell
  const k = f.panels.length, lx = 10 + (k % cols) * cw + 24, ly = head + Math.floor(k / cols) * ch + MT + 6;
  o.push(`<text x="${lx}" y="${ly}" font-size="12" font-weight="600" fill="${COLOURS.text}">Key</text>`);
  f.legend.forEach((l, i) => {
    const y = ly + 22 + i * 22;
    if (l.kind === "band") o.push(`<rect x="${lx}" y="${y - 8}" width="26" height="12" fill="${COLOURS.band}" fill-opacity="0.22"/>`);
    else if (l.kind === "dots") o.push(`<circle cx="${lx + 13}" cy="${y - 2}" r="3.5" fill="${l.colour}"/>`);
    else o.push(`<line x1="${lx}" y1="${y - 2}" x2="${lx + 26}" y2="${y - 2}" stroke="${l.colour}" stroke-width="2" ${l.kind === "dash" ? 'stroke-dasharray="5 4"' : ""}/>`);
    o.push(`<text x="${lx + 34}" y="${y + 2}" font-size="12" fill="${COLOURS.text}">${esc(l.label)}</text>`);
  });
  o.push(`</svg>`);
  return o.join("\n");
}

function panel(p: Panel, ox: number, oy: number, xl: string, yl: string, first: boolean): string {
  const [x0, x1] = p.x, [y0, y1] = p.y;
  const X = (x: number) => ox + ((x - x0) / (x1 - x0)) * PW, Y = (y: number) => oy + PH - ((y - y0) / (y1 - y0)) * PH;
  const clip = `c${Math.round(ox)}_${Math.round(oy)}`;
  const o: string[] = [];
  o.push(`<defs><clipPath id="${clip}"><rect x="${ox}" y="${oy}" width="${PW}" height="${PH}"/></clipPath></defs>`);
  o.push(`<text x="${ox}" y="${oy - 10}" font-size="13" font-weight="600" fill="${COLOURS.text}">${esc(p.title)}</text>`);
  // grid and ticks
  for (const t of ticks(x0, x1)) {
    o.push(`<line x1="${X(t)}" y1="${oy}" x2="${X(t)}" y2="${oy + PH}" stroke="${COLOURS.grid}"/>`);
    o.push(`<text x="${X(t)}" y="${oy + PH + 14}" font-size="10.5" fill="${COLOURS.muted}" text-anchor="middle">${fmt(t)}</text>`);
  }
  for (const t of ticks(y0, y1)) {
    o.push(`<line x1="${ox}" y1="${Y(t)}" x2="${ox + PW}" y2="${Y(t)}" stroke="${COLOURS.grid}"/>`);
    o.push(`<text x="${ox - 6}" y="${Y(t) + 3.5}" font-size="10.5" fill="${COLOURS.muted}" text-anchor="end">${fmt(t)}</text>`);
  }
  // the zero lines a little stronger
  if (x0 < 0 && x1 > 0) o.push(`<line x1="${X(0)}" y1="${oy}" x2="${X(0)}" y2="${oy + PH}" stroke="${COLOURS.axis}"/>`);
  if (y0 < 0 && y1 > 0) o.push(`<line x1="${ox}" y1="${Y(0)}" x2="${ox + PW}" y2="${Y(0)}" stroke="${COLOURS.axis}"/>`);
  o.push(`<rect x="${ox}" y="${oy}" width="${PW}" height="${PH}" fill="none" stroke="${COLOURS.axis}"/>`);
  o.push(`<g clip-path="url(#${clip})">`);
  for (const b of p.bands) {
    const poly = b.polygon ?? [...b.upper!, ...[...b.lower!].reverse()];
    o.push(`<polygon points="${poly.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(" ")}" fill="${COLOURS.band}" fill-opacity="0.22" stroke="none"/>`);
  }
  for (const m of p.marks ?? []) {
    o.push(`<line x1="${X(m.x)}" y1="${oy}" x2="${X(m.x)}" y2="${oy + PH}" stroke="${COLOURS.muted}" stroke-dasharray="2 3"/>`);
    o.push(`<text x="${X(m.x) - 3}" y="${oy + 12}" font-size="10" fill="${COLOURS.muted}" text-anchor="end">${esc(m.label)}</text>`);
  }
  for (const l of p.lines) {
    if (l.dots) for (const [x, y] of l.pts) o.push(`<circle cx="${X(x).toFixed(1)}" cy="${Y(y).toFixed(1)}" r="2.2" fill="${l.colour}" fill-opacity="0.75"/>`);
    else o.push(`<polyline points="${l.pts.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(" ")}" fill="none" stroke="${l.colour}" stroke-width="${l.width ?? 2}" stroke-linejoin="round" ${l.dash ? 'stroke-dasharray="5 4"' : ""}/>`);
  }
  o.push(`</g>`);
  (p.notes ?? []).forEach((n, i) => o.push(`<text x="${ox + 6}" y="${oy + PH - 8 - i * 14}" font-size="10.5" fill="${COLOURS.text}">${esc(n)}</text>`));
  o.push(`<text x="${ox + PW / 2}" y="${oy + PH + 31}" font-size="11" fill="${COLOURS.muted}" text-anchor="middle">${esc(xl)}</text>`);
  if (first || true) o.push(`<text transform="translate(${ox - 38},${oy + PH / 2}) rotate(-90)" font-size="11" fill="${COLOURS.muted}" text-anchor="middle">${esc(yl)}</text>`);
  return o.join("\n");
}
