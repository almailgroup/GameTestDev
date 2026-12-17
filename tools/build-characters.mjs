// Builds the character files in public/assets/characters from Quaternius's CC0 packs.
//
//   node tools/build-characters.mjs <folder with the two unzipped packs>
//
// The packs (both CC0, from opengameart.org; see ../ASSETS.md):
//   "Universal Animation Library [Standard]"   -> its Godot .glb (a Rigify skeleton, "DEF-..." bones)
//   "Universal Animation Library 2 [Standard]" -> its Unreal-Godot .glb and the female mannequin
//                                                 (an Unreal-style skeleton: pelvis, spine_01, ...)
//
// The game uses ONE skeleton: the second pack's. Its male and female mannequins share it. The first
// pack's clips (walk, jog, sprint, jump...) are moved onto it here ("retargeting"), using both
// packs' "A_TPose" clip as the pose where the two skeletons match.
//
// Writes:
//   body-male.glb    the male mannequin (mesh + skeleton, no clips)
//   body-female.glb  the female mannequin
//   animations.glb   the skeleton and every clip the game uses (bound to bones by name)

import { readFileSync, readdirSync, statSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { NodeIO } from "@gltf-transform/core";
import { prune, dedup } from "@gltf-transform/functions";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "../public/assets/characters");
const src = process.argv[2];
if (!src) {
  console.error("usage: node tools/build-characters.mjs <folder with the unzipped packs>");
  process.exit(1);
}

/** every file under a folder */
const walk = dir => readdirSync(dir).flatMap(f => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));
const files = walk(src);
const find = re => {
  const f = files.find(p => re.test(p));
  if (!f) throw new Error(`not found in ${src}: ${re}`);
  return f;
};
const UAL1 = find(/Animation Library\[Standard\].*Godot.*\.glb$/);
const UAL2 = find(/Universal Animation Library 2.*Unreal-Godot[\\/]UAL2_Standard\.glb$/);
const FEMALE = find(/Female Mannequin.*Mannequin_F\.glb$/);

/** Clips from the first pack, moved onto the game's skeleton. (No weapons or spells: no fighting yet.) */
const FROM_UAL1 = [
  "Idle_Loop", "Idle_Talking_Loop", "Walk_Loop", "Walk_Formal_Loop", "Jog_Fwd_Loop", "Sprint_Loop",
  "Crouch_Idle_Loop", "Crouch_Fwd_Loop", "Jump_Start", "Jump_Loop", "Jump_Land", "Roll",
  "Hit_Chest", "Hit_Head", "Death01", "Driving_Loop", "Sitting_Enter", "Sitting_Idle_Loop", "Sitting_Exit",
  "Push_Loop", "Interact", "PickUp_Table", "Dance_Loop",
];
/** Clips the second pack already has on the game's skeleton. */
const FROM_UAL2 = [
  "A_TPose", "LayToIdle", "Hit_Knockback", "ClimbUp_1m_RM", "Idle_FoldArms_Loop", "Idle_TalkingPhone_Loop",
  "Idle_No_Loop", "Yes", "Walk_Carry_Loop", "Idle_Rail_Loop",
];

/** The first pack's bones -> the game's bones. */
const MAP = {
  root: "root", "DEF-hips": "pelvis",
  "DEF-spine.001": "spine_01", "DEF-spine.002": "spine_02", "DEF-spine.003": "spine_03",
  "DEF-neck": "neck_01", "DEF-head": "Head",
};
for (const [s, side] of [["L", "l"], ["R", "r"]]) {
  Object.assign(MAP, {
    [`DEF-shoulder.${s}`]: `clavicle_${side}`, [`DEF-upper_arm.${s}`]: `upperarm_${side}`,
    [`DEF-forearm.${s}`]: `lowerarm_${side}`, [`DEF-hand.${s}`]: `hand_${side}`,
    [`DEF-thigh.${s}`]: `thigh_${side}`, [`DEF-shin.${s}`]: `calf_${side}`,
    [`DEF-foot.${s}`]: `foot_${side}`, [`DEF-toe.${s}`]: `ball_${side}`,
  });
  for (const f of ["index", "middle", "pinky", "ring"]) {
    for (const i of [1, 2, 3]) MAP[`DEF-f_${f}.0${i}.${s}`] = `${f}_0${i}_${side}`;
  }
  for (const i of [1, 2, 3]) MAP[`DEF-thumb.0${i}.${s}`] = `thumb_0${i}_${side}`;
}
// three.js drops dots from node names ("DEF-spine.001" becomes "DEF-spine001")
for (const raw of Object.keys(MAP)) {
  const clean = THREE.PropertyBinding.sanitizeNodeName(raw);
  if (clean !== raw) { MAP[clean] = MAP[raw]; delete MAP[raw]; }
}
const MOVING = new Set(["root", "pelvis"]); // bones whose position is animated too

const FPS = 30;

async function loadThree(file) {
  const buf = readFileSync(file);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return new Promise((res, rej) => new GLTFLoader().parse(ab, "", res, rej));
}

/** A posable copy of a skeleton: the scene, its bones by name, and a mixer to play clips on it. */
function rig(gltf) {
  const scene = gltf.scene;
  const bones = new Map();
  scene.traverse(o => { if (o.isBone) bones.set(o.name, o); });
  const mixer = new THREE.AnimationMixer(scene);
  const clips = new Map(gltf.animations.map(c => [c.name, c]));
  let current = null;
  return {
    scene, bones, clips,
    /** pose the skeleton at time t of a clip */
    pose(name, t) {
      if (current) current.stop();
      current = mixer.clipAction(clips.get(name));
      current.play();
      mixer.setTime(t);
      scene.updateMatrixWorld(true);
    },
  };
}

const s = rig(await loadThree(UAL1));
const t = rig(await loadThree(UAL2));
for (const k of Object.keys(MAP)) {
  if (!s.bones.has(k)) throw new Error(`no bone ${k} in the first pack`);
  if (!t.bones.has(MAP[k])) throw new Error(`no bone ${MAP[k]} in the second pack`);
}
const back = Object.fromEntries(Object.entries(MAP).map(([a, b]) => [b, a]));

// The pose where the two skeletons match, in world space.
s.pose("A_TPose", 0);
t.pose("A_TPose", 0);
const wq = b => b.getWorldQuaternion(new THREE.Quaternion());
const wp = b => b.getWorldPosition(new THREE.Vector3());
const refS = new Map([...s.bones].map(([n, b]) => [n, { q: wq(b), p: wp(b) }]));
const refT = new Map([...t.bones].map(([n, b]) => [n, { q: wq(b), p: wp(b), local: b.quaternion.clone() }]));
// Which way each skeleton faces (from heel to toe), and the turn from one to the other: the first
// pack's skeleton faces the other way, so its moves must be turned round, or a step forward
// becomes a step back.
const facing = (a, b) => { const v = b.clone().sub(a); v.y = 0; return v.normalize(); };
const faceS = facing(refS.get("DEF-footL").p, refS.get("DEF-toeL").p);
const faceT = facing(refT.get("foot_l").p, refT.get("ball_l").p);
const turn = new THREE.Quaternion().setFromUnitVectors(faceS, faceT);
if (Math.abs(faceS.dot(faceT) + 1) < 1e-3) turn.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
const turnInv = turn.clone().invert();
console.log("facing: first pack", faceS.toArray().map(v => v.toFixed(2)), "game", faceT.toArray().map(v => v.toFixed(2)));
// how much taller the game's skeleton stands, for moving the hips and root
const k = refT.get("pelvis").p.y / refS.get("DEF-hips").p.y;
// the bones of the game's skeleton, parents first
const order = [];
t.scene.traverse(o => { if (o.isBone) order.push(o); });
const topParent = order[0].parent;
topParent.updateMatrixWorld(true);
const topWorld = topParent.matrixWorld.clone();
const bindLocal = new Map(order.map(b => [b.name, { q: b.quaternion.clone(), p: b.position.clone() }]));

/** One clip of the first pack, sampled and moved onto the game's skeleton. */
function retarget(name) {
  const clip = s.clips.get(name);
  if (!clip) throw new Error(`no clip ${name}`);
  const frames = Math.max(2, Math.round(clip.duration * FPS) + 1);
  const times = new Float32Array(frames);
  const rot = new Map(order.map(b => [b.name, new Float32Array(frames * 4)]));
  const pos = new Map([...MOVING].map(n => [n, new Float32Array(frames * 3)]));
  const worldQ = new Map();
  const worldM = new Map();
  for (let f = 0; f < frames; f++) {
    const time = Math.min(clip.duration, f / FPS);
    times[f] = time;
    s.pose(name, time);
    worldQ.clear();
    worldM.clear();
    for (const b of order) {
      const parentM = b.parent && worldM.has(b.parent.name) ? worldM.get(b.parent.name) : topWorld;
      const parentQ = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(parentM));
      const from = back[b.name];
      let local;
      if (from) {
        // the same turn away from the matching pose, in world space
        const delta = wq(s.bones.get(from)).multiply(refS.get(from).q.clone().invert());
        // the same turn, seen from the game skeleton's side
        const turned = turn.clone().multiply(delta).multiply(turnInv);
        const world = turned.multiply(refT.get(b.name).q);
        local = parentQ.clone().invert().multiply(world);
      } else {
        local = refT.get(b.name).local.clone();
      }
      local.normalize();
      local.toArray(rot.get(b.name), f * 4);
      let position = b.position.clone();
      if (MOVING.has(b.name) && from) {
        // the source bone's move away from the matching pose, scaled to this skeleton's size
        const moved = wp(s.bones.get(from)).sub(refS.get(from).p).applyQuaternion(turn).multiplyScalar(k).add(refT.get(b.name).p);
        position = moved.applyMatrix4(parentM.clone().invert());
        position.toArray(pos.get(b.name), f * 3);
      }
      const m = new THREE.Matrix4().compose(position, local, b.scale);
      worldM.set(b.name, parentM.clone().multiply(m));
    }
  }
  return { name, times, rot, pos };
}

/** Remove a clip and everything it holds (removing only the clip leaves its data in the file). */
const drop = a => {
  for (const c of a.listChannels()) c.dispose();
  for (const sm of a.listSamplers()) sm.dispose(); // their data goes in prune() once nothing uses it
  a.dispose();
};

/** true if every frame holds the bone's rest value (then the track isn't needed) */
const still = (arr, size, rest) => {
  for (let i = 0; i < arr.length; i += size) {
    for (let j = 0; j < size; j++) if (Math.abs(arr[i + j] - rest[j]) > 1e-4) return false;
  }
  return true;
};

const io = new NodeIO();
mkdirSync(out, { recursive: true });

// --- body-male.glb: the mannequin without its clips
{
  const doc = await io.read(UAL2);
  for (const a of doc.getRoot().listAnimations()) drop(a);
  await doc.transform(prune(), dedup());
  await io.write(join(out, "body-male.glb"), doc);
}

// --- body-female.glb
{
  const doc = await io.read(FEMALE);
  for (const a of doc.getRoot().listAnimations()) drop(a);
  await doc.transform(prune(), dedup());
  await io.write(join(out, "body-female.glb"), doc);
}

// --- animations.glb: the skeleton and the clips
{
  const doc = await io.read(UAL2);
  const root = doc.getRoot();
  for (const a of root.listAnimations()) if (!FROM_UAL2.includes(a.getName())) drop(a);
  // no mesh: the clips bind to any body by bone names
  for (const n of root.listNodes()) { n.setMesh(null); n.setSkin(null); }
  for (const m of root.listMeshes()) m.dispose();
  for (const sk of root.listSkins()) sk.dispose();
  const buffer = root.listBuffers()[0];
  const nodes = new Map(root.listNodes().map(n => [n.getName(), n]));
  for (const name of FROM_UAL1) {
    const clip = retarget(name);
    const anim = doc.createAnimation(name);
    const input = doc.createAccessor().setType("SCALAR").setArray(clip.times).setBuffer(buffer);
    const add = (node, path, arr, type) => {
      const output = doc.createAccessor().setType(type).setArray(arr).setBuffer(buffer);
      const sampler = doc.createAnimationSampler().setInput(input).setOutput(output).setInterpolation("LINEAR");
      anim.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(sampler));
    };
    for (const [bone, arr] of clip.rot) {
      const rest = bindLocal.get(bone).q.toArray();
      if (!back[bone] && still(arr, 4, rest)) continue;
      add(nodes.get(bone), "rotation", arr, "VEC4");
    }
    for (const [bone, arr] of clip.pos) {
      if (still(arr, 3, bindLocal.get(bone).p.toArray())) continue;
      add(nodes.get(bone), "translation", arr, "VEC3");
    }
  }
  await doc.transform(prune({ keepLeaves: true }), dedup());
  await io.write(join(out, "animations.glb"), doc);
  console.log("clips:", root.listAnimations().map(a => a.getName()).join(", "));
}

for (const f of ["body-male.glb", "body-female.glb", "animations.glb"]) {
  console.log(f, (statSync(join(out, f)).size / 1e6).toFixed(2), "MB");
}
