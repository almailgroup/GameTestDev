import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import "./styles.css";
import { loadCharacters } from "./character/assets";
import { Character } from "./character/Character";
import { fromSeed, newSeed, type BodyParams } from "./character/params";
import { Crowd, type Walker } from "./crowd/Crowd";
import { createPanel } from "./ui/panel";
import { buildPlain } from "./world/plain";

/**
 * Milestone 1 of docs/PLAN.md: the character template in a plain area. One person stands
 * in the middle by a height ruler; a crowd walks around. Choose anyone and change their body and
 * clothes with the panel.
 */

const app = document.getElementById("app")!;
// the 3D view has its own area; the panel sits beside it (below it on a phone), never on top
const stage = document.createElement("div");
stage.className = "stage";
app.append(stage);
const status = document.createElement("div");
status.className = "loading";
status.textContent = "Loading the characters…";
stage.append(status);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
stage.prepend(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 400);
camera.position.set(2.6, 1.7, 4.2);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.95, 0);
controls.enableDamping = true;
controls.minDistance = 0.8;
controls.maxDistance = 45;
controls.maxPolarAngle = Math.PI * 0.495;
const { sun } = buildPlain(scene, renderer);

const fps = document.createElement("div");
fps.className = "fps";
stage.append(fps);

const fit = () => {
  const w = Math.max(1, stage.clientWidth), h = Math.max(1, stage.clientHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
};
fit();
new ResizeObserver(fit).observe(stage);

async function start(): Promise<void> {
  const assets = await loadCharacters();
  status.remove();

  // the person in the middle
  let middleSeed = 20261216;
  const middle = new Character(assets, fromSeed(middleSeed));
  middle.root.rotation.y = 0.55;
  middle.play("Idle_Loop", 0);
  scene.add(middle.root);

  const crowd = new Crowd(scene, assets);
  let crowdSeed = 1;
  crowd.fill(30, crowdSeed);

  // a ring under whoever is chosen
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.5, 48),
    new THREE.MeshBasicMaterial({ color: "#3fa34d", transparent: true, opacity: 0.9, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.01;
  scene.add(ring);

  let chosen: { c: Character; walker: Walker | null } = { c: middle, walker: null };
  let timeScale = 1;
  let clipOverride = "";

  const clips = [...assets.clips.keys()].filter(n => n !== "A_TPose").sort();
  const panel = createPanel(app, clips, {
    change(p: BodyParams) {
      chosen.c.apply(p);
      if (clipOverride) chosen.c.play(clipOverride, 0);
    },
    randomise() {
      const s = newSeed();
      if (!chosen.walker) middleSeed = s;
      chosen.c.apply(fromSeed(s));
      showChosen();
    },
    clip(name) {
      clipOverride = name;
      chosen.c.play(name || (chosen.walker ? "Idle_Loop" : "Idle_Loop"), 0.25);
    },
    slowMotion(v) { timeScale = v; },
    crowd(n) { choose(middle, null); crowd.fill(n, crowdSeed); panel.setLinedUp(false); },
    newCrowd() { choose(middle, null); crowdSeed++; crowd.fill(crowd.people.length || 30, crowdSeed); panel.setLinedUp(false); },
    lineUp() { crowd.lineUp(); panel.setLinedUp(crowd.linedUp); },
    backToMiddle() { choose(middle, null); },
  });

  const showChosen = () => {
    panel.show(chosen.c.params, chosen.walker ? "Someone from the crowd" : "The person in the middle", !chosen.walker);
  };

  function choose(c: Character, walker: Walker | null): void {
    if (chosen.walker && chosen.walker !== walker) crowd.hold(chosen.walker, false);
    clipOverride = "";
    chosen = { c, walker };
    if (walker) crowd.hold(walker, true);
    else middle.play("Idle_Loop", 0.25);
    showChosen();
  }
  showChosen();

  // choose someone with a click (not a drag)
  const ray = new THREE.Raycaster();
  let down: { x: number; y: number } | null = null;
  renderer.domElement.addEventListener("pointerdown", e => { down = { x: e.clientX, y: e.clientY }; });
  renderer.domElement.addEventListener("pointerup", e => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
    const box = renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - box.left) / box.width) * 2 - 1, -((e.clientY - box.top) / box.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const targets = [...middle.pickables, ...crowd.people.flatMap(w => w.c.pickables)];
    const hit = ray.intersectObjects(targets, false)[0];
    if (!hit) return;
    const w = crowd.owner(hit.object);
    if (w) choose(w.c, w);
    else choose(middle, null);
  });

  const timer = new THREE.Timer();
  let frames = 0, acc = 0;
  const focus = new THREE.Vector3();
  renderer.setAnimationLoop(() => {
    timer.update();
    const raw = Math.min(timer.getDelta(), 0.05);
    const dt = raw * timeScale;
    middle.update(dt);
    crowd.update(dt, camera);
    // the ring, and the camera's focus, follow whoever is chosen
    const p = chosen.c.root.position;
    ring.position.x = p.x;
    ring.position.z = p.z;
    focus.set(p.x, chosen.c.params.height / 100 * 0.55, p.z);
    controls.target.lerp(focus, 1 - Math.exp(-raw * 4));
    // keep the sun's shadows around where we're looking
    sun.position.set(controls.target.x + 14, 22, controls.target.z + 10);
    sun.target.position.set(controls.target.x, 0, controls.target.z);
    controls.update();
    renderer.render(scene, camera);
    frames++;
    acc += raw;
    if (acc >= 0.5) {
      fps.textContent = `${Math.round(frames / acc)} fps · ${crowd.people.length + 1} people`;
      frames = 0;
      acc = 0;
    }
  });
}

start().catch(err => {
  console.error(err);
  status.textContent = `Couldn't load the characters: ${(err as Error).message}`;
});
