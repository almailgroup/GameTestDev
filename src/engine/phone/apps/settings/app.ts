import type { Settings } from "../../os/settings";
import { app, both, col, group, picture, row, slider, tabs, text, theme, toggle, type App, type Node, type PageDef, type Pic, type Words } from "../../kit/index";

const head = (w: Words): Node => text(w, { weight: 700, size: 20, pad: [6, 4, 0, 4] });
const LOOKS = ["auto", "light", "dark"] as const;

/** Settings: one list. The language, the look, the wallpaper, how bright, the sound. */
export default app((app: App) => {
  const s = app.use<Settings>("settings"), phone = app.use<{ around(): number; wallpapers: readonly Words[]; small(i: number): Pic }>("phone");
  const page: PageDef = {
    title: both("Settings", "الإعدادات"),
    build: p => {
      const set = (f: () => void) => () => { f(); p.refresh(); }, auto = s.get("bright") === null;
      return col({ gap: 12 },
        head(both("Language", "اللغة")), tabs(["English", "العربية"], s.get("tongue") === "ar" ? 1 : 0, i => s.set("tongue", i ? "ar" : "en")),
        head(both("Look", "المظهر")), tabs([both("Auto", "تلقائي"), both("Light", "فاتح"), both("Dark", "داكن")], LOOKS.indexOf(s.get("look")), i => s.set("look", LOOKS[i]!)),
        head(both("Wallpaper", "الخلفية")),
        row({ gap: 10 }, ...phone.wallpapers.map((w, i) => col({ grow: 1, gap: 6, on: () => s.set("wallpaper", i), name: w, key: `wall-${i}`, halo: 16 },
          picture(phone.small(i), { h: 168, r: 16, edge: s.get("wallpaper") === i ? theme.accent : "line" }), text(w, { size: 16, weight: s.get("wallpaper") === i ? 700 : 500, side: "center", lines: 1 })))),
        head(both("Brightness", "السطوع")), slider(s.get("bright") ?? phone.around(), v => { s.set("bright", v); p.refresh(); }, { icon: "sun", name: both("Brightness", "السطوع"), bg: undefined }),
        group(toggle(both("By itself", "تلقائي"), auto, on => set(() => s.set("bright", on ? null : phone.around()))())),
        head(both("Notifications", "الإشعارات")),
        group(toggle(both("Show them", "أظهرها"), s.get("banners"), on => set(() => s.set("banners", on))()), toggle(both("Their sound", "صوتها"), s.get("sounds"), on => set(() => s.set("sounds", on))())),
        head(both("Sound", "الصوت")), slider(s.volume, v => { s.volume = v; p.refresh(); }, { icon: "volume", name: both("Volume", "مستوى الصوت") }),
        group(toggle(both("Sound", "الصوت"), s.sound, on => set(() => { s.sound = on; })()), toggle(both("Vibrate", "الاهتزاز"), s.buzz, on => set(() => { s.buzz = on; })())));
    },
  };
  return page;
});
