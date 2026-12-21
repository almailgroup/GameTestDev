// The game's skeleton and some of its real poses, as JSON, for tools/people/*.py to work from:
//
//   node tools/people/export-rig.mjs <out.json>
//
// bones: name, parent, and where each is in the bind pose (world position, world turn), for the two
// bodies in public/assets/characters. poses: a few moments of the clips people really use (walking,
// running, standing, sitting on a bench, crouching), as each bone's turn from its parent and the hips' place.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { NodeIO } from "@gltf-transform/core";

const chars = join(dirname(fileURLToPath(import.meta.url)), "../../public/assets/characters");
await MeshoptDecoder.ready;

/** the clips sampled: file, clip, how many moments of it */
const POSES = [
  ["idle-relaxed", "M_Relaxed_Stand_Idle_Loop", 1],
  ["walk-neutral", "M_Neutral_Walk_Loop_F", 12],
  ["run-neutral", "M_Neutral_Run_Loop_F", 8],
  ["interactions", "M_interaction_bench_idle_loop", 1],
  ["interactions", "M_interaction_bench_into_F_Lfoot", 6],
  ["idle", "M_Neutral_Crouch_Idle_Loop", 1],
];

async function rig(file) {
  const doc = await new NodeIO().read(join(chars, file));
  const skin = doc.getRoot().listSkins()[0], inv = skin.getInverseBindMatrices(), joints = skin.listJoints();
  const parent = new Map();
  for (const n of doc.getRoot().listNodes()) for (const c of n.listChildren()) parent.set(c.getName(), n.getName());
  const names = new Set(joints.map(j => j.getName()));
  return joints.map((j, i) => {
    const m = new THREE.Matrix4().fromArray(inv.getElement(i, [])).invert();
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    m.decompose(p, q, s);
    const up = parent.get(j.getName());
    return { name: j.getName(), parent: names.has(up) ? up : null, p: p.toArray(), q: q.toArray(), localQ: j.getRotation(), localP: j.getTranslation() };
  });
}

function pack(file) {
  const b = readFileSync(join(chars, "ue", `${file}.bin`));
  const n = b.readUInt32LE(8), header = JSON.parse(b.subarray(12, 12 + n).toString());
  const base = 12 + n + ((4 - ((12 + n) % 4)) % 4);
  return { header, slice: ([at, len]) => new Uint8Array(b.subarray(base + at, base + at + len)) };
}

const poses = [];
for (const [file, clip, count] of POSES) {
  const { header, slice } = pack(file);
  const c = header.clips.find(x => x.name === clip);
  if (!c) { console.warn("no clip", clip, header.clips.map(x => x.name).filter(x => /Idle/.test(x)).slice(0, 9)); continue; }
  const raw = new Uint8Array(c.tracks.length * c.n * 8);
  MeshoptDecoder.decodeVertexBuffer(raw, c.tracks.length * c.n, 8, slice(c.q), "QUATERNION");
  const q = new Int16Array(raw.buffer), p8 = new Uint8Array(c.n * 12);
  MeshoptDecoder.decodeVertexBuffer(p8, c.n, 12, slice(c.p));
  const p = new Float32Array(p8.buffer);
  for (let k = 0; k < count; k++) {
    const f = Math.min(c.n - 1, Math.floor((c.n * k) / count));
    const rot = {};
    c.tracks.forEach((bi, t) => { const o = (t * c.n + f) * 4; rot[header.bones[bi]] = [0, 1, 2, 3].map(i => q[o + i] / 32767); });
    poses.push({ name: `${clip}#${k}`, rot, pelvis: [...p.subarray(f * 3, f * 3 + 3)] });
  }
}
writeFileSync(process.argv[2], JSON.stringify({ male: await rig("body-male.glb"), female: await rig("body-female.glb"), poses }));
console.log("poses:", poses.length);
