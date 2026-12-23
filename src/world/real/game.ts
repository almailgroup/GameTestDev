/**
 * Real-size Kuwait, as a game (what the game opens; `?fixture=1` for the made-up tiles, `?world=small` for the older quarter-size map): the streamed world
 * (RealWorld) with the sky, the player, the vehicles (B brings one), the camera, the readout, the
 * phone, the soundscape, the mini map and hover mode (O); the city's life (life/RealLife.ts); the
 * landmarks and sites at their real places (sites.ts, RealSites.ts), the map screen (Tab) with its
 * places to go, the viewpoints (the pause menu, P) and the Failaka ferry.
 *
 * In development, `playground.real.goTo(lat, lon)` (or `goToXZ(x, z)`) takes you anywhere: the world
 * streams in round there, and you're put down once the ground's in.
 */
import * as THREE from "three";
import { loadCharacters } from "../../engine/character/assets";
import { Character } from "../../engine/character/Character";
import { peopleAt } from "./streetPeople";
import type { GroundProbe } from "../../engine/animation/FootIK";
import { newSeed, type BodyParams } from "../../engine/character/params";
import { personFor } from "../../engine/character/people/look";
import { playerBody, playerWears, PLAYER_SEED } from "../../engine/character/people/player";
import { FollowCamera } from "../../engine/core/FollowCamera";
import { Input, padName } from "../../engine/core/Input";
import { LAYER_FURNITURE, LAYER_GLASS, PhysicsWorld } from "../../engine/physics/PhysicsWorld";
import { Phone, PHONE_LAYER } from "../../engine/phone/Phone";
import type { RayProbe } from "../../engine/player/Mantle";
import { Player } from "../../engine/player/Player";
import type { Quality } from "../../engine/core/device";
import type { FirstSight } from "../../engine/core/firstSight";
import { CHOICES, type Governor, type GraphicsSetting } from "../../engine/core/graphics";
import { maxSteps, snapStep } from "../../engine/core/pacing";
import type { FramePipeline } from "../../engine/core/pipeline";
import { Soundscape } from "../../engine/audio/Soundscape";
import { Hud } from "../../playground/debug/Hud";
import { PhysicsView } from "../../playground/debug/PhysicsView";
import { load } from "../../playground/settings";
import { createTools } from "../../playground/ui/devtools";
import { createPanel } from "../../playground/ui/panel";
import { Minimap } from "../../playground/ui/Minimap";
import { TouchControls } from "../../playground/ui/touch";
import { createSkyTools } from "../../playground/ui/skytools";
import { FogSetting } from "../env/fogSetting";
import { createSoundTools } from "../../playground/ui/soundtools";
import { Drive } from "../../playground/drive/Drive";
import { Kit } from "../kit/Kit";
import { modelsLoaded } from "../traffic/modelCars";
import { carPool } from "../traffic/carPool";
import { Traffic } from "../traffic/Traffic";
import { ParkedCars } from "../traffic/ParkedCars";
import { TrafficCabs } from "../../playground/drive/TrafficCabs";
import { beamsIn } from "../traffic/vehicleRig";
import { Crowd } from "../../playground/crowd/Crowd";
import { CityLife } from "../../playground/crowd/CityLife";
import { FootMap } from "../../playground/crowd/footmap";
import { Carried } from "../../playground/crowd/Carried";
import { StaticProbe } from "../../engine/vehicle/probe";
import type { Ground } from "../../engine/vehicle/tyres";
import { RealLife } from "./life/RealLife";
import { trafficRoads } from "./life/roads";
import type { Road } from "../traffic/roads";
import type { Environment } from "../env/Environment";
import { HoverCam } from "../kuwait/HoverCam";
import { lampMapFor, NightLights } from "../env/NightLights";
import type { KuwaitMap } from "../kuwait/KuwaitMap";
import { loadRealSource, RealWorld } from "./RealWorld";
import { RealFlora } from "./flora/RealFlora";
import { fetchSource, InlineFlora, WorkerFlora } from "./flora/builder";
import { REAL_BASE } from "./blocks";
import { toLatLon, toWorld, tileKey, tileOf } from "./geo";
import { SEA } from "./ground";
import { RINGS } from "./ring";
import { RealWildlife } from "./wildlife";
import { allSites, footCentre, footprint, polysOverlap, resolve, suppression, type Site } from "./sites";
import { loadRoadsideIndex, roadsideSites } from "./roadside/data";
import { RealRoadside } from "./roadside/RealRoadside";
import { RealInteriors } from "./interiors/RealInteriors";
import { DoorPrompt } from "./interiors/prompt";
import { Visits } from "./interiors/visits";
import { allBays } from "./roadside/stations";
import { pierClear } from "./piers";
import { RealSites } from "./RealSites";
import { WorkerSites } from "./sitesBuilder";
import { onRoads } from "./siteGround";
import { RealInfra } from "./infra/RealInfra";
import { BayCars } from "./bayCars";
import { RoadSkin, siteFloors, tileStreets } from "./roadSkin";
import { airNow } from "../env/airNow";
import { trimServiceRoads } from "./siteStreets";
import { drawSitesMini, KIND_COLOUR, realMapScreen, type MapPlace } from "./realMap";
import { withheld } from "../kuwait/mapPad";
import { buildPlaceNames, landmarkNames, loadMapData } from "./places";
import { FlyLabels } from "../../playground/ui/FlyLabels";
import { realActivityWorld } from "./realActivities";
import { Trees } from "../env/Trees";
import { Props } from "../env/Props";
import { Flags } from "../env/Flags";
import { Jets } from "../env/Jets";
import { SkyLights } from "../env/SkyLights";
import { Ferry } from "../../playground/world/ferry";
import { createActivities, type Activities } from "../../playground/photo/activities";
import type { RealOverview } from "./tiles";
import type { RoadClass, RealTile } from "./types";

const STEP = 1 / 60;
const _dir = new THREE.Vector3(), _wreck = new THREE.Vector3(), _turn = new THREE.Quaternion();

export interface Shared {
  app: HTMLElement;
  stage: HTMLElement;
  status: HTMLElement;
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
  const { app, stage, status, renderer, scene, camera, env, quality, scaler, pipeline, sight, graphics, onLook } = s;
  const params = new URLSearchParams(location.search);
  const [assets, world, mapData] = await Promise.all([loadCharacters(), PhysicsWorld.create(), loadMapData()]);
  const settings = load();
  world.setGravity(settings.gravity);
  status.textContent = "Loading real-size Kuwait…";
  // (the real tiles, or, with ?fixture=1 or before they're built, the made-up ones)
  let source = await loadRealSource(params.get("fixture") === "1").catch(e => { console.warn("real tiles", e); return null; });
  let note = "";
  if (!source) { source = (await loadRealSource(true))!; note = "The real tiles aren't built yet: this is the made-up test world"; }
  const rings = quality.mobile ? RINGS.phone : RINGS.desktop;
  // (the buildings' gate and shop lamps too, lit at night from as far off as their tiles are drawn: they come and go with them)
  const lamps = new NightLights(scene, { range: rings.far, map: lampMapFor(quality.mobile, rings.far) });
  // the landmarks and sites, where they really are (`&sites=0`: none, to compare); the buildings that stood on their ground left out
  const sitesOn = !source.fixture && params.get("sites") !== "0";
  const sites: Site[] = sitesOn ? allSites(source.overview?.roads ?? [], source.index.borders) : [];
  // (the fuel stations and the bus station, where they're mapped: sites too, but not on a landmark's ground)
  const roadsideIndex = sitesOn ? await loadRoadsideIndex() : null;
  if (roadsideIndex) {
    const feet = sites.map(s => footprint(s, 4));
    for (const d of roadsideSites(roadsideIndex)) { const s = resolve(d), f = footprint(s); if (!feet.some(r => polysOverlap(f, r))) sites.push(s); }
  }
  // (the service roads that run on into a landmark cut back to its walls: siteStreets.ts)
  if (sites.length) { const load = source.loadTile.bind(source); source.loadTile = async (i, j) => { const t = await load(i, j); return t && trimServiceRoads(t, sites); }; }
  // the trees, shrubs and small things on every near tile, planted by a worker from the map (`&flora=0`: none, to compare)
  const flora = !source.fixture && params.get("flora") !== "0" ? new RealFlora(scene, renderer, quality.mobile) : null;
  // (what's solid on foot, for the people: a map of everything the physics is given to stand there)
  const foot = new FootMap((x, z) => rw.floorAt(x, z)), solids = foot.tap(world);
  const rw: RealWorld = new RealWorld({
    scene, physics: solids, renderer, mobile: quality.mobile, source, lamps, clearAt: sites.length ? (i, j) => suppression(sites, i, j) : undefined, pierClear: pierClear(sites),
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

  const floorAt = (x: number, z: number) => Math.max(rw.floorAt(x, z), SEA);
  const groundAt: GroundProbe = (x, z, fromY, down) => {
    // (in a building, or by one: its floors, its stairs, its step)
    if (rooms?.openNear(x, z, 2)) { const g = probe.groundY(x, fromY, z, down); return g === null ? null : { y: g, normal: UP }; }
    const y = rw.floorAt(x, z, fromY);
    return fromY >= y && fromY - down <= y ? { y, normal: rw.normalAt(x, z) } : null;
  };
  const UP = new THREE.Vector3(0, 1, 0);
  const senseAt: RayProbe = (from, dir, far) => {
    if (dir.y < -0.9 && rooms?.openNear(from.x, from.z, 2)) { const d = probe.cast(from, dir, far); return d === null ? null : { point: from.clone().addScaledVector(dir, d), normal: UP.clone(), distance: d }; }
    const y = rw.floorAt(from.x, from.z, from.y);
    if (dir.y > -1e-6 || from.y < y) return null;
    const t = (y - from.y) / dir.y;
    return t <= far ? { point: from.clone().addScaledVector(dir, t), normal: UP.clone(), distance: t } : null;
  };

  /** stream round (x, z) until it's in (rendering as it comes, so the page shows something) */
  const streamIn = async (x: number, z: number, what: string) => {
    const t0 = performance.now();
    let done = false;
    void rw.ready(x, z).then(() => { done = true; });
    while (!done) {
      rw.update({ x, z }, camera, 1 / 60, [{ x, z }]);
      status.textContent = `${what} · ${rw.stats.near} tiles near, ${rw.stats.far} far, ${rw.stats.pending} in the works, ${rw.stats.patches} physics patches`;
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
  const loadMs = await streamIn(sx, sz, "Streaming Kuwait round the Kuwait Towers");
  const home = placeAt(sx, sz);
  console.info(`real world: spawn ready in ${loadMs.toFixed(0)} ms`, { ...rw.stats });

  const playerSeed = PLAYER_SEED;
  const playerParams = (seed: number): BodyParams => playerBody(playerWears(), seed, !!assets.mannequin);
  const player = new Player(assets, world, playerParams(playerSeed), home.at, home.heading);
  player.tuning = settings.move;
  player.sense = senseAt;
  player.feet = settings.feet;
  player.reflexes = settings.reflexes;
  player.stand.weight = 1;
  scene.add(player.character.root);

  // the city's life (life/RealLife.ts hands each system a tile's share as it comes near): the
  // traffic, the people and the places they gather, the parked cars, the traffic lights, the street lamps
  // (`&life=0`: none of it, to compare)
  const lifeOn = params.get("life") !== "0";
  const traffic = new Traffic(scene, [], { world, max: quality.traffic });
  // (the people's: the ground and buildings, not the drawn streets' own surfaces, there only round the cars; the pavements' tops are `pavedY`'s)
  const probe = new StaticProbe(world, true);
  // the streets as they're drawn, for the cars' wheels to stand on
  const skin = new RoadSkin(world, tileStreets((i, j) => rw.streetsOf(i, j)));
  /** and the built sites' floors (a fuel station's slab), once there are sites */
  let floors: RoadSkin | null = null;
  /** the drawn ground's height at (x, z) about `y`: a street's surface, a deck, or the bare ground */
  const standAt = (x: number, z: number, y: number): number | null => {
    if (rw.groundDetail(x, z) < 2 || !skin.known(x, z)) return null;
    const g = rw.floorAt(x, z, y + 0.6), t = skin.top(x, z, y + 0.6);
    return t && t.y > g - 0.4 ? Math.max(t.y, g) : g;
  };
  /** or a floor the physics has over that (a fuel station's slab): not for the streets' parked cars, which would find their own boxes */
  const standOnFloor = (x: number, z: number, y: number): number | null => {
    const g = standAt(x, z, y);
    if (g === null || (floors && !floors.known(x, z))) return null;
    return Math.max(g, probe.groundY(x, y + 0.4, z, 0.8) ?? -Infinity, floors?.top(x, z, y + 0.4)?.y ?? -Infinity);
  };
  const underWheel = (x: number, y: number, z: number): Ground => {
    const t = skin.top(x, z, y + 0.25);
    if (t && t.y > y - 0.25) return t.ground;
    const f = floors?.top(x, z, y + 0.25);
    return f && f.y > y - 0.25 ? f.ground : rw.groundKind(x, z);
  };
  const UPN = new THREE.Vector3(0, 1, 0);
  let realLife: RealLife | null = null;
  /** what's underfoot for the people: the physics' ground and buildings, the raised pavements over it */
  const peopleGround: GroundProbe = (x, z, fromY, down) => {
    let y = probe.groundY(x, fromY, z, down);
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
  const rooms = !source.fixture && params.get("rooms") !== "0" ? new RealInteriors({ scene, lamps, world: rw, physics: world, mobile: quality.mobile, furnitureLayer: LAYER_FURNITURE, glassLayer: LAYER_GLASS, compile: o => renderer.compileAsync(o, camera, scene) }) : null;
  const crowd = new Crowd(scene, assets, world);
  // (fewer robes that move by themselves on a phone)
  if (quality.mobile) Character.robes = 2;
  /** whoever's on their way through a doorway: the shops' doors open for them, and none shuts on them; and you, down on the floor: your head and your feet, wherever your middle is */
  const byDoors: THREE.Vector3[] = [];
  const atDoors = (): THREE.Vector3[] => { byDoors.length = 0; for (const w of crowd.people) if (w.ghost && !w.away) byDoors.push(w.c.root.position); if (player.active) LIMBS.forEach((b, k) => { const q = player.character.bone(b); if (q) byDoors.push(q.getWorldPosition(_limb[k]!)); }); return byDoors; };
  const LIMBS = ["Head", "foot_l", "foot_r"] as const, _limb = LIMBS.map(() => new THREE.Vector3());
  crowd.ground = peopleGround;
  crowd.reflexes = settings.reflexes;
  crowd.whereAt = peopleAt(rw, sites, () => env.weather === "winter");
  crowd.fill(lifeOn ? quality.crowd : 0, 1);
  const life = new CityLife(crowd, {
    ground: peopleGround, sense: peopleSense, sight: peopleSight, floor: (x, z) => rw.floorAt(x, z), traffic, foot, known: (x, z) => rw.isLoaded(x, z),
    // (in at the buildings' real doors, and about in the ones that are open)
    indoors: rooms ? new Visits(rooms, (ax, az, bx, bz) => foot.way(ax, az, bx, bz, 0.25), () => crowd.now) : null,
    land: (x, z) => rw.coastAt(x, z) > 1.5, paved: (x, z) => !!realLife?.paved(x, z),
  });
  // (the bags, cups and phones in their hands)
  const carried = new Carried(scene, quality.crowd + 8);
  realLife = new RealLife({ scene, world: rw, traffic, life, foot, lamps, mobile: quality.mobile });
  const parked = new ParkedCars(scene, { range: quality.lod[0], nearMax: quality.mobile ? 4 : 12 });
  parked.standOn = s => (s.ground ? standAt : null);
  // the landmarks' and sites' trees, props, flags and the towers' lights against the night sky (as the small world draws them)
  const trees = new Trees(scene, quality.treesNear, quality.treesFar);
  const props = new Props(scene, quality.mobile ? 0.55 : 1, !quality.mobile);
  const flags = new Flags(scene, settings.flag, quality.mobile ? { range: 140, max: 40 } : { range: 240, max: 160 });
  const jets = new Jets(scene);
  // (fewer cars out and detail not so far, where the game can't keep up with the screen)
  onLook(q => { traffic.share = q.traffic / quality.traffic; parked.options.range = q.lod[0]; trees.near = q.treesNear; trees.far = q.treesFar; });
  const skyLights = new SkyLights(scene, { sparkle: quality.mobile ? 0.35 : 1 });
  // the road signs, the speed cameras and the flagpoles on the near tiles (`&signs=0`: none, to compare)
  const roadside = !source.fixture && params.get("signs") !== "0" ? new RealRoadside({ scene, world: rw, index: roadsideIndex, sites, physics: solids, mobile: quality.mobile }) : null;
  const realSites = new RealSites({
    scene, physics: solids, lamps, people: life as unknown as ConstructorParameters<typeof RealSites>[0]["people"],
    world: { heightAt: (x, z) => rw.heightAt(x, z), coastAt: (x, z) => rw.coastAt(x, z), groundDetail: (x, z) => rw.groundDetail(x, z), onRoad: (x, z, r) => onRoads(rw.nearRoads(), x, z, r), siteGround: (g, r) => rw.siteGround(g, r) },
    near: quality.mobile ? 650 : 900, mid: quality.mobile ? 1600 : 2400,
    builder: sites.length && typeof Worker !== "undefined" ? new WorkerSites(source.grid, source.index) : null, uploads: rw.uploads,
  }, sites);
  floors = new RoadSkin(world, siteFloors(realSites));
  // the outskirts' power lines, substations, oil fields, pipelines and farms (`&infra=0`: none, to compare)
  const infra = !source.fixture && params.get("infra") !== "0"
    ? new RealInfra({ scene, physics: solids, mobile: quality.mobile, sites, world: { heightAt: (x, z) => rw.heightAt(x, z), groundDetail: (x, z) => rw.groundDetail(x, z) } })
    : null;
  // the catalog's vehicles at the fuel stations' pumps and bays, the bus station's, and the outskirts' farms' and lorry bays
  const bayCars = new BayCars(sites, { sites: realSites, spots: infra, ground: rw, solids });
  // the camels, sheep and sea birds where the real ones are
  const wildlife = new RealWildlife({ scene, sites, world: rw, mobile: quality.mobile });
  const cabs = new TrafficCabs({ scene, traffic, assets, crowd, phone: quality.mobile, winter: () => env.weather === "winter" });
  // (the vehicles' models, the catalog's: in the traffic, parked about, and by the start, each once its model's in)
  // (the streets round you filled as soon as there are cars to fill them with)
  void modelsLoaded().then(() => traffic?.refill());
  const viewFrustum = new THREE.Frustum(), viewMatrix = new THREE.Matrix4();
  /** what the life costs a frame, ms (smoothed; `max` the worst lately) */
  const lifeMs = { traffic: 0, people: 0, crowd: 0, tiles: 0, max: 0, peak: { traffic: 0, cabs: 0, people: 0, tiles: 0, parked: 0, crowd: 0 } };

  const input = new Input(renderer.domElement);
  const follow = new FollowCamera(camera, settings.camera);
  follow.snapBehind(player.character.root.position, home.heading, player.params.height / 100);
  const hud = new Hud(stage);
  const roads = overviewRoads(rw.overview);
  const minimap = new Minimap(stage, roads);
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
  const touch = quality.mobile ? new TouchControls(stage, input, () => document.body.classList.toggle("show-panel")) : null;
  if (touch) input.touchFirst();
  const urbanAt = (x: number, z: number) => {
    const [i, j] = tileOf(x, z), n = rw.index.tiles.find(t => t[0] === i && t[1] === j)?.[3] ?? 0;
    return Math.min(1, n / 60);
  };
  const urbanCache = new Map<string, number>();
  const sound = new Soundscape({
    roads, floorAt, coastAt: (x, z) => rw.coastAt(x, z),
    urbanAt: (x, z) => { const [i, j] = tileOf(x, z), k = tileKey(i, j); let u = urbanCache.get(k); if (u === undefined) urbanCache.set(k, u = urbanAt(x, z)); return u; },
  });
  sound.onToggle = on => hud.toast(on ? "Sound on" : "Sound off");
  // the fog, on or off (J, the pause menu, the panel), kept between visits
  const fog = new FogSetting(env);
  fog.onChange = on => hud.toast(on ? "Fog on" : "Fog off");
  graphics.onChange = c => { scaler.hold(graphics.place); hud.toast(`Graphics: ${CHOICES[c]}`); };
  if (touch) sound.button(touch.addTop("", "Sound", () => sound.toggle()));
  const physicsView = new PhysicsView(scene);
  const phone = new Phone(scene, stage);
  phone.renderer = renderer;
  phone.ui.hour = () => env.timeOfDay;
  // (the lights there will be, before any shader's made: they're in all of them)
  beamsIn(scene);
  phone.warm(scene, camera, player.character);
  camera.layers.enable(PHONE_LAYER);

  // the stats of the streaming, in the corner (with the readout, when it's ticked in the side panel:
  // it's for whoever works on the game, and covers the mini map and half a phone's screen)
  const readout = document.createElement("div");
  readout.className = "real-stats";
  readout.hidden = true;
  hud.visible = false;
  Object.assign(readout.style, { position: "absolute", left: "8px", bottom: "8px", font: "11px/1.35 system-ui, sans-serif", color: "#fff", background: "rgba(0,0,0,0.45)", padding: "4px 7px", borderRadius: "5px", pointerEvents: "none", whiteSpace: "pre", zIndex: "5" });
  // (on a phone, up top: the stick and the mini map take the bottom corners)
  if (quality.mobile) Object.assign(readout.style, { bottom: "", top: "52px", font: "10px/1.3 system-ui, sans-serif" });
  stage.append(readout);

  let timeScale = 1, stepOnce = false;
  /** a teleport in progress: the world streams round there until the ground's in */
  let hold: { x: number; z: number } | null = null;
  const teleport = async (x: number, z: number, name?: string, exact: { heading: number } | null = null, face: readonly [number, number] | null = null): Promise<void> => {
    hold = { x, z };
    drive.abandon();
    ferry?.abandon();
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
  const tools = createTools(PLACES.map((p, i) => ({ name: p.name, key: String(i + 1) })), settings, {
    goTo, resetProps: () => {}, pause: () => {}, step: () => { stepOnce = true; }, timeScale: v => { timeScale = v; },
    physicsView: on => { physicsView.visible = on; }, relaxed: on => { player.style = on ? "Relaxed" : "Neutral"; },
    readout: on => { hud.visible = on; readout.hidden = !on; }, changed: () => world.setGravity(settings.gravity),
    trip: () => player.trip(), ball: () => {}, clearBalls: () => {},
  }, false);
  const clips = [...assets.clips.keys()].filter(n => n !== "A_TPose").sort();
  let seed = playerSeed;
  const panel = createPanel(app, clips, {
    change: p => player.apply(p),
    randomise: () => { seed = newSeed(); player.apply({ ...personFor(seed), mannequin: player.params.mannequin }); panel.show(player.character.params, "You", true); },
    clip: name => { player.override = name; },
    crowd: () => {}, newCrowd: () => {}, lineUp: () => {}, backToYou: () => {},
  }, [createSkyTools(env, fog), createSoundTools(sound), ...tools.sections]);
  panel.show(player.character.params, "You", true);

  // hover mode (O): a free camera over the map; the map it flies over is the streamed world
  const mapLike = {
    info: { x0: -1e6, z0: -1e6, sea: SEA }, size: 2e6,
    heightAt: (x: number, z: number) => rw.floorAt(x, z), coastAt: (x: number, z: number) => rw.coastAt(x, z), abroadAt: (x: number, z: number) => rw.abroadAt(x, z),
  } as unknown as KuwaitMap;
  const hover = new HoverCam(mapLike);
  const toggleHover = () => {
    if (hover.active) { hover.stop(); hud.toast("Hover mode off"); return; }
    if (phone.out || phone.shown) phone.drop();
    hover.start(camera);
    hud.toast("Hover mode: WASD fly · Space/E up · C/Q down · Shift faster · wheel speed · L place names · Enter land here · O end");
  };
  // the place names floating over the map while you fly (L hides them): the cities, towns, suburbs, islands and landmarks
  const placeNames = mapData && !source.fixture ? buildPlaceNames(mapData.places, { abroadAt: (x, z) => rw.abroadAt(x, z) }) : [];
  const names = [...placeNames, ...landmarkNames(sites, KIND_COLOUR, placeNames)];
  const terrainAt = (x: number, z: number) => Math.max(SEA, source!.grid.heightAt(x, z));
  const flyLabels = new FlyLabels(stage, names, terrainAt, { mobile: quality.mobile });
  // (by the start, the Cybertruck and the full-size SUVs in a row, as in the small world: kept off the roads round it)
  const startRoads = [...rw.nearTiles()].flatMap(t => trafficRoads(t).roads);
  const drive = new Drive({
    scene, world, stage, camera, input, player, follow, toast: t => hud.toast(t), traffic, crowd, jack: cabs,
    spots: [{ name: PLACES[0]!.name, at: home.at.clone(), heading: home.heading }], roads: startRoads,
    camps: sites.filter(s => s.build === "camp").map(s => { const [x, z] = footCentre(s); return { x, z }; }),
    floorAt, cityAt: (x, z) => urbanAt(x, z) > 0.4, night: () => env.night, seaAt: () => SEA,
    ground: underWheel, standAt: standOnFloor, mobile: quality.mobile, weather: () => airNow(env),
    tyres: (dt, h, wet) => sound.tyres(dt, h, wet),
    horn: (on, x, z, pitch, dt) => sound.horn(on, x, z, pitch, dt), tick: tock => sound.tick(tock),
  });
  // crashes: their thump and crunch, and a horn after (a hard knock to your own car shakes the view too: Drive)
  drive.onImpact = (dv, at) => sound.play("impact", at.x, at.z, dv);
  traffic.onCrash = e => sound.play("impact", e.x, e.z, e.knock);
  traffic.onHorn = (x, z, secs) => sound.play("horn", x, z, 1, secs);
  // your own horn and flashed headlamps: a driver dawdling ahead gets going, or moves over
  drive.onHorn = (x, z, yaw, y) => traffic.heardHorn(x, z, yaw, y);
  drive.onFlash = (x, z, yaw, y) => traffic.sawFlash(x, z, yaw, y);
  // an SUV beside you to start with (once the vehicles' models are in)
  void modelsLoaded().then(() => drive.summon("suv"));
  // (the models in play: one that's left keeps its shapes while any of these has a car of it about)
  const pool = carPool();
  pool?.users.push(traffic, parked, drive);

  // the Failaka ferry: a boat waiting at each end (Ras Salmiya, Failaka's pier), boarded at the pier's end (E, or Y)
  const piers = [...realSites.piers.values()];
  const doorPrompt = rooms ? new DoorPrompt(stage) : null;
  const ferry = piers.length === 2 ? new Ferry({ scene, world, stage, input, player, follow, toast: t => hud.toast(t), seaAt: () => SEA, cruise: 30 }, [piers.find(p => p.name === "Ras Salmiya")!, piers.find(p => p.name === "Failaka")!]) : null;

  // the map screen (Tab, or View): the country, its roads, the sites marked, and the places to go
  const go = (p: MapPlace) => { const [x, z] = [p.x, p.z]; void teleport(x, z, p.name, p.exact ? { heading: p.heading } : null, p.site ? footCentre(p.site) : null); };
  const T = source.index.terrain;
  const map = sites.length ? realMapScreen({
    stage, sites, overview: rw.overview, borders: source.index.borders,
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
  if (sites.length) minimap.overlay = (g, x, z, reach, px) => drawSitesMini(g, sites, x, z, reach, px);

  // the viewpoints and photo mode, in the pause menu (P)
  let acts: Activities | null = null;
  if (sites.length) {
    const aw = realActivityWorld(sites, (x, z) => source!.grid.heightAt(x, z));
    acts = createActivities({
      scene, stage, camera, renderer, env, input, toast: t => hud.toast(t), tools, drive, player, follow, floorAt, leave: () => ferry?.abandon(),
      terrainAt: (x, z) => source!.grid.heightAt(x, z), dry: (x, z) => source!.grid.heightAt(x, z) > 0.3 && !rw.abroadAt(x, z),
      sites: aw.sites, marks: aw.marks, viewpointWorld: aw.viewpointWorld, options: [
        { name: "Graphics", state: () => CHOICES[graphics.choice], toggle: () => graphics.toggle() },
        { name: "Fog", state: () => (fog.on ? "on" : "off"), toggle: () => fog.toggle() },
      ],
      busy: () => !!mapScreen?.open || hover.active || phone.out || phone.shown,
    });
  }

  const realApi = {
    world: rw,
    life: realLife, traffic, crowd, people: life, foot, parked, cabs, costs: lifeMs,
    goTo: (lat: number, lon: number) => { const [x, z] = toWorld(lat, lon); return teleport(x, z); },
    goToXZ: (x: number, z: number) => teleport(x, z),
    places: PLACES,
    /** the buildings' insides: the doors near a point, places to stand and sit in the open ones (docs/interiors.md) */
    rooms,
    sites: realSites, infra, map: mapScreen, mapPlaces: map?.places ?? [], ferry, trees, props, flags, skyLights, acts,
    /** the road signs and flagpoles; the fuel stations' and the bus station's bays, for the vehicles to park in */
    roadside, bays: allBays(sites), bayCars, skin, floors, standAt, underWheel,
    /** go to a site (by id) as the map screen would */
    goToSite: (id: string) => { const p = map?.places.find(q => q.site?.id === id); if (p) go(p); return !!p; },
  };
  if (import.meta.env.DEV) Object.assign(window, { playground: { flora, env, fog, phone, input, player, world, follow, camera, hover, flyLabels, drive, settings, tools, minimap, sound, real: realApi, rw, goTo, traffic, crowd, life, realLife, wildlife, parked, cabs, lamps, floorAt, carPool: pool, slowMo: (v: number) => { timeScale = v; } } });
  input.onPad = (name, on) => hud.toast(on ? `${name} connected` : `${name} disconnected`);
  for (const p of navigator.getGamepads?.() ?? []) if (p?.connected) hud.toast(`${padName(p.id)} found: press any button`);
  if (note) hud.toast(note);

  const WORLD_FLOOR = -80;
  const safe = { at: home.at.clone(), heading: home.heading };
  void sight.settled().then(() => status.remove());
  const timer = new THREE.Timer();
  let acc = 0, frames = 0, fpsTime = 0, fps = 60, physicsMs = 0, statsWait = 0, waiting = 0, sitesMs = 0, sitesMax = 0;
  const _focus = new THREE.Vector3(), _ahead = new THREE.Vector3(), _barge = new THREE.Vector3();
  /** what the physics is kept round, this frame: you, the vehicles moving */
  const bodies: { x: number; z: number }[] = [];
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
    acts?.early(raw);
    const menuWas = hover.active || phone.out || !!mapScreen?.open;
    if (!phone.out && (input.tapped("KeyO") || (mapScreen?.open && input.padTapped("Y")) || (hover.active && (input.tapped("Escape") || input.padTapped("B"))))) { if (mapScreen?.open) mapScreen.toggle(); toggleHover(); }
    if (hover.active && input.tapped("KeyL")) { flyLabels.enabled = !flyLabels.enabled; hud.toast(flyLabels.enabled ? "Place names on" : "Place names off"); }
    if (hover.active && (input.tapped("Enter") || input.tapped("NumpadEnter") || input.padTapped("A"))) {
      const at = hover.landing();
      if (at) { hover.stop(); void teleport(at.x, at.z, "here"); hud.toast("Landing"); }
      else hud.toast("You can't land there (sea, or over the border)");
    }
    // the map screen: open and close it; while it's open the game waits and the controls are the map's
    if (mapScreen) {
      const c = drive.at;
      mapScreen.you = { x: c?.x ?? player.character.root.position.x, z: c?.z ?? player.character.root.position.z, heading: player.move.heading };
      if (mapScreen.dest && minimap.destination === null) mapScreen.dest = null;
      if (!hover.active && !acts?.photoOn && (mapScreen.open || !phone.out) && (input.tapped("Tab") || input.padTapped("View"))) mapScreen.toggle();
      if (mapScreen.open) mapScreen.control(input);
    }
    const paused = tools.paused || !!mapScreen?.open;
    if (!phone.out && !paused && !hover.active && !drive.driving && !player.active && player.gettingUp <= 0 && (input.tapped("KeyM") || input.padTapped("Up"))) phone.takeOut();
    else if (phone.out && input.tapped("KeyM")) phone.putAway();
    if (player.active && (phone.out || phone.shown)) phone.drop();
    input.phoneMode = phone.out;
    stage.classList.toggle("phone-up", phone.shown);
    if (phone.out) { const nav = input.nav(raw); if (phone.ready) { if (nav.dx || nav.dy || nav.select) phone.ui.highlight = true; phone.ui.nav(nav); } }
    const hovering = hover.active;
    const photoOn = !!acts?.photoOn;
    const game = input.gameplay && !phone.out && !hovering && !menuWas && !photoOn;
    const pad = (b: Parameters<typeof input.padTapped>[0]) => game && input.padTapped(b);
    const world3d = !hovering && !phone.out && !mapScreen?.open && !photoOn;
    const riding = !!ferry?.riding;
    // (facing a door within reach, the button's the door's: turn to the car parked by it for the car)
    const atDoor = !!rooms?.prompt && !drive.driving && !drive.boarding;
    drive.update(raw, game && !paused && !hold && !riding, phone.out || phone.shown, rooms?.inside && !drive.driving && !drive.boarding ? "inside" : atDoor ? "door" : null);
    ferry?.update(raw * (paused ? 0 : timeScale), game && !paused && !drive.driving && !hold, drive.prompting || drive.driving || phone.out || phone.shown);
    // the doors (and the lifts) to hand: E, Y or the button
    const byDoor = atDoor && !drive.prompting && !riding && !ferry?.prompting && game && !paused && !hold;
    if (byDoor && (input.tapped("KeyE") || input.padTapped("Y"))) rooms!.act(player.character.root.position);
    if (world3d && input.tapped("KeyR")) goTo(0);
    if (world3d) PLACES.forEach((_, i) => { if (input.tapped(`Digit${i + 1}`)) goTo(i); });
    if (input.tapped("KeyV") || (pad("Down") && !drive.driving)) tools.togglePhysicsView();
    if (world3d && (input.tapped("KeyP") || pad("Menu"))) tools.setPaused(!tools.paused);
    if (world3d && input.tapped("Period")) { if (!tools.paused) tools.setPaused(true); stepOnce = true; }
    if (input.tapped("KeyH")) hud.toggleHelp();
    if (input.tapped("KeyJ")) fog.toggle();
    if (world3d && (input.tapped("KeyG") || pad("B")) && !paused && !drive.driving && !riding) player.trip();
    if (pad("RS") && !drive.driving) follow.snapBehind(player.character.root.position, player.character.root.rotation.y, player.params.height / 100);

    const ctl = input.read(raw);
    if (mapScreen?.open) withheld(ctl);
    if (photoOn) {
      acts!.photo.update(raw, ctl);
      if (!drive.driving) player.control({ x: 0, z: 0, mode: "walk", jump: false, aim: false, aimYaw: player.move.heading });
    } else if (hovering) {
      hover.update(raw, ctl, input);
      player.control({ x: 0, z: 0, mode: "walk", jump: false, aim: false, aimYaw: player.move.heading });
    } else if (!drive.steer(ctl, paused || !game)) {
      follow.turn(ctl.lookX, ctl.lookY);
      follow.zoomBy(ctl.zoom);
      follow.aim = ctl.aim;
      const { fx, fz, rx, rz } = follow.basis();
      player.control({
        x: fx * ctl.moveY + rx * ctl.moveX, z: fz * ctl.moveY + rz * ctl.moveX,
        mode: ctl.dash ? "dash" : ctl.sprint ? "sprint" : "walk", jump: ctl.jump && !paused && !menuWas, aim: ctl.aim > 0.3, aimYaw: Math.atan2(fx, fz),
      });
      player.aimPitch = -(follow.pitch - 0.22);
      if (ctl.punch && !paused) player.attack();
      if (ctl.crouch && !paused) player.toggleCrouch();
    }
    hud.setDevice(ctl.device, input.mouseLook, drive.driving);
    // (with the on-screen controls there it's their button, whatever was touched last)
    doorPrompt?.show(byDoor ? rooms!.prompt : null, touch && ctl.device !== "controller" ? "touch" : ctl.device);
    const pp = player.character.root.position, car = drive.at;
    {
      camera.getWorldDirection(_dir);
      const sp = drive.driving ? Math.abs(drive.status?.speed ?? 0) : Math.hypot(player.move.vx, player.move.vz);
      minimap.el.classList.toggle("above-wheel", drive.driving);
      minimap.update(real, car?.x ?? pp.x, car?.z ?? pp.z, Math.atan2(_dir.x, _dir.z), sp, !hover.active && !phone.out && !mapScreen?.open && !photoOn);
    }
    touch?.update({ driving: drive.driving, prompting: drive.prompting || !!ferry?.prompting, action: byDoor ? rooms!.prompt : null, phone: phone.out, map: !!mapScreen?.open, hover: hover.active, paused: tools.paused, photo: photoOn });
    if (!mapScreen?.open) scaler.update(real);

    // the world streams round where you are (the car you drive, the hover camera, a teleport's
    // destination), and keeps the physics' ground under you and every moving vehicle
    // (high over the map, ahead of the camera: what it looks out over is drawn, not what's behind it)
    const focus = hold ?? (hovering ? hoverFocus() : car ?? pp);
    bodies.length = 0;
    bodies.push(pp);
    drive.moving(bodies);
    if (hold) bodies.push(hold);
    rw.update(focus, camera, raw, bodies);
    // (the drawn streets for wheels: round the player, the cars moving, and the wrecks near)
    for (const c of traffic.crashedNear) { c.read(_wreck, _turn); bodies.push({ x: _wreck.x, z: _wreck.z }); }
    skin.update(bodies, quality.mobile ? 1 : 2);
    floors?.update(bodies, 1, 1);
    // the landmarks and sites round there (the skyline from everywhere), their physics by you and the vehicles
    const ts = performance.now();
    realSites.update(focus, bodies, camera.position);
    sitesMs = performance.now() - ts;
    infra?.update(focus, camera, bodies, pipeline.renderHeight);
    bayCars.update(raw, focus.x, focus.z);
    rooms?.update(raw, pp, { x: Math.sin(player.move.heading), z: Math.cos(player.move.heading) }, !drive.driving && !riding && !hold, env.night, atDoors(), drive.near(pp, 40));
    sitesMax = Math.max(sitesMax * 0.995, sitesMs);

    // fixed physics steps (none while the ground under you, or the car you drive, isn't in yet)
    const grounded = rw.physics.solid(pp.x, pp.z) && (!car || rw.physics.solid(car.x, car.z)) && !rooms?.waiting;
    waiting = grounded ? 0 : waiting + raw;
    const dt = paused ? (stepOnce ? STEP : 0) : grounded ? raw * timeScale : 0;
    let steps = 0;
    if (paused) steps = stepOnce ? 1 : 0;
    else { acc += dt; steps = Math.min(maxSteps(scaler.period), Math.floor(acc / STEP)); acc -= steps * STEP; if (acc > STEP) acc = STEP; }
    stepOnce = false;
    const animDt = paused ? steps * STEP : dt;
    // running into people knocks them about
    if (!player.active && !paused && !drive.driving) crowd.barge(pp, _barge.set(player.move.vx, 0, player.move.vz), player.character.mass, player.body.size.radius);
    crowd.avoid.copy(pp);
    crowd.gravity = settings.gravity;
    const tc = performance.now();
    crowd.update(animDt, camera);
    lifeMs.crowd += (performance.now() - tc - lifeMs.crowd) * 0.1;
    lifeMs.peak.crowd = Math.max(lifeMs.peak.crowd * 0.995, performance.now() - tc);
    const t0 = performance.now();
    crowd.syncBodies(steps * STEP);
    for (let i = 0; i < steps; i++) {
      if (!drive.driving && !riding) player.fixedStep(STEP);
      drive.fixedStep(STEP);
      rooms?.fixedStep(STEP);
      world.step(STEP);
      crowd.physicsStep(STEP);
    }
    physicsMs += (performance.now() - t0 - physicsMs) * 0.1;
    const alpha = paused ? 1 : acc / STEP;
    // (on the ferry, the boat poses the player)
    ferry?.pose(animDt);
    if (!drive.driving && !ferry?.riding) player.frame(animDt, alpha, groundAt);
    drive.frame(animDt, alpha);
    crowd.draw(alpha);
    const p = player.character.root.position;
    if (drive.driving || hold || ferry?.riding) { /* (the vehicle, or the ferry, keeps itself on the map; a teleport's on its way) */ }
    else if (!player.active && player.body.ground === "ground" && p.y > WORLD_FLOOR + 20) { safe.at.copy(p); safe.heading = player.move.heading; }
    else if (p.y < WORLD_FLOOR || !Number.isFinite(p.y) || (grounded && p.y < rw.heightAt(p.x, p.z) - 3 && !player.active)) {
      player.respawn(safe.at, safe.heading);
      follow.snapBehind(safe.at, safe.heading, player.params.height / 100);
      hud.toast("Back on solid ground");
    }
    // (in a wall indoors, for a second: back to where you last stood clear)
    if (rooms && !drive.driving && !hold && !ferry?.riding && !player.active && !paused) {
      const q = rooms.stuck(raw, p, (x, y, z) => probe.boxHits({ x, y, z }, 0.08, 0.5, 0.08, 0));
      if (q) player.respawn(new THREE.Vector3(q.x, q.y + 0.05, q.z), player.move.heading);
    }
    phone.pose(player.character, animDt);
    follow.focus = phone.shot();
    follow.down = player.action === "physical" || player.action === "getup" ? 1 : 0;
    // (indoors, and by an opened building, the camera keeps to the room: close in over the shoulder)
    follow.indoors = rooms?.inside && !drive.driving ? 1 : 0;
    follow.probe = rooms?.openNear(p.x, p.z, 4) && !drive.driving ? (from, dir, far) => probe.cast(from, dir, far) : null;
    if (!drive.view(raw)) follow.update(raw, p, player.params.height / 100, [], follow.indoors ? undefined : floorAt);
    // (the camera right behind their head in a tight room: they'd fill the view)
    if (!drive.driving && !drive.boarding) player.character.root.visible = !(follow.close > 0.5 && follow.focusK === 0) || hovering || photoOn;
    sound.indoors += ((rooms?.inside && !hovering ? 1 : 0) - sound.indoors) * Math.min(1, raw * 4);
    if (hovering) hover.apply(camera);
    acts?.photo.apply(camera);
    const alt = hovering ? Math.max(0, camera.position.y - floorAt(camera.position.x, camera.position.z)) : 0;
    const near = THREE.MathUtils.clamp(alt * 0.02, nearBase, 10);
    if (Math.abs(camera.near - near) > 0.05 * near) { camera.near = near; camera.updateProjectionMatrix(); }
    phone.pin(camera);
    env.update(paused ? 0 : raw * timeScale, p, clearDay, edge, focus);
    lamps.indoors = sound.indoors;
    lamps.update(p, env.night, camera, pipeline.renderHeight, renderer);
    // the life about you: the traffic as busy as the hour, the people out as the hour wants, the parked cars
    const tl = performance.now();
    _focus.set(focus.x, p.y, focus.z);
    traffic.hour = env.timeOfDay;
    // (its drivers told who's crossing)
    life.warn(traffic.obstacles);
    traffic.allRound = phone.ui.camera.active;
    traffic.update(animDt, _focus, camera);
    pool?.update(animDt, _focus.x, _focus.z);
    const tc2 = performance.now();
    cabs.update(animDt, camera);
    const tt = performance.now();
    life.heat = env.weather === "winter" ? 0 : 1;
    if (hold) life.sleep(); else life.update(animDt, p, camera, env.timeOfDay);
    carried.update(crowd.people);
    const tp = performance.now();
    if (lifeOn) { realLife.update(focus, raw); wildlife.update(animDt, _focus, camera); }
    const tr = performance.now();
    parked.update(camera);
    trees.update(camera);
    props.update(camera);
    flora?.update(camera);
    roadside?.update(camera.position);
    flags.update(camera, animDt);
    jets.update(camera, animDt);
    skyLights.update(camera, pipeline.renderHeight);
    camera.updateMatrixWorld();
    viewFrustum.setFromProjectionMatrix(viewMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const w of crowd.people) w.c.cullTo(phone.ui.camera.active ? null : viewFrustum);
    flyLabels.update(camera, raw, hovering && !mapScreen?.open && !photoOn, terrainAt(camera.position.x, camera.position.z));
    const te = performance.now();
    lifeMs.traffic += (tt - tl - lifeMs.traffic) * 0.1; lifeMs.people += (tp - tt - lifeMs.people) * 0.1; lifeMs.tiles += (te - tp - lifeMs.tiles) * 0.1;
    lifeMs.max = Math.max(lifeMs.max * 0.995, te - tl);
    const peak = lifeMs.peak, decay = (k: keyof typeof peak, v: number) => { peak[k] = Math.max(peak[k] * 0.995, v); };
    decay("traffic", tc2 - tl); decay("cabs", tt - tc2); decay("people", tp - tt); decay("tiles", tr - tp); decay("parked", te - tr);
    sound.update(real, camera, env, paused);
    physicsView.update(player, crowd.capsules, [player.rag, ...crowd.bodies]);
    hud.update(animDt, player, fps, physicsMs, crowd.people.length, paused, { people: 0, ground: { chunks: rw.stats.near, of: rw.stats.near + rw.stats.far, triangles: rw.stats.triangles } });
    statsWait -= real;
    if (statsWait <= 0) {
      statsWait = 0.5;
      const st = rw.stats, info = renderer.info.render, [lat, lon] = toLatLon(p.x, p.z), ls = realLife.stats;
      readout.textContent = `Real Kuwait${source!.fixture ? " (made-up tiles)" : ""} · ${lat.toFixed(4)}, ${lon.toFixed(4)}${waiting > 0.2 ? " · waiting for the ground" : ""}\n` +
        `tiles ${st.near} near, ${st.far} far · ${st.pending} building · ${st.fetching} loading · ground ${Math.round(st.triangles / 1000)}k tris · frame ${Math.round(info.triangles / 1000)}k tris, ${info.calls} draws\n` +
        `worker ${st.workerMs.toFixed(0)} ms/tile (max ${st.workerMaxMs.toFixed(0)}) · streets ${st.streetsMs.toFixed(1)} ms (max ${st.streetsMaxMs.toFixed(1)}) · world ${st.frameMs.toFixed(1)} ms/frame (max ${st.frameMaxMs.toFixed(1)}) · physics ${st.patches} patches · ${st.memoryMB.toFixed(0)} MB\n` +
        `buildings ${st.blocks[0]}/${st.blocks[1]}/${st.blocks[2]} tiles at lod 0/1/2 · ${Math.round(st.blockTris / 1000)}k tris · ${st.blocksPending} drawing · worker ${st.blocksWorkerMs.toFixed(0)} ms (max ${st.blocksWorkerMaxMs.toFixed(0)}) · meshes ${st.blocksMs.toFixed(1)} ms (max ${st.blocksMaxMs.toFixed(1)}) · physics ${st.blockBodies} patches, ${st.blockBoxes} boxes (add max ${st.blockAddMaxMs.toFixed(1)} ms) · ${st.lamps} lamps\n` +
        `life: traffic ${traffic.count} cars on ${ls.roads} roads, ${ls.signals} lights · ${life.out}/${crowd.people.length} people out, ${ls.places} places · ${parked.stats.spots} parked (${parked.stats.drawn} drawn) · ${ls.posts} street lamps, ${lamps.stats.lamps} lit · ${ls.tiles} tiles, ${ls.queued} waiting · ms traffic ${lifeMs.traffic.toFixed(1)}, people ${(lifeMs.people + lifeMs.crowd).toFixed(1)}, tiles ${lifeMs.tiles.toFixed(1)} (step max ${ls.maxMs.toFixed(1)} ${ls.maxWhat}), frame max ${lifeMs.max.toFixed(1)}\n` +
        `sites: ${realSites.stats.built} built (${realSites.stats.kept} skyline) · ${Math.round(realSites.stats.triangles / 1000)}k tris, ${realSites.stats.draws} meshes · ${realSites.stats.bodies} with physics (${realSites.stats.boxes} boxes) · build last ${realSites.stats.buildMs.toFixed(1)} ms, max ${realSites.stats.buildMaxMs.toFixed(1)} (${realSites.stats.maxWhat}) · ${sitesMs.toFixed(1)} ms/frame (max ${sitesMax.toFixed(1)}) · ${rw.stats.blocksCleared} buildings cleared · ${skyLights.stats.beacons} beacons` +
        (infra ? `\ninfra: ${infra.stats.tiles} tiles (${infra.stats.loading} coming) · ${infra.stats.drawn}/${infra.stats.instances} models drawn in ${infra.stats.draws} draws, ${Math.round(infra.stats.triangles / 1000)}k tris · fill ${infra.stats.fillMs.toFixed(1)} ms, build max ${infra.stats.buildMaxMs.toFixed(1)} ms · ${infra.stats.bodies} tiles' physics (${infra.stats.boxes} boxes) · ${infra.stats.flares} flares, ${infra.stats.beacons} aviation lights` : "") +
        (rooms ? `\nrooms: ${rooms.stats.open} buildings open, ${rooms.stats.storeys} storeys · ${Math.round(rooms.stats.triangles / 1000)}k tris · worker ${rooms.stats.workerMs.toFixed(0)} ms (max ${rooms.stats.workerMaxMs.toFixed(0)}) · step max ${rooms.stats.stepMaxMs.toFixed(1)} ms (${rooms.stats.stepMaxWhat}) · ${rooms.stats.frameMs.toFixed(1)} ms/frame${rooms.inside ? ` · in a ${rooms.inside.kind}'s ${rooms.inside.room.kind}` : ""}` : "") +
        (flora ? `\nflora: ${st.floraTiles} tiles planted, ${st.floraPending} planting · worker ${st.floraMs.toFixed(0)} ms (max ${st.floraMaxMs.toFixed(0)}) · ${flora.stats.near}+${flora.stats.mid} models, ${flora.stats.impostors} impostors · ${Math.round(flora.stats.triangles / 1000)}k tris · ${flora.stats.instances} held · ${flora.stats.fairy} fairy lights` : "");
    }
    Kit.sendSigns(renderer);
    phone.drawViewfinder(renderer, scene);
    // (under the map there's nothing to see: the game isn't drawn)
    if (!mapScreen?.open) {
      env.render(real);
      pipeline.render(scene, camera);
    }
    acts?.photo.afterRender();
    input.endFrame();
    frames++;
    fpsTime += real;
    if (fpsTime >= 0.5) { fps = frames / fpsTime; frames = 0; fpsTime = 0; if (touch) { touch.hz = scaler.target; touch.fps = fps; } }
    scaler.end();
  });
}
