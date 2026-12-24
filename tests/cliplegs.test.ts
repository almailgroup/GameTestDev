import { readFileSync } from "node:fs";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { readUnrealPack } from "../src/engine/character/unrealPack";
import { playerAssets } from "./helpers/character";

const buf = (f: string) => { const b = readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
type Path = { p: number[]; yaw: number[] };
type Kept = { root: Path; fps: number; contact_l?: [number, number][]; contact_r?: [number, number][] };
const UP = new THREE.Vector3(0, 1, 0);

/** Where each foot is, in the world, every frame of a clip (the body carried along the clip's own path), and how far each knee is bent. */
async function feet() {
  const body = (await playerAssets()).bodies.male!.scene, bone = (n: string) => body.getObjectByName(n)!;
  return (clip: THREE.AnimationClip) => {
    const { root } = clip.userData as Kept, n = root.yaw.length, tracks = clip.tracks.map(t => ({ t, o: bone(t.name.split(".")[0]!), turn: t.name.endsWith("quaternion") }));
    return Array.from({ length: n }, (_, f) => {
      for (const { t, o, turn } of tracks) if (turn) o.quaternion.fromArray(t.values, f * 4); else o.position.fromArray(t.values, f * 3);
      body.updateMatrixWorld(true);
      const at = (b: string) => bone(b).getWorldPosition(new THREE.Vector3());
      const world = (b: string) => at(b).applyAxisAngle(UP, root.yaw[f]!).add(new THREE.Vector3().fromArray(root.p, f * 3));
      return { l: at("foot_l"), r: at("foot_r"), toe_l: world("ball_l"), toe_r: world("ball_r"), knee_l: 2 * Math.acos(Math.min(1, Math.abs(bone("calf_l").quaternion.w))), knee_r: 2 * Math.acos(Math.min(1, Math.abs(bone("calf_r").quaternion.w))) };
    });
  };
}

describe("the legs in the Unreal clips (tools/unreal/legs.mjs)", () => {
  it("come round to where they began in every loop, and keep up with the body all the way through", async () => {
    const at = await feet();
    for (const group of ["walk-neutral", "walk-relaxed", "run-neutral", "run-relaxed", "sprint", "crouch"]) for (const clip of await readUnrealPack(buf(`public/assets/characters/ue/${group}.bin`))) {
      if (!/_(Walk|Run|Sprint|Crouch)_Loop_F$/.test(clip.name)) continue;
      const f = at(clip), end = f.length - 1;
      expect(f[0]!.l.distanceTo(f[end]!.l), clip.name).toBeLessThan(0.02);
      expect(f[0]!.r.distanceTo(f[end]!.r), clip.name).toBeLessThan(0.02);
      // (they used to fall behind by a twenty-fourth of the way gone, till the knee was dead straight: as far
      // bent at its most in the last stride as in the first)
      for (const k of ["knee_l", "knee_r"] as const) {
        const bent = f.map(x => x[k]), third = Math.floor(f.length / 3), first = Math.max(...bent.slice(0, third)), last = Math.max(...bent.slice(-third));
        expect(Math.abs(first - last), clip.name).toBeLessThan(0.35);
      }
    }
  }, 60000);

  it("carry straight on through a loop's end, with no jolt in a thigh or shin on the way to it", async () => {
    const a = new THREE.Quaternion(), b = new THREE.Quaternion();
    for (const group of ["walk-neutral", "walk-relaxed", "run-neutral", "run-relaxed", "sprint", "crouch"]) for (const clip of await readUnrealPack(buf(`public/assets/characters/ue/${group}.bin`))) {
      if (!/_(Walk|Run|Sprint|Crouch)_Loop_F$/.test(clip.name)) continue;
      for (const t of clip.tracks) {
        if (!/^(thigh|calf)_[lr]\.quaternion/.test(t.name)) continue;
        const n = t.times.length, at = (q: THREE.Quaternion, f: number) => q.fromArray(t.values, f * 4);
        // (the last frame is the first; the shin of the crouch turned 77 degrees between them, the sprint's 114)
        expect(at(a, n - 1).angleTo(at(b, 0)) * 57.3, `${clip.name} ${t.name}`).toBeLessThan(3);
        for (let f = 1; f < n; f++) expect(at(a, f - 1).angleTo(at(b, f)) * 57.3, `${clip.name} ${t.name} ${f}`).toBeLessThan(45);
      }
    }
  }, 60000);

  it("go on at their own pace round a loop's end, arms and all: nobody stands still there for a frame", async () => {
    for (const group of ["walk-neutral", "walk-relaxed", "run-neutral", "run-relaxed", "sprint", "crouch"]) for (const clip of await readUnrealPack(buf(`public/assets/characters/ue/${group}.bin`))) {
      const loop = /_(Walk|Run|Sprint|Crouch)_Loop_(F|B|LL|RR|FL|FR|BL|BR)$/.test(clip.name), arc = /_Arc_/.test(clip.name);
      if (!loop && !arc) continue;
      const { p } = (clip.userData as Kept).root, n = p.length / 3, v = (f: number) => Math.hypot(p[f * 3 + 3]! - p[f * 3]!, p[f * 3 + 5]! - p[f * 3 + 2]!) * 30;
      // (the export had the last frame twice: a sprint went from 7 m/s to nothing and back, every two seconds)
      expect((clip.userData as { loops: boolean }).loops, clip.name).toBe(true);
      for (let f = 1; f < n - 1; f++) expect(Math.abs(v(f) - v(f - 1)), `${clip.name} ${f}`).toBeLessThan(0.25 * v(0));
      const arm = clip.tracks.find(t => t.name === "upperarm_l.quaternion")!, q = (f: number) => new THREE.Quaternion().fromArray(arm.values, f * 4).normalize();
      if (loop && !group.startsWith("crouch")) expect(q(n - 2).angleTo(q(n - 1)), clip.name).toBeGreaterThan(0.002);
    }
  }, 60000);

  it("close in an arc as well, that goes round a middle of its own", async () => {
    const at = await feet();
    for (const group of ["walk-neutral", "run-neutral"]) for (const clip of await readUnrealPack(buf(`public/assets/characters/ue/${group}.bin`))) {
      if (!/_Arc_/.test(clip.name)) continue;
      const f = at(clip), end = f.length - 1;
      for (const k of ["l", "r"] as const) expect(f[0]![k].distanceTo(f[end]![k]), clip.name).toBeLessThan(0.05);
    }
  }, 60000);

  it("hold a foot still while the clip says it's down", async () => {
    const at = await feet();
    for (const [group, name, most] of [["walk-neutral", "M_Neutral_Walk_Loop_F", 0.16], ["walk-relaxed", "M_Relaxed_Walk_Loop_F", 0.16], ["crouch", "M_Neutral_Crouch_Loop_F", 0.18]] as const) {
      const clip = (await readUnrealPack(buf(`public/assets/characters/ue/${group}.bin`))).find(c => c.name === name)!, kept = clip.userData as Kept, f = at(clip);
      let far = 0, n = 0;
      for (const s of ["l", "r"] as const) for (const [a, b] of kept[`contact_${s}`]!) for (let i = Math.ceil((a + 0.1) * 30); i < Math.min(f.length, (b - 0.1) * 30); i++) {
        const p = f[i]![`toe_${s}`], q = f[i - 1]![`toe_${s}`];
        far += Math.hypot(p.x - q.x, p.z - q.z) * 30;
        n++;
      }
      expect(n).toBeGreaterThan(20);
      expect(far / n, `${name}: m/s`).toBeLessThan(most);
    }
  }, 60000);
});
