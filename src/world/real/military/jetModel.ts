import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { carEnvMap } from "../../traffic/carSky";
import { lit } from "../../env/shared";
import { fetchRetry } from "../fetchRetry";
import type { JetId, WeaponId } from "./types";

/**
 * The air force's models as the game draws them. Close by, an aircraft is its parts, every triangle it came with, each part that moves
 * turning about its own hinge (its own x); further off, one skin, simplified; from miles away, a lighter one still.
 *
 * Its pictures come in two sizes: as they were made (4096, `sharp`), for whoever's close to one on a computer, and half that. A picture's
 * kept while anything's drawn with it, and let go when nothing is.
 */
const BASE = import.meta.env.BASE_URL + "assets/military/";
const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
const glb = async (name: string): Promise<THREE.Group> => (await loader.parseAsync(await (await fetchRetry(`${BASE}${name}.glb`)).arrayBuffer(), "")).scene;

// ---- pictures ------------------------------------------------------------------------------------------------------------------------
type Size = "sharp" | "half" | "far";
export interface Skin { size: Size; map: THREE.Texture; orm: THREE.Texture | null; normal: THREE.Texture | null }
const skins = new Map<string, { users: number; skin: Promise<Skin>; bin: () => void }>();
async function picture(url: string, colour: boolean, anisotropy: number): Promise<THREE.Texture> {
  const b = await createImageBitmap(await (await fetchRetry(url)).blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" }), t = new THREE.Texture(b);
  // (these pictures are the right way up already, as the model has them)
  t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = anisotropy; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true;
  // (once it's on the graphics card, the copy here can go)
  t.onUpdate = () => { b.close(); t.onUpdate = null; };
  return t;
}
/** The big ones have no bumps of their own; their gloss is a small picture. */
const PLAIN: readonly JetId[] = ["b52", "e767"];
/** Take a picture of an aircraft's skin, to be given back with `dropSkin` when it's no longer drawn. */
export function takeSkin(id: JetId, size: Size): Promise<Skin> {
  const k = `${id}|${size}`; let s = skins.get(k);
  if (!s) {
    const end = size === "half" ? "-2k" : "", an = size === "far" ? 2 : 8, got: THREE.Texture[] = [], one = async (n: string, colour: boolean) => { const t = await picture(`${BASE}${id}-${n}.webp`, colour, an); got.push(t); return t; };
    const skin = size === "far" ? one("far", true).then(map => ({ size, map, orm: null, normal: null }))
      : Promise.all([one(`skin${end}`, true), one(`orm${end}`, false), PLAIN.includes(id) ? null : one(`normal${end}`, false)]).then(([map, orm, normal]) => ({ size, map: map!, orm: orm!, normal: normal ?? null }));
    s = { users: 0, skin, bin: () => { for (const t of got) t.dispose(); } }; skins.set(k, s);
    skin.catch(() => { skins.delete(k); });
  }
  s.users++; return s.skin;
}
export function dropSkin(id: JetId, size: Size): void {
  const k = `${id}|${size}`, s = skins.get(k); if (!s || --s.users > 0) return;
  skins.delete(k); void s.skin.then(s.bin, () => { /* never came */ });
}

// ---- materials -----------------------------------------------------------------------------------------------------------------------
/** its paint: dull, a little of the sky in it, more where it's bare metal */
function paint(skin: Skin): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map: skin.map, roughnessMap: skin.orm, metalnessMap: skin.orm, normalMap: skin.normal, roughness: skin.orm ? 1 : 0.55, metalness: skin.orm ? 1 : 0, side: THREE.DoubleSide, envMap: carEnvMap(), envMapIntensity: 0.9 });
  return lit(m);
}
let bareOf: THREE.MeshStandardMaterial | null = null;
const bare = () => bareOf ??= new THREE.MeshStandardMaterial({ color: 0x8a8f92, roughness: 0.6, side: THREE.DoubleSide });
let glassOf: THREE.MeshPhysicalMaterial | null = null, hudOf: THREE.MeshBasicMaterial | null = null, lampOf: THREE.MeshBasicMaterial | null = null;
/** its canopy: clear, faintly gold, the sky across it */
const glass = () => glassOf ??= lit(new THREE.MeshPhysicalMaterial({ color: 0x2b2414, transparent: true, opacity: 0.3, roughness: 0.04, metalness: 0, envMap: carEnvMap(), envMapIntensity: 1.5, side: THREE.DoubleSide, depthWrite: false }));
const hud = () => hudOf ??= new THREE.MeshBasicMaterial({ color: 0x39ff6a, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
const lamp = () => lampOf ??= new THREE.MeshBasicMaterial({ color: 0xdadfe6 });

// ---- models --------------------------------------------------------------------------------------------------------------------------
export interface JetModel { id: JetId; parts: THREE.Group; far: Record<"midDown" | "midUp" | "farDown" | "farUp", THREE.BufferGeometry> & { place: Record<string, THREE.Matrix4> } }
const models = new Map<JetId, Promise<JetModel>>();
export const loadJet = (id: JetId): Promise<JetModel> => {
  let m = models.get(id);
  if (!m) { m = Promise.all([glb(id), glb(`${id}-far`)]).then(([parts, f]) => { const far = { place: {} } as JetModel["far"]; f.updateMatrixWorld(true); f.traverse(o => { if (o instanceof THREE.Mesh) { const n = (o.name || o.parent!.name) as "midDown"; far[n] = o.geometry as THREE.BufferGeometry; far.place[n] = o.matrixWorld.clone(); } }); return { id, parts, far }; }); m.catch(() => models.delete(id)); models.set(id, m); }
  return m;
};

/** how its parts stand: gear 1 down … 0 up; canopy 0 shut … 1 open; the rest −1 … 1: pitch + nose up, roll + to the left, yaw + to the right; flap 0 … 1 */
export interface JetPose { gear: number; canopy: number; pitch: number; roll: number; yaw: number; flap: number }
export const AT_REST: JetPose = { gear: 1, canopy: 0, pitch: 0, roll: 0, yaw: 0, flap: 0 };
const D = Math.PI / 180;
/** how far each part turns at the most, degrees: tail planes one way, flaps down, rudders, ailerons */
const THROW: Record<JetId, { tail: number; flap: number; rudder: number; aileron: number }> = {
  f16: { tail: 22, flap: 20, rudder: 26, aileron: 18 }, f15: { tail: 22, flap: 30, rudder: 24, aileron: 18 }, f18: { tail: 22, flap: 34, rudder: 24, aileron: 22 },
  a10: { tail: 20, flap: 24, rudder: 22, aileron: 20 }, b52: { tail: 15, flap: 26, rudder: 14, aileron: 0 }, e767: { tail: 18, flap: 26, rudder: 18, aileron: 16 },
};

/** One aircraft, near or far. Set its place on `root`, its parts with `pose`, how it's drawn with `level`. */
export class Jet {
  readonly root = new THREE.Group();
  private readonly near = new THREE.Group();
  private readonly one: THREE.Mesh;
  private readonly at = new Map<string, { o: THREE.Object3D; rest: THREE.Quaternion; fold: number }>();
  private readonly skinned: THREE.Mesh[] = [];
  private mat: THREE.MeshStandardMaterial | null = null; private farMat: THREE.MeshStandardMaterial | null = null;
  private held: Size | null = null; private wanted: Size | null = null; private gone = false;
  private shown: "near" | "mid" | "far" = "far"; private gearDown = true;
  constructor(readonly model: JetModel) {
    this.one = new THREE.Mesh(model.far.farDown); this.one.matrixAutoUpdate = false; this.one.castShadow = true; this.one.visible = false;
    const copy = model.parts.clone(true); this.near.add(copy); this.near.visible = false;
    copy.traverse(o => {
      if (o instanceof THREE.Mesh) { const k = (o.material as THREE.Material).name; o.castShadow = k === "skin"; o.receiveShadow = k === "skin"; if (k === "skin") this.skinned.push(o); else o.material = k === "glass" ? glass() : k === "hud" ? hud() : lamp(); if (k === "glass") o.renderOrder = 3; }
      if (o.name && o.name !== "Scene") this.at.set(o.name, { o, rest: o.quaternion.clone(), fold: ((o.userData.fold as number | undefined) ?? 0) * D });
    });
    this.root.add(this.near, this.one); this.root.name = `jet-${model.id}`;
    void takeSkin(model.id, "far").then(s => { if (this.gone) return; this.farMat = paint(s); this.one.material = this.farMat; this.dress(); });
  }
  /** a part's own node (its hinge its place), for hanging something on it */
  part(name: string): THREE.Object3D | null { return this.at.get(name)?.o ?? null; }
  private turn(name: string, a: number): void { const p = this.at.get(name); if (p) p.o.quaternion.copy(p.rest).multiply(Q.setFromAxisAngle(X, a)); }
  pose(p: JetPose): void {
    const t = THROW[this.model.id], id = this.model.id, down = p.gear > 0.002; this.gearDown = p.gear > 0.5;
    if (this.shown !== "near") { this.dress(); return; }
    // (a jet's tail planes turn together to pitch and against each other to roll)
    const jet = id !== "a10" && id !== "b52" && id !== "e767", mix = (s: number) => Math.max(-1, Math.min(1, p.pitch - (jet ? 0.35 : 0) * p.roll * s)) * t.tail * D;
    this.turn("tailLeft", mix(-1)); this.turn("tailRight", mix(1));
    // (TE up on the side it rolls towards; the F-16's flaps are its ailerons too)
    const flap = -p.flap * t.flap * D, ail = p.roll * t.aileron * D, both = id === "f16";
    this.turn("flapLeft", flap + (both ? ail : 0)); this.turn("flapRight", flap - (both ? ail : 0)); this.turn("aileronLeft", ail); this.turn("aileronRight", -ail);
    this.turn("rudder", p.yaw * t.rudder * D); this.turn("rudderLeft", p.yaw * t.rudder * D); this.turn("rudderRight", p.yaw * t.rudder * D);
    this.turn("canopy", p.canopy * (this.at.get("canopy")?.fold ?? 0));
    // (the legs swing into their wells, and then its doors are shut)
    for (const [n, q] of this.at) if (n.startsWith("leg")) { q.o.visible = down; this.turn(n, (1 - ease(p.gear)) * q.fold); }
    const well = this.at.get("well"), shut = this.at.get("shut"); if (well) well.o.visible = down; if (shut) shut.o.visible = !down;
  }
  /** near: every part; mid, far: one skin. `size`: how sharp its pictures are close by. */
  level(l: "near" | "mid" | "far", size: "sharp" | "half" = "half"): void {
    this.shown = l; if (l === "near") this.want(size); else if (this.wanted) this.want(null); this.dress();
  }
  private want(size: "sharp" | "half" | null): void {
    if (this.wanted === size) return; this.wanted = size;
    if (!size) { const h = this.held; this.held = null; this.mat?.dispose(); this.mat = null; for (const m of this.skinned) m.material = bare(); // (nothing holds on to pictures that are gone)
      if (h) dropSkin(this.model.id, h); return; }
    void takeSkin(this.model.id, size).then(s => {
      if (this.gone || this.wanted !== size) { dropSkin(this.model.id, size); return; }
      const h = this.held; this.mat?.dispose(); this.mat = paint(s); for (const m of this.skinned) m.material = this.mat; this.held = size; if (h) dropSkin(this.model.id, h); this.dress();
    }, () => { this.wanted = this.held; });
  }
  /** (till its close pictures have come it's drawn as from further off) */
  private dress(): void {
    const near = this.shown === "near" && this.mat !== null; this.near.visible = near; this.one.visible = !near && this.farMat !== null; if (near) return;
    const k = `${this.shown === "far" ? "far" : "mid"}${this.gearDown ? "Down" : "Up"}` as "midDown"; this.one.geometry = this.model.far[k]; this.one.matrix.copy(this.model.far.place[k]!); this.one.matrixWorldNeedsUpdate = true;
  }
  dispose(): void { this.gone = true; this.want(null); this.root.removeFromParent(); this.farMat?.dispose(); if (this.farMat) dropSkin(this.model.id, "far"); }
}
const X = new THREE.Vector3(1, 0, 0), Q = new THREE.Quaternion(), ease = (t: number) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };

// ---- the launcher, and the weapons -----------------------------------------------------------------------------------------------------
let arms: Promise<Map<WeaponId, THREE.Object3D>> | null = null, sam: Promise<THREE.Group> | null = null;
const lights = (g: THREE.Object3D): void => g.traverse(o => { if (o instanceof THREE.Mesh) { const m = o.material as THREE.MeshStandardMaterial; m.envMap = carEnvMap(); m.envMapIntensity = 0.6; lit(m); o.castShadow = o.receiveShadow = true; } });
/** each weapon by its name, about its own middle, nose +z (the file has them the other way about), metres. Copy (`clone()`) what's returned. */
export const loadWeapons = (): Promise<Map<WeaponId, THREE.Object3D>> => arms ??= glb("weapons").then(g => { lights(g); return new Map(g.children.map(c => { c.rotation.y = Math.PI; return [c.name as WeaponId, c] as const; })); });
/** the Patriot launcher with its lorry, its cab towards +z, on the ground */
export const loadPatriot = (): Promise<THREE.Group> => sam ??= glb("patriot").then(g => { lights(g); return g; });
/** the HIMARS in its parts, its cab towards +z (tools/build-himars.mjs): `truck_`, `turn_`, `pod_`, `barrel_`, `rod_` */
export const loadHimars = (): Promise<THREE.Group> => glb("himars").then(g => { lights(g); return g; });
/** the soldiers' rifles: the muzzle +z, up +y, the middle of the grip (where the right hand closes) at 0; 84 and 88 cm long, some 9,000 triangles
 *  each: share the geometry between everyone who carries one */
const rifles = new Map<"m4a1" | "ak47", Promise<THREE.Object3D>>();
export function loadRifle(which: "m4a1" | "ak47" = "m4a1"): Promise<THREE.Object3D> {
  let r = rifles.get(which);
  if (!r) rifles.set(which, r = glb(which).then(g => { lights(g); if (which === "m4a1") g.traverse(o => { if (o instanceof THREE.Mesh) { const m = o.material as THREE.MeshStandardMaterial; m.metalness = 0.55; m.envMapIntensity = 1.6; m.color.setScalar(1.9); } }); return g; }));
  return r;
}
