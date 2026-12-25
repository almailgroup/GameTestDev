import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STOOD, gaitOf, PLAYER_GAIT, type Gait } from "../src/engine/character/gait";
import { HUNG } from "../src/engine/character/people/cloak";
import { personaOf } from "../src/engine/character/persona";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { Player } from "../src/engine/player/Player";
import { Crowd, type Walker } from "../src/playground/crowd/Crowd";
import { PLAYER, playerAssets } from "./helpers/character";
import { measure } from "./helpers/gaits";
import { seeded } from "./helpers/puppets";

/**
 * One walk a person: the record made of who they are in the body they have is the one their pace, their bearing
 * and their walking layer all read, in the crowd and for the player; and its bounce is in their hips.
 */
beforeEach(() => { vi.spyOn(Math, "random").mockImplementation(seeded(4)); });
afterEach(() => { vi.restoreAllMocks(); });

const up = new THREE.Vector3(0, 1, 0);
type Inside = { own?: { gait: Gait }; bearing?: { habit: { stoop: number; breath: number; swing: readonly [number, number]; roll: number; runSwing?: number; runArms?: number; runLean?: number } } };

describe("one gait a person", () => {
  it("is what the crowd goes by: the pace, the bearing and the walking layer of each from the one record of who they are", async () => {
    const assets = await playerAssets(), crowd = new Crowd(new THREE.Scene(), assets), cam = new THREE.PerspectiveCamera(60, 1.7, 0.1, 500);
    crowd.ground = () => ({ y: 0, normal: up });
    crowd.zone = { x0: -12, x1: 12, z0: -12, z1: 12 };
    crowd.avoid.set(0, 0, -300);
    crowd.fill(14, 21);
    cam.position.set(0, 14, -22); cam.lookAt(0, 1, 0); cam.updateMatrixWorld(true);
    for (let i = 0; i < 240; i++) crowd.update(1 / 60, cam);
    let layered = 0;
    for (const w of crowd.people) {
      const q = w.c.params, parts = q.look?.wear?.figure.parts ?? [], me = w as Walker & Inside;
      // (the same person as anything else that asks who this seed is)
      expect(w.persona.is).toEqual(personaOf(w.seed));
      const body = { height: q.height, weight: q.weight, woman: q.sex === "female", robe: parts.some(n => HUNG.has(n)), shoes: parts.includes("sandals_m") ? "sandals" as const : "flat" as const };
      expect(w.persona.gait).toEqual(gaitOf(w.persona.is, { ...body, doing: w.persona.kind === "jogger" ? "jog" : undefined }));
      expect(w.persona.speed).toBe(w.persona.kind === "jogger" ? w.persona.gait.jog : w.persona.gait.walk);
      if (me.own && !w.fleeing) { layered++; expect(me.own.gait).toBe(w.persona.gait); }
      if (me.bearing) {
        const h = me.bearing.habit;
        expect(h.stoop).toBe(STOOD * w.persona.gait.lean);
        expect(h.breath).toBe(w.persona.gait.breath);
        // (their arms' swing and drive, and the chest's tip from foot to foot, are the walking layer's alone: never there twice)
        expect(h.swing).toEqual([1, 1]);
        expect(h.roll).toBe(0);
        expect(h.runSwing ?? 1).toBe(1);
        expect(h.runArms ?? 0).toBe(0);
        expect(h.runLean ?? 0).toBe(0);
      }
    }
    expect(layered).toBeGreaterThan(8);
    // running for it: the same person in a hurry (their own run, a runner's arms), and back to their walk after
    const w = crowd.people.find(o => (o as Inside).own && o.persona.kind !== "jogger" && !o.away)! as Walker & Inside;
    w.fleeing = true;
    for (let i = 0; i < 30; i++) crowd.update(1 / 60, cam);
    expect(me(w).style).toBe("late");
    expect(me(w).run).toBe(w.persona.gait.run);
    expect(me(w).runSwing).toBeGreaterThan(w.persona.gait.runSwing);
    w.fleeing = false;
    for (let i = 0; i < 30; i++) crowd.update(1 / 60, cam);
    expect(me(w)).toBe(w.persona.gait);
    function me(o: Walker & Inside): Gait { return o.own!.gait; }
  }, 120000);

  it("isn't worked out for people too far off to see it by, only how fast and how long they step; and comes and goes by degrees", async () => {
    const assets = await playerAssets(), crowd = new Crowd(new THREE.Scene(), assets), cam = new THREE.PerspectiveCamera(60, 1.7, 0.1, 500), at = new THREE.Vector3();
    crowd.ground = () => ({ y: 0, normal: up });
    crowd.zone = { x0: -400, x1: 400, z0: -5000, z1: 5000 };
    crowd.avoid.set(0, 0, -3000);
    crowd.fill(8, 5);
    crowd.people.forEach((w, i) => { w.c.root.position.set((i - 3.5) * 1.6, 0, 0); Object.assign(w, { heading: 0, mode: "walk", v: 0, party: undefined, until: 0 }); w.persona = { ...w.persona, stops: 0 }; });
    let was: THREE.Vector3[] | null = null, before: THREE.Vector3[] | null = null, jump = 0;
    const step = (far: number) => {
      const z = crowd.people.reduce((n, w) => n + w.c.root.position.z, 0) / 8;
      crowd.people.forEach((w, i) => { w.mode = "walk"; w.target.set((i - 3.5) * 1.6, w.c.root.position.z + 60); });
      cam.position.set(0, 2, z - far); cam.lookAt(0, 1, z); cam.updateMatrixWorld(true);
      crowd.update(1 / 60, cam);
      const now = crowd.people.map(w => w.c.bone("Head")!.getWorldPosition(at).clone().sub(w.c.root.position));
      if (was && before) now.forEach((q, i) => { jump = Math.max(jump, q.distanceTo(was![i]!.clone().multiplyScalar(2).sub(before![i]!))); });
      before = was; was = now;
    };
    const worn = () => crowd.people.filter(w => (w.own as unknown as { given: boolean } | undefined)?.given).length;
    for (let i = 0; i < 150; i++) step(38);
    expect(worn()).toBeGreaterThan(5);
    jump = 0;
    for (let i = 0; i < 90; i++) step(54);
    expect(worn()).toBe(0);
    // (walking on, all of them, their feet still placed)
    for (const w of crowd.people) { expect(w.v).toBeGreaterThan(0.4); expect(w.ik).toBeDefined(); }
    for (let i = 0; i < 90; i++) step(38);
    expect(worn()).toBeGreaterThan(5);
    // (a runner's head goes that much in the ordinary way)
    expect(jump).toBeLessThan(0.055);
  }, 120000);

  it("is the player's too: who he is, in the cycle made for him", async () => {
    const assets = await playerAssets(), world = await PhysicsWorld.create();
    world.addBox({ x: 60, y: 1, z: 60 }, { x: 0, y: -0.5, z: 0 });
    const p = new Player(assets, world, PLAYER, new THREE.Vector3(0, 0, 0), 0), own = (p as unknown as { own: { gait: Gait } }).own;
    expect(own.gait).toBe(PLAYER_GAIT);
    const who = personaOf(1459);
    p.persona = who;
    const g = gaitOf(who, { hero: true, height: PLAYER.height, weight: PLAYER.weight, woman: false }), plain = gaitOf(who, { height: PLAYER.height, weight: PLAYER.weight });
    expect(own.gait).toEqual(g);
    // (his own paces, breath and run; the walk and run cycles as they were made for him, whoever he is)
    for (const k of ["walk", "run", "jog", "runs", "loose", "breath", "droop", "runWide", "runFist", "phase"] as const) expect(g[k], k).toEqual(plain[k]);
    for (const k of ["step", "runStep", "bounce", "soft", "sway", "hipDrop", "hipTurn", "shoulders", "lean", "runLean", "drive", "swing", "runSwing", "elbow", "runElbow", "wide", "chin", "toeOut", "width", "lift", "runLift", "limp", "heavy"] as const) expect(g[k], k).toEqual(PLAYER_GAIT[k]);
    p.persona = null;
    expect(own.gait).toBe(PLAYER_GAIT);
  }, 60000);

  it("puts their bounce in their hips: up on their toes, or gliding, at the same pace", async () => {
    const assets = await playerAssets();
    // (two people as their seeds make them, the springiest and the flattest of a few hundred who walk the plain way otherwise)
    const all = Array.from({ length: 400 }, (_, i) => gaitOf(personaOf(i * 7919 + 13))).filter(g => !g.limp && g.soft < 0.004 && g.heavy < 0.3);
    const high = all.reduce((a, b) => (b.bounce > a.bounce ? b : a)), low = all.reduce((a, b) => (b.bounce < a.bounce ? b : a));
    expect(high.bounce).toBeGreaterThan(low.bounce * 2.5);
    const [a, b] = measure(assets, [{ gait: { ...high, step: 1 }, v: 1.3 }, { gait: { ...low, step: 1 }, v: 1.3 }], 4);
    // (deeper dips between one foot and the next, never higher than the legs reach: a quarter more rise and fall, 1.5 cm)
    expect(a!.bounce).toBeGreaterThan(b!.bounce * 1.25);
    expect(a!.bounce - b!.bounce).toBeGreaterThan(0.015);
    expect(a!.slide * 100).toBeLessThan(4);
    expect(b!.slide * 100).toBeLessThan(4);
  }, 120000);

  it("two side by side go at one cadence, and never foot for foot", async () => {
    const assets = await playerAssets(), crowd = new Crowd(new THREE.Scene(), assets), cam = new THREE.PerspectiveCamera(60, 1.7, 0.1, 500);
    crowd.ground = () => ({ y: 0, normal: up });
    crowd.zone = { x0: -200, x1: 200, z0: -500, z1: 500 };
    crowd.avoid.set(0, 0, -300);
    crowd.fill(12, 33);
    const p = (w: Walker) => w.c.root.position, x = (i: number) => (i >> 1) * 6 + (i % 2) * 0.75 - 15;
    crowd.people.forEach((w, i) => { p(w).set(x(i), 0, 0); Object.assign(w, { heading: 0, v: 0, carry: undefined, cup: undefined, party: undefined }); w.persona = { ...w.persona, kind: "stroller", stops: 0, elder: false, speed: 1.2 }; });
    const level = [0, 0, 0, 0, 0, 0], both = [0, 0, 0, 0, 0, 0];
    for (let k = 0; k < 14 * 60; k++) {
      const z = p(crowd.people[0]!).z;
      crowd.people.forEach((w, i) => { w.mode = "walk"; w.target.set(x(i), p(w).z + 60); w.pace = 1; w.beside = i % 2 ? crowd.people[i - 1] : undefined; });
      cam.position.set(0, 6, z - 14); cam.lookAt(0, 1, z); cam.updateMatrixWorld(true);
      crowd.update(1 / 60, cam);
      if (k > 5 * 60) for (let i = 0; i < 12; i += 2) {
        const a = crowd.people[i]!.mm!, b = crowd.people[i + 1]!.mm!, clip = a.db.clips[a.clip];
        if (!clip?.loops || b.db.clips[b.clip]?.name !== clip.name) continue;
        // (a loop is four steps: two feet coming down within a sixteenth of a second of each other, whichever they are)
        const T = clip.duration / 4, d = Math.abs(((((a.time - b.time) % T) + 1.5 * T) % T) - T / 2);
        both[i / 2]!++; if (d < 1 / 16) level[i / 2]!++;
      }
    }
    expect(both.filter(n => n > 200).length).toBeGreaterThanOrEqual(3);
    both.forEach((n, i) => { if (n > 200) expect(level[i]! / n, `pair ${i}`).toBeLessThan(0.06); });
  }, 120000);
});
