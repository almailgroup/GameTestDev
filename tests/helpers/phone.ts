import type { Brush, Ink, Mark, Pic } from "../../src/engine/phone/screen/brush";
import { PhoneUI, type PadNews } from "../../src/engine/phone/PhoneUI";
import type { Node, Text } from "../../src/engine/phone/kit/node";
import { setRuler } from "../../src/engine/phone/kit/words";

/** A brush that draws nothing and counts what it's asked for: the phone's pages without a graphics card. */
export class Notes implements Brush {
  scale = 3; owing = false; calls = 0; begun = 0; bytes = 0;
  frame(): void {} begin(): void { this.begun++; } end(): void {} soften(): void {} compile(): void {} lost(): void {} dispose(): void {}
  box(): void { this.calls++; } blend(): void { this.calls++; } edge(): void { this.calls++; } shadow(): void { this.calls++; } frost(): void { this.calls++; } arc(): void { this.calls++; } line(): void { this.calls++; }
  mark(_m: Mark, _x: number, _y: number, _i: Ink): boolean { this.calls++; return true; }
  picture(_p: Pic): void { this.calls++; } patch(): void { this.calls++; } ahead(): boolean { return true; }
  save(): void {} restore(): void {} move(): void {} zoom(): void {} dim(): void {} clip(): void {}
  seen(): boolean { return true; }
}

export const NO_PAD: PadNews = { dx: 0, dy: 0, press: false, pressUp: false, extra: false, back: false, home: false, tab: 0, recents: false, quick: false, scroll: 0, pan: 0, zoom: 0, kind: "xbox" };

/** Enough of a page for what's painted on canvases (nothing is). */
export const fakePage = (): unknown => {
  const any: (t: object) => unknown = t => new Proxy(t, { get: (o, k) => (k in o ? (o as never)[k] : k === "then" || typeof k === "symbol" ? undefined : k === "measureText" ? () => ({ width: 10 }) : () => any({})), set: (o, k, v) => { (o as never as Record<PropertyKey, unknown>)[k] = v; return true; } });
  return { createElement: () => any({ width: 1, height: 1, getContext: () => any({}), toBlob: (f: (b: null) => void) => f(null) }) };
};

/** The phone's system, run by hand: frames, a finger, a controller. */
export class Hand {
  readonly ui: PhoneUI;
  readonly notes = new Notes();
  hour = 14;
  t = 0;
  constructor(readonly fps = 60) {
    setRuler((s, size) => s.length * size * 0.52);
    this.ui = new PhoneUI();
    this.ui.hour = () => this.hour;
    this.ui.painter = this.notes as never;
    this.ui.target = { width: 900, height: 1920, dispose() {} } as never;
  }
  /** `s` seconds of frames (the apps' code comes in between) */
  async run(s: number): Promise<void> { const n = Math.round(s * this.fps); for (let i = 0; i < n; i++) { this.t += 1 / this.fps; this.ui.step(1 / this.fps); if (i % 4 === 0) await new Promise(r => setTimeout(r, 0)); } }
  /** till an app that's been opened is there (its code's fetched when it's asked for) */
  async there(): Promise<void> { for (let i = 0; i < 400 && !this.ui.page; i++) { await this.run(0.05); await new Promise(r => setTimeout(r, 5)); } await this.run(0.6); }
  /** its last frame, one more: did it draw? */
  still(): boolean { this.t += 1 / this.fps; return !this.ui.step(1 / this.fps); }
  async pad(n: Partial<PadNews>, wait = 0.5): Promise<void> {
    this.ui.control({ ...NO_PAD, ...n }, 1 / this.fps);
    this.t += 1 / this.fps; this.ui.step(1 / this.fps);
    this.ui.control({ ...NO_PAD, pressUp: !!n.press }, 1 / this.fps);
    await this.run(wait);
  }
  async drag(x0: number, y0: number, x1: number, y1: number, s = 0.15, wait = 0.7): Promise<void> {
    const n = Math.max(3, Math.round(s * this.fps));
    this.ui.down(1, x0, y0, this.t);
    for (let i = 1; i <= n; i++) { this.t += 1 / this.fps; this.ui.move(1, x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, this.t); this.ui.step(1 / this.fps); }
    this.ui.up(1, x1, y1, this.t);
    await this.run(wait);
  }
  async tap(x: number, y: number, wait = 0.7): Promise<void> { this.ui.down(1, x, y, this.t); this.t += 0.06; this.ui.step(0.06); this.ui.up(1, x, y, this.t); await this.run(wait); }
  /** what can be pressed there whose key or name is this */
  find(what: string): Node {
    let f: Node | null = null;
    const v = this.ui.page!, all: string[] = [];
    v.tree().walk(n => { if (!n.presses) return false; const w = n.look.name, name = w === undefined ? "" : typeof w === "string" ? w : w.en; all.push(`${n.key} (${name})`); if (n.key === what || name === what) { f = n; return true; } return false; });
    if (!f) throw new Error(`nothing to press called "${what}": ${all.join(", ")}`);
    return f;
  }
  /** tapped in its middle, where it is on the screen (scrolled to first if it has to be) */
  async press(what: string, wait = 0.7): Promise<void> {
    this.find(what).reveal(60, true);
    const n = this.find(what), b = new Float64Array(4);
    n.place(b);
    await this.tap(b[0]! + b[2]! / 2, b[1]! + b[3]! / 2 + this.ui.drop_(), wait);
    await this.there();
  }
  /** Moved to with the controller, by the shortest way there is, and pressed: throws if it can't be reached. */
  async reach(what: string, press = true): Promise<void> {
    const goal = this.find(what).key, v = this.ui.page!;
    // (nothing's highlighted on a page with only the way back: a push shows it)
    if (!v.focused()) await this.pad({ dy: -1 }, 0.3);
    const start = v.focused()!.key, seen = new Map<string, [number, number][]>([[start, []]]), queue = [start];
    while (queue.length && !seen.has(goal)) {
      const at = queue.shift()!;
      for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
        const n = v.find(at)!;
        if (dx && n.look.nudge) continue;
        v.setFocus(n, true);
        v.step(0.001);
        if (!v.go(dx, dy)) continue;
        const k = v.focus!;
        if (!seen.has(k)) { seen.set(k, [...seen.get(at)!, [dx, dy]]); queue.push(k); }
      }
    }
    const way = seen.get(goal);
    if (!way) throw new Error(`"${what}" can't be reached with the controller from ${start}: only ${[...seen.keys()].join(", ")}`);
    v.setFocus(v.find(start)!, true);
    for (const [dx, dy] of way) await this.pad({ dx, dy }, 0.3);
    if (this.ui.page!.focus !== goal) throw new Error(`the way to "${what}" ended at ${this.ui.page!.focus}`);
    if (press) { await this.pad({ press: true }, 0.8); await this.there(); }
  }
  /** every word on the page in front */
  said(): string[] { const out: string[] = []; this.ui.page!.tree().walk(n => { const s = (n as Text).said; if (typeof s === "string") out.push(s); return false; }); return out; }
}
