import type { Services } from "../../../../game/services/index";
import { appIcon, both, col, icon, iconButton, map, type App, type ArtName, type Look, type MapLook, type MapName, type MapView, type Node, type Page, type Spot } from "../../kit/index";
import { countryMap, youOn } from "./country";

interface At { x: number; z: number }
/** how far it may be from where it's shown before it's simply put there, m; and what the map leaves round the two it shows */
const LEAP = 600, ROOM = 1.55;
/** back to you: this many metres across */
const CLOSE = 900;

/**
 * A map of something on its way: a taxi, a rider, a truck; or only of you, going about. It follows it, keeping it and where it's
 * going both in sight, until it's moved by hand. The services only say where it is a few times a second;
 * here it glides, and the screen's drawn again only when it has moved enough to be seen.
 */
export class OnWay {
  private x = NaN; private z = NaN;
  private drawnX = NaN; private drawnZ = NaN;
  private view: MapView | null = null;
  private set: { x: number; z: number; across: number } | null = null;
  private mine = true;
  private last = 0;
  private said = 0;
  private turned = 0;
  private stop: (() => void) | null = null;
  private page: Page | null = null;

  constructor(private readonly app: App, private readonly s: Services, private readonly o: {
    icon?: ArtName;
    /** where it is now, and where it's going (you, if not said) */
    it: () => At | null; to?: () => At | null;
    way?: () => readonly Spot[] | null;
    pins?: () => NonNullable<MapLook["pins"]>;
    names?: () => readonly MapName[];
    /** you're in it */
    aboard?: () => boolean;
    /** nothing's coming: it's you that's kept in the middle, this many metres across */
    just?: number;
  }) {}

  /** (from the page's `shown`) */
  start(page: Page): void {
    this.stop?.();
    this.page = page; this.last = page.now; this.mine = true; this.set = null;
    this.stop = page.every(0, () => this.follow(page));
  }

  private goal(): At { return this.o.to?.() ?? this.s.world.you(); }
  private fit(w: number, h: number): { x: number; z: number; across: number } {
    const to = this.goal();
    if (this.o.just) return { x: to.x, z: to.z, across: this.o.just };
    const x = Number.isNaN(this.x) ? to.x : this.x, z = Number.isNaN(this.z) ? to.z : this.z;
    return { x: (x + to.x) / 2, z: (z + to.z) / 2, across: Math.max(420, Math.abs(x - to.x) * ROOM, Math.abs(z - to.z) * ROOM * 1.15 * (w / Math.max(1, h))) };
  }
  private get it(): At | null { return this.o.just ? this.s.world.you() : this.o.it(); }
  private put(): void { const { it } = this; if (it) { this.x = it.x; this.z = it.z; } }

  private follow(page: Page): void {
    const dt = Math.min(0.1, page.now - this.last), { it } = this, v = this.view;
    this.last = page.now;
    const { o } = this;
    if (!it) return;
    // (the minutes beside it)
    if ((this.said += dt) > 4) { this.said = 0; page.refresh(); }
    if (!v?.kept) return;
    if (Number.isNaN(this.x) || Math.hypot(it.x - this.x, it.z - this.z) > LEAP) this.put();
    const k = 1 - Math.exp(-dt * 3.2);
    this.x += (it.x - this.x) * k; this.z += (it.z - this.z) * k;
    const now = v.at, m = now.across / Math.max(1, v.w);
    if (Math.hypot(this.x - this.drawnX, this.z - this.drawnZ) > m * 0.2 || Number.isNaN(this.drawnX) || (o.just && Math.abs(this.s.world.you().yaw - this.turned) > 0.04)) { this.turned = this.s.world.you().yaw; this.drawnX = this.x; this.drawnZ = this.z; page.stir(); }
    // (moved by hand: it's left where it was put)
    if (this.set && (Math.abs(now.x - this.set.x) > m * 3 || Math.abs(now.z - this.set.z) > m * 3 || Math.abs(Math.log2(now.across / this.set.across)) > 0.02)) this.mine = false;
    if (!this.mine) return;
    const f = this.fit(v.w, v.h);
    if (this.set && Math.hypot(f.x - this.set.x, f.z - this.set.z) < this.set.across * 0.06 && Math.abs(Math.log2(f.across / this.set.across)) < 0.22) return;
    v.look_([f.x, f.z], f.across); this.set = f;
    page.stir();
  }

  /** Back to you: you in the middle, close by. Pressed again there, all it shows is in sight again. */
  private me(): void {
    const v = this.view, y = this.s.world.you();
    if (!v?.kept) return;
    const { x, z, across } = v.at;
    if (this.o.just || (Math.hypot(x - y.x, z - y.z) < across * 0.05 && across < CLOSE * 1.05)) { this.mine = true; this.set = null; }
    else { this.mine = false; v.look_([y.x, y.z], CLOSE); }
    this.page?.stir();
  }

  /** The map itself. */
  node(look: Look = {}): Node {
    const c = countryMap(this.app, this.s), { o } = this;
    if (Number.isNaN(this.x)) this.put();
    const f = this.fit(268, 240), way = o.way?.();
    const pin = col({ w: 44, h: 44, r: 14, bg: 0xffffffff, shadow: true, align: "center", spread: "center" }, appIcon(o.icon ?? "taxi", 36));
    return (this.view = map({
      corner: iconButton("me", both("Back to me", "موقعي"), () => this.me(), { key: "me", w: 42, bg: "card", ink: "accent", shadow: true }),
      r: 20, key: "way", ...look, ground: c.ground, names: o.names ? [...o.names(), ...c.names] : c.names, middle: [f.x, f.z], across: f.across, near: 200, within: [-90000, -90000, 80000, 110000],
      you: o.aboard?.() ? undefined : youOn(this.s), way: way ?? undefined,
      pins: [...(o.to ? [{ at: (): Spot => { const g = this.goal(); return [g.x, g.z]; }, node: icon("pin", "bad", 40), foot: true }] : []), ...(o.pins?.() ?? []), ...(o.icon && o.it() ? [{ at: (): Spot => [this.x, this.z], node: pin }] : [])],
    }));
  }
}
