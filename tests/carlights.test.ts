import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { lampLevel, LightShafts, stepLamp } from "../src/world/traffic/carGlow";
import { ENV } from "../src/world/env/shared";
import { WHEEL_DETAIL } from "../src/world/traffic/wheels";
import { buildRig } from "../src/world/traffic/vehicleRig";
import { vehicleKind } from "../src/world/traffic/vehicles";
import { carPlan } from "../src/world/traffic/carDesigns";
import { shapeOf } from "../src/world/traffic/carBody";

const DRIVEN: [string, number][] = [["suv", 0], ["suv", 1], ["pickup", 0], ["pickup", 1], ["sedan", 0], ["taxi", 0]];

describe("lamps switching", () => {
  it("brake lamps come on in about a tenth of a second and go off in about a fifth, eased", () => {
    const dt = 1 / 120;
    let t = 0, time = 0, half = 0;
    while (lampLevel(t) < 0.999) { t = stepLamp(t, 1, dt); time += dt; if (!half && lampLevel(t) >= 0.5) half = time; }
    expect(time).toBeGreaterThanOrEqual(0.08);
    expect(time).toBeLessThanOrEqual(0.12);
    expect(half).toBeGreaterThan(0.03);
    expect(half).toBeLessThan(0.07);
    time = 0;
    while (lampLevel(t) > 0.001) { t = stepLamp(t, 0, dt); time += dt; }
    expect(time).toBeGreaterThanOrEqual(0.17);
    expect(time).toBeLessThanOrEqual(0.23);
    // (no step: the level moves a little each frame, both ways)
    let last = 0, most = 0;
    t = 0;
    for (let i = 0; i < 40; i++) { t = stepLamp(t, i < 20 ? 1 : 0, 1 / 60); const l = lampLevel(t); most = Math.max(most, Math.abs(l - last)); last = l; }
    expect(most).toBeLessThan(0.3);
  });

  it("a rig's brake lamps follow the pedal smoothly", () => {
    const rig = buildRig(vehicleKind("sedan"), 0);
    const now = rig.lights.now!;
    const seen: number[] = [];
    for (let i = 0; i < 12; i++) { rig.lights.set({ head: 0, brake: 1, reverse: 0 }, 1 / 60); seen.push(now.brake); }
    expect(seen[0]!).toBeGreaterThan(0);
    expect(seen[0]!).toBeLessThan(0.3);
    expect(seen[2]!).toBeLessThan(0.9);
    expect(seen[7]!).toBeCloseTo(1, 2);
    for (let i = 1; i < seen.length; i++) expect(seen[i]!).toBeGreaterThanOrEqual(seen[i - 1]!);
    rig.lights.set({ head: 0, brake: 0, reverse: 0 }, 1 / 60);
    expect(now.brake).toBeGreaterThan(0.9);
    for (let i = 0; i < 14; i++) rig.lights.set({ head: 0, brake: 0, reverse: 0 }, 1 / 60);
    expect(now.brake).toBe(0);
    rig.lights.set({ head: 1, brake: 0, reverse: 1, indicator: 1 }, 1);
    expect(now.head).toBe(1);
    expect(now.reverse).toBe(1);
    expect(now.indicator).toBe(1);
    rig.dispose();
  });
});

describe("the driveable rigs", () => {
  for (const [name, v] of DRIVEN) {
    it(`${name} ${v}: door on the left, wheel and seat where a driver fits`, () => {
      const kind = vehicleKind(name), rig = buildRig(kind, v), plan = carPlan(name, v)!;
      const d = rig.door!;
      expect(d).not.toBeNull();
      // the door's handle outside on the left (+x), the inside pull inboard of it, where you stand further out
      expect(d.handleOutside.x).toBeGreaterThan(kind.width * 0.4);
      expect(d.handleInside.x).toBeLessThan(d.handleOutside.x - 0.05);
      expect(d.standAt.x).toBeGreaterThan(d.handleOutside.x + 0.3);
      expect(d.standAt.y).toBe(0);
      expect(d.handleOutside.z).toBeLessThan(plan.door!.z0);
      expect(d.handleOutside.z).toBeGreaterThan(plan.door!.z1);
      // opening swings its back edge out (+x), up to about 65–70°
      rig.root.updateMatrixWorld(true);
      const local = d.pivot.worldToLocal(d.handleOutside.clone());
      d.open(1);
      rig.root.updateMatrixWorld(true);
      const open = d.pivot.localToWorld(local.clone());
      expect(open.x).toBeGreaterThan(d.handleOutside.x + 0.4);
      expect(Math.abs(d.pivot.rotation.y)).toBeGreaterThan(THREE.MathUtils.degToRad(60));
      expect(Math.abs(d.pivot.rotation.y)).toBeLessThan(THREE.MathUtils.degToRad(72));
      d.open(0);
      // wheels FL FR RL RR
      const w = rig.wheels.map(o => o.position);
      expect(w[0]!.x).toBeGreaterThan(0); expect(w[1]!.x).toBeLessThan(0);
      expect(w[2]!.x).toBeGreaterThan(0); expect(w[3]!.x).toBeLessThan(0);
      expect(w[0]!.z).toBeGreaterThan(w[2]!.z); expect(w[1]!.z).toBeGreaterThan(w[3]!.z);
      // the driver on the left, behind the wheel, under it; the wheel's rim at 9 and 3 on the rim, square to the column
      const st = rig.steering, hip = rig.seat.hip;
      expect(hip.x).toBeGreaterThan(0.3);
      expect(st.center.x).toBeCloseTo(hip.x, 5);
      expect(st.center.z - hip.z).toBeGreaterThan(0.3);
      expect(st.center.z - hip.z).toBeLessThan(0.55);
      expect(st.center.y - hip.y).toBeGreaterThan(0.3);
      expect(st.center.y - hip.y).toBeLessThan(0.42);
      expect(st.axis.z).toBeLessThan(-0.8);
      expect(st.axis.y).toBeGreaterThan(0.3);
      expect(st.lockAngle).toBeGreaterThan(Math.PI * 2);
      expect(rig.seat.feet.z).toBeGreaterThan(hip.z + 0.6);
      expect(rig.seat.feet.y).toBeLessThan(hip.y - 0.15);
      // (headroom: a seated adult's head, about 0.85 m over the hip, fits under the roof)
      expect(shapeOf(plan.body).top(hip.z - 0.25) - (hip.y + 0.85)).toBeGreaterThan(0.0);
      const out = { left: new THREE.Vector3(), right: new THREE.Vector3() };
      for (const a of [0, 1, -2.5, 7]) {
        st.grips(a, out);
        for (const p of [out.left, out.right]) {
          const r = p.clone().sub(st.center);
          expect(r.length()).toBeCloseTo(st.radius, 4);
          expect(Math.abs(r.dot(st.axis))).toBeLessThan(1e-6);
        }
        expect(out.left.distanceTo(out.right)).toBeCloseTo(st.radius * 2, 4);
      }
      st.grips(0, out);
      expect(out.left.x).toBeGreaterThan(out.right.x);
      // turning left (+) takes the 9 o'clock hand down
      st.grips(0.5, out);
      expect(out.left.y).toBeLessThan(st.center.y);
      // the parts: a body (its glass see-through), the door, the rim
      const names = new Set<string>();
      rig.root.traverse(o => names.add(o.name));
      for (const n of ["body", "door panel", "steering wheel"]) expect(names.has(n), n).toBe(true);
      rig.dispose();
      expect(rig.root.parent).toBeNull();
    });
  }

  it("a quad has bars and no door; a buggy no door", () => {
    const q = buildRig(vehicleKind("quad"), 0);
    expect(q.door).toBeNull();
    expect(q.steering.lockAngle).toBeLessThan(1);
    expect(q.wheels).toHaveLength(4);
    q.dispose();
    const b = buildRig(vehicleKind("buggy"), 0);
    expect(b.door).toBeNull();
    b.dispose();
  });

  it("its headlamps light the road from a shared pair of beams", () => {
    const scene = new THREE.Scene(), rig = buildRig(vehicleKind("suv"), 0);
    scene.add(rig.root);
    rig.lights.set({ head: 1, brake: 0, reverse: 0 }, 1);
    const beams = scene.children.filter(o => (o as THREE.SpotLight).isSpotLight) as THREE.SpotLight[];
    expect(beams.length).toBe(2);
    // (by day, faint; the beam ahead of the car, aimed on down the road)
    for (const b of beams) {
      expect(b.intensity).toBeGreaterThan(0);
      expect(b.position.z).toBeGreaterThan(2);
      expect(b.target.position.z).toBeGreaterThan(b.position.z + 15);
    }
    const left = beams.find(b => b.position.x > 0);
    expect(left).toBeDefined();
    rig.lights.set({ head: 0, brake: 0, reverse: 0 }, 1);
    for (const b of beams) expect(b.intensity).toBe(0);
    // (another rig gets them once this one's let go)
    rig.dispose();
    const other = buildRig(vehicleKind("sedan"), 0);
    scene.add(other.root);
    other.lights.set({ head: 1, brake: 0, reverse: 0 }, 1);
    expect(scene.children.filter(o => (o as THREE.SpotLight).isSpotLight)).toHaveLength(beams.length);
    expect(beams[0]!.intensity).toBeGreaterThan(0);
    other.dispose();
  });

  it("on a phone too: two beams, one from each headlamp (just no shadows)", () => {
    const keep = { ...WHEEL_DETAIL };
    Object.assign(WHEEL_DETAIL, { near: 22, nearMax: 6, far: 140 });
    try {
      const scene = new THREE.Scene(), rig = buildRig(vehicleKind("suv"), 0);
      scene.add(rig.root);
      rig.lights.set({ head: 1, brake: 0, reverse: 0 }, 1);
      const beams = scene.children.filter(o => (o as THREE.SpotLight).isSpotLight) as THREE.SpotLight[];
      expect(beams).toHaveLength(2);
      expect(beams.some(b => b.castShadow)).toBe(false);
      const [a, b] = beams.map(l => l.position.x);
      expect(Math.sign(a!)).not.toBe(Math.sign(b!));
      expect(Math.abs(a! - b!)).toBeGreaterThan(1);
      rig.dispose();
    } finally { Object.assign(WHEEL_DETAIL, keep); }
  });

  it("at night the two beams show in the air, from the two headlamps, and not by day", () => {
    const rig = buildRig(vehicleKind("sedan"), 0);
    const shafts = () => rig.root.getObjectByName("headlamp beams") as THREE.InstancedMesh | undefined;
    ENV.night.value = 0;
    rig.lights.set({ head: 1, brake: 0, reverse: 0 }, 1);
    expect(shafts()?.count ?? 0).toBe(0);
    ENV.night.value = 1;
    rig.lights.set({ head: 1, brake: 0, reverse: 0 }, 1);
    const m = shafts()!;
    expect(m.count).toBe(2);
    const p = [0, 1].map(i => { const t = new THREE.Matrix4(); m.getMatrixAt(i, t); return new THREE.Vector3().setFromMatrixPosition(t); });
    expect(Math.sign(p[0]!.x)).not.toBe(Math.sign(p[1]!.x));
    expect(Math.min(p[0]!.z, p[1]!.z)).toBeGreaterThan(1.5);
    for (const q of p) expect(q.y).toBeGreaterThan(0.4);
    // (more in the air to catch the light in dust or rain: they show more)
    expect(LightShafts.strength(1, 1)).toBeGreaterThan(0);
    ENV.dust.value.z = 1;
    const dusty = LightShafts.strength(1, 1);
    ENV.dust.value.z = 0;
    expect(dusty).toBeGreaterThan(LightShafts.strength(1, 1));
    rig.lights.set({ head: 0, brake: 0, reverse: 0 }, 1);
    expect(m.count).toBe(0);
    ENV.night.value = 0;
    rig.dispose();
  });
});

describe("the traffic's lamps", () => {
  it("light per vehicle: brake lamps while held up, headlamps after dark, halos only then", async () => {
    const { Traffic } = await import("../src/world/traffic/Traffic");
    const { ENV } = await import("../src/world/env/shared");
    const road = { pts: [[0, -700], [0, 700]] as [number, number][], width: 14, lanes: 2, oneWay: false, kind: "main" as const, speed: 16 };
    const scene = new THREE.Scene(), t = new Traffic(scene, [road], { max: 40, seed: 3 });
    // (someone standing in the road, in a lane: the traffic pulls up for them, and waits)
    const focus = new THREE.Vector3(1.75, 0, 0);
    const lamps = () => {
      const out: number[][] = [];
      for (const o of scene.children) {
        const m = o as THREE.InstancedMesh, a = m.geometry?.getAttribute("iLamp");
        if (!m.isInstancedMesh || !a || !m.name.startsWith("traffic")) continue;
        for (let i = 0; i < m.count; i++) out.push([a.getX(i), a.getY(i), a.getZ(i), a.getW(i)]);
      }
      return out;
    };
    ENV.night.value = 0;
    for (let i = 0; i < 900; i++) t.update(1 / 30, focus);
    let l = lamps();
    expect(l.length).toBe(t.count);
    for (const [h, b, r, w] of l) {
      expect(h).toBe(0);
      expect(b).toBeGreaterThanOrEqual(0); expect(b).toBeLessThanOrEqual(1);
      expect(r).toBe(0);
      expect([0, 1, 2]).toContain(w);
    }
    expect(l.some(([, b]) => b > 0.99)).toBe(true);
    expect(scene.children.some(o => o.name === "lamp glow")).toBe(false);
    ENV.night.value = 1;
    for (let i = 0; i < 30; i++) t.update(1 / 30, focus);
    l = lamps();
    expect(l.every(([h]) => h > 0.99)).toBe(true);
    expect(scene.children.some(o => o.name === "lamp glow")).toBe(true);
    ENV.night.value = 0;
    t.dispose();
    expect(scene.children).toHaveLength(0);
  });
});
