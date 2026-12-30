import * as THREE from "three";
// (first: the haze and the street lamps' light go into three.js's shaders before anything is made of them)
import "../world/env/fog3d";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { Character } from "../engine/character/Character";
import { PATTERN, PersonMaterial } from "../engine/character/people/material";
import { phoneHair } from "../engine/character/people/groom";
import { mimeOf } from "../engine/character/people/build";
import { contactShade } from "../playground/crowd/ContactShade";
import { loadCharacters } from "../engine/character/assets";
import { Bearing, covered, habitOf, PLAIN } from "../engine/animation/Bearing";
import { Manners } from "../engine/animation/Manners";
import { StandPose } from "../engine/animation/StandPose";
import { handsOf, type Grip } from "../engine/animation/Hands";
import { childOf, type ChildDress } from "../engine/character/people/child";
import { DRESSES, personFor, type Group, type DressName, type Place, type Where } from "../engine/character/people/look";
import { PLAYER_SEED, playerBody } from "../engine/character/people/player";
import { rng, type BodyParams } from "../engine/character/params";
import { Environment, WEATHER, type WeatherName } from "../world/env/Environment";
import { lampMapFor, NightLights } from "../world/env/NightLights";
import { lit } from "../world/env/shared";

/**
 * The people, to look at while making them, in the game's own light: its sky, sun, moon and street lamps at an
 * hour, its tone curve, and the stance people have standing about in it (a picture taken any other way flatters).
 *
 *   people.html                    a line-up, one of every dress, at three in the afternoon
 *   ?dress=abaya,polo&n=6          these, six of each (other seeds)
 *   ?place=souq&n=24&winter=1      who's at a kind of place
 *   ?place=street&sex=f&n=12       only the women (m: the men) of those that come up
 *   ?kids=girlDaraa,teeJeans&n=2   children in these (child.ts), of all heights (&tall=120: that)
 *   ?me=1                          the player (another seed, with `seed`; another dress, with `dress`)
 *   &hour=18.2                     the hour (15; 18.2 dusk; 21 night, under two street lamps: &lamps=0 without)
 *   &shade=1                       in a building's shade (the sky's light only)
 *   &sun=31                        where the sun (or the moon) stands, degrees round to the right of the camera (180: behind them)
 *   &weather=overcast              clear, few, partly, cloudy, overcast, winter, storm, mist, haze, toz
 *   &light=studio                  as this page was before: a room's soft light all round, which the game hasn't
 *   &pose=clip                     the bare idle clip instead of the game's stance (it's the clip anyway with clip, strip, greet, holds)
 *   &clip=M_Neutral_Walk_Loop_F&t=0.4     in a clip, at a moment (0 … 1 of it); &strip=8: one person, eight moments
 *   &greet=shake|nose|cheek&s=1.6  in twos, greeting (as playground/crowd/social.ts has them), at that second of it
 *   &holds=bag                     a shopping bag in the left hand
 *   &lod=0|1|2                     a level of detail (else by distance)
 *   &yaw=40                       their head turned that far to a side, degrees
 *   &phone=1                       as a phone draws them: never with the close-up shader (with &lod=1, its finest level of detail)
 *   &feet=0                        without the shade under their feet
 *   &dust=0.7 &grey=0.4 &beardGrey=0.8 &limbal= &flush= &melanin= &undertone=   numbers the shader takes for a person (material.ts Tones)
 *   &iris=5a7a8c &iris2= &sclera= &blood= &brow= &beardHair= &greyHair=          colours it takes (hex, no #)
 *   &pattern=pinstripe[&second=20242c][&size=0.02]                              a pattern on their top, robe and trousers
 *   &edges=0                       hair's strands' edges cut hard, not by a share of a pixel's samples (see PersonMaterial.softEdges)
 *   &head=0.06                     looked at: the first one's head, so far above its joint, m (or `look`, a height)
 *   &clay=1                        in plain grey, lit but not coloured: the shape alone
 *   &face=blink,jaw,smile,gazeX,gazeY   their faces moved: lids 0 … 1 shut, jaw 0 … 1 open, smile 0 … 1, eyes turned (radians: + their left, + up)
 *   &az=30&el=8&dist=4&look=1.5    the camera: round, up, how far, what height it looks at (dist 0: fits them all)
 *   &sheet=6                       everyone's portrait instead, six in a row: each looked at by themselves, near (with az, el, dist
 *                                  and look as above; look 0: at the eyes)
 *   &wears=hair_bun,beard_full      these pieces instead of what they have of that kind (before the _); &hair=%2333211a its colour
 *   &turn=180                      the people turned round; &heavy=1, &thin=1: their build; &tags=0; &aa=0: no smoothing of edges
 *   &cuts=hair_b,hair_crop          the first person once with each of these haircuts or beards (with &sheet)
 *   &shape=belly:1,frame:-1        more of their build, and &way=nose:1.2,jaw:-0.5 their face, by name (build.ts); &each=nose,jaw one
 *                                  person each, all alike but for that way (&by=1.2: how far), the first plain
 *
 * window.people: the characters; window.shown: true once drawn; window.programs(): the compiled shaders' sizes.
 */
const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => Number(q.get(k) ?? d);
const rad = THREE.MathUtils.degToRad, UP = new THREE.Vector3(0, 1, 0);
const studio = q.get("light") === "studio";
if (q.get("phone") === "1") PersonMaterial.closeUps = false;
if (q.get("edges") === "0") PersonMaterial.softEdges = false;

const renderer = new THREE.WebGLRenderer({ antialias: q.get("aa") !== "0", preserveDrawingBuffer: true });
renderer.setPixelRatio(num("px", 1));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
// (the game's: main.ts)
renderer.toneMappingExposure = studio ? 0.95 : 1.05;
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
const fov = num("fov", 30), camera = new THREE.PerspectiveCamera(fov, innerWidth / innerHeight, 0.05, studio ? 300 : 9000);
const az = rad(num("az", 0)), el = rad(num("el", 5));

const floorPaint = new THREE.MeshStandardMaterial({ color: "#a9a59c", roughness: 1 });
const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), studio ? floorPaint : lit(floorPaint));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

// ---- the light: the game's own (world/env), or the studio's
let env: Environment | null = null, lamps: NightLights | null = null;
const sun = new THREE.DirectionalLight("#fff0d8", 2.6), focus = new THREE.Vector3(0, 1, 0);
/** how far round everything is turned, so that the sun stands where it's asked for, whatever the hour */
let round = 0;
if (studio) {
  scene.background = new THREE.Color("#b9c6d2");
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.35;
  scene.add(sun, sun.target, new THREE.HemisphereLight("#cfe2ff", "#a8967a", 0.9));
} else {
  env = new Environment(scene, renderer, camera);
  env.dayMinutes = 0;
  env.timeOfDay = num("hour", 15);
  env.weather = (q.get("weather") as WeatherName | null) ?? "clear";
  Object.assign(env.now, WEATHER[env.weather]);
  env.update(0.016, focus, 9000, 5000);
  const to = env.sun.position.clone().sub(env.sun.target.position);
  round = Math.atan2(to.x, to.z) - az - rad(num("sun", 31));
}
/** a place among the people (x along their row, z towards the camera at az 0), in the world */
const placed = (x: number, y: number, z: number, out = new THREE.Vector3()) => out.set(x, y, z).applyAxisAngle(UP, round);

const assets = await loadCharacters();
if (q.get("phone") === "1") phoneHair(true);
const where: Where = { place: (q.get("place") as Place | null) ?? "street", winter: q.get("winter") === "1" };

/** the seed of the nth person in this dress */
const seedFor = (dress: DressName, nth: number) => nth * 7919 + 17 + Object.keys(DRESSES).indexOf(dress) * 104729;
/** a person in this dress (the nth) */
const wearing = (dress: DressName, nth: number): BodyParams => personFor(seedFor(dress, nth), { ...where, winter: where.winter || dress === "sweater", dress });

const asked: BodyParams[] = [], seeds: number[] = [];
const n = num("n", 1), from = num("seed", 0), me = !!q.get("me");
if (q.get("kids")) { const l = q.get("kids")!.split(",") as ChildDress[], of = q.get("from")?.split(","); for (let i = 0; i < l.length * n; i++) asked.push(childOf(from + i * 37, l[i % l.length]!, num("tall", 108 + ((i * 17) % 41)), of?.[i % of.length] as Group | undefined)); }
else if (me) asked.push(playerBody((q.get("dress") as DressName | null) ?? "dishdasha", num("seed", PLAYER_SEED), true));
else if (q.get("place") && !q.get("dress")) for (let i = 0; asked.length < n; i++) {
  const seed = from + i * 7919 + 1, p = personFor(seed, where);
  if (q.get("sex") && !p.sex.startsWith(q.get("sex")!)) continue;
  asked.push(p); seeds.push(seed);
}
else {
  const list = (q.get("dress")?.split(",") ?? Object.keys(DRESSES)) as DressName[];
  for (const d of list) for (let i = 0; i < n; i++) { asked.push(wearing(d, from + i)); seeds.push(seedFor(d, from + i)); }
}
if (q.get("strip")) { const one = asked[0]!; asked.length = 0; for (let i = 0; i < num("strip", 8); i++) asked.push(one); }
// (the same person with each of these: &cuts=hair_b,hair_crop&sheet=2)
if (q.get("cuts")) { const p = asked[0]!; asked.length = 0; for (const n of q.get("cuts")!.split(",")) { const c = structuredClone(p), f = c.look.wear!.figure; c.look.wear = { ...c.look.wear!, figure: { ...f, parts: f.parts.filter(o => o.split("_")[0] !== n.split("_")[0]).concat(n) } }; asked.push(c); } }
if (q.get("each")) { const p = asked[0]!; asked.length = 0; for (let i = 0; i <= q.get("each")!.split(",").length; i++) { asked.push(structuredClone(p)); seeds[i] = seeds[0]!; } }
await assets.more;

const greet = q.get("greet") as "shake" | "nose" | "cheek" | null, holds = q.get("holds") === "bag" ? "bag" as const : null;
/** standing as they do in the street (StandPose, and their own Bearing), not as the idle clip has them: knees bent, feet wide, ready to spring */
const stood = q.get("pose") !== "clip" && !q.get("clip") && !q.get("strip") && !greet && !holds;

const perRow = num("row", asked.length), gap = num("gap", 0.95), turn = rad(num("turn", 0));
const people = asked.map((p, i) => {
  for (const k of ["heavy", "thin"] as const) if (q.get(k)) p.weight = k === "heavy" ? num(k, 1) : -num(k, 1);
  const f = p.look.wear?.figure;
  for (const n of q.get("wears")?.split(",") ?? []) if (f) p.look.wear = { ...p.look.wear!, figure: { ...f, parts: p.look.wear!.figure.parts.filter(o => o.split("_")[0] !== n.split("_")[0]).concat(n) } };
  if (q.get("hair") && f) { const w = p.look.wear!; p.look.wear = { ...w, paint: { ...w.paint, hair: q.get("hair")!, slots: { ...w.paint.slots, hair: { colour: q.get("hair")!, rough: 0.8 } } } }; }
  const named = (k: string) => Object.fromEntries((q.get(k) ?? "").split(",").filter(Boolean).map(x => [x.split(":")[0]!, Number(x.split(":")[1] ?? 1)]));
  // (their build, by the body's own numbers: figureOf reads those and nothing else. heavy and thin are the two ends of one, less what a paunch takes)
  if (q.get("shape")) { const { heavy = 0, thin = 0, ...rest } = named("shape"); Object.assign(p, { weight: heavy ? Math.min(1, heavy + 0.55 * Math.max(0, (rest.belly ?? p.belly ?? 0) - 0.2)) : thin ? -thin : p.weight }, rest); }
  const all = assets.people!.kit.header.ways, one = q.get("each")?.split(",")[i - 1];
  if (q.get("way") || q.get("each")) { const w = named("way"); p.look.wear!.figure.ways = all.map((k, j) => (k === one ? num("by", 1) : w[k] ?? (q.get("each") ? 0 : p.look.wear!.figure.ways[j] ?? 0))); }
  if (q.get("ways")) p.look.wear!.figure.ways = q.get("ways")!.split(",").map(Number);
  // (what the shader can do before anybody's given it: C's numbers, from the address)
  if (p.look.wear) {
    const w = p.look.wear, paint = w.paint as unknown as Record<string, unknown>;
    for (const k of ["dust", "grey", "beardGrey", "limbal", "flush", "melanin", "undertone", "freckles", "moles", "marks"]) if (q.get(k)) paint[k] = num(k, 0);
    for (const k of ["iris", "iris2", "sclera", "blood", "brow", "beardHair", "greyHair"]) if (q.get(k)) paint[k] = `#${q.get(k)}`;
    const pattern = q.get("pattern") as keyof typeof PATTERN | null;
    if (pattern && pattern in PATTERN) for (const slot of ["top", "over", "low"] as const) { const c = w.paint.slots[slot]; if (c) w.paint.slots[slot] = { ...c, pattern: pattern as never, second: q.get("second") ? `#${q.get("second")}` : c.second ?? "#20242c", size: q.get("size") ? num("size", 0.05) : c.size }; }
  }
  const c = new Character(assets, p);
  const row = Math.floor(i / perRow), col = i % perRow;
  placed((col - (Math.min(perRow, asked.length) - 1) / 2) * gap, 0, -row * num("depth", 1.6), c.root.position);
  c.root.rotation.set(0, turn + round, 0);
  const clip = q.get("clip") ?? "M_Relaxed_Stand_Idle_Loop", len = c.clipLength(clip) || 1;
  c.playAt(clip, (q.get("strip") ? i / asked.length : num("t", 0.1)) * len, 0);
  c.update(0.001);
  // (a face that moves: what Character will do each frame from D's FaceState, here from the address)
  const fig = p.look.wear?.figure, paint = (c as unknown as { person?: { paint: PersonMaterial } }).person?.paint;
  if (fig && paint && q.get("face")) {
    const [blink = 0, jaw = 0, smile = 0, gazeX = 0, gazeY = 0] = q.get("face")!.split(",").map(Number);
    paint.mime(mimeOf(assets.people!.kit, { sex: p.sex === "female" ? "f" : "m", ways: fig.ways }));
    paint.face({ blink, jaw, smile, gazeX, gazeY });
  }
  if (q.get("clay") === "1" && (c as unknown as { person?: { paint: PersonMaterial } }).person) {
    const m = (c as unknown as { person: { paint: PersonMaterial } }).person.paint, made = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey.bind(m);
    m.onBeforeCompile = (shader, r) => { made(shader, r); shader.fragmentShader = shader.fragmentShader.replace("shadeOpen = vTintA.w;", "shadeOpen = vTintA.w; diffuseColor.rgb = vec3(0.32); rough = 0.9; skinny = 0.0; if (hairy > 0.0) { hairy = 0.001; clothBump = vec2(0.0); clothHollow = 1.0; shadeOpen = 1.0; }"); };
    m.customProgramCacheKey = () => `${key()}-clay`;
  }
  scene.add(c.root);
  return c;
});

// ---- how they stand: the game's stance over the idle, and each one's own bearing (the crowd's rule: Crowd.bearingOf)
const stance = stood ? people.map((c, i) => {
  const r = rng((seeds[i] ?? PLAYER_SEED) ^ 0x5bd1);
  const habit = me ? PLAIN : habitOf(r, { elder: (c.params.look.wear?.figure.ways[0] ?? 0) > 0.6, woman: c.params.sex === "female", covered: covered(c) });
  return { stand: new StandPose(c), bearing: new Bearing(c, habit, r()) };
}) : null;
/** their pose for this frame, `dt` on from the last one's */
function pose(dt: number): void {
  people.forEach((c, i) => {
    c.update(dt);
    const s = stance?.[i];
    if (!s) return;
    c.root.updateMatrixWorld(true);
    s.stand.apply(1, dt);
    s.bearing.apply(dt, { yaw: c.root.rotation.y, v: 0, turn: 0, on: 1, arms: false });
    if (q.get("fingers")) { handsOf(c).belongTo(num("curl", 1), i + 3); for (const h of [0, 1] as const) handsOf(c).pose(h, q.get("fingers") as Grip, 1); }
    // (their head turned to a side: half of it by the neck, half by the head)
    if (q.get("yaw")) for (const name of ["neck_01", "Head"]) c.root.traverse(b => {
      if (b.name !== name) return;
      c.root.updateMatrixWorld(true);
      const up = b.parent!.getWorldQuaternion(new THREE.Quaternion()), by = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rad(num("yaw", 0)) / 2);
      b.quaternion.premultiply(by.premultiply(up.clone().invert()).multiply(up));
    });
  });
}
// (settled: the stance eases in over a third of a second)
if (stance) for (let i = 0; i < 40; i++) pose(1 / 30);

// ---- greeting each other, or with something in hand: posed over the clip, as in the street
if (greet || holds) {
  const near = { shake: 0.84, nose: 0.67, cheek: 0.62 };
  const manners = people.map(c => new Manners(c));
  if (greet) for (let i = 0; i + 1 < people.length; i += 2) {
    const a = people[i]!, b = people[i + 1]!, apart = (near[greet] * (a.scale + b.scale)) / 2, x = (i / 2 - (people.length / 2 - 1) / 2) * num("gap", 1.6);
    placed(x - apart / 2, 0, 0, a.root.position); placed(x + apart / 2, 0, 0, b.root.position);
    a.root.rotation.set(0, Math.PI / 2 + round, 0); b.root.rotation.set(0, -Math.PI / 2 + round, 0);
    for (const [k, o] of [[i, b], [i + 1, a]] as const) { manners[k]!.start("shake", 3, o); if (greet !== "shake") manners[k]!.leanIn(greet, greet === "nose" ? 2.1 : 2.4, o); }
  }
  for (const m of manners) m.holds = holds;
  for (let t = 0; t < num("s", 1.6); t += 1 / 60) people.forEach((c, i) => { manners[i]!.undo(); c.update(1 / 600); c.root.updateMatrixWorld(true); manners[i]!.apply(1 / 60, c.root.rotation.y); });
}

const wide = Math.min(perRow, asked.length) * gap;
const need = Math.max((wide / 2 / Math.tan(rad(fov / 2)) / camera.aspect), 1.15 / Math.tan(rad(fov / 2)));
const dist = num("dist", 0) || need + 0.4;
const look = placed(num("x", 0), num("look", 0.92), 0);
if (q.get("head")) {
  people[0]!.root.updateMatrixWorld(true);
  people[0]!.root.traverse(b => { if (b.name === "Head") b.getWorldPosition(look); });
  look.y += num("head", 0);
}
/** from where a place is looked at, `d` off */
const eyeFor = (at: THREE.Vector3, d: number, out: THREE.Vector3) => out.set(at.x + Math.sin(az + round) * Math.cos(el) * d, at.y + Math.sin(el) * d, at.z + Math.cos(az + round) * Math.cos(el) * d);
eyeFor(look, dist, camera.position);
camera.lookAt(look);
if (studio) {
  sun.position.set(3, 5, 5).applyAxisAngle(UP, az);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -wide / 2 - 2, right: wide / 2 + 2, top: 4, bottom: -4, far: 30 });
  sun.shadow.normalBias = 0.02;
  sun.shadow.bias = -0.0005;
} else {
  const middle = placed(0, 1, -(Math.ceil(asked.length / perRow) - 1) * num("depth", 1.6) / 2), to = env!.sun.position.clone().sub(env!.sun.target.position).normalize();
  focus.copy(middle).setY(0);
  if (q.get("shade") === "1") {
    // a building between them and the sun: what stands in its shade has the sky's light only (it isn't drawn: its shadow is)
    const side = Math.max(12, wide + 8), wall = new THREE.Mesh(new THREE.PlaneGeometry(side, side), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }));
    wall.position.copy(middle).addScaledVector(to, 14);
    wall.lookAt(middle);
    wall.castShadow = true;
    wall.frustumCulled = false;
    scene.add(wall);
  }
  if (env!.night > 0.02 && q.get("lamps") !== "0") {
    // two of the street's lamps, as far apart as they stand along a road: one a few steps off to the left in front of them
    lamps = new NightLights(scene, { range: 400, map: lampMapFor(false, 400) });
    lamps.add([placed(-5, 7.9, 4).toArray(), placed(27, 7.9, 6).toArray()]);
  }
}

const lod = q.get("lod"), sheet = num("sheet", 0);
/** a picture of each of them, side by side */
function portraits(): void {
  const rows = Math.ceil(people.length / sheet), w = innerWidth / sheet, h = innerHeight / rows, one = new THREE.PerspectiveCamera(fov, w / h, 0.05, camera.far);
  renderer.setScissorTest(true);
  people.forEach((c, i) => {
    const eyes = new THREE.Vector3();
    c.root.updateMatrixWorld(true);
    c.root.traverse(b => { if (b.name === "Head") b.getWorldPosition(eyes); });
    const at = new THREE.Vector3(c.root.position.x, num("look", 0) || eyes.y + 0.05, c.root.position.z);
    eyeFor(at, num("dist", 0) || 0.95, one.position);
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
  for (const c of people) if (lod !== null) c.showDetail(Number(lod));
  if (!greet && !holds) pose(0);
  if (env) {
    env.update(0.016, focus, 9000, 5000);
    lamps?.update(focus, env.night, camera, innerHeight, renderer);
    env.render(0.016);
  }
  // (the shade under their feet, as the crowd has it)
  if (env && q.get("feet") !== "0") contactShade(scene).update(people.map(c => ({ c })), camera.position);
  renderer.info.autoReset = false;
  renderer.info.reset();
  renderer.shadowMap.needsUpdate = true;
  if (sheet) portraits();
  else renderer.render(scene, camera);
  calls = renderer.info.render.calls;
  triangles = renderer.info.render.triangles;
}
// (drawn until everyone has the level of detail they want, one person's made at a time, and their clothes in full)
const there = () => (lod !== null || people.every(c => c.settled)) && !assets.people?.kit.textures?.fine?.busy;
for (let i = 0, t = performance.now(); i < 4 + people.length * 2 || (!there() && performance.now() - t < 30000); i++) { if (i < 2 || i % 6 === 0 || i > 2 + people.length * 2) draw(); else if (!greet && !holds) pose(0); await new Promise(r => setTimeout(r, 14)); }
document.getElementById("info")!.textContent = `${people.length} people, ${calls} draws, ${Math.round(triangles / 1000)}k triangles (shadows included)${env ? `, ${env.clock}${q.get("shade") === "1" ? " in shade" : ""}` : ", studio light"}`;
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

/** every compiled shader that draws a person: which, how many materials use it, and how long its two halves are (characters, as three.js hands them to the card) */
function programs(): { name: string; used: number; vertex: number; fragment: number; reads: number }[] {
  const gl = renderer.getContext();
  return (renderer.info.programs ?? []).filter(p => /person/.test(p.cacheKey)).map(p => {
    const src = (s: WebGLShader) => gl.getShaderSource(s) ?? "";
    const frag = src((p as unknown as { fragmentShader: WebGLShader }).fragmentShader);
    return { name: /person[-a-z]*/.exec(p.cacheKey)![0], used: p.usedTimes, vertex: src((p as unknown as { vertexShader: WebGLShader }).vertexShader).length, fragment: frag.length, reads: (frag.match(/\btexture(2D|Grad|Lod)?\s*\(|texelFetch\s*\(/g) ?? []).length };
  });
}
Object.assign(window, { people, shown: true, assets, camera, scene, renderer, draw, env, programs, stats: () => ({ calls, triangles }) });
