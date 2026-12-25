import { readFileSync } from "node:fs";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type * as THREE from "three";
import { describe, expect, it } from "vitest";
import { buildFigure, type Figure } from "../src/engine/character/people/build";
import { GROWN, Head } from "../src/engine/character/people/groom";
import { PeopleKit } from "../src/engine/character/people/kit";

const read = (f: string) => { const b = readFileSync(`public/assets/characters/people/${f}`); return PeopleKit.read(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, null); };
await MeshoptDecoder.ready;
const kit = read("people.bin"), lite = read("people-lite.bin");
const man = (parts: string[], more: Partial<Figure> = {}): Figure => ({ sex: "m", parts, face: 0, ways: kit.header.ways.map(() => 0), heavy: 0, thin: 0, muscle: 0, hair: 0.004, beard: 0.004, tache: 0.004, ...more });
const aged = () => man(["hair_b", "beard_full"], { ways: kit.header.ways.map((_, i) => (i === 0 ? 0.9 : i % 5 === 0 ? 0.6 : -0.2)) });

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
  const skin = kit.piece("skin_m"), g = buildFigure(kit, { ...f, parts: [], hair: 0, beard: 0, tache: 0 }, 0), h = new Head(skin, (g.getAttribute("position").array as Float32Array).slice(0, skin.n * 3), 0, [], []);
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
      expect(many(kit, 0), who).toBeGreaterThan(4000);
      expect(many(kit, 1), who).toBeLessThan(1000);
      expect(many(kit, 2), who).toBeLessThan(300);
      expect(many(lite, 0), who).toBeLessThan(2600);
      expect(many(lite, 1), who).toBeLessThan(300);
      expect(many(lite, 1), who).toBeGreaterThan(60);
    }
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
      for (let i = 0; i < skin.n; i += 3) {
        if (skin.paint![i * 4]! < 250 || skin.pos[i * 3 + 1]! < 1.66) continue;
        const o = [skin.pos[i * 3]!, skin.pos[i * 3 + 1]!, skin.pos[i * 3 + 2]!], m = [0, 1.62, 0.03], d = o.map((x, q) => x - m[q]!), r = Math.hypot(...d);
        seen++;
        if (!over(pos, meta, tris, m, d.map(x => x / r), r - 0.002)) bare++;
      }
      expect(h.at.length).toBeGreaterThan(0);
      expect(seen).toBeGreaterThan(60);
      expect(bare / seen, `level ${l}`).toBeLessThan(0.02);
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
    // (beside a face in a headcloth its temples are seen; below a cap or a helmet, the sides and the back)
    for (const [worn, most, up] of [["ghutra", 0.2, 1.70], ["gahfiya", 0.6, 1.72], ["cap_m", 0.6, 1.72], ["hardhat_m", 0.6, 1.72]] as const) {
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
