import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
// (first, as the game has it: the world's light loop, with the lights that add nothing stepped over)
import "../src/world/env/fog3d";
import "../src/world/env/lightLoop";
import { buildFigure } from "../src/engine/character/people/build";
import { PeopleKit } from "../src/engine/character/people/kit";
import { figureOf, kitHas, personFor, wearOf, type DressName } from "../src/engine/character/people/look";
import { brimOf, eyeLine, personShader } from "../src/engine/character/people/material";

/** Light on a face, against the kit as it's packed: where a hat's brim is found, and where the eyes are. */
const buf = (p: string) => { const b = readFileSync(p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
await MeshoptDecoder.ready;
const kit = PeopleKit.read(buf("public/assets/characters/people/people.bin"), null);
kitHas(n => kit.wears(n));
const figure = (dress: DressName, seed = 17) => { const p = personFor(seed, { place: "street", winter: false, dress }); return figureOf(p, wearOf(p)); };
/** how high the eyes of a body are as it rests: the top three centimetres of what's in the eyes' slot (the teeth are in it too, lower) */
function eyesOf(g: THREE.BufferGeometry): number {
  const at = g.getAttribute("position"), meta = g.getAttribute("aMeta");
  let top = -Infinity, y = 0, n = 0;
  for (let i = 0; i < at.count; i++) if (meta.getX(i) < 0.5) top = Math.max(top, at.getY(i));
  for (let i = 0; i < at.count; i++) if (meta.getX(i) < 0.5 && at.getY(i) > top - 0.032) { y += at.getY(i); n++; }
  return y / n;
}

describe("a hat's brim, for the shadow under it", () => {
  test("a cap's peak, a hard hat's brim and a helmet's edge are found, close up and at the next level", () => {
    for (const dress of ["capTee", "guard", "cleaner", "coverall", "hiVis", "rider"] as DressName[]) for (const level of [0, 1]) {
      const g = buildFigure(kit, figure(dress), level), brim = brimOf(g), eyes = eyesOf(g);
      expect(brim, `${dress} at level ${level}`).not.toBeNull();
      // its underside a little over the eyes, its outline's middle about where the brow is, reaching a hand's width out in front
      expect(brim!.x - eyes, dress).toBeGreaterThan(0.02);
      expect(brim!.x - eyes, dress).toBeLessThan(0.11);
      expect(1 / brim!.w, dress).toBeGreaterThan(0.08);
      expect(1 / brim!.w, dress).toBeLessThan(0.2);
      expect(1 / brim!.z, dress).toBeGreaterThanOrEqual(0.085);
      expect(1 / brim!.z, dress).toBeLessThan(0.2);
      // (found once for a shape, not every frame)
      expect(brimOf(g)).toBe(brim);
    }
  });

  test("a headcloth lying on the forehead, a hijab, a skullcap, glasses and a bare head have none", () => {
    for (const dress of ["dishdasha", "dishdashaShemagh", "dishdashaCap", "dishdashaBare", "abaya", "niqab", "dressHijab", "teeJeans", "office", "suit", "dress", "saree", "daraa"] as DressName[]) {
      expect(brimOf(buildFigure(kit, figure(dress), 0)), dress).toBeNull();
    }
  });
});

describe("where the eyes are, for a lens's grade", () => {
  test("the eyes' piece has the teeth and the mouth's lining too: the eye line is the eyes', not the middle of them all", () => {
    for (const sex of ["m", "f"] as const) {
      const piece = kit.piece(`eyes_${sex}`);
      let top = -Infinity, all = 0;
      for (let i = 0; i < piece.n; i++) { top = Math.max(top, piece.pos[i * 3 + 1]!); all += piece.pos[i * 3 + 1]!; }
      const line = eyeLine(kit, sex);
      // within an eyeball of the top of the piece; the mean of all of it is a mouth's distance lower, and was what was used
      expect(top - line).toBeLessThan(0.02);
      expect(top - line).toBeGreaterThan(0.003);
      expect(line - all / piece.n).toBeGreaterThan(0.025);
      // (a pair of dark glasses sits across it: the grade runs from its lower rim to its upper)
      const shades = kit.has(`shades_${sex}`) ? kit.piece(`shades_${sex}`) : null;
      if (shades) {
        let lo = Infinity, hi = -Infinity;
        for (let i = 0; i < shades.n; i++) { lo = Math.min(lo, shades.pos[i * 3 + 1]!); hi = Math.max(hi, shades.pos[i * 3 + 1]!); }
        expect(line).toBeGreaterThan(lo + 0.3 * (hi - lo));
        expect(line).toBeLessThan(hi);
      }
    }
  });
});

describe("the sun on a face in side light", () => {
  test("it isn't cut off along the skin's pores: where the world steps over the sun, people go by their own soft edge, and skin never steps over it", () => {
    // the world steps over the sun (and the five reads of its shadow) on what the bumped surface turns from it, at
    // once. Across a face in side light that was a dark patch with a tooth for every pore.
    const skip = "max( dot( geometryNormal, directLight.direction ), dot( geometryClearcoatNormal, directLight.direction ) ) > 0.0";
    expect(THREE.ShaderChunk.lights_fragment_begin.includes(skip)).toBe(true);
    const lib = THREE.ShaderLib.standard;
    for (const near of [false, true]) {
      const f = personShader(lib.vertexShader, lib.fragmentShader, near).fragment;
      expect(f.includes(skip)).toBe(false);
      const edge = f.indexOf("sunFace = dot( nonPerturbedNormal, directLight.direction );"), over = f.indexOf("if ( ( skinny > 0.0 || directLight.color != vec3( 0.0 ) ) )"), ask = f.indexOf("directLight.color *= sunReach =");
      // the soft edge first, by the smooth surface; then stepped over only where that left nothing, and never on
      // skin (which has to know whether it stands in the sun, for the ground's light back up); then the shadow
      expect(edge).toBeGreaterThan(0);
      expect(over).toBeGreaterThan(edge);
      expect(ask).toBeGreaterThan(over);
      // (dark lamps are still stepped over, as the world has them)
      expect(f.includes("pointLight.color != vec3( 0.0 )")).toBe(true);
    }
  });
});
