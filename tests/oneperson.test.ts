import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Bearing } from "../src/engine/animation/Bearing";
import { stanceFor, type Stance } from "../src/engine/animation/Stance";
import { HUNG } from "../src/engine/character/people/cloak";
import { wearFor } from "../src/engine/character/people/look";
import { OLD, personaLooking, personaOf, type Persona } from "../src/engine/character/persona";
import { Crowd, type Walker } from "../src/playground/crowd/Crowd";
import { driverOf } from "../src/playground/drive/TrafficCabs";
import { drawDriver, Driver, whoDrives } from "../src/world/traffic/drivers";
import { Character } from "../src/engine/character/Character";
import { playerAssets } from "./helpers/character";
import { seeded } from "./helpers/puppets";

/** One person is the same person at the wheel, pulled out of the car, walking and standing: all of it from who they are, one seed. */
beforeEach(() => { vi.spyOn(Math, "random").mockImplementation(seeded(6)); });
afterEach(() => { vi.restoreAllMocks(); });

/** what makes them who they are, without the years */
const temper = (p: Persona) => [p.sociable, p.hurry, p.bold, p.careful, p.energy, p.heavy];
type Inside = { stance?: { stance: Stance }; bearing?: Bearing };

describe("one person", () => {
  it("is the same whatever their looks say of their age: the years take off them what they take off anybody", () => {
    let old = 0, young = 0;
    for (let i = 0; i < 400; i++) {
      const s = i * 7919 + 5, p = personaOf(s), o = personaLooking(s, true), y = personaLooking(s, false);
      expect(personaOf(s, { age: p.age })).toEqual(p);
      expect(o.age).toBeGreaterThanOrEqual(OLD); expect(y.age).toBeLessThan(OLD);
      expect(p.age >= OLD ? o : y).toEqual(p);
      // (given an age from outside, who they are was drawn again from the start, a different person each time: 0.3 apart on average)
      const far = Math.max(...temper(o).map((v, k) => Math.abs(v - temper(p)[k]!))), room = 0.55 * Math.abs(o.age - p.age) + 1e-9;
      expect(far, `${s}`).toBeLessThanOrEqual(room);
      if (p.age >= OLD) old++; else young++;
    }
    expect(old).toBeGreaterThan(20); expect(young).toBeGreaterThan(200);
  });

  it("looks as old at the wheel as they are, and drives, stands and walks as the same person", async () => {
    const assets = await playerAssets(), crowd = new Crowd(new THREE.Scene(), assets), cam = new THREE.PerspectiveCamera(60, 1.7, 0.1, 500), up = new THREE.Vector3(0, 1, 0);
    crowd.ground = () => ({ y: 0, normal: up });
    crowd.zone = { x0: -8, x1: 8, z0: -8, z1: 8 };
    crowd.avoid.set(0, 0, -100);
    cam.position.set(0, 2, -10); cam.lookAt(0, 1, 0); cam.updateMatrixWorld(true);
    let elders = 0, stood = 0;
    for (let uid = 1; uid < 400 && (elders < 3 || stood < 8); uid++) {
      const { seed, params } = driverOf(uid, false), is = personaOf(seed), elder = is.age >= OLD;
      if (!elder && stood >= 8) continue;
      expect(seed).toBe(whoDrives(uid));
      // (as old as they are, so as old as they look)
      expect(wearFor(seed, { place: "street", driving: true, elder }).age >= 58).toBe(elder);
      expect(params.look.wear).toBeDefined();
      // how they drive, and what they do at the wheel
      const d = drawDriver(new Driver(), 3, uid, "sedan");
      expect(d.person).toBe(seed); expect(d.kind).toBe(is.kind);
      // out of the car: the same person on foot
      const c = new Character(assets, params);
      c.root.position.set((uid % 5) - 2, 0, (uid % 3) - 1);
      const { walker } = crowd.adopt(c, seed, null, elder), w = walker as Walker & Inside, q = c.params;
      expect(w.persona.is).toEqual(is);
      expect(w.persona.elder).toBe(elder);
      crowd.stay(w, 99, 0);
      for (let i = 0; i < 50; i++) crowd.update(1 / 30, cam);
      expect(w.persona.is).toEqual(is);
      const f = q.look.wear!.figure as { parts: readonly string[]; belly?: number };
      expect(w.stance, "stands their own way").toBeDefined();
      expect(w.stance!.stance).toEqual(stanceFor(is, { weight: q.weight, muscle: q.muscle, woman: q.sex === "female", belly: (q as { belly?: number }).belly ?? f.belly, robe: f.parts.some(n => HUNG.has(n)) }));
      expect(w.bearing!.habit.breath).toBe(w.persona.gait.breath);
      stood++; if (elder) elders++;
      crowd.park(w);
    }
    expect(elders).toBeGreaterThanOrEqual(3);
    expect(stood).toBeGreaterThanOrEqual(8);
  }, 120000);
});
