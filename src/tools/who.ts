import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { Character } from "../engine/character/Character";
import { loadCharacters } from "../engine/character/assets";
import { CAST } from "../engine/character/people/cast";
import { personFor, personUnlike, personWith, WAYS, type District, type DressName, type Group, type Place, type Where } from "../engine/character/people/look";
import type { Country, Headway } from "../engine/character/people/gulf";
import { PLAYER_SEED, PLAYER_WEARS, playerBody, type PlayerStyle } from "../engine/character/people/player";
import type { BodyParams, Sex } from "../engine/character/params";

/**
 * Who people are, to look at while saying it (people.html shows how they're made; this, who they are):
 *
 *   who.html?cast=all&from=0&n=12      the people with names, twelve from the first (or ?cast=baker,imam)
 *   ?place=souq&n=12&seed=0            who's at a kind of place; &hour=21, &district=kuwaiti|arab|asian|labour|city, &winter=1
 *   &dress=dishdasha,suit&dusty=1&travellers=1  in these, by turns; with dust in the air; at an airport
 *   &group=gulf&sex=male               only from there, only men or women; &years=70
 *   &unlike=1                          nobody beside somebody who looks like them, as the crowd has it
 *   ?gulf=qatar:cobra,oman:cap:58      robed men of one country each, a way of wearing it, and how old (gulf.ts); &red=1 in checks or wool
 *   ?me=dishdasha                      the player, in each thing they can wear (or the one named)
 *   &sheet=6                           portraits, six in a row (&dist=0.7); else a line-up (&dist=10, &look=1)
 *   &lod=0|1|2  &tags=0  &px=2 (pixels to a pixel)  &az=  &el=  &ways=ears:-0.5,round:-0.3 (to try a face)
 *
 * window.shown: true once drawn; window.who: what each of them is, in words.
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
scene.add(sun, sun.target, new THREE.HemisphereLight("#cfe2ff", "#a8967a", 0.9));
const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: "#a9a59c", roughness: 1 }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

const assets = await loadCharacters();
await assets.more;
const where: Where = { place: (q.get("place") as Place | null) ?? "street", winter: q.get("winter") === "1" };
if (q.get("hour")) where.hour = num("hour", 12);
if (q.get("district")) where.district = q.get("district") as District;
if (q.get("group")) where.group = q.get("group") as Group;
if (q.get("sex")) where.sex = q.get("sex") as Sex;
if (q.get("years")) where.years = num("years", 30);
const dresses = (q.get("dress") ?? "").split(",").filter(Boolean) as DressName[];
if (q.get("dusty")) where.dusty = true;
if (q.get("travellers")) where.travellers = true;

const asked: BodyParams[] = [], names: string[] = [];
const before = Object.values(import.meta.glob("../engine/character/people/zz_oldlook.ts"))[0];
const n = num("n", 12), from = num("from", 0), seed = num("seed", 0);
if (q.get("cast")) {
  const list = q.get("cast") === "all" ? CAST.slice(from, from + n) : q.get("cast")!.split(",").map(id => CAST.find(m => m.id === id)!);
  for (const m of list) { asked.push(personFor(0, { cast: m.id, winter: where.winter })); names.push(`${m.name}, ${m.trade}`); }
} else if (q.get("gulf")) {
  q.get("gulf")!.split(",").forEach((e, i) => {
    const [country, headway, years] = e.split(":") as [Country, Headway | undefined, string | undefined], s = seed + i * 7919 + 1;
    asked.push(personWith(s, { ...where, dress: headway === "cap" ? "dishdashaCap" : q.get("red") ? "dishdashaShemagh" : "dishdasha", group: "gulf", years: Number(years || 0) || 24 + ((s * 13) % 40) }, { country, ...(headway ? { headway } : {}) }));
    names.push(e);
  });
} else if (q.get("me")) {
  // (the player: player.ts; `&me=dishdasha,suit` several; `&style=head:shemagh,colour:navy,set:2` as the wardrobe would have him)
  const style = Object.fromEntries((q.get("style") ?? "").split(",").filter(Boolean).map(e => e.split(":")).map(([k, v]) => [k, v === "true" ? true : v === "false" ? false : k === "set" ? Number(v) : v])) as PlayerStyle;
  for (const wears of q.get("me")!.split(",")) { asked.push(playerBody(wears === "1" ? PLAYER_WEARS : (wears as DressName), PLAYER_SEED, true, style)); names.push(wears === "1" ? "you" : wears); }
} else if (q.get("old") && before) {
  // (the generator as it was, for pictures of before and after: a scratch copy of the old look.ts, where there is one)
  const was = (await before()) as { personFor(seed: number, where: Where): BodyParams };
  for (let i = 0; i < n; i++) { asked.push(was.personFor(seed + i * 7919 + 1, { place: where.place, winter: where.winter })); names.push("before"); }
} else for (let i = 0; i < n; i++) {
  const s = seed + i * 7919 + 1, at = dresses.length ? { ...where, dress: dresses[i % dresses.length]! } : where, p = q.get("unlike") ? personUnlike(s, at, asked.slice(-3)) : personFor(s, at), a = p.look.wear!.about!;
  asked.push(p);
  names.push(`${p.look.wear!.group} ${a.years} ${a.build} ${a.known}`);
}

// (to try a face: `&ways=ears:-0.5,round:-0.3` lays these over everybody's own)
if (q.get("ways")) for (const p of asked) for (const e of q.get("ways")!.split(",")) { const [w, v] = e.split(":"), k = (WAYS as readonly string[]).indexOf(w!); if (k >= 0) (p.look.wear!.figure.ways as number[])[k] = Number(v); }

const gap = num("gap", 0.95);
const people = asked.map((p, i) => {
  const c = new Character(assets, p);
  c.root.position.set((i - (asked.length - 1) / 2) * gap, 0, 0);
  const clip = "M_Relaxed_Stand_Idle_Loop";
  c.playAt(clip, 0.1 * (c.clipLength(clip) || 1), 0);
  c.update(0.001);
  scene.add(c.root);
  return c;
});

const fov = num("fov", 30), camera = new THREE.PerspectiveCamera(fov, innerWidth / innerHeight, 0.05, 300);
const wide = asked.length * gap, half = Math.tan(THREE.MathUtils.degToRad(fov / 2));
const dist = num("dist", 0) || Math.max(wide / 2 / half / camera.aspect, 1.15 / half) + 0.4, az = THREE.MathUtils.degToRad(num("az", 0)), el = THREE.MathUtils.degToRad(num("el", 5));
const look = new THREE.Vector3(0, num("look", 0.92), 0);
camera.position.set(Math.sin(az) * Math.cos(el) * dist, look.y + Math.sin(el) * dist, Math.cos(az) * Math.cos(el) * dist);
camera.lookAt(look);
sun.position.set(3, 5, 5).applyAxisAngle(new THREE.Vector3(0, 1, 0), az);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -wide / 2 - 2, right: wide / 2 + 2, top: 4, bottom: -4, far: 30 });
sun.shadow.normalBias = 0.02;
sun.shadow.bias = -0.0005;

const lod = q.get("lod"), sheet = num("sheet", 0), rows = sheet ? Math.ceil(people.length / sheet) : 1;
function portraits(): void {
  const w = innerWidth / sheet, h = innerHeight / rows, one = new THREE.PerspectiveCamera(fov, w / h, 0.05, 300);
  renderer.setScissorTest(true);
  people.forEach((c, i) => {
    const eyes = new THREE.Vector3();
    c.root.updateMatrixWorld(true);
    c.root.traverse(b => { if (b.name === "Head") b.getWorldPosition(eyes); });
    const at = new THREE.Vector3(c.root.position.x, num("look", 0) || eyes.y + 0.05, 0), d = num("dist", 0) || 0.95;
    one.position.set(at.x + Math.sin(az) * Math.cos(el) * d, at.y + Math.sin(el) * d, Math.cos(az) * Math.cos(el) * d);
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
  for (const c of people) { if (lod !== null) c.showDetail(Number(lod)); c.update(0); }
  renderer.info.autoReset = false;
  renderer.info.reset();
  renderer.shadowMap.needsUpdate = true;
  if (sheet) portraits(); else renderer.render(scene, camera);
  calls = renderer.info.render.calls;
  triangles = renderer.info.render.triangles;
}
// (drawn until everyone has the level of detail they want: one person's is made at a time)
const there = () => lod !== null || people.every(c => c.settled);
for (let i = 0, t = performance.now(); i < 4 + people.length * 2 || (!there() && performance.now() - t < 30000); i++) { if (i < 2 || i % 6 === 0 || i > 2 + people.length * 2) draw(); else for (const c of people) c.update(0); await new Promise(r => setTimeout(r, 14)); }
// (and a second and a half for their skirts to hang as they do: a hem just made lies through the toes)
for (let i = 0; i < 90; i++) { for (const c of people) { c.playAt("M_Relaxed_Stand_Idle_Loop", 0.1 * (c.clipLength("M_Relaxed_Stand_Idle_Loop") || 1), 0); c.update(1 / 60); } if (i % 30 === 29) draw(); }
document.getElementById("info")!.textContent = `${people.length} people, ${calls} draws, ${Math.round(triangles / 1000)}k triangles (shadows included)`;
if (q.get("tags") !== "0") people.forEach((c, i) => {
  const t = document.createElement("div");
  t.className = "tag";
  t.textContent = names[i]!;
  if (sheet) { t.style.left = `${((i % sheet) + 0.5) * innerWidth / sheet}px`; t.style.top = `${(Math.floor(i / sheet) + 1) * innerHeight / rows - 20}px`; }
  else { const v = c.root.position.clone().setY(-0.06).project(camera); t.style.left = `${(v.x + 1) * innerWidth / 2}px`; t.style.top = `${(1 - v.y) * innerHeight / 2 + (i % 3) * 14}px`; }
  document.body.append(t);
});
Object.assign(window, { people, who: names, shown: true });
