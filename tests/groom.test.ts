import { readFileSync } from "node:fs";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type * as THREE from "three";
import { describe, expect, it } from "vitest";
import { buildFigure, hairJob, type Figure } from "../src/engine/character/people/build";
import { BEARDS, SCALPS } from "../src/engine/character/people/cuts";
import { comb, finenessAt, GROWN, hairOf, Head, hasHair, phoneHair, seedOf } from "../src/engine/character/people/groom";
import { HANGS, partsOf } from "../src/engine/character/people/falls";
import { PeopleKit } from "../src/engine/character/people/kit";

const read = (f: string) => { const b = readFileSync(`public/assets/characters/people/${f}`); return PeopleKit.read(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, null); };
await MeshoptDecoder.ready;
const kit = read("people.bin"), lite = read("people-lite.bin");
const man = (parts: string[], more: Partial<Figure> = {}): Figure => ({ sex: "m", parts, face: 0, ways: kit.header.ways.map(() => 0), heavy: 0, thin: 0, muscle: 0, hair: 0.004, beard: 0.004, tache: 0.004, ...more });
/** a woman's own cuts */
const HERS = ["hair_pixie", "hair_cloud", "hair_ringlets", "hair_pony", "hair_braid", "hair_bun", "hair_long", "hair_wave", "hair_bob", "hair_under", "hair_bunches", "hair_plaits"];
const aged = () => man(["hair_b", "beard_full"], { ways: kit.header.ways.map((w, i) => (i === 0 ? 0.9 : ["tilt", "size", "own", "child", "little"].includes(w) ? 0 : i % 5 === 0 ? 0.6 : -0.2)) });

interface Look { g: THREE.BufferGeometry; pos: ArrayLike<number>; meta: ArrayLike<number>; tris: number[]; of(slot: number): number[] }
/** what's grown of a figure: its triangles, and its points on the scalp (2) or the face (14) */
function grown(k: PeopleKit, f: Figure, level: number): Look {
  const g = buildFigure(k, f, level), pos = g.getAttribute("position").array, meta = g.getAttribute("aMeta").array, ix = g.index!.array, tris: number[] = [];
  for (let t = 0; t < ix.length; t += 3) if (meta[ix[t]! * 4 + 3]! >= GROWN) tris.push(ix[t]!, ix[t + 1]!, ix[t + 2]!);
  const all: number[] = [];
  for (let i = 0; i < pos.length / 3; i++) if (meta[i * 4 + 3]! >= GROWN) all.push(i);
  return { g, pos, meta, tris, of: slot => all.filter(i => meta[i * 4]! === slot) };
}
/** a head as it is under its hair, and how far off its skin a point stands (as the crow flies to the nearest place of it round about) */
function headOf(f: Figure) {
  const skin = kit.piece("skin_m"), g = buildFigure(kit, { ...f, parts: [], hair: 0, beard: 0, tache: 0 }, 0), h = new Head(skin, (g.getAttribute("position").array as Float32Array).slice(0, skin.n * 3), [0, 0], [], []);
  const off = (p: ArrayLike<number>, i: number): { far: number; out: number } => {
    let far = 1, out = 0;
    for (let c = 0; c < h.at.length; c += 3) {
      const x = p[i * 3]! - h.at[c]!, y = p[i * 3 + 1]! - h.at[c + 1]!, z = p[i * 3 + 2]! - h.at[c + 2]!, d = Math.hypot(x, y, z);
      if (d < far) { far = d; out = x * h.n[c]! + y * h.n[c + 1]! + z * h.n[c + 2]!; }
    }
    return { far, out };
  };
  return { h, off };
}

describe("hair and beards grown on the head", () => {
  it("the same person has the same hair every time, and another man other hair", () => {
    const f = man(["hair_b", "beard_short"]), a = grown(kit, f, 0), b = grown(kit, f, 0), c = grown(kit, { ...f, face: 1 }, 0);
    for (const n of ["position", "normal", "uv", "aMeta", "aShade", "aMime", "skinIndex", "skinWeight"]) expect(a.g.getAttribute(n).array, n).toEqual(b.g.getAttribute(n).array);
    expect(a.g.index!.array).toEqual(b.g.index!.array);
    expect(c.tris.length).not.toBe(a.tris.length);
  });

  it("keeps to its triangles at every distance, on a computer and on a phone", () => {
    for (const f of [man(["hair_b"]), man(["beard_short"]), man(["beard_full"]), man(["hair_b", "beard_full"]), aged()]) {
      const many = (k: PeopleKit, l: number) => grown(k, f, l).tris.length / 3, who = f.parts.join(" ");
      expect(many(kit, 0), who).toBeLessThan(10000);
      expect(many(kit, 0), who).toBeGreaterThan(2000);
      expect(many(kit, 1), who).toBeLessThan(1000);
      expect(many(kit, 2), who).toBeLessThan(300);
      expect(many(lite, 0), who).toBeLessThan(2600);
      expect(many(lite, 1), who).toBeLessThan(300);
      expect(many(lite, 1), who).toBeGreaterThan(60);
    }
  });

  it("no cut with any beard goes over at a middle distance or from far off", () => {
    for (const cut of Object.keys(SCALPS).filter(s => !HERS.includes(s))) for (const beard of Object.keys(BEARDS)) {
      const f = man([cut, beard]);
      expect(grown(kit, f, 1).tris.length / 3, `${cut} ${beard}`).toBeLessThan(1000);
      expect(grown(kit, f, 2).tris.length / 3, `${cut} ${beard}`).toBeLessThan(300);
    }
  }, 90000);

  it("no two men have quite the same hairline, and a young one's isn't a high one", () => {
    // (how high up the middle of a forehead the first hair is, and out at the temple)
    const line = (f: Figure): number[] => {
      const l = grown(kit, f, 0);
      return [0, 0.03, 0.046].map(x => { const y = l.of(2).filter(i => l.pos[i * 3 + 2]! > 0.03 && Math.abs(l.pos[i * 3]! - x) < 0.006).map(i => l.pos[i * 3 + 1]!).sort((a, b) => a - b); return y[Math.floor(y.length * 0.05)]!; });
    };
    const young = [0, 1, 2, 3, 4, 5, 6, 7].map(face => line(man(["hair_crop"], { face, ways: kit.header.ways.map((w, i) => (i && w !== "child" && w !== "little" ? face * 0.03 : 0)) }))), old = line(aged());
    expect(new Set(young.map(l => l.map(y => y.toFixed(3)).join())).size).toBe(8);
    const mid = young.map(l => l[0]!), mean = mid.reduce((a, b) => a + b, 0) / 8;
    expect(Math.max(...mid) - Math.min(...mid)).toBeGreaterThan(0.004);
    // (it was 1.717)
    expect(mean).toBeLessThan(1.710);
    expect(mean).toBeGreaterThan(1.695);
    expect(old[2]!).toBeGreaterThan(young.reduce((a, l) => a + l[2]!, 0) / 8);
  });

  it("a fade ends in short hairs lying on the skin, close by on a computer", () => {
    const f = man(["hair_fade"]), l = grown(kit, f, 0), uv = l.g.getAttribute("uv").array, { off } = headOf(f), low = l.of(2).filter(i => l.pos[i * 3 + 2]! < -0.02 && l.pos[i * 3 + 1]! < 1.655);
    expect(low.length).toBeGreaterThan(20);
    // (past the first metre across, in the second half along: the short hairs' own picture)
    for (const i of low) { expect(uv[i * 2]! / 65535).toBeGreaterThanOrEqual(0.5); expect(uv[i * 2 + 1]! / 65535).toBeGreaterThan(0.24); }
    for (const i of low.filter((_, k) => k % 7 === 0)) expect(off(l.pos, i).far).toBeLessThan(0.006);
  });

  it("so does every cut and every beard, and each stands on its own head", () => {
    const heads = [...Object.keys(SCALPS).filter(s => !HERS.includes(s)).map((s, i) => [s, ...[[], ["beard_full"], ["beard_long"]][i % 3]!]), ...Object.keys(BEARDS).map(b => [b])];
    expect(Object.keys(SCALPS).length).toBeGreaterThanOrEqual(29);
    expect(Object.keys(BEARDS).length).toBeGreaterThanOrEqual(6);
    for (const parts of heads) {
      const f = man(parts, { brow: [0.9, false] }), who = parts.join(" "), near = grown(kit, f, 0), phone = grown(lite, f, 0).tris.length / 3;
      expect(near.tris.length / 3, who).toBeLessThan(10000);
      expect(phone, who).toBeLessThan(2600);
      let low = 9, wide = 0;
      for (const i of near.of(2)) { low = Math.min(low, near.pos[i * 3 + 1]!); wide = Math.max(wide, Math.abs(near.pos[i * 3]!)); }
      // (clear of the shoulders, and no lock flown off)
      expect(low, who).toBeGreaterThan(1.50);
      expect(wide, who).toBeLessThan(0.14);
      expect(Array.from(near.pos).every(Number.isFinite), who).toBe(true);
    }
  });

  it("and every woman's cut, and what hangs lies outside what she has on", () => {
    for (const cut of HERS) {
      const f = { ...man([cut, "tshirt_f"]), sex: "f" as const }, near = grown(kit, f, 0), { pos, tris } = near, ix = near.g.index!.array;
      const many = [near, grown(kit, f, 1), grown(kit, f, 2), grown(lite, f, 0), grown(lite, f, 1)].map(l => l.tris.length / 3);
      [10000, 1000, 330, 2600, 330].forEach((most, k) => expect(many[k], `${cut} ${k}`).toBeLessThan(most));
      expect(many[0], cut).toBeGreaterThan(2000);
      let low = 9;
      for (const i of near.of(2)) low = Math.min(low, pos[i * 3 + 1]!);
      if ((HANGS[cut]?.kind ?? "none") === "none") { expect(low, cut).toBeGreaterThan(1.50); continue; }
      // (as far out from the middle as the cloth at that height that way round)
      const cell = (x: number, y: number, z: number) => `${Math.round(y / 0.02)} ${Math.round(Math.atan2(x, -z) / 0.2)}`, at = (i: number) => [pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!] as const;
      const own = new Set(tris), cloth = new Map<string, number>();
      // (the cloth's triangles, not only its corners: those are far apart down a back)
      for (let t = 0; t < ix.length; t += 3) if (!own.has(ix[t]!)) for (let a = 0; a <= 4; a++) for (let b = 0; a + b <= 4; b++) {
        const [p, q, r] = [at(ix[t]!), at(ix[t + 1]!), at(ix[t + 2]!)], [x, y, z] = [0, 1, 2].map(k => (p[k]! * a + q[k]! * b + r[k]! * (4 - a - b)) / 4) as [number, number, number];
        if (Math.abs(x) < 0.15 && y < 1.5 && y > 1.2) cloth.set(cell(x, y, z), Math.max(cloth.get(cell(x, y, z)) ?? 0, Math.hypot(x, z)));
      }
      let under = 0, all = 0;
      for (const i of near.of(2)) { const c = cloth.get(cell(...at(i))); if (c === undefined) continue; all++; if (Math.hypot(at(i)[0], at(i)[2]) < c - 0.004) under++; }
      if (!["hair_bob", "hair_bun", "hair_bunches"].includes(cut)) expect(all, cut).toBeGreaterThan(20);
      expect(under, `${cut}: of ${all}`).toBeLessThanOrEqual(all * 0.02);
    }
  });

  it("hair let down stays out of what she wears when she turns her head", () => {
    const N = kit.header.bones.indexOf("neck_01"), H = kit.header.bones.indexOf("Head");
    for (const [cut, cloth] of [["hair_long", "blouse_f"], ["hair_wave", "cardigan_f"], ["hair_pony", "tshirt_f"], ["hair_braid", "dress_f_shirt"], ["hair_bob", "kameez_f"]] as const) {
      const { g, pos, meta } = grown(kit, { ...man([cut, cloth], { face: 2 }), sex: "f" }, 0), bone = g.getAttribute("skinIndex").array, wgt = g.getAttribute("skinWeight").array, ix = g.index!.array;
      for (const yaw of [-0.9, 0.9]) {
        // (half of it by the neck, all of it by the head, round the neck's own line)
        const P = new Float32Array(pos.length);
        for (let i = 0; i < pos.length / 3; i++) {
          let x = 0, z = 0, all = 0;
          for (let k = 0; k < 4; k++) { const w = wgt[i * 4 + k]!, b = bone[i * 4 + k]!, a = yaw * (b === H ? 1 : b === N ? 0.5 : 0), dz = pos[i * 3 + 2]! + 0.02; x += w * (Math.cos(a) * pos[i * 3]! + Math.sin(a) * dz); z += w * (Math.cos(a) * dz - Math.sin(a) * pos[i * 3]! - 0.02); all += w; }
          P[i * 3] = x / all; P[i * 3 + 1] = pos[i * 3 + 1]!; P[i * 3 + 2] = z / all;
        }
        const cell = (x: number, y: number, z: number) => `${Math.round(y / 0.015)} ${Math.round(Math.atan2(x, -z) / 0.15)}`, worn = new Map<string, number>();
        for (let t = 0; t < ix.length; t += 3) if (meta[ix[t]! * 4 + 3]! < GROWN) for (let a = 0; a <= 4; a++) for (let b = 0; a + b <= 4; b++) {
          const [x, y, z] = [0, 1, 2].map(k => (P[ix[t]! * 3 + k]! * a + P[ix[t + 1]! * 3 + k]! * b + P[ix[t + 2]! * 3 + k]! * (4 - a - b)) / 4) as [number, number, number];
          if (Math.abs(x) < 0.15 && y < 1.58 && y > 1.15) worn.set(cell(x, y, z), Math.max(worn.get(cell(x, y, z)) ?? 0, Math.hypot(x, z)));
        }
        let under = 0, all = 0;
        for (let i = 0; i < pos.length / 3; i++) {
          if (meta[i * 4 + 3]! < GROWN) continue;
          const c = worn.get(cell(P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!));
          if (c !== undefined) { all++; if (Math.hypot(P[i * 3]!, P[i * 3 + 2]!) < c - 0.006) under++; }
        }
        if (cut !== "hair_bob") expect(all, cut).toBeGreaterThan(200);
        expect(under, `${cut} over ${cloth}, turned ${yaw}: of ${all}`).toBeLessThanOrEqual(all * 0.01);
      }
    }
  }, 30000);

  it("under a shayla laid loosely her hair shows over the brow, combed flat, and none of it comes through", () => {
    for (const face of [0, 2, 5]) {
      const f = { ...man(["hair_under", "shayla", "abaya"], { face }), sex: "f" as const }, { g, pos, tris, meta, of } = grown(kit, f, 0), ix = g.index!.array;
      const mid = [0, 1.66, 0], way = (p: readonly number[]) => { const d = [p[0]! - mid[0]!, p[1]! - mid[1]!, p[2]! - mid[2]!], r = Math.hypot(...(d as [number, number, number])); return [`${Math.round(Math.asin(d[1]! / r) / 0.08)} ${Math.round(Math.atan2(d[0]!, d[2]!) / 0.1)}`, r] as const; };
      const scarf = new Map<string, number>();
      for (let t = 0; t < ix.length; t += 3) if (meta[ix[t]! * 4 + 3]! < GROWN) for (let a = 0; a <= 4; a++) for (let b = 0; a + b <= 4; b++) {
        const p = [0, 1, 2].map(k => (pos[ix[t]! * 3 + k]! * a + pos[ix[t + 1]! * 3 + k]! * b + pos[ix[t + 2]! * 3 + k]! * (4 - a - b)) / 4);
        if (p[1]! > 1.62 && p[2]! < 0.02) { const [c, r] = way(p); scarf.set(c, Math.max(scarf.get(c) ?? 0, r)); }
      }
      // (behind the scarf's own front edge: there her hair comes out from under it)
      const through = of(2).filter(i => pos[i * 3 + 2]! < 0.005 && ((c, r) => r > (scarf.get(c) ?? 9) + 0.005)(...way([0, 1, 2].map(k => pos[i * 3 + k]!))));
      expect(through.length, `face ${face}`).toBe(0);
      // (from a little in front of the ears: her line is too high for much of it to be further forward)
      expect(tris.filter(i => pos[i * 3 + 2]! > 0.02).length / 3, `face ${face}`).toBeGreaterThan(300);
    }
  });

  it("no two women have quite the same hairline, and it's finer than the hair above it", () => {
    const low = [0, 1, 2, 3, 4, 5].map(face => {
      const { g, pos, of } = grown(kit, { ...man(["hair_pony"], { face }), sex: "f" }, 0), uv = g.getAttribute("uv").array;
      // (over the middle of the forehead)
      const over = of(2).filter(i => pos[i * 3 + 2]! > 0.05 && Math.abs(pos[i * 3]!) < 0.015), y = (f: (i: number) => boolean) => Math.min(...over.filter(f).map(i => pos[i * 3 + 1]!));
      const fine = y(i => uv[i * 2]! > 32768), own = y(i => uv[i * 2]! <= 32768);
      expect(fine, `face ${face}`).toBeLessThan(own + 0.001);
      return fine;
    });
    expect(new Set(low).size).toBe(6);
    expect(Math.max(...low) - Math.min(...low)).toBeGreaterThan(0.0015);
  });

  it("a woman's hairline is high, bends down to the temples, and lets the skin through before it's hair", () => {
    for (const cut of ["hair_pony", "hair_braid", "hair_bun", "hair_long", "hair_wave", "hair_bob", "hair_under"]) for (const face of [0, 3]) for (const [k, level] of [[kit, 0], [lite, 0]] as const) {
      const { pos, meta, of } = grown(k, { ...man([cut], { face }), sex: "f" }, level), who = `${cut} ${face}`, all = of(2).filter(i => pos[i * 3 + 2]! > 0.03 && pos[i * 3 + 1]! > 1.66);
      // (the lowest hair over a place so far to either side)
      const low = (x: number) => { const y = all.filter(i => Math.abs(Math.abs(pos[i * 3]!) - x) < 0.007).map(i => pos[i * 3 + 1]!).sort((a, b) => a - b); return y[Math.floor(y.length * 0.03)]!; };
      const mid = low(0), temple = low(0.05);
      // (it was over 1.756, and made a long forehead of every woman's: a finger's breadth lower at most now)
      expect(mid, who).toBeGreaterThan(1.742); expect(mid, who).toBeLessThan(1.762);
      expect(mid - temple, who).toBeGreaterThan(0.010);
      const much = (from: number, to: number) => { const at = all.filter(i => Math.abs(pos[i * 3]!) < 0.03 && pos[i * 3 + 1]! - mid >= from && pos[i * 3 + 1]! - mid < to).map(i => (meta[i * 4 + 1]! - 4) / 251); return at.reduce((a, b) => a + b, 0) / Math.max(1, at.length); };
      expect(much(-0.01, 0.006), who).toBeLessThan(0.45);
      // (a phone's hair has a few points in each of these: 0.82 on the kit with round fingers, whose heads are cut a little otherwise)
      expect(much(-0.01, 0.006), who).toBeLessThan(much(0.012, 0.03) * (k === kit ? 0.75 : 0.85));
    }
  }, 30000);

  it("a parting is open down to the skin, not a hole under hair that stands over it", () => {
    for (const cut of ["hair_long", "hair_wave", "hair_bob"]) for (const k of [kit, lite]) {
      const { g, pos, meta, of } = grown(k, { ...man([cut]), sex: "f" }, 0), tris = g.index!.array, hair = new Set(of(2));
      // (the parting's own points: next to no strands are kept there, fewer than at any lock's tip)
      const open = [...hair].filter(i => meta[i * 4 + 1]! < 15 && pos[i * 3 + 2]! > 0.012 && pos[i * 3 + 2]! < 0.040 && pos[i * 3 + 1]! > 1.77 && Math.abs(pos[i * 3]!) < 0.04);
      expect(open.length, cut).toBeGreaterThan(2);
      const skin: number[] = [];
      for (let t = 0; t < tris.length; t += 3) if (!hair.has(tris[t]!) && pos[tris[t]! * 3 + 1]! > 1.74) skin.push(t);
      for (const i of open) {
        const x = pos[i * 3]!, z = pos[i * 3 + 2]!;
        let under = -1;
        for (const t of skin) {
          const [a, b, c] = [tris[t]! * 3, tris[t + 1]! * 3, tris[t + 2]! * 3], d = (pos[b + 2]! - pos[c + 2]!) * (pos[a]! - pos[c]!) + (pos[c]! - pos[b]!) * (pos[a + 2]! - pos[c + 2]!);
          const u = ((pos[b + 2]! - pos[c + 2]!) * (x - pos[c]!) + (pos[c]! - pos[b]!) * (z - pos[c + 2]!)) / d, v = ((pos[c + 2]! - pos[a + 2]!) * (x - pos[c]!) + (pos[a]! - pos[c]!) * (z - pos[c + 2]!)) / d;
          if (u >= 0 && v >= 0 && u + v <= 1) under = Math.max(under, u * pos[a + 1]! + v * pos[b + 1]! + (1 - u - v) * pos[c + 1]!);
        }
        // (it stood 10 to 13 mm over it, and its dark inside was a black bar)
        expect(under, cut).toBeGreaterThan(0);
        expect(pos[i * 3 + 1]! - under, `${cut} at ${z.toFixed(3)}`).toBeLessThan(0.004);
      }
    }
  });

  it("hair let down falls in one piece from the top of the head past the ears, and down to the skin along its parting", () => {
    for (const cut of ["hair_long", "hair_wave", "hair_bob"]) for (const [k, least] of [[kit, 40], [lite, 12]] as const) {
      const { pos, meta, tris, of } = grown(k, { ...man([cut]), sex: "f" }, 0), up = new Map<number, number>(), root = (i: number): number => { let j = i; while ((up.get(j) ?? j) !== j) j = up.get(j)!; return j; };
      for (let t = 0; t < tris.length; t += 3) { const a = root(tris[t]!); for (const j of [tris[t + 1]!, tris[t + 2]!]) { const b = root(j); if (b !== a) up.set(b, a); } }
      const reach = new Map<number, [number, number]>();
      for (const i of of(2)) { const r = root(i), y = pos[i * 3 + 1]!, a = reach.get(r) ?? [9, 0]; reach.set(r, [Math.min(a[0], y), Math.max(a[1], y)]); }
      // (the ears' tops are at 1.70: what covers the head and what hangs met there along a line)
      expect([...reach.values()].filter(([a, b]) => a < 1.62 && b > 1.735).length, cut).toBeGreaterThan(least);
      const bare = of(2).filter(i => meta[i * 4 + 1]! < 25 && pos[i * 3 + 1]! > 1.75 && Math.abs(pos[i * 3]!) < 0.035).map(i => pos[i * 3 + 2]!);
      expect(Math.max(...bare) - Math.min(...bare), cut).toBeGreaterThan(0.05);
    }
  }, 30000);

  it("long hair falls in behind the neck, and parts where the shoulder is, not above it", () => {
    const shares = [0, 0, 0];
    for (let k = 0; k < 400; k++) shares[partsOf(k * 7919).filter(p => p < 1).length]! += 1 / 400;
    // (as many behind both shoulders as not, and few with it all in front)
    expect(shares[0]).toBeGreaterThan(0.4); expect(shares[2]).toBeLessThan(0.22); expect(shares[2]).toBeGreaterThan(0.05);
    // (four women, two of each)
    const her = (cut: string, n: number) => ({ ...man([cut, "tshirt_f"], { ways: kit.header.ways.map((_, i) => (i === 5 ? n * 0.004 : 0)) }), sex: "f" as const }), all = Array.from({ length: 40 }, (_, n) => n), front = (n: number) => partsOf(seedOf(her("hair_long", n)))[1] < 1;
    const four = [...all.filter(front).slice(0, 2), ...all.filter(n => !front(n)).slice(0, 2)];
    expect(four).toHaveLength(4);
    for (const cut of ["hair_long", "hair_wave"]) for (const k of [kit, lite]) for (const face of four) {
      const f = her(cut, face), { pos, tris } = grown(k, f, 0), spots: number[][] = [], who = `${cut} ${face} ${k === lite ? "phone" : ""}`, forward = partsOf(seedOf(f))[1] < 1;
      for (let t = 0; t < tris.length; t += 3) for (let a = 0; a <= 6; a++) for (let b = 0; a + b <= 6; b++) spots.push([0, 1, 2].map(c => (pos[tris[t]! * 3 + c]! * a + pos[tris[t + 1]! * 3 + c]! * b + pos[tris[t + 2]! * 3 + c]! * (6 - a - b)) / 6));
      const back = (y: number) => Math.min(...spots.filter(p => Math.abs(p[0]!) < 0.02 && Math.abs(p[1]! - y) < 0.008).map(p => p[2]!));
      // (from the back of the head to the neck: it was 17 to 20 mm for straight hair, and hung over the hollow there)
      expect(back(1.555) - back(1.70), who).toBeGreaterThan(0.022);
      // (kept behind her shoulder, none of it is on her chest: two thin strands were)
      if (!forward) { expect(Math.max(...spots.filter(p => p[0]! > 0.03 && p[1]! < 1.45).map(p => p[2]!)), who).toBeLessThan(0.03); continue; }
      // (from the side: the first height with a hand's breadth between what falls in front and what falls behind. It was 1.57 to 1.60, by the jaw)
      let parts = 0;
      for (let y = 1.68; y > 1.44 && !parts; y -= 0.006) {
        const z = spots.filter(p => p[0]! > 0.055 && Math.abs(p[1]! - y) < 0.004).map(p => p[2]!).sort((a, b) => a - b);
        if (z.some((v, i) => i > 0 && v - z[i - 1]! > 0.03)) parts = y;
      }
      expect(parts, who).toBeGreaterThan(1.45);
      expect(parts, who).toBeLessThan(1.565);
    }
  }, 30000);

  it("under a rucksack long hair lies against her back, not out over the bag", () => {
    for (const cut of ["hair_long", "hair_wave"]) for (const k of [kit, lite]) {
      const far = (parts: string[]) => { const { pos, of } = grown(k, { ...man([cut, "tshirt_f", ...parts]), sex: "f" }, 0); return Math.min(...of(2).filter(i => pos[i * 3 + 1]! < 1.50).map(i => pos[i * 3 + 2]!)); };
      // (it stood out to 0.23 m behind her)
      expect(far(["backpack_f"]), cut).toBeGreaterThan(-0.135);
      expect(far(["backpack_f"]), cut).toBeGreaterThan(far([]) - 0.005);
    }
  });

  it("the hairline thins out: its lowest hairs are sparser than those a finger's breadth up", () => {
    for (const cut of ["hair_b", "hair_crop", "hair_slick"]) {
      const { pos, meta, of } = grown(kit, man([cut]), 0), much = (up: number, down: number) => {
        const at = of(2).filter(i => Math.abs(pos[i * 3]!) < 0.03 && pos[i * 3 + 2]! > 0.06), line = at.map(i => pos[i * 3 + 1]!).sort((a, b) => a - b)[Math.floor(at.length * 0.02)]!;
        const some = at.filter(i => pos[i * 3 + 1]! > line + down && pos[i * 3 + 1]! < line + up).map(i => (meta[i * 4 + 1]! - 4) / 251);
        expect(some.length, cut).toBeGreaterThan(15);
        return some.reduce((a, b) => a + b, 0) / some.length;
      };
      expect(much(0.005, -0.01), cut).toBeLessThan(much(0.028, 0.015) * 0.85);
    }
  });

  it("grey comes in slowly over a head: neighbouring locks are nearly alike", () => {
    const { pos, meta, of } = grown(kit, aged(), 0), at = of(2);
    let far = 0, n = 0;
    for (let a = 0; a < at.length; a += 23) for (let b = a + 1; b < at.length; b += 7) {
      const i = at[a]!, j = at[b]!;
      if (Math.hypot(pos[i * 3]! - pos[j * 3]!, pos[i * 3 + 1]! - pos[j * 3 + 1]!, pos[i * 3 + 2]! - pos[j * 3 + 2]!) > 0.006) continue;
      far += Math.abs(meta[i * 4 + 3]! - meta[j * 4 + 3]!) / 250; n++;
    }
    expect(n).toBeGreaterThan(200);
    expect(far / n).toBeLessThan(0.12);
  });

  it("a man's eyebrows have hairs close by, over his eyes and flat on his skin; a woman's and the crowd's are painted", () => {
    const f = man([], { brow: [0.9, false] }), { pos, uv, all } = (() => { const l = grown(kit, f, 0); return { pos: l.pos, uv: l.g.getAttribute("uv").array, all: l.of(2) }; })(), { off } = headOf(f);
    expect(all.length).toBeGreaterThan(200);
    for (const i of all) {
      expect(pos[i * 3 + 1]!).toBeGreaterThan(1.65); expect(pos[i * 3 + 1]!).toBeLessThan(1.69);
      expect(Math.abs(pos[i * 3]!)).toBeLessThan(0.066); expect(pos[i * 3 + 2]!).toBeGreaterThan(0.06);
      // (the half of the picture whose colour is the brows')
      expect(uv[i * 2]! / 65535).toBeGreaterThan(0.49);
    }
    expect(Math.max(...all.filter((_, k) => k % 5 === 0).map(i => off(pos, i).far))).toBeLessThan(0.005);
    expect(grown(kit, f, 1).tris.length).toBe(0);
    expect(grown(kit, { ...f, sex: "f" }, 0).tris.length).toBe(0);
  });

  it("two men with one cut don't wear it alike", () => {
    const heads = [1, 2, 3, 4, 5, 6].map(face => grown(kit, man(["hair_b"], { face }), 0)), top = heads.map(h => Math.max(...h.of(2).map(i => h.pos[i * 3 + 1]!)));
    expect(new Set(heads.map(h => h.pos[h.of(2).at(-40)! * 3 + 1])).size).toBe(6);
    expect(Math.max(...top) - Math.min(...top)).toBeGreaterThan(0.0015);
  });

  it("another coat doesn't grow anybody's hair again, and a worker's is the same hair", () => {
    const f = man(["hair_quiff", "beard_short"], { face: 5, brow: [0.8, true] }), job = hairJob(kit, f, 0)!;
    expect(job).not.toBeNull();
    expect(hasHair(job.key)).toBe(false);
    const sent = comb(structuredClone(job)), here = grown(kit, f, 0);
    expect(hasHair(job.key)).toBe(true);
    // (sandals hide nothing of a head; a gahfiya does)
    expect(hairJob(kit, { ...f, parts: [...f.parts, "sandals_m"] }, 0)).toBeNull();
    expect(hairJob(kit, { ...f, parts: [...f.parts, "gahfiya"] }, 0)).not.toBeNull();
    const mine = hairOf(job.ground, f, job.at, job.worn, job.clear, "near")!;
    expect(sent.hair.pos).toEqual(mine.hair.pos); expect(sent.hair.index).toEqual(mine.hair.index); expect(sent.paint).toEqual(mine.paint);
    expect(here.tris.length).toBe(sent.hair.index.length);
  });

  it("a phone's player has a phone's hair", () => {
    expect([0, 1, 2].map(l => finenessAt(3, l))).toEqual(["near", "middle", "far"]);
    expect([0, 1].map(l => finenessAt(2, l))).toEqual(["phone", "far"]);
    phoneHair(true);
    try { expect([0, 1, 2].map(l => finenessAt(3, l))).toEqual(["phone", "phone", "far"]); } finally { phoneHair(false); }
  });

  it("on a phone no lock hangs over the brow or the temple by itself", () => {
    // (how far down hair comes, m, at each of twelve places across the front of a head)
    const low = (cut: string) => { const h = grown(lite, man([cut]), 0), y = new Array<number>(12).fill(9); for (const i of h.of(2)) { const x = h.pos[i * 3]!, q = Math.floor((x + 0.066) / 0.011); if (q >= 0 && q < 12 && h.pos[i * 3 + 2]! > 0.045) y[q] = Math.min(y[q]!, h.pos[i * 3 + 1]!); } return y; };
    const line = low("hair_slick");
    for (const cut of ["hair_curls", "hair_curls_long", "hair_wavy", "hair_mop", "hair_b"]) low(cut).forEach((y, q) => expect(y, `${cut} ${q}`).toBeGreaterThan(line[q]! - 0.006));
  });

  it("stands off the skin as real hair does: a crest on top, close at the sides, a beard deepest at the chin", () => {
    const f = man(["hair_b", "beard_full"]), { pos, of } = grown(kit, f, 0), { off } = headOf(f);
    const deepest = (slot: number, where: (x: number, y: number, z: number) => boolean) => {
      const d = of(slot).filter((i, n) => n % 3 === 0 && where(pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!)).map(i => off(pos, i).far).sort((a, b) => a - b);
      expect(d.length).toBeGreaterThan(20);
      return d[Math.floor(d.length * 0.95)]!;
    };
    const top = deepest(2, (x, y) => y > 1.735 && x < 0.02), side = deepest(2, (x, y) => Math.abs(x) > 0.06 && y < 1.66), chin = deepest(14, (x, y, z) => Math.abs(x) < 0.015 && y < 1.565 && z > 0.11), lip = deepest(14, (x, y, z) => Math.abs(x) < 0.02 && y > 1.6 && z > 0.12);
    expect(top).toBeGreaterThan(0.015); expect(top).toBeLessThan(0.04);
    expect(side).toBeGreaterThan(0.002); expect(side).toBeLessThan(0.01);
    expect(chin).toBeGreaterThan(0.012); expect(chin).toBeLessThan(0.026);
    expect(lip).toBeGreaterThan(0.004); expect(lip).toBeLessThan(0.0095);
  });

  it("looked at from in front, a thick cut is mostly locks, not the bare mass under them", () => {
    for (const cut of ["hair_quiff", "hair_afro"]) {
      const { pos, meta, tris } = grown(kit, man([cut]), 0), up = new Map<number, number>(), top = (i: number): number => { let x = i; while (up.has(x)) x = up.get(x)!; return x; };
      // (the mass is the one big piece all of whose triangles hang together: by where its points are, for a point may be there twice)
      const at = new Map<string, number>(), id = (i: number) => { const k = [0, 1, 2].map(q => Math.round(pos[i * 3 + q]! * 1e6)).join(); if (!at.has(k)) at.set(k, i); return at.get(k)!; };
      for (let t = 0; t < tris.length; t += 3) for (const k of [1, 2]) { const a = top(id(tris[t]!)), b = top(id(tris[t + k]!)); if (a !== b) up.set(a, b); }
      const big = new Map<number, number>();
      for (let t = 0; t < tris.length; t += 3) if (meta[tris[t]! * 4] === 2) { const a = top(id(tris[t]!)); big.set(a, (big.get(a) ?? 0) + 1); }
      const mass = [...big].sort((a, b) => b[1] - a[1])[0]!;
      expect(mass[1], cut).toBeGreaterThan(800);
      // the first thing met, straight on from in front, above the forehead
      let locks = 0, all = 0;
      for (let x = -0.04; x <= 0.0401; x += 0.008) for (let y = 1.745; y <= 1.79; y += 0.005) {
        let high = 0, who = -1;
        for (let t = 0; t < tris.length; t += 3) {
          const [a, b, c] = [tris[t]! * 3, tris[t + 1]! * 3, tris[t + 2]! * 3], ax = pos[a]! - x, ay = pos[a + 1]! - y, bx = pos[b]! - x, by = pos[b + 1]! - y, cx = pos[c]! - x, cy = pos[c + 1]! - y;
          const u = bx * cy - cx * by, v = cx * ay - ax * cy, w = ax * by - bx * ay, s = u + v + w;
          if (Math.abs(s) < 1e-12 || u / s < 0 || v / s < 0 || w / s < 0) continue;
          const z = (pos[a + 2]! * u + pos[b + 2]! * v + pos[c + 2]! * w) / s;
          if (z > high) { high = z; who = top(id(tris[t]!)); }
        }
        if (who < 0) continue;
        all++;
        if (who !== mass[0]) locks++;
      }
      expect(all, cut).toBeGreaterThan(40);
      // (it was three tenths of it when tufts there were combed off over the forehead)
      expect(locks / all, cut).toBeGreaterThan(0.5);
    }
  });

  it("no beard lies across a mouth, near or at a middle distance", () => {
    for (const l of [0, 1]) for (const cut of ["beard_full", "beard_goatee"]) {
      const { pos, tris } = grown(kit, man([cut]), l);
      let over = 0, all = 0;
      for (let x = -0.018; x <= 0.0181; x += 0.003) for (let y = 1.584; y <= 1.5911; y += 0.0012) {
        all++;
        for (let t = 0; t < tris.length; t += 3) {
          const [a, b, c] = [tris[t]! * 3, tris[t + 1]! * 3, tris[t + 2]! * 3], ax = pos[a]! - x, ay = pos[a + 1]! - y, bx = pos[b]! - x, by = pos[b + 1]! - y, cx = pos[c]! - x, cy = pos[c + 1]! - y;
          const u = bx * cy - cx * by, v = cx * ay - ax * cy, w = ax * by - bx * ay, s = u + v + w;
          if (pos[a + 2]! > 0.08 && Math.abs(s) > 1e-12 && u / s >= 0 && v / s >= 0 && w / s >= 0) { over++; break; }
        }
      }
      // (a moustache's own edge may; with big triangles three quarters of it were covered)
      expect(over / all, `${cut} ${l}`).toBeLessThan(0.25);
    }
  });

  it("down the neck it comes to its lowest in the middle", () => {
    for (const cut of ["hair_b", "hair_crop"]) {
      const { g, pos, of } = grown(kit, man([cut]), 0), uv = g.getAttribute("uv").array, low = (from: number, to: number) => {
        // (its own locks, not the short hairs it's faded out in)
        const y = of(2).filter(i => uv[i * 2]! < 32768 && pos[i * 3 + 2]! < -0.02 && Math.abs(pos[i * 3]!) >= from && Math.abs(pos[i * 3]!) < to).map(i => pos[i * 3 + 1]!).sort((a, b) => a - b);
        return y[Math.floor(y.length * 0.02)]!;
      };
      expect(low(0, 0.015), cut).toBeLessThan(low(0.045, 0.06) - 0.006);
    }
  });

  it("nothing of it is in the head (but a root's own millimetre)", () => {
    for (const f of [man(["hair_b", "beard_full"]), aged()]) {
      const { pos, of } = grown(kit, f, 0), { off } = headOf(f);
      let worst = 0;
      for (const slot of [2, 14]) of(slot).forEach((i, n) => { if (n % 4 === 0) worst = Math.min(worst, off(pos, i).out); });
      expect(worst).toBeGreaterThan(-0.003);
    }
  });

  it("no scalp shows through: whatever way it's looked at, solid hair lies over it", () => {
    for (const [k, l] of [[kit, 0], [kit, 1], [lite, 0]] as const) {
      const f = man(["hair_b"]), { pos, meta, tris } = grown(k, f, l), { h } = headOf(f), skin = kit.piece("skin_m");
      // (the places well inside the hairline: every skin point round about is all hair)
      let bare = 0, seen = 0;
      for (let i = 0; i < skin.n; i++) {
        if (skin.paint![i * 4]! < 250 || skin.pos[i * 3 + 1]! < 1.66 || (skin.pos[i * 3 + 2]! > 0.05 && skin.pos[i * 3 + 1]! < 1.735)) continue;
        const o = [skin.pos[i * 3]!, skin.pos[i * 3 + 1]!, skin.pos[i * 3 + 2]!], m = [0, 1.62, 0.03], d = o.map((x, q) => x - m[q]!), r = Math.hypot(...d);
        seen++;
        if (!over(pos, meta, tris, m, d.map(x => x / r), r - 0.002)) bare++;
      }
      expect(h.at.length).toBeGreaterThan(0);
      expect(seen).toBeGreaterThan(150);
      // (at a middle distance a few places over the ears, at the hair's own edge: 5 of 189)
      expect(bare / seen, `level ${l}`).toBeLessThan(l ? 0.04 : 0.02);
    }
  });

  it("strands run on down the back of a head: they don't break off along a line across it", () => {
    let level = 0, torn = 0;
    for (const seed of [0, 1, 2, 3]) {
      const { g, pos, meta, tris } = grown(kit, man(["hair_b"], { ways: kit.header.ways.map((_, i) => 0.1 * seed * (i % 2)) }), 0), uv = g.getAttribute("uv").array;
      const name = (i: number) => [0, 1, 2].map(k => pos[i * 3 + k]!.toFixed(5)).join(), edges = new Map<string, number[]>();
      for (let t = 0; t < tris.length; t += 3) for (let k = 0; k < 3; k++) {
        const [a, b] = [tris[t + k]!, tris[t + ((k + 1) % 3)]!].sort((x, y) => (name(x) < name(y) ? -1 : 1)) as [number, number], e = name(a) + name(b);
        // (the mass's own: a lock's edge has one side)
        if (meta[a * 4]! !== 2 || pos[a * 3 + 2]! > -0.04 || pos[a * 3 + 1]! < 1.625 || pos[a * 3 + 1]! > 1.675 || Math.abs(pos[a * 3 + 1]! - pos[b * 3 + 1]!) > 0.004 || Math.hypot(pos[a * 3]! - pos[b * 3]!, pos[a * 3 + 2]! - pos[b * 3 + 2]!) < 0.007) continue;
        edges.set(e, [...(edges.get(e) ?? []), a]);
      }
      for (const [p, q, more] of edges.values()) if (q !== undefined && more === undefined) { level++; if (Math.abs(uv[p! * 2]! - uv[q * 2]!) / 65535 > 0.001) torn++; }
    }
    expect(level).toBeGreaterThan(100);
    expect(torn / level).toBeLessThan(0.04);
  });

  it("under what's on a head there's none of it: what shows below a cap does, and the beard", () => {
    const bare = grown(kit, man(["hair_b", "beard_short"]), 0);
    // (what's left has its locks closer, up to what a head may have)
    // (beside a face in a headcloth its temples are seen; below a cap or a helmet, the sides and the back)
    for (const [worn, most, up] of [["ghutra", 0.33, 1.70], ["gahfiya", 0.75, 1.735], ["cap_m", 0.75, 1.72], ["hardhat_m", 0.75, 1.72]] as const) {
      expect(kit.has(worn), worn).toBe(true);
      const { pos, of } = grown(kit, man(["hair_b", "beard_short", worn]), 0);
      expect(of(2).length, worn).toBeLessThan(bare.of(2).length * most);
      expect(Math.max(...of(2).map(i => pos[i * 3 + 1]!)), worn).toBeLessThan(up);
      expect(of(14).length, worn).toBeGreaterThan(bare.of(14).length * 0.8);
    }
  });

  it("the beard goes with the jaw and the smile, as the skin it's on does; the hair stays put", () => {
    const { g, pos, of } = grown(kit, man(["hair_b", "beard_full"]), 0), mime = g.getAttribute("aMime").array;
    const chin = of(14).filter(i => Math.abs(pos[i * 3]!) < 0.015 && pos[i * 3 + 1]! < 1.56 && pos[i * 3 + 2]! > 0.12), lip = of(14).filter(i => pos[i * 3 + 1]! > 1.603 && pos[i * 3 + 2]! > 0.12);
    const mean = (a: number[], k: number) => a.reduce((s, i) => s + mime[i * 4 + k]!, 0) / a.length / 127;
    expect(mean(chin, 1)).toBeGreaterThan(0.6);
    expect(Math.abs(mean(lip, 1))).toBeLessThan(0.2);
    expect(Math.max(...of(2).filter(i => pos[i * 3 + 1]! > 1.68).map(i => Math.abs(mime[i * 4 + 1]!)))).toBeLessThan(8);
  });
});

/** does solid hair lie over a place, `from` out along a line from the middle of the head? */
function over(pos: ArrayLike<number>, meta: ArrayLike<number>, tris: number[], o: number[], d: number[], from: number): boolean {
  for (let t = 0; t < tris.length; t += 3) {
    const [a, b, c] = [tris[t]! * 3, tris[t + 1]! * 3, tris[t + 2]! * 3], e = [0, 1, 2].map(k => pos[b + k]! - pos[a + k]!), f = [0, 1, 2].map(k => pos[c + k]! - pos[a + k]!);
    const p = [d[1]! * f[2]! - d[2]! * f[1]!, d[2]! * f[0]! - d[0]! * f[2]!, d[0]! * f[1]! - d[1]! * f[0]!], det = e[0]! * p[0]! + e[1]! * p[1]! + e[2]! * p[2]!;
    if (Math.abs(det) < 1e-14) continue;
    const s = [0, 1, 2].map(k => o[k]! - pos[a + k]!), u = (s[0]! * p[0]! + s[1]! * p[1]! + s[2]! * p[2]!) / det;
    if (u < -1e-6 || u > 1 + 1e-6) continue;
    const q = [s[1]! * e[2]! - s[2]! * e[1]!, s[2]! * e[0]! - s[0]! * e[2]!, s[0]! * e[1]! - s[1]! * e[0]!], v = (d[0]! * q[0]! + d[1]! * q[1]! + d[2]! * q[2]!) / det;
    if (v < -1e-6 || u + v > 1 + 1e-6) continue;
    if ((f[0]! * q[0]! + f[1]! * q[1]! + f[2]! * q[2]!) / det < from) continue;
    if ([a, b, c].every(i => meta[(i / 3) * 4 + 1]! > 4 + 251 * 0.9)) return true;
  }
  return false;
}
