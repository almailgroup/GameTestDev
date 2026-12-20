import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { ENV } from "../world/env/shared";
import { TILE, toWorld } from "../world/real/geo";
import { loadIndex, loadTile, TerrainGrid } from "../world/real/tiles";
import { buildStreets } from "../world/real/streets";
import { buildBlocks, loadBuildings, type BlockBuild } from "../world/real/blocks";

/**
 * Real-size Kuwait's buildings, a few tiles at a time, before the streaming world draws them:
 * `real-blocks.html?at=29.3330,48.0300` (or `&tile=4_3`) shows the tiles round a place, `&r=1` how many
 * tiles round it (lod by distance: `&lods=0,1,2`), `&night=1` after dark, `&az=30&el=35&dist=600` the
 * camera (degrees, m), `&look=x,z` (world m) what it looks at, `&eye=1.7` a street-level camera at
 * `look` facing `az`. `window.__blocks` holds what it built (triangles, draw calls, ms a tile).
 */
const q = new URLSearchParams(location.search);
const num = (k: string, d: number): number => (q.has(k) ? Number(q.get(k)) : d);
const night = num("night", 0);
const info = document.getElementById("info")!;

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = !q.has("noshadow");
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(night ? "#0b1024" : "#a9c6e6");
scene.fog = new THREE.Fog(scene.background.getHex(), 900, 4200);
const sun = new THREE.DirectionalLight(night ? "#8fa6d8" : "#fff1d6", night ? 0.2 : 2.6);
scene.add(new THREE.HemisphereLight(night ? "#27324f" : "#cfe2ff", night ? "#15130f" : "#b59a6c", night ? 0.3 : 1.1), sun);
ENV.night.value = night;
ENV.weatherTex.value = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
ENV.weatherTex.value.needsUpdate = true;

const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.5, 9000);
const controls = new OrbitControls(camera, renderer.domElement);

async function main(): Promise<void> {
  const index = await loadIndex();
  if (!index) { info.textContent = "no street tiles"; return; }
  const terrain = await TerrainGrid.load(index);
  let ci: number, cj: number, look: [number, number];
  if (q.has("tile")) { [ci, cj] = q.get("tile")!.split("_").map(Number) as [number, number]; look = [(ci + 0.5) * TILE, (cj + 0.5) * TILE]; }
  else {
    const [lat, lon] = (q.get("at") ?? "29.3727,47.9758").split(",").map(Number) as [number, number];
    look = toWorld(lat, lon);
    ci = Math.floor(look[0] / TILE); cj = Math.floor(look[1] / TILE);
  }
  if (q.has("look")) look = q.get("look")!.split(",").map(Number) as [number, number];
  const R = num("r", 1), lods = (q.get("lods") ?? "0,1,2").split(",").map(Number) as (0 | 1 | 2)[];
  const env = { ground: (x: number, z: number) => terrain.heightAt(x, z), mobile: false };
  const stats: { tile: string; lod: number; ms: number; triangles: number; buildings: number }[] = [];
  const sand = new THREE.MeshStandardMaterial({ color: "#cdb48a", roughness: 1 });
  for (let a = ci - R; a <= ci + R; a++) for (let b = cj - R; b <= cj + R; b++) {
    const d = Math.max(Math.abs(a - ci), Math.abs(b - cj)), lod = lods[Math.min(d, lods.length - 1)]!;
    // the ground: the height grid under the tile
    const N = 50, geo = new THREE.PlaneGeometry(TILE, TILE, N, N);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.getAttribute("position") as THREE.BufferAttribute;
    for (let k = 0; k < pos.count; k++) pos.setY(k, terrain.heightAt(pos.getX(k) + (a + 0.5) * TILE, pos.getZ(k) + (b + 0.5) * TILE) - 0.05);
    geo.computeVertexNormals();
    const gm = new THREE.Mesh(geo, sand);
    gm.position.set((a + 0.5) * TILE, 0, (b + 0.5) * TILE);
    gm.receiveShadow = true;
    scene.add(gm);
    const tile = await loadTile(a, b);
    if (tile) scene.add(buildStreets(tile, env, lod === 0 ? 0 : 1).group);
    const bt = await loadBuildings(a, b);
    if (!bt) continue;
    const t0 = performance.now();
    const built: BlockBuild = buildBlocks(tile ?? { i: a, j: b }, bt, env, lod);
    const ms = performance.now() - t0;
    scene.add(built.group);
    stats.push({ tile: `${a}_${b}`, lod, ms: Math.round(ms * 10) / 10, triangles: built.triangles, buildings: bt.buildings.length });
    if (q.has("solids") && lod === 0) {
      const s = built.solids.boxes, m = new THREE.MeshBasicMaterial({ color: "#ff2d6f", wireframe: true });
      for (let k = 0; k < s.length; k += 7) {
        const bx = new THREE.Mesh(new THREE.BoxGeometry(s[k + 3]! * 2, s[k + 4]! * 2, s[k + 5]! * 2), m);
        bx.position.set(s[k]!, s[k + 1]!, s[k + 2]!); bx.rotation.y = s[k + 6]!;
        scene.add(bx);
      }
    }
  }
  const gy = terrain.heightAt(look[0], look[1]);
  const az = num("az", 30) * Math.PI / 180, el = num("el", 35) * Math.PI / 180, dist = num("dist", 600);
  if (q.has("eye")) {
    camera.position.set(look[0], gy + num("eye", 1.7), look[1]);
    controls.target.set(look[0] + Math.sin(az) * 30, gy + num("eye", 1.7) + Math.tan(el) * 30, look[1] - Math.cos(az) * 30);
  } else {
    controls.target.set(look[0], gy, look[1]);
    camera.position.set(look[0] + Math.sin(az) * Math.cos(el) * dist, gy + Math.sin(el) * dist, look[1] + Math.cos(az) * Math.cos(el) * dist);
  }
  controls.update();
  sun.position.set(look[0] + 400, gy + 700, look[1] + 250);
  sun.target.position.set(look[0], gy, look[1]);
  scene.add(sun.target);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.6;
  const sc = sun.shadow.camera as THREE.OrthographicCamera;
  sc.left = sc.bottom = -Math.min(900, dist * 1.2); sc.right = sc.top = Math.min(900, dist * 1.2); sc.near = 10; sc.far = 3000;
  renderer.render(scene, camera);
  const calls = renderer.info.render.calls, tris = renderer.info.render.triangles;
  (window as unknown as { __blocks: unknown }).__blocks = { stats, calls, drawnTriangles: tris };
  info.textContent = stats.map(s => `${s.tile} lod${s.lod}: ${s.buildings} buildings, ${s.triangles} tris, ${s.ms} ms`).join("\n") + `\n${calls} draw calls, ${tris} triangles drawn`;
  if (q.has("bare")) info.style.display = "none";
  const loop = (): void => { controls.update(); renderer.render(scene, camera); if (!q.has("still")) requestAnimationFrame(loop); };
  loop();
}
main().catch(e => { info.textContent = String(e); console.error(e); });
