import { Document } from "@gltf-transform/core";
import { KHRMaterialsSpecular, KHRTextureTransform } from "@gltf-transform/extensions";
import sharp from "sharp";
import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { MODELS, PAINTS } from "../src/world/traffic/catalog";
import { nearSource, setNearSource, type LampKind } from "../src/world/traffic/modelCars";
import { dressPacked, PACKED_LAMPS, packedKind } from "../src/world/traffic/packed";
import { cabinOf } from "../src/playground/drive/DriverBody";
import { buildRig, type VehicleRig } from "../src/world/traffic/vehicleRig";
import { vehicleKind } from "../src/world/traffic/vehicles";
import { ENV } from "../src/world/env/shared";
import { KIND, packNear, SHINE } from "../tools/model-cars/pack.mjs";
import { readNear, useModelCars } from "./helpers/modelCars";

/**
 * The near models' materials made one (tools/model-cars/pack.mjs, src/world/traffic/packed.ts): a
 * driven car is a dozen draw calls, not eighty, on a phone and on a desktop; its paint and its lamps,
 * numbers on its corners now, still take the rig's colour and light.
 */

const MODEL = MODELS.filter(m => m.format === "model");
beforeAll(async () => { await useModelCars(); });

const meshes = (o: THREE.Object3D | null) => { const out: THREE.Mesh[] = []; o?.traverse(x => { if ((x as THREE.Mesh).isMesh) out.push(x as THREE.Mesh); }); return out; };
const matOf = (m: THREE.Mesh) => m.material as THREE.MeshStandardMaterial;

/** a rig's packed materials, each with what the shader's given */
function looks(rig: VehicleRig) {
  const out: { mat: THREE.MeshStandardMaterial; paint: THREE.Vector4; lamps: Float32Array }[] = [], done = new Set<THREE.Material>();
  for (const m of meshes(rig.root)) {
    const mat = matOf(m);
    if (Array.isArray(m.material) || !mat.userData.packed || done.has(mat)) continue;
    done.add(mat);
    const sh = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: "#include <common>\n#include <uv_vertex>", fragmentShader: "#include <common>\n#include <map_fragment>\n#include <roughnessmap_fragment>\n#include <metalnessmap_fragment>\n#include <emissivemap_fragment>" };
    mat.onBeforeCompile(sh as never, null as never);
    out.push({ mat, paint: sh.uniforms.uPackPaint!.value as THREE.Vector4, lamps: sh.uniforms.uPackLamps!.value as Float32Array });
  }
  return out;
}

describe("near models in a few draw calls", () => {
  for (const { id, recolour } of MODEL) it(`${id}: under 15 on a phone, under 30 on a desktop; its lamps and paint on its corners, as a rig sets them`, async () => {
    let small: Awaited<ReturnType<typeof readNear>> | null = null;
    for (const phone of [true, false]) {
      const n = await readNear(id, phone), pieces = { body: n.body, door: n.door, steer: n.steer, wheel: n.wheel };
      // (four wheels; and its two number plates, one more)
      const drawn = meshes(n.body).length + meshes(n.door).length + meshes(n.steer).length + meshes(n.wheel).length * 4 + (n.caliper ? meshes(n.caliper).length * 2 : 0) + 1;
      expect(drawn, phone ? "phone" : "desktop").toBeLessThan(phone ? 15 : 30);
      const has = new Set<LampKind>(), of = new Map<THREE.Material, Set<string>>();
      for (const [name, o] of Object.entries(pieces)) for (const m of meshes(o)) {
        const g = m.geometry, mat = matOf(m), look = g.getAttribute("_look"), tint = g.getAttribute("_tint");
        expect(mat.userData.packed, name).toBe(true);
        expect(look.count).toBe(g.getAttribute("position").count);
        expect(tint.count).toBe(look.count);
        const kinds = new Set<number>();
        for (let i = 0; i < look.count; i++) kinds.add(packedKind(look.getZ(i)));
        const lamps = [...kinds].filter(k => k > 1 && k < 9).map(k => PACKED_LAMPS[k]!);
        const its = of.get(mat) ?? of.set(mat, new Set()).get(mat)!;
        lamps.forEach(l => { has.add(l); its.add(l); });
        // (a face is one thing: its corners' numbers the same, 9 (inside the cabin) and 0 (outside it) aside)
        const I = g.index!, is = (i: number) => { const k = packedKind(look.getZ(I.getX(i))); return k === 9 ? 0 : k; };
        for (let t = 0; t < I.count; t += 3) if (is(t) !== is(t + 1) || is(t) !== is(t + 2)) throw new Error(`${id} ${name}: a face half one thing, half another`);
      }
      for (const l of ["head", "tail"] as const) expect(has.has(l), `${id} has a ${l}`).toBe(true);
      // (a material says which lamps are in it, whichever piece they're on: the rig sets those)
      for (const [mat, its] of of) expect([...(mat.userData.lamps as string[])].sort(), `${mat.name}: the lamps it says it has`).toEqual([...its].sort());
      if (phone) { small = n; continue; }
      const kept = nearSource(id);
      setNearSource(id, n);
      try {
        const v = recolour ? 6 : 0, rig = buildRig(vehicleKind(id), v), other = buildRig(vehicleKind(id), 0);
        const its = looks(rig), others = looks(other), want = new THREE.Color(PAINTS[v] ?? "#fff");
        expect(its.length).toBeGreaterThan(1);
        for (const l of its) { expect(l.paint.w).toBe(recolour ? 1 : 0); if (recolour) expect([l.paint.x, l.paint.y, l.paint.z]).toEqual([want.r, want.g, want.b]); }
        for (const l of others) expect(l.paint.w, "its own colour").toBe(0);
        // (each rig's lamps its own: one braking doesn't light another's)
        const at = (k: LampKind) => PACKED_LAMPS.indexOf(k), lamp = (list: typeof its, k: LampKind) => Math.max(...list.filter(l => (l.mat.userData.lamps as string[]).includes(k)).map(l => l.lamps[at(k)]!));
        rig.lights.set({ head: 1, brake: 1, reverse: 0, drl: 1 }, 1);
        other.lights.set({ head: 0, brake: 0, reverse: 0, drl: 0 }, 1);
        expect(lamp(its, "head")).toBeGreaterThan(0.5);
        expect(lamp(its, "tail")).toBeGreaterThan(1.5);
        expect(lamp(others, "head")).toBe(0);
        expect(lamp(others, "tail")).toBe(0);
        // (hazard lights: both sides at once, as each side's indicator is on its own)
        const both = (ind: -1 | 0 | 1 | 2) => { let l = 0, r = 0; for (let i = 0; i < 40; i++) { rig.lights.set({ head: 0, brake: 0, reverse: 0, indicator: ind }, 0.05); ENV.time.value += 0.05; l = Math.max(l, lamp(its, "indL")); r = Math.max(r, lamp(its, "indR")); } return [l > 0, r > 0]; };
        if ((["indL", "indR"] as const).every(k => its.some(l => (l.mat.userData.lamps as string[]).includes(k)))) {
          expect(both(1), "left").toEqual([true, false]);
          expect(both(-1), "right").toEqual([false, true]);
          expect(both(2), "both").toEqual([true, true]);
          expect(both(0), "neither").toEqual([false, false]);
        }
        rig.lights.set({ head: 1, brake: 1, reverse: 0, drl: 1 }, 1);
        // (daylight in its cabin, next to none at night)
        expect(its.some(l => l.lamps[9]! > 0.2)).toBe(true);
        rig.dispose(); other.dispose();
        // (someone sits in a phone's as in a desktop's: the floor, the roof and the door where they are)
        const measured = (src: typeof n) => { setNearSource(id, src); const r = buildRig(vehicleKind(id), 0), c = cabinOf(r, vehicleKind(id).category).cabin; r.dispose(); return c; };
        const big = measured(n), its2 = measured(small!);
        expect(Math.abs(its2.feet[1] - big.feet[1]), "the floor under the driver").toBeLessThan(0.04);
        expect(Math.abs(its2.roof - big.roof), "the roof over the seat").toBeLessThan(0.06);
        expect(Math.abs(its2.sill - big.sill), "the sill").toBeLessThan(0.05);
        for (const k of ["hinge", "handleOut"] as const) expect(Math.hypot(...big.door![k].map((v, i) => v - its2.door![k][i]!)), k).toBeLessThan(0.06);
      } finally { setNearSource(id, kept); }
    }
  });

  it("puts what it draws with where the shader looks for it (three's chunks still have the names it's hung on)", () => {
    const m = new THREE.MeshStandardMaterial(), L = THREE.ShaderLib.standard;
    dressPacked(m);
    const sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader };
    m.onBeforeCompile(sh as never, null as never);
    for (const s of ["_tint.rgb * _tint.rgb", "uPackPaint.rgb", "uPackLamps[kind]"]) expect(sh.vertexShader).toContain(s);
    for (const s of ["diffuseColor *= vPackMore.y < -0.5 ?", "roughnessFactor *= vPackLook.x", "metalnessFactor *= vPackLook.y", "vPackLamp.rgb *", "float shine = painted ? 1.0 : vPackMore.x", "smoothstep(0.025, 0.06, length(mapN.xy))"]) expect(sh.fragmentShader).toContain(s);
  });
});

describe("the packer keeps what a material looks like", () => {
  /** a square of the ground a metre a side, its picture once across it, for `near.body` */
  const doc = new Document(), buffer = doc.createBuffer(), mesh = doc.createMesh("near.body");
  const spec = doc.createExtension(KHRMaterialsSpecular), moves = doc.createExtension(KHRTextureTransform);
  doc.createScene().addChild(doc.createNode("near.body").setMesh(mesh));
  const square = (x: number, m: ReturnType<Document["createMaterial"]>) => {
    const a = (type: "VEC3" | "VEC2", v: number[]) => doc.createAccessor().setType(type).setArray(new Float32Array(v)).setBuffer(buffer);
    mesh.addPrimitive(doc.createPrimitive().setMaterial(m).setIndices(doc.createAccessor().setType("SCALAR").setArray(new Uint16Array([0, 1, 2, 0, 2, 3])).setBuffer(buffer))
      .setAttribute("POSITION", a("VEC3", [x, 0, 0, x + 1, 0, 0, x + 1, 0, 1, x, 0, 1])).setAttribute("NORMAL", a("VEC3", [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0])).setAttribute("TEXCOORD_0", a("VEC2", [0.1, 0.1, 0.9, 0.1, 0.9, 0.9, 0.1, 0.9])));
  };
  const picture = async (dots: number[][], px = 64) => doc.createTexture().setMimeType("image/png").setImage(new Uint8Array(await sharp(Buffer.from(dots.flat()), { raw: { width: 2, height: 2, channels: 3 } }).resize(px, px, { kernel: "nearest" }).png().toBuffer()));

  it("chrome stays chrome, a turned picture stays turned, a fine weave stays as fine as it was", async () => {
    // (chrome whose page has it hardly shine: that's only said of what isn't metal)
    square(0, doc.createMaterial("chrome").setBaseColorFactor([0.8, 0.8, 0.8, 1]).setMetallicFactor(0.9).setRoughnessFactor(0.04).setExtension("KHR_materials_specular", spec.createSpecular().setSpecularFactor(0.16)));
    // (a picture of four colours, turned a quarter: red, green / blue, white)
    const wood = doc.createMaterial("wood").setBaseColorTexture(await picture([[255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 255]]));
    wood.getBaseColorTextureInfo()!.setExtension("KHR_texture_transform", moves.createTransform().setRotation(Math.PI / 2));
    square(2, wood);
    // (a seat: its bumps thirty times across)
    const seat = doc.createMaterial("seat").setBaseColorFactor([0.2, 0.1, 0.05, 1]).setNormalTexture(await picture([[128, 128, 255], [160, 128, 250], [128, 160, 250], [128, 128, 255]], 512));
    seat.getNormalTextureInfo()!.setExtension("KHR_texture_transform", moves.createTransform().setScale([30, 30]));
    square(4, seat);
    await packNear(doc);
    const prims = doc.getRoot().listNodes()[0]!.getMesh()!.listPrimitives(), at = (x: number) => {
      for (const p of prims) { const P = p.getAttribute("POSITION")!; for (let i = 0; i < P.getCount(); i++) if (P.getElement(i, [])[0] === x) return { p, i, look: p.getAttribute("_LOOK")!.getElement(i, []), uv: p.getAttribute("TEXCOORD_0")!.getElement(i, []) }; }
      throw new Error("not there");
    };
    const chrome = at(0);
    expect(chrome.look[0]).toBeCloseTo(0.04, 2);
    expect(chrome.look[1]).toBeCloseTo(0.9, 2);
    expect(packedKind(chrome.look[2]!)).toBe(KIND[""]);
    expect(Math.floor((chrome.look[2]! * 255 + 0.5) / 10) / SHINE).toBeCloseTo(0.16, 1);

    // (what each corner shows is what three shows of the first picture there: u' = v, v' = -u)
    const its = at(2), sheet = its.p.getMaterial()!.getBaseColorTexture()!, { data, info } = await sharp(Buffer.from(sheet.getImage()!)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const P = its.p.getAttribute("POSITION")!, U = its.p.getAttribute("TEXCOORD_0")!;
    let seen = 0;
    for (let i = 0; i < P.getCount(); i++) {
      const [x, , z] = P.getElement(i, [] as number[]) as [number, number, number], [u, v] = U.getElement(i, [] as number[]) as [number, number];
      if (x < 2 || x > 3) continue;
      const a = 0.1 + (x - 2) * 0.8, b = 0.1 + z * 0.8, u1 = b, v1 = 1 - a, want = v1 < 0.5 ? (u1 < 0.5 ? [255, 0, 0] : [0, 255, 0]) : u1 < 0.5 ? [0, 0, 255] : [255, 255, 255];
      const o = (Math.min(info.height - 1, Math.floor(v * info.height)) * info.width + Math.min(info.width - 1, Math.floor(u * info.width))) * 3;
      for (let k = 0; k < 3; k++) expect(Math.abs(data[o + k]! - want[k]!), `corner ${x}, ${z}`).toBeLessThan(12);
      seen++;
    }
    expect(seen).toBeGreaterThanOrEqual(4);

    const m = at(4).p.getMaterial()!;
    expect(m.getExtras().own, "a material of its own").toBe(true);
    expect(m.getNormalTextureInfo()!.getExtension<ReturnType<typeof moves.createTransform>>("KHR_texture_transform")!.getScale()).toEqual([30, 30]);
    expect(at(4).uv[0]).toBeCloseTo(0.1, 5);
  });
});
