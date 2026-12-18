// Moves Mixamo animations onto the game's skeleton ("retargeting").
//
//   node tools/import-mixamo.mjs <folder with .fbx files, or .fbx files>
//
// Download from mixamo.com as: FBX Binary, Without Skin, 30 fps, Keyframe Reduction none, Trim 0-100,
// In Place OFF (the clip should move forward: that's how far a step really goes, which is what keeps
// the feet from sliding). Each clip is named after its file ("Standard Walk.fbx" -> "Standard_Walk"),
// with "_Loop" added when it's a cycle (moves like punches and hits never are; see ONCE).
//
// The raw .fbx files are NOT committed (Mixamo's terms don't allow sharing them as they are). This
// writes public/assets/characters/mixamo.glb: the clips moved onto the game's bones, plus each
// clip's forward travel removed and kept as data, so the game knows the clip's real speed.
//
// How: both skeletons stand in a T-pose (the game's "A_TPose" clip; Mixamo's rest pose). Each bone's
// turn away from that pose, in the world, is copied onto the matching game bone. Before that, each
// game bone's reference is swung so it points the same way as the Mixamo bone in its T-pose, so
// small differences between the two T-poses (feet, hands, fingers) don't carry into every frame.

import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, dirname, basename, extname } from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { NodeIO } from "@gltf-transform/core";
import { prune, dedup } from "@gltf-transform/functions";

const here = dirname(fileURLToPath(import.meta.url));
const chars = join(here, "../public/assets/characters");
const outFile = join(chars, "mixamo.glb");
const args = process.argv.slice(2);
if (!args.length) {
  console.error("usage: node tools/import-mixamo.mjs <folder with .fbx files, or .fbx files>");
  process.exit(1);
}
const walk = p => (statSync(p).isDirectory() ? readdirSync(p).flatMap(f => walk(join(p, f))) : [p]);
const files = args.flatMap(walk).filter(f => extname(f).toLowerCase() === ".fbx");
if (!files.length) throw new Error("no .fbx files found");

const FPS = 30;

/** clips with these words in their names play once, even when they end where they started */
// clips that keep the hips' travel (getting up from the floor)
const STAY = /stand_?up|stand_?ing_?up|get_?up|getting_?up/i;
const ONCE = /punch|hit|kick|receive|reaction|attack|death|dying|jump|land|stand_?up|get_?up|fall/i;

/** Mixamo's bones -> the game's bones */
const MAP = {
  Hips: "pelvis", Spine: "spine_01", Spine1: "spine_02", Spine2: "spine_03", Neck: "neck_01", Head: "Head",
};
for (const [S, s] of [["Left", "l"], ["Right", "r"]]) {
  Object.assign(MAP, {
    [`${S}Shoulder`]: `clavicle_${s}`, [`${S}Arm`]: `upperarm_${s}`, [`${S}ForeArm`]: `lowerarm_${s}`, [`${S}Hand`]: `hand_${s}`,
    [`${S}UpLeg`]: `thigh_${s}`, [`${S}Leg`]: `calf_${s}`, [`${S}Foot`]: `foot_${s}`, [`${S}ToeBase`]: `ball_${s}`,
  });
  for (const [from, to] of [["Index", "index"], ["Middle", "middle"], ["Ring", "ring"], ["Pinky", "pinky"], ["Thumb", "thumb"]]) {
    for (const i of [1, 2, 3]) MAP[`${S}Hand${from}${i}`] = `${to}_0${i}_${s}`;
  }
}
/** which bone each game bone points at (for lining the two T-poses up) */
const AIM = { spine_01: "spine_02", spine_02: "spine_03", spine_03: "neck_01", neck_01: "Head" };
for (const s of ["l", "r"]) {
  Object.assign(AIM, {
    [`clavicle_${s}`]: `upperarm_${s}`, [`upperarm_${s}`]: `lowerarm_${s}`, [`lowerarm_${s}`]: `hand_${s}`, [`hand_${s}`]: `middle_01_${s}`,
    [`thigh_${s}`]: `calf_${s}`, [`calf_${s}`]: `foot_${s}`, [`foot_${s}`]: `ball_${s}`,
  });
  for (const f of ["index", "middle", "ring", "pinky", "thumb"]) {
    AIM[`${f}_01_${s}`] = `${f}_02_${s}`;
    AIM[`${f}_02_${s}`] = `${f}_03_${s}`;
  }
}

const arrayBuffer = f => { const b = readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const wq = b => b.getWorldQuaternion(new THREE.Quaternion());
const wp = b => b.getWorldPosition(new THREE.Vector3());

// --- the game's skeleton, in its T-pose
const game = await new Promise((res, rej) => new GLTFLoader().parse(arrayBuffer(join(chars, "animations.glb")), "", res, rej));
// (no mesh in that file, so its bones load as plain nodes: everything under "root")
const skelRoot = game.scene.getObjectByName("root");
if (!skelRoot) throw new Error("animations.glb has no root bone");
const tBones = new Map();
skelRoot.traverse(o => tBones.set(o.name, o));
{
  const m = new THREE.AnimationMixer(game.scene);
  m.clipAction(game.animations.find(c => c.name === "A_TPose")).play();
  m.setTime(0);
  game.scene.updateMatrixWorld(true);
}
const refT = new Map([...tBones].map(([n, b]) => [n, { q: wq(b), p: wp(b), local: b.quaternion.clone() }]));
const order = [];
skelRoot.traverse(o => order.push(o));
order[0].parent.updateMatrixWorld(true);
const topWorld = order[0].parent.matrixWorld.clone();
const bindLocal = new Map(order.map(b => [b.name, { q: b.quaternion.clone(), p: b.position.clone() }]));
const back = Object.fromEntries(Object.entries(MAP).map(([a, b]) => [b, a]));

/** facing (heel to toe, flat) */
const facing = (a, b) => { const v = b.clone().sub(a); v.y = 0; return v.normalize(); };

function retarget(file) {
  const fbx = new FBXLoader().parse(arrayBuffer(file), "");
  const clip = fbx.animations[0];
  if (!clip) throw new Error(`${file} has no animation`);
  const sBones = new Map();
  fbx.traverse(o => { if (o.isBone) sBones.set(o.name.replace(/^mixamorig\d*:?/, ""), o); });
  for (const k of Object.keys(MAP)) if (!sBones.has(k)) throw new Error(`${file}: no Mixamo bone ${k}`);
  // its rest pose is the T-pose
  fbx.updateMatrixWorld(true);
  const refS = new Map([...sBones].map(([n, b]) => [n, { q: wq(b), p: wp(b) }]));
  const turn = new THREE.Quaternion().setFromUnitVectors(
    facing(refS.get("LeftFoot").p, refS.get("LeftToeBase").p),
    facing(refT.get("foot_l").p, refT.get("ball_l").p),
  );
  const turnInv = turn.clone().invert();
  // the game bone's reference, swung to point where the Mixamo bone points in its T-pose
  const ref = new Map();
  for (const [name, r] of refT) {
    const aim = AIM[name];
    let q = r.q.clone();
    if (aim && back[name] && back[aim]) {
      const want = refS.get(back[aim]).p.clone().sub(refS.get(back[name]).p).applyQuaternion(turn).normalize();
      const have = refT.get(aim).p.clone().sub(r.p).normalize();
      q = new THREE.Quaternion().setFromUnitVectors(have, want).multiply(q);
    }
    ref.set(name, q);
  }
  // how much smaller the game's skeleton is (Mixamo is in centimetres)
  const k = refT.get("pelvis").p.y / refS.get("Hips").p.y;

  const mixer = new THREE.AnimationMixer(fbx);
  // played once and held at the end (looping, the last frame would wrap round to the first)
  const action = mixer.clipAction(clip);
  action.setLoop(THREE.LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  const frames = Math.max(2, Math.round(clip.duration * FPS) + 1);
  const times = new Float32Array(frames);
  const rot = new Map(order.map(b => [b.name, new Float32Array(frames * 4)]));
  const hips = [];
  for (let f = 0; f < frames; f++) {
    const time = Math.min(clip.duration, f / FPS);
    times[f] = time;
    mixer.setTime(time);
    fbx.updateMatrixWorld(true);
    hips.push(wp(sBones.get("Hips")).sub(refS.get("Hips").p).applyQuaternion(turn).multiplyScalar(k));
    const worldM = new Map();
    for (const b of order) {
      const parentM = b.parent && worldM.has(b.parent.name) ? worldM.get(b.parent.name) : topWorld;
      const parentQ = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(parentM));
      const from = back[b.name];
      let local;
      if (from) {
        const delta = wq(sBones.get(from)).multiply(refS.get(from).q.clone().invert());
        const world = turn.clone().multiply(delta).multiply(turnInv).multiply(ref.get(b.name));
        local = parentQ.clone().invert().multiply(world).normalize();
      } else {
        local = refT.get(b.name).local.clone();
      }
      local.toArray(rot.get(b.name), f * 4);
      const m = new THREE.Matrix4().compose(b.position, local, b.scale);
      worldM.set(b.name, parentM.clone().multiply(m));
    }
  }
  let name = basename(file, extname(file)).replace(/^[0-9a-f]{6,}-/, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/_+$/, "");
  // The hips' forward travel over the clip is how far it walks: take it out (the game moves the body)
  // and keep it as the clip's speed. What's left is the sway and bob of each step. Getting up off the
  // floor keeps its travel: the hips move over the feet, and taking that out would slide the feet
  // (the game moves the body to where the clip ends; see Character.clipEnd).
  const travel = hips[frames - 1].clone().sub(hips[0]);
  travel.y = 0;
  if (STAY.test(name)) travel.set(0, 0, 0);
  const speed = travel.length() / clip.duration;
  // the pelvis's position, in its parent's space, each frame
  const pelvis = tBones.get("pelvis");
  const pos = new Float32Array(frames * 3);
  {
    // the pelvis's parent's world matrix (it isn't animated)
    let parentM = topWorld;
    const chain = [];
    for (let p = pelvis.parent; p && p !== skelRoot.parent; p = p.parent) chain.unshift(p);
    for (const b of chain) parentM = parentM.clone().multiply(new THREE.Matrix4().compose(b.position, b.quaternion, b.scale));
    const inv = parentM.clone().invert();
    for (let f = 0; f < frames; f++) {
      const along = travel.clone().multiplyScalar(times[f] / clip.duration);
      const at = hips[f].clone().sub(along).add(refT.get("pelvis").p);
      at.applyMatrix4(inv).toArray(pos, f * 3);
    }
  }
  // A cycle (its last pose is its first) gets "_Loop": the game repeats clips named that way
  let gap = 0;
  for (const arr of rot.values()) {
    const n = arr.length / 4;
    const dot = Math.abs(arr[0] * arr[(n - 1) * 4] + arr[1] * arr[(n - 1) * 4 + 1] + arr[2] * arr[(n - 1) * 4 + 2] + arr[3] * arr[(n - 1) * 4 + 3]);
    gap = Math.max(gap, 2 * Math.acos(Math.min(1, dot)));
  }
  // radians: no bone jumps more than ~20° from the last frame to the first. Moves that happen once
  // (a punch, a hit, a jump) often end in the pose they started in, but they don't repeat
  const once = ONCE.test(name);
  const loops = gap < 0.35 && !once;
  if (loops && !/_Loop$/.test(name)) name += "_Loop";
  console.log(`${name}: ${loops ? "loops" : "plays once"} (largest jump from end to start ${((gap * 180) / Math.PI).toFixed(1)}°)`);
  return { name, times, rot, pos, speed, duration: clip.duration };
}

const still = (arr, size, rest) => {
  for (let i = 0; i < arr.length; i += size) for (let j = 0; j < size; j++) if (Math.abs(arr[i + j] - rest[j]) > 1e-4) return false;
  return true;
};

const io = new NodeIO();
const doc = await io.read(join(chars, "animations.glb"));
const root = doc.getRoot();
for (const a of root.listAnimations()) {
  for (const c of a.listChannels()) c.dispose();
  for (const s of a.listSamplers()) s.dispose();
  a.dispose();
}
const buffer = root.listBuffers()[0];
const nodes = new Map(root.listNodes().map(n => [n.getName(), n]));
const info = {};
for (const file of files) {
  const clip = retarget(file);
  const anim = doc.createAnimation(clip.name);
  const input = doc.createAccessor().setType("SCALAR").setArray(clip.times).setBuffer(buffer);
  const add = (node, path, arr, type) => {
    const output = doc.createAccessor().setType(type).setArray(arr).setBuffer(buffer);
    const sampler = doc.createAnimationSampler().setInput(input).setOutput(output).setInterpolation("LINEAR");
    anim.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(sampler));
  };
  for (const [bone, arr] of clip.rot) {
    if (!back[bone] && still(arr, 4, bindLocal.get(bone).q.toArray())) continue;
    add(nodes.get(bone), "rotation", arr, "VEC4");
  }
  add(nodes.get("pelvis"), "translation", clip.pos, "VEC3");
  // the clip's speed, in the game skeleton's units per second, stored with the clip
  anim.setExtras({ speed: clip.speed, source: "mixamo" });
  info[clip.name] = clip.speed;
  console.log(`  ${clip.duration.toFixed(2)} s, travels ${clip.speed.toFixed(2)} m/s on the game skeleton`);
}
await doc.transform(prune({ keepLeaves: true }), dedup());
await io.write(outFile, doc);
console.log(`wrote ${outFile} (${(statSync(outFile).size / 1e3).toFixed(0)} kB)`, existsSync(outFile) ? "" : "?");
