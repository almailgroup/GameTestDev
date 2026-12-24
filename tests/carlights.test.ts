import { beforeAll, describe, expect, it } from "vitest";
import * as THREE from "three";
import { lampLevel, stepLamp } from "../src/world/traffic/carGlow";
import { WHEEL_DETAIL } from "../src/world/traffic/wheels";
import { buildRig, MAIN_BEAM } from "../src/world/traffic/vehicleRig";
import { signalSpots } from "../src/world/traffic/signalSpots";
import { PART, type LampSpot } from "../src/world/traffic/carMesh";
import { ENV } from "../src/world/env/shared";
import { vehicleKind } from "../src/world/traffic/vehicles";
import { useModelCars } from "./helpers/modelCars";

// (the catalog's models, as once the game has loaded them; two of them close by, as driven)
beforeAll(async () => {
  await useModelCars(["lc300", "maybach"]);
});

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
    const rig = buildRig(vehicleKind("maybach"), 0);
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

describe("the driveable rigs' lamps", () => {
  it("its headlamps light the road from a shared pair of beams", () => {
    const scene = new THREE.Scene(), rig = buildRig(vehicleKind("lc300"), 0);
    scene.add(rig.root);
    rig.lights.set({ head: 1, brake: 0, reverse: 0 }, 1);
    const beams = scene.children.filter(o => (o as THREE.SpotLight).isSpotLight) as THREE.SpotLight[];
    expect(beams.length).toBe(2);
    // (by day, faint; the beam ahead of the car, dipped onto the road close ahead, so the light
    // starts at the bumper rather than a patch far off)
    for (const b of beams) {
      expect(b.intensity).toBeGreaterThan(0);
      expect(b.position.z).toBeGreaterThan(2);
      const ahead = b.target.position.z - b.position.z, drop = b.position.y - b.target.position.y;
      expect(ahead).toBeGreaterThan(6);
      expect(ahead).toBeLessThan(15);
      expect(drop).toBeGreaterThan(0.5);
      // (the cone's lower edge meets the road within 2 m of the lamp)
      const down = Math.atan2(drop, ahead) + b.angle;
      expect(b.position.y / Math.tan(down)).toBeLessThan(2);
    }
    const left = beams.find(b => b.position.x > 0);
    expect(left).toBeDefined();
    rig.lights.set({ head: 0, brake: 0, reverse: 0 }, 1);
    for (const b of beams) expect(b.intensity).toBe(0);
    // (another rig gets them once this one's let go)
    rig.dispose();
    const other = buildRig(vehicleKind("maybach"), 0);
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
      const scene = new THREE.Scene(), rig = buildRig(vehicleKind("lc300"), 0);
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

  it("the main beam flashed: quick on and off, seen by day (a halo on the headlamps alone), and over the dipped lamps after dark", () => {
    const night = ENV.night.value;
    try {
      const scene = new THREE.Scene(), rig = buildRig(vehicleKind("lc300"), 0), now = rig.lights.now!;
      scene.add(rig.root);
      const halos = () => (rig.root.getObjectByName("lamp glow") as THREE.InstancedMesh | undefined)?.count ?? 0;
      const faces = () => { let most = 0; rig.root.traverse(o => { const a = (o as THREE.Mesh).geometry?.getAttribute?.("iLamp"); if (a) most = Math.max(most, a.array[0]!); }); return most; };
      // broad daylight, on the brakes and in reverse: no halo on anything
      ENV.night.value = 0;
      const day = { head: 0, brake: 1, reverse: 1, drl: 1 };
      rig.lights.set(day, 1);
      expect(halos()).toBe(0);
      expect(now.flash).toBe(0);
      // flashed: half way up in a fiftieth of a second, full on in a twentieth
      rig.lights.set({ ...day, flash: 1 }, 0.02);
      expect(now.flash).toBeGreaterThan(0.3);
      rig.lights.set({ ...day, flash: 1 }, 0.03);
      expect(now.flash).toBe(1);
      // (the dipped lamps aren't on: the flash is its own)
      expect(now.head).toBe(0);
      const lit = halos();
      expect(lit).toBeGreaterThan(0);
      // the headlamps' halos alone: the same with nothing else lit
      rig.lights.set({ head: 0, brake: 0, reverse: 0, drl: 1, flash: 1 }, 1);
      expect(halos()).toBe(lit);
      if (faces() > 0) expect(faces()).toBeCloseTo(1 + MAIN_BEAM, 5);
      // (and the beams light the road and what's ahead, by day too)
      const spots = () => (scene.children.filter(o => (o as THREE.SpotLight).isSpotLight) as THREE.SpotLight[]).map(b => b.intensity);
      expect(Math.min(...spots())).toBeGreaterThan(200);
      // and off again in a twentieth of a second
      rig.lights.set(day, 0.025);
      expect(now.flash).toBeGreaterThan(0);
      expect(now.flash).toBeLessThan(1);
      rig.lights.set(day, 0.05);
      expect(now.flash).toBe(0);
      expect(Math.max(...spots())).toBe(0);
      expect(halos()).toBe(0);
      // after dark, dipped: the beams on the road; flashed, more than twice as bright and further up it
      ENV.night.value = 1;
      const dark = { head: 1, brake: 0, reverse: 0, drl: 1 };
      rig.lights.set(dark, 1);
      const beams = scene.children.filter(o => (o as THREE.SpotLight).isSpotLight) as THREE.SpotLight[];
      const dipped = beams.map(b => b.intensity), reach = beams.map(b => b.target.position.z - b.position.z), haloed = halos();
      for (const d of dipped) expect(d).toBeGreaterThan(50);
      rig.lights.set({ ...dark, flash: 1 }, 1);
      expect(now.head).toBe(1);
      beams.forEach((b, i) => {
        expect(b.intensity).toBeGreaterThan(dipped[i]! * 2);
        expect(b.target.position.z - b.position.z).toBeGreaterThan(reach[i]! + 10);
      });
      expect(halos()).toBe(haloed);
      rig.lights.set(dark, 1);
      beams.forEach((b, i) => expect(b.intensity).toBeCloseTo(dipped[i]!, 5));
      rig.dispose();
    } finally { ENV.night.value = night; }
  });

  it("a turn signal at every corner: a model's own amber lamps kept, the headlamp's or tail lamp's place where it has none", () => {
    const spot = (part: number, x: number, z: number): LampSpot => ({ p: [x, 0.9, z], dir: [0, 0, Math.sign(z)], size: 0.2, part: part as LampSpot["part"] });
    const corners = (l: readonly LampSpot[], part: number) => l.filter(s => s.part === part).map(s => `${s.p[0]},${s.p[2]}`).sort();
    // lamps and nothing amber: all four corners, each where that side's lamp is
    const bare = [spot(PART.HEAD, 0.7, 2.2), spot(PART.HEAD, -0.7, 2.2), spot(PART.TAIL, 0.68, -2.4), spot(PART.TAIL, -0.68, -2.4), spot(PART.TAIL, 0, -2.2)];
    const all = signalSpots(bare);
    expect(all.slice(0, bare.length)).toEqual(bare);
    expect(corners(all, PART.IND_L)).toEqual(["0.68,-2.4", "0.7,2.2"]);
    expect(corners(all, PART.IND_R)).toEqual(["-0.68,-2.4", "-0.7,2.2"]);
    for (const s of all.slice(bare.length)) { expect(s.size).toBe(0.06); expect(s.dir).toEqual([0, 0, Math.sign(s.p[2])]); }
    // its own at the front and on the mirrors: only the back is added (a mirror's repeater isn't an end)
    const front = [...bare, spot(PART.IND_L, 0.8, 2.1), spot(PART.IND_R, -0.8, 2.1), spot(PART.IND_L, 1.1, 0.6), spot(PART.IND_R, -1.1, 0.6)];
    const more = signalSpots(front);
    expect(more).toHaveLength(front.length + 2);
    expect(corners(more, PART.IND_L)).toEqual(["0.68,-2.4", "0.8,2.1", "1.1,0.6"]);
    // all its own: nothing added; no tail lamps, the brake lamps'; nothing to borrow, nothing made up
    const whole = [...front, spot(PART.IND_L, 0.7, -2.4), spot(PART.IND_R, -0.7, -2.4)];
    expect(signalSpots(whole)).toEqual(whole);
    expect(corners(signalSpots([spot(PART.BRAKE, 0.6, -2), spot(PART.BRAKE, -0.6, -2)]), PART.IND_R)).toEqual(["-0.6,-2"]);
    expect(signalSpots([])).toEqual([]);
    expect(signalSpots([spot(PART.TAIL, 0, -2.2)])).toHaveLength(1);
  });

  it("a signal shows on a car whose model has no amber lamps (the Maybach), behind and ahead, by night and by day", () => {
    const night = ENV.night.value, time = ENV.time.value;
    try {
      const scene = new THREE.Scene(), rig = buildRig(vehicleKind("maybach"), 0);
      scene.add(rig.root);
      const amber = (): { x: number; z: number; k: number }[] => {
        const g = rig.root.getObjectByName("lamp glow") as THREE.InstancedMesh | undefined, out: { x: number; z: number; k: number }[] = [];
        if (!g) return out;
        const p = g.geometry.getAttribute("iPos"), c = g.geometry.getAttribute("iCol");
        for (let i = 0; i < g.count; i++) if (c.getX(i) > 0 && c.getY(i) / c.getX(i) > 0.3 && c.getZ(i) / c.getX(i) < 0.3) out.push({ x: p.getX(i), z: p.getZ(i), k: c.getX(i) });
        return out;
      };
      // (the blink at its brightest, and at its darkest)
      const blink = (lit: boolean) => { for (let i = 0; i < 400 && (lit ? Math.sin(ENV.time.value * 9.4) < 0.95 : Math.sin(ENV.time.value * 9.4) > -0.95); i++) ENV.time.value += 0.005; };
      for (const dark of [1, 0]) {
        ENV.night.value = dark;
        const base = { head: dark, brake: 0, reverse: 0, drl: 1 };
        blink(true);
        rig.lights.set(base, 1);
        expect(amber()).toHaveLength(0);
        // left: the two corners on the left (+x), one ahead and one behind
        rig.lights.set({ ...base, indicator: 1 }, 1);
        let lit = amber();
        expect(lit.map(l => Math.sign(l.x))).toEqual([1, 1]);
        expect(lit.map(l => Math.sign(l.z)).sort()).toEqual([-1, 1]);
        // (bright by night, and still plain by day)
        for (const l of lit) expect(l.k).toBeGreaterThan(dark ? 0.7 : 0.3);
        rig.lights.set({ ...base, indicator: -1 }, 1);
        lit = amber();
        expect(lit.map(l => Math.sign(l.x))).toEqual([-1, -1]);
        rig.lights.set({ ...base, indicator: 2 }, 1);
        expect(amber()).toHaveLength(4);
        // out between flashes, and gone with the signal
        blink(false);
        rig.lights.set({ ...base, indicator: 2 }, 1);
        expect(amber()).toHaveLength(0);
        blink(true);
        rig.lights.set(base, 1);
        expect(amber()).toHaveLength(0);
      }
      rig.dispose();
    } finally { ENV.night.value = night; ENV.time.value = time; }
  });

});

describe("the traffic's lamps", () => {
  it("light per vehicle: brake lamps while held up, headlamps after dark, halos only then (but for a turn signal, seen by day too)", async () => {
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
      // (3: both sides at once, their hazard lights)
      expect([0, 1, 2, 3]).toContain(w);
    }
    expect(l.some(([, b]) => b > 0.99)).toBe(true);
    expect(scene.children.some(o => o.name === "lamp glow" && (o as THREE.InstancedMesh).count > l.filter(([, , , w]) => w !== 1).length * 3)).toBe(false);
    ENV.night.value = 1;
    for (let i = 0; i < 30; i++) t.update(1 / 30, focus);
    l = lamps();
    expect(l.every(([h]) => h > 0.99)).toBe(true);
    expect(scene.children.some(o => o.name === "lamp glow")).toBe(true);
    ENV.night.value = 0;
    t.dispose();
    expect(scene.children).toHaveLength(0);
  });

  it("a turn signal is seen by day: amber halos on whoever's signalling, front and back, and on nobody else", async () => {
    const { Traffic } = await import("../src/world/traffic/Traffic");
    const { ENV } = await import("../src/world/env/shared");
    const { blinkAt } = await import("../src/world/traffic/carGlow");
    const road = { pts: [[0, -700], [0, 700]] as [number, number][], width: 21, lanes: 3, oneWay: false, kind: "main" as const, speed: 16 };
    const scene = new THREE.Scene(), t = new Traffic(scene, [road], { max: 60, seed: 3 }), focus = new THREE.Vector3(30, 0, 0);
    const time = ENV.time.value, night = ENV.night.value;
    ENV.night.value = 0;
    try {
      let seen = 0;
      // (a minute, and on until enough have signalled: when they do is chance)
      for (let i = 0; i < 1800 || (seen <= 60 && i < 18000); i++) {
        ENV.time.value += 1 / 30;
        t.update(1 / 30, focus);
        const all = t.near(focus.x, focus.z, 900), cars = all.filter(c => c.ind !== 0);
        // (somebody flashing their headlamps, or with both sides going, has more lamps lit: another time)
        if (all.some(c => c.flash > 0 || c.ind === 2)) continue;
        const m = scene.children.find(o => o.name === "lamp glow") as THREE.InstancedMesh | undefined, n = m?.count ?? 0;
        const blink = blinkAt(ENV.time.value);
        if (blink === 0 || !cars.length) { expect(n).toBe(0); continue; }
        if (blink < 0.05) continue;
        // (a corner each at the front and the back, and a mirror's repeater on some)
        expect(n).toBeGreaterThanOrEqual(cars.length * 2);
        expect(n).toBeLessThanOrEqual(cars.length * 4);
        const c = m!.geometry.getAttribute("iCol");
        for (let k = 0; k < n; k++) { expect(c.getX(k)).toBeGreaterThan(c.getY(k) * 1.5); expect(c.getY(k)).toBeGreaterThan(c.getZ(k) * 3); }
        seen++;
      }
      expect(seen).toBeGreaterThan(60);
    } finally { ENV.time.value = time; ENV.night.value = night; t.dispose(); }
  });
});
