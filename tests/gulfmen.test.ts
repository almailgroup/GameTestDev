import { readFileSync } from "node:fs";
import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { describe, expect, it } from "vitest";
import { buildFigure, type Figure } from "../src/engine/character/people/build";
import { COUNTRIES, DESIGNS, HEADWAYS, type Country, type Headway } from "../src/engine/character/people/gulf";
import { PeopleKit } from "../src/engine/character/people/kit";
import { figureOf, kitHas, partsOf, personFor, personUnlike, personWith, sameLook, wearFor, wearOf, type Where } from "../src/engine/character/people/look";
import { drapedAt, PATTERN } from "../src/engine/character/people/material";
import { AGALS, CLOTHS, DRAPES, playerBody, PLAYER_SEED, type PlayerStyle } from "../src/engine/character/people/player";

const people = "public/assets/characters/people/";
const buf = (f: string) => { const b = readFileSync(people + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
await MeshoptDecoder.ready;
const kit = PeopleKit.read(buf("people.bin"), null), early = PeopleKit.read(buf("people-lite.bin"), null), lite = PeopleKit.read(buf("people-lite.bin"), null);
lite.join(buf("people-lite-more.bin"));
kitHas(n => kit.wears(n));

const robed = (seed: number, w: Where = {}) => wearFor(seed, { dress: seed % 3 ? "dishdasha" : "dishdashaShemagh", group: "gulf", sex: "male", ...w });
const man = (country: Country, headway: Headway, seed = 5) => personWith(seed, { dress: headway === "cap" ? "dishdashaCap" : "dishdasha", group: "gulf", years: 40 }, { country, headway });
const plain: Figure = { sex: "m", face: 0, ways: [], heavy: 0, thin: 0, muscle: 0, hair: 0, beard: 0, tache: 0, parts: [] };

describe("where a robed man is from", () => {
  it("mostly Kuwait, with visitors from the rest of the Gulf, and more of them where visitors are", () => {
    const share = (w: Where) => { const n = 3000; let k = 0; for (let s = 0; s < n; s++) if (robed(s * 17 + 3, w).about!.country === "kuwait") k++; return k / n; };
    const street = share({ place: "street" });
    expect(street).toBeGreaterThan(0.77);
    expect(street).toBeLessThan(0.83);
    expect(share({ place: "souq" })).toBeLessThan(street - 0.06);
    expect(share({ place: "mall" })).toBeLessThan(street - 0.05);
    expect(share({ place: "street", travellers: true })).toBeLessThan(0.62);
    expect(share({ place: "homes" })).toBeGreaterThan(street + 0.04);
    const from = new Set(Array.from({ length: 600 }, (_, s) => robed(s).about!.country));
    expect([...from].sort()).toEqual([...COUNTRIES].sort());
  });

  it("robe, cloth, cord and drape are all of one country", () => {
    for (let s = 0; s < 6000; s++) {
      const w = robed(s, { place: "souq", winter: s % 2 === 0, travellers: true }), a = w.about!, parts = w.figure.parts, head = w.paint.slots.head!;
      const has = (n: string) => parts.some(p => p.startsWith(n));
      if (a.country === "oman") {
        expect(["turban", "cap"]).toContain(a.headway);
        expect(["massar", "kumma"]).toContain(head.pattern);
        expect(has("agal") || has("ghutra")).toBe(false);
      } else expect(["massar", "kumma"]).not.toContain(head.pattern);
      expect(has("agal_tail"), `${a.country}`).toBe(a.country === "qatar" && has("agal"));
      expect(has("neck_ae")).toBe(a.country === "uae");
      expect(has("neck_om")).toBe(a.country === "oman");
      expect(has("collar_sa")).toBe(a.country === "saudi" || a.country === "qatar");
      if (a.headway === "turban") expect(["uae", "oman"]).toContain(a.country);
      // (a cord or a turban, never both; and never a bare cord)
      if (has("agal")) expect(has("ghutra")).toBe(true);
      if (a.headway === "loose") expect(has("agal")).toBe(false);
    }
  });

  it("wool in the winter only, white mostly in the summer, a black check hardly ever", () => {
    let wool = 0, black = 0, n = 0;
    for (let s = 0; s < 4000; s++) {
      const summer = wearFor(s, { group: "gulf", sex: "male", place: "street" }).paint.slots.head;
      expect(summer?.pattern).not.toBe("wool");
      const h = robed(s, { winter: true }).paint.slots.head!;
      n++;
      if (h.pattern === "wool") wool++;
      if (/^shemagh/.test(h.pattern ?? "") && parseInt(h.second!.slice(1, 3), 16) < 0x40) black++;
    }
    expect(wool / n).toBeGreaterThan(0.06);
    expect(black / n).toBeLessThan(0.01);
  });
});

describe("how it's worn", () => {
  it("every way in a large crowd, and every cloth", () => {
    const ways = new Map<string, number>(), cloths = new Set<string>();
    for (let s = 0; s < 3000; s++) { const w = robed(s, { winter: s % 2 === 0 }); ways.set(w.about!.headway!, (ways.get(w.about!.headway!) ?? 0) + 1); cloths.add(w.paint.slots.head!.pattern ?? "plain"); }
    for (const w of HEADWAYS) expect(ways.get(w) ?? 0, w).toBeGreaterThan(5);
    // (none of them half the street)
    expect(Math.max(...ways.values()) / 3000).toBeLessThan(0.3);
    for (const c of ["plain", "shemagh", "shemaghBold", "shemaghBorder", "shemaghWorked", "selfCheck", "selfStripe", "wool", "massar"]) expect(cloths, c).toContain(c);
  });

  it("forty robed men in a row: no two neighbours alike, and few alike at all", () => {
    for (const winter of [false, true]) {
      const row: ReturnType<typeof personFor>[] = [];
      for (let i = 0; i < 40; i++) row.push(personUnlike(i * 7919 + 1, { group: "gulf", sex: "male", winter, dress: i % 3 ? "dishdasha" : "dishdashaShemagh" }, row.slice(-3)));
      const said = row.map(p => { const w = p.look.wear!, h = w.paint.slots.head!; return `${w.about!.country} ${w.about!.headway} ${h.pattern ?? ""} ${h.colour} ${JSON.stringify(w.figure.laid)}`; });
      const glance = row.map(p => { const w = p.look.wear!; return `${w.about!.headway} ${w.paint.slots.head!.pattern ?? ""} ${w.figure.laid?.flip ?? ""}`; });
      for (let i = 1; i < 40; i++) { expect(glance[i], `man ${i}: ${said[i]}`).not.toBe(glance[i - 1]); expect(sameLook(row[i]!, row[i - 1]!)).toBe(false); }
      expect(new Set(said).size).toBe(40);
      expect(new Set(glance).size).toBeGreaterThan(20);
    }
  });

  it("the young crisper and thrown back, the old looser; dust in the air, and more wrap up", () => {
    const share = (years: number, ways: Headway[], w: Where = {}) => { let k = 0; for (let s = 0; s < 1500; s++) if (ways.includes(robed(s, { years, ...w }).about!.headway!)) k++; return k / 1500; };
    expect(share(24, ["sharp", "cobra", "cross", "up", "back"])).toBeGreaterThan(share(66, ["sharp", "cobra", "cross", "up", "back"]) + 0.2);
    expect(share(66, ["front", "flat", "over", "loose"])).toBeGreaterThan(share(24, ["front", "flat", "over", "loose"]) + 0.2);
    expect(share(40, ["wrap"], { dusty: true })).toBeGreaterThan(share(40, ["wrap"]) + 0.1);
  });

  it("the player's stays his own", () => {
    const p = playerBody("dishdasha", PLAYER_SEED, true), w = p.look.wear!;
    expect(w.figure.laid).toBeUndefined();
    expect(partsOf(w.figure.parts)).toEqual(expect.arrayContaining(["ghutra", "agal"]));
    for (const d of Object.values(DESIGNS)) { const n = d.split(":")[1]; if (n) expect(PATTERN).toHaveProperty(n); }
  });

  it("the wardrobe has every cloth, way and cord for him, each another look and all of them made", () => {
    const seen = new Set<string>(), wear = (d: "dishdasha" | "dishdashaShemagh", s: PlayerStyle) => {
      const p = playerBody(d, PLAYER_SEED, true, s), w = p.look.wear!;
      for (const n of partsOf(w.figure.parts)) if (/^(ghutra|gahfiya|agal)/.test(n)) expect(kit.has(n), n).toBe(true);
      expect(buildFigure(kit, figureOf(p, w), 1).index!.count).toBeGreaterThan(3000);
      seen.add(JSON.stringify([w.figure.parts, w.figure.laid, w.paint.slots.head, w.paint.slots.gear]));
      return w;
    };
    for (const drape of DRAPES) expect(wear("dishdasha", { drape }).figure.parts.some(p => p.startsWith("agal")), drape).toBe(drape !== "loose" && drape !== "turban");
    for (const agal of AGALS.slice(1)) wear("dishdasha", { agal });
    for (const cloth of CLOTHS.ghutra.slice(1)) expect(wear("dishdasha", { cloth }).paint.slots.head!.pattern, cloth).toBe(DESIGNS[cloth as keyof typeof DESIGNS].split(":")[1]);
    for (const cloth of CLOTHS.shemagh) expect(wear("dishdashaShemagh", { cloth }).paint.slots.head!.pattern).toBe(cloth === "own" ? "shemagh" : cloth);
    expect(seen.size).toBe(DRAPES.length + AGALS.length - 1 + CLOTHS.ghutra.length - 1 + CLOTHS.shemagh.length);
    // (a cloth kept from the other sort is the plain one)
    expect(wear("dishdashaShemagh", { cloth: "selfCheck" }).paint.slots.head!.pattern).toBe("shemagh");
  });
});

describe("made", () => {
  const everybody = COUNTRIES.flatMap(c => HEADWAYS.map(h => [c, h] as const)).filter(([c, h]) => (c === "oman") === (h === "cap" || h === "turban") || (c === "uae" && h === "turban"));

  it("every way at every level, on a computer and on a phone, before the rest of its clothes have come and after", () => {
    for (const [c, h] of everybody) {
      const p = man(c, h), f = figureOf(p, wearOf(p));
      for (const [k, name] of [[kit, "computer"], [lite, "phone"], [early, "phone at first"]] as const) for (let level = 0; level < k.levels; level++) {
        const g = buildFigure(k, f, level), at = g.getAttribute("position").array;
        expect(g.index!.count, `${c} ${h} ${name} ${level}`).toBeGreaterThan(300);
        expect(at.every(Number.isFinite), `${c} ${h} ${name} ${level}`).toBe(true);
        const d = drapedAt(g);
        // (the cloth's pattern finds the cloth: a square a metre and fifteen a side)
        if (h !== "turban" && h !== "cap") { expect(d.z, `${c} ${h} ${name} ${level}`).toBeGreaterThan(4); expect(d.w).toBeGreaterThan(4); } else expect(d.z).toBe(0);
      }
    }
  });

  /** how far out from the head's middle line what's worn is, all round, at a height */
  const round = (k: PeopleKit, f: Figure, only: (slot: number) => boolean, level = 0) => {
    const g = buildFigure(k, f, level), P = g.getAttribute("position"), meta = g.getAttribute("aMeta"), ix = g.index!, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), hit = new THREE.Vector3();
    const tris: THREE.Vector3[][] = [];
    for (let i = 0; i < ix.count; i += 3) if (only(meta.getX(ix.getX(i)))) tris.push([0, 1, 2].map(j => new THREE.Vector3().fromBufferAttribute(P, ix.getX(i + j))));
    return (y: number, way: number): number | null => {
      const d = new THREE.Vector3(Math.sin(way), 0, Math.cos(way)), ray = new THREE.Ray(new THREE.Vector3(d.x * 0.4, y, 0.06 + d.z * 0.4), d.clone().negate());
      let best: number | null = null;
      for (const t of tris) { a.copy(t[0]!); b.copy(t[1]!); c.copy(t[2]!); if (ray.intersectTriangle(a, b, c, false, hit)) { const r = 0.4 - hit.distanceTo(ray.origin); if (r > 0 && (best === null || r > best)) best = r; } }
      return best;
    };
  };
  const SKIN = 1, HAIR = 2, HEAD = 6, GEAR = 9;

  it("the cord lies on the cloth all round, however it's been moved: not in it, not off it", () => {
    let seen = 0;
    for (let s = 0; s < 400 && seen < 24; s++) {
      const w = robed(s, { travellers: true });
      const cord = w.figure.laid?.cord;
      if (!cord || !partsOf(w.figure.parts).some(p => p.startsWith("ghutra"))) continue;
      seen++;
      const parts = partsOf(w.figure.parts).filter(p => /^(ghutra|agal(?!_tail))/.test(p)), f = { ...plain, parts, laid: w.figure.laid };
      const cloth = round(kit, f, x => x === HEAD), gear = round(kit, f, x => x === GEAR);
      let off = 0, n = 0, worst = 0;
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        // (where the cord is at its thickest on this side)
        let r = -1, at = 0;
        for (let y = 1.64; y < 1.72; y += 0.002) { const q = gear(y, a); if (q !== null && q > r) { r = q; at = y; } }
        const c = cloth(at, a);
        expect(r, `${s}: a cord at ${k}`).toBeGreaterThan(0);
        if (c === null) continue;
        off += r - c; n++; worst = Math.max(worst, r - c);
      }
      expect(off / n, `${s} ${w.about!.headway} ${cord}`).toBeGreaterThan(0.002);
      expect(off / n, `${s} ${w.about!.headway} ${cord}`).toBeLessThan(0.016);
      expect(worst, `${s} ${w.about!.headway} ${cord}`).toBeLessThan(0.03);
    }
    expect(seen).toBe(24);
  });

  it("the crown is sewn to what hangs from it: no slits for hair to show through", () => {
    for (const name of ["ghutra", "ghutra_back", "ghutra_side", "ghutra_peak", "ghutra_over", "ghutra_up", "ghutra_cross", "ghutra_wrap"]) for (const l of [0, 1]) {
      const p = kit.piece(name), ix = p.lods[l]!, at = (i: number) => [0, 1, 2].map(c => p.pos[i * 3 + c]!.toFixed(5)).join(), sides = new Map<string, number>(), next = new Map<string, string[]>();
      for (let t = 0; t < ix.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) { const k = [at(ix[t + a]!), at(ix[t + b]!)].sort().join("|"); sides.set(k, (sides.get(k) ?? 0) + 1); }
      for (const [k, n] of sides) if (n === 1) { const [a, b] = k.split("|") as [string, string]; for (const [x, y] of [[a, b], [b, a]] as const) next.set(x, [...(next.get(x) ?? []), y]); }
      // (its own edge, and here and there a flap of a triangle or a few)
      const seen = new Set<string>(), loops: number[] = [];
      for (const s of next.keys()) { if (seen.has(s)) continue; let n = 0; const todo = [s]; seen.add(s); while (todo.length) { n++; for (const w of next.get(todo.pop()!)!) if (!seen.has(w)) { seen.add(w); todo.push(w); } } loops.push(n); }
      loops.sort((a, b) => b - a);
      // (crossed, there's an opening on the crown at the middle level, under the two ends that lie over it)
      expect(loops.filter(n => n > 9 && n < 34), `${name}, level ${l}: ${loops}`).toHaveLength(name === "ghutra_cross" && l === 1 ? 1 : 0);
    }
  });

  it("no skin comes through what's on the head, whoever lays it and however", () => {
    for (const [c, h] of everybody.filter(([c], i) => c === "kuwait" || i % 3 === 0)) for (const seed of [5, 91]) {
      const w = man(c, h, seed).look.wear!, parts = partsOf(w.figure.parts).filter(p => /^(ghutra|gahfiya|neck_)/.test(p) && p !== "gahfiya_rim"), f = { ...plain, parts, laid: w.figure.laid, hair: w.figure.hair };
      const cloth = round(kit, f, x => x === HEAD), bare = round(kit, { ...plain, parts: [] }, x => x === SKIN), own = round(kit, f, x => x === SKIN);
      for (let k = 0; k < 16; k++) for (const y of [1.67, 1.69, 1.71, 1.725]) {
        const a = ((k + 0.31) / 16) * Math.PI * 2, out = cloth(y, a), skin = bare(y, a);
        // (its edge is on the forehead in front, and a cap's all round)
        if (skin === null || y < (h === "cap" || Math.cos(a) > 0.2 ? 1.715 : h === "turban" ? 1.68 : 0)) continue;
        expect(out, `${c} ${h} at ${y}, ${k}`).not.toBeNull();
        expect(out! - skin, `${c} ${h} at ${y}, ${k}`).toBeGreaterThan(0);
        // (nor his hair, painted on the skin and standing off it)
        const head = own(y, a);
        if (head !== null && h !== "cap" && y > 1.7) expect(out! - head, `${c} ${h}, hair at ${y}, ${k}`).toBeGreaterThan(0);
      }
    }
  });

  it("a broad head stays in under it, the other way round too", () => {
    for (const [i, [c, h]] of everybody.filter(([, h]) => h !== "cap" && h !== "turban").entries()) {
      const p = man(c, h, [5, 28, 30, 33][i % 4]!), f = figureOf(p, wearOf(p));
      for (const flip of i % 3 ? [true] : [true, false]) {
        const all = { ...f, laid: { ...f.laid, flip } }, cloth = round(kit, all, x => x === HEAD), own = round(kit, all, x => x === SKIN || x === HAIR);
        for (let k = 0; k < 24; k++) for (const y of [1.6, 1.63, 1.65, 1.67, 1.69, 1.71]) {
          const a = ((k + 0.31) / 24) * Math.PI * 2, out = cloth(y, a), head = own(y, a);
          if (Math.cos(a) < 0.6 && out !== null && head !== null) expect(out - head, `${c} ${h}, flip ${flip}, at ${y}, ${k}`).toBeGreaterThan(0);
        }
      }
    }
  });

  it("the other way round is the same cloth, its left for its right", () => {
    const parts = ["ghutra_side"], a = buildFigure(kit, { ...plain, parts }, 0), b = buildFigure(kit, { ...plain, parts, laid: { flip: true } }, 0);
    const reach = (g: THREE.BufferGeometry) => { const P = g.getAttribute("position"), m = g.getAttribute("aMeta"); let l = 0, r = 0; for (let i = 0; i < P.count; i++) if (m.getX(i) === HEAD && P.getZ(i) > 0.05 && P.getY(i) < 1.3) { if (P.getX(i) > 0) l++; else r++; } return [l, r]; };
    const [al, ar] = reach(a), [bl, br] = reach(b);
    expect(al! > ar!).toBe(!(bl! > br!));
    expect(al).toBe(br);
    // (its arms' bones too: a point on his left shoulder goes with his left arm)
    const names = kit.header.bones, P = b.getAttribute("position"), m = b.getAttribute("aMeta"), bone = b.getAttribute("skinIndex");
    let n = 0;
    for (let i = 0; i < P.count; i++) if (m.getX(i) === HEAD && Math.abs(P.getX(i)) > 0.14) { const name = names[bone.getX(i)]!; if (/_[lr]$/.test(name)) { expect(name.endsWith("_l"), name).toBe(P.getX(i) > 0); n++; } }
    expect(n).toBeGreaterThan(10);
  });

  it("without its collar a robe leaves the neck whole", () => {
    const p = man("uae", "back"), f = figureOf(p, wearOf(p)), g = buildFigure(kit, f, 0), P = g.getAttribute("position"), m = g.getAttribute("aMeta");
    let top = 0;
    for (let i = 0; i < P.count; i++) if (m.getX(i) === 3 && Math.abs(P.getX(i)) < 0.07) top = Math.max(top, P.getY(i));
    const with_ = buildFigure(kit, { ...f, parts: f.parts.filter(n => n !== "neck_ae") }, 0), Q = with_.getAttribute("position"), k = with_.getAttribute("aMeta");
    let was = 0;
    for (let i = 0; i < Q.count; i++) if (k.getX(i) === 3 && Math.abs(Q.getX(i)) < 0.07) was = Math.max(was, Q.getY(i));
    expect(was - top).toBeGreaterThan(0.02);
  });
});
