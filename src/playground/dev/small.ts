import * as THREE from "three";
import type { Character } from "../../engine/character/Character";
import { newSeed } from "../../engine/character/params";
import { personFor } from "../../engine/character/people/look";
import type { PhysicsWorld } from "../../engine/physics/PhysicsWorld";
import { bodyZone, type Crowd, type Walker } from "../crowd/Crowd";
import { BALLS, Balls } from "../world/balls";
import { mountDev, type DevDeps, type DevKeys } from "./index";

/**
 * The small world's own developer tools (`?world=small&dev=1`), over the ones both worlds have: the
 * crowd's part of the panel, anyone in it chosen with a right click, and balls to throw.
 */
export function mountSmallDev(d: Omit<DevDeps, "people" | "balls" | "readout"> & { world: PhysicsWorld; crowd: Crowd; camera: THREE.PerspectiveCamera; canvas: HTMLElement }) {
  const { scene, world, player, crowd, camera, input, settings } = d;
  const balls = new Balls(world, scene);
  // a ball struck something: you, or someone in the crowd, react to it (a floor bounce, nobody)
  const ballHit = (at: THREE.Vector3, r: number, j: THREE.Vector3, came: THREE.Vector3) => {
    const zone = bodyZone(player.character, at, r, 0.05, came);
    if (zone) {
      player.struckBy(j, zone.point, zone.part);
      const dv = j.length() / player.character.mass;
      input.rumble(Math.min(1, dv * 2.5), Math.min(1, 0.3 + dv * 2), 90 + dv * 400);
    }
    else crowd.struckBy(at, r, j, settings.fight, came);
  };
  /**
   * Throw a ball: at you (from 4 m away, any side, at your head, chest or legs, leading you if you're
   * moving), or from the camera, where it's looking (at crates, at people).
   */
  const throwBall = (heavy: boolean, atYou = true) => {
    const kind = heavy ? BALLS.heavy : BALLS.light;
    let from: THREE.Vector3, dir: THREE.Vector3, what: string;
    if (atYou) {
      const parts = ["head", "chest", "chest", "pelvis", "thigh_l", "thigh_r"];
      const part = parts[Math.floor(Math.random() * parts.length)]!;
      const target = player.rag.ragdoll.where(part, new THREE.Vector3());
      const a = Math.random() * Math.PI * 2;
      from = target.clone().add(new THREE.Vector3(Math.sin(a) * 4, 0.3, Math.cos(a) * 4));
      // aim where you'll be when it gets there (it drops a little on the way, too)
      const t = from.distanceTo(target) / kind.speed;
      target.add(new THREE.Vector3(player.move.vx * t, 0.5 * world.gravity * t * t, player.move.vz * t));
      dir = target.sub(from);
      what = `at your ${part.replace(/_[lr]$/, "")}`;
    } else {
      from = camera.position.clone();
      dir = camera.getWorldDirection(new THREE.Vector3());
      dir.y += 0.04;
      what = "from the camera";
    }
    const j = balls.throw(kind, from, dir);
    player.lastThrow = `${kind.name[0]!.toUpperCase()}${kind.name.slice(1)} ${what} (${kind.mass} kg at ${kind.speed} m/s: ${j.toFixed(0)} N·s)`;
  };

  // a ring under whoever is chosen for the panel
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.5, 48),
    new THREE.MeshBasicMaterial({ color: "#3fa34d", transparent: true, opacity: 0.9, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  scene.add(ring);
  let chosen: { c: Character; walker: Walker | null } = { c: player.character, walker: null }, crowdSeed = 1, spot = 0;
  const showChosen = () => {
    // (the panel's clip choice starts again with whoever it shows)
    player.override = "";
    dev.panel.show(chosen.c.params, chosen.walker ? "Someone from the crowd" : "You", !chosen.walker);
  };
  const choose = (c: Character, walker: Walker | null) => {
    if (chosen.walker && chosen.walker !== walker) crowd.hold(chosen.walker, false);
    chosen = { c, walker };
    if (walker) crowd.hold(walker, true);
    showChosen();
  };

  const dev = mountDev({
    ...d, readout: true, balls: { ball: throwBall, clearBalls: () => balls.clear() },
    goTo: i => { spot = i; d.goTo(i); },
    people: {
      change(p) {
        if (chosen.walker) { chosen.c.apply(p); crowd.refit(chosen.walker); }
        else player.apply(p);
      },
      randomise() {
        const s = newSeed();
        if (chosen.walker) { chosen.c.apply(personFor(s)); crowd.refit(chosen.walker); }
        else player.apply({ ...personFor(s), mannequin: player.params.mannequin });
        showChosen();
      },
      clip(name) {
        if (chosen.walker) chosen.c.play(name || "M_Relaxed_Stand_Idle_Loop", 0.25);
        else player.override = name;
      },
      crowd(n) { choose(player.character, null); crowd.fill(n, crowdSeed); dev.panel.setLinedUp(false); },
      newCrowd() { choose(player.character, null); crowdSeed++; crowd.fill(crowd.people.length || 30, crowdSeed); dev.panel.setLinedUp(false); },
      lineUp() { crowd.lineUp(); dev.panel.setLinedUp(crowd.linedUp); },
      backToYou() { choose(player.character, null); },
    },
  });

  // right-click someone to choose them for the panel (left click punches; a drag looks around)
  const ray = new THREE.Raycaster();
  d.canvas.addEventListener("contextmenu", e => {
    if (input.dragged || input.mouseLook) return;
    const box = d.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - box.left) / box.width) * 2 - 1, -((e.clientY - box.top) / box.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const targets = [...player.character.pickables, ...crowd.people.flatMap(w => w.c.pickables)];
    const hit = ray.intersectObjects(targets, false)[0];
    if (!hit) return;
    const w = crowd.owner(hit.object);
    if (w) choose(w.c, w);
    else choose(player.character, null);
  });

  return {
    ...dev, balls, throwBall,
    keys(k: DevKeys & { /** a button by you is Y's first: a vehicle, a boat */ prompting: boolean; running: boolean }): void {
      dev.keys(k);
      const n = d.spots.length;
      if (k.pad("Left") && !k.driving) d.goTo(spot = (spot + n - 1) % n);
      if (k.pad("Right") && !k.driving) d.goTo(spot = (spot + 1) % n);
      if (k.world && k.paused && k.pad("RB")) d.step();
      if (!k.world || k.paused || k.driving) return;
      if (input.tapped("KeyF") || k.pad("LB")) throwBall(k.running || input.tappedShift("KeyF"));
      if (input.tapped("KeyT") || (k.pad("Y") && !k.prompting)) throwBall(k.running || input.tappedShift("KeyT"), false);
    },
    physicsStep: (dt: number) => balls.physicsStep(dt, settings.gravity, ballHit),
    draw(animDt: number, alpha: number): void {
      balls.update(animDt);
      balls.draw(alpha);
      const p = chosen.c.root.position;
      ring.position.set(p.x, p.y + 0.01, p.z);
      ring.visible = !!chosen.walker;
    },
  };
}
