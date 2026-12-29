import { readFileSync } from "node:fs";
import * as THREE from "three";
import { beforeAll, expect, it } from "vitest";
import type { CharacterAssets } from "../src/engine/character/assets";
import { Character } from "../src/engine/character/Character";
import type { BodyParams } from "../src/engine/character/params";
import { figureOf, kitHas, sameLook, wearOf } from "../src/engine/character/people/look";
import { phoneHair } from "../src/engine/character/people/groom";
import { PeopleKit } from "../src/engine/character/people/kit";
import { mimeOf } from "../src/engine/character/people/build";
import type { PersonMaterial } from "../src/engine/character/people/material";
import { sew, unpack } from "../src/engine/character/people/tailor";
import { Bodies, FINER, type Row, SHARED, type Uniforms, uniformsOf } from "../src/world/real/airport/Bodies";
import { looksOf } from "../src/world/real/airport/cast";
import { ACROSS, HANDLES, HELD, wayOf } from "../src/world/real/airport/pose";
import { playerAssets } from "./helpers/character";
import { withPeople } from "./helpers/robe";

const SORTS = ["tourist", "local", "resident", "business", "pilgrim", "student"];
const who = (id: number, sort = SORTS[id % 6]!, role = "leaves"): never => ({ id, nth: 0, seed: id * 7717 + 5, role, sort, woman: id % 2 === 0, child: false, party: { all: [], sort, seed: 1 + id } }) as never;
let assets: CharacterAssets, b: Bodies;
beforeAll(async () => {
  assets = await withPeople(await playerAssets()); Object.assign(assets.people!.kit.textures!, { skin: new THREE.Texture(), skinNormal: new THREE.Texture(), robe: new THREE.Texture() }); b = new Bodies(assets, { mobile: false });
  let n = 0; for (const g = b.make(id => looksOf(who(id)), [false, false, false, false, false, true, false, false]); !g.next().done;) if (n++ % 50 === 0) await new Promise(r => setTimeout(r, 0));
}, 90000);

/** a renderer, as far as a material asks one */
const STUB = { info: { render: { frame: 0 } }, getRenderTarget: () => null, getContext: () => ({ getContextAttributes: () => ({ antialias: false }) }) } as unknown as THREE.WebGLRenderer;
const flat = (v: unknown): number[] => (Array.isArray(v) ? v.flatMap(flat) : typeof v === "number" ? [v] : (v as THREE.Vector4).toArray());
const picture = (v: unknown): boolean => v === null || !!(v as THREE.Texture).isTexture;
/** the shader's text a batch is drawn with */
function textOf(m: PersonMaterial): { vertex: string; fragment: string } {
  const lib = THREE.ShaderLib.physical, sh = { uniforms: THREE.UniformsUtils.clone(lib.uniforms), vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader }; m.onBeforeCompile(sh as never, null as never);
  return { vertex: sh.vertexShader, fragment: sh.fragmentShader };
}
/** those of a material's uniforms that the shader it's drawn with reads */
const read = (m: PersonMaterial): Uniforms => { const { vertex, fragment } = textOf(m); return Object.fromEntries(Object.entries(uniformsOf(m)).filter(([n]) => new RegExp(`uniform[^;]*\\b${n}\\b`).test(vertex + fragment))); };
/** what the material has for somebody by themselves that the batch hasn't for them, by name: `one` theirs, `all` the batch's, `row` their numbers in its picture */
function uncarried(one: Uniforms, all: Uniforms, rows: readonly Row[], row: Float32Array): string[] {
  const out: string[] = [];
  for (const [name, { value }] of Object.entries(one)) {
    if (picture(value)) { if (all[name]?.value !== value) out.push(name); continue; }
    const is = flat(value), r = rows.find(q => q.name === name), has = !r ? (SHARED.has(name) && all[name] ? flat(all[name]!.value) : []) : Array.from({ length: r.many * r.size }, (_, i) => row[(r.at + Math.floor(i / r.size)) * 4 + i % r.size]!);
    if (has.length !== is.length || is.some((x, i) => !(Math.abs(x - has[i]!) < 1e-3 + 1e-5 * Math.abs(x)))) out.push(name);
  }
  return out;
}
type Within = { rows: Row[]; wide: number; dress(d: unknown, g: THREE.BufferGeometry, to: Float32Array, at: number): void };

it("Terminal 2's people are drawn together, each with their own colours, from one shader that has every piece put in", () => {
  expect(b.ready).toBe(true); expect(b.batches.length).toBeLessThanOrEqual(2); expect(b.people.length).toBe(8);
  const p = b.poses.picture!.image; expect(p.width).toBe(ACROSS); for (const v of p.data as Uint16Array) if ((v & 0x7c00) === 0x7c00) throw new Error("a pose that isn't a number");
  const { rows } = b as unknown as Within;
  for (const [i, q] of b.batches.entries()) {
    const { vertex, fragment } = textOf(q.mat);
    for (const t of [vertex, fragment]) {
      expect(t).toContain("texelFetch(uWho"); expect(t.match(/uniform highp sampler2D uWho;/g)).toHaveLength(1);
      // (nobody's own number is still a uniform: they'd all have the first one's; nor read from a list that's gone)
      const left = [...t.matchAll(/^\s*uniform\s+(?:highp |mediump |lowp )?(\w+)\s+(u[A-Z]\w*)/gm)].filter(m => !/^sampler/.test(m[1]!)).map(m => m[2]!), mine = new Set(Object.keys(uniformsOf(q.mat)));
      expect(left.filter(n => mine.has(n) && !SHARED.has(n))).toEqual([]);
      for (const r of rows) if (r.many > 1) expect(new RegExp(`\\b${r.name}\\b`).test(t), r.name).toBe(false);
    }
    expect(vertex).toContain("getIndirectIndex(gl_DrawID)"); expect(vertex).toContain("#include <batching_pars_vertex>"); expect(vertex).not.toContain("#include <skinning_pars_vertex>"); expect(vertex).toContain("mat3(batchingMatrix) * mat3(skinMatrix)");
    if (i) expect(vertex).toContain("modelMatrix * batchingMatrix * skinMatrix");
    expect(fragment).toContain("hallLight(transform"); expect(fragment).toContain("discard; }"); expect(fragment).toContain("directLight.color *= vAir.x"); expect(fragment).toContain("float open = vAir.x;");
    // (as it's drawn nothing makes one kind of it the other, or takes the bones out)
    const cam = new THREE.PerspectiveCamera(); q.mat.onBeforeRender(STUB, new THREE.Scene(), cam, q.mesh.geometry, q.mesh); expect("NEAR" in q.mat.defines!).toBe(i === 1); expect("HAIR_CARDS" in q.mat.defines!).toBe(i === 1); expect("USE_SKINNING" in q.mat.defines! && "USE_SHADE" in q.mat.defines!).toBe(true);
  }
  const q = b.batches[0]!, w = q.who.image.width * 4, a = q.who.image.data as Float32Array; expect(new Set(b.people.map(d => a.slice(d.at * w, d.at * w + w).join())).size).toBe(b.people.length);
});

it("whatever the people's material knows of somebody by themselves, the terminal's have too, near and far", { timeout: 90000 }, () => {
  const { rows, wide } = b as unknown as Within, kit = assets.people!.kit, within = b as unknown as Within, cam = new THREE.PerspectiveCamera(), scene = new THREE.Scene();
  let caught = 0;
  for (const d of b.people) for (const near of [false, true]) {
    // (as the streets have them: a body of their own, dressed, and drawn for a camera beside them or down the hall)
    const c = new Character(assets, d.look), paint = (c as unknown as { person: { paint: PersonMaterial } }).person.paint, g = unpack(sew(kit, { figure: d.figure, level: near ? 0 : 2, net: null, drape: null })).shape, mesh = new THREE.Mesh(g, paint), q = b.batches[near ? 1 : 0]!;
    cam.position.set(0, 1, near ? 0.01 : 40); cam.updateMatrixWorld(); if (near) paint.mime(mimeOf(kit, d.figure)); paint.onBeforeRender(STUB, scene, cam, g, mesh); q.mat.onBeforeRender(STUB, scene, cam, q.mesh.geometry, q.mesh);
    const data = q.who.image.data as Float32Array, at = near ? b.slots[0]!.at : d.at; if (near) within.dress(d, g, data, at);
    const one = read(paint), all = uniformsOf(q.mat), row = data.slice(at * wide * 4, (at + 1) * wide * 4); if (near) (one.uFace!.value as THREE.Vector4).setX(0).setY(0).setZ(0);
    expect(Object.keys(one).length).toBeGreaterThan(35);
    expect(uncarried(one, all, rows, row), `${d.id} ${near ? "near" : "far"}`).toEqual([]);
    // (and one that wasn't would be found: a number of theirs that has no place in the row, one said to be everybody's, a list grown longer)
    if (uncarried(one, all, rows.filter(r => r.name !== "uSkinRound"), row).includes("uSkinRound")) caught++;
    expect(uncarried({ ...one, uScar: { value: new THREE.Vector3(d.id, 1, 2) } }, all, rows, row)).toEqual(["uScar"]);
    expect(uncarried({ ...one, uCloth: { value: [...one.uCloth!.value as THREE.Vector3[], new THREE.Vector3(0, 0, d.id + 1)] } }, all, rows, row)).toEqual(["uCloth"]);
    g.dispose(); c.dispose();
  }
  expect(caught).toBe(16);
  // what's said to be the same for everybody is
  const some = b.people.map(d => { const c = new Character(assets, d.look), u = uniformsOf((c as unknown as { person: { paint: PersonMaterial } }).person.paint), l = [...SHARED].map(n => `${n} ${flat(u[n]!.value).join()}`).join("|"); c.dispose(); return l; }); expect(new Set(some).size).toBe(1);
});

it("their finer meshes have room, and what they hold is where their hands are", { timeout: 90000 }, () => {
  const kit = assets.people!.kit, role = ["leaves", "leaves", "officer", "clerk", "cleaner", "keeper", "crew", "leaves"];
  for (let id = 0; id < 14; id++) { const p = looksOf(who(100 + id, SORTS[(id >> 1) % 6]!, role[id % 8]!)), f = figureOf(p, wearOf(p)); for (const r of FINER) { const s = sew(kit, { figure: f, level: 2 - r.below, net: null, drape: null }); expect(s.streams[0]!.array.length / 3).toBeLessThan(r.room[0]); expect(s.index.length / 3).toBeLessThan(r.room[1]); } }
  for (const k of ["m", "f"] as const) {
    const { clips, s } = b.poses.of[k], h = b.poses.hands, row = (n: string, i = 0): number => (clips.get(n)!.row + i) * HELD, eat = clips.get("eat")!; let low = 9, high = 0;
    for (let i = 0; i <= eat.n; i++) { const y = h[row("eat", i) + 8]! / s; low = Math.min(low, y); high = Math.max(high, y); } expect(Math.abs(low - HANDLES.cup[1])).toBeLessThan(0.03); expect(high).toBeGreaterThan(HANDLES.cup[1] + 0.25);
    // (a phone being read is before the chest, its face to theirs and leaning back a little; at a call it's by the ear)
    const o = row("phone"), face = new THREE.Vector3(0, 0, 1).applyQuaternion(new THREE.Quaternion(h[o + 3]!, h[o + 4]!, h[o + 5]!, h[o + 6]!)); expect(h[o + 1]! / s).toBeGreaterThan(1); expect(h[o + 2]).toBeGreaterThan(0.1); expect(face.z).toBeLessThan(-0.3); expect(face.y).toBeGreaterThan(0); expect(h[row("call") + 1]! / s).toBeGreaterThan(1.4);
  }
});

it("hands are on what's pushed or pulled for as long as they walk with it, and on nothing once it's handed in", () => {
  const way = (o: object, walking: boolean): string => wayOf({ id: 5, stance: "easy", child: false, ...o }, walking);
  for (const stance of ["easy", "phone", "call", "behind", "pull", "push"] as const) { expect(way({ stance, trolley: true }, true)).toBe("walkPush"); expect(way({ stance, case_: true }, true)).toBe("walkPull"); }
  expect(way({ stance: "push", cart: true }, true)).toBe("walkPush"); expect(way({ stance: "push", cart: true }, false)).toBe("push"); expect(way({ stance: "pull", case_: true }, false)).toBe("pull");
  expect(way({ stance: "pull" }, false)).toMatch(/^easy/); expect(way({ stance: "push" }, true)).toMatch(/^walk\d/);
});

it("a phone's near mesh, with its own hair, has a place it fits in too", { timeout: 60000 }, () => {
  const file = (n: string): ArrayBuffer => { const f = readFileSync(`public/assets/characters/people/${n}`); return f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as ArrayBuffer; };
  const blank = new THREE.Texture(), kit = PeopleKit.read(file("people-lite.bin"), { colour: blank, normal: blank, mask: blank } as never), r = FINER.find(f => f.many > 0)!; kit.join(file("people-lite-more.bin")); expect(kit.levels).toBe(2);
  phoneHair(true); kitHas(n => kit.wears(n));
  try { for (let id = 0; id < 40; id++) { const p = looksOf(who(300 + id, SORTS[id % 6]!, ["leaves", "clerk", "lands", "keeper"][id % 4]!)), s = sew(kit, { figure: figureOf(p, wearOf(p)), level: 0, net: null, drape: null }); expect(s.streams[0]!.array.length / 3).toBeLessThan(r.onPhone[0]); expect(s.index.length / 3).toBeLessThan(r.onPhone[1]); } }
  finally { phoneHair(false); const own = assets.people!.kit; kitHas(n => own.wears(n)); }
});

it("of all who travel through or wait there, no two look alike", { timeout: 60000 }, () => {
  const all: BodyParams[] = []; for (let id = 0; id < 260; id++) looksOf({ ...(who(id, SORTS[id % 6]!, id < 50 ? "greets" : id % 3 ? "leaves" : "lands") as object), child: id >= 50 && id % 5 === 1, party: { all: [1, 2], sort: SORTS[id % 6], seed: 1 + (id >> 2) } } as never, all);
  expect(all.length).toBe(260); const pairs: string[] = []; for (let a = 0; a < all.length; a++) for (let c = 0; c < a; c++) if (sameLook(all[a]!, all[c]!)) pairs.push(`${a} ${c} ${all[a]!.look.wear!.dress}`); expect(pairs).toEqual([]);
});

it("one who sat when last seen, and stands when seen again (or somewhere else at once), stands: a change of stance in sight goes gently", () => {
  const d = b.people[0]!, a = b.batches[0]!.now.image.data as Float32Array, mix = (): number => a[d.at * 8 + 2]!, at = (x: number, way: string, sat: number): void => b.place(0, x, 0, 0, 0, way, sat, 1, 1 / 60, 0, 0, 1);
  at(0, "sit0", 1); expect(mix()).toBe(0); at(0, "easy0", 0); expect(mix()).toBeGreaterThan(0.9);
  at(0, "sit0", 1); b.hide(0); at(0, "easy0", 0); expect(mix()).toBe(0); at(0, "sit0", 1); at(30, "easy0", 0); expect(mix()).toBe(0);
  // (and a finer mesh put on in the middle of it goes on from there)
  at(30, "sit0", 1); at(30, "easy0", 0); const s = b.slots[0]!, move = (b as unknown as { move(d: unknown, s: unknown): void }).move.bind(b), was = mix(); s.of = d; move(d, s);
  const near = b.batches[1]!, m = near.now.image.data as Float32Array; expect(m[s.at * 8 + 2]).toBe(was); expect(near.mesh.getVisibleAt(s.at)).toBe(true); expect(b.batches[0]!.mesh.getVisibleAt(d.at)).toBe(false);
  at(30, "easy0", 0); expect(m[s.at * 8 + 2]).toBeLessThan(was); b.hide(0); expect(near.mesh.getVisibleAt(s.at)).toBe(false); s.of = null; move(d, null); expect(b.batches[0]!.mesh.getVisibleAt(d.at)).toBe(false); at(30, "easy0", 0); expect(b.batches[0]!.mesh.getVisibleAt(d.at)).toBe(true);
  b.dispose();
});
