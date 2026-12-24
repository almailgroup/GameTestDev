// Moves animations exported from Epic's Game Animation Sample (tools/unreal/export_gasp.py) onto
// the game's skeleton.
//
//   node tools/import-ue.mjs --out <group> [--from <export folder>] <clip folders or .fbx files ...>
//   node tools/import-ue.mjs --groups tools/unreal/groups.json   (every group the game uses)
//
// Folders are read from <export folder>/anims/ when they aren't paths that exist (so
// "Traversal/Mantle" works). Writes public/assets/characters/ue/<group>.glb and lists the group in
// public/assets/characters/ue/index.json, which the game loads. The raw exports are never committed.
//
// The export already put every clip on the UE4 mannequin skeleton, which has the game's bone names
// but not its bone axes (Unreal's bones point along X; the game's, from Blender, along Y). So, as
// for Mixamo clips (an earlier converter), each bone's turn away from its reference pose, in the world, is
// copied onto the game bone, after each game bone's reference has been swung to point the same way
// as the Unreal bone in its reference pose.
//
// Root motion: Unreal clips move their "root" bone (where the character goes, and which way it
// turns). That's taken off the body (the clip plays in place, as the game's clips do) and kept with
// the clip as its trajectory: where the root is, and how it's turned, each frame (metres and
// radians, from where it starts, facing the way it starts: +z is forward). The game moves the body
// by it (traversal) or reads it to pick clips (motion matching).
//
// Also kept with each clip, from the .json the export wrote beside it: foot sync markers, foot
// contact spans, a few curves, notifies, and, for traversal moves, the motion-warping windows from
// its montage.

import { readFileSync, writeFileSync, readdirSync, statSync, existsSync, mkdirSync, unlinkSync } from "node:fs";
import { join, dirname, basename, extname } from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { NodeIO } from "@gltf-transform/core";
import { prune, dedup, resample, meshopt } from "@gltf-transform/functions";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";
import { closes, mend, rig, doubled } from "./unreal/legs.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const chars = join(here, "../public/assets/characters");
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); if (i < 0) return d; const v = argv[i + 1]; argv.splice(i, 2); return v; };
const groupsFile = opt("--groups", "");
const outName = opt("--out", "anims");
const exportRoot = opt("--from", join(here, "../unreal-sample/export"));
const FPS = Number(opt("--fps", "30"));
// --only <group,group>: make just these groups from groups.json (the big ones take minutes each)
const only = opt("--only", "").split(",").filter(Boolean);
// --plain: no meshopt compression (smaller files need the game's meshopt decoder, which it has)
const plain = argv.includes("--plain") ? (argv.splice(argv.indexOf("--plain"), 1), true) : false;
if (!argv.length && !groupsFile) {
  console.error("usage: node tools/import-ue.mjs --out <group> <clip folders or .fbx files>  |  --groups <groups.json>");
  process.exit(1);
}
const walk = p => (statSync(p).isDirectory() ? readdirSync(p).flatMap(f => walk(join(p, f))) : [p]);
const isFbx = f => extname(f).toLowerCase() === ".fbx";
const outDir = join(chars, "ue");
mkdirSync(outDir, { recursive: true });
// --fresh: start the group list (and the folder's .glb files) over
if (argv.includes("--fresh")) {
  argv.splice(argv.indexOf("--fresh"), 1);
  for (const f of readdirSync(outDir)) if (f.endsWith(".glb") || f.endsWith(".bin") || f === "index.json") unlinkSync(join(outDir, f));
}

/** the groups to make: { name: [files] } (from groups.json's patterns, or the command line) */
const jobs = (() => {
  if (!groupsFile) {
    const files = argv.map(a => (existsSync(a) ? a : join(exportRoot, "anims", a))).flatMap(walk).filter(isFbx);
    if (!files.length) throw new Error("no .fbx files found");
    return { [outName]: files };
  }
  // patterns are "<folder>/<name>" under the export's anims/, with * for anything
  const animsDir = join(exportRoot, "anims");
  const all = walk(animsDir).filter(isFbx).map(f => ({ f, key: f.slice(animsDir.length + 1).replace(/\\/g, "/").replace(/\.fbx$/i, "") }));
  const groups = JSON.parse(readFileSync(groupsFile, "utf8"));
  const out = {};
  const used = new Set();
  for (const [name, patterns] of Object.entries(groups)) {
    if (name.startsWith("_")) continue;
    const res = patterns.map(p => new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`, "i"));
    out[name] = all.filter(x => res.some(r => r.test(x.key))).map(x => x.f);
    for (const f of out[name]) used.add(f);
    for (const [i, r] of res.entries()) if (!all.some(x => r.test(x.key))) console.log(`${name}: nothing matches ${patterns[i]}`);
  }
  const left = all.filter(x => !used.has(x.f));
  if (left.length) console.log(`in no group (${left.length}): ${left.slice(0, 20).map(x => x.key).join(", ")}${left.length > 20 ? " ..." : ""}`);
  if (only.length) for (const k of Object.keys(out)) if (!only.includes(k)) delete out[k];
  return out;
})();
const lazyGroups = groupsFile ? JSON.parse(readFileSync(groupsFile, "utf8"))._lazy ?? [] : [];

// the traversal montages' warp windows, by clip name (AM_M_... -> M_...)
const montages = (() => {
  const f = join(exportRoot, "data", "traversal-montages.json");
  if (!existsSync(f)) return {};
  const all = JSON.parse(readFileSync(f, "utf8"));
  const byClip = {};
  for (const [name, m] of Object.entries(all)) byClip[name.replace(/^AM_/, "")] = m;
  return byClip;
})();

/** Unreal bone -> game bone (the same names, but for the head) */
const rename = n => (n === "head" ? "Head" : n);
/** which bone each game bone points at (for lining the reference poses up) */
const AIM = { pelvis: "spine_01", spine_01: "spine_02", spine_02: "spine_03", spine_03: "neck_01", neck_01: "Head" };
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
const UP = new THREE.Vector3(0, 1, 0);

// --- the game's skeleton, in its T-pose
const game = await new Promise((res, rej) => new GLTFLoader().parse(arrayBuffer(join(chars, "animations.glb")), "", res, rej));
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

/** facing (heel to toe, flat) */
const facing = (a, b) => { const v = b.clone().sub(a); v.y = 0; return v.normalize(); };
/** the turn about the vertical in a rotation (radians) */
const yawOf = q => { const f = new THREE.Vector3(0, 0, 1).applyQuaternion(q); return Math.atan2(f.x, f.z); };

const silence = console.warn;
function loadFbx(file) {
  console.warn = () => {};
  try { return new FBXLoader().parse(arrayBuffer(file), ""); } finally { console.warn = silence; }
}

function retarget(file) {
  const fbx = loadFbx(file);
  const clip = fbx.animations[0];
  if (!clip) throw new Error(`${file} has no animation`);
  const sBones = new Map();
  fbx.traverse(o => { if (o.isBone) sBones.set(rename(o.name), o); });
  for (const n of ["root", "pelvis", "foot_l", "ball_l"]) if (!sBones.has(n)) throw new Error(`${file}: no bone ${n}`);
  // its reference pose: the skeleton as it loads, before the clip plays
  fbx.updateMatrixWorld(true);
  const refS = new Map([...sBones].map(([n, b]) => [n, { q: wq(b), p: wp(b) }]));
  // which way the game's skeleton faces, in Unreal's: heel to toe
  const turn = new THREE.Quaternion().setFromUnitVectors(
    facing(refS.get("foot_l").p, refS.get("ball_l").p),
    facing(refT.get("foot_l").p, refT.get("ball_l").p),
  );
  const turnInv = turn.clone().invert();
  const ref = new Map();
  for (const [name, r] of refT) {
    const aim = AIM[name];
    let q = r.q.clone();
    if (aim && refS.has(name) && refS.has(aim)) {
      const want = refS.get(aim).p.clone().sub(refS.get(name).p).applyQuaternion(turn).normalize();
      const have = refT.get(aim).p.clone().sub(r.p).normalize();
      q = new THREE.Quaternion().setFromUnitVectors(have, want).multiply(q);
    }
    ref.set(name, q);
  }
  // Unreal is in centimetres (and the mannequin isn't the game's height)
  const k = (refT.get("pelvis").p.y - refT.get("root").p.y) / (refS.get("pelvis").p.y - refS.get("root").p.y);
  const rootRef = refS.get("root");

  const mixer = new THREE.AnimationMixer(fbx);
  const action = mixer.clipAction(clip);
  action.setLoop(THREE.LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  const frames = Math.max(2, Math.round(clip.duration * FPS) + 1);
  const times = new Float32Array(frames);
  const rot = new Map(order.map(b => [b.name, new Float32Array(frames * 4)]));
  const pelvisAt = [];
  const traj = { p: [], yaw: [] };
  let yaw0 = 0, p0 = null;
  for (let f = 0; f < frames; f++) {
    const time = Math.min(clip.duration, f / FPS);
    times[f] = time;
    mixer.setTime(time);
    fbx.updateMatrixWorld(true);
    // the root: where the character is and which way it's turned (its yaw only), this frame
    const rq = wq(sBones.get("root")).multiply(rootRef.q.clone().invert());
    const yaw = yawOf(turn.clone().multiply(rq).multiply(turnInv));
    const rp = wp(sBones.get("root"));
    if (f === 0) { yaw0 = yaw; p0 = rp.clone(); }
    // the trajectory, in the game's terms: from where it started, facing the way it started
    const toStart = new THREE.Quaternion().setFromAxisAngle(UP, -yaw0);
    const tp = rp.clone().sub(p0).applyQuaternion(turn).multiplyScalar(k).applyQuaternion(toStart);
    traj.p.push(+tp.x.toFixed(4), +tp.y.toFixed(4), +tp.z.toFixed(4));
    traj.yaw.push(+(Math.atan2(Math.sin(yaw - yaw0), Math.cos(yaw - yaw0))).toFixed(4));
    // the body, as seen from the root (root motion taken off): Unreal's frame, then turned to face
    // the way the game's skeleton does
    const unYaw = turnInv.clone().multiply(new THREE.Quaternion().setFromAxisAngle(UP, -yaw)).multiply(turn);
    const inPlaceQ = b => unYaw.clone().multiply(wq(b));
    const inPlaceP = b => wp(b).sub(rp).applyQuaternion(unYaw).add(rootRef.p);
    pelvisAt.push(inPlaceP(sBones.get("pelvis")).sub(refS.get("pelvis").p).applyQuaternion(turn).multiplyScalar(k));
    const worldM = new Map();
    for (const b of order) {
      const parentM = b.parent && worldM.has(b.parent.name) ? worldM.get(b.parent.name) : topWorld;
      const parentQ = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(parentM));
      let local;
      if (b.name !== "root" && sBones.has(b.name)) {
        const delta = inPlaceQ(sBones.get(b.name)).multiply(refS.get(b.name).q.clone().invert());
        const world = turn.clone().multiply(delta).multiply(turnInv).multiply(ref.get(b.name));
        local = parentQ.clone().invert().multiply(world).normalize();
      } else {
        local = refT.get(b.name).local.clone();
      }
      local.toArray(rot.get(b.name), f * 4);
      worldM.set(b.name, parentM.clone().multiply(new THREE.Matrix4().compose(b.position, local, b.scale)));
    }
  }
  // the pelvis's position, in its parent's space, each frame
  const pelvis = tBones.get("pelvis");
  const pos = new Float32Array(frames * 3);
  {
    let parentM = topWorld;
    const chain = [];
    for (let p = pelvis.parent; p && p !== skelRoot.parent; p = p.parent) chain.unshift(p);
    for (const b of chain) parentM = parentM.clone().multiply(new THREE.Matrix4().compose(b.position, b.quaternion, b.scale));
    const inv = parentM.clone().invert();
    for (let f = 0; f < frames; f++) pelvisAt[f].clone().add(refT.get("pelvis").p).applyMatrix4(inv).toArray(pos, f * 3);
  }
  const name = basename(file, extname(file));
  // a cycle: its last pose is its first (Unreal names its cycles "..._Loop..." too)
  let gap = 0;
  for (const arr of rot.values()) {
    const n = arr.length / 4;
    const dot = Math.abs(arr[0] * arr[(n - 1) * 4] + arr[1] * arr[(n - 1) * 4 + 1] + arr[2] * arr[(n - 1) * 4 + 2] + arr[3] * arr[(n - 1) * 4 + 3]);
    gap = Math.max(gap, 2 * Math.acos(Math.min(1, dot)));
  }
  const loops = /loop/i.test(name) || (gap < 0.35 && !/start|stop|pivot|turn|land|jump|traversal|spin/i.test(name));
  const n = frames - 1;
  const dist = Math.hypot(traj.p[n * 3], traj.p[n * 3 + 2]);
  return { name, times, rot, pos, traj, loops, duration: clip.duration, speed: dist / clip.duration, gap };
}

/** what the export wrote about the clip, cut down to what the game uses */
function metaFor(file, name) {
  const f = file.replace(/\.fbx$/i, ".json");
  const m = existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : {};
  const out = { folder: m.folder };
  if (m.syncMarkers?.length) out.sync = m.syncMarkers.map(s => [s.name, +s.time.toFixed(3)]);
  // foot contact curves: when each foot is down, as [on, off] times
  for (const side of ["l", "r"]) {
    const c = m.curves?.[`contact_${side}`];
    if (!c?.t) continue;
    const spans = [];
    let on = null;
    c.t.forEach((t, i) => {
      const down = c.v[i] > 0.5;
      if (down && on === null) on = t;
      if (!down && on !== null) { spans.push([+on.toFixed(3), +t.toFixed(3)]); on = null; }
    });
    if (on !== null) spans.push([+on.toFixed(3), +(m.length ?? c.t[c.t.length - 1]).toFixed(3)]);
    out[`contact_${side}`] = spans;
  }
  const keep = ["disableleftfootik", "disablerightfootik", "disablepelvisadjustment", "distance_to_ledge", "distance_from_ledge", "stride_warping_alpha", "orientation_warping_alpha"];
  for (const [k, c] of Object.entries(m.curves ?? {})) {
    if (keep.includes(k.toLowerCase()) && c.t) out[`curve_${k.toLowerCase()}`] = { t: c.t, v: c.v };
  }
  const notes = (m.notifies ?? []).filter(n => n.time !== undefined).map(n => [n.name ?? n.class, +n.time.toFixed(3)]);
  if (notes.length) out.notifies = notes;
  const mon = montages[name];
  if (mon) {
    out.warps = (mon.notifies ?? []).filter(n => n.warp).map(n => ({
      target: n.warp.warp_target_name, start: +n.time.toFixed(3), end: +(n.time + n.duration).toFixed(3),
      ignoreZ: !!n.warp.ignore_z_axis, kind: n.warp.class,
    }));
  }
  return out;
}

const still = (arr, size, rest) => {
  for (let i = 0; i < arr.length; i += size) for (let j = 0; j < size; j++) if (Math.abs(arr[i + j] - rest[j]) > 1e-4) return false;
  return true;
};

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const legRig = await rig();
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
// --glb: write glTF files (the old way) instead of the packed .bin
const asGlb = argv.includes("--glb") ? (argv.splice(argv.indexOf("--glb"), 1), true) : false;

/** the bones a packed file can animate, in order (all but the root) */
const PACK_BONES = order.map(b => b.name).filter(n => n !== "root");

/**
 * Write a group as one packed file, public/assets/characters/ue/<group>.bin, read by the game's
 * src/engine/character/unrealPack.ts. glTF spends megabytes describing 50 tracks for each of
 * hundreds of clips, and its float keyframes barely compress; this keeps, per clip, every frame of
 * each bone that moves as a 16-bit quaternion (meshopt's quaternion filter), the hips' position and
 * the root's path (x, y, z, yaw) as floats, each run through meshopt's frame-to-frame coder.
 *
 *   "N965" | u32 version (1) | u32 header bytes | header JSON | padding to 4 | data
 *   header: { bones: [...], clips: [{ name, n, fps, duration, tracks: [bone index], q, p, r: [offset, bytes], extras }] }
 */
async function packGroup(outName, files) {
  if (!files.length) { console.log(`${outName}: no clips`); return; }
  const clips = [], chunks = [];
  let offset = 0, seconds = 0;
  const put = bytes => {
    const at = offset;
    chunks.push(bytes);
    offset += bytes.length;
    const pad = (4 - (offset % 4)) % 4;
    if (pad) { chunks.push(new Uint8Array(pad)); offset += pad; }
    return [at, bytes.length];
  };
  for (const file of files.sort()) {
    let clip;
    try {
      clip = retarget(file);
    } catch (e) {
      console.log(`skipped ${basename(file)}: ${e.message}`);
      continue;
    }
    let n = clip.times.length;
    // (the export has the last frame twice: a loop would stand still for it)
    if (doubled(clip.rot, clip.traj.p, n)) {
      clip.speed *= (n - 1) / (n - 2);
      n--;
      for (const [b, t] of clip.rot) clip.rot.set(b, t.slice(0, n * 4));
      clip.pos = clip.pos.slice(0, n * 3);
      clip.traj.p.length = n * 3;
      clip.traj.yaw.length = n;
      clip.duration = (n - 1) / FPS;
    }
    // (the export leaves the feet behind the body: see unreal/legs.mjs)
    const meta = metaFor(file, clip.name);
    if (/_Arc_/.test(clip.name) && closes(clip.rot, n, true)) clip.loops = true;
    mend(legRig, { n, fps: FPS, turns: clip.rot, hips: clip.pos, path: clip.traj.p, yaw: clip.traj.yaw, down: [meta.contact_l, meta.contact_r], loops: closes(clip.rot, n, clip.loops) });
    const tracks = PACK_BONES.map((b, i) => [b, i]).filter(([b]) => clip.rot.has(b) && !still(clip.rot.get(b), 4, bindLocal.get(b).q.toArray())).map(([, i]) => i);
    // track by track, frame after frame (each quaternion on the same side as the one before)
    const q = new Float32Array(Math.max(1, tracks.length * n) * 4);
    tracks.forEach((bi, k) => {
      const src = clip.rot.get(PACK_BONES[bi]);
      let px = 0, py = 0, pz = 0, pw = 1;
      for (let f = 0; f < n; f++) {
        let x = src[f * 4], y = src[f * 4 + 1], z = src[f * 4 + 2], w = src[f * 4 + 3];
        if (f > 0 && x * px + y * py + z * pz + w * pw < 0) { x = -x; y = -y; z = -z; w = -w; }
        q.set([x, y, z, w], (k * n + f) * 4);
        px = x; py = y; pz = z; pw = w;
      }
    });
    const qn = tracks.length * n;
    const qEnc = qn ? MeshoptEncoder.encodeVertexBuffer(MeshoptEncoder.encodeFilterQuat(q, qn, 8, 16), qn, 8) : new Uint8Array(0);
    const pos = new Float32Array(clip.pos);
    const pEnc = MeshoptEncoder.encodeVertexBuffer(new Uint8Array(pos.buffer, pos.byteOffset, pos.byteLength), n, 12);
    const r = new Float32Array(n * 4);
    for (let f = 0; f < n; f++) r.set([clip.traj.p[f * 3], clip.traj.p[f * 3 + 1], clip.traj.p[f * 3 + 2], clip.traj.yaw[f]], f * 4);
    const rEnc = MeshoptEncoder.encodeVertexBuffer(new Uint8Array(r.buffer), n, 16);
    clips.push({
      name: clip.name, n, fps: FPS, duration: +clip.duration.toFixed(5), tracks,
      q: put(qEnc), p: put(pEnc), r: put(rEnc),
      extras: { source: "ue-gasp", speed: +clip.speed.toFixed(4), loops: clip.loops, ...meta },
    });
    seconds += clip.duration;
  }
  const header = new TextEncoder().encode(JSON.stringify({ bones: PACK_BONES, clips, legs: 2 }));
  const head = new Uint8Array(12);
  head.set(new TextEncoder().encode("N965"), 0);
  new DataView(head.buffer).setUint32(4, 1, true);
  new DataView(head.buffer).setUint32(8, header.length, true);
  const pad = new Uint8Array((4 - ((12 + header.length) % 4)) % 4);
  const outFile = join(outDir, `${outName}.bin`);
  writeFileSync(outFile, Buffer.concat([head, header, pad, ...chunks]));
  writeIndex(outName, "bin");
  console.log(`wrote ${outFile}: ${clips.length} clips, ${seconds.toFixed(0)} s of animation, ${(statSync(outFile).size / 1e6).toFixed(2)} MB (header ${(header.length / 1e6).toFixed(2)} MB)`);
}

/** list a group in ue/index.json, the list the game loads (with how it's stored) */
function writeIndex(outName, format) {
  const indexFile = join(outDir, "index.json");
  const index = existsSync(indexFile) ? JSON.parse(readFileSync(indexFile, "utf8")) : { groups: [] };
  if (!index.groups.includes(outName)) index.groups.push(outName);
  index.groups.sort();
  index.lazy = [...new Set([...(index.lazy ?? []), ...lazyGroups])].filter(g => index.groups.includes(g)).sort();
  index.formats = { ...(index.formats ?? {}), [outName]: format };
  writeFileSync(indexFile, JSON.stringify(index, null, 1) + "\n");
}

async function convertGroup(outName, files) {
const outFile = join(outDir, `${outName}.glb`);
if (!files.length) { console.log(`${outName}: no clips`); return; }
const doc = await io.read(join(chars, "animations.glb"));
const root = doc.getRoot();
for (const a of root.listAnimations()) {
  for (const c of a.listChannels()) c.dispose();
  for (const s of a.listSamplers()) s.dispose();
  a.dispose();
}
const buffer = root.listBuffers()[0];
const nodes = new Map(root.listNodes().map(n => [n.getName(), n]));
let count = 0;
for (const file of files.sort()) {
  let clip;
  try {
    clip = retarget(file);
  } catch (e) {
    console.log(`skipped ${basename(file)}: ${e.message}`);
    continue;
  }
  const anim = doc.createAnimation(clip.name);
  const input = doc.createAccessor().setType("SCALAR").setArray(clip.times).setBuffer(buffer);
  const add = (node, path, arr, type) => {
    const output = doc.createAccessor().setType(type).setArray(arr).setBuffer(buffer);
    const sampler = doc.createAnimationSampler().setInput(input).setOutput(output).setInterpolation("LINEAR");
    anim.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(sampler));
  };
  for (const [bone, arr] of clip.rot) {
    if (bone === "root" || still(arr, 4, bindLocal.get(bone).q.toArray())) continue;
    add(nodes.get(bone), "rotation", arr, "VEC4");
  }
  add(nodes.get("pelvis"), "translation", clip.pos, "VEC3");
  anim.setExtras({ source: "ue-gasp", speed: +clip.speed.toFixed(4), loops: clip.loops, fps: FPS, root: clip.traj, ...metaFor(file, clip.name) });
  count++;
  const last = clip.traj.yaw.length - 1;
  console.log(`${clip.name}: ${clip.duration.toFixed(2)} s, ${clip.loops ? "loops" : "once"}, travels ${clip.speed.toFixed(2)} m/s, turns ${(clip.traj.yaw[last] * 180 / Math.PI).toFixed(0)}°, rises ${clip.traj.p[last * 3 + 1].toFixed(2)} m`);
}
// keyframes that a straight line between their neighbours already gives: dropped
await doc.transform(resample({ tolerance: 1e-4 }), prune({ keepLeaves: true }), dedup(),
  ...(plain ? [] : [meshopt({ encoder: MeshoptEncoder, level: "medium" })]));
await io.write(outFile, doc);
writeIndex(outName, "glb");
console.log(`wrote ${outFile}: ${count} clips, ${(statSync(outFile).size / 1e6).toFixed(2)} MB`);
}

for (const [group, files] of Object.entries(jobs)) await (asGlb ? convertGroup(group, files) : packGroup(group, files));
