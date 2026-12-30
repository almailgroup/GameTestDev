import { beforeAll, describe, expect, it } from "vitest";
import * as THREE from "three";
import type { BodyParams } from "../src/engine/character/params";
import { buildFigure } from "../src/engine/character/people/build";
import { childOf, GIRLS, girlsFor, isChild, isGirls, type GirlDress } from "../src/engine/character/people/child";
import type { PeopleKit } from "../src/engine/character/people/kit";
import { figureOf, sameLook, wearOf } from "../src/engine/character/people/look";
import { SLOT } from "../src/engine/character/people/material";
import { People } from "../src/world/real/airport/People";
import { BAND_ROOM, bandOn } from "../src/engine/character/people/neckline";
import { crewOf, passengers } from "../src/playground/sea/crew";
import { castOf } from "../src/game/camp/CampLife";
import { campPlan } from "../src/world/kit/lib/camp/plan";
import { kitAssets } from "./helpers/kitPerson";

/** The girls among the children (child.ts). */

const ALL = Object.keys(GIRLS) as GirlDress[], FEAST: GirlDress[] = ["girlDaraa", "girlThobe"];
const partsOf = (p: BodyParams) => p.look.wear!.figure.parts, girl = (s: number, d: GirlDress, tall = 128) => childOf(s, d, tall);
let kit: PeopleKit, lite: PeopleKit;
beforeAll(async () => { kit = (await kitAssets()).people!.kit; lite = (await kitAssets(true)).people!.kit; }, 90_000);

describe("girls among the children", () => {
  it("are of five to twelve, small and slight, by how tall they are", () => {
    for (const d of ALL) for (let s = 0; s < 12; s++) {
      const tall = 106 + s * 3.6, p = girl(s, d, tall);
      expect(p.height).toBe(tall); expect(p.sex).toBe("female"); expect(isChild(p)).toBe(true); expect(p.years).toBeGreaterThanOrEqual(5); expect(p.years).toBeLessThanOrEqual(12);
      expect(p.look.wear!.figure.small).toBe(true); expect(p.muscle! + p.belly!).toBe(0); expect(p.weight).toBeLessThan(0);
    }
    expect(girl(4, "girlTee", 146).years!).toBeGreaterThan(girl(4, "girlTee", 108).years!);
  });
  it("wear what children wear: no make-up, no jewellery, no bags, one pair of shoes and flat ones", () => {
    for (const d of ALL) for (let s = 0; s < 40; s++) {
      const p = girl(s, d), w = p.look.wear!, all = partsOf(p).join(" ");
      expect(all, all).not.toMatch(/earring|ring_|watch|bag_|heels|beard|tache|shades|_fit/);
      expect(partsOf(p).filter(n => /^(sneakers|flats|loafers|sandals|shoes|heels|boots)_/.test(n)).length, all).toBe(1);
      expect(w.paint.lipsBy ?? 0).toBeLessThanOrEqual(0.25); expect(w.paint.smooth).toBeGreaterThan(4); expect(w.paint.moles! + w.paint.marks!).toBe(0);
    }
  });
  it("a scarf's only for some of the older ones, and gold only for a feast", () => {
    for (let tall = 106; tall < 134; tall += 3) expect(girlsFor(tall, ALL).some(d => d.endsWith("Scarf"))).toBe(false);
    expect(girlsFor(140, ALL)).toEqual(ALL); expect(girlsFor(110, ["girlScarf"])).toEqual(["girlTee"]);
    for (const d of ALL) for (let s = 0; s < 8; s++) {
      const p = girl(s, d, 142), f = p.look.wear!.figure;
      expect(partsOf(p).some(n => /^(hijab|shayla|underscarf)/.test(n))).toBe(d.endsWith("Scarf")); expect(!!f.gold).toBe(FEAST.includes(d));
    }
  });
  it("are as different from each other as people are", () => {
    const twelve = Array.from({ length: 12 }, (_, i) => girl(900 + i * 37, ALL[i % ALL.length]!, 110 + i * 3)), hair = new Set(twelve.map(p => partsOf(p).find(n => n.startsWith("hair_")))), skin = new Set(twelve.map(p => p.look.wear!.paint.melanin));
    for (const [i, a] of twelve.entries()) for (const b of twelve.slice(i + 1)) expect(sameLook(a, b)).toBe(false);
    expect(hair.size).toBeGreaterThan(4); expect(skin.size).toBeGreaterThan(8);
  });
  it("their clothes hang straight down a child's body: no bust, no waist", () => {
    // how far out in front the clothes come at the chest and at the waist, and how wide they are there
    const at = (p: BodyParams, y: number) => { const g = buildFigure(kit, figureOf(p, wearOf(p)), 0), P = g.attributes.position!, M = g.attributes.aMeta!; let z = 0, x = 0; for (let i = 0; i < P.count; i++) if (M.getX(i) === SLOT.top && Math.abs(P.getY(i) - y) < 0.02 && Math.abs(P.getX(i)) < 0.2) { z = Math.max(z, P.getZ(i)); if (P.getX(i) < 0.17) x = Math.max(x, P.getX(i)); } return { x, z }; };
    for (const d of ["girlTee", "girlFrock"] as const) { const p = girl(5, d), chest = at(p, 1.27), waist = at(p, 1.1); expect(chest.z - waist.z, d).toBeLessThan(0.035); expect(chest.x - waist.x, d).toBeLessThan(0.03); }
  });
  it("cost no more to draw than a woman does, gold and plaits and all, on a computer and a phone", () => {
    for (const d of ALL) for (const s of [3, 11]) {
      const p = girl(s, d, 142), f = figureOf(p, wearOf(p));
      for (const [k, most] of [[kit, [46_000, 14_000, 3_600]], [lite, [14_000, 3_600]]] as const) for (const [l, n] of most.entries()) {
        const g = buildFigure(k, f, l), P = g.attributes.position!; expect(g.index!.count / 3, `${d} ${l}`).toBeLessThan(n);
        for (let i = 0; i < P.count; i++) expect(Number.isFinite(P.getX(i) + P.getY(i) + P.getZ(i))).toBe(true);
      }
    }
  });
  it("the gold goes round her head, over her hair and clear of her eyes", () => {
    for (const s of [2, 9, 14]) for (const d of FEAST) {
      const p = girl(s, d), g = buildFigure(kit, figureOf(p, wearOf(p)), 0), P = g.attributes.position!, M = g.attributes.aMeta!, box = new THREE.Box3(), v = new THREE.Vector3(); let n = 0;
      for (let i = 0; i < P.count; i++) if (M.getX(i) === SLOT.detail && P.getY(i) > 1.6) { box.expandByPoint(v.fromBufferAttribute(P, i)); n++; }
      expect(n).toBeGreaterThan(80); expect(box.min.y).toBeGreaterThan(1.66); expect(box.max.x - box.min.x).toBeGreaterThan(0.14); expect(box.max.z - box.min.z).toBeGreaterThan(0.16); expect(box.max.y).toBeLessThan(1.9);
    }
  });
  it("a neckline of loose triangles has a band sewn round it, even and close to the neck", () => {
    const p = girl(7, "girlSkirt"), f = figureOf(p, wearOf(p)), g = buildFigure(kit, f, 0), piece = kit.piece("blouse_f_long");
    expect(f.parts).toContain("blouse_f_long");
    const band = bandOn({ pos: piece.pos.slice(), bone: piece.bone, wgt: piece.wgt, tris: piece.lods[0]! }, 0.016, 0.003, 48, false)!;
    expect(band.at.length).toBeLessThanOrEqual(BAND_ROOM); expect(band.at).toHaveLength(48 * 4); expect(g.attributes.position!.count).toBeGreaterThan(band.at.length);
    for (let i = 0; i < band.at.length; i++) { const a = band.at[i]!, b = band.at[(i + 4) % band.at.length]!; expect(Math.abs(a[1] - b[1])).toBeLessThan(0.02); expect(Math.hypot(a[0], a[2])).toBeLessThan(0.15); expect(band.wgt.slice(i * 4, i * 4 + 4).reduce((x, y) => x + y, 0)).toBe(255); }
  });
  it("are at the family camps, by turns with the boys", () => {
    let girls = 0, boys = 0;
    for (let s = 0; s < 40; s++) for (const c of castOf(campPlan("family", s), 14, 19)) if (c.who === "child") { if (isGirls(c.dress)) girls++; else boys++; }
    expect(girls).toBeGreaterThan(10); expect(boys).toBeGreaterThan(10);
  });
  it("and out with their families on the ferry and the boats", () => {
    let girls = 0, boys = 0;
    for (let t = 0; t < 40; t++) for (const m of [...passengers(1, t, 17, true, true, false), ...crewOf({ id: `b${t}`, kind: "speedboat", errand: "cruise" } as never, t, true)]) if (m.child) { expect(isChild(m.params)).toBe(true); if (m.params.sex === "female") girls++; else boys++; }
    expect(girls).toBeGreaterThan(8); expect(boys).toBeGreaterThan(8);
  });
  it("the airport's children out on the kerb are kept from the cars", () => {
    const soul = (over: object) => ({ id: 1, child: true, on: true, level: 0, u: 5, v: 180, y: 3, ...over }), into: THREE.Vector3[] = [];
    const those = { live: true, filled: true, small: new Map(), folk: { souls: [soul({}), soul({ id: 2, child: false }), soul({ id: 3, v: 120 }), soul({ id: 4, on: false }), soul({ id: 5, level: 1 })] } };
    People.prototype.kerbside.call(those as never, into); expect(into).toHaveLength(1); expect(into[0]!.y).toBe(3);
    People.prototype.kerbside.call({ ...those, live: false } as never, into); expect(into).toHaveLength(1);
  });
});

describe("what was weak from a few metres off", () => {
  const seen = (parts: string[], sex: "m" | "f", lod: number) => {
    const p = childOf(1, "teeJeans", 130), f = { ...figureOf(p, wearOf(p)), parts, sex, ways: p.look.wear!.figure.ways.map(() => 0), face: 0, small: undefined, shape: {} };
    const g = buildFigure(kit, f as never, lod), P = g.attributes.position!, M = g.attributes.aMeta!, ix = g.index!.array, ray = new THREE.Ray(), v = [0, 1, 2].map(() => new THREE.Vector3()), hit = new THREE.Vector3();
    /** the slot of the first thing there, looking straight at them, or from `behind` (-1: nothing on this side of them) */
    return (x: number, y: number, behind = false): number => {
      const to = behind ? -1 : 1; ray.set(new THREE.Vector3(x, y, to), new THREE.Vector3(0, 0, -to)); let z = 0, slot = -1;
      for (let t = 0; t < ix.length; t += 3) { v.forEach((q, k) => q.fromBufferAttribute(P, ix[t + k]!)); if (ray.intersectTriangle(v[0]!, v[1]!, v[2]!, false, hit) && hit.z * to > z) { z = hit.z * to; slot = M.getX(ix[t]!); } }
      return slot;
    };
  };
  it("no shirt shows through a jacket's chest or shoulders", () => {
    for (const [piece, lod] of [["suit_m", 1], ["jacket_m", 0], ["jacket_m", 1]] as const) { const at = seen([piece], "m", lod); let through = 0; for (let x = 0.08; x <= 0.17; x += 0.01) for (let y = 1.34; y <= 1.48; y += 0.01) for (const s of [-1, 1]) if (at(x * s, y) === SLOT.top) through++; expect(through, `${piece} ${lod}`).toBeLessThan(2); }
  });
  it("a blouse is whole down the back under a scarf thrown over, from afar too", () => {
    const at = seen(["blouse_f_long", "trousers_f", "shayla", "underscarf"], "f", 2); let gone = 0;
    for (let x = -0.08; x <= 0.08; x += 0.02) for (let y = 1.0; y <= 1.4; y += 0.03) if (at(x, y, true) < 0) gone++;
    expect(gone).toBe(0);
  });
});
