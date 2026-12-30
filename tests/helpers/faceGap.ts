import type { BodyParams } from "../../src/engine/character/params";
import { moved, mouthOf } from "../../src/engine/character/people/build";
import { figureOf, wearOf } from "../../src/engine/character/people/look";
import type { PeopleKit } from "../../src/engine/character/people/kit";

/** Somebody's face as plain numbers: where every point of its front is, m, about its own middle. */
export function faceOf(kit: PeopleKit, p: BodyParams): Float32Array {
  const f = figureOf(p, wearOf(p)), skin = kit.piece(`skin_${f.sex}`), mouth = mouthOf(kit.piece(`eyes_${f.sex}`)), all = moved(skin, { ...f, small: undefined }, skin.n, kit.header.shapes), at: number[] = [];
  // (the front of it, from under the chin to the brows: not the scalp, which hair hides, nor the ears and the neck)
  for (let i = 0; i < skin.n; i++) { const x = skin.pos[i * 3]!, y = skin.pos[i * 3 + 1]! - mouth, z = skin.pos[i * 3 + 2]!; if (Math.abs(x) < 0.062 && y > -0.05 && y < 0.09 && z > 0.045 && skin.nrm[i * 4 + 2]! > 0) at.push(i); }
  const out = new Float32Array(at.length * 3), mid = [0, 0, 0];
  at.forEach((i, k) => { for (let c = 0; c < 3; c++) mid[c]! += (out[k * 3 + c] = all[i * 3 + c]!) / at.length; });
  for (let k = 0; k < out.length; k++) out[k]! -= mid[k % 3]!;
  return out;
}
/** how far apart two faces are, mm: what a point of one is from the same point of the other, on average over the face */
export function faceGap(a: Float32Array, b: Float32Array): number {
  let sum = 0;
  for (let k = 0; k < a.length; k += 3) sum += (a[k]! - b[k]!) ** 2 + (a[k + 1]! - b[k + 1]!) ** 2 + (a[k + 2]! - b[k + 2]!) ** 2;
  return 1000 * Math.sqrt(sum / (a.length / 3));
}
/** how many clearly different faces there are among these: none of them nearer than `apart` to another */
export function facesApart(all: readonly Float32Array[], apart: number): number {
  const kept: Float32Array[] = [];
  for (const f of all) if (kept.every(k => faceGap(k, f) >= apart)) kept.push(f);
  return kept.length;
}
