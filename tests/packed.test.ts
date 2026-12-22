import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { MODELS, PAINTS } from "../src/world/traffic/catalog";
import { nearSource, setNearSource, type LampKind } from "../src/world/traffic/modelCars";
import { dressPacked, PACKED_LAMPS } from "../src/world/traffic/packed";
import { buildRig, type VehicleRig } from "../src/world/traffic/vehicleRig";
import { vehicleKind } from "../src/world/traffic/vehicles";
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
    for (const phone of [true, false]) {
      const n = await readNear(id, phone), pieces = { body: n.body, door: n.door, steer: n.steer, wheel: n.wheel };
      // (four wheels; and its two number plates, one more)
      const drawn = meshes(n.body).length + meshes(n.door).length + meshes(n.steer).length + meshes(n.wheel).length * 4 + 1;
      expect(drawn, phone ? "phone" : "desktop").toBeLessThan(phone ? 15 : 30);
      const has = new Set<LampKind>(), of = new Map<THREE.Material, Set<string>>();
      for (const [name, o] of Object.entries(pieces)) for (const m of meshes(o)) {
        const g = m.geometry, mat = matOf(m), look = g.getAttribute("_look"), tint = g.getAttribute("_tint");
        expect(mat.userData.packed, name).toBe(true);
        expect(look.count).toBe(g.getAttribute("position").count);
        expect(tint.count).toBe(look.count);
        const kinds = new Set<number>();
        for (let i = 0; i < look.count; i++) kinds.add(Math.round(look.getZ(i) * 255));
        const lamps = [...kinds].filter(k => k > 1 && k < 9).map(k => PACKED_LAMPS[k]!);
        const its = of.get(mat) ?? of.set(mat, new Set()).get(mat)!;
        lamps.forEach(l => { has.add(l); its.add(l); });
        // (a face is one thing: its corners' numbers the same, 9 (inside the cabin) and 0 (outside it) aside)
        const I = g.index!, is = (i: number) => { const k = Math.round(look.getZ(I.getX(i)) * 255); return k === 9 ? 0 : k; };
        for (let t = 0; t < I.count; t += 3) if (is(t) !== is(t + 1) || is(t) !== is(t + 2)) throw new Error(`${id} ${name}: a face half one thing, half another`);
      }
      for (const l of ["head", "tail"] as const) expect(has.has(l), `${id} has a ${l}`).toBe(true);
      // (a material says which lamps are in it, whichever piece they're on: the rig sets those)
      for (const [mat, its] of of) expect([...(mat.userData.lamps as string[])].sort(), `${mat.name}: the lamps it says it has`).toEqual([...its].sort());
      if (phone) continue;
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
        // (daylight in its cabin, next to none at night)
        expect(its.some(l => l.lamps[9]! > 0.2)).toBe(true);
        rig.dispose(); other.dispose();
      } finally { setNearSource(id, kept); }
    }
  });

  it("puts what it draws with where the shader looks for it (three's chunks still have the names it's hung on)", () => {
    const m = new THREE.MeshStandardMaterial(), L = THREE.ShaderLib.standard;
    dressPacked(m);
    const sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader };
    m.onBeforeCompile(sh as never, null as never);
    for (const s of ["_tint.rgb * _tint.rgb", "uPackPaint.rgb", "uPackLamps[kind]"]) expect(sh.vertexShader).toContain(s);
    for (const s of ["diffuseColor *= vPackTint", "roughnessFactor *= vPackLook.x", "metalnessFactor *= vPackLook.y", "vPackLamp *", "smoothstep(0.025, 0.06, length(mapN.xy))"]) expect(sh.fragmentShader).toContain(s);
  });
});
