import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { devOption } from "../core/dev";
import { touchFirst } from "../core/device";
import { addBodyShapes } from "./bodyShapes";
import type { Landmarks } from "./outfit";
import { figureOf, kitHas, wearOf } from "./people/look";
import { inWardrobe, playerBody, playerStyle, playerWears, PLAYER_SEED } from "./people/player";
import { phoneHair } from "./people/groom";
import { loadKit, meshes, type PeopleKit } from "./people/kit";
import { tailorFor, type Tailor } from "./people/tailor";
import { standKit, type KitBody } from "./people/stand";
import type { BodyParams, Sex } from "./params";
import { readUnrealPack } from "./unrealPack";

/**
 * The character files, loaded once: the two bodies (one skeleton, made by tools/build-characters.mjs
 * from Quaternius's CC0 packs, see ASSETS.md), the mannequin, and every animation clip, all from the
 * Unreal Game Animation Sample (tools/import-ue.mjs).
 */

export interface Body {
  sex: Sex;
  scene: THREE.Group;
  /** standing height of the model as made, metres */
  height: number;
  marks: Landmarks;
  /** the body's own material, when it comes with one (the mannequin's texture) */
  material?: THREE.MeshStandardMaterial;
}

export interface CharacterAssets {
  bodies: Record<Sex, Body>;
  /** Epic's mannequin on the game's skeleton (tools/build-mannequin.mjs), if the file is there */
  mannequin: Body | null;
  clips: Map<string, THREE.AnimationClip>;
  /**
   * What people are really made of (faces, clothes, headwear): null until its files are here. Until
   * then, or if they never come, people wear the painted bodies above.
   */
  people: PeopleBodies | null;
  /** whoever is wearing a painted body meanwhile, told when the kit comes */
  waiting: Set<() => void>;
  /** resolves once the clips loaded after the start (ue/index.json's "lazy" groups) are in `clips` */
  more: Promise<void>;
}

/** the people kit, and a man's and a woman's skeleton to put it on */
export interface PeopleBodies {
  kit: PeopleKit;
  /** the finest level of detail the crowd is worth here (a phone with the whole kit: the middle one) */
  finest: number;
  /** a phone's: the player's own clothes, whole (the rest of its kit has no near level). `forPlayer` sees to it */
  own?: PeopleKit | null;
  m: KitBody;
  f: KitBody;
  /** who makes their meshes, out of the game's way (none: made as they're needed) */
  tailor?: Tailor | null;
  /** who grows the player's hair out of the game's way, where that's not the crowd's tailor */
  barber?: Tailor | null;
  /** who makes the player's mesh with his shoes off and on again out of the game's way (his own, where his clothes are: started when it's first wanted, and `fitted` lets it go); not said: the crowd's tailor has his clothes too */
  fitter?: () => Tailor | null;
  fitted?: () => void;
}

/** how long the start waits for the people kit once everything else is here, ms */
const KIT_GRACE = 4000;

/** a short mark of each file's bytes (vite.config.ts; none in the tests), for its address: no browser puts an old one it kept with new code */
declare const __CHARACTER_FILES__: Record<string, string>;
const VERSIONS: Record<string, string> = typeof __CHARACTER_FILES__ === "undefined" ? {} : __CHARACTER_FILES__;
const url = (f: string) => `${import.meta.env.BASE_URL}assets/characters/${f}${VERSIONS[f] ? `?v=${VERSIONS[f]}` : ""}`;

/** Where the body's landmarks are in its resting pose, in the mesh's own coordinates. */
function landmarks(mesh: THREE.SkinnedMesh): Landmarks {
  const inv = mesh.bindMatrix.clone().invert();
  const at = (name: string) => {
    const i = mesh.skeleton.bones.findIndex(b => b.name === name);
    if (i < 0) throw new Error(`the body has no ${name} bone`);
    return new THREE.Vector3().setFromMatrixPosition(mesh.skeleton.boneInverses[i]!.clone().invert()).applyMatrix4(inv);
  };
  return {
    neckY: at("neck_01").y - 0.005,
    neckZ: at("neck_01").z,
    waistY: at("spine_01").y + 0.01,
    kneeY: at("calf_l").y,
    ankleY: at("foot_l").y,
    armX: Math.abs(at("upperarm_l").x) - 0.01,
    elbowX: Math.abs(at("lowerarm_l").x),
    wristX: Math.abs(at("hand_l").x),
  };
}

async function body(loader: GLTFLoader, sex: Sex, file: string): Promise<Body> {
  const gltf = await loader.loadAsync(url(file));
  const meshes: THREE.SkinnedMesh[] = [];
  gltf.scene.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh); });
  if (!meshes.length) throw new Error(`${file} has no body`);
  gltf.scene.updateMatrixWorld(true);
  for (const m of meshes) addBodyShapes(m);
  // height is the top of the skinned body in its bind pose (raw vertex bounds can sit above it)
  let top = 0;
  for (const m of meshes) {
    m.skeleton.pose();
    m.computeBoundingBox();
    top = Math.max(top, m.boundingBox!.clone().applyMatrix4(m.matrixWorld).max.y);
  }
  const own = meshes[0]!.material as THREE.MeshStandardMaterial;
  return { sex, scene: gltf.scene, height: top, marks: landmarks(meshes[0]!), material: own.map ? own : undefined };
}

/**
 * Clips from Epic's Game Animation Sample, moved onto the game's skeleton by tools/import-ue.mjs:
 * the groups listed in ue/index.json. Each clip's userData holds what the converter kept with it
 * (see UnrealClipData). Optional: the game runs without them.
 */
let ueIndex: Promise<{ groups: string[]; lazy: string[]; formats: Record<string, string> }> | null = null;
function unrealIndex() {
  ueIndex ??= fetch(url("ue/index.json"))
    .then(r => (r.ok ? r.json() : {}))
    .then((j: { groups?: string[]; lazy?: string[]; formats?: Record<string, string> }) => ({ groups: j.groups ?? [], lazy: j.lazy ?? [], formats: j.formats ?? {} }))
    .catch(() => ({ groups: [], lazy: [], formats: {} }));
  return ueIndex;
}

/**
 * What a phone does without: the sample's second, loose way of walking, running, crouching, jumping and climbing. Unpacked
 * it's a hundred megabytes, half of all the moves there are, and a phone closes a page that takes too much. The same moves
 * are there in the other style, which is taken in their place (Matcher.has, Crowd's walks).
 */
const SPARED = /^(walk|run|sprint|crouch|jump|slide|traversal)-relaxed$/;
const together = <T, R>(list: readonly T[], one: (t: T) => Promise<R>): Promise<R[]> => Promise.all(list.map(one));
async function inTurn<T, R>(list: readonly T[], one: (t: T) => Promise<R>): Promise<R[]> { const out: R[] = []; for (const t of list) out.push(await one(t)); return out; }

async function loadUnrealClips(loader: GLTFLoader, lazy: boolean): Promise<THREE.AnimationClip[]> {
  const index = await unrealIndex();
  const phone = typeof location !== "undefined" && touchFirst();
  const groups = index.groups.filter(g => index.lazy.includes(g) === lazy && !(phone && SPARED.test(g)));
  // packed groups (tools/import-ue.mjs's .bin): read here; the rest are glTF
  const packed = groups.filter(g => index.formats[g] === "bin");
  // (a phone reads them one after another: each file's own bytes are let go of before the next one's come)
  const fromPacks = await (phone ? inTurn : together)(packed, g =>
    fetch(url(`ue/${g}.bin`)).then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`ue/${g}.bin`)))).then(readUnrealPack).catch(e => { console.warn(e); return []; }));
  const files = await Promise.all(groups.filter(g => index.formats[g] !== "bin").map(g => loader.loadAsync(url(`ue/${g}.glb`)).catch(() => null)));
  const out: THREE.AnimationClip[] = fromPacks.flat();
  for (const gltf of files) {
    if (!gltf) continue;
    const json = gltf.parser.json as { animations?: { name?: string; extras?: Record<string, unknown> }[] };
    const extras = new Map((json.animations ?? []).map(a => [a.name, a.extras ?? {}]));
    for (const c of gltf.animations) {
      c.userData = { ...(extras.get(c.name) ?? {}) };
      out.push(c);
    }
  }
  return out;
}

/**
 * The moves' files, the heaviest there are, into the browser's own cache while the main menu's up: one at a time, their
 * bytes let go of as they come, and none begun once `stop`'s been given. The game asks for them again, and finds them there.
 */
export async function fetchAhead(stop: AbortSignal): Promise<void> {
  if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
  const index = await unrealIndex(), phone = touchFirst();
  const files = index.groups.filter(g => index.formats[g] === "bin" && !(phone && SPARED.test(g))).sort((a, b) => +index.lazy.includes(a) - +index.lazy.includes(b)).map(g => `ue/${g}.bin`);
  for (const f of files) {
    if (stop.aborted) return;
    try {
      const r = (await fetch(url(f), { priority: "low" })).body?.getReader();
      while (r && !(await r.read()).done);
    } catch { return; }
  }
}

/** What tools/import-ue.mjs keeps with each Unreal clip (in clip.userData). */
export interface UnrealClipData {
  source: "ue-gasp";
  /** the folder it came from in the sample (Traversal/Mantle, Run, Crouch ...) */
  folder?: string;
  /** average travel over the clip, m/s */
  speed: number;
  loops: boolean;
  /** the root's path: positions (x, y, z per frame, metres, +z forward) and turn (radians) */
  root: { p: number[]; yaw: number[] };
  fps: number;
  /** foot sync markers: [name, time] */
  sync?: [string, number][];
  /** when each foot is planted: [on, off] times */
  contact_l?: [number, number][];
  contact_r?: [number, number][];
  /** motion-warping windows (traversal moves): which target, when */
  warps?: { target: string; start: number; end: number; ignoreZ: boolean; kind: string }[];
}

/** The same, as the player's body is to see them: on a phone their kit is his own, once it's here. */
export function forPlayer(assets: CharacterAssets): CharacterAssets {
  let had: PeopleBodies | null = null, his: PeopleBodies | null = null, fits: Tailor | null = null;
  return Object.create(assets, {
    people: {
      get: () => {
        const p = assets.people;
        if (!p?.own) return p;
        if (had !== p || his?.kit !== p.own) { had = p; his = { ...p, kit: p.own, finest: 0, tailor: null, barber: p.tailor, fitter: () => (fits ??= tailorFor(p.own!)), fitted: () => { fits?.close(); fits = null; } }; }
        return his;
      },
    },
  }) as CharacterAssets;
}

/**
 * What the player is about to put on is here: on a phone the clothes he doesn't come in are fetched the first time
 * one of them is asked for. (If they can't be had he wears them as the crowd does.)
 */
export async function hisClothes(people: PeopleBodies | null, p: BodyParams): Promise<void> {
  const own = people?.own;
  if (!people || !own || p.mannequin) return;
  const wants = figureOf(p, wearOf(p)).parts.filter(n => people.kit.has(n)), short = () => wants.some(n => !own.has(n));
  if (!short()) return;
  try { own.join(await (more ??= meshes(url("people/people-own-more.bin")))); } catch (e) { more = null; console.warn("the player's clothes:", e); }
  if (short()) people.own = null;
}
let more: Promise<ArrayBuffer> | null = null;

let loading: Promise<CharacterAssets> | null = null;

export function loadCharacters(): Promise<CharacterAssets> {
  loading ??= (async () => {
    const loader = new GLTFLoader();
    // the Unreal clips are meshopt-compressed (tools/import-ue.mjs)
    loader.setMeshoptDecoder(MeshoptDecoder);
    // (?people=0: without it, to compare)
    // (a phone's kit has no near level, and the player is always close: his own clothes come whole besides. In a dress
    // that isn't in the menu's wardrobe, `?player=`, the whole kit does)
    const small = typeof location !== "undefined" && touchFirst(), wears = playerWears(), dressed = wears !== "mannequin";
    const own = small && inWardrobe(wears), whole = !small || (dressed && !own);
    const off = typeof location !== "undefined" && devOption("people") === "0";
    const people = off ? Promise.resolve(null) : loadKit(f => url(`people/${f}`), !whole, small, own).catch((e: unknown) => { console.warn("people kit:", e); return null; });
    const [male, mannequin] = await Promise.all([
      body(loader, "male", "body-male.glb"),
      // made by tools/build-mannequin.mjs (optional: the game runs without it)
      body(loader, "male", "body-mannequin.glb").catch(() => null),
    ]);
    // every clip is the Unreal sample's
    const clips = new Map<string, THREE.AnimationClip>();
    for (const c of await loadUnrealClips(loader, false)) clips.set(c.name, c);
    // the rest (other styles, interactions, poses ...) while the game runs
    const more = loadUnrealClips(loader, true).then(list => { for (const c of list) if (!clips.has(c.name)) clips.set(c.name, c); });
    const assets: CharacterAssets = { bodies: { female: male, male }, mannequin, people: null, waiting: new Set(), clips, more };
    const come = people.then(async got => {
      if (!got) return;
      const { kit } = got;
      phoneHair(small);
      // (people wear the newer pieces where this kit has them)
      kitHas(n => kit.wears(n));
      const come: PeopleBodies = { kit, own: got.own, finest: small && whole ? 1 : 0, m: standKit(kit, "m", male.scene), f: standKit(kit, "f", male.scene), tailor: tailorFor(kit) };
      if (got.own) await hisClothes(come, playerBody(wears, PLAYER_SEED, false, playerStyle()));
      assets.people = come;
      for (const tell of [...assets.waiting]) tell();
      assets.waiting.clear();
      // (a phone's crowd wears plainer things of the same kind till the rest has come)
      if (kit.header.later) assets.more.then(() => meshes(url("people/people-lite-more.bin"))).then(b => { kit.join(b); come.tailor?.join(b); }, (e: unknown) => console.warn("the rest of the crowd's clothes:", e));
    });
    // (nearly always here by now; if it's slow, people start in the painted bodies and change)
    await Promise.race([come, new Promise(r => setTimeout(r, KIT_GRACE))]);
    // (only then is the painted woman wanted: 1.2 MB)
    if (!assets.people) assets.bodies.female = await body(loader, "female", "body-female.glb").catch(() => male);
    return assets;
  })();
  return loading;
}
