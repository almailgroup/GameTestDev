import type { CameraService } from "../camera/app";
import { art, both, button, card, cell, col, empty, face, fade, gap, group, icon, note, picture, row, rows, scroll, text, theme, type App, type Node, type Page, type PageDef, type Pic, type Words } from "../../kit/index";
import { did, done, farText, givenOnce, goThere, looking, when, serviceApp, type Services } from "../shared/going";
import { fromThumb, Scenes } from "./scene";

type Post = ReturnType<Services["photos"]["feed"]>[number];

/** Pictures: the last one you took, to share; everybody's, one under another; one of them, with what's said of it and the way there. */
export default serviceApp((app: App, s: Services) => {
  const p = s.photos, cam = app.use<CameraService>("camera"), scenes = new Scenes(), given = givenOnce(app);
  /** the picture itself: from the camera while it has it, else the small copy that's kept, else painted */
  const image = (x: { thumb: string | null; scene?: Post["scene"] }): Pic => {
    const mine = x.thumb ? cam.photos.find(q => q.thumb === x.thumb) : undefined;
    return mine ? mine.small : x.thumb ? fromThumb(x.thumb) : scenes.of(x.scene ?? { place: null, hour: 12, sky: "clear" });
  };
  const shown = (page: Page): void => looking(page, 0.06, () => void scenes.next());
  const likes = (x: Post): Node => row({ gap: 7 }, icon("heart", x.liked ? "bad" : "soft", 24), text(String(x.likes), { weight: 700, size: "note" }));

  const one = (id: string): PageDef => {
    const it = () => p.feed(80).find(x => x.id === id);
    return {
      title: () => it()?.name ?? "", watch: () => [p], shown,
      build: page => {
        const x = it();
        if (!x) return col({});
        return col({ gap: 12 },
          picture(image(x), { h: x.mine && x.thumb ? 300 : 200, r: 20 }),
          row({ gap: 10, pad: [4, 0] }, col({ grow: 1, gap: 1 }, text(x.mine ? x.place : x.caption, { weight: 650 }), note(x.mine ? when(x.at, s.clock.now) : x.place, { lines: 2 })), x.mine ? likes(x) : null),
          !x.mine && group(cell(x.liked ? both("You like it", "أعجبتك") : both("Like", "أعجبني"), { lead: icon("heart", x.liked ? "bad" : "ink"), end: String(x.likes), key: "like", first: true, on: () => { p.like(id); page.refresh(); } })),
          x.comments.length > 0 && card({ gap: 12, pad: 14 }, ...x.comments.map(c => row({ gap: 10, align: "start" }, face(c.name, 36), col({ grow: 1, gap: 0 }, text(c.name, { size: 16, weight: 650, ink: "soft" }), text(c.text, { size: "note" }))))),
          x.mine && !x.comments.length && note(both("Nobody's said anything yet", "لا تعليقات بعد"), { pad: [4, 0] }),
          x.mine ? group(cell(both("Delete", "احذف"), { lead: "trash", key: "delete", on: () => page.sheet({ title: both("Delete this picture?", "تحذف الصورة؟"), build: (_v, close) => col({ gap: 10 }, button(both("Keep it", "أبقِها"), close, { first: true }), button(both("Delete", "احذف"), () => { close(); page.pop(); p.remove(id); }, { kind: "bad", key: "sure" })) }) }))
            : null);
      },
      action: page => { const x = it(); return x && !x.mine ? { label: both("Go there", "اذهب إلى هناك"), on: () => { s.world.mark({ ...x.spot, name: x.place as { en: string; ar: string } }); done(app, page, x.place); } } : null; },
    };
  };

  const post = (page: Page, x: Post): Node => col({ key: `post-${x.id}`, name: x.mine ? both("Your picture", "صورتك") : x.caption, on: () => page.push(one(x.id)), r: 20, bg: "card", clip: true, feel: "shade" },
    row({ gap: 10, pad: [12, 10] }, face(x.name, 38), col({ grow: 1, gap: 0 }, row({ gap: 8 }, text(x.name, { weight: 700, size: "note", lines: 1, grow: 1 }), note(when(x.at, s.clock.now), { size: 15, lines: 1 })), note(x.place, { size: 16, lines: 2 }))),
    picture(image(x), { h: 180 }),
    row({ gap: 12, pad: [14, 9] }, text(x.mine ? (x.comments[0]?.text ?? both("Shared", "نُشرت")) : x.caption, { size: "note", lines: 2, grow: 1 }), likes(x)));
  /** a ring round a face: what's going on there now */
  const story = (page: Page, x: { name: Words; place: Words & object; spot: { x: number; z: number }; now: boolean }, i: number): Node => col({ w: 70, align: "center", gap: 4, key: `story-${i}`, name: x.place, halo: 18, on: () => goThere(app, page, x.place, both(`${x.now ? "On now, " : ""}${en(farText(s, x.spot))} away`, `${x.now ? "الآن، " : ""}يبعد ${ar(farText(s, x.spot))}`), () => s.world.mark({ ...x.spot, name: x.place as { en: string; ar: string } })) },
    col({ w: 60, h: 60, r: 30, align: "center", spread: "center" }, art({ at: { top: 0, start: 0 }, w: 60, h: 60 }, (b, w) => b.arc(0, 0, w, 3.4, 0, 6.283, x.now ? theme.bad : theme.accent)), x.now ? col({ w: 48, h: 48, r: 24, bg: fade(theme.bad, 0.16), align: "center", spread: "center" }, icon("pin", "bad", 26)) : face(x.name, 48)),
    text(x.now ? x.name : x.place, { size: 15, weight: 550, lines: 2, side: "center" }));

  return {
    title: app.card.name, watch: () => [p],
    shown: page => { shown(page); const g = given(); if (g && p.feed(80).some(x => x.id === g)) page.push(one(g)); },
    build: page => {
      const last = p.ready, feed = p.feed(), st = p.stories();
      const pic = last && (cam.photos.find(q => q.thumb === last.thumb) ?? cam.photos[0]);
      return col({ gap: 12 },
        last ? card({ pad: 12, gap: 12 }, row({ gap: 12 }, pic ? picture(pic.small, { w: 74, h: 96, r: 12 }) : col({ w: 74, h: 96, r: 12, bg: "well", align: "center", spread: "center" }, icon("photo", "soft", 32)), col({ grow: 1, gap: 2 }, text(both("Your last picture", "آخر صورة لك"), { weight: 700 }), note(last.place, { lines: 2 }))),
          button(both("Post it", "انشرها"), () => { if (did(page, p.post())) page.refresh(); }, { key: "post", first: true, h: 48 }))
          : button(both("Take a picture", "التقط صورة"), () => app.open("camera"), { icon: "camera", key: "take", kind: "soft", first: true }),
        st.length > 0 && scroll({ sideways: true, key: "stories", pad: [0, 2] }, row({ gap: 6 }, ...st.map((x, i) => story(page, x, i)))),
        feed.length ? rows(feed.length, 292, i => col({ pad: [0, 0, 12, 0] }, post(page, feed[i]!))) : empty("photo", both("Nobody's posted yet today", "لا صور جديدة اليوم")), gap(2));
    },
  };
});
const en = (w: Words): string => (typeof w === "string" ? w : w.en), ar = (w: Words): string => (typeof w === "string" ? w : w.ar);
