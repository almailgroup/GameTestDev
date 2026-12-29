import { existsSync, readFileSync, statSync } from "node:fs";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { Crew } from "../src/engine/flight/crew";
import { FLIGHT_STEP, type Ground } from "../src/engine/flight/FlightModel";
import { onto, type Strip } from "../src/engine/flight/pilot";
import { flownAs } from "../src/world/real/airfield/flown";
import { FLIES, PAINTS, solidOf, TYPE_IDS, typeOf, type TypeId } from "../src/world/real/airfield/fleet";
import { decodeFine, decodePlane, Rig } from "../src/world/real/airfield/planeModel";

const bytes = (f: string): ArrayBuffer => { const b = readFileSync(`public/assets/planes/${f}`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const near = (v: number, want: number, by: number, what: string) => { expect(v, what).toBeGreaterThan(want - by); expect(v, what).toBeLessThan(want + by); };
/** the makers' own: length, span, height, m */
const REAL: Record<TypeId, [number, number, number]> = { dc10: [55.5, 50.4, 17.7], b777: [73.9, 64.8, 18.5], a330: [63.7, 60.3, 16.8], a320: [37.6, 35.8, 11.8], b787: [56.7, 60.1, 16.9], a350: [66.8, 64.75, 17.05], a380: [72.7, 79.75, 24.1] };

describe("the fleet", () => {
  for (const id of TYPE_IDS) it(`${id} is the size it really is, stands on its wheels, and is what the table says`, () => {
    const t = typeOf(id), m = decodePlane(bytes(`${id}.bin`)), fine = decodeFine(bytes(`${id}-fine.bin`)), G = fine.full, P = G.getAttribute("position") as THREE.BufferAttribute, S = G.getAttribute("skinIndex"), box = new THREE.Box3().setFromBufferAttribute(P);
    const lean = id === "dc10" ? -t.lean : 0, high = Array.from({ length: P.count }, (_, i) => P.getY(i) * Math.cos(lean) - (P.getZ(i) - m.main) * Math.sin(lean)).reduce((a, b) => Math.max(a, b)), has = [box.max.z - box.min.z, box.max.x - box.min.x, high];
    has.forEach((v, i) => { near(v, REAL[id][i]!, REAL[id][i]! * 0.01, `${id} ${"length span height".split(" ")[i]}`); near(t.size[i]!, REAL[id][i]!, REAL[id][i]! * 0.01, "the table's"); });
    near(box.max.z - m.main, t.nose, 0.15, "nose"); expect(Math.abs(box.min.y)).toBeLessThan(0.05);
    // its wheels where the table has them
    const wheels = (test: (z: number) => boolean) => { let y = 9; const at: [number, number][] = []; for (let i = 0; i < P.count; i++) if (m.bones[S.getX(i)]!.name === "gear" && test(P.getZ(i) - m.main)) y = Math.min(y, P.getY(i)); for (let i = 0; i < P.count; i++) if (m.bones[S.getX(i)]!.name === "gear" && test(P.getZ(i) - m.main) && P.getY(i) < y + 0.08) at.push([P.getX(i), P.getZ(i) - m.main]); return at; };
    const nose = wheels(z => z > t.base / 2), main = wheels(z => z < t.base / 2), mid = (a: number[]) => (Math.min(...a) + Math.max(...a)) / 2;
    near(mid(nose.map(q => q[1])), t.base, 0.4, "wheelbase"); near(Math.max(...main.map(q => q[0])), t.track / 2, 1.1, "track");
    // what's solid is about it: no wider, no longer, and every engine in one
    const s = solidOf(id); for (const [x, y, z, a, h, c] of s) { expect(Math.abs(x) - 0.3, id).toBeLessThan(t.size[1] / 2); expect(y - h / 2).toBeGreaterThan(-0.05); expect(y + h / 2).toBeLessThan(t.size[2] + 0.1); expect(z - c / 2).toBeGreaterThan(t.nose - t.size[0] - 2); expect(z + c / 2 - a * 0.1).toBeLessThan(t.nose + 3); }
    // the levels, each cheaper by far
    const tri = (g: THREE.BufferGeometry) => g.groups.reduce((a, q) => a + q.count / 3, 0); expect(tri(fine.full)).toBeLessThan(60000); expect(tri(m.mid.full)).toBeLessThan(13000); expect(tri(m.far.full)).toBeLessThan(4600); expect(tri(m.far.clean)).toBeLessThan(tri(m.far.full));
    expect(Math.max(...m.shade)).toBeGreaterThan(240);
    const L = m.lamps; near(L.left.x, t.size[1] / 2, 3.4, "lamp"); expect(L.right.x).toBeLessThan(-t.size[1] / 2 + 3.4); expect(L.tail.z - m.main).toBeLessThan(t.nose - t.size[0] + 2.4); expect(L.top.y).toBeGreaterThan(L.belly.y + 3);
    // wheels away and down again, a little at a time
    const rig = new Rig(m), v = new THREE.Vector3(), low = (g: number): number => { rig.set(0, g, 0, 0, 0, 0); let y = 99; for (let i = 0; i < P.count; i += 3) { const b = S.getX(i); if (m.bones[b]!.name === "gear") y = Math.min(y, v.fromBufferAttribute(P, i).applyMatrix4(rig.skeleton.bones[b]!.matrixWorld).y); } return y; };
    expect(low(0)).toBeGreaterThan(1); let y = low(1), most = 0; expect(Math.abs(y)).toBeLessThan(0.12); for (let g = 0.95; g >= 0; g -= 0.05) { const n = low(g); most = Math.max(most, Math.abs(n - y)); y = n; } expect(most).toBeLessThan(1.5);
  });

  it("is painted: every airline on every type it flies, in three sizes, and nothing left over", () => {
    for (const [t, a] of PAINTS) for (const end of ["", "-mid", "-far"]) expect(existsSync(`public/assets/planes/${t}-${a}${end}.webp`), `${t} ${a} ${end}`).toBe(true);
    // (what a phone fetches of one kind of plane)
    for (const [t, a] of PAINTS) expect(statSync(`public/assets/planes/${t}.bin`).size + statSync(`public/assets/planes/${t}-${a}-mid.webp`).size).toBeLessThan(700e3);
    for (const f of Object.values(FLIES)) expect(Object.values(f).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
  });
});

const flat: Ground = { height: () => 60, sea: () => false }, KT = 0.514444;
const s: Strip = { name: "33R", x: 0, z: 0, y: 60, yaw: 1, length: 3500, width: 60 };
describe("each type flown", () => {
  for (const id of TYPE_IDS) it(`${id} stands level, comes in at its makers' speed, takes off, goes round and lands itself`, () => {
    const t = typeOf(id), a = flownAs(id), c = new Crew(flat), m = c.model; m.spec = a; m.mass = a.landing;
    m.launch(0, 1000, 0, 0, 90); m.flapDeg = 35; near(m.stallSpeed() * 1.3, t.land, 1.5, "approach"); near(a.thrust / (a.takeoff * 9.81), 0.28, 0.07, "thrust to weight");
    m.mass = a.usual; m.stand(100 * Math.sin(1), 100 * Math.cos(1), 1); m.running = true; m.levers.flaps = 2; c.strips = [s]; c.take(); const from = m.origin(new THREE.Vector3());
    for (let q = 0; q < 12; q += FLIGHT_STEP) c.step(FLIGHT_STEP);
    const sat = m.origin(new THREE.Vector3()); expect(sat.distanceTo(from), "it stays where it stands").toBeLessThan(0.5); near(m.pitch, t.lean, 0.012, "sat"); for (const l of m.legs) if (l !== m.legs[3]) expect(l.down).toBe(true);
    let stage = 0, off = 0;
    for (let q = 0; q < 900; q += FLIGHT_STEP) {
      const at = onto(s, m.pos.x, 0, m.pos.z);
      if (stage === 0) { c.hands.up = 1; c.hands.pitch = m.cas > c.rotate && m.above < 3 ? 0.8 : 0; if (!off && !m.grounded) { off = at.along; near(m.cas, t.rotate + 4, 10, "lift-off, m/s"); } if (m.above > 30) m.levers.gear = false; if (m.above > 320) { c.hands.up = 0; c.toggle(); expect(c.pilot.on).toBe(true); c.pilot.height = 660; c.pilot.speed = 105; c.pilot.heading = s.yaw + Math.PI / 2; m.levers.flaps = 1; stage = 1; } }
      else if (stage === 1 && Math.abs(at.right) > 4200) { c.pilot.heading = s.yaw + Math.PI; stage = 2; }
      else if (stage === 2 && at.out > 13000) { c.pilot.land(m, c.law, s); stage = 3; }
      c.step(FLIGHT_STEP); expect(m.broke, `${stage} ${q}`).toBeNull(); if (stage === 3 && m.settled && m.speed < 0.2) break;
    }
    const at = onto(s, m.pos.x, 0, m.pos.z); expect(off).toBeGreaterThan(400); expect(off).toBeLessThan(2500); expect(stage).toBe(3); expect(m.touch!.sink).toBeLessThan(1.9); expect(Math.abs(at.right)).toBeLessThan(8); expect(at.along).toBeLessThan(2900); expect(m.speed).toBeLessThan(0.3); expect(KT).toBeGreaterThan(0);
  }, 30000);
});
