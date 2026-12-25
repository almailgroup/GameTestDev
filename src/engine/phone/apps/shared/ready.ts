import type { Services } from "../../../../game/services/index";
import { appIcon, both, col, text, type App, type Page, type PageDef } from "../../kit/index";

/**
 * An app's first page, made with the game's services. They come a moment after the game starts: an app
 * opened before that shows its icon and "one moment", and fills in by itself.
 */
export function withServices(app: App, make: (s: Services) => PageDef): PageDef {
  let page: PageDef | null = null;
  const there = () => (page ??= app.has("services") ? make(app.use<Services>("services")) : null);
  if (there()) return page!;
  const wait: PageDef = { fixed: true, build: () => col({ grow: 1, align: "center", spread: "center", gap: 16 }, appIcon(app.card.icon, 84), text(both("One moment", "لحظة"), { ink: "soft", weight: 600 })) };
  const shown = (p: Page) => {
    if (there()) { page!.shown?.(p); return; }
    const stop = p.every(0.3, () => { if (!there()) return; stop(); seen = page!.watch?.(p) ?? []; page!.shown?.(p); p.refresh(); });
  };
  // (what it watches is asked for once, before there's anything to watch)
  let seen: readonly { readonly version: number }[] = [];
  const watch = () => [{ get version() { let v = 0; for (const w of seen) v += w.version; return v; } }];
  return new Proxy(wait, { get: (_w, k) => (k === "shown" ? shown : k === "watch" ? watch : (page ?? wait)[k as keyof PageDef]) });
}
