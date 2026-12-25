import { beforeAll, describe, expect, test } from "vitest";
import * as THREE from "three";
// (first, as the game has it: the haze and the street lamps' light go into three.js's own shaders)
import "../src/world/env/fog3d";
import { ENV } from "../src/world/env/shared";
import { cloudShadeAt, EYE_PIC, FAR_OFF, PATTERN, personShader, PersonMaterial, SLOT } from "../src/engine/character/people/material";
import { FABRICS } from "../src/engine/character/people/fabric";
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
  return { vertex: v.length, fragment: f.length, reads: reads(f), varyings: varyings(v), ifs: (f.match(/\bif\s*\(/g) ?? []).length, v, f };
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
      // (the shadow asked for off the surface, and over a wider ring on skin)
      expect(s.f.includes("vDirectionalShadowCoord[ i ] + directionalShadowMatrix[ i ] * vec4( sunLift, 0.0 )")).toBe(true);
      // (skin and eyes ask it only about what's past their own head, towards the sun: a face's own shadows aren't the map's to draw)
      expect(s.f.includes("sunLift = vKind.x < 1.5 ? inverseTransformDirection( directLight.direction, viewMatrix ) * 0.3 :")).toBe(true);
      // (and what it answers is kept: where the sun reaches, the ground sends some of it back up onto skin)
      expect(s.f.includes("directLight.color *= sunReach = ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]")).toBe(true);
      expect(s.f.includes("uGround * sunReach")).toBe(true);
      // (nothing of this file's own templates left unfilled in what the graphics card is given)
      expect(s.f.includes("${")).toBe(false);
      expect(s.v.includes("${")).toBe(false);
      expect(s.f.includes("vec4( sunLift, 0.0 )")).toBe(true);
      expect(s.f.includes("directLight.color *= uSun *")).toBe(true);
      // (the lamps' light kept for the mirror and the rim)
      expect(s.f.includes("lampGlow = uLampColor * lampE")).toBe(true);
      // (and the sky and the street mirrored in what isn't cloth)
      expect(s.f.includes("radiance += mirrored(")).toBe(true);
    }
  });

  test("the sun isn't cut off a face along its pores: it ends by the skin's own roundness, and skin always knows whether it's in the sun", () => {
    // (with the world's own light loop, which steps over the sun on what's turned from it: tests/personlight.test.ts)
    for (const s of [far, near]) {
      const edge = s.f.indexOf("sunFace = dot( nonPerturbedNormal, directLight.direction );"), ask = s.f.indexOf("directLight.color *= sunReach =");
      // (the soft edge first, by the smooth surface, wider on skin; then the shadow)
      expect(edge).toBeGreaterThan(0);
      expect(ask).toBeGreaterThan(edge);
      expect(s.f.includes("smoothstep( - 0.1 - 0.2 * skinny")).toBe(true);
      // (and skin is never shut in by more than half, under a brim or in a hood)
      expect(s.f.includes("clothHollow *= max( shadeOpen, 0.5 * skinny );")).toBe(true);
    }
  });

  test("a brim's shadow, strands' soft edges and yarn of two colours are the close-up shader's alone", () => {
    expect(far.v.includes("uBrim")).toBe(false);
    expect(near.v.includes("uBrimBy")).toBe(true);
    expect(far.f.includes("min( vFabric.z, 0.0 )")).toBe(false);
    expect(near.f.includes("* ( 1.0 + min( vFabric.z, 0.0 ) )")).toBe(true);
    expect(far.f.includes("COVERS")).toBe(false);
    expect(near.f.includes("COVERS")).toBe(true);
    // melange: flecks a tenth of its size wide, and how big a pixel is on them taken before each row is shifted
    // (taken after, every row's edge was a jump: the moire and the seams down a chest)
    const wide = near.f.indexOf("max(fwidth(u.x), fwidth(u.y))"), fleck = near.f.indexOf("float fleck = hash3(");
    expect(near.f.includes("cloth / size * vec2(10.0, 1.25)")).toBe(true);
    expect(wide).toBeGreaterThan(0);
    expect(fleck).toBeGreaterThan(wide);
    expect(far.f.includes("float fleck")).toBe(false);
  });

  test("each kind of shader has its own name, so no person compiles one of their own", () => {
    const kit = { header: { bones: ["pelvis", "thigh_l", "ball_leaf_l", "thigh_r", "ball_leaf_r"], tiles: {}, neutral: 0.5 }, textures: { colour: new THREE.Texture(), normal: new THREE.Texture(), mask: new THREE.Texture() } };
    const a = new PersonMaterial(kit as never), b = new PersonMaterial(kit as never);
    // (as the game's first compile finds them, before anyone's drawn: the shader everybody far off uses)
    expect(a.customProgramCacheKey()).toBe("person");
    // (and all of it from the start: somebody not yet near, with no strands of hair, was drawn without the shade of
    // their hollows, in a second program under the same name)
    expect(Object.keys(a.defines!)).toEqual(["STANDARD", "USE_SHADE"]);
    b.kind(false, false);
    expect(b.defines).toEqual(a.defines);
    b.kind(true, false);
    expect(b.customProgramCacheKey()).toBe("person-near");
    b.kind(true, true);
    expect(b.customProgramCacheKey()).toBe("person-near-cards");
    // (and by the same words whichever came first: three.js tells shaders apart by these too)
    a.kind(false, true);
    a.kind(true, true);
    expect(Object.keys(a.defines!)).toEqual(Object.keys(b.defines!));
  });
});

describe("what a person's paint tells the shader", () => {
  const kit = (extra: object = {}) => ({ header: { bones: ["pelvis", "thigh_l", "ball_leaf_l", "thigh_r", "ball_leaf_r"], tiles: { face_m0: [0, 0, 1, 1], masks_m: [0, 0, 1, 1], second_m: [0, 0, 1, 1] }, neutral: 0.5, ...extra }, textures: { colour: new THREE.Texture(), normal: new THREE.Texture(), mask: new THREE.Texture(), skin: new THREE.Texture() } });
  const plain = { slots: { skin: { colour: "#8a5a3c", rough: 0.6 }, hair: { colour: "#1a1410", rough: 0.8 }, top: { colour: "#ffffff", rough: 0.8, cloth: "poplin" as const } }, hair: "#1a1410", brows: 1, scalp: 0, beard: 0.5, tache: 0.5 };
  const uniforms = (m: PersonMaterial) => (m as unknown as { u: Record<string, { value: any }> }).u;

  test("the slots and patterns the other packages name are there, each with its own number", () => {
    // (A1 writes these numbers into every point's aMeta.x; C asks `name in PATTERN` before it uses one)
    expect(SLOT).toMatchObject({ sole: 10, detail: 11, lens: 12, carry: 13, beard: 14 });
    expect(new Set(Object.values(SLOT)).size).toBe(Object.keys(SLOT).length);
    for (const n of ["pinstripe", "microcheck", "melange", "block", "chest"]) expect(n in PATTERN).toBe(true);
    expect(new Set(Object.values(PATTERN)).size).toBe(Object.keys(PATTERN).length);
  });

  test("a dishdasha's poplin has a lustre, an abaya's crepe a fainter and wider one, wool none; and firm cloth lets less light round its folds", () => {
    expect(FABRICS.poplin.sheen).toBeGreaterThan(0.05);
    // (crepe is matt: black that stays black)
    expect(FABRICS.crepe.sheen).toBeLessThan(FABRICS.poplin.sheen);
    expect(FABRICS.crepe.sheen).toBeGreaterThan(0);
    expect(FABRICS.crepe.wide).toBeGreaterThan(FABRICS.poplin.wide);
    expect(FABRICS.wool.sheen).toBe(0);
    expect(FABRICS.none.sheen).toBe(0);
    expect(FABRICS.poplin.soft).toBeLessThanOrEqual(0.1);
    for (const f of Object.values(FABRICS)) { expect(f.sheen).toBeLessThanOrEqual(0.4); expect(f.wide).toBeGreaterThan(0); expect(f.wide).toBeLessThanOrEqual(1); }
  });

  test("with nothing new asked for, people are as they were: brown eyes, no dust, no metal, a beard the hair's colour", () => {
    const m = new PersonMaterial(kit() as never), u = uniforms(m);
    m.dress(plain as never, "m", 0, false);
    expect(u.uDust!.value).toBe(0);
    // (eyes as the picture has them: its own brown, its own whites)
    expect(u.uIris!.value.x).toBeCloseTo(EYE_PIC.iris.r, 5);
    expect(u.uIris2!.value.r).toBeCloseTo(EYE_PIC.iris.r, 5);
    expect(u.uSclera!.value.toArray()).toEqual([1, 1, 1]);
    expect(u.uGloss!.value[SLOT.top].x).toBe(FABRICS.poplin.sheen);
    expect(u.uGloss!.value[SLOT.top].y).toBeCloseTo(1 / FABRICS.poplin.wide, 5);
    for (const g of u.uGloss!.value) expect(g.z).toBe(0);
    expect(u.uGloss!.value[SLOT.skin].x).toBe(0);
    // (the beard's cards, and the painted one: the hair's own colour, none of it grey)
    expect(u.uTint!.value[SLOT.beard].getHex()).toBe(u.uTint!.value[SLOT.hair].getHex());
    expect(u.uTint2!.value[SLOT.hair].r).toBe(0);
    expect(u.uGrey!.value.w).toBe(0);
    expect(u.uBrow!.value.getHexString()).toBe("1a1410");
    // (blood shows by the picture's fourth number: less in dark skin)
    expect(u.uBlood!.value.w).toBeGreaterThan(0.2);
    expect(u.uBlood!.value.w).toBeLessThan(0.5);
    // (soles are the shoes' until they're given their own)
    m.dress({ ...plain, slots: { ...plain.slots, shoe: { colour: "#402010", rough: 0.5 } } } as never, "m", 0, false);
    expect(u.uTint!.value[SLOT.sole].getHex()).toBe(u.uTint!.value[SLOT.shoe].getHex());
  });

  test("and what C passes for one person reaches the shader: tone, blood, eyes, grey, dust, metal", () => {
    const m = new PersonMaterial(kit() as never), u = uniforms(m);
    const dark = { ...plain, melanin: 0.95, undertone: -0.5 }, light = { ...plain, melanin: 0.05, undertone: 0.6 };
    m.dress(dark as never, "m", 0, false);
    const round = u.uSkinRound!.value.clone();
    m.dress(light as never, "m", 0, false);
    // (light spreads further in light skin, and redder in pink skin than in golden)
    expect(u.uSkinRound!.value.x).toBeGreaterThan(round.x * 1.5);
    m.dress({ ...plain, iris: "#5a7a8c", iris2: "#8a6a30", limbal: 0.9, sclera: "#c8c0b0", brow: "#302010", beardHair: "#703018", greyHair: "#c0c0c0", grey: 0.3, beardGrey: 0.7, dust: 0.6, flush: 0.8, blood: "#a03030",
      slots: { ...plain.slots, detail: { colour: "#c0a040", rough: 0.3, metal: 1 }, lens: { colour: "#101010", second: "#403020", rough: 0.05 } } } as never, "m", 0, false);
    expect(u.uIris!.value.w).toBe(0.9);
    // (whites by how theirs differ from the picture's: paler than it, so more than 1)
    expect(u.uSclera!.value.r).toBeGreaterThan(1.05);
    expect(u.uSclera!.value.r).toBeLessThan(1.2);
    expect(u.uIris2!.value.getHexString()).toBe("8a6a30");
    expect(u.uBrow!.value.getHexString()).toBe("302010");
    expect(u.uDust!.value).toBe(0.6);
    expect(u.uBlood!.value.w).toBe(0.8);
    expect(u.uGloss!.value[SLOT.detail].z).toBe(1);
    expect(u.uTint2!.value[SLOT.hair].r).toBeCloseTo(0.3, 5);
    expect(u.uTint2!.value[SLOT.beard].r).toBeCloseTo(0.7, 5);
    expect(u.uGrey!.value.w).toBeCloseTo(0.3, 5);
    // (the grey as it's given: scaled up as the cloths' tints are, grey hairs were white sparks in the sun)
    expect(new THREE.Color(u.uGrey!.value.x, u.uGrey!.value.y, u.uGrey!.value.z).getHexString()).toBe("c0c0c0");
    expect(u.uTint!.value[SLOT.beard].getHex()).not.toBe(u.uTint!.value[SLOT.hair].getHex());
    expect(u.uCloth!.value[SLOT.lens].y).toBe(0.05);
  });

  test("a kit without the redness in its skin picture shows no blood, and a face can move only once it's told what about", () => {
    const m = new PersonMaterial(kit({ redness: false }) as never), u = uniforms(m);
    m.dress(plain as never, "m", 0, false);
    expect(u.uBlood!.value.w).toBe(0);
    m.face({ blink: 1, jaw: 0.4, smile: 0.2, gazeX: 0.1, gazeY: -0.1 });
    expect(u.uFace!.value.toArray()).toEqual([1, 0.4, 0.2, 0]);
    expect(u.uGaze!.value.toArray()).toEqual([0.1, -0.1]);
    const about = { eyes: [new THREE.Vector3(0.03, 1.6, 0.08), new THREE.Vector3(-0.03, 1.6, 0.08)] as [THREE.Vector3, THREE.Vector3], hinge: [1.55, 0.01] as [number, number] };
    m.mime(about);
    expect(u.uMimeEyes!.value[1].x).toBe(-0.03);
    expect(u.uMimeHinge!.value.toArray()).toEqual([1.55, 0.01]);
  });

  test("only the close-up shader has the lustre, metal, thin skin, a lens's grade and a face's moves", () => {
    const lib = THREE.ShaderLib.standard, far = personShader(lib.vertexShader, lib.fragmentShader, false), near = personShader(lib.vertexShader, lib.fragmentShader, true);
    // (and the sky in a lens, bowed, and a catchlight in an eye)
    for (const word of ["uGloss", "skinThin", "uLens", "uIris2", "lampSide", "bowed", "eyeGlint"]) { expect(far.fragment.includes(word)).toBe(false); expect(near.fragment.includes(word)).toBe(true); }
    for (const word of ["aMime", "uFace", "uGaze"]) { expect(far.vertex.includes(word)).toBe(false); expect(near.vertex.includes(word)).toBe(true); }
    // (and both shade by how much sky a point sees, show blood and dust, and have every person's own eyes)
    for (const word of ["shadeOpen", "uBlood", "uDust", "uIris", "uSclera", "uBrow"]) expect(far.fragment.includes(word)).toBe(true);
    expect(far.fragment.includes("float metalnessFactor = 0.0;")).toBe(true);
  });

  test("grey hairs: whole strands close up, an even share where a strand is finer than a pixel, never a pixel here and there", () => {
    const lib = THREE.ShaderLib.standard, far = personShader(lib.vertexShader, lib.fragmentShader, false), near = personShader(lib.vertexShader, lib.fragmentShader, true);
    expect(far.fragment.includes("float grey = vTintB.r;")).toBe(true);
    expect(near.fragment.includes("vTintB.r, smoothstep(0.00025, 0.0008, fwidth(vMapUv.x))")).toBe(true);
    // (what sparkled: a grey chosen by the fraction of a strand's shade times seven, which changes within a pixel)
    for (const s of [far, near]) expect(s.fragment.includes("fract(pic.a * 7.0")).toBe(false);
    // the palest strands first, and as many of them as the share: the strand pictures' shades run evenly from
    // about 0.3 to 0.95, so the shade above which a share of them lies is 0.9 - 0.65 x share
    for (const tile of [hairTile(), strandTile()]) for (const share of [0.2, 0.5, 0.8]) {
      let n = 0, all = 0;
      for (let i = 3; i < tile.length; i += 4, all++) if (tile[i]! / 255 > 0.9 - 0.65 * share) n++;
      expect(Math.abs(n / all - share)).toBeLessThan(0.12);
    }
  });
});

describe("every kind of the shader made ready, for every state people are drawn in", () => {
  const kit = { header: { bones: ["pelvis", "thigh_l", "ball_leaf_l", "thigh_r", "ball_leaf_r"], tiles: {}, neutral: 0.5 }, textures: { colour: new THREE.Texture(), normal: new THREE.Texture(), mask: new THREE.Texture() } };
  const soon = () => new Promise(r => setTimeout(r, 5));

  test("once for each state (the scene's lights, what's drawn into), and what was made isn't asked for again", async () => {
    const drawnWith = new Map<object, { currentProgram: { id: number } }>(), asked: THREE.Object3D[] = [];
    let next = 100;
    const renderer = {
      getRenderTarget: () => null, setRenderTarget: () => {},
      properties: { get: (m: object) => drawnWith.get(m) ?? {} },
      // (three.js gives every kind its program for the state it's in)
      compileAsync: (probes: THREE.Object3D) => { asked.push(probes); for (const p of probes.children) drawnWith.set((p as THREE.Mesh).material as object, { currentProgram: { id: next++ } }); return Promise.resolve(probes); },
    };
    const camera = new THREE.PerspectiveCamera(), scene = new THREE.Scene(), geometry = new THREE.BufferGeometry();
    geometry.setAttribute("aShade", new THREE.BufferAttribute(new Uint8Array(4), 4, true));
    const body = new THREE.SkinnedMesh(geometry, undefined);
    body.skeleton = new THREE.Skeleton([]);
    body.position.set(0, 0, -40);
    body.updateMatrixWorld();
    const a = new PersonMaterial(kit as never), b = new PersonMaterial(kit as never);
    const draw = (m: PersonMaterial) => m.onBeforeRender(renderer as never, scene, camera, geometry, body);
    // not drawn yet: nothing known of the state
    draw(a);
    await soon();
    expect(asked.length).toBe(0);
    // drawn with a program not met before: all four kinds made ready for that state, behind the frame
    drawnWith.set(a, { currentProgram: { id: 7 } });
    draw(a);
    expect(asked.length).toBe(0);
    await soon();
    expect(asked.length).toBe(1);
    expect(asked[0]!.children.map(p => ((p as THREE.Mesh).material as PersonMaterial).customProgramCacheKey()).sort()).toEqual(["person", "person-cards", "person-near", "person-near-cards"]);
    // the same again, or somebody else in one of the kinds just made: nothing
    draw(a);
    drawnWith.set(b, { currentProgram: { id: 101 } });
    draw(b);
    await soon();
    expect(asked.length).toBe(1);
    // another state (a lamp more in the scene, a mirror): its own programs, so once more; with the same four materials
    // kept, whose programs stay alive between people
    drawnWith.set(a, { currentProgram: { id: 8 } });
    draw(a);
    await soon();
    expect(asked.length).toBe(2);
    expect(asked[1]!.children.map(p => (p as THREE.Mesh).material)).toEqual(asked[0]!.children.map(p => (p as THREE.Mesh).material));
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
