import * as THREE from "three";
import type { Input } from "../../engine/core/Input";
import type { Player } from "../../engine/player/Player";
import type { FollowCamera } from "../../engine/core/FollowCamera";
import type { Drive } from "../drive/Drive";
import { PauseMenu, type MenuOption } from "../ui/pauseMenu";
import { PhotoMode } from "./PhotoMode";
import { buildViewpoints, type Sites, type Viewpoint, type ViewpointWorld, type ViewWorld } from "./viewpoints";

/**
 * Photo mode and the viewpoints, tied into the game, and the menu that holds them while it's paused.
 */

export interface ActivityDeps {
  scene: THREE.Scene;
  stage: HTMLElement;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  env: { timeOfDay: number; clock: string };
  input: Input;
  toast: (t: string) => void;
  tools: { readonly paused: boolean; setPaused: (on: boolean) => void };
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
  /** the settings the pause menu switches (the fog) */
  options?: MenuOption[];
}

export function createActivities(o: ActivityDeps) {
  const viewpoints = buildViewpoints({ height: o.terrainAt, dry: o.dry, ...o.marks }, o.sites, o.terrainAt, o.viewpointWorld ?? null);
  const { drive, player, input } = o;
  const you = () => player.character.root.position;
  const car = () => drive.driving ? drive.debug.find(c => c.driven) ?? null : null;

  const photo = new PhotoMode({
    camera: o.camera, renderer: o.renderer, stage: o.stage, input, env: o.env, toast: o.toast,
    focus: () => { const c = car(); return c ? new THREE.Vector3(c.x, c.y, c.z) : you().clone(); },
    floorAt: o.floorAt, paused: () => o.tools.paused, setPaused: on => o.tools.setPaused(on),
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

  const menu = new PauseMenu(o.stage, input, {
    viewpoints,
    // (photo mode from here goes back to the game, not to the menu, when it's done)
    visit: v => { o.tools.setPaused(false); visit(v); },
    photo: () => { o.tools.setPaused(false); photo.enter(); },
    resume: () => o.tools.setPaused(false),
    options: o.options,
  });

  return {
    photo, menu, viewpoints, visit,
    get photoOn(): boolean { return photo.active; },
    /** first thing each frame (after the controller's read): the menu, photo mode's key */
    early(dt: number): void {
      menu.update(dt, o.tools.paused && !photo.active && !o.busy());
      if (!photo.active && !menu.open && !o.busy() && input.tapped("KeyK")) photo.enter();
    },
  };
}

export type Activities = ReturnType<typeof createActivities>;
