import { beforeAll, describe, expect, test } from "vitest";
import * as THREE from "three";
// (first, as the game has it: the haze and the street lamps' light go into three.js's own shaders)
import "../src/world/env/fog3d";
import { ENV } from "../src/world/env/shared";
import { cloudShadeAt, FAR_OFF, personShader, PersonMaterial } from "../src/engine/character/people/material";
import { hairTile, poreTile, strandTile } from "../src/engine/character/people/skin";

/** a shader as it's compiled, less its comments and blank space: every `#include` put in */
function whole(text: string): string {
  for (let i = 0; i < 8 && /#include\s+<\w+>/.test(text); i++) text = text.replace(/^[ \t]*#include\s+<(\w+)>/gm, (_, n: string) => (THREE.ShaderChunk as Record<string, string>)[n] ?? "");
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "").replace(/\s+/g, " ");
}
const reads = (text: string) => (text.match(/\btexture(2D|Grad|Lod|2DLodEXT|Cube)?\s*\(/g) ?? []).length;
const varyings = (text: string) => (text.match(/\bvarying\s+\w+\s+\w+/g) ?? []).length;
const measure = (s: { vertex: string; fragment: string }) => {
  const v = whole(s.vertex), f = whole(s.fragment);
  return { vertex: v.length, fragment: f.length, reads: reads(f), varyings: varyings(v), v, f };
};

/**
 * The one shader everybody had before there were two (commit b1e799a), by the same measure: what a phone and somebody
 * across the street were drawn with. The far shader may never be longer than this, nor read more pictures.
 */
const BEFORE = { vertex: 22965, fragment: 95526, reads: 71, varyings: 48 };

describe("the people's two shaders", () => {
  const lib = THREE.ShaderLib.standard;
  let far: ReturnType<typeof measure>, near: ReturnType<typeof measure>;
  beforeAll(() => {
    far = measure(personShader(lib.vertexShader, lib.fragmentShader, false));
    near = measure(personShader(lib.vertexShader, lib.fragmentShader, true));
    console.log("person shader, before / far / near:", JSON.stringify(BEFORE), JSON.stringify({ ...far, v: undefined, f: undefined }), JSON.stringify({ ...near, v: undefined, f: undefined }));
  });

  test("far people's and phones' is no longer than the one shader was, and reads fewer pictures", () => {
    expect(far.fragment).toBeLessThanOrEqual(BEFORE.fragment);
    // (the points' half is 180 characters longer, and that's all it may be: it reads how much of the sky each point
    // sees, `aShade`, four bytes a point, which shades faces under brims and necks in collars on phones too)
    expect(far.vertex).toBeLessThanOrEqual(BEFORE.vertex + 180);
    // (threads and their streaks, pores and blotches, single hairs and their tufts, strands: seven pictures a pixel fewer)
    expect(far.reads).toBeLessThanOrEqual(BEFORE.reads - 7);
    expect(far.varyings).toBeLessThanOrEqual(BEFORE.varyings);
  });

  test("the far one doesn't know the close-up pictures at all", () => {
    // (said of yes and no, not of the text: a failure would print all of it)
    expect(far.f.includes("uClose")).toBe(false);
    expect(far.f.includes("sampler2DArray uClose")).toBe(false);
    expect(far.v.includes("uYarn[slot]")).toBe(false);
    expect(near.f.includes("uClose")).toBe(true);
    expect(near.reads).toBeGreaterThan(far.reads);
  });

  test("with the clothes' shade and second colour in one picture, a pixel of cloth reads one picture fewer", () => {
    const one = measure(personShader(lib.vertexShader, lib.fragmentShader, false, true));
    expect(one.reads).toBe(far.reads - 1);
    expect(one.f.includes("uMask")).toBe(false);
  });

  test("near people pay for no more varyings than far ones", () => {
    expect(near.varyings).toBe(far.varyings);
  });

  test("what the far one puts for a picture is what that picture comes to", () => {
    const mean = (t: Uint8Array, c: number) => { let s = 0; for (let i = c; i < t.length; i += 4) s += t[i]!; return s / (t.length / 4) / 255; };
    expect(mean(strandTile(), 3)).toBeCloseTo(FAR_OFF.strands, 1);
    expect(mean(hairTile(), 3)).toBeCloseTo(FAR_OFF.hairs, 1);
    expect(mean(poreTile(), 2)).toBeCloseTo(FAR_OFF.pores, 1);
  });

  test("the sun's shadow, the clouds' and the lamps' light are found in three.js's own and changed", () => {
    for (const s of [far, near]) {
      // (the shadow asked for off the surface, and past the head itself on skin the sun grazes)
      expect(s.f.includes("- sunSkip * length(")).toBe(true);
      expect(s.f.includes("vec4( sunLift, 0.0 )")).toBe(true);
      expect(s.f.includes("directLight.color *= uSun *")).toBe(true);
      // (the lamps' light kept for the mirror and the rim)
      expect(s.f.includes("lampGlow = uLampColor * lampE")).toBe(true);
      // (and the sky and the street mirrored in what isn't cloth)
      expect(s.f.includes("radiance += mirrored(")).toBe(true);
    }
  });

  test("each kind of shader has its own name, so no person compiles one of their own", () => {
    const kit = { header: { bones: ["pelvis", "thigh_l", "ball_leaf_l", "thigh_r", "ball_leaf_r"], tiles: {}, neutral: 0.5 }, textures: { colour: new THREE.Texture(), normal: new THREE.Texture(), mask: new THREE.Texture() } };
    const a = new PersonMaterial(kit as never), b = new PersonMaterial(kit as never);
    // (-bare: before they've been drawn, nobody knows their points have `aShade`)
    expect(a.customProgramCacheKey()).toBe("person-bare");
    b.kind(true, false);
    expect(b.customProgramCacheKey()).toBe("person-near-bare");
    b.kind(true, true);
    expect(b.customProgramCacheKey()).toBe("person-near-cards-bare");
    // (and by the same words whichever came first: three.js tells shaders apart by these too)
    a.kind(false, true);
    a.kind(true, true);
    expect(Object.keys(a.defines!)).toEqual(Object.keys(b.defines!));
  });
});

describe("the clouds' shadow where somebody stands", () => {
  const was = { tex: ENV.weatherTex.value, map: ENV.cloudMap.value.clone(), shadow: ENV.cloudShadow.value.clone() };
  const sky = (cover: (x: number, y: number) => number) => {
    const d = new Uint8Array(8 * 8 * 4);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) d[(y * 8 + x) * 4] = Math.round(cover(x, y) * 255);
    ENV.weatherTex.value = new THREE.DataTexture(d, 8, 8) as never;
    ENV.cloudMap.value.set(0, 0, 1 / 800, 0.5);
  };
  const back = () => { ENV.weatherTex.value = was.tex; ENV.cloudMap.value.copy(was.map); ENV.cloudShadow.value.copy(was.shadow); };

  test("none under a clear sky, all of it under a cloud, and it moves with the clouds", () => {
    // (cloud over the half of the map with x past 400 m)
    sky(x => (x >= 4 ? 1 : 0));
    ENV.cloudShadow.value.set(0, 0, 0.6);
    expect(cloudShadeAt(150, 150)).toBeCloseTo(1, 3);
    expect(cloudShadeAt(650, 150)).toBeCloseTo(0.4, 3);
    // (the shadow shifted 500 m: the cloud is over the first place now)
    ENV.cloudShadow.value.set(500, 0, 0.6);
    expect(cloudShadeAt(150, 150)).toBeCloseTo(0.4, 3);
    // (no shadows at all: at night, or with clouds off)
    ENV.cloudShadow.value.set(0, 0, 0);
    expect(cloudShadeAt(650, 150)).toBe(1);
    back();
  });
});
