import * as THREE from "three";
import { Kit } from "../world/kit/Kit";
import { ENV } from "../world/env/shared";

/**
 * The building kit's catalogue: every piece the world is furnished with, one at a time, to look at
 * while making it. `kit.html?item=<file>.<name>` shows one; `&night=1` after dark; `&az=40&el=20`
 * turns the camera (degrees); `&zoom=1.5` moves it closer; `&bare=1` hides the list.
 *
 * A file in `src/world/kit/lib` (or `src/world/traffic`) joins by exporting
 * `CATALOG: Record<string, (k: Kit) => void>`.
 */
type Catalog = Record<string, (k: Kit) => void>;
const files = {
  ...import.meta.glob<{ CATALOG?: Catalog }>("../world/kit/lib/*.ts", { eager: true }),
  ...import.meta.glob<{ CATALOG?: Catalog }>("../world/traffic/*.ts", { eager: true }),
};
const items = new Map<string, (k: Kit) => void>();
for (const [path, mod] of Object.entries(files)) {
  const file = path.split("/").pop()!.replace(".ts", "");
  for (const [name, fn] of Object.entries(mod.CATALOG ?? {})) items.set(`${file}.${name}`, fn);
}

const q = new URLSearchParams(location.search);
const chosen = q.get("item") ?? [...items.keys()][0] ?? "";
const night = Number(q.get("night") ?? 0);
const list = document.getElementById("list")!;
if (q.get("bare")) list.style.display = "none";
let last = "";
for (const name of items.keys()) {
  const file = name.split(".")[0]!;
  if (file !== last) { const h = document.createElement("h4"); h.textContent = last = file; list.append(h); }
  const a = document.createElement("a");
  a.textContent = name.slice(file.length + 1);
  a.href = `?item=${name}${night ? "&night=1" : ""}`;
  if (name === chosen) a.className = "on";
  list.append(a);
}

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(night ? "#0b1024" : "#a9c6e6");
const sun = new THREE.DirectionalLight(night ? "#8fa6d8" : "#fff1d6", night ? 0.25 : 2.6);
scene.add(new THREE.HemisphereLight(night ? "#27324f" : "#cfe2ff", night ? "#15130f" : "#b59a6c", night ? 0.35 : 1.1), sun);
ENV.night.value = night;
const data = new Uint8Array([255, 255, 255, 255]);
ENV.weatherTex.value = new THREE.DataTexture(data, 1, 1);
ENV.weatherTex.value.needsUpdate = true;

const solids: THREE.Mesh[] = [];
const kit = new Kit("preview", s => {
  if (!q.get("solids")) return;
  const m = new THREE.Mesh(new THREE.BoxGeometry(s.w, s.y1 - s.y0, s.d), new THREE.MeshBasicMaterial({ color: "#ff2d6f", wireframe: true }));
  m.position.set(s.x, (s.y0 + s.y1) / 2, s.z);
  m.rotation.y = s.yaw;
  solids.push(m);
});
const make = items.get(chosen);
let error = "";
try { if (make) kit.place(0, 0, 0, 0, () => make(kit)); } catch (e) { error = String(e); console.error(e); }
scene.add(kit.build(), ...solids);
const box = new THREE.Box3().setFromObject(kit.group);
if (box.isEmpty()) box.set(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 1, 1));
const size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
const reach = Math.max(size.x, size.y, size.z, 1);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(reach * 6 + 40, reach * 6 + 40), new THREE.MeshStandardMaterial({ color: "#c9b48b", roughness: 1 }));
ground.rotation.x = -Math.PI / 2;
ground.position.set(mid.x, -0.01, mid.z);
ground.receiveShadow = true;
scene.add(ground);
sun.position.copy(mid).add(new THREE.Vector3(reach * 0.7, reach * 1.4 + 8, reach * 0.9));
sun.target.position.copy(mid);
scene.add(sun.target);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
const sc = sun.shadow.camera;
sc.left = sc.bottom = -reach * 0.9 - 4; sc.right = sc.top = reach * 0.9 + 4; sc.far = reach * 5 + 60;
sc.updateProjectionMatrix();
sun.shadow.bias = -0.0004;

const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 6000);
let az = Number(q.get("az") ?? 35) * Math.PI / 180, el = Number(q.get("el") ?? 22) * Math.PI / 180;
let dist = (reach * 1.5 + 3) / Number(q.get("zoom") ?? 1);
const draw = () => {
  camera.position.set(mid.x + Math.sin(az) * Math.cos(el) * dist, mid.y + Math.sin(el) * dist, mid.z + Math.cos(az) * Math.cos(el) * dist);
  camera.lookAt(mid);
  kit.update(camera.position);
  renderer.render(scene, camera);
  (window as unknown as { __ready: boolean }).__ready = true;
};
document.getElementById("info")!.textContent = error || `${chosen} · ${kit.triangles} triangles · ${size.x.toFixed(1)} × ${size.y.toFixed(1)} × ${size.z.toFixed(1)} m`;
(window as unknown as { __info: unknown }).__info = { item: chosen, triangles: kit.triangles, size: size.toArray(), error, items: [...items.keys()] };
let drag = false;
addEventListener("pointerdown", e => { drag = (e.target as HTMLElement).tagName === "CANVAS"; });
addEventListener("pointerup", () => { drag = false; });
addEventListener("pointermove", e => { if (!drag) return; az -= e.movementX * 0.008; el = Math.max(-0.1, Math.min(1.5, el + e.movementY * 0.006)); draw(); });
addEventListener("wheel", e => { dist *= Math.exp(e.deltaY * 0.001); draw(); });
addEventListener("resize", () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); draw(); });
draw();
// (fonts for the signs may arrive late)
setTimeout(draw, 300);
