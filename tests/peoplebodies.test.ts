import { readFileSync } from "node:fs";
import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { describe, expect, it } from "vitest";
import { buildFigure, mimeOf, type Figure } from "../src/engine/character/people/build";
import { BEARDS, SCALPS } from "../src/engine/character/people/cuts";
import { GROWN } from "../src/engine/character/people/groom";
import { PeopleKit, type Piece, type Sexed } from "../src/engine/character/people/kit";

const read = (f: string) => { const b = readFileSync(`public/assets/characters/people/${f}`); return PeopleKit.read(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, null); };
await MeshoptDecoder.ready;
const kit = read("people.bin"), lite = read("people-lite.bin");
const plain = (sex: Sexed, more: Partial<Figure> = {}): Figure => ({ sex, parts: [], face: 0, ways: kit.header.ways.map(() => 0), heavy: 0, thin: 0, muscle: 0, hair: 0, beard: 0, tache: 0, ...more });
const at = (g: THREE.BufferGeometry, i: number) => new THREE.Vector3().fromBufferAttribute(g.getAttribute("position") as THREE.BufferAttribute, i);
/** how wide and how deep a body is between two heights, arms left out */
const girth = (f: Figure, low: number, high: number) => {
  const g = buildFigure(kit, f, 0), b = new THREE.Box3(), skin = kit.piece(`skin_${f.sex}`), trunk = (i: number) => /spine|pelvis/.test(kit.header.bones[skin.bone[i * 4]!]!);
  for (let i = 0; i < skin.n; i++) { const p = at(g, i); if (trunk(i) && p.y > low && p.y < high) b.expandByPoint(p); }
  return b.getSize(new THREE.Vector3());
};

describe("builds", () => {
  it("the shade under a collar and an arm is drawn close up too, never so deep that it is a black patch when the arm moves away", () => {
    for (const name of ["dishdasha", "shirt_m", "skin_m"]) {
      const p = kit.piece(name), f = plain("m", { parts: name === "skin_m" ? [] : [name] }), dark = (level: number) => {
        const g = buildFigure(kit, f, level), s = g.getAttribute("aShade").array;
        let sum = 0; for (let i = 0; i < s.length / 4; i++) sum += 255 - s[i * 4]!; return sum;
      };
      expect(p.shade, name).toBeTruthy();
      expect(dark(0), name).toBeGreaterThan(1000);
      expect(dark(1), name).toBeLessThan(dark(0));
      if (name !== "skin_m") for (const level of [0, 1, 2]) {
        const s = buildFigure(kit, f, level).getAttribute("aShade").array; let least = 255;
        for (let i = kit.piece("skin_m").n + kit.piece("eyes_m").n; i < s.length / 4; i++) least = Math.min(least, s[i * 4]!);
        expect(least, `${name} ${level}`).toBeGreaterThan(125);
      }
    }
  });
  it("the ways and the shapes are those look.ts names, in this order", () => {
    expect(kit.header.shapes).toEqual(["heavy", "thin", "muscle", "belly", "frame", "aged"]);
    expect(kit.header.ways).toHaveLength(40);
    expect(kit.header.ways.slice(0, 12)).toEqual(["old", "african", "asian", "nose", "noseWide", "jaw", "round", "long", "cheeks", "eyes", "lips", "chin"]);
    expect(kit.header.ways.slice(26)).toEqual(["askewBrow", "askewEye", "askewNose", "askewMouth", "askewJaw", "squint", "smile", "press", "frown", "tilt", "size", "own", "child", "little"]);
    expect(lite.header.ways).toEqual(kit.header.ways);
  });

  it("each can be told from the others at 30 m: 4 cm or more of waist, shoulder or belly", () => {
    for (const s of ["m", "f"] as const) {
      const was = girth(plain(s), 1.0, 1.15);
      const is = (more: Partial<Figure>) => girth(plain(s, more), 1.0, 1.15).sub(was);
      expect(is({ heavy: 1 }).x, s).toBeGreaterThan(0.05);
      expect(is({ heavy: 1 }).z, s).toBeGreaterThan(0.06);
      expect(is({ belly: 1 }).z, s).toBeGreaterThan(0.06);
      expect(is({ thin: 1 }).x, s).toBeLessThan(-0.02);
      const chest = (more: Partial<Figure>) => girth(plain(s, more), 1.32, 1.42).x;
      expect(chest({ frame: 1 }) - chest({ frame: -1 }), s).toBeGreaterThan(0.05);
    }
  });

  it("nothing below the neck changes a head", () => {
    for (const s of ["m", "f"] as const) {
      const a = buildFigure(kit, plain(s), 0), b = buildFigure(kit, plain(s, { aged: 1, belly: 1 }), 0), top = kit.header.skeletons[s].height - 0.17;
      for (let i = 0; i < kit.piece(`skin_${s}`).n; i++) if (at(a, i).y > top) expect(at(a, i).distanceTo(at(b, i))).toBeLessThan(0.003);
    }
  });

  it("close-fitting clothes keep as far off the skin on every build", () => {
    for (const n of ["tshirt_m", "polo_m", "shirt_m", "jeans_m", "chinos_m", "suit_m", "tshirt_f", "jeans_f", "blouse_f"]) {
      const p = kit.piece(n), sex = p.sex as Sexed, skin = kit.piece(`skin_${sex}`);
      expect(p.bind, n).toBeTruthy();
      expect(p.moves, n).toBeNull();
      for (const more of [{ heavy: 1 }, { belly: 1 }, { thin: 1 }, { frame: 1 }]) {
        const a = buildFigure(kit, plain(sex, { parts: [n] }), 0), b = buildFigure(kit, plain(sex, { parts: [n], ...more }), 0);
        const from = a.getAttribute("position").count - p.n;
        let worst = 0;
        for (let i = 0; i < p.n; i++) {
          const j = p.bind![i * 4]!, go = at(b, from + i).sub(at(a, from + i)), skinGo = new THREE.Vector3();
          for (let c = 0; c < 3; c++) skinGo.addScaledVector(moveOf(skin, p.bind![i * 4 + c]!, more), p.bindw![i * 4 + c]! / 255);
          expect(j).toBeLessThan(skin.n);
          worst = Math.max(worst, go.distanceTo(skinGo));
        }
        expect(worst, `${n} ${JSON.stringify(more)}`).toBeLessThan(0.0005);
      }
    }
  });
  /** how far one point of a piece goes for a build */
  const moveOf = (p: Piece, i: number, more: Partial<Record<string, number>>) => {
    const v = new THREE.Vector3();
    kit.header.shapes.forEach((k, s) => { const m = p.moves?.[s], w = more[k] ?? 0; if (m && w) v.add(new THREE.Vector3(m.d[i * 4]!, m.d[i * 4 + 1]!, m.d[i * 4 + 2]!).multiplyScalar(m.by * w)); });
    return v;
  };
});

describe("hair and beards", () => {
  // (grown on each head by the game, not packed: groom.ts, cuts.ts; how they lie on it is groom.test.ts's)
  const HERS = ["pixie", "cloud", "ringlets", "pony", "braid", "bun", "long", "wave", "bob", "under"].map(n => `hair_${n}`), men = Object.keys(SCALPS).filter(n => !HERS.includes(n));
  const lit = (sex: Sexed, n: string, k: PeopleKit, level: number, more: Partial<Figure> = {}) => {
    const g = buildFigure(k, plain(sex, { parts: [n], hair: 0.004, beard: 0.004, tache: 0.004, ...more }), level), m = g.getAttribute("aMeta").array, ix = g.index!.array;
    let tris = 0, high = -1, low = 9, wide = 0;
    for (let t = 0; t < ix.length; t += 3) if (m[ix[t]! * 4 + 3]! >= GROWN) { tris++; const v = at(g, ix[t]!); high = Math.max(high, v.y); low = Math.min(low, v.y); wide = Math.max(wide, Math.abs(v.x)); }
    return { tris, high, low, wide };
  };
  it("there are a score of men's heads of hair, nine women's, and six beards; none of them is a cap in the kit any more", () => {
    expect(men.length).toBeGreaterThanOrEqual(20);
    expect(HERS.every(n => n in SCALPS)).toBe(true);
    expect(Object.keys(BEARDS)).toHaveLength(6);
    for (const k of [kit, lite]) expect(k.names.filter(n => /^(hair|beard)_/.test(n))).toEqual([]);
    for (const n of [...Object.keys(SCALPS), ...Object.keys(BEARDS)]) expect(kit.wears(n), n).toBe(true);
  });
  it("each is there at every distance, on a phone too, within its triangles", () => {
    // (a shaved head is all shadow: painted on the skin)
    for (const n of [...Object.keys(SCALPS).filter(n => n !== "hair_shaved"), ...Object.keys(BEARDS)]) {
      const sex = HERS.includes(n) ? "f" : "m", t = [lit(sex, n, kit, 0), lit(sex, n, kit, 1), lit(sex, n, kit, 2), lit(sex, n, lite, 0)].map(l => l.tris);
      expect(t[0], `${n} near`).toBeGreaterThan(300); expect(t[0], `${n} near`).toBeLessThan(10000);
      expect(t[1], `${n} middle`).toBeLessThan(1000);
      expect(t[2], `${n} far`).toBeLessThan(300);
      expect(t[3], `${n} on a phone`).toBeGreaterThan(20); expect(t[3], `${n} on a phone`).toBeLessThan(2600);
    }
  });
  it("they've shapes of their own: long hair hangs, a bob stops at the neck, an afro stands out all round", () => {
    const of = (n: string) => lit(HERS.includes(n) ? "f" : "m", n, kit, 0);
    expect(of("hair_long").low).toBeLessThan(of("hair_bob").low - 0.05);
    expect(of("hair_bob").low).toBeLessThan(1.62);
    expect(of("hair_afro").high).toBeGreaterThan(of("hair_tight").high + 0.015);
    expect(of("hair_afro").wide).toBeGreaterThan(of("hair_tight").wide + 0.015);
    expect(of("hair_mop").high).toBeGreaterThan(of("hair_fade").high + 0.005);
  });
});

describe("a face that can move", () => {
  const turn = (p: THREE.Vector3, y: number, z: number, a: number) => { const u = p.y - y, f = p.z - z; p.y = y + u * Math.cos(a) - f * Math.sin(a); p.z = z + u * Math.sin(a) + f * Math.cos(a); return p; };
  it("lids come down over the eyes, the jaw drops, and only near people carry it", () => {
    for (const s of ["m", "f"] as const) {
      const about = mimeOf(kit, plain(s))!, p = kit.piece(`skin_${s}`), g = buildFigure(kit, plain(s), 0);
      expect(g.getAttribute("aMime")).toBeTruthy();
      expect(buildFigure(kit, plain(s), 1).getAttribute("aMime")).toBeUndefined();
      expect(mimeOf(lite, plain(s))).toBeNull();
      const [e] = about.eyes;
      expect(e.x).toBeGreaterThan(0.025);
      let lid = 0, jaw = 0;
      for (let i = 0; i < p.n; i++) {
        const v = new THREE.Vector3().fromArray(p.pos, i * 3);
        if (Math.abs(v.x - e.x) < 0.006 && p.mime![i * 4]! > 20) lid = Math.min(lid, turn(v.clone(), e.y, e.z, (p.mime![i * 4]! / 127) * 1.2).y - v.y);
        if (Math.abs(v.x) < 0.01) jaw = Math.min(jaw, turn(v.clone(), ...about.hinge, (p.mime![i * 4 + 1]! / 127) * 0.5).y - v.y);
      }
      expect(lid, s).toBeLessThan(-0.006);
      expect(jaw, s).toBeLessThan(-0.012);
      // (eyes set further apart turn about their own middles)
      const w = kit.header.ways.map(k => (k === "apart" ? 1 : 0));
      expect(mimeOf(kit, plain(s, { ways: w }))!.eyes[0].x).toBeGreaterThan(e.x + 0.001);
    }
  });
  it("the eyes' piece keeps to the head; its teeth are behind shut lips, the lower ones going with the jaw", () => {
    for (const s of ["m", "f"] as const) {
      const p = kit.piece(`eyes_${s}`), lips = kit.header.skeletons[s].height, skin = kit.piece(`skin_${s}`);
      let k = 0, lip = 0;
      for (let i = 0; i < p.n; i++) if (p.pos[i * 3 + 2]! > p.pos[k * 3 + 2]!) k = i;
      for (let i = 0; i < skin.n; i++) if (Math.abs(skin.pos[i * 3 + 1]! - p.pos[k * 3 + 1]!) < 0.006 && Math.abs(skin.pos[i * 3]!) < 0.01) lip = Math.max(lip, skin.pos[i * 3 + 2]!);
      expect(p.pos[k * 3 + 2]!, s).toBeLessThan(lip - 0.002);
      let down = 0, still = 0;
      for (let i = 0; i < p.n; i++) {
        expect(p.pos[i * 3 + 1]!, `${s}: point ${i}`).toBeGreaterThan(lips - 0.30);
        expect(Math.abs(p.pos[i * 3]!), `${s}: point ${i}`).toBeLessThan(0.08);
        if (p.mime![i * 4 + 3] !== 127) { if (p.mime![i * 4 + 1]! > 60) down++; else if (Math.abs(p.mime![i * 4 + 1]!) < 3) still++; }
      }
      expect(down, s).toBeGreaterThan(50);
      expect(still, s).toBeGreaterThan(50);
    }
  });
  it("an open mouth shows a whole row of teeth, with nothing dark across it, on every face", () => {
    for (const s of ["m", "f"] as const) {
      const p = kit.piece(`eyes_${s}`), ix = p.lods[0]!, inside = [...Array(p.n).keys()].filter(i => p.mime![i * 4 + 3]! < 64);
      // (the dark of a mouth is one colour all over, and most of its points)
      const key = (i: number) => `${p.uv[i * 2]},${p.uv[i * 2 + 1]}`, many = new Map<string, number>();
      for (const i of inside) many.set(key(i), (many.get(key(i)) ?? 0) + 1);
      const dark = [...many].sort((a, b) => b[1] - a[1])[0]![0], upper = inside.filter(i => key(i) !== dark && p.mime![i * 4 + 1]! < 3);
      expect(upper.length, s).toBeGreaterThan(40);
      for (let way = -1; way < p.faces!.length; way++) {
        const m = p.faces![way], about = mimeOf(kit, plain(s))!;
        const v = [...Array(p.n).keys()].map(i => turn(new THREE.Vector3(...([0, 1, 2].map(k => p.pos[i * 3 + k]! + (m ? m.d[i * 4 + k]! * m.by : 0)) as [number, number, number])), ...about.hinge, (p.mime![i * 4 + 1]! / 127) * 0.5 * 0.35));
        const y = Math.min(...upper.map(i => v[i]!.y)) + 0.0025;
        for (let x = -0.010; x < 0.0101; x += 0.0025) {
          let near = -9, hit = -1;
          for (let t = 0; t < ix.length; t += 3) {
            const a = v[ix[t]!]!, b = v[ix[t + 1]!]!, c = v[ix[t + 2]!]!, d = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
            if (d <= 1e-12) continue; // (it looks the other way)
            const u = ((x - a.x) * (c.y - a.y) - (c.x - a.x) * (y - a.y)) / d, w = ((b.x - a.x) * (y - a.y) - (x - a.x) * (b.y - a.y)) / d, z = a.z + u * (b.z - a.z) + w * (c.z - a.z);
            if (u >= 0 && w >= 0 && u + w <= 1 && z > near) { near = z; hit = ix[t]!; }
          }
          expect(hit >= 0 && key(hit) !== dark, `${s}, ${way < 0 ? "plain" : kit.header.ways[way]}, ${(x * 1000).toFixed(0)} mm across`).toBe(true);
        }
      }
    }
  });
  it("every point knows how much of the sky it sees, and a covered wrist is darker than a bare one", () => {
    for (const n of kit.names) if (!/^(hair|beard)_/.test(n)) expect(kit.piece(n).shade, n).toBeTruthy();
    const bare = buildFigure(kit, plain("m"), 0).getAttribute("aShade"), under = buildFigure(kit, plain("m", { parts: ["dishdasha"] }), 0).getAttribute("aShade");
    let less = 0;
    for (let i = 0; i < kit.piece("skin_m").n; i++) { expect(under.getX(i)).toBeLessThanOrEqual(bare.getX(i) + 1e-6); if (under.getX(i) < bare.getX(i) * 0.5) less++; }
    expect(less).toBeGreaterThan(100);
  });
  it("what's worn on a head follows the face under it: no skin comes through a scarf, a cap, a headcloth or hair", () => {
    // (small pictures of heads: skin with what's worn on all four sides of it within a centimetre has come through)
    const N = 130, step = 0.002;
    const pic = (n: string, sex: "m" | "f", w: Record<string, number>, more: object, az: number) => {
      const f = { sex, parts: n === "hijab_a" ? [n, "underscarf"] : [n], face: 0, ways: kit.header.ways.map(k => w[k] ?? 0), heavy: 0, thin: 0, muscle: 0, hair: 0, beard: 0, tache: 0, ...more } as any;
      const g = buildFigure(kit, f, 0), P = g.getAttribute("position").array, ix = g.index!.array, sn = kit.piece(`skin_${sex}`).n, en = kit.piece(`eyes_${sex}`).n, H = kit.header.skeletons[sex].height, c = Math.cos(az), s = Math.sin(az), z = new Float32Array(N * N).fill(-9), id = new Int8Array(N * N);
      const X = (k: number) => (P[k * 3]! * c - P[k * 3 + 2]! * s) / step + N / 2, Y = (k: number) => (P[k * 3 + 1]! - H + 0.24) / step, Z = (k: number) => P[k * 3 + 2]! * c + P[k * 3]! * s;
      for (let t = 0; t < ix.length; t += 3) { const a = ix[t]!, b = ix[t + 1]!, d = ix[t + 2]!; if (P[a * 3 + 1]! < H - 0.33) continue;
        const ax = X(a), ay = Y(a), bx = X(b), by = Y(b), dx = X(d), dy = Y(d), area = (bx - ax) * (dy - ay) - (dx - ax) * (by - ay), skin = a < sn + en; if (area === 0 || (skin && area < 0)) continue;
        for (let y = Math.max(0, Math.ceil(Math.min(ay, by, dy))); y <= Math.min(N - 1, Math.max(ay, by, dy)); y++) for (let x = Math.max(0, Math.ceil(Math.min(ax, bx, dx))); x <= Math.min(N - 1, Math.max(ax, bx, dx)); x++) {
          const u = ((bx - x) * (dy - y) - (dx - x) * (by - y)) / area, v = ((dx - x) * (ay - y) - (ax - x) * (dy - y)) / area, q = 1 - u - v; if (u < -1e-6 || v < -1e-6 || q < -1e-6) continue;
          const zz = u * Z(a) + v * Z(b) + q * Z(d), o = y * N + x; if (zz > z[o]!) { z[o] = zz; id[o] = skin ? 1 : 2; } } }
      return id; };
    const through = (id: Int8Array) => { let n = 0; for (let y = 6; y < N - 6; y++) for (let x = 6; x < N - 6; x++) if (id[y * N + x] === 1) { const see = (dx: number, dy: number) => { for (let k = 1; k <= 5; k++) if (id[(y + dy * k) * N + x + dx * k] === 2) return true; return false; }; if (see(1, 0) && see(-1, 0) && see(0, 1) && see(0, -1)) n++; } return n * (step * 100) ** 2; };
    for (const [n, sex] of [["hijab_a", "f"], ["hijab_b", "f"], ["cap_m", "m"], ["ghutra", "m"]] as const) {
      const at = (w: Record<string, number>, more: object = {}) => Math.max(...[-0.7, 0.4].map(a => through(pic(n, sex, w, more, a)))), was = at({});
      for (const k of ["long", "forehead", "jaw", "asian"]) expect(at({ [k]: 1 }), `${n}, ${k}: cm2`).toBeLessThan(was + 0.8);
      expect(at({}, { heavy: 1 }), `${n}, heavy: cm2`).toBeLessThan(was + 0.8);
    }
  });
  it("far off, what's under a pixel isn't drawn and a bag is a few faces, on phones too", () => {
    const far = (k: PeopleKit, n: string) => { const p = k.piece(n), ix = p.lods[p.lods.length - 1]!; return ix[0] === ix[1] ? 0 : ix.length / 3; };
    for (const k of [kit, lite]) {
      for (const n of ["watch_m", "watch_f", "ring_m", "ring_f", "pen_m", "lanyard_m", "lanyard_f"]) expect(far(k, n), n).toBe(0);
      for (const n of ["shoulderbag_f", "shoulderbag_f2", "backpack_m", "backpack_f", "crossbag_m", "crossbag_f"]) { expect(far(k, n), n).toBeGreaterThan(8); expect(far(k, n), n).toBeLessThan(60); }
    }
  });
  it("a robe's shoulders go with the arms, on both sides, whatever headcloth it was made under", () => {
    const p = kit.piece("dishdasha"), bones = kit.header.bones, held = { l: 0, r: 0 }, there = { l: 0, r: 0 };
    for (let i = 0; i < p.n; i++) {
      const x = p.pos[i * 3]!, y = p.pos[i * 3 + 1]!, s = x > 0 ? "l" : "r";
      if (Math.abs(x) < 0.17 || y < 1.36 || y > 1.5) continue;
      there[s]++;
      for (let k = 0; k < 4; k++) if (bones[p.bone[i * 4 + k]!] === "spine_02" && p.wgt[i * 4 + k]! > 60) held[s]++;
    }
    expect(Math.min(there.l, there.r)).toBeGreaterThan(50);
    expect(held).toEqual({ l: 0, r: 0 });
  });
});
