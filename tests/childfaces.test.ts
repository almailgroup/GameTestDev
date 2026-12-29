import { beforeAll, describe, expect, it } from "vitest";
import type { CharacterAssets } from "../src/engine/character/assets";
import { Character } from "../src/engine/character/Character";
import type { BodyParams } from "../src/engine/character/params";
import { buildFigure } from "../src/engine/character/people/build";
import { childOf, isGirls, type ChildDress } from "../src/engine/character/people/child";
import { BOYS_FACES, childFace, GIRLS_FACES, yearsAt } from "../src/engine/character/people/childFace";
import { WAYS } from "../src/engine/character/people/face";
import type { PeopleKit } from "../src/engine/character/people/kit";
import { personFor } from "../src/engine/character/people/look";
import { castOf } from "../src/game/camp/CampLife";
import { campPlan } from "../src/world/kit/lib/camp/plan";
import { faceGap, faceOf, facesApart } from "./helpers/faceGap";
import { kitAssets } from "./helpers/kitPerson";

/** How different faces are: children's (childFace.ts) and women's, measured on the kit's own heads. */

let assets: CharacterAssets, kit: PeopleKit;
beforeAll(async () => { assets = await kitAssets(); kit = assets.people!.kit; }, 90_000);
const SEXES = [["girlTee", true], ["teeJeans", false]] as const, way = (w: string) => (WAYS as readonly string[]).indexOf(w);
const some = (n: number, one: (seed: number) => BodyParams) => Array.from({ length: n }, (_, i) => faceOf(kit, one(700 + i * 13)));
/** how tall somebody stands and how much of that is their head, chin to crown: as the game's bones have it */
const headShare = (p: BodyParams): { tall: number; share: number } => {
  const c = new Character(assets, p), skin = kit.piece(`skin_${p.sex === "female" ? "f" : "m"}`), head = c.root.getObjectByName("Head")!, rest = kit.header.skeletons[p.sex === "female" ? "f" : "m"].p[kit.header.bones.indexOf("Head")]![1];
  c.root.updateMatrixWorld(true);
  let top = 0; for (let i = 0; i < skin.n; i++) top = Math.max(top, skin.pos[i * 3 + 1]!);
  // (a chin is about as far under the joint of the head as a resting one's; the crown is what's over it)
  const y = head.matrixWorld.elements[13]!, by = Math.hypot(head.matrixWorld.elements[4]!, head.matrixWorld.elements[5]!, head.matrixWorld.elements[6]!), crown = y + (top - rest) * by, tall = crown;
  return { tall, share: (HEAD * by) / tall };
};
/** a resting head, chin to crown, m */
const HEAD = 0.232;

describe("children's faces", () => {
  it("there are at least six to choose from for girls and for boys, and no two of them are alike", () => {
    for (const [dress, girl] of SEXES) {
      const names = Object.keys(girl ? GIRLS_FACES : BOYS_FACES); expect(names.length).toBeGreaterThanOrEqual(6);
      // (each as it is drawn: the plainest of a few of each)
      const each = names.map((_, k) => { const s = 8 * 41 + k; expect(childFace(s, girl, 8, "gulf").known[0]).toBe(names[k]); return faceOf(kit, childOf(s, dress, 126, "gulf")); });
      for (const [i, a] of each.entries()) for (const b of each.slice(i + 1)) expect(faceGap(a, b), `${dress} ${i}`).toBeGreaterThan(1);
    }
  });
  it("of sixty girls or boys of one height hardly two are alike, whatever their age", () => {
    for (const [dress] of SEXES) for (const tall of [109, 130, 150]) {
      const all = some(60, s => childOf(s, dress, tall));
      expect(facesApart(all, 1.5), `${dress} ${tall}`).toBeGreaterThan(24);
      expect(Math.min(...all.flatMap((a, i) => all.slice(i + 1).map(b => faceGap(a, b)))), `${dress} ${tall}`).toBeGreaterThan(0.6);
    }
  });
  it("those who play together are as different as that: no two at a camp have one face", () => {
    for (let s = 0; s < 30; s++) {
      const kids = castOf(campPlan("family", s), 14, 19).filter(c => c.who === "child").map(c => ({ girl: isGirls(c.dress as ChildDress), face: faceOf(kit, childOf(c.seed, c.dress, c.tall!)) }));
      for (const [i, a] of kids.entries()) for (const b of kids.slice(i + 1)) if (a.girl === b.girl) expect(faceGap(a.face, b.face), `camp ${s}`).toBeGreaterThan(1.1);
    }
  });
  it("a five-year-old and a twelve-year-old differ in face, height and how large the head is for the body", () => {
    expect(yearsAt(109)).toBeCloseTo(5); expect(yearsAt(150)).toBeCloseTo(12);
    for (const [dress] of SEXES) for (const s of [3, 21, 88]) {
      const small = childOf(s, dress, 109), big = childOf(s, dress, 150), a = headShare(small), b = headShare(big), grown = headShare(personFor(s, { sex: small.sex, years: 30 }));
      expect(faceGap(faceOf(kit, small), faceOf(kit, big))).toBeGreaterThan(2.5); expect(b.tall / a.tall).toBeGreaterThan(1.25);
      // (a head goes about five and a half times into a child of five, nearly seven into one of twelve, seven and a half into a grown-up)
      expect(1 / a.share, `${dress} at five`).toBeGreaterThan(5); expect(1 / a.share, `${dress} at five`).toBeLessThan(6.1); expect(1 / b.share, `${dress} at twelve`).toBeGreaterThan(6.3); expect(1 / b.share, `${dress} at twelve`).toBeLessThan(7.3); expect(1 / grown.share).toBeGreaterThan(1 / b.share);
    }
  });
  it("have nothing of a grown-up's: no bags, no heavy brow, no lines, no full lips on a girl, skin without pores", () => {
    for (const [dress, girl] of SEXES) for (let s = 0; s < 80; s++) {
      const p = childOf(s * 7, dress, 108 + (s % 40)), w = p.look.wear!, f = w.figure.ways, at = (n: string) => f[way(n)]!;
      expect(at("old")).toBe(0); expect(at("bags")).toBeLessThan(0); expect(at("brow")).toBeLessThan(0); expect(at("frown") + at("press")).toBe(0); expect(at("own")).toBeLessThanOrEqual(0.2);
      expect(at("child") + at("little") + at("own")).toBeCloseTo(1, 1); if (girl) expect(at("lips")).toBeLessThanOrEqual(0.1);
      expect(w.paint.smooth).toBeGreaterThan(4);
    }
  });
});

describe("women's faces", () => {
  it("sixty women have as many clearly different faces as sixty men, or more", () => {
    const women = some(60, s => personFor(s, { sex: "female" })), men = some(60, s => personFor(s, { sex: "male" }));
    expect(facesApart(women, 2)).toBeGreaterThan(42); expect(facesApart(women, 2)).toBeGreaterThanOrEqual(facesApart(men, 2)); expect(facesApart(women, 2.5)).toBeGreaterThan(25);
  });
});

describe("girls' clothes and mouths", () => {
  it("a girl's frock is long, or to the calf over leggings that are there to the ankle", () => {
    const hems: number[] = [];
    for (let k = 0; k < 40; k++) {
      const p = childOf(k * 37 + 1, k % 2 ? "girlFrock" : "girlShirtDress", 120), f = { sex: "f" as const, heavy: 0, thin: 0, muscle: 0, ...p.look.wear!.figure };
      if (f.short === undefined) { expect(f.parts).not.toContain("jeans_f"); continue; }
      expect(f.parts).toContain("jeans_f");
      const g = buildFigure(kit, f, 0), pos = g.getAttribute("position").array, slot = g.getAttribute("aMeta").array, used = new Set(g.index!.array);
      const of = (name: string) => { const own = kit.piece(name).nrm[3]!; let low = 9, high = 0; for (const i of used) if (slot[i * 4] === own) { low = Math.min(low, pos[i * 3 + 1]!); high = Math.max(high, pos[i * 3 + 1]!); } return [low, high] as const; };
      const [hem] = of(f.parts.find(n => n.startsWith("dress_f"))!), [ankle, top] = of("jeans_f");
      // (below the knee, which is at 0.5 of the kit's woman; no gap between the frock and what's under it)
      expect(hem).toBeGreaterThan(0.2); expect(hem).toBeLessThan(0.45);
      expect(ankle).toBeLessThan(0.14); expect(top).toBeGreaterThan(hem + 0.02);
      hems.push(Math.round(hem * 100));
    }
    expect(hems.length).toBeGreaterThan(15); expect(hems.length).toBeLessThan(35);
    expect(new Set(hems).size).toBeGreaterThan(6);
  }, 60000);

  it("and no girl's lips are drawn in behind her teeth", () => {
    for (let k = 0; k < 400; k++) expect(childFace(k, true, 5 + (k % 8), "gulf").ways[way("lips")]!).toBeGreaterThanOrEqual(-0.35);
  });
});
