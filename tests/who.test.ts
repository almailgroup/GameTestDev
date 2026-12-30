import { readFileSync } from "node:fs";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { describe, expect, it } from "vitest";
import type { BodyParams } from "../src/engine/character/params";
import { HEIGHT } from "../src/engine/character/params";
import { personaOf } from "../src/engine/character/persona";
import { buildFigure } from "../src/engine/character/people/build";
import { CAST, castOut, castPerson, castSeed } from "../src/engine/character/people/cast";
import { eyeOpen, FAR, NARROWEST, OPENS, reach, WIDEST } from "../src/engine/character/people/face";
import { PeopleKit } from "../src/engine/character/people/kit";
import { BEARDS, HERO, OUTFITS, PLAYER_SEED, playerBody, playerStyle, playerWears, ROBES } from "../src/engine/character/people/player";
import { Options } from "../src/engine/core/options";
import { HER_OLD } from "../src/engine/character/people/build";
import { homeOf, residentsAt, themselves } from "../src/world/real/residents";
import {
  AGES, ageOf, BANDS, dressedAs, DRESSES, facedAs, figureOf, FOLK, GROUPS, groupShares, kitHas, mixAt, partsOf, personaFor, personFor, personUnlike, POP, runs, sameColours, alike as uniform, sameLook, WAYS, womenShare,
  type Group, type Place,
} from "../src/engine/character/people/look";

const buf = (f: string) => { const b = readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
await MeshoptDecoder.ready;
const kit = PeopleKit.read(buf("public/assets/characters/people/people.bin"), null);
kitHas(n => kit.wears(n));

const N = 2000;
/** two thousand people off the street, the seeds the crowd would give them */
const street = Array.from({ length: N }, (_, i) => personFor(i * 7919 + 1, { place: "street" }));
const count = <T>(of: readonly T[], by: (t: T) => string): Map<string, number> => { const m = new Map<string, number>(); for (const t of of) m.set(by(t), (m.get(by(t)) ?? 0) + 1); return m; };
const share = <T>(of: readonly T[], test: (t: T) => boolean) => of.filter(test).length / Math.max(1, of.length);
const mean = (v: readonly number[]) => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);
const about = (p: BodyParams) => p.look.wear!.about!;
const way = (p: BodyParams, w: (typeof WAYS)[number]) => p.look.wear!.figure.ways[WAYS.indexOf(w)]!;

describe("two thousand people off the street", () => {
  it("are told apart by their builds: every kind of body, a real spread of heights, the heavy where they are", () => {
    const kinds = count(street, p => about(p).build);
    expect([...kinds.keys()].sort()).toEqual(["average", "heavy", "lean", "paunch", "slight", "solid"]);
    for (const [k, n] of kinds) expect(n / N, k).toBeGreaterThan(0.06);
    // (a build is a place in six numbers: in steps of a quarter there are hundreds of them)
    const builds = count(street, p => [p.weight, p.belly, p.frame, p.muscle, p.aged].map(v => Math.round((v ?? 0) * 4)).join());
    expect(builds.size).toBeGreaterThan(250);
    const h = street.map(p => p.height).sort((a, b) => a - b), m = mean(h), sd = Math.sqrt(mean(h.map(v => (v - m) ** 2)));
    expect(sd).toBeGreaterThan(7.5);
    expect(h[Math.floor(N * 0.05)]).toBeLessThan(154);
    expect(h[Math.floor(N * 0.95)]).toBeGreaterThan(179);
    for (const v of h) { expect(v).toBeGreaterThanOrEqual(HEIGHT.min); expect(v).toBeLessThanOrEqual(HEIGHT.max); }
    // about two in five Gulf and Arab adults over thirty carry real weight; those who work with their bodies, and South-East Asians, rarely
    const big = (p: BodyParams) => Math.max(0, p.weight) + (p.belly ?? 0) >= 0.6;
    const grown = street.filter(p => /gulf|arab/.test(p.look.wear!.group) && about(p).years > 30 && !/labour|rider|sport/.test(about(p).trade));
    expect(share(grown, big)).toBeGreaterThan(0.33);
    expect(share(grown, big)).toBeLessThan(0.6);
    expect(share(street.filter(p => /labour|rider/.test(about(p).trade)), big)).toBeLessThan(0.12);
    expect(share(street.filter(p => p.look.wear!.group === "seAsian"), big)).toBeLessThan(0.2);
    // the body's shapes stay where the kit's are: heavy and belly together never past what one body holds
    for (const p of street) {
      const f = figureOf(p, p.look.wear!);
      expect(f.heavy + f.belly).toBeLessThanOrEqual(1.3 + 1e-9);
      expect(f.heavy * f.thin).toBe(0);
      for (const v of [f.heavy, f.thin, f.muscle, f.belly, f.aged]) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
      expect(Math.abs(f.frame)).toBeLessThanOrEqual(1);
    }
    // men are taller than women, and the tall are where they're from
    const tall = (g: Group, sex: string) => mean(street.filter(p => p.look.wear!.group === g && p.sex === sex).map(p => p.height));
    expect(tall("gulf", "male") - tall("gulf", "female")).toBeGreaterThan(9);
    expect(tall("gulf", "male") - tall("southAsian", "male")).toBeGreaterThan(3);
  });

  it("are told apart by their faces: one or two features pushed far, not many small ones", () => {
    const known = count(street, p => about(p).known);
    expect(known.size).toBeGreaterThan(300);
    expect((known.get("even") ?? 0) / N).toBeLessThan(0.16);
    // no one feature is everybody's
    for (const [k, n] of known) if (k !== "even") expect(n / N, k).toBeLessThan(0.04);
    const single = new Set([...known.keys()].flatMap(k => k.split(" ")));
    expect(single.size).toBeGreaterThanOrEqual(36);
    for (const p of street) {
      const ways = p.look.wear!.figure.ways, k = about(p).known === "even" ? 0 : about(p).known.split(" ").length;
      expect(ways).toHaveLength(40);
      // (never past what the kit's shapes were made for, nor past how far a man's or a woman's goes)
      WAYS.forEach((w, i) => {
        expect(Math.abs(ways[i]!), w).toBeLessThanOrEqual(1);
        expect(Math.abs(ways[i]!), w).toBeLessThanOrEqual(reach(w, p.sex === "female", ways[i]!) + 0.005);
      });
      // (what every man's face starts from is always all there; a woman has six tenths of the average one's at least)
      if (p.sex === "female") { expect(way(p, "own")).toBeGreaterThanOrEqual(0.6); expect(way(p, "own")).toBeLessThanOrEqual(1); } else expect(way(p, "own")).toBe(1);
      expect(way(p, "child") + way(p, "little")).toBe(0);
      // the features they're known by stand out from the rest
      const named = about(p).known === "even" ? [] : about(p).known.split(" ").map(n => Math.abs(way(p, n.slice(0, -1) as (typeof WAYS)[number])));
      expect(named).toHaveLength(k);
      if (k) expect(Math.min(...named)).toBeGreaterThanOrEqual(FAR);
      // no wider than a face gets, eyes open
      expect(Math.max(0, way(p, "jaw")) + Math.max(0, way(p, "round")) + Math.max(0, way(p, "full"))).toBeLessThanOrEqual(1.23);
      expect(way(p, "hooded")).toBeLessThanOrEqual(0.6);
      expect(Math.max(0, way(p, "hooded")) * 0.8 + way(p, "squint") + Math.max(0, way(p, "smile")) * 0.3).toBeLessThanOrEqual(0.52);
      // (open, and not staring)
      expect(eyeOpen(ways)).toBeGreaterThanOrEqual(NARROWEST - 0.02);
      expect(eyeOpen(ways)).toBeLessThanOrEqual(WIDEST + 0.02);
      // a face at rest: half a smile at most; and never the whole of the kit's East Asian face, which shuts the eyes
      for (const w of ["smile", "press", "frown"] as const) expect(way(p, w)).toBeLessThanOrEqual(0.5);
      expect(way(p, "asian")).toBeLessThanOrEqual(0.8);
      // a grown woman's head, not a child's or a doll's: no round skull over a small jaw with ears standing out and big eyes
      if (p.sex === "female") {
        expect(way(p, "round")).toBeLessThanOrEqual(0.5);
        expect(way(p, "wideEyes")).toBeLessThanOrEqual(0.6);
        expect(way(p, "forehead")).toBeLessThanOrEqual(0.4);
        expect(way(p, "ears")).toBeLessThanOrEqual(0.1);
      }
      const young = ([["wideEyes", 0.8], ["eyes", 0.5], ["round", 0.7], ["forehead", 0.6], ["jaw", -0.7], ["chin", -0.5], ["nose", -0.3]] as const).reduce((a, [w, by]) => a + Math.max(0, way(p, w) * Math.sign(by)) * Math.abs(by), 0);
      expect(young).toBeLessThanOrEqual(p.sex === "female" ? 1 : 1.3);
    }
    // faces aren't even from side to side, and rest in an expression of their own
    const askew = street.map(p => Math.max(...(["askewBrow", "askewEye", "askewNose", "askewMouth", "askewJaw"] as const).map(w => Math.abs(way(p, w)))));
    expect(mean(askew)).toBeGreaterThan(0.2);
    expect(Math.max(...askew)).toBeLessThanOrEqual(0.62);
    // a head goes with the shoulders under it
    const size = (from: number, to: number) => mean(street.filter(p => (p.frame ?? 0) > from && (p.frame ?? 0) <= to).map(p => way(p, "size")));
    expect(size(0.3, 1) - size(-1, -0.3)).toBeGreaterThan(0.15);
    const resting = count(street, p => (["squint", "smile", "press", "frown"] as const).reduce((a, w) => (way(p, w) > way(p, a) ? w : a)));
    for (const w of ["squint", "smile", "press", "frown"]) expect((resting.get(w) ?? 0) / N, w).toBeGreaterThan(0.08);
  });

  it("narrow eyes are open eyes, by the kit's own lids", () => {
    // the lids: the points a squint moves most, the upper ones down and the lower ones up
    for (const name of ["skin_f", "skin_m"]) {
      const p = kit.piece(name), sq = p.faces![WAYS.indexOf("squint")]!, dy = (m: { by: number; d: Int8Array }, i: number) => m.d[i * 4 + 1]! * m.by;
      const all = Array.from({ length: p.n }, (_, i) => i), far = (sign: number) => all.filter(i => dy(sq, i) * sign > 0).sort((a, b) => (dy(sq, b) - dy(sq, a)) * sign).slice(0, 24);
      const up = far(-1), lo = far(1), gap = (f: (i: number) => number) => mean(up.map(f)) - mean(lo.map(f)), open = gap(i => p.pos[i * 3 + 1]!);
      expect(open, name).toBeGreaterThan(0.005);
      // what the generator reckons with is what the kit does (a way it leaves out moves the lids by under a twentieth)
      // (a child's head has larger eyes by itself, and childFace.ts keeps them by the ways put on top of it)
      WAYS.forEach((w, k) => w === "child" || w === "little" || expect(gap(i => dy(p.faces![k]!, i)) / open, `${name} ${w}`).toBeCloseTo(OPENS[w] ?? 0, 0.9));
      // and nobody's eyes are less than half open: not the narrowest-eyed of 2,000, not one of the cast
      const share = (ways: readonly number[]) => 1 + ways.reduce((a, v, k) => a + (v * gap(i => dy(p.faces![k]!, i))) / open, 0);
      const sex = name === "skin_f" ? "female" : "male";
      for (const q of street) if (q.sex === sex) { expect(share(q.look.wear!.figure.ways)).toBeGreaterThan(0.6); expect(share(q.look.wear!.figure.ways)).toBeLessThan(1.35); }
      for (const m of CAST) { const q = castPerson(m.id, {})!; if (q.sex === sex) { expect(share(q.look.wear!.figure.ways), m.id).toBeGreaterThan(0.6); expect(share(q.look.wear!.figure.ways), m.id).toBeLessThan(1.35); } }
    }
  });

  it("where they're from is bone structure that overlaps, never a mask", () => {
    const of = (g: Group, w: (typeof WAYS)[number]) => street.filter(p => p.look.wear!.group === g).map(p => way(p, w));
    const sd = (v: number[]) => { const m = mean(v); return Math.sqrt(mean(v.map(x => (x - m) ** 2))); };
    for (const w of ["nose", "noseWide", "jaw", "round", "long", "cheeks", "eyes", "lips", "brow"] as const) {
      const means = GROUPS.map(g => mean(of(g, w)));
      // the groups' middles are nearer each other than the people of one group are to each other
      expect(Math.max(...means) - Math.min(...means), w).toBeLessThan(2.2 * sd(of("arab", w)));
    }
    // and any face shape is found among at least four of the six (well out: two thirds of the way to where it ends)
    for (const w of ["nose", "noseWide", "jaw", "round", "cheeks", "lips"] as const) expect(GROUPS.filter(g => of(g, w).some(v => v > 0.65 * reach(w, false, 1))).length, w).toBeGreaterThanOrEqual(4);
  });

  it("have skin from very fair to very dark, each within what their people have, overlapping", () => {
    const tones = count(street, p => String(Math.floor(p.look.wear!.paint.melanin! * 20)));
    expect(tones.size).toBeGreaterThanOrEqual(15);
    expect(new Set(street.map(p => p.look.wear!.paint.slots.skin!.colour)).size).toBeGreaterThan(900);
    for (const p of street) {
      const w = p.look.wear!, [lo, hi] = FOLK[w.group].skin;
      expect(w.paint.melanin).toBe(p.look.skin);
      expect(p.look.skin).toBeGreaterThanOrEqual(lo);
      expect(p.look.skin).toBeLessThanOrEqual(hi);
      expect(Math.abs(w.paint.undertone!)).toBeLessThanOrEqual(1);
    }
    const order: Group[] = ["western", "arab", "gulf", "seAsian", "southAsian", "african"];
    for (let i = 1; i < order.length; i++) expect(FOLK[order[i - 1]!].skin[1], order[i]).toBeGreaterThan(FOLK[order[i]!].skin[0] + 0.1);
    // warm and cool: undertones on both sides
    expect(Math.min(...street.map(p => p.look.wear!.paint.undertone!))).toBeLessThan(-0.3);
    expect(share(street, p => p.look.wear!.paint.undertone! > 0.4)).toBeGreaterThan(0.3);
  });

  it("have hair, beards, brows and eyes of their own colours, greying as they age", () => {
    expect(count(street, p => about(p).eye).size).toBeGreaterThanOrEqual(7);
    expect(share(street, p => !/dark|brown/.test(about(p).eye))).toBeGreaterThan(0.08);
    expect(new Set(street.map(p => p.look.wear!.paint.iris)).size).toBeGreaterThan(150);
    expect(new Set(street.map(p => p.look.wear!.paint.hair)).size).toBeGreaterThan(400);
    const grey = (from: number, to: number) => mean(street.filter(p => about(p).years >= from && about(p).years < to).map(p => p.look.wear!.paint.grey!));
    expect(grey(18, 30)).toBeLessThan(0.03);
    expect(grey(45, 60)).toBeGreaterThan(grey(30, 45) + 0.15);
    expect(grey(60, 99)).toBeGreaterThan(0.5);
    // a beard greys before the head does
    const men = street.filter(p => p.sex === "male" && about(p).years > 40);
    expect(mean(men.map(p => p.look.wear!.paint.beardGrey! - p.look.wear!.paint.grey!))).toBeGreaterThan(0.03);
    const beards = count(street.filter(p => p.sex === "male"), p => about(p).beard);
    expect([...beards.keys()].sort()).toEqual(["full", "goatee", "none", "strap", "stubble", "tache", "trimmed"]);
    // freckles are few and on the fair; moles on a third or so
    expect(share(street, p => p.look.wear!.paint.freckles! > 0)).toBeLessThan(0.1);
    expect(share(street, p => p.look.wear!.paint.moles! > 0)).toBeGreaterThan(0.15);
  });

  it("wear many dresses in many sets of colours, more than one colour a garment", () => {
    expect(count(street, p => p.look.wear!.dress).size).toBeGreaterThanOrEqual(36);
    expect(count(street, p => `${p.look.wear!.dress} ${about(p).way}`).size).toBeGreaterThan(280);
    expect(count(street, p => dressedAs(p.look.wear!)).size).toBeGreaterThan(600);
    // a second colour (a collar, a stripe, a sole, a border) on a good half of the tops and shoes
    const two = (slot: "top" | "shoe" | "over") => share(street.filter(p => p.look.wear!.paint.slots[slot]), p => !!p.look.wear!.paint.slots[slot]!.second);
    expect(two("shoe")).toBeGreaterThan(0.3);
    expect(share(street, p => Object.values(p.look.wear!.paint.slots).some(s => s!.pattern !== undefined))).toBeGreaterThan(0.12);
    // every dress has at least four sets of colours, and nine or more on the average (but a uniform: a patrol's officers, the air base's people)
    const uniforms = ["officer", "soldier", "pilot", "groundCrew"];
    for (const [n, d] of Object.entries(DRESSES)) if (!uniforms.includes(n)) expect(d.ways.length, n).toBeGreaterThanOrEqual(4);
    expect(mean(Object.values(DRESSES).map(d => d.ways.length))).toBeGreaterThan(9);
  });

  it("men under a hat or a headcloth have the hair that shows below it; nobody has two heads of hair", () => {
    for (const p of street) {
      const parts = p.look.wear!.figure.parts, hair = parts.filter(n => n.startsWith("hair_")), d = DRESSES[p.look.wear!.dress];
      expect(hair.length, parts.join()).toBeLessThanOrEqual(1);
      expect(parts.filter(n => n.startsWith("beard_")).length).toBeLessThanOrEqual(1);
      expect(new Set(parts).size).toBe(parts.length);
      const paint = p.look.wear!.paint;
      // (a ghutra hangs over all of a man's hair: no piece under it, the painted hair at his temples only)
      if (p.sex === "male" && d.hair !== "shown" && paint.scalp === 1) expect(hair, parts.join()).toEqual(parts.some(n => n.startsWith("ghutra")) ? [] : ["hair_sides"]);
      // the painted hair and beard stay at full strength under every piece of them (but a bald man's ring of hair: his crown is bare)
      if (hair.length && hair[0] !== "hair_bald") expect(paint.scalp).toBe(1);
      if (hair[0] === "hair_bald") expect(paint.scalp).toBeLessThan(0.55);
      if (parts.some(n => /^beard_(full|short|strap)/.test(n))) expect(paint.beard).toBe(1);
      if (parts.some(n => n.startsWith("beard_"))) expect(Math.max(paint.beard, paint.tache)).toBe(1);
      if (p.sex === "female") expect(parts.some(n => n.startsWith("beard_"))).toBe(false);
    }
  });

  it("are who they look: the old look old and are old, the heavy-set are the ones weighed down", () => {
    for (const p of street) {
      const a = about(p), who = personaFor(p);
      expect(p.years).toBe(a.years);
      expect(who).toEqual(personaOf(p.seed!, { age: ageOf(a.years) }));
      expect(who.kind).toBe(a.is);
      // (the face ages with their years: some carry them a little better than others)
      const old = Math.min(1, Math.max(0, (a.years - 32) / 40));
      expect(way(p, "old")).toBeGreaterThanOrEqual(Math.round(old * 75) / 100 - 0.01);
      // (a woman's years are in her shape from her fifties, all of them, and in an old skin from fifty-seven)
      const far = p.sex === "female" ? Math.min(1, Math.max(0, (a.years - 52) / 18)) : 0;
      if (!far) expect(way(p, "old")).toBeLessThanOrEqual(old + 0.01);
      else {
        expect(way(p, "old")).toBeGreaterThanOrEqual(0.7 + 0.3 * far - 0.01);
        if (far > 0.75) { expect(p.look.wear!.figure.face).toBe(HER_OLD); expect(way(p, "bags")).toBeGreaterThan(0.15); expect(way(p, "lips")).toBeLessThan(0.1); expect(way(p, "browLow")).toBeLessThan(0.2); expect(way(p, "smile")).toBeLessThanOrEqual(0.3); }
      }
      if (a.years < 36) expect(p.aged ?? 0).toBe(0);
      if (a.years > 72) expect(p.aged ?? 0).toBeGreaterThan(0.4);
    }
    const heavy = street.filter(p => /heavy|paunch/.test(about(p).build)).map(p => personaFor(p).heavy), light = street.filter(p => /slight|lean/.test(about(p).build)).map(p => personaFor(p).heavy);
    expect(mean(heavy) - mean(light)).toBeGreaterThan(0.2);
  });
});

describe("who is on the pavement", () => {
  const PLACES = Object.keys(POP) as Place[];
  it("comes out as the table says: where from, men and women, how old", () => {
    const n = 4000;
    for (const place of PLACES) {
      const all = Array.from({ length: n }, (_, i) => personFor(i * 104729 + 13, { place })), want = groupShares({ place });
      const tol = (p: number) => 4.5 * Math.sqrt((p * (1 - p)) / n) + 1e-9;
      for (const g of GROUPS) expect(Math.abs(share(all, p => p.look.wear!.group === g) - want[g]), `${place} ${g}`).toBeLessThan(tol(want[g]));
      const women = womenShare({ place });
      expect(Math.abs(share(all, p => p.sex === "female") - women), place).toBeLessThan(tol(women));
      // the table itself, without anything else on top
      const sum = GROUPS.reduce((a, g) => a + POP[place][g][0] + POP[place][g][1], 0);
      for (const g of GROUPS) expect(want[g]).toBeCloseTo((POP[place][g][0] + POP[place][g][1]) / sum, 9);
    }
    // ages, on the street (where the place adds nothing): each origin's own
    const all = Array.from({ length: 12000 }, (_, i) => personFor(i * 104729 + 13, { place: "street" }));
    for (const g of ["gulf", "arab", "southAsian"] as const) for (const sex of ["male", "female"] as const) {
      const these = all.filter(p => p.look.wear!.group === g && p.sex === sex), sum = AGES[g][sex].reduce((a, b) => a + b, 0);
      BANDS.forEach(([from, to], i) => {
        const p = AGES[g][sex][i]! / sum, got = share(these, q => about(q).years >= from && about(q).years <= to);
        expect(Math.abs(got - p), `${g} ${sex} ${from}-${to}: ${got} for ${p}`).toBeLessThan(4.5 * Math.sqrt((p * (1 - p)) / these.length));
      });
    }
  });

  it("the country's mix: most on the street came to work, a third or so are Gulf Arabs, more men than women", () => {
    const s = groupShares({ place: "street" });
    expect(s.gulf).toBeGreaterThan(0.25);
    expect(s.gulf).toBeLessThan(0.4);
    expect(s.southAsian).toBeGreaterThan(0.25);
    expect(s.arab).toBeGreaterThan(0.18);
    expect(s.seAsian + s.african + s.western).toBeGreaterThan(0.08);
    for (const g of GROUPS) for (const place of PLACES) if (place !== "mosque" && place !== "works" && place !== "patrol") expect(groupShares({ place })[g], `${place} ${g}`).toBeGreaterThan(0.008);
    expect(womenShare({ place: "street" })).toBeGreaterThan(0.25);
    expect(womenShare({ place: "street" })).toBeLessThan(0.45);
    expect(groupShares({ place: "works" }).southAsian).toBeGreaterThan(0.6);
    expect(groupShares({ place: "mosque" }).gulf).toBeGreaterThan(groupShares({ place: "street" }).gulf + 0.1);
    // more women than men among those from South-East Asia; the other way among South Asians
    expect(POP.street.seAsian[1]).toBeGreaterThan(POP.street.seAsian[0]);
    expect(POP.street.southAsian[0]).toBeGreaterThan(3 * POP.street.southAsian[1]);
  });

  it("changes with the neighbourhood and the hour", () => {
    expect(groupShares({ place: "homes", district: "kuwaiti" }).gulf).toBeGreaterThan(groupShares({ place: "homes" }).gulf + 0.08);
    expect(groupShares({ place: "street", district: "asian" }).southAsian).toBeGreaterThan(groupShares({ place: "street" }).southAsian + 0.12);
    expect(groupShares({ place: "street", district: "labour" }).gulf).toBeLessThan(0.08);
    expect(groupShares({ place: "street", district: "arab" }).arab).toBeGreaterThan(groupShares({ place: "street" }).arab + 0.1);
    expect(womenShare({ place: "street", hour: 2 })).toBeLessThan(womenShare({ place: "street", hour: 12 }) - 0.05);
    expect(womenShare({ place: "mall", hour: 20 })).toBeGreaterThan(womenShare({ place: "mall", hour: 9 }));
    const of = (hour: number, test: RegExp) => mixAt({ place: "street", hour }).filter(([, d]) => test.test(d)).reduce((a, [k]) => a + k, 0);
    // offices by day, riders and guards at night, labour at dawn
    expect(of(9, /^(office|suit|blouse)/)).toBeGreaterThan(2 * of(21, /^(office|suit|blouse)/));
    expect(of(1, /^(rider|guard)$/)).toBeGreaterThan(1.5 * of(15, /^(rider|guard)$/));
    expect(of(5.5, /^(coverall|hiVis|cleaner)$/)).toBeGreaterThan(1.4 * of(20, /^(coverall|hiVis|cleaner)$/));
    // the young are out at night, the old at dawn
    const years = (hour: number) => mean(Array.from({ length: 1500 }, (_, i) => about(personFor(i * 31 + 5, { place: "street", hour })).years));
    expect(years(5.5)).toBeGreaterThan(years(1) + 3);
    // the same seed at the same hour is the same person; any hour of one part of the day too
    expect(personFor(77, { place: "souq", hour: 9.2 })).toEqual(personFor(77, { place: "souq", hour: 10.4 }));
  });

  it("a mix's shares add up, and somebody is always found, whoever is asked for", () => {
    for (const place of PLACES) for (const g of GROUPS) for (const sex of ["male", "female"] as const) {
      const p = personFor(31, { place, group: g, sex });
      expect(p.sex).toBe(sex);
      expect(p.look.wear!.group).toBe(g);
      expect(mixAt({ place, group: g, sex }).reduce((a, [k]) => a + k, 0)).toBeCloseTo(1, 6);
    }
    for (const years of [18, 40, 79]) expect(about(personFor(4, { years })).years).toBe(years);
    expect(about(personFor(4, { elder: true })).years).toBeGreaterThanOrEqual(58);
    for (let s = 0; s < 300; s++) expect(about(personFor(s, { elder: false })).years).toBeLessThan(58);
  });
});

describe("a crowd of twenty-four", () => {
  it("has no two alike side by side, in face and dress", () => {
    let redrawn = 0, alike = 0;
    for (let c = 0; c < 150; c++) {
      const place = (["street", "souq", "mall", "mosque", "works", "offices"] as const)[c % 6]!, where = { place, winter: c % 2 === 0 };
      const row: BodyParams[] = [];
      for (let i = 0; i < 24; i++) {
        const seed = c * 100003 + i * 7919 + 1, own = personFor(seed, where), near = row.slice(-3);
        if (near.some(o => sameLook(own, o))) alike++;
        const p = personUnlike(seed, where, near);
        if (p !== own && JSON.stringify(p) !== JSON.stringify(own)) redrawn++;
        expect(personUnlike(seed, where, near)).toEqual(p);
        row.push(p);
      }
      for (let i = 0; i < 24; i++) for (let j = Math.max(0, i - 3); j < i; j++) {
        expect(sameLook(row[i]!, row[j]!), `${place} ${i} and ${j}: ${dressedAs(row[i]!.look.wear!)} / ${facedAs(row[i]!.look.wear!)}`).toBe(false);
        // (and never the very same face-and-dress)
        expect(dressedAs(row[i]!.look.wear!) + facedAs(row[i]!.look.wear!)).not.toBe(dressedAs(row[j]!.look.wear!) + facedAs(row[j]!.look.wear!));
      }
    }
    // (it's needed now and then, not all the time)
    expect(redrawn).toBe(alike);
    expect(alike / (150 * 24)).toBeLessThan(0.08);
  });

  it("everyday clothes don't repeat: seldom two of a crowd in the same colours, top and bottom, and never side by side", () => {
    // (the same sex, the same colours of top, bottoms and headwear to a glance, the same pattern; robes and uniforms,
    // which are alike by nature, left out: a rule stricter than the eye, which sees a face, a build and hair too)
    const plain = (p: BodyParams) => !uniform(p.look.wear!.dress);
    const alike = (a: BodyParams, b: BodyParams) => a.sex === b.sex && plain(a) && plain(b) && sameColours(a.look.wear!, b.look.wear!);
    for (const [place, most, crowds] of [["street", 0.215, 18], ["mall", 0.255, 21], ["souq", 0.22, 17], ["mosque", 0.4, 30]] as const) {
      let pairs = 0, withOne = 0, beside = 0;
      for (let c = 0; c < 100; c++) {
        const row = Array.from({ length: 24 }, (_, i) => personFor(c * 100003 + i * 7919 + 1, { place, hour: place === "mosque" ? 12 : 17 }));
        let n = 0;
        for (let i = 0; i < 24; i++) for (let j = 0; j < i; j++) if (alike(row[i]!, row[j]!)) n++;
        pairs += n;
        if (n) withOne++;
        // as the crowd makes them, nobody is put down beside somebody in their colours
        const made: BodyParams[] = [];
        for (let i = 0; i < 24; i++) made.push(personUnlike(c * 100003 + i * 7919 + 1, { place, hour: place === "mosque" ? 12 : 17 }, made.slice(-3)));
        for (let i = 0; i < 24; i++) for (let j = Math.max(0, i - 3); j < i; j++) if (alike(made[i]!, made[j]!)) beside++;
      }
      // (no more than with the lists of clothes before this generator: 0.215 pairs a crowd of 24 on the street and 18 crowds in 100,
      // 0.255 and 21 in the mall, 0.22 and 17 in the souq, 0.67 and 43 at the mosque, over 400 crowds)
      expect(pairs / 100, place).toBeLessThan(most);
      expect(withOne, place).toBeLessThan(crowds);
      expect(beside, place).toBe(0);
    }
    // of two thousand off the street (before: 2.2 pairs in a thousand of everyday clothes, 28.7 of everybody's, robes and all)
    const same = (all: readonly BodyParams[]) => { let n = 0; for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) if (all[i]!.sex === all[j]!.sex && sameColours(all[i]!.look.wear!, all[j]!.look.wear!)) n++; return (n / (all.length * (all.length - 1) / 2)) * 1000; };
    expect(same(street.filter(plain))).toBeLessThan(1.3);
    expect(same(street)).toBeLessThan(11);
    // no one pairing is everybody's: under one man in eight not in a robe wears any one top over any one bottom
    const men = street.filter(p => p.sex === "male" && plain(p)), tone = (c?: string) => (c ? [1, 3, 5].map(i => Math.round(parseInt(c.slice(i, i + 2), 16) / 52)).join("") : "-");
    const combos = count(men, p => `${tone(p.look.wear!.paint.slots.top?.colour)}/${tone(p.look.wear!.paint.slots.low?.colour)}`);
    for (const [k, n] of combos) expect(n / men.length, k).toBeLessThan(0.125);
    expect(combos.size).toBeGreaterThan(60);
    // and a headscarf is seldom the wrapped one, whose edge doesn't lie clean on every face yet
    const scarved = street.filter(p => p.look.wear!.figure.parts.some(n => /^hijab_/.test(n)) && p.look.wear!.dress !== "niqab");
    expect(share(scarved, p => p.look.wear!.figure.parts.includes("hijab_b"))).toBeLessThan(0.25);
    // (under it the scalp isn't painted: the paint showed through its edge as dark steps)
    for (const p of street) if (p.sex === "female" && p.look.wear!.figure.parts.includes("hijab_b")) { expect(p.look.wear!.paint.scalp ?? 0).toBe(0); expect(p.look.wear!.paint.scalpColour).toBeUndefined(); }
  });

  it("in white dishdashas they're still different men; in different clothes, different people", () => {
    const a = personFor(3, { dress: "dishdasha", group: "gulf" });
    expect(sameLook(a, a)).toBe(true);
    const others = Array.from({ length: 300 }, (_, i) => personFor(1000 + i, { dress: "dishdasha", group: "gulf" }));
    expect(share(others, o => sameLook(a, o))).toBeLessThan(0.1);
    expect(sameLook(personFor(3, { dress: "polo" }), personFor(3, { dress: "shirt" }))).toBe(false);
  });
});

describe("what people cost to draw", () => {
  it("the street's people are no more triangles than they were, near, in the middle, far and on a phone", () => {
    const lite = PeopleKit.read(buf("public/assets/characters/people/people-lite.bin"), null);
    const sums = [0, 0, 0, 0, 0], most = [0, 0, 0, 0, 0], N = 150;
    for (const p of street.slice(0, N)) {
      const f = figureOf(p, p.look.wear!);
      const t = [...[0, 1, 2].map(l => buildFigure(kit, f, l).index!.count / 3), ...[0, 1].map(l => buildFigure(lite, f, l).index!.count / 3)];
      t.forEach((v, k) => { sums[k]! += v; most[k] = Math.max(most[k]!, v); });
    }
    const mean = sums.map(v => v / N);
    // (with the generator before this one, on the kit before the wardrobe's pieces: 16,420 near, 4,828 in the middle, 1,082 far;
    // 4,840 and 1,082 on a phone; the most 20,217, 5,570, 1,376; 5,596 on a phone: a man in a dishdasha, ghutra and agal with a
    // beard and glasses. This generator without the wardrobe's pieces: 16,666, 4,818, 1,082; 4,828 and 1,082. With them, what
    // people carry adds 324 near, 80 in the middle and 41 far a person: a watch is 418, 59 and 38, a crossbag 900, 260 and 83.
    // Round fingertips and creased knuckles near by add 870 a person, bare hands or not, and nothing further off.)
    // (Men's hair, beards and eyebrows grown lock by lock add 2,800 near and 700 on a phone a person; the most a man has of
    // them is 10,000 and 2,600.)
    expect(mean[0]).toBeLessThan(21570); // (20,700 with the hair, and the fingers' 870)
    expect(mean[1]).toBeLessThan(4920);
    expect(mean[2]).toBeLessThan(1140);
    expect(mean[3]).toBeLessThan(5750);
    expect(mean[4]).toBeLessThan(1140);
    expect(most[0]).toBeLessThan(28870); // (28,000 with the hair, and the fingers' 870; the most is 28,305)
    expect(most[1]).toBeLessThan(5850);
    expect(most[3]).toBeLessThan(7300);
    expect(most[2]).toBeLessThan(1520);
  }, 300000); // (750 people built, each with their hair: a minute, and several on a busy machine)
});

/** the wardrobe's pieces, which came after the generator asked for them by name */
const NEWER = /^(ghutra_|agal_|watch_|ring_|phone_|handbag_|lanyard_|backpack_|crossbag_|toolbelt_|pen$|(glasses|shades)_[mf]\d|shirt_m_short|tshirt_m_fit|abaya_open)/;

describe("the pieces the kit hasn't yet", () => {
  it("newer pieces are worn where the kit has them, the older ones until then", () => {
    // (a kit from before the wardrobe's pieces, and one with them: the packed one is somewhere between)
    kitHas(n => kit.wears(n) && !NEWER.test(n));
    expect(partsOf(["ghutra_back|ghutra", "watch_m", "tunic_f?abaya_open", "kufi|gahfiya"])).toEqual(["ghutra", "gahfiya"]);
    for (let i = 0; i < 300; i++) for (const n of personFor(i, { place: "souq" }).look.wear!.figure.parts) expect(NEWER.test(n), n).toBe(false);
    kitHas(n => kit.wears(n) || n === "ghutra_back" || n === "watch_m" || n === "abaya_open");
    expect(partsOf(["ghutra_back|ghutra", "watch_m", "tunic_f?abaya_open", "kufi|gahfiya"])).toEqual(["ghutra_back", "watch_m", "tunic_f", "gahfiya"]);
    const some = Array.from({ length: 600 }, (_, i) => personFor(i, { place: "souq" }).look.wear!.figure.parts);
    expect(some.some(p => p.includes("ghutra_back"))).toBe(true);
    expect(some.some(p => p.includes("watch_m"))).toBe(true);
    kitHas(null);
    // (not told what the kit has: the older names, and everything asked for)
    expect(partsOf(["ghutra_back|ghutra", "watch_m", "tunic_f?abaya_open"])).toEqual(["ghutra", "watch_m"]);
    kitHas(n => kit.wears(n));
    for (const p of street) for (const n of p.look.wear!.figure.parts) expect(kit.wears(n), n).toBe(true);
  });

  it("every way of a face is passed by the kit's own name, in its order", () => {
    expect(WAYS).toHaveLength(40);
    expect(kit.header.ways).toEqual(WAYS.slice(0, kit.header.ways.length));
  });
});

describe("the people with names", () => {
  const all = CAST.map(m => personFor(0, { cast: m.id })), W = CAST.filter(m => m.sex === "female").length;

  it("are many, of every origin, age and trade, men and women", () => {
    expect(CAST.length).toBeGreaterThanOrEqual(80);
    expect(new Set(CAST.map(m => m.id)).size).toBe(CAST.length);
    expect(new Set(CAST.map(m => m.name)).size).toBe(CAST.length);
    expect(new Set(CAST.map(m => m.trade)).size).toBeGreaterThan(CAST.length - 4);
    for (const g of GROUPS) expect(CAST.filter(m => m.group === g).length, g).toBeGreaterThanOrEqual(4);
    expect(W).toBeGreaterThanOrEqual(25);
    expect(CAST.filter(m => m.years >= 60).length).toBeGreaterThanOrEqual(12);
    expect(CAST.filter(m => m.years < 30).length).toBeGreaterThanOrEqual(15);
    expect(new Set(CAST.map(m => m.is)).size).toBe(8);
    expect(new Set(CAST.map(m => m.dress)).size).toBeGreaterThanOrEqual(30);
    for (const m of CAST) {
      expect(m.about.length, m.id).toBeGreaterThan(20);
      expect(m.at.length, m.id).toBeGreaterThan(0);
      for (const [lat, lon, from, to, within] of m.at) {
        // (in Kuwait)
        expect(lat).toBeGreaterThan(28.5); expect(lat).toBeLessThan(30.1); expect(lon).toBeGreaterThan(46.5); expect(lon).toBeLessThan(48.5);
        expect(from).toBeGreaterThanOrEqual(0); expect(from).toBeLessThan(24); expect(to).toBeLessThanOrEqual(30); expect(to).not.toBe(from);
        expect(within ?? 120).toBeLessThanOrEqual(800);
      }
      expect(DRESSES[m.dress].sex, m.id).toBe(m.sex);
    }
  });

  it("each is the person described, the same every time", () => {
    CAST.forEach((m, i) => {
      const p = all[i]!, w = p.look.wear!, a = w.about!;
      expect(castPerson(m.id)).toEqual(p);
      expect(w.cast).toBe(m.id);
      expect([p.sex, w.group, a.years, w.dress], m.id).toEqual([m.sex, m.group, m.years, m.dress]);
      // who they're said to be is who they are, to everything that asks (their walk, their stance, their driving)
      expect(personaFor(p).kind, m.id).toBe(m.is);
      expect(p.seed).toBe(castSeed(m));
      if (m.height) expect(p.height).toBe(m.height);
      if (m.skin) expect(p.look.skin).toBe(m.skin[0]);
      if (m.eyes) expect(a.eye).toBe(m.eyes);
      if (m.beard) expect(a.beard).toBe(m.beard);
      // (as described, or as near it as a face goes: see face.ts's `settled`)
      for (const [name, v] of Object.entries(m.face ?? {})) {
        const is = way(p, name as (typeof WAYS)[number]);
        expect(Math.abs(is), `${m.id} ${name}`).toBeLessThanOrEqual(Math.abs(v) + 1e-9);
        if (is !== 0) expect(Math.sign(is), `${m.id} ${name}`).toBe(Math.sign(v));
      }
      if (m.build?.belly) expect(p.belly).toBeGreaterThanOrEqual(m.build.belly);
      if (m.grey !== undefined) expect(w.paint.grey).toBe(m.grey);
      if (m.sex === "female") expect(w.paint.beard + w.paint.tache).toBe(0);
      // and can be built from the kit as it is
      for (const n of w.figure.parts) expect(kit.wears(n), `${m.id} ${n}`).toBe(true);
      const f = figureOf(p, w);
      expect(buildFigure(kit, f, 2).index!.count, m.id).toBeGreaterThan(300);
      expect(p.height).toBeGreaterThanOrEqual(HEIGHT.min);
      expect(p.height).toBeLessThanOrEqual(HEIGHT.max);
    });
    // in the cooler months those with winter clothes wear them
    const elder = CAST.find(m => m.id === "elder")!;
    expect(castPerson(elder.id, { winter: true })!.look.wear!.paint.slots.top!.colour).not.toBe(castPerson(elder.id)!.look.wear!.paint.slots.top!.colour);
  });

  it("no two of them could be taken for each other", () => {
    for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) {
      const a = all[i]!, b = all[j]!, x = a.look.wear!, y = b.look.wear!;
      expect(sameLook(a, b), `${CAST[i]!.id} and ${CAST[j]!.id}`).toBe(false);
      // at least three things you'd say of one and not the other
      const differs = [a.sex !== b.sex, x.group !== y.group, Math.abs(a.height - b.height) >= 4, x.about!.build !== y.about!.build, x.dress !== y.dress, x.about!.beard !== y.about!.beard, x.about!.known !== y.about!.known,
        Math.abs(x.paint.melanin! - y.paint.melanin!) >= 0.08, Math.abs(x.about!.years - y.about!.years) >= 10, x.paint.slots.top?.colour !== y.paint.slots.top?.colour, x.about!.eye !== y.about!.eye].filter(Boolean).length;
      expect(differs, `${CAST[i]!.id} and ${CAST[j]!.id}`).toBeGreaterThanOrEqual(3);
    }
  });

  it("don't run unless they're dressed to and young enough: a walker who jogs is somebody else", () => {
    const jogs: string[] = [];
    for (const m of CAST) {
      const seed = castSeed(m), walking = personFor(seed, { cast: m.id }), jogging = personFor(seed, { cast: m.id, jogging: true });
      expect(walking.look.wear!.cast, m.id).toBe(m.id);
      if (jogging.look.wear!.cast === m.id) { jogs.push(m.id); expect((DRESSES[m.dress] as { trade?: string }).trade, m.id).toBe("sport"); expect(m.years, m.id).toBeLessThan(58); expect(runs(jogging)).toBe(true); }
      else { expect(jogging.look.wear!.cast, m.id).toBeUndefined(); expect((DRESSES[jogging.look.wear!.dress] as { trade?: string }).trade, m.id).toBe("sport"); }
    }
    // (the ones out for a run are who they are, running)
    expect(jogs.length).toBeGreaterThanOrEqual(2);
    expect(jogs.length).toBeLessThan(10);
    for (const id of ["spice-seller", "beads", "grandmother-mubarakiya"]) expect(jogs).not.toContain(id);
  });

  it("is one of each: somebody who's stepped into a shop is still themselves, and nobody takes their name meanwhile", () => {
    const people: { away: boolean; task?: { self?: boolean }; look: { wear?: { cast?: string } } }[] = [];
    // (as the game builds it: those out, and those in at a door who'll come back out as themselves)
    const at = residentsAt(() => ({ place: "souq" }), { hour: () => 17, out: () => people.filter(themselves) });
    const s = homeOf("spice-seller", 17)!, first = at(s.x, s.z);
    expect(first.cast).toBe("spice-seller");
    people.push({ away: false, look: { wear: { cast: first.cast! } } });
    expect(at(s.x, s.z).cast).not.toBe("spice-seller");
    // he goes in at a shop's door, to come back out
    people[0]!.away = true;
    people[0]!.task = { self: true };
    expect(at(s.x, s.z).cast).not.toBe("spice-seller");
    // he's gone for good (parked, to be somebody else somewhere else): now the next there may be him
    people[0]!.task = undefined;
    expect(at(s.x, s.z).cast).toBe("spice-seller");
    expect(themselves({ away: false })).toBe(true);
    expect(themselves({ away: true })).toBe(false);
    expect(themselves({ away: true, task: { self: true } })).toBe(true);
  });

  it("are about at their hours, and nobody is two places at once", () => {
    expect(castOut([0, 0, 9, 13], 10)).toBe(true);
    expect(castOut([0, 0, 9, 13], 13.5)).toBe(false);
    expect(castOut([0, 0, 18, 24.5], 0.2)).toBe(true);
    expect(castOut([0, 0, 22, 4], 2)).toBe(true);
    expect(castOut([0, 0, 22, 4], 12)).toBe(false);
    for (const m of CAST) for (let h = 0; h < 24; h += 0.5) expect(m.at.filter(s => castOut(s, h)).length, `${m.id} at ${h}`).toBeLessThanOrEqual(1);
    // at any hour of the day there are some of them out
    for (let h = 0; h < 24; h++) expect(CAST.filter(m => m.at.some(s => castOut(s, h))).length, `at ${h}`).toBeGreaterThanOrEqual(h >= 6 && h <= 21 ? 20 : 3);
  });
});

describe("the player", () => {
  const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } }; };
  const parts = (p: BodyParams) => p.look.wear!.figure.parts;

  it("is the man described, in a white dishdasha with his ghutra and agal and a watch on him", () => {
    kitHas(n => kit.wears(n) && !NEWER.test(n));
    const p = playerBody("dishdasha", PLAYER_SEED, true), w = p.look.wear!;
    expect([p.sex, w.group, w.about!.years, w.dress, w.about!.beard, w.about!.eye]).toEqual(["male", "gulf", 31, "dishdasha", "trimmed", "brown"]);
    expect(playerBody("dishdasha", PLAYER_SEED, true)).toEqual(p);
    for (const [name, v] of Object.entries(HERO.face!)) expect(way(p, name as (typeof WAYS)[number])).toBe(v);
    // (the classic drape unless he picks another: he's seen from behind most of the time, and it's the one that hangs whole there)
    expect(parts(p)).toEqual(expect.arrayContaining(["dishdasha", "ghutra", "agal", "sandals_m", "beard_short"]));
    expect(w.paint.slots.top!.colour).toMatch(/^#e[b-f]e[a-f]e[6-f]$/);
    // Epic's own shape, whatever anyone else has: climbing and cars were tuned on it
    expect([p.height, p.weight, p.belly, p.frame, p.aged, p.shoulders, p.legs]).toEqual([180, 0, 0, 0, 0, 0, 0]);
    // once the kit has them: a watch; the cloth pushed back if he asks for it, and then the pen in his pocket is seen
    kitHas(n => kit.wears(n) || /^(ghutra_back|watch_m|pen_m)$/.test(n));
    expect(parts(playerBody("dishdasha", PLAYER_SEED, true))).toEqual(expect.arrayContaining(["ghutra", "agal", "watch_m"]));
    expect(parts(playerBody("dishdasha", PLAYER_SEED, true))).not.toContain("pen_m"); // (one side of it lies on the pocket)
    expect(parts(playerBody("dishdasha", PLAYER_SEED, true, { drape: "back" }))).toEqual(expect.arrayContaining(["ghutra_back", "agal", "watch_m", "pen_m"]));
    expect(playerBody("dishdasha", PLAYER_SEED, true).look.wear!.paint.slots.gear!.colour).toMatch(/^#1[b-d]1[b-d]1[d-f]$/);
    expect(parts(playerBody("dishdasha", PLAYER_SEED, true))).not.toContain("ghutra_back");
    expect(parts(playerBody("dishdasha", PLAYER_SEED, true, { drape: "back" }))).toContain("ghutra_back");
    expect(parts(playerBody("dishdasha", PLAYER_SEED, true, { drape: "back" }))).not.toContain("ghutra");
    expect(parts(playerBody("dishdasha", PLAYER_SEED, true, { watch: false }))).not.toContain("watch_m");
    expect(parts(playerBody("dishdasha", PLAYER_SEED, true, { watch: false }))).toContain("ghutra");
    // (nothing asked for by a name no kit has: the pen is the kit's `pen_m`, in a dishdasha's pocket only)
    for (const wears of OUTFITS) for (const n of parts(playerBody(wears, PLAYER_SEED, true))) expect(n).not.toMatch(/^(pen|phone.*|handbag.*)$/);
    expect(parts(playerBody("suit", PLAYER_SEED, true))).not.toContain("pen_m");
    kitHas(n => kit.wears(n));
    // another seed is somebody else; the mannequin is the mannequin
    expect(playerBody("dishdasha", 7, true).look.wear!.figure.ways).not.toEqual(w.figure.ways);
    expect(playerBody("mannequin", PLAYER_SEED, true).mannequin).toBe(true);
    expect(playerBody("abaya", PLAYER_SEED, true).sex).toBe("female");
  });

  it("wears what the wardrobe says: every outfit, headcloth, colour, shoe, beard and pair of glasses", () => {
    const seen = new Set<string>();
    for (const wears of OUTFITS) for (const set of [0, 1, 2, 3, 4, 5]) {
      const p = playerBody(wears, PLAYER_SEED, true, { set }), w = p.look.wear!;
      expect(w.dress).toBe(wears);
      expect(w.about!.known).toBe(playerBody("dishdasha", PLAYER_SEED, true).look.wear!.about!.known);
      for (const n of parts(p)) expect(kit.wears(n), `${wears} ${n}`).toBe(true);
      expect(buildFigure(kit, figureOf(p, w), 2).index!.count).toBeGreaterThan(300);
      if (wears !== "dishdasha") seen.add(`${wears} ${JSON.stringify(w.paint.slots.top ?? w.paint.slots.over)}`);
    }
    expect(seen.size).toBeGreaterThanOrEqual((OUTFITS.length - 1) * 4);
    const tops = new Set(Object.keys(ROBES).map(colour => playerBody("dishdasha", PLAYER_SEED, true, { colour: colour as keyof typeof ROBES }).look.wear!.paint.slots.top!.colour));
    expect(tops.size).toBe(6);
    expect(parts(playerBody("dishdashaShemagh", PLAYER_SEED, true)).filter(n => /ghutra|agal/.test(n))).toEqual(["ghutra", "agal"]);
    expect(parts(playerBody("dishdashaShemagh", PLAYER_SEED, true, { drape: "back" })).filter(n => /ghutra|agal/.test(n))).toEqual([kit.has("ghutra_back") ? "ghutra_back" : "ghutra", "agal"]);
    expect(playerBody("dishdashaShemagh", PLAYER_SEED, true).look.wear!.paint.slots.head!.pattern).toBe("shemagh");
    expect(parts(playerBody("dishdashaCap", PLAYER_SEED, true))).toContain("gahfiya");
    expect(parts(playerBody("dishdashaBare", PLAYER_SEED, true)).some(n => /ghutra|agal|gahfiya/.test(n))).toBe(false);
    expect(parts(playerBody("dishdashaBare", PLAYER_SEED, true)).filter(n => n.startsWith("hair_"))).toEqual(["hair_fade"]);
    for (const [shoes, piece] of [["sandals", "sandals_m"], ["shoes", "shoes_m"], ["trainers", "sneakers_m"]] as const) for (const wears of ["dishdasha", "suit", "sport"] as const) {
      const feet = parts(playerBody(wears, PLAYER_SEED, true, { shoes })).filter(n => /sandals|shoes|sneakers|oxford|loafers|monk/.test(n));
      // (his shoes are laced, buckled or slipped on, where the kit has those)
      expect(feet.map(n => n.replace(/^(oxford|loafers|monk)_m$/, "shoes_m")), `${wears} ${shoes}`).toEqual([piece]);
    }
    for (const beard of BEARDS) expect(playerBody("dishdasha", PLAYER_SEED, true, { beard }).look.wear!.about!.beard).toBe(beard);
    expect(parts(playerBody("polo", PLAYER_SEED, true, { eyewear: "glasses" })).filter(n => /^glasses_m\d?$/.test(n))).toHaveLength(1);
    expect(parts(playerBody("polo", PLAYER_SEED, true, { eyewear: "shades" })).filter(n => /^shades_m\d?$/.test(n))).toHaveLength(1);
    expect(parts(playerBody("polo", PLAYER_SEED, true)).some(n => /glasses|shades/.test(n))).toBe(false);
  });

  it("the menu's wardrobe is kept, and read back as what he wears", () => {
    const o = new Options(mem());
    expect([playerWears("", o), playerStyle(o)]).toEqual(["dishdasha", { head: "ghutra", cut: "kuwait", cloth: "own", drape: "classic", agal: "own", colour: "white", set: 0, shoes: "own", watch: true, beard: "trimmed", eyewear: "none" }]);
    o.set("you.head", "shemagh");
    expect(playerWears("", o)).toBe("dishdashaShemagh");
    o.set("you.head", "bare");
    expect(playerWears("", o)).toBe("dishdashaBare");
    // (as an Emirati has it, and an Omani: no collar, their own neck, his embroidered cap or his turban)
    o.set("you.head", "kumma");
    o.set("you.cut", "oman");
    expect(playerWears("", o)).toBe("dishdashaCap");
    const as = (head: "ghutra" | "kumma" | "massar", cut: "uae" | "oman") => playerBody(head === "ghutra" ? "dishdasha" : "dishdashaCap", PLAYER_SEED, true, { head, cut }).look.wear!.figure.parts.join(" ");
    expect(as("kumma", "oman")).toMatch(/gahfiya_kumma.*neck_om|neck_om.*gahfiya_kumma/);
    expect(as("massar", "oman")).toMatch(/neck_om/);
    expect(as("massar", "oman")).not.toMatch(/\bagal\b/);
    expect(as("ghutra", "uae")).toMatch(/ghutra.*neck_ae|neck_ae.*ghutra/);
    o.set("you.wears", "suit");
    o.set("you.set", "3");
    o.set("you.beard", "goatee");
    expect([playerWears("", o), playerStyle(o).set, playerStyle(o).beard]).toEqual(["suit", 2, "goatee"]);
    // (the address still has the last word)
    expect(playerWears("?player=kameez", o)).toBe("kameez");
    let told = 0;
    o.on("you", () => { told++; });
    o.set("you.colour", "navy");
    o.set("sound.volume", 0.3);
    expect(told).toBe(1);
    o.set("you.wears", "abaya" as never);
    expect(o.get("you.wears")).toBe("suit");
  });
});

describe("a lanyard", () => {
  it("is the man's or the woman's own piece, worn only once the kit has it, and leaves the clothes' colours alone till then", () => {
    for (const [dress, piece] of [["guard", "lanyard_m"], ["retail", "lanyard_m"], ["scrubsM", "lanyard_m"], ["scrubsF", "lanyard_f"]] as const) {
      expect(DRESSES[dress].parts.some(n => n === `${piece}?${piece}`), dress).toBe(true);
      expect(partsOf(DRESSES[dress].parts).includes(piece)).toBe(kit.has(piece));
    }
    // (their colours are their dress's own: no ribbon colour on a guard's shirt before there's a ribbon)
    if (!kit.has("lanyard_m")) for (const p of street.filter(p => /^(guard|retail|scrubsM)$/.test(p.look.wear!.dress))) expect(p.look.wear!.paint.slots.trim, p.look.wear!.dress).toBeUndefined();
  });
});

describe("what people carry", () => {
  const has = (p: BodyParams, re: RegExp) => p.look.wear!.figure.parts.some(n => re.test(n));
  const CARRIED = /^(shoulderbag|lanyard|backpack|crossbag|toolbelt|pen)_/;
  it("on someone described by hand is what the description says, and by chance no more than a watch or a ring", () => {
    const said = (m: (typeof CAST)[number], n: string) => (m.wears ?? []).some(w => w.split("|").some(x => x === n || x === n.replace(/_[mf]\d?$/, ""))) || DRESSES[m.dress].parts.some(x => x.split("?")[0] === n);
    for (const m of CAST) for (const n of castPerson(m.id)!.look.wear!.figure.parts) if (CARRIED.test(n)) expect(said(m, n), `${m.id} ${n}`).toBe(true);
    for (const wears of OUTFITS) expect(playerBody(wears, PLAYER_SEED, true).look.wear!.figure.parts.filter(n => /^(shoulderbag|lanyard|backpack|crossbag|toolbelt|ring)_/.test(n))).toEqual([]);
  });

  it("everything a named person is described with is on them, but what the kit hasn't yet", () => {
    const lost: string[] = [];
    for (const m of CAST) {
      const parts = castPerson(m.id)!.look.wear!.figure.parts;
      // (in a bisht both his hands are inside it, beads, watch and all)
      for (const w of m.wears ?? []) if (w !== "misbaha" && !(w.startsWith("watch") && parts.includes("bisht")) && !w.split("|").some(x => parts.some(n => n === x || n.replace(/_[mf]\d?$/, "") === x || n.startsWith(`${x}_`)))) lost.push(`${m.id} ${w}`);
      // (his beads are his to hold, not a piece he wears)
      if (m.wears?.includes("misbaha") && !parts.includes("bisht")) expect(castPerson(m.id)!.look.wear!.about!.beads, m.id).toBe(true);
      // (and nobody's described with a thing that's gone: a phone or a bag in the hand is the animation's to give)
      for (const w of m.wears ?? []) expect(w, m.id).not.toMatch(/^(phone|handbag)/);
    }
    // (a cloak, in a kit from before the second wave, and a walking stick: not made yet)
    for (const l of lost) expect(l).toMatch(/ (bisht|cane)$/);
    expect(lost.length).toBeLessThanOrEqual(4);
  });

  it("is nothing in the hand (his beads are held, not worn), one bag at most, each where it's fitted, in its own colours", () => {
    for (const p of street) {
      const parts = p.look.wear!.figure.parts, slots = p.look.wear!.paint.slots;
      // (by the names the kit has them under, and no others)
      for (const n of parts) expect(n).not.toMatch(/^(phone|handbag|misbaha|pen$)/);
      expect(parts.filter(n => /^(shoulderbag|crossbag|backpack)_/.test(n)).length).toBeLessThanOrEqual(1);
      if (has(p, /^crossbag_/)) expect(has(p, /^lanyard_/)).toBe(false);
      // a bag on the back or across the chest is fitted over a shirt, never a robe, a suit or a kameez
      if (has(p, /^(crossbag|backpack)_/)) expect(has(p, /^(abaya|saree|dupatta|kameez|suit|vest|dishdasha|coverall)/)).toBe(false);
      // her shoulder bag is one piece over an abaya and another over a blouse, a tunic or a T-shirt
      if (has(p, /^shoulderbag_/)) { expect(p.sex).toBe("female"); expect(has(p, /^shoulderbag_f2$/)).toBe(has(p, /^abaya/)); if (!has(p, /^abaya/)) expect(has(p, /^(tshirt_f|blouse_f|tunic_f)/)).toBe(true); }
      if (about(p).beads) { expect(p.sex).toBe("male"); expect(about(p).years).toBeGreaterThan(32); }
      // a pen is in a dishdasha's breast pocket, a tool belt round a coverall, and no watch is under a long cuff
      if (has(p, /^pen_/)) expect(parts).toContain("dishdasha");
      if (has(p, /^toolbelt_/)) expect(parts).toContain("coverall_m");
      if (has(p, /^watch_/)) expect(has(p, /^(shirt_m$|suit_m|coverall_m|sweater_m|blouse_f|tunic_f|dress_f)/)).toBe(false);
      // a watch and a ring are metal
      if (has(p, /^(watch|ring)_/)) expect(slots.detail?.metal ?? 0).toBeGreaterThan(0.5);
    }
    // about a quarter wear a watch that shows, a woman in four or five has a bag on her shoulder: a street, not a shop window
    const men = street.filter(p => p.sex === "male"), women = street.filter(p => p.sex === "female");
    if (kit.has("watch_m")) { expect(share(street, p => has(p, /^watch_/))).toBeGreaterThan(0.18); expect(share(street, p => has(p, /^watch_/))).toBeLessThan(0.45); }
    if (kit.has("shoulderbag_f")) { expect(share(women, p => has(p, /^shoulderbag_/))).toBeGreaterThan(0.12); expect(share(women, p => has(p, /^shoulderbag_/))).toBeLessThan(0.36); }
    if (kit.has("pen_m")) expect(share(men.filter(p => /^dishdasha/.test(p.look.wear!.dress)), p => has(p, /^pen_/))).toBeGreaterThan(0.15);
    expect(share(men.filter(p => /gulf|arab/.test(p.look.wear!.group) && about(p).years > 58), p => !!about(p).beads)).toBeGreaterThan(0.12);
  });
});
