import { readFileSync } from "node:fs";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { Character } from "../src/engine/character/Character";
import { figureOf, personFor, personWith, wearOf } from "../src/engine/character/people/look";
import { playerBody } from "../src/engine/character/people/player";
import { FLIPPED, liftId, SCARF, Scarf } from "../src/engine/character/people/scarf";
import { kitAssets } from "./helpers/kitPerson";

/** A headcloth over an arm that's held up: to a phone, a wheel, a wave. */

const V = () => new THREE.Vector3();
/** an arm's joints turned so that it points that way (as he stands: ahead, up, out), the elbow bent by so much */
const reach = (c: Character, side: "l" | "r", ahead: number, up: number, out: number): void => {
  const b = c.bone(`upperarm_${side}`)!, e = c.bone(`lowerarm_${side}`)!;
  c.root.updateMatrixWorld(true);
  const now = e.getWorldPosition(V()).sub(b.getWorldPosition(V())).normalize(), to = V().set(side === "l" ? out : -out, up, ahead).normalize().applyQuaternion(c.root.quaternion);
  const turn = new THREE.Quaternion().setFromUnitVectors(now, to), parent = b.parent!.getWorldQuaternion(new THREE.Quaternion());
  b.quaternion.premultiply(parent.clone().invert().multiply(turn).multiply(parent));
  c.root.updateMatrixWorld(true);
};
/** a headcloth's points as they're drawn (or, `bare`, as their bones alone have them), and its edges */
const cloth = (c: Character, lifts: Int8Array, bare = false) => {
  const mesh = c.drawnAs!, g = mesh.geometry, sk = mesh.skeleton, M = g.attributes.aMeta!, P0 = g.attributes.position!, B = g.attributes.skinIndex!, W = g.attributes.skinWeight!, scarf = new Scarf(lifts);
  sk.update();
  const at = (b: string) => mesh.worldToLocal(c.bone(b)!.getWorldPosition(V())), joints = ["l", "r"].map(s => ({ s: at(`upperarm_${s}`), e: at(`lowerarm_${s}`) }));
  const mine = ["l", "r"].map(s => new Set(sk.bones.map((b, i) => (new RegExp(`^(upperarm|lowerarm|hand|thumb|index|middle|ring|pinky).*_${s}$`).test(b.name) ? i : -1))));
  const inv = mesh.matrixWorld.clone().invert(), bone = (i: number) => new THREE.Matrix4().multiplyMatrices(inv, sk.bones[i]!.matrixWorld).multiply(sk.boneInverses[i]!).multiply(mesh.bindMatrix);
  const chest = new THREE.Matrix3().setFromMatrix4(bone(sk.bones.findIndex(b => b.name === "spine_03")));
  const points = new Map<number, THREE.Vector3>();
  for (let i = 0; i < P0.count; i++) {
    if (!(M.getY(i) > 2.5 && M.getW(i) < 2.5)) continue;
    const p = mesh.getVertexPosition(i, V());
    if (!bare) scarf.over(p, P0.getX(i), liftId(g.attributes.aShade!.array, i), joints.map((j, s) => {
      let w = 0; const a = V();
      for (let k = 0; k < 4; k++) { const b = B.getComponent(i, k), y = W.getComponent(i, k); if (!y || !mine[s]!.has(b)) continue; w += y; a.addScaledVector(V().fromBufferAttribute(P0, i).applyMatrix4(bone(b)), y); }
      return { w, at: w ? a.divideScalar(w) : a, ...j };
    }), chest, M.getY(i) === FLIPPED);
    points.set(i, p);
  }
  const ix = g.index!.array, edges: [number, number][] = [];
  for (let t = 0; t < ix.length; t += 3) if (points.has(ix[t]!)) for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) edges.push([ix[t + a]!, ix[t + b]!]);
  return { points, edges, joints };
};
/** points inside a sleeve; and the longest edge there is, over what it is with the arms hanging, m */
const faults = (now: ReturnType<typeof cloth>, was: ReturnType<typeof cloth>) => {
  let inside = 0, longer = 0;
  for (const p of now.points.values()) for (const { s, e } of now.joints) {
    const d = e.clone().sub(s), q = p.clone().sub(s), t = q.dot(d) / d.lengthSq();
    if (t > 0.35 && t < 1 && q.addScaledVector(d, -t).length() < 0.045) inside++;
  }
  for (const [a, b] of now.edges) longer = Math.max(longer, now.points.get(a)!.distanceTo(now.points.get(b)!) - was.points.get(a)!.distanceTo(was.points.get(b)!));
  return { inside, longer };
};

describe("a headcloth over a lifted arm", () => {
  it("is hung as headcloth.py hung it", () => {
    const py = readFileSync("tools/people/headcloth.py", "utf8"), ts = readFileSync("src/engine/character/people/scarf.ts", "utf8"), n = (s: string) => s.split(",").map(Number);
    const [withIt, most] = n(/^WITH, MOST = (.*)$/m.exec(py)![1]!);
    expect(ts).toContain(`WITH = ${withIt}, MOST = ${most}`);
    // (each way it was lifted: how high the arm was, and how far round from straight ahead)
    for (const [name, a] of [["ahead", /AHEAD = \[([^\]]*)\]/], ["aside", /ASIDE = \[([^\]]*)\]/]] as const) {
      const [high, way] = n(new RegExp(`"${name}": \\(([^)]*)\\)`).exec(py)![1]!), [h, w] = n(a.exec(ts)![1]!);
      expect(h).toBeCloseTo((high! * Math.PI) / 180, 3); expect(w).toBeCloseTo((way! * Math.PI) / 180, 3);
    }
    expect(SCARF).toContain("uLift");
  });

  it("has each cloth's lifts after the last one's, in a texture the card knows how to hold", async () => {
    for (const lite of [true, false]) {
      const kit = (await kitAssets(lite)).people!.kit, heads = [...(kit as unknown as { at: Map<string, { h: { n: number; lift?: [number] } }> }).at].filter(([, { h }]) => h.lift).map(([name, { h }]) => [name, h] as const).sort((a, b) => a[1].lift![0] - b[1].lift![0]);
      expect(heads.length).toBeGreaterThan(0);
      let at = 0; for (const [name, h] of heads) { expect(h.lift![0], name).toBe(at); at += h.n; }
      // (signed bytes: three.js finds no format for those by itself, and the card is then given nothing at all)
      expect(kit.lifts.internalFormat).toBe("RGBA8_SNORM");
      expect(kit.lifts.image.data!.length).toBeGreaterThanOrEqual(at * 16);
    }
  });

  it("lies over it: never inside the sleeve, never pulled out into spikes", async () => {
    const said: string[] = [];
    for (const lite of [true, false]) {
      const kit = await kitAssets(lite), lifts = kit.people!.kit.lifts.image.data as Int8Array;
      const people: [string, () => ReturnType<typeof playerBody>][] = [["you", () => playerBody("dishdasha", 1459, !lite)], ...(lite ? [] : ["over", "wrap", "side", "up", "cross"] as const).map((headway, i) => [headway, () => personWith(5 + i, { dress: "dishdasha", group: "gulf", years: 40 }, { country: "kuwait", headway })] as [string, () => ReturnType<typeof playerBody>]), ...(["dishdasha:3", "dishdasha:7", "dishdasha:20"].map(w => [w, () => personFor(+w.split(":")[1]!, { place: "street", hour: 17, dress: "dishdasha" } as never)]) as never as [string, () => ReturnType<typeof playerBody>][])];
      for (const [who, of] of people) for (const level of [0, 1] as const) {
        const c = new Character(kit, of()); c.showDetail(level); c.root.updateMatrixWorld(true);
        reach(c, "l", 0.02, -1, 0.12); reach(c, "r", 0.02, -1, 0.12);
        const rest = cloth(c, lifts); if (!rest.points.size) continue;
        for (const [name, a, u, o] of [["phone", 0.55, -0.8, 0.12], ["wheel", 0.9, -0.42, 0.2], ["wave", 0.35, 0.05, 0.9], ["point", 1, 0, 0.1]] as const) for (const sides of [["r"], ["l", "r"]] as const) {
          reach(c, "l", 0.02, -1, 0.12); for (const s of sides) reach(c, s, a, u, o);
          const now = faults(cloth(c, lifts), rest), old = faults(cloth(c, lifts, true), rest);
          said.push(`${lite ? "lite" : "full"} ${who} ${level} ${name} ${sides.length}: ${now.inside} inside (${old.inside}), ${(now.longer * 100).toFixed(1)} cm (${(old.longer * 100).toFixed(1)})`);
        }
        c.dispose?.();
      }
    }
    if (process.env.SAY) console.log(said.join("\n"));
    expect(said.length).toBeGreaterThan(30);
    for (const way of ["over", "wrap", "side", "up", "cross"]) expect(said.filter(s => s.startsWith(`full ${way} `)).length, way).toBe(16);
    expect(said.filter(s => +/: (\d+)/.exec(s)![1]! > 0)).toEqual([]);
    expect(said.filter(s => +/, ([-\d.]+) cm/.exec(s)![1]! > 10)).toEqual([]);
  }, 120000);

  it("is whole on every covered woman, near and further off: no hair, ear or gap over the crown, behind or at the sides", async () => {
    const said: string[] = []; let seen = 0;
    for (const lite of [false, true]) {
      const kit = await kitAssets(lite);
      for (const dress of ["abaya", "abayaOpen", "niqab", "abayaColour", "tunicHijab", "blouseHijab", "dressHijab"] as const) for (const seed of [13, 41, 104, 260]) {
        const c = new Character(kit, personFor(seed, { dress })); c.root.updateMatrixWorld(true);
        const worn = figureOf(c.params, wearOf(c.params)).parts.join();
        for (const level of lite ? [0] : [0, 1]) {
          c.showDetail(level);
          const m = c.drawnAs!, g = new THREE.BufferGeometry(), meta = m.geometry.attributes.aMeta!, at = m.geometry.attributes.position!, P = new THREE.Vector3(), put = new Float32Array(at.count * 3);
          for (let i = 0; i < at.count; i++) P.fromBufferAttribute(at, i).toArray(put, i * 3);
          g.setAttribute("position", new THREE.BufferAttribute(put, 3)); g.setIndex(m.geometry.index);
          const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), ray = new THREE.Raycaster(), top = new THREE.Box3().setFromBufferAttribute(g.attributes.position as THREE.BufferAttribute).max.y;
          // from above, behind and either side, at the skull and at the ears' height
          for (const [x, y, z] of [[0, 1, 0], [0, 1, -0.35], [0.35, 1, 0], [-0.35, 1, 0], [0, 0.4, -1], [0.5, 0.3, -1], [-0.5, 0.3, -1], [1, 0.4, -0.15], [-1, 0.4, -0.15], [1, 0, -0.3], [-1, 0, -0.3]] as const) {
            const to = new THREE.Vector3(0, top - 0.13, -0.01), way = new THREE.Vector3(x, y, z).normalize();
            ray.set(to.clone().addScaledVector(way, 0.6), way.negate());
            const hit = ray.intersectObject(mesh)[0]; seen++;
            if (!hit || meta.getW(hit.face!.a) !== 0) said.push(`${lite ? "lite" : "full"} ${dress}:${seed} ${worn} level ${level}, from ${[x, y, z]}: ${hit ? meta.getW(hit.face!.a) : "nothing"}`);
          }
        }
        c.dispose();
      }
    }
    expect(seen).toBeGreaterThan(500);
    expect(said).toEqual([]);
  }, 120000);
});
