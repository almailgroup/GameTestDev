/** The terminal's screens: departures, arrivals, each gate's, each belt's, each check-in row's, drawn anew when their flights change, one at a time. */
import * as THREE from "three";
import type { Hall, Screen } from "./draft";
import { clock, GATES_HERE, SAYS, type Flight, type Flights } from "./flights";
import { flat, hang, planeIcon, write } from "./signs";

type G = CanvasRenderingContext2D;
const W = 1024, H = 512;
interface Page { canvas: HTMLCanvasElement; g: G; tex: THREE.CanvasTexture; mat: THREE.MeshBasicMaterial; drawn: string }

/** the check-in rows' airlines, by row (six) */
const ROWS: [string, string, string][] = [["KW", "#2f86c9", "Row 1"], ["KW", "#2f86c9", "Row 2"], ["EM", "#c8322b", "Row 3"], ["QT", "#8a2050", "Row 4"], ["SD", "#2c8a5a", "Row 5"], ["ET", "#c9a552", "Row 6"]];

export class Boards {
  readonly pages: Record<"dep" | "arr" | "small", Page>;
  private todo: (() => void)[] = [];
  constructor(phone: boolean) {
    const page = (k = 1): Page => {
      const canvas = document.createElement("canvas"); canvas.width = W * k; canvas.height = H * k;
      const g = canvas.getContext("2d")!, tex = new THREE.CanvasTexture(canvas); g.scale(k, k); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = phone ? 2 : 8;
      return { canvas, g, tex, mat: new THREE.MeshBasicMaterial({ map: tex, color: 0xe6e6e6 }), drawn: "" };
    };
    this.pages = { dep: page(), arr: page(), small: page() };
  }
  /** which part of the small screens' page a gate, a belt or a row has */
  private static part(s: Screen): [number, number, number, number] {
    if (s.board === "belt") return [((s.n ?? 1) - 1) * 256, 256, 256, 160];
    if ((s.n ?? 0) > 100) return [((s.n! - 101) % 4) * 256, s.n! > 104 ? 464 : 416, 256, 48];
    return [Math.max(0, GATES_HERE.indexOf((s.n ?? 29) as 29)) * 256, 0, 256, 128];
  }
  meshes(screens: readonly Screen[], turn: (u: number, v: number) => readonly [number, number]): { hall: Hall; mesh: THREE.Mesh }[] {
    const by = new Map<string, { hall: Hall; page: Page; pos: number[]; uv: number[]; idx: number[] }>();
    for (const s of screens) {
      const which = s.board === "dep" || s.board === "arr" ? s.board : "small", key = `${s.hall}|${which}`; let o = by.get(key); if (!o) by.set(key, o = { hall: s.hall, page: this.pages[which], pos: [], uv: [], idx: [] });
      const [x, y, w, h] = which === "small" ? Boards.part(s) : [0, 0, W, H];
      hang(o, s, [x / W, 1 - (y + h) / H, (x + w) / W, 1 - y / H], 0.05);
    }
    return [...by.values()].map(o => { const mesh = new THREE.Mesh(flat(o, turn), o.page.mat); mesh.name = `airport screens ${o.hall}`; return { hall: o.hall, mesh }; });
  }
  /** a frame: whatever's changed, one page of it */
  update(f: Flights, minute: number): void {
    if (!this.todo.length) {
      const v = `${f.version}`;
      if (this.pages.dep.drawn !== v) { this.pages.dep.drawn = v; this.todo.push(() => this.list(this.pages.dep, f.departures, true, minute)); }
      if (this.pages.arr.drawn !== v) { this.pages.arr.drawn = v; this.todo.push(() => this.list(this.pages.arr, f.arrivals, false, minute)); }
      if (this.pages.small.drawn !== v) { this.pages.small.drawn = v; this.todo.push(() => this.small(f)); }
    }
    this.todo.shift()?.();
  }
  private list(p: Page, l: readonly Flight[], dep: boolean, minute: number): void {
    const { g } = p, rows = 11, y0 = 84, rh = (H - y0 - 4) / rows;
    g.fillStyle = "#0b1518"; g.fillRect(0, 0, W, H); g.fillStyle = dep ? "#134b55" : "#4a2b22"; g.fillRect(0, 0, W, 50);
    g.fillStyle = "#f2b83c"; planeIcon(g, 34, 25, 42, dep ? -1 : 1); g.fillStyle = "#fbf8f0"; write(g, dep ? "Departures" : "Arrivals", 66, 26, 300, 32, false, "left"); write(g, dep ? "المغادرون" : "القادمون", W - 120, 25, 300, 32, true, "right"); write(g, clock(minute), W - 14, 26, 100, 30, false, "right", 500);
    g.fillStyle = "#7f9497"; for (const [t, x] of [["Time", 14], ["Flight", 96], ["To", 232], [dep ? "Gate" : "Belt", 640], ["Status", 712]] as const) write(g, t === "To" && !dep ? "From" : t, x, 67, 120, 17, false, "left", 500);
    for (const [k, f] of l.slice(0, rows).entries()) {
      const y = y0 + rh * k, m = y + rh / 2, s = SAYS[f.state];
      if (k % 2 === 0) { g.fillStyle = "#132327"; g.fillRect(0, y, W, rh); }
      g.fillStyle = "#f2d27a"; write(g, clock(f.at), 14, m, 74, 24, false, "left", 600); g.fillStyle = f.colour; g.fillRect(96, y + 7, 7, rh - 14); g.fillStyle = "#eef3f2"; write(g, f.code, 110, m, 110, 22, false, "left", 500);
      write(g, f.city.en, 232, m, 190, 23, false, "left"); write(g, f.city.ar, 622, m - 1, 180, 24, true, "right"); g.fillStyle = "#f2d27a"; write(g, String(dep ? f.gate : f.belt), 662, m, 50, 25, false, "center", 700);
      g.fillStyle = s[2]; write(g, s[0], 712, m, 158, 21, false, "left"); write(g, s[1], W - 12, m - 1, 136, 21, true, "right");
    }
    p.tex.needsUpdate = true;
  }
  private small(f: Flights): void {
    const p = this.pages.small, { g } = p;
    g.fillStyle = "#0b1518"; g.fillRect(0, 0, W, H);
    for (const [k, n] of GATES_HERE.entries()) {
      const x = k * 256, q = f.departures.find(e => e.gate === n && e.plane && e.state !== "departed") ?? null, a = q ? null : f.arrivals.find(e => e.gate === n && e.plane);
      g.fillStyle = "#134b55"; g.fillRect(x, 0, 256, 30); g.fillStyle = "#f2b83c"; write(g, String(n), x + 24, 16, 40, 26, false, "center", 800); g.fillStyle = "#fbf8f0"; write(g, `Gate ${n}`, x + 46, 16, 90, 18, false, "left"); write(g, `بوابة ${n}`, x + 248, 15, 90, 18, true, "right");
      const e = q ?? a; if (!e) { g.fillStyle = "#7f9497"; write(g, "Next flight shortly", x + 128, 70, 230, 20, false, "center", 500); write(g, "الرحلة القادمة قريبا", x + 128, 98, 230, 20, true, "center"); continue; }
      const s = SAYS[e.state]; g.fillStyle = e.colour; g.fillRect(x + 8, 40, 6, 44); g.fillStyle = "#eef3f2"; write(g, e.city.en, x + 22, 52, 130, 24, false, "left"); write(g, e.city.ar, x + 248, 51, 96, 24, true, "right"); g.fillStyle = "#f2d27a"; write(g, `${e.code}   ${clock(e.at)}`, x + 22, 76, 140, 17, false, "left", 500); if (e.craft) { g.fillStyle = "#9fb6b8"; write(g, e.craft, x + 248, 76, 84, 15, false, "right", 500); }
      g.fillStyle = s[2]; g.fillRect(x, 98, 256, 30); g.fillStyle = "#0b1518"; write(g, s[0], x + 10, 114, 130, 20, false, "left", 700); write(g, s[1], x + 246, 113, 110, 20, true, "right");
    }
    for (let n = 1; n <= 3; n++) {
      const x = (n - 1) * 256, y = 256, l = f.arrivals.filter(e => e.belt === n && (e.state === "bags" || e.state === "landed" || !e.plane)).sort((a, b) => Number(!!b.plane) - Number(!!a.plane)).slice(0, 3);
      g.fillStyle = "#4a2b22"; g.fillRect(x, y, 256, 40); g.fillStyle = "#f2b83c"; write(g, String(n), x + 26, y + 21, 40, 36, false, "center", 800); g.fillStyle = "#fbf8f0"; write(g, "Belt", x + 54, y + 21, 80, 22, false, "left"); write(g, "الحزام", x + 248, y + 20, 90, 22, true, "right");
      for (const [k, e] of l.entries()) { const m = y + 60 + k * 36; g.fillStyle = e.colour; g.fillRect(x + 8, m - 12, 5, 24); g.fillStyle = "#eef3f2"; write(g, e.code, x + 20, m, 80, 18, false, "left", 600); write(g, e.city.en, x + 104, m, 80, 17, false, "left", 500); write(g, e.city.ar, x + 250, m, 62, 17, true, "right"); }
    }
    for (const [k, r] of ROWS.entries()) { const x = (k % 4) * 256, y = k > 3 ? 464 : 416; g.fillStyle = r[1]; g.fillRect(x, y, 256, 48); g.fillStyle = "#ffffff"; planeIcon(g, x + 26, y + 24, 36, -1); write(g, r[0], x + 52, y + 25, 50, 28, false, "left", 700); write(g, "تسجيل السفر", x + 248, y + 23, 130, 21, true, "right"); }
    p.tex.needsUpdate = true;
  }
  dispose(): void { for (const p of Object.values(this.pages)) { p.tex.dispose(); p.mat.dispose(); } }
}
