import { existsSync, readdirSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { describe, expect, it } from "vitest";
import { atMouth, buildFigure, faceTile, FLAG, HER_OLD, mouthOf } from "../src/engine/character/people/build";
import { weaveTile } from "../src/engine/character/people/fabric";
import { letGo, PeopleKit } from "../src/engine/character/people/kit";
import { DRESSES, figureOf, FOLK, kitHas, MIX, mixAt, modest, paintOf, partsOf, personFor, WAYS, wearFor, wearOf, womenShare, type DressName, type Place } from "../src/engine/character/people/look";
import { hairTile, poreTile } from "../src/engine/character/people/skin";
import { standKit } from "../src/engine/character/people/stand";
import { PersonMaterial, shadowOf, SLOTS } from "../src/engine/character/people/material";
import { isDress, PLAYER_WEARS, playerBody, playerStyle, playerWears, PLAYER_SEED } from "../src/engine/character/people/player";
import { forPlayer, type CharacterAssets } from "../src/engine/character/assets";
import { Character } from "../src/engine/character/Character";
import { PART_SHAPES } from "../src/engine/ragdoll/Ragdoll";
import { fromSeed, type BodyParams } from "../src/engine/character/params";
import { readUnrealPack } from "../src/engine/character/unrealPack";
import { driverOf } from "../src/playground/drive/TrafficCabs";
import { decodeBuildings } from "../src/world/real/blocks/decode";
import { landUse, USE, useAt } from "../src/world/real/blocks/landUse";
import { TILE, toWorld } from "../src/world/real/geo";
import { peopleAt } from "../src/world/real/streetPeople";

const dir = "public/assets/characters/", people = `${dir}people/`;
const buf = (f: string) => { const b = readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
await MeshoptDecoder.ready;
const kit = PeopleKit.read(buf(`${people}people.bin`), null);
const lite = PeopleKit.read(buf(`${people}people-lite.bin`), null);
// (as the game does once the kit is here: people wear the newer pieces where it has them)
kitHas(n => kit.wears(n));
const PLACES = Object.keys(MIX) as Place[];
const NAMES = Object.keys(DRESSES) as DressName[];
/** the menu's wardrobe as it comes */
const STYLE = playerStyle();

describe("who people are", () => {
  it("the same seed at the same place is always the same person", () => {
    for (let s = 0; s < 200; s++) {
      const w = { place: PLACES[s % PLACES.length]!, winter: s % 2 === 0 };
      expect(personFor(s, w)).toEqual(personFor(s, w));
    }
    const all = new Set(Array.from({ length: 400 }, (_, s) => JSON.stringify(personFor(s).look.wear)));
    expect(all.size).toBeGreaterThan(395);
  });

  it("the clothes at each kind of place come out as its mix says", () => {
    const N = 6000;
    for (const place of PLACES) {
      const mix = mixAt({ place }), sum = mix.reduce((a, [w]) => a + w, 0);
      const seen = new Map<string, number>();
      for (let s = 0; s < N; s++) { const d = wearFor(s * 31 + 7, { place }).dress; seen.set(d, (seen.get(d) ?? 0) + 1); }
      for (const [w, d] of mix) {
        const p = w / sum, got = (seen.get(d) ?? 0) / N;
        expect(Math.abs(got - p), `${place}: ${d}, ${got} for ${p}`).toBeLessThan(4.5 * Math.sqrt((p * (1 - p)) / N) + 1e-9);
      }
      for (const d of seen.keys()) expect(MIX[place]).toHaveProperty(d);
    }
  });

  it("a street has Kuwaiti dress and everyone else's; the works, workers; joggers are dressed for it", () => {
    const share = (place: Place, test: (d: string) => boolean) => { let k = 0; for (let s = 0; s < 2000; s++) if (test(wearFor(s, { place }).dress)) k++; return k / 2000; };
    const gulf = (d: string) => /dishdasha|bisht|abaya|niqab/.test(d);
    expect(share("street", gulf)).toBeGreaterThan(0.25);
    expect(share("street", gulf)).toBeLessThan(0.45);
    expect(share("souq", gulf)).toBeGreaterThan(share("street", gulf) + 0.15);
    expect(share("works", d => d === "coverall" || d === "hiVis")).toBeGreaterThan(0.4);
    for (let s = 0; s < 100; s++) expect(["sport", "sportF", "sportHijab"]).toContain(wearFor(s, { place: "corniche", jogging: true }).dress);
    for (let s = 0; s < 400; s++) expect(["rider", "sport", "sportF", "sportHijab"]).not.toContain(wearFor(s, { driving: true }).dress);
  });

  it("each car of the traffic has its own driver, the same one every time", () => {
    const who = Array.from({ length: 60 }, (_, uid) => JSON.stringify(driverOf(uid, true).params));
    expect(new Set(who).size).toBeGreaterThan(55);
    for (let uid = 0; uid < 60; uid++) expect(JSON.stringify(driverOf(uid, true).params)).toBe(who[uid]);
    const all = who.map(l => JSON.parse(l) as BodyParams);
    expect(new Set(all.map(p => p.look.wear!.dress)).size).toBeGreaterThan(8);
    expect(new Set(all.map(p => p.sex)).size).toBe(2);
  });

  it("winter brings out the darker dishdashas; no sweaters in summer", () => {
    const light = (c: string) => { const n = parseInt(c.slice(1), 16); return (((n >> 16) & 255) + ((n >> 8) & 255) + (n & 255)) / 765; };
    const dark = (winter: boolean) => {
      let k = 0, n = 0;
      for (let s = 0; s < 3000; s++) { const w = wearFor(s, { winter }); if (/dishdasha/.test(w.dress)) { n++; if (light(w.paint.slots.top!.colour) < 0.75) k++; } }
      return k / n;
    };
    expect(dark(false)).toBe(0);
    expect(dark(true)).toBeGreaterThan(0.25);
    for (let s = 0; s < 2000; s++) expect(wearFor(s, { winter: false }).dress).not.toBe("sweater");
  });

  it("at every kind of place there's variety among the men and among the women, and hardly any women at the works", () => {
    // (a patrol's officers are in uniform, all of them)
    for (const place of PLACES.filter(p => p !== "patrol")) for (const sex of ["male", "female"] as const) for (const winter of [false, true]) {
      const mix = mixAt({ place, sex, winter }), sum = mix.reduce((a, [w]) => a + w, 0);
      expect(mix.filter(([w]) => w > 0).length, `${place}, ${sex}`).toBeGreaterThanOrEqual(4);
      expect(Math.max(...mix.map(([w]) => w)) / sum, `${place}, ${sex}`).toBeLessThan(0.55);
    }
    expect(womenShare({ place: "works" })).toBeLessThan(0.03);
    expect(womenShare({ place: "mosque" })).toBeLessThan(0.15);
    expect(womenShare({ place: "mall" })).toBeGreaterThan(0.35);
  });

  it("at a mosque everyone's modestly dressed; bare hair, shorts, helmets and vests aren't", () => {
    for (let s = 0; s < 3000; s++) expect(modest(personFor(s, { place: "mosque", winter: s % 2 === 0 }))).toBe(true);
    for (const d of ["sport", "hiVis", "coverall", "rider", "sportF", "teeJeansF", "blouse", "dress", "salwar", "saree"] as const) expect(modest(personFor(5, { dress: d })), d).toBe(false);
    for (const d of ["dishdasha", "kameez", "polo", "capTee", "abaya", "niqab", "tunicHijab", "blouseHijab"] as const) expect(modest(personFor(5, { dress: d })), d).toBe(true);
  });

  it("stays the same person as their skin and colours are changed, and wears the colours picked", () => {
    for (const p of [fromSeed(12, "male"), personFor(12, { sex: "male" })]) {
      const was = wearOf(p);
      for (let k = 0; k <= 20; k++) {
        p.look.skin = k / 20;
        p.look.top.color = `#${(k * 12).toString(16).padStart(2, "0")}4020`;
        expect(wearOf(p)).toEqual(was);
      }
      if (p.look.wear) { const s = paintOf(p.look, wearOf(p)).slots; expect((s.top ?? s.over)!.colour).toBe("#f04020"); }
    }
    // a man's clothes don't go on a woman when their sex is changed
    for (const d of NAMES) {
      const p = personFor(9, { dress: d }), other = p.sex === "male" ? "female" : "male";
      p.sex = other;
      const w = wearOf(p);
      expect(DRESSES[w.dress].sex, d).toBe(other);
      for (const n of figureOf(p, w).parts) expect(n, d).not.toMatch(other === "male" ? /_f$/ : /_m$/);
    }
  });

  it("faces, skins and beards stay in range, and only men have beards", () => {
    let beards = 0, men = 0;
    for (let s = 0; s < 3000; s++) {
      const p = personFor(s), w = p.look.wear!;
      // (every way there is to be told apart by, in the kit's order: those it hasn't yet read as nothing; one or two pushed far)
      expect(w.figure.ways).toHaveLength(WAYS.length);
      for (const v of w.figure.ways) expect(Math.abs(v)).toBeLessThanOrEqual(1);
      const [a, b] = FOLK[w.group].skin;
      expect(p.look.skin).toBeGreaterThanOrEqual(a);
      expect(p.look.skin).toBeLessThanOrEqual(b);
      if (p.sex === "female") { expect(w.paint.beard + w.paint.tache).toBe(0); expect(w.figure.beard).toBe(0); }
      else { men++; if (w.paint.beard > 0.8) beards++; }
      // (a photographed face there is: an old woman's is the old man's till the kit has hers)
      const sex = p.sex === "female" ? "f" : "m", tile = faceTile(kit.header.tiles, sex, w.figure.face);
      expect(tile).toEqual(kit.header.tiles[`face_${sex}${w.figure.face}`] ?? kit.header.tiles.face_m2);
      if (w.figure.face === HER_OLD) expect(sex === "f" && p.years! > 56).toBe(true);
      else expect(kit.header.tiles).toHaveProperty(`face_${sex}${w.figure.face}`);
    }
    expect(beards / men).toBeGreaterThan(0.2);
    expect(beards / men).toBeLessThan(0.5);
    expect(kit.header.ways).toEqual(WAYS.slice(0, kit.header.ways.length));
  });

  it("someone made without clothes gets some, always the same", () => {
    const p = fromSeed(12);
    expect(p.look.wear).toBeUndefined();
    expect(wearOf(p)).toEqual(wearOf(fromSeed(12)));
    expect(paintOf(p.look, wearOf(p)).slots.skin).toBeDefined();
  });

  it("the map says who's about", () => {
    const ring = (x: number, z: number, r: number): [number, number][] => [[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]];
    const areas = [{ kind: "residential", ring: ring(500, 500, 400) }, { kind: "mosque", ring: ring(500, 500, 20) }, { kind: "industrial", ring: ring(500, 920, 40) }];
    const at = peopleAt({ nearTiles: () => [{ i: 0, j: 0, areas }], coastAt: x => x }, [{ id: "mubarakiya", name: "Souq Al-Mubarakiya", kind: "heritage", x: 5000, z: 0, foot: [200, 100] }], () => false);
    expect(at(500, 500).place).toBe("mosque");
    expect(at(700, 700).place).toBe("homes");
    expect(at(110, 700).place).toBe("corniche");
    expect(at(500, 920).place).toBe("works");
    expect(at(980, 980).place).toBe("street");
    expect(at(5010, 20).place).toBe("souq");
    expect(at(500, 500).winter).toBe(false);
  });

  it("clothes go by the weather there, not by the date", () => {
    let wet = false;
    const at = peopleAt({ nearTiles: () => [], coastAt: () => 5000 }, [], () => wet);
    expect(at(1, 1).winter).toBe(false);
    wet = true;
    expect(at(1, 1).winter).toBe(true);
  });

  it("the real neighbourhoods are homes and the real workshops' streets works, by what's built there", () => {
    const seen = { villa: 0, homes: 0, shop: 0, works: 0 };
    // Jabriya and Salwa's villas; Shuwaikh Industrial's and Al Rai's workshops (geo.ts: 1 km tiles, east and south of Kuwait City)
    for (const [i, j] of TILES_OF.homes.concat(TILES_OF.works)) {
      const t = decodeBuildings(buf(`public/assets/real/buildings/${i}_${j}.bin`)), u = landUse(t);
      for (const b of t.buildings) {
        if (b.ring.length < 3) continue;
        const x = b.ring.reduce((a, p) => a + p[0], 0) / b.ring.length, z = b.ring.reduce((a, p) => a + p[1], 0) / b.ring.length, is = u ? useAt(u, i, j, x, z) : 0;
        if (b.kind === "villa") { seen.villa++; if (is === USE.homes) seen.homes++; }
        if (b.kind === "workshop" || b.kind === "warehouse") { seen.shop++; if (is === USE.works) seen.works++; }
      }
    }
    expect(seen.villa).toBeGreaterThan(1400);
    expect(seen.homes / seen.villa).toBeGreaterThan(0.9);
    expect(seen.shop).toBeGreaterThan(300);
    expect(seen.works / seen.shop).toBeGreaterThan(0.85);
    // (inland, the world says 150 m from the sea, however far it is: that's no corniche)
    const inland = peopleAt({ nearTiles: () => [], coastAt: () => 150, usedFor: () => "homes" }, []);
    expect(inland(500, 500).place).toBe("homes");
    expect(peopleAt({ nearTiles: () => [], coastAt: () => 150 }, [])(500, 500).place).toBe("street");
    expect(peopleAt({ nearTiles: () => [], coastAt: () => 60, usedFor: () => "homes" }, [])(500, 500).place).toBe("corniche");
    // (not known yet isn't the same as nothing in particular)
    expect(peopleAt({ nearTiles: () => [], coastAt: () => 150, usedFor: () => undefined }, [])(5, 5)).toMatchObject({ place: "street", unsure: true });
    expect(peopleAt({ nearTiles: () => [], coastAt: () => 150, usedFor: () => null }, [])(5, 5).unsure).toBeUndefined();
    // the map's own word goes first; a fuel station's as its neighbourhood is
    const ring: [number, number][] = [[400, 400], [600, 400], [600, 600], [400, 600]];
    const at = peopleAt({ nearTiles: () => [{ i: 0, j: 0, areas: [{ kind: "fuel", ring }] }], coastAt: () => 5000, usedFor: x => (x < 700 ? "homes" : "works") }, []);
    expect(at(500, 500).place).toBe("homes");
    expect(at(800, 500).place).toBe("works");
  });
});

/** the tiles over Jabriya and Salwa, and over Shuwaikh Industrial and Al Rai */
const TILES_OF: Record<"homes" | "works", [number, number][]> = { homes: [], works: [] };
for (const [k, spots] of [["homes", [[29.318, 48.028], [29.296, 48.078]]], ["works", [[29.322, 47.935], [29.317, 47.945], [29.325, 47.945]]]] as const) for (const [lat, lon] of spots) { const [x, z] = toWorld(lat, lon); TILES_OF[k].push([Math.floor(x / TILE), Math.floor(z / TILE)]); }

/** a person in each dress, at a few seeds */
const wearing = (d: DressName, n = 1) => {
  const place = PLACES.find(p => MIX[p][d])!, out = [];
  for (let s = 0; out.length < n && s < 60000; s++) { const w = { place, sex: DRESSES[d].sex, winter: true }; if (wearFor(s, w).dress === d) out.push(personFor(s, w)); }
  return out;
};

describe("the people kit", () => {
  it("has every piece people wear, in both files", () => {
    for (const d of Object.values(DRESSES)) {
      const names = [...d.parts, ...("oneOf" in d ? (d.oneOf as readonly (readonly (readonly [number, readonly string[]])[])[]).flat().flatMap(([, l]) => l) : [])];
      // (a piece may name a newer one first, "new|old": the one worn is there, and a dress is never without a piece it's made of)
      for (const n of names) { const [worn] = partsOf([n]); if (!n.includes("?")) expect(worn, n).toBeTruthy(); if (worn) { expect(kit.wears(worn), n).toBe(true); expect(lite.wears(worn), n).toBe(true); } }
    }
    for (const s of SLOTS) expect(s).toBeTruthy();
    for (let s = 0; s < 3000; s++) for (const n of wearFor(s, { winter: true }).figure.parts) expect(kit.wears(n), n).toBe(true);
  });

  it("every piece is skinned to the game's bones, its weights adding up to 1", async () => {
    const gltf = await new GLTFLoader().parseAsync(buf(`${dir}body-male.glb`), "");
    const names: string[] = [];
    gltf.scene.traverse(o => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh && !names.length) names.push(...m.skeleton.bones.map(b => b.name)); });
    expect(kit.header.bones).toEqual(names);
    for (const k of [kit, lite]) for (const n of k.names) {
      const p = k.piece(n);
      for (let i = 0; i < p.n; i++) {
        let sum = 0;
        for (let c = 0; c < 4; c++) { sum += p.wgt[i * 4 + c]!; if (p.bone[i * 4 + c]! >= names.length) throw new Error(`${n}: no bone ${p.bone[i * 4 + c]}`); }
        if (sum !== 255) throw new Error(`${n}: weights of point ${i} add up to ${sum}`);
      }
      for (const l of p.lods) { expect(l.length % 3).toBe(0); for (const i of l) if (i >= p.n) throw new Error(`${n}: no point ${i}`); }
    }
  });

  it("people keep within their triangles: near, middle, far, and half that on phones", () => {
    for (const d of NAMES) for (const p of wearing(d, 2)) {
      const f = figureOf(p, p.look.wear!);
      const t = [0, 1, 2].map(l => buildFigure(kit, f, l).index!.count / 3);
      expect(t[0], `${d} near`).toBeLessThan(28000); // (hair, a beard and eyebrows grown lock by lock are 6,000 to 10,000 of them: groom.test.ts; a dishdasha's skirt has to bend: 1400 of them are its net; and lids, fingers and a ghutra's folds take some)
      // (a man in a dishdasha, ghutra, agal and sandals is 5,250; his beard 150 to 220 more, his glasses 130; and 30 more of his neck, inside the collar, are drawn since)
      expect(t[1], `${d} middle`).toBeLessThan(5550);
      expect(t[2], `${d} far`).toBeLessThan(1520);
      const far = [0, 1].map(l => buildFigure(lite, f, l).index!.count / 3);
      expect(far[0], `${d} on a phone`).toBeLessThan(7100); // (hair and a beard on a phone: to 2,600)
      expect(far[1], `${d} far on a phone`).toBeLessThan(1520);
    }
  }, 300000);

  it("the files are small enough to download", () => {
    // as they come over the line: GitHub Pages packs the .bin files (gzip), the pictures are packed already
    const size = (f: string) => { const b = readFileSync(people + f); return f.endsWith(".bin") ? gzipSync(b, { level: 6 }).length : b.length; };
    const files = readdirSync(people).filter(f => /\.(bin|webp)$/.test(f)), sum = (l: string[]) => l.reduce((a, f) => a + size(f), 0);
    const half = files.filter(f => /-half\.webp$/.test(f)), whole = files.filter(f => f.endsWith(".webp") && !half.includes(f));
    expect(half).toHaveLength(6);
    expect(whole).toHaveLength(6);
    expect(sum(["people.bin", ...whole]), "a computer").toBeLessThan(5.5e6);
    // (a phone also fetches the player's own clothes, since its kit has nothing for close by)
    expect(sum(["people-lite.bin", "people-own.bin", ...half]), "a phone").toBeLessThan(1.6e6);
    // (what fewer wear, fetched in the background once the game's running: till then something like it stands in)
    expect(sum(["people-lite-more.bin"]), "a phone, later").toBeLessThan(0.16e6);
    // (and once, if he changes into something else)
    // (each of a headcloth's three other ways keeps how it lies over a lifted arm, 6 kB of it)
    // (and shirts' and polos' collars are cloth folded over since, 4 kB more than there was room for)
    expect(sum(["people-own-more.bin"])).toBeLessThan(0.525e6);
  });

  it("a computer's larger picture of the clothes: each garment in a place of its own, and nothing else of it changed", () => {
    const large = PeopleKit.read(buf(`${people}people.bin`), null, true), { from, size, edge, at } = kit.header.fine!, places = Object.entries(at);
    expect(large.cloth).toEqual(size);
    expect(kit.cloth).toEqual(from);
    // (none over another, nor over the edge that goes on round it)
    for (const [n, [, , , , x, y, w, h]] of places) {
      expect(x! >= edge && y! >= edge && x! + w! + edge <= size[0] && y! + h! + edge <= size[1], n).toBe(true);
      for (const [o, [, , , , a, b, c, d]] of places) if (o < n) expect(x! >= a! + c! + edge || a! >= x! + w! + edge || y! >= b! + d! + edge || b! >= y! + h! + edge, `${n} and ${o}`).toBe(true);
    }
    for (const n of kit.names) {
      const a = kit.piece(n), b = large.piece(n), t = a.tile && at[a.tile];
      if (a.own) { expect(b.uv, n).toEqual(a.uv); continue; }
      expect(t, n).toBeTruthy();
      expect(b.n).toBe(a.n);
      const [ax, ay, aw, ah, bx, by, bw, bh] = t as number[];
      let off = 0;
      for (let i = 0; i < a.uv.length; i += 2) {
        off = Math.max(off, Math.abs((b.uv[i]! / 65535 * size[0] - bx!) / bw! - (a.uv[i]! / 65535 * from[0] - ax!) / aw!), Math.abs((b.uv[i + 1]! / 65535 * size[1] - by!) / bh! - (a.uv[i + 1]! / 65535 * from[1] - ay!) / ah!));
      }
      // (a tenth of a texel of a garment a few hundred wide)
      expect(off, n).toBeLessThan(0.0025);
    }
  });

  it("every garment's picture in full is there to be fetched, small, and as large as its place", () => {
    const { at, edge } = kit.header.fine!, files = readdirSync(`${people}fine`);
    expect(files.sort()).toEqual(Object.keys(at).filter(n => at[n]![8]).map(n => `${n}.webp`).sort());
    let all = 0;
    for (const f of files) {
      const b = readFileSync(`${people}fine/${f}`), [, , , , , , w, h, planes] = at[f.slice(0, -5)]!;
      // (a webp of one lossy picture: its size stands 14 bits each, after the start code)
      const s = b.indexOf(Buffer.from([0x9d, 0x01, 0x2a]));
      expect([b.readUInt16LE(s + 3) & 0x3fff, b.readUInt16LE(s + 5) & 0x3fff], f).toEqual([w! + 2 * edge, (h! + 2 * edge) * planes!]);
      expect(b.length, f).toBeLessThan(0.15e6);
      all += b.length;
    }
    expect(all).toBeLessThan(3.2e6);
  });

  it("a phone's own kit for the player has all the wardrobe can give him, whole, and what he comes in without waiting", () => {
    const own = PeopleKit.read(buf(`${people}people-own.bin`), null), come = playerBody(playerWears(""), PLAYER_SEED, false, STYLE);
    expect(figureOf(come, wearOf(come)).parts.filter(n => !own.wears(n))).toEqual([]);
    const few = own.names.length;
    own.join(buf(`${people}people-own-more.bin`));
    expect(own.names.length).toBeGreaterThan(few);
    const asked = new Set<string>();
    for (const wears of ["dishdasha", "dishdashaShemagh", "dishdashaCap", "dishdashaBare", "shirt", "polo", "teeJeans", "office", "suit", "sweater", "sport"] as const)
      for (const drape of ["classic", "back", "over", "peak"] as const) for (const set of [0, 1, 2, 3, 4, 5]) for (const shoes of ["own", "sandals", "shoes", "trainers"] as const)
        for (const [beard, eyewear] of [["trimmed", "none"], ["full", "glasses"], ["tache", "shades"], ["goatee", "none"], ["none", "none"]] as const) {
          const p = playerBody(wears, PLAYER_SEED, false, { ...STYLE, drape, set, shoes, beard, eyewear });
          for (const n of figureOf(p, wearOf(p)).parts) if (kit.has(n)) asked.add(n);
        }
    expect([...asked].filter(n => !own.has(n))).toEqual([]);
    // the same as the whole kit has: every level of every piece, and the person they make
    for (const n of own.names) expect(own.piece(n).lods.map(l => l.length), n).toEqual(kit.piece(n).lods.map(l => l.length));
    const a = buildFigure(own, figureOf(come, wearOf(come)), 0), b = buildFigure(kit, figureOf(come, wearOf(come)), 0), box = (g: THREE.BufferGeometry) => new THREE.Box3().setFromBufferAttribute(g.getAttribute("position") as THREE.BufferAttribute);
    expect(a.index!.count).toBe(b.index!.count);
    expect(box(a).min.distanceTo(box(b).min)).toBeLessThan(1e-3);
    expect(box(a).max.distanceTo(box(b).max)).toBeLessThan(1e-3);
  });

  it("on a phone the player is made of his own kit, at every distance the camera has, and everyone else of the light one", async () => {
    const gltf = await new GLTFLoader().parseAsync(buf(`${dir}body-male.glb`), ""), blank = new THREE.Texture(), pictures = { colour: blank, normal: blank, mask: blank };
    const light = PeopleKit.read(buf(`${people}people-lite.bin`), pictures), own = PeopleKit.read(buf(`${people}people-own.bin`), pictures);
    const body = { sex: "male" as const, scene: gltf.scene, height: 1.8, marks: { neckY: 1.5, neckZ: 0, waistY: 1, kneeY: 0.5, ankleY: 0.1, armX: 0.2, elbowX: 0.45, wristX: 0.7 } };
    const phone: CharacterAssets = {
      bodies: { male: body, female: { ...body, sex: "female" } }, mannequin: null, clips: new Map(), more: Promise.resolve(), waiting: new Set(),
      people: { kit: light, own, finest: 0, m: standKit(light, "m", gltf.scene), f: standKit(light, "f", gltf.scene) },
    };
    const triangles = (c: Character) => { let n = 0; c.root.traverse(o => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh && m.visible && m.layers.isEnabled(0)) n = Math.max(n, (m.geometry.index?.count ?? 0) / 3); }); return n; };
    const p = playerBody(playerWears(""), PLAYER_SEED, false, STYLE), me = new Character(forPlayer(phone), p), theirs = new Character(phone, p);
    me.finest = 0;
    for (const c of [me, theirs]) c.showDetail(0);
    expect(forPlayer(phone).people!.kit).toBe(own);
    expect(triangles(me)).toBeGreaterThan(12000);
    expect(triangles(theirs)).toBeLessThan(7100); // (his beard's locks: the most a phone draws of anybody)
    phone.people!.own = null;
    expect(forPlayer(phone).people!.kit).toBe(light);
  });

  it("everything made from someone's work is credited", () => {
    const text = readFileSync(`${people}CREDITS.md`, "utf8"), assets = readFileSync("ASSETS.md", "utf8");
    expect(existsSync(`${people}CREDITS.md`)).toBe(true);
    expect(assets).toContain("characters/people/");
    const by = new Set(kit.header.parts.map(p => p.by).filter((b): b is string => !!b));
    expect(by.size).toBeGreaterThan(6); // (the cap, the helmet and the glasses are modelled here now: eight makers are left)
    for (const b of by) expect(text.toLowerCase(), b).toContain(b.toLowerCase());
    // the README names whoever has to be named, and each of their pieces has a link of its own
    const readme = readFileSync("README.md", "utf8"), rows = text.split("## CC BY")[1]!.split("\n").filter(l => /\| CC BY/.test(l));
    expect(rows).toHaveLength(12);
    for (const l of rows) {
      const [, , who, , where] = l.split("|").map(c => c.trim());
      expect(readme, who).toContain(who);
      expect(where, l).toMatch(/sketchfab\.com\/3d-models\/|makehumancommunity\.org\/node\/\d+/);
    }
    // the pieces nobody is named for are the ones made here
    const own = kit.header.parts.filter(p => !p.by).map(p => p.name);
    for (const n of own) expect(n).toMatch(/dishdasha|abaya|kameez|shalwar|dupatta|saree|dress|trousers|shorts|niqab|underscarf|gahfiya|vest|hardhat|ghutra|agal|sandals|hijab_a|helmet|cap_|glasses|shades|watch|ring_|lanyard|crossbag|backpack|toolbelt|phone|handbag|shoulderbag|pen_|hood_|belt_|blouse_f_long|skirt_|bisht|shayla|hijab_c|kurta_|neck_|collar_sa|tie_m/);
    // and nothing but CC0 and CC BY ships, each under its own heading
    const [free, named] = text.split("## CC BY");
    for (const p of kit.header.parts) if (p.by) {
      expect(["CC0", "CC BY"], p.name).toContain(p.licence);
      expect((p.licence === "CC0" ? free! : named!).toLowerCase(), p.name).toContain(p.by.toLowerCase());
    }
  });
});

describe("sandals", () => {
  it("leave the toes bare, and the foot stands on the sole, not through it", () => {
    for (const k of [kit, lite]) {
      const g = buildFigure(k, { sex: "m", face: 0, ways: [], heavy: 0, thin: 0, muscle: 0, hair: 0, beard: 0, tache: 0, parts: ["skin_m", "sandals_m"] }, 0), P = g.attributes.position!, meta = g.attributes.aMeta!, ix = g.index!;
      let skinEnds = -9, soleEnds = -9, skinLow = 9, soleLow = 9;
      for (let i = 0; i < ix.count; i++) {
        const v = ix.getX(i), y = P.getY(v), z = P.getZ(v), slot = meta.getX(v);
        if (y > 0.05 || (slot !== 1 && slot !== 5)) continue;
        if (slot === 1) { skinEnds = Math.max(skinEnds, z); skinLow = Math.min(skinLow, y); } else { soleEnds = Math.max(soleEnds, z); soleLow = Math.min(soleLow, y); }
      }
      expect(soleEnds - skinEnds).toBeGreaterThan(0);
      expect(soleEnds - skinEnds).toBeLessThan(0.03);
      expect(skinLow - soleLow).toBeGreaterThan(0.008);
    }
  });
});

describe("the face", () => {
  it("no scarf takes a bite out of the lips, near or far, on a computer or a phone", () => {
    for (const k of [kit, lite]) for (const [sex, scarves] of [["f", ["hijab_a", "underscarf", "hijab_b"]], ["m", ["ghutra"]]] as const) for (let level = 0; level < k.levels; level++) {
      const none = { sex, face: 0, ways: [], heavy: 0, thin: 0, muscle: 0, hair: 0, beard: 0, tache: 0 };
      const mouth = mouthOf(k.piece(`eyes_${sex}`)), skin = k.piece(`skin_${sex}`);
      let points = 0;
      for (const i of skin.lods[level]!) points = Math.max(points, i + 1);
      const of = (parts: string[]) => {
        const g = buildFigure(k, { ...none, parts }, level), ix = g.index!, out: string[] = [], P = g.attributes.position!;
        // (the skin's points come first, in the order they're in the file)
        for (let i = 0; i < ix.count; i += 3) {
          const t = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)];
          if (t.every(v => v < points && atMouth(skin, v, mouth))) out.push(t.map(v => `${v}:${P.getX(v).toFixed(5)},${P.getY(v).toFixed(5)},${P.getZ(v).toFixed(5)}`).join(" "));
        }
        return out;
      };
      const bare = of([]);
      expect(bare.length).toBeGreaterThan(level === k.levels - 1 ? 3 : 20);
      for (const s of scarves) expect(of([s]), `${s}, level ${level}`).toEqual(bare);
    }
  });

  it("the dishdasha has an upright collar, close round the neck; a niqab leaves only the eyes", () => {
    /** how far a ray from outside, in towards the middle of the neck or head at a height, goes before it meets a piece: its distance from the middle, m */
    const out = (piece: string, y: number, a: number, z0: number): number | null => {
      const p = kit.piece(piece), ix = p.lods[0]!, v = (i: number) => new THREE.Vector3(p.pos[i * 3]!, p.pos[i * 3 + 1]!, p.pos[i * 3 + 2]!);
      const d = new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), ray = new THREE.Ray(new THREE.Vector3(d.x * 0.4, y, z0 + d.z * 0.4), d.clone().negate()), hit = new THREE.Vector3();
      let best: number | null = null;
      for (let i = 0; i < ix.length; i += 3) if (ray.intersectTriangle(v(ix[i]!), v(ix[i + 1]!), v(ix[i + 2]!), false, hit)) { const r = 0.4 - hit.distanceTo(ray.origin); if (r > 0 && (best === null || r > best)) best = r; }
      return best;
    };
    for (const piece of ["dishdasha", "kameez_m"]) {
      const p = kit.piece(piece);
      // the edge highest up at the nape and at the throat (the body resting: arms out, standing straight)
      const neck = new THREE.Vector3(0, 0, 0);
      let n = 0, top = 0;
      for (let i = 0; i < p.n; i++) top = Math.max(top, p.pos[i * 3 + 1]!);
      for (let i = 0; i < p.n; i++) if (p.pos[i * 3 + 1]! > top - 0.035) { neck.x += p.pos[i * 3]!; neck.z += p.pos[i * 3 + 2]!; n++; }
      neck.divideScalar(n);
      let off = 0, at = 0;
      for (let k = 0; k < 16; k++) for (const down of [0.022, 0.034]) {
        const a = (k / 16) * Math.PI * 2, cloth = out(piece, top - down, a, neck.z), skin = out("skin_m", top - down, a, neck.z);
        if (cloth === null || skin === null || Math.abs(Math.sin(a / 2)) < 0.6) continue; // (in front it's lower, under the jaw)
        at++;
        off += cloth - skin;
        expect(cloth - skin, `${piece} at ${((a * 180) / Math.PI).toFixed(0)}°, ${down} down`).toBeLessThan(0.02);
      }
      expect(at, piece).toBeGreaterThan(8);
      expect(off / at, piece).toBeLessThan(0.012);
    }
    // the forehead over a niqab's brows is covered, the eyes aren't
    const eyes = kit.piece("eyes_f");
    const y = mouthOf(eyes) + 0.058;
    for (const a of [-0.5, 0, 0.5]) {
      expect(out("niqab", y + 0.045, a, 0.03), "forehead").toBeGreaterThan(out("skin_f", y + 0.045, a, 0.03)!);
      expect(out("niqab", y - 0.05, a, 0.03), "mouth").toBeGreaterThan(out("skin_f", y - 0.05, a, 0.03)!);
      expect(out("niqab", y, a, 0.03), "eyes").toBeNull();
    }
  });

  it("the eyes have no light of their own", () => {
    const blank = new THREE.Texture(), full = PeopleKit.read(buf(`${people}people.bin`), { colour: blank, normal: blank, mask: blank });
    const s = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader };
    new PersonMaterial(full).onBeforeCompile(s as never, null as never);
    expect(s.fragmentShader).not.toMatch(/totalEmissiveRadiance\s*\+=/);
  });

  it("the eyes sit inside their lids, whoever's face it is", () => {
    // from the middle of each eye outwards: the skin is met further out than the eye is, or not at all (the opening)
    for (let seed = 0; seed < 24; seed++) {
      const p = personFor(seed), f = figureOf(p, wearOf(p)), g = buildFigure(kit, { ...f, parts: [] }, 0);
      const pos = g.attributes.position!, meta = g.attributes.aMeta!, mime = g.attributes.aMime!, ix = g.index!, at = (i: number) => new THREE.Vector3().fromBufferAttribute(pos as THREE.BufferAttribute, i);
      // (the same piece holds the teeth and the inside of the mouth: the eyeballs are what turns with a look)
      const eyes: THREE.Vector3[] = [];
      for (let i = 0; i < pos.count; i++) if (meta.getX(i) === SLOTS.indexOf("raw") && mime.getW(i) > 0.5) eyes.push(at(i));
      for (const side of [1, -1]) {
        const mine = eyes.filter(e => e.x * side > 0), mid = new THREE.Box3().setFromPoints(mine).getCenter(new THREE.Vector3());
        const skin: THREE.Triangle[] = [];
        for (let i = 0; i < ix.count; i += 3) {
          const [a, b, c] = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)];
          if (meta.getX(a) !== SLOTS.indexOf("skin")) continue;
          const t = new THREE.Triangle(at(a), at(b), at(c));
          if (t.a.distanceTo(mid) < 0.03) skin.push(t);
        }
        let through = 0;
        const ray = new THREE.Ray(mid), hit = new THREE.Vector3();
        for (const e of mine) {
          if (e.z < mid.z) continue;
          ray.direction.copy(e).sub(mid).normalize();
          // (the first skin met: a lid folds back over itself)
          const first = Math.min(...skin.map(t => (ray.intersectTriangle(t.a, t.b, t.c, false, hit) ? hit.distanceTo(mid) : Infinity)));
          if (first < e.distanceTo(mid) - 0.0004) through++;
        }
        expect(through, `seed ${seed}`).toBeLessThanOrEqual(3);
      }
    }
  });

  it("skin and hair close to: neither darkens what it's on, and a share of hair is that share", () => {
    const pores = poreTile(), hairs = hairTile(), n = pores.length / 4;
    for (const t of [pores, hairs]) for (const c of [0, 1]) { let m = 0; for (let i = 0; i < n; i++) m += t[i * 4 + c]! / n; expect(Math.abs(m - 127.5)).toBeLessThan(3); }
    for (const share of [0.1, 0.5, 0.9]) { let k = 0; for (let i = 0; i < n; i++) if (hairs[i * 4 + 2]! / 255 > 1 - share) k++; expect(Math.abs(k / n - share)).toBeLessThan(0.02); }
  });

  it("faces, hands and eyes have a picture of their own, and each face its place in it", () => {
    const { tiles, skin } = kit.header;
    for (const t of ["eyes", ...["m", "f"].flatMap(s => [0, 1, 2, 3].map(i => `face_${s}${i}`))]) {
      const [x, y, w, h] = tiles[t]!;
      expect(Math.min(x, y)).toBeGreaterThanOrEqual(0);
      expect(Math.max(x + w, y + h)).toBeLessThanOrEqual(1);
      expect(w * skin[0]).toBeGreaterThanOrEqual(t === "eyes" ? 200 : 440);
      expect(h * skin[1]).toBeGreaterThanOrEqual(t === "eyes" ? 200 : 700);
    }
  });

  it("a picture's own copy is let go once it's uploaded", () => {
    let closed = 0;
    const t = new THREE.Texture({ close: () => { closed++; } } as never);
    letGo(t);
    expect(closed).toBe(1);
    expect(t.image).toBeNull();
    letGo(t);
  });
});

describe("the player's own body", async () => {
  const gltf = await new GLTFLoader().parseAsync(buf(`${dir}body-male.glb`), "");
  const blank = new THREE.Texture(), full = PeopleKit.read(buf(`${people}people.bin`), { colour: blank, normal: blank, mask: blank });
  const body = { sex: "male" as const, scene: gltf.scene, height: 1.8, marks: { neckY: 1.5, neckZ: 0, waistY: 1, kneeY: 0.5, ankleY: 0.1, armX: 0.2, elbowX: 0.45, wristX: 0.7 } };
  const world = (here: boolean): CharacterAssets => ({
    bodies: { male: body, female: { ...body, sex: "female" } }, mannequin: { ...body, material: new THREE.MeshStandardMaterial() }, clips: new Map(), more: Promise.resolve(), waiting: new Set(),
    people: here ? { kit: full, finest: 0, m: standKit(full, "m", gltf.scene), f: standKit(full, "f", gltf.scene) } : null,
  });

  it("the ghutra hangs in a point to the middle of the back, higher at the sides", () => {
    for (const k of [kit, lite]) {
      const p = k.piece("ghutra"), low = (from: number, to: number) => { let y = 9; for (let i = 0; i < p.n; i++) { const x = Math.abs(p.pos[i * 3]!); if (p.pos[i * 3 + 2]! < -0.04 && x >= from && x < to) y = Math.min(y, p.pos[i * 3 + 1]!); } return y; };
      expect(low(0, 0.05)).toBeGreaterThan(1.02);
      expect(low(0, 0.05)).toBeLessThan(1.2);
      expect(low(0.13, 0.19)).toBeGreaterThan(low(0, 0.05) + 0.06);
    }
  });

  it("legs in a robe are slimmer than the cloth hangs, but whole at the ankle", () => {
    const none = { sex: "m" as const, face: 0, ways: [], heavy: 0, thin: 0, muscle: 0, hair: 0, beard: 0, tache: 0 };
    const calf = (parts: string[], from: number, to: number) => {
      const g = buildFigure(kit, { ...none, parts }, 0), P = g.attributes.position!, skin = kit.piece("skin_m"), n = Math.max(...skin.lods[0]!) + 1;
      let sum = 0, m = 0;
      for (let i = 0; i < n; i++) { const y = skin.pos[i * 3 + 1]!; if (y < from || y > to) continue; sum += Math.hypot(P.getX(i) - skin.pos[i * 3]!, P.getY(i) - y, P.getZ(i) - skin.pos[i * 3 + 2]!); m++; }
      expect(m).toBeGreaterThan(5);
      return sum / m;
    };
    const bare = calf([], 0.24, 0.3), robed = calf(["dishdasha"], 0.24, 0.3);
    expect(robed - bare).toBeGreaterThan(0.018);
    expect(robed - bare).toBeLessThan(0.035);
    expect(calf(["dishdasha"], 0.05, 0.11) - calf([], 0.05, 0.11)).toBeLessThan(0.008);
  });

  it("wears a dishdasha and ghutra unless asked otherwise, and can be the mannequin or anyone in any of the dresses", () => {
    expect(PLAYER_WEARS).toBe("dishdasha");
    expect(playerWears("")).toBe("dishdasha");
    expect(playerWears("?player=mannequin")).toBe("mannequin");
    const me = playerBody(playerWears(""), PLAYER_SEED, true).look.wear!;
    expect(me.dress).toBe("dishdasha");
    expect(me.figure.parts.filter(p => /ghutra|agal/.test(p)).length).toBeGreaterThan(0);
    expect(me.figure.parts.some(p => /glasses|shades/.test(p))).toBe(false);
    expect(playerWears("?player=abaya&x=1")).toBe("abaya");
    expect(playerWears("?player=toString")).toBe("dishdasha");
    expect(isDress("suit")).toBe(true);
    expect(playerBody("mannequin", 7, true)).toMatchObject({ mannequin: true, sex: "male", height: 180, weight: 0 });
    for (const d of NAMES) {
      const p = playerBody(d, 7, true);
      expect(p.mannequin).toBeUndefined();
      expect(p.look.wear!.dress).toBe(d);
      expect(p.sex).toBe(DRESSES[d].sex);
      expect(p).toEqual(playerBody(d, 7, true));
    }
  });

  it("in any dress has the limbs of a body, for the physics: a robe's skirt isn't a leg", () => {
    const assets = world(true), plain = new Character(assets, playerBody("sport", 7, true)).partRadii(PART_SHAPES);
    for (const d of NAMES) {
      const c = new Character(assets, playerBody(d, 7, true));
      c.showDetail(0);
      expect(c.bone("pelvis"), d).toBeDefined();
      const r = c.partRadii(PART_SHAPES);
      for (const [part, v] of r) {
        expect(Number.isFinite(v) && v > 0.015, `${d} ${part}`).toBe(true);
        expect(v, `${d} ${part}`).toBeLessThan((plain.get(part) ?? 0.1) * 1.6 + 0.03);
      }
    }
  });

  it("changes when the kit comes late, by way of whoever holds its bones", () => {
    const assets = world(false), c = new Character(assets, playerBody("dishdasha", 7, true)), other = new Character(assets, personFor(3));
    const was = c.bone("Head"), theirs = other.bone("Head");
    // (and somebody dressed before anyone knew which pieces there are is dressed again from those there are)
    kitHas(null);
    const early = Array.from({ length: 40 }, (_, i) => new Character(assets, personFor(i * 7919 + 1, { place: "souq", hour: 17 })));
    expect(early.every(o => o.params.look.wear!.early)).toBe(true);
    kitHas(n => kit.wears(n));
    let told = 0;
    c.whenKitCame = () => { told++; c.apply(c.params); };
    assets.people = world(true).people;
    for (const tell of assets.waiting) tell();
    expect(told).toBe(1);
    expect(c.bone("Head")).not.toBe(was);
    expect(other.bone("Head")).not.toBe(theirs);
    expect(c.params.look.wear!.dress).toBe("dishdasha");
    early.forEach((o, i) => expect(o.params.look).toEqual(personFor(i * 7919 + 1, { place: "souq", hour: 17 }).look));
  });
});

describe("how they are drawn", () => {
  it("three.js's shader still has every line this one changes", () => {
    const blank = new THREE.Texture(), full = PeopleKit.read(buf(`${people}people.bin`), { colour: blank, normal: blank, mask: blank });
    const s = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader };
    new PersonMaterial(full).onBeforeCompile(s as never, null as never);
    expect(s.vertexShader.match(/centroid varying vec3 (vViewPosition|vNormal|vRest)/g)).toHaveLength(3);
    expect(s.fragmentShader.match(/centroid varying vec3 (vViewPosition|vNormal|vRest)/g)).toHaveLength(3);
    expect(s.fragmentShader).toContain("float faceDirection = ! gl_FrontFacing && dot(");
    expect(s.fragmentShader).toContain("vDirectionalShadowCoord[ i ] + directionalShadowMatrix[ i ]");
    expect(s.fragmentShader).toMatch(/getDirectionalLightInfo\( directionalLight, directLight \);\s+sunFace = [^;]+;\s+directLight\.color \*= uSun \* \( 0\.67 \+ 0\.33 \* shadeOpen \) \* smoothstep/);
    expect(s.fragmentShader).not.toContain("#include <map_fragment>");
    expect(s.vertexShader).toContain("mix(pr, pl, k)");
    const d = { uniforms: {}, vertexShader: THREE.ShaderLib.depth.vertexShader, fragmentShader: "" };
    shadowOf(full).onBeforeCompile(d as never, null as never);
    expect(d.vertexShader).toContain("mix(pr, pl, k)");
    expect(shadowOf(full)).toBe(shadowOf(full));
  });
});

describe("the dishdasha's cloth", async () => {
  const { size, bright } = kit.header.robe!;
  const robe = kit.piece("dishdasha"), small = lite.piece("dishdasha");
  /** where a point is in the picture, texels */
  const at = (p: typeof robe, i: number) => [(p.uv[i * 2]! / 65535) * size[0], (p.uv[i * 2 + 1]! / 65535) * size[1]] as const;
  const V = (p: typeof robe, i: number) => new THREE.Vector3(p.pos[i * 3]!, p.pos[i * 3 + 1]!, p.pos[i * 3 + 2]!);
  /** twice a triangle's area in the picture, more than 0 one way round and less the other */
  const turn = (p: typeof robe, t: readonly number[]) => { const [a, b, c] = t.map(i => at(p, i)); return (b![0] - a![0]) * (c![1] - a![1]) - (b![1] - a![1]) * (c![0] - a![0]); };
  const threes = (l: ArrayLike<number>) => Array.from({ length: l.length / 3 }, (_, k) => [l[k * 3]!, l[k * 3 + 1]!, l[k * 3 + 2]!] as const);
  /** the front's and the back's skirts, from the hips to the hem, as rows of points across (by where they are in the picture) */
  const nets = (() => {
    const rows = new Map<number, Map<number, number>>();
    for (let i = 0; i < robe.n; i++) { const [x, y] = at(robe, i), k = Math.round(y); if (x < size[0] * 0.768) (rows.get(k) ?? rows.set(k, new Map()).get(k)!).set(Math.round(x), i); }
    const whole = [...rows].filter(([, r]) => r.size >= 34).sort(([a], [b]) => a - b);
    // (below the hem is what is turned in: the next rows, a few texels on)
    const hem = whole.findIndex(([y], k) => k > 0 && y - whole[k - 1]![0] < 20);
    return whole.slice(hem - 23, hem).map(([y, r]) => ({ y, points: [...r].sort(([a], [b]) => a - b).map(([, i]) => i) }));
  })();
  const { default: sharp } = await import("sharp");
  const picture = async (f: string) => { const { data, info } = await sharp(`${people}${f}`).raw().toBuffer({ resolveWithObject: true }); return { ...info, at: (plane: number, x: number, y: number) => {
    // (between the four nearest, as the shader reads it)
    const w = info.width, h = info.height / 3, fx = Math.min(w - 1.001, Math.max(0, x * w - 0.5)), fy = Math.min(h - 1.001, Math.max(0, y * h - 0.5)), i = Math.floor(fx), j = Math.floor(fy), v = (a: number, b: number) => data[((plane * h + b) * w + a) * info.channels]! / 255;
    return (v(i, j) * (1 - fx + i) + v(i + 1, j) * (fx - i)) * (1 - fy + j) + (v(i, j + 1) * (1 - fx + i) + v(i + 1, j + 1) * (fx - i)) * (fy - j);
  } }; };
  const near = await picture("robe.webp"), half = await picture("robe-half.webp");

  it("has a picture of its own, under a millimetre a texel, and half that on a phone", () => {
    expect([robe.own, small.own]).toEqual([1, 1]);
    // (and the skin and the eyes theirs; everything else shares the clothes')
    for (const n of kit.names) if (n !== "dishdasha" && !/^(hair|beard)_/.test(n)) expect(kit.piece(n).own, n).toBe(/^(skin|eyes)_/.test(n) ? 2 : 0);
    expect([near.width, near.height]).toEqual([size[0], size[1] * 3]);
    expect([half.width, half.height]).toEqual([size[0] / 2, (size[1] * 3) / 2]);
    // (weave: hundredths of a millimetre a texel is)
    expect(robe.weave / 50).toBeLessThan(1);
    expect(bright).toBeGreaterThan(0.7);
  });

  it("every part of it is drawn at one scale, the grain of the cloth down the body and along the sleeve", () => {
    for (const p of [robe, small]) {
      const across: number[] = [], down: number[] = [];
      for (const t of threes(p.lods[0]!)) {
        const [a, b, c] = t.map(i => at(p, i)), [A, B, C] = t.map(i => V(p, i));
        // (cloth turned in at the hem and cuffs is out of sight)
        if (Math.abs(turn(p, t)) < 12) continue;
        const d = turn(p, t), e = B!.clone().sub(A!), f = C!.clone().sub(A!);
        const x = e.clone().multiplyScalar((c![1] - a![1]) / d).addScaledVector(f, -(b![1] - a![1]) / d), y = e.clone().multiplyScalar(-(c![0] - a![0]) / d).addScaledVector(f, (b![0] - a![0]) / d);
        for (let k = 0; k < Math.abs(d) / 40; k++) { across.push(x.length() * 1000); down.push(y.length() * 1000); }
      }
      // (as the body rests in the file, arms out: the cloth is a little pulled at the shoulders there, and where a
      // fold is finer than the mesh the mesh cuts it short)
      const mm = robe.weave / 50;
      for (const [name, l] of [["across", across], ["down", down]] as const) {
        l.sort((a, b) => a - b);
        const q = (k: number) => l[Math.floor(k * (l.length - 1))]! / mm;
        expect(q(0.5), name).toBeGreaterThan(0.94);
        expect(q(0.5), name).toBeLessThan(1.06);
        expect(q(0.12), name).toBeGreaterThan(0.8);
        expect(q(0.88), name).toBeLessThan(1.2);
      }
    }
    // and what's sewn together is as long on the one side as on the other, whichever parts of the picture they are
    // (but for the sleeves, gathered into their cuffs: an eighth of them)
    const key = (i: number) => [0, 1, 2].map(c => Math.round(robe.pos[i * 3 + c]! * 20000)).join(), edges = new Map<string, number[]>();
    for (const t of threes(robe.lods[0]!)) for (let k = 0; k < 3; k++) { const [a, b] = [t[k]!, t[(k + 1) % 3]!], at2 = [at(robe, a), at(robe, b)], e = [key(a), key(b)].sort().join("|"); (edges.get(e) ?? edges.set(e, []).get(e)!).push(Math.hypot(at2[0]![0] - at2[1]![0], at2[0]![1] - at2[1]![1]), at2[0]![0] + at2[1]![0]); }
    let sewn = 0, off = 0;
    for (const l of edges.values()) if (l.length === 4 && Math.abs(l[1]! - l[3]!) > 2 && l[0]! > 8) { sewn++; if (Math.abs(l[0]! / l[2]! - 1) > 0.12) off++; }
    expect(sewn).toBeGreaterThan(100);
    expect(off / sewn).toBeLessThan(0.15);
  });

  it("no part of it is drawn mirrored, and none over another", () => {
    // (thinned to its last few hundred, one sliver of the collar may be)
    for (const p of [robe, small]) p.lods.forEach((l, k) => expect(threes(l).filter(t => turn(p, t) > 0.5).length, `level ${k}`).toBeLessThanOrEqual(k === p.lods.length - 1 ? 1 : 0));
    const step = 5, w = Math.ceil(size[0] / step), taken = new Uint8Array(w * Math.ceil(size[1] / step));
    let twice = 0, all = 0;
    for (const t of threes(robe.lods[0]!)) {
      const [a, b, c] = t.map(i => at(robe, i)), d = turn(robe, t);
      if (Math.abs(d) < 12) continue;
      for (let y = Math.ceil(Math.min(a![1], b![1], c![1]) / step); y * step < Math.max(a![1], b![1], c![1]); y++) for (let x = Math.ceil(Math.min(a![0], b![0], c![0]) / step); x * step < Math.max(a![0], b![0], c![0]); x++) {
        const P = [x * step + 0.37, y * step + 0.41] as const, side = (p: readonly [number, number], q: readonly [number, number]) => ((q[0] - p[0]) * (P[1] - p[1]) - (q[1] - p[1]) * (P[0] - p[0])) / d;
        if (side(a!, b!) <= 0.001 || side(b!, c!) <= 0.001 || side(c!, a!) <= 0.001) continue;
        all++;
        if (taken[y * w + x]++) twice++;
      }
    }
    expect(all).toBeGreaterThan(60000);
    expect(twice / all).toBeLessThan(0.001);
  });

  it("where two parts are sewn together the light and the folds go on across the seam", () => {
    // the places that are in the picture more than once
    const here = new Map<string, number[]>();
    for (let i = 0; i < robe.n; i++) { const v = V(robe, i), k = [v.x, v.y, v.z].map(c => Math.round(c * 20000)).join(); (here.get(k) ?? here.set(k, []).get(k)!).push(i); }
    let seams = 0, creased = 0, shade = 0;
    // (a point's own cloth: a little in from the seam, where neither its stitches nor the crease of it are)
    const inward = new Map<number, [number, number, number]>();
    for (const t of threes(robe.lods[0]!)) { const m = [0, 1].map(k => (at(robe, t[0])[k]! + at(robe, t[1])[k]! + at(robe, t[2])[k]!) / 3); for (const i of t) { const w = inward.get(i) ?? [0, 0, 0]; w[0] += m[0]!; w[1] += m[1]!; w[2]++; inward.set(i, w); } }
    const light = (i: number) => { const [x, y] = at(robe, i), w = inward.get(i)!, dx = w[0] / w[2] - x, dy = w[1] / w[2] - y, l = Math.hypot(dx, dy) || 1; return near.at(2, (x + (dx / l) * 14) / size[0], (y + (dy / l) * 14) / size[1]); };
    for (const l of here.values()) for (let k = 1; k < l.length; k++) {
      const [a, b] = [l[0]!, l[k]!], n = (i: number) => new THREE.Vector3(robe.nrm[i * 4]!, robe.nrm[i * 4 + 1]!, robe.nrm[i * 4 + 2]!).normalize();
      if (!inward.has(a) || !inward.has(b) || Math.hypot(at(robe, a)[0] - at(robe, b)[0], at(robe, a)[1] - at(robe, b)[1]) < 1) continue;
      // (where a collar stands on the robe the light breaks, and so it should: two layers of cloth, not one that goes on)
      if (n(a).angleTo(n(b)) > 0.05) { creased++; continue; }
      seams++;
      shade += Math.abs(light(a) - light(b));
    }
    expect(seams).toBeGreaterThan(150);
    expect(creased).toBeLessThan(seams * 0.4);
    expect(shade / seams).toBeLessThan(0.05);
  });

  it("the skirt is an even net from the hem to the hips, its threads down the fall of the cloth", () => {
    const across = nets[0]!.points.length;
    expect(nets.length).toBe(23);
    expect(across).toBe(34); // (two halves of 16 columns)
    const mm = robe.weave / 50000;
    let chord = 0;
    for (let r = 0; r < nets.length; r++) {
      if (r) { const by = (nets[r]!.y - nets[r - 1]!.y) * mm; expect(by).toBeGreaterThan(0.04); expect(by).toBeLessThan(0.05); }
      for (let k = 1; k < across; k++) {
        if (k === across / 2) continue;
        const [a, b] = [nets[r]!.points[k - 1]!, nets[r]!.points[k]!], wide = (at(robe, b)[0] - at(robe, a)[0]) * mm;
        expect(wide).toBeGreaterThan(0.034);
        expect(wide).toBeLessThan(0.05);
        chord += V(robe, a).distanceTo(V(robe, b)) / wide / (nets.length * 32);
      }
    }
    // (across a fold's edge the mesh cuts the corner)
    expect(chord).toBeGreaterThan(0.9);
    expect(chord).toBeLessThan(1.03);
    // no slivers: the shortest side of a triangle there against its longest
    const ys = new Set(nets.map(n => n.y)), on = { has: (i: number) => at(robe, i)[0] < size[0] * 0.768 && ys.has(Math.round(at(robe, i)[1])) };
    let cells = 0;
    for (const t of threes(robe.lods[0]!)) if (t.every(i => on.has(i))) {
      cells++;
      const l = [0, 1, 2].map(k => V(robe, t[k]!).distanceTo(V(robe, t[(k + 1) % 3]!))).sort((a, b) => a - b);
      expect(l[0]! / l[2]!).toBeGreaterThan(0.42);
    }
    expect(cells).toBe(22 * 32 * 2);
    // about a metre and a half of cloth round the hem; as it hangs, its folds and the net's straight lines take a little of that
    const round = (r: number, along: (a: number, b: number) => number) => { let sum = 0; for (let k = 1; k < across; k++) if (k !== across / 2) sum += along(nets[r]!.points[k - 1]!, nets[r]!.points[k]!); return sum; };
    const ends = (along: (a: number, b: number) => number) => [round(0, along), round(nets.length - 1, along)].sort((a, b) => a - b) as [number, number];
    const [hips, hem] = ends((a, b) => (at(robe, b)[0] - at(robe, a)[0]) * mm);
    expect(hem).toBeGreaterThan(1.45);
    expect(hem).toBeLessThan(1.62);
    expect(hips).toBeGreaterThan(1.15);
    expect(ends((a, b) => V(robe, a).distanceTo(V(robe, b)))[1]).toBeGreaterThan(1.32);
    expect(robe.lods[0]!.length / 3).toBeLessThan(7000);
  });

  it("every corner is lit from the side its triangle faces, and the back is drawn before the front it hides", () => {
    for (const [p, from] of [[robe, 0], [small, 0]] as const) for (let l = from; l < p.lods.length; l++) {
      const t = threes(p.lods[l]!);
      let away = 0;
      for (const [a, b, c] of t) {
        const A = V(p, a), n = V(p, b).sub(A).cross(V(p, c).sub(A)).normalize();
        for (const i of [a, b, c]) if (n.dot(new THREE.Vector3(p.nrm[i * 4]!, p.nrm[i * 4 + 1]!, p.nrm[i * 4 + 2]!).normalize()) < -0.05) away++;
      }
      expect(away, `level ${l}`).toBeLessThanOrEqual(2);
      const back = t.map(([a, b, c]) => { const x = (at(p, a)[0] + at(p, b)[0] + at(p, c)[0]) / 3 / size[0], y = (at(p, a)[1] + at(p, b)[1] + at(p, c)[1]) / 3 / size[1]; return x > 0.768 || y < 0.36 ? 0 : x > 0.385 ? 1 : -1; });
      // (nearly all of the skirt's back comes before nearly all of its front)
      const mean = (s: number) => { let k = 0, n = 0; back.forEach((v, i) => { if (v === s) { k += i; n++; } }); return k / n; };
      expect(mean(1) + t.length * 0.2, `level ${l}`).toBeLessThan(mean(-1));
    }
  });

  it("the weave leaves cloth as light as it was and leaning no way, and repeats without a seam", () => {
    const t = weaveTile(), n = 256, mean = [0, 0, 0, 0];
    for (let i = 0; i < t.length; i++) mean[i % 4]! += t[i]! / (n * n);
    for (const m of mean) expect(Math.abs(m - 127.5)).toBeLessThan(2.5);
    const step = (a: number, b: number) => Math.abs(t[a * 4 + 2]! - t[b * 4 + 2]!);
    let edge = 0, within = 0;
    for (let i = 0; i < n; i++) { edge += step(i * n + n - 1, i * n) + step((n - 1) * n + i, i); within += step(i * n + 100, i * n + 99) + step(99 * n + i, 100 * n + i); }
    expect(edge / within).toBeLessThan(1.6);
  });
});

describe("long clothes on real moves", async () => {
  const gltf = await new GLTFLoader().parseAsync(buf(`${dir}body-male.glb`), "");
  const clips = new Map<string, THREE.AnimationClip>();
  for (const g of ["walk-neutral", "run-neutral", "interactions", "idle-relaxed"]) for (const c of await readUnrealPack(buf(`${dir}ue/${g}.bin`))) clips.set(c.name, c);

  /** the pose at a moment of a clip, as the skinned mesh, and points of a piece put through it as the shader does */
  function posed(sex: "m" | "f", clip: string, at: number) {
    const body = standKit(kit, sex, gltf.scene);
    let mesh: THREE.SkinnedMesh | null = null;
    body.scene.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) mesh = o as THREE.SkinnedMesh; });
    const mixer = new THREE.AnimationMixer(body.scene), c = clips.get(clip)!;
    mixer.clipAction(c).play();
    mixer.setTime(at * c.duration);
    body.scene.updateMatrixWorld(true);
    const sk = mesh!.skeleton;
    const mats = sk.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, sk.boneInverses[i]!));
    const idx = (n: string) => kit.header.bones.indexOf(n);
    const L = [idx("thigh_l"), idx("ball_leaf_l")] as const, R = [idx("thigh_r"), idx("ball_leaf_r")] as const, hips = idx("pelvis");
    const v = new THREE.Vector3(), h = new THREE.Vector4();
    const point = (g: THREE.BufferGeometry, i: number, out: THREE.Vector3): THREE.Vector3 => {
      const p = g.attributes.position!, b = g.attributes.skinIndex!, w = g.attributes.skinWeight!, meta = g.attributes.aMeta!;
      v.fromBufferAttribute(p as THREE.BufferAttribute, i);
      const sum = [new THREE.Vector4(0, 0, 0, 0), new THREE.Vector4(0, 0, 0, 0), new THREE.Vector4(0, 0, 0, 0)], k = [0, 0, 0];
      for (let c2 = 0; c2 < 4; c2++) {
        const ww = w.getComponent(i, c2), bi = b.getComponent(i, c2);
        if (!ww) continue;
        const side = bi >= L[0] && bi <= L[1] ? 0 : bi >= R[0] && bi <= R[1] ? 1 : 2;
        sum[side]!.addScaledVector(h.set(v.x, v.y, v.z, 1).applyMatrix4(mats[bi]!), ww);
        k[side] = k[side]! + ww;
      }
      if (meta.getY(i) === FLAG.skirt && k[0]! > 0.01 && k[1]! > 0.01) {
        const both = k[0]! + k[1]!, pl = sum[2]!.clone().addScaledVector(sum[0]!, both / k[0]!), pr = sum[2]!.clone().addScaledVector(sum[1]!, both / k[1]!);
        const o = new THREE.Vector3(v.x, 0, v.z + 1e-4).transformDirection(mats[hips]!);
        const d = (pl.x - pr.x) * o.x + (pl.y - pr.y) * o.y + (pl.z - pr.z) * o.z;
        const m = THREE.MathUtils.clamp(k[0]! / both + 1 / (1 + Math.exp(-60 * d)) - 0.5, 0, 1);
        pr.lerp(pl, m);
        return out.set(pr.x, pr.y, pr.z);
      }
      return out.set(sum[0]!.x + sum[1]!.x + sum[2]!.x, sum[0]!.y + sum[1]!.y + sum[2]!.y, sum[0]!.z + sum[1]!.z + sum[2]!.z);
    };
    return { point, bone: (n: string) => new THREE.Vector3().setFromMatrixPosition(sk.bones[idx(n)]!.matrixWorld) };
  }

  const MOMENTS: [string, number, number][] = [
    ...[0, 0.13, 0.25, 0.38, 0.5, 0.63, 0.75, 0.88].map(t => ["M_Neutral_Walk_Loop_F", t, 0.03] as [string, number, number]),
    ["M_Relaxed_Stand_Idle_Loop", 0.1, 0.01], ["M_interaction_bench_idle_loop", 0.1, 0.03],
    ...[0, 0.25, 0.5, 0.75].map(t => ["M_Neutral_Run_Loop_F", t, 0.08] as [string, number, number]),
  ];

  it.each([["dishdasha", "m"], ["abaya", "f"], ["dress_f", "f"], ["sareeSkirt_f", "f"]] as const)("%s keeps the legs inside it, walking, running, standing and sitting", (piece, sex) => {
    const none = { sex, face: 0, ways: [], heavy: 0, thin: 0, muscle: 0, hair: 0, beard: 0, tache: 0 };
    const cloth = buildFigure(kit, { ...none, parts: [piece] }, 0), skinOnly = kit.piece(`skin_${sex}`).lods[0]!.length;
    // the robe's own triangles (the skin's come first; what the robe hides of it is gone)
    const ix = cloth.index!, start = skinPoints(cloth);
    expect(skinOnly).toBeGreaterThan(0);
    const legs = buildFigure(kit, { ...none, parts: [] }, 0);
    const meta = kit.header.bones, calf = { l: meta.indexOf("calf_l"), r: meta.indexOf("calf_r") };
    for (const [clip, at, allow] of MOMENTS) {
      const pose = posed(sex, clip, at);
      const P: THREE.Vector3[] = [];
      for (let i = start; i < cloth.attributes.position!.count; i++) P[i] = pose.point(cloth, i, new THREE.Vector3());
      const tris: [THREE.Vector3, THREE.Vector3, THREE.Vector3][] = [];
      for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i); if (a >= start) tris.push([P[a]!, P[ix.getX(i + 1)]!, P[ix.getX(i + 2)]!]); }
      let bad = 0, all = 0;
      const ray = new THREE.Ray(), hit = new THREE.Vector3(), q = new THREE.Vector3(), line = new THREE.Line3(), near = new THREE.Vector3();
      for (const s of ["l", "r"] as const) {
        line.set(pose.bone(`calf_${s}`), pose.bone(`foot_${s}`));
        const pos = legs.attributes.position!, b = legs.attributes.skinIndex!, w = legs.attributes.skinWeight!;
        for (let i = 0; i < pos.count; i++) {
          if (b.getX(i) !== calf[s] || w.getX(i) < 0.7 || pos.getY(i) > 0.32 || pos.getY(i) < 0.14) continue;
          pose.point(legs, i, q);
          line.closestPointToPoint(q, true, near);
          const d = q.distanceTo(near);
          ray.origin.copy(near);
          ray.direction.subVectors(q, near).normalize();
          all++;
          // through the shin's skin from inside: the cloth must not be met before the skin is
          for (const t of tris) if (ray.intersectTriangle(t[0], t[1], t[2], false, hit) && hit.distanceTo(near) < d - 0.003) { bad++; break; }
        }
      }
      expect(all).toBeGreaterThan(15);
      expect(bad / all, `${piece}, ${clip} at ${at}`).toBeLessThanOrEqual(allow);
    }
  }, 60000);

  /**
   * What is seen of a person from one side (`round`: 0 the front, a quarter turn their left), a millimetre and a
   * half to a pixel, in a square about `mid`: called back with every pixel's nearest triangle and how near it is,
   * and the nearest one of cloth (of slot `cloth`) that has its outside this way.
   */
  function seen(g: THREE.BufferGeometry, P: readonly THREE.Vector3[], mid: THREE.Vector3, half: number, round: number, cloth: number, each: (slot: number, by: number, tri: number) => void): void {
    const PX = 0.0015, n = Math.ceil((2 * half) / PX), ix = g.index!, meta = g.attributes.aMeta!, c = Math.cos(round), s = Math.sin(round);
    const top = new Float32Array(n * n).fill(-9), id = new Int32Array(n * n).fill(-1), over = new Float32Array(n * n).fill(-9);
    const X = [0, 0, 0], Y = [0, 0, 0], Z = [0, 0, 0];
    for (let t = 0; t < ix.count; t += 3) {
      let out = true;
      for (let k = 0; k < 3; k++) {
        const p = P[ix.getX(t + k)]!, x = p.x - mid.x, z = p.z - mid.z;
        X[k] = (x * c - z * s) / PX + n / 2; Y[k] = (p.y - mid.y) / PX + n / 2; Z[k] = x * s + z * c;
        if (X[k]! > 0 && X[k]! < n && Y[k]! > 0 && Y[k]! < n) out = false;
      }
      const a = (X[1]! - X[0]!) * (Y[2]! - Y[0]!) - (Y[1]! - Y[0]!) * (X[2]! - X[0]!);
      if (out || Math.abs(a) < 1e-6) continue;
      const slot = meta.getX(ix.getX(t));
      for (let y = Math.max(0, Math.ceil(Math.min(...Y))); y <= Math.min(n - 1, Math.max(...Y)); y++) for (let x = Math.max(0, Math.ceil(Math.min(...X))); x <= Math.min(n - 1, Math.max(...X)); x++) {
        const u = ((X[1]! - x) * (Y[2]! - y) - (Y[1]! - y) * (X[2]! - x)) / a, w = ((X[2]! - x) * (Y[0]! - y) - (Y[2]! - y) * (X[0]! - x)) / a, k = 1 - u - w;
        if (u < 0 || w < 0 || k < 0) continue;
        const z = u * Z[0]! + w * Z[1]! + k * Z[2]!, j = y * n + x;
        if (z > top[j]!) { top[j] = z; id[j] = t; }
        if (a > 0 && slot === cloth && z > over[j]!) over[j] = z;
      }
    }
    for (let j = 0; j < id.length; j++) if (id[j]! >= 0 && over[j]! > -8) each(meta.getX(ix.getX(id[j]!)), top[j]! - over[j]!, id[j]!);
  }
  const BODIES = { plain: {}, heavy: { heavy: 1 }, thin: { thin: 1 }, muscle: { muscle: 1 }, "half of each": { heavy: 0.5, muscle: 0.6 } };
  const cm2 = (pixels: number) => pixels * 0.0225;

  it("the ghutra hangs over the back of the robe, which comes through it on nobody, near or further off", () => {
    for (const [name, body] of Object.entries(BODIES)) for (const level of [0, 1]) {
      const g = buildFigure(kit, { sex: "m", face: 0, ways: [], heavy: 0, thin: 0, muscle: 0, hair: 0, beard: 0, tache: 0, ...body, parts: ["dishdasha", "ghutra"] }, level);
      for (const [clip, at] of [["M_Relaxed_Stand_Idle_Loop", 0.1], ["M_Neutral_Walk_Loop_F", 0.25], ["M_Neutral_Walk_Loop_F", 0.75], ["M_Neutral_Run_Loop_F", 0.25], ["M_Neutral_Run_Loop_F", 0.75]] as const) {
        const pose = posed("m", clip, at), P = Array.from({ length: g.attributes.position!.count }, (_, i) => pose.point(g, i, new THREE.Vector3()));
        const mid = pose.bone("spine_03").add(new THREE.Vector3(0, -0.08, 0));
        for (const round of [Math.PI, Math.PI - 0.5, Math.PI + 0.5]) {
          let through = 0, all = 0;
          seen(g, P, mid, 0.17, round, 6, (slot, by) => { all++; if (slot === 3 && by > 0.0003 && by < 0.03) through++; });
          expect(all).toBeGreaterThan(4000);
          expect(cm2(through), `${name}, level ${level}, ${clip} at ${at}, from ${round.toFixed(1)}`).toBeLessThan(clip.includes("Stand") ? 1.5 : 3); // (80 before; what is left lies in the armpit)
        }
      }
    }
  }, 60000);

  it("no hand comes through the edge of a cuff, standing or walking", () => {
    for (const [name, body] of Object.entries(BODIES)) for (const level of [0, 1]) {
      const g = buildFigure(kit, { sex: "m", face: 0, ways: [], heavy: 0, thin: 0, muscle: 0, hair: 0, beard: 0, tache: 0, ...body, parts: ["dishdasha"] }, level);
      for (const [clip, at] of [["M_Relaxed_Stand_Idle_Loop", 0.1], ["M_Relaxed_Stand_Idle_Loop", 0.55], ["M_Neutral_Walk_Loop_F", 0.25], ["M_Neutral_Walk_Loop_F", 0.75]] as const) {
        const pose = posed("m", clip, at), P = Array.from({ length: g.attributes.position!.count }, (_, i) => pose.point(g, i, new THREE.Vector3()));
        for (const s of ["l", "r"]) for (let k = 0; k < 8; k++) {
          let through = 0, all = 0;
          seen(g, P, pose.bone(`hand_${s}`), 0.06, (k * Math.PI) / 4, 3, (slot, by) => { all++; if (slot === 1 && by > 0.0003 && by < 0.015) through++; });
          expect(all).toBeGreaterThan(200);
          expect(cm2(through), `${name}, level ${level}, ${clip} at ${at}, hand ${s} from ${k}`).toBeLessThan(level ? 1.2 : 0.4);
        }
      }
    }
  }, 60000);

  /** how many points come from the skin */
  function skinPoints(g: THREE.BufferGeometry): number {
    const slot = g.attributes.aMeta!;
    let n = 0;
    while (n < slot.count && slot.getX(n) === 1) n++;
    return n;
  }
});
