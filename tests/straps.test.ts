import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { Character } from "../src/engine/character/Character";
import { Bearing, habitOf } from "../src/engine/animation/Bearing";
import { StandPose } from "../src/engine/animation/StandPose";
import { STRAP } from "../src/engine/character/people/scarf";
import { rng } from "../src/engine/character/params";
import type { CharacterAssets } from "../src/engine/character/assets";
import { buildFigure } from "../src/engine/character/people/build";
import { figureOf, personFor, wearOf, type DressName } from "../src/engine/character/people/look";
import type { PeopleKit } from "../src/engine/character/people/kit";
import { actAssets } from "./helpers/bench";
import { withPeople } from "./helpers/robe";

/** What's worn on a strap: the strap lies on the clothes, on whoever wears it, close by and further off. */
let assets: CharacterAssets, kit: PeopleKit;
beforeAll(async () => { assets = await withPeople(await actAssets(["idle", "idle-relaxed"])); kit = assets.people!.kit; }, 60000);

/** what share of a strap is inside what they wear, standing easy (and how far the worst of it is, m) */
function sunk(dress: DressName, strap: string, seed: number, level: number, weight?: number): { share: number; most: number; n: number } {
  const p = personFor(seed, { dress });
  if (weight !== undefined) p.weight = weight;
  const c = new Character(assets, p), f0 = figureOf(p, wearOf(p)), f = { ...f0, parts: f0.parts.filter(n => !/^(backpack|crossbag|shoulderbag|lanyard)_/.test(n)).concat(strap) };
  c.play("M_Relaxed_Stand_Idle_Loop", 0);
  for (let i = 0; i < 4; i++) c.update(1 / 30);
  { const r = rng(seed ^ 0x5bd1), b = new Bearing(c, habitOf(r, { elder: (p.look.wear?.figure.ways[0] ?? 0) > 0.6, woman: p.sex === "female", covered: false }), r()), st = new StandPose(c); for (let i = 0; i < 40; i++) { c.update(1 / 30); c.root.updateMatrixWorld(true); st.apply(1, 1 / 30); b.apply(1 / 30, { yaw: 0, v: 0, turn: 0, on: 1, arms: false }); } }
  c.root.updateMatrixWorld(true);
  let sk: THREE.Skeleton | null = null;
  c.root.traverse(o => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh && m.name.startsWith("person_")) sk = m.skeleton; });
  const s = sk!, g = buildFigure(kit, f, level), P = g.getAttribute("position").array, B = g.getAttribute("skinIndex").array, W = g.getAttribute("skinWeight").array, ix = g.index!.array, from = g.userData.straps as number;
  const M = s.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, s.boneInverses[i]!)), at: THREE.Vector3[] = [], v = new THREE.Vector3(), k = c.scale;
  for (let i = 0; i < P.length / 3; i++) { const o = new THREE.Vector3(); for (let e = 0; e < 4; e++) if (W[i * 4 + e]) o.addScaledVector(v.fromArray(P, i * 3).applyMatrix4(M[B[i * 4 + e]!]!), W[i * 4 + e]! / 255); at.push(o); }
  // (the strap's own points come last of all, after the bag's)
  const own = Math.max(...Array.from(ix.slice(0, from))) + 1, cloth: [THREE.Vector3, THREE.Vector3, THREE.Vector3][] = [];
  // (an arm hangs beside a strap, not under it)
  const arm = new Set(kit.header.bones.flatMap((b, i) => (/^(upperarm|lowerarm|hand|thumb|index|middle|ring|pinky)/.test(b) ? [i] : []))), armed = (i: number) => [0, 1, 2, 3].reduce((w, e) => w + (arm.has(B[i * 4 + e]!) ? W[i * 4 + e]! : 0), 0) > 100;
  for (let t = 0; t < from; t += 3) if (!armed(ix[t]!) || !armed(ix[t + 1]!) || !armed(ix[t + 2]!)) cloth.push([at[ix[t]!]!, at[ix[t + 1]!]!, at[ix[t + 2]!]!]);
  const ray = new THREE.Ray(), hit = new THREE.Vector3(), edge = new THREE.Vector3(), far = 0.06 * k, sorted = 0.01 * ((level ? STRAP.far : STRAP.near) - 8);
  let n = 0, into = 0, most = 0;
  const tri = new THREE.Triangle(), mid = new THREE.Vector3(), out = new THREE.Vector3();
  for (let t = from; t < ix.length; t += 3) {
    const [a, b, d] = [ix[t]!, ix[t + 1]!, ix[t + 2]!];
    if (Math.min(a, b, d) < own) continue;
    tri.set(at[a]!, at[b]!, at[d]!); tri.getMidpoint(mid); tri.getNormal(out);
    if (tri.getArea() < 2e-5) continue;
    // (its narrow sides are down on the cloth)
    if (level === 0 && Math.min(at[a]!.distanceTo(at[b]!), at[b]!.distanceTo(at[d]!), at[d]!.distanceTo(at[a]!)) < 0.0072) continue;
    n++;
    ray.set(mid, out);
    let deep = 0;
    for (const [x, y, z] of cloth) {
      if (Math.abs(x.y - mid.y) > 0.3 || !ray.intersectTriangle(z, y, x, false, hit)) continue;
      const e = hit.distanceTo(mid);
      // (cloth that faces the same way, just outside it)
      // (by so much is it drawn nearer than it is)
      if (e > sorted && e < far && v.subVectors(y, x).cross(edge.subVectors(z, x)).normalize().dot(out) > 0.5) deep = Math.max(deep, e);
    }
    if (deep > 0) { into++; most = Math.max(most, deep); }
  }
  c.dispose?.();
  return { share: n ? into / n : 1, most, n };
}

describe("a strap", () => {
  it.each([{ level: 0, where: "close by" }, { level: 1, where: "further off, and on a phone" }])("lies on whatever they have on, $where", ({ level }) => {
    const bad: string[] = [];
    for (const [strap, dresses] of [["crossbag_f", ["teeJeansF", "blouse", "longBlouse"]], ["crossbag_m", ["teeJeans", "polo", "shirt"]], ["shoulderbag_f", ["teeJeansF", "blouse", "longBlouse"]], ["lanyard_m", ["office", "guard", "retail", "scrubsM", "polo"]], ["lanyard_f", ["blouse", "scrubsF"]], ["backpack_m", ["teeJeans", "shirt", "polo"]], ["backpack_f", ["teeJeansF", "longBlouse"]]] as const)
      for (const dress of dresses) for (const seed of [3, 40]) for (const weight of [undefined, 0.8, -0.8]) {
        const s = sunk(dress, strap, seed, level, weight);
        if (s.share > 0.055) bad.push(`${strap} on ${dress} ${seed} ${weight ?? ""}: ${(s.share * 100).toFixed(0)} % of ${s.n}, ${(s.most * 1000).toFixed(0)} mm`);
      }
    expect(bad).toEqual([]);
  }, 240000);
});
