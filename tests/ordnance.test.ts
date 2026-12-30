import { describe, expect, test } from "vitest";
import { aimed, armOf, foresee, mayFire, shot, step, struck, type Arm, type P3 } from "../src/world/real/military/ordnance";
import { inRange, RANGE, rangeToWorld, TARGETS } from "../src/world/real/military/range";
import { LOADS } from "../src/world/real/military/program";

const flat = (): number => 100, unit = (x: number, y: number, z: number): P3 => { const d = Math.hypot(x, y, z); return { x: x / d, y: y / d, z: z / d }; };
const from = (t: P3, back: number, up: number, way = 0.4): { at: P3; to: P3 } => { const at = { x: t.x - Math.sin(way) * back, y: 100 + up, z: t.z - Math.cos(way) * back }; return { at, to: unit(t.x - at.x, t.y - at.y, t.z - at.z) }; };
const tank = TARGETS.find(t => t.id === "park-1")!, foot = { x: tank.x, y: 101, z: tank.z };
const fly = (arm: Arm, at: P3, to: P3, v = 200, aim = null as typeof tank | null) => { const s = shot(arm, at, { x: to.x * v, y: to.y * v, z: to.z * v }, to, aim); let r = step(s, 1 / 60, flat), n = 0; while (r === "fly" && n++ < 9000) r = step(s, 1 / 60, flat); return { s, r }; };

describe("what's fired at the range", () => {
  test("the cannon hits what the nose is on from a kilometre and more", () => { const { at, to } = from(foot, 1200, 350), { s, r } = fly("cannon", at, to); expect(r).toBe("down"); expect(Math.hypot(s.at.x - foot.x, s.at.z - foot.z)).toBeLessThan(25); });
  test("a missile bends onto its target from well off to the side", () => {
    const { at, to } = from(foot, 4000, 600), off = unit(to.x + 0.2, to.y, to.z), aim = aimed(at, to, flat)!; expect(aim.group).toBe("park"); const { s, r } = fly("missile", at, off, 230, aim);
    expect(r).toBe("down"); expect(Math.hypot(s.at.x - aim.x, s.at.z - aim.z)).toBeLessThan(6); expect(s.hit?.group).toBe("park");
  });
  test("a bomb falls ahead, where it was foretold", () => {
    const at = { x: RANGE.x, y: 800, z: RANGE.z }, to = unit(0.3, 0, 1), told = foresee("bomb", at, { x: to.x * 220, y: 0, z: to.z * 220 }, to, flat), { s } = fly("bomb", at, to, 220);
    expect(told.t).toBeGreaterThan(10); expect(told.t).toBeLessThan(14); expect(Math.hypot(told.x - s.at.x, told.z - s.at.z)).toBeLessThan(25); expect(Math.hypot(s.at.x - at.x, s.at.z - at.z)).toBeGreaterThan(2200);
  });
  test("nothing may be fired outside the range, nor from inside it at what lies outside", () => {
    const [x, z] = rangeToWorld(0, 0), [ox, oz] = rangeToWorld(0, 9000), [ex, ez] = rangeToWorld(RANGE.hu - 50, 0);
    expect(mayFire({ x, z }, { x: x + 300, z })).toBe(true); expect(mayFire({ x: ox, z: oz }, { x, z })).toBe(false); expect(mayFire({ x, z }, { x: ox, z: oz })).toBe(false); expect(inRange(ex, ez)).toBe(true); expect(mayFire({ x, z }, { x: ex, z: ez })).toBe(false);
    // over the city, whatever it is and wherever it points
    for (const arm of ["cannon", "missile", "bomb"] as const) { const at = { x: 0, y: 700, z: 0 }, to = unit(0, -0.3, 1); expect(aimed(at, to, flat)).toBeNull(); expect(mayFire(at, foresee(arm, at, { x: 0, y: 0, z: 200 }, to, flat))).toBe(false); }
  });
  test("what may be fired comes down inside, from all over the range, every way, diving or level", () => {
    let fired = 0; for (let i = 0; i < 400; i++) {
      const q = (k: number) => { const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return s - Math.floor(s); }, [x, z] = rangeToWorld((q(1) - 0.5) * 6800, (q(2) - 0.5) * 5600), way = q(3) * 6.28, to = unit(Math.sin(way), -q(4) * 0.7, Math.cos(way)), arm = (["cannon", "missile", "bomb"] as const)[i % 3]!;
      const at = { x, y: 250 + q(5) * 1500, z }, v = { x: to.x * 220, y: to.y * 220, z: to.z * 220 }, aim = arm === "missile" ? aimed(at, to, flat) : null; if (!mayFire(at, foresee(arm, at, v, to, flat, aim))) continue; fired++;
      const { s } = fly(arm, at, to, 220, aim); expect(inRange(s.at.x, s.at.z)).toBe(true);
    }
    expect(fired).toBeGreaterThan(60);
  });
  test("a target's struck by its own box", () => { expect(struck(tank.x, 101, tank.z, flat)?.id).toBe("park-1"); expect(struck(tank.x + 9, 101, tank.z, flat)).toBeNull(); expect(struck(tank.x, 110, tank.z, flat)).toBeNull(); });
  test("each thing hung under a plane is one or the other", () => { expect(LOADS.f16.map(w => w && armOf(w))).toEqual(["missile", "missile", "bomb"]); expect(LOADS.b52.every(w => w && armOf(w) === "bomb")).toBe(true); });
});
