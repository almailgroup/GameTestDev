/** Playing online, without a server: what's sent and read back, how the others move between tellings, joining and joining again. */
import { describe, expect, it, vi } from "vitest";
import { VEHICLES } from "../src/world/traffic/vehicles";
import { lookOf, readLook } from "../src/playground/online/look";
import { OnlineSession } from "../src/playground/online/session";
import { Track } from "../src/playground/online/track";
import { nameHash, read, SNAPSHOT, STATE, write, type Told } from "../src/playground/online/wire";

const told = (o: Partial<Told> = {}): Told => ({ mode: 0, lamps: 0, steer: 0, variant: 0, x: 0, y: 0, z: 0, q: [0, 0, 0, 1], v: [0, 0, 0], at: 0, what: 1, clock: 0, ...o });
describe("what's sent", () => {
  it("comes out as it went in", () => {
    const s = told({ mode: 1, lamps: 21, steer: -0.5, variant: 7, x: -48123.25, y: 12.5, z: 90211.75, q: [0, 0.6, 0, 0.8], v: [-31.25, 0.5, 12], at: 1.234, what: nameHash("camry"), clock: 4_000_000_000 }), b = write(s), r = read(new DataView(b));
    expect(b.byteLength).toBe(STATE); expect(r).toMatchObject({ mode: 1, lamps: 21, variant: 7, x: s.x, y: s.y, z: s.z, v: s.v, at: 1.234, what: s.what, clock: s.clock }); expect(r.steer).toBeCloseTo(-0.5, 2); r.q.forEach((c, i) => expect(c).toBeCloseTo(s.q[i]!, 3));
  });
  it("no two cars have the same number", () => expect(new Set(VEHICLES.map(k => nameHash(k.name))).size).toBe(VEHICLES.length));
  it("nothing's worn that the wardrobe hasn't got, whatever's sent", () => {
    expect(readLook(lookOf("suit", { set: 2, beard: "full", watch: false }))).toEqual({ wears: "suit", style: { set: 2, beard: "full", watch: false } });
    for (const bad of ["", "null", "[]", "7", '{"wears":"__proto__","style":{"head":"crown","set":-1,"watch":"x"}}', '{"wears":"mannequin","style":5}']) expect(readLook(bad)).toEqual({ wears: "dishdasha", style: {} });
  });
});
describe("the others' movement", () => {
  it("is smooth on an uneven line: a car round a bend at 25 m/s, never a jerk", () => {
    const t = new Track(); let seed = 5; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647, w = 0.25, R = 100, at = (ms: number) => told({ x: Math.sin(ms / 1000 * w) * R, z: Math.cos(ms / 1000 * w) * R, v: [Math.cos(ms / 1000 * w) * 25, 0, -Math.sin(ms / 1000 * w) * 25], clock: 5000 + ms });
    const post = Array.from({ length: 150 }, (_, i) => ({ s: at(i * 66), due: i * 66 + 40 + r() * 60 })).filter(() => r() > 0.03); let was: Told | null = null, worst = 0, off = 0;
    for (let ms = 0; ms < 9000; ms += 16.7) { while (post[0] && post[0].due <= ms) t.add(post.shift()!.s, ms); const s = t.at(ms); if (s && was && ms > 1500) { worst = Math.max(worst, Math.abs(Math.hypot(s.x - was.x, s.z - was.z) / 0.0167 - 25)); off = Math.max(off, Math.abs(Math.hypot(s.x, s.z) - R)); } was = s; }
    expect(worst).toBeLessThan(3); expect(off).toBeLessThan(0.15);
  });
  it("a teleport is a jump, not a flight; and nobody runs on for ever when the line stops", () => {
    const t = new Track(); t.add(told({ clock: 0 }), 0); t.add(told({ x: 5000, clock: 66 }), 66); for (let ms = 100; ms < 250; ms += 7) expect([0, 5000]).toContain(t.at(ms)!.x);
    t.add(told({ x: 5000, v: [20, 0, 0], clock: 132 }), 132); expect(t.at(9000)!.x).toBeLessThan(5007);
  });
});
describe("the session", () => {
  const setup = (pass: string | null = "p") => {
    let now = 0; const lines: { sent: (string | ArrayBuffer)[]; readyState: number; bufferedAmount: number; binaryType: string; send(d: never): void; close(): void; onopen: (() => void) | null; onmessage: ((e: { data: unknown }) => void) | null; onclose: ((e: { code: number }) => void) | null; onerror: null }[] = [], said: string[] = [];
    const s = new OnlineSession({ address: "ws://x", pass: async () => pass, look: () => "{}", say: t => said.push(t), now: () => now, line: () => { const l = { sent: [] as (string | ArrayBuffer)[], readyState: 1, bufferedAmount: 0, binaryType: "", send(d: never) { l.sent.push(d); }, close() { l.onclose?.({ code: 1006 }); }, onopen: null as (() => void) | null, onmessage: null as never, onclose: null as ((e: { code: number }) => void) | null, onerror: null }; lines.push(l as never); return l as never; } });
    return { s, lines, said, go: async (ms: number) => { now += ms; s.update(() => told()); await vi.waitFor(() => {}); await Promise.resolve(); }, tell: (m: object) => lines[lines.length - 1]!.onmessage!({ data: JSON.stringify(m) }) };
  };
  it("joins, knows who's there, tells of itself and measures its ping", async () => {
    const t = setup(); await t.go(1); const l = t.lines[0]!; l.onopen!(); expect(JSON.parse(l.sent[0] as string)).toMatchObject({ t: "join", v: 1, token: "p" });
    t.tell({ t: "welcome", id: 2, most: 48, players: [{ id: 1, name: "ahmad#4478", ping: 30, look: "" }] }); expect(t.s.where).toBe("in"); await t.go(10);
    const ping = l.sent.map(d => (typeof d === "string" ? JSON.parse(d) : null)).find(m => m?.t === "ping"); expect(l.sent.some(d => typeof d !== "string")).toBe(true); await t.go(42); t.tell({ t: "pong", n: ping.n }); expect(t.s.ping).toBe(42);
    const b = new Uint8Array(2 + 41); b[0] = SNAPSHOT; b[1] = 1; b[2] = 1; b.set(new Uint8Array(write(told({ x: 9 }))), 3); l.onmessage!({ data: b.buffer }); expect(t.s.mates.get(1)!.track.last!.x).toBe(9);
    t.tell({ t: "out", id: 1 }); expect(t.s.mates.size).toBe(0); expect(t.said).toContain("ahmad#4478 left");
  });
  it("joins again when the line drops, and not when it's been told to go", async () => {
    const t = setup(); await t.go(1); t.lines[0]!.onopen!(); t.tell({ t: "welcome", id: 1, most: 48, players: [] }); t.lines[0]!.onclose!({ code: 1006 }); expect(t.s.where).toBe("lost"); await t.go(100); expect(t.lines).toHaveLength(1); await t.go(10_000); expect(t.lines).toHaveLength(2);
    t.lines[1]!.onclose!({ code: 4005 }); expect(t.s.where).toBe("over"); await t.go(100_000); expect(t.lines).toHaveLength(2);
  });
});
describe("their time", () => {
  it("goes on evenly though the clock's read a little early or late in each frame", async () => {
    const { Others } = await import("../src/playground/online/others"); let real = 1000, seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647, was = performance.now, asked: number[] = [];
    const body = (globalThis as { document?: unknown }).document; (globalThis as { document?: unknown }).document = { createElement: () => ({ append() {}, remove() {}, style: {} }) };
    try {
      const m = { id: 2, name: "a", ping: 1, look: "", track: { at: (n: number) => { asked.push(n); return null; } } }, o = new Others({ scene: null, stage: { append() {}, clientWidth: 1, clientHeight: 1 }, assets: { clips: new Map() }, phone: false, session: { mates: new Map([[2, m]]) }, ground: () => null } as never), cam = new (await import("three")).PerspectiveCamera(), dt = 1 / 165;
      for (let i = 0; i < 600; i++) { real += dt * 1000; const now = real + r() * 2.5; performance.now = () => now; o.update(dt, cam, true); }
      const steps = asked.slice(60).map((t, i) => i ? t - asked[59 + i]! : dt * 1000).slice(1); for (const s of steps) expect(Math.abs(s - dt * 1000)).toBeLessThan(0.1); expect(Math.abs(asked.at(-1)! - real)).toBeLessThan(4);
    } finally { performance.now = was; (globalThis as { document?: unknown }).document = body; }
  });
});
