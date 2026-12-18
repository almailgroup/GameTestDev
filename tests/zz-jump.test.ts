import { readFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { it } from "vitest";
import { readUnrealPack } from "../src/engine/character/unrealPack";
import { MotionDatabase, rigOf } from "../src/engine/motion/Database";
const buf = (f: string) => { const b = readFileSync("public/assets/characters/" + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
it("jump", async () => {
  const scene = (await new GLTFLoader().parseAsync(buf("body-male.glb"), "")).scene as THREE.Object3D;
  const clips = (await readUnrealPack(buf("ue/jump.bin"))).filter(c => /Jump_(F_|Loop)/.test(c.name));
  const db = new MotionDatabase(clips, rigOf(scene));
  for (const c of db.clips) {
    const ys: string[] = []; let lo = 9;
    for (let f = 0; f < c.n; f++) lo = Math.min(lo, Math.min(db.raw(c.start + f, 13), db.raw(c.start + f, 16)));
    for (let f = 0; f < c.n; f += 3) ys.push((Math.min(db.raw(c.start + f, 13), db.raw(c.start + f, 16)) - lo).toFixed(2));
    const hip = (c.n > 0) ? db.raw(c.start, 25) : 0; void hip;
    console.log(`${c.name.replace("M_Neutral_Jump_", "")} ${c.duration.toFixed(2)}s: ${ys.join(" ")}`);
  }
}, 200000);
