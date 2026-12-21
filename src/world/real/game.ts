/**
 * Real-size Kuwait, as a game (`?world=real`; `&fixture=1` for the made-up tiles): the streamed world
 * (RealWorld) with the sky, the player, the vehicles (B brings one), the camera, the readout, the
 * phone, the soundscape, the mini map and hover mode (O). What only fits the small world (its city,
 * districts, country, traffic, crowds, the map screen) isn't here yet.
 *
 * In development, `playground.real.goTo(lat, lon)` (or `goToXZ(x, z)`) takes you anywhere: the world
 * streams in round there, and you're put down once the ground's in.
 */
import * as THREE from "three";
import { loadCharacters } from "../../engine/character/assets";
import type { GroundProbe } from "../../engine/animation/FootIK";
import { fromSeed, newSeed, type BodyParams } from "../../engine/character/params";
import { FollowCamera } from "../../engine/core/FollowCamera";
import { Input, padName } from "../../engine/core/Input";
import { PhysicsWorld } from "../../engine/physics/PhysicsWorld";
import { Phone, PHONE_LAYER } from "../../engine/phone/Phone";
import type { RayProbe } from "../../engine/player/Mantle";
import { Player } from "../../engine/player/Player";
import type { Quality, ResolutionScaler } from "../../engine/core/device";
import { Soundscape } from "../../engine/audio/Soundscape";
import { Hud } from "../../playground/debug/Hud";
import { PhysicsView } from "../../playground/debug/PhysicsView";
import { load } from "../../playground/settings";
import { createTools } from "../../playground/ui/devtools";
import { createPanel } from "../../playground/ui/panel";
import { Minimap } from "../../playground/ui/Minimap";
import { TouchControls } from "../../playground/ui/touch";
import { createSkyTools } from "../../playground/ui/skytools";
import { createSoundTools } from "../../playground/ui/soundtools";
import { Drive } from "../../playground/drive/Drive";
import { loadCybertruck } from "../traffic/cybertruck";
import { loadModelCars } from "../traffic/modelCars";
import { Traffic } from "../traffic/Traffic";
import { ParkedCars } from "../traffic/ParkedCars";
import { TrafficCabs } from "../../playground/drive/TrafficCabs";
import { Crowd } from "../../playground/crowd/Crowd";
import { CityLife } from "../../playground/crowd/CityLife";
import { StaticProbe } from "../../engine/vehicle/probe";
import { RealLife } from "./life/RealLife";
import { trafficRoads } from "./life/roads";
import type { Road } from "../traffic/roads";
import type { Environment } from "../env/Environment";
import { HoverCam } from "../kuwait/HoverCam";
import { NightLights } from "../env/NightLights";
import type { KuwaitMap } from "../kuwait/KuwaitMap";
import { loadRealSource, RealWorld } from "./RealWorld";
import { toLatLon, toWorld, tileKey, tileOf } from "./geo";
import { SEA } from "./ground";
import { RINGS } from "./ring";
import type { RealOverview } from "./tiles";
import type { RoadClass, RealTile } from "./types";

const STEP = 1 / 60;
const MAX_STEPS = 5;
const _dir = new THREE.Vector3();

export interface Shared {
  app: HTMLElement;
  stage: HTMLElement;
  status: HTMLElement;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  env: Environment;
  quality: Quality;
  scaler: ResolutionScaler;
}

/** places to go (the panel's list, and the number keys) */
export const PLACES: { name: string; lat: number; lon: number }[] = [
  { name: "Gulf Road by the Kuwait Towers", lat: 29.3895, lon: 48.001 },
  { name: "Liberation Tower", lat: 29.3697, lon: 47.9887 },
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
    if (r.bridge || r.tunnel || r.cls.endsWith("_link")) continue;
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
  const { app, stage, status, renderer, scene, camera, env, quality, scaler } = s;
  const params = new URLSearchParams(location.search);
  const [assets, world] = await Promise.all([loadCharacters(), PhysicsWorld.create()]);
  const settings = load();
  world.setGravity(settings.gravity);
  status.textContent = "Loading real-size Kuwait…";
  // (the real tiles, or, with ?fixture=1 or before they're built, the made-up ones)
  let source = await loadRealSource(params.get("fixture") === "1").catch(e => { console.warn("real tiles", e); return null; });
  let note = "";
  if (!source) { source = (await loadRealSource(true))!; note = "The real tiles aren't built yet: this is the made-up test world"; }
  const rings = quality.mobile ? RINGS.phone : RINGS.desktop;
  // (the gate and shop lamps of the buildings drawn in full, lit at night: they come and go with their tiles)
  const lamps = new NightLights(scene, quality.nightLights, { range: rings.near, max: quality.mobile ? 8000 : 20000 });
  const rw = new RealWorld({ scene, physics: world, renderer, mobile: quality.mobile, source, lamps });
  // the haze: three to four kilometres, just inside the far tiles
  const fogFar = Math.min(rings.far - 300, quality.mobile ? 2400 : 3500);
  camera.near = 0.08;
  camera.far = rings.far + 1500;
  camera.updateProjectionMatrix();
  const nearBase = camera.near;

  const floorAt = (x: number, z: number) => Math.max(rw.floorAt(x, z), SEA);
  const groundAt: GroundProbe = (x, z, fromY, down) => {
    const y = rw.floorAt(x, z, fromY);
    return fromY >= y && fromY - down <= y ? { y, normal: rw.normalAt(x, z) } : null;
  };
  const UP = new THREE.Vector3(0, 1, 0);
  const senseAt: RayProbe = (from, dir, far) => {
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

  const playerSeed = 20261216;
  const playerParams = (seed: number): BodyParams => assets.mannequin
    ? { ...fromSeed(seed), mannequin: true, sex: "male", height: 180, weight: 0, muscle: 0.3, shoulders: 0, legs: 0, arms: 0, head: 0 }
    : fromSeed(seed);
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
  const probe = new StaticProbe(world);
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
  const crowd = new Crowd(scene, assets, world);
  crowd.ground = peopleGround;
  crowd.reflexes = settings.reflexes;
  crowd.fill(lifeOn ? quality.crowd : 0, 1);
  const life = new CityLife(crowd, {
    ground: peopleGround, sense: peopleSense, floor: (x, z) => rw.floorAt(x, z), traffic,
    land: (x, z) => rw.coastAt(x, z) > 1.5, paved: (x, z) => !!realLife?.paved(x, z),
  });
  realLife = new RealLife({ scene, world: rw, traffic, life, lamps, mobile: quality.mobile });
  const parked = new ParkedCars(scene, { range: quality.lod[0], nearMax: quality.mobile ? 4 : 12 });
  const cabs = new TrafficCabs({ scene, traffic, assets, crowd, phone: quality.mobile });
  // (the full-size SUVs made from real models: in the traffic, parked about, and by the start)
  void loadModelCars();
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
  if (touch) sound.button(touch.addTop("", "Sound", () => sound.toggle()));
  const physicsView = new PhysicsView(scene);
  const phone = new Phone(scene, stage);
  phone.renderer = renderer;
  phone.ui.hour = () => env.timeOfDay;
  phone.warm(scene, camera, player.character);
  camera.layers.enable(PHONE_LAYER);
  void loadCybertruck();

  // the stats of the streaming, in the corner
  const readout = document.createElement("div");
  readout.className = "real-stats";
  Object.assign(readout.style, { position: "absolute", left: "8px", bottom: "8px", font: "11px/1.35 system-ui, sans-serif", color: "#fff", background: "rgba(0,0,0,0.45)", padding: "4px 7px", borderRadius: "5px", pointerEvents: "none", whiteSpace: "pre", zIndex: "5" });
  // (on a phone, up top: the stick and the mini map take the bottom corners)
  if (quality.mobile) Object.assign(readout.style, { bottom: "", top: "52px", font: "10px/1.3 system-ui, sans-serif" });
  stage.append(readout);

  let timeScale = 1, stepOnce = false;
  /** a teleport in progress: the world streams round there until the ground's in */
  let hold: { x: number; z: number } | null = null;
  const teleport = async (x: number, z: number, name?: string): Promise<void> => {
    hold = { x, z };
    drive.abandon();
    hud.toast(`Going to ${name ?? `${toLatLon(x, z).map(v => v.toFixed(4)).join(", ")}`}…`);
    const ms = await rw.ready(x, z).then(() => 0);
    void ms;
    const p = placeAt(x, z);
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
  });
  const clips = [...assets.clips.keys()].filter(n => n !== "A_TPose").sort();
  let seed = playerSeed;
  const panel = createPanel(app, clips, {
    change: p => player.apply(p),
    randomise: () => { seed = newSeed(); player.apply({ ...fromSeed(seed), mannequin: player.params.mannequin }); panel.show(player.character.params, "You", true); },
    clip: name => { player.override = name; },
    crowd: () => {}, newCrowd: () => {}, lineUp: () => {}, backToYou: () => {},
  }, [createSkyTools(env), createSoundTools(sound), ...tools.sections]);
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
    hud.toast("Hover mode: WASD fly · Space/E up · C/Q down · Shift faster · wheel speed · Enter land here · O end");
  };
  // (by the start, the Cybertruck and the full-size SUVs in a row, as in the small world: kept off the roads round it)
  const startRoads = [...rw.nearTiles()].flatMap(t => trafficRoads(t).roads);
  const drive = new Drive({
    scene, world, stage, camera, input, player, follow, toast: t => hud.toast(t), traffic, crowd, jack: cabs,
    spots: [{ name: PLACES[0]!.name, at: home.at.clone(), heading: home.heading }], roads: startRoads,
    floorAt, cityAt: (x, z) => urbanAt(x, z) > 0.4, night: () => env.night, seaAt: () => SEA,
  });
  // a 4×4 beside you to start with
  drive.summon("suv");

  const realApi = {
    world: rw,
    life: realLife, traffic, crowd, people: life, parked, cabs, costs: lifeMs,
    goTo: (lat: number, lon: number) => { const [x, z] = toWorld(lat, lon); return teleport(x, z); },
    goToXZ: (x: number, z: number) => teleport(x, z),
    places: PLACES,
  };
  if (import.meta.env.DEV) Object.assign(window, { playground: { env, phone, input, player, world, follow, camera, hover, drive, settings, tools, minimap, sound, real: realApi, rw, goTo, traffic, crowd, life, realLife, parked, cabs, lamps, floorAt, slowMo: (v: number) => { timeScale = v; } } });
  input.onPad = (name, on) => hud.toast(on ? `${name} connected` : `${name} disconnected`);
  for (const p of navigator.getGamepads?.() ?? []) if (p?.connected) hud.toast(`${padName(p.id)} found: press any button`);
  if (note) hud.toast(note);

  const WORLD_FLOOR = -80;
  const safe = { at: home.at.clone(), heading: home.heading };
  status.remove();
  const timer = new THREE.Timer();
  let acc = 0, frames = 0, fpsTime = 0, fps = 60, physicsMs = 0, statsWait = 0, waiting = 0;
  const _focus = new THREE.Vector3();
  renderer.setAnimationLoop(() => {
    timer.update();
    const real = timer.getDelta(), raw = Math.min(real, 0.1);
    input.poll();
    const menuWas = hover.active || phone.out;
    if (!phone.out && (input.tapped("KeyO") || (hover.active && (input.tapped("Escape") || input.padTapped("B"))))) toggleHover();
    if (hover.active && (input.tapped("Enter") || input.tapped("NumpadEnter") || input.padTapped("A"))) {
      const at = hover.landing();
      if (at) { hover.stop(); void teleport(at.x, at.z, "here"); hud.toast("Landing"); }
      else hud.toast("You can't land there (sea, or over the border)");
    }
    const paused = tools.paused;
    if (!phone.out && !paused && !hover.active && !drive.driving && !player.active && player.gettingUp <= 0 && (input.tapped("KeyM") || input.padTapped("Up"))) phone.takeOut();
    else if (phone.out && input.tapped("KeyM")) phone.putAway();
    if (player.active && (phone.out || phone.shown)) phone.drop();
    input.phoneMode = phone.out;
    stage.classList.toggle("phone-up", phone.shown);
    if (phone.out) { const nav = input.nav(raw); if (phone.ready) { if (nav.dx || nav.dy || nav.select) phone.ui.highlight = true; phone.ui.nav(nav); } }
    const hovering = hover.active;
    const game = input.gameplay && !phone.out && !hovering && !menuWas;
    const pad = (b: Parameters<typeof input.padTapped>[0]) => game && input.padTapped(b);
    const world3d = !hovering && !phone.out;
    drive.update(raw, game && !paused && !hold, phone.out || phone.shown);
    if (world3d && input.tapped("KeyR")) goTo(0);
    if (world3d) PLACES.forEach((_, i) => { if (input.tapped(`Digit${i + 1}`)) goTo(i); });
    if (input.tapped("KeyV") || pad("Down")) tools.togglePhysicsView();
    if (world3d && (input.tapped("KeyP") || pad("Menu"))) tools.setPaused(!tools.paused);
    if (world3d && input.tapped("Period")) { if (!tools.paused) tools.setPaused(true); stepOnce = true; }
    if (input.tapped("KeyH")) hud.toggleHelp();
    if (world3d && (input.tapped("KeyG") || pad("B")) && !paused && !drive.driving) player.trip();
    if (pad("RS")) follow.snapBehind(player.character.root.position, player.character.root.rotation.y, player.params.height / 100);

    const ctl = input.read(raw);
    if (hovering) {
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
    const pp = player.character.root.position, car = drive.debug.find(c => c.driven);
    {
      camera.getWorldDirection(_dir);
      const sp = drive.driving ? Math.abs(drive.status?.speed ?? 0) : Math.hypot(player.move.vx, player.move.vz);
      minimap.el.classList.toggle("above-wheel", drive.driving);
      minimap.update(real, car?.x ?? pp.x, car?.z ?? pp.z, Math.atan2(_dir.x, _dir.z), sp, !hover.active && !phone.out);
    }
    touch?.update({ driving: drive.driving, prompting: drive.prompting, phone: phone.out, map: false, hover: hover.active, paused: tools.paused, photo: false });
    scaler.update(real);

    // the world streams round where you are (the car you drive, the hover camera, a teleport's
    // destination), and keeps the physics' ground under you and every moving vehicle
    const focus = hold ?? (hovering ? camera.position : car ?? pp);
    const bodies: { x: number; z: number }[] = [{ x: pp.x, z: pp.z }];
    for (const c of drive.debug) if (c.live || c.driven) bodies.push({ x: c.x, z: c.z });
    if (hold) bodies.push(hold);
    rw.update({ x: focus.x, z: focus.z }, camera, raw, bodies);

    // fixed physics steps (none while the ground under you, or the car you drive, isn't in yet)
    const grounded = rw.physics.solid(pp.x, pp.z) && (!car || rw.physics.solid(car.x, car.z));
    waiting = grounded ? 0 : waiting + raw;
    const dt = paused ? (stepOnce ? STEP : 0) : grounded ? raw * timeScale : 0;
    let steps = 0;
    if (paused) steps = stepOnce ? 1 : 0;
    else { acc += dt; steps = Math.min(MAX_STEPS, Math.floor(acc / STEP)); acc -= steps * STEP; if (acc > STEP) acc = STEP; }
    stepOnce = false;
    const animDt = paused ? steps * STEP : dt;
    // running into people knocks them about
    if (!player.active && !paused && !drive.driving) crowd.barge(pp, new THREE.Vector3(player.move.vx, 0, player.move.vz), player.character.mass, player.body.size.radius);
    crowd.avoid.copy(pp);
    crowd.gravity = settings.gravity;
    const tc = performance.now();
    crowd.update(animDt, camera);
    lifeMs.crowd += (performance.now() - tc - lifeMs.crowd) * 0.1;
    lifeMs.peak.crowd = Math.max(lifeMs.peak.crowd * 0.995, performance.now() - tc);
    const t0 = performance.now();
    crowd.syncBodies(steps * STEP);
    for (let i = 0; i < steps; i++) {
      if (!drive.driving) player.fixedStep(STEP);
      drive.fixedStep(STEP);
      world.step(STEP);
      crowd.physicsStep(STEP);
    }
    physicsMs += (performance.now() - t0 - physicsMs) * 0.1;
    const alpha = paused ? 1 : acc / STEP;
    if (!drive.driving) player.frame(animDt, alpha, groundAt);
    drive.frame(animDt, alpha);
    crowd.draw(alpha);
    const p = player.character.root.position;
    if (drive.driving || hold) { /* (the vehicle keeps itself on the map; a teleport's on its way) */ }
    else if (!player.active && player.body.ground === "ground" && p.y > WORLD_FLOOR + 20) { safe.at.copy(p); safe.heading = player.move.heading; }
    else if (p.y < WORLD_FLOOR || !Number.isFinite(p.y) || (grounded && p.y < rw.heightAt(p.x, p.z) - 3 && !player.active)) {
      player.respawn(safe.at, safe.heading);
      follow.snapBehind(safe.at, safe.heading, player.params.height / 100);
      hud.toast("Back on solid ground");
    }
    phone.pose(player.character, animDt);
    follow.focus = phone.shot();
    follow.down = player.action === "physical" || player.action === "getup" ? 1 : 0;
    if (!drive.view(raw)) follow.update(raw, p, player.params.height / 100, [], floorAt);
    if (hovering) hover.apply(camera);
    const alt = hovering ? Math.max(0, camera.position.y - floorAt(camera.position.x, camera.position.z)) : 0;
    const near = THREE.MathUtils.clamp(alt * 0.02, nearBase, 10);
    if (Math.abs(camera.near - near) > 0.05 * near) { camera.near = near; camera.updateProjectionMatrix(); }
    const reach = Math.min(rings.far - 200, fogFar + alt * 0.6);
    phone.pin(camera);
    env.update(paused ? 0 : raw * timeScale, p, reach);
    lamps.update(raw, p, env.night, camera, renderer.domElement.height);
    // the life about you: the traffic as busy as the hour, the people out as the hour wants, the parked cars
    const tl = performance.now();
    _focus.set(focus.x, p.y, focus.z);
    traffic.hour = env.timeOfDay;
    traffic.update(animDt, _focus, camera);
    const tc2 = performance.now();
    cabs.update(animDt, camera);
    const tt = performance.now();
    life.heat = env.weather === "winter" ? 0 : 1;
    if (hold || hovering) life.sleep(); else life.update(animDt, p, camera, env.timeOfDay);
    const tp = performance.now();
    if (lifeOn) realLife.update(focus, raw);
    const tr = performance.now();
    parked.update(camera);
    camera.updateMatrixWorld();
    viewFrustum.setFromProjectionMatrix(viewMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const w of crowd.people) w.c.cullTo(phone.ui.camera.active ? null : viewFrustum);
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
        `life: traffic ${traffic.count} cars on ${ls.roads} roads, ${ls.signals} lights · ${life.out}/${crowd.people.length} people out, ${ls.places} places · ${parked.stats.spots} parked (${parked.stats.drawn} drawn) · ${ls.posts} street lamps, ${lamps.stats.lamps} lit · ${ls.tiles} tiles, ${ls.queued} waiting · ms traffic ${lifeMs.traffic.toFixed(1)}, people ${(lifeMs.people + lifeMs.crowd).toFixed(1)}, tiles ${lifeMs.tiles.toFixed(1)} (step max ${ls.maxMs.toFixed(1)} ${ls.maxWhat}), frame max ${lifeMs.max.toFixed(1)}`;
    }
    phone.drawViewfinder(renderer, scene);
    env.render(real);
    renderer.render(scene, camera);
    input.endFrame();
    frames++;
    fpsTime += real;
    if (fpsTime >= 0.5) { fps = frames / fpsTime; frames = 0; fpsTime = 0; if (touch) { touch.hz = scaler.target; touch.fps = fps; } }
  });
}
