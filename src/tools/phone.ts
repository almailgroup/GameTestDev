import * as THREE from "three";
import { ENV } from "../world/env/shared";
import { LIT } from "../engine/phone/body";
import { LIGHT } from "../engine/phone/finish";
import { PHONE, PHONE_LAYER, PhoneModel } from "../engine/phone/PhoneModel";
import { SCREEN, PhoneUI, type PadNews } from "../engine/phone/PhoneUI";
import { loadFonts } from "../engine/phone/os/fonts";

/**
 * The phone by itself, to look at and to try: `phone.html?view=front|back|three|rear|edge|under|island|screen`,
 * `&hour=21`, `&app=money`, `&ar=1`, `&small=1` (the phone build's model). The mouse uses the screen, the
 * right button turns the phone; the arrows, Enter, Esc, Q and E, R (cards) and T (quick settings) do what the controller does.
 */
const q = new URLSearchParams(location.search), flat = q.get("view") === "screen";
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: q.has("still") });
renderer.setPixelRatio(devicePixelRatio);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
document.body.append(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(26, 1, 0.01, 50);
camera.layers.enable(PHONE_LAYER);
const model = new PhoneModel(q.has("small")), ui = new PhoneUI(), info = document.getElementById("info")!;
let hour = Number(q.get("hour") ?? 14);
ui.hour = () => hour;
model.group.visible = true;
scene.add(model.group);
const table = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshStandardMaterial({ color: "#8f8576", roughness: 0.9 }));
table.receiveShadow = true; table.position.z = -0.12;
scene.add(table);
const sun = new THREE.DirectionalLight("#fff3df", 3.4), hemi = new THREE.HemisphereLight("#cfe2f5", "#9a8a70", 1.5);
sun.position.set(0.35, 0.6, 0.5); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.0003; sun.shadow.bias = -0.0002;
Object.assign(sun.shadow.camera, { left: -0.15, right: 0.15, top: 0.15, bottom: -0.15, near: 0.1, far: 2 });
scene.add(sun, hemi);
for (const l of [sun, hemi]) l.layers.enable(PHONE_LAYER);

function light(): void {
  const night = hour < 5.5 || hour > 18.7, dusk = !night && (hour > 16.5 || hour < 7);
  sun.intensity = night ? 0.15 : dusk ? 2 : 3.4; sun.color.set(night ? "#9db8ff" : dusk ? "#ff9b5a" : "#fff3df");
  hemi.intensity = night ? 0.12 : dusk ? 0.7 : 1.5;
  scene.background = new THREE.Color(night ? "#0b0f16" : dusk ? "#b98d78" : "#b9cbd6");
  ENV.night.value = night ? 1 : dusk ? 0.4 : 0;
  ENV.skyColor.value.set(night ? "#060a14" : dusk ? "#5a6a94" : "#4f86c6");
  LIGHT.uAir.value.copy(scene.background as THREE.Color);
  ENV.lightDir.value.copy(sun.position).normalize();
  ENV.lightCol.value.copy(sun.color).multiplyScalar(sun.intensity / Math.PI);
  ENV.lightSky.value.copy(hemi.color).multiplyScalar((hemi.intensity * 0.85) / Math.PI);
}
light();

const VIEWS: Record<string, [x: number, y: number, z: number, turnY: number, fov: number, ty?: number, tx?: number]> = {
  front: [0, 0, 0.42, 0, 26], back: [0, 0, 0.42, Math.PI, 26], three: [-0.2, 0.09, 0.36, 0, 26], rear: [0.19, 0.1, 0.36, Math.PI, 26], edge: [0.3, 0.06, 0.12, 0, 12, 0.03, 0.02], under: [0.05, -0.3, 0.13, 0, 11, -0.07], island: [0.07, 0.12, 0.2, Math.PI, 14, 0.043, -0.012], corner: [0.06, 0.16, 0.14, 0, 9, 0.066, 0.026],
};
function view(name: string): void {
  const v = VIEWS[name] ?? VIEWS.front!;
  camera.position.set(v[0], v[1], v[2]); camera.fov = v[4]; camera.lookAt(v[6] ?? 0, v[5] ?? 0, 0);
  model.group.rotation.set(0, v[3], 0);
  camera.updateProjectionMatrix();
}
view(q.get("view") ?? "front");
function size(): void { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
size(); addEventListener("resize", size);

// the screen flat on the page, pixel for pixel
const paper = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, uniforms: { t: { value: null } }, vertexShader: "in vec3 position; in vec2 uv; out vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }", fragmentShader: "precision highp float; uniform sampler2D t; in vec2 v; out vec4 o; void main() { o = vec4(texture(t, v).rgb, 1.0); }" }));
paper.frustumCulled = false;

function draw(): void {
  if (flat) { paper.material.uniforms.t!.value = ui.target!.texture; renderer.render(paper, camera); return; }
  model.show(ui.target!.texture, 1);
  renderer.render(scene, camera);
}
const none: PadNews = { dx: 0, dy: 0, press: false, pressUp: false, extra: false, back: false, home: false, tab: 0, recents: false, quick: false, scroll: 0, pan: 0, zoom: 0, kind: null };
const news = { ...none };
addEventListener("keydown", e => {
  if (e.repeat && !e.key.startsWith("Arrow")) return;
  const k = e.key; if (k === "ArrowLeft") news.dx = -1; else if (k === "ArrowRight") news.dx = 1; else if (k === "ArrowUp") news.dy = -1; else if (k === "ArrowDown") news.dy = 1; else if (k === "Enter") news.press = true; else if (k === "Escape") news.back = true; else if (k === "q") news.tab = -1; else if (k === "e") news.tab = 1; else if (k === "r") news.recents = true; else if (k === "t") news.quick = true; else if (k === "h") news.home = true;
});
addEventListener("keyup", e => { if (e.key === "Enter") news.pressUp = true; });
const ray = new THREE.Raycaster(), plane = new THREE.Plane(), at = new THREE.Vector3(), ndc = new THREE.Vector2();
function point(e: PointerEvent): [number, number] | null {
  if (flat) { const s = SCREEN.h / innerHeight; return [e.clientX * s, e.clientY * s]; }
  ndc.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
  ray.setFromCamera(ndc, camera); model.group.updateMatrixWorld(true);
  plane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1).transformDirection(model.group.matrixWorld), at.set(0, 0, PHONE.d / 2).applyMatrix4(model.group.matrixWorld));
  if (!ray.ray.intersectPlane(plane, at)) return null;
  model.group.worldToLocal(at);
  return [(at.x / LIT.w + 0.5) * SCREEN.w, (0.5 - at.y / LIT.h) * SCREEN.h];
}
let turning = false;
addEventListener("pointerdown", e => { if (e.button) { turning = true; return; } ui.touchKeys = e.pointerType === "touch"; const p = point(e); if (p) ui.down(e.pointerId, p[0], p[1], e.timeStamp / 1000); });
addEventListener("pointermove", e => { if (turning) { model.group.rotation.y += e.movementX * 0.008; model.group.rotation.x += e.movementY * 0.008; return; } const p = point(e); if (p) ui.move(e.pointerId, p[0], p[1], e.timeStamp / 1000); });
addEventListener("pointerup", e => { turning = false; const p = point(e); if (p) ui.up(e.pointerId, p[0], p[1], e.timeStamp / 1000); });
addEventListener("wheel", e => ui.wheel(150, 320, e.deltaY * 0.6)); addEventListener("contextmenu", e => e.preventDefault());

const tool = {
  ui, model, renderer, camera, scene, view, draw,
  set hour(h: number) { hour = h; light(); },
  step: (dt = 1 / 60) => { const t0 = performance.now(); ui.control(news, dt); Object.assign(news, none); const drew = ui.step(dt); return drew ? performance.now() - t0 : 0; },
  pad: (n: Partial<PadNews>) => Object.assign(news, { kind: "xbox" }, n), ready: false, run: !q.has("still"),
};
(window as unknown as { phone: typeof tool }).phone = tool;
void loadFonts().then(async () => {
  ui.size(renderer, Number(q.get("high") ?? (flat ? innerHeight * devicePixelRatio : 1280)));
  ui.attach(document.body);
  if (q.has("ar")) ui.settings.set("tongue", "ar");
  ui.warm(renderer); ui.wake();
  await ui.fetchAll();
  if (!q.has("lock")) ui.unlock();
  if (q.get("app")) ui.open(q.get("app")!);
  for (let i = 0; i < 90; i++) { ui.step(1 / 60); if (i % 10 === 0) await new Promise(r => setTimeout(r, 0)); }
  draw();
  tool.ready = true;
  let last = performance.now(), slow = 0;
  const loop = (): void => { requestAnimationFrame(loop); if (!tool.run) return; const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now; const ms = tool.step(dt); slow = Math.max(slow * 0.98, ms); info.textContent = `${ms.toFixed(2)} ms (worst lately ${slow.toFixed(2)})  drawn ${ui.drawn}\n${model.triangles} triangles`; draw(); };
  if (tool.run) requestAnimationFrame(loop); else info.remove();
});
