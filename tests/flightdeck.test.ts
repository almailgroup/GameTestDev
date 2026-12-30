import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { InnerView } from "../src/engine/core/innerView";
import { Character } from "../src/engine/character/Character";
import { playerBody } from "../src/engine/character/people/player";
import { Captain } from "../src/playground/fly/Captain";
import { Displays, SCREENS, SHEET, type Told } from "../src/playground/fly/Displays";
import { FlightDeck, yokeWheel } from "../src/playground/fly/FlightDeck";
import { DECKS, FACES } from "../src/playground/fly/Panels";
import { ENV } from "../src/world/env/shared";
import { PlaneCams, type Flown } from "../src/playground/fly/PlaneCams";
import { kitAssets } from "./helpers/kitPerson";

/* The view from the captain's seat: their body sat in it, hands on what's there; and the eyes that look out over them. */

const place = (c: Character, bone: string, to: THREE.Object3D) => to.worldToLocal(c.bone(bone)!.getWorldPosition(new THREE.Vector3()));
/** a flight deck with nothing but the captain's yoke, somewhere on the map */
function deck(at: THREE.Vector3) {
  const group = new THREE.Group(), column = new THREE.Group(), wheel = new THREE.Mesh(yokeWheel());
  group.position.copy(at); group.rotation.set(-0.1, 1.1, 0.2, "YXZ"); column.position.set(0.53, -1.19, 0.55); wheel.position.set(0, 0.765, -0.118); column.add(wheel); group.add(column); group.updateMatrixWorld(true);
  return { group, column, wheel };
}

describe("the captain", () => {
  it("sits at the yoke with both hands on its horns, however it's turned, and goes to the throttles and back", async () => {
    let clock = 0; vi.spyOn(performance, "now").mockImplementation(() => clock);
    const assets = await kitAssets();
    for (const dress of ["dishdasha", "teeJeans"] as const) {
      const c = new Character(assets, playerBody(dress, 1459, true)); c.finest = 0; c.showDetail(0);
      const { group, column, wheel } = deck(new THREE.Vector3(1135, 33, 17301)), captain = new Captain(wheel), knob = new THREE.Vector3(0.01, -0.53, 0.28);
      const fly = (s: number, working: boolean) => { for (let i = 0; i < s * 60; i++) { clock += 1000 / 60; captain.update(1 / 60, c, group, knob, working, 1 / 60); c.root.updateMatrixWorld(true); } };
      for (const [roll, pull] of [[0, 0], [0.9, -0.1], [-0.9, 0.12]] as const) {
        wheel.rotation.z = roll; column.rotation.x = pull; group.updateMatrixWorld(true); fly(1.5, false);
        // the eyes where the windows were made for, sat upright; and however far they stretch, never out of the seat
        const head = place(c, "Head", group), hip = place(c, "pelvis", group), off = Math.hypot(head.x - 0.53, head.y + 0.085, head.z + 0.115);
        expect(off, `${dress} ${roll} ${head.toArray().map(v => v.toFixed(3))}`).toBeLessThan(roll ? 0.13 : 0.03); expect(Math.abs(hip.z - 0.19)).toBeLessThan(0.05);
        for (const [side, s] of [["l", 1], ["r", -1]] as const) {
          // (the fingers' middles round the horn: within a finger and half the horn of its middle)
          const f = place(c, `middle_02_${side}`, wheel), palm = place(c, `middle_01_${side}`, wheel), horn = new THREE.Vector3(0.181 * s, 0.03, -0.008);
          expect(Math.hypot(f.x - horn.x, f.z - horn.z), `${dress} ${roll} ${side} ${f.toArray().map(v => v.toFixed(3))}`).toBeLessThan(0.05);
          expect(palm.distanceTo(horn)).toBeLessThan(0.075); expect(Math.abs(f.y - horn.y)).toBeLessThan(0.05);
        }
      }
      wheel.rotation.z = column.rotation.x = 0; fly(2, true);
      expect(place(c, "middle_01_r", group).distanceTo(knob)).toBeLessThan(0.09); expect(place(c, "middle_01_l", wheel).distanceTo(new THREE.Vector3(0.181, 0.03, -0.008))).toBeLessThan(0.075);
      fly(2, false); expect(place(c, "middle_01_r", wheel).distanceTo(new THREE.Vector3(-0.181, 0.03, -0.008))).toBeLessThan(0.075);
      captain.leave();
    }
  }, 120000);

  it("is drawn from bones told by the flight deck, not by the map: single precision sixty kilometres out doesn't shake the hands", async () => {
    const c = new Character(await kitAssets(), playerBody("dishdasha", 1459, true)); c.finest = 0; c.showDetail(0);
    const { group, wheel } = deck(new THREE.Vector3(-61234.567, 2345.678, 88012.345)), captain = new Captain(wheel);
    for (let i = 0; i < 30; i++) captain.update(1 / 60, c, group, new THREE.Vector3(0.01, -0.53, 0.28), false, 1 / 60);
    c.root.updateMatrixWorld(true);
    const m = c.drawnAs!, sk = m.skeleton, cam = new THREE.PerspectiveCamera(68, 1.6, 0.6, 5000); sk.update();
    const gl = { info: { render: { frame: 7 } }, getContext: () => ({ depthRange: () => {} }) } as unknown as THREE.WebGLRenderer, i = sk.bones.indexOf(c.bone("hand_l") as THREE.Bone), v = new THREE.Vector3(), f = Math.fround;
    // (where the graphics card puts the wrist: bone, then back into the mesh, each number rounded as it does)
    const wrist = () => { const rest = new THREE.Vector3().setFromMatrixPosition(sk.boneInverses[i]!.clone().invert()), b = sk.boneMatrices!, t = m.bindMatrixInverse.elements, by = (e: ArrayLike<number>, o: number, p: THREE.Vector3) => { const [x, y, z] = p.toArray(); return new THREE.Vector3(...([0, 1, 2].map(k => f(f(f(f(e[o + k]!) * f(x)) + f(f(e[o + 4 + k]!) * f(y))) + f(f(f(e[o + 8 + k]!) * f(z)) + f(e[o + 12 + k]!)))) as [number, number, number])); }; return by(t, 0, by(b, i * 16, rest)); };
    const want = m.worldToLocal(c.bone("hand_l")!.getWorldPosition(v)).clone(), was = m.bindMatrixInverse.clone(), before = wrist().distanceTo(want);
    m.onBeforeRender(gl, null!, cam, m.geometry, m.material as THREE.Material, null!);
    const after = wrist().distanceTo(want); m.onAfterRender(gl, null!, cam, m.geometry, m.material as THREE.Material, null!);
    expect(before).toBeGreaterThan(0.0005); expect(after).toBeLessThan(0.00001); expect(m.bindMatrixInverse.equals(was)).toBe(true);
  }, 60000);
});

describe("the eyes on the flight deck", () => {
  const flown = (o: Partial<Flown> = {}): Flown => ({ at: new THREE.Vector3(0, 500, 0), rot: new THREE.Quaternion(), yaw: 0, path: 0, roll: 0, speed: 120, vel: new THREE.Vector3(0, 0, 120), onGround: false, push: 0, g: 1, rough: 0, dt: 1 / 60, ...o });
  const eyes = (f: Flown) => { const c = new PlaneCams(); c.set("cockpit"); const go = (s: number, x = 0) => { for (let i = 0; i < s * 60; i++) { if (x) c.turn(x, 0, 0); c.update(1 / 60, f, () => 0); } }; go(0.1); return { c, go, ahead: () => new THREE.Vector3(0, 0, -1).applyQuaternion(c.quat) }; };
  it("looks out along the nose, and the horizon rolls the right way round it", () => {
    const { ahead } = eyes(flown()); expect(ahead().z).toBeGreaterThan(0.95);
    // (right wing down: in the picture the right of the horizon stands higher than its left)
    const roll = 0.5, r = eyes(flown({ rot: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, roll, "YXZ")), roll })), right = new THREE.Vector3(1, 0, 0).applyQuaternion(r.c.quat);
    expect(right.y).toBeLessThan(-0.4);
  });
  it("follows the stick for as long as it's held, comes home in flight once it's let go, and on the stand stays where it was turned", () => {
    const air = eyes(flown()); air.go(1, 0.02); const x = air.ahead().x; expect(x).toBeLessThan(-0.6); air.go(0.5, 0.0001); expect(air.ahead().x).toBeCloseTo(x, 1);
    air.go(5); expect(Math.abs(air.ahead().x)).toBeLessThan(0.05); const y = air.ahead().clone(); air.go(2); expect(air.ahead().distanceTo(y)).toBeLessThan(0.01);
    const still = eyes(flown({ speed: 0, onGround: true })); still.go(1, 0.02); const s = still.ahead().clone(); still.go(5); expect(still.ahead().distanceTo(s)).toBeLessThan(0.001);
  });
});

describe("what's right round the eye", () => {
  it("is drawn over the finished world, from the same eye, with the depth wiped and its own near end; and everything's as it was after", () => {
    const scene = new THREE.Scene(), sun = new THREE.DirectionalLight("#fff", 2.5), sky = new THREE.HemisphereLight("#fff", "#888", 1.1), house = new THREE.Mesh(), body = new THREE.Group(), deck = new THREE.Group(), inner = new InnerView();
    sun.castShadow = true; scene.add(sky, sun, house, body); scene.fog = new THREE.FogExp2(0xffffff, 0.1); inner.things.push(deck); inner.hidden.push(body); inner.sun = 0.2; inner.sky = 0.5;
    const camera = new THREE.PerspectiveCamera(71, 2.1, 6, 19000); camera.position.set(-61234, 900, 8012); camera.rotation.set(0.1, 2, 0.3); camera.updateMatrixWorld(true);
    const did: string[] = []; let seen: { list: THREE.Object3D[]; light: number[]; eye: THREE.PerspectiveCamera; auto: boolean; shadows: boolean; fog: unknown } | null = null;
    const gl = { autoClear: true, shadowMap: { autoUpdate: true, needsUpdate: true }, clearDepth: () => did.push("wipe"), render: (s: THREE.Scene, eye: THREE.PerspectiveCamera) => { did.push("draw"); seen = { list: [...s.children], light: [sky.intensity, sun.intensity], eye, auto: gl.autoClear, shadows: gl.shadowMap.autoUpdate || gl.shadowMap.needsUpdate, fog: s.fog }; expect(s.background).toBeNull(); expect(body.visible).toBe(true); } };
    inner.before(); expect(body.visible).toBe(false);
    inner.draw(gl as unknown as THREE.WebGLRenderer, scene, camera);
    expect(did).toEqual(["wipe", "draw"]); const s = seen!;
    expect(s.list).toEqual([sky, sun, deck, body]); expect(s.light[0]).toBeCloseTo(0.55); expect(s.light[1]).toBeCloseTo(0.5); expect(s.auto || s.shadows).toBe(false); expect(s.fog).toBe(scene.fog);
    expect([s.eye.near, s.eye.fov, s.eye.aspect]).toEqual([0.04, 71, 2.1]); expect(s.eye.position.distanceTo(camera.position)).toBeLessThan(1e-6); expect(s.eye.quaternion.angleTo(camera.quaternion)).toBeLessThan(1e-6);
    expect([sky.intensity, sun.intensity, gl.autoClear, gl.shadowMap.autoUpdate, gl.shadowMap.needsUpdate]).toEqual([1.1, 2.5, true, true, true]); expect([deck.parent, body.parent, sun.parent]).toEqual([null, scene, scene]); expect(camera.near).toBe(6);
  });
});

describe("the flight deck itself", () => {
  /** a page to draw on that only takes notes of what's written on it */
  const paper = () => {
    const wrote: string[] = [];
    const g = new Proxy({ fillText: (t: string) => { wrote.push(t); }, measureText: (t: string) => ({ width: t.length * 6 }), createLinearGradient: () => ({ addColorStop: () => {} }), createRadialGradient: () => ({ addColorStop: () => {} }), createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) } as Record<string, unknown>, { get: (o, k) => o[k as string] ?? (() => {}), set: () => true });
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => g }) }); return wrote;
  };
  const told = (o: Partial<Told> = {}): Told => ({ hour: 12, pitch: 0, roll: 0, heading: 330, track: 330, cas: 75, tas: 75, mach: 0.2, height: 300, above: 250, climb: 0, engines: [0.4, 0.4, 0.4, 0.4], lever: 0.4, reverse: false, gear: 1, flapDeg: 15, spoilers: 0, slow: 60, fast: 170, want: null, unit: "kmh", x: 0, z: 0, wind: { x: 0, z: 0 }, pilot: "", hold: null, guide: null, ...o } as Told);
  const tris = (d: FlightDeck) => { let t = 0, n = 0; d.group.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { t += (m.geometry.index?.count ?? m.geometry.getAttribute("position").count) / 3; n++; } }); return { t, n }; };
  const make = (kind: (typeof DECKS)[keyof typeof DECKS], lite = false) => new FlightDeck(new Displays([], { heightAt: () => 5, x0: -1000, z0: -1000, x1: 1000, z1: 1000 }, { engines: kind.engines, fine: 1 }), kind, lite);

  it("has a throttle for each engine, a yoke or a stick, everything named, and few drawings; a phone's is lighter", () => {
    const wrote = paper();
    for (const kind of Object.values(DECKS)) {
      const d = make(kind), full = tris(d), lite = tris(make(kind, true));
      expect(full.n).toBeLessThan(24); expect(full.t).toBeLessThan(70000); expect(lite.t).toBeLessThan(full.t * 0.6);
      d.group.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { const p = m.geometry.getAttribute("position").array; expect(p.every(Number.isFinite)).toBe(true); } });
    }
    for (const t of ["GEAR", "FLAP", "SPOILERS", "FUEL", "ELECTRIC", "FIRE", "LIGHTS", "HYDRAULIC"]) expect(wrote).toContain(t);
    vi.unstubAllGlobals();
  }, 60000);

  it("moves its levers with the plane's: throttles, reverse, flaps, spoilers, gear and yoke; and its lamps come up at dusk", () => {
    paper(); const d = make(DECKS.dc10), at = () => { d.group.updateMatrixWorld(true); const m = new Map<string, number[]>(); d.group.children.forEach((c, i) => c.traverse(o => m.set(`${i}/${o.id}`, [o.rotation.x, o.rotation.z]))); return m; };
    const run = (o: Partial<Told>, h: Partial<Parameters<FlightDeck["update"]>[5]> = {}) => { for (let i = 0; i < 120; i++) d.update(1 / 60, new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(), told(o), { pitch: 0, roll: 0, flaps: 0, gearDown: true, trim: 0, ...h }); return at(); };
    const moved = (a: Map<string, number[]>, b: Map<string, number[]>) => [...a].filter(([k, v]) => v.some((x, i) => Math.abs(x - b.get(k)![i]!) > 0.05)).length, rest = run({});
    expect(moved(rest, run({ lever: 1 }))).toBe(3); expect(moved(rest, run({}))).toBe(0); expect(moved(rest, run({ reverse: true }))).toBeGreaterThanOrEqual(3); run({});
    expect(moved(rest, run({}, { flaps: 1 }))).toBe(1); run({}); expect(moved(rest, run({ spoilers: 1 }))).toBe(1); run({}); expect(moved(rest, run({}, { gearDown: false }))).toBe(1); run({});
    expect(moved(rest, run({}, { roll: 0.6, pitch: 0.8 }))).toBe(4); run({}); expect(moved(rest, run({}, { trim: 0.5 }))).toBe(2);
    let glow = -1; const solid = d.group.children.find(o => (o as THREE.Mesh).isMesh) as THREE.Mesh, u = (solid.material as THREE.ShaderMaterial).uniforms, night = ENV.night.value;
    for (const n of [0, 0.2, 0.4, 1]) { ENV.night.value = n; run({}); expect(u.uGlow!.value).toBeGreaterThan(glow); glow = u.uGlow!.value as number; } expect(glow).toBe(1); ENV.night.value = night;
    vi.unstubAllGlobals();
  }, 60000);

  it("shows each screen a piece of the picture that's its own shape, and none of the pieces lie over another", () => {
    for (const f of FACES) expect(f.part[2] / f.part[3] / (f.w / f.h)).toBeCloseTo(1, 1);
    const all = Object.values(SCREENS); for (const a of all) { expect(a[0] + a[2]).toBeLessThanOrEqual(SHEET.w); expect(a[1] + a[3]).toBeLessThanOrEqual(SHEET.h); for (const b of all) if (a !== b) expect(a[0] + a[2] <= b[0] || b[0] + b[2] <= a[0] || a[1] + a[3] <= b[1] || b[1] + b[3] <= a[1]).toBe(true); }
    // (nor does one stand in front of another on the panel)
    for (const a of FACES) for (const b of FACES) if (a !== b) expect(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || Math.abs(a.y - b.y) >= (a.h + b.h) / 2).toBe(true);
  });
});
