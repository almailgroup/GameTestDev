import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OnlineSession } from "../src/playground/online/session";
import { AIR, MODE, nameHash, pair, read, unpair, write, type Told } from "../src/playground/online/wire";
import { Ops, type Plane } from "../src/world/real/airfield/ops";
import { FIELD } from "../src/world/real/military/base/field";
// @ts-expect-error (plain JavaScript: the server's own)
import { Session } from "../server/session.mjs";
vi.mock("../src/world/real/military/jetModel", async on => ({ ...await on<object>(), loadJet: () => new Promise(() => {}), loadWeapons: () => new Promise(() => {}) }));
const { AirForce } = await import("../src/world/real/military/AirForce"), { SharedCraft } = await import("../src/world/real/shared"), { Firing } = await import("../src/world/real/military/Firing");

const random = (k: number) => () => (k = (k * 16807) % 2147483647) / 2147483647;
const settle = () => new Promise(r => setTimeout(r, 0)), real = Date.now;
const foot = (x: number, z: number): Told => ({ mode: 0, lamps: 0, steer: 0, variant: 0, x, y: 0, z, q: [0, 0, 0, 1], v: [0, 0, 0], at: 0, what: 0, clock: 0 });
/** two or more players' planes, jets and boats, on the real session, each with its own clock, line and frame rate */
function party() {
  const server = new Session(); let t = 1_800_000_000_000, turn = 0; const post: { at: number; run: () => void }[] = [], later = (ms: number, run: () => void) => post.push({ at: t + ms, run }); Date.now = () => t;
  const all: { asleep: boolean; next: number; frame: number; step(dt: number): void }[] = [];
  const make = (name: string, lag: number, frame: number, own: number) => {
    let me: unknown = null; const line = { binaryType: "", readyState: 1, bufferedAmount: 0, onopen: null as null | (() => void), onmessage: null as null | ((e: { data: unknown }) => void), onclose: null, onerror: null, close: () => {}, send: (d: unknown) => {
      if (typeof d === "string" && JSON.parse(d).what) sent.push(d); later(lag, () => {
        if (typeof d !== "string") { server.moved(me, Buffer.from(d as ArrayBuffer)); return; } const m = JSON.parse(d);
        if (m.t === "join") me = server.join({ send: (s: unknown) => { const c = typeof s === "string" ? s : new Uint8Array(s as Buffer).slice().buffer; later(lag, () => line.onmessage?.({ data: c })); }, close: () => {} }, { user: name, name });
        else if (m.t === "do") server.did(me, m.what, m.near); else if (m.t === "ping") later(lag, () => line.onmessage?.({ data: JSON.stringify({ t: "pong", n: m.n, at: t }) })); }); } };
    const sent: string[] = [], now = () => t - 1.7e12 + own * 1e6, session = new OnlineSession({ address: "", pass: async () => "p", look: () => "", say: () => {}, line: () => line as never, now });
    const jets = new AirForce({ scene: new THREE.Scene(), physics: null, mobile: true, heightAt: () => 0 }), ops = new Ops({ planes: own > 10 ? 48 : 58, busy: own > 10 ? 7 : 9, heightAt: () => 3, random: random(own * 7 + 1) }); ops.warm(400);
    const planes = { ops, guests: [] as Plane[], running: true }, dropped: Record<string, unknown>[] = [], shots: string[] = [], cam = new THREE.PerspectiveCamera(60, 1.6, 0.1, 40000); cam.position.set(FIELD.x, 30, FIELD.z);
    const firing = { bursting: false, tell: null as null | ((w: never) => void), theirs: (w: Record<string, unknown>) => { dropped.push(w); }, gun: (n: number, id: string) => { shots.push(`${n} ${id}`); } };
    const boat = { berth: { id: "b1" }, at: new THREE.Vector3(50, 1, 60) }, boats = { aboard: false, all: [boat], lent: null as null | { helm: boolean; x: number; z: number; up: number }, lend: (_: string, s: never) => { boats.lent = s; }, unlend: () => { boats.lent = null; }, out: [] as { id: string; x: number; z: number; up: number; rot: THREE.Quaternion; mine: boolean; steer: number; vel: THREE.Vector3 }[], deckOf: () => null };
    const fly = { aboard: false, at: new THREE.Vector3(), jet: null as unknown, velocity: new THREE.Vector3() }, craft = new SharedCraft({ session, airForce: jets, planes: planes as never, firing: firing as never, fly: () => fly as never, boats: () => boats as never, now }); session.onDo = (w, at, from) => { craft.told(w, at, from); };
    const p = { name, session, jets, ops, planes, craft, firing, fly, boats, dropped, shots, sent, asleep: false, next: 0, frame, me: foot(0, 0), step(dt: number) {
      session.update(() => { const c = craft.mine(); return c ? { ...p.me, mode: MODE.away, x: c.x, y: c.y, z: c.z, ...c.as } : p.me; }); craft.update(dt); if (planes.running) ops.update(dt, []); jets.update(dt, cam, 900, []);
    } }; setTimeout(() => line.onopen?.(), 0); all.push(p); return p;
  };
  const run = async (s: number) => { for (const end = t + s * 1000; t < end;) { t += 8; if ((turn += 8) >= 66) { turn = 0; server.step(); } for (let i = 0; i < post.length;) if (post[i]!.at <= t) post.splice(i, 1)[0]!.run(); else i++; for (const p of all) if (!p.asleep && t >= p.next) { p.next = t + p.frame; p.step(p.frame / 1000); } if (t % 96 < 8) await settle(); } };
  return { make, run, server };
}
afterEach(() => { Date.now = real; });
const gap = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

describe("what's told of a plane", () => {
  it("keeps its speed past Mach 1.5, its gear and its burner", () => {
    const s = read(new DataView(write({ ...foot(-120000.5, 90000.25), y: 9000, mode: MODE.plane, v: [610, -120, 480], variant: pair(0, 1), steer: 0.6, lamps: AIR.running | AIR.gun, at: 26.5 })));
    expect(s.v[0]).toBeCloseTo(610, 1); expect(s.v[2]).toBeCloseTo(480, 1); expect(unpair(s.variant)).toEqual([0, 1]); expect(s.at).toBeCloseTo(26.5); expect(s.lamps).toBe(AIR.running | AIR.gun);
  });
});

describe("the sky and the sea, playing together", () => {
  it("the patrols are in the same places for everybody, whoever joined when, on a slow line and a slow computer", async () => {
    const { make, run } = party(), a = make("a", 20, 16, 9); await settle(); await run(20); const b = make("b", 90, 45, 15); await settle(); await run(20); expect(a.session.together && b.session.together).toBe(true);
    let up = 0; for (let i = 0; i < 12; i++) { await run(15); for (const c of a.jets.crafts) { const d = b.jets.crafts.find(q => q.n === c.n)!; if (c.stage === "air") up++; expect(d.stage === c.stage || c.at.speed < 90, `${c.id} ${c.stage} ${d.stage}`).toBe(true); expect(gap(c.at, d.at), `${c.id} ${c.stand.name} ${c.stage}`).toBeLessThan(2 + Math.max(c.at.speed, d.at.speed) * 0.12); } } expect(up).toBeGreaterThan(10);
  }, 120000);
  it("one airport for everybody; another player keeps it going when whoever did is gone, and gives way to nobody on coming back", async () => {
    const { make, run } = party(), a = make("a", 20, 16, 9), b = make("b", 80, 33, 15); await settle(); await run(12); expect([a.ops.leads, b.ops.leads]).toEqual([true, false]);
    const same = () => { const A = a.ops.planes, B = b.ops.planes; expect(B.map(p => p.id).sort((x, y) => x - y)).toEqual(A.map(p => p.id).sort((x, y) => x - y)); for (const p of A) { const q = B.find(r => r.id === p.id)!; expect([q.type, q.airline, q.stand]).toEqual([p.type, p.airline, p.stand]); expect(gap(p, q), `${p.stage} ${q.stage}`).toBeLessThan(2.5 + p.speed * 0.25); } };
    let moved = 0; for (let i = 0; i < 10; i++) { await run(9); same(); moved += a.ops.planes.filter(p => p.speed > 1).length; } expect(moved).toBeGreaterThan(5);
    for (const m of a.sent) expect(JSON.stringify(JSON.parse(m).what).length).toBeLessThan(1200);
    a.asleep = true; const n = b.ops.planes.length; await run(8); expect(b.ops.leads).toBe(true); expect(b.ops.planes.length).toBeGreaterThan(n - 4); a.asleep = false; await run(8); expect([a.ops.leads, b.ops.leads]).toEqual([false, true]); same();
  }, 120000);
  it("a jet somebody flies is seen where he has it, its guns and its bombs too; it's gone from its stand, stands where he leaves it, and comes back when he's gone", async () => {
    const { make, run, server } = party(), a = make("a", 20, 16, 9), b = make("b", 60, 16, 15); await settle(); await run(4); a.me = b.me = foot(FIELD.x, FIELD.z);
    const c = a.jets.crafts.find(q => q.stand.name === "S4")!, d = b.jets.crafts.find(q => q.n === c.n)!, at = a.fly.at.set(FIELD.x, 900, FIELD.z), rot = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 1, 0, "YXZ")); c.stage = "yours"; c.home = false;
    a.fly.velocity.set(Math.sin(1) * 420, 0, Math.cos(1) * 420); a.fly.aboard = true; a.fly.jet = { rot, thrust: 1, burner: 1, gear: 0, running: true, lights: false, onGround: false, g: 3 }; const step = a.step.bind(a); a.step = dt => { at.addScaledVector(a.fly.velocity, dt); step(dt); }; a.firing.bursting = true;
    await run(2); expect(d.stage).toBe("air"); expect(d.lent).toBe(true); expect(gap(d.at, at)).toBeLessThan(420 * 0.45); expect([d.at.burner, d.at.gear, d.at.thrust]).toEqual([1, 0, 1]); expect(d.at.g).toBeCloseTo(3, 1); expect(d.at.yaw).toBeCloseTo(1, 2); expect(b.shots.length).toBeGreaterThan(20); expect(b.shots[0]).toBe(`${a.session.id} f16`); expect(b.jets.heard.some(h => h.id === c.n)).toBe(true);
    a.firing.tell!({ arm: "bomb", w: "paveway", at: { x: 1, y: 900, z: 2 }, v: { x: 200, y: 0, z: 0 }, to: { x: 1, y: 0, z: 0 }, aim: null } as never); a.session.do({ k: "drop", w: "cow", at: [0, 0, 0], v: [0, 0, 0], to: [1, 0, 0], aim: null }); a.session.do({ k: "drop", w: "paveway", at: [0, 1e9, 0], v: [0, 0, 0], to: [1, 0, 0], aim: null });
    // (far away he's told of once a second, and still goes smoothly)
    a.firing.bursting = false; await run(12); let was = { ...d.at }, worst = 0, back = 0; for (let i = 0; i < 200; i++) { await run(0.032); const go = gap(d.at, was) / 0.032; worst = Math.max(worst, go); if ((d.at.x - was.x) * Math.sin(1) + (d.at.z - was.z) * Math.cos(1) < -0.5) back++; was = { ...d.at }; } expect(back).toBe(0); expect(worst).toBeLessThan(420 * 2.2);
    expect(b.dropped).toHaveLength(1); expect(b.dropped[0]).toMatchObject({ arm: "bomb", w: "paveway", v: { x: 200 } });
    a.step = step; a.fly.aboard = false; a.fly.jet = null; c.stage = "stand"; Object.assign(c.at, { x: 5000, y: 12, z: 6000, yaw: 2 }); c.back = 1e6; await run(3); expect(d.stage).toBe("stand"); expect(d.at.x).toBeCloseTo(5000, 0); expect(d.at.yaw).toBeCloseTo(2, 1); expect(b.jets.nearest(5000, 6000, 50)).toBeNull();
    for (const p of [...server.players.values()]) if (p.name === "a") server.leave(p.id); a.asleep = true; await run(2); expect(d.lent).toBe(false); expect(d.home).toBe(true); expect(d.at.x).toBeCloseTo(d.stand.x, 3);
  }, 120000);
  it("an airliner somebody takes leaves its stand for all, and flies as his; a boat has him at its helm, and stays where he leaves it", async () => {
    const { make, run } = party(), a = make("a", 20, 16, 9), b = make("b", 60, 16, 15); await settle(); await run(8); const p = b.ops.planes.find(q => q.stage === "parked")!, rot = new THREE.Quaternion();
    b.ops.take(p); b.fly.aboard = true; b.fly.at.set(p.x, p.y, p.z); p.beacon = true; await run(2); expect(a.ops.planes.some(q => q.id === p.id)).toBe(false); expect(a.ops.held.has(p.stand)).toBe(true); expect(a.planes.guests).toHaveLength(1); expect(a.planes.guests[0]).toMatchObject({ type: p.type, airline: p.airline, stage: "out" }); expect(gap(a.planes.guests[0]!, p)).toBeLessThan(0.1);
    p.y = 700; p.pitch = 0.1; p.gear = 0; b.fly.velocity.set(0, 0, 90); await run(3); expect(a.planes.guests[0]!.stage).toBe("climb"); expect(a.planes.guests[0]!.pitch).toBeCloseTo(0.1, 2);
    b.fly.aboard = false; b.ops.yours!.flown = false; await run(3); expect(a.planes.guests[0]!.stage).toBe("yours"); expect(a.planes.guests).toHaveLength(1);
    const boat = { id: "b1", x: 50, z: 60, up: 0.4, rot, mine: true, steer: 0.5, vel: new THREE.Vector3(0, 0, 8) }; b.boats.out = [boat]; b.boats.aboard = true; await run(3); expect(a.boats.lent).toMatchObject({ helm: true }); expect(a.boats.lent!.up).toBeCloseTo(0.4, 2);
    boat.mine = false; b.boats.aboard = false; await run(3); expect(a.boats.lent).toMatchObject({ helm: false, x: 50, z: 60 }); b.boats.out = []; await run(1); expect(a.boats.lent).toBeNull();
  }, 120000);
  it("takes in nothing that's no plane, stand or place", () => {
    const o = new Ops({ planes: 20, busy: 4, heightAt: () => 3, random: random(3) }), was = JSON.stringify(o.planes.map(p => [p.id, p.x])); for (const w of [{ move: [[1, 2, 3]] }, { move: "x" }, { stand: [[1, 999, 0, 1, 1, 0], [NaN, 1, 1, 1, 1, 0], null] }, { stand: [[1, 0, 999, 1, 1, 0]] }, { clock: [1] }]) o.told(w as never); expect(JSON.stringify(o.planes.map(p => [p.id, p.x]))).toBe(was); expect(nameHash("jet 1")).not.toBe(nameHash("jet 2"));
  });
});

describe("another player's weapons", () => {
  it("fall, burst and are heard here as they are for him, and nothing's aimed for him", () => {
    const g = globalThis as { document?: unknown }, was = g.document; g.document = { createElement: () => ({ style: {}, className: "", hidden: false, remove() {} }) }; try {
      const heard: number[][] = [], fright: number[] = [], f = new Firing({ scene: new THREE.Scene(), stage: { append() {} } as never, mobile: true, heightAt: () => 5, fright: (x, z, r) => { fright.push(x, z, r); }, sound: { cannon: () => { throw new Error("not mine"); }, let: () => { throw new Error("not mine"); }, blast: (x, y, z, k) => heard.push([x, y, z, k]), far: () => {} }, toast: () => { throw new Error("nothing's said"); } });
      f.theirs({ arm: "bomb", w: "paveway", at: { x: 0, y: 500, z: 0 }, v: { x: 0, y: 0, z: 150 }, to: { x: 0, y: 0, z: 1 }, aim: null }); f.gun(4, "f16", { x: 0, y: 500, z: 0 }, new THREE.Quaternion(), { x: 0, y: 0, z: 200 }, 0.1);
      for (let t = 0; t < 14; t += 1 / 60) f.update(1 / 60, null, false, false); expect(heard).toHaveLength(1); expect(heard[0]![1]).toBe(5); expect(heard[0]![2]).toBeGreaterThan(1000); expect(fright.length).toBeGreaterThan(0);
    } finally { g.document = was; }
  });
});
