/**
 * What people wear and carry, as the wardrobe tools make it (tools/people/headcloth.py, hats.py, specs.py,
 * carry.py): read from the packed kit. The pieces are in it from the build that packs them; until then
 * (a kit from before them) each of these is skipped.
 */
import { readFileSync } from "node:fs";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { describe, expect, it } from "vitest";
import { PeopleKit } from "../src/engine/character/people/kit";

const people = "public/assets/characters/people/";
const buf = (f: string) => { const b = readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
await MeshoptDecoder.ready;
const kit = PeopleKit.read(buf(`${people}people.bin`), null);
const lite = PeopleKit.read(buf(`${people}people-lite.bin`), null);
const has = (...n: string[]) => n.every(x => kit.names.includes(x));
const points = (name: string) => { const p = kit.piece(name); return Array.from({ length: p.n }, (_, i) => [p.pos[i * 3]!, p.pos[i * 3 + 1]!, p.pos[i * 3 + 2]!] as const); };
const span = (v: (readonly [number, number, number])[], k: 0 | 1 | 2) => [Math.min(...v.map(p => p[k])), Math.max(...v.map(p => p[k]))] as const;
const triangles = (k: PeopleKit, name: string) => k.piece(name).lods.map(l => l.length / 3);

describe("the ghutra and the agal", () => {
  const DRAPES = ["ghutra", "ghutra_back", "ghutra_over", "ghutra_peak"];
  it.skipIf(!has(...DRAPES))("is worn four ways: both ends forward, both thrown back, one over, back with a peak", () => {
    // how much of the cloth lies on the chest, on the wearer's left and right
    const onChest = (n: string) => { const v = points(n).filter(p => p[2] > 0.07 && p[1] < 1.42); return [v.filter(p => p[0] > 0.04).length, v.filter(p => p[0] < -0.04).length]; };
    const [front, back, over, peak] = DRAPES.map(onChest) as [number[], number[], number[], number[]];
    expect(Math.min(...front)).toBeGreaterThan(30);
    expect(Math.max(...back)).toBeLessThan(Math.min(...front) / 4);
    expect(Math.max(...peak)).toBeLessThan(Math.min(...front) / 4);
    expect(Math.max(...over)).toBeGreaterThan(30);
    expect(Math.min(...over)).toBeLessThan(Math.max(...over) / 4);
    // the peak: the fold over the forehead stands further forward than the plain drape's
    const brow = (n: string) => Math.max(...points(n).filter(p => Math.abs(p[0]) < 0.012 && p[1] > 1.6).map(p => p[2]));
    expect(brow("ghutra_peak")).toBeGreaterThan(brow("ghutra") + 0.008);
    // and each is as light as the first, at every level, on phones too
    const first = triangles(kit, "ghutra");
    for (const n of DRAPES) {
      triangles(kit, n).forEach((t, l) => expect(Math.abs(t - first[l]!), `${n} level ${l}`).toBeLessThan(first[l]! * 0.03 + 3));
      expect(lite.names).toContain(n);
    }
  });

  it.skipIf(!has("agal", "agal_back", "agal_askew"))("the agal is two cords a finger thick, and sits level, pushed back or askew", () => {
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

describe("hats, glasses and carried things", () => {
  it.skipIf(!has("glasses_m5"))("the rider's helmet comes down over the ears and has a strap under the chin; nothing is made of the pack's any more", () => {
    const v = points("helmet_m"), skin = points("skin_m");
    const chin = Math.min(...skin.filter(p => Math.abs(p[0]) < 0.01 && p[2] > 0.11 && p[1] > 1.45).map(p => p[1]));
    expect(span(v, 1)[0]).toBeLessThan(chin + 0.01);          // the strap
    expect(span(v, 0)[1]).toBeGreaterThan(0.105);             // the shell stands off the ears
    expect(span(v, 1)[1]).toBeLessThan(1.80);
    const by = new Set(kit.header.parts.filter(p => /^(helmet|cap|hardhat|glasses|shades)/.test(p.name)).map(p => p.by).filter(Boolean));
    expect([...by]).toEqual([]);
  });

  it.skipIf(!has("glasses_m5", "shades_f3"))("there are eight frames a sex, each of its own shape, and their arms hook behind the ears", () => {
    for (const s of ["m", "f"]) {
      const names = ["glasses", "glasses2", "glasses3", "glasses4", "glasses5", "shades", "shades2", "shades3"].map(n => /\d$/.test(n) ? `${n.slice(0, -1)}_${s}${n.slice(-1)}` : `${n}_${s}`);
      const shapes = new Set<string>();
      for (const n of names) {
        expect(kit.names, n).toContain(n);
        const v = points(n), z = span(v, 2), front = v.filter(p => p[2] > z[1] - 0.012), tips = v.filter(p => p[2] < z[0] + 0.006);
        shapes.add(`${(span(front, 0)[1] * 500).toFixed(0)} ${((span(front, 1)[1] - span(front, 1)[0]) * 500).toFixed(0)} ${n.startsWith("shades")}`);
        // the arms run back at least 11 cm from the lenses, and end lower than they ran: the hook behind the ear
        expect(z[1] - z[0], n).toBeGreaterThan(0.11);
        const ran = v.filter(p => p[2] < z[0] + 0.05 && p[2] > z[0] + 0.03);
        expect(Math.min(...tips.map(p => p[1])), n).toBeLessThan(Math.min(...ran.map(p => p[1])) - 0.012);
        expect(triangles(kit, n)[0], n).toBeLessThanOrEqual(1200);
        expect(triangles(lite, n)[0], n).toBeLessThanOrEqual(340); // (280 once the kit is packed again: the middle level is 260 from specs.py on)
      }
      expect(shapes.size, s).toBe(8);
    }
  });

  it.skipIf(!has("watch_m", "handbag_f"))("what is worn and carried is small: under 1,150 triangles near, 480 on a phone, 170 far", () => {
    const carried = kit.names.filter(n => /^(watch|ring|lanyard|crossbag|backpack|phone|toolbelt|handbag|misbaha)_/.test(n));
    expect(carried.length).toBeGreaterThanOrEqual(15);
    for (const n of carried) {
      const t = triangles(kit, n);
      expect(t[0], n).toBeLessThanOrEqual(1150);
      expect(t[1], n).toBeLessThanOrEqual(480);
      expect(t[2], n).toBeLessThanOrEqual(170);
      // (it hides no skin: it has no bit among the garments, which are 31 a sex at most)
      expect(kit.header.covers?.[n], n).toBeUndefined();
    }
    // the watch is on the left wrist, the things in a hand in the right
    expect(span(points("watch_m"), 0)[0]).toBeGreaterThan(0.3);
    for (const n of ["handbag_f", "phone_m", "misbaha_m"]) expect(span(points(n), 0)[1], n).toBeLessThan(-0.3);
  });
});
