import { list, num, str, type ServiceSave } from "./save";
import { T, type Text } from "./text";

/** The phone's apps, as they're named in the save and in notices. */
export type AppId =
  | "money" | "food" | "coffee" | "grocery" | "taxi" | "winch" | "cars" | "fines" | "gov" | "maps" | "weather"
  | "messages" | "photos" | "events" | "jobs" | "music" | "calls" | "camera" | "settings";

export interface Notice {
  id: number;
  app: AppId;
  /** game minutes */
  at: number;
  title: Text;
  text: Text;
  read: boolean;
  /** what it's about, for the app to open at (an order, a chat) */
  about?: string;
  /** worth a banner over the game, not only a mark on the app */
  loud: boolean;
}

const KEEP = 40;

/** The one place every service tells the player something. */
export class Notices {
  readonly state: { next: number; list: Notice[] };
  /** grows with every change: a screen redraws when it differs */
  version = 0;
  private readonly fns = new Set<(n: Notice) => void>();

  constructor(private readonly save: ServiceSave, private readonly now: () => number) {
    this.state = save.part({
      name: "notices",
      fresh: () => ({ next: 1, list: [] as Notice[] }),
      mend: raw => {
        const text = (x: unknown): Text | null => { const o = x as Text | undefined; return typeof o?.en === "string" && typeof o.ar === "string" ? T(o.en, o.ar) : null; };
        const l = list(raw && (raw as { list?: unknown }).list, n => {
          const title = text(n.title), t = text(n.text);
          return title && t ? { id: num(n.id, 0), app: str(n.app, "settings") as AppId, at: num(n.at, 0), title, text: t, read: n.read === true, loud: n.loud === true, ...(typeof n.about === "string" ? { about: n.about } : {}) } : null;
        }).slice(0, KEEP);
        return { next: Math.max(1, ...l.map(n => n.id + 1)), list: l };
      },
    });
  }

  post(n: { app: AppId; title: Text; text: Text; about?: string; loud?: boolean }): Notice {
    const it: Notice = { id: this.state.next++, at: this.now(), read: false, loud: n.loud ?? true, app: n.app, title: n.title, text: n.text, ...(n.about ? { about: n.about } : {}) };
    this.state.list.unshift(it);
    this.state.list.length = Math.min(this.state.list.length, KEEP);
    this.version++;
    this.save.touch();
    for (const f of this.fns) f(it);
    return it;
  }

  /** Hear each as it's posted. Returns how to stop. */
  on(fn: (n: Notice) => void): () => void { this.fns.add(fn); return () => void this.fns.delete(fn); }

  unread(app?: AppId): number { let n = 0; for (const x of this.state.list) if (!x.read && (!app || x.app === app)) n++; return n; }

  /** An app's been opened (or all of them cleared). */
  seen(app?: AppId): void {
    let any = false;
    for (const x of this.state.list) if (!x.read && (!app || x.app === app)) { x.read = true; any = true; }
    if (any) { this.version++; this.save.touch(); }
  }
}
