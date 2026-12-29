import * as THREE from "three";
import "../world/env/fog3d";
import { ENV } from "../world/env/shared";
import { syncCarSky } from "../world/traffic/carMaterial";
import { AT_REST, Jet, loadJet, loadPatriot, loadRifle, loadWeapons, type JetPose } from "../world/real/military/jetModel";
import { Burners } from "../world/real/military/Burner";
import { Condensation } from "../world/real/military/Condensation";
import { JETS, type JetId } from "../world/real/military/types";

/**
 * The air force's models, to look at while making them: `jets.html?id=f16`; `__view({ az, el, dist, at: [x, y, z], fov, level, size, pose: { gear, canopy … } })`
 * draws it again from elsewhere (az 0: from the nose). `id=patriot`, `id=weapons`.
 */
const q = new URLSearchParams(location.search), id = q.get("id") ?? "f16", night = Number(q.get("night") ?? 0);
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(devicePixelRatio); renderer.setSize(innerWidth, innerHeight); renderer.shadowMap.enabled = true; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05; document.body.append(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(night ? "#070a14" : "#9dbcdc"); scene.fog = new THREE.Fog(night ? "#0a0d16" : "#cdd6dc", 300, 3000);
const sun = new THREE.DirectionalLight(night ? "#8fa6d8" : "#fff1d6", night ? 0.5 : 2.9); sun.position.set(26, 42, 30); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); const c = sun.shadow.camera; c.left = c.bottom = -30; c.right = c.top = 30; c.far = 160; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
scene.add(new THREE.HemisphereLight(night ? "#1c2440" : "#cfe2ff", night ? "#0c0b09" : "#b59a6c", night ? 0.9 : 1.0), sun);
ENV.night.value = night; ENV.weatherTex.value = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); ENV.weatherTex.value.needsUpdate = true; syncCarSky((scene.fog as THREE.Fog).color);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: "#8d8a83", roughness: 0.95 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
const cam = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.05, 2000);
let jet: Jet | null = null; const burners = new Burners(scene, 8, false), clouds = new Condensation(scene, 1, false);
if (id === "patriot") scene.add(await loadPatriot());
else if (id === "rifle") { const r = await loadRifle(), k = await loadRifle("ak47"); r.position.y = 1; k.position.y = 1.4; scene.add(r, k); }
else if (id === "weapons") { let x = -7; for (const [, w] of await loadWeapons()) { w.position.set(x, 1, 0); x += 0.95; scene.add(w); } }
else { jet = new Jet(await loadJet(id as JetId)); scene.add(jet.root); }
interface View { az?: number; el?: number; dist?: number; at?: [number, number, number]; fov?: number; level?: "near" | "mid" | "far"; size?: "sharp" | "half"; pose?: Partial<JetPose>; y?: number; cloud?: { wings: number; ropes: number; cone: number }; burner?: number; dry?: number; time?: number }
const w = window as unknown as { __view(v: View): Promise<void>; __ready: boolean; __info: unknown };
w.__view = async v => {
  if (jet) { jet.level(v.level ?? "near", v.size ?? "half"); for (let i = 0; i < 400 && !(jet as unknown as { farMat: unknown }).farMat || (v.level ?? "near") === "near" && !(jet as unknown as { mat: unknown }).mat; i++) await new Promise(r => setTimeout(r, 30)); jet.pose({ ...AT_REST, ...v.pose }); jet.root.position.y = v.y ?? 0; }
  const at = new THREE.Vector3(...(v.at ?? [0, 2, 0])), a = (v.az ?? 35) * Math.PI / 180, e = (v.el ?? 12) * Math.PI / 180, d = v.dist ?? 24; cam.fov = v.fov ?? 35; cam.updateProjectionMatrix();
  cam.position.set(at.x + d * Math.cos(e) * Math.sin(a), at.y + d * Math.sin(e), at.z + d * Math.cos(e) * Math.cos(a)); cam.lookAt(at); ENV.time.value = v.time ?? 3; ENV.lightDir.value.copy(sun.position).normalize(); clouds.begin(); if (v.cloud) clouds.add(id as JetId, jet!.root.position, jet!.root.quaternion, v.cloud, 0.3); clouds.done(); burners.begin(); if (jet) JETS[id as JetId].nozzles.forEach((n, i) => burners.add(new THREE.Vector3(...n.at).applyMatrix4(jet!.root.matrixWorld), jet!.root.quaternion, n.r, v.dry ?? 0, v.burner ?? 0, i * 0.37)); burners.done(); renderer.render(scene, cam); w.__info = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles };
};
w.__ready = true;
