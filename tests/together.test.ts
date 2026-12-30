import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { OnlineSession } from "../src/playground/online/session";
import { rng } from "../src/world/kit/Kit";
import { BASE } from "../src/world/real/military/base/layout";
import { LAUNCHERS } from "../src/world/real/military/drill";
import { Himars } from "../src/world/real/military/Himars";
import { Battery } from "../src/world/real/military/launchPanel";
import { PatriotDrill } from "../src/world/real/military/PatriotDrill";
import { Retaliation } from "../src/world/real/military/Retaliation";
import { Together, type Sky } from "../src/world/real/together";
// @ts-expect-error (plain JavaScript: the server's own)
import { Session } from "../server/session.mjs";

const iraq = (_x: number, z: number) => z < BASE.z - 30000, SPOT = [BASE.x + 4000, BASE.z - 52000] as const, settle = () => new Promise(r => setTimeout(r, 0));
/** two or more players' worlds, on the real session, each with its own clock, line and frame rate */
function party() {
  const server = new Session(), all: { asleep: boolean; next: number; frame: number; step(): void }[] = []; let t = 1_800_000_000_000; const post: { at: number; run: () => void }[] = []; const later = (ms: number, run: () => void) => post.push({ at: t + ms, run }); Date.now = () => t;
  const make = (name: string, lag: number, frame: number, own: number) => {
    const line = { binaryType: "", readyState: 1, bufferedAmount: 0, onopen: null as null | (() => void), onmessage: null as null | ((e: { data: unknown }) => void), onclose: null as null | ((e: { code: number }) => void), onerror: null, close: () => {}, send: (d: unknown) => later(lag, () => {
      if (typeof d !== "string") { server.moved(me, Buffer.from(d as ArrayBuffer)); return; } const m = JSON.parse(d);
      if (m.t === "join") me = server.join({ send: (s: unknown) => { later(lag, () => typeof s === "string" && line.onmessage?.({ data: s })); }, close: () => {} }, { user: name, name }); else if (m.t === "do") server.did(me, m.what, m.near); else if (m.t === "set") server.set(me, m.key, m.value); else if (m.t === "ping") line.onmessage && later(lag, () => line.onmessage!({ data: JSON.stringify({ t: "pong", n: m.n, at: t }) }));
    }) }; let me: unknown = null;
    const said: string[] = [], scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(60, 1.6, 0.1, 60000), you = { x: BASE.x + 900, y: 20, z: BASE.z + 300 }; cam.position.set(you.x, 24, you.z);
    const w = { scene, mobile: true, arms: { launcher: () => undefined } as unknown as ConstructorParameters<typeof PatriotDrill>[0]["arms"], flying: () => [], wind: () => ({ windX: 0, windZ: 0 }), push: () => {}, shake: () => {}, flash: () => {}, heightAt: () => 0, blast: () => {} };
    const battery = new Battery(Array.from({ length: 12 }, () => new PatriotDrill(w, Infinity))), sky: Sky = { hour: own, day: 48, weather: own > 12 ? "storm" : "clear" }, session = new OnlineSession({ address: "", pass: async () => "p", look: () => "", say: () => {}, line: () => line as never, now: () => t - 1.7e12 + own * 1e6 });
    const answer = new Retaliation({ ...w, iraq, meet: (p, q, r) => battery.meet(p, q, r), say: s => said.push(s) }), himars: Himars = new Himars({ ...w, landed: (x, z, seed, mine) => it.landed(x, z, seed, mine) }); battery.alarm = () => answer.alarm;
    const it = new Together({ session, battery, himars, answer, may: async () => true, say: s => said.push(s), sky: { get: () => ({ ...sky }), put: s => Object.assign(sky, s) } }); setTimeout(() => line.onopen?.(), 0);
    const p = { name, session, battery, himars, answer, it, sky, said, asleep: false, next: 0, frame, paths: new Map<string, string>(), step() {
      session.update(() => ({ mode: 0, lamps: 0, steer: 0, variant: 0, x: you.x, y: 0, z: you.z, q: [0, 0, 0, 1], v: [0, 0, 0], at: 0, what: 0, clock: 0 })); it.advance(d => { battery.tick(); for (const q of battery.all) q.update(d, cam, you); himars.update(d, cam, you); answer.update(d, cam, you); }); it.sky();
      for (const d of battery.all) if (d.now) for (const f of d.now.shots) p.paths.set(`${d.now.site} ${f.to.map(Math.round).join()}`, f.from.map(Math.round).join()); for (const m of answer.marks) p.paths.set(`raid ${Math.round(m.x)},${Math.round(m.z)}`, ""); for (const m of himars.marks) p.paths.set(`himars ${Math.round(m.x)},${Math.round(m.z)}`, "");
    } }; all.push(p); return p;
  };
  const run = async (s: number) => { for (const end = t + s * 1000; t < end;) { t += 8; for (let i = 0; i < post.length;) if (post[i]!.at <= t) { post.splice(i, 1)[0]!.run(); } else i++; for (const p of all) if (!p.asleep && t >= p.next) { p.next = t + p.frame; p.step(); } if (t % 96 < 8) await settle(); } };
  return { make, run, server };
}
const real = Date.now, same = (a: { paths: Map<string, string> }, b: { paths: Map<string, string> }) => { const A = [...a.paths].map(String).sort(), B = [...b.paths].map(String).sort(); expect({ onlyB: B.filter(p => !A.includes(p)), onlyA: A.filter(p => !B.includes(p)) }).toEqual({ onlyB: [], onlyA: [] }); };

describe("playing together", () => {
  it("rockets, what comes back and the Patriots are the same for everybody, on a slow line and a slow computer", async () => {
    const { make, run } = party(), a = make("a", 20, 16, 9), b = make("b", 90, 45, 15); await settle(); await run(4); expect(a.it.on && b.it.on).toBe(true);
    a.himars.many = 3; a.himars.fire(...SPOT, undefined, 77); a.it.fired(...SPOT, 3, 77); a.battery.launch("P2"); await run(40); expect(b.himars.marks.length).toBeGreaterThan(0); expect(Math.abs(a.himars.hitsIn! - b.himars.hitsIn!)).toBeLessThan(0.35);
    await run(260); expect(a.answer.stats.sent).toBeGreaterThan(1); expect(b.answer.stats).toEqual(a.answer.stats); same(a, b); expect(b.said.some((s: string) => s.startsWith("a is firing the HIMARS: 3"))).toBe(true); expect(b.himars.target).toBeNull();
    Date.now = real;
  }, 60000);
  it("somebody whose window was away catches up, and their being away stops nothing", async () => {
    const { make, run } = party(), a = make("a", 20, 16, 9), b = make("b", 40, 16, 15); await settle(); await run(4);
    a.himars.many = 2; a.himars.fire(...SPOT, undefined, 5); a.it.fired(...SPOT, 2, 5); await run(5); a.asleep = true; await run(150); expect(b.answer.stats.sent).toBeGreaterThan(0); a.asleep = false; await run(100); expect(a.answer.stats).toEqual(b.answer.stats);
    Date.now = real;
  }, 60000);
  it("one hour and weather, one drill; whoever comes later finds them so, and changes them for all", async () => {
    const { make, run } = party(), a = make("a", 20, 16, 9); await settle(); await run(3); const b = make("b", 60, 16, 21); await settle(); await run(3); expect(b.sky.weather).toBe("clear"); expect(b.sky.hour).toBeCloseTo(a.sky.hour, 2);
    b.sky.hour = 19; b.sky.weather = "toz"; b.it.skyChanged(); await run(2); expect(a.sky.weather).toBe("toz"); expect(a.sky.hour).toBeCloseTo(b.sky.hour, 2);
    a.battery.every = 180; await run(200); expect(b.battery.every).toBe(180); expect(a.paths.size).toBeGreaterThan(0); same(a, b); expect(rng(3)()).toBe(rng(3)()); expect(LAUNCHERS.length).toBe(5);
    Date.now = real;
  }, 60000);
});
