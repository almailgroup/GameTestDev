import type { MenuHooks } from "../ui/menuModel";
import type { Mirror } from "../wardrobe/mirror";
import * as THREE from "three";
import type { Input } from "../../engine/core/Input";
import type { Player } from "../../engine/player/Player";
import type { FollowCamera } from "../../engine/core/FollowCamera";
import type { Drive } from "../drive/Drive";
import type { Pause } from "../ui/pause";
import type { MenuMap, MenuSettings } from "../ui/menuModel";
import { GameMenu } from "../ui/settingsMenu";
import { PhotoMode } from "./PhotoMode";
import { buildViewpoints, type Sites, type Viewpoint, type ViewpointWorld, type ViewWorld } from "./viewpoints";

/**
 * Photo mode and the viewpoints, tied into the game, and the menu that holds them while it's paused
 * (with the settings, the controls and the credits).
 */

export interface ActivityDeps {
  scene: THREE.Scene;
  stage: HTMLElement;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  env: { timeOfDay: number; clock: string };
  input: Input;
  toast: (t: string) => void;
  pause: Pause;
  drive: Drive;
  /** whatever else carries the player (a boat) lets go of them, before they're moved */
  leave?: () => void;
  player: Player;
  follow: FollowCamera;
  floorAt: (x: number, z: number) => number;
  terrainAt: (x: number, z: number) => number;
  dry: (x: number, z: number) => boolean;
  marks: Pick<ViewWorld, "spots" | "places">;
  sites: Sites;
  /** something else is over the game (the map, hover mode, the phone): no menu, no photo mode */
  busy: () => boolean;
  /** another world's viewpoints (real-size Kuwait's) */
  viewpointWorld?: ViewpointWorld | null;
  /** the menu's settings (ui/settings.ts) */
  settings: MenuSettings;
  /** and its map's tab, and the name of the area you're in */
  map?: MenuMap | null;
  area?: () => string;
  /** the wardrobe's, where there's a room to see yourself in */
  mirror?: Mirror | null;
  /** the air base's launches, for the menu */
  launches?: MenuHooks["launches"];
  /** your account, for the menu */
  online?: MenuHooks["online"];
}

export function createActivities(o: ActivityDeps) {
  const viewpoints = buildViewpoints({ height: o.terrainAt, dry: o.dry, ...o.marks }, o.sites, o.terrainAt, o.viewpointWorld ?? null);
  const { drive, player, input } = o;
  const you = () => player.character.root.position;
  const car = () => drive.driving ? drive.debug.find(c => c.driven) ?? null : null;

  const photo = new PhotoMode({
    camera: o.camera, renderer: o.renderer, stage: o.stage, input, env: o.env, toast: o.toast,
    focus: () => { const c = car(); return c ? new THREE.Vector3(c.x, c.y, c.z) : you().clone(); },
    floorAt: o.floorAt, paused: () => o.pause.paused, setPaused: on => o.pause.setPaused(on),
  });

  const visit = (v: Viewpoint) => {
    drive.abandon();
    o.leave?.();
    const at = new THREE.Vector3(v.stand.x, o.floorAt(v.stand.x, v.stand.z) + 0.02, v.stand.z);
    const h = Math.atan2(v.look[0] - at.x, v.look[2] - at.z);
    player.respawn(at, h);
    o.follow.snapBehind(at, h, player.params.height / 100);
    photo.enter(v.clear ? { ...v, eye: clearEye(v) } : v);
  };
  /** The viewpoint's eye raised (6 m at a time, to 90 m) until it's out of any building and sees what it looks at. */
  const clearEye = (v: Viewpoint): [number, number, number] => {
    const sense = player.sense;
    if (!sense) return v.eye;
    const e = new THREE.Vector3(), look = new THREE.Vector3(...v.look), d = new THREE.Vector3(), down = new THREE.Vector3(0, -1, 0);
    for (let up = 0; up <= 90; up += 6) {
      e.set(v.eye[0], v.eye[1] + up, v.eye[2]);
      const roof = sense(e.clone().setY(e.y + 150), down, 150);
      if (roof && roof.point.y > e.y - 1) continue;
      const l = d.subVectors(look, e).length();
      if (!sense(e, d.normalize(), l * 0.8)) return [e.x, e.y, e.z];
    }
    return v.eye;
  };

  // (the map and flying go by the menu's own keys: begun on the next frame, when the press that chose them is over)
  let next: (() => void) | null = null;
  const after = (f: () => void) => () => { next = () => { o.pause.setPaused(false); f(); }; };

  const menu = new GameMenu(o.stage, input, {
    viewpoints,
    // (photo mode from here goes back to the game, not to the menu, when it's done)
    visit: v => { o.pause.setPaused(false); visit(v); },
    photo: () => { o.pause.setPaused(false); photo.enter(); },
    resume: () => o.pause.setPaused(false),
    settings: o.settings, area: o.area, mirror: o.mirror ?? null, launches: o.launches?.map(e => (e.act ? { ...e, act: after(e.act) } : e)),
    online: o.online && Object.assign(Object.create(o.online) as typeof o.online, { entries: o.online.entries.map(e => (e.id === "online.chat" && e.act ? { ...e, act: after(e.act) } : e)) }),
    map: o.map && { ...o.map, open: after(o.map.open), fly: after(o.map.fly) },
  });

  return {
    photo, menu, viewpoints, visit,
    get photoOn(): boolean { return photo.active; },
    /** first thing each frame (after the controller's read): the menu, photo mode's key */
    early(dt: number): void {
      if (next) { const f = next; next = null; f(); }
      menu.update(dt, o.pause.paused && !photo.active && !o.busy());
      if (!photo.active && !menu.open && !o.busy() && input.tapped("KeyK")) photo.enter();
    },
  };
}

export type Activities = ReturnType<typeof createActivities>;
