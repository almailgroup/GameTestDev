import "./carScreen.css";

/**
 * YouTube on the car's screen: videos and songs while you drive. It's YouTube's own player, put over
 * the picture: from the driver's seat on the screen in the middle of the dash, otherwise a small one
 * at the side. Paste a link (a video, a short, a playlist) to play it; what's been played is kept to
 * be picked again. It pauses with the game and when you get out, and goes on when you're back.
 *
 * YouTube asks that its player is at least 200 px each way, is never covered and isn't left playing out
 * of sight: so nothing's drawn over it, and looked away from, it moves to the side. Nothing's
 * fetched from YouTube till something's played.
 */

/** something to play: a video, a playlist, or a video in one; and where it starts, s */
export interface Pick { video: string | null; list: string | null; start: number }
export interface Kept extends Pick { title: string }

const VIDEO = /^[\w-]{11}$/, LIST = /^[\w-]{12,}$/;

/** The seconds in "90", "90s" or "1h2m3s". */
function seconds(t: string | null): number {
  if (!t) return 0;
  if (/^\d+s?$/.test(t)) return parseInt(t, 10);
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(t);
  return m ? (+(m[1] ?? 0)) * 3600 + (+(m[2] ?? 0)) * 60 + (+(m[3] ?? 0)) : 0;
}

/** What a pasted YouTube link (or a video's bare id) plays; null if it isn't one. */
export function parseYouTube(text: string): Pick | null {
  const s = text.trim();
  if (VIDEO.test(s)) return { video: s, list: null, start: 0 };
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, ""), path = u.pathname.split("/").filter(Boolean);
  let id: string | null = null;
  if (host === "youtu.be") id = path[0] ?? null;
  else if (host === "youtube.com" || host === "youtube-nocookie.com") id = path[0] === "watch" ? u.searchParams.get("v") : ["shorts", "live", "embed", "v"].includes(path[0] ?? "") ? path[1] ?? null : null;
  else return null;
  const video = id && VIDEO.test(id) ? id : null, l = u.searchParams.get("list"), list = l && LIST.test(l) ? l : null;
  return video || list ? { video, list, start: seconds(u.searchParams.get("t") ?? u.searchParams.get("start")) } : null;
}

/** where the middle of the dash is on the picture, px, and how many px a metre is there */
export interface Dash { x: number; y: number; perMetre: number }
export interface Box { x: number; y: number; w: number; h: number }

/** the smallest player, px (YouTube's rule is 200 each way), and a dash screen's width, m */
const LEAST_H = 202, ACROSS = 0.34;

/** Where the player goes on a picture `w` by `h`: on the dash, if that's in view, or at the side. */
export function place(w: number, h: number, dash: Dash | null, phone: boolean): Box {
  const least = Math.ceil(LEAST_H * 16 / 9);
  // (on the dash itself, but on a phone, whose pedals are over that)
  if (dash && !phone) {
    const pw = Math.round(Math.max(200, Math.min(Math.max(dash.perMetre * ACROSS, least), w * 0.42))), ph = Math.max(LEAST_H, Math.round(pw * 9 / 16));
    const x = Math.round(dash.x - pw / 2), y = Math.round(Math.min(dash.y - ph * 0.3, h - ph - 8));
    if (x >= 8 && x + pw <= w - 8 && y >= 8) return { x, y, w: pw, h: ph };
  }
  // (a phone's is as small as it may be, at the top, between the dial and the edge)
  if (phone) { const pw = Math.min(least, Math.max(200, w - 170)); return { x: Math.round(w - pw - 10), y: h > w ? 96 : 56, w: pw, h: LEAST_H }; }
  const pw = Math.round(Math.min(480, Math.max(least, w * 0.22)));
  return { x: w - pw - 16, y: Math.round(Math.max(56, h * 0.12)), w: pw, h: Math.round(pw * 9 / 16) };
}

/** YouTube's player, or a test's */
export interface Tube {
  load(p: Pick): void;
  play(): void;
  pause(): void;
  step(by: 1 | -1): void;
  volume(v: number): void;
  title(): string;
}
export interface TubeEvents { playing(): void; paused(): void; ended(): void; failed(code: number): void }
export type TubeMaker = (mount: HTMLElement, first: Pick, on: TubeEvents) => Promise<Tube>;

const KEEP = "nation965.carscreen", MOST = 8;

/** Something to play without a link to paste (a controller, or a phone, has none to hand): each from its artists' or makers' own channel. */
export const STARTERS: readonly Kept[] = [
  { video: "KDhKmbhVT9o", list: null, start: 0, title: "Nabeel Shuail: Tabaan Gheir" },
  { video: "4RUBx_A5Ea8", list: null, start: 0, title: "Abdullah Al Rowaished: Lumni Bishawk" },
  { video: "o4ZKXgq6I30", list: null, start: 0, title: "Miami Band: Mako Mithl Al Kuwait" },
  { video: "N5SGVjodSkw", list: null, start: 0, title: "Ali Abdullah: Fazzait Min Noumi (live)" },
  { video: "Pj0vtBTR0Ks", list: null, start: 0, title: "Abdullah Al Rowaished: Tameny" },
  { video: "YqWLD2QUUvA", list: null, start: 0, title: "Nabeel Shuail: Ma Arwaak" },
  { video: "rFZHOHl-L8A", list: null, start: 0, title: "Lofi radio, live" },
  { video: "NeOSg6zhDPI", list: null, start: 0, title: "A drive through Kuwait City" },
];

/** the panel's moves with a controller, this frame */
export interface PanelNav { dx: number; dy: number; select: boolean; back: boolean }

export interface ScreenState {
  /** at the wheel, and the game going (not paused, no map or phone over it) */
  driving: boolean; going: boolean;
  dash: Dash | null;
  phone: boolean;
  /** played with a controller: draws a button of the one in hand */
  pad?: ((name: string) => string) | null;
  /** switched on in the settings */
  on: boolean;
}

export class CarScreen {
  readonly el = document.createElement("div");
  /** the panel to choose from is up */
  open = false;
  kept: Kept[] = [];
  private readonly mount = document.createElement("div");
  private readonly face = document.createElement("div");
  private readonly panel = document.createElement("div");
  private readonly link = document.createElement("input");
  private readonly list = document.createElement("div");
  private readonly note = document.createElement("p");
  private readonly key = document.createElement("span");
  private readonly bar = document.createElement("div");
  private readonly hint = document.createElement("div");
  /** where a controller is on the panel: the row (0: the buttons along the top), and along it */
  private row = 1;
  private col = 0;
  private lit: Element | null = null;
  private padKey = "";
  private tube: Tube | null = null;
  private making = false;
  private now: Pick | null = null;
  /** they want it playing (they've not paused it themselves), and it's been told to be */
  private wanted = false;
  private told = false;
  private box = "";
  private last: ScreenState = { driving: false, going: false, dash: null, phone: false, on: true };

  constructor(parent: HTMLElement, private readonly make: TubeMaker = youtube, private readonly o: { say?: (t: string) => void; free?: () => void } = {}) {
    this.el.className = "carscreen";
    this.el.hidden = true;
    this.mount.className = "cs-player"; this.face.className = "cs-face"; this.panel.className = "cs-panel";
    this.face.textContent = "YouTube";
    this.key.className = "cs-key"; this.key.textContent = "press U"; this.face.append(this.key);
    this.link.className = "cs-link"; this.link.type = "url"; this.link.placeholder = "Paste a YouTube link"; this.link.setAttribute("aria-label", "A YouTube link");
    this.note.className = "cs-note"; this.list.className = "cs-list";
    const bar = this.bar, row = document.createElement("div"), h = document.createElement("strong");
    bar.className = "cs-bar"; row.className = "cs-row"; h.textContent = "YouTube";
    bar.append(h, this.button("Previous", () => this.tube?.step(-1)), this.button("Next", () => this.tube?.step(1)), this.button("Turn off", () => this.off()), this.button("Close", () => this.toggle(false)));
    row.append(this.link, this.button("Play", () => this.submit()), this.button("Find on YouTube", () => { window.open("https://www.youtube.com/", "_blank", "noopener"); }));
    this.hint.className = "cs-hint"; this.hint.hidden = true;
    this.panel.append(bar, row, this.note, this.list, this.hint);
    this.panel.hidden = true; this.mount.hidden = true;
    this.link.addEventListener("keydown", e => { if (e.key === "Enter") this.submit(); else if (e.key === "Escape") this.toggle(false); });
    // (pasted: played at once)
    this.link.addEventListener("paste", () => setTimeout(() => { if (parseYouTube(this.link.value)) this.submit(); }, 0));
    // the player clicked takes the keyboard with it: the game has it back, or the car couldn't be driven
    window.addEventListener("blur", () => setTimeout(() => { const a = document.activeElement as HTMLElement | null; if (a?.tagName === "IFRAME" && this.mount.contains(a)) { a.blur(); window.focus(); } }, 0));
    this.el.append(this.face, this.mount);
    parent.append(this.el, this.panel);
    try { const k: unknown = JSON.parse(localStorage.getItem(KEEP) ?? "[]"); if (Array.isArray(k)) this.kept = k.filter((e): e is Kept => !!e && typeof e.title === "string" && ((typeof e.video === "string" && VIDEO.test(e.video)) || (typeof e.list === "string" && LIST.test(e.list)))).slice(0, MOST); } catch { /* (nothing kept) */ }
    this.show();
  }

  private button(text: string, does: () => void): HTMLButtonElement {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = text;
    b.addEventListener("click", () => { b.blur(); does(); });
    return b;
  }

  /** just picked something, and it isn't playing yet */
  private chose = false;

  /** U, D-pad up, or a phone's button: the panel up or away. */
  toggle(on = !this.open): void {
    if (on && (!this.last.driving || !this.last.on)) return;
    this.open = on;
    this.panel.hidden = !on;
    if (on) { this.say(""); this.row = 1; this.col = 0; this.show(); this.o.free?.(); if (!this.last.phone && !this.last.pad) this.link.focus(); }
    else { this.link.blur(); this.mark(); }
  }

  private submit(): void {
    const p = parseYouTube(this.link.value);
    if (!p) { this.say("That isn't a YouTube link. Copy one from YouTube's Share button."); return; }
    this.link.value = "";
    this.play(p);
  }

  /** Play this. */
  play(p: Pick): void {
    this.now = p; this.wanted = this.told = this.chose = true;
    this.mount.hidden = false; this.face.hidden = true;
    this.say("");
    if (this.tube) { this.tube.load(p); return; }
    if (this.making) return;
    this.making = true;
    this.make(this.mount, p, {
      // (on its way: the panel off what they're watching)
      playing: () => { this.wanted = this.told = true; this.keep(); if (this.chose) { this.chose = false; this.toggle(false); } },
      // (paused by the game: they still want it)
      paused: () => { if (this.told) this.wanted = this.told = false; },
      ended: () => { this.wanted = this.told = false; },
      failed: code => { this.wanted = this.told = this.chose = false; this.toggle(true); this.say(code === 100 ? "That video isn't there any more." : code === 101 || code === 150 ? "YouTube won't play that one outside its own site. Try another." : "That video couldn't be played."); this.o.say?.("YouTube: that video can't be played here"); },
    }).then(t => { this.tube = t; if (this.now !== p && this.now) t.load(this.now); if (!this.now) t.pause(); }, () => { this.off(); this.say("YouTube couldn't be reached."); }).finally(() => { this.making = false; });
  }

  /** Nothing playing: the screen back as it was. */
  off(): void {
    this.tube?.pause();
    this.now = null; this.wanted = this.told = false;
    this.mount.hidden = true; this.face.hidden = false;
  }

  private keep(): void {
    const p = this.now;
    if (!p) return;
    const k: Kept = { ...p, title: this.tube?.title() || "YouTube video" };
    this.kept = [k, ...this.kept.filter(o => o.video !== k.video || o.list !== k.list)].slice(0, MOST);
    try { localStorage.setItem(KEEP, JSON.stringify(this.kept)); } catch { /* (not kept) */ }
    this.show();
  }

  private show(): void {
    const all = [...this.kept, ...STARTERS.filter(s => !this.kept.some(k => k.video === s.video))];
    this.list.replaceChildren(...all.map(k => this.button(k.title, () => this.play(k))));
    this.mark();
  }

  /** With a controller: up and down the panel, along its top row, choose, close. */
  nav(n: PanelNav): void {
    if (!this.open) return;
    if (n.back) { this.toggle(false); return; }
    if (n.dy) this.row = Math.max(0, Math.min(this.list.children.length, this.row + n.dy));
    if (n.dx) { if (this.row) this.row = 0; else this.col = Math.max(0, Math.min(this.bar.children.length - 2, this.col + n.dx)); }
    this.mark();
    if (n.select) (this.lit as HTMLButtonElement | null)?.click();
  }

  /** the one the controller's on, lit and in view */
  private mark(): void {
    this.row = Math.min(this.row, this.list.children.length);
    // (the top row's first child is its name)
    const at = !this.last.pad || !this.open ? null : this.row ? this.list.children[this.row - 1] ?? null : this.bar.children[this.col + 1] ?? null;
    if (at === this.lit) return;
    this.lit?.classList.remove("at");
    this.lit = at;
    at?.classList.add("at");
    at?.scrollIntoView?.({ block: "nearest" });
  }

  /** `icon` draws a button of the controller in hand */
  private showPad(s: ScreenState): void {
    const k = s.pad ? s.pad("↑") : "";
    if (k === this.padKey) return;
    this.padKey = k;
    this.panel.classList.toggle("pad", !!s.pad);
    this.hint.hidden = !s.pad;
    if (s.pad) { this.key.innerHTML = k; this.hint.innerHTML = `${s.pad("↑↓")} Move ${s.pad("A")} Play ${s.pad("B")} Close`; } else this.key.textContent = "press U";
    this.mark();
  }

  private say(t: string): void { this.note.textContent = t; this.note.hidden = !t; }

  /** the game's volume, 0 … 1 */
  volume(v: number): void { this.tube?.volume(v); }

  /** Each frame. */
  update(s: ScreenState): void {
    this.last = s;
    this.showPad(s);
    const here = s.driving && s.on;
    if (!here && this.open) this.toggle(false);
    // playing while they're at the wheel and the game's going (or they're choosing)
    const should = here && s.going && this.wanted;
    if (this.tube && should !== this.told) { this.told = should; if (should) this.tube.play(); else this.tube.pause(); }
    const up = here && s.going && (!!this.now || !!s.dash);
    if (this.el.hidden !== !up) this.el.hidden = !up;
    if (this.panel.hidden !== !(this.open && s.going)) this.panel.hidden = !(this.open && s.going);
    if (!up) return;
    const b = this.now ? place(window.innerWidth, window.innerHeight, s.dash, s.phone) : faceBox(s.dash!, window.innerWidth, window.innerHeight);
    const key = b ? `${b.x},${b.y},${b.w},${b.h}` : "";
    if (key === this.box) return;
    this.box = key;
    this.el.style.visibility = b ? "" : "hidden";
    if (!b) return;
    this.el.style.transform = `translate(${b.x}px, ${b.y}px)`;
    this.el.style.width = `${b.w}px`; this.el.style.height = `${b.h}px`;
  }
}

/** The dash screen with nothing on it but its name: as big as it is, where it's in view. */
function faceBox(d: Dash, w: number, h: number): Box | null {
  const fw = Math.round(d.perMetre * 0.2), fh = Math.round(fw * 0.3);
  const x = Math.round(d.x - fw / 2), y = Math.round(d.y - fh / 2);
  return x < 0 || y < 0 || x + fw > w || y + fh > h ? null : { x, y, w: fw, h: fh };
}

// ---- YouTube's own player ------------------------------------------------------------------------------
interface YTPlayer {
  loadVideoById(a: { videoId: string; startSeconds?: number }): void;
  loadPlaylist(a: { list: string; listType: "playlist"; startSeconds?: number }): void;
  playVideo(): void; pauseVideo(): void; nextVideo(): void; previousVideo(): void; setVolume(v: number): void;
  getVideoData?(): { title?: string } | undefined;
}
interface YTApi { Player: new (el: HTMLElement, o: unknown) => YTPlayer }

let api: Promise<YTApi> | null = null;
function loadApi(): Promise<YTApi> {
  return api ??= new Promise<YTApi>((done, fail) => {
    const w = window as unknown as { YT?: YTApi; onYouTubeIframeAPIReady?: () => void };
    if (w.YT?.Player) { done(w.YT); return; }
    w.onYouTubeIframeAPIReady = () => done(w.YT!);
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api"; s.async = true;
    s.onerror = () => { api = null; s.remove(); fail(new Error("no YouTube")); };
    document.head.append(s);
  });
}

/** The real one, playing `first` as soon as it's there. */
const youtube: TubeMaker = async (mount, first, on) => {
  const yt = await loadApi(), at = document.createElement("div");
  mount.replaceChildren(at);
  return new Promise<Tube>(done => {
    const p: YTPlayer = new yt.Player(at, {
      width: "100%", height: "100%", host: "https://www.youtube-nocookie.com", videoId: first.video ?? undefined,
      playerVars: { autoplay: 1, playsinline: 1, rel: 0, fs: 0, disablekb: 1, origin: location.origin, ...(first.start ? { start: first.start } : {}), ...(first.list ? { list: first.list, listType: "playlist" } : {}) },
      events: {
        onReady: () => {
          p.playVideo();
          done({
            load: k => { if (k.video) p.loadVideoById({ videoId: k.video, startSeconds: k.start }); else if (k.list) p.loadPlaylist({ list: k.list, listType: "playlist", startSeconds: k.start }); },
            play: () => p.playVideo(), pause: () => p.pauseVideo(), step: by => { if (by > 0) p.nextVideo(); else p.previousVideo(); },
            volume: v => p.setVolume(Math.round(v * 100)), title: () => p.getVideoData?.()?.title ?? "",
          });
        },
        onStateChange: (e: { data: number }) => { if (e.data === 1) on.playing(); else if (e.data === 2) on.paused(); else if (e.data === 0) on.ended(); },
        onError: (e: { data: number }) => on.failed(e.data),
      },
    });
  });
};
