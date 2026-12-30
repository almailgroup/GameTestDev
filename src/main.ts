import * as THREE from "three";
// (first: the haze's shader chunks, in before any material's made)
import "./world/env/fog3d";
import "./styles.css";
import { Arrival } from "./intro/arrival";
import { lastStart } from "./engine/core/lastStart";
import { thriftyPictures } from "./engine/core/thriftyPictures";
import { opening } from "./intro/opening";
import { hisClothes, fetchAhead, loadCharacters } from "./engine/character/assets";
import type { Threat } from "./engine/animation/Awareness";
import type { GroundProbe } from "./engine/animation/FootIK";
import { Character } from "./engine/character/Character";
import type { BodyParams } from "./engine/character/params";
import { personaOf } from "./engine/character/persona";
import { playerBody, playerStyle, playerWears, PLAYER_SEED } from "./engine/character/people/player";
import { FollowCamera } from "./engine/core/FollowCamera";
import { Input, padName } from "./engine/core/Input";
import { FirstSight } from "./engine/core/firstSight";
import { PhysicsWorld } from "./engine/physics/PhysicsWorld";
import { Phone, PHONE_LAYER } from "./engine/phone/Phone";
import type { RayProbe } from "./engine/player/Mantle";
import { Player, START } from "./engine/player/Player";
import { CityLife } from "./playground/crowd/CityLife";
import { Carried } from "./playground/crowd/Carried";
import { FootMap } from "./playground/crowd/footmap";
import { bodyZone, Crowd, strikeZone } from "./playground/crowd/Crowd";
import { contactShade } from "./playground/crowd/ContactShade";
import { load } from "./playground/settings";
import { CarScreen } from "./playground/ui/CarScreen";
import { handWord, holdPad } from "./playground/ui/padIcons";
import { runCarScreen } from "./playground/drive/carScreenView";
import { Notices } from "./playground/ui/notices";
import { Pause } from "./playground/ui/pause";
import { createSettings } from "./playground/ui/settings";
import { Flag } from "./playground/world/flag";
import { KuwaitMap } from "./world/kuwait/KuwaitMap";
import { City } from "./world/kuwait/City";
import { Environment, isCool } from "./world/env/Environment";
import { Rain } from "./world/env/Rain";
import { Speedometer } from "./playground/ui/Speedometer";
import { lampMapFor, NightLights } from "./world/env/NightLights";
import { Trees } from "./world/env/Trees";
import { Props } from "./world/env/Props";
import { modelsLoaded, readyNears } from "./world/traffic/modelCars";
import { startCarPool } from "./world/traffic/carPool";
import { Flags } from "./world/env/Flags";
import { SkyLights } from "./world/env/SkyLights";
import { Minimap } from "./playground/ui/Minimap";
import { Metro } from "./world/kuwait/metro/Metro";
import { levelOutskirts, Outskirts, PENS, SITES } from "./world/kuwait/Outskirts";
import { Failaka, levelFailaka } from "./world/kuwait/Failaka";
import { Ferry } from "./playground/world/ferry";
import { Country } from "./world/kuwait/country/Country";
import { heritageCountry, levelHeritage } from "./world/kuwait/heritage";
import { cityExits, planCountry, type Plan } from "./world/kuwait/country/plan";
import { AT, FROM, RISE, SCALE } from "./world/kuwait/country/layout";
import { Traffic } from "./world/traffic/Traffic";
import { TrafficCabs } from "./playground/drive/TrafficCabs";
import { beamsIn, buildRig } from "./world/traffic/vehicleRig";
import { WHEEL_DETAIL } from "./world/traffic/wheels";
import { LACQUER } from "./world/traffic/carLook";
import { HULLS } from "./world/traffic/carShadows";
import { ParkedCars } from "./world/traffic/ParkedCars";
import { SignalLamps } from "./world/traffic/SignalLamps";
import { splitAtJunctions } from "./world/traffic/roadnet";
import { FogSetting } from "./world/env/fogSetting";
import { SkySetting } from "./world/env/skySetting";
import { MapScreen } from "./world/kuwait/MapScreen";
import { withheld } from "./world/kuwait/mapPad";
import { HoverCam } from "./world/kuwait/HoverCam";
import { FlyLabels } from "./playground/ui/FlyLabels";
import { Drive } from "./playground/drive/Drive";
import { DriveLens } from "./playground/drive/driveLens";
import { cabinOf } from "./playground/drive/DriverBody";
import { vehicleKind } from "./world/traffic/vehicles";
import { RoadSkin, sceneStreets } from "./world/real/roadSkin";
import { StaticProbe } from "./engine/vehicle/probe";
import { fbm } from "./world/real/ground";
import type { Ground } from "./engine/vehicle/tyres";
import { airNow } from "./world/env/airNow";
import { breeze } from "./world/env/breeze";
import { ENV } from "./world/env/shared";
import { devMode, devOption } from "./engine/core/dev";
import { applyRows, options } from "./engine/core/options";
import { measureRefresh, qualityFor, touchFirst, type Quality } from "./engine/core/device";
import { drawnAs, Governor, GpuClock, GraphicsSetting, type Look } from "./engine/core/graphics";
import { maxSteps, snapStep } from "./engine/core/pacing";
import { FramePipeline } from "./engine/core/pipeline";
import { TouchControls } from "./playground/ui/touch";
import { CLOUD_QUALITY } from "./world/env/Clouds";
import { LOD_RANGE } from "./world/kit/Kit";
import { classifyRoads, Life } from "./world/life/Life";
import { Soundscape } from "./engine/audio/Soundscape";
import { urbanity } from "./engine/audio/places";
import { createActivities } from "./playground/photo/activities";

/**
 * Where the game starts: the picture, the sky and the pace, and then real-size Kuwait
 * (world/real/game.ts); or, below, the older quarter-size map with its fights and balls
 * (`?world=small`). The player's settings are read first of all (engine/core/options.ts); the
 * developers' tools come with `?dev=1` (playground/dev).
 */

/** physics steps per second, whatever the frame rate */
const STEP = 1 / 60;
/** scratch: the camera's look, for the mini map */
const _mmDir = new THREE.Vector3();
/** nothing in the air to duck */
const NOTHING: Threat[] = [];

const app = document.getElementById("app")!;
const stage = document.createElement("div");
stage.className = "stage";
app.append(stage);
// (the Earth's over it all till the game's ready: intro/opening.ts)
const status = opening.status;
status.textContent = "Loading…";

// a phone or tablet gets a lighter picture and the on-screen controls (?mobile=1 or 0 forces either)
// (two starts running that never got to playing: the player's own picture is left out of this one)
options.starting();
const quality = qualityFor(touchFirst(), window.devicePixelRatio || 1, Math.min(screen.width, screen.height) < 500);
applyRows(quality, options);
// (a phone that ran out of memory closes the page: what was loading then is noted, and the next visits start lighter)
const DOWN = [3, 2, 1.5, 1.25].map(k => Math.min(k, window.devicePixelRatio || 1));
const last = lastStart(), lighter = quality.mobile && last.light;
new MutationObserver(() => { if (status.textContent) last.step(status.textContent); }).observe(status, { childList: true, characterData: true, subtree: true });
if (lighter) Object.assign(quality, { pixelRatio: DOWN[last.level], minPixelRatio: DOWN[last.level], maxPixelRatio: DOWN[last.level], traffic: [50, 30, 20, 10][last.level] });
// (how well it's drawn: the player's choice, or found by itself as it runs, starting where it was left the last time;
// smoothed edges and the people about are settled here, for the whole visit)
const graphics = new GraphicsSetting(options.storeFor("graphics"));
const began = graphics.start(quality, stage.clientWidth * stage.clientHeight);
{
  const look = began.looks[began.at]!, { crowd } = drawnAs(quality, { ...look, full: Math.max(look.full, began.thin) as Look["full"] });
  Object.assign(quality, { crowd: lighter ? Math.min(crowd, [16, 8, 6, 3][last.level]!) : crowd, antialias: began.smooth });
}
if (quality.mobile) document.body.classList.add("touch-ui");
// (and fewer robes that move by themselves; and the vehicles' wheels in full detail for fewer, plain ones less far)
if (quality.mobile) Character.robes = 2;
if (quality.mobile) Object.assign(WHEEL_DETAIL, { near: 34, nearMax: 6, far: 140 });
LACQUER.on = HULLS.fine = !quality.mobile;
// the vehicles in play: some of the catalog's models at a time, the rest in their turn (world/traffic/carPool.ts)
// (`?cars=all`: every model at once, to compare; `&carseed=7`: the same ones again)
const carPool = devOption("cars") === "all" ? null : startCarPool({ phone: quality.mobile, seed: Number(devOption("carseed")) || undefined });
const renderer = new THREE.WebGLRenderer({ antialias: quality.antialias, powerPreference: "high-performance" });
// (and a model's pictures aren't held twice)
if (quality.mobile) thriftyPictures(renderer.getContext() as WebGL2RenderingContext, last.level > 1 ? 512 : Infinity);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
// (a shader's log is asked for while working on the game only: the page waits for the graphics card to answer)
renderer.debug.checkShaderErrors = import.meta.env.DEV;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
stage.prepend(renderer.domElement);
// (what the scene's drawn into, and what's done to it on its way to the screen: nothing, unless asked)
const pipeline = new FramePipeline(renderer, quality.maxPixelRatio, graphics.picture);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, 1, 0.05, 400);
const env = new Environment(scene, renderer, camera, quality.mobile ? CLOUD_QUALITY[quality.clouds] : undefined);
// (drawn without a graphics card, the clouds are the light ones from the start)
if (env.clouds.quality === CLOUD_QUALITY.low) quality.clouds = "low";
/** what else in the world goes by how well it's drawn */
const lookers: ((q: Quality) => void)[] = [];
const onLook = (f: (q: Quality) => void) => { lookers.push(f); f(drawnAs(quality, scaler.look)); };
const drawAs = (look: Look) => {
  const q = drawnAs(quality, look), shadow = env.sun.shadow;
  pipeline.setRatio(look.ratio);
  env.clouds.quality = CLOUD_QUALITY[q.clouds];
  if (shadow.mapSize.x !== q.shadowSize) {
    shadow.mapSize.set(q.shadowSize, q.shadowSize);
    shadow.map?.dispose();
    shadow.map = null;
    shadow.needsUpdate = true;
  }
  // (the building kit's middle and small detail drawn nearer)
  LOD_RANGE[1] = q.lod[0];
  LOD_RANGE[2] = q.lod[1];
  for (const f of lookers) f(q);
};
// (the refresh it aims at is measured before loading starts; a phone's graphics card isn't asked for its times: asking slows some)
const scaler = new Governor(began.looks, drawAs, {
  at: began.at, thin: began.thin, every: began.every,
  gpu: quality.mobile ? null : new GpuClock(renderer.getContext() as WebGL2RenderingContext),
  settled: (at, thin, every) => graphics.settled(at, thin, every),
});
graphics.run(scaler, pipeline);
graphics.onPicture = () => pipeline.set(graphics.picture);
graphics.redraw = () => drawAs(scaler.look);
if (graphics.place !== null) scaler.hold(graphics.place);
drawAs(scaler.look);
// (no standing still while a shader's made for something new; the cars' close-up models ready before they're shown)
const sight = new FirstSight(renderer, scene);
readyNears((parts, work) => sight.ready(parts, work), id => {
  const kind = vehicleKind(id), rig = buildRig(kind, 0);
  cabinOf(rig, kind.category);
  rig.dispose();
});

const fit = () => {
  const w = Math.max(1, stage.clientWidth), h = Math.max(1, stage.clientHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  pipeline.setSize(w, h);
};
fit();
new ResizeObserver(fit).observe(stage);

async function start(): Promise<void> {
  // (the main menu's up: the biggest files are fetched meanwhile, and the rest waits for the choice)
  if (opening.chosen) {
    const left = () => options.left(), stop = new AbortController();
    window.addEventListener("pagehide", left);
    void fetchAhead(stop.signal);
    await opening.chosen;
    stop.abort();
    window.removeEventListener("pagehide", left);
  }
  // (the screen's refresh, timed over a few blank frames while nothing else runs: 120 on a fast phone)
  scaler.target = await measureRefresh();
  opening.turn();
  // real-size Kuwait, streamed: what opens by default, built round the same sky and renderer.
  // The older quarter-size map is still there with ?world=small.
  // (players may ask for it too, so its option isn't a developer's)
  if (new URLSearchParams(location.search).get("world") !== "small") {
    const { startReal } = await import("./world/real/game");
    return startReal({ app, stage, status, opening, renderer, scene, camera, env, quality, scaler, pipeline, sight, graphics, onLook });
  }
  // (the small map's haze lies lower: its heights are less than life)
  env.hazeScale = 0.5;
  const [assets, world] = await Promise.all([loadCharacters(), PhysicsWorld.create()]);
  status.textContent = "Loading Kuwait…";
  const settings = load();
  world.setGravity(settings.gravity);

  // Nation 965's map: Kuwait (40 times smaller than real), and Kuwait City (4 times smaller) in its
  // own area 15 km east of it; the map's Kuwait City mark takes you there
  // One map: Kuwait City's own ground (4 times smaller than real) set into the country, whose survey
  // (drawn 40 times smaller) is laid 10 times larger round it, so the two meet at the same scale and
  // the city's highways run on out over the desert to the towns and the borders.
  levelOutskirts();
  levelHeritage();
  levelFailaka();
  // (how the country's survey is laid round the city: the city's ground is made to meet it)
  KuwaitMap.layout = { scale: SCALE, rise: RISE, from: FROM, at: AT };
  const cityGround = await KuwaitMap.load(scene, world, renderer, "city-ground");
  KuwaitMap.inset = cityGround;
  status.textContent = "Building Kuwait City…";
  const course = await City.load(scene, world, cityGround);
  // Greater Kuwait City round the old town: the ring roads, the districts, the coast, and its traffic
  status.textContent = "Building the ring roads and the districts…";
  await new Promise(r => setTimeout(r));
  const metro = cityGround && course.marks ? new Metro(scene, cityGround, list => course.addSolids(list), course.sites, import.meta.env.DEV, course.roads) : null;
  // the country: its roads planned from where the city's highways leave, its ground shaped to them
  status.textContent = "Laying the highways and the towns…";
  await new Promise(r => setTimeout(r));
  const planned: { plan: Plan | null } = { plan: null };
  KuwaitMap.before = map => {
    const c = cityGround ? [cityGround.info.x0, cityGround.info.z0, cityGround.info.x0 + cityGround.size, cityGround.info.z0 + cityGround.size] as [number, number, number, number] : [0, 0, 0, 0] as [number, number, number, number];
    const plan = planned.plan = planCountry(map, metro ? cityExits(metro.roads, c, metro.causewayEnd) : [], SITES);
    for (const w of plan.ways) if (!w.ys && w.kind !== "track") KuwaitMap.corridors.push({ pts: w.pts, half: w.half + (w.kind === "highway" ? 8.4 : 5) });
    for (const t of plan.towns) KuwaitMap.pads.push([t.x, t.z, t.r]);
  };
  const kuwait = await KuwaitMap.load(scene, world, renderer);
  /** the bare ground's height anywhere: the city's own inside its square, the country's round it */
  const terrainAt = (x: number, z: number) => (cityGround?.contains(x, z) ? cityGround.heightAt(x, z) : kuwait ? kuwait.heightAt(x, z) : 0);
  const country = kuwait && planned.plan ? new Country(scene, planned.plan, terrainAt,
    (x, z, m) => kuwait.coastAt(x, z) > m && !kuwait.abroadAt(x, z) && !cityGround?.contains(x, z), world, import.meta.env.DEV, heritageCountry(kuwait, planned.plan)) : null;
  // every road, split at its junctions: what traffic drives on, and what the mini map draws and finds the way along
  const allRoads = splitAtJunctions([...course.roads, ...(metro?.roads ?? []), ...(country?.roads ?? [])]);
  const mostCars = quality.traffic;
  const traffic = metro || country ? new Traffic(scene, allRoads, {
    world, max: quality.traffic, signals: [...(metro?.signals ?? []), ...(country?.signals ?? [])], uturns: [...(metro?.uturns ?? []), ...(country?.uturns ?? [])],
    // (which roads are the café and drive-thru strips: busy late at night)
    classOf: metro ? classifyRoads(allRoads, metro.hangouts) : undefined,
  }) : null;
  // (the lit lamp of every traffic light: each pole shows what the traffic facing it is to do)
  const signalLamps = traffic ? new SignalLamps(scene, [...(metro?.signalHeads ?? []), ...(country?.signalHeads ?? [])], (x, z, heading) => traffic.signalAt(x, z, heading)) : null;
  const outskirts = kuwait ? new Outskirts(scene, kuwait, world, (x, z, r, site) => !!country?.onRoad(x, z, r, 1, site ? country.trackTo(site) : -1) || !!country?.onSite(x, z, r)) : null;
  if (kuwait) for (const s of outskirts!.spots) course.spots.push({ name: s.name, key: "", at: new THREE.Vector3(s.x, kuwait.heightAt(s.x, s.z) + 0.4, s.z), heading: s.heading });
  // Failaka Island's old town (its heritage village, its ruins, its beach, the ferry's pier)
  const failaka = kuwait ? new Failaka(scene, kuwait, world) : null;
  if (failaka) for (const s of failaka.spots) course.spots.push({ name: s.name, key: "", at: new THREE.Vector3(s.x, terrainAt(s.x, s.z) + 0.4, s.z), heading: s.heading });
  // the real trees close by, over the plain ones every builder planted
  const trees = new Trees(scene, quality.treesNear, quality.treesFar);
  // and the real rocks, shrubs, camels, tents, roof tanks and kerbside things close by (fewer, nearer, unshadowed on phones)
  const props = new Props(scene, quality.mobile ? 0.55 : 1, !quality.mobile);
  // the vehicles' models (the catalog's: world/traffic/catalog.ts): in the traffic, parked about and
  // by the start, brought by B, each once its model's in
  // (the streets round you filled as soon as there are cars to fill them with)
  void modelsLoaded().then(() => traffic?.refill());
  // (every lamp in sight lit at night, as far as the world is drawn: the whole city and the
  // highways out of it, from anywhere)
  const lamps = new NightLights(scene, { range: quality.viewFar, map: lampMapFor(quality.mobile, quality.viewFar) });
  lamps.add(course.lamps, terrainAt);
  if (metro) {
    lamps.add(metro.lamps, terrainAt);
    for (const s of metro.spots) course.spots.push({ name: s.name, key: "", at: new THREE.Vector3(s.x, 0.4, s.z), heading: s.heading });
  }
  if (failaka) lamps.add(failaka.lamps, terrainAt);
  // (the stadiums' floodlights: big white ones, their glow seen from across the city; their light on the pitch is with the other lamps')
  const floods = metro?.floods.length ? new NightLights(scene, { range: quality.mobile ? 2400 : 4200, map: null, color: "#f2f6ff", size: 4 }) : null;
  if (floods) { floods.add(metro!.floods, terrainAt); lamps.add(metro!.floods, terrainAt, false, "mast"); }
  // (and the new places on the map screen's list)
  if (kuwait && metro) for (const s of metro.spots) if (s.name in metro.placeSites || s.name.startsWith("Ferry to") || s.name === "Al-Sadaqua Walsalam Stadium") kuwait.info.places.push({ name: s.name, x: s.x, z: s.z });
  if (kuwait && failaka) for (const s of failaka.spots) kuwait.info.places.push({ name: s.name, x: s.x, z: s.z });
  if (country) {
    lamps.add(country.lamps, terrainAt);
    for (const s of country.spots) course.spots.push({ name: s.name, key: "", at: new THREE.Vector3(s.x, Math.max(terrainAt(s.x, s.z), s.y ?? -Infinity) + 0.4, s.z), heading: s.heading });
  }
  // The ground under a point, and what a ray meets: the city's (its buildings, kerbs and paving)
  // inside its own area, the country's ground outside it (the city knows nothing of that, so out
  // there the feet had no ground to plant on, and someone knocked over none to brace against).
  const UP = new THREE.Vector3(0, 1, 0);
  const inCityAt = (x: number, z: number) => !kuwait || (cityGround ? cityGround.contains(x, z) : !kuwait.contains(x, z));
  const groundAt: GroundProbe = (x, z, fromY, down) => {
    if (inCityAt(x, z)) return course.ground(x, z, fromY, down);
    const y = kuwait!.heightAt(x, z);
    return fromY >= y && fromY - down <= y ? { y, normal: kuwait!.normalAt(x, z) } : null;
  };
  /** the ground's height at a point (the paving, the sand, or the sea's top): the camera stays above it */
  const floorAt = (x: number, z: number) => inCityAt(x, z)
    ? Math.max(course.groundTop(x, z), cityGround?.info.sea ?? -Infinity)
    : Math.max(kuwait!.heightAt(x, z), kuwait!.info.sea);
  const senseAt: RayProbe = (from, dir, far) => {
    if (inCityAt(from.x, from.z)) return course.sense(from, dir, far);
    const y = kuwait!.heightAt(from.x, from.z);
    if (dir.y > -1e-6 || from.y < y) return null;
    const t = (y - from.y) / dir.y;
    return t <= far ? { point: from.clone().addScaledVector(dir, t), normal: UP.clone(), distance: t } : null;
  };
  if (kuwait || cityGround) {
    camera.far = quality.viewFar;
    camera.near = 0.08;
    camera.updateProjectionMatrix();
  }
  // Whether you're in the city: everything's drawn wherever you are (one map), but in the city the
  // haze closes in (its streets are dense), opening out over the desert as you leave it.
  let inCity: boolean | null = null;
  const nearBase = camera.near, fogBase = { near: 320, far: 4200 };
  const setArea = (x: number, z: number) => {
    const c = cityGround?.info, out = c ? Math.max(0, c.x0 - x, x - c.x0 - cityGround!.size, c.z0 - z, z - c.z0 - cityGround!.size) : 1e9;
    const t = THREE.MathUtils.smoothstep(out, 0, 1500);
    fogBase.near = 260 + 60 * t;
    fogBase.far = (1900 + 2300 * t) * quality.fogFar / 4200;
    inCity = out <= 0;
    if (signalLamps) signalLamps.mesh.visible = signalLamps.count > 0;
  };
  const area = () => kuwait ?? cityGround;
  const home = course.spots[0]!;
  // the orange mannequin, or a person in one of the kit's dresses
  const playerParams = (seed: number): BodyParams => playerBody(playerWears(), seed, !!assets.mannequin, playerStyle());
  const player = new Player(assets, world, playerParams(PLAYER_SEED), home.at, home.heading);
  // (the wardrobe in the menu: changed as it's picked)
  options.on("you", () => { void hisClothes(assets.people, playerParams(PLAYER_SEED)).then(() => player.apply(playerParams(PLAYER_SEED))); });
  player.tuning = settings.move;
  player.persona = personaOf(PLAYER_SEED);
  // what's in front, for climbing
  player.sense = senseAt;
  player.feet = settings.feet;
  player.reflexes = settings.reflexes;
  player.stand.weight = 1;
  scene.add(player.character.root);
  // (the shade they keep off the ground they stand on, among everybody's: it stays on the ground when they jump)
  contactShade(scene).others.push({ get root() { return player.character.root; }, onFoot: () => !drive.driving && !drive.boarding && !player.active && !player.swimming, up: () => {
    const { x, y, z } = player.character.root.position;
    return player.body.ground === "ground" ? 0 : y - (groundAt(x, z, y + 0.3, 3)?.y ?? floorAt(x, z));
  } });

  const crowd = new Crowd(scene, assets, world);
  crowd.ground = groundAt;
  // (they walk about the square)
  crowd.zone = course.square;
  crowd.whereAt = () => ({ place: "street", winter: isCool(env.weather), ...(env.now.dust > 0.2 ? { dusty: true } : {}) });
  crowd.reflexes = settings.reflexes;
  crowd.fill(quality.crowd, 1);
  // everyday life: in the city they keep round the player wherever they go, each with something to do
  // (what's solid on foot, as a map: everything solid the city and its districts have built)
  const foot = cityGround ? new FootMap(floorAt) : null;
  foot?.add(course.solidBoxes());
  const life = cityGround ? new CityLife(crowd, {
    ground: groundAt, sense: senseAt, floor: floorAt, traffic, foot,
    land: (x, z) => cityGround.coastAt(x, z) > 1.5,
    paved: (x, z) => course.groundTop(x, z) > cityGround.heightAt(x, z) + 0.1,
    yours: (to, x, z, r) => drive.standing(to, x, z, r),
  }) : null;
  life?.add(course.roads);
  life?.addSquare(course.square);
  if (metro) life?.add(metro.roads, metro.hangouts);
  // (the bags and phones in their hands: the cups are the ambient life's)
  const carried = new Carried(scene, quality.crowd + 8);
  // the city's ambient life: cafés and picnics at its social pockets, cups in hand, stray cats, gulls, the desert's herds
  const ambient = new Life(scene, {
    mobile: quality.mobile, metro, life,
    city: cityGround && life ? {
      clear: (x, z) => life.clear(x, z), onRoad: (x, z, r) => !!life.net.onRoad(x, z, r),
      // (the top of what's underfoot: a park's or an island's raised lawn, not just the paving under it)
      floor: (x, z) => { const b = floorAt(x, z), g = groundAt(x, z, b + 0.5, 1.5); return g ? Math.max(g.y, b) : b; },
      coast: (x, z) => cityGround.coastAt(x, z), contains: (x, z) => cityGround.contains(x, z), sea: cityGround.info.sea,
    } : null,
    country: kuwait && country ? {
      height: (x, z) => kuwait.heightAt(x, z), onRoad: (x, z, r) => country.onRoad(x, z, r),
      land: (x, z, m) => kuwait.contains(x, z) && kuwait.coastAt(x, z) > m && !kuwait.abroadAt(x, z) && !cityGround?.contains(x, z),
    } : null,
    pens: PENS.map(([x, z]) => [x, z] as [number, number]),
  }, quality.crowd);

  const input = new Input(renderer.domElement);
  const follow = new FollowCamera(camera, settings.camera);
  follow.snapBehind(player.character.root.position, home.heading, player.params.height / 100);
  const hud = new Notices(stage), pause = new Pause();
  // the mini map, top left: the roads round you, and the way to where you're going
  const minimap = new Minimap(stage, allRoads);
  minimap.onArrive = d => hud.toast(`You've arrived: ${d.name}`);
  document.body.classList.add("has-minimap");
  // on a touch screen: the stick and the buttons
  const touch = quality.mobile ? new TouchControls(stage, input) : null;
  if (touch) input.touchFirst();
  // the soundscape: the wind, the highways, the city's hum, the souq, the sea, the camps (K, or the speaker on a phone, turns it off)
  const sound = new Soundscape({
    roads: allRoads, traffic, mobile: quality.mobile, hangouts: metro?.hangouts, floorAt,
    coastAt: (x, z) => (inCityAt(x, z) ? cityGround?.coastAt(x, z) : kuwait?.coastAt(x, z)) ?? 1e4,
    urbanAt: urbanity(cityGround ? { x0: cityGround.info.x0, z0: cityGround.info.z0, size: cityGround.size } : null, planned.plan?.towns ?? []),
  });
  // (rain, and thunder after its lightning)
  const overhead = new StaticProbe(world);
  const rain = new Rain(scene, quality.mobile ? 1600 : 5000, p => overhead.cast(p, UP, 14) !== null);
  env.onLightning = far => sound.thunder(far);
  sound.onToggle = on => hud.toast(on ? "Sound on" : "Sound off");
  // the haze, the hour and the weather as the player has them (the menu's settings), kept between visits
  const fog = new FogSetting(env), sky = new SkySetting(env);
  graphics.onChange = () => scaler.hold(graphics.place);
  if (touch) sound.button(touch.addTop("", "Sound", () => sound.toggle()));
  // the phone (D-pad up, or M): the camera sees the layer it's drawn on
  const phone = new Phone(scene, stage, quality.mobile);
  phone.renderer = renderer;
  // (the phone keeps the world's time, not the player's)
  phone.ui.hour = () => env.timeOfDay;
  phone.ui.sky = () => env.weather;
  // (the lights there will be, before any shader's made: they're in all of them)
  beamsIn(scene);
  phone.warm(scene, camera, player.character);
  player.showsPhone = (hand, s) => phone.reading(hand, s);
  camera.layers.enable(PHONE_LAYER);

  let timeScale = 1;
  let stepOnce = false;

  /** seconds left of a hit-stop (time nearly frozen as a punch lands) */
  let hitStop = 0;
  const goTo = (i: number) => {
    const s = course.spots[i];
    if (!s) return;
    drive.abandon();
    ferry?.abandon();
    player.respawn(s.at, s.heading);
    follow.snapBehind(s.at, s.heading, player.params.height / 100);
  };

  const flag = new Flag(scene, world, course.flagAt.clone(), settings.flag);
  // (and every other flag of Kuwait, waving in the same wind)
  const flags = new Flags(scene, settings.flag, quality.mobile ? { range: 140, max: 40 } : { range: 240, max: 160 });
  // (and every car the builders parked, as the traffic's own models: car parks, kerbs, carports, camps)
  const parkedCars = new ParkedCars(scene, { range: quality.lod[0], nearMax: quality.mobile ? 4 : 12 });
  // (fewer cars out and detail not so far, where the game can't keep up with the screen)
  onLook(q => { if (traffic) traffic.share = mostCars ? Math.min(1, q.traffic / mostCars) : 0; parkedCars.options.range = q.lod[0]; trees.near = q.treesNear; trees.far = q.treesFar; });
  // (the towers' aviation beacons and the glow round their lit crowns, after dark)
  const skyLights = new SkyLights(scene);
  // punching: aim at the nearest person in front; at full stretch, see what the fist hit
  player.punchSettings = settings.punch;
  // (a generous reach and a wide cone: GTA-style help, so someone beside you still gets hit)
  player.aim = (from, fwd, reach) => crowd.aim(from, fwd, reach, 2.2, 1.45)?.point ?? null;
  player.onPunch = (fist, dir, impulse, elbow) => {
    const side = player.punch.name;
    const hit = crowd.strike(fist, dir, impulse, player.character.root.position, settings.fight, elbow);
    if (hit) {
      // the controller thumps with the hit: harder the more it did
      const r = { stagger: [0.35, 0.55, 110], fall: [0.7, 0.6, 220], knockout: [0.9, 0.7, 300] }[hit.outcome] as [number, number, number];
      input.rumble(...r);
      // impact: everything holds for a split second as the fist lands, and the camera jolts
      hitStop = { stagger: 0.055, fall: 0.08, knockout: 0.11 }[hit.outcome];
      follow.shake({ stagger: 0.32, fall: 0.5, knockout: 0.65 }[hit.outcome]);
      const what = { stagger: "staggered", fall: "<b>knocked down</b>", knockout: "<b>knocked out</b>" }[hit.outcome];
      player.lastStrike = `${side} → ${hit.part} · ${what} (${impulse.toFixed(0)} N·s on ${hit.who.c.mass} kg)`;
      return;
    }
    const j = dir.clone().setY(0.1).normalize().multiplyScalar(impulse);
    const prop = course.punch(fist, j);
    if (prop) input.rumble(0.25, 0.45, 80);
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
      const r = { flinch: [0.35, 0.5, 130], stagger: [0.65, 0.55, 220], fall: [0.95, 0.7, 380], knockout: [1, 0.9, 550] }[out] as [number, number, number];
      input.rumble(...r);
      follow.shake({ flinch: 0.3, stagger: 0.45, fall: 0.6, knockout: 0.75 }[out]);
      const what = { flinch: "rocked you", stagger: "staggered you", fall: "<b>knocked you down</b>", knockout: "<b>knocked you out</b>" }[out];
      player.lastStrike = `${who.punch?.name ?? "A punch"} to your ${z.part} ${what} (${impulse.toFixed(0)} N·s from ${who.c.mass} kg)`;
      return true;
    },
  };

  // a controller coming or going
  input.onPad = (name, on, using) => {
    hud.toast(!on ? `${name} disconnected` : input.known ? `${name} connected` : `${name}: this browser doesn't know its buttons. Try Chrome, Edge or Safari`, on && !input.known ? 7 : undefined);
    // (its batteries gone at the wheel: the game waits)
    if (using && !pause.paused && !(mapScreen?.open || hover?.active || phone.out || acts.photoOn)) pause.setPaused(true);
  };
  for (const p of navigator.getGamepads?.() ?? []) if (p?.connected) hud.toast(`${padName(p.id)} found: press any button`);
  let lastLanding = player.lastLanding;

  // the map screen (Tab, or View): teleport to a place, or anywhere on land
  const mapScreen = kuwait ? new MapScreen(stage, kuwait, (x, z, name) => {
    if (phone.out || phone.shown) phone.drop();
    drive.abandon();
    ferry?.abandon();
    // Kuwait City's mark: into the city's own area (Safat Square)
    if (name === "Kuwait City" && course.spots.length) { goTo(0); return; }
    const at = new THREE.Vector3(x, floorAt(x, z) + 0.02, z);
    const heading = player.move.heading;
    player.respawn(at, heading);
    follow.snapBehind(at, heading, player.params.height / 100);
  }, cityGround) : null;
  // hover mode (O, or Y on the map screen): a free camera over the map, the character waiting
  const hover = kuwait ? new HoverCam(kuwait) : null;
  // the map's places floating over it while you fly (L hides them): Kuwait City biggest, the towns and islands under it
  const flyLabels = kuwait ? new FlyLabels(stage, kuwait.info.places.map(p => ({ en: p.name, ar: "", x: p.x, z: p.z, tier: p.name === "Kuwait City" ? 1 : /ridge/i.test(p.name) ? 4 : 2, kind: "place", pop: 0 })),
    (x, z) => Math.max(kuwait.info.sea, kuwait.heightAt(x, z)), { mobile: quality.mobile }) : null;
  // driving: vehicles parked about the map to get into (E, or Y), or brought alongside (B, or RS held)
  // the traffic close by as the cars you drive are (see-through glass, someone at the wheel), and taking one from its driver
  const cabs = traffic ? new TrafficCabs({ scene, traffic, assets, crowd, phone: quality.mobile, winter: () => isCool(env.weather) }) : null;
  // the roads as they're drawn (a few centimetres over the ground), for the cars' wheels to stand on
  const skin = new RoadSkin(world, sceneStreets(scene)), wheelProbe = new StaticProbe(world);
  const standAt = (x: number, z: number, y: number): number | null => {
    if (!skin.known(x, z)) return null;
    const g = wheelProbe.groundY(x, y + 0.8, z, 3) ?? floorAt(x, z), t = skin.top(x, z, y + 0.6);
    return t && t.y > g - 0.4 ? Math.max(t.y, g) : g;
  };
  /** what's under a wheel: a road, the city's paving or its bare lots, and out in the country firm desert, gravel, or sand (the beaches, soft patches) */
  const underWheel = (x: number, y: number, z: number): Ground => {
    const t = skin.top(x, z, y + 0.25);
    if (t && t.y > y - 0.25) return t.ground;
    if (inCityAt(x, z)) return cityGround && course.groundTop(x, z) > cityGround.heightAt(x, z) + 0.05 ? "paving" : (cityGround?.coastAt(x, z) ?? 1e3) < 25 ? "sand" : "dirt";
    if ((kuwait?.coastAt(x, z) ?? 1e3) < 60) return "sand";
    const n = fbm(x / 90 + 5.3, z / 90 + 2.9);
    return n > 0.44 ? "sand" : n < 0.33 ? "gravel" : "dirt";
  };
  const carScreen = new CarScreen(stage, undefined, { say: t => hud.toast(t), free: () => { if (document.pointerLockElement) document.exitPointerLock(); } });
  const drive = new Drive({
    seatView: { get: () => options.get("gameplay.driveView") === "seat", set: on => options.set("gameplay.driveView", on ? "seat" : "behind") },
    scene, world, stage, camera, input, player, follow, toast: t => hud.toast(t), traffic, crowd, jack: cabs, dial: new Speedometer(stage),
    spots: course.spots, camps: SITES.filter(s => s.name.startsWith("camp ")),
    roads: [...course.roads, ...(metro?.roads ?? []), ...(country?.roads ?? [])],
    floorAt, cityAt: (x, z) => !!cityGround?.contains(x, z), night: () => env.night,
    seaAt: (x, z) => (inCityAt(x, z) ? cityGround?.info.sea : kuwait?.info.sea) ?? -Infinity,
    ground: underWheel, standAt, mobile: quality.mobile, weather: () => airNow(env), tyres: (dt, h, wet) => sound.tyres(dt, h, wet),
    horn: (on, x, z, pitch, dt) => sound.horn(on, x, z, pitch, dt), tick: tock => sound.tick(tock), heard: (dt, c) => sound.car(dt, c),
  });
  // (a model that's left play keeps its shapes while any of these has a car of it about)
  carPool?.users.push(...(traffic ? [traffic] : []), parkedCars, drive);
  // (parked where the builders put them, on their own floors; on a road, up on its surface)
  const onRoad = (x: number, z: number, y: number): number | null => {
    if (!skin.known(x, z)) return null;
    const t = skin.top(x, z, y + 0.3);
    return t && t.y > y - 0.1 ? t.y : y;
  };
  parkedCars.standOn = () => onRoad;
  /** the drawn roads round the player, the cars moving, and the wrecks near */
  const cars: { x: number; z: number }[] = [], _w = new THREE.Vector3(), _t = new THREE.Quaternion();
  const roundCars = () => {
    cars.length = 0;
    cars.push(player.character.root.position);
    for (const c of drive.debug) if (c.live) cars.push(c);
    for (const c of traffic?.crashedNear ?? []) { c.read(_w, _t); cars.push({ x: _w.x, z: _w.z }); }
    skin.update(cars, quality.mobile ? 1 : 2);
  };
  // crashes: their thump and crunch, and a horn after (a hard knock to your own car shakes the view too: Drive)
  player.onStep = (x, z, loud) => { const g = underWheel(x, player.character.root.position.y, z); sound.step(x, z, g !== "tarmac" && g !== "paving", loud); };
  drive.onImpact = (dv, at) => { sound.play("impact", at.x, at.z, dv); crowd.crash(at.x, at.z, dv); };
  if (traffic) {
    traffic.onCrash = e => { sound.play("impact", e.x, e.z, e.knock); crowd.crash(e.x, e.z, e.knock); };
    traffic.onHorn = (x, z, secs) => sound.play("horn", x, z, 1, secs);
    // one that couldn't stop for you on foot: down you go
    traffic.onStruck = (vx, vz) => {
      if (drive.driving || drive.boarding || ferry?.riding || player.active) return;
      const v = Math.hypot(vx, vz);
      player.runDown(vx, vz);
      sound.play("impact", player.character.root.position.x, player.character.root.position.z, Math.min(3, v * 0.3));
      input.rumble(1, 0.8, 380);
      follow.shake(Math.min(0.75, 0.3 + v * 0.05));
    };
    // your own horn and flashed headlamps: a driver dawdling ahead gets going, or moves over
    drive.onHorn = (x, z, yaw, y) => traffic.heardHorn(x, z, yaw, y);
    drive.onFlash = (x, z, yaw, y) => traffic.sawFlash(x, z, yaw, y);
  }
  // the Failaka ferry: a boat waiting at each end, boarded at the pier's end (E, or Y)
  const ferry = metro?.ferryPier && failaka?.pier ? new Ferry({
    scene, world, stage, input, player, follow, toast: t => hud.toast(t),
    seaAt: (x, z) => (inCityAt(x, z) ? cityGround?.info.sea : kuwait?.info.sea) ?? 0,
  }, [metro.ferryPier, failaka.pier]) : null;
  setArea(home.at.x, home.at.z);
  const toggleHover = () => {
    if (!hover) return;
    if (hover.active) { hover.stop(); hud.toast("Back on the ground"); return; }
    if (mapScreen?.open) mapScreen.toggle();
    if (phone.out || phone.shown) phone.drop();
    hover.start(camera);
    hud.toast(input.lastDevice === "controller"
      ? `Flying: left stick fly · right stick look · ${handWord("RT")} up · ${handWord("LT")} down · ${handWord("A")} land here · ${handWord("B")} back`
      : input.lastDevice === "touch" ? "Flying: the stick to fly · drag to look · Land to set down here"
      : "Flying: WASD fly · Space up · C down · Shift faster · Enter land here · O back");
  };
  if (mapScreen) mapScreen.onHover = toggleHover;
  if (mapScreen) mapScreen.onDestination = d => { minimap.setDestination(d); if (d) hud.toast(`Destination: ${d.name}`); };
  if (mapScreen) mapScreen.wayTo = () => minimap.wayFrom(mapScreen.you.x, mapScreen.you.z);
  // the player's settings, and the developers' tools with ?dev=1 (nothing of theirs is fetched without)
  const own = createSettings({ renderer, env, sky, input, notices: hud, touch, camera: settings.camera, drive, sound, flyLabels, quality, engine: graphics, distance: false });
  const dev = devMode() ? (await import("./playground/dev/small")).mountSmallDev({
    app, stage, scene, assets, input, player, env, sky, fog, sound, settings, pause, notices: hud, touch, spots: course.spots, goTo, world, crowd, camera, canvas: renderer.domElement,
    step: () => { stepOnce = true; }, timeScale: v => { timeScale = v; }, gravity: () => world.setGravity(settings.gravity),
  }) : null;
  // the viewpoints, photo mode, and the menu that holds them
  // the driving camera's lens: depth of field, movement, the heat over the road (and photo mode's blur)
  const lens = new DriveLens(pipeline, options, quality.mobile);
  onLook(q => { lens.level = q.lens; });
  const acts = createActivities({
    scene, stage, camera, renderer, env, input, toast: t => hud.toast(t), pause, drive, player, follow, floorAt, terrainAt, leave: () => ferry?.abandon(),
    dry: (x, z) => (cityGround?.contains(x, z) ? cityGround.coastAt(x, z) > 2 : !!kuwait && kuwait.coastAt(x, z) > 2 && !kuwait.abroadAt(x, z)),
    sites: course.sites, settings: own.menu,
    marks: { spots: course.spots.map(s => ({ name: s.name, x: s.at.x, y: s.at.y, z: s.at.z, heading: s.heading })), places: kuwait?.info.places ?? [] },
    map: mapScreen && { open: () => mapScreen.toggle(), fly: () => toggleHover(), you: () => mapScreen.you, going: () => { const d = minimap.destination, at = mapScreen.you; return d && { name: d.name, far: Math.hypot(d.x - at.x, d.z - at.z) }; }, clear: () => minimap.setDestination(null) },
    busy: () => !!mapScreen?.open || !!hover?.active || phone.out || phone.shown,
  });
  own.menu.onControls(() => acts.menu.go("controls"));
  // for automated playtests (the browser's console)
  if (import.meta.env.DEV || dev) Object.assign(window, { playground: {
    env, fog, metro, traffic, signalLamps, phone, input, player, world, course, crowd, life, follow, tools: dev?.tools ?? pause, goTo, settings, camera, flag, flags, START, bodyZone, slowMo: (v: number) => { timeScale = v; },
    kuwait, cityGround, country, terrainAt, mapScreen, hover, trees, props, skyLights, lamps, parkedCars, drive, skin, standAt, underWheel, cabs, sound, ferry, failaka, floods, allRoads, minimap, acts, ambient,
    ...(dev ? { balls: dev.balls, throwBall: dev.throwBall } : {}),
  } });

  /** where you last stood, to put you back if you fall out of the world (anything this far down is) */
  const WORLD_FLOOR = Math.min(kuwait?.info.sea ?? 0, cityGround?.info.sea ?? 0) - 80;
  const safe = { at: home.at.clone(), heading: home.heading };
  // (its heights aren't life's: no way down from space here, the Earth just fades)
  void new Arrival(opening, sight, stage, true).begin();

  const viewFrustum = new THREE.Frustum(), viewMatrix = new THREE.Matrix4();
  let peopleInView = 0;
  const timer = new THREE.Timer();
  let acc = 0;
  let frames = 0, fpsTime = 0, fps = 60, physicsMs = 0;
  renderer.setAnimationLoop(t => {
    if (!scaler.begin(t)) return;
    timer.update(t);
    // (the first frame's own time may lie a little before the timer was made)
    const real = Math.max(0, timer.getDelta());
    const raw = Math.min(snapStep(real, scaler.target), 0.1);
    input.poll();
    holdPad(input.padId);
    acts.early(raw);
    // a button that closes a menu (A picks a place on the map or lands from hover mode, B backs out
    // of them or the phone) isn't also the game's this frame: no jump, no stumble on the way out
    const menuWas = !!mapScreen?.open || !!hover?.active || phone.out;
    // the map screen: open and close it; while it's open the game waits and the controls are the map's
    if (hover && !phone.out && !acts.menu.open && (input.tapped("KeyO") || (mapScreen?.open && input.padTapped("Y")) || (hover.active && (input.tapped("Escape") || input.padTapped("B"))))) toggleHover();
    if (hover?.active && flyLabels && (input.tapped("KeyL") || input.padTapped("X"))) { options.set("gameplay.placeNames", !flyLabels.enabled); hud.toast(flyLabels.enabled ? "Place names on" : "Place names off"); }
    if (hover?.active && (input.tapped("Enter") || input.tapped("NumpadEnter") || input.padTapped("A"))) {
      const at = hover.landing();
      // (onto whatever is under the camera: a roof, not the inside of the building below it)
      if (at) at.y = (groundAt(at.x, at.z, Math.max(hover.pos.y, at.y + 1), 4000)?.y ?? at.y - 0.02) + 0.02;
      if (at) { drive.abandon(); ferry?.abandon(); player.respawn(at, hover.yaw); follow.snapBehind(at, hover.yaw, player.params.height / 100); hover.stop(); hud.toast("Landed"); }
      else hud.toast("You can't land there (sea, or over the border)");
    }
    if (mapScreen) {
      const pp = player.character.root.position;
      // (in the city, you're at its mark on the country map)
      const kc = undefined as { x: number; z: number } | undefined;
      mapScreen.you = { x: kc?.x ?? pp.x, z: kc?.z ?? pp.z, heading: player.move.heading };
    }
    // (not with the phone out: the two would share the same keys)
    if (mapScreen && !hover?.active && !acts.menu.open && (mapScreen.open || (!phone.out && !acts.photoOn)) && (input.tapped("Tab") || input.padTapped("View"))) mapScreen.toggle();
    if (mapScreen?.open) mapScreen.control(input);
    const paused = pause.paused || !!mapScreen?.open;

    // the phone: out with D-pad up (or M), when you're on your feet; while it's out the controls are its
    if (!phone.out && !paused && !hover?.active && !drive.driving && !player.active && player.gettingUp <= 0 && (input.tapped("KeyM") || input.padTapped("Up"))) phone.takeOut();
    else if (phone.out && input.tapped("KeyM")) phone.putAway();
    // knocked over with it out: it goes away
    // knocked over with it out: it's dropped (it doesn't go back in the pocket mid-fall)
    if (player.active && (phone.out || phone.shown)) phone.drop();
    // with it out you can still walk (only walk), the phone in your hand
    input.phoneMode = phone.out;
    stage.classList.toggle("phone-up", phone.shown);
    if (!mapScreen?.open) phone.control(input, raw);
    const hovering = !!hover?.active;
    const game = input.gameplay && !phone.out && !mapScreen?.open && !hovering && !menuWas && !acts.photoOn;
    const pad = (b: Parameters<typeof input.padTapped>[0]) => game && input.padTapped(b);
    // the tool keys (and their controller buttons): the game's, not the map's or hover mode's
    const world3d = !mapScreen?.open && !hovering && !phone.out && !acts.photoOn;
    // getting in and out of vehicles (and bringing one)
    const riding = !!ferry?.riding;
    drive.update(raw, game && !paused && !riding, phone.out || phone.shown);
    ferry?.update(raw * (paused ? 0 : timeScale), game && !paused && !drive.driving, drive.prompting || drive.driving || phone.out || phone.shown);
    if (world3d && (input.tapped("KeyP") || (game && input.tapped("Escape")) || pad("Menu"))) pause.setPaused(!pause.paused);
    if (pad("Down") && !paused && !drive.driving && !drive.boarding) follow.zoomNext();
    if (pad("RS") && !drive.driving) follow.snapBehind(player.character.root.position, player.character.root.rotation.y, player.params.height / 100);

    // the controls, turned into a direction relative to the camera
    const ctl = input.read(raw);
    if (mapScreen?.open) withheld(ctl);
    dev?.keys({ world: world3d, pad, paused, driving: drive.driving, riding, prompting: drive.prompting || !!ferry?.prompting, running: ctl.sprint });
    if (acts.photoOn) {
      acts.photo.update(raw, ctl);
      if (!drive.driving) player.control({ x: 0, z: 0, mode: "walk", jump: false, aim: false, aimYaw: player.move.heading });
    } else if (hovering) {
      hover!.update(raw, ctl, input);
      player.control({ x: 0, z: 0, mode: "walk", jump: false, aim: false, aimYaw: player.move.heading });
    } else if (!drive.steer(ctl, paused || !game)) {
      if (phone.out) follow.trail(raw, player.move.heading, !!(ctl.moveX || ctl.moveY)); else follow.turn(ctl.lookX, ctl.lookY);
      follow.zoomBy(ctl.zoom);
      follow.aim = ctl.aim;
      const { fx, fz, rx, rz } = follow.basis();
      player.control({
        x: fx * ctl.moveY + rx * ctl.moveX,
        z: fz * ctl.moveY + rz * ctl.moveX,
        mode: ctl.dash ? "dash" : ctl.sprint ? "sprint" : "walk",
        jump: ctl.jump && !paused && !menuWas,
        // aiming: face the way the camera looks, and strafe
        aim: ctl.aim > 0.3,
        aimYaw: Math.atan2(fx, fz),
      });
      // the camera's tilt as an aim up or down (its resting tilt counts as level)
      player.aimPitch = -(Math.max(follow.pitch, follow.eyes ? -1.05 : -0.55) - 0.22);
      if (ctl.punch && !paused) player.attack();
      if (ctl.crouch && !paused) player.toggleCrouch();
    }
    // running into people knocks them about
    if (!player.active && !paused && !drive.driving) {
      const bw = crowd.barge(player.character.root.position, new THREE.Vector3(player.move.vx, 0, player.move.vz), player.character.mass, player.body.size.radius);
      if (bw) player.lastStrike = `Barged into someone (${bw.c.mass} kg)`;
    }
    own.frame({ real, paused, driving: drive.driving, quiet: !world3d, fps });
    {
      // the mini map: where you (or the car you're in) are, turned the way the camera looks
      const pp = player.character.root.position, car = drive.driving ? drive.debug.find(c => c.driven) : undefined;
      camera.getWorldDirection(_mmDir);
      const sp = drive.driving ? Math.abs(drive.status?.speed ?? 0) : Math.hypot(player.move.vx, player.move.vz);
      if (mapScreen && minimap.destination === null && mapScreen.dest) mapScreen.dest = null;
      // (on a phone, the steering wheel has the corner while driving: the map sits above it)
      minimap.el.classList.toggle("above-wheel", drive.driving);
      minimap.update(real, car?.x ?? pp.x, car?.z ?? pp.z, Math.atan2(_mmDir.x, _mmDir.z), sp, world3d && options.get("gameplay.miniMap"));
      breeze(performance.now() / 1000);
    }
    runCarScreen(carScreen, drive, camera, input, !paused && !phone.out && !hover?.active && !acts.photoOn, !!touch);
    touch?.update({ driving: drive.driving, prompting: drive.prompting || !!ferry?.prompting, phone: phone.out, map: !!mapScreen?.open, hover: !!hover?.active, paused: pause.paused, photo: acts.photoOn });
    if (!mapScreen?.open) scaler.update(real);
    // landing hard thumps the controller
    if (player.lastLanding !== lastLanding) {
      lastLanding = player.lastLanding;
      if (lastLanding > 3) input.rumble(Math.min(1, (lastLanding - 3) / 8), Math.min(1, lastLanding / 12), 120 + lastLanding * 25);
    }
    crowd.avoid.copy(player.character.root.position);

    // fixed physics steps for the time that passed (scaled for slow motion)
    // a hit-stop slows everything to a crawl for a moment
    const stop = hitStop > 0 ? 0.08 : 1;
    hitStop = Math.max(0, hitStop - raw);
    const dt = paused ? (stepOnce ? STEP : 0) : raw * timeScale * stop;
    let steps = 0;
    if (paused) steps = stepOnce ? 1 : 0;
    else { acc += dt; steps = Math.min(maxSteps(scaler.period), Math.floor(acc / STEP)); acc -= steps * STEP; if (acc > STEP) acc = STEP; }
    stepOnce = false;
    const animDt = paused ? steps * STEP : dt;
    const flying = dev?.balls.flying() ?? NOTHING;
    player.threats = flying;
    crowd.threats = flying;
    crowd.gravity = settings.gravity;
    crowd.update(animDt, camera);
    const t0 = performance.now();
    crowd.syncBodies(steps * STEP);
    for (let i = 0; i < steps; i++) {
      if (!drive.driving && !ferry?.riding) player.fixedStep(STEP);
      drive.fixedStep(STEP);
      world.step(STEP);
      crowd.physicsStep(STEP);
      dev?.physicsStep(STEP);
    }
    physicsMs += (performance.now() - t0 - physicsMs) * 0.1;
    course.update(player.character.root.position);
    flag.gravity = settings.gravity;
    flag.update(animDt);

    // draw, smoothed between the last two physics steps
    const alpha = paused ? 1 : acc / STEP;
    // (on the ferry, the boat poses the player)
    ferry?.pose(animDt);
    player.phoneOut = phone.out || phone.shown;
    if (!drive.driving && !ferry?.riding) player.frame(animDt, alpha, groundAt);
    drive.frame(animDt, alpha);
    roundCars();
    crowd.draw(alpha);
    dev?.draw(animDt, alpha);
    const p = player.character.root.position;
    // off the world (through a gap, over the map's edge): back to where you last stood
    if (drive.driving || ferry?.riding) { /* (the vehicle, or the ferry, keeps itself on the map) */ }
    else if (!player.active && player.body.ground === "ground" && p.y > WORLD_FLOOR + 20) { safe.at.copy(p); safe.heading = player.move.heading; }
    else if (p.y < WORLD_FLOOR || !Number.isFinite(p.y)) {
      player.respawn(safe.at, safe.heading);
      follow.snapBehind(safe.at, safe.heading, player.params.height / 100);
      hud.toast("Back on solid ground");
    }
    phone.pose(player.character, animDt);
    follow.focus = phone.shot();
    follow.down = player.action === "physical" || player.action === "getup" ? 1 : 0;
    if (!drive.view(raw)) follow.update(raw, p, player.params.height / 100, course.solids, floorAt);
    if (hover?.active) hover.apply(camera);
    if (flyLabels && kuwait) flyLabels.update(camera, raw, !!hover?.active && !mapScreen?.open && !acts.photoOn, Math.max(kuwait.info.sea, kuwait.heightAt(camera.position.x, camera.position.z)));
    acts.photo.apply(camera);
    // High over the map the near edge of the view moves out with the height (the roads lie 2 cm
    // over the ground: from up there the two flicker through each other otherwise), and the haze
    // moves back a little (it thins with height too: fog3d.ts).
    const alt = hover?.active ? Math.max(0, camera.position.y - floorAt(camera.position.x, camera.position.z)) : 0;
    const near = THREE.MathUtils.clamp(alt * 0.02, nearBase, 10);
    if (Math.abs(camera.near - near) > 0.05 * near) { camera.near = near; camera.updateProjectionMatrix(); }
    const reach = (fogBase.far + alt * 2) * 1.6;
    phone.see(camera, player.character.root.visible);
    // the hour moves on: the sun, the sky, the haze and the lights with it (its shadows stay round the player)
    env.update(paused ? 0 : raw * timeScale, p, reach, camera.far * 0.97);
    env.gentle = options.get("access.gentleFlash");
    rain.under(real, camera.position, drive.inCabin, false);
    rain.update(paused ? 0 : raw * timeScale, env.now.rain, env.now.windX, env.now.windZ, camera.fov, pipeline.renderHeight);
    lamps.update(p, env.night, camera, pipeline.renderHeight, renderer);
    sound.driving += ((drive.driving && !hover?.active ? 1 : 0) - sound.driving) * Math.min(1, real * 4);
    sound.update(real, camera, env, paused);
    floods?.update(p, env.night, camera, pipeline.renderHeight);
    // (the roads as busy as the hour: rush hours, the midday lull, the late-night strips)
    if (traffic) traffic.hour = env.timeOfDay;
    // (its drivers told who's crossing)
    if (traffic) life?.warn(traffic.obstacles);
    if (traffic) traffic.allRound = phone.ui.camera.active;
    if (traffic) traffic.afoot = !ferry?.riding && !hover?.active;
    traffic?.update(animDt, p, camera);
    carPool?.update(animDt, p.x, p.z);
    cabs?.update(animDt, camera);
    signalLamps?.update();
    // (a winter's day: no midday lull in the heat)
    if (life) { life.heat = isCool(env.weather) ? 0 : 1; life.rain = env.now.rain; life.dust = env.now.dust; }
    if (inCity) life?.update(animDt, p, camera, env.timeOfDay); else life?.sleep();
    ambient.update(animDt, camera, p, env.timeOfDay, life?.heat ?? 1, crowd.people, !!inCity);
    carried.update(crowd.people);
    setArea(hover?.active ? camera.position.x : p.x, hover?.active ? camera.position.z : p.z);
    dev?.frame({ dt: animDt, real, fps, physicsMs, paused, driving: drive.driving, device: ctl.device, people: crowd.people.length, capsules: crowd.capsules, bodies: [player.rag, ...crowd.bodies], drawn: { people: peopleInView, ground: area()?.stats } });
    // (the phone's camera sees its own way: everyone is there for its picture, whoever the game's
    // camera had in view last frame)
    if (phone.ui.camera.active) for (const w of crowd.people) w.c.cullTo(null);
    phone.drawScreen(renderer, scene);
    kuwait?.update(timer.getElapsed(), camera);
    cityGround?.update(timer.getElapsed(), camera);
    // only what the camera sees is drawn: the ground's chunks (above) and the people in view
    camera.updateMatrixWorld();
    viewFrustum.setFromProjectionMatrix(viewMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let inView = 0;
    for (const w of crowd.people) if (w.c.cullTo(viewFrustum)) inView++;
    peopleInView = inView;
    metro?.update(camera.position);
    outskirts?.update(camera.position);
    failaka?.update(camera.position);
    country?.update(camera.position);
    trees.update(camera);
    props.update(camera);
    flags.update(camera, animDt);
    parkedCars.update(camera);
    skyLights.update(camera, pipeline.renderHeight);
    // (under the map there's nothing to see: the game isn't drawn)
    if (!mapScreen?.open) {
      env.render(real);
      lens.update({ dt: raw, camera, drive, traffic, heat: ENV.heat.value, night: ENV.night.value, photo: acts.photoOn ? acts.photo.blur : null, away: !!hover?.active });
      pipeline.render(scene, camera);
    }
    acts.photo.afterRender();
    input.endFrame();

    frames++;
    // (the real time between frames: the capped one never showed less than 10 a second)
    fpsTime += real;
    if (fpsTime >= 0.5) { fps = frames / fpsTime; frames = 0; fpsTime = 0; if (touch) { touch.hz = scaler.target; touch.fps = fps; } }
    scaler.end();
  });
}

start().catch(err => {
  console.error(err);
  opening.trouble(`Couldn't start: ${(err as Error).message}`);
});
