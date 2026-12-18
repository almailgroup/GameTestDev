import * as THREE from "three";
import "./styles.css";
import { loadCharacters } from "./engine/character/assets";
import type { Character } from "./engine/character/Character";
import { fromSeed, newSeed, type BodyParams } from "./engine/character/params";
import { FollowCamera } from "./engine/core/FollowCamera";
import { Input } from "./engine/core/Input";
import { PhysicsWorld } from "./engine/physics/PhysicsWorld";
import { Player, START } from "./engine/player/Player";
import { bodyZone, Crowd, strikeZone, type Walker } from "./playground/crowd/Crowd";
import { Hud } from "./playground/debug/Hud";
import { PhysicsView } from "./playground/debug/PhysicsView";
import { load } from "./playground/settings";
import { createTools } from "./playground/ui/devtools";
import { createPanel } from "./playground/ui/panel";
import { Course } from "./playground/world/course";
import { buildPlain } from "./playground/world/plain";
import { BALLS, Balls } from "./playground/world/balls";
import { Flag } from "./playground/world/flag";

/**
 * The physics playground (docs/PLAN.md §5, milestone 2: moving with weight). You play a person made
 * from the character template, on Jolt's character controller, around a test course; a crowd walks
 * nearby. The panel edits anyone you click and holds the playtest tools.
 */

/** physics steps per second, whatever the frame rate */
const STEP = 1 / 60;
const MAX_STEPS = 5;

const app = document.getElementById("app")!;
const stage = document.createElement("div");
stage.className = "stage";
app.append(stage);
const status = document.createElement("div");
status.className = "loading";
status.textContent = "Loading the characters and the physics…";
stage.append(status);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
stage.prepend(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, 1, 0.05, 400);
const { sun } = buildPlain(scene, renderer);

const fit = () => {
  const w = Math.max(1, stage.clientWidth), h = Math.max(1, stage.clientHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
};
fit();
new ResizeObserver(fit).observe(stage);

async function start(): Promise<void> {
  const [assets, world] = await Promise.all([loadCharacters(), PhysicsWorld.create()]);
  status.remove();
  const settings = load();
  world.setGravity(settings.gravity);

  const course = new Course(scene, world);
  const home = course.spots[0]!;
  let playerSeed = 20261216;
  const player = new Player(assets, world, fromSeed(playerSeed), home.at, home.heading);
  player.tuning = settings.move;
  player.feet = settings.feet;
  player.reflexes = settings.reflexes;
  player.stand.weight = 1;
  scene.add(player.character.root);

  const crowd = new Crowd(scene, assets, world);
  crowd.ground = course.ground;
  crowd.reflexes = settings.reflexes;
  let crowdSeed = 1;
  crowd.fill(30, crowdSeed);

  const input = new Input(renderer.domElement);
  const follow = new FollowCamera(camera, settings.camera);
  follow.snapBehind(player.character.root.position, home.heading, player.params.height / 100);
  const hud = new Hud(stage);
  const physicsView = new PhysicsView(scene);

  // a ring under whoever is chosen for the panel
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.5, 48),
    new THREE.MeshBasicMaterial({ color: "#3fa34d", transparent: true, opacity: 0.9, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  scene.add(ring);

  let chosen: { c: Character; walker: Walker | null } = { c: player.character, walker: null };
  let timeScale = 1;
  let stepOnce = false;

  const goTo = (i: number) => {
    const s = course.spots[i];
    if (!s) return;
    player.respawn(s.at, s.heading);
    follow.snapBehind(s.at, s.heading, player.params.height / 100);
  };

  const balls = new Balls(world, scene);
  // a ball struck something: you, or someone in the crowd, react to it (a floor bounce, nobody)
  const ballHit = (at: THREE.Vector3, r: number, j: THREE.Vector3, came: THREE.Vector3) => {
    const zone = bodyZone(player.character, at, r, 0.05, came);
    if (zone) player.struckBy(j, zone.point, zone.part);
    else crowd.struckBy(at, r, j, settings.fight, came);
  };
  const flag = new Flag(scene, world, new THREE.Vector3(-3.5, 0, -1.5), settings.flag);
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
    player.lastStrike = `Threw a ${kind.name} ${what} (${kind.mass} kg at ${kind.speed} m/s: ${j.toFixed(0)} N·s)`;
  };

  const tools = createTools(course.spots, settings, {
    goTo,
    resetProps: () => course.resetProps(),
    pause: () => {},
    step: () => { stepOnce = true; },
    timeScale: v => { timeScale = v; },
    physicsView: on => { physicsView.visible = on; },
    readout: on => { hud.visible = on; },
    changed: () => world.setGravity(settings.gravity),
    trip: () => player.trip(),
    ball: (heavy, atYou) => throwBall(heavy, atYou),
    clearBalls: () => balls.clear(),
  });

  const clips = [...assets.clips.keys()].filter(n => n !== "A_TPose").sort();
  const panel = createPanel(app, clips, {
    change(p: BodyParams) {
      if (chosen.walker) { chosen.c.apply(p); crowd.refit(chosen.walker); }
      else player.apply(p);
    },
    randomise() {
      const s = newSeed();
      if (chosen.walker) { chosen.c.apply(fromSeed(s)); crowd.refit(chosen.walker); }
      else { playerSeed = s; player.apply(fromSeed(s)); }
      showChosen();
    },
    clip(name) {
      if (chosen.walker) chosen.c.play(name || "Idle_Loop", 0.25);
      else player.override = name;
    },
    crowd(n) { choose(player.character, null); crowd.fill(n, crowdSeed); panel.setLinedUp(false); },
    newCrowd() { choose(player.character, null); crowdSeed++; crowd.fill(crowd.people.length || 30, crowdSeed); panel.setLinedUp(false); },
    lineUp() { crowd.lineUp(); panel.setLinedUp(crowd.linedUp); },
    backToYou() { choose(player.character, null); },
  }, tools.sections);

  const showChosen = () => {
    panel.show(chosen.c.params, chosen.walker ? "Someone from the crowd" : "You", !chosen.walker);
  };

  function choose(c: Character, walker: Walker | null): void {
    if (chosen.walker && chosen.walker !== walker) crowd.hold(chosen.walker, false);
    chosen = { c, walker };
    if (walker) crowd.hold(walker, true);
    showChosen();
  }
  showChosen();
  void playerSeed;

  // punching: aim at the nearest person in front; at full stretch, see what the fist hit
  player.punchSettings = settings.punch;
  player.aim = (from, fwd, reach) => crowd.aim(from, fwd, reach)?.point ?? null;
  player.onPunch = (fist, dir, impulse, elbow) => {
    const side = player.punch.name;
    const hit = crowd.strike(fist, dir, impulse, player.character.root.position, settings.fight, elbow);
    if (hit) {
      const what = { stagger: "staggered", fall: "<b>knocked down</b>", knockout: "<b>knocked out</b>" }[hit.outcome];
      player.lastStrike = `${side} → ${hit.part} · ${what} (${impulse.toFixed(0)} N·s on ${hit.who.c.mass} kg)`;
      return;
    }
    const j = dir.clone().setY(0.1).normalize().multiplyScalar(impulse);
    const prop = course.punch(fist, j);
    player.lastStrike = prop ? `${side} → ${prop} (${impulse.toFixed(0)} N·s)` : `${side} → missed`;
  };

  // people who fight back punch you
  crowd.fight = settings.fight;
  crowd.foe = {
    at: player.character.root.position,
    // (staggering about on your feet isn't down: they keep at you)
    get down() { return (!!player.active && player.active.state !== "balance") || player.gettingUp > 0; },
    head: out => {
      const h = player.character.bone("Head");
      return h ? h.getWorldPosition(out).add(new THREE.Vector3(0, 0.08 * player.params.height / 175, 0)) : out.copy(player.character.root.position).setY(1.6);
    },
    hit: (fist, dir, impulse, elbow, who) => {
      const z = strikeZone(player.character, fist, elbow);
      if (!z) return false;
      const j = dir.clone().setY(Math.max(dir.y, 0.1)).normalize().multiplyScalar(impulse);
      const out = player.takeHit(j, z.point, z.part, settings.fight.flinch);
      const what = { flinch: "rocked you", stagger: "staggered you", fall: "<b>knocked you down</b>", knockout: "<b>knocked you out</b>" }[out];
      player.lastStrike = `${who.punch?.name ?? "A punch"} to your ${z.part} ${what} (${impulse.toFixed(0)} N·s from ${who.c.mass} kg)`;
      return true;
    },
  };

  // right-click someone to choose them for the panel (left click punches; a drag looks around)
  const ray = new THREE.Raycaster();
  renderer.domElement.addEventListener("contextmenu", e => {
    if (input.dragged || input.mouseLook) return;
    const box = renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - box.left) / box.width) * 2 - 1, -((e.clientY - box.top) / box.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const targets = [...player.character.pickables, ...crowd.people.flatMap(w => w.c.pickables)];
    const hit = ray.intersectObjects(targets, false)[0];
    if (!hit) return;
    const w = crowd.owner(hit.object);
    if (w) choose(w.c, w);
    else choose(player.character, null);
  });

  // for automated playtests (the browser's console in development)
  if (import.meta.env.DEV) Object.assign(window, { playground: { player, world, course, crowd, follow, tools, goTo, settings, balls, throwBall, camera, flag, START, bodyZone } });

  const timer = new THREE.Timer();
  let acc = 0;
  let frames = 0, fpsTime = 0, fps = 60, physicsMs = 0;
  renderer.setAnimationLoop(() => {
    timer.update();
    const raw = Math.min(timer.getDelta(), 0.1);
    const paused = tools.paused;

    // the tool keys
    if (input.tapped("KeyR")) goTo(0);
    course.spots.forEach((s, i) => { if (input.tapped(`Digit${s.key}`)) goTo(i); });
    if (input.tapped("KeyV")) tools.togglePhysicsView();
    if (input.tapped("KeyP")) tools.setPaused(!paused);
    if (input.tapped("Period")) { if (!paused) tools.setPaused(true); stepOnce = true; }
    if (input.tapped("KeyH")) hud.toggleHelp();
    if (input.tapped("KeyG") && !paused) player.trip();

    // the controls, turned into a direction relative to the camera
    const ctl = input.read(raw);
    follow.turn(ctl.lookX, ctl.lookY);
    follow.zoomBy(ctl.zoom);
    const { fx, fz, rx, rz } = follow.basis();
    player.control({
      x: fx * ctl.moveY + rx * ctl.moveX,
      z: fz * ctl.moveY + rz * ctl.moveX,
      mode: ctl.sprint ? "sprint" : "walk",
      jump: ctl.jump,
    });
    if (ctl.punch && !paused) player.attack();
    if (input.tapped("KeyF") && !paused) throwBall(ctl.sprint);
    if (input.tapped("KeyT") && !paused) throwBall(ctl.sprint, false);
    // running into people knocks them about
    if (!player.active && !paused) {
      const bw = crowd.barge(player.character.root.position, new THREE.Vector3(player.move.vx, 0, player.move.vz), player.character.mass, player.body.size.radius);
      if (bw) player.lastStrike = `Barged into someone (${bw.c.mass} kg)`;
    }
    hud.setDevice(ctl.device, input.mouseLook);
    crowd.avoid.copy(player.character.root.position);

    // fixed physics steps for the time that passed (scaled for slow motion)
    const dt = paused ? (stepOnce ? STEP : 0) : raw * timeScale;
    let steps = 0;
    if (paused) steps = stepOnce ? 1 : 0;
    else { acc += dt; steps = Math.min(MAX_STEPS, Math.floor(acc / STEP)); acc -= steps * STEP; if (acc > STEP) acc = STEP; }
    stepOnce = false;
    const animDt = paused ? steps * STEP : dt;
    const flying = balls.flying();
    player.threats = flying;
    crowd.threats = flying;
    crowd.gravity = settings.gravity;
    crowd.update(animDt, camera);
    const t0 = performance.now();
    crowd.syncBodies(steps * STEP);
    for (let i = 0; i < steps; i++) {
      player.fixedStep(STEP);
      world.step(STEP);
      crowd.physicsStep(STEP);
      balls.physicsStep(STEP, settings.gravity, ballHit);
    }
    physicsMs += (performance.now() - t0 - physicsMs) * 0.1;
    course.update();
    flag.gravity = settings.gravity;
    flag.update(animDt);
    balls.update(animDt);

    // draw, smoothed between the last two physics steps
    const alpha = paused ? 1 : acc / STEP;
    player.frame(animDt, alpha, course.ground);
    crowd.draw(alpha);
    balls.draw(alpha);
    const p = player.character.root.position;
    follow.update(raw, p, player.params.height / 100, course.solids);
    const cp = chosen.c.root.position;
    ring.position.set(cp.x, cp.y + 0.01, cp.z);
    ring.visible = !!chosen.walker;
    // keep the sun's shadows around the player
    sun.position.set(p.x + 14, p.y + 22, p.z + 10);
    sun.target.position.set(p.x, p.y, p.z);
    physicsView.update(player, crowd.capsules, [player.rag, ...crowd.bodies]);
    hud.update(animDt, player, fps, physicsMs, crowd.people.length, paused);
    renderer.render(scene, camera);
    input.endFrame();

    frames++;
    fpsTime += raw;
    if (fpsTime >= 0.5) { fps = frames / fpsTime; frames = 0; fpsTime = 0; }
  });
}

start().catch(err => {
  console.error(err);
  status.textContent = `Couldn't start: ${(err as Error).message}`;
});
