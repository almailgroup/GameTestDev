import { startOnline } from "../../playground/online";
import { startPlaying } from "../../playground/online/playing";
import { Battery, EVERY, FIRST_EVERY, launchEntries, LaunchPanel, newSeed } from "./military/launchPanel";
import { aimGrid, CELL, Desert, mayAim } from "./military/desert";
import { RocketCams } from "./military/RocketCams";
import { Together } from "./together";
import { SharedCraft } from "./shared";
import { SharedLife } from "./sharedLife";
import type { CarSpot } from "../env/carSpots";
import { Himars, HOW_MANY, type HimarsWorld } from "./military/Himars";
import { RadarWarning } from "./military/RadarWarning";
import { Retaliation } from "./military/Retaliation";
import { NEAR, STANDS } from "./military/rocket";
/**
 * Real-size Kuwait, as a game (what the game opens; `?fixture=1` for the made-up tiles, `?world=small` for the older quarter-size map): the streamed world
 * (RealWorld) with the sky, the player, the vehicles (B brings one), the camera, the
 * phone, the soundscape, the mini map and hover mode (O); the city's life (life/RealLife.ts); the
 * landmarks and sites at their real places (sites.ts, RealSites.ts), the map screen (Tab) with its
 * places to go, the viewpoints and the settings (the menu, P) and the Failaka ferry.
 *
 * In development, `playground.real.goTo(lat, lon)` (or `goToXZ(x, z)`) takes you anywhere: the world
 * streams in round there, and you're put down once the ground's in.
 */
import { lastStart, type Spared } from "../../engine/core/lastStart";
import { fitSight, SIGHT } from "../../engine/core/sight";
import * as THREE from "three";
import { Airfield } from "./airfield/Airfield";
import { Planes } from "./airfield/Planes";
import { FIELD_BOX } from "./airfield/near";
import { mainViewSize } from "../../engine/core/pipeline";
import { detailAt, type Detail } from "./far/detail";
import { FarGround } from "./far/FarGround";
import { FarTowns } from "./far/FarTowns";
import { Fly } from "../../playground/fly/Fly";
import { Boats } from "../../playground/sea/Boats";
import { BERTHS } from "./sea/moorings";
import { repaintBoard } from "./blocks/textures";
import { loadMosques, type Mosques } from "./mosques";
import { SeasonStreets } from "./season/SeasonStreets";
import { seasonOf, setSeason } from "../life/season";
import { Iftar } from "../../game/season/Iftar";
import { Gergean } from "../../game/season/Gergean";
import { PrayerCars } from "./life/prayerCars";
import { savedDay, Today } from "../../game/season/today";
import { airside } from "./airfield/airside";
import { fieldRects, trimFieldOverview, trimFieldRoads } from "./airfield/near";
import { Base } from "./military/base/Base";
import { basePaved, baseRects } from "./military/base/ground";
import { FIELD } from "./military/base/field";
import { Soldiers } from "./military/base/Soldiers";
import { PatriotDrill, type DrillWorld } from "./military/PatriotDrill";
import type { Flying } from "./military/drill";
import { RangeGround } from "./military/RangeGround";
import { Firing } from "./military/Firing";

import { AirForce } from "./military/AirForce";
import { baseOverview, listBase, withBaseRoad } from "./military/base/road";
import { loadCharacters } from "../../engine/character/assets";
import { Character } from "../../engine/character/Character";
import { residentsAt, themselves } from "./residents";
import { peopleAt } from "./streetPeople";
import type { GroundProbe } from "../../engine/animation/FootIK";
import type { BodyParams } from "../../engine/character/params";
import { playerBody, playerStyle, playerWears, PLAYER_SEED } from "../../engine/character/people/player";
import { EyeCam, sidestep } from "../../engine/core/EyeCam";
import { staticSense } from "../../engine/player/senseStatic";
import { personaOf } from "../../engine/character/persona";
import { FollowCamera } from "../../engine/core/FollowCamera";
import { Input, padName } from "../../engine/core/Input";
import { LAYER_FURNITURE, LAYER_GLASS, PhysicsWorld } from "../../engine/physics/PhysicsWorld";
import { Phone, PHONE_LAYER } from "../../engine/phone/Phone";
import type { RayProbe } from "../../engine/player/Mantle";
import { Player } from "../../engine/player/Player";
import { devMode, devOption } from "../../engine/core/dev";
import type { Quality } from "../../engine/core/device";
import { choiceOf, options, type View } from "../../engine/core/options";
import type { FirstSight } from "../../engine/core/firstSight";
import type { Governor, GraphicsSetting } from "../../engine/core/graphics";
import { maxSteps, snapStep } from "../../engine/core/pacing";
import type { FramePipeline } from "../../engine/core/pipeline";
import { Soundscape } from "../../engine/audio/Soundscape";
import { load } from "../../playground/settings";
import { AreaLabel } from "../../playground/ui/AreaLabel";
import { Minimap } from "../../playground/ui/Minimap";
import { breeze } from "../env/breeze";
import { CarScreen } from "../../playground/ui/CarScreen";
import { handIcon, handWord, holdPad } from "../../playground/ui/padIcons";
import { runCarScreen } from "../../playground/drive/carScreenView";
import { Notices } from "../../playground/ui/notices";
import { Pause } from "../../playground/ui/pause";
import { createSettings } from "../../playground/ui/settings";
import { TouchControls } from "../../playground/ui/touch";
import { FogSetting } from "../env/fogSetting";
import { SkySetting } from "../env/skySetting";
import { Drive } from "../../playground/drive/Drive";
import { DriveLens } from "../../playground/drive/driveLens";
import { Kit } from "../kit/Kit";
import { modelsLoaded } from "../traffic/modelCars";
import { carPool } from "../traffic/carPool";
import { drawCarSky } from "../traffic/carSky";
import { Traffic } from "../traffic/Traffic";
import { ParkedCars } from "../traffic/ParkedCars";
import { ParkedRigs } from "../../playground/drive/ParkedRigs";
import { carsInFull, RigRoom } from "../traffic/rigRoom";
import { TrafficCabs } from "../../playground/drive/TrafficCabs";
import { beamsIn } from "../traffic/vehicleRig";
import { SPEED_CAMERAS } from "./roadside/cameras";
import type { Country } from "../../engine/phone/apps/shared/ground";
import { drawCamerasMini, SpeedCameras } from "./roadside/speedCameras";
import { Crowd } from "../../playground/crowd/Crowd";
import { contactShade } from "../../playground/crowd/ContactShade";
import { CityLife } from "../../playground/crowd/CityLife";
import { FootMap } from "../../playground/crowd/footmap";
import { Carried } from "../../playground/crowd/Carried";
import { StaticProbe } from "../../engine/vehicle/probe";
import type { Ground } from "../../engine/vehicle/tyres";
import { RealLife } from "./life/RealLife";
import { StoodCars } from "./life/stoodCars";
import { townRoads } from "./airfield/townRoads";
import type { Road } from "../traffic/roads";
import { isCool, WEATHER, type Environment } from "../env/Environment";
import { Rain } from "../env/Rain";
import { Speedometer } from "../../playground/ui/Speedometer";
import { HoverCam } from "../kuwait/HoverCam";
import { lampMapFor, NightLights } from "../env/NightLights";
import type { KuwaitMap } from "../kuwait/KuwaitMap";
import { loadRealSource, RealWorld } from "./RealWorld";
import { RealFlora } from "./flora/RealFlora";
import { fetchSource, InlineFlora, WorkerFlora } from "./flora/builder";
import { REAL_BASE } from "./blocks";
import { TILE, toLatLon, toWorld, tileKey, tileOf } from "./geo";
import { SEA } from "./ground";
import { ringsFor, type Rings } from "./ring";
import { RealWildlife } from "./wildlife";
import { CampFires } from "./campFires";
import { allSites, approach, footCentre, footprint, footRadius, polysOverlap, resolve, sitePoint, suppression, type Site } from "./sites";
import { loadRoadsideIndex, roadsideSites } from "./roadside/data";
import { RealRoadside } from "./roadside/RealRoadside";
import { RealInteriors } from "./interiors/RealInteriors";
import { withKerb } from "./airport/kerb";
import { TaxiSigns } from "./airport/rank";
import { Offers as TerminalOffers } from "./airport/offers";
import { Terminal } from "./airport/Terminal";
import { prayerPull } from "../life/prayer";
import { People as TerminalPeople } from "./airport/People";
import { DoorPrompt } from "./interiors/prompt";
import { BodyLife } from "../../game/body/BodyLife";
import { Diwaniyas } from "../../game/diwaniya/Diwaniyas";
import { CampLife } from "../../game/camp/CampLife";
import { Fishing } from "../../game/fishing/Fishing";
import { FishStalls } from "../../game/fishing/FishStall";
import { DugIn, SandHire } from "../../game/camp/SandHire";
import { parkedPlate } from "../traffic/plates";
import { hemmed, InHand } from "../../game/body/InHand";
import { People } from "../../game/body/People";
import { Things } from "../../game/body/Things";
import { Traces } from "../../game/body/Traces";
import { Trouble } from "../../game/body/Trouble";
import { Everyday } from "../../game/body/Everyday";
import { Ledges } from "../../game/body/Ledges";
import { Pushing } from "../../game/body/Pushing";
import { Reading } from "../../game/body/Reading";
import { Rest } from "../../game/body/Rest";
import { Roadside } from "../../game/body/Roadside";
import { Gestures } from "../../game/body/Gestures";
import { join, kd, T as both } from "../../game/services/text";
import { ShoesLeft } from "./interiors/shoesLeft";
import { Visits } from "./interiors/visits";
import { allBays } from "./roadside/stations";
import { pierClear } from "./piers";
import { RealSites } from "./RealSites";
import { WorkerSites } from "./sitesBuilder";
import { onRoads } from "./siteGround";
import { RealInfra } from "./infra/RealInfra";
import { BayCars } from "./bayCars";
import { houseFronts, RoadSkin, siteFloors, tileStreets } from "./roadSkin";
import { airNow } from "../env/airNow";
import { ENV } from "../env/shared";
import { trimServiceRoads } from "./siteStreets";
import { drawSitesMini, inRegions, KIND_COLOUR, realMapScreen, type MapPlace } from "./realMap";
import { Arrival } from "../../intro/arrival";
import type { Opening } from "../../intro/opening";
import { theAccount } from "../../playground/online/shared";
import { Chat } from "../../playground/online/Chat";
import { flights, War } from "./military/War";
import { SITES } from "./military/warPlan";
import { onlyIn, WarRoom } from "./military/WarRoom";
import { withheld } from "../kuwait/mapPad";
import { areaAt, areaName, buildPlaceNames, landmarkNames, loadMapData } from "./places";
import { streetAt } from "./onStreet";
import { FlyLabels } from "../../playground/ui/FlyLabels";
import { realActivityWorld } from "./realActivities";
import { Trees } from "../env/Trees";
import { Props } from "../env/Props";
import { Flags } from "../env/Flags";
import { Jets } from "../env/Jets";
import { SkyLights } from "../env/SkyLights";
import { swellAt } from "./harbour";
import { Splashes } from "../kuwait/splash";
import { shoaled, waveAt } from "../kuwait/waves";
import { Ferry } from "../../playground/world/ferry";
import { ferryFlag, ferryName, ferryShape } from "./sea/ferryShape";
import { Fitting } from "../../playground/wardrobe/Fitting";
import { createActivities } from "../../playground/photo/activities";
import type { LiveServices } from "../../game/services/live/start";
import type { RealOverview } from "./tiles";
import type { RoadClass, RealTile } from "./types";

const STEP = 1 / 60;
const _dir = new THREE.Vector3(), _wreck = new THREE.Vector3(), _turn = new THREE.Quaternion();

export interface Shared {
  app: HTMLElement;
  stage: HTMLElement;
  status: HTMLElement;
  /** the Earth in front of it all till the game's ready */
  opening: Opening;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  env: Environment;
  quality: Quality;
  scaler: Governor;
  /** what draws the frame: the scene, and what's done to it on its way to the screen */
  pipeline: FramePipeline;
  graphics: GraphicsSetting;
  /** told how well it's drawn: at once, and whenever that changes */
  onLook: (f: (q: Quality) => void) => void;
  /** what makes shaders ready before they're needed */
  sight: FirstSight;
}

/** places to go (the panel's list, and the number keys) */
export const PLACES: { name: string; lat: number; lon: number }[] = [
  { name: "Gulf Road by the Kuwait Towers", lat: 29.3895, lon: 48.001 },
  { name: "Liberation Tower", lat: 29.3687, lon: 47.9756 },
  { name: "Souq Al-Mubarakiya", lat: 29.3736, lon: 47.9729 },
  { name: "Salmiya, Salem Al-Mubarak Street", lat: 29.3361, lon: 48.0763 },
  { name: "The Avenues", lat: 29.3036, lon: 47.9361 },
  { name: "Jahra", lat: 29.3375, lon: 47.6581 },
  { name: "Mutla Ridge", lat: 29.4196, lon: 47.6826 },
  { name: "Ahmadi", lat: 29.0769, lon: 48.0838 },
  { name: "Fahaheel", lat: 29.0825, lon: 48.1303 },
  // (over the Abdali crossing: tools/kuwait/build_basra.py)
  { name: "Safwan", lat: 30.1148, lon: 47.7165 },
  { name: "Umm Qasr", lat: 30.036, lon: 47.92 },
  { name: "Az Zubayr", lat: 30.39, lon: 47.705 },
  { name: "Basra, the Corniche", lat: 30.5135, lon: 47.848 },
  // (over the Nuwaiseeb crossing: tools/kuwait/build_khafji.py)
  { name: "Al Khafji", lat: 28.4263, lon: 48.4935 },
  { name: "Al Khafji, the Corniche", lat: 28.4286, lon: 48.5062 },
];

const KIND: Record<string, Road["kind"]> = { motorway: "highway", trunk: "highway", motorway_link: "highway", trunk_link: "highway", primary: "main", secondary: "main", primary_link: "main", secondary_link: "main" };
const WIDTH: Partial<Record<RoadClass, number>> = { motorway: 24, trunk: 20, primary: 14, secondary: 11, tertiary: 8, motorway_link: 8, trunk_link: 8 };

/** the overview's roads as the mini map's and the soundscape's */
export function overviewRoads(o: RealOverview | null): Road[] {
  return (o?.roads ?? []).filter(r => r.pts.length >= 2).map(r => ({
    pts: r.pts, width: WIDTH[r.cls] ?? 7, lanes: r.cls === "motorway" ? 3 : r.cls === "trunk" || r.cls === "primary" ? 2 : 1, oneWay: false,
    kind: KIND[r.cls] ?? "street", speed: r.cls === "motorway" ? 33 : r.cls === "trunk" ? 28 : 16, name: r.name,
  }));
}

/** the nearest road piece to (x, z) among some tiles, and the point and heading along it */
function nearestRoad(tiles: Iterable<RealTile>, x: number, z: number, within = 250): { x: number; z: number; heading: number; half: number; y: number } | null {
  let best: { x: number; z: number; heading: number; half: number; y: number; d: number } | null = null;
  for (const t of tiles) for (const r of t.roads) {
    if (r.bridge || r.tunnel || r.cls.endsWith("_link") || r.cls === "service") continue;
    for (let k = 0; k + 1 < r.pts.length; k++) {
      const [ax, az] = r.pts[k]!, [bx, bz] = r.pts[k + 1]!, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
      const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), px = ax + dx * u, pz = az + dz * u, d = Math.hypot(x - px, z - pz);
      // (the bigger roads first: Gulf Road, not the car park beside it)
      const score = d - (r.cls === "trunk" || r.cls === "motorway" || r.cls === "primary" ? 60 : 0);
      if (d < within && (!best || score < best.d)) best = { x: px, z: pz, heading: Math.atan2(dx, dz), half: r.width / 2, y: r.ys[k]! + (r.ys[k + 1]! - r.ys[k]!) * u, d: score };
    }
  }
  return best;
}

export async function startReal(s: Shared): Promise<void> {
  const { app, stage, status, opening, renderer, scene, camera, env, quality, scaler, pipeline, sight, graphics, onLook } = s;
  const [assets, world, mapData] = await Promise.all([loadCharacters(), PhysicsWorld.create(), loadMapData()]);
  // (what's in the world: all of it, but for what's switched off to compare, and what a phone that ran out of memory does without)
  const last = lastStart(), on = (what: Spared): boolean => devOption(what) !== "0" && !last.spares(what);
  last.step("characters in");
  const settings = load();
  world.setGravity(settings.gravity);
  status.textContent = "Loading Kuwait…";
  // (the date: the sun, and the prayers' times by it. And where the mosques are, for the call)
  const today = new Today(env, repaintBoard, savedDay(typeof localStorage === "undefined" ? null : localStorage));
  let mosques: Mosques | null = null;
  // (the time of year: by the calendar, or as it's set)
  setSeason(seasonOf(options.get("world.season"), new Date()), options.get("world.season") === "gergean");
  options.on("world.season", () => { setSeason(seasonOf(options.get("world.season"), new Date()), options.get("world.season") === "gergean"); });
  void loadMosques().then(m => { mosques = m; });
  // (the real tiles, or, with ?fixture=1 or before they're built, the made-up ones)
  let source = await loadRealSource(devOption("fixture") === "1").catch(e => { console.warn("real tiles", e); return null; });
  let note = "";
  if (!source) { source = (await loadRealSource(true))!; note = "The real tiles aren't built yet: this is the made-up test world"; }
  // (the player's view distance, or the device's own)
  const rings: Rings = { ...ringsFor((last.level > 1 ? "near" : choiceOf("view", options, quality.mobile)) as View) }, ringsNow = { ...rings };
  // (the buildings' gate and shop lamps too, lit at night from as far off as their tiles are drawn: they come and go with them)
  const lamps = new NightLights(scene, { range: rings.far, map: lampMapFor(quality.mobile, rings.far) });
  // the landmarks and sites, where they really are (`&sites=0`: none, to compare); the buildings that stood on their ground left out
  const sitesOn = !source.fixture && devOption("sites") !== "0";
  const sites: Site[] = sitesOn ? allSites(source.overview?.roads ?? [], source.index.borders) : [];
  // (the fuel stations and the bus station, where they're mapped: sites too, but not on a landmark's ground)
  const roadsideIndex = sitesOn ? await loadRoadsideIndex() : null;
  if (roadsideIndex) {
    const feet = sites.map(s => footprint(s, 4));
    for (const d of roadsideSites(roadsideIndex)) { const s = resolve(d), f = footprint(s); if (!feet.some(r => polysOverlap(f, r))) sites.push(s); }
  }
  // (and every street cut back to the airfield's edge)
  const fieldOn = sitesOn && devOption("airfield") !== "0";
  if (fieldOn) { const load = source.loadTile.bind(source); source.loadTile = async (i, j) => { const t = await load(i, j); return t && trimFieldRoads(t); }; trimFieldOverview(source.overview); }
  // (the air base in the desert north of the bay, and the paved way to it: military/base; `&base=0`: none, to compare)
  const baseOn = sitesOn && devOption("base") !== "0";
  if (baseOn) { const ours = listBase(source.index), load = source.loadTile.bind(source), at = (x: number, z: number) => source.grid.heightAt(x, z); source.loadTile = async (i, j) => withBaseRoad(i, j, ours.has(`${i}_${j}`) ? null : await load(i, j), at); baseOverview(source.overview); }
  // (the service roads that run on into a landmark cut back to its walls: siteStreets.ts)
  if (sites.length) { const load = source.loadTile.bind(source); source.loadTile = async (i, j) => { const t = await load(i, j); return t && trimServiceRoads(t, sites); }; }
  // the trees, shrubs and small things on every near tile, planted by a worker from the map (`&flora=0`: none, to compare)
  const flora = !source.fixture && on("flora") ? new RealFlora(scene, renderer, quality.mobile) : null;
  // (what's solid on foot, for the people: a map of everything the physics is given to stand there)
  const foot = new FootMap((x, z) => rw.floorAt(x, z)), solids = foot.tap(world);
  const rw: RealWorld = new RealWorld({
    scene, physics: solids, renderer, mobile: quality.mobile, rings: ringsNow, source, lamps, clearAt: sites.length ? (i, j) => suppression(sites, i, j, [...(fieldOn ? fieldRects(i, j) : []), ...(baseOn ? baseRects(i, j) : [])]) : undefined, pierClear: pierClear(sites),
    flora: flora ? { layer: flora, builder: typeof Worker !== "undefined" ? new WorkerFlora(REAL_BASE) : new InlineFlora(fetchSource(REAL_BASE)) } : null,
  });
  // the haze (fog3d.ts): on a clear day it hides all but a little at two and a half times the drawn
  // world's reach, which fades out over its last quarter, just inside the far tiles
  const edge = rings.far - 200, clearDay = edge * 2.5;
  // (the city whose lights glow on the night sky's haze: Greater Kuwait City, Sharq to Salmiya)
  env.city.set(3000, 0, 2500);
  env.cityReach.splice(0, 2, 7000, 20000);
  env.cityGlow = 0.5;
  camera.near = 0.08;
  camera.far = rings.far + 1500;
  camera.updateProjectionMatrix();
  const nearBase = camera.near;
  /** the view from the player's own eyes, on foot; and whether they're stepping sideways or back in it */
  const ownEyes = new EyeCam(camera), eyeAt = new THREE.Vector3();
  let stepping = true;

  /** the ground's top, or a deck's (none higher than `fromY`, asked from under a bridge) */
  const floorAt = (x: number, z: number, fromY?: number) => Math.max(rw.floorAt(x, z, fromY), SEA);
  const groundAt: GroundProbe = (x, z, fromY, down) => {
    // (in a building, or by one: its floors, its stairs, its step)
    if (byRooms(x, z, 2)) { const g = probe.groundY(x, fromY, z, down); return g === null ? null : { y: g, normal: UP }; }
    const y = rw.floorAt(x, z, fromY);
    return fromY >= y && fromY - down <= y ? { y, normal: rw.normalAt(x, z) } : null;
  };
  const UP = new THREE.Vector3(0, 1, 0);
  // (what's solid, and the ground and the decks, which are heights and not shapes: walls to climb and vault,
  // which till now it never told of, so nothing in the country could be climbed)
  const senseAt: RayProbe = staticSense((from, dir, far) => probe.cast(from, dir, far), (x, z, fromY) => rw.floorAt(x, z, fromY));

  /** stream round (x, z) until it's in (rendering as it comes, so the page shows something) */
  const streamIn = async (x: number, z: number, what: string) => {
    const t0 = performance.now();
    let done = false;
    status.textContent = `${what}…`;
    void rw.ready(x, z).then(() => { done = true; });
    while (!done) {
      rw.update({ x, z }, camera, 1 / 60, [{ x, z }]);
      await new Promise(r => requestAnimationFrame(r));
    }
    return performance.now() - t0;
  };
  /** where to stand at (x, z): beside the nearest road, facing along it */
  const placeAt = (x: number, z: number): { at: THREE.Vector3; heading: number } => {
    const r = nearestRoad(rw.nearTiles(), x, z);
    if (!r) return { at: new THREE.Vector3(x, floorAt(x, z) + 0.05, z), heading: 0 };
    // (on the road's edge, the land's side of it)
    const nx = Math.cos(r.heading), nz = -Math.sin(r.heading), off = r.half + 1.2;
    const side = rw.coastAt(r.x + nx * off, r.z + nz * off) >= rw.coastAt(r.x - nx * off, r.z - nz * off) ? 1 : -1;
    const px = r.x + nx * off * side, pz = r.z + nz * off * side;
    return { at: new THREE.Vector3(px, rw.floorAt(px, pz, r.y + 2) + 0.05, pz), heading: r.heading };
  };

  // the spawn: Gulf Road by the Kuwait Towers
  const [sx, sz] = toWorld(PLACES[0]!.lat, PLACES[0]!.lon);
  const loadMs = await streamIn(sx, sz, "Building the city round you");
  const home = placeAt(sx, sz);
  console.info(`real world: spawn ready in ${loadMs.toFixed(0)} ms`, { ...rw.stats });

  const playerSeed = PLAYER_SEED;
  const playerParams = (seed: number): BodyParams => playerBody(playerWears(), seed, !!assets.mannequin, playerStyle());
  const player = new Player(assets, world, playerParams(playerSeed), home.at, home.heading);
  // (the wardrobe in the menu: changed as it's picked)
  const fitting = new Fitting({ renderer, assets, options, phone: quality.mobile, you: () => playerParams(playerSeed), put: p => player.apply(p) });
  player.tuning = settings.move;
  player.persona = personaOf(playerSeed);
  player.sense = senseAt;
  player.feet = settings.feet;
  player.reflexes = settings.reflexes;
  player.stand.weight = 1;
  scene.add(player.character.root);
  // (the shade they keep off the ground they stand on, among everybody's: it stays on the ground when they jump)
  contactShade(scene).others.push({ get root() { return player.character.root; }, onFoot: () => !drive.driving && !drive.boarding && !player.active && !player.swimming, up: () => {
    const { x, y, z } = player.character.root.position;
    return player.body.ground === "ground" ? 0 : y - (rw.floorAt(x, z, y + 0.3));
  } });
  // the sea to swim in, with the waves it's drawn with: where the coast says it's water, or it's been dredged
  // under a pier or along a quay (not a hollow inland that's under the sea's level)
  const swellHere = (x: number, z: number) => swellAt(x, z) * shoaled(SEA - rw.heightAt(x, z));
  const seaRise = (x: number, z: number) => waveAt(x, z, rw.seaTime, swellHere(x, z));
  player.sea = { level: (x, z) => { const c = rw.coastAt(x, z); return c < 0.5 || (c < 15 && rw.heightAt(x, z) < SEA - 1) ? SEA : -Infinity; }, wave: seaRise, cast: (from, dir, far) => probe.cast(from, dir, far) };
  const splashes = new Splashes(SEA, swellHere);
  scene.add(splashes.mesh);
  player.onSplash = (x, z, k) => { splashes.splash(x, z, k, seaRise(x, z)); sound.play("splash", x, z, k); };
  player.onStroke = (x, z) => { splashes.stroke(x, z, seaRise(x, z)); sound.play("stroke", x, z); };
  // (the camera keeps over the crests, not in them)
  const viewFloor = (x: number, z: number, fromY?: number) => Math.max(rw.floorAt(x, z, fromY), SEA + 0.6 * Math.min(1, Math.max(0, -rw.coastAt(x, z) / 8)) * swellAt(x, z));
  const viewAt = new THREE.Vector3();

  // the city's life (life/RealLife.ts hands each system a tile's share as it comes near): the
  // traffic, the people and the places they gather, the parked cars, the traffic lights, the street lamps
  // (`&life=0`: none of it, to compare)
  last.step("streets in");
  const lifeOn = devOption("life") !== "0";
  const traffic = new Traffic(scene, [], { world, max: quality.traffic }), mostCars = quality.traffic;
  // (the drivers know the speed cameras, and slow down for them)
  if (quality.traffic) traffic.speedCameras = SPEED_CAMERAS;
  // (the people's: the ground and buildings, not the drawn streets' own surfaces, there only round the cars; the pavements' tops are `pavedY`'s)
  const probe = new StaticProbe(world, true);
  // the streets as they're drawn, for the cars' wheels to stand on
  const skin = new RoadSkin(world, tileStreets((i, j) => rw.streetsOf(i, j)));
  /** the strips and ramps before the houses, over them */
  const fronts = new RoadSkin(world, houseFronts((i, j) => rw.padsOf(i, j)));
  /** and the built sites' floors (a fuel station's slab), once there are sites */
  let floors: RoadSkin | null = null;
  /** the drawn ground's height at (x, z) about `y`: a street's surface, a deck, or the bare ground */
  const standAt = (x: number, z: number, y: number): number | null => {
    if (rw.groundDetail(x, z) < 2 || !skin.known(x, z) || !fronts.known(x, z)) return null;
    const g = Math.max(rw.floorAt(x, z, y + 0.6), fronts.top(x, z, y + 0.6)?.y ?? -Infinity), t = skin.top(x, z, y + 0.6);
    return t && t.y > g - 0.4 ? Math.max(t.y, g) : g;
  };
  /** or a floor the physics has over that (a fuel station's slab): not for the streets' parked cars, which would find their own boxes */
  const standOnFloor = (x: number, z: number, y: number): number | null => {
    const g = standAt(x, z, y);
    if (g === null || (floors && !floors.known(x, z))) return null;
    return Math.max(g, probe.groundY(x, y + 0.4, z, 0.8) ?? -Infinity, floors?.top(x, z, y + 0.4)?.y ?? -Infinity);
  };
  const underWheel = (x: number, y: number, z: number): Ground => {
    const t = skin.top(x, z, y + 0.25), laid = fronts.top(x, z, y + 0.25);
    if (laid && laid.y > (t?.y ?? y - 0.4)) return laid.ground;
    if (t && t.y > y - 0.25) return t.ground;
    const f = floors?.top(x, z, y + 0.25);
    return f && f.y > y - 0.25 ? f.ground : rw.groundKind(x, z);
  };
  const UPN = new THREE.Vector3(0, 1, 0);
  let realLife: RealLife | null = null;
  /** what's underfoot for the people: the physics' ground and buildings, the raised pavements over it */
  const peopleGround: GroundProbe = (x, z, fromY, down) => {
    let y = probe.groundY(x, fromY, z, down);
    // (a parked car's solid too, but nobody's to stand on its bonnet: what it stands on)
    if (y !== null && realLife) y = realLife.parking.under(x, z, y) ?? y;
    const pv = realLife?.pavedY(x, z) ?? null;
    if (pv !== null && pv <= fromY && pv >= fromY - down && (y === null || (pv > y && pv - y < 0.45))) y = pv;
    return y === null ? null : { y, normal: UPN };
  };
  const peopleSense: RayProbe = (from, dir, far) => {
    const d = probe.cast(from, dir, far);
    return d === null ? null : { point: from.clone().addScaledVector(dir, d), normal: dir.clone().negate(), distance: d };
  };
  /** and what hides somebody from you: not the shops' clear glass */
  const eyes = new StaticProbe(world, "sight");
  const peopleSight: RayProbe = (from, dir, far) => {
    const d = eyes.cast(from, dir, far);
    return d === null ? null : { point: from.clone().addScaledVector(dir, d), normal: dir.clone().negate(), distance: d };
  };
  // the buildings' insides, opened as you come up to them (interiors/; `&rooms=0`: none, to compare)
  const rooms = !source.fixture && on("rooms") ? new RealInteriors({ scene, lamps, world: rw, physics: world, mobile: quality.mobile, furnitureLayer: LAYER_FURNITURE, glassLayer: LAYER_GLASS, compile: o => renderer.compileAsync(o, camera, scene) }) : null;
  /** the airport's terminal, that you can walk through (airport/Terminal.ts; made further down, once there are planes for its boards) */
  let terminal: Terminal | null = null;
  const inRooms = (): boolean => !!rooms?.inside || !!terminal?.inside, byRooms = (x: number, z: number, r: number): boolean => !!rooms?.openNear(x, z, r) || !!terminal?.near(x, z, r);
  const crowd = new Crowd(scene, assets, world);
  // (fewer robes that move by themselves on a phone)
  if (quality.mobile) Character.robes = 2;
  /** whoever's on their way through a doorway: the shops' doors open for them, and none shuts on them; and you, down on the floor: your head and your feet, wherever your middle is */
  const byDoors: THREE.Vector3[] = [];
  const atDoors = (): THREE.Vector3[] => { byDoors.length = 0; for (const w of crowd.people) if (w.ghost && !w.away) byDoors.push(w.c.root.position); if (player.active) LIMBS.forEach((b, k) => { const q = player.character.bone(b); if (q) byDoors.push(q.getWorldPosition(_limb[k]!)); }); return byDoors; };
  const LIMBS = ["Head", "foot_l", "foot_r"] as const, _limb = LIMBS.map(() => new THREE.Vector3());
  crowd.ground = peopleGround;
  crowd.reflexes = settings.reflexes;
  // (who's about goes by the neighbourhood and the hour too, and the people with names are at their places)
  crowd.whereAt = residentsAt(peopleAt(rw, sites, () => isCool(env.weather), () => env.now.dust > 0.2), { hour: () => env.timeOfDay, out: () => crowd.people.filter(themselves).map(w => w.c.params) });
  crowd.fill(lifeOn ? quality.crowd : 0, 1);
  // (and who prays in a mosque leaves his shoes on its racks, you as well)
  const visits = rooms ? new Visits(rooms, (ax, az, bx, bz) => foot.way(ax, az, bx, bz, 0.25), () => crowd.now, () => (drive.driving ? null : player.character.root.position)) : null;
  const shoesLeft = rooms && visits ? new ShoesLeft(scene, { rooms, visits, kit: () => assets.people?.kit ?? null, compile: o => renderer.compileAsync(o, camera, scene), you: () => ({ character: player.character, free: !drive.driving && !player.swimming }) }) : null;
  const life = new CityLife(crowd, {
    ground: peopleGround, sense: peopleSense, sight: peopleSight, floor: (x, z) => rw.floorAt(x, z), traffic, foot, known: (x, z) => rw.isLoaded(x, z),
    // (in at the buildings' real doors, and about in the ones that are open)
    indoors: visits, shoes: shoesLeft?.left,
    land: (x, z) => rw.coastAt(x, z) > 1.5, shut: fieldOn ? airside : undefined, paved: (x, z) => !!realLife?.paved(x, z),
    yours: (to, x, z, r) => drive.standing(to, x, z, r),
  });
  // (the bags, cups and phones in their hands)
  const carried = new Carried(scene, quality.crowd + 8);
  realLife = new RealLife({ scene, world: rw, traffic, life, foot, lamps, solids, hour: () => env.timeOfDay, mobile: quality.mobile });
  // (what the streets have on in Ramadan; and the tables by the mosques at sunset)
  let iftar: Iftar | null = null, gergean: Gergean | null = null;
  const seasonal = new SeasonStreets({ scene, world: rw, mobile: quality.mobile, lamps, solids, trees: flora && (key => flora.planted(key)) });
  // (those who come to a prayer by car)
  const prayerCars = new PrayerCars(() => mosques, env);
  traffic.stopsBy = (x, z) => prayerCars.stops(x, z);
  realLife.parking.more = (x, z) => prayerCars.parked(x, z);
  const parked = new ParkedCars(scene, { range: quality.lod[0], nearMax: quality.mobile ? 4 : 12 });
  parked.standOn = s => (s.ground ? standAt : null);
  // (those by you in full, see-through windows and all, before you get to them)
  const parkedRigs = new ParkedRigs(scene, parked, quality.mobile), rigRoom = new RigRoom();
  // the landmarks' and sites' trees, props, flags and the towers' lights against the night sky (as the small world draws them)
  const trees = new Trees(scene, quality.treesNear, quality.treesFar);
  const props = new Props(scene, quality.mobile ? 0.55 : 1, !quality.mobile);
  const flags = new Flags(scene, settings.flag, quality.mobile ? { range: 140, max: 40 } : { range: 240, max: 160 });
  const jets = new Jets(scene);
  // (fewer cars out and detail not so far, where the game can't keep up with the screen)
  onLook(q => { traffic.share = mostCars ? Math.min(1, q.traffic / mostCars) : 0; parked.options.range = q.lod[0]; trees.near = q.treesNear; trees.far = q.treesFar; });
  const skyLights = new SkyLights(scene, { sparkle: quality.mobile ? 0.35 : 1 });
  // the road signs, the speed cameras and the flagpoles on the near tiles (`&signs=0`: none, to compare)
  last.step("insides ready");
  const roadside = !source.fixture && on("signs") ? new RealRoadside({ scene, world: rw, index: roadsideIndex, sites, physics: solids, mobile: quality.mobile }) : null;
  const realSites = new RealSites({
    scene, physics: solids, lamps, people: life as unknown as ConstructorParameters<typeof RealSites>[0]["people"],
    world: { heightAt: (x, z) => rw.heightAt(x, z), coastAt: (x, z) => rw.coastAt(x, z), groundDetail: (x, z) => rw.groundDetail(x, z), onRoad: (x, z, r) => onRoads(rw.nearRoads(), x, z, r), siteGround: (g, r) => rw.siteGround(g, r) },
    near: quality.mobile ? 650 : 900, mid: quality.mobile ? 1600 : 2400,
    builder: sites.length && typeof Worker !== "undefined" ? new WorkerSites(source.grid, source.index) : null, uploads: rw.uploads,
  }, sites);
  floors = new RoadSkin(world, siteFloors(realSites));
  // the winter camps' fires, burning (campFires.ts), and the light they and the tents' lamps give whoever's by them
  const campFires = new CampFires({ scene, lamps, sites, ground: s => realSites.baseOf(s) });
  // the outskirts' power lines, substations, oil fields, pipelines and farms (`&infra=0`: none, to compare)
  const infra = !source.fixture && on("infra")
    ? new RealInfra({ scene, physics: solids, mobile: quality.mobile, sites, world: { heightAt: (x, z) => rw.heightAt(x, z), groundDetail: (x, z) => rw.groundDetail(x, z) } })
    : null;
  // the airport's runways, taxiways and aprons, their lights and fence
  const airfield = fieldOn ? new Airfield({ scene, physics: solids, lamps, mobile: quality.mobile, heightAt: (x, z) => source.grid.heightAt(x, z) }) : null;
  // the planes there, coming and going by themselves
  // (the air base in the desert: its pavement, fences and lights; its buildings are sites)
  const airBase = baseOn ? new Base({ scene, physics: solids, lamps, mobile: quality.mobile }) : null;
  // the firing range out west (military/range.ts): old iron to fire at
  const range = baseOn ? new RangeGround({ scene, physics: solids, mobile: quality.mobile, heightAt: (x, z) => rw.heightAt(x, z) }) : null;
  const planes = airfield && on("planes") ? new Planes({ scene, physics: world, mobile: quality.mobile, compile: o => renderer.compileAsync(o, camera, scene), heightAt: (x, z) => source.grid.heightAt(x, z), hour: () => env.timeOfDay }) : null;
  // the terminals' halls, that you can walk through, one terminal's at a time (`&terminal=0`: none, to compare)
  terminal = airfield && on("terminal") ? new Terminal({ scene, physics: world, mobile: quality.mobile, lamps, planes, furniture: LAYER_FURNITURE, compile: o => renderer.compileAsync(o, camera, scene), hour: () => env.timeOfDay }) : null;
  if (terminal) terminal.move = (at, heading) => { player.respawn(new THREE.Vector3(at.x, at.y, at.z), heading); follow.snapBehind(player.character.root.position, heading, player.params.height / 100); };
  // (who's in it, once it's in: `&folk=0`, nobody)
  if (terminal) terminal.onReady = t => {
    // (its counters: paid from the phone's wallet)
    t.offers.push(new TerminalOffers(t.data!, () => { const v = services?.services; return v ? { pay: (en, ar, fils) => !v.money.pay(v.money.ref("shop"), { en, ar }, fils), have: w => v.energy.have(w), toast: m => hud.toast(m) } : null; }));
    t.dwellers.push(new TaxiSigns(scene, (x, z, r, into) => bayCars.near(x, z, r, into)));
    if (devOption("folk") !== "0") { const folk = new TerminalPeople(t, { assets, mobile: quality.mobile, perch: () => player.perch, physics: world, hour: () => env.timeOfDay, prays: () => prayerPull(env.timeOfDay).pray, sound: () => sound.room, compile: o => renderer.compileAsync(o, camera, scene) }); t.dwellers.push(folk); crowd.alsoCared.push(into => folk.kerbside(into)); }
  };
  // the catalog's vehicles at the fuel stations' pumps and bays, the bus station's, and the outskirts' farms' and lorry bays
  const bayCars = new BayCars(sites, { sites: realSites, spots: airfield ? withKerb(infra) : infra, ground: rw, solids });
  // (parked cars are solid as plain boxes: climbed, he stood on the box, in the air over the bonnet)
  player.unclimbed = (x, z, y) => (realLife ? realLife.parking.under(x, z, y) !== null : false) || bayCars.under(x, z, y) || !!iftar?.over(x, z);
  // the camels, sheep and sea birds where the real ones are
  const wildlife = new RealWildlife({ scene, sites, world: rw, mobile: quality.mobile });
  const cabs = new TrafficCabs({ scene, traffic, assets, crowd, phone: quality.mobile, winter: () => isCool(env.weather) });
  // (the vehicles' models, the catalog's: in the traffic, parked about, and by the start, each once its model's in)
  // (the streets round you filled as soon as there are cars to fill them with)
  void modelsLoaded().then(() => traffic?.refill());
  const viewFrustum = new THREE.Frustum(), viewMatrix = new THREE.Matrix4();
  /** what the life costs a frame, ms (smoothed; `max` the worst lately) */
  const lifeMs = { traffic: 0, people: 0, crowd: 0, tiles: 0, max: 0, peak: { traffic: 0, cabs: 0, people: 0, tiles: 0, parked: 0, crowd: 0 } };

  const input = new Input(renderer.domElement);
  const follow = new FollowCamera(camera, settings.camera);
  follow.snapBehind(player.character.root.position, home.heading, player.params.height / 100);
  const hud = new Notices(stage), pause = new Pause();
  const roads = overviewRoads(rw.overview);
  const minimap = new Minimap(stage, roads), areaLabel = new AreaLabel(stage);
  /** the area and the street you're in, asked a few times a second */
  let inArea: { en: string; ar: string } | null = null, onStreet: ReturnType<typeof streetAt> = null, askArea = 0, askSky = 0;
  minimap.onArrive = d => hud.toast(`You've arrived: ${d.name}`);
  // the buildings' footprints, faint, under the roads (each tile's drawn once into a picture of its own, one new tile a draw at most)
  const footprints = new Map<string, { src: Float32Array; img: HTMLCanvasElement }>();
  minimap.underlay = (g, x, z, reach) => {
    let made = false;
    const seen = new Set<string>();
    for (const { i, j, outlines } of rw.blockOutlines()) {
      if (Math.max(i * 1000 - x, 0, x - (i + 1) * 1000) > reach || Math.max(j * 1000 - z, 0, z - (j + 1) * 1000) > reach) continue;
      const key = `${i}_${j}`;
      let f = footprints.get(key);
      if (!f || f.src !== outlines) {
        if (made) continue;
        made = true;
        const img = document.createElement("canvas"), N = 512, k = N / 1000;
        img.width = img.height = N;
        const c = img.getContext("2d")!;
        c.fillStyle = "rgba(255,255,255,0.2)";
        c.beginPath();
        for (let o = 0; o < outlines.length;) {
          const n = outlines[o++]!;
          for (let q = 0; q < n; q++, o += 2) { const px = (outlines[o]! - i * 1000) * k, pz = (outlines[o + 1]! - j * 1000) * k; if (q) c.lineTo(px, pz); else c.moveTo(px, pz); }
          c.closePath();
        }
        c.fill();
        footprints.set(key, f = { src: outlines, img });
      }
      seen.add(key);
      g.drawImage(f.img, i * 1000, j * 1000, 1000, 1000);
    }
    if (footprints.size > 24) for (const k of footprints.keys()) if (!seen.has(k)) footprints.delete(k);
  };
  document.body.classList.add("has-minimap");
  const touch = quality.mobile ? new TouchControls(stage, input) : null;
  if (touch) input.touchFirst();
  const urbanAt = (x: number, z: number) => {
    const [i, j] = tileOf(x, z), n = rw.index.tiles.find(t => t[0] === i && t[1] === j)?.[3] ?? 0;
    return Math.min(1, n / 60);
  };
  const urbanCache = new Map<string, number>();
  const sound = new Soundscape({
    roads, floorAt, coastAt: (x, z) => rw.coastAt(x, z), traffic, planes, mobile: quality.mobile,
    // (made further down: asked for once it's all running)
    get jets() { return airForce; },
    // (how busy a street sounds: by who's about in it)
    bustleAt: (x, z) => { if (camps?.company) return 0; let n = 0; for (const w of crowd?.people ?? []) { const q = w.c.root.position; if ((q.x - x) ** 2 + (q.z - z) ** 2 < 60 * 60) n++; } return Math.min(1, n / 14); },
    // (at a camp it's the few by its fire that are heard, low, not a street's crowd)
    company: () => camps?.company ?? 0, flock: () => boats?.gulls?.near ?? 1e9,
    mosques: () => mosques,
    urbanAt: (x, z) => { const [i, j] = tileOf(x, z), k = tileKey(i, j); let u = urbanCache.get(k); if (u === undefined) urbanCache.set(k, u = urbanAt(x, z)); return u; },
  });
  // (rain, and thunder after its lightning)
  const rain = new Rain(scene, quality.mobile ? 1600 : 5000, p => probe.cast(p, UP, 14) !== null);
  env.onLightning = far => sound.thunder(far);
  sound.onToggle = on => hud.toast(on ? "Sound on" : "Sound off");
  // the haze, the hour and the weather as the player has them (the menu's settings), kept between visits
  const fog = new FogSetting(env), sky = new SkySetting(env);
  graphics.onChange = () => scaler.hold(graphics.place);
  if (touch) sound.button(touch.addTop("", "Sound", () => sound.toggle()));
  const phone = new Phone(scene, stage, quality.mobile);
  phone.renderer = renderer;
  phone.ui.hour = () => env.timeOfDay;
  phone.ui.sky = () => env.weather;
  // (the lights there will be, before any shader's made: they're in all of them)
  beamsIn(scene);
  phone.warm(scene, camera, player.character);
  player.showsPhone = (hand, s) => phone.reading(hand, s);
  phone.probe = (from, dir, far) => probe.cast(from, dir, far);
  camera.layers.enable(PHONE_LAYER);

  let timeScale = 1, stepOnce = false;
  /** a teleport in progress: the world streams round there until the ground's in */
  let hold: { x: number; z: number } | null = null;
  const teleport = async (x: number, z: number, name?: string, exact: { heading: number } | null = null, face: readonly [number, number] | null = null): Promise<void> => {
    hold = { x, z };
    drive.abandon();
    ferry?.abandon();
    stranded?.abandon();
    services?.abandon();
    fly?.abandon();
    fishing?.abandon();
    boats?.abandon();
    hud.toast(`Going to ${name ?? `${toLatLon(x, z).map(v => v.toFixed(4)).join(", ")}`}…`);
    const ms = await rw.ready(x, z).then(() => 0);
    void ms;
    // (a site's own spot: there, facing it; anywhere else: beside the nearest road; a moment for the site's physics to go in)
    if (exact) for (let k = 0; k < 6; k++) await new Promise(r => requestAnimationFrame(r));
    const p = exact ? { at: new THREE.Vector3(x, rw.floorAt(x, z) + 0.05, z), heading: exact.heading } : placeAt(x, z);
    // (by the road beside a site: turned to it)
    if (face) p.heading = Math.atan2(face[0] - p.at.x, face[1] - p.at.z);
    player.respawn(p.at, p.heading);
    follow.snapBehind(p.at, p.heading, player.params.height / 100);
    hold = null;
  };
  const goTo = (i: number) => { const pl = PLACES[i]; if (pl) { const [x, z] = toWorld(pl.lat, pl.lon); void teleport(x, z, pl.name); } };
  // hover mode (O): a free camera over the map; the map it flies over is the streamed world
  const mapLike = {
    info: { x0: -1e6, z0: -1e6, sea: SEA }, size: 2e6,
    heightAt: (x: number, z: number) => rw.floorAt(x, z), coastAt: (x: number, z: number) => rw.coastAt(x, z), abroadAt: (x: number, z: number) => rw.abroadAt(x, z),
  } as unknown as KuwaitMap;
  const hover = new HoverCam(mapLike);
  /** you're looking from somewhere else: hover mode, or the HIMARS' cameras */
  const away = (): boolean => hover.active || !!cams?.active;
  /** the command centre or the chat has the controls */
  const taken = (): boolean => !!room?.open || !!chat?.open;
  let cams: RocketCams | null = null;
  const toggleHover = () => {
    cams?.stop();
    if (hover.active) { hover.stop(); hud.toast("Back on the ground"); return; }
    if (fly?.aboard) { hud.toast("You're flying already"); return; }
    if (boats?.aboard) { hud.toast("Get off the boat first"); return; }
    if (phone.out || phone.shown) phone.drop();
    hover.start(camera);
    hud.toast(input.lastDevice === "controller" ? `Flying: left stick fly · right stick look · ${handWord("RT")} up · ${handWord("LT")} down · ${handWord("A")} land here · ${handWord("B")} back`
      : input.lastDevice === "touch" ? "Flying: the stick to fly · drag to look · Land to set down here"
      : "Flying: WASD fly · Space up · C down · Shift faster · Enter land here · O back");
  };
  // the place names floating over the map while you fly (L hides them): the cities, towns, suburbs, islands and landmarks
  const placeNames = mapData && !source.fixture ? buildPlaceNames(mapData.places, { abroadAt: (x, z) => rw.abroadAt(x, z) }) : [];
  // (the same map for the phone's apps, drawn their own way: engine/phone/apps/shared/ground.ts)
  if (mapData && !source.fixture) phone.ui.give("map", { ...mapData, roads: rw.overview?.roads ?? [], names: placeNames, cameras: (x, z, r) => SPEED_CAMERAS.near(x, z, r) } satisfies Country);
  const names = [...placeNames, ...landmarkNames(sites, KIND_COLOUR, placeNames)];
  const terrainAt = (x: number, z: number) => Math.max(SEA, source!.grid.heightAt(x, z));
  fitSight(scene);
  /** what can be seen from where the camera is now (with the phone's camera out: all of it, its lens looks from elsewhere) */
  const lookOut = () => {
    const c = camera.position;
    SIGHT.look(camera, rw.hiders(c.x, c.z), phone.ui.camera.active ? Infinity : c.y - terrainAt(c.x, c.z));
    realLife?.look(camera);
  };
  const flyLabels = new FlyLabels(stage, names, terrainAt, { mobile: quality.mobile });
  // (by the start, the Cybertruck and the full-size SUVs in a row, as in the small world: kept off the roads round it)
  const startRoads = [...rw.nearTiles()].flatMap(t => townRoads(t).roads);
  const carScreen = new CarScreen(stage, undefined, { say: t => hud.toast(t), free: () => { if (document.pointerLockElement) document.exitPointerLock(); } });
  const drive = new Drive({
    seatView: { get: () => options.get("gameplay.driveView") === "seat", set: on => options.set("gameplay.driveView", on ? "seat" : "behind") },
    scene, world, stage, camera, input, player, follow, toast: t => hud.toast(t), traffic, crowd, jack: cabs, dial: new Speedometer(stage), parked: { near: (x, z, r, into) => bayCars.near(x, z, r, realLife.parking.near(x, z, r, into)), take: s => { const got = realLife.parking.take(s) || bayCars.take(s); if (got) street?.took(s.x, s.z); return got; }, rig: s => parkedRigs.give(s) },
    spots: [{ name: PLACES[0]!.name, at: home.at.clone(), heading: home.heading }], roads: startRoads,
    camps: sites.filter(s => s.build === "camp").map(s => { const [x, z] = footCentre(s); return { x, z, r: footRadius(s) - 4 }; }),
    floorAt, cityAt: (x, z) => urbanAt(x, z) > 0.4, night: () => env.night, seaAt: () => SEA,
    ground: underWheel, standAt: standOnFloor, mobile: quality.mobile, weather: () => airNow(env),
    tyres: (dt, h, wet) => sound.tyres(dt, h, wet),
    horn: (on, x, z, pitch, dt) => sound.horn(on, x, z, pitch, dt), tick: tock => sound.tick(tock), heard: (dt, c) => sound.car(dt, c),
  });
  /** your own cars, standing, on the people's map */
  const stoodCars = new StoodCars(foot, (q, r) => drive.near(q, r));
  // what he leaves behind him: wet footprints after a swim, his shoes' marks in the sand
  const SOFT = new Set(["sand", "dune", "dirt", "sabkha"]), traces = new Traces(scene, player, (x, z) => !inRooms() && SOFT.has(underWheel(x, player.character.root.position.y, z))), _toe = new THREE.Vector3(), _heel = new THREE.Vector3();
  player.onStep = (x, z, loud, foot) => {
    if (foot !== undefined) { const s = foot ? "r" : "l", ball = player.character.bone(`ball_${s}`), ankle = player.character.bone(`foot_${s}`); if (ball && ankle) { ball.getWorldPosition(_toe).lerp(ankle.getWorldPosition(_heel), 0.42); _toe.y = player.character.root.position.y; traces.step(s, _toe); } }
    const g = underWheel(x, player.character.root.position.y, z); sound.step(x, z, g !== "tarmac" && g !== "paving" && !inRooms(), loud);
  };
  // crashes: their thump and crunch, and a horn after (a hard knock to your own car shakes the view too: Drive)
  drive.onImpact = (dv, at) => { sound.play("impact", at.x, at.z, dv); crowd.crash(at.x, at.z, dv); };
  traffic.onCrash = e => { sound.play("impact", e.x, e.z, e.knock); crowd.crash(e.x, e.z, e.knock); };
  traffic.onHorn = (x, z, secs) => sound.play("horn", x, z, 1, secs);
  // one that couldn't stop for you on foot: down you go
  traffic.onStruck = (vx, vz) => {
    if (drive.driving || drive.boarding || ferry?.riding || boats?.aboard || services?.riding || player.active) return;
    const v = Math.hypot(vx, vz);
    player.runDown(vx, vz);
    sound.play("impact", player.character.root.position.x, player.character.root.position.z, Math.min(3, v * 0.3));
    input.rumble(1, 0.8, 380);
    follow.shake(Math.min(0.75, 0.3 + v * 0.05));
  };
  // your own horn and flashed headlamps: a driver dawdling ahead gets going, or moves over
  drive.onHorn = (x, z, yaw, y) => { traffic.heardHorn(x, z, yaw, y); crowd.horn(x, z, yaw); };
  drive.onFlash = (x, z, yaw, y) => traffic.sawFlash(x, z, yaw, y);
  // an SUV beside you to start with (once the vehicles' models are in)
  void modelsLoaded().then(() => drive.summon("suv"));
  // (the models in play: one that's left keeps its shapes while any of these has a car of it about)
  const pool = carPool();
  pool?.users.push(traffic, parked, drive);

  // the Failaka ferry: a boat waiting at each end (Ras Salmiya, Failaka's pier), boarded at the pier's end (E, or Y)
  const piers = [...realSites.piers.values()];
  const doorPrompt = rooms ? new DoorPrompt(stage) : null;
  const ferry: Ferry | null = piers.length === 2 ? new Ferry({ scene, world, stage, input, player, follow, toast: t => hud.toast(t), seaAt: () => SEA, cruise: 30,
    // (on a timetable of their own; they wait for whoever's ahead of them on the water)
    runs: { dwell: 150, pace: 18, seen: quality.mobile ? 1200 : 1900, surface: (x, z) => waveAt(x, z, rw.seaTime, swellHere(x, z)), shape: ferryShape, dress: n => [ferryName(n), ferryFlag()], blocked: (b, v): boolean => { const m: THREE.Vector3 | null | undefined = boats?.aboard ? boats.boat?.at : player.swimming ? player.character.root.position : null; if (!m) return false; const s = Math.sin(b.yaw), c = Math.cos(b.yaw), x = m.x - b.x, z = m.z - b.z, on = x * s + z * c; return on > 0 && on < 24 + v * 6 && Math.abs(x * c - z * s) < 11; } } }, [piers.find(p => p.name === "Ras Salmiya")!, piers.find(p => p.name === "Failaka")!]) : null;

  // any of the airport's planes, flown by the player (playground/fly/Fly.ts)
  const flyAir = { wet: 0, damp: 0, windX: 0, windZ: 0 };
  // the air force: its aircraft at Al-Bariq and over the city, each for the taking (world/real/military/AirForce.ts)
  last.step("people and traffic");
  const airForce = planes && on("jets") ? new AirForce({ scene, physics: world, mobile: quality.mobile, heightAt: (x, z) => basePaved(x, z) ? FIELD.top : Math.max(rw.heightAt(x, z), SEA), damp: () => { const n = env.now; return Math.min(1, Math.max(0.3, n.wet, n.mist, n.cover * 0.75)); } }) : null;
  // … its weapons (military/Firing.ts)
  const firing: Firing | null = airForce && range ? new Firing({
    scene, stage, mobile: quality.mobile, heightAt: (x, z) => Math.max(rw.heightAt(x, z), SEA), toast: t => hud.toast(t), rumble: (a, b, ms) => input.rumble(a, b, ms), scorch: (id, k) => range.scorch(id, k), shift: (id, o) => range.shift(id, o),
wall: (a, b) => { const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz); if (d < 1e-3) return null; const n = { x: dx / d, y: dy / d, z: dz / d }, h = probe.cast(a, n, d); return h === null ? null : { x: a.x + n.x * h, y: a.y + n.y * h, z: a.z + n.z * h }; },
    sea: (x, z) => rw.coastAt(x, z) < 0 && rw.heightAt(x, z) < SEA + 0.05,
    fright: (x, z, r) => { for (const w of crowd.people) { const p = w.c.root.position, dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz); if (d < r) crowd.scare(w, p.x + dx / (d || 1) * 25, p.z + dz / (d || 1) * 25, x, z); } },
    sound: { cannon: (on, rate) => sound.jetCannon(on, rate), let: arm => sound.jetLets(arm === "missile"), blast: (x, y, z, k) => sound.jetBlast(x, y, z, k), far: (x, z) => sound.rifle(x, z) },
  }) : null;
  const fly = planes ? new Fly({
    arms: () => firing, jets: () => airForce, strips: airForce ? [false, true].map(back => { const R = FIELD.runway, [a, b] = back ? [R.b, R.a] : [R.a, R.b]; return { name: R.names[back ? 1 : 0]!, x: a.x, z: a.z, y: FIELD.top, yaw: Math.atan2(b.x - a.x, b.z - a.z), length: R.length, width: R.width }; }) : [],
    scene, stage, input, player, follow, world, planes, options, toast: t => hud.toast(t), mobile: quality.mobile, prepare: list => sight.ready(list), hour: () => env.timeOfDay, air: () => { const a = airNow(env), n = env.now; flyAir.wet = a.wet; flyAir.windX = a.windX; flyAir.windZ = a.windZ; flyAir.damp = Math.min(1, Math.max(n.wet, n.mist, n.cover * 0.75)); return flyAir; },
    // (at the airport on the pavement as it's laid; elsewhere on the land, or the sea)
    heightAt: (x, z) => x > FIELD_BOX.x0 && x < FIELD_BOX.x1 && z > FIELD_BOX.z0 && z < FIELD_BOX.z1 ? source.grid.heightAt(x, z) + 0.02 : basePaved(x, z) ? FIELD.top : Math.max(rw.heightAt(x, z), SEA),
    seaAt: (x, z) => rw.coastAt(x, z) < 0 && rw.heightAt(x, z) < SEA + 0.05, cast: (from, dir, far) => probe.cast(from, dir, far),
    bounds: (T => ({ x0: T.x0, z0: T.z0, x1: T.x0 + (T.n - 1) * T.cell, z1: T.z0 + (T.m - 1) * T.cell }))(source.index.terrain), ready: (x, z) => { hold = { x, z }; return rw.ready(x, z).finally(() => { hold = null; }); },
    footing: (x, y, z, yaw) => {
      const g = probe.groundY(x, y + 2.2, z, 7) ?? (Math.abs(rw.floorAt(x, z, y + 2) - y) < 4 ? rw.floorAt(x, z, y + 2) : null);
      return g === null || (rw.coastAt(x, z) < 0 && g < SEA + 0.1) || probe.boxHits({ x, y: g + 1, z }, 0.6, 1.5, 0.6, yaw) ? null : new THREE.Vector3(x, g + 0.02, z);
    },
  }) : null;

  // the boats lying at the piers and off the beaches, driven by the player (playground/sea/Boats.ts)
  const boats: Boats | null = on("boats") ? new Boats({
    scene, stage, input, player, follow, world, options, probe: new StaticProbe(world), berths: BERTHS, mobile: quality.mobile, toast: t => hud.toast(t), compile: o => renderer.compileAsync(o, camera, scene),
    surface: (x, z, t) => waveAt(x, z, t, swellHere(x, z)), clock: () => rw.seaTime, bed: (x, z) => rw.heightAt(x, z), night: () => env.night, splash: (x, z, k, y) => splashes.splash(x, z, k, y),
    bounds: (T => ({ x0: T.x0, z0: T.z0, x1: T.x0 + (T.n - 1) * T.cell, z1: T.z0 + (T.m - 1) * T.cell }))(source.index.terrain),
    // (and those that go about by themselves: fishermen, families, jet skis off the beaches)
    fleet: devOption("fleet") === "0" ? undefined : { assets, camera, big: ferry?.boats, now: () => { const c = services?.services.clock; return { day: c?.day ?? 0, weekend: c?.weekend ?? false, hour: env.timeOfDay, rough: env.weather === "storm" || env.weather === "toz", winter: isCool(env.weather) }; } },
  }) : null;
  if (boats) boats.onSound = (what, _at, k) => sound.boatStruck(what, k);

  // from the air: the land past the tiles, and how much of everything by the height and the speed (far/)
  const far = source.fixture || !on("far") ? null : new FarGround({ scene, mobile: quality.mobile, renderer, heightAt: (x, z) => source.grid.heightAt(x, z), bounds: (T => ({ x0: T.x0, z0: T.z0, x1: T.x0 + (T.n - 1) * T.cell, z1: T.z0 + (T.m - 1) * T.cell }))(source.index.terrain), roads: source.overview?.roads ?? [], tiles: source.index.tiles, tile: TILE });
  const towns = far && on("fartowns") ? new FarTowns({ scene, mobile: quality.mobile, heightAt: (x, z) => source.grid.heightAt(x, z), roads: source.overview?.roads ?? [], drawn: (i, j) => rw.drawnAt(i, j) }) : null;
  const detail: Detail = { rings: ringsNow, far: 0, over: 0, edge, reach: clearDay }, cloudRes = new THREE.Vector2(), farBase = camera.far;
  if (fly) { fly.onBoard = () => { far?.load(); towns?.load(); }; fly.onTouch = (sink, _at) => sound.planeTouch(sink, fly.speed); fly.onSwitch = () => sound.planeClick(); fly.onStruck = (at, sea) => { sound.planeStruck(); if (sea) for (let i = 0; i < 6; i++) splashes.splash(at.x + (i - 2.5) * 7, at.z + (i % 2) * 9, 3, 0); }; }

  // the map screen (Tab, or View): the country, its roads, the sites marked, and the places to go
  const go = (p: MapPlace) => { const [x, z] = [p.x, p.z]; void teleport(x, z, p.name, p.exact ? { heading: p.heading } : null, p.site ? footCentre(p.site) : null); };
  const T = source.index.terrain;
  const map = sites.length ? realMapScreen({
    stage, sites, overview: rw.overview, borders: source.index.borders, regions: source.index.regions ?? [],
    heightAt: (x, z) => source!.grid.heightAt(x, z), abroadAt: (x, z) => rw.abroadAt(x, z),
    bounds: { x0: T.x0, z0: T.z0, x1: T.x0 + (T.n - 1) * T.cell, z1: T.z0 + (T.m - 1) * T.cell },
    towns: PLACES.slice(3).map(p => { const [x, z] = toWorld(p.lat, p.lon); return { name: p.name, x, z }; }), go, resolution: quality.mobile ? 1024 : 1536,
    names, land: mapData && !source.fixture ? { rings: mapData.land, holes: mapData.holes } : null,
    green: mapData?.parks && !source.fixture ? { parks: mapData.parks, farms: mapData.farms ?? [] } : null, built: rw.index.tiles,
  }) : null;
  const mapScreen = map?.screen ?? null;
  if (mapScreen) mapScreen.onHover = () => { mapScreen.toggle(); toggleHover(); };
  if (mapScreen) mapScreen.onDestination = d => { minimap.setDestination(d); if (d) hud.toast(`Destination: ${d.name}`); };
  if (mapScreen) mapScreen.wayTo = () => minimap.wayFrom(mapScreen.you.x, mapScreen.you.z);
  // the sites on the mini map, over its roads
  minimap.overlay = (g, x, z, reach, px) => { drawSitesMini(g, sites, x, z, reach, px); drawCamerasMini(g, x, z, reach, px); diwaniyas?.mini(g, x, z, reach, px); };
  // the speed cameras: who's past one too fast, its flash, its picture of you
  const speedCams = roadside ? new SpeedCameras({
    scene, renderer, stage, driven: () => drive.atWheel, traffic: (x, z, r) => traffic.near(x, z, r), beam: drive.spareBeam,
    sound: (x, z) => sound.play("shutter", x, z), toast: t => hud.toast(t), hour: () => env.timeOfDay, night: () => env.night,
    pictures: () => options.get("gameplay.cameraPictures"), gentle: () => options.get("access.gentleFlash"),
  }) : null;

  // the player's settings, and the developers' tools with ?dev=1 (nothing of theirs is fetched without)
  const own = createSettings({ renderer, env, sky, input, notices: hud, touch, camera: settings.camera, drive, sound, flyLabels, quality, engine: graphics, distance: true });
  let waiting = 0, sitesMs = 0, sitesMax = 0;
  const dev = devMode() ? await Promise.all([import("../../playground/dev"), import("../../playground/dev/realStats")]).then(([{ mountDev }, { realStats }]) => mountDev({
    app, stage, scene, assets, input, player, env, sky, fog, sound, settings, pause, notices: hud, touch, goTo, readout: false,
    spots: PLACES.map((p, i) => ({ name: p.name, key: String(i + 1) })), step: () => { stepOnce = true; }, timeScale: v => { timeScale = v; }, gravity: () => world.setGravity(settings.gravity),
    stats: () => realStats({
      fixture: source!.fixture, at: () => player.character.root.position, info: () => renderer.info.render, rw, traffic, life, realLife: realLife!, people: () => crowd.people.length, parked, lamps, realSites, infra, rooms, flora, skyLights,
      ms: lifeMs, loop: () => ({ waiting, sites: sitesMs, sitesMax }),
    }),
  })) : null;

  // the others, playing online
  const playing = startPlaying({ scene, stage, assets, phone: quality.mobile, say: t => hud.toast(t), body: () => player.character, car: () => drive.shown, away: () => craft?.mine() ?? (fly?.aboard ? fly.at : boats?.aboard ? boats.at : null), helm: m => craft?.helmOf(m) ?? null, horn: (x, z) => sound.play("horn", x, z, 1, 0.55) });
  // (what they write to each other: T, or the menu's Profile)
  const chat = playing ? new Chat(stage, input, { name: () => theAccount().account.name || "You", ready: () => playing.session.where === "in", send: text => playing.session.do({ k: "chat", text }), say: t => hud.toast(t) }) : null;
  const withChat = (o: ReturnType<typeof startOnline>): typeof o => (chat ? { ...o, entries: [...o.entries, { id: "online.chat", title: "Write in the chat", about: "To everybody in the session. On a keyboard: T.", act: () => chat.start() }] } : o);
  // … the planes, jets and boats they have, the air force and the airport the same for everybody (shared.ts)
  const craft: SharedCraft | null = playing ? new SharedCraft({ session: playing.session, airForce, planes, firing, fly: () => fly, boats: () => boats }) : null;
  if (playing && mapScreen) { const was = mapScreen.marksNow; mapScreen.marksNow = () => [...was?.() ?? [], ...playing.others.places.map(p => ({ x: p.x, z: p.z, player: p.name }))]; }

  // the menu (P): the viewpoints, photo mode, the settings, the controls
  const aw = sites.length ? realActivityWorld(sites, (x, z) => source!.grid.heightAt(x, z)) : null;
  const acts = createActivities({
    scene, stage, camera, renderer, env, input, toast: t => hud.toast(t), pause, drive, player, follow, floorAt, leave: () => { ferry?.abandon(); services?.abandon(); fly?.abandon(); fishing?.abandon(); boats?.abandon(); },
    terrainAt: (x, z) => source!.grid.heightAt(x, z), dry: (x, z) => source!.grid.heightAt(x, z) > 0.3 && !rw.abroadAt(x, z),
    sites: aw?.sites ?? {}, marks: aw?.marks ?? { spots: [], places: [] }, viewpointWorld: aw?.viewpointWorld ?? null, settings: own.menu,
    map: map && { open: () => map.screen.toggle(), fly: toggleHover, you: () => map.screen.you, going: () => { const d = minimap.destination, at = map.screen.you; return d && { name: d.name, far: Math.hypot(d.x - at.x, d.z - at.z) }; }, clear: () => minimap.setDestination(null), picture: map.picture },
    mirror: fitting.mirror,
    launches: baseOn && devOption("drill") !== "0" ? launchEntries(() => launching, () => room?.toggle(true)) : [],
    online: withChat(startOnline(input, t => hud.toast(t), () => playing?.card() ?? null)),
    area: () => { const at = (fly?.aboard ? fly.at : boats?.aboard ? boats.at : drive.at) ?? player.character.root.position; return areaName(names, at.x, at.z); },
    busy: () => !!mapScreen?.open || away() || phone.out || phone.shown,
  });
  own.menu.onControls(() => acts.menu.go("controls"));

  // the driving camera's lens: depth of field, movement, the heat over the road (and photo mode's blur)
  const lens = new DriveLens(pipeline, options, quality.mobile);
  onLook(q => { lens.level = q.lens; });

  // what the phone's apps do in the world (game/services): fetched once there's a game to do it in; the taxi's back seat has your body as the ferry's deck does
  let services: LiveServices | null = null, rode = false, body: BodyLife | null = null, folk: People | null = null, trouble: Trouble | null = null, gestures: Gestures | null = null, rest: Rest | null = null, ledges: Ledges | null = null, pushing: Pushing | null = null, reading: Reading | null = null, day: Everyday | null = null, things: Things | null = null, stranded: Roadside | null = null, squeeze = 0, vaulting = false, tillIn = 0;
  const here: { till: { x: number; z: number; shop: string | null } | null } = { till: null };
  let towelIn = 0;
  let atTill: ((spot: { x: number; z: number; shop: string | null } | null) => void) | null = null;
  const inHand = new InHand(scene);
  /** the people at the winter camps, and what they pour you (game/camp) */
  let camps: CampLife | null = null;
  let soldiers: Soldiers | null = null;
  const DRILL = { en: "Al-Bariq Air Base: Drill", ar: "قاعدة البارق الجوية: تمرين" };
  // the Patriots' drill at the air base, every hour unless it's set otherwise: wide of whatever's in the air (`&drill=0`: none)
  last.step("far country");
  const drillWorld: DrillWorld | null = airBase && devOption("drill") !== "0" ? {
    scene, mobile: quality.mobile, arms: airBase.arms, wind: () => airNow(env), flash: k => { env.flash = Math.max(env.flash, k * (env.gentle ? 0.3 : 1)); },
    flying: () => {
      const all: Flying[] = []; if (fly?.aboard) { const v = fly.velocity; all.push({ x: fly.at.x, y: fly.at.y, z: fly.at.z, vx: v.x, vy: v.y, vz: v.z }); }
      for (const c of airForce?.crafts ?? []) if (c.stage === "air") all.push({ x: c.at.x, y: c.at.y, z: c.at.z, vx: c.vx, vy: c.vy, vz: c.vz });
      for (const p of planes?.ops?.planes ?? []) if (p.stage === "climb" || p.stage === "approach") all.push({ x: p.x, y: p.y, z: p.z, vx: Math.sin(p.yaw) * p.speed, vy: 0, vz: Math.cos(p.yaw) * p.speed });
      return all;
    },
    push: (x, z, how) => { if (drive.driving || drive.boarding || fly?.aboard || services?.riding || player.active) return; const m = player.character.mass * 0.42 * how, at = player.character.root.position; player.takeHit(new THREE.Vector3(x * m, 0, z * m), new THREE.Vector3(at.x, at.y + 1.25, at.z), "chest", 0.5); follow.shake(0.6 * how); input.rumble(1, 0.8, 500); },
    // (the blow, then its rolling on: held at as much as that is, against the camera's own dying down of 2.2 a second)
    shake: (() => { let held = 0, was = 0; return (k: number, jolt: boolean) => {
      if (fly?.aboard) return; const now = performance.now() / 1000, to = (jolt ? 0.95 : 0.8) * Math.sqrt(k) * (env.gentle ? 0.45 : 1); held = Math.max(0, held - (now - was) * 2.2); was = now; if (to > held) { follow.shake(to - held); held = to; }
      if (jolt) input.rumble(k, k, 450); else input.hum(0.75 * k, 0.45 * k, 140);
    }; })(),
  } : null;
  // (all five launchers at once, and each again while its last ones still fly; made as they're wanted. The first keeps the drill's own clock: launchPanel.ts, Y)
  const everyKept = (() => { try { const v = localStorage.getItem("nation965.drillEvery.2"); return v !== null && (EVERY as readonly number[]).includes(Number(v)) ? Number(v) : FIRST_EVERY; } catch { return FIRST_EVERY; } })();
  const samDrill = drillWorld ? new Battery(Array.from({ length: quality.mobile ? 6 : 12 }, (_, i) => i).map(i => new PatriotDrill(drillWorld, i ? Infinity : everyKept || Infinity))) : null;
  // the HIMARS beside them, sent to a spot of empty desert, or anywhere in Iraq, picked on the map (military/desert.ts: where that is, fetched the first time)
  let answer: Retaliation | null = null, together: Together | null = null, street: SharedLife | null = null; const inIraq = inRegions((source.index.regions ?? []).filter(q => q.id === "basra"));
  const rocketWorld: HimarsWorld | null = drillWorld ? {
    scene, mobile: quality.mobile, wind: drillWorld.wind, flash: drillWorld.flash, push: drillWorld.push, heightAt: (x, z) => rw.heightAt(x, z),
    blast: (x, y, z) => { const b = firing?.blasts, h = (u: number, v: number) => rw.heightAt(u, v); if (!b) return; b.blast(x, y, z, 2.5, false); b.blast(x + 3, y + 1, z - 2, 1.5, true); b.crater(x, y, z, 17, { x: (h(x + 3, z) - h(x - 3, z)) / 6, z: (h(x, z + 3) - h(x, z - 3)) / 6 }); },
    shake: k => { const g = env.gentle ? 0.4 : 1; follow.shake(k * g); input.rumble(k * g, k * g * 0.7, 700); },
  } : null;
  const himars = rocketWorld ? new Himars({ ...rocketWorld, landed: (x, z, seed, mine) => { if (war?.hit(x, z)) return; if (together) together.landed(x, z, seed, mine); else answer?.landed(x, z); } }) : null;
  // (what comes back when one's landed in Iraq, and the Patriots going up to meet it)
  if (rocketWorld && samDrill) answer = new Retaliation({ ...rocketWorld, iraq: inIraq, meet: (to, at, r) => samDrill.meet(to, at, r), say: t => hud.toast(t) });
  // (war declared: strikes from the base, and waves of missiles back: military/War.ts, and its command centre, J)
  let room: WarRoom | null = null, sentLast: "himars" | "jets" = "himars", tellWar = 10; const war = rocketWorld && answer ? new War({ ...rocketWorld, iraq: inIraq, answer, say: t => hud.toast(t, 5), air: airForce ?? null, physics: world, fly: flights() }) : null;
  const radar = answer ? new RadarWarning(stage) : null;
  if (samDrill && answer) { const a = answer; samDrill.alarm = () => a.alarm; }
  let desert: Promise<{ may: (x: number, z: number) => boolean; shade: { picture: HTMLCanvasElement; x0: number; z0: number; x1: number; z1: number } }> | null = null;
  const desertMap = () => desert ??= fetch(`${import.meta.env.BASE_URL}assets/real/desert.bin`).then(r => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); }).then(b => {
    const own = Desert.read(b), land = source!.index.regions?.find(q => q.id === "basra"), map = land ? aimGrid(own, land.ring, inIraq) : own, picture = document.createElement("canvas"), g = picture.getContext("2d")!; picture.width = map.n; picture.height = map.m; const p = g.createImageData(map.n, map.m); map.cells.forEach((c, i) => p.data.set(c ? [255, 214, 90, 34] : [18, 20, 24, 150], i * 4)); g.putImageData(p, 0, 0);
    return { may: mayAim(own, inIraq), shade: { picture, x0: map.x0, z0: map.z0, x1: map.x0 + map.n * CELL, z1: map.z0 + map.m * CELL } };
  }).catch(e => { desert = null; throw e; });
  if (himars) cams = new RocketCams({ stage, shown: () => { const s = war?.mine; return s && (sentLast === "jets" || !(himars.busy || himars.since < 12)) ? s : himars; }, there: (x, z) => rw.seen(x, z, 1200), heightAt: (x, z) => rw.heightAt(x, z), say: t => hud.toast(t), button: b => (input.lastDevice === "controller" ? handIcon(b === "view" ? "Touchpad" : "B") : input.lastDevice === "touch" ? "" : `<kbd>${b === "view" ? "V" : "Esc"}</kbd>`) });
  /** the HIMARS' cameras, or word of why not */
  const openCams = (): void => { if (fly?.aboard || boats?.aboard) return void hud.toast("Its cameras can't be opened from a plane or a boat"); if (phone.out || phone.shown) phone.drop(); if (hover.active) hover.stop(); cams?.next(); };
  if (himars && mapScreen) { const was = mapScreen.marksNow; mapScreen.marksNow = () => [...was?.() ?? [], ...himars.marks, ...answer?.marks ?? [], ...answer?.tracks.map(q => ({ x: q.x, z: q.z, flying: true })) ?? [], ...(war?.on ? SITES.filter(s => war.hurt[s.id]! > 0) : []), ...war?.flying.map(q => ({ x: q.x, z: q.z, flying: true })) ?? []]; }
  const launching = samDrill ? new LaunchPanel({
    battery: samDrill, toast: t => hud.toast(t), stage, tooFar: () => samDrill.all[0]!.tooFar, keep: s => { try { localStorage.setItem("nation965.drillEvery.2", String(s)); } catch { /* (not kept) */ } },
    go: () => { const p = map?.places.find(q => q.site?.id === "airbase"); if (p) go(p); }, himars: himars && mapScreen ? {
      many: () => String(himars.many), more: () => { himars.many = HOW_MANY[(HOW_MANY.indexOf(himars.many) + 1) % HOW_MANY.length]!; }, state: () => himars.state(), sent: () => !!himars.target, cancel: () => himars.cancel(),
      choose: () => { void desertMap().then(d => mapScreen.pickSpot({ title: "HIMARS target: pick a spot in the desert, or anywhere in Iraq. The dark land can't be picked", shade: d.shade, why: (x, z) => (!d.may(x, z) ? "In Kuwait only empty desert, away from towns, roads, farms and camps" : Math.hypot(x - STANDS.x, z - STANDS.z) < NEAR ? "Too near the air base" : null), pick: (x, z) => { sendRockets(x, z); } })).catch(() => hud.toast("The map of the desert didn't load. Try again")); },
      again: () => { const t = himars.target; if (t) sendRockets(t.x, t.z); else hud.toast("Choose a target on the map first"); },
      cameras: () => openCams(),
      watch: () => { const t = himars.target; if (!t) return void hud.toast("Choose a target on the map first"); const a = Math.atan2(t.x - STANDS.x, t.z - STANDS.z) + Math.PI / 2, s = Math.random() < 0.5 ? 1 : -1, x = t.x + Math.sin(a) * 850 * s, z = t.z + Math.cos(a) * 850 * s; void teleport(x, z, "the target", { heading: Math.atan2(t.x - x, t.z - z) }); },
    } : null,
  }) : null;
  if (war) room = new WarRoom({
    stage, war, say: t => hud.toast(t), land: mapData?.land ?? [], borders: source.index.borders, ring: source.index.regions?.find(q => q.id === "basra")?.ring ?? [], roads: (rw.overview?.roads ?? []).filter(r => r.cls === "motorway" || r.cls === "trunk").map(r => r.pts),
    incoming: () => answer?.tracks ?? [], rockets: () => (himars?.lead ? [himars.lead] : []), you: () => (fly?.aboard ? fly.at : drive.at ?? player.character.root.position), iraq: inIraq,
    himars: himars ? { many: () => himars.many, more: () => { himars.many = HOW_MANY[(HOW_MANY.indexOf(himars.many) + 1) % HOW_MANY.length]!; }, fire: (x, z) => sendRockets(x, z, true), state: () => himars.state() } : null,
    pick: mapScreen ? then => mapScreen.pickSpot({ title: "Strike target: pick a spot anywhere in Iraq", shade: onlyIn(source.index.regions?.find(q => q.id === "basra")?.ring ?? []), why: (x, z) => (inIraq(x, z) ? null : "Targets are in Iraq only"), pick: then }) : null,
    watch: () => openCams(), go: () => { const p = map?.places.find(q => q.site?.id === "airbase"); if (p) go(p); }, icon: b => (input.lastDevice === "controller" ? handIcon(b) : `<kbd>${b === "A" ? "Enter" : "Esc"}</kbd>`), sent: what => { sentLast = what; },
  });
  // (playing online: all of that, the hour and the weather, the same for everybody: together.ts)
  if (playing) {
    const it = together = new Together({ session: playing.session, battery: samDrill, himars, answer, say: t => hud.toast(t), may: async (x, z) => (await desertMap()).may(x, z), sky: {
      get: () => ({ hour: env.timeOfDay, day: env.dayMinutes, weather: env.weather }),
      put: s => { const w = WEATHER as Record<string, unknown>; if (Math.abs(env.timeOfDay - s.hour) > 0.004) env.timeOfDay = s.hour; env.dayMinutes = Math.max(0, Math.min(1440, s.day)); options.forNow("world.day", env.dayMinutes); if (Object.hasOwn(w, s.weather)) { env.weather = s.weather as typeof env.weather; options.forNow("world.weather", env.weather); } },
    } });
    it.other = (w, at, from) => { if (war && ["war", "peace", "strike", "warnow"].includes(String(w.k))) it.later(at, () => { war.heardOf(w, from?.name ?? "Somebody"); }); else if (w.k === "chat") chat?.heard(from, w.text); else craft?.told(w, at, from); };
    if (war) war.tell = w => { if (it.on) playing.session.do(w); };
    // (and the street round you: the traffic, the people, the parked cars)
    const all: CarSpot[] = [];
    street = new SharedLife({ session: playing.session, others: playing.others, traffic, phone: quality.mobile, crowd: lifeOn ? crowd : null, life: lifeOn ? life : null, clips: assets.clips.keys(), cars: drive.shared,
      goneFrom: (x, z) => { realLife.parking.gone(x, z); for (const s of bayCars.near(x, z, 0.3, all)) { bayCars.take(s); break; } drive.shared.gone(x, z); } });
    drive.onFirst = (x, z) => street?.took(x, z);
    sky.changed = () => it.skyChanged(); for (const k of ["world.day", "world.weather"] as const) options.on(k, () => it.skyChanged());
  }
  const sendRockets = (x: number, z: number, quiet = false): void => { if (!himars) return; const n = himars.many, seed = newSeed(); if (himars.fire(x, z, undefined, seed) === "ok") { together?.fired(x, z, n, seed); sentLast = "himars"; if (!quiet && !fly?.aboard && !boats?.aboard) { if (!cams?.active) openCams(); } hud.toast(`HIMARS: ${n === 1 ? "one rocket" : `${n} rockets`} to a target ${(Math.hypot(x - STANDS.x, z - STANDS.z) / 1000).toFixed(0)} km away`); } };
  /** the rod and what's caught with it, and the stalls that buy it (game/fishing) */
  let fishing: Fishing | null = null, stalls: FishStalls | null = null;
  /** the houses that keep a diwaniya, of an evening (game/diwaniya) */
  let diwaniyas: Diwaniyas | null = null;
  /** the buggies and quads some of them hire out, and a car dug in in the sand dug out again */
  let sandHire: SandHire | null = null, dugIn: DugIn | null = null;
  const campLook = new THREE.Vector3();
  if (!source.fixture) void import("../../game/services/live/start").then(m => {
    services = m.startServices({
      scene, stage, camera, input, player, follow, physics: world, solids, drive, traffic, crowd, life, foot, lamps, cabs, floorAt, wheelAt: standOnFloor, groundKind: (x, z) => rw.groundKind(x, z),
      roads: function* () { for (const t of rw.nearTiles()) yield* t.roads; }, loaded: (x, z) => rw.isLoaded(x, z), cast: (from, dir, far) => probe.cast(from, dir, far),
      indoors: inRooms, aboardFerry: () => !!ferry?.riding, busy: () => drive.driving && !!drive.boarding || !!ferry?.prompting || !!(rooms?.prompt ?? terminal?.prompt) && !drive.driving,
      weatherShared: () => !!together?.on, sky: env, setWeather: w => options.set("world.weather", w as Parameters<typeof options.set<"world.weather">>[1]),
      mark: { get: () => minimap.destination, set: d => { minimap.setDestination(d); if (mapScreen) mapScreen.dest = d; } }, teleport: (x, z, name) => teleport(x, z, name),
      loud: () => sound, shake: () => options.get("access.shake"), mobile: quality.mobile, names: placeNames, sites, phone, toast: t => hud.toast(t), onFine: speedCams,
    });
    const own = services.services;
    body = new BodyLife({
      stage, input, save: own.save, toast: t => hud.toast(t), temp: () => own.weather.now.temp, sun: () => env.sunDir,
      open: () => SUN_THROUGH[env.weather] ?? 1, cast: (from, dir, far) => probe.cast(from, dir, far),
      sip: () => player.cupLeft > 0 && player.drink(),
      taste: what => { if (!player.drink()) return false; inHand.what = what; return true; },
    });
    own.energy.onHave = what => body?.had(what);
    folk = new People({
      stage, input, player, crowd, camera, save: own.save, say: t => own.settings.pick(t),
      bound: () => {
        const p = player.character.root.position, d = minimap.destination;
        return d ? { x: d.x, z: d.z, name: { en: d.name, ar: d.name } } : own.places.nearest(own.places.landmarks, p, 1, 60)[0] ?? null;
      },
    });
    const b = body, mine = services, f = folk;
    trouble = new Trouble({
      stage, input, player, crowd, camera, follow, vitals: b.vitals, foot, say: t => own.settings.pick(t), toast: t => hud.toast(t), speak: (t, him) => f.tell(him ? "you" : "them", t),
      cast: (from, dir, far) => probe.cast(from, dir, far), patrol: () => own.calls.patrol(), officer: (at, face) => mine.world.officer(at, face),
      fine: (fils, what) => own.money.charge(own.money.ref("law"), what, fils), composure: () => f.level, indoors: inRooms, car: () => { const c = drive.driving ? drive.services.last() : null; return c && { x: c.x, z: c.z, speed: c.speed }; },
      later: (what, then) => { const p = player.character.root.position; mine.world.fadeTo({ x: p.x, z: p.z }, what, () => { env.timeOfDay = (env.timeOfDay + 1) % 24; then(); }); },
    });
    gestures = new Gestures({ stage, input, player, crowd, traffic, breathe: () => { b.vitals.s.breath = Math.min(b.vitals.most, b.vitals.s.breath + 12); } });
    reading = new Reading({
      stage, scene, input, player, prompt: (key, p) => mine.world.prompt(key, p), say: t => own.settings.pick(t),
      places: (map?.places ?? []).filter(p => p.site).map(p => ({ id: p.site!.id, x: p.x, z: p.z })),
      arrive: id => {
        const p = map?.places.find(q => q.site?.id === id);
        // (its roads are enough to know the way in: the middle of a big one is never near enough to be stood on)
        if (!p || !rw.isDrawn(p.x, p.z)) return null;
        const at = p.exact ? p : placeAt(p.x, p.z).at, [cx, cz] = footCentre(p.site!);
        if (p.exact) return { x: at.x, z: at.z, heading: p.heading };
        const [x, z] = approach(p.site!, [at.x, at.z]);
        return { x, z, heading: Math.atan2(cx - x, cz - z) };
      },
      ready: (x, z) => rw.isLoaded(x, z),
      // (the ground that's stood on: a paved square may lie over the land)
      ground: (x, z) => { const y = floorAt(x, z); return probe.groundY(x, y + 1.2, z, 1.6) ?? y; },
      clear: (x, y, z) => y > SEA + 0.3 && !onRoads(rw.nearRoads(), x, z, 0.6) && !probe.boxHits({ x, y: y + 0.75, z }, 1.1, 1.1, 1.1, 0),
      solid: (x, y, z, yaw, w, h, d) => { const b = solids.addBox({ x: w, y: h, z: d }, { x, y: y + h / 2, z }, { rotation: { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) } }); return () => solids.remove(b); },
    });
    pushing = new Pushing({
      input, player, toast: t => hud.toast(t), prompt: (key, p) => mine.world.prompt(key, p), cars: (x, z, r) => drive.services.near(x, z, r), get: id => drive.services.get(id), hold: (id, on) => drive.services.hold(id, on),
      turn: id => drive.services.turn(id), carry: (id, at, q, rolled, steer) => drive.services.carry(id, at, q, rolled, steer), clear: (id, x, z, yaw, way) => drive.services.clear(id, x, z, yaw, way), ground: (x, z) => floorAt(x, z),
      tire: n => !options.get("gameplay.needs") || !body || body.vitals.spend(n), pushed: (id, metres) => stranded?.pushed(id, metres),
    });
    ledges = new Ledges({ input, player, prompt: (key, p) => mine.world.prompt(key, p), toast: t => hud.toast(own.settings.pick(t)), tire: n => !options.get("gameplay.needs") || !body || body.vitals.spend(n),
      dropped: (x, y, z) => { for (const w of crowd.people) { const at = w.c.root.position; if (!w.away && w.mode === "walk" && at.y < y && Math.hypot(at.x - x, at.z - z) < 4) crowd.stay(w, 2.5, Math.atan2(x - at.x, z - at.z)); } } });
    camps = lifeOn ? new CampLife({
      fires: campFires, crowd, player, foot, prompt: (key, p) => mine.world.prompt(key, p), come: (at, face, women) => mine.world.camper(at, face, women),
      tell: (who, t) => f.tell(who, t), hour: () => env.timeOfDay, mobile: quality.mobile, things: () => things, seen: (x, z) => { const c = camera.position, d = camera.getWorldDirection(campLook), a = x - c.x, b = z - c.z, l = Math.hypot(a, b); return l < 110 && (a * d.x + b * d.z) / Math.max(l, 0.1) > 0.45 * Math.hypot(d.x, d.z); }, hold: what => { inHand.what = what; },
    }) : null;
    diwaniyas = rooms && lifeOn ? new Diwaniyas({
      scene, mobile: quality.mobile, tiles: () => rw.homeTiles(), doors: (x, z, r) => rooms.doorsNear(x, z, r), ground: (x, y, z) => probe.groundY(x, y, z, 2), hour: () => env.timeOfDay,
      weekday: () => mine.services.clock.weekday, you: () => player.character.root.position, seen: (x, z) => onScreen(x, z, 120),
      crowd, player, foot, prompt: (key, p) => mine.world.prompt(key, p), come: (at, face, women) => mine.world.camper(at, face, women), tell: (who, t) => f.tell(who, t), storey: key => rooms.storeyAt(key, 0),
      openAt: (x, y, z, from) => rooms.openAt(x, y, z, from), hold: (what, full, coming) => { inHand.what = what; inHand.full = full; inHand.coming = !!coming; }, cool: () => isCool(env.weather),
    }) : null;
    const onScreen = (x: number, z: number, far: number): boolean => { const c = camera.position, d = camera.getWorldDirection(campLook), a = x - c.x, b = z - c.z, l = Math.hypot(a, b); return l < far && (a * d.x + b * d.z) / Math.max(l, 0.1) > 0.45 * Math.hypot(d.x, d.z); };
    // (the air base's own people: its guards, ground crew and pilots)
    soldiers = airBase && lifeOn ? new Soldiers({
      scene, crowd, foot, mobile: quality.mobile, come: (at, face) => mine.world.camper(at, face, false), hour: () => env.timeOfDay, tell: t => f.tell("them", t), seen: (x, z) => onScreen(x, z, 110), driving: () => drive.driving,
      shot: (x, z) => sound.rifle(x, z), day: () => 1 - env.night, clearing: site => (site === STANDS.name ? !!himars?.clearing : !!samDrill?.clearing(site)),
    }) : null;
    sandHire = new SandHire({
      camps: campFires.all, put: (id, variant, plate, x, z, yaw) => drive.services.put(id, variant, plate, x, z, yaw, true), plate: (x, z) => parkedPlate(x, z, "sand"),
      take: id => drive.services.take(id), get: id => drive.services.get(id), keep: (id, on) => drive.services.keep(id, on), prompt: (key, p) => mine.world.prompt(key, p),
      pay: (what, fils) => own.money.pay(own.money.ref("hire"), what, fils), come: (at, face) => mine.world.camper(at, face, false), tell: t => f.tell("them", t), toast: t => hud.toast(own.settings.pick(t)),
      give: () => player.manners.start("give", 1.4), you: () => player.character.root.position, hour: () => env.timeOfDay, seen: (x, z) => onScreen(x, z, 75),
    });
    dugIn = new DugIn({
      car: () => drive.services.last(), freed: id => drive.services.freed(id), model: id => drive.services.model(id), turn: id => drive.services.turn(id), hold: (id, on) => drive.services.hold(id, on), carry: (id, at, q) => drive.services.carry(id, at, q), ground: floorAt, prompt: (key, p) => mine.world.prompt(key, p), toast: t => hud.toast(own.settings.pick(t)),
      dig: secs => player.manners.start("knees", secs), you: () => player.character.root.position,
    });
 const beside = (id: string, u: number, v: number, yaw: number) => { const s = sites.find(q => q.id === id); if (!s) return []; const [x, z] = sitePoint(s, u, v); return [{ x, z, yaw: s.yaw + yaw }]; };
    stalls = new FishStalls({
      scene, player, stalls: [...beside("fishmarket", -24, 23, 0), ...beside("fahaheel-fish", 93, 67.5, 0)], ready: (x, z) => rw.isLoaded(x, z), ground: (x, z) => { const y = floorAt(x, z); return probe.groundY(x, y + 1.6, z, 3) ?? y; },
      solid: (at, yaw, w, h, d) => { const b = solids.addBox({ x: w, y: h, z: d }, { x: at.x, y: at.y + h / 2, z: at.z }, { rotation: { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) } }); return () => solids.remove(b); },
      come: (at, face) => mine.world.stranger(at, face), tell: t => f.tell("them", t), toast: t => hud.toast(own.settings.pick(t)), prompt: (key, p) => mine.world.prompt(key, p), day: () => own.clock.day, hour: () => env.timeOfDay,
      catch: () => fishing?.catch ?? [], sold: () => fishing?.empty() ?? [], rods: () => own.stuff.has("rod"), rod: () => own.stuff.add("rod"), pay: (what, fils) => own.money.pay(own.money.ref("fish"), what, fils), earn: (what, fils) => { own.money.earn(own.money.ref("fish"), what, fils); },
    });
    const reefs = sites.filter(s => s.id === "kubbar");
    fishing = new Fishing({
      scene, stage, input, player, camera, save: own.save, mobile: quality.mobile, has: () => own.stuff.has("rod") > 0, day: () => own.clock.day, hour: () => env.timeOfDay, sun: () => env.sunDay, light: () => 1 - env.night, prompt: (key, p) => mine.world.prompt(key, p), toast: t => hud.toast(own.settings.pick(t)), say: t => own.settings.pick(t), hints: () => options.get("controls.hints"),
      top: seaRise, bed: (x, z) => rw.heightAt(x, z), coast: (x, z) => rw.coastAt(x, z), cast: (from, dir, far) => probe.cast(from, dir, far), soft: (x, z) => { const k = rw.groundKind(x, z); return k === "sand" || k === "dune"; }, reef: (x, z) => reefs.some(s => Math.hypot(s.x - x, s.z - z) < 900 && rw.heightAt(x, z) > -9),
      look: () => { const { fx, fz } = follow.basis(); return Math.atan2(fx, fz); }, splash: (x, z, k) => splashes.splash(x, z, k, seaRise(x, z)), did: (what, at, k) => sound.fished(what, at.x, at.z, k), deck: () => boats?.deck ?? null, tall: () => pipeline.renderHeight,
      landed: kg => { if (gestures?.seen()) f.tell("them", kg > 2.5 ? both("Mashallah! What a fish", "ما شاء الله! شنو هالسمجة") : both("Mashallah, that's a good one", "ما شاء الله، زينة هذي")); },
    });
    if (boats) boats.onFish = () => fishing?.begin(null);
    if (things) things.also = () => !!fishing?.on;
    f.room = () => diwaniyas?.salam() ?? false;
    if (visits) visits.kept = key => diwaniyas?.keeps(key) ?? false;
    if (rooms) { rooms.stands = (x, z) => diwaniyas?.open(x, z) ?? false; rooms.shut = (x, z) => diwaniyas?.shut(x, z) ?? false; rooms.lit = key => diwaniyas?.keeps(key) ?? false; }
    rest = new Rest({ input, player, life, camp: (x, z, r) => camps?.seat(x, z, r) ?? iftar?.seat(x, z, r) ?? null, inside: (x, z, r) => [...(rooms?.inside ? rooms.spotsNear(x, z, r, ["seat", "table"]).filter(s => !diwaniyas?.taken(s.x, s.z)) : []), ...(terminal?.seatsNear(x, player.character.root.position.y, z, r) ?? [])], cast: (from, dir, far) => probe.cast(from, dir, far), prompt: (key, p) => mine.world.prompt(key, p) });
    iftar = lifeOn ? new Iftar({
      scene, crowd, player, foot, solids, lamps, clock: env, mobile: quality.mobile, doors: () => realLife.doorsOf("mosque"), ready: (x, z) => rw.isLoaded(x, z) && foot.gap(x, z) >= 0,
      height: (x, z) => { const y = floorAt(x, z); return probe.groundY(x, y + 1.2, z, 1.6) ?? y; }, taken: (x, z) => onRoads(rw.nearRoads(), x, z, 0.7) || realLife.parking.near(x, z, 3.2, []).length > 0, openings: (x, z, r) => [...rooms?.doorsNear(x, z, r) ?? [], ...realLife.placesBy(x, z, r)],
      come: (at, face, women) => mine.world.camper(at, face, women), pray: w => life.toMosque(w), seen: (x, z) => onScreen(x, z, 90), tell: (who, t) => f.tell(who, t), prompt: (key, p) => mine.world.prompt(key, p),
      ate: () => { inHand.what = "water"; body?.had("snack"); },
    }) : null;
    // (and in the middle of it the children, from door to door; a house between you and a door hides it)
    const inSight = (x: number, z: number): boolean => {
      if (!onScreen(x, z, 80)) return false;
      const c = camera.position, y = floorAt(x, z) + 1.8, l = Math.hypot(x - c.x, y - c.y, z - c.z), hit = probe.cast(c, { x: (x - c.x) / l, y: (y - c.y) / l, z: (z - c.z) / l }, l);
      return hit === null || hit > l - 1.6;
    };
    gergean = lifeOn ? new Gergean({
      scene, crowd, player, foot, solids, lamps, clock: { get timeOfDay() { return env.timeOfDay; }, get day() { return services?.services.clock.day ?? 0; } }, mobile: quality.mobile, doors: () => realLife.doorsOf("home"), ready: (x, z) => rw.isLoaded(x, z) && foot.gap(x, z) >= 0,
      height: (x, z) => { const y = floorAt(x, z); return probe.groundY(x, y + 1.2, z, 1.6) ?? y; }, road: (x, z, r) => onRoads(rw.nearRoads(), x, z, r), parked: (x, z, r) => realLife.parking.near(x, z, r, []).length > 0,
      come: (at, face, women) => mine.world.camper(at, face, women), seen: inSight, tell: (who, t) => f.tell(who, t), prompt: (key, p) => mine.world.prompt(key, p), sweets: () => b.fill({ snack: 1 }),
    }) : null;
    const d = day = new Everyday({
      player, vitals: b.vitals, life, save: own.save, toast: t => hud.toast(t), say: t => own.settings.pick(t), pay: (what, fils) => own.money.pay(own.money.ref("cup"), what, fils),
      prompt: (key, p) => mine.world.prompt(key, p), cup: () => { inHand.what = "cup"; }, doors: (x, z, r) => rooms?.doorsNear(x, z, r) ?? [],
    });
    drive.onDrive = (dt, v, hit) => d.drive(dt, v, hit);
    things = new Things({
      scene, world, player, save: own.save, toast: t => hud.toast(t), say: t => own.settings.pick(t), prompt: (key, p) => mine.world.prompt(key, p), pay: (what, fils) => own.money.pay(own.money.ref("shop"), what, fils),
      doors: (x, z, r) => rooms?.doorsNear(x, z, r) ?? [], shelf: (x, z) => rooms?.spotsNear(x, z, 0.9, ["browse"])[0] ?? null, theft: () => trouble?.did("theft"), car: () => drive.services.last(),
      bite: () => b.fill({ snack: 2 }),
      fill: () => b.pocket.has("water") < 4 && (b.fill({ water: 4 }), true),
    });
    stranded = new Roadside({
      player, toast: t => hud.toast(t), speak: (t, him) => f.tell(him ? "you" : "them", t), prompt: (key, p) => mine.world.prompt(key, p),
      street: (at, within) => mine.world.street(at, within), put: at => drive.services.leave("home", at.x, at.z, at.yaw),
      car: id => drive.services.get(id), hazards: (id, on) => drive.services.hazards(id, on), take: id => drive.services.take(id),
      person: (at, face) => mine.world.stranger(at, face), walk: (e, to, face) => { e.walk(to, foot, face); }, mine: () => drive.services.last(),
      water: () => b.pocket.take("water"), earn: fils => { own.money.earn(own.money.ref("help"), both("From somebody you helped", "من واحد ساعدته"), fils); },
      thanks: () => f.civil(),
    });
    f.onForgiven = () => trouble?.forgiven();
    drive.onTake = () => trouble?.did("theft");
    atTill = spot => {
      const buy = spot && b.short(spot.shop), n = buy?.n;
      mine.world.prompt("till", spot && buy && n ? {
        text: join(n.water ? n.snack ? both("Water and snacks, ", "ماي وسناك، ") : both("Water, ", "ماي، ") : n.snack ? both("Something to eat, ", "سناك، ") : both("Bandages, ", "لزقات، "), kd(buy.fils)),
        at: () => ({ x: spot.x, z: spot.z }), r: 2,
        act: () => {
          const no = own.money.pay(own.money.ref("till"), both("Shop", "البقالة"), buy.fils);
          if (no) { hud.toast(own.settings.pick(no)); return; }
          b.fill(n); tillIn = 0; hud.toast("In your pocket"); player.manners.start("give", 1.4);
        },
      } : null);
    };
    const pg = (window as unknown as { playground?: object }).playground;
    if (pg) Object.assign(pg, { services, towns, body, folk, trouble, gestures, rest, ledges, pushing, reading, probe, day, things, stranded, traces, camps, soldiers, diwaniyas, sandHire, iftar, gergean, seasonal, fishing, stalls });
  }).catch(e => console.warn("services", e));

  const realApi = {
    world: rw,
    life: realLife, traffic, crowd, people: life, foot, parked, cabs, costs: lifeMs,
    goTo: (lat: number, lon: number) => { const [x, z] = toWorld(lat, lon); return teleport(x, z); },
    goToXZ: (x: number, z: number) => teleport(x, z),
    airForce, drill: samDrill, himars, get answer() { return answer; }, war, get room() { return room; }, get street() { return street; }, launching, cams,
    places: PLACES,
    /** the buildings' insides: the doors near a point, places to stand and sit in the open ones (docs/interiors.md) */
    rooms, terminal, airBase, range,
    sites: realSites, campFires, infra, map: mapScreen, mapPlaces: map?.places ?? [], ferry, trees, props, flags, skyLights, acts,
    /** the road signs and flagpoles; the fuel stations' and the bus station's bays, for the vehicles to park in */
    roadside, speedCams, bays: allBays(sites), bayCars, skin, floors, standAt, underWheel,
    /** go to a site (by id) as the map screen would */
    goToSite: (id: string) => { const p = map?.places.find(q => q.site?.id === id); if (p) go(p); return !!p; },
  };
  if (import.meta.env.DEV || dev) Object.assign(window, { playground: { sight: SIGHT, planes, fly, firing, range, boats, flora, env, fog, phone, input, player, world, follow, camera, hover, flyLabels, drive, settings, graphics, pipeline, tools: dev?.tools ?? pause, minimap, sound, real: realApi, rw, goTo, traffic, crowd, life, realLife, wildlife, parked, cabs, lamps, floorAt, carPool: pool, parkedRigs, renderer, slowMo: (v: number) => { timeScale = v; } } });
  input.onPad = (name, on, using) => {
    hud.toast(!on ? `${name} disconnected` : input.known ? `${name} connected` : `${name}: this browser doesn't know its buttons. Try Chrome, Edge or Safari`, on && !input.known ? 7 : undefined);
    // (its batteries gone at the wheel: the game waits)
    if (using && !pause.paused && !(mapScreen?.open || away() || phone.out || acts.photoOn || arrival.busy)) pause.setPaused(true);
  };
  for (const p of navigator.getGamepads?.() ?? []) if (p?.connected) hud.toast(`${padName(p.id)} found: press any button`);
  if (note) hud.toast(note);

  const WORLD_FLOOR = -80;
  const safe = { at: home.at.clone(), heading: home.heading };
  // (down from space onto you, once it's all ready to be seen)
  const arrival = new Arrival(opening, sight, stage);
  void arrival.begin();
  const timer = new THREE.Timer();
  let acc = 0, frames = 0, fpsTime = 0, fps = 60, physicsMs = 0;
  const _focus = new THREE.Vector3(), _ahead = new THREE.Vector3(), _barge = new THREE.Vector3(), _head = new THREE.Vector3();
  /** how much of the sun each weather lets through */
  const SUN_THROUGH: Partial<Record<string, number>> = { partly: 0.8, cloudy: 0.45, overcast: 0.15, winter: 0.1, storm: 0.05, mist: 0.2, haze: 0.8, toz: 0.4 };
  /** what the physics is kept round, this frame: you, the vehicles moving */
  const bodies: { x: number; z: number }[] = [];
  const flyFocus = new THREE.Vector3(), flyAhead = new THREE.Vector3();
  const camFocus = new THREE.Vector3();
  const hoverFocus = () => {
    camera.getWorldDirection(_ahead);
    const up = Math.max(0, camera.position.y - floorAt(camera.position.x, camera.position.z));
    const k = Math.min(up * 1.2, rings.far * 0.45);
    return _ahead.set(camera.position.x + _ahead.x * k, camera.position.y, camera.position.z + _ahead.z * k);
  };
  renderer.setAnimationLoop(t => {
    if (!scaler.begin(t)) return;
    timer.update(t);
    // (the first frame's own time may lie a little before the timer was made)
    const real = Math.max(0, timer.getDelta()), raw = Math.min(snapStep(real, scaler.target), 0.1);
    input.poll();
    holdPad(input.padId);
    if (arrival.busy) input.hush();
    if (playing && input.gameplay && !away() && !mapScreen?.open && !pause.paused && input.take("Digit0")) playing.hud.toggle();
    launching?.keys(c => input.take(c), input.gameplay && !phone.out && !away() && !mapScreen?.open && !pause.paused && !acts.photoOn && !arrival.busy);
    acts.early(raw);
    const menuWas = away() || phone.out || !!mapScreen?.open || taken();
    if (chat && !taken() && input.gameplay && !phone.out && !away() && !mapScreen?.open && !pause.paused && !acts.photoOn && !arrival.busy && input.take("KeyT")) chat.start();
    if (room?.open) { if (input.take("KeyJ") || pause.paused || mapScreen?.open) room.toggle(false); else room.control(input, raw); }
    else if (room && input.gameplay && !phone.out && !away() && !mapScreen?.open && !pause.paused && !acts.photoOn && !arrival.busy && input.take("KeyJ")) { document.exitPointerLock?.(); room.toggle(true); }
    if (!phone.out && !acts.menu.open && (input.tapped("KeyO") || (mapScreen?.open && input.padTapped("Y")) || (hover.active && (input.tapped("Escape") || input.padTapped("B"))))) { if (mapScreen?.open) mapScreen.toggle(); toggleHover(); }
    if (cams?.active && !pause.paused) { if (input.tapped("KeyV") || input.take("BracketLeft") || input.padTapped("Touchpad") || input.padTapped("RS") || input.padTapped("LB")) cams.next(); else if (input.tapped("Escape") || input.padTapped("B")) cams.stop(); }
    if (hover.active && (input.tapped("KeyL") || input.padTapped("X"))) { options.set("gameplay.placeNames", !flyLabels.enabled); hud.toast(flyLabels.enabled ? "Place names on" : "Place names off"); }
    if (hover.active && (input.tapped("Enter") || input.tapped("NumpadEnter") || input.padTapped("A"))) {
      const at = hover.landing();
      if (at) { hover.stop(); void teleport(at.x, at.z, "here"); hud.toast("Landing"); }
      else hud.toast("You can't land there (sea, or over the border)");
    }
    // the map screen: open and close it; while it's open the game waits and the controls are the map's
    if (mapScreen) {
      const c = fly?.aboard ? fly.at : drive.at;
      mapScreen.you = { x: c?.x ?? player.character.root.position.x, z: c?.z ?? player.character.root.position.z, heading: player.move.heading };
      if (mapScreen.dest && minimap.destination === null) mapScreen.dest = null;
      if (!away() && !acts.photoOn && !acts.menu.open && (mapScreen.open || !phone.out && !taken()) && (input.tapped("Tab") || input.padTapped("View"))) mapScreen.toggle();
      if (mapScreen.open) mapScreen.control(input);
    }
    const paused = pause.paused || !!mapScreen?.open || arrival.waiting;
    if (!phone.out && !paused && !away() && !taken() && !fishing?.on && !drive.driving && !fly?.aboard && !boats?.aboard && !player.active && !player.swimming && player.gettingUp <= 0 && (input.tapped("KeyM") || (input.padTapped("Up") && !rooms?.inLift(player.character.root.position)))) phone.takeOut();
    else if (phone.out && input.tapped("KeyM")) phone.putAway();
    if ((player.active || player.swimming) && (phone.out || phone.shown)) phone.drop();
    input.phoneMode = phone.out;
    stage.classList.toggle("phone-up", phone.shown);
    phone.control(input, real);
    const hovering = away();
    const photoOn = acts.photoOn;
    const game = input.gameplay && !phone.out && !hovering && !menuWas && !photoOn;
    const pad = (b: Parameters<typeof input.padTapped>[0]) => game && input.padTapped(b);
    const world3d = !hovering && !phone.out && !mapScreen?.open && !photoOn && !taken();
    const aboard = !!fly?.aboard;
    const afloat = !!boats?.aboard;
    const riding = !!ferry?.riding || !!services?.riding || aboard || afloat;
    // (facing a door within reach, the button's the door's: turn to the car parked by it for the car)
    const atDoor = !!(rooms?.prompt ?? terminal?.prompt) && !drive.driving && !drive.boarding;
    folk?.early(real, game && !paused && !hold && !riding && !drive.driving && !drive.boarding && !player.active && !player.swimming && player.gettingUp <= 0 && !body?.picking);
    drive.update(raw, game && !paused && !hold && !riding && !fishing?.on, phone.out || phone.shown, inRooms() && !drive.driving && !drive.boarding ? "inside" : atDoor || services?.first ? "door" : null);
    ferry?.update(raw * (paused ? 0 : timeScale), game && !paused && !drive.driving && !hold && !fishing?.on, drive.prompting || drive.driving || phone.out || phone.shown);
    fly?.update(raw, game && !paused && !hold, drive.prompting || drive.driving || !!drive.boarding || !!ferry?.prompting || !!ferry?.riding || !!services?.riding || afloat || atDoor || phone.out || phone.shown || !!things?.busy || !!rest?.resting || !!folk?.on || !!trouble?.yielded || !!body?.picking);
    // (a boat close by: its prompt's the world's, like any other thing to be done here)
    boats?.update(game && !paused && !hold);
    services?.world.prompt("boat", (b => b && { text: both(`Get on · ${b.name.en}`, `اركب · ${b.name.ar}`), at: () => b.at, r: b.r, act: b.act })(boats?.offer(!hold && !fishing?.on && !drive.driving && !drive.boarding && !riding && !atDoor && !phone.out && !phone.shown && !things?.busy && !rest?.resting && !folk?.on && !trouble?.yielded && !body?.picking) ?? null));
    services?.early(raw * (paused ? 0 : timeScale), real, game && !paused && !hold);
    if (services) today.set(services.services.clock.day);
    // the doors (and the lifts) to hand: E, Y or the button
    const byDoor = atDoor && !drive.prompting && !riding && !fly?.prompting && !ferry?.prompting && game && !paused && !hold;
    if (byDoor && (input.tapped("KeyE") || input.padTapped("Y"))) { if (rooms?.prompt) rooms.act(player.character.root.position); else terminal?.act(); }
    // (in a lift, up and down on the D-pad pick the floor; anywhere else, down is the camera's distance)
    const floor = !paused && !hold && !drive.driving && !aboard && !afloat ? (pad("Up") ? 1 : 0) - (pad("Down") ? 1 : 0) : 0;
    if (floor && !rooms?.inLift(player.character.root.position, floor as 1 | -1) && floor < 0 && !drive.boarding) follow.zoomNext();
    if (world3d && (input.tapped("KeyP") || (game && input.tapped("Escape")) || pad("Menu"))) pause.setPaused(!pause.paused);
    dev?.keys({ world: world3d, pad, paused, driving: drive.driving, riding });
    // on foot, seen from behind or from their own eyes
    if (game && !paused && !drive.driving && !drive.boarding && !services?.riding && !aboard && !afloat && (input.padTapped("Touchpad") || input.padTapped("LB") || input.tapped("KeyV")))
      options.set("gameplay.walkView", options.get("gameplay.walkView") === "eyes" ? "behind" : "eyes");
    if (pad("RS") && !drive.driving && !aboard && !afloat) follow.snapBehind(player.character.root.position, player.character.root.rotation.y, player.params.height / 100);

    const ctl = input.read(raw);
    if (mapScreen?.open || taken() || arrival.busy) withheld(ctl);
    body?.hold(ctl);
    fishing?.hold(ctl, game && !paused && !hold);
    if (photoOn) {
      acts.photo.update(raw, ctl);
      if (!drive.driving) player.control({ x: 0, z: 0, mode: "walk", jump: false, aim: false, aimYaw: player.move.heading });
    } else if (hovering) {
      if (cams?.active) cams.look(ctl); else hover.update(raw, ctl, input);
      player.control({ x: 0, z: 0, mode: "walk", jump: false, aim: false, aimYaw: player.move.heading });
    } else if (services?.riding) {
      services.look(ctl.lookX, ctl.lookY, ctl.zoom);
      player.control({ x: 0, z: 0, mode: "walk", jump: false, aim: false, aimYaw: player.move.heading });
    } else if (aboard) fly!.steer(ctl, paused || !game);
    else if (!boats?.steer(ctl, paused || !game) && !drive.steer(ctl, paused || !game)) {
      // (the phone out: the view's the phone's, and comes round behind you as you go; a right stick scrolls what's on it)
      if (phone.out) follow.trail(raw, player.move.heading, !!(ctl.moveX || ctl.moveY)); else follow.turn(ctl.lookX, ctl.lookY);
      follow.zoomBy(ctl.zoom);
      follow.aim = ctl.aim;
      const { fx, fz, rx, rz } = follow.basis();
      if (folk?.still || trouble?.yielded) ctl.moveX = ctl.moveY = 0;
      if (trouble?.blocking) { ctl.moveX *= 0.5; ctl.moveY *= 0.5; ctl.sprint = ctl.dash = false; }
      // (through a crowd: side on, and slower for it)
      if (squeeze > 0.02) { const k = 1 - (ctl.sprint ? 0.1 : 0.25) * squeeze; ctl.moveX *= k; ctl.moveY *= k; }
      if (day && !paused) { day.hold(ctl); day.step(raw * timeScale); }
      if (!paused) things?.hold(ctl, input.padTapped("B") || input.tapped("KeyZ"));
      // (sat down, leaning, or keeping along a wall: he goes where that has him)
      // (B or X shuts a plaque's card, and does nothing else that frame)
      const read = !!reading?.reading;
      reading?.update(real, game && !paused && !hold && !riding && !player.active && !player.swimming && !player.traverse && player.gettingUp <= 0 && !player.perch && !body?.picking && !gestures?.picking && !things?.busy && !folk?.on && !byDoor && !fly?.prompting && !drive.boarding, ctl);
      const move = { x: fx * ctl.moveY + rx * ctl.moveX, z: fz * ctl.moveY + rz * ctl.moveX };
      const onEdge = ledges?.update(paused ? 0 : raw * timeScale, real, game && !paused && !hold && !riding && !player.active && !player.swimming && !player.traverse && player.gettingUp <= 0 && !player.perch && !rest?.resting && !rest?.cover && !body?.picking && !things?.busy && !folk?.on && !byDoor && !fly?.prompting && !drive.prompting, ctl, move) ?? null;
      const atCar = pushing && !onEdge ? pushing.update(paused ? 0 : raw * timeScale, real, game && !paused && !hold && !riding && !player.active && !player.swimming && !player.traverse && !player.crouched && player.gettingUp <= 0 && !player.perch && !rest?.resting && !rest?.cover && !body?.picking && !gestures?.picking && !things?.busy && !folk?.on && !byDoor && !fly?.prompting && !trouble?.yielded && !drive.boarding, ctl, move) : null;
      const kept = fishing?.kept ?? onEdge ?? atCar ?? rest?.update(paused ? 0 : raw * timeScale, real, {
        free: game && !read && !paused && !hold && !riding && !player.active && !player.swimming && player.gettingUp <= 0 && !body?.picking && !gestures?.picking && !things?.busy && !folk?.on && !folk?.still && !byDoor && !fly?.prompting && !drive.prompting,
        wary: !!trouble?.close, indoors: inRooms(), asked: !!camps?.offering || !!diwaniyas?.offering || !!iftar?.offering, fishing: !!fishing?.offering,
      }, ctl, move) ?? null;
      // (by a table where people are breaking their fast: no jumping, and no swinging at anybody)
      // (at a table set for iftar; and nobody swings or leaps about beside children)
      const at = player.character.root.position, dining = !player.perch && (!!iftar?.over(at.x, at.z, 1.6) || !!gergean?.near(at.x, at.z, 4));
      if (kept) player.control({ x: kept.x, z: kept.z, mode: "walk", jump: false, aim: false, aimYaw: kept.yaw, face: true });
      else player.control({
        x: fx * ctl.moveY + rx * ctl.moveX, z: fz * ctl.moveY + rz * ctl.moveX,
        mode: ctl.dash ? "dash" : ctl.sprint ? "sprint" : "walk", jump: ctl.jump && !paused && !menuWas && !dining, aim: ctl.aim > 0.3 && !folk?.on, aimYaw: folk?.facing ?? Math.atan2(fx, fz),
        // (from their own eyes the body goes the way you look: stepping sideways and back)
        face: (stepping = ownEyes.share > 0 && sidestep(ctl.moveX, ctl.moveY, stepping)) || (folk?.facing ?? null) !== null,
      });
      player.aimPitch = -(Math.max(follow.pitch, follow.eyes ? -1.05 : -0.55) - 0.22);
      trouble?.controls(real, game && !read && !paused && !hold && !riding && !player.active && !player.swimming && player.gettingUp <= 0 && !body?.picking && !things?.busy && !folk?.still, !folk?.on, { x: fx * ctl.moveY + rx * ctl.moveX, z: fz * ctl.moveY + rz * ctl.moveX }, ctl.punch && !paused);
      if (ctl.punch && !paused && !trouble?.yielded && !dining) player.attack();
      if (ctl.crouch && !paused) player.toggleCrouch();
    }
    own.frame({ real, paused, driving: drive.driving, quiet: !world3d || aboard || afloat, fps });
    if (body && !arrival.busy) {
      const sp = Math.hypot(player.move.vx, player.move.vz), carried = drive.driving || !!drive.boarding || riding || !!services?.riding;
      body.vitals.needs = options.get("gameplay.needs"); body.hud.wanted = options.get("gameplay.bars");
      body.update(raw * (paused ? 0 : timeScale), real, {
        head: _head.copy(player.character.root.position).setY(player.character.root.position.y + player.params.height / 100), speed: sp,
        sprinting: ctl.dash, running: ctl.sprint, swimming: player.swimming, sitting: !!player.perch || !!player.propped, carried, indoors: inRooms(),
        free: game && !paused && !hold && !carried && !player.active && !player.swimming && player.gettingUp <= 0,
      }, world3d && !drive.driving && !aboard && !afloat);
    }
    // (with the on-screen controls there it's their button, whatever was touched last)
    doorPrompt?.show(byDoor ? rooms?.prompt ?? terminal?.prompt ?? null : null, touch && ctl.device !== "controller" ? "touch" : ctl.device);
    const pp = player.character.root.position, car = aboard ? fly!.at : afloat ? boats!.at : drive.at;
    {
      camera.getWorldDirection(_dir);
      const sp = aboard ? fly!.speed : afloat ? boats!.speed : drive.driving ? Math.abs(drive.status?.speed ?? 0) : Math.hypot(player.move.vx, player.move.vz);
      minimap.el.classList.toggle("above-wheel", drive.driving || afloat);
      minimap.update(real, car?.x ?? pp.x, car?.z ?? pp.z, Math.atan2(_dir.x, _dir.z), sp, world3d && options.get("gameplay.miniMap") && !fly?.inside);
      breeze(performance.now() / 1000);
      if ((askArea -= real) <= 0) { askArea = 0.3; const at = car ?? pp; inArea = terminal?.inside ? terminal.here : areaAt(names, at.x, at.z).in; if (inArea && samDrill?.about(at.x, at.z) && !answer?.alarm) inArea = DRILL; onStreet = aboard || afloat || terminal?.inside ? null : streetAt(rw.nearTiles(), at.x, at.y, at.z, onStreet?.en); }
      launching?.update(!paused && !phone.out && !mapScreen?.open && !away() && !photoOn);
      if (!arrival.busy) areaLabel.update(real, inArea, onStreet, options.get("gameplay.areaNames") && !paused && !away() && !mapScreen?.open, options.get("gameplay.miniMap"));
    }
    runCarScreen(carScreen, drive, camera, input, !paused && !phone.out && !away() && !photoOn, !!touch);
    touch?.update({ driving: drive.driving, prompting: drive.prompting || !!ferry?.prompting, byPlane: !!fly?.prompting, byBoat: !!boats?.offers(services?.action), plane: aboard ? fly!.touch : null, boat: afloat ? boats!.touch : null, fish: fishing?.touch ?? null, ferry: !!ferry?.riding, action: byDoor ? rooms?.prompt ?? terminal?.prompt ?? null : services?.action ?? null, door: byDoor && !!rooms?.prompt, phone: phone.out, map: !!mapScreen?.open, hover: hover.active, paused: pause.paused, photo: photoOn, fight: !!trouble?.close && !aboard && !afloat, seated: !!player.perch?.sat });
    if (!mapScreen?.open && !arrival.busy) scaler.update(real);

    // the world streams round where you are (the car you drive, the hover camera, a teleport's
    // destination), and keeps the physics' ground under you and every moving vehicle
    // (high over the map, ahead of the camera: what it looks out over is drawn, not what's behind it)
    const focus = hold ?? (cams?.active ? cams.focus(camFocus) : hovering ? hoverFocus() : aboard ? fly!.focus(flyFocus) : car ?? pp);
    bodies.length = 0;
    // (up in the air nothing under it needs to be solid)
    // (and flying low, what's a moment ahead of it does: the buildings have to be in before it gets there)
    if (!aboard) bodies.push(pp); else if (fly!.low) bodies.push(fly!.ahead(flyAhead));
    drive.moving(bodies);
    if (hold) bodies.push(hold);
    rw.also = cams?.ahead ?? null;
    rw.update(focus, camera, raw, bodies);
    // (the drawn streets for wheels: round the player, the cars moving, and the wrecks near)
    for (const c of traffic.crashedNear) { c.read(_wreck, _turn); bodies.push({ x: _wreck.x, z: _wreck.z }); }
    skin.update(bodies, quality.mobile ? 1 : 2);
    fronts.update(bodies, 1, 0.5);
    floors?.update(bodies, 1, 1);
    // the landmarks and sites round there (the skyline from everywhere), their physics by you and the vehicles
    const ts = performance.now();
    realSites.update(focus, bodies, camera.position);
    sitesMs = performance.now() - ts;
    infra?.update(focus, camera, bodies, pipeline.renderHeight);
    if (airfield) airfield.seenFrom = fly?.aboard && !fly.inside ? fly.at : null;
    airfield?.update(focus, camera, pipeline.renderHeight, bodies);
    airBase?.update(focus, camera, pipeline.renderHeight, bodies);
    range?.update(focus, camera.position, bodies);
    bayCars.update(raw, focus.x, focus.z);
    rooms?.update(raw, pp, { x: Math.sin(player.move.heading), z: Math.cos(player.move.heading) }, !drive.driving && !riding && !hold, env.night, atDoors(), drive.near(pp, 40));
    shoesLeft?.update(pp);
    terminal?.update(raw, pp, { x: Math.sin(player.move.heading), z: Math.cos(player.move.heading) }, !drive.driving && !riding && !hold && !player.perch, env.night, camera, atDoors());
    campFires.update(paused ? 0 : raw * timeScale, pp, env.timeOfDay, env.now.windX * env.now.wind * 0.1, env.now.windZ * env.now.wind * 0.1);
    sitesMax = Math.max(sitesMax * 0.995, sitesMs);

    // fixed physics steps (none while the ground under you, or the car you drive, isn't in yet)
    const grounded = aboard ? !fly!.waiting : rw.physics.solid(pp.x, pp.z) && (!car || rw.physics.solid(car.x, car.z)) && !rooms?.waiting && !terminal?.waiting;
    waiting = grounded ? 0 : waiting + raw;
    const dt = paused ? (stepOnce ? STEP : 0) : grounded ? raw * timeScale * (trouble?.time ?? 1) : 0;
    let steps = 0;
    if (paused) steps = stepOnce ? 1 : 0;
    else { acc += dt; steps = Math.min(maxSteps(scaler.period), Math.floor(acc / STEP)); acc -= steps * STEP; if (acc > STEP) acc = STEP; }
    stepOnce = false;
    const animDt = paused ? steps * STEP : dt;
    fly?.frame(animDt);
    // (playing online it all goes on while you're in the menu)
    const goes = together?.on ? Math.min(real, 1) : animDt; craft?.update(Math.min(real, 1));
    planes?.update(goes, camera, pipeline.renderHeight, craft?.about(bodies) ?? bodies);
    airForce?.update(goes, camera, pipeline.renderHeight, bodies, fly?.jet ?? null);
    const seenDt = cams?.active && !paused ? raw * timeScale : animDt;
    const launches = (a: number, b: number): void => { if (samDrill) { samDrill.tick(); for (const d of samDrill.all) d.update(a, camera, pp); } himars?.update(b, camera, pp); answer?.update(b, camera, pp); war?.update(b, camera, pp); };
    if (!together?.advance(d => launches(d, d))) launches(animDt, seenDt);
    if (together?.on && !photoOn && (askSky -= real) <= 0) { askSky = 0.5; together.sky(); }
    room?.update(paused ? 0 : raw);
    // (whoever's been in longest tells those who've just come how the war stands)
    if (war?.on && together?.on && (tellWar -= real) <= 0) { tellWar = 10; const s = playing!.session; if ([...s.mates.keys()].every(id => id > s.id)) s.do(war.now!); }
    if (samDrill) sound.drills = samDrill.all.map(d => d.heard);
    if (himars) { cams?.write(!paused && !phone.out && !photoOn && !arrival.busy); if (answer) { radar!.write(real, answer.tracks, answer.got, !paused && !phone.out && !photoOn && !arrival.busy); } sound.drills = [...sound.drills, answer?.heard ?? null, ...himars.heard, war?.heard ?? null]; }
    if (firing && fly) { const t = fly.trigger(); firing.update(together?.on ? raw : seenDt, fly.jet, t.pressed && !paused, t.held && !paused); }
    // running into people knocks them about
    if (!player.active && !paused && !drive.driving && !riding) {
      const hit = crowd.barge(pp, _barge.set(player.move.vx, 0, player.move.vz), player.character.mass, player.body.size.radius);
      if (hit) folk?.bumped(hit, Math.hypot(player.move.vx, player.move.vz) > 5);
    }
    folk?.update(animDt);
    if (!paused && !aboard && !afloat) trouble?.update(animDt, raw);
    if (!paused && stranded) {
      const at = drive.at ?? player.character.root.position;
      stranded.update(raw, { x: at.x, z: at.z, free: !player.active && !drive.driving && !drive.boarding && !riding && !player.swimming && !player.perch && !things?.busy && !folk?.on && !inRooms(), hot: life.heat > 0.5, quiet: !riding && !inRooms() && !trouble?.law.stars });
    }
    if (!paused) {
      traces.update(animDt, { swimming: player.swimming, sun: !inRooms() && life.heat > 0.5 && env.sunDir.y > 0.1 });
      // (wet, at the back of his own car: there's a towel in it)
      if (services && (towelIn -= raw) <= 0) {
        towelIn = 0.4;
        const c = traces.wet > 0.25 && !player.active && !drive.driving && !player.swimming && !things?.busy ? drive.services.last() : null, me = player.character.root.position;
        const rear = c && !c.driven ? { x: c.x - Math.sin(c.yaw) * (c.length / 2 + 0.45), z: c.z - Math.cos(c.yaw) * (c.length / 2 + 0.45) } : null;
        services.world.prompt("towel", rear && Math.hypot(rear.x - me.x, rear.z - me.z) < 1.5 ? { text: both("Dry off", "نشّف"), at: () => rear, r: 1.8, act: () => { if (!player.manners.busy) { player.manners.start("brush", 2.1); traces.wet = 0; services?.world.prompt("towel", null); } } } : null);
      }
    }
    if (!paused) { const free = !player.active && !drive.driving && !drive.boarding && !riding && !player.swimming && !hovering && !player.perch; sandHire?.update(animDt, free); dugIn?.update(animDt, free); }
    const afootNow = !player.active && !drive.driving && !drive.boarding && !riding && !player.swimming && !hovering && !folk?.on;
    if (!paused) diwaniyas?.update(animDt, afootNow);
    if (!paused) camps?.update(animDt, afootNow);
    if (!paused) iftar?.update(animDt, afootNow);
    if (!paused) gergean?.update(animDt, afootNow);
    if (!paused) things?.update(animDt, raw, { free: !player.active && !drive.driving && !drive.boarding && !riding && !player.swimming && !player.perch, building: rooms?.inside?.kind ?? null, till: here.till });
    if (gestures && body) gestures.update(paused ? 0 : animDt, real, {
      free: game && !paused && !hold && !riding && !drive.driving && !drive.boarding && !player.active && !player.swimming && player.gettingUp <= 0 && !folk?.on && !folk?.still && !trouble?.close && !things?.busy,
      speed: Math.hypot(player.move.vx, player.move.vz), sprinting: ctl.dash, indoors: inRooms(), dust: env.now.dust, rain: env.now.rain, panting: body.vitals.panting, blown: body.vitals.blown, show: world3d && !drive.driving && !aboard && !afloat,
    });
    if (!paused) {
      const on = !player.active && !drive.driving && !riding && !player.swimming, sp = Math.hypot(player.move.vx, player.move.vz), h = player.move.heading;
      const tight = on && sp > 0.35 ? hemmed(pp.x, pp.z, Math.sin(h), Math.cos(h), crowd.people.filter(w => !w.away && Math.abs(w.c.root.position.y - pp.y) < 1.5).map(w => w.c.root.position)) : null;
      squeeze += ((tight && tight.n > 1 ? 1 : 0) - squeeze) * (1 - Math.exp(-raw * 5));
      if (tight && tight.n > 1) { if (!player.manners.slip) player.manners.slip = tight.side; } else if (squeeze < 0.3 && player.greeted) player.manners.slip = 0;
      player.winded = body?.vitals.panting ?? 0;
      // (over a wall or a bonnet: breath spent, and whoever's right by it starts)
      if (!!player.traverse !== vaulting) {
        vaulting = !!player.traverse;
        if (vaulting) { body?.vitals.spend(8); for (const w of crowd.people) { const q = w.c.root.position; if (!w.away && Math.hypot(q.x - pp.x, q.z - pp.z) < 2.2) crowd.alertTo(w, pp.x, pp.z, 1.6, 0.45); } }
      }
      // (at a till: what the pockets are short of)
      if ((tillIn -= raw) <= 0) {
        tillIn = 0.4;
        const till = on && rooms?.inside ? rooms.spotsNear(pp.x, pp.z, 2, ["till"]).find(q => Math.abs(q.y - pp.y) < 1) ?? null : null;
        atTill?.(things?.owing ? null : till);
        here.till = till;
        day?.update(0.4, { free: on && !things?.busy, building: rooms?.inside?.kind ?? null, till });
      }
    }
    crowd.avoid.copy(pp);
    crowd.gravity = settings.gravity;
    const tc = performance.now();
    street?.update(animDt, car ?? pp);
    crowd.update(animDt, camera);
    if (!paused) soldiers?.update(animDt, focus, pp.y, camera.position);
    lifeMs.crowd += (performance.now() - tc - lifeMs.crowd) * 0.1;
    lifeMs.peak.crowd = Math.max(lifeMs.peak.crowd * 0.995, performance.now() - tc);
    const t0 = performance.now();
    crowd.syncBodies(steps * STEP);
    for (let i = 0; i < steps; i++) {
      if (!drive.driving && !riding) player.fixedStep(STEP);
      drive.fixedStep(STEP);
      rooms?.fixedStep(STEP);
      terminal?.fixedStep(STEP);
      world.step(STEP);
      crowd.physicsStep(STEP);
    }
    physicsMs += (performance.now() - t0 - physicsMs) * 0.1;
    const alpha = paused ? 1 : acc / STEP;
    // (on the ferry, the boat poses the player)
    ferry?.pose(animDt);
    fishing?.undo();
    if (!hold) boats?.frame(animDt, raw, camera.position);
    // (nor in the very frame a boat takes them: they'd be drawn standing for it)
    if (!drive.driving && !riding && !services?.riding && !boats?.aboard) {
      player.fromEyes = ownEyes.share > 0;
      player.phoneOut = phone.out || phone.shown;
      player.notice = crowd.met(player.character.root.position, player.move.heading);
      player.frame(animDt, alpha, groundAt);
      inHand.update(player.cup);
      things?.draw(animDt);
    } else inHand.update(null);
    // (the rod in his hands, once he's drawn as he stands)
    if (!paused) { const deck = !!boats?.deck, able = !player.active && !player.swimming && player.gettingUp <= 0 && !player.perch && !phone.out && !hold; fishing?.offer(raw, game && able && !drive.driving && !drive.boarding && !drive.prompting && !riding && !hovering && !player.crouched && !things?.busy && !folk?.on && !rest?.resting && !trouble?.close && !inRooms() && !boats?.offering); fishing?.frame(animDt, raw, able && (deck || !drive.driving && !drive.boarding && !riding)); stalls?.update(animDt, able && !riding && !drive.driving && !things?.busy); }
    follow.apart = fishing?.apart ?? 0; if (fishing?.on) follow.aim = fishing.close;
    sound.fishing(paused ? null : fishing?.heard() ?? null);
    drive.frame(animDt, alpha);
    crowd.draw(alpha);
    const p = player.character.root.position;
    if (player.waterDepth > 0 && !paused && !drive.driving && !riding) splashes.trail(animDt, p.x, p.z, player.move.heading, player.swimming, player.swim.strokes.crawl);
    splashes.update(paused ? 0 : animDt, rw.seaTime);
    playing?.update(raw, camera, !!mapScreen?.open || phone.out || acts.photoOn || arrival.busy || acts.menu.open);
    chat?.update(real, !!mapScreen?.open || phone.out || acts.photoOn || arrival.busy || acts.menu.open || !!room?.open);
    if (drive.driving || hold || ferry?.riding || services?.riding || fly?.aboard || boats?.aboard) { /* (the vehicle, or the ferry, keeps itself on the map; a teleport's on its way) */ }
    else if (!player.active && player.body.ground === "ground" && p.y > WORLD_FLOOR + 20) { safe.at.copy(p); safe.heading = player.move.heading; }
    else if (p.y < WORLD_FLOOR || !Number.isFinite(p.y) || (grounded && p.y < rw.heightAt(p.x, p.z) - 3 && !player.active)) {
      player.respawn(safe.at, safe.heading);
      follow.snapBehind(safe.at, safe.heading, player.params.height / 100);
      hud.toast("Back on solid ground");
    }
    // (in a wall indoors, for a second: back to where you last stood clear)
    if (rooms && !drive.driving && !hold && !riding && !player.active && !player.perch && !paused) {
      const q = rooms.stuck(raw, p, (x, y, z) => probe.boxHits({ x, y, z }, 0.08, 0.5, 0.08, 0));
      if (q) player.respawn(new THREE.Vector3(q.x, q.y + 0.05, q.z), player.move.heading);
    }
    // (in the back of a taxi they look at it with their own eyes: over the shoulder there's only the seat and the glass; out of it, over the shoulder at once)
    phone.eyes = follow.eyes || !!services?.riding || (phone.eyes && phone.look > 0 && !rode);
    phone.sat = rode = !!services?.riding;
    if (!services?.riding) phone.pose(player.character, animDt);
    follow.focus = phone.shot();
    // (from their own eyes it's a look down at it: those eyes ease over, the camera behind is simply there)
    if (phone.eyes) follow.focusK = follow.focus ? 1 : 0;
    follow.down = player.action === "physical" || player.action === "getup" ? 1 : 0;
    // (indoors, and by an opened building, the camera keeps to the room: close in over the shoulder)
    // (and to a camp's tent; sat down there, it comes round to where he's best seen from)
    follow.indoors = (rooms?.inside || camps?.inTent) && !drive.driving ? 1 : 0;
    const round = ctl.lookX || ctl.lookY || drive.driving ? null : camps?.turn() ?? diwaniyas?.turn() ?? fishing?.turn() ?? null;
    if (round !== null) follow.trail(raw, round, false);
    follow.probe = (byRooms(p.x, p.z, 4) || camps?.byTent) && !drive.driving ? (from, dir, far) => probe.cast(from, dir, far) : null;
    const lying = follow.down === 1, afoot = !drive.driving && !drive.boarding;
    follow.eyes = options.get("gameplay.walkView") === "eyes" && afoot && !lying && player.swim.shown < 0.2 && !hovering && !photoOn && !arrival.busy && !riding;
    if (!fly?.view(raw, camera) && !boats?.view(raw, camera) && !drive.view(raw)) follow.update(raw, viewAt.set(p.x, p.y + 0.3 * player.swim.shown, p.z), player.params.height / 100 * (1 - 0.24 * player.seated - 0.2 * player.low), [], follow.indoors && !camps?.inTent ? undefined : viewFloor);
    // (the camera right behind their head in a tight room: they'd fill the view)
    if (!drive.driving && !drive.boarding && !fly?.aboard && !boats?.aboard) player.character.root.visible = !(follow.close > 0.5 && follow.focusK === 0) || hovering || photoOn || ownEyes.inside;
    // from their own eyes: over the camera behind, and out of their head's way
    if (hovering || photoOn || arrival.busy || fly?.aboard || boats?.aboard) ownEyes.cut();
    else {
      const head = player.character.bone("Head");
      if (head && (follow.eyes || ownEyes.share > 0)) {
        player.character.root.updateMatrixWorld(true);
        ownEyes.update(raw, follow.eyes, p, head.getWorldPosition(eyeAt), player.character.scale, follow.yaw, follow.pitch, Math.hypot(player.move.vx, player.move.vz), THREE.MathUtils.smoothstep(phone.eyes ? phone.look : follow.focusK, 0, phone.eyes ? 1 : 0.6), player.facing);
      } else ownEyes.cut();
    }
    player.character.headless((ownEyes.inside || !!fly?.inside || !!boats?.inside || (phone.eyes && phone.look > 0)) && afoot);
    sound.indoors += ((inRooms() && !hovering ? 1 : 0) - sound.indoors) * Math.min(1, raw * 4);
    if (cams?.active) cams.apply(paused ? 0 : raw, camera); else if (hovering && hover.active) hover.apply(camera);
    acts.photo.apply(camera);
    fly?.photo(photoOn ? camera.position : null);
    arrival.pose(camera, p, player.params.height / 100);
    const aloft = hovering || arrival.aloft || !!fly?.aboard;
    const alt = aloft ? Math.max(0, camera.position.y - floorAt(camera.position.x, camera.position.z)) : 0;
    // (behind a car nothing comes closer to it than half a metre, so what it can't see begins further out: near four times the depth to tell far things apart by)
    const near = Math.min(THREE.MathUtils.clamp(alt * 0.02, fly?.aboard ? 0.6 : drive.driving && camera.position.distanceToSquared(p) > 4 ? 0.3 : nearBase, 10), fly?.aboard ? fly.clear : Infinity);
    fly?.display(raw, world3d && !paused && !arrival.busy, options.get("gameplay.speed"));
    boats?.display(raw, world3d && !paused && !arrival.busy, options.get("gameplay.speed"));
    if (Math.abs(camera.near - near) > 0.05 * near) { camera.near = near; camera.updateProjectionMatrix(); }
    phone.see(camera, player.character.root.visible);
    // what the buildings hide from here: left out of all that follows
    lookOut();
    if (far) {
      const high = hovering || aboard && !!fly?.aboard; detailAt(high ? alt : 0, aboard ? fly!.speed : 0, rings, edge, clearDay, detail); env.overClouds = high && detail.far > 0.5;
      const reach = high ? farBase + (19000 - farBase) * detail.far : farBase; if (Math.abs(camera.far - reach) > 50) { camera.far = reach; camera.updateProjectionMatrix(); }
      rw.seaOut(detail.far, detail.over, rings.far, far.chart); env.meet = detail.far;
      far.update(raw, camera, detail.far, detail.over, camera.position.y > env.cloudBase * 0.9 ? env.cloudPicture : null, mainViewSize(renderer, cloudRes));
      towns?.update(raw, camera, detail.far, detail.over, camera.position.y > env.cloudBase * 0.9 ? env.cloudPicture : null, cloudRes);
    }
    env.update(paused ? 0 : raw * timeScale, p, detail.reach, detail.edge, focus);
    env.gentle = options.get("access.gentleFlash");
    rain.under(raw, camera.position, drive.inCabin || !!services?.inCabin || !!fly?.inside, (inRooms() || !!camps?.inTent) && !hovering);
    rain.update(paused ? 0 : raw * timeScale, env.now.rain, env.now.windX, env.now.windZ, camera.fov, pipeline.renderHeight);
    sound.submerged = player.swimming && !hovering && !drive.driving && !afloat ? Math.min(1, player.swim.strokes.under) : 0;
    player.character.sea(player.waterDepth > 0 && !drive.driving && !boats?.aboard ? SEA + seaRise(p.x, p.z) : null);
    sound.driving += (((drive.driving || !!fly?.inside) && !hovering ? 1 : 0) - sound.driving) * Math.min(1, raw * 4);
    lamps.indoors = sound.indoors;
    lamps.update(p, env.night, camera, pipeline.renderHeight, renderer);
    // the life about you: the traffic as busy as the hour, the people out as the hour wants, the parked cars
    const tl = performance.now();
    _focus.set(focus.x, p.y, focus.z);
    traffic.hour = env.timeOfDay;
    // (its drivers told who's crossing)
    life.warn(traffic.obstacles);
    street?.warn(traffic.obstacles);
    traffic.allRound = phone.ui.camera.active;
    traffic.afoot = !hovering && !hold && !riding;
    // (from so high up that the land's picture lies over all of it, the streets below stand still till it's lower)
    const unseen = aboard && detail.over > 0.999;
    if (!unseen) { traffic.update(animDt, _focus, camera); pool?.update(animDt, _focus.x, _focus.z); }
    const tc2 = performance.now();
    if (!unseen) {
      cabs.room = parkedRigs.room = rigRoom.update(raw, scaler.every / scaler.target, scaler.look.full);
      if (!quality.mobile) carsInFull(cabs.room, parked.options);
      cabs.update(animDt, camera);
    }
    // (recovery trucks at work, fires; in the back of a taxi, the body in its seat and the picture from it, now the car's drawn where it is)
    services?.late(animDt);
    if (services?.riding) {
      phone.pose(player.character, animDt);
      if (!hovering && !photoOn && !arrival.busy) { services.view(raw, phone.shot()); phone.see(camera); lookOut(); }
    }
    const tt = performance.now();
    life.heat = isCool(env.weather) ? 0 : 1;
    life.rain = env.now.rain; life.dust = env.now.dust;
    stoodCars.update(p, animDt);
    // (nobody's to be seen from a plane that's high up or going fast)
    if (hold || (aboard && (fly!.above > 160 || fly!.speed > 70))) life.sleep(); else life.update(animDt, p, camera, env.timeOfDay);
    carried.update(crowd.people);
    const tp = performance.now();
    seasonal.update(focus, paused ? 0 : animDt);
    if (lifeOn && !unseen) { realLife.update(focus, raw); wildlife.update(animDt, _focus, camera); }
    const tr = performance.now();
    if (!unseen) { parkedRigs.update(raw, camera, hovering ? camera.position : p); parked.behindGlass = !!terminal?.inside && !drive.driving; parked.update(camera); trees.update(camera); props.update(camera); }
    flora?.update(camera);
    roadside?.update(camera.position);
    speedCams?.update(animDt, p, !!mapScreen?.open || phone.shown || acts.photo.active);
    flags.update(camera, animDt);
    jets.update(camera, animDt);
    skyLights.update(camera, pipeline.renderHeight);
    camera.updateMatrixWorld();
    firing?.show(camera, world3d && !paused && !arrival.busy && !!fly?.jet, !!fly?.inside);
    viewFrustum.setFromProjectionMatrix(viewMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    if (!unseen) for (const w of crowd.people) w.c.cullTo(phone.ui.camera.active ? null : viewFrustum);
    flyLabels.update(camera, raw, hovering && !mapScreen?.open && !photoOn, terrainAt(camera.position.x, camera.position.z));
    const te = performance.now();
    lifeMs.traffic += (tt - tl - lifeMs.traffic) * 0.1; lifeMs.people += (tp - tt - lifeMs.people) * 0.1; lifeMs.tiles += (te - tp - lifeMs.tiles) * 0.1;
    lifeMs.max = Math.max(lifeMs.max * 0.995, te - tl);
    const peak = lifeMs.peak, decay = (k: keyof typeof peak, v: number) => { peak[k] = Math.max(peak[k] * 0.995, v); };
    decay("traffic", tc2 - tl); decay("cabs", tt - tc2); decay("people", tp - tt); decay("tiles", tr - tp); decay("parked", te - tr);
    if (fly) { const jet = paused ? null : fly.heardJet(camera); sound.jet(jet); sound.plane(paused || jet ? null : fly.heard(camera)); }
    if (boats) sound.boat(paused ? null : boats.heard(camera));
    sound.update(real, camera, env, paused);
    dev?.frame({ dt: animDt, real, fps, physicsMs, paused, driving: drive.driving, device: ctl.device, people: crowd.people.length, capsules: crowd.capsules, bodies: [player.rag, ...crowd.bodies], drawn: { people: 0, ground: { chunks: rw.stats.near, of: rw.stats.near + rw.stats.far, triangles: rw.stats.triangles } } });
    Kit.sendSigns(renderer);
    phone.drawScreen(renderer, scene);
    // (under the map there's nothing to see: the game isn't drawn)
    const dressing = fitting.update(raw);
    if (dressing) { lens.update({ dt: raw, camera, drive, traffic, heat: 0, night: 0, photo: null, away: true }); fitting.render(pipeline); }
    else if (!mapScreen?.open && !arrival.hidden) {
      env.render(real);
      drawCarSky(renderer, quality.mobile);
      // (the flight deck round the eye, drawn by itself over the world; a photo's blur, which goes by the world's depth, isn't for there)
      const indoors = !hovering && fly?.indoors || null;
      lens.update({ dt: raw, camera, drive, traffic, heat: ENV.heat.value, night: ENV.night.value, photo: acts.photoOn ? (indoors ? 0 : acts.photo.blur) : null, away: aloft });
      pipeline.render(scene, camera, indoors);
    }
    acts.photo.afterRender();
    input.endFrame();
    frames++;
    fpsTime += real;
    if (fpsTime >= 0.5) { fps = frames / fpsTime; frames = 0; fpsTime = 0; if (touch) { touch.hz = scaler.target; touch.fps = fps; } }
    scaler.end();
  });
}
