import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { CharacterAssets } from "./assets";
import { SHAPES, shapeWeights } from "./bodyShapes";
import { outfitMaterial } from "./outfit";
import { massOf, type BodyParams } from "./params";

/** Bones whose distance from their parent sets a proportion (lengthening the bone, not fattening it). */
const LEG = ["calf_l", "calf_r", "foot_l", "foot_r"];
const ARM = ["lowerarm_l", "lowerarm_r", "hand_l", "hand_r"];
const SHOULDER = ["upperarm_l", "upperarm_r"];
/** about how much of a person's height is leg */
const LEG_SHARE = 0.47;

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
  params!: BodyParams;
  /** kg, from height and build */
  mass = 70;
  /** how much bigger than the model as made (1 = as made) */
  scale = 1;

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
  private material: ReturnType<typeof outfitMaterial> | null = null;
  private sexBuilt: BodyParams["sex"] | null = null;
  private speeds = new Map<string, number>();
  private phases = new Map<string, number>();
  /** blending from a held pose (where a ragdoll left the body) into the animation */
  private recovering: { from: Map<THREE.Bone, { q: THREE.Quaternion; p: THREE.Vector3 }>; t: number; dur: number } | null = null;
  /** the two clips blended by speed (walk and run), while that's what's playing */
  private blendPair: { a: THREE.AnimationAction; b: THREE.AnimationAction; names: [string, string]; fadeIn: number; fadeTime: number } | null = null;

  constructor(private readonly assets: CharacterAssets, params: BodyParams) {
    this.root.add(this.body);
    this.apply(params);
  }

  /** Become this person (rebuilding the body only when switching between female and male). */
  apply(params: BodyParams): void {
    this.params = structuredClone(params);
    if (this.sexBuilt !== params.sex) this.build(params.sex);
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
    this.legK = 1 + 0.05 * p.legs;
    this.armK = 1 + 0.05 * p.arms;
    this.shoulderK = 1 + 0.12 * p.shoulders;
    this.bones.get("Head")?.scale.setScalar(1 + 0.07 * p.head);
    this.proportions();
    // height: the whole body scales, allowing for the legs already being longer or shorter
    const body = this.assets.bodies[p.sex];
    this.scale = p.height / 100 / (body.height * (1 + LEG_SHARE * (this.legK - 1)));
    this.model.scale.setScalar(this.scale);
    this.mass = massOf(p);
    this.speeds.clear();
    this.material!.setLook(p.look);
  }

  private build(sex: BodyParams["sex"]): void {
    if (this.model) {
      this.body.remove(this.model);
      this.mixer.stopAllAction();
      this.material?.dispose();
    }
    const body = this.assets.bodies[sex];
    this.model = cloneSkinned(body.scene);
    this.meshes = [];
    this.bones.clear();
    this.rest.clear();
    this.material = outfitMaterial(body.marks);
    this.model.traverse(o => {
      const m = o as THREE.SkinnedMesh;
      if (m.isSkinnedMesh) {
        m.material = this.material!;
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
    this.body.add(this.model);
    this.mixer = new THREE.AnimationMixer(this.model);
    this.sexBuilt = sex;
    this.speeds.clear();
    this.phases.clear();
    this.blendPair = null;
    const name = this.currentName;
    this.current = null;
    this.currentName = "";
    if (name) this.play(name, 0);
  }

  /** Put the proportion bones back at their lengths (animations may have moved them). */
  private proportions(): void {
    const set = (names: string[], k: number) => {
      for (const n of names) {
        const b = this.bones.get(n), r = this.rest.get(n);
        if (b && r) b.position.copy(r).multiplyScalar(k);
      }
    };
    set(LEG, this.legK);
    set(ARM, this.armK);
    set(SHOULDER, this.shoulderK);
  }

  /** Play a clip, blending from the current one over `fade` seconds. */
  play(name: string, fade = 0.25, timeScale = 1, from = 0): void {
    const clip = this.assets.clips.get(name);
    if (!clip) return;
    let fromBlend = false;
    if (this.blendPair) {
      // leaving the walk/run blend: both fade out from where they are, and the next clip fades in
      const { a, b } = this.blendPair;
      for (const x of [a, b]) x.fadeOut(fade); // (held where it is: a body coming to a stop takes no more steps)
      this.blendPair = null;
      this.current = null;
      this.currentName = "";
      fromBlend = fade > 0;
    }
    if (name === this.currentName && this.current) {
      this.current.timeScale = timeScale;
      return;
    }
    const next = this.mixer.clipAction(clip);
    next.reset();
    next.time = from;
    next.timeScale = timeScale;
    next.enabled = true;
    next.setEffectiveWeight(1);
    const once = !/_Loop$/.test(name);
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    next.clampWhenFinished = once;
    next.play();
    if (fromBlend) next.fadeIn(fade);
    else if (this.current && fade > 0) this.current.crossFadeTo(next, fade, false);
    else this.current?.stop();
    this.current = next;
    this.currentName = name;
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
    let pair = this.blendPair;
    if (!pair || pair.names[0] !== a || pair.names[1] !== b) {
      const old = this.current;
      if (pair) for (const x of [pair.a, pair.b]) x.fadeOut(fade);
      else if (old) old.fadeOut(fade);
      const make = (clip: THREE.AnimationClip) => {
        const x = this.mixer.clipAction(clip);
        x.reset();
        x.setLoop(THREE.LoopRepeat, Infinity);
        x.timeScale = 0; // the phase sets its time
        x.setEffectiveWeight(0);
        x.play();
        return x;
      };
      pair = this.blendPair = { a: make(ca), b: make(cb), names: [a, b], fadeIn: fade > 0 ? 0 : 1, fadeTime: fade };
      this.current = null;
    }
    this.currentName = w < 0.5 ? a : b;
    const at = (clip: THREE.AnimationClip, name: string) => {
      const p = phase + this.footPhase(name);
      return (p - Math.floor(p)) * clip.duration;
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
   * From the pose the bones are in now (say, where a ragdoll left them), blend into whatever the
   * animation does over `dur` seconds: getting up starts from how the body actually lies.
   */
  recoverFrom(dur: number): void {
    const from = new Map<THREE.Bone, { q: THREE.Quaternion; p: THREE.Vector3 }>();
    for (const b of this.bones.values()) from.set(b, { q: b.quaternion.clone(), p: b.position.clone() });
    this.recovering = { from, t: 0, dur: Math.max(0.01, dur) };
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
  bone(name: string): THREE.Bone | undefined {
    return this.bones.get(name);
  }

  /** A clip by name. */
  clip(name: string): THREE.AnimationClip | undefined {
    return this.assets.clips.get(name);
  }

  /** How long a clip lasts, seconds (0 if there's no such clip). */
  clipLength(name: string): number {
    return this.assets.clips.get(name)?.duration ?? 0;
  }

  get playing(): string {
    return this.currentName;
  }

  set timeScale(v: number) {
    if (this.current) this.current.timeScale = v;
  }

  update(dt: number): void {
    const pair = this.blendPair;
    if (pair && pair.fadeIn < 1) pair.fadeIn = Math.min(1, pair.fadeIn + dt / Math.max(1e-3, pair.fadeTime));
    this.mixer.update(dt);
    this.proportions();
    // longer legs stand the hips higher
    const pelvis = this.bones.get("pelvis");
    if (pelvis) pelvis.position.multiplyScalar(this.legK);
    const r = this.recovering;
    if (r) {
      r.t += dt;
      const k = Math.min(1, r.t / r.dur);
      const e = k * k * (3 - 2 * k);
      const tq = new THREE.Quaternion(), tp = new THREE.Vector3();
      for (const [b, f] of r.from) {
        tq.copy(b.quaternion);
        b.quaternion.slerpQuaternions(f.q, tq, e);
        tp.copy(b.position);
        b.position.lerpVectors(f.p, tp, e);
      }
      if (k >= 1) this.recovering = null;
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
    const saved = { p: this.root.position.clone(), q: this.root.quaternion.clone(), bp: this.body.position.clone(), bq: this.body.quaternion.clone() };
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
      this.update(0);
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
    this.root.quaternion.copy(saved.q);
    this.body.position.copy(saved.bp);
    this.body.quaternion.copy(saved.bq);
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
    this.material?.dispose();
    this.root.removeFromParent();
  }
}
