import { describe, expect, it } from "vitest";
import { composure, forgiven, greetFor, helloBack, wayWord, type Them } from "../src/game/body/regard";
const man: Them = { woman: false, elder: false, sociable: 0.5, known: 0, cross: 0, free: true, far: 1.5 };
describe("greeting somebody", () => {
  it("never touches a woman he meets in the street, however near or well known", () => {
    for (const far of [0.5, 1.5, 5]) for (const known of [0, 1, 9]) for (const elder of [false, true]) expect(greetFor({ ...man, woman: true, far, known, elder })).toBe("nod");
  });
  it("is a handshake close to, a hand on the heart in passing, and nose to nose only with those he knows", () => {
    expect(greetFor(man)).toBe("shake");
    expect(greetFor({ ...man, far: 5 })).toBe("heart");
    expect(greetFor({ ...man, free: false })).toBe("heart");
    expect(greetFor({ ...man, known: 3 })).toBe("nose");
    expect(greetFor({ ...man, elder: true })).toBe("shake");
    expect(greetFor({ ...man, elder: true, known: 1 })).toBe("nose");
    expect(greetFor({ ...man, known: 5, cross: 0.8 })).toBe("heart");
  });
  it("is always answered, in both languages", () => {
    for (const elder of [false, true]) for (const cross of [0, 1]) for (const luck of [0, 0.9]) { const t = helloBack("shake", { ...man, elder, cross }, luck); expect(t.en).toBeTruthy(); expect(t.ar).toMatch(/[\u0600-\u06ff]/); }
  });
  it("being sorry is enough six times in ten or more, and oftener for somebody good with people", () => {
    expect(forgiven({ ...man, sociable: 0, cross: 0.5 }, 1)).toBeCloseTo(0.6);
    expect(forgiven({ ...man, cross: 0.5 }, 5)).toBeGreaterThan(forgiven({ ...man, cross: 0.5 }, 1));
    expect(forgiven({ ...man, sociable: 1, elder: true }, 5)).toBeLessThanOrEqual(0.95);
    expect([0, 5, 6, 24, 1e5].map(composure)).toEqual([1, 1, 2, 3, 5]);
  });
  it("knows north from south (z runs south)", () => {
    expect([wayWord(0, -1), wayWord(1, 0), wayWord(0, 1), wayWord(-1, 0), wayWord(1, -1)].map(t => t.en)).toEqual(["north", "east", "south", "west", "north-east"]);
  });
});
import { hemmed } from "../src/game/body/InHand";
describe("walking through a crowd", () => {
  it("counts whoever's beside him or ahead within reach, not behind; and turns away from the fuller side", () => {
    // (facing +z: his left is +x)
    expect(hemmed(0, 0, 0, 1, [{ x: 0.8, z: 0.3 }, { x: 0.7, z: -0.1 }, { x: 0, z: -1 }, { x: 3, z: 0 }])).toEqual({ n: 2, side: -1 });
    expect(hemmed(0, 0, 0, 1, [{ x: -0.8, z: 0.3 }]).side).toBe(1);
  });
});
