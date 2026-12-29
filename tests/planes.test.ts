import { readFileSync } from "node:fs";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { planeLoudness } from "../src/engine/audio/PlaneSound";
import { decodePlane, Rig } from "../src/world/real/airfield/planeModel";
import { ARRIVE, BASE, DEPART, Ops, standsOf, type Plane, type Stage } from "../src/world/real/airfield/ops";

const random = (k: number) => () => (k = (k * 16807) % 2147483647) / 2147483647;
const ops = (seed: number, planes = 14, busy = 7) => new Ops({ planes, busy, heightAt: () => 3, random: random(seed) });
const nose = (p: Plane) => ({ x: p.x + Math.sin(p.yaw) * BASE, z: p.z + Math.cos(p.yaw) * BASE });
const turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
/** a plane's outline as points: nose, tail, wing tips, engines */
const outline = (p: Plane): [number, number][] => ([[0, 30], [0, -24], [25, -9], [-25, -9], [13, 0], [-13, 0], [0, 10], [0, -8]] as const).map(([l, f]) => [p.x + Math.sin(p.yaw) * f + Math.cos(p.yaw) * l, p.z + Math.cos(p.yaw) * f - Math.sin(p.yaw) * l]);

describe("the ways a plane goes at the airport", () => {
  it("has a way in, a push back and a way out for many stands, some of them the freight's", () => {
    const all = standsOf();
    expect(all.length).toBeGreaterThan(25); expect(all.filter(s => s.cargo).length).toBeGreaterThan(2);
    for (const s of all) {
      const a = { x: 0, z: 0 };
      s.in.at(s.in.length, a); expect(Math.hypot(a.x - s.x, a.z - s.z), s.name).toBeLessThan(0.3);
      s.push.at(0, a); expect(Math.hypot(a.x - s.x, a.z - s.z), s.name).toBeLessThan(0.3);
      expect(s.short, s.name).toBeLessThan(s.out.length - 60);
      expect(s.from).toBeGreaterThan(1700); expect(s.from).toBeLessThan(ARRIVE.length - 300);
    }
  });
});

describe("a working day", () => {
  /** an hour and a half, watched a tenth of a second at a time */
  const day = (seed: number) => {
    const o = ops(seed), seen = new Map<number, Stage[]>(), worst = { turn: 0, jump: 0, speed: 0, pitch: 0, roll: 0, gap: 1e9, still: 0 }, log: string[] = [], wait = new Map<number, number>();
    let was = new Map<number, Plane & { nx: number; nz: number }>(), off = 0, down = 0, sink = 0;
    const dt = 0.1;
    for (let t = 0; t < 5400; t += dt) {
      o.update(dt);
      const now = new Map<number, Plane & { nx: number; nz: number }>();
      for (const p of o.planes) {
        const w = was.get(p.id), n = nose(p); now.set(p.id, { ...p, nx: n.x, nz: n.z });
        const list = seen.get(p.id) ?? seen.set(p.id, [p.stage]).get(p.id)!; if (list.at(-1) !== p.stage) { list.push(p.stage); if (p.stage === "climb") off++; if (p.stage === "rollout") { down++; sink = Math.max(sink, w ? (w.y - p.y) / dt : 0); } }
        if (!w || !Number.isFinite(p.x + p.y + p.z + p.yaw + p.pitch + p.roll)) { expect(Number.isFinite(p.x + p.y + p.z + p.yaw + p.pitch + p.roll)).toBe(true); continue; }
        const go = Math.hypot(p.x - w.x, p.z - w.z), nose1 = Math.hypot(n.x - w.nx, n.z - w.nz), at = `${p.id} ${p.stage} t=${t.toFixed(0)} v=${p.speed.toFixed(1)}`;
        const jump = Math.max(go, nose1) - Math.max(p.speed, w.speed) * dt; if (jump > worst.jump) { worst.jump = jump; if (jump > 0.06) log.push(`jump ${jump.toFixed(2)} ${at}`); }
        const yaw = turn(p.yaw, w.yaw) / dt; if (yaw > worst.turn) { worst.turn = yaw; if (yaw > 0.16) log.push(`turn ${yaw.toFixed(2)} ${at}`); }
        worst.speed = Math.max(worst.speed, Math.abs(p.speed - w.speed) / dt); worst.pitch = Math.max(worst.pitch, Math.abs(p.pitch - w.pitch) / dt); worst.roll = Math.max(worst.roll, Math.abs(p.roll - w.roll) / dt);
        if (p.stage === "out" || p.stage === "in" || p.stage === "push") { const q = p.speed < 0.05 ? (wait.get(p.id) ?? 0) + dt : 0; wait.set(p.id, q); if (q > worst.still) worst.still = q; }
      }
      if (Math.round(t / dt) % 10 === 0) {
        const on = o.planes.filter(p => p.y < 4).map(p => outline(p));
        for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) for (const a of on[i]!) for (const b of on[j]!) { const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (d < worst.gap) { worst.gap = d; if (d < 8) log.push(`near ${d.toFixed(1)} t=${t.toFixed(0)}`); } }
      }
      was = now;
    }
    return { seen, worst, log, off, down, sink, o };
  };
  for (const seed of [3, 11, 29]) it(`comes and goes smoothly, and nobody touches anybody (${seed})`, () => {
    const { seen, worst, log, off, down, sink } = day(seed), at = JSON.stringify({ ...worst, off, down, sink }) + " " + log.slice(-12).join("; ");
    if (process.env.SHOW) (globalThis as { shown?: string[] }).shown = [...((globalThis as { shown?: string[] }).shown ?? []), at];
    // (many a take-off and landing in an hour and a half)
    expect(off, at).toBeGreaterThan(14); expect(down, at).toBeGreaterThan(14);
    expect(worst.jump, at).toBeLessThan(0.06);
    expect(worst.turn, at).toBeLessThan(0.16); expect(worst.speed, at).toBeLessThan(3.2); expect(worst.pitch, at).toBeLessThan(0.06); expect(worst.roll, at).toBeLessThan(0.09);
    expect(worst.gap, at).toBeGreaterThan(5); expect(worst.still, at).toBeLessThan(420);
    // the wheels met the runway softly
    expect(sink, at).toBeLessThan(1.3);
    const order = ["approach", "rollout", "in", "parked", "push", "start", "out", "roll", "climb"];
    for (const [id, s] of seen) for (let i = 1; i < s.length; i++) if (s[i] !== "gone") expect(order.indexOf(s[i]!), `${id}: ${s.join(" ")}`).toBe((order.indexOf(s[i - 1]!) + 1) % order.length);
  }, 60000);

  it("keeps the gates one sees from inside the terminal busy: three or four of them with a plane, all day", () => {
    const seen = new Set(["229", "230", "231", "232"]), all = standsOf(); expect(all.filter(s => seen.has(s.name)).length).toBe(4);
    for (const [planes, busy, seed] of [[14, 7, 3], [14, 7, 41], [9, 5, 11]] as const) {
      const o = ops(seed, planes, busy); let least = 9, most = 0, off = 0; const was = new Map<number, Stage>();
      for (let t = 0; t < 5400; t += 0.1) {
        o.update(0.1); most = Math.max(most, o.planes.length);
        least = Math.min(least, o.planes.filter(p => p.stage === "parked" && seen.has(all[p.stand]!.name)).length);
        for (const p of o.planes) { if (p.stage === "climb" && was.get(p.id) === "roll") off++; was.set(p.id, p.stage); }
      }
      // (no more planes for it, and they come and go as they did)
      expect(least, `${planes}, ${seed}`).toBeGreaterThanOrEqual(3); expect(most).toBeLessThanOrEqual(planes + 3); expect(off).toBeGreaterThan(planes === 14 ? 20 : 13);
    }
  }, 60000);

  it("stops for somebody in its way, and goes on when they've gone", () => {
    const o = ops(5); let p: Plane | undefined;
    for (let t = 0; t < 1500 && !p; t += 0.1) { o.update(0.1); p = o.planes.find(q => q.stage === "out" && q.speed > 8); }
    expect(p).toBeTruthy();
    const w = standsOf()[p!.stand]!.out, me = p as Plane & { s: number }, a = { x: 0, z: 0 }; w.at(me.s + 140, a);
    const man = [{ x: a.x, z: a.z }]; let hard = 0;
    for (let t = 0; t < 60; t += 0.1) { const v = p!.speed; o.update(0.1, man); hard = Math.max(hard, (v - p!.speed) / 0.1); }
    expect(p!.speed).toBeLessThan(0.05); const n = nose(p!); expect(Math.hypot(n.x - a.x, n.z - a.z)).toBeGreaterThan(6); expect(hard).toBeLessThan(1.7);
    for (let t = 0; t < 25; t += 0.1) o.update(0.1);
    expect(p!.speed).toBeGreaterThan(1.5);
  });

  it("lifts off well before the runway's end, and lands on its near half", () => {
    const o = ops(8), last = new Map<number, Stage>(); let n = 0;
    for (let t = 0; t < 3000; t += 0.1) {
      o.update(0.1);
      for (const p of o.planes) {
        const d = (r: typeof DEPART) => (p.x - r.x) * r.ux + (p.z - r.z) * r.uz;
        if (p.stage === "climb" && last.get(p.id) === "roll") { n++; expect(d(DEPART)).toBeLessThan(DEPART.length - 500); }
        if (p.stage === "rollout" && last.get(p.id) === "approach") { n++; expect(d(ARRIVE)).toBeGreaterThan(200); expect(d(ARRIVE)).toBeLessThan(900); }
        last.set(p.id, p.stage);
      }
    }
    expect(n).toBeGreaterThan(8);
  });
});

describe("the plane itself", () => {
  const file = readFileSync("public/assets/planes/dc10.bin"), m = decodePlane(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
  const box = (g: THREE.BufferGeometry) => new THREE.Box3().setFromBufferAttribute(g.getAttribute("position") as THREE.BufferAttribute);
  /** the lowest corner of its wheels with the bones as they are now */
  const lowest = (rig: Rig): number => {
    const g = m.lods[2]!.full, P = g.getAttribute("position"), B = g.getAttribute("skinIndex"), v = new THREE.Vector3(); let y = 1e9;
    for (let i = 0; i < P.count; i++) { const b = B.getX(i); if (m.bones[b]!.name !== "gear") continue; y = Math.min(y, v.fromBufferAttribute(P, i).applyMatrix4(rig.skeleton.bones[b]!.matrixWorld).y); }
    return y;
  };
  it("is an airliner's size, on its wheels, at three levels of detail", () => {
    for (const l of m.lods) { const b = box(l.full), s = b.getSize(new THREE.Vector3()); expect(s.z).toBeGreaterThan(54); expect(s.z).toBeLessThan(57); expect(s.x).toBeGreaterThan(49); expect(s.x).toBeLessThan(52); expect(Math.abs(b.min.y)).toBeLessThan(0.08); }
    const n = m.lods.map(l => l.full.groups.reduce((a, g) => a + g.count / 3, 0)); expect(n[0]).toBeLessThan(60000); expect(n[1]).toBeLessThan(13000); expect(n[2]).toBeLessThan(5000);
    for (const l of m.lods) expect(l.clean.groups.reduce((a, g) => a + g.count, 0)).toBeLessThan(l.full.groups.reduce((a, g) => a + g.count, 0));
  });
  it("puts its wheels away, and down again, a little at a time", () => {
    const rig = new Rig(m); rig.set(0, 1, 0, 0, 0, 0); expect(Math.abs(lowest(rig))).toBeLessThan(0.1);
    let y = lowest(rig), most = 0; for (let g = 1; g >= 0; g -= 0.02) { rig.set(0, g, 0, 0, 0, 0); const n = lowest(rig); most = Math.max(most, Math.abs(n - y)); y = n; }
    rig.set(0, 0, 0, 0, 0, 0); expect(lowest(rig)).toBeGreaterThan(1.2); expect(most).toBeLessThan(0.6);
  });
  it("lowers its flaps, and lifts its elevators to raise its nose", () => {
    const rig = new Rig(m), flap = m.bones.findIndex(b => b.name === "flap"), up = m.bones.findIndex(b => b.name === "elevator"), v = new THREE.Vector3();
    const back = (i: number) => v.fromArray(m.bones[i]!.point!).add(new THREE.Vector3(0, 0, -1)).applyMatrix4(rig.skeleton.bones[i]!.matrixWorld).y - m.bones[i]!.point![1]!;
    rig.set(0, 1, 1, 0, 1, 0); expect(back(flap)).toBeLessThan(-0.3); expect(back(up)).toBeGreaterThan(0.2);
  });
  it("has its lamps on its wing tips, its tail, its back and its belly", () => {
    const { left, right, tail, top, belly } = m.lamps; expect(left.x).toBeGreaterThan(24); expect(right.x).toBeLessThan(-24); expect(tail.z).toBeLessThan(-24); expect(top.y).toBeGreaterThan(7); expect(belly.y).toBeLessThan(4); expect(belly.y).toBeGreaterThan(1.5);
  });
  it("is loudest taking off, and heard from far off only as a rumble", () => {
    const near = planeLoudness(0.2, 60), off = planeLoudness(1, 60), far = planeLoudness(1, 3000);
    expect(off.roar).toBeGreaterThan(near.roar * 5); expect(near.whine).toBeGreaterThan(near.roar); expect(far.roar).toBeGreaterThan(far.whine * 5); expect(planeLoudness(1, 9000).roar).toBe(0);
  });
});
