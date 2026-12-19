import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { loadCharacters, type UnrealClipData } from "../engine/character/assets";
import { Character } from "../engine/character/Character";
import { fromSeed } from "../engine/character/params";

/**
 * The animation browser (animations.html): every clip the game has (its own, Mixamo's, and the
 * Unreal sample's groups), played on a character. Pick one from the list, scrub through it, slow
 * it down, follow its root motion, see when the feet are planted and where the traversal moves
 * line up with the ledge.
 */

const css = `
  html, body { margin: 0; height: 100%; background: #20252b; color: #e8edf2; font: 13px/1.35 system-ui, sans-serif; }
  #app { display: grid; grid-template-columns: 340px 1fr; height: 100%; }
  aside { display: flex; flex-direction: column; border-right: 1px solid #39424c; min-height: 0; }
  aside header { padding: 10px; border-bottom: 1px solid #39424c; }
  aside h1 { font-size: 15px; margin: 0 0 8px; }
  input[type=search] { width: 100%; box-sizing: border-box; padding: 6px 8px; border-radius: 6px; border: 1px solid #4a5561; background: #14181c; color: inherit; }
  #list { overflow: auto; flex: 1; }
  #list h2 { font-size: 11px; text-transform: uppercase; letter-spacing: .05em; color: #8fa0b2; margin: 10px 10px 4px; }
  #list button { display: block; width: 100%; text-align: left; padding: 3px 10px; border: 0; background: none; color: inherit; font: inherit; cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  #list button:hover { background: #2c343d; }
  #list button.on { background: #3b6ea5; }
  main { position: relative; min-width: 0; }
  main canvas { display: block; width: 100%; height: 100%; }
  #bar { position: absolute; left: 0; right: 0; bottom: 0; padding: 10px 14px; background: rgba(20,24,28,.85); display: grid; gap: 6px; }
  #bar .row { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
  #bar input[type=range] { flex: 1; }
  #bar button { padding: 4px 10px; border-radius: 6px; border: 1px solid #4a5561; background: #2c343d; color: inherit; cursor: pointer; }
  #info { position: absolute; left: 12px; top: 10px; background: rgba(20,24,28,.8); padding: 8px 10px; border-radius: 8px; max-width: 60%; white-space: pre-wrap; font: 12px/1.4 ui-monospace, monospace; }
  .feet { display: inline-flex; gap: 6px; }
  .feet span { padding: 1px 6px; border-radius: 4px; background: #39424c; }
  .feet span.down { background: #3c9a5f; }
`;
document.head.append(Object.assign(document.createElement("style"), { textContent: css }));
const app = document.getElementById("app")!;
app.innerHTML = `
  <aside><header><h1>Animations</h1><input type="search" id="q" placeholder="Search (mantle, crouch, run start …)"></header><div id="list">Loading…</div></aside>
  <main><div id="info"></div><div id="bar">
    <div class="row"><button id="play">Pause</button><input type="range" id="time" min="0" max="1" step="0.001" value="0"><span id="clock">0.00 s</span></div>
    <div class="row">
      <label>Speed <select id="speed"><option>0.1</option><option>0.25</option><option>0.5</option><option selected>1</option><option>2</option></select></label>
      <label><input type="checkbox" id="root" checked> Root motion</label>
      <label><input type="checkbox" id="loop" checked> Repeat</label>
      <label><input type="checkbox" id="box"> 1 m ledge</label>
      <span class="feet"><span id="fl">left foot</span><span id="fr">right foot</span></span>
    </div>
  </div></main>`;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const main = app.querySelector("main")!;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
main.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2a3138);
const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 200);
camera.position.set(3.2, 1.7, 3.6);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.target.set(0, 0.95, 0);
scene.add(new THREE.HemisphereLight(0xdfe9f3, 0x3a3027, 1.4));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(4, 8, 5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 });
scene.add(sun);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0x59636d }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);
const grid = new THREE.GridHelper(60, 60, 0x7c8792, 0x6a747e);
grid.position.y = 0.002;
scene.add(grid);
const ledge = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 1.2), new THREE.MeshStandardMaterial({ color: 0x8a7a66 }));
ledge.position.set(0, 0.5, 1.25);
ledge.castShadow = ledge.receiveShadow = true;
ledge.visible = false;
scene.add(ledge);
const path = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffc94d }));
scene.add(path);

function resize(): void {
  const w = main.clientWidth, h = main.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();

const assets = await loadCharacters();
// every clip, including the groups the game loads after it starts
await assets.more;
const person = new Character(assets, { ...fromSeed(965), sex: "male", height: 180 });
person.update(0);
person.root.traverse(o => { o.castShadow = true; });
scene.add(person.root);
const mixer = new THREE.AnimationMixer(person.rig);
let action: THREE.AnimationAction | null = null;
let clip: THREE.AnimationClip | null = null;
let playing = true;

// the list, grouped by where each clip came from
const groups = new Map<string, string[]>();
for (const [name, c] of assets.clips) {
  const d = c.userData as Partial<UnrealClipData>;
  const g = d.source === "ue-gasp" ? `Unreal · ${d.folder ?? ""}` : name.includes("_") && /^[A-Z]_/.test(name) ? "Game" : "Mixamo / game";
  (groups.get(g) ?? groups.set(g, []).get(g)!).push(name);
}
function list(filter = ""): void {
  const f = filter.toLowerCase().split(/\s+/).filter(Boolean);
  const box = $("list");
  box.innerHTML = "";
  for (const [g, names] of [...groups].sort((a, b) => a[0].localeCompare(b[0]))) {
    const shown = names.filter(n => f.every(w => `${g} ${n}`.toLowerCase().includes(w))).sort();
    if (!shown.length) continue;
    box.append(Object.assign(document.createElement("h2"), { textContent: `${g} (${shown.length})` }));
    for (const n of shown) {
      const b = Object.assign(document.createElement("button"), { textContent: n, title: n });
      b.className = clip?.name === n ? "on" : "";
      b.onclick = () => { pick(n); list($<HTMLInputElement>("q").value); };
      box.append(b);
    }
  }
}
$<HTMLInputElement>("q").oninput = e => list((e.target as HTMLInputElement).value);

function pick(name: string): void {
  const c = assets.clips.get(name);
  if (!c) return;
  mixer.stopAllAction();
  clip = c;
  action = mixer.clipAction(c);
  action.reset().play();
  action.setLoop(THREE.LoopRepeat, Infinity);
  playing = true;
  $("play").textContent = "Pause";
  $<HTMLInputElement>("time").max = String(c.duration);
  const d = c.userData as Partial<UnrealClipData>;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; d.root && i < d.root.p.length; i += 3) pts.push(new THREE.Vector3(d.root.p[i], d.root.p[i + 1]! + 0.01, d.root.p[i + 2]));
  path.geometry.dispose();
  path.geometry = new THREE.BufferGeometry().setFromPoints(pts);
  if (/mantle|vault|hurdle|climb/i.test(`${d.folder} ${name}`)) $<HTMLInputElement>("box").checked = ledge.visible = true;
  const info = [
    name,
    `${c.duration.toFixed(2)} s${d.speed !== undefined ? ` · travels ${d.speed.toFixed(2)} m/s` : ""}${d.loops !== undefined ? ` · ${d.loops ? "loops" : "plays once"}` : ""}`,
    d.root ? `ends ${Math.hypot(d.root.p.at(-3)!, d.root.p.at(-1)!).toFixed(2)} m away, ${(d.root.p.at(-2)!).toFixed(2)} m up, turned ${((d.root.yaw.at(-1)! * 180) / Math.PI).toFixed(0)}°` : "",
    d.warps?.length ? `warps: ${d.warps.map(w => `${w.target} ${w.start.toFixed(2)}–${w.end.toFixed(2)} s`).join(", ")}` : "",
    d.sync?.length ? `steps: ${d.sync.map(s => `${s[0]} ${s[1].toFixed(2)}`).join(", ")}` : "",
  ].filter(Boolean);
  $("info").textContent = info.join("\n");
}

$("play").onclick = () => { playing = !playing; $("play").textContent = playing ? "Pause" : "Play"; };
$<HTMLInputElement>("time").oninput = e => {
  if (!action) return;
  playing = false;
  $("play").textContent = "Play";
  action.time = Number((e.target as HTMLInputElement).value);
};
$<HTMLInputElement>("box").onchange = e => { ledge.visible = (e.target as HTMLInputElement).checked; };
addEventListener("keydown", e => {
  if (e.target instanceof HTMLInputElement && e.target.type === "search") return;
  if (e.code === "Space") { e.preventDefault(); $("play").click(); }
  if (action && (e.code === "ArrowRight" || e.code === "ArrowLeft")) {
    // (a step of a frame: not also the slider's or the dropdown's own arrow key)
    e.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur?.();
    playing = false;
    $("play").textContent = "Play";
    action.time = Math.max(0, action.time + (e.code === "ArrowRight" ? 1 : -1) / 30);
  }
});

/** where the root is at time t (root motion), and how it's turned */
function rootAt(d: Partial<UnrealClipData>, t: number): { p: THREE.Vector3; yaw: number } {
  const r = d.root;
  if (!r || !r.yaw.length) return { p: new THREE.Vector3(), yaw: 0 };
  const f = Math.min(r.yaw.length - 1, t * (d.fps ?? 30));
  const i = Math.floor(f), j = Math.min(r.yaw.length - 1, i + 1), k = f - i;
  const p = new THREE.Vector3(r.p[i * 3]!, r.p[i * 3 + 1]!, r.p[i * 3 + 2]!).lerp(new THREE.Vector3(r.p[j * 3]!, r.p[j * 3 + 1]!, r.p[j * 3 + 2]!), k);
  return { p, yaw: r.yaw[i]! + (r.yaw[j]! - r.yaw[i]!) * k };
}
const down = (spans: [number, number][] | undefined, t: number) => !!spans?.some(([a, b]) => t >= a && t <= b);

const clock = new THREE.Clock();
const names = [...assets.clips.keys()];
list();
pick(names.find(n => /Mantle_1_0_stand/.test(n)) ?? names.find(n => /Walk/.test(n)) ?? names[0]!);
renderer.setAnimationLoop(() => {
  const dt = Math.min(0.05, clock.getDelta());
  if (action && clip) {
    const speed = Number($<HTMLSelectElement>("speed").value);
    if (playing) {
      action.time += dt * speed;
      if (action.time >= clip.duration) action.time = $<HTMLInputElement>("loop").checked ? 0 : clip.duration;
    }
    mixer.update(0);
    const t = action.time;
    const d = clip.userData as Partial<UnrealClipData>;
    const r = $<HTMLInputElement>("root").checked ? rootAt(d, t) : { p: new THREE.Vector3(), yaw: 0 };
    person.root.position.copy(r.p);
    person.root.rotation.set(0, r.yaw, 0);
    path.visible = !!d.root && $<HTMLInputElement>("root").checked;
    $<HTMLInputElement>("time").value = String(t);
    $("clock").textContent = `${t.toFixed(2)} / ${clip.duration.toFixed(2)} s`;
    $("fl").className = down(d.contact_l, t) ? "down" : "";
    $("fr").className = down(d.contact_r, t) ? "down" : "";
  }
  orbit.update();
  renderer.render(scene, camera);
});
