import * as THREE from "three";
import { ENV } from "../world/env/shared";
import { VEHICLES, vehicleKind } from "../world/traffic/vehicles";
import { buildRig } from "../world/traffic/vehicleRig";
import { carLods } from "../world/traffic/vehicles";
import { addCarInstances, carMaterial, syncCarSky } from "../world/traffic/carMaterial";
import { drawCarSky } from "../world/traffic/carSky";
import { LACQUER } from "../world/traffic/carLook";
import { WHEEL_DETAIL, WheelBatch } from "../world/traffic/wheels";
import { CarGlow } from "../world/traffic/carGlow";
import { loadModel, loadNear, modelsLoaded } from "../world/traffic/modelCars";
import { PlatePair, plateFor } from "../world/traffic/plates";

/**
 * The vehicles, to look at while making them: `cars.html?kind=rav4&v=0` one (`&lod=1` its middle
 * detail, `&rig=1` the driveable rig with its door `&door=0.8` open and wheel `&steer=2`);
 * `?all=1` a row of every kind; `&night=1`, `&brake=1`, `&head=1`, `&rev=1`, `&ind=1`;
 * `&az=40&el=20` turns the camera (degrees), `&zoom=1.5` moves it closer, `&dist=60` sets how far.
 * `&spin=1` rolls the traffic's wheels round (radians), `&steer` turns them, `&phone=1` a phone's files.
 * `kind` is a catalog model's id (world/traffic/catalog.json: `kind=lc300`, `kind=cybertruck`);
 * `&in=1` (with `rig=1`) looks from the driver's seat. `__view("az=200&door=1")` in the page draws it
 * again from elsewhere, or with other lamps on, without loading anything again.
 */
let q = new URLSearchParams(location.search);
// (the models: loaded first, and for a rig its near file)
{
  const k = q.get("kind") ?? VEHICLES[0]!.name;
  if (q.get("phone")) { WHEEL_DETAIL.nearMax = 4; LACQUER.on = false; }
  if (q.get("all")) await modelsLoaded(); else await loadModel(k);
  if (q.get("rig")) for (const v of q.get("all") ? VEHICLES : [vehicleKind(k)]) await loadNear(v.name);
}
const num = (k: string, d: number) => Number(q.get(k) ?? d);
const night = num("night", 0);
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
const sky = new THREE.Color(night ? "#070a14" : "#8fb4dc");
scene.background = sky;
scene.fog = new THREE.Fog(night ? "#0a0d16" : "#cdd6dc", 200, 900);
const sun = new THREE.DirectionalLight(night ? "#8fa6d8" : "#fff1d6", night ? 0.12 : 2.8);
scene.add(new THREE.HemisphereLight(night ? "#1c2440" : "#cfe2ff", night ? "#0c0b09" : "#b59a6c", night ? 0.25 : 1.0), sun);
ENV.night.value = night;
ENV.skyColor.value.set(night ? "#05070d" : "#4f86c6");
const data = new Uint8Array([255, 255, 255, 255]);
ENV.weatherTex.value = new THREE.DataTexture(data, 1, 1);
ENV.weatherTex.value.needsUpdate = true;
syncCarSky((scene.fog as THREE.Fog).color);

const lampsOn = () => ({ head: num("head", night), brake: num("brake", 0), reverse: num("rev", 0), indicator: num("ind", 0) as -1 | 0 | 1 | 2, drl: num("drl", 1) });
const lamp = lampsOn();
const rigs: ReturnType<typeof buildRig>[] = [];
const lod = num("lod", 0) as 0 | 1 | 2;
const group = new THREE.Group();
scene.add(group);
const glow = new CarGlow(group);
glow.begin();
let tris = 0;
/** the traffic's wheels, as the game draws them */
const wheels = new WheelBatch(scene, "viewer");
wheels.begin();

function place(kindName: string, v: number, x: number, z: number): void {
  const kind = vehicleKind(kindName);
  if (q.get("rig")) {
    const rig = buildRig(kind, v);
    rig.root.position.set(x, 0, z);
    rig.door?.open(num("door", 0));
    rig.steering.set(num("steer", 0));
    group.add(rig.root);
    rigs.push(rig);
    rig.lights.set(lamp, 1);
    rig.root.updateMatrixWorld(true);
    rig.root.traverse(o => { if ((o as THREE.Mesh).isMesh) { const g = (o as THREE.Mesh).geometry; tris += (g.index ? g.index.count : g.getAttribute("position").count) / 3; } });
    return;
  }
  const L = carLods(kind, v);
  if (!L) return;
  const g = L.geometries[Math.min(lod, L.geometries.length - 1)]!.clone();
  const inst = addCarInstances(g, 1, L.geometries[0]!.userData.cabin as number);
  inst.car.array.set([num("wear", 0), num("aboard", 0), 0.31]);
  if (L.paint) inst.paint.array.set([L.paint.r, L.paint.g, L.paint.b, 0]);
  inst.lamp.array.set([lamp.head, lamp.brake, lamp.reverse, lamp.indicator + 1]);
  const mesh = new THREE.InstancedMesh(g, carMaterial(), 1);
  mesh.setMatrixAt(0, new THREE.Matrix4().makeTranslation(x, 0, z));
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);
  tris += g.index!.count / 3;
  const plates = new PlatePair(plateFor(v * 7 + 1, kind.category), L.plates[Math.min(lod, L.plates.length - 1)]!);
  plates.light(lamp.head);
  plates.mesh.position.set(x, 0, z);
  group.add(plates.mesh);
  const mat = new THREE.Matrix4().makeTranslation(x, 0, z);
  glow.add(L.lamps, mat.elements, 0, lamp);
  for (const w of L.wheels) wheels.add(mat.elements, 0, w, w.radius, w.front ? num("steer", 0) : 0, num("spin", 0), lod === 0, w.shade, lod === 2);
}

if (q.get("all")) {
  let x = 0;
  for (const k of VEHICLES) {
    for (let v = 0; v < (q.get("variants") ? k.variants : 1); v++) { place(k.name, v, x + k.width / 2, 0); x += k.width + 1.2; }
  }
  group.position.x = -x / 2;
} else place(q.get("kind") ?? VEHICLES[0]!.name, num("v", 0), 0, 0);
group.updateMatrixWorld(true);
wheels.end();
// (they're placed about the row's middle: the group's own place, given to them too)
for (const o of scene.children) if (o.name.startsWith("viewer wheels")) o.position.copy(group.position);

const box = new THREE.Box3().setFromObject(group);
const size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
if (q.get("still")) mid.set(group.position.x, 0.9, group.position.z);
const reach = Math.max(size.x, size.y, size.z, 1);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: night ? "#2a2c30" : "#5b5d60", roughness: 0.95 }));
ground.rotation.x = -Math.PI / 2;
ground.position.set(mid.x, 0, mid.z);
ground.receiveShadow = true;
scene.add(ground);
sun.position.copy(mid).add(new THREE.Vector3(reach * 0.6, reach * 1.6 + 8, reach * 0.9));
sun.target.position.copy(mid);
scene.add(sun.target);
sun.castShadow = q.get("shade") !== "0";
sun.shadow.mapSize.set(2048, 2048);
const sc = sun.shadow.camera;
sc.left = sc.bottom = -reach * 0.9 - 4; sc.right = sc.top = reach * 0.9 + 4; sc.far = reach * 5 + 60;
sc.updateProjectionMatrix();
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
if (night && q.get("spot")) {
  for (const sx of [0.7, -0.7]) {
    const s = new THREE.SpotLight("#fff1d6", 60, 60, 0.5, 0.5, 1.6);
    s.position.set(mid.x + sx, 0.9, box.max.z);
    s.target.position.set(mid.x + sx * 2, 0, box.max.z + 25);
    scene.add(s, s.target);
  }
}

/** where it's looked at from, as `q` has it, and drawn */
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.05, 3000);
function draw(): void {
  camera.fov = num("fov", 40);
  camera.updateProjectionMatrix();
  const az = num("az", 35) * Math.PI / 180, el = num("el", 18) * Math.PI / 180;
  const dist = q.get("dist") ? num("dist", 10) : (reach * 1.2 + 2) / num("zoom", 1);
  const look = new THREE.Vector3(mid.x + num("lx", 0), mid.y * 0.8 + num("ly", 0), mid.z + num("lz", 0));
  camera.position.set(look.x + Math.sin(az) * Math.cos(el) * dist, look.y + Math.sin(el) * dist, look.z + Math.cos(az) * Math.cos(el) * dist);
  camera.lookAt(look);
  // (from the driver's seat: the eyes over the hip, looking ahead and a little down)
  const hip = q.get("in") && rigs[0]?.seat.hip;
  if (hip) {
    // (a tall driver leans back in a low car: the eyes a hand's breadth under its roof)
    const eye = Math.min(hip.y + 0.66, (rigs[0]!.known?.cabin.cabin.roof ?? 9) - 0.13);
    camera.position.set(hip.x, eye, hip.z - 0.02);
    camera.lookAt(hip.x - num("lx", 0.25), eye - 0.17 + num("ly", 0), hip.z + 3);
  }
  ENV.lightDir.value.copy(sun.position).sub(sun.target.position).normalize();
  ENV.lightCol.value.copy(sun.color).multiplyScalar(sun.intensity / Math.PI);
  drawCarSky(renderer, !!q.get("phone"));
  renderer.render(scene, camera);
}
glow.end();
draw();
renderer.info.autoReset = true;
document.getElementById("info")!.textContent = `${tris} triangles in the bodies · ${renderer.info.render.calls} draw calls`;
(window as unknown as { __ready: boolean; __tris: number }).__ready = true;
(window as unknown as { __tris: number }).__tris = tris;
(window as unknown as { __scene: THREE.Scene }).__scene = scene;
(window as unknown as { __view: (view: string) => void }).__view = view => {
  q = new URLSearchParams(`${location.search}&${view}`.replace(/^\?/, ""));
  // (the last word on each counts)
  q = new URLSearchParams([...new Map([...q])]);
  for (const r of rigs) { r.door?.open(num("door", 0)); r.steering.set(num("steer", 0)); r.lights.set(lampsOn(), 1); }
  draw();
};
