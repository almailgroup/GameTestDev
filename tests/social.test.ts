import { readFileSync } from "node:fs";
import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Manners } from "../src/engine/animation/Manners";
import { alike, gaitOf, OLD } from "../src/engine/character/gait";
import { personFor, wearFor } from "../src/engine/character/people/look";
import { personaOf } from "../src/engine/character/persona";
import { Crowd, type Walker } from "../src/playground/crowd/Crowd";
import { player, playerAssets } from "./helpers/character";
import type { Task } from "../src/playground/crowd/CityLife";
import { seeded, street } from "./helpers/puppets";

/** A street of people, each their own: no two walking alike, no two near each other at the same thing at once. */
beforeEach(() => { vi.spyOn(Math, "random").mockImplementation(seeded(11)); });
afterEach(() => { vi.restoreAllMocks(); });

const up = new THREE.Vector3(0, 1, 0);
/** `n` people with bodies on a flat square, seen from close by */
async function square(n: number, seed: number, half = 6) {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(60, 1.7, 0.1, 500);
  cam.position.set(0, 1.8, -half - 3); cam.lookAt(0, 1.2, 0); cam.updateMatrixWorld(true);
  const crowd = new Crowd(scene, await playerAssets());
  crowd.ground = () => ({ y: 0, normal: up }) as never;
  crowd.zone = { x0: -half, x1: half, z0: -half, z1: half };
  crowd.avoid.set(0, 0, -60);
  crowd.fill(n, seed);
  return { crowd, cam };
}

describe("a street of people", () => {
  it("are all laid out alike however differently they've spent the last minute (or every field is looked up the slow way)", async () => {
    const { crowd, cam } = await square(24, 5), all = crowd.people, keys = () => new Set(all.map(w => Object.keys(w).join(",")));
    const first = [...keys()][0]!;
    for (let i = 0; i < 45 * 30; i++) crowd.update(1 / 30, cam);
    // (sat down, got up, parked, back as somebody new, pulled out of a car)
    crowd.sit(all[0]!, 4, 0, "M_interaction_bench_idle_loop");
    crowd.park(all[1]!);
    crowd.whereAt = () => ({ place: "street" }) as never;
    crowd.place(all[1]!, 1, 1, 0, 0);
    crowd.park(all[2]!);
    crowd.adopt(all[2]!.c, 77);
    for (let i = 0; i < 8 * 30; i++) crowd.update(1 / 30, cam);
    expect(all.some(w => w.phone !== undefined || w.did !== undefined)).toBe(true);
    expect([...keys()]).toEqual([first]);
    // (and every field there is, there from the start: one added to the type and not to `walkerFor`, that comes along
    // later, has whoever has it laid out unlike the rest)
    const src = readFileSync("src/playground/crowd/Crowd.ts", "utf8"), from = src.indexOf("export interface Walker {"), fields = [...src.slice(from, src.indexOf("\n}", from)).matchAll(/^ {2}(\w+)\??:/gm)].map(m => m[1]!);
    expect(fields.length).toBeGreaterThan(90);
    expect(new Set(first.split(","))).toEqual(new Set(fields));
  }, 120_000);

  it("has nobody who walks as somebody else there does, and paces from a dawdle to a march", async () => {
    const { crowd } = await square(24, 4), all = crowd.people, g = all.map(w => w.persona.gait);
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) expect(alike(g[i]!, g[j]!), `${i} ${j}`).toBe(false);
    const pace = all.filter(w => w.persona.kind !== "jogger").map(w => w.persona.speed).sort((a, b) => a - b);
    expect(pace[pace.length - 1]! / pace[0]!).toBeGreaterThan(1.8);
    // (not in two or three lumps: the middle of the street is spread too)
    expect(pace[Math.floor(pace.length * 0.75)]! - pace[Math.floor(pace.length * 0.25)]!).toBeGreaterThan(0.25);
    expect(new Set(all.map(w => w.persona.gait.style)).size).toBeGreaterThanOrEqual(5);
    expect(new Set(all.map(w => w.persona.kind)).size).toBeGreaterThanOrEqual(4);
    // whoever looks old is old, whoever's out for a run isn't
    for (const w of all) { expect(w.persona.elder).toBe(w.persona.is.age >= 0.72); if (w.persona.kind === "jogger") expect(w.persona.elder).toBe(false); }
  }, 60_000);

  it("stood about for a minute: no two near each other at the same thing at once, nobody at the same thing twice running, and plenty of different things", async () => {
    const { crowd, cam } = await square(12, 9, 5), all = crowd.people;
    all.forEach((w, i) => { crowd.place(w, -3.75 + (i % 6) * 1.5, (i < 6 ? 0 : 2.2), Math.PI, 0); crowd.stay(w, 999, Math.PI); });
    const last = new Map<Walker, string | null>(), runs = new Map<Walker, string[]>(), seen = new Set<string>();
    let together = 0, busy = 0, frames = 0, most = 0;
    for (let i = 0; i < 60 * 30; i++) {
      crowd.update(1 / 30, cam);
      const now = all.map(w => w.bearing?.doing ?? null);
      let n = 0;
      for (let a = 0; a < all.length; a++) {
        const w = all[a]!, what = now[a]!;
        if (what) { n++; seen.add(what); }
        if (what && last.get(w) !== what) (runs.get(w) ?? runs.set(w, []).get(w)!).push(what);
        last.set(w, what);
        for (let b = a + 1; b < all.length; b++) if (what && now[b] === what) together++;
      }
      busy += n; frames++;
      most = Math.max(most, n);
    }
    expect(together).toBe(0);
    for (const [, r] of runs) for (let k = 1; k < r.length; k++) expect(r[k], r.join()).not.toBe(r[k - 1]);
    // (most of them had their hands at something at some point; never all of them at once, and never nobody for long)
    expect(runs.size).toBeGreaterThanOrEqual(9);
    expect(seen.size).toBeGreaterThanOrEqual(6);
    expect(busy / frames).toBeGreaterThan(1.5);
    expect(most).toBeLessThan(all.length);
  }, 60_000);

  it("in the heat somebody wipes their brow; not when it's cool", async () => {
    const count = async (heat: number) => {
      const { crowd, cam } = await square(8, 9, 5);
      crowd.heat = heat;
      crowd.people.forEach((w, i) => { crowd.place(w, -4 + i * 1.2, 0, Math.PI, 0); crowd.stay(w, 999, Math.PI); });
      let n = 0;
      for (let i = 0; i < 60 * 20; i++) { crowd.update(1 / 20, cam); if (crowd.people.some(w => w.bearing?.doing === "brow")) n++; }
      return n;
    };
    expect(await count(1)).toBeGreaterThan(20);
    expect(await count(0)).toBe(0);
  }, 60_000);

  it("somebody with a phone has it out now and then: to the ear, or read; in the left hand, and put away again", async () => {
    const { crowd, cam } = await square(10, 3, 9), all = crowd.people;
    all.forEach((w, i) => { w.persona = { ...w.persona, own: i < 8 ? "phone" : null, calls: i % 2 === 0, reads: i % 4 < 2, walks: null }; if (i < 4) { crowd.place(w, -6 + i * 4, 7, Math.PI, 0); crowd.stay(w, 999, Math.PI); } });
    const on = new Map<Walker, number>(), kinds = new Set<string>();
    let wrong = 0, held = 0, ear = 0;
    for (let i = 0; i < 150 * 20; i++) {
      crowd.update(1 / 20, cam);
      for (const w of all) {
        if (!w.phone) continue;
        on.set(w, (on.get(w) ?? 0) + 1 / 20);
        kinds.add(w.phone);
        if (w.persona.own !== "phone" || w.carry || w.cup || (w.phone === "read" && w.mode === "walk" && !w.persona.reads)) wrong++;
        // (in the left hand, where it's drawn: up in front of the chest to be read, or by the ear)
        const b = w.bearing;
        if (b && b.phoneShown > 0.5) {
          held++;
          const hand = w.c.bone("hand_l")!.getWorldPosition(new THREE.Vector3()), head = w.c.bone("Head")!.getWorldPosition(new THREE.Vector3());
          if (hand.distanceTo(b.phone) > 0.02) wrong++;
          // (once it's there: it takes most of a second to bring it up)
          const there = b.phoneShown > 0.95;
          if (b.atEar > 0.5) { ear++; if (w.phone !== "call" || (there && hand.distanceTo(head) > 0.2 * w.c.scale)) wrong++; }
          else if (w.phone !== "read" || (there && (hand.y > head.y - 0.12 * w.c.scale || hand.y < head.y - 0.6 * w.c.scale))) wrong++;
        }
      }
    }
    expect(wrong).toBe(0);
    expect(on.size).toBeGreaterThanOrEqual(6);
    expect([...kinds].sort()).toEqual(["call", "read"]);
    // (now and then: each of them a part of the time, none of them all of it)
    let all_ = 0;
    for (const [, t] of on) { expect(t).toBeLessThan(110); all_ += t; }
    expect(all_ / on.size).toBeGreaterThan(8);
    expect(held).toBeGreaterThan(all_ * 20 * 0.7);
    expect(ear).toBeGreaterThan(100);
    expect(all.slice(8).some(w => w.phone)).toBe(false);
  }, 60_000);

  it("a driver pulled out of a car is as old on their feet as they looked at the wheel", async () => {
    const { crowd } = await square(6, 3), c = crowd.people[0]!.c;
    let old = 0, young = 0;
    for (let seed = 1; seed < 4000 && (old < 6 || young < 6); seed++) {
      const years = wearFor(seed, { place: "street", driving: true }).age, is = personaOf(seed);
      // (only those whose seed alone would say otherwise)
      if (years >= 58 === is.age >= OLD) continue;
      if (years >= 58 ? old++ >= 6 : young++ >= 6) continue;
      crowd.park(crowd.people[0]!);
      c.params = personFor(seed, { place: "street", driving: true });
      const { walker: w } = crowd.adopt(c, seed);
      expect(w.persona.elder, `${seed}: ${years} years`).toBe(years >= 58);
      expect(w.persona.gait.style === "elder").toBe(years >= 58);
      // (slower than the same person would go at thirty)
      if (years >= 58) expect(w.persona.gait.walk).toBeLessThan(gaitOf(personaOf(seed, { age: 0.3 })).walk - 0.08);
    }
    expect(old).toBeGreaterThan(5);
    expect(young).toBeGreaterThan(5);
  }, 60_000);

  it("somebody new comes back out of a door as the same sort of person, walking like nobody there", async () => {
    const { crowd } = await square(10, 6);
    crowd.whereAt = () => ({ place: "street" }) as never;
    for (const w of crowd.people.slice(0, 6)) {
      const was = w.persona, seed = w.seed;
      crowd.park(w);
      crowd.place(w, 1, 1, 0, 0);
      expect(w.seed).not.toBe(seed);
      expect(w.persona.kind).toBe(was.kind);
      expect(w.persona.elder).toBe(was.elder);
      expect(w.persona.is.seed).toBe(w.seed);
      for (const o of crowd.people) if (o !== w && !o.away) expect(alike(o.persona.gait, w.persona.gait)).toBe(false);
    }
  }, 60_000);

  it("kept waiting, the restless walk up and down by where they wait, and the rest stay where they are", () => {
    const s = street(14, {}, 5, new THREE.Vector3(0, 0, -30));
    s.life.add([], [-12, -4, 4, 12].map(x => ({ kind: "wait" as const, x, y: 0, z: 6, heading: Math.PI, r: 1.5, room: 4, what: "bus" })), []);
    s.crowd.people.forEach((w, i) => { w.persona = { ...w.persona, waits: i % 2 ? "paces" : i % 4 ? "still" : "shifts" }; });
    const far = new Map<Walker, number>(), time = new Map<Walker, number>();
    for (let i = 0; i < 300 * 20; i++) {
      s.step(1 / 20);
      for (const w of s.crowd.people) {
        const t = w.task as Task | undefined;
        if (w.away || t?.kind !== "wait" || (t.coming && !t.back) || !t.slot) continue;
        expect(w.waiting).toBe(true);
        // (with their phone out they stand and read it)
        if (w.carry && w.persona.waits === "paces") continue;
        const p = w.c.root.position;
        far.set(w, Math.max(far.get(w) ?? 0, Math.hypot(p.x - t.slot[0], p.z - t.slot[1])));
        time.set(w, (time.get(w) ?? 0) + 1 / 20);
      }
    }
    const long = [...far.keys()].filter(w => time.get(w)! > 25), pacers = long.filter(w => w.persona.waits === "paces"), rest = long.filter(w => w.persona.waits !== "paces");
    expect(pacers.length).toBeGreaterThan(0);
    expect(rest.length).toBeGreaterThan(0);
    for (const w of pacers) { expect(far.get(w)!).toBeGreaterThan(1.2); expect(far.get(w)!).toBeLessThan(3.6); }
    for (const w of rest) expect(far.get(w)!).toBeLessThan(0.9);
    // (and nobody's still marked as waiting once they've gone)
    for (const w of s.crowd.people) if ((w.task as Task | undefined)?.kind !== "wait" && (w.task as Task | undefined)?.kind !== "queue") expect(!!w.waiting).toBe(false);
  });

  it("talking, the lively put their whole arm into it and the quiet a turn of the wrist; and the head goes with the words", async () => {
    const c = await player(), at = (n: string) => c.bone(n)!.getWorldPosition(new THREE.Vector3()), look = () => new THREE.Vector3(0, 0, 1).applyQuaternion(c.bone("Head")!.getWorldQuaternion(new THREE.Quaternion()));
    c.root.updateMatrixWorld(true);
    const reach = (lively: number, hand: boolean) => {
      const m = new Manners(c, () => 0.5), lo = new THREE.Vector3(9, 9, 9), hi = new THREE.Vector3(-9, -9, -9), was = new THREE.Vector3();
      m.lively = lively;
      if (hand) m.start("talk", 6); else m.speak(6);
      let head = 0, fastest = 0, mean = 0, n = 0;
      c.update(0);
      const rest = look();
      for (let i = 0; i < 7.5 * 60; i++) {
        c.update(0);
        m.apply(1 / 60, 0);
        const h = at("hand_r");
        if (i) fastest = Math.max(fastest, h.distanceTo(was) * 60);
        was.copy(h);
        if (i > 60 && i < 300) { lo.min(h); hi.max(h); head = Math.max(head, look().angleTo(rest)); mean += h.y; n++; }
      }
      expect(m.idle).toBe(true);
      expect(fastest).toBeLessThan(4.5);
      return { size: hi.sub(lo).length(), head, height: mean / n };
    };
    const quiet = reach(0.5, true), loud = reach(1.5, true), mute = reach(1, false);
    expect(loud.size).toBeGreaterThan(quiet.size * 1.8);
    expect(loud.height).toBeGreaterThan(quiet.height + 0.05);
    expect(loud.head).toBeGreaterThan(quiet.head * 1.8);
    expect(quiet.head).toBeGreaterThan(0.015);
    // (no hand in it: the head still goes, and the arm hangs)
    expect(mute.head).toBeGreaterThan(0.04);
    expect(mute.size).toBeLessThan(0.03);
    // the liveliest talk with both hands some of the time, each hand in its own time; never with one that's holding something, and the quiet never
    const left = (lively: number, free: boolean) => {
      let turns = 0, both = 0, apart = 0, n = 0;
      const m = new Manners(c, () => 0.5), hung = at("hand_l").y, was = [new THREE.Vector3(), new THREE.Vector3()], v = [new THREE.Vector3(), new THREE.Vector3()];
      m.lively = lively; m.leftFree = free;
      for (let t = 0; t < 14; t++) {
        m.start("talk", 3);
        let up = 0;
        for (let i = 0; i < 4.5 * 60; i++) {
          c.update(0); m.apply(1 / 60, 0);
          const l = at("hand_l"), r = at("hand_r");
          if (i > 60 && i < 150) {
            if (l.y > hung + 0.12 * c.scale) up++;
            v[0]!.subVectors(l, was[0]!); v[1]!.subVectors(r, was[1]!);
            // (not mirrors of each other: as often as not one's rising while the other falls)
            if (up && Math.abs(v[0]!.y) > 1e-4 && Math.abs(v[1]!.y) > 1e-4) { n++; if (v[0]!.y * v[1]!.y < 0) apart++; }
          }
          was[0]!.copy(l); was[1]!.copy(r);
        }
        expect(m.idle).toBe(true);
        turns++; if (up > 45) both++;
      }
      return { turns, both, apart: n ? apart / n : 0 };
    };
    const two = left(1.4, true), held = left(1.4, false), shy = left(0.9, true);
    expect(two.both).toBeGreaterThan(2);
    expect(two.both).toBeLessThan(two.turns);
    expect(two.apart).toBeGreaterThan(0.2);
    expect(held.both).toBe(0);
    expect(shy.both).toBe(0);
  });

  it("a crash turns heads all round; some on the pavement stop to look, the more the worse it was, the hurried go on, and nobody indoors knows of it", async () => {
    const { crowd, cam } = await square(24, 8, 12), all = crowd.people;
    for (const w of all) w.phoneNext = 1e9;
    for (let i = 0; i < 90; i++) crowd.update(1 / 30, cam);
    const indoors = new Set(all.slice(0, 3));
    for (const w of indoors) w.floored = true;
    // (a touch: nothing)
    crowd.crash(0, 0, 1);
    expect(all.some(w => w.watch || (w.alertTill ?? 0) > crowd.now)).toBe(false);
    const tell = (dv: number) => {
      const walking = all.filter(w => w.mode === "walk" && !w.fleeing && !crowd.busy(w));
      crowd.crash(0, 0, dv);
      const near = all.filter(w => !indoors.has(w) && (w.mode === "walk" || w.mode === "stand") && Math.hypot(w.c.root.position.x, w.c.root.position.z) < 16);
      // everybody out of doors and near looks round at it
      for (const w of near) { if (w.fleeing) continue; expect(w.alertTill ?? 0).toBeGreaterThan(crowd.now); expect(Math.hypot(w.alert!.x, w.alert!.z)).toBeLessThan(0.01); }
      for (const w of indoors) { expect(w.watch).toBe(undefined); expect((w.alertTill ?? 0) > crowd.now).toBe(false); }
      const stopped = walking.filter(w => w.watch && w.mode === "stand");
      for (const w of stopped) { expect(w.persona.onFight).toBe("watch"); expect(w.until - crowd.now).toBeLessThan(11); }
      // (and they've gone on again in a while)
      for (let i = 0; i < 14 * 30; i++) { for (const w of indoors) w.floored = true; crowd.update(1 / 30, cam); }
      for (const w of stopped) expect(w.watch).toBe(undefined);
      return stopped.length / Math.max(1, walking.length);
    };
    let bump = 0, wreck = 0;
    for (let k = 0; k < 4; k++) { bump += tell(2.5); wreck += tell(9); }
    expect(wreck).toBeGreaterThan(bump);
    expect(wreck).toBeGreaterThan(0.3);
  }, 60_000);

  it("in company the talkers do most of the talking", () => {
    const s = street(4, {}, 8), ring = s.crowd.people, talk = { turnAt: 0 } as { speaker?: Walker; turnAt: number }, secs = new Map<Walker, number>();
    const share = [0.95, 0.5, 0.1, 0.1];
    ring.forEach((w, i) => { s.crowd.place(w, Math.sin(i * 1.57) * 0.7, 5 + Math.cos(i * 1.57) * 0.7, i * 1.57 + Math.PI, 0); w.away = false; w.persona = { ...w.persona, talkative: share[i]! }; s.crowd.stay(w, 999); });
    for (let i = 0; i < 600 * 10; i++) {
      s.crowd.update(1 / 10, s.camera);
      s.life.social.converse(talk, ring);
      if (talk.speaker) secs.set(talk.speaker, (secs.get(talk.speaker) ?? 0) + 0.1);
    }
    const t = ring.map(w => secs.get(w) ?? 0);
    // (everybody gets a word in; the talker three times the quiet ones' share at least)
    for (const x of t) expect(x).toBeGreaterThan(15);
    expect(t[0]!).toBeGreaterThan(t[1]! * 1.3);
    expect(t[0]!).toBeGreaterThan(Math.max(t[2]!, t[3]!) * 3);
  });

  it("nobody walks or stands in time with whoever's near them for long", async () => {
    const { crowd, cam } = await square(24, 5, 10), all = crowd.people, spell = new Map<number, number>();
    let same = 0, pairs = 0, level = 0, longest = 0, long = 0;
    for (let i = 0; i < 45 * 30; i++) {
      crowd.update(1 / 30, cam);
      if (i % 3) continue;
      for (let a = 0; a < all.length; a++) for (let b = a + 1; b < all.length; b++) {
        const A = all[a]!, B = all[b]!, key = a * 100 + b, ma = A.mm, mb = B.mm;
        if (A.mode !== B.mode || A.c.root.position.distanceTo(B.c.root.position) > 9 || !ma || !mb) { spell.delete(key); continue; }
        pairs++;
        const clip = ma.clip >= 0 ? ma.db.clips[ma.clip] : undefined;
        let hit = false;
        if (clip?.loops && ma.clip === mb.clip && ma.db === mb.db) {
          same++;
          const T = A.mode === "walk" ? clip.duration / 2 : clip.duration, d = Math.abs(((((ma.time - mb.time) % T) + 1.5 * T) % T) - T / 2);
          hit = d < 0.2;
        }
        if (!hit) { spell.delete(key); continue; }
        const secs = (spell.get(key) ?? 0) + 0.1;
        spell.set(key, secs);
        level++;
        if (Math.abs(secs - 3) < 0.05) long++;
        longest = Math.max(longest, secs);
      }
    }
    expect(pairs).toBeGreaterThan(20000);
    // (they pass through being in step, as people do, and don't stay in it: of any two who walk to the same clip, a
    // sixth of the time, where left to chance it'd be over a third; nothing for as long as 3 s. Everybody walks to the
    // one loop now, steered round bends (Matcher: the clips for bends slid), where a pair used to share it only a
    // quarter of the time: of all pairs that's 6.3%, not 4.8)
    expect(level / same).toBeLessThan(0.18);
    expect(level / pairs).toBeLessThan(0.07);
    expect(long).toBeLessThanOrEqual(4);
    expect(longest).toBeLessThan(5);
  }, 120_000);

  it("somebody sitting down lowers themselves onto the seat, and gets up off it before they go", async () => {
    const { crowd, cam } = await square(2, 6), [w, o] = crowd.people as [Walker, Walker], hips = () => w.c.bone("pelvis")!.getWorldPosition(new THREE.Vector3()).y / w.c.scale;
    const SEAT = "M_interaction_bench_idle_loop", INTO = "M_interaction_bench_into_F_Lfoot", OUT = "M_interaction_bench_out_to_stand";
    crowd.place(o, 4, 4, 0, 0); crowd.stay(o, 999);
    crowd.place(w, 0, 0, Math.PI, 0);
    w.persona = { ...w.persona, elder: false };
    crowd.stay(w, 99, Math.PI);
    for (let i = 0; i < 60; i++) crowd.update(1 / 30, cam);
    const stood = hips();
    expect(crowd.sit(w, 6, Math.PI, SEAT, INTO, 3.4 - 0.75, OUT, 1.9)).toBe(true);
    const h: number[] = [], clips: string[] = [];
    let fastest = 0, was = stood;
    while (w.seat) {
      crowd.update(1 / 30, cam);
      const y = hips();
      fastest = Math.max(fastest, Math.abs(y - was) * 30); was = y;
      // (on the seat, not over it: the clip's own height, whatever the feet had raised the hips by before)
      if (w.seat && h.length > 60) expect(w.c.body.position.y).toBeCloseTo(0, 3);
      h.push(y);
      if (clips[clips.length - 1] !== w.c.playing) clips.push(w.c.playing);
      expect(h.length).toBeLessThan(30 * 30);
    }
    const at = (secs: number) => h[Math.round(secs * 30)]!;
    // down over a second or so, not at once: still up at a quarter of a second, seated by two and a half
    expect(at(0.25)).toBeGreaterThan(stood - 0.12);
    expect(at(2.5)).toBeLessThan(stood - 0.3);
    // sat through the middle of it
    for (let t = 3; t < h.length / 30 - 2.2; t += 0.5) expect(at(t)).toBeLessThan(stood - 0.3);
    // and on their feet again as they go, never dropped or sprung
    expect(h[h.length - 1]!).toBeGreaterThan(stood - 0.08);
    expect(fastest).toBeLessThan(1.6);
    expect(clips.slice(0, 3)).toEqual([INTO, SEAT, OUT]);
  }, 60_000);

  it("whoever comes up to a seat walks the last step onto it as they came: facing it they turn round, across it they turn a quarter, from beside it they step round in front; and up off it forwards where there's room", async () => {
    const { crowd, cam } = await square(1, 6), w = crowd.people[0] as Walker, face = 0.6, fx = Math.sin(face), fz = Math.cos(face), lx = Math.cos(face), lz = -Math.sin(face);
    const SEAT = "M_interaction_bench_idle_loop", OUT = "M_interaction_bench_out_to_stand";
    const SIT = ([["BL_LFoot", 4.03], ["BL_RFoot", 4], ["BR_LFoot", 4.47], ["BR_RFoot", 3.93], ["F_Lfoot", 3.4], ["F_Rfoot", 3.37], ["L_090_Lfoot", 3.6], ["L_090_Rfoot", 3.9], ["R_090_Lfoot", 3.57], ["R_090_Rfoot", 3.27]] as const).map(([n, t]) => [`M_interaction_bench_into_${n}`, t] as const);
    w.persona = { ...w.persona, elder: false };
    const took = new Set<string>();
    // [how far ahead of the seat and to its left they stand, m; which way they face, from how they'll sit; what they take; room in front]
    for (const [ahead, left, turned, takes, room] of [[0.75, 0, Math.PI, /into_F_/, true], [0.6, 0, Math.PI / 2, /_090_|into_F_/, true], [0.6, 0, -Math.PI / 2, /_090_|into_F_/, true], [-0.17, 0.62, 0, /into_B/, false], [-0.17, -0.62, 0, /into_B/, false]] as const) {
      crowd.place(w, 2 + fx * ahead + lx * left, 1 + fz * ahead + lz * left, face + turned, 0);
      crowd.stay(w, 99, face + turned);
      for (let i = 0; i < 20; i++) crowd.update(1 / 30, cam);
      const p = w.c.root.position, hips = () => w.c.bone("pelvis")!.getWorldPosition(new THREE.Vector3()).y / w.c.scale, stood = hips();
      expect(crowd.sit(w, 5, face, SEAT, SIT, 0, OUT, 1.9, [2, 1], room)).toBe(true);
      expect(w.c.playing).toMatch(takes);
      took.add(w.c.playing);
      // (taken up where it has somebody standing as they stand: a hand's width off at most, and turned the same way)
      const off = w.seatWay!.off;
      expect(Math.hypot(off[0], off[1])).toBeLessThan(0.25);
      expect(Math.abs(off[2])).toBeLessThan(0.3);
      let step = 0, spin = 0, n = 0, ahead1 = 0, was = p.clone(), faced = w.heading, sat = false;
      while (w.seat) {
        crowd.update(1 / 30, cam);
        // never carried: a step's length a third of a second at most, and no faster round than somebody turns
        step = Math.max(step, Math.hypot(p.x - was.x, p.z - was.z)); was.copy(p);
        spin = Math.max(spin, Math.abs(Math.atan2(Math.sin(w.heading - faced), Math.cos(w.heading - faced)))); faced = w.heading;
        if (w.seatIn === undefined && !w.seatUp) {
          // sat: on the seat, facing as it faces, hips down
          expect(Math.hypot(p.x - 2, p.z - 1)).toBeLessThan(0.02);
          expect(Math.abs(Math.atan2(Math.sin(w.heading - face), Math.cos(w.heading - face)))).toBeLessThan(0.03);
          if (!sat) expect(hips()).toBeLessThan(stood - 0.3);
          sat = true;
        }
        if (w.seatUp) ahead1 = (p.x - 2) * fx + (p.z - 1) * fz;
        expect(++n).toBeLessThan(30 * 30);
      }
      expect(sat).toBe(true);
      expect(step * 30).toBeLessThan(2);
      expect(spin * 30).toBeLessThan(6.5);
      // up: a step forward off a bench, where they sat at a table
      if (room) expect(ahead1).toBeGreaterThan(0.35); else expect(Math.abs(ahead1)).toBeLessThan(0.03);
    }
    expect(took.size).toBeGreaterThan(2);
    // (and somebody put there already sat is just sat)
    crowd.place(w, 2, 1, face, 0);
    expect(crowd.sit(w, 5, face, SEAT, undefined, 0, OUT, 1.9, [2, 1], true)).toBe(true);
    expect(w.c.playing).toBe(SEAT);
    expect(w.seatIn).toBe(undefined);
  }, 60_000);

  it("in the rain those who mind it walk faster with a hand up over their head, and in blowing dust all but the hardiest cover their mouths; nobody under a roof does either", async () => {
    const { crowd, cam } = await square(18, 7, 9), all = crowd.people, at = (w: Walker, n: string) => w.c.bone(n)!.getWorldPosition(new THREE.Vector3());
    for (const w of all) { w.persona = { ...w.persona, own: null }; w.phoneNext = 1e9; }
    // (four of them are indoors: in a shop, a café, a lobby)
    const inside = new Set(all.slice(0, 4)), out = all.filter(w => !inside.has(w)), since = new Map<Walker, [string | null, number]>();
    const settled = (w: Walker) => crowd.now - since.get(w)![1] > 1.2;
    const run = (secs: number, of = out) => {
      let v = 0, n = 0;
      for (let i = 0; i < secs * 30; i++) {
        for (const w of inside) w.floored = true;
        crowd.update(1 / 30, cam);
        for (const w of all) { const what = w.bearing?.doing ?? null; if (since.get(w)?.[0] !== what) since.set(w, [what, crowd.now]); }
        for (const w of of) if (w.mode === "walk" && w.v > 0.4 && !w.persona.elder && w.persona.kind !== "jogger") { v += w.v / w.persona.speed; n++; }
      }
      return v / Math.max(1, n);
    };
    const haste = (w: Walker) => (crowd as unknown as { hasteOf(w: Walker): number }).hasteOf(w);
    const dry = run(12);
    for (const w of all) expect(["shield", "mouth"]).not.toContain(w.bearing?.doing);
    crowd.rain = 1;
    const wet = run(12);
    expect(wet).toBeGreaterThan(dry * 1.08);
    // (the timid most, the sure of themselves hardly; the old as they always go; and nobody with a roof over them)
    for (const w of out) { const k = haste(w); if (w.persona.elder) expect(k).toBe(1); else { expect(k).toBeGreaterThan(1.04); if (w.persona.is.bold < 0.3) expect(k).toBeGreaterThan(1.19); } }
    for (const w of inside) expect(haste(w)).toBe(1);
    let up = 0, plain = 0;
    for (const w of out) {
      const minds = w.persona.is.careful > 0.55 || w.persona.is.bold < 0.4;
      if (w.bearing?.doing === "shield") {
        expect(minds).toBe(true);
        // (the hand's over the top of the head and clear of it: not at the brow like a salute, nor on the hair)
        const hand = at(w, "hand_r"), head = at(w, "Head"), s = w.c.scale;
        if (w.mode === "walk" && w.v > 0.4 && settled(w)) { expect(hand.y).toBeGreaterThan(head.y + 0.16 * s); expect(Math.hypot(hand.x - head.x, hand.z - head.z)).toBeLessThan(0.16 * s); up++; }
      } else if (!minds) plain++;
    }
    expect(up).toBeGreaterThan(1);
    expect(plain).toBeGreaterThan(1);
    for (const w of inside) expect(w.bearing?.doing).not.toBe("shield");
    crowd.rain = 0; crowd.dust = 1;
    run(6);
    let over = 0;
    for (const w of out) {
      if (w.bearing?.doing !== "mouth") { expect(w.persona.is.bold >= 0.72 || w.mode !== "walk" && w.mode !== "stand" || !!w.manners?.busy || (w.fidgetUntil ?? 0) > crowd.now).toBe(true); continue; }
      over++;
      if (!settled(w)) continue;
      // (over the nose and mouth: in front of the face and under the eyes, wherever the head's turned)
      const head = w.c.bone("Head")!, f = new THREE.Vector3(0, 0.11, 0.994).transformDirection(head.matrixWorld), u = new THREE.Vector3(0, 0.994, -0.11).transformDirection(head.matrixWorld);
      const d = at(w, "hand_r").sub(at(w, "Head")), s = w.c.scale;
      expect(d.dot(f)).toBeGreaterThan(0.07 * s);
      expect(d.dot(u)).toBeLessThan(-0.02 * s);
      expect(d.length()).toBeLessThan(0.24 * s);
    }
    expect(over).toBeGreaterThan(6);
    // (and those indoors never did, in the rain or the dust)
    for (const w of inside) expect(["shield", "mouth"]).not.toContain(w.bearing?.doing);
    // (and when it clears, hands come down)
    crowd.dust = 0;
    run(3);
    for (const w of all) expect(["shield", "mouth"]).not.toContain(w.bearing?.doing);
  }, 120_000);
});
