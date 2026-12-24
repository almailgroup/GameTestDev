import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { Character } from "../engine/character/Character";
import { loadCharacters } from "../engine/character/assets";
import { Manners } from "../engine/animation/Manners";
import { DRESSES, personFor, type DressName, type Place, type Where } from "../engine/character/people/look";
import { PLAYER_SEED, playerBody } from "../engine/character/people/player";
import type { BodyParams } from "../engine/character/params";

/**
 * The people, to look at while making them:
 *
 *   people.html                    a line-up, one of every dress
 *   ?dress=abaya,polo&n=6          these, six of each (other seeds)
 *   ?place=souq&n=24&winter=1      who's at a kind of place
 *   ?me=1                          the player (another seed, with `seed`; another dress, with `dress`)
 *   &clip=M_Neutral_Walk_Loop_F&t=0.4     in a clip, at a moment (0 … 1 of it); &strip=8: one person, eight moments
 *   &greet=shake|nose|cheek&s=1.6  in twos, greeting (as playground/crowd/social.ts has them), at that second of it
 *   &holds=bag|phone               something in the left hand
 *   &lod=0|1|2                     a level of detail (else by distance)
 *   &az=30&el=8&dist=4&look=1.5    the camera: round, up, how far, what height it looks at (dist 0: fits them all)
 *   &sheet=6                       everyone's portrait instead, six in a row: each looked at by themselves, near (with az, el, dist
 *                                  and look as above; look 0: at the eyes)
 *   &wears=hair_bun,beard_full      these pieces instead of what they have of that kind (before the _); &hair=%2333211a its colour
 *   &turn=180                      the people turned round; &heavy=1, &thin=1: their build; &tags=0
 *   &shape=belly:1,frame:-1        more of their build, and &way=nose:1.2,jaw:-0.5 their face, by name (build.ts); &each=nose,jaw one
 *                                  person each, all alike but for that way (&by=1.2: how far), the first plain
 *
 * window.people: the characters; window.shown: true once drawn.
 */
const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => Number(q.get(k) ?? d);

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(num("px", 1));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color("#b9c6d2");
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;
const sun = new THREE.DirectionalLight("#fff0d8", 2.6);
const hemi = new THREE.HemisphereLight("#cfe2ff", "#a8967a", 0.9);
scene.add(sun, sun.target, hemi);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: "#a9a59c", roughness: 1 }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

const assets = await loadCharacters();
const where: Where = { place: (q.get("place") as Place | null) ?? "street", winter: q.get("winter") === "1" };

/** a person in this dress (the nth) */
const wearing = (dress: DressName, nth: number): BodyParams => personFor(nth * 7919 + 17 + Object.keys(DRESSES).indexOf(dress) * 104729, { ...where, winter: where.winter || dress === "sweater", dress });

const asked: BodyParams[] = [];
const n = num("n", 1), from = num("seed", 0);
if (q.get("me")) asked.push(playerBody((q.get("dress") as DressName | null) ?? "dishdasha", num("seed", PLAYER_SEED), true));
else if (q.get("place") && !q.get("dress")) for (let i = 0; i < n; i++) asked.push(personFor(from + i * 7919 + 1, where));
else {
  const list = (q.get("dress")?.split(",") ?? Object.keys(DRESSES)) as DressName[];
  for (const d of list) for (let i = 0; i < n; i++) asked.push(wearing(d, from + i));
}
if (q.get("strip")) { const one = asked[0]!; asked.length = 0; for (let i = 0; i < num("strip", 8); i++) asked.push(one); }
await assets.more;

if (q.get("each")) { const p = asked[0]!; asked.length = 0; for (let i = 0; i <= q.get("each")!.split(",").length; i++) asked.push(structuredClone(p)); }
const perRow = num("row", asked.length), gap = num("gap", 0.95);
const people = asked.map((p, i) => {
  for (const k of ["heavy", "thin"] as const) if (q.get(k)) p.weight = k === "heavy" ? num(k, 1) : -num(k, 1);
  const f = p.look.wear?.figure;
  for (const n of q.get("wears")?.split(",") ?? []) if (f) p.look.wear = { ...p.look.wear!, figure: { ...f, parts: p.look.wear!.figure.parts.filter(o => o.split("_")[0] !== n.split("_")[0]).concat(n) } };
  if (q.get("hair") && f) { const w = p.look.wear!; p.look.wear = { ...w, paint: { ...w.paint, hair: q.get("hair")!, slots: { ...w.paint.slots, hair: { colour: q.get("hair")!, rough: 0.8 } } } }; }
  const named = (k: string) => Object.fromEntries((q.get(k) ?? "").split(",").filter(Boolean).map(x => [x.split(":")[0]!, Number(x.split(":")[1] ?? 1)]));
  if (q.get("shape")) Object.assign(p.look.wear!.figure, named("shape"));
  const all = assets.people!.kit.header.ways, one = q.get("each")?.split(",")[i - 1];
  if (q.get("way") || q.get("each")) { const w = named("way"); p.look.wear!.figure.ways = all.map((k, j) => (k === one ? num("by", 1) : w[k] ?? (q.get("each") ? 0 : p.look.wear!.figure.ways[j] ?? 0))); }
  if (q.get("ways")) p.look.wear!.figure.ways = q.get("ways")!.split(",").map(Number);
  const c = new Character(assets, p);
  const row = Math.floor(i / perRow), col = i % perRow;
  c.root.position.set((col - (Math.min(perRow, asked.length) - 1) / 2) * gap, 0, -row * num("depth", 1.6));
  c.root.rotation.set(0, THREE.MathUtils.degToRad(num("turn", 0)), 0);
  const clip = q.get("clip") ?? "M_Relaxed_Stand_Idle_Loop", len = c.clipLength(clip) || 1;
  c.playAt(clip, (q.get("strip") ? i / asked.length : num("t", 0.1)) * len, 0);
  c.update(0.001);
  scene.add(c.root);
  return c;
});

// ---- greeting each other, or with something in hand: posed over the clip, as in the street
const greet = q.get("greet") as "shake" | "nose" | "cheek" | null, holds = q.get("holds") as "bag" | "phone" | null;
if (greet || holds) {
  const near = { shake: 0.84, nose: 0.67, cheek: 0.62 };
  const manners = people.map(c => new Manners(c));
  if (greet) for (let i = 0; i + 1 < people.length; i += 2) {
    const a = people[i]!, b = people[i + 1]!, apart = (near[greet] * (a.scale + b.scale)) / 2, x = (i / 2 - (people.length / 2 - 1) / 2) * num("gap", 1.6);
    a.root.position.set(x - apart / 2, 0, 0); b.root.position.set(x + apart / 2, 0, 0);
    a.root.rotation.set(0, Math.PI / 2, 0); b.root.rotation.set(0, -Math.PI / 2, 0);
    for (const [k, o] of [[i, b], [i + 1, a]] as const) { manners[k]!.start("shake", 3, o); if (greet !== "shake") manners[k]!.leanIn(greet, greet === "nose" ? 2.1 : 2.4, o); }
  }
  for (const m of manners) m.holds = holds;
  for (let t = 0; t < num("s", 1.6); t += 1 / 60) people.forEach((c, i) => { manners[i]!.undo(); c.update(1 / 600); c.root.updateMatrixWorld(true); manners[i]!.apply(1 / 60, c.root.rotation.y); });
}

const fov = num("fov", 30), camera = new THREE.PerspectiveCamera(fov, innerWidth / innerHeight, 0.05, 300);
const wide = Math.min(perRow, asked.length) * gap;
const need = Math.max((wide / 2 / Math.tan(THREE.MathUtils.degToRad(fov / 2)) / camera.aspect), 1.15 / Math.tan(THREE.MathUtils.degToRad(fov / 2)));
const dist = num("dist", 0) || need + 0.4, az = THREE.MathUtils.degToRad(num("az", 0)), el = THREE.MathUtils.degToRad(num("el", 5));
const look = new THREE.Vector3(num("x", 0), num("look", 0.92), 0);
camera.position.set(look.x + Math.sin(az) * Math.cos(el) * dist, look.y + Math.sin(el) * dist, Math.cos(az) * Math.cos(el) * dist);
camera.lookAt(look);
sun.position.set(3, 5, 5).applyAxisAngle(new THREE.Vector3(0, 1, 0), az);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -wide / 2 - 2, right: wide / 2 + 2, top: 4, bottom: -4, far: 30 });
sun.shadow.normalBias = 0.02;
sun.shadow.bias = -0.0005;

const lod = q.get("lod"), sheet = num("sheet", 0);
/** a picture of each of them, side by side */
function portraits(): void {
  const rows = Math.ceil(people.length / sheet), w = innerWidth / sheet, h = innerHeight / rows, one = new THREE.PerspectiveCamera(fov, w / h, 0.05, 300);
  renderer.setScissorTest(true);
  people.forEach((c, i) => {
    const eyes = new THREE.Vector3();
    c.root.updateMatrixWorld(true);
    c.root.traverse(b => { if (b.name === "Head") b.getWorldPosition(eyes); });
    const at = new THREE.Vector3(c.root.position.x, num("look", 0) || eyes.y + 0.05, c.root.position.z), d = num("dist", 0) || 0.95;
    one.position.set(at.x + Math.sin(az) * Math.cos(el) * d, at.y + Math.sin(el) * d, at.z + Math.cos(az) * Math.cos(el) * d);
    one.lookAt(at);
    for (const o of people) o.root.visible = o === c;
    const x = (i % sheet) * w, y = innerHeight - (Math.floor(i / sheet) + 1) * h;
    renderer.setViewport(x, y, w, h);
    renderer.setScissor(x, y, w, h);
    renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, one);
  });
  for (const o of people) o.root.visible = true;
}
let calls = 0, triangles = 0;
function draw(): void {
  for (const c of people) {
    if (lod !== null) c.showDetail(Number(lod));
    if (!greet && !holds) c.update(0);
  }
  renderer.info.autoReset = false;
  renderer.info.reset();
  renderer.shadowMap.needsUpdate = true;
  if (sheet) portraits();
  else renderer.render(scene, camera);
  calls = renderer.info.render.calls;
  triangles = renderer.info.render.triangles;
}
// (drawn until everyone has the level of detail they want: one person's is made at a time)
for (let i = 0; i < 4 + people.length * 2; i++) { if (i < 2 || i % 6 === 0 || i > 2 + people.length * 2) draw(); else if (!greet && !holds) for (const c of people) c.update(0); await new Promise(r => setTimeout(r, 14)); }
document.getElementById("info")!.textContent = `${people.length} people, ${calls} draws, ${Math.round(triangles / 1000)}k triangles (shadows included)`;
if (q.get("tags") !== "0") {
  people.forEach((c, i) => {
    const v = c.root.position.clone().setY(-0.06).project(camera), t = document.createElement("div");
    t.className = "tag";
    t.textContent = asked[i]!.look.wear?.dress ?? "";
    t.style.left = `${(v.x + 1) * innerWidth / 2}px`;
    t.style.top = `${(1 - v.y) * innerHeight / 2 + (i % 2) * 14}px`;
    document.body.append(t);
  });
}
Object.assign(window, { people, shown: true, assets, camera, scene, renderer, draw, stats: () => ({ calls, triangles }) });
