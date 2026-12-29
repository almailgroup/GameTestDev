import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { clipFingers, fingerOf } from "../animation/clipFingers";
import { smooth } from "./smoothTurns";

/**
 * Reads the packed animation files tools/import-ue.mjs writes (public/assets/characters/ue/<group>.bin):
 * every clip of a group of Epic's Game Animation Sample, already on the game's skeleton.
 *
 *   "N965" | u32 version | u32 header bytes | header JSON | padding to 4 | data
 *
 * Per clip, the data holds: every frame of each bone that moves (16-bit quaternions, meshopt's
 * quaternion filter, track after track), the hips' position (x, y, z) and the root's path
 * (x, y, z, yaw), each meshopt-coded frame to frame.
 */

interface PackedClip {
  name: string;
  n: number;
  fps: number;
  duration: number;
  tracks: number[];
  q: [number, number];
  p: [number, number];
  r: [number, number];
  extras: Record<string, unknown>;
}

export async function readUnrealPack(buffer: ArrayBuffer): Promise<THREE.AnimationClip[]> {
  const view = new DataView(buffer);
  const magic = new TextDecoder().decode(new Uint8Array(buffer, 0, 4));
  if (magic !== "N965") throw new Error("not a packed animation file");
  const headerBytes = view.getUint32(8, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 12, headerBytes))) as { bones: string[]; clips: PackedClip[] };
  const base = 12 + headerBytes + ((4 - ((12 + headerBytes) % 4)) % 4);
  await MeshoptDecoder.ready;
  const slice = ([at, len]: [number, number]) => new Uint8Array(buffer, base + at, len);
  const out: THREE.AnimationClip[] = [];
  for (const c of header.clips) {
    const n = c.n;
    const times = new Float32Array(n);
    for (let f = 0; f < n; f++) times[f] = Math.min(c.duration, f / c.fps);
    const tracks: THREE.KeyframeTrack[] = [];
    // bone rotations: 16-bit, track after track
    const qn = c.tracks.length * n;
    if (qn > 0) {
      const raw = new Uint8Array(qn * 8);
      MeshoptDecoder.decodeVertexBuffer(raw, qn, 8, slice(c.q), "QUATERNION");
      const q = new Int16Array(raw.buffer);
      const joints = c.tracks.map(bi => fingerOf(header.bones[bi]!)), at = new Int16Array(30).fill(-1);
      joints.forEach((j, k) => { if (j >= 0) at[j] = k; });
      const fingers = clipFingers(q, at, n);
      c.tracks.forEach((bi, k) => {
        const own = joints[k]! >= 0 ? fingers[joints[k]!] : null;
        if (own) { const name = `${header.bones[bi]}.quaternion`; tracks.push(own.length > 4 ? smooth(new THREE.QuaternionKeyframeTrack(name, times, own)) : new THREE.QuaternionKeyframeTrack(name, times.subarray(0, 1), own)); return; }
        const v = new Float32Array(n * 4);
        for (let i = 0; i < n * 4; i++) v[i] = q[k * n * 4 + i]! / 32767;
        tracks.push(smooth(new THREE.QuaternionKeyframeTrack(`${header.bones[bi]}.quaternion`, times, v)));
      });
    }
    // the hips
    const p = new Uint8Array(n * 12);
    MeshoptDecoder.decodeVertexBuffer(p, n, 12, slice(c.p));
    tracks.push(new THREE.VectorKeyframeTrack("pelvis.position", times, new Float32Array(p.buffer)));
    // the root's path
    const r = new Uint8Array(n * 16);
    MeshoptDecoder.decodeVertexBuffer(r, n, 16, slice(c.r));
    const rf = new Float32Array(r.buffer);
    const rp = new Array<number>(n * 3), yaw = new Array<number>(n);
    for (let f = 0; f < n; f++) {
      rp[f * 3] = rf[f * 4]!;
      rp[f * 3 + 1] = rf[f * 4 + 1]!;
      rp[f * 3 + 2] = rf[f * 4 + 2]!;
      yaw[f] = rf[f * 4 + 3]!;
    }
    const clip = new THREE.AnimationClip(c.name, c.duration, tracks);
    clip.userData = { ...c.extras, fps: c.fps, root: { p: rp, yaw } };
    out.push(clip);
  }
  return out;
}
