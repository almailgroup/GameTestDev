import type { PhoneUI } from "../../../engine/phone/PhoneUI";
import type { Services } from "../index";
import type { AppId } from "../notices";
import { dateOf } from "../weather";

/** how long a shared picture's small copy may be, as text (photos.ts keeps no more) */
const THUMB = 24_000;

/** What it tells of is open in the hand already: the app's own page shows it (of the chats, that chat or the list of them). */
export const open = (ui: PhoneUI, n: { app: string; about?: string }): boolean => ui.front === n.app && (ui.about === undefined || ui.about === n.about);

/**
 * Where the services and the phone meet: what's told goes to the phone (a quiet thing only marks its
 * app's icon), the messages' count is how many aren't read, the weather and the date on the home
 * screen are the forecast's, and a photo taken is the picture there is to share. Returns what keeps
 * the counts right, once a frame. `aim`: which way the phone's camera looks, radians; `out`: is it in the hand?
 */
export function joinPhone(ui: PhoneUI, s: Services, aim: () => number, out: () => boolean): () => void {
  s.notices.on(n => {
    if (out() && open(ui, n)) return;
    if (n.loud) ui.notify(n.app, { title: n.title, text: n.text, on: () => ui.open(n.app, n.about) });
    else if (ui.front !== n.app) ui.badge(n.app, ui.count_(n.app) + 1);
  });
  // (what was told before and never opened)
  for (const id of new Set(s.notices.state.list.map(n => n.app))) ui.badge(id, s.notices.unread(id));
  ui.degrees = () => s.weather.now.temp;
  ui.day = () => { const d = dateOf(s.clock.day); return new Date(YEAR, d.month, d.date); };
  ui.landmark = () => s.camera.inView(s.world.you(), aim())?.name ?? null;
  ui.onPhoto = p => {
    const you = s.world.you(), from = { x: you.x, z: you.z, yaw: aim() };
    p.place = s.photos.took("", from)?.name ?? s.photos.ready?.place ?? null;
    // (its small copy a moment later: a frame's a frame)
    const keep = s.photos.picture();
    setTimeout(() => keep(p.makeThumb(THUMB)), 60);
  };
  let front: string | null = null, seen = -1;
  return () => {
    if (ui.front === front && s.messages.version === seen) return;
    if (ui.front !== front && ui.front) s.notices.seen(ui.front as AppId);
    front = ui.front; seen = s.messages.version;
    if (ui.count_("messages") !== s.messages.unread) ui.badge("messages", s.messages.unread);
  };
}
/** a year whose first of March is a Sunday, as the game's first day is */
const YEAR = 2026;
