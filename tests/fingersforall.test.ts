import { readdirSync, readFileSync } from "node:fs";
import * as THREE from "three";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fingerOf } from "../src/engine/animation/clipFingers";
import { Hands } from "../src/engine/animation/Hands";
import { Bearing } from "../src/engine/animation/Bearing";
import type { CharacterAssets } from "../src/engine/character/assets";
import { Character } from "../src/engine/character/Character";
import { CAST, castPerson } from "../src/engine/character/people/cast";
import { DRESSES, type DressName } from "../src/engine/character/people/dresses";
import { personFor } from "../src/engine/character/people/look";
import { readUnrealPack } from "../src/engine/character/unrealPack";
import { Crowd } from "../src/playground/crowd/Crowd";
import { kitAssets } from "./helpers/kitPerson";
import { seeded } from "./helpers/puppets";

/*
 * Everybody's fingers, whatever they're at and however far off they are: a hand at ease, each finger a little more closed
 * than the last, and never the clips' own claw (the middle joints bent hard over a straight knuckle, the tips bent back).
 */

/** degrees, by joint: what a hand at ease may be, from a tired one hanging long to a runner's, half closed */
const EASE = { knuckle: [2, 55], middle: [9, 66], tip: [2, 38], side: 9, thumb: [[-28, 20], [6, 32], [5, 32]] } as const;
const FINGERS = ["index", "middle", "ring", "pinky"] as const, DEG = 180 / Math.PI;

/** the bend of each joint of a hand (0-14) and each finger's swing sideways (15-18), degrees, from its joints' turns and how they lie in a flat hand */
function anglesOf(turn: (i: number) => THREE.Quaternion | null, flat: readonly THREE.Quaternion[], left: boolean, out: number[]): number[] {
  for (let i = 0; i < 15; i++) {
    const t = turn(i);
    if (!t) { out[i] = NaN; continue; }
    const q = I.copy(flat[i]!).invert().multiply(t);
    if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
    out[i] = 2 * Math.atan2(q.x, q.w) * DEG;
    if (i < 12 && i % 3 === 0) out[15 + i / 3] = 2 * Math.atan2(q.z, q.w) * DEG * (left ? 1 : -1);
    // (and nothing but a bend in the joints that only bend)
    else if (i < 12) expect(Math.hypot(q.y, q.z), `joint ${i} twisted`).toBeLessThan(0.02);
  }
  return out;
}
const I = new THREE.Quaternion();

/** what's wrong with a hand that should be at ease (null: nothing) */
function wrong(a: readonly number[]): string | null {
  const out = (v: number, [lo, hi]: readonly [number, number] | readonly number[]) => v < lo! || v > hi!;
  for (let f = 0; f < 4; f++) {
    const k = a[f * 3]!, m = a[f * 3 + 1]!, t = a[f * 3 + 2]!, n = FINGERS[f];
    if (out(k, EASE.knuckle)) return `${n} knuckle ${k.toFixed(0)}`;
    if (out(m, EASE.middle)) return `${n} middle ${m.toFixed(0)}`;
    if (out(t, EASE.tip)) return `${n} tip ${t.toFixed(0)}`;
    if (Math.abs(a[15 + f]!) > EASE.side) return `${n} sideways ${a[15 + f]!.toFixed(0)}`;
    // the claw: bent at the middle, straight at the knuckle; or the last joint going its own way
    if (m > 2.6 * k + 6) return `${n} a claw: ${k.toFixed(0)} then ${m.toFixed(0)}`;
    if (t > m) return `${n} hooked: ${m.toFixed(0)} then ${t.toFixed(0)}`;
  }
  for (let j = 0; j < 3; j++) if (out(a[12 + j]!, EASE.thumb[j]!)) return `thumb ${j} ${a[12 + j]!.toFixed(0)}`;
  // from the index to the little finger, more and more closed; none far from the next
  const all = [0, 1, 2, 3].map(f => a[f * 3]! + a[f * 3 + 1]! + a[f * 3 + 2]!);
  if (all[3]! < all[0]!) return `the little finger straighter than the index: ${all.map(v => v.toFixed(0)).join(" ")}`;
  for (let f = 1; f < 4; f++) if (Math.abs(all[f]! - all[f - 1]!) > 45) return `${FINGERS[f]} far from the next: ${all.map(v => v.toFixed(0)).join(" ")}`;
  return null;
}
/** a person's two hands as they are now */
function handsOn(c: Character): (a: number[][]) => number[][] {
  const h = new Hands(c) as unknown as { know(): boolean; flat: THREE.Quaternion[][]; joints: THREE.Object3D[][] };
  expect(h.know()).toBe(true);
  return out => { for (let s = 0; s < 2; s++) anglesOf(i => h.joints[s]![i]!.quaternion, h.flat[s]!, s === 0, out[s]!); return out; };
}
const two = () => [new Array<number>(19).fill(0), new Array<number>(19).fill(0)];

let flats: THREE.Quaternion[][];
const PACKS = readdirSync("public/assets/characters/ue").filter(f => f.endsWith(".bin")).map(f => f.slice(0, -4));
let assets: CharacterAssets;
beforeAll(async () => {
  assets = await kitAssets(false, ["idle", "idle-relaxed", "walk-neutral", "walk-relaxed", "run-neutral", "sprint", "interactions"]);
  const h = new Hands(new Character(assets, personFor(3))) as unknown as { know(): boolean; flat: THREE.Quaternion[][] };
  h.know(); flats = h.flat;
}, 60_000);
beforeEach(() => { vi.spyOn(Math, "random").mockImplementation(seeded(23)); });
afterEach(() => { vi.restoreAllMocks(); });

describe("the clips' fingers", () => {
  it.each(PACKS)("%s: every clip's, in every frame, are at ease, both hands", async pack => {
    const b = readFileSync(`public/assets/characters/ue/${pack}.bin`), a = new Array<number>(19), q = new THREE.Quaternion();
    let seen = 0;
    for (const clip of await readUnrealPack(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)) {
      const by = new Map(clip.tracks.map(t => [fingerOf(t.name.replace(".quaternion", "")), t] as const));
      for (let s = 0; s < 2; s++) {
        const n = Math.max(...Array.from({ length: 15 }, (_, i) => by.get(s * 15 + i)?.times.length ?? 0));
        if (!n) continue;
        seen++;
        const was: number[] = [];
        for (let k = 0; k < n; k++) {
          anglesOf(i => { const t = by.get(s * 15 + i); return t ? q.fromArray(t.values, Math.min(k, t.times.length - 1) * 4).normalize() : null; }, flats[s]!, s === 0, a);
          expect(wrong(a), `${clip.name} ${s ? "right" : "left"} frame ${k}`).toBeNull();
          // (and no finger flicks: under 220 degrees a second)
          for (let i = 0; i < 15; i++) { if (k) expect(Math.abs(a[i]! - was[i]!), `${clip.name} joint ${i} frame ${k}`).toBeLessThan(220 / 30); was[i] = a[i]!; }
        }
      }
    }
    expect(seen).toBeGreaterThan(0);
  }, 100_000);
});

describe("everybody's fingers", () => {
  it("are all there, whatever is worn: no garment takes a finger away as covered (but a cloak held closed from inside, which takes the whole hand)", async () => {
    for (const lite of [false, true]) {
      const kit = lite ? await kitAssets(true) : assets, whole = new Map<string, number>(), done = new Set<string>(), worn = new Set<string>();
      for (const dress of Object.keys(DRESSES) as DressName[]) for (let seed = 1; seed <= 16; seed++) {
        const p = personFor(seed * 37, { dress }), parts = p.look.wear!.figure.parts, clothes = parts.filter(n => !/^(hair|beard|brow|glasses|cap_|gahfiya|earring)/.test(n)).sort().join();
        if (done.has(p.sex + clothes)) continue;
        done.add(p.sex + clothes); parts.forEach(n => worn.add(n));
        // (without their hair and beards, which are grown lock by lock: most of the time this took)
        p.look.wear!.figure.parts = parts.filter(n => !/^(hair|beard)_/.test(n));
        const c = new Character(kit, p);
        // (a phone's kit begins at the middle level; far off nobody has separate fingers)
        for (const level of lite ? [0] : [0, 1]) {
          c.showDetail(level);
          const m = c.drawnAs!, g = m.geometry, ix = g.index!, at = g.attributes.skinIndex!, by = g.attributes.skinWeight!;
          const count = new Array(10).fill(0), of = m.skeleton.bones.map(b => { const k = /^(thumb|index|middle|ring|pinky)_0[23]_([lr])$/.exec(b.name); return k ? ["thumb", "index", "middle", "ring", "pinky"].indexOf(k[1]!) + (k[2] === "r" ? 5 : 0) : -1; });
          for (let t = 0; t < ix.count; t += 3) {
            let f = -2;
            for (let e = 0; e < 3; e++) { const v = ix.getX(t + e); let most = 0; for (let k = 1; k < 4; k++) if (by.getComponent(v, k) > by.getComponent(v, most)) most = k; const o = of[at.getComponent(v, most)]!; f = f === -2 || f === o ? o : -1; }
            if (f >= 0) count[f]++;
          }
          const least = Math.min(...count), key = `${p.sex} ${level}`, bare = parts.some(n => /^(abaya_ras|bisht)/.test(n));
          if (bare) { expect(least === 0 ? Math.max(...count) : 0, `${dress} ${clothes}, level ${level}: a hand half gone`).toBe(0); continue; }
          expect(least, `${dress}: ${clothes}, level ${level}: ${count}`).toBeGreaterThan(6);
          whole.set(key, whole.get(key) ?? least);
          expect(least, `${dress}: ${clothes}, level ${level}: ${count}`).toBeGreaterThanOrEqual(whole.get(key)! * 0.9);
        }
        c.dispose();
      }
      for (const n of ["abaya_open", "dress_f_shirt"]) expect(worn, n).toContain(n);
      expect(done.size).toBeGreaterThan(80);
    }
  }, 200_000);

  const FAMILIES: [string, RegExp][] = [["standing", /Stand_Idle|Idle_Loop/], ["walking", /Walk_Loop_F|Walk_(Start|Stop)_F/], ["running", /Run_Loop_F|Run_(Start|Stop)_F|Sprint_Loop/], ["turning", /Stand_Turn|Walk_Turn/], ["stairs", /Stair/], ["talking and sitting", /interaction|bench|sit|chat|talk/i]];
  const people = (): [string, () => ReturnType<typeof personFor>][] => [
    ...(Object.keys(DRESSES) as DressName[]).flatMap((dress, i) => [0, 1].map(k => [`${dress} ${k}`, () => personFor(100 + i * 7 + k * 501, { dress })] as [string, () => ReturnType<typeof personFor>])),
    ...CAST.map(m => [m.id, () => castPerson(m.id)!] as [string, () => ReturnType<typeof personFor>]),
  ];

  it("are at ease near, further off and far, in every sort of clip, and the hands seen near differ little from those seen further off", () => {
    const clips = FAMILIES.map(([name, re]) => [name, [...assets.clips.values()].filter(c => re.test(c.name))] as const), all = people();
    for (const [name, list] of clips) expect(list.length, name).toBeGreaterThan(name === "stairs" ? -1 : 0);
    expect(all.length).toBeGreaterThan(100);
    const a = two(), was = two();
    let widest = 0; const shapes = new Set<string>();
    all.forEach(([who, made], n) => {
      const c = new Character(assets, made()), read = handsOn(c), bear = new Bearing(c), loose = 0.55 + 1.05 * ((n * 0.37) % 1);
      (bear as unknown as { fingers: Hands }).fingers.belongTo(loose, n * 131);
      for (const [family, list] of clips) {
        if (!list.length) continue;
        const clip = list[(n * 5) % list.length]!;
        c.play(clip.name, 0);
        // (each level drawn by turns; the bearing as for that distance; a second for a hand to settle, then a second of it watched)
        for (const level of [0, 1, 2]) {
          c.showDetail(level);
          for (let i = 0; i < 80; i++) {
            const dt = 1 / 40;
            c.update(dt);
            bear.apply(dt, { yaw: 0, v: 0, turn: 0, on: 1, arms: false, far: level > 0 });
            read(a);
            for (let s = 0; s < 2; s++) {
              expect(wrong(a[s]!), `${who}, ${family} (${clip.name}), level ${level}, ${s ? "right" : "left"}`).toBeNull();
              if (i) for (let j = 0; j < 15; j++) widest = Math.max(widest, Math.abs(a[s]![j]! - was[s]![j]!) / dt);
              for (let j = 0; j < 19; j++) was[s]![j] = a[s]![j]!;
            }
          }
          if (family === "standing") {
            if (!level) shapes.add(a[0]!.slice(0, 12).map(v => Math.round(v / 3)).join());
            // left and right are a pair, and not each other's copy
            const d = Array.from({ length: 12 }, (_, j) => Math.abs(a[0]![j]! - a[1]![j]!));
            expect(Math.max(...d), `${who}: left and right`).toBeLessThan(16);
            expect(Math.max(...d), `${who}: left and right`).toBeGreaterThan(0.8);
          }
        }
      }
      c.dispose?.();
    });
    // (coming nearer or going off, no finger goes faster than somebody at ease moves one)
    expect(widest).toBeLessThan(200);
    expect(shapes.size).toBeGreaterThan(all.length * 0.5);
  }, 400_000);

  it("in a street, as people stand, set off, walk, run, sit down, take out a phone, put it away, and are seen from near and far: nobody's jump or bend back", () => {
    const cam = new THREE.PerspectiveCamera(60, 1.7, 0.1, 500), crowd = new Crowd(new THREE.Scene(), assets);
    crowd.ground = () => ({ y: 0, normal: new THREE.Vector3(0, 1, 0) }) as never;
    crowd.zone = { x0: -14, x1: 14, z0: -14, z1: 14 };
    crowd.avoid.set(0, 0, -60);
    crowd.fill(24, 31);
    const all = crowd.people, read = all.map(w => handsOn(w.c)), a = all.map(two), was = all.map(two), before = all.map(() => "");
    let jump = 0, what = "", back = 0, relaxed = 0, not = 0;
    crowd.sit(all[0]!, 2, 0, "M_interaction_bench_idle_loop");
    const dt = 1 / 40;
    for (let i = 0; i < 40 * 90; i++) {
      // (from beside them to across the street and back, every twenty seconds)
      const far = 11 + 10 * Math.sin(i * dt * 0.314);
      cam.position.set(0, 1.7, -14 - far); cam.lookAt(0, 1.2, 0); cam.updateMatrixWorld(true);
      if (i % 400 === 100) crowd.stay(all[(i / 400) % 24 | 0]!, 6);
      if (i === 40 * 60) crowd.avoid.set(0, 0, 0);
      crowd.update(dt, cam);
      all.forEach((w, n) => {
        read[n]!(a[n]!);
        const doing = `${w.mode} ${w.bearing?.doing ?? ""} ${w.carry ?? ""}`;
        for (let s = 0; s < 2; s++) {
          const now = a[n]![s]!;
          for (let j = 0; j < 12; j++) { back = Math.min(back, now[j]!); if (i > 2 && j) { const v = Math.abs(now[j]! - was[n]![s]![j]!) / dt; if (v > jump) { jump = v; what = `${n} ${before[n]} > ${doing}, joint ${j} of ${s} at ${(i * dt).toFixed(2)}`; } } }
          if (!w.bearing?.doing && !w.carry) { if (wrong(now)) not++; else relaxed++; }
          for (let j = 0; j < 19; j++) was[n]![s]![j] = now[j]!;
        }
        before[n] = doing;
      });
    }
    expect(back).toBeGreaterThan(-10.5);
    expect(relaxed).toBeGreaterThan(50000);
    expect(not / relaxed, `${not} of ${relaxed}`).toBeLessThan(0.01);
    // (whoever's far off is posed every few frames, and does that much more in one)
    expect(jump, what).toBeLessThan(500);
  }, 400_000);
});
