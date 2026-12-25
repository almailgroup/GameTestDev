import type { Phone } from "../../../engine/phone/Phone";
import type { PlaceName } from "../../../world/real/places";
import type { Site } from "../../../world/real/sites";
import { DriveGraph, unpackGraph } from "../driveGraph";
import { createServices, type Services } from "../index";
import { T, type Text } from "../text";
import { type LiveOptions, LiveWorld } from "./LiveWorld";
import { joinPhone } from "./phone";
import type { PhoneShot } from "./ride";

/**
 * The phone's services in the running game. game.ts starts them once it's under way (they're a piece
 * of the game fetched by itself), and calls these few things from its frame.
 */
export interface LiveServices {
  /** everything the apps show and do (services/index.ts) */
  readonly services: Services;
  readonly world: LiveWorld;
  /** the player's in the back of a car: it has their body, and the camera */
  readonly riding: boolean;
  readonly inCabin: boolean;
  readonly prompting: boolean;
  readonly action: string | null;
  /** the action button's something of theirs, before a car parked close by */
  readonly first: boolean;
  /** at the start of a frame: what the action button does here (`game`: the game has the controls), and the services' own turn */
  early(dt: number, real: number, game: boolean): void;
  /** riding: looking about */
  look(dx: number, dy: number, zoom: number): void;
  /** once the traffic's drawn where it is */
  late(dt: number): void;
  /** riding: the picture from the back seat, or of the phone they've got out (`phone`: where that's looked at from) */
  view(dt: number, phone: PhoneShot | null): void;
  /** put somewhere else */
  abandon(): void;
}

const SKIP = T("Skip the ride", "وصّلني على طول");

export function startServices(o: Omit<LiveOptions, "say"> & { names: readonly PlaceName[]; sites: readonly Site[]; phone: Phone; toast: (t: string) => void; onFine?: { onFine: ((f: { speed: number; limit: number; kwd: number; road: Text; plate: string; id: number }) => void) | null } | null }): LiveServices {
  let services: Services | null = null;
  const world = new LiveWorld({ ...o, say: t => services?.settings.pick(t) ?? t.en });
  const { ui } = o.phone;
  const store = typeof localStorage === "undefined" ? null : localStorage;
  const s = services = createServices({
    world, store, bank: ui.bank, names: o.names, sites: o.sites,
    phone: { get lang() { return ui.settings.get("tongue"); }, get banners() { return ui.settings.get("banners"); }, get sounds() { return ui.settings.get("sounds"); } },
    streets: () => fetch(`${import.meta.env.BASE_URL}assets/real/drive.bin`).then(async r => (r.ok ? new DriveGraph(unpackGraph(new Uint8Array(await r.arrayBuffer()))) : null)),
  });
  if (o.onFine) o.onFine.onFine = f => s.fines.flashed(f);
  // the phone's apps show and do all of it (`app.use<Services>("services")`); what's told is the phone's to show, and with
  // it put away it's said on the screen, as everything else the game has to say is
  ui.give("services", s);
  const counts = joinPhone(ui, s, () => o.phone.facing, () => o.phone.out);
  s.notices.on(n => {
    if (o.phone.out) return;
    if (n.loud && s.settings.state.banners) o.toast(`${s.settings.pick(n.title)}${n.text.en ? `: ${s.settings.pick(n.text)}` : ""}`);
  });
  const leave = () => s.leave();
  addEventListener("pagehide", leave);
  document.addEventListener("visibilitychange", () => { if (document.hidden) { leave(); world.radio.pause(true); } });
  const skip = { text: SKIP, act: () => void s.taxi.skip() };
  return {
    services: s, world,
    get riding() { return world.ride.on; },
    get inCabin() { return world.ride.inCabin; },
    get prompting() { return world.prompting; },
    get action() { return world.action; },
    get first() { return world.first; },
    early(dt, real, game) {
      if (world.ride.on && game && (o.input.tapped("KeyV") || o.input.padTapped("LB") || o.input.padTapped("Touchpad"))) world.ride.toggle();
      world.early(dt, real, game, skip);
      s.tick(dt);
      counts();
    },
    look: (dx, dy, zoom) => world.ride.look(dx, dy, zoom),
    late: dt => world.late(dt),
    view: (dt, phone) => world.ride.view(dt, phone),
    abandon: () => world.abandon(),
  };
}
