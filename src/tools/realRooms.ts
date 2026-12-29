import "../world/env/fog3d";
import * as THREE from "three";
import { Environment } from "../world/env/Environment";
import { TILE } from "../world/real/geo";
import { loadIndex, loadTile, TerrainGrid } from "../world/real/tiles";
import { buildStreets } from "../world/real/streets";
import { decodeBuildings, drawArrays, finishBlocks, loadBuildings, type BuildingTile, type RealBuilding } from "../world/real/blocks";
import { packRoads, unpackRoads } from "../world/real/blocksBuilder";
import type { RealTile } from "../world/real/types";
import { facadeMaterial } from "../world/real/blocks/material";
import { geometryOf } from "../world/real/blocks/mesh";
import { DOOR, HOME, planTile, roadFinder } from "../world/real/blocks/draw";
import { fromFrame, type Plan } from "../world/real/blocks/plan";
import { surfacesReady } from "../world/real/blocks/textures";
import { buildShell, buildStorey, type BuiltStorey } from "../world/real/interiors/build";
import { storeyMeshes } from "../world/real/interiors/finish";
import { layoutStorey } from "../world/real/interiors/layout";
import { roomMaterial } from "../world/real/interiors/material";
import { Doors } from "../world/real/interiors/doors";
import { Lift } from "../world/real/interiors/lift";

/**
 * Real-size Kuwait: one building and its neighbours, close up, in the game's own light, without the rest
 * of the world (so it opens in a second or two and takes little memory): `real-rooms.html?tile=9_6&kind=villa&n=3`
 * the third villa of a tile (or `&at=k`, the k-th building), `&r=90` how far round it the others are drawn, `&t=15` the
 * hour, `&d=12&e=1.7&s=0&y=3` where the eye is before its front (m away, up, aside) and how high it looks.
 * `window.bench` moves the eye (`look`, `eye`), the hour (`time`) and goes to another building (`show`).
 */
const q = new URLSearchParams(location.search);
const num = (k: string, d: number): number => (q.has(k) ? Number(q.get(k)) : d);
const info = document.getElementById("info")!;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.append(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.08, 6000);
const env = new Environment(scene, renderer, camera);
env.dayMinutes = 0;
env.timeOfDay = num("t", 15);

interface Shown { b: RealBuilding; index: number; home: Float32Array | null; tile: BuildingTile; plan: Plan | null; mesh: THREE.Mesh | null; i: number; j: number }
let terrain: TerrainGrid, group = new THREE.Group(), shown: Shown | null = null;
const tiles = new Map<string, { bt: BuildingTile; rt: RealTile | null; street: THREE.Group | null }>();
const focus = new THREE.Vector3();

const cent = (r: readonly (readonly [number, number])[]): [number, number] => { let x = 0, z = 0; for (const p of r) { x += p[0]; z += p[1]; } return [x / r.length, z / r.length]; };

async function show(i: number, j: number, pick: (l: RealBuilding[]) => number, R = num("r", 90)): Promise<Shown> {
  const key = `${i}_${j}`;
  let t = tiles.get(key);
  if (!t) {
    const [bt, rt] = await Promise.all([loadBuildings(i, j), loadTile(i, j)]);
    if (!bt) throw new Error(`no buildings in ${key}`);
    const street = rt && !q.has("nostreets") ? buildStreets(rt, { ground: (x, z) => terrain.heightAt(x, z), mobile: false }, 0).group : null;
    tiles.set(key, t = { bt, rt, street });
  }
  const all = t.bt.buildings, k = pick(all), b = all[k]!, [cx, cz] = cent(b.ring.length ? b.ring : b.lot!);
  // the building and those round it, in the tile's order
  const near = all.filter(o => { const [x, z] = cent(o.ring.length ? o.ring : o.lot ?? [[1e9, 1e9]]); return Math.hypot(x - cx, z - cz) < R; });
  const bt: BuildingTile = { i, j, buildings: near }, at = near.indexOf(b);
  const ground = (x: number, z: number) => terrain.heightAt(x, z);
  const roads = t.rt ? unpackRoads(packRoads(t.rt)) : [];
  const arrays = drawArrays({ i, j, roads: roads.filter(r => r.cls !== "service") } as unknown as RealTile, bt, { ground, mobile: q.has("mobile"), sink: 0.3 }, 0);
  scene.remove(group);
  group = new THREE.Group();
  const built = finishBlocks(arrays);
  group.add(built.group);
  if (t.street) group.add(t.street);
  const N = 60, S = 400, geo = new THREE.PlaneGeometry(S, S, N, N);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  for (let v = 0; v < pos.count; v++) { pos.setX(v, pos.getX(v) + cx); pos.setZ(v, pos.getZ(v) + cz); pos.setY(v, ground(pos.getX(v), pos.getZ(v)) - 0.03); }
  geo.computeVertexNormals();
  const gm = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: "#c9ad82", roughness: 1 }));
  gm.receiveShadow = true;
  group.add(gm);
  scene.add(group);
  focus.set(cx, ground(cx, cz), cz);
  let home: Float32Array | null = null;
  for (let h = 0; h < arrays.homes.length; h += HOME.SIZE) if (arrays.homes[h] === at) home = arrays.homes.slice(h, h + HOME.SIZE);
  info.textContent = `${b.kind} · ${b.levels} storeys · flags ${b.flags} · seed ${b.seed} · ${arrays.triangles} triangles for ${near.length} buildings`;
  const road = roadFinder({ i, j, roads: roads.filter(r => r.cls !== "service") } as unknown as RealTile), plan = planTile({ i, j }, bt, { ground, mobile: false, sink: 0.3 }, road, at)[at]!.plan;
  shown = { b, index: at, home, tile: bt, plan, mesh: built.group.getObjectByName("buildings") as THREE.Mesh, i, j };
  bench.storeys = [];
  let door: number[] | null = null;
  if (home) { const row = [...Array(arrays.homes.length / HOME.SIZE).keys()].find(h => arrays.homes[h * HOME.SIZE] === at)!; for (let d = 0; d < arrays.doors.length; d += DOOR.SIZE) if (arrays.doors[d] === row && arrays.doors[d + 1]! >= 0) { door = [...arrays.doors.slice(d, d + DOOR.SIZE)]; break; } }
  bench.door = door;
  look(num("d", 12), num("e", 1.7), num("s", 0), num("y", 3));
  return shown;
}

/** the eye before the building's front door (or its gate, or its middle): `d` m away, `e` up, `s` aside, looking `y` up its front */
function look(d: number, e: number, s = 0, y = 3): void {
  const b = shown!.b, [cx, cz] = cent(b.ring.length ? b.ring : b.lot!), D = bench.door;
  const x0 = D ? D[2]! : cx, z0 = D ? D[4]! : cz, nx = D ? D[5]! : 0, nz = D ? D[6]! : 1;
  const x = x0 + nx * d + nz * s, z = z0 + nz * d - nx * s, g = terrain.heightAt(x, z);
  camera.position.set(x, g + e, z);
  camera.lookAt(x0, terrain.heightAt(x0, z0) + y, z0);
  frame();
}

/** open the building: its own walls hidden, its shell and these storeys built and shown */
function open(which: number[], lamps = 1): string {
  const w = shown!, p = w.plan!, h = w.home!, idx = w.mesh!.geometry.index!, [ox, oz] = [w.i * TILE, w.j * TILE];
  for (const [f, n] of [[h[7]!, h[8]!]]) { for (let k = 0; k < n!; k++) idx.setX(f! + k, idx.getX(f!)); idx.needsUpdate = true; }
  const shell = buildShell(p, ox, oz), g = geometryOf(shell.outer!), m = new THREE.Mesh(g, facadeMaterial()), out: string[] = [];
  m.castShadow = m.receiveShadow = true;
  m.position.set(ox, 0, oz);
  const ix = g.index!;
  shell.parts.forEach(([f, n], s) => { if (which.includes(s)) for (let k = 0; k < n; k++) ix.setX(f + k, ix.getX(f)); });
  group.add(m);
  roomMaterial(0).userData.on.value = lamps;
  bench.storeys = [];
  for (const s of which) {
    const b = buildStorey(p, s, ox, oz, q.has("mobile"));
    if (!b) continue;
    const e = storeyMeshes(b, 0);
    e.group.position.set(ox, 0, oz);
    group.add(e.group);
    e.group.updateMatrixWorld(true);
    bench.storeys.push(b);
    out.push(`storey ${s}: ${b.ms.toFixed(1)} ms, ${e.triangles} triangles, ${b.rooms.map(r => r.kind).join(" ")}`);
  }
  // the doors, shut (or, `bench.swing(1)`, open), and the lift
  const nothing = { addBox: () => ({}), addBoxes: () => ({}), remove: () => {}, moveKinematic: () => {}, teleport: () => {} };
  bench.doors = new Doors(nothing);
  group.add(bench.doors.group);
  for (const b of bench.storeys) for (const d of b.doors) bench.doors.add(d);
  bench.doors.update(0, []);
  if (shell.lift) new Lift(shell.lift, shell.floors.slice(0, p.levels), nothing, bench.doors, group);
  if (q.has("solids")) for (const b of bench.storeys) { const mt = new THREE.MeshBasicMaterial({ color: "#ff2d6f", wireframe: true }); for (const l of [b.boxes, b.things]) for (let k = 0; k < l.length; k += 7) { const bx = new THREE.Mesh(new THREE.BoxGeometry(l[k + 3]! * 2, l[k + 4]! * 2, l[k + 5]! * 2), mt); bx.position.set(l[k]!, l[k + 1]!, l[k + 2]!); bx.rotation.y = l[k + 6]!; group.add(bx); } }
  return out.join("\n");
}

/** the eye in a room of an opened storey: by its kind (the n-th of them), in the corner furthest from its middle, looking across it */
function room(s: number, kind: string, n = 0, corner = 0): string {
  const b = bench.storeys.find(e => e.s === s)!, l = b.rooms.filter(r => r.kind === kind || kind === "*"), r = l[n];
  if (!r) return "no such room";
  let x = 0, z = 0;
  const c: [number, number][] = [];
  for (let k = 0; k < r.ring.length; k += 2) { c.push([r.ring[k]!, r.ring[k + 1]!]); x += r.ring[k]!; z += r.ring[k + 1]!; }
  x /= c.length; z /= c.length;
  const far = [...c].sort((p, e) => Math.hypot(e[0] - x, e[1] - z) - Math.hypot(p[0] - x, p[1] - z))[corner % c.length]!, d = Math.hypot(far[0] - x, far[1] - z), k = Math.max(0.2, 1 - 0.45 / d);
  camera.position.set(x + (far[0] - x) * k, r.y0 + 1.75, z + (far[1] - z) * k);
  camera.lookAt(x - (far[0] - x) * 0.4, r.y0 + 1.05, z - (far[1] - z) * 0.4);
  frame();
  return `${r.kind} ${c.map(p => p.map(v => v.toFixed(1)).join(",")).join(" ")}`;
}

/** what you see as you come into a room (the n-th of its kind): the eye inside its doorway, looking across it (`turn`: that much to a side, radians) */
function enter(s: number, kind: string, n = 0, turn = 0): string {
  const p = shown!.plan!, L = layoutStorey(p, s)!, r = L.rooms.filter(e => e.kind === kind)[n], b = bench.storeys.find(e => e.s === s);
  if (!r || !b) return "no such room";
  const l = L.doors.filter(d => d.a === r.id || d.b === r.id), d = l.find(e => e.leaf === "outer" && e.kind !== "balcony") ?? l.find(e => e.leaf === "arch") ?? l[0];
  if (!d) return "no way in";
  let x = 0, z = 0;
  for (const q of r.poly) { x += q[0] / r.poly.length; z += q[1] / r.poly.length; }
  const sd = d.a === r.id ? -1 : 1, nx = -d.uz * sd, nz = d.ux * sd, side = (x - d.x) * nx + (z - d.z) * nz < 0 ? -1 : 1, ex = d.x + nx * side * 0.55, ez = d.z + nz * side * 0.55;
  const tx = (x + d.x + nx * side * 4) / 2 - ex, tz = (z + d.z + nz * side * 4) / 2 - ez, c = Math.cos(turn), q = Math.sin(turn), a = fromFrame(p.frame, ex, ez), t = fromFrame(p.frame, ex + tx * c - tz * q, ez + tx * q + tz * c), y = b.rooms[0]!.y0;
  const [ox, oz] = [shown!.i * TILE, shown!.j * TILE], local = Math.hypot(a[0], a[1]) < TILE * 2 && Math.hypot(ox, oz) > TILE * 2;
  camera.position.set(a[0] + (local ? ox : 0), y + 1.62, a[1] + (local ? oz : 0));
  camera.lookAt(t[0] + (local ? ox : 0), y + 1.3, t[1] + (local ? oz : 0));
  frame();
  return `${r.kind} ${r.shop?.type ?? ""}`;
}

function frame(n = 1): void {
  for (let k = 0; k < n; k++) {
    env.update(0.016, focus, 9000, 5000);
    env.render(0.016);
    renderer.render(scene, camera);
  }
}

const bench = {
  scene, camera, env, renderer, show, look, frame, door: null as number[] | null,
  kind: (kind: string, n: number) => (l: RealBuilding[]) => { const m = l.map((b, k) => ({ b, k })).filter(o => o.b.kind === kind); return m[Math.min(n, m.length - 1)]!.k; },
  time: (t: number) => { env.timeOfDay = t; frame(2); },
  eye: (x: number, y: number, z: number, tx: number, ty: number, tz: number) => { camera.position.set(x, y, z); camera.lookAt(tx, ty, tz); frame(); },
  get shown() { return shown; }, ready: false, open, room, enter, storeys: [] as BuiltStorey[], doors: null as Doors | null,
  /** the doors opened (1) or shut (0), at once */
  swing: (on: number) => { for (const d of bench.doors?.all ?? []) { d.locked = false; if (on) bench.doors!.open(d, null, 99); else d.want = 0; } for (let k = 0; k < 200; k++) bench.doors?.update(0.05, []); frame(); }, textures: surfacesReady,
};
Object.assign(window, { bench, decodeBuildings, THREE });

async function main(): Promise<void> {
  const index = await loadIndex();
  if (!index) { info.textContent = "no tiles"; return; }
  terrain = await TerrainGrid.load(index);
  const [i, j] = (q.get("tile") ?? "9_6").split("_").map(Number) as [number, number];
  await show(i, j, q.has("at") ? () => num("at", 0) : bench.kind(q.get("kind") ?? "villa", num("n", 0)));
  bench.ready = true;
}
main().catch(e => { info.textContent = String(e.stack ?? e); console.error(e); });
