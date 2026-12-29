/**
 * What people wear and carry, as the wardrobe tools make it (tools/people/headcloth.py, hats.py, specs.py,
 * carry.py, ease.py): read from the packed kit. The first test holds always: the pieces are there by these names.
 * The others are of pieces as they are made from the review on (levels modelled by hand, nothing welded in a hand);
 * a kit packed before that is known by having no shoulder bag, and they wait for the next one.
 */
import { readFileSync } from "node:fs";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { describe, expect, it } from "vitest";
import { DRESSES } from "../src/engine/character/people/dresses";
import { PeopleKit } from "../src/engine/character/people/kit";

const people = "public/assets/characters/people/";
const buf = (f: string) => { const b = readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
await MeshoptDecoder.ready;
const kit = PeopleKit.read(buf(`${people}people.bin`), null);
const lite = PeopleKit.read(buf(`${people}people-lite.bin`), null);
// (and what a phone fetches after the start)
lite.join(buf(`${people}people-lite-more.bin`));
type V = readonly [number, number, number];
/** a piece's points (at rest: arms out along x); with a level, only those that level draws */
const points = (name: string, level = -1, k = kit): V[] => {
  const p = k.piece(name), all = Array.from({ length: p.n }, (_, i) => [p.pos[i * 3]!, p.pos[i * 3 + 1]!, p.pos[i * 3 + 2]!] as const);
  return level < 0 ? all : [...new Set(p.lods[level]!)].map(i => all[i]!);
};
const span = (v: V[], k: 0 | 1 | 2) => [Math.min(...v.map(p => p[k])), Math.max(...v.map(p => p[k]))] as const;
/** triangles drawn at each level (a level of one triangle with no size draws nothing) */
const triangles = (k: PeopleKit, name: string) => k.piece(name).lods.map(l => (l.length === 3 && l[0] === l[1] ? 0 : l.length / 3));
/** A piece looked at from behind (the near level, each pixel its nearest face): the share of what is seen that is a
 * face's unlit side, and the largest single such face's share */
function insideSeenFromBehind(name: string, px = 240): { share: number; most: number } {
  const p = kit.piece(name), ix = p.lods[0]!, lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  for (let i = 0; i < p.n; i++) for (const k of [0, 1]) { lo[k] = Math.min(lo[k]!, p.pos[i * 3 + k]!); hi[k] = Math.max(hi[k]!, p.pos[i * 3 + k]!); }
  const s = (px - 1) / Math.max(hi[0]! - lo[0]!, hi[1]! - lo[1]!), depth = new Float32Array(px * px).fill(Infinity), face = new Int32Array(px * px).fill(-1);
  const inside: boolean[] = [];
  for (let t = 0; t < ix.length / 3; t++) {
    const [a, b, c] = [0, 1, 2].map(k => { const i = ix[t * 3 + k]!; return [(p.pos[i * 3]! - lo[0]!) * s, (p.pos[i * 3 + 1]! - lo[1]!) * s, p.pos[i * 3 + 2]!] as const; }) as [V, V, V];
    const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
    // (the eye looks along +z: a face wound to look that way shows its back)
    inside.push((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0);
    if (Math.abs(d) < 1e-9) continue;
    for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))); y <= Math.min(px - 1, Math.ceil(Math.max(a[1], b[1], c[1]))); y++)
      for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))); x <= Math.min(px - 1, Math.ceil(Math.max(a[0], b[0], c[0]))); x++) {
        const u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d, v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d, w = 1 - u - v;
        if (u < 0 || v < 0 || w < 0) continue;
        const z = u * a[2] + v * b[2] + w * c[2];
        if (z < depth[y * px + x]!) { depth[y * px + x] = z; face[y * px + x] = t; }
      }
  }
  const by = new Map<number, number>();
  let all = 0, bad = 0;
  for (const t of face) if (t >= 0) { all++; if (inside[t]) { bad++; by.set(t, (by.get(t) ?? 0) + 1); } }
  return { share: bad / all, most: Math.max(0, ...by.values()) / all };
}
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
const FRAMES = (s: string) => ["glasses", "glasses2", "glasses3", "glasses4", "glasses5", "shades", "shades2", "shades3"].map(n => (/\d$/.test(n) ? `${n.slice(0, -1)}_${s}${n.slice(-1)}` : `${n}_${s}`));
const DRAPES = ["ghutra", "ghutra_back", "ghutra_over", "ghutra_peak"];
const WORN = ["watch_m", "watch_f", "ring_m", "ring_f", "lanyard_m", "lanyard_f", "crossbag_m", "crossbag_f", "backpack_m", "backpack_f", "toolbelt_m"];
/** the kit has the pieces as they are made since the review */
const now = kit.names.includes("shoulderbag_f");

describe("the wardrobe's pieces", () => {
  it("are in the kit, near and on phones, by the names people wear them by", () => {
    for (const n of [...DRAPES, "agal", "agal_back", "agal_askew", "helmet_m", "hardhat_m", "cap_m", "hijab_a", "hijab_b", "niqab", ...FRAMES("m"), ...FRAMES("f"), ...WORN]) {
      expect(kit.names, n).toContain(n);
      expect(lite.names, n).toContain(n);
    }
    // none of them made of a downloaded pack
    const by = new Set(kit.header.parts.filter(p => /^(helmet|cap|hardhat|glasses|shades|watch|ring|lanyard|crossbag|backpack|toolbelt|shoulderbag)/.test(p.name)).map(p => p.by).filter(Boolean));
    expect([...by]).toEqual([]);
  });
});

describe("the ghutra and the agal", () => {
  it("is worn four ways: both ends forward, both thrown back, one across to the far shoulder, back with a peak", () => {
    // how much of the cloth lies on the chest, on the wearer's left and right
    const onChest = (n: string) => { const v = points(n).filter(p => p[2] > 0.07 && p[1] < 1.42); return [v.filter(p => p[0] > 0.04).length, v.filter(p => p[0] < -0.04).length]; };
    const [front, back, over, peak] = DRAPES.map(onChest) as [number[], number[], number[], number[]];
    expect(Math.min(...front)).toBeGreaterThan(30);
    expect(Math.max(...back)).toBeLessThan(Math.min(...front) / 4);
    expect(Math.max(...peak)).toBeLessThan(Math.min(...front) / 4);
    expect(Math.max(...over)).toBeGreaterThan(30);
    // and each is as light as the first, at every level, on phones too
    const first = triangles(kit, "ghutra");
    for (const n of DRAPES) triangles(kit, n).forEach((t, l) => expect(Math.abs(t - first[l]!), `${n} level ${l}`).toBeLessThan(first[l]! * 0.03 + 3));
  });

  it.skipIf(!now)("thrown back, the ends show a lit outside, not the cloth's inside; one end across goes to the far shoulder; the peak stands out", () => {
    // behind the shoulders the cloth faces away from the body (its normals point back) and is no darker than the rest
    for (const n of ["ghutra_back", "ghutra_peak"]) {
      const p = kit.piece(n), v = points(n);
      const behind = v.map((_, i) => i).filter(i => v[i]![2] < -0.07 && v[i]![1] < 1.5 && Math.abs(v[i]![0]) > 0.08);
      expect(behind.length, n).toBeGreaterThan(100);
      expect(mean(behind.map(i => p.nrm[i * 4 + 2]!)), `${n} faces back`).toBeLessThan(-35);
      // (and seen from behind hardly any of it shows its unlit side: one face left that way is a dark wedge on the shoulder blade)
      const seen = insideSeenFromBehind(n);
      expect(seen.share, `${n}: share showing its inside`).toBeLessThan(0.02);
      expect(seen.most, `${n}: the largest face showing its inside`).toBeLessThan(0.0018);
      expect(mean(behind.map(i => p.shade![i * 4]!)), `${n} is lit`).toBeGreaterThan(0.9 * mean(v.map((_, i) => p.shade![i * 4]!)));
    }
    // across: one side has its end high on the chest and shoulder (above the breast), the other hangs down the front
    const high = (s: number) => points("ghutra_over").filter(p => p[0] * s > 0.10 && p[1] > 1.40 && p[1] < 1.52 && p[2] > -0.05).length;
    expect(Math.max(high(1), high(-1))).toBeGreaterThan(40);
    // the peak: the fold over the forehead stands further forward and lower than the plain drape's
    const brow = (n: string) => Math.max(...points(n).filter(p => Math.abs(p[0]) < 0.012 && p[1] > 1.6).map(p => p[2]));
    expect(brow("ghutra_peak")).toBeGreaterThan(brow("ghutra") + 0.012);
    // made at the packer's sizes, so that it never thins them again (that would tear the turned faces from the rest)
    for (const n of DRAPES) { const t = triangles(kit, n); expect(t[0], n).toBeLessThanOrEqual(2200); expect(t[1], n).toBeLessThanOrEqual(890); expect(t[2], n).toBeLessThanOrEqual(222); }
  });

  it("the agal is two cords a finger thick, and sits level, pushed back or askew", () => {
    const front = (n: string) => points(n).filter(p => Math.abs(p[0]) < 0.012 && p[2] > 0.1), rear = (n: string) => points(n).filter(p => Math.abs(p[0]) < 0.012 && p[2] < 0.0);
    const mid = (v: (readonly [number, number, number])[]) => (span(v, 1)[0] + span(v, 1)[1]) / 2;
    const tall = span(front("agal"), 1);
    expect(tall[1] - tall[0]).toBeLessThan(0.027); // (it was 36 mm: two cords as thick as a thumb)
    expect(tall[1] - tall[0]).toBeGreaterThan(0.018);
    // pushed back: its front is higher on the forehead, its back no higher
    expect(mid(front("agal_back"))).toBeGreaterThan(mid(front("agal")) + 0.005);
    expect(mid(rear("agal_back"))).toBeLessThan(mid(rear("agal")) + 0.002);
    // askew: one side higher than the other
    const side = (n: string, s: number) => mid(points(n).filter(p => p[0] * s > 0.06 && Math.abs(p[2] - 0.06) < 0.02));
    expect(Math.abs(side("agal_askew", 1) - side("agal_askew", -1))).toBeGreaterThan(0.006);
    expect(Math.abs(side("agal", 1) - side("agal", -1))).toBeLessThan(0.003);
  });
});

describe("hats", () => {
  it("the rider's helmet comes down over the ears and has a strap under the chin", () => {
    const v = points("helmet_m"), skin = points("skin_m");
    const chin = Math.min(...skin.filter(p => Math.abs(p[0]) < 0.01 && p[2] > 0.11 && p[1] > 1.45).map(p => p[1]));
    expect(span(v, 1)[0]).toBeLessThan(chin + 0.03);          // the strap
    expect(span(v, 0)[1]).toBeGreaterThan(0.105);             // the shell stands off the ears
    expect(span(v, 1)[1]).toBeLessThan(1.80);
  });

  it.skipIf(!now)("are made for each distance (never thinned: a thinned peak folds through itself), and stay off the brows", () => {
    const skin = points("skin_m"), eye = kit.header.skeletons.m.mime!.eyes[0]![1];
    const face = skin.filter(p => Math.abs(p[0]) < 0.05 && p[2] > 0.07 && p[1] > eye);
    for (const [n, most] of [["cap_m", [1300, 280, 80]], ["hardhat_m", [1500, 380, 110]], ["helmet_m", [1500, 380, 80]]] as const) {
      const t = triangles(kit, n);
      t.forEach((x, l) => expect(x, `${n} level ${l}`).toBeLessThanOrEqual(most[l]!));
      expect(t[1], n).toBeGreaterThan(200);
      expect(triangles(lite, n)[0], n).toBe(t[1]);
      for (const l of [0, 1, 2]) {
        // nothing of the hat lies on the forehead below its rim: in front of the face, all of it is over the brows
        const front = points(n, l).filter(p => Math.abs(p[0]) < 0.05 && p[2] > 0.07 && p[1] < eye + 0.08 && p[1] > eye - 0.03);   // (not the strap)
        const low = front.filter(p => p[1] < eye + 0.02);
        expect(low.length, `${n} level ${l}: below the brows`).toBe(0);
        // and what is in front of the forehead stands off it (a sweatband may touch; nothing is sunk in the skin)
        for (const p of front.filter(q => q[2] < 0.14)) {
          const near = face.filter(q => Math.abs(q[0] - p[0]) < 0.006 && Math.abs(q[1] - p[1]) < 0.006);
          if (near.length) expect(p[2], `${n} level ${l}`).toBeGreaterThan(Math.max(...near.map(q => q[2])) - 0.006);
        }
      }
    }
  });
});

describe("glasses and sunglasses", () => {
  it("there are eight frames a sex, each of its own shape, and their arms go in behind the ears", () => {
    for (const s of ["m", "f"]) {
      const shapes = new Set<string>();
      for (const n of FRAMES(s)) {
        const v = points(n), z = span(v, 2), front = v.filter(p => p[2] > z[1] - 0.012), tips = v.filter(p => p[2] < z[0] + 0.006);
        shapes.add(`${(span(front, 0)[1] * 500).toFixed(0)} ${((span(front, 1)[1] - span(front, 1)[0]) * 500).toFixed(0)} ${n.startsWith("shades")}`);
        // the arms run back at least 11 cm from the lenses, and end nearer the head than they ran: tucked in behind the ear
        // (drawn on down behind it, the hook came out through the ear's hollow as a loose stub)
        expect(z[1] - z[0], n).toBeGreaterThan(0.11);
        const ran = v.filter(p => p[2] < z[0] + 0.05 && p[2] > z[0] + 0.03);
        expect(Math.max(...tips.map(p => Math.abs(p[0]))), n).toBeLessThan(Math.max(...ran.map(p => Math.abs(p[0]))) - 0.001);
      }
      expect(shapes.size, s).toBe(8);
    }
  });

  it.skipIf(!now)("each level is modelled, whole and no heavier than the old frames: 480 near, 130 on a phone, 44 far", () => {
    for (const s of ["m", "f"]) for (const n of FRAMES(s)) {
      const t = triangles(kit, n);
      expect(t[0], n).toBeLessThanOrEqual(480);
      expect(t[0], n).toBeGreaterThan(380);
      expect(t[1], n).toBeLessThanOrEqual(130);
      expect(t[2], n).toBeLessThanOrEqual(44);
      expect(triangles(lite, n)[0], n).toBe(t[1]);
      const near = points(n, 0);
      for (const l of [1, 2]) {
        const v = points(n, l);
        // the whole frame is there at every level: as wide and as tall, its arms as long (to the ear at least)
        expect(span(v, 0)[1], `${n} level ${l}`).toBeGreaterThan(span(near, 0)[1] - (l === 1 ? 0.002 : 0.014));
        const tall = (q: V[]) => { const f = q.filter(p => p[2] > span(q, 2)[1] - 0.03); return span(f, 1)[1] - span(f, 1)[0]; };
        expect(tall(v), `${n} level ${l}`).toBeGreaterThan(tall(near) * 0.8);
        expect(span(v, 2)[1] - span(v, 2)[0], `${n} level ${l}`).toBeGreaterThan(0.09);
        // and in one piece or a few (thinned, wire rims broke into dashes: dozens of loose bits)
        const tri = kit.piece(n).lods[l]!, pos = kit.piece(n).pos, id = new Map<string, number>(), up: number[] = [];
        const at = (i: number) => { const k = `${Math.round(pos[i * 3]! * 2e4)} ${Math.round(pos[i * 3 + 1]! * 2e4)} ${Math.round(pos[i * 3 + 2]! * 2e4)}`; if (!id.has(k)) { id.set(k, up.length); up.push(up.length); } return id.get(k)!; };
        const top = (i: number): number => (up[i] === i ? i : (up[i] = top(up[i]!)));
        for (let i = 0; i < tri.length; i += 3) { const a = top(at(tri[i]!)), b = top(at(tri[i + 1]!)), c = top(at(tri[i + 2]!)); up[b] = a; up[top(c)] = a; }
        expect(new Set(up.map((_, i) => top(i))).size, `${n} level ${l}: loose bits`).toBeLessThanOrEqual(9);
      }
    }
  });

  it.skipIf(!now)("the arms pass outside the temples: nowhere between lens and ear are they in the head", () => {
    for (const s of ["m", "f"]) {
      const skin = points(`skin_${s}`).filter(p => p[1] > 1.55);
      for (const n of FRAMES(s)) {
        const v = points(n, 0), z = span(v, 2);
        // (from a finger's breadth behind the lenses' corners to where the ear begins)
        for (const p of v.filter(q => q[2] < z[1] - 0.06 && q[2] > z[0] + 0.035)) {
          const near = skin.filter(q => q[0] * p[0] > 0 && Math.abs(q[1] - p[1]) < 0.008 && Math.abs(q[2] - p[2]) < 0.008);
          if (near.length) expect(Math.abs(p[0]), n).toBeGreaterThan(Math.max(...near.map(q => Math.abs(q[0]))) + 0.001);
        }
      }
    }
  });
});

describe("the abaya's cuts", () => {
  it.skipIf(!now)("the wide abaya is fuller than the plain one at the hem and deep in the sleeve, as long, and no heavier", () => {
    const a = points("abaya"), b = points("abaya_wide");
    const at = (v: V[], lo: number, hi: number, k: 0 | 2) => { const s = span(v.filter(p => p[1] > lo && p[1] < hi), k); return s[1] - s[0]; };
    expect(at(b, 0.1, 0.2, 2), "front to back above the hem").toBeGreaterThan(at(a, 0.1, 0.2, 2) + 0.02);
    // the sleeve's mouth: how far the cloth at the wrist goes up and down
    const mouth = (v: V[]) => { const x = Math.max(...v.map(p => p[0])); const s = span(v.filter(p => p[0] > x - 0.04), 1); return s[1] - s[0]; };
    expect(mouth(b), "sleeve's mouth").toBeGreaterThan(mouth(a) + 0.08);
    expect(Math.abs(span(b, 1)[0] - span(a, 1)[0]), "hem").toBeLessThan(0.03);
    for (const k of [0, 1, 2]) expect(triangles(kit, "abaya_wide")[k]!, `level ${k}`).toBeLessThanOrEqual(triangles(kit, "abaya")[k]! + 2);
    expect(triangles(lite, "abaya_wide")[0]).toBe(triangles(kit, "abaya_wide")[1]);
  });
});

describe("what is worn and carried", () => {
  it.skipIf(!now)("is cheap: under 400 triangles near, 60 on a phone, a box or nothing far off", () => {
    const carried = kit.names.filter(n => /^(watch|ring|lanyard|crossbag|backpack|toolbelt|shoulderbag|pen)_/.test(n));
    expect(carried.length).toBe(14);
    for (const n of carried) {
      const t = triangles(kit, n);
      expect(t[0], n).toBeLessThanOrEqual(400);
      expect(t[1], n).toBeLessThanOrEqual(60);
      expect(t[2], n).toBeLessThanOrEqual(/^(crossbag|backpack|shoulderbag)/.test(n) ? 12 : 0);
      expect(triangles(lite, n)[0], n).toBe(t[1]);
      // (it hides no skin: it has no bit among the garments, which are 31 a sex at most)
      expect(kit.header.covers?.[n], n).toBeUndefined();
    }
  });

  it.skipIf(!now)("where a thrown headcloth lies in layers the layers go by the same bones, so one doesn't come through the other", () => {
    // (each layer went by the bones of its own stretch of the sheet: as the man stood, the edge of the one under came
    // through the one over it as a grey patch on the shoulder blade, on the player's back too)
    for (const g of ["ghutra_back", "ghutra_peak", "ghutra_over"]) {
      const p = kit.piece(g), nb = kit.header.bones.length;
      const W = Array.from({ length: p.n }, (_, i) => { const v = new Float32Array(nb); for (let k = 0; k < 4; k++) v[p.bone[i * 4 + k]!] += p.wgt[i * 4 + k]! / 255; return v; });
      let pairs = 0, sum = 0;
      for (let i = 0; i < p.n; i++) for (let j = i + 1; j < p.n; j++) {
        if (p.pos[i * 3 + 1]! > 1.45 || p.pos[j * 3 + 1]! > 1.45) continue;
        const d = Math.hypot(p.pos[i * 3]! - p.pos[j * 3]!, p.pos[i * 3 + 1]! - p.pos[j * 3 + 1]!, p.pos[i * 3 + 2]! - p.pos[j * 3 + 2]!);
        if (d > 0.02 || d < 1e-5) continue;
        let e = 0;
        for (let b = 0; b < nb; b++) e += Math.abs(W[i]![b]! - W[j]![b]!);
        pairs++; sum += e / 2;
      }
      expect(pairs, g).toBeGreaterThan(200);
      // (how far the shares of two points within 2 cm of each other differ, on average: 0.042 to 0.057 before)
      expect(sum / pairs, g).toBeLessThan(0.039);
    }
  });

  it.skipIf(!now)("a pen stands in the dishdasha's breast pocket: on the wearer's left, its cap above the pocket, lying on the cloth", () => {
    const pen = points("pen_m"), robe = points("dishdasha");
    const [x0, x1] = span(pen, 0), [y0, y1] = span(pen, 1), [z0, z1] = span(pen, 2);
    expect(x0).toBeGreaterThan(0.04);
    expect(x1).toBeLessThan(0.12);
    expect(y1 - y0).toBeGreaterThan(0.025);
    expect(y1 - y0).toBeLessThan(0.05);
    // the cloth it is clipped to: the robe's front, round about it
    const cloth = robe.filter(p => p[2] > 0 && Math.abs(p[0] - (x0 + x1) / 2) < 0.03 && Math.abs(p[1] - (y0 + y1) / 2) < 0.03).map(p => p[2]);
    expect(cloth.length).toBeGreaterThan(3);
    expect(z1, "not sunk in the robe").toBeGreaterThan(Math.max(...cloth) + 0.003);
    expect(z0, "nor hanging off it").toBeLessThan(Math.max(...cloth) + 0.012);
    expect(triangles(kit, "pen_m")).toEqual([36, 4, 0]);
    // and it goes with that cloth all of a piece, by the bones of the robe's points beside it (bound point by point
    // to the skin its two ends went by different shares)
    const P = kit.piece("pen_m"), R = kit.piece("dishdasha");
    const share = (q: typeof P, i: number) => { const m = new Map<number, number>(); for (let k = 0; k < 4; k++) if (q.wgt[i * 4 + k]) m.set(q.bone[i * 4 + k]!, (m.get(q.bone[i * 4 + k]!) ?? 0) + q.wgt[i * 4 + k]! / 255); return m; };
    const mine = share(P, 0);
    for (let i = 1; i < P.n; i++) for (const [b, v] of share(P, i)) expect(Math.abs(v - (mine.get(b) ?? 0)), `point ${i}, bone ${kit.header.bones[b]}`).toBeLessThan(0.02);
    let near = 0, d = 9;
    for (let i = 0; i < R.n; i++) { const e = Math.hypot(R.pos[i * 3]! - (x0 + x1) / 2, R.pos[i * 3 + 1]! - y0, R.pos[i * 3 + 2]! - z0); if (e < d) { d = e; near = i; } }
    const cloths = share(R, near);
    for (const [b, v] of mine) expect(Math.abs(v - (cloths.get(b) ?? 0)), `${kit.header.bones[b]}: the pen ${v.toFixed(2)}, the robe beside it ${(cloths.get(b) ?? 0).toFixed(2)}`).toBeLessThan(0.25);
  });

  it.skipIf(!now)("nothing is welded into a hand: phones, bags and prayer beads there are the animation's", () => {
    for (const n of kit.names) expect(/^(phone|handbag|misbaha)_/.test(n), n).toBe(false);
  });

  it.skipIf(!now)("an open abaya's sleeves end past every cuff worn in them, near and in the middle distance", () => {
    for (const l of [0, 1]) for (const S of [1, -1]) {
      const end = (n: string) => Math.max(...points(n, l).filter(p => p[0] * S > 0.3).map(p => p[0] * S));
      for (const n of DRESSES.abayaOpen.oneOf![1]!.flatMap(([, p]) => p).map(p => p.split("?")[0]!).filter(n => /^(dress|blouse|tunic|shirt)/.test(n))) expect(end(n), `${n}, level ${l}`).toBeLessThan(end("abaya_open") - 0.004);
    }
  });

  it.skipIf(!now)("the watch is at the wrist, clear of the cuffs of a dishdasha, a kameez and an abaya", () => {
    for (const [watch, sleeves] of [["watch_m", ["dishdasha", "kameez_m"]], ["watch_f", ["abaya"]]] as const) {
      const w = points(watch), [x0, x1] = span(w, 0);
      expect(x0, watch).toBeGreaterThan(0.6);                 // the left wrist (arms out along x)
      const wrist = Math.max(...points(`skin_${watch.slice(-1)}`).map(p => p[0])) - 0.19;   // (a hand is 19 cm to the fingertips)
      expect(Math.abs((x0 + x1) / 2 - wrist), watch).toBeLessThan(0.035);
      // a cuff may lie over the watch's near edge, as on any arm, but never over its face
      for (const n of sleeves.filter(n => kit.names.includes(n))) expect(Math.max(...points(n).filter(p => p[0] > 0.3).map(p => p[0])), `${watch} under ${n}`).toBeLessThan((x0 + x1) / 2 - 0.003);
    }
  });

  it.skipIf(!now)("the tool belt's pouches hang behind the hips, clear of the hands; bags hang beside or behind, not where a hand rests", () => {
    const belt = points("toolbelt_m"), y = span(belt, 1);
    const pouches = belt.filter(p => p[1] < y[0] + 0.035);   // (what hangs lowest)
    expect(pouches.length).toBeGreaterThan(10);
    expect(Math.max(...pouches.map(p => p[2]))).toBeLessThan(-0.04);
    // the cross-body bag: on the front of one hip, inside where the arm hangs (the hand rests at x about 0.25, z about 0)
    for (const s of ["m", "f"]) {
      const bag = points(`crossbag_${s}`).filter(p => p[1] < 1.02);
      expect(mean(bag.map(p => p[2])), s).toBeGreaterThan(0.08);
      expect(Math.max(...bag.map(p => Math.abs(p[0]))), s).toBeLessThan(0.22);
    }
  });
});

describe("headscarves", () => {
  /** the open edges of a level, as pairs of places */
  const rim = (name: string, level: number) => {
    const p = kit.piece(name), tri = p.lods[level]!, id = new Map<string, number>(), at: V[] = [];
    const place = (i: number) => { const k = `${Math.round(p.pos[i * 3]! * 2e4)} ${Math.round(p.pos[i * 3 + 1]! * 2e4)} ${Math.round(p.pos[i * 3 + 2]! * 2e4)}`; if (!id.has(k)) { id.set(k, at.length); at.push([p.pos[i * 3]!, p.pos[i * 3 + 1]!, p.pos[i * 3 + 2]!]); } return id.get(k)!; };
    const n = new Map<string, number>();
    for (let i = 0; i < tri.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) { const x = place(tri[i + a]!), y = place(tri[i + b]!), k = x < y ? `${x} ${y}` : `${y} ${x}`; n.set(k, (n.get(k) ?? 0) + 1); }
    return [...n].filter(([, c]) => c === 1).map(([k]) => k.split(" ").map(i => at[+i]!) as [V, V]);
  };
  it.skipIf(!now)("frame the face in a curve: no straight cut longer than a fingertip near, or than two fingers on a phone", () => {
    const skin = points("skin_f"), chin = Math.min(...skin.filter(p => Math.abs(p[0]) < 0.01 && p[2] > 0.09 && p[1] > 1.45).map(p => p[1]));
    for (const n of ["hijab_a", "hijab_b"]) for (const [level, most] of [[0, 0.009], [1, 0.021]] as const) {
      // (round the face: a loose end's own edge, coming out from under the wrap at the throat, and the hem on the shoulders aren't it)
      const round = rim(n, level).filter(([a, b]) => Math.min(a[2], b[2]) > 0.03 && Math.min(a[1], b[1]) > chin - (n === "hijab_a" ? 0.012 : 0.05) && Math.abs(a[0]) < 0.12);
      expect(round.length, n).toBeGreaterThan(20);
      expect(Math.max(...round.map(([a, b]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]))), `${n} level ${level}`).toBeLessThan(most);
    }
  });

  it.skipIf(!now)("the niqab is made for each distance; its eye opening is closed at the temples and goes no wider than the scarf", () => {
    const t = triangles(kit, "niqab");
    expect(t[0]).toBeLessThanOrEqual(800); expect(t[1]).toBeLessThanOrEqual(170); expect(t[2]).toBeLessThanOrEqual(45);
    const v = points("niqab"), scarf = points(kit.has("hijab_c") ? "hijab_c" : "hijab_b");
    expect(span(v, 0)[1]).toBeLessThan(span(scarf.filter(p => p[1] > 1.5), 0)[1] + 0.004);
    // between band and veil the eyes are open in the middle, and there is no gap at the temples
    const eye = kit.header.skeletons.f.mime!.eyes[0]!;
    const gap = (x0: number, x1: number) => { const y = v.filter(p => Math.abs(p[0]) >= x0 && Math.abs(p[0]) < x1 && p[2] > eye[2] - 0.07 && Math.abs(p[1] - eye[1]) < 0.06).map(p => p[1]).sort((a, b) => a - b); return Math.max(...y.slice(1).map((q, i) => q - y[i]!)); };
    expect(gap(0, 0.03)).toBeGreaterThan(0.03);
    expect(gap(0.068, 0.085)).toBeLessThan(0.02);
  });
});

// the second wave (tools/people/cuts.py, gulf.py, shoes.py, work.py): waits for a kit packed with it
describe("the second wave", () => {
  const now = kit.has("abaya_open") && kit.has("chef_m");
  const covers = kit.header.covers ?? {};
  /** the share of a piece's points, of those `where` picks, that `over` hides */
  const hidden = (under: string, over: string, where: (p: V) => boolean) => {
    const p = kit.piece(under), bit = covers[over]!, word = bit < 31 ? p.cover! : (p as { cover2?: typeof p.cover }).cover2!, mask = 1 << (bit < 31 ? bit : bit - 31);
    const of = points(under).map((q, i) => [q, i] as const).filter(([q]) => where(q));
    return of.filter(([, i]) => word[i]! & mask).length / of.length;
  };

  it.skipIf(!now)("what's cut like another piece has its points and triangles, and a picture of its own", () => {
    for (const [name, of] of [["track_m", "sweatshirt_m"], ["joggers_m", "trousers_m"], ["chef_m", "sweatshirt_m"], ["rider_m", "sweatshirt_m"], ["guard_m", "shirt_m_tucked"], ["station_m", "polo_m_tucked"],
      ["coverall_m_tape", "coverall_m"], ["scrubs_m", "tshirt_m"], ["scrubs_f", "tunic_f"], ["kurta_m", "kameez_m"], ["loafers_m", "oxford_m"], ["monk_m", "oxford_m"]] as const) {
      for (const k of [kit, lite]) {
        const a = k.piece(name), b = k.piece(of);
        expect(a.n, name).toBe(b.n);
        expect(triangles(k, name), name).toEqual(triangles(k, of));
        expect(a.uv[0] === b.uv[0] && a.uv[1] === b.uv[1], name).toBe(false);
        expect(a.uv.length, name).toBe(b.uv.length);
      }
      expect(covers[name], name).toBe(covers[of]);
    }
  });

  it.skipIf(!now)("far off, trousers still have their legs and skirts their lower half", () => {
    // (the thinning once dropped both legs of a pair of trousers, all but the waistband)
    for (const k of [kit, lite]) for (const name of ["trousers_m", "joggers_m", "jeans_m_loose", "skirt_f", "dress_f_shirt", "abaya_open", "abaya_ras", "bisht", "cardigan_f", "blouse_f_long"]) {
      const [low, high] = span(points(name), 1), mid = (low + high) / 2;
      const p = k.piece(name), of = p.lods.map(l => {
        let sum = 0;
        for (let i = 0; i < l.length; i += 3) {
          const [a, b, c] = [0, 1, 2].map(j => [0, 1, 2].map(x => p.pos[l[i + j]! * 3 + x]!)) as [number[], number[], number[]];
          if ((a[1]! + b[1]! + c[1]!) / 3 > mid) continue;
          const u = b.map((v, x) => v - a[x]!), w = c.map((v, x) => v - a[x]!);
          sum += Math.hypot(u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!) / 2;
        }
        return sum;
      });
      for (const [i, area] of of.entries()) expect(area / of[0]!, `${name} level ${i}`).toBeGreaterThan(0.7);
    }
  });

  it.skipIf(!now)("an open abaya is open from the chest to the hem; the bisht and the abaya worn from the head have the arms inside them", () => {
    for (const [name, wide] of [["abaya_open", 0.03], ["bisht", 0.03]] as const) {
      const front = points(name, 0).filter(p => p[2] > 0.02 && p[1] > 0.2 && p[1] < 1.3);
      expect(Math.min(...front.map(p => Math.abs(p[0]))), name).toBeGreaterThan(wide);
    }
    for (const [skin, over] of [["skin_m", "bisht"], ["skin_f", "abaya_ras"]] as const) expect(hidden(skin, over, p => Math.abs(p[0]) > 0.6), over).toBeGreaterThan(0.95);
    // and the dress under an open abaya is there to be seen
    expect(hidden("dress_f_shirt", "abaya_open", p => Math.abs(p[0]) < 0.03 && p[2] > 0 && p[1] < 1.2 && p[1] > 0.4)).toBeLessThan(0.1);
  });

  it.skipIf(!now)("no level is empty, and further off none is dearer than what it's worn in place of", () => {
    for (const n of ["abaya_open", "abaya_ras", "hijab_c", "shayla", "bisht", "oxford_m", "sneakers_m_slip", "loafers_f", "flats_f_strap", "sandals_f", "trousers_m", "jeans_m_loose", "shirt_m_tucked", "polo_m_tucked", "sweatshirt_m",
      "jacket_m", "shirt_m_open", "blouse_f_long", "cardigan_f", "dress_f_shirt", "skirt_f"]) for (const t of triangles(kit, n)) expect(t, n).toBeGreaterThan(20);
    for (const [a, b] of [["abaya_open", "abaya"], ["abaya_ras", "abaya"], ["hijab_c", "hijab_a"], ["shayla", "hijab_a"], ["bisht", "abaya"], ["trousers_m", "chinos_m"], ["jeans_m_loose", "jeans_m"], ["shirt_m_tucked", "shirt_m"],
      ["polo_m_tucked", "polo_m"], ["dress_f_shirt", "dress_f"], ["blouse_f_long", "tunic_f"], ["oxford_m", "shoes_m"], ["sneakers_m_slip", "sneakers_m"], ["loafers_f", "flats_f"]] as const)
      for (const l of [1, 2]) expect(triangles(kit, a)[l], `${a} ${l}`).toBeLessThanOrEqual(triangles(kit, b)[l]! + 4);
  });
});
