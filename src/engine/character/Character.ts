import * as THREE from "three";
import { SIGHT } from "../core/sight";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { CharacterAssets, UnrealClipData } from "./assets";
import { SHAPES, shapeWeights } from "./bodyShapes";
import { outfitMaterial } from "./outfit";
import { massOf, type BodyParams, type Look } from "./params";
import { buildFigure, drapeOf, hairJob, type Figure } from "./people/build";
import { Cloak, HUNG } from "./people/cloak";
import { FINE_WITHIN } from "./people/fine";
import { keepHair, type Coiffure } from "./people/groom";
import { afresh, figureOf, paintOf, wearOf } from "./people/look";
import { toGround, unshod } from "./unshod";
import { PersonMaterial, shadowOf } from "./people/material";
import { unpack, type Sewn, type Tailor } from "./people/tailor";
import { partSegment, type PartDef } from "../ragdoll/Ragdoll";
import { quicken, sleep } from "./bones";
import { stillFace, type FaceState } from "./faceLife";

/** Bones whose distance from their parent sets a proportion (lengthening the bone, not fattening it). */
const LEG = ["calf_l", "calf_r", "foot_l", "foot_r"];
const ARM = ["lowerarm_l", "lowerarm_r", "hand_l", "hand_r"];
const SHOULDER = ["upperarm_l", "upperarm_r"];
/** transitions: how fast the old pose's motion dies away (half-life 0.07 s) */
const LAMBDA = Math.LN2 / 0.07;
/** how far a knee goes (radians): a touch short of straight, to folded with the heel near the seat, easing up to either */
const kneeStop = (bent: number) => (bent < 0.25 ? 0.03 + 0.22 * Math.exp((bent - 0.25) / 0.22) : bent > 2.2 ? 2.5 - 0.3 * Math.exp((2.2 - bent) / 0.3) : bent);
/** about how much of a person's height is leg */
const LEG_SHARE = 0.47;
/** the kit's people: how far off each level of detail is used, m (on a screen seen at about 50°) */
const LEVELS = [8.3, 26, Infinity];
/** and that they're made this many times as far off, before they're needed */
const AHEAD = 1.4;
/**
 * The net a robe hangs on, points round and down: the player's; everyone else's, half as many; and a
 * kameez's, short as it is (its squares as big, but as many round, or its front gathers up). And how far
 * off a robe still moves, m.
 */
const NET_FINE = [32, 19] as const, NET_PLAIN = [20, 12] as const, NET_SHORT = [28, 9] as const, HANGS_TO = 18;
/** everyone whose robe hangs now: how far off they are, and when they were last drawn, ms */
const HUNG_NOW = new Set<{ far: number; drawn: number }>();
const EXT = new THREE.Quaternion(), TURN = new THREE.Quaternion(), AXIS = new THREE.Vector3();
/** how long the player waits for his hair to be grown elsewhere before it's grown on the spot, ms */
const HAIR_WAIT = 1500;
/** building a person's mesh takes a few milliseconds: no more than one this often, ms */
const BUILD_EVERY = 12;

const NECK = new THREE.Vector3(), BACK = new THREE.Matrix4();
const under = (o: THREE.Object3D | null, top: THREE.Object3D): boolean => { while (o && o !== top) o = o.parent; return o === top; };

/** is `t` in one of these spans? (null: there are none to go by) */
function within(spans: readonly [number, number][] | undefined, t: number): boolean | null {
  if (!spans) return null;
  for (let i = 0; i < spans.length; i++) if (t >= spans[i]![0] && t <= spans[i]![1]) return true;
  return false;
}

/**
 * One person: the shared body, made into someone by their BodyParams (height, build, proportions,
 * clothes), playing animations. The same class is the player and every NPC.
 */
export class Character {
  /** move and turn this */
  readonly root = new THREE.Group();
  /**
   * Inside the root, holding the model: tilt it to lean the body (it pivots at the feet) and move it
   * down to lower the hips (foot placement). Its forward is +z.
   */
  readonly body = new THREE.Group();
  /** what the face is doing (FaceLife writes it, near enough to be seen; the material reads it) */
  readonly face: FaceState = stillFace();
  params!: BodyParams;
  /** kg, from height and build */
  mass = 70;
  /** how much bigger than the model as made (1 = as made) */
  scale = 1;

  /** in a lit room (or out of it): said by whoever sends them there */
  set indoors(on: boolean) { if (this.person) this.person.paint.indoors = on; }

  private model!: THREE.Object3D;
  private meshes: THREE.SkinnedMesh[] = [];
  private bones = new Map<string, THREE.Bone>();
  private rest = new Map<string, THREE.Vector3>();
  private mixer!: THREE.AnimationMixer;
  private current: THREE.AnimationAction | null = null;
  private currentName = "";
  private legK = 1;
  private armK = 1;
  private shoulderK = 1;
  private material: (THREE.MeshStandardMaterial & { setLook(look: Look): void }) | null = null;
  /** wearing the people kit: their paint, and their mesh at each level of detail made so far */
  private person: {
    paint: PersonMaterial; key: string;
    /** what they wore (`key`) when its pictures were last asked for in full */
    fine: string; shapes: (THREE.BufferGeometry | null)[]; level: number; want: number;
    /** their robe's cloth, if they wear one (undefined: not made yet); how much it carries now; how far off they were last drawn, m */
    cloak: Cloak | null | undefined; hangs: number; far: number; drawn: number;
    /** a finer mesh of theirs is being made (people/tailor.ts); the one they'll want next */
    asked: boolean; next: number;
    /** the player's: `key` as it was when hair was last sent for */
    hair: string;
  } | null = null;
  /** time since the robe last moved, s */
  private owed = 0;
  /** how many people besides the player may have a robe that moves by itself at once, and how many fewer just now (frames run long) */
  static robes = 8;
  static robesOff = 0;
  /** the finest level of detail they're drawn at (null: as the rest of the crowd) */
  finest: number | null = null;
  /** in a robe, that hangs well clear of the hips: their hands hang outside it */
  robed = false;
  /** as fine as the player, but one of several (another player's): their near shape's made by the tailor, not here in one go */
  sent = false;
  /** their robe is left as it's sewn, never hung and swung (sat in a car, seen through its glass): it takes none of the few robes that move */
  robeStill = false;
  /** The kit came late and the body changes for it: whoever drives this body does the change, if they keep hold of its bones. */
  whenKitCame: (() => void) | null = null;
  private readonly kitCame = () => {
    // (what they wear was picked before anybody knew which pieces there are)
    this.params = afresh(this.params);
    if (this.whenKitCame) { this.whenKitCame(); return; }
    this.apply(this.params);
    // (in the pose they were in, not the arms-out one the body is made in)
    this.update(0);
  };
  private static builtAt = 0;
  /** which body is built: "female", "male" or "mannequin", or the kit's "m" or "f" */
  private sexBuilt: string | null = null;
  private speeds = new Map<string, number>();
  private phases = new Map<string, number>();
  /** per clip: ground covered by the planted feet from the clip's start, at even steps through it */
  private paces = new Map<string, { d: Float32Array; total: number } | null>();
  /** blending from a held pose (where a ragdoll left the body) into the animation */
  private recovering: { from: Map<THREE.Bone, { q: THREE.Quaternion; p: THREE.Vector3 }>; t: number; dur: number } | null = null;
  /**
   * Transitions (dead blending, an inertialization method): when the clip changes, the old pose keeps
   * moving the way it was moving, slowing to a stop, and the new clip blends in over it. Nothing
   * snaps, nothing freezes, and the new clip is in charge at once (no crossfade of two clips).
   */
  private readonly inertia = { on: false, q: new Float64Array(0), w: new Float64Array(0), side: new Int8Array(0), p: new THREE.Vector3(), v: new THREE.Vector3(), t: 0, dur: 0 };
  /** which of `animBones` are the shins */
  private knees = [-1, -1];
  /** the bones the animation drives, and their last two poses as shown (for how fast they move): four numbers a bone */
  private animBones: THREE.Bone[] = [];
  private shownQ: Float64Array = new Float64Array(0);
  private prevQ: Float64Array = new Float64Array(0);
  private shownP = new THREE.Vector3();
  private prevP = new THREE.Vector3();
  private shownDt = 0;
  /** the pose as the mixer left it (the blend is undone before the mixer runs again) */
  private pureQ: Float64Array = new Float64Array(0);
  private rawP = new THREE.Vector3();
  private pureSet = false;
  /** the two clips blended by speed (walk and run), while that's what's playing */
  private blendPair: { a: THREE.AnimationAction; b: THREE.AnimationAction; names: [string, string]; fadeIn: number; fadeTime: number } | null = null;

  constructor(private readonly assets: CharacterAssets, params: BodyParams) {
    this.root.add(this.body);
    this.apply(params);
  }

  /** Become this person (rebuilding the body only when switching between female and male). */
  apply(params: BodyParams): void {
    this.params = structuredClone(params);
    const kind = params.mannequin && this.assets.mannequin ? "mannequin" : this.assets.people ? (params.sex === "female" ? "f" : "m") : params.sex;
    if (this.sexBuilt !== kind) this.build(kind);
    // (the kit isn't here yet: dressed as soon as it is)
    if (!this.assets.people && kind !== "mannequin") this.assets.waiting?.add(this.kitCame);
    const p = this.params;
    // build
    const w = shapeWeights(p.weight, p.muscle);
    for (const m of this.meshes) {
      const dict = m.morphTargetDictionary ?? {};
      for (const s of SHAPES) {
        const i = dict[s];
        if (i !== undefined && m.morphTargetInfluences) m.morphTargetInfluences[i] = w[s];
      }
    }
    // proportions
    this.legK = 1 + 0.09 * p.legs;
    this.armK = 1 + 0.09 * p.arms;
    this.shoulderK = 1 + 0.2 * p.shoulders;
    this.bones.get("Head")?.scale.setScalar(1 + 0.07 * p.head);
    this.proportions();
    // height: the whole body scales, allowing for the legs already being longer or shorter
    const body = this.bodyOf(kind);
    this.scale = p.height / 100 / (body.height * (1 + LEG_SHARE * (this.legK - 1)));
    this.model.scale.setScalar(this.scale);
    this.mass = massOf(p);
    this.speeds.clear();
    this.paces.clear();
    // (somebody else now: not seen in the last one's clothes while their own are made)
    if (this.person) this.dress(true);
    else this.material!.setLook(p.look);
  }

  /** Other clothes and another face, on the same body (its height, build and walk stay). */
  wear(look: Look): void {
    this.params.look = structuredClone(look);
    if (this.person) {
      this.dress();
      // (they're put on out of sight, mostly: a finer mesh is made once someone sees them near)
      this.person.want = this.person.level;
    } else this.material?.setLook(look);
  }

  /** what they're made of, in what they have on: their shoes too, unless those are off */
  private figure(bare = this.barefoot): ReturnType<typeof figureOf> { const f = figureOf(this.params, wearOf(this.params)); return bare ? unshod(f) : f; }

  /** their shoes are off (left at the door of a mosque) */
  barefoot = false;
  /** the same person with their shoes off, or on again, being made: at which level, and whether it's been sent for */
  private spare: { bare: boolean; key: string; level: number; shapes: (THREE.BufferGeometry | null)[]; sent: number } | null = null;
  /**
   * Shoes off, or on again. The other mesh is made out of the game's way, so ask (`now` false) as they walk up to
   * where it's done; then, `now`, they change if it's there. True once their feet are as asked. `force`: whatever
   * it takes, at once (out of sight).
   */
  feet(bare: boolean, now: boolean, force = false): boolean {
    if (bare === this.barefoot) { this.letGo(); return true; }
    const me = this.person;
    if (!me || force) { this.barefoot = bare; this.letGo(); if (me) this.dress(); return true; }
    const people = this.assets.people!, last = people.kit.levels - 1, key = JSON.stringify(this.figure(bare));
    if (this.spare?.key !== key) { this.letGo(); this.spare = { bare, key, level: me.level, shapes: Array.from({ length: people.kit.levels }, () => null), sent: -1 }; }
    const it = this.spare!, tailor = this.finest === 0 ? (people.fitter ? people.fitter() : people.tailor) : people.tailor;
    // (as they're seen now, and the far one, that everybody always has)
    const next = [it.level, last].find(l => !it.shapes[l]);
    if (next !== undefined && it.sent < 0) {
      const f = this.figure(bare), net = this.netFor(f, next), drape = net ? me.cloak?.drape ?? null : null;
      if (!tailor || tailor.lost) { if (now) it.shapes[next] = this.made(buildFigure(people.kit, f, next, drape, this.finest === 0 && drape ? 0 : undefined), bare); }
      else if (tailor.free) {
        it.sent = next;
        tailor.make({ figure: f, level: next, net: drape ? net : null, drape, ...(this.finest === 0 && drape ? { slim: 0 } : {}) }, sewn => {
          it.sent = -1;
          if (!sewn) return;
          const { shape } = unpack(sewn);
          if (it !== this.spare || me !== this.person) shape.dispose(); else it.shapes[next] = this.made(shape, bare);
        });
      }
    }
    if (!now || !it.shapes[it.level] || !it.shapes[last]) return false;
    for (const g of me.shapes) g?.dispose();
    me.shapes = it.shapes; me.key = key;
    this.spare = null; this.barefoot = bare;
    if (this.finest === 0 && bare === false) people.fitted?.();
    this.showLevel(it.level);
    return true;
  }
  /** a mesh just made: on its bare feet, if it has them */
  private made(g: THREE.BufferGeometry, bare = this.barefoot): THREE.BufferGeometry { return bare ? toGround(g) : g; }
  private letGo(): void { for (const g of this.spare?.shapes ?? []) g?.dispose(); this.spare = null; }

  /** the kit's person: the colours now, the mesh again if the body or what they wear has changed */
  private dress(anew = false): void {
    const me = this.person!, f = this.figure(), key = JSON.stringify(f);
    this.robed = f.parts.some(n => HUNG.has(n));
    if (key === me.key) { if (!me.hair) this.colours(f); return; }
    me.key = key;
    // (the player's head of hair is grown elsewhere first: a tenth of a second or two he'd see. He keeps what he has on till then)
    if (this.finest === 0 && me.shapes[me.level] && this.sendForHair(f, key)) return;
    // (anybody else's far shape, likewise: a cut of hair nobody's had yet is a tenth of a second)
    if (this.finest !== 0 && me.shapes[me.level] && this.sendForFar(f, key)) { if (anew) this.come(false); return; }
    me.hair = "";
    this.redress(f);
  }

  private colours(f: Figure): void {
    const p = this.params;
    this.person!.paint.dress(paintOf(p.look, wearOf(p), p.sex), f.sex, f.face, !!f.brow || f.parts.some(n => /^(hair|beard|lashes)_/.test(n)));
  }

  /** The player's hair, to be grown by a worker; false if there's none to grow, or nobody to do it. */
  private sendForHair(f: Figure, key: string): boolean {
    const me = this.person!, people = this.assets.people!, barber = people.barber ?? people.tailor, job = barber && !barber.lost ? hairJob(people.kit, f, 0) : null;
    if (!barber || !job) return false;
    me.hair = key;
    const come = (c: Coiffure | null) => {
      if (c) keepHair(job.key, c);
      // (he's changed again since, or gone)
      if (me !== this.person || me.hair !== key) return;
      me.hair = "";
      const level = me.level;
      this.redress(f);
      this.showLevel(me.want = level);
    };
    barber.comb(job, come);
    // (never long without his new clothes: his hair's grown here if nobody answers)
    setTimeout(() => come(null), HAIR_WAIT);
    return true;
  }

  /** Somebody of the crowd in other clothes, or somebody else now: the tailor makes how they look from afar, and they keep what they have on till it's here. False if there's no tailor. */
  private sendForFar(f: Figure, key: string): boolean {
    const me = this.person!, { kit, tailor } = this.assets.people!, last = kit.levels - 1;
    if (!tailor || tailor.lost) return false;
    me.hair = key;
    const come = (sewn: Sewn | null) => {
      const shape = sewn && this.made(unpack(sewn).shape);
      // (they've changed again since, or gone)
      if (me !== this.person || me.hair !== key) { shape?.dispose(); return; }
      me.hair = "";
      const want = me.want;
      this.redress(f, shape);
      me.want = want;
    };
    tailor.make({ figure: f, level: last, net: null, drape: null }, come);
    // (and never long without it: made here if nobody answers)
    setTimeout(() => come(null), HAIR_WAIT);
    return true;
  }

  /** here to be seen, or (somebody new, whose look is still being made) not yet */
  private come(here: boolean): void { this.here = here; if (this.model) this.model.visible = this.shown && here; }
  private here = true;

  /** other clothes, or another body: their meshes made again (`far`: the far one, if it's been made) */
  private redress(f: Figure, far: THREE.BufferGeometry | null = null): void {
    const me = this.person!, kit = this.assets.people!.kit;
    this.come(true);
    this.colours(f);
    for (const g of me.shapes) g?.dispose();
    me.cloak?.dispose();
    me.cloak = undefined;
    me.hangs = 0;
    me.paint.hang(null, 0);
    // the far one at once (it's quick to make); nearer ones as they're needed
    me.shapes = Array.from({ length: kit.levels }, () => null);
    me.level = kit.levels - 1;
    me.shapes[me.level] = far;
    me.want = Math.min(me.want, me.level);
    this.showLevel(me.level);
  }

  /** how many points the net of their robe has, if this is one (none at the far level: it never hangs there) */
  private netFor(f: Figure, level: number): readonly [number, number] | null {
    if (level >= this.assets.people!.kit.levels - 1) return null;
    return this.finest === 0 ? NET_FINE : f.parts.some(n => n.startsWith("kameez")) ? NET_SHORT : NET_PLAIN;
  }

  private showLevel(level: number): void {
    const me = this.person!;
    if (!me.shapes[level]) {
      const kit = this.assets.people!.kit, f = this.figure(), net = this.netFor(f, level);
      if (net && me.cloak === undefined) {
        const drape = drapeOf(kit, f, net[0], net[1]);
        me.cloak = drape && new Cloak(drape, this.finest !== 0);
      }
      // (the player's robe always hangs, clear of whole legs)
      me.shapes[level] = this.made(this.finest === 0 && net && me.cloak ? buildFigure(kit, f, level, me.cloak.drape, 0) : buildFigure(kit, f, level, net ? me.cloak?.drape : null));
    }
    me.level = level;
    this.meshes[0]!.geometry = me.shapes[level]!;
  }

  /** Have this level of detail made for them, for when it's needed. */
  private ask(level: number, tailor: Tailor): void {
    const me = this.person!, key = me.key;
    if (me.asked || !tailor.free) return;
    const f = this.figure();
    me.asked = true;
    tailor.make({ figure: f, level, net: me.cloak === null ? null : this.netFor(f, level), drape: me.cloak?.drape ?? null, ...(this.finest === 0 ? { slim: 0 } : {}) }, sewn => {
      me.asked = false;
      // (they've changed since, or gone)
      if (!sewn || me !== this.person || me.key !== key) return;
      const { shape, drape } = unpack(sewn);
      if (level < me.shapes.length - 1) me.cloak ??= drape && new Cloak(drape, this.finest !== 0);
      me.shapes[level]?.dispose();
      me.shapes[level] = this.made(shape);
      if (me.level === level) this.showLevel(level);
    });
  }

  /** the level of detail they're seen at (one step at a time, and one person at a time) */
  private keepLevel(): void {
    const me = this.person;
    if (!me) return;
    const tailor = this.finest === 0 && !this.sent ? null : this.assets.people!.tailor;
    if (tailor && !tailor.lost) {
      // (in what they had on, till what they've changed into is here)
      if (me.hair) return;
      if (!me.shapes[me.want]) this.ask(me.want, tailor);
      else if (!me.shapes[me.next]) this.ask(me.next, tailor);
      // (till it's here, the finest they have that's no finer than that)
      let level = me.want;
      while (!me.shapes[level]) level++;
      if (level !== me.level) this.showLevel(level);
      return;
    }
    if (me.want === me.level) return;
    if (!me.shapes[me.want]) {
      const now = performance.now();
      if (now - Character.builtAt < BUILD_EVERY) return;
      Character.builtAt = now;
    }
    this.showLevel(me.want);
  }

  /** what they're drawn with now */
  get drawnAs(): THREE.SkinnedMesh | undefined { return this.meshes[0]; }

  /** Drawn as fine as they ever are here (or not one of the kit's people): near enough for how a finger lies to be seen. */
  get nearLevel(): boolean { return !this.person || this.person.level <= Math.max(this.finest ?? 0, this.assets.people?.finest ?? 0); }
  /** Are they at the level of detail they were last seen to need (it's made in the background)? */
  get settled(): boolean { return !this.person || this.person.want === this.person.level; }

  /** Have this level of detail now, whatever the distance (0 the finest: a photograph, a line-up). */
  showDetail(level: number): void {
    const me = this.person;
    if (me?.hair && this.finest !== 0) { me.hair = ""; this.redress(this.figure()); }
    if (me) this.showLevel(me.want = Math.min(level, me.shapes.length - 1));
  }

  private bodyOf(kind: string): { scene: THREE.Object3D; height: number } {
    if (kind === "m" || kind === "f") return this.assets.people![kind];
    return kind === "mannequin" && this.assets.mannequin ? this.assets.mannequin : this.assets.bodies[kind === "female" ? "female" : "male"];
  }

  /** the mannequin wears its own texture; everyone else the clothes shader */
  private materialFor(kind: string) {
    const body = kind === "mannequin" && this.assets.mannequin ? this.assets.mannequin : this.assets.bodies[kind === "female" ? "female" : "male"];
    if (!body.material) return outfitMaterial(body.marks);
    const m = body.material.clone() as THREE.MeshStandardMaterial & { setLook(look: Look): void };
    // Unreal's normal maps have green pointing down
    m.normalScale.y = -Math.abs(m.normalScale.y);
    m.setLook = () => {};
    return m;
  }

  private build(sex: string): void {
    if (this.model) {
      this.body.remove(this.model);
      this.mixer.stopAllAction();
      this.undress();
      // (each skeleton keeps its bones in a texture of its own on the graphics card)
      for (const m of this.meshes) m.skeleton.dispose();
    }
    const body = this.bodyOf(sex);
    this.model = cloneSkinned(body.scene);
    this.here = true;
    this.model.visible = this.shown;
    this.meshes = [];
    this.bones.clear();
    this.rest.clear();
    const kit = sex === "m" || sex === "f" ? this.assets.people!.kit : null;
    if (kit) {
      this.material = null;
      this.person = { paint: new PersonMaterial(kit), key: "", fine: "", shapes: [], level: kit.levels - 1, want: kit.levels - 1, cloak: undefined, hangs: 0, far: Infinity, drawn: 0, asked: false, next: kit.levels - 1, hair: "" };
    } else this.material = this.materialFor(sex);
    this.model.traverse(o => {
      const m = o as THREE.SkinnedMesh;
      if (m.isSkinnedMesh) {
        m.material = this.person ? this.person.paint : this.material!;
        if (this.person) { m.onBeforeRender = this.seenBy; m.customDepthMaterial = shadowOf(kit!); this.hangFrom(m); }
        m.castShadow = true;
        m.receiveShadow = true;
        // skinned bodies move far from where their bounds were measured
        m.frustumCulled = false;
        this.meshes.push(m);
      }
      if ((o as THREE.Bone).isBone) {
        this.bones.set(o.name, o as THREE.Bone);
        this.rest.set(o.name, o.position.clone());
      }
    });
    quicken(this.model);
    this.rests = false;
    this.body.add(this.model);
    this.mixer = new THREE.AnimationMixer(this.model);
    this.sized = [LEG, ARM, SHOULDER].flatMap(of => of.flatMap(n => { const b = this.bones.get(n); return b ? [[b, this.rest.get(n)!, of] as const] : []; }));
    this.animBones = [...this.bones.values()];
    const n = this.animBones.length;
    this.shownQ = this.turnsNow(new Float64Array(n * 4));
    this.prevQ = this.shownQ.slice();
    this.pureQ = this.shownQ.slice();
    this.shownDt = 0;
    this.knees = [this.animBones.findIndex(b => b.name === "calf_l"), this.animBones.findIndex(b => b.name === "calf_r")];
    this.inertia.on = false;
    this.inertia.q = new Float64Array(n * 4);
    this.inertia.w = new Float64Array(n * 4);
    this.inertia.side = new Int8Array(n);
    this.pureSet = false;
    this.sexBuilt = sex;
    this.speeds.clear();
    this.phases.clear();
    this.paces.clear();
    this.blendPair = null;
    const name = this.currentName;
    this.current = null;
    this.currentName = "";
    if (name) this.play(name, 0);
  }

  /** seen from their own eyes just now: their head isn't drawn (its shadow is) */
  private fromEyes = false;

  /** Seen from their own eyes, or from outside again: without their head, or with it. */
  headless(on: boolean): void {
    // (asked every frame: a new body or other clothes have a head again)
    if (!on && !this.fromEyes) return;
    this.fromEyes = on;
    const head = this.bones.get("Head");
    if (!head) return;
    if (!this.person) { head.scale.setScalar(on ? 1e-3 : 1 + 0.07 * this.params.head); return; }
    const sk = this.meshes[0]?.skeleton, at = sk ? sk.bones.indexOf(head) : -1;
    if (!on || !sk || at < 0) { this.person.paint.headless(null); return; }
    // (its own bones come after it, one after another)
    let last = at;
    while (last + 1 < sk.bones.length && under(sk.bones[last + 1]!, head)) last++;
    this.person.paint.headless({ first: at, last, rest: NECK.setFromMatrixPosition(BACK.copy(sk.boneInverses[at]!).invert()) });
  }

  /** drawn for a camera: which level of detail that's worth, from next frame */
  private readonly seenBy = (_r: THREE.WebGLRenderer, _s: THREE.Scene, camera: THREE.Camera): void => {
    const me = this.person, cam = camera as THREE.PerspectiveCamera;
    if (!me || !cam.isPerspectiveCamera) return;
    const e = this.root.matrixWorld.elements, c = cam.matrixWorld.elements;
    const d = Math.hypot(e[12]! - c[12]!, e[13]! + 1 - c[13]!, e[14]! - c[14]!) * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) / 0.466;
    me.far = d;
    // (their clothes in full, the first time they're near)
    const { kit } = this.assets.people!;
    if (kit.textures?.fine && d < FINE_WITHIN && me.fine !== me.key) { me.fine = me.key; kit.textures.fine.want(kit.tiles(this.figure().parts)); }
    // (the phones' file starts at the middle one)
    const skip = LEVELS.length - me.shapes.length, finest = Math.min(this.finest ?? this.assets.people?.finest ?? 0, me.shapes.length - 1);
    let want = 0;
    // a level lets go a little later than it takes hold, so nobody flickers between two
    while (want < me.shapes.length - 1 && d > LEVELS[want + skip]! * (me.level <= want ? 1.12 : 1)) want++;
    me.want = Math.max(want, finest);
    // (coming nearer: what they'll be drawn in then)
    let next = 0;
    while (next < me.shapes.length - 1 && d > LEVELS[next + skip]! * AHEAD) next++;
    me.next = Math.max(next, finest);
  };

  /**
   * Their robe moves when their bones are taken for drawing: once a frame, after everything that poses
   * them (feet on the ground, a phone held up), and only if they're drawn at all.
   */
  private hangFrom(m: THREE.SkinnedMesh): void {
    const sk = m.skeleton, update = sk.update;
    sk.update = () => {
      update.call(sk);
      const me = this.person, net = me?.cloak, dt = this.owed;
      this.owed = 0;
      if (!me || !net) return;
      const now = performance.now();
      let on = !this.robeStill && me.level < this.assets.people!.kit.levels - 1;
      if (on && this.finest !== 0) {
        // the nearest few (one that hangs already keeps its place unless somebody is clearly nearer)
        let nearer = 0;
        const far = me.hangs ? me.far - 1.5 : me.far;
        for (const o of HUNG_NOW) if (now - o.drawn > 250) HUNG_NOW.delete(o); else if (o !== me && o.far < far) nearer++;
        on = far < HANGS_TO && nearer < Character.robes - Character.robesOff;
      }
      me.drawn = now;
      if (on && this.finest !== 0) HUNG_NOW.add(me); else HUNG_NOW.delete(me);
      if (!on && !me.hangs) return;
      if (!me.hangs) { net.restart(); m.customDepthMaterial = me.paint.shadow; }
      net.step(m, this.root.matrixWorld, this.scale, dt);
      me.hangs = THREE.MathUtils.clamp(me.hangs + (on ? dt : -dt) * 4, on ? 0.01 : 0, 1);
      me.paint.hang(net, me.hangs);
      if (!me.hangs) m.customDepthMaterial = shadowOf(this.assets.people!.kit);
    };
  }

  /** How their robe lies over a place on their leg, for a hand to rest on (Cloak.over; false: none hangs there now). */
  robeOver(at: THREE.Vector3, up: THREE.Vector3, on: THREE.Vector3, side: THREE.Vector3, out: Float32Array): boolean {
    const me = this.person, e = this.root.matrixWorld.elements;
    return !!me?.cloak && me.hangs > 0.5 && me.cloak.over(at.x - e[12]!, at.y - e[13]!, at.z - e[14]!, up, on, side, out);
  }

  /** How far the robe stands out past a hand hanging beside it (Cloak.beside; null: none hangs there now). */
  robeBeside(at: THREE.Vector3, side: THREE.Vector3, ahead: THREE.Vector3): number | null {
    const me = this.person, e = this.root.matrixWorld.elements;
    return me?.cloak && me.hangs > 0.5 ? me.cloak.beside(at.x - e[12]!, at.y - e[13]!, at.z - e[14]!, side, ahead) : null;
  }

  /** How much their robe is under water, 0 … 1 (it floats and trails there: Cloak.wet). */
  soak(k: number): void {
    const net = this.person?.cloak;
    if (net) net.wet = k;
  }

  /** How far their legs are folded under them, sat on the ground, 0 … 1: their robe lies over them (Cloak.folded). */
  fold(k: number): void {
    const net = this.person?.cloak;
    if (net) net.folded = k;
  }

  /** The level of the sea they're in, m (null: on land): what's under it is seen through the water. */
  sea(level: number | null): void {
    this.person?.paint.sea(level);
  }

  private undress(): void {
    this.material?.dispose();
    this.person?.cloak?.dispose();
    if (this.person) HUNG_NOW.delete(this.person);
    this.person?.paint.dispose();
    for (const g of this.person?.shapes ?? []) g?.dispose();
    this.letGo();
    this.person = null;
  }

  /** the bones whose length is this person's own: each, how it is at rest, and which limb's */
  private sized: (readonly [THREE.Bone, THREE.Vector3, string[]])[] = [];

  /** Put the proportion bones back at their lengths (animations may have moved them). */
  private proportions(): void {
    for (const [b, r, of] of this.sized) b.position.copy(r).multiplyScalar(of === LEG ? this.legK : of === ARM ? this.armK : this.shoulderK);
  }

  /**
   * Play a clip, blending from the current one over `fade` seconds. Already playing, it carries on
   * (so this can be called every frame), unless `restart`: then it starts again at `from` (a second
   * blow's reaction, getting up a second time).
   */
  play(name: string, fade = 0.25, timeScale = 1, from = 0, restart = false): void {
    const clip = this.assets.clips.get(name);
    if (!clip) return;
    this.pacedSpeed = null;
    if (!restart && name === this.currentName && this.current && !this.blendPair) {
      this.current.timeScale = timeScale;
      return;
    }
    // the pose carries on from where it is and blends into the new clip (see `inertia`)
    if (fade > 0) this.transition(fade);
    if (this.blendPair) {
      for (const x of [this.blendPair.a, this.blendPair.b]) x.stop();
      this.blendPair = null;
      this.current = null;
      this.currentName = "";
    }
    const next = this.mixer.clipAction(clip);
    next.reset();
    next.time = from;
    next.timeScale = timeScale;
    next.enabled = true;
    next.setEffectiveWeight(1);
    const once = !(/_Loop$/.test(name) || (clip.userData as { loops?: boolean }).loops === true);
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    next.clampWhenFinished = once;
    next.play();
    if (this.current && this.current !== next) this.current.stop();
    this.current = next;
    this.currentName = name;
  }

  /**
   * Show a clip at exactly `time` (s): the caller moves the time on (motion matching does). A new
   * clip, or a jump within this one, blends in from the pose as it was over `fade` seconds.
   */
  playAt(name: string, time: number, fade = 0.2, jumped = false): void {
    const clip = this.assets.clips.get(name);
    if (!clip) return;
    if (name !== this.currentName || !this.current || this.blendPair) {
      this.play(name, fade, 0, time);
      // (the caller keeps the time inside the clip: never let the mixer finish it)
      this.current?.setLoop(THREE.LoopRepeat, Infinity);
    } else if (jumped && fade > 0) this.transition(fade);
    if (this.current) {
      this.current.timeScale = 0;
      this.current.time = Math.min(Math.max(0, time), Math.max(0, clip.duration - 1e-4));
    }
  }

  /**
   * Two looping clips blended by `w` (0 = all `a`, 1 = all `b`), both at the same point of the step:
   * `phase` (0 … 1) counts cycles from the left foot's furthest reach forward, so the feet of the two
   * clips move together and the blend never mixes a left step with a right one. The caller moves
   * the phase on. Fades in over `fade` seconds from whatever was playing.
   */
  blend(a: string, b: string, w: number, phase: number, fade = 0.25): void {
    const ca = this.assets.clips.get(a), cb = this.assets.clips.get(b);
    if (!ca || !cb) return;
    this.pacedSpeed = null;
    let pair = this.blendPair;
    if (!pair || pair.names[0] !== a || pair.names[1] !== b) {
      if (fade > 0) this.transition(fade);
      if (pair) for (const x of [pair.a, pair.b]) x.stop();
      else this.current?.stop();
      const make = (clip: THREE.AnimationClip) => {
        const x = this.mixer.clipAction(clip);
        x.reset();
        x.setLoop(THREE.LoopRepeat, Infinity);
        x.timeScale = 0; // the phase sets its time
        x.setEffectiveWeight(0);
        x.play();
        return x;
      };
      pair = this.blendPair = { a: make(ca), b: make(cb), names: [a, b], fadeIn: 1, fadeTime: fade };
      this.current = null;
    }
    this.currentName = w < 0.5 ? a : b;
    // the phase is how far through the clip's ground the feet have gone, not its time: a clip's steps
    // aren't all the same speed, and played at one rate some of them would slide
    const at = (clip: THREE.AnimationClip, name: string) => {
      const p = phase + this.distanceAt(name, this.footPhase(name) * clip.duration);
      return this.timeAtDistance(name, p - Math.floor(p));
    };
    pair.a.time = at(ca, a);
    pair.b.time = at(cb, b);
    const k = pair.fadeIn;
    const wb = THREE.MathUtils.clamp(w, 0, 1);
    pair.a.stopFading().setEffectiveWeight(k * (1 - wb));
    pair.b.stopFading().setEffectiveWeight(k * wb);
  }

  /**
   * Where in a looping clip (0 … 1 of its length) the left foot reaches furthest forward of the hips:
   * the moment just before it lands. Lines up the steps of clips blended together.
   */
  footPhase(name: string): number {
    const known = this.phases.get(name);
    if (known !== undefined) return known;
    const clip = this.assets.clips.get(name);
    const foot = this.bones.get("foot_l"), pelvis = this.bones.get("pelvis");
    if (!clip || !foot || !pelvis) return 0;
    const probe = new THREE.AnimationMixer(this.model);
    const action = probe.clipAction(clip);
    action.play();
    const N = 90;
    let best = -Infinity, at = 0;
    const v = new THREE.Vector3(), h = new THREE.Vector3();
    for (let i = 0; i < N; i++) {
      probe.setTime((clip.duration * i) / N);
      this.model.updateMatrixWorld(true);
      // forward is +z in the model's own space
      this.model.worldToLocal(foot.getWorldPosition(v));
      this.model.worldToLocal(pelvis.getWorldPosition(h));
      if (v.z - h.z > best) { best = v.z - h.z; at = i / N; }
    }
    action.stop();
    probe.uncacheRoot(this.model);
    this.mixer.update(0);
    this.phases.set(name, at);
    return at;
  }

  /**
   * Play a stepping clip so its planted feet go back at `speed` (m/s) the whole way through: its time
   * follows the ground it covers rather than the clock, so a step that's quicker or slower in the
   * recording than the rest doesn't slide. A clip that doesn't step plays at the plain rate.
   */
  playPaced(name: string, speed: number, fade = 0.25): void {
    if (this.strideOf(name) <= 0) {
      const n = this.speedOf(name);
      this.play(name, fade, n > 0 ? Math.max(0.3, speed / n) : 1);
      return;
    }
    this.play(name, fade, 0);
    this.pacedSpeed = speed;
  }

  /** the ground speed a paced clip is playing at (see `playPaced`), or null */
  private pacedSpeed: number | null = null;

  /**
   * How far over the ground the clip's planted feet carry the body in one play of it, m (this body's
   * size): the length of its strides. 0 if it doesn't step.
   */
  strideOf(name: string): number {
    return this.paceOf(name)?.total ?? 0;
  }

  /** The share (0 … 1) of the clip's ground covered by time `t` into it. */
  distanceAt(name: string, t: number): number {
    const pace = this.paceOf(name), clip = this.assets.clips.get(name);
    if (!pace || !clip || pace.total <= 0) return clip ? t / Math.max(1e-6, clip.duration) : 0;
    const n = pace.d.length - 1;
    const f = THREE.MathUtils.clamp((t / clip.duration) * n, 0, n), i = Math.min(n - 1, Math.floor(f));
    return (pace.d[i]! + (pace.d[i + 1]! - pace.d[i]!) * (f - i)) / pace.total;
  }

  /** The time into the clip at which a share `u` (0 … 1) of its ground has been covered. */
  timeAtDistance(name: string, u: number): number {
    const pace = this.paceOf(name), clip = this.assets.clips.get(name);
    if (!clip) return 0;
    if (!pace || pace.total <= 0) return u * clip.duration;
    const d = pace.d, n = d.length - 1, want = THREE.MathUtils.clamp(u, 0, 1) * pace.total;
    let lo = 0, hi = n;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (d[mid]! <= want) lo = mid; else hi = mid;
    }
    const span = d[hi]! - d[lo]!;
    const k = span > 1e-9 ? (want - d[lo]!) / span : 0;
    return ((lo + k) / n) * clip.duration;
  }

  /**
   * Sample the clip on this body (feet as the clip has them, the body standing at the origin) and
   * add up how far back the planted feet go: that's the ground the body covers. Between frames with
   * no foot down (a run's flight) it goes on at the clip's average pace. Each step's speed is
   * measured on its own, so a clip whose steps differ (a long take of real walking does) can be
   * played so that every one of them keeps its foot still on the ground.
   */
  private paceOf(name: string): { d: Float32Array; total: number } | null {
    if (this.paces.has(name)) return this.paces.get(name)!;
    const clip = this.assets.clips.get(name);
    const pts = ["foot_l", "ball_l", "foot_r", "ball_r"].map(b => this.bones.get(b));
    if (!clip || !pts[0] || !pts[2]) { this.paces.set(name, null); return null; }
    // sampled on a copy of the skeleton: posing the live one, even for a moment, can leave bones the
    // mixer then doesn't write again (it only writes values that changed)
    const rig = cloneSkinned(this.model);
    rig.position.set(0, 0, 0);
    rig.quaternion.identity();
    rig.scale.copy(this.model.scale);
    const rb = new Map<string, THREE.Bone>();
    rig.traverse(o => { if ((o as THREE.Bone).isBone) rb.set(o.name, o as THREE.Bone); });
    const probe = new THREE.AnimationMixer(rig);
    const action = probe.clipAction(clip);
    action.play();
    const N = Math.max(30, Math.round(clip.duration * 60));
    const ys: number[][] = [], zs: number[][] = [];
    const v = new THREE.Vector3();
    const rpts = ["foot_l", "ball_l", "foot_r", "ball_r"].map(b => rb.get(b));
    for (let i = 0; i <= N; i++) {
      probe.setTime((clip.duration * i) / N);
      for (const [names, k] of [[LEG, this.legK], [ARM, this.armK], [SHOULDER, this.shoulderK]] as const) {
        for (const n of names) {
          const b = rb.get(n), r = this.rest.get(n);
          if (b && r) b.position.copy(r).multiplyScalar(k);
        }
      }
      rb.get("pelvis")?.position.multiplyScalar(this.legK);
      rig.updateMatrixWorld(true);
      const y: number[] = [], z: number[] = [];
      for (const b of rpts) {
        if (!b) { y.push(Infinity); z.push(0); continue; }
        b.getWorldPosition(v);
        y.push(v.y);
        z.push(v.z);
      }
      ys.push(y);
      zs.push(z);
    }
    action.stop();
    probe.uncacheRoot(rig);
    // the foot that's down is the lower one (each point against the lowest it gets: an ankle sits
    // higher than a toe), and of that foot whichever of heel and ball is lower carries the weight;
    // a frame where neither foot is near the ground (a run's flight) goes at the average pace
    const lowest = pts.map((_, j) => Math.min(...ys.map(y => y[j]!)));
    const near = 0.03 * this.scale;
    const rel = (i: number, j: number) => ys[i]![j]! - lowest[j]!;
    const raw: (number | null)[] = [];
    for (let i = 1; i <= N; i++) {
      let best = Infinity, back: number | null = null;
      for (const j of [0, 1, 2, 3]) {
        if (!pts[j]) continue;
        const h = Math.max(rel(i - 1, j), rel(i, j));
        if (h < best) { best = h; back = zs[i - 1]![j]! - zs[i]![j]!; }
      }
      raw.push(best < near && back !== null && back > 0 ? back : null);
    }
    const known = raw.filter((x): x is number => x !== null);
    if (known.length < N * 0.2) { this.paces.set(name, null); return null; }
    const mean = known.reduce((a, b) => a + b, 0) / known.length;
    // smoothed over a twentieth of a second either side: the steps' own speeds, not frame noise
    const filled = raw.map(x => x ?? mean);
    const R = 3;
    const d = new Float32Array(N + 1);
    for (let i = 0; i < N; i++) {
      let sum = 0;
      for (let k = -R; k <= R; k++) sum += filled[(i + k + N) % N]!;
      // never stall or race: within half and twice the average
      d[i + 1] = d[i]! + THREE.MathUtils.clamp(sum / (2 * R + 1), mean / 2, mean * 2);
    }
    const out = { d, total: d[N]! };
    this.paces.set(name, out);
    return out;
  }

  /**
   * From the pose the bones are in now (say, where a ragdoll left them), blend into whatever the
   * animation does over `dur` seconds: getting up starts from how the body actually lies.
   */
  recoverFrom(dur: number): void {
    const from = new Map<THREE.Bone, { q: THREE.Quaternion; p: THREE.Vector3 }>();
    for (const b of this.bones.values()) from.set(b, { q: b.quaternion.clone(), p: b.position.clone() });
    this.recovering = { from, t: 0, dur: Math.max(0.01, dur) };
  }

  /**
   * How thick each ragdoll part is on this body, measured from the skin as it is now: for each part
   * (a capsule from bone `from` to bone `to`), the distance from that line to the skin around it
   * (the vertices its bones move), taking a high share of them so the capsule holds the skin out of
   * the floor. The trunk takes a lower share (it's flatter than round). Metres.
   */
  partRadii(shapes: readonly PartDef[]): Map<string, number> {
    this.root.updateMatrixWorld(true);
    const H = this.params.height / 100;
    const partOf = new Map(shapes.map(s => [s.bone, s.name]));
    const owner = new Map<string, string>();
    for (const b of this.bones.values()) {
      let x: THREE.Object3D | null = b;
      while (x && !partOf.has(x.name)) x = x.parent;
      if (x) owner.set(b.name, partOf.get(x.name)!);
    }
    const seg = new Map<string, { a: THREE.Vector3; b: THREE.Vector3 }>();
    for (const s of shapes) {
      if (!this.bones.get(s.from) || !this.bones.get(s.to)) continue;
      const a = new THREE.Vector3(), b = new THREE.Vector3();
      partSegment(s, n => this.bones.get(n)!, H, a, b);
      seg.set(s.name, { a, b });
    }
    // (someone in clothes: the body under them; a sleeve, a shawl or a robe's skirt is no thicker a limb)
    const mesh = this.meshes[0], worn = mesh?.geometry, bare = this.person ? buildFigure(this.assets.people!.kit, { ...this.figure(), parts: [] }, Math.max(0, this.assets.people!.kit.levels - 2)) : null;
    if (bare) mesh!.geometry = bare;
    const dists = new Map<string, number[]>();
    const v = new THREE.Vector3(), line = new THREE.Line3(), near = new THREE.Vector3();
    for (const m of this.meshes) {
      const pos = m.geometry.attributes.position, si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight;
      if (!pos || !si || !sw) continue;
      for (let i = 0; i < pos.count; i += 3) {
        let bi = 0, bw = -1;
        for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; bi = si.getComponent(i, k); } }
        const part = owner.get(m.skeleton.bones[bi]?.name ?? "");
        const sg = part ? seg.get(part) : undefined;
        if (!part || !sg) continue;
        m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld);
        line.set(sg.a, sg.b).closestPointToPoint(v, true, near);
        let list = dists.get(part);
        if (!list) dists.set(part, (list = []));
        list.push(near.distanceTo(v));
      }
    }
    if (bare) { mesh!.geometry = worn!; bare.dispose(); }
    const out = new Map<string, number>();
    // the trunk is flatter than round (a lower share: it may press in a little at the sides); the
    // head, hands and feet are what show going through a floor (nearly all of them)
    const share = (part: string) => (part === "pelvis" || part === "spine" || part === "chest" ? 0.9 : part === "head" ? 0.99 : /^(hand|foot)/.test(part) ? 0.97 : 0.92);
    for (const [part, list] of dists) {
      if (list.length < 8) continue;
      list.sort((a, b) => a - b);
      out.set(part, list[Math.floor((list.length - 1) * share(part))]!);
    }
    return out;
  }

  /** The bones by name (for a ragdoll to move). */
  get boneMap(): ReadonlyMap<string, THREE.Bone> {
    return this.bones;
  }

  /** true while the walk/run blend is playing */
  get blending(): boolean {
    return this.blendPair !== null;
  }

  /** A bone of the skeleton by name (thigh_l, calf_l, foot_l, pelvis, Head …). */
  /**
   * Whether the camera can see this body: a sphere round the hips (big enough for outstretched arms
   * and the shadow it throws) against the camera's view. Off-screen bodies aren't drawn, nor their
   * skeletons worked out for drawing.
   */
  cullTo(frustum: THREE.Frustum | null): boolean {
    const hips = this.bones.get("pelvis");
    if (!hips) return true;
    hips.getWorldPosition(Character.cullSphere.center);
    Character.cullSphere.radius = 1.4 * this.scale + 1.6;
    // (no frustum: drawn wherever they are)
    const shown = !frustum || (frustum.intersectsSphere(Character.cullSphere) && !SIGHT.far(Character.cullSphere));
    if (shown !== this.shown) {
      this.shown = shown;
      this.model.visible = shown && this.here;
    }
    if (shown) this.wake();
    return shown;
  }
  private shown = true;
  /** could the camera see them when it was last asked? */
  get inView(): boolean { return this.shown; }
  private static readonly cullSphere = new THREE.Sphere();

  bone(name: string): THREE.Bone | undefined {
    return this.bones.get(name);
  }

  /** every clip's name */
  get clipNames(): IterableIterator<string> {
    return this.assets.clips.keys();
  }

  /** A clip by name. */
  clip(name: string): THREE.AnimationClip | undefined {
    return this.assets.clips.get(name);
  }

  /** Add a clip (made from others) to the set every character with these assets can play. */
  addClip(name: string, clip: THREE.AnimationClip): void {
    this.assets.clips.set(name, clip);
  }

  /** what the clips animate (for sampling a clip on a mixer of one's own) */
  get rig(): THREE.Object3D {
    return this.mixer.getRoot() as THREE.Object3D;
  }

  /** How long a clip lasts, seconds (0 if there's no such clip). */
  clipLength(name: string): number {
    return this.assets.clips.get(name)?.duration ?? 0;
  }

  get playing(): string {
    return this.currentName;
  }

  /** How far through that clip it is, s (of two blended, the stronger's). */
  get playingAt(): number {
    const p = this.blendPair;
    return this.current?.time ?? (p ? (p.names[0] === this.currentName ? p.a : p.b).time : 0);
  }

  /**
   * Which feet the clip in charge has on the ground right now, by the clip's own contact timings
   * (Unreal's foot-contact spans, kept with each clip): [left, right], null where it doesn't say.
   */
  footContact(out: [boolean | null, boolean | null] = [null, null]): [boolean | null, boolean | null] {
    out[0] = out[1] = null;
    const pair = this.blendPair;
    const action = pair ? (this.currentName === pair.names[1] ? pair.b : pair.a) : this.current;
    if (!action) return out;
    const u = action.getClip().userData as Partial<UnrealClipData>;
    const dur = action.getClip().duration, t = Math.min(Math.max(0, action.time), dur);
    out[0] = within(u.contact_l, t);
    out[1] = within(u.contact_r, t);
    return out;
  }

  set timeScale(v: number) {
    if (this.current) this.current.timeScale = v;
  }

  /** how each of the animated bones is turned now, four numbers each */
  private turnsNow(out: Float64Array): Float64Array {
    const bones = this.animBones;
    for (let i = 0, o = 0; i < bones.length; i++, o += 4) {
      const q = bones[i]!.quaternion;
      out[o] = q.x; out[o + 1] = q.y; out[o + 2] = q.z; out[o + 3] = q.w;
    }
    return out;
  }

  /** Start a transition: from the pose as shown, moving as it moves, into whatever plays next. */
  transition(dur: number): void {
    const tr = this.inertia, dt = this.shownDt, a = this.shownQ, b = this.prevQ, w = tr.w;
    // (a body that's never been posed has nothing to carry on from: it came up out of the ground over its first few
    // frames, from its hips at its feet, and hung in the air after for as long as the ground clamp took to let it down)
    if (!a.length || !this.pureSet) return;
    // how each bone turns (its own axis, and how fast), from the last two poses shown
    for (let o = 0; o < a.length; o += 4) {
      w[o + 3] = 0;
      if (dt <= 0) continue;
      const ax = a[o]!, ay = a[o + 1]!, az = a[o + 2]!, aw = a[o + 3]!, bx = -b[o]!, by = -b[o + 1]!, bz = -b[o + 2]!, bw = b[o + 3]!;
      const k = aw * bw - ax * bx - ay * by - az * bz < 0 ? -1 : 1;
      const x = k * (ax * bw + aw * bx + ay * bz - az * by), y = k * (ay * bw + aw * by + az * bx - ax * bz), z = k * (az * bw + aw * bz + ax * by - ay * bx);
      const sinH = Math.sqrt(x * x + y * y + z * z);
      if (sinH < 1e-6) continue;
      w[o] = x / sinH; w[o + 1] = y / sinH; w[o + 2] = z / sinH;
      w[o + 3] = Math.min((2 * Math.atan2(sinH, k * (aw * bw - ax * bx - ay * by - az * bz))) / dt, 25);
    }
    tr.q.set(a);
    tr.side.fill(0);
    tr.p.copy(this.shownP);
    if (dt > 0) tr.v.copy(this.shownP).sub(this.prevP).divideScalar(dt).clampLength(0, 6); else tr.v.set(0, 0, 0);
    tr.t = 0;
    tr.dur = Math.max(0.02, dur);
    tr.on = true;
  }

  /** true while a transition is blending */
  get transitioning(): boolean {
    return this.inertia.on;
  }

  /**
   * Out of sight, and near nobody who could touch them: the time's counted, but they aren't posed, till
   * somebody sees them (`cullTo`) or this is false again.
   */
  get resting(): boolean { return this.rests; }
  set resting(on: boolean) {
    if (on === this.rests) return;
    this.rests = on;
    sleep(this.model, on);
  }
  private rests = false;
  /** the time gone by while resting, s */
  private late = 0;
  /** Be posed as they'd be by now, if they've been resting. */
  wake(): void {
    if (!this.rests) return;
    this.resting = false;
    this.update(0);
  }

  /**
   * Time gone by with their bones posed by something other than `update` (a body that's physics, knocked
   * down): their robe goes on hanging from them as they are. (Without it the skirt stayed standing where
   * they'd stood, and they lay beside it with bare legs.)
   */
  elapse(dt: number): void {
    this.owed += dt;
    // (and a clip they were half way into as they were knocked down is behind them: kept, it went on from there as
    // they got up, and somebody lying on the ground stood upright for a frame and sank back into it)
    this.inertia.on = false;
    const net = this.person?.cloak;
    if (net) net.thrown = 1;
  }

  update(dt: number): void {
    this.owed += dt;
    const net = this.person?.cloak;
    if (net?.thrown) net.thrown = Math.max(0, net.thrown - dt * 2);
    if (this.rests) { this.late += dt; return; }
    dt += this.late;
    this.late = 0;
    if (this.person) this.keepLevel();
    // the transition's blend comes off first: the mixer only writes values that changed
    // (and anything else drawn over the pose since: start from what the mixer last wrote)
    const pelvis = this.bones.get("pelvis"), bones = this.animBones;
    if (this.pureSet) {
      const q = this.pureQ;
      for (let i = 0, o = 0; i < bones.length; i++, o += 4) bones[i]!.quaternion.set(q[o]!, q[o + 1]!, q[o + 2]!, q[o + 3]!);
      pelvis?.position.copy(this.rawP);
    }
    if (this.pacedSpeed !== null && this.current && !this.blendPair) {
      const name = this.currentName, dur = this.current.getClip().duration;
      const stride = this.strideOf(name);
      if (stride > 0 && dur > 0) {
        // (no slower than a third of the clip's own pace: steps don't freeze mid-stride)
        const v = Math.max(this.pacedSpeed, (0.3 * stride) / dur);
        const t = ((this.current.time % dur) + dur) % dur;
        const u = this.distanceAt(name, t) + (v * dt) / stride;
        this.current.time = this.timeAtDistance(name, u - Math.floor(u));
      }
    }
    this.mixer.update(dt);
    this.proportions();
    if (pelvis) {
      this.rawP.copy(pelvis.position);
      // longer legs stand the hips higher
      pelvis.position.multiplyScalar(this.legK);
    }
    this.turnsNow(this.pureQ);
    const first = !this.pureSet;
    this.pureSet = true;
    const r = this.recovering;
    if (r) {
      r.t += dt;
      const k = Math.min(1, r.t / r.dur);
      const e = k * k * (3 - 2 * k);
      for (const [b, f] of r.from) {
        b.quaternion.copy(TURN.slerpQuaternions(f.q, b.quaternion, e));
        b.position.lerpVectors(f.p, b.position, e);
      }
      if (k >= 1) this.recovering = null;
    }
    const tr = this.inertia;
    if (tr.on) {
      tr.t += dt;
      const x = Math.min(1, tr.t / tr.dur);
      // the new clip comes in smoothly (zero speed and acceleration of the blend at both ends)
      const e = x * x * x * (x * (x * 6 - 15) + 10);
      // the old pose's motion, slowing to a stop (half-life HALF): how far it has turned by now
      const tau = (1 - Math.exp(-LAMBDA * tr.t)) / LAMBDA;
      const w = tr.w, q = tr.q;
      for (let i = 0, o = 0; i < bones.length; i++, o += 4) {
        const sp = w[o + 3]!;
        EXT.set(q[o]!, q[o + 1]!, q[o + 2]!, q[o + 3]!);
        if (sp > 1e-6) EXT.premultiply(TURN.setFromAxisAngle(AXIS.set(w[o]!, w[o + 1]!, w[o + 2]!), sp * tau));
        // (a knee stops where a knee stops: a shin still swinging out when the clip changed carried on through
        // straight, and the leg came down bent forty degrees the wrong way)
        if (sp > 1e-6 && (i === this.knees[0] || i === this.knees[1])) {
          let bent = 2 * Math.atan2(EXT.w < 0 ? -EXT.x : EXT.x, Math.abs(EXT.w));
          if (bent < -1.6) bent += 2 * Math.PI; // (folding on past the thigh, not bent back)
          const over = bent - kneeStop(bent);
          if (over) EXT.multiply(TURN.set(-Math.sin(over / 2), 0, 0, Math.cos(over / 2)));
        }
        const b = bones[i]!.quaternion;
        // (round the way it set out: a shin laid along the ground in a slide and the same shin getting up
        // are half a turn apart, the shorter way round changed sides mid-blend, and the leg flew over and back)
        const d = EXT.x * b.x + EXT.y * b.y + EXT.z * b.z + EXT.w * b.w, side = tr.side[i] || (tr.side[i] = d < 0 ? -1 : 1);
        if (d * side < -1e-9 && d * side > -0.98) {
          const th = Math.acos(d * side), s = 1 / Math.sin(th), ka = Math.sin((1 - e) * th) * s, kb = Math.sin(e * th) * s * side;
          b.set(ka * EXT.x + kb * b.x, ka * EXT.y + kb * b.y, ka * EXT.z + kb * b.z, ka * EXT.w + kb * b.w);
        } else b.copy(EXT.slerp(b, e));
      }
      if (pelvis) pelvis.position.copy(AXIS.copy(tr.p).addScaledVector(tr.v, tau).lerp(pelvis.position, e));
      if (x >= 1) tr.on = false;
    }
    // the pose as shown, for the next transition's start (its first ever isn't a movement: a blend in the frame after
    // took the hips' leap up from the ground for one, and carried it on half a metre into the air)
    if (dt > 0 && !first) {
      const was = this.prevQ;
      this.prevQ = this.shownQ;
      this.shownQ = this.turnsNow(was);
      if (pelvis) { this.prevP.copy(this.shownP); this.shownP.copy(pelvis.position); }
      this.shownDt = dt;
    } else if (this.shownDt === 0) {
      // (a body just made: standing still in the pose it's put in, not on its way there with its arms out)
      this.prevQ.set(this.turnsNow(this.shownQ));
      if (pelvis) { this.shownP.copy(pelvis.position); this.prevP.copy(this.shownP); }
    }
  }

  /**
   * How fast (m/s) this body moves through the world when playing a clip at normal speed, so feet
   * don't slide: measured from how fast a planted foot moves backwards under the body (the middle
   * value over the moments a foot is down).
   */
  speedOf(name: string): number {
    const known = this.speeds.get(name);
    if (known !== undefined) return known;
    const clip = this.assets.clips.get(name);
    if (!clip) return 0;
    const probe = new THREE.AnimationMixer(this.model);
    const action = probe.clipAction(clip);
    const before = this.root.matrixWorld.clone();
    // (as Euler angles: put back by quaternion, a turn past 90° comes back as x = z = π, and setting the
    // heading's y afterwards would face the body the mirror way)
    const saved = { p: this.root.position.clone(), r: this.root.rotation.clone(), bp: this.body.position.clone(), br: this.body.rotation.clone() };
    this.root.position.set(0, 0, 0);
    this.root.quaternion.identity();
    this.body.position.set(0, 0, 0);
    this.body.quaternion.identity();
    action.play();
    // the balls of the feet: they stay down longest (a sprint barely puts its heels down)
    const fl = this.bones.get("ball_l") ?? this.bones.get("foot_l")!, fr = this.bones.get("ball_r") ?? this.bones.get("foot_r")!;
    const N = 60;
    const samples: { y: number; z: number }[][] = [];
    for (let i = 0; i <= N; i++) {
      probe.setTime((clip.duration * i) / N);
      // (not update(): that would put the shown pose back over the probe's)
      this.proportions();
      this.bones.get("pelvis")?.position.multiplyScalar(this.legK);
      this.root.updateMatrixWorld(true);
      samples.push([fl, fr].map(b => { const v = b.getWorldPosition(new THREE.Vector3()); return { y: v.y, z: v.z }; }));
    }
    action.stop();
    probe.uncacheRoot(this.model);
    // only while a foot is planted (within 4 cm of its lowest): a jog or sprint has moments with
    // both feet off the ground, which say nothing about speed
    const lowest = [0, 1].map(f => Math.min(...samples.map(s => s[f]!.y)));
    const speeds: number[] = [];
    const dt = clip.duration / N;
    for (let i = 1; i <= N; i++) {
      const prev = samples[i - 1]!, now = samples[i]!;
      for (const f of [0, 1]) {
        if (now[f]!.y - lowest[f]! < 0.04 * this.scale && prev[f]!.y - lowest[f]! < 0.04 * this.scale) speeds.push(-(now[f]!.z - prev[f]!.z) / dt);
      }
    }
    speeds.sort((a, b) => a - b);
    this.root.position.copy(saved.p);
    this.root.rotation.copy(saved.r);
    this.body.position.copy(saved.bp);
    this.body.rotation.copy(saved.br);
    this.root.updateMatrixWorld(true);
    this.root.matrixWorld.copy(before);
    const speed = speeds.length ? Math.max(0, speeds[Math.floor(speeds.length / 2)]!) : 0;
    this.speeds.set(name, speed);
    // the clip that was playing carries on where it was
    this.mixer.update(0);
    return speed;
  }

  /** The meshes, for picking someone with the mouse. */
  get pickables(): THREE.Object3D[] {
    return this.meshes;
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.assets.waiting?.delete(this.kitCame);
    this.undress();
    for (const m of this.meshes) m.skeleton.dispose();
    this.root.removeFromParent();
  }
}
