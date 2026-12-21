import * as THREE from "three";
import type { Input } from "../../engine/core/Input";
import type { Player } from "../../engine/player/Player";
import type { FollowCamera } from "../../engine/core/FollowCamera";
import type { Road } from "../../world/traffic/roads";
import type { Drive } from "../drive/Drive";
import type { Minimap } from "../ui/Minimap";
import { PhotoMode } from "../photo/PhotoMode";
import { buildViewpoints, ViewpointLog, type Sites, type Viewpoint, type ViewpointWorld } from "../photo/viewpoints";
import { Challenges } from "./Challenges";
import { makeFixture } from "./fixture";
import { ActivityMenu, type MenuOption } from "./menu";
import { buildCourses, type MapMarks } from "./routes";
import { browserStore } from "./run";

/**
 * The game's things to do, tied into it: the driving challenges, the viewpoints to find, photo
 * mode, and the menu that holds them while the game's paused.
 */

export interface ActivityDeps {
  scene: THREE.Scene;
  stage: HTMLElement;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  env: { timeOfDay: number; clock: string };
  input: Input;
  toast: (t: string) => void;
  minimap: Minimap;
  tools: { readonly paused: boolean; setPaused: (on: boolean) => void };
  drive: Drive;
  player: Player;
  follow: FollowCamera;
  floorAt: (x: number, z: number) => number;
  terrainAt: (x: number, z: number) => number;
  dry: (x: number, z: number) => boolean;
  roads: Road[];
  marks: MapMarks;
  sites: Sites;
  /** something else is over the game (the map, hover mode, the phone): no menu, no photo mode */
  busy: () => boolean;
  /** for the fixture (development) */
  country?: Parameters<typeof makeFixture>[2] | null;
  city?: [number, number, number];
  /** another world's viewpoints (real-size Kuwait's) */
  viewpointWorld?: ViewpointWorld | null;
  /** the settings the pause menu switches (the fog) */
  options?: MenuOption[];
}

export function createActivities(o: ActivityDeps) {
  const store = browserStore();
  const world = { roads: o.roads, height: o.terrainAt, dry: o.dry, ...o.marks };
  const { courses, errors } = buildCourses(world);
  if (errors.length) console.warn("challenges not laid:", errors);
  const viewpoints = buildViewpoints(world, o.sites, o.terrainAt, o.viewpointWorld ?? null);
  const found = new ViewpointLog(store);
  const { drive, player, input } = o;
  const you = () => player.character.root.position;
  const car = () => drive.driving ? drive.debug.find(c => c.driven) ?? null : null;

  const challenges = new Challenges(courses, {
    scene: o.scene, stage: o.stage, store, toast: o.toast,
    vehicle: () => { const c = car(); return c ? { x: c.x, y: c.y, z: c.z, speed: drive.status?.speed ?? 0 } : null; },
    you: () => you(),
    place: c => {
      drive.abandon();
      // (you a step to the left of the start line, so the vehicle brought alongside stands on it)
      const h = c.start.heading, x = c.start.x + Math.cos(h) * 2.8, z = c.start.z - Math.sin(h) * 2.8;
      const at = new THREE.Vector3(x, o.floorAt(x, z) + 0.02, z);
      player.respawn(at, h);
      // (where the player's drawn moves with the next frame: the vehicle's brought to where they are now)
      player.character.root.position.copy(at);
      o.follow.snapBehind(at, h, player.params.height / 100);
      drive.summon(c.vehicle);
      drive.enterNearest(9, false);
      return drive.driving || drive.boarding !== null;
    },
    boarding: () => drive.boarding !== null,
    hold: on => { drive.testWish = on ? { throttle: 0, brake: 1, steer: 0, handbrake: true } : null; },
    showCourse: c => o.minimap.setCourse(c),
    rumble: (a, b, ms) => input.rumble(a, b, ms),
    device: () => input.lastDevice,
  });

  const photo = new PhotoMode({
    camera: o.camera, renderer: o.renderer, stage: o.stage, input, env: o.env, toast: o.toast,
    focus: () => { const c = car(); return c ? new THREE.Vector3(c.x, c.y, c.z) : you().clone(); },
    floorAt: o.floorAt, paused: () => o.tools.paused, setPaused: on => o.tools.setPaused(on),
  });

  const visit = (v: Viewpoint) => {
    drive.abandon();
    challenges.stop(false);
    const at = new THREE.Vector3(v.marker.x, o.floorAt(v.marker.x, v.marker.z) + 0.02, v.marker.z);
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

  const menu = new ActivityMenu(o.stage, input, {
    courses, records: challenges.records, viewpoints, found,
    current: () => challenges.current,
    start: c => { o.tools.setPaused(false); challenges.start(c); },
    quit: () => { o.tools.setPaused(false); challenges.stop(); },
    // (photo mode from here goes back to the game, not to the menu, when it's done)
    visit: v => { o.tools.setPaused(false); visit(v); },
    photo: () => { o.tools.setPaused(false); photo.enter(); },
    resume: () => o.tools.setPaused(false),
    options: o.options,
  });

  // the viewpoints' markers: a ring on the ground and a slowly turning diamond over it
  const marks = viewpoints.map(v => {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(Math.min(v.radius, 14) - 0.8, Math.min(v.radius, 14), 40), mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.12;
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.9), mat);
    gem.scale.y = 1.5;
    gem.position.y = 3.2;
    g.add(ring, gem);
    g.position.set(v.marker.x, Math.max(v.marker.y, o.floorAt(v.marker.x, v.marker.z)), v.marker.z);
    g.name = `viewpoint ${v.id}`;
    o.scene.add(g);
    return { v, g, mat, gem };
  });
  const tint = () => { for (const m of marks) m.mat.color.set(found.has(m.v.id) ? "#9fd8ff" : "#ffd166"); };
  tint();
  let lookWait = 0;

  return {
    challenges, photo, menu, viewpoints, found, courses,
    get photoOn(): boolean { return photo.active; },
    /** first thing each frame (after the controller's read): the menu, photo mode's key, the results card */
    early(dt: number): void {
      menu.update(dt, o.tools.paused && !photo.active && !o.busy() && !challenges.carding);
      if (!photo.active && !menu.open && !o.busy() && input.tapped("KeyK")) photo.enter();
      if (challenges.carding && !menu.open) {
        if (input.tapped("Enter") || input.padTapped("A")) challenges.cardChoice("again");
        else if (input.tapped("Escape") || input.padTapped("B")) challenges.cardChoice("close");
      }
    },
    /** each frame once the vehicles have moved: the challenge under way, the viewpoints found */
    frame(dt: number, paused: boolean, time: number): void {
      challenges.update(dt, paused || photo.active, time);
      const me = you();
      for (const m of marks) {
        m.gem.rotation.y = time * 1.2;
        m.gem.position.y = 3.2 + Math.sin(time * 2) * 0.25;
        m.g.visible = !photo.active;
        // (the diamond out of the way, overhead, once you're standing at a viewpoint you've found)
        m.gem.visible = !found.has(m.v.id) || Math.hypot(me.x - m.v.marker.x, me.z - m.v.marker.z) > 8;
      }
      lookWait -= dt;
      if (lookWait > 0 || paused) return;
      lookWait = 0.25;
      const c = car(), p = c ?? you();
      for (const v of found.visit(viewpoints, p.x, p.y, p.z)) {
        o.toast(`Viewpoint discovered: ${v.name} · visit it from the pause menu (${input.lastDevice === "controller" ? "Menu" : input.lastDevice === "touch" ? "Pause" : "P"})`);
        input.rumble(0.2, 0.4, 120);
        tint();
      }
    },
    visit,
    /** (development) the snapshot the tests lay the courses on */
    fixture: () => (o.country && o.city ? makeFixture(o.roads, o.marks, o.country, o.city) : null),
    errors,
  };
}

export type Activities = ReturnType<typeof createActivities>;
