import * as THREE from "three";
import type { SpeedUnit } from "../../engine/core/options";
import { FULL, type Cue, type Strip } from "../../engine/flight/pilot";

/**
 * The flight deck's screens, drawn on one picture a few times a second: the horizon with the speed and height tapes
 * beside it, the map with the coast and the runways, the engines with the flaps and gear under them, the
 * autopilot's strip along the glareshield, a small spare horizon and the clock. Drawn only while somebody's looking at them.
 */
export interface Told {
  pitch: number; roll: number; /** degrees */ heading: number; track: number; /** m/s */ cas: number; tas: number; mach: number; /** m */ height: number; above: number; /** m/s */ climb: number;
  /** 0 … 1 each */ engines: number; lever: number; reverse: boolean; gear: number; flapDeg: number; spoilers: number;
  slow: number; fast: number; want: number | null; unit: SpeedUnit; x: number; z: number;
  /** the hour, 0 … 24 */ hour: number;
  pilot: string; /** what it's holding */ hold: { speed: number; heading: number; height: number } | null;
  /** the runway it's lined up with */ guide: Cue | null;
}
/** the picture, and where each screen is on it (px) */
export const SHEET = { w: 1024, h: 576 } as const;
export const SCREENS = { flight: [0, 0, 352, 352], map: [352, 0, 352, 352], engines: [704, 0, 320, 352], strip: [0, 356, 1024, 88], spare: [0, 448, 124, 124], clock: [128, 448, 124, 124] } as const;
const D = Math.PI / 180, SKY = "#1f6fc4", LAND = "#7a4a1c", WHITE = "#f2f5f7", GREEN = "#4ee07a", CYAN = "#4fd4ee", MAGENTA = "#ee6fe0", AMBER = "#ffb02e", RED = "#ff4a3d", DARK = "#05070a";
const clamp = THREE.MathUtils.clamp, font = (px: number, w = 600) => `${w} ${px}px "Segoe UI", Roboto, Arial, sans-serif`;

export class Displays {
  readonly canvas = document.createElement("canvas");
  readonly texture: THREE.CanvasTexture;
  private readonly g: CanvasRenderingContext2D;
  private chart: HTMLCanvasElement | null = null;
  private turn = 0; private t = 0;

  constructor(private readonly strips: readonly Strip[], private readonly land: { heightAt(x: number, z: number): number; x0: number; z0: number; x1: number; z1: number }, private readonly o: { engines: number; /** the picture's size against SHEET */ fine: number } = { engines: 3, fine: 1 }) {
    this.canvas.width = SHEET.w * o.fine; this.canvas.height = SHEET.h * o.fine; this.g = this.canvas.getContext("2d")!; this.g.scale(o.fine, o.fine); this.g.fillStyle = "#000"; this.g.fillRect(0, 0, SHEET.w, SHEET.h);
    this.texture = new THREE.CanvasTexture(this.canvas); this.texture.colorSpace = THREE.SRGBColorSpace; this.texture.anisotropy = 4; this.texture.generateMipmaps = false; this.texture.minFilter = THREE.LinearFilter;
  }
  /** The country as its chart shows it: land, sea and shallow, made once. */
  private charted(): HTMLCanvasElement {
    if (this.chart) return this.chart;
    const c = this.chart = document.createElement("canvas"), l = this.land; c.width = 720; c.height = Math.round(720 * (l.z1 - l.z0) / (l.x1 - l.x0));
    const g = c.getContext("2d")!, p = g.createImageData(c.width, c.height);
    for (let j = 0, o = 0; j < c.height; j++) for (let i = 0; i < c.width; i++, o += 4) { const h = l.heightAt(l.x0 + (i + 0.5) / c.width * (l.x1 - l.x0), l.z0 + (j + 0.5) / c.height * (l.z1 - l.z0)), sea = h < 0.12, k = Math.min(1, h / 260); p.data[o] = sea ? 6 : 34 + 50 * k; p.data[o + 1] = sea ? 26 : 44 + 34 * k; p.data[o + 2] = sea ? 46 : 26 + 8 * k; p.data[o + 3] = 255; }
    g.putImageData(p, 0, 0); return c;
  }

  /** Every frame it's in sight; drawn about twelve times a second, the horizon each time and the others by turns. */
  update(dt: number, s: Told): void {
    if ((this.t -= dt) > 0) return; this.t = this.o.fine < 1 ? 0.1 : 1 / 13;
    this.flight(s); this.turn = (this.turn + 1) % 4; if (this.turn === 0) this.map(s); else if (this.turn === 1) this.engines(s); else if (this.turn === 2) this.strip(s); else { this.spare(s); this.clock(s); }
    this.texture.needsUpdate = true;
  }
  private box(r: readonly [number, number, number, number], f: (g: CanvasRenderingContext2D, w: number, h: number) => void): void {
    const g = this.g; g.save(); g.translate(r[0], r[1]); g.beginPath(); g.rect(0, 0, r[2], r[3]); g.clip(); g.fillStyle = DARK; g.fillRect(0, 0, r[2], r[3]); g.textBaseline = "middle"; f(g, r[2], r[3]); g.restore();
  }

  private flight(s: Told): void {
    this.box(SCREENS.flight, (g, W) => {
      const cx = 168, cy = 158, per = 6.4, R = 104;
      // the horizon
      g.save(); g.beginPath(); g.roundRect(cx - 92, cy - R, 184, R * 2, 18); g.clip();
      g.translate(cx, cy); g.rotate(-s.roll); g.translate(0, s.pitch / D * per);
      g.fillStyle = SKY; g.fillRect(-300, -700, 600, 700); g.fillStyle = LAND; g.fillRect(-300, 0, 600, 700); g.strokeStyle = WHITE; g.lineWidth = 2.5; g.beginPath(); g.moveTo(-300, 0); g.lineTo(300, 0); g.stroke();
      g.lineWidth = 1.8; g.font = font(13); g.fillStyle = WHITE; g.textAlign = "center";
      for (let p = -30; p <= 30; p += 2.5) { if (!p || Math.abs(p - s.pitch / D) > 17) continue; const w = p % 10 === 0 ? 40 : p % 5 === 0 ? 22 : 10; g.beginPath(); g.moveTo(-w, -p * per); g.lineTo(w, -p * per); g.stroke(); if (p % 10 === 0) { g.fillText(String(Math.abs(p)), -w - 13, -p * per); g.fillText(String(Math.abs(p)), w + 13, -p * per); } }
      g.restore();
      // the bank's scale and its pointer
      g.save(); g.translate(cx, cy); g.strokeStyle = WHITE; g.lineWidth = 2; for (const a of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) { g.save(); g.rotate(a * D); g.beginPath(); g.moveTo(0, -R + 3); g.lineTo(0, -R + (a % 30 === 0 ? 14 : 9)); g.stroke(); g.restore(); }
      g.rotate(-s.roll); g.fillStyle = WHITE; g.beginPath(); g.moveTo(0, -R + 15); g.lineTo(-7, -R + 27); g.lineTo(7, -R + 27); g.fill(); g.restore();
      // the plane itself
      g.strokeStyle = "#000"; g.lineWidth = 8; const wing = () => { g.beginPath(); g.moveTo(cx - 62, cy); g.lineTo(cx - 26, cy); g.lineTo(cx - 26, cy + 9); g.moveTo(cx + 62, cy); g.lineTo(cx + 26, cy); g.lineTo(cx + 26, cy + 9); g.stroke(); }; wing(); g.strokeStyle = WHITE; g.lineWidth = 3.5; wing(); g.fillStyle = WHITE; g.fillRect(cx - 3.5, cy - 3.5, 7, 7);
      // the speed: a tape, the slow and the fast ends of it red
      const k = s.unit === "mph" ? 2.236936 : 3.6, v = s.cas * k, step = 20, gap = 26, tape = (x: number, w: number, side: number, val: number, st: number, name: (n: number) => string) => {
        g.save(); g.beginPath(); g.rect(x, cy - R, w, R * 2); g.clip(); g.fillStyle = "rgba(120,130,140,.3)"; g.fillRect(x, cy - R, w, R * 2); g.strokeStyle = WHITE; g.fillStyle = WHITE; g.lineWidth = 1.6; g.font = font(14); g.textAlign = side > 0 ? "right" : "left";
        for (let n = Math.floor((val - st * 5) / st) * st; n <= val + st * 5; n += st) { if (n < 0) continue; const y = cy - (n - val) / st * gap, e = side > 0 ? x + w : x; g.beginPath(); g.moveTo(e, y); g.lineTo(e - side * 8, y); g.stroke(); if (Math.round(n / st) % 2 === 0) g.fillText(name(n), e - side * 12, y); }
        g.restore();
      };
      tape(6, 56, 1, v, step, n => String(n)); const y = (u: number) => clamp(cy - (u * k - v) / step * gap, cy - R, cy + R);
      g.fillStyle = RED; const a = y(s.slow), b = y(s.fast); if (a < cy + R) g.fillRect(56, a, 6, cy + R - a); if (b > cy - R) g.fillRect(56, cy - R, 6, b - cy + R);
      if (s.want !== null) { const w = y(s.want); g.fillStyle = MAGENTA; g.beginPath(); g.moveTo(62, w); g.lineTo(74, w - 7); g.lineTo(74, w + 7); g.fill(); }
      const val = (x: number, w: number, t: string, px: number) => { g.fillStyle = "#000"; g.strokeStyle = WHITE; g.lineWidth = 1.8; g.beginPath(); g.rect(x, cy - 15, w, 30); g.fill(); g.stroke(); g.fillStyle = WHITE; g.font = font(px, 700); g.textAlign = "center"; g.fillText(t, x + w / 2, cy + 1); };
      val(3, 52, String(Math.round(v)), 20);
      tape(272, 58, -1, s.height, 50, n => String(n)); val(278, 66, String(Math.round(s.height)), 18);
      // the climb
      g.strokeStyle = "rgba(255,255,255,.5)"; g.lineWidth = 1.2; g.fillStyle = WHITE; for (const c of [-20, -10, -5, 0, 5, 10, 20]) { const q = cy - Math.sign(c) * Math.sqrt(Math.abs(c) / 20) * 92; g.beginPath(); g.moveTo(335, q); g.lineTo(341, q); g.stroke(); }
      const c = clamp(s.climb, -20, 20), q = cy - Math.sign(c) * Math.sqrt(Math.abs(c) / 20) * 92; g.strokeStyle = GREEN; g.lineWidth = 3; g.beginPath(); g.moveTo(352, cy); g.lineTo(336, q); g.stroke();
      // over the ground, near it
      g.textAlign = "center"; if (s.above < 750) { g.fillStyle = s.above < 60 ? AMBER : GREEN; g.font = font(18, 700); g.fillText(String(Math.round(s.above)), cx, cy + R - 16); }
      // down to the runway: the landing cross, as the display outside has it (FlightHud.ts)
      if (s.guide) {
        const gx = cx + clamp(-s.guide.right / FULL.right, -1, 1) * 62, gy = cy + clamp(s.guide.over / FULL.over, -1, 1) * 72;
        g.fillStyle = "rgba(255,255,255,.75)"; for (const d of [-62, -31, 31, 62]) { g.beginPath(); g.arc(cx + d, cy, 2.4, 0, 7); g.fill(); } for (const d of [-72, -36, 36, 72]) { g.beginPath(); g.arc(cx, cy + d, 2.4, 0, 7); g.fill(); }
        const cross = () => { g.beginPath(); g.moveTo(gx, cy - 84); g.lineTo(gx, cy + 78); g.moveTo(cx - 82, gy); g.lineTo(cx + 82, gy); g.stroke(); }; g.lineCap = "round"; g.strokeStyle = "rgba(0,0,0,.55)"; g.lineWidth = 7; cross(); g.strokeStyle = MAGENTA; g.lineWidth = 3.6; cross(); g.lineCap = "butt";
      }
      // what's flying it, over the top; which way, along the foot
      g.font = font(15, 700); g.fillStyle = GREEN; g.fillText(s.pilot || "", cx, 24); g.font = font(14); g.fillStyle = CYAN; g.textAlign = "left"; g.fillText(`M ${s.mach.toFixed(2).slice(1)}`, 8, cy + R + 20); g.fillStyle = "rgba(255,255,255,.7)"; g.font = font(12); g.fillText(s.unit === "mph" ? "mph" : "km/h", 8, cy - R - 12); g.textAlign = "right"; g.fillText("m", 328, cy - R - 12);
      g.save(); g.beginPath(); g.rect(76, 300, 184, 46); g.clip(); g.fillStyle = "rgba(120,130,140,.3)"; g.fillRect(76, 300, 184, 46); g.strokeStyle = g.fillStyle = WHITE; g.textAlign = "center"; g.font = font(14); g.lineWidth = 1.6;
      for (let h = Math.floor((s.heading - 25) / 5) * 5; h <= s.heading + 25; h += 5) { const x = cx + (h - s.heading) * 4.2, n = (h + 360) % 360; g.beginPath(); g.moveTo(x, 300); g.lineTo(x, n % 10 ? 306 : 311); g.stroke(); if (n % 10 === 0) g.fillText(n % 90 === 0 ? "NESW"[n / 90]! : String(n / 10), x, 323); }
      g.restore(); g.fillStyle = WHITE; g.beginPath(); g.moveTo(cx, 300); g.lineTo(cx - 6, 291); g.lineTo(cx + 6, 291); g.fill(); void W;
    });
  }

  private map(s: Told): void {
    this.box(SCREENS.map, (g, W, H) => {
      const cx = W / 2, cy = H - 70, range = s.above < 1200 ? 20000 : s.above < 5000 ? 40000 : 80000, k = 250 / range, l = this.land;
      g.save(); g.translate(cx, cy); g.rotate(-s.heading * D); g.scale(k, k);
      const c = this.charted(); g.globalAlpha = 0.95; g.imageSmoothingEnabled = true; g.drawImage(c, l.x0 - s.x, l.z0 - s.z, l.x1 - l.x0, l.z1 - l.z0); g.globalAlpha = 1;
      g.strokeStyle = WHITE; g.lineWidth = Math.max(60, 3 / k); g.lineCap = "round";
      for (const r of this.strips) { const ux = Math.sin(r.yaw), uz = Math.cos(r.yaw); g.beginPath(); g.moveTo(r.x - s.x, r.z - s.z); g.lineTo(r.x - s.x + ux * r.length, r.z - s.z + uz * r.length); g.stroke(); }
      g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 1.3 / k; g.setLineDash([9 / k, 7 / k]); for (const r of this.strips) { const ux = Math.sin(r.yaw), uz = Math.cos(r.yaw); g.beginPath(); g.moveTo(r.x - s.x, r.z - s.z); g.lineTo(r.x - s.x - ux * 14000, r.z - s.z - uz * 14000); g.stroke(); }
      g.restore();
      // the compass round it
      g.save(); g.translate(cx, cy); g.strokeStyle = g.fillStyle = WHITE; g.lineWidth = 1.6; g.beginPath(); g.arc(0, 0, 250, -2.5, -0.64); g.stroke(); g.setLineDash([5, 6]); g.beginPath(); g.arc(0, 0, 125, -Math.PI, 0); g.stroke(); g.setLineDash([]); g.font = font(15); g.textAlign = "center";
      for (let h = 0; h < 360; h += 10) { const a = (h - s.heading) * D; if (Math.cos(a) < 0.5) continue; g.save(); g.rotate(a); g.beginPath(); g.moveTo(0, -250); g.lineTo(0, h % 30 ? -243 : -238); g.stroke(); if (h % 30 === 0) g.fillText(h % 90 === 0 ? "NESW"[h / 90]! : String(h / 10), 0, -226); g.restore(); }
      g.save(); g.rotate((s.track - s.heading) * D); g.strokeStyle = GREEN; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -14); g.lineTo(0, -238); g.stroke(); g.restore();
      g.fillStyle = WHITE; g.beginPath(); g.moveTo(0, -13); g.lineTo(9, 11); g.lineTo(-9, 11); g.fill(); g.font = font(12); g.fillStyle = "rgba(255,255,255,.75)"; g.fillText(String(range / 2000), 134, -8); g.restore();
      g.fillStyle = "#000"; g.strokeStyle = WHITE; g.lineWidth = 1.6; g.beginPath(); g.rect(cx - 26, 4, 52, 24); g.fill(); g.stroke(); g.fillStyle = WHITE; g.font = font(17, 700); g.textAlign = "center"; g.fillText(String(Math.round(s.heading) % 360).padStart(3, "0"), cx, 17);
      const u = s.unit === "mph" ? 2.236936 : 3.6; g.textAlign = "left"; g.font = font(14); g.fillStyle = CYAN; g.fillText(`GS ${Math.round(s.tas * u)}`, 8, 17); if (s.guide) { g.textAlign = "right"; g.fillStyle = MAGENTA; g.fillText(`RWY ${s.guide.name}`, W - 8, 17); g.fillText(`${(s.guide.out / 1000).toFixed(1)} km`, W - 8, 36); }
    });
  }

  private engines(s: Told): void {
    this.box(SCREENS.engines, (g, W) => {
      g.textAlign = "center"; const n1 = 22 + 82 * s.engines, want = 22 + 82 * s.lever;
      const N = this.o.engines, gap = N === 2 ? 130 : N === 3 ? 104 : 78;
      for (let i = 0; i < N; i++) {
        const x = 160 + (i - (N - 1) / 2) * gap, y = 66, r = N === 4 ? 33 : 40, a = (v: number) => (150 + v / 110 * 240) * D, n = Math.max(0, n1 + (i - 1) * 0.35);
        g.lineWidth = 3; g.strokeStyle = "rgba(255,255,255,.55)"; g.beginPath(); g.arc(x, y, r, a(0), a(110)); g.stroke(); g.strokeStyle = RED; g.beginPath(); g.arc(x, y, r, a(104), a(110)); g.stroke();
        g.fillStyle = "rgba(160,170,180,.35)"; g.beginPath(); g.moveTo(x, y); g.arc(x, y, r - 4, a(0), a(n)); g.fill(); g.strokeStyle = WHITE; g.lineWidth = 3.4; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a(n)) * r, y + Math.sin(a(n)) * r); g.stroke();
        g.strokeStyle = CYAN; g.lineWidth = 3; g.beginPath(); g.moveTo(x + Math.cos(a(want)) * (r + 1), y + Math.sin(a(want)) * (r + 1)); g.lineTo(x + Math.cos(a(want)) * (r + 9), y + Math.sin(a(want)) * (r + 9)); g.stroke();
        g.fillStyle = s.reverse ? AMBER : GREEN; g.font = font(17, 700); g.fillText(s.reverse ? "REV" : n.toFixed(1), x + 14, y - 12 + 34); g.fillStyle = WHITE; g.font = font(15); g.fillText(String(Math.round(320 + 560 * s.engines ** 1.2 + (i - 1) * 3)), x, 138); g.fillText((0.6 + 9.4 * s.engines ** 1.4).toFixed(1), x, 164);
      }
      g.fillStyle = CYAN; g.font = font(12); g.fillText("N1 %", W / 2, 16); if (N < 4) for (let i = 0; i + 1 < N; i++) { const x = 160 + (i + 0.5 - (N - 1) / 2) * gap; g.fillText("EGT", x, 138); g.fillText("FF t/h", x, 164); }
      g.strokeStyle = "rgba(255,255,255,.25)"; g.lineWidth = 1; g.beginPath(); g.moveTo(10, 184); g.lineTo(W - 10, 184); g.stroke();
      // the flaps: along a wing's own back edge
      g.textAlign = "left"; g.fillStyle = WHITE; g.font = font(15); g.fillText("FLAPS", 14, 208); g.fillStyle = GREEN; g.font = font(19, 700); g.fillText(s.flapDeg < 0.5 ? "UP" : String(Math.round(s.flapDeg)), 82, 208);
      g.save(); g.translate(150, 206); g.fillStyle = "rgba(200,210,220,.75)"; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(6, -11, 40, -8); g.lineTo(92, -2); g.lineTo(92, 3); g.quadraticCurveTo(30, 9, 0, 0); g.fill(); g.translate(94 + s.flapDeg * 0.3, 1); g.rotate(s.flapDeg * D); g.fillStyle = GREEN; g.fillRect(0, -2.5, 40, 5); g.restore();
      g.fillStyle = WHITE; g.font = font(15); g.fillText("SPOILERS", 14, 244); g.strokeStyle = "rgba(255,255,255,.5)"; g.strokeRect(110, 236, 120, 14); g.fillStyle = s.spoilers > 0.04 ? AMBER : "rgba(255,255,255,.3)"; g.fillRect(111, 237, 118 * s.spoilers, 12);
      // the gear, three lamps
      const going = s.gear > 0.01 && s.gear < 0.99; g.textAlign = "center"; for (const [x, y, n] of [[W / 2, 284, "NOSE"], [W / 2 - 74, 324, "LEFT"], [W / 2 + 74, 324, "RIGHT"]] as const) { const on = s.gear > 0.99; g.strokeStyle = on ? GREEN : going ? AMBER : "rgba(255,255,255,.3)"; g.fillStyle = on ? "rgba(30,130,60,.85)" : going ? "rgba(140,90,10,.7)" : "rgba(40,46,54,.8)"; g.lineWidth = 2; g.beginPath(); g.roundRect(x - 31, y - 14, 62, 28, 5); g.fill(); g.stroke(); g.fillStyle = on || going ? WHITE : "rgba(255,255,255,.45)"; g.font = font(14, 700); g.fillText(going ? "· · ·" : on ? n : "UP", x, y + 1); }
    });
  }

  private strip(s: Told): void {
    this.box(SCREENS.strip, (g, W, H) => {
      g.fillStyle = "#1b1d20"; g.fillRect(0, 0, W, H); const k = s.unit === "mph" ? 2.236936 : 3.6, h = s.hold; g.textAlign = "center";
      for (const [x, n, t] of [[150, s.unit === "mph" ? "SPEED mph" : "SPEED km/h", String(Math.round((h?.speed ?? s.cas) * k))], [400, "HEADING", String(Math.round(h?.heading ?? s.heading) % 360).padStart(3, "0")], [650, "HEIGHT m", String(Math.round((h?.height ?? s.height) / 10) * 10)]] as const) {
        g.fillStyle = "rgba(255,255,255,.7)"; g.font = font(15); g.fillText(n, x, 14); g.fillStyle = "#050505"; g.beginPath(); g.roundRect(x - 68, 26, 136, 44, 5); g.fill(); g.fillStyle = h ? "#ffa03f" : "rgba(255,160,63,.62)"; g.font = `700 34px "Consolas", "Menlo", monospace`; g.fillText(t, x, 50);
        g.fillStyle = "#0b0c0d"; g.beginPath(); g.arc(x + 100, 48, 19, 0, 7); g.fill();
      }
      for (const [x, n, on] of [[820, "AP", !!s.pilot && s.pilot !== "A·THR"], [890, "A/THR", !!s.pilot], [960, "LAND", s.pilot === "LAND"]] as const) { g.fillStyle = on ? "#1d8a3f" : "#2b2e33"; g.beginPath(); g.roundRect(x - 31, 28, 62, 40, 5); g.fill(); g.fillStyle = on ? WHITE : "rgba(255,255,255,.6)"; g.font = font(15, 700); g.fillText(n, x, 49); }
    });
  }

  /** the spare horizon, a small one that needs nobody else's help: how it lies, how fast, how high */
  private spare(s: Told): void {
    this.box(SCREENS.spare, (g, W) => {
      const c = W / 2, k = s.unit === "mph" ? 2.236936 : 3.6; g.save(); g.beginPath(); g.arc(c, c, 46, 0, 7); g.clip(); g.translate(c, c); g.rotate(-s.roll); g.translate(0, s.pitch / D * 2.4); g.fillStyle = SKY; g.fillRect(-90, -200, 180, 200); g.fillStyle = LAND; g.fillRect(-90, 0, 180, 200); g.strokeStyle = WHITE; g.lineWidth = 1.6;
      for (let p = -20; p <= 20; p += 10) { const w = p ? 11 : 60; g.beginPath(); g.moveTo(-w, -p * 2.4); g.lineTo(w, -p * 2.4); g.stroke(); } g.restore();
      g.strokeStyle = AMBER; g.lineWidth = 3; g.beginPath(); g.moveTo(c - 28, c); g.lineTo(c - 10, c); g.moveTo(c + 10, c); g.lineTo(c + 28, c); g.stroke(); g.fillStyle = AMBER; g.fillRect(c - 1.5, c - 1.5, 3, 3);
      g.font = font(13, 700); for (const [x, w, t] of [[1, 34, String(Math.round(s.cas * k))], [W - 43, 42, String(Math.round(s.height))]] as const) { g.fillStyle = "#000"; g.fillRect(x, c - 9, w, 18); g.fillStyle = WHITE; g.textAlign = "center"; g.fillText(t, x + w / 2, c + 1); }
    });
  }
  private clock(s: Told): void {
    this.box(SCREENS.clock, (g, W) => {
      const c = W / 2, r = 56, h = s.hour, m = h % 1 * 60; g.strokeStyle = WHITE; g.fillStyle = WHITE; g.textAlign = "center"; g.font = font(14, 700);
      for (let i = 0; i < 12; i++) { const a = i / 6 * Math.PI, x = Math.sin(a), y = -Math.cos(a); g.lineWidth = i % 3 ? 1.6 : 3; g.beginPath(); g.moveTo(c + x * r, c + y * r); g.lineTo(c + x * r * 0.86, c + y * r * 0.86); g.stroke(); if (i % 3 === 0) g.fillText(String(i || 12), c + x * r * 0.68, c + y * r * 0.68); }
      g.fillStyle = GREEN; g.font = font(15, 700); g.fillText(`${String(Math.floor(h)).padStart(2, "0")}:${String(Math.floor(m)).padStart(2, "0")}`, c, c + 20); g.lineCap = "round";
      for (const [a, l, w] of [[h / 6 * Math.PI, 0.45, 4], [m / 30 * Math.PI, 0.74, 2.6]] as const) { g.lineWidth = w; g.beginPath(); g.moveTo(c, c); g.lineTo(c + Math.sin(a) * r * l, c - Math.cos(a) * r * l); g.stroke(); } g.lineCap = "butt";
    });
  }
}
