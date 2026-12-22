import { beforeAll, describe, expect, it } from "vitest";
import * as THREE from "three";
import { MODELS } from "../src/world/traffic/catalog";
import { PART } from "../src/world/traffic/carMesh";
import { LOD_PIECES, modelSource, type LodPiece, type Piece } from "../src/world/traffic/modelCars";
import { cyberMade } from "../src/world/traffic/cybertruck";
import { carLods, vehicleKind } from "../src/world/traffic/vehicles";
import { WHEEL_LEVELS, wheelGeometry } from "../src/world/traffic/wheelShapes";
import { compareBodies } from "../tools/model-cars/compare.mjs";
import { readNear, useModelCars } from "./helpers/modelCars";

/**
 * Every model's traffic bodies are the same car as its near one, whole: looked at from the front,
 * the back, both sides and above along a grid of lines 4 cm apart, the first face each line meets
 * is about as far in on the traffic's as on the near one's (tools/model-cars/compare.mjs). Where
 * it's well further in, or there's none, there's a hole: a front end left out, a bonnet broken up.
 * (The traffic's are drawn with only their outsides, so a face turned the wrong way is a hole too.)
 */

interface Flat { P: ArrayLike<number>; I: ArrayLike<number>; double?: boolean }

/** an object's meshes as plain triangles in the vehicle frame (`skip`: not these materials' roles) */
function flat(root: THREE.Object3D | null): Flat[] {
  const out: Flat[] = [], v = new THREE.Vector3();
  root?.updateMatrixWorld(true);
  root?.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const p = m.geometry.getAttribute("position"), P = new Float32Array(p.count * 3), I = m.geometry.index!;
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); P.set([v.x, v.y, v.z], i * 3); }
    out.push({ P, I: I.array, double: true });
  });
  return out;
}

const body = (p: Piece): Flat => ({ P: p.pos, I: p.idx });

/** the most of the car, seen from any one side, that may be missing at each level (the far one a rough shape) */
const MOST: Record<LodPiece, number> = { "lod.body": 0.06, "mid.body": 0.05, "far.body": 0.09 };
const MODEL = MODELS.filter(m => m.format === "model");

describe("the traffic's bodies are the near one's shape, with nothing missing", () => {
  beforeAll(async () => { await useModelCars(); });

  for (const m of MODEL) {
    it(`${m.id}: from the front, the back, the sides and above, at every level`, async () => {
      const near = await readNear(m.id), shapes = [...flat(near.body), ...flat(near.door)];
      const src = modelSource(m.id)!;
      for (const piece of LOD_PIECES) {
        const r = compareBodies(shapes, [body(src.pieces[piece])]);
        for (const [side, x] of Object.entries(r)) {
          expect(x.lines, `${piece} from the ${side}: lines that meet the car`).toBeGreaterThan(500);
          expect(x.hole, `${piece} from the ${side}: the share missing or well behind`).toBeLessThan(MOST[piece]);
          // (nor does it stick out where the near one doesn't: loose shards)
          expect(x.out, `${piece} from the ${side}: the share sticking out`).toBeLessThan(0.06);
        }
      }
    }, 60_000);

    it(`${m.id}: a headlamp each side of its nose and a tail lamp each side of its back, at every level; none of the one at the other end`, () => {
      const src = modelSource(m.id)!, half = m.size.length / 2;
      for (const piece of LOD_PIECES) {
        const p = src.pieces[piece], area = new Map<string, number>();
        for (let t = 0; t < p.idx.length; t += 3) {
          const i = [p.idx[t]!, p.idx[t + 1]!, p.idx[t + 2]!], part = p.part[i[0]!]!;
          // (each face one thing: corners of two kinds would show bands of everything between)
          if (p.part[i[1]!] !== part || p.part[i[2]!] !== part) throw new Error(`${piece}: a face with corners of different kinds`);
          if (part !== PART.HEAD && part !== PART.TAIL) continue;
          const [a, b, c] = i.map(k => new THREE.Vector3(p.pos[k * 3], p.pos[k * 3 + 1], p.pos[k * 3 + 2])) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
          const mid = a.clone().add(b).add(c).divideScalar(3), size = b.clone().sub(a).cross(c.clone().sub(a)).length() / 2;
          const where = mid.z > half - 1.05 ? "nose" : mid.z < 1.05 - half ? "back" : "between", key = `${part === PART.HEAD ? "head" : "tail"} ${where} ${Math.abs(mid.x) < 0.2 ? "middle" : mid.x > 0 ? "left" : "right"}`;
          area.set(key, (area.get(key) ?? 0) + size);
        }
        for (const side of ["left", "right"]) {
          expect(area.get(`head nose ${side}`) ?? 0, `${piece}: headlamp, ${side}, m²`).toBeGreaterThan(0.0015);
          expect(area.get(`tail back ${side}`) ?? 0, `${piece}: tail lamp, ${side}, m²`).toBeGreaterThan(0.0015);
          for (const wrong of [`tail nose ${side}`, `tail between ${side}`, `head back ${side}`, `head between ${side}`]) expect(area.get(wrong) ?? 0, `${piece}: ${wrong}, m²`).toBeLessThan(0.0005);
        }
      }
    });

    it(`${m.id}: its wheels are all in their own pieces, none left on the body (they turn, and the traffic has its own)`, async () => {
      const near = await readNear(m.id), r = near.info.wheel.radius, face = near.info.wheel.width * 0.375;
      for (const [name, shapes] of [["near", flat(near.body)], ["traffic", [body(modelSource(m.id)!.pieces["lod.body"])]]] as const) for (const w of near.info.wheels) {
        // (the rim's face: the outer quarter of the wheel, in the middle three quarters of its circle; a brake's caliper stays, behind it)
        let faces = 0;
        for (const s of shapes) for (let t = 0; t < s.I.length; t += 3) {
          const c = [0, 1, 2].map(a => (s.P[s.I[t]! * 3 + a]! + s.P[s.I[t + 1]! * 3 + a]! + s.P[s.I[t + 2]! * 3 + a]!) / 3);
          if (Math.hypot(c[1]! - w.y, c[2]! - w.z) < r * 0.75 && Math.sign(w.x) * (c[0]! - w.x) > face) faces++;
        }
        expect(faces, `${name}: faces of the body where the wheel at ${w.x}, ${w.z} is`).toBeLessThan(40);
      }
    }, 60_000);
  }

  it("cybertruck (built when its file's read): the traffic's body whole too, its driver's door in it", () => {
    const c = cyberMade()!, g = (x: THREE.BufferGeometry, by: [number, number, number] = [0, 0, 0], double = false): Flat => {
      const p = x.getAttribute("position"), P = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) P.set([p.getX(i) + by[0], p.getY(i) + by[1], p.getZ(i) + by[2]], i * 3);
      return { P, I: x.index!.array, double };
    };
    const near = [g(c.body, [0, 0, 0], true), g(c.door, [c.hinge[0], 0, c.hinge[2]], true)];
    for (const [i, x] of carLods(vehicleKind("cybertruck"), 0)!.geometries.entries()) for (const [side, r] of Object.entries(compareBodies(near, [g(x)]))) {
      expect(r.lines, `level ${i} from the ${side}`).toBeGreaterThan(500);
      expect(r.hole, `level ${i} from the ${side}: the share missing or well behind`).toBeLessThan(0.02);
      expect(r.out, `level ${i} from the ${side}: the share sticking out`).toBeLessThan(0.02);
    }
  });

  it("every model's traffic wheels are whole from outside, from inside and from above (only their outsides are drawn)", () => {
    for (const { id } of MODELS) for (const level of WHEEL_LEVELS) {
      const x = wheelGeometry(id, level)!, P = x.getAttribute("position").array, I = x.index!.array;
      const r = compareBodies([{ P, I, double: true }], [{ P, I }], { step: 0.02 });
      for (const side of ["left", "right", "top", "front", "rear"] as const) expect(r[side].hole, `${id} ${level} from the ${side}`).toBeLessThan(0.04);
    }
  });
});
