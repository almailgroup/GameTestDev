import type { Photo } from "../../photos";
import { app, both, col, empty, grid, icon, iconButton, Moving, picture, row, spring, text, wholePicture, fade, art, type App, type Page, type PageDef, type Pic, type Words } from "../../kit/index";

/** What the camera is to its app: the lens (which way, how close), what it sees, and the photos taken. */
export interface CameraService {
  state: { active: boolean; selfie: boolean; zoom: number };
  finder: Pic;
  photos: readonly Photo[];
  /** the landmark the lens is on, if there's one */
  seen(): Words | null;
  /** take one: `then` once it's among the photos */
  take(then: () => void): void;
}
const ZOOMS = [0.5, 1, 2, 5];

/** The camera: what the lens sees, a button to take it, four zooms, the front one, and the photos taken. */
export default app((app: App) => {
  const cam = app.use<CameraService>("camera"), s = cam.state;
  let shots = 0, now: Page | null = null, seen: Words | null = null, looking = false;
  const nearest = () => ZOOMS.reduce((a, z, i) => (Math.abs(Math.log(z / s.zoom)) < Math.abs(Math.log(ZOOMS[a]! / s.zoom)) ? i : a), 0);
  const zoom = (z: number) => { if (!s.selfie) { s.zoom = Math.max(0.5, Math.min(5, z)); now?.refresh(); } };
  const shoot = () => { shots++; now?.refresh(); cam.take(() => now?.refresh()); };

  const finder: PageDef = {
    bare: true, dark: true,
    // (it starts on the main camera, not zoomed)
    shown: p => { now = p; if (!s.active) { s.active = true; s.selfie = false; s.zoom = 1; } seen = cam.seen(); if (!looking) { looking = true; p.every(0.5, () => { const w = cam.seen(); if (nameIn(w) !== nameIn(seen)) { seen = w; p.refresh(); } }); } p.refresh(); },
    hidden: () => { s.active = false; },
    tabs: () => ({ names: ZOOMS.map(String), at: nearest(), go: i => zoom(ZOOMS[i]!) }),
    zoom: d => zoom(s.zoom * Math.exp(d)),
    build: page => {
      const n = cam.photos.length, last = cam.photos[0];
      return col({ grow: 1, bg: 0x000000ff },
        row({ h: 40, pad: [18, 0], spread: "center", at: { top: 44, start: 0, end: 0 } }, seen ? row({ gap: 6 }, icon("pin", 0xffd34dff, 22), text(seen, { weight: 700, ink: 0xffffffff, lines: 1 })) : text(n ? both(`${n} photo${n === 1 ? "" : "s"}`, n === 1 ? "صورة" : n === 2 ? "صورتان" : `${n} صور`) : both("Photo", "صورة"), { weight: 700, ink: 0xffffffff })),
        art({ at: { top: 88, start: 0, end: 0 }, h: 400 }, (b, w, h) => {
          if (cam.finder.ready) b.picture(cam.finder, 0, 0, w, h, 0, 1); else b.box(0, 0, w, h, 0, 0x111318ff);
          for (let i = 1; i < 3; i++) { b.box((w * i) / 3 - 0.5, 0, 1, h, 0, 0xffffff46); b.box(0, (h * i) / 3 - 0.5, w, 1, 0, 0xffffff46); }
        }, true),
        // the flash of it being taken
        new Moving({ at: { top: 88, start: 0, end: 0 }, h: 400, key: "flash" }, shots, (b, w, h, v) => { const t = shots - v; if (t > 0.01) b.box(0, 0, w, h, 0, fade(0xffffffff, Math.min(1, t * 1.3))); }, { time: 0.45, damp: 1 }),
        !s.selfie && row({ at: { top: 438 }, h: 42, r: 21, bg: 0x00000080, pad: 3, gap: 2 }, ...ZOOMS.map((z, i) => col({ w: i === nearest() ? 46 : 38, h: 36, r: 18, bg: i === nearest() ? 0xffffff2e : undefined, align: "center", spread: "center", on: () => zoom(z), key: `zoom-${z}`, name: both(`${z} times`, `${z} مرة`) }, text(i === nearest() ? `${+s.zoom.toFixed(1)}×` : z < 1 ? ".5" : String(z), { size: 16, weight: 700, ink: i === nearest() ? 0xffd34dff : 0xffffffff })))),
        row({ at: { top: 502, start: 0, end: 0 }, h: 84, pad: [26, 0], spread: "between" },
          last ? picture(last.small, { w: 54, h: 54, r: 14, edge: 0xffffff80, on: () => page.push(gallery), name: both("Photos", "الصور"), key: "photos" }) : col({ w: 54, h: 54, r: 14, bg: 0xffffff1f }),
          col({ w: 78, h: 78, r: 39, edge: 0xffffffff, align: "center", spread: "center", on: shoot, name: both("Take photo", "التقط صورة"), first: true, key: "shutter" }, col({ w: 66, h: 66, r: 33, bg: 0xffffffff })),
          iconButton("flip", both("Turn the camera round", "بدّل الكاميرا"), () => { s.selfie = !s.selfie; s.zoom = 1; page.refresh(); }, { w: 54, bg: s.selfie ? 0xffffffff : 0xffffff2e, ink: s.selfie ? 0x12151aff : 0xffffffff, icon: 28, key: "flip" })),
        spring());
    },
  };
  const gallery: PageDef = {
    title: both("Photos", "الصور"),
    build: page => (cam.photos.length ? grid(cam.photos.length, 3, 118, i => picture(cam.photos[i]!.small, { h: 118, r: 10, on: () => page.push(one(i)), name: both(`Photo ${i + 1}`, `صورة ${i + 1}`), halo: 10 }), 5) : empty("photo", both("No photos yet", "لا صور بعد"))),
  };
  function one(i: number): PageDef {
    let at = i, page: Page | null = null;
    const go = (n: number) => { if (n < 0 || n >= cam.photos.length) return; cam.photos[at]?.close(); at = n; cam.photos[at]!.open(() => page?.refresh()); page?.refresh(); };
    return {
      bare: true, dark: true, shown: p => { page = p; go(at); }, hidden: () => cam.photos[at]?.close(),
      tabs: () => ({ names: cam.photos.map((_, k) => String(k)), at, go }),
      build: p => {
        const q = cam.photos[at]!, arrow = (n: number, side: "start" | "end") => n >= 0 && n < cam.photos.length && iconButton(side === "start" ? "back" : "next", side === "start" ? both("Before", "السابقة") : both("After", "التالية"), () => go(n), { bg: 0xffffff2e, ink: 0xffffffff, w: 48, at: { bottom: 50, [side]: 20 }, key: side });
        return col({ grow: 1, bg: 0x000000ff }, wholePicture(q.whole.ready ? q.whole : q.small, { at: { top: 100, start: 0, end: 0 }, h: 400 }),
          iconButton("back", both("Back", "رجوع"), () => p.pop(), { bg: 0xffffff2e, ink: 0xffffffff, at: { top: 48, start: 12 }, key: "back" }), arrow(at - 1, "start"), arrow(at + 1, "end"),
          q.place !== null && text(q.place, { ink: 0xffffffff, weight: 700, side: "center", lines: 1, at: { top: 58, start: 60, end: 60 } }),
          text(`${at + 1} / ${cam.photos.length}`, { ink: 0xffffffff, weight: 650, at: { bottom: 62 } }), spring());
      },
    };
  }
  return finder;
});
const nameIn = (w: Words | null): string => (w === null ? "" : typeof w === "string" ? w : w.en);
