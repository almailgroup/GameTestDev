import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { ENV } from "../world/env/shared";
import { buildStreets, streetCorridors, type Corridor } from "../world/real/streets";
import { fixtureTiles, fxGround } from "../world/real/streets/fixtures";
import { TILE } from "../world/real/geo";
import type { RealTile } from "../world/real/types";

/**
 * The street builder on its own: one or more tiles' streets over a plain ground laid to their
 * corridors. `real-streets.html?tiles=3_2,4_2` (the fixtures; with `&real=1` the real tiles, once
 * they're in), `&lod=1`, `&night=1`, `&cam=x,y,z,tx,ty,tz` (world metres), `&mobile=1`.
 */
const q = new URLSearchParams(location.search);
const night = Number(q.get("night") ?? 0), lod = Number(q.get("lod") ?? 0) as 0 | 1, mobile = !!q.get("mobile");
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, logarithmicDepthBuffer: false });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = !q.get("noshadow");
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(night ? "#0b1024" : "#a9c6e6");
scene.fog = new THREE.Fog(scene.background, 800, 4000);
const sun = new THREE.DirectionalLight(night ? "#8fa6d8" : "#fff1d6", night ? 0.25 : 2.6);
scene.add(new THREE.HemisphereLight(night ? "#27324f" : "#cfe2ff", night ? "#15130f" : "#b59a6c", night ? 0.35 : 1.1), sun);
ENV.night.value = night;
ENV.weatherTex.value = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
ENV.weatherTex.value.needsUpdate = true;
if (night) { const l = new THREE.PointLight("#ffd9a0", 3, 120, 1.2); l.position.set(3200, 12, 2200); scene.add(l); }

async function tilesWanted(): Promise<RealTile[]> {
  const keys = (q.get("tiles") ?? "3_2,4_2").split(",");
  if (q.get("json")) {
    // (test tiles cut roughly from the OpenStreetMap export, in .playtest/real/: until the real ones land)
    const out: RealTile[] = [];
    for (const k of keys) { const r = await fetch(`/.playtest/real/${k}.json`); if (r.ok) out.push(await r.json() as RealTile); }
    return out;
  }
  if (q.get("real")) {
    const mod = await import("../world/real/tiles");
    const out: RealTile[] = [];
    for (const k of keys) { const [i, j] = k.split("_").map(Number) as [number, number]; const t = await mod.loadTile(i, j); if (t) out.push(t); }
    return out;
  }
  const fx = fixtureTiles();
  return keys.map(k => fx.get(k)).filter((t): t is RealTile => !!t);
}

/** a plain ground, laid to the corridors (roughly as the terrain builder does) */
function groundMesh(t: RealTile, cs: Corridor[], height: (x: number, z: number) => number): THREE.Mesh {
  const N = 250, step = TILE / N, x0 = t.i * TILE, z0 = t.j * TILE;
  const g = new THREE.PlaneGeometry(TILE, TILE, N, N);
  g.rotateX(-Math.PI / 2);
  g.translate(x0 + TILE / 2, 0, z0 + TILE / 2);
  const pos = g.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    let y = height(x, z), best = Infinity, cutY = Infinity;
    for (const c of cs) {
      for (let k = 0; k + 1 < c.pts.length; k++) {
        const [ax, az] = c.pts[k]!, [bx, bz] = c.pts[k + 1]!;
        if (Math.min(ax, bx) - c.half - c.blend > x || Math.max(ax, bx) + c.half + c.blend < x || Math.min(az, bz) - c.half - c.blend > z || Math.max(az, bz) + c.half + c.blend < z) continue;
        const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, f = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
        const d = Math.hypot(ax + dx * f - x, az + dz * f - z), ry = c.ys[k]! + (c.ys[k + 1]! - c.ys[k]!) * f;
        if (d > c.half + c.blend) continue;
        const w = d <= c.half ? 1 : 1 - (d - c.half) / c.blend;
        const yy = y + (ry - y) * w;
        if (c.mode === "cut") cutY = Math.min(cutY, yy);
        else if (d < best || w === 1) { best = d; y = yy; }
      }
    }
    if (cutY < y) y = cutY;
    pos.setY(i, y);
  }
  void step;
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: "#cdb48a", roughness: 1 }));
  m.receiveShadow = true;
  return m;
}

(async () => {
  const tiles = await tilesWanted();
  const env = { ground: q.get("json") ? () => 0 : fxGround, mobile };
  const info: string[] = [];
  const stats: unknown[] = [];
  for (const t of tiles) {
    const cs = streetCorridors(t, env.ground);
    scene.add(groundMesh(t, cs, env.ground));
    const b = buildStreets(t, env, lod);
    scene.add(b.group);
    const s = b.group.userData.streets;
    stats.push({ tile: `${t.i}_${t.j}`, ...s, phys: b.deckTris.length / 9 });
    info.push(`${t.i}_${t.j}: ${s.triangles} tris, ${s.drawCalls} calls, ${s.ms.toFixed(1)} ms, ${s.pieces} pieces, ${s.junctions} junctions`);
    if (q.get("phys")) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(b.deckTris, 3));
      scene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: "#ff2d6f", wireframe: true })));
    }
  }
  document.getElementById("info")!.textContent = info.join("\n");
  const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.3, 8000);
  const cam = (q.get("cam") ?? "3200,180,2250,3200,0,2400").split(",").map(Number);
  camera.position.set(cam[0]!, cam[1]!, cam[2]!);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(cam[3]!, cam[4]!, cam[5]!);
  controls.update();
  sun.position.set(controls.target.x + 300, 600, controls.target.z + 200);
  sun.target.position.copy(controls.target);
  scene.add(sun.target);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -350; sc.right = sc.top = 350; sc.near = 10; sc.far = 1500;
  sun.shadow.bias = -0.0005;
  const draw = () => { renderer.render(scene, camera); };
  controls.addEventListener("change", draw);
  addEventListener("resize", () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); draw(); });
  draw();
  setTimeout(() => { draw(); const w = window as unknown as { __ready: boolean; __stats: unknown; __info: unknown }; w.__stats = stats; w.__info = renderer.info.render; w.__ready = true; }, 1500);
})();
