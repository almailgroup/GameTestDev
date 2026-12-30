import * as THREE from "three";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ABOUT, NEARBY, readAbout, writeCars, writePeople } from "../src/playground/online/nearby";
import { OnlineSession } from "../src/playground/online/session";
import { MODE } from "../src/playground/online/wire";
import { SharedLife, type LeftCar } from "../src/world/real/sharedLife";
import { Traffic, type MateCar, type Seen } from "../src/world/traffic/Traffic";
import type { Road } from "../src/world/traffic/roads";
import { VEHICLES } from "../src/world/traffic/vehicles";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { driveSpec } from "../src/engine/vehicle/specs";
import { Vehicle } from "../src/engine/vehicle/Vehicle";
import { useModelCars } from "./helpers/modelCars";
import { seeded, street } from "./helpers/puppets";
import { realPlace, realTiles, type RealPlace } from "./helpers/realplace";
// @ts-expect-error (plain JavaScript: the server's own)
import { Session } from "../server/session.mjs";

beforeAll(async () => { await useModelCars(); });
const real = Date.now; afterEach(() => { Date.now = real; vi.restoreAllMocks(); });
const settle = () => new Promise(r => setTimeout(r, 0));
const main: Road[] = [{ pts: [[0, -900], [0, 0]], width: 14, lanes: 2, oneWay: false, kind: "main", speed: 14 }, { pts: [[0, 0], [0, 900]], width: 14, lanes: 2, oneWay: false, kind: "main", speed: 14 }, { pts: [[-600, 0], [0, 0]], width: 14, lanes: 2, oneWay: false, kind: "main", speed: 14 }, { pts: [[0, 0], [600, 0]], width: 14, lanes: 2, oneWay: false, kind: "main", speed: 14 }];

/** players' worlds, on the real session, each with its own line and frame rate */
function party(people = 0, place: RealPlace | null = null) {
  const server = new Session(); let t = 1_800_000_000_000; Date.now = () => t; const post: { at: number; n: number; run: () => void }[] = []; let n = 0, tick = 0;
  const later = (ms: number, run: () => void) => { post.push({ at: t + ms, n: n++, run }); }, all: { asleep: boolean; next: number; frame: number; step(): void }[] = [];
  const make = (name: string, lag: number, frame: number, x: number, z: number, seed: number, world?: PhysicsWorld, moved?: (dt: number) => void) => {
    const line = { binaryType: "", readyState: 1, bufferedAmount: 0, onopen: null as null | (() => void), onmessage: null as null | ((e: { data: unknown }) => void), onclose: null as null | ((e: { code: number }) => void), onerror: null, close() { this.readyState = 3; server.leave(me); this.onclose?.({ code: 1000 }); },
      send: (d: string | ArrayBuffer) => later(lag, () => {
        if (typeof d !== "string") { p.bytes += (d as ArrayBuffer).byteLength; const b = Buffer.from(d as ArrayBuffer); if (b[0] === NEARBY) server.nearby(me, b); else server.moved(me, b); return; }
        const m = JSON.parse(d); if (m.t === "join") me = server.join({ send: (s: unknown) => { const v = typeof s === "string" ? s : new Uint8Array(s as Uint8Array).slice().buffer; later(lag, () => line.onmessage?.({ data: v })); }, close: () => {} }, { user: name, name });
        else if (m.t === "do") { expect(JSON.stringify(m.what).length).toBeLessThanOrEqual(1200); server.did(me, m.what, m.near); } else if (m.t === "ping") server.pinged?.(me, m);
      }) }; let me: unknown = null;
    const session = new OnlineSession({ address: "", pass: async () => "p", look: () => "", say: () => {}, line: () => line as never, now: () => t });
    const traffic = new Traffic(new THREE.Scene(), main, { seed: 965, max: 40, ...(world ? { world } : {}) }), you = new THREE.Vector3(x, place ? place.floor(x, z) : 0, z), cam = new THREE.PerspectiveCamera(60, 1.6, 0.1, 6000); traffic.afoot = false;
    const s = people ? street(people, { foot: place!.foot, floor: place!.floor, paved: place!.paved, sense: place!.sense }, seed, you) : null; if (s && place) { place.fill(s.life); s.crowd.whereAt = () => ({ place: "street", hour: 18 }); } let at = 0; const driving: MateCar[] = [];
    const cars: LeftCar[] = [], put: LeftCar[] = []; let driven: number | null = null; const gone: string[] = [];
    const others = { driving, get places() { return [...session.mates.values()].flatMap(m => { const q = m.track.at(t); return q ? [{ id: m.id, x: q.x, y: q.y, z: q.z, mode: MODE.foot }] : []; }); } };
    const shared = new SharedLife({ session, others, traffic, phone: false, crowd: s?.crowd ?? null, life: s?.life ?? null, clips: ["M_Neutral_Stand_Idle_Loop"], goneFrom: (gx, gz) => { gone.push(`${gx} ${gz}`); },
      cars: { left: () => cars, put: c => { put.push(c); return 1000 + put.length; }, take: id => { put.splice(id - 1001, 1); }, driven: () => driven } }, seeded(seed));
    const p = { name, session, traffic, shared, s, you, cars, put, gone, bytes: 0, asleep: false, next: 0, frame, set driven(v: number | null) { driven = v; }, get slots() { return (traffic as unknown as { cars: Inner[] }).cars; }, leave: () => session.leave(), step() {
      const dt = Math.min(0.1, at ? (t - at) / 1000 : frame / 1000); at = t; cam.position.set(you.x, 3, you.z - 4);
      session.update(() => ({ mode: 0, lamps: 0, steer: 0, variant: 0, x: you.x, y: 0, z: you.z, q: [0, 0, 0, 1], v: [0, 0, 0], at: 0, what: 0, clock: 0 }));
      shared.update(dt, you); s?.step(dt, 18); traffic.obstacles.length = 0; shared.warn(traffic.obstacles); if (world) { moved?.(dt); world.step(dt); } traffic.update(dt, you, cam);
    } }; setTimeout(() => line.onopen?.(), 0); all.push(p); return p;
  };
  const run = async (secs: number, each?: () => void) => { for (const end = t + secs * 1000; t < end;) { t += 8; if (t >= tick) { tick = t + 66; server.step(); } post.sort((a, b) => a.at - b.at || a.n - b.n); while (post.length && post[0]!.at <= t) post.shift()!.run(); for (const p of all) if (!p.asleep && t >= p.next) { p.next = t + p.frame; p.step(); each?.(); } if (Math.random() < 0.02) await settle(); } };
  return { make, run, server };
}
interface Inner { alive: boolean; uid: number; owner: number; x: number; y: number; z: number; hx: number; hz: number; v: number; kind: { name: string }; variant: number; path: { cars: Inner[] } | null; mate: boolean; tip: boolean; wreck: unknown; solid: number }
type P = ReturnType<ReturnType<typeof party>["make"]>;
const on = (p: P): Map<number, Inner> => new Map(p.slots.filter(c => c.alive && !c.mate).map(c => [c.uid, c]));
/** those near `p`, that the other has too; how far apart the two have them */
function compare(a: P, b: P, r = 200) {
  const A = on(a), B = on(b), near = (c: Inner) => Math.hypot(c.x - a.you.x, c.z - a.you.z) < r; const mine = [...A.values()].filter(near), both = mine.filter(c => B.has(c.uid));
  return { n: mine.length, both: both.length, only: mine.length - both.length + [...B.values()].filter(c => near(c) && !A.has(c.uid)).length, off: both.map(c => { const o = B.get(c.uid)!; return Math.hypot(c.x - o.x, c.z - o.z) / Math.max(3, c.v); }), kinds: both.every(c => { const o = B.get(c.uid)!; return o.kind.name === c.kind.name && o.variant === c.variant; }) };
}

describe("the street round players who're near each other", () => {
  it("what's told of cars and people comes back as it was; anything else is thrown out", () => {
    const at = { x: 40_000, y: 12, z: -31_000 }, kind = VEHICLES[2]!, q = { x: 0.1, y: 0.7, z: 0, w: Math.sqrt(1 - 0.5) }, car = { uid: 4_000_000_001 % 0xf0000000, kind, variant: 1, x: 40_123.4, y: 13.2, z: -31_222.6, yaw: -2.2, speed: 21.37, slope: -0.04, braking: true, ind: -1, flash: true, aboard: 3, wreck: null };
    const wrap = (b: ArrayBuffer) => { const u = new Uint8Array(b), o = new Uint8Array(u.length + 1); o[0] = NEARBY; o[1] = 7; o.set(u.subarray(1), 2); return o.buffer; }, clock = 1_800_000_123_456;
    const got = readAbout(wrap(writeCars(clock, at, [car, { ...car, uid: 5, wreck: q }])), clock + 80)!; expect(got.from).toBe(7); expect(got.about.t * 1000).toBeCloseTo(clock, 0); const c = got.about.cars[0]!;
    expect(c.x).toBeCloseTo(car.x, 1); expect(c.z).toBeCloseTo(car.z, 1); expect(c.yaw).toBeCloseTo(car.yaw, 3); expect(c.speed).toBeCloseTo(car.speed, 2); expect([c.uid, c.kind, c.variant, c.braking, c.ind, c.flash, c.aboard, c.wreck]).toEqual([car.uid, kind, 1, true, -1, true, 3, null]); expect(got.about.cars[1]!.wreck!.y).toBeCloseTo(q.y / Math.hypot(q.x, q.y, q.w), 2);
    const man = { gid: 77, x: 40_010.25, y: 12, z: -31_004.5, yaw: 1.5, v: 1.4, clip: 0xdeadbeef, at: 2.345, stride: 0.9, bits: 5 }, m = readAbout(wrap(writePeople(clock, at, [man])), clock)!.about.people[0]!; expect(m.x).toBeCloseTo(man.x, 1); expect(m.at).toBeCloseTo(man.at, 2); expect([m.gid, m.clip, m.bits]).toEqual([77, 0xdeadbeef, 5]);
    // (never the length a player's state is known by; nothing over what the server lets through)
    for (let k = 0; k < 400; k++) { const l = writeCars(clock, at, Array.from({ length: k }, () => car)).byteLength; expect(l).not.toBe(40); expect(l).toBeLessThanOrEqual(6000); }
    const r = seeded(3); for (let k = 0; k < 4000; k++) { const b = new Uint8Array(1 + Math.floor(r() * 90)); for (let i = 0; i < b.length; i++) b[i] = r() * 256; b[0] = NEARBY; if (b.length > 2) b[2] = k % 2 ? ABOUT.cars : ABOUT.people; const a = readAbout(b.buffer, clock); for (const v of a?.about.cars ?? []) expect([v.x, v.y, v.z, v.yaw, v.speed].every(Number.isFinite)).toBe(true); }
  });

  it("they've the same cars, near where the other has them, on a slow line and a slow computer; and the same lights", async () => {
    const { make, run } = party(), a = make("a", 20, 16, 0, -60, 1), b = make("b", 80, 40, 12, -20, 2); await settle(); await run(25);
    const seen: ReturnType<typeof compare>[] = []; let worst = 0; const was = new Map<number, { x: number; z: number; owner: number }>();
    await run(40, () => { for (const c of on(b).values()) { const w = was.get(c.uid); if (w && c.owner && w.owner === c.owner) worst = Math.max(worst, Math.hypot(c.x - w.x, c.z - w.z)); was.set(c.uid, { x: c.x, z: c.z, owner: c.owner }); } if (Math.random() < 0.02) seen.push(compare(a, b)); });
    expect(seen.length).toBeGreaterThan(5); expect(Math.max(...seen.map(s => s.both))).toBeGreaterThan(5); expect(seen.reduce((n, s) => n + s.only, 0) / seen.reduce((n, s) => n + s.both, 0)).toBeLessThan(0.1); expect(seen.every(s => s.kinds)).toBe(true);
    // (a moment late: less than half a second's way)
    const off = seen.flatMap(s => s.off).sort((p, q) => p - q); expect(off[Math.floor(off.length * 0.95)]!).toBeLessThan(0.55); expect(worst).toBeLessThan(2.5);
    // (both have some of their own, and the others' are on their roads for those behind)
    const B = [...on(b).values()], theirs = B.filter(c => c.owner); expect(theirs.length).toBeGreaterThan(3); expect(theirs.filter(c => c.path?.cars.includes(c)).length / theirs.length).toBeGreaterThan(0.6);
    expect((a.traffic as unknown as { lights: number }).lights).toBeGreaterThan((b.traffic as unknown as { lights: number }).lights - 0.15);
    expect(a.bytes / 65).toBeLessThan(12_000);
  }, 120_000);

  it("a car taken is gone for the other; garbage changes nothing", async () => {
    const { make, run } = party(), a = make("a", 20, 16, 0, -60, 3), b = make("b", 50, 16, 8, -40, 4); await settle(); await run(25);
    const c = [...on(b).values()].find(v => v.owner)!; expect(c).toBeDefined(); const uid = c.uid; b.traffic.release(uid); await run(3); expect(on(a).has(uid)).toBe(false); expect(on(b).has(uid)).toBe(false);
    const n = on(a).size; for (const w of [{ k: "car mine", uid: -1 }, { k: "car give", uids: "x", to: 1 }, { k: "car gone" }, { k: "car hoot", x: 1e99, z: NaN }, { k: "folk is", of: [[1, 2, 3, null], 5] }, { k: "park left", tag: "9:9", name: "nope" }, { k: "park took", at: [[NaN, 1], 3] }]) b.session.do(w as never); await run(1); expect(Math.abs(on(a).size - n)).toBeLessThan(5);
  }, 120_000);

  it("one of theirs that you crash with is crashed for both, in the same place, and lies the same way", async () => {
    const world = await PhysicsWorld.create(); world.addBox({ x: 2000, y: 2, z: 2000 }, { x: 0, y: -1, z: 0 }, { friction: 0.8 });
    // (yours stands across the lanes going north, and nobody's told of it)
    const suv = new Vehicle(world, driveSpec("suv"), { x: -4, y: 0.3, z: -200 }, 1.4), { make, run } = party(), a = make("a", 20, 16, 4, -215, 3), b = make("b", 50, 16, -26, -180, 4, world, () => suv.input({ forward: 0, right: 0, brake: 1, handBrake: 1 })); await settle();
    const was = new Set<number>(); let hit = 0; const owners = new Map<number, number>(); b.traffic.onCrash = e => { if (owners.get(e.uid) === 1) hit ||= e.uid; }; a.traffic.onCrash = e => { was.add(e.uid); };
    for (let i = 0; i < 90 && !hit; i++) { await run(1, () => { if (!hit) for (const c of on(b).values()) owners.set(c.uid, c.owner); }); } expect(hit).toBeGreaterThan(0); await run(3);
    const A = on(a).get(hit)!, B = on(b).get(hit)!; expect(was.has(hit)).toBe(true); expect(A.owner).toBe(2); expect(B.owner).toBe(0); expect(A.tip).toBe(true); expect(Math.hypot(A.x - B.x, A.z - B.z)).toBeLessThan(0.3); suv.dispose(); a.traffic.dispose(); b.traffic.dispose(); world.dispose();
  }, 120_000);

  it("somebody leaves, or their game's paused: their cars go on in the other's, without a jump", async () => {
    const { make, run } = party(), a = make("a", 20, 16, 0, -60, 5), b = make("b", 30, 16, 6, -50, 6); await settle(); await run(25);
    const theirs = [...on(b).values()].filter(c => c.owner).map(c => c.uid); expect(theirs.length).toBeGreaterThan(2); const was = new Map<number, [number, number]>(); let jump = 0; const watch = () => { for (const c of on(b).values()) { const w = was.get(c.uid); if (w) jump = Math.max(jump, Math.hypot(c.x - w[0], c.z - w[1])); was.set(c.uid, [c.x, c.z]); } };
    a.asleep = true; await run(4, watch); const B = on(b); expect([...B.values()].filter(c => c.owner).length).toBeLessThanOrEqual(1); expect(theirs.filter(u => B.get(u)?.owner === 0).length / theirs.length).toBeGreaterThan(0.5); expect(jump).toBeLessThan(1.2);
    a.asleep = false; await run(6); const s = compare(a, b); expect(s.both).toBeGreaterThan(3); expect(s.only).toBeLessThanOrEqual(3);
    a.leave(); await run(4, watch); expect([...on(b).values()].every(c => !c.owner)).toBe(true);
  }, 120_000);

  it("parked cars driven off, and cars left, are so for the other, whoever comes later too", async () => {
    const { make, run } = party(), a = make("a", 20, 16, 0, -60, 7); await settle(); await run(3); a.shared.took(12.3, 45.6);
    a.cars.push({ id: 4, name: VEHICLES[0]!.name, variant: 0, x: 20, y: 0.1, z: -55, yaw: 1, plate: { code: 12, serial: 34567, public: false } }); await run(2);
    const b = make("b", 40, 16, 5, -50, 8); await settle(); await run(5); expect(b.gone).toEqual(["12.3 45.6"]); expect(b.put.map(c => [c.name, c.x, c.plate.serial])).toEqual([[VEHICLES[0]!.name, 20, 34567]]);
    b.driven = 1001; let left = 1; a.cars.length = 1; const take = a.shared["o"].cars!; take.take = () => { left = 0; a.cars.length = 0; }; await run(2); expect(left).toBe(0);
  }, 60_000);

  it.runIf(realTiles)("the people about are the same people, where the other has them", async () => {
    vi.spyOn(Math, "random").mockImplementation(seeded(9));
    const place = realPlace(29.33535, 48.07536);
    const { make, run } = party(24, place), a = make("a", 20, 40, place.x, place.z, 11), b = make("b", 50, 50, place.x + 12, place.z + 8, 12); await settle(); await run(40);
    const guests = b.s!.crowd.people.filter(w => w.guest), A = a.s!.crowd; expect(guests.length).toBeGreaterThan(2); let same = 0;
    for (const w of guests) { const o = A.people.find(q => !q.away && a.shared["gid"](q) === w.guest!.gid); if (!o) continue; same++; const p = o.c.root.position, q = w.c.root.position; expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeLessThan(2.5); expect(w.c.params).toEqual(o.c.params); expect(w.seed).toBe(o.seed); }
    expect(same).toBeGreaterThan(guests.length * 0.7); const n = guests.length, out = () => b.s!.crowd.people.filter(w => !w.away).length, was = out(); a.leave(); await run(3); expect(out()).toBeGreaterThan(was - n); expect(b.s!.crowd.people.some(w => w.guest)).toBe(false);
  }, 120_000);
});
void 0 as unknown as Seen;
