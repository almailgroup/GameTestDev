import { writeFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { cabinOf } from "../src/playground/drive/DriverBody";
import { MODELS } from "../src/world/traffic/catalog";
import { MEASURED } from "../src/world/traffic/measured";
import { measuresOf, type Measures } from "../src/world/traffic/measures";
import { modelMade, setNearSource } from "../src/world/traffic/modelCars";
import { buildRig } from "../src/world/traffic/vehicleRig";
import { vehicleKind } from "../src/world/traffic/vehicles";
import { readNear, useModelCars } from "./helpers/modelCars";

/**
 * What's measured on each car's own shape (world/traffic/measures.ts) is worked out beforehand:
 * measured.ts holds it, and this holds it to the models as they are. `npm run car-measures` writes it
 * again (after a model's been built anew, or what's measured has changed).
 */

const WRITE = !!process.env.MEASURE;
const IDS = MODELS.filter(m => m.format === "model").map(m => m.id);
const written: Record<string, Measures> = {};

beforeAll(async () => { await useModelCars(); }, 120000);

/** a model's measures, from its near file's shape */
async function measure(id: string, phone = false): Promise<Measures> {
  setNearSource(id, await readNear(id, phone));
  const m = modelMade(id)!, rig = buildRig(vehicleKind(id), 0), c = cabinOf(rig, vehicleKind(id).category);
  rig.dispose();
  return {
    hinge: m.hinge, handleOut: m.handleOut, handleIn: m.handleIn, standAt: m.standAt, ...(m.doorTop === undefined ? {} : { doorTop: m.doorTop }),
    lamps: m.lamps, plates: m.plates.map(({ shape, end, x, y, z, tilt }) => ({ shape, end, x, y, z, tilt })), rim: rig.rim,
    cabin: { cabin: c.cabin, handleOut: c.handleOut?.toArray() ?? null, gripIn: c.gripIn?.toArray() ?? null },
  };
}

/** every number in it, by where it is */
function numbers(v: unknown, at = "", out = new Map<string, unknown>()): Map<string, unknown> {
  if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) { if (x !== undefined) numbers(x, `${at}.${k}`, out); }
  else out.set(at, v);
  return out;
}

/** a value as it's written in the file: to a hundredth of a millimetre */
function text(v: unknown): string {
  if (typeof v === "number") return Number.isFinite(v) ? String(+v.toFixed(5)) : String(v);
  if (Array.isArray(v)) return `[${v.map(text).join(", ")}]`;
  if (v && typeof v === "object") return `{ ${Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => `${k}: ${text(x)}`).join(", ")} }`;
  return JSON.stringify(v);
}

describe("what's measured on the cars beforehand", () => {
  for (const id of IDS) {
    it(`the ${id}: as its model has it`, async () => {
      const now = await measure(id);
      if (WRITE) { written[id] = now; return; }
      const has = measuresOf(id);
      expect(has, "measured").toBeTruthy();
      const a = numbers(has), b = numbers(now);
      expect([...a.keys()].sort()).toEqual([...b.keys()].sort());
      for (const [k, v] of b) {
        if (typeof v === "number" && Number.isFinite(v)) expect(Math.abs((a.get(k) as number) - v), k).toBeLessThan(2e-5);
        else expect(a.get(k), k).toBe(v);
      }
    }, 120000);
  }

  it.skipIf(!WRITE)("written", () => {
    writeFileSync("src/world/traffic/measured.ts", `// written by \`npm run car-measures\`: not by hand\nimport type { Measures } from "./measures";\n\nexport const MEASURED: Readonly<Record<string, Measures>> = {\n${Object.entries(written).map(([id, m]) => `  ${JSON.stringify(id)}: {\n${Object.entries(m).map(([k, v]) => `    ${k}: ${text(v)},\n`).join("")}  },\n`).join("")}};\n`);
  });

  it.skipIf(WRITE)("has every model and no other", () => { expect(Object.keys(MEASURED).sort()).toEqual([...IDS].sort()); });

  it.skipIf(WRITE)("makes the same rig of a file that comes with it, without going over its shape", async () => {
    const id = "lc300", kind = vehicleKind(id);
    setNearSource(id, await readNear(id));
    const plain = buildRig(kind, 0), cabin = cabinOf(plain, kind.category);
    const src = await readNear(id);
    setNearSource(id, { ...src, known: measuresOf(id) });
    const reads = vi.spyOn(THREE.Vector3.prototype, "fromBufferAttribute");
    const t = buildRig(kind, 0), c = cabinOf(t, kind.category), n = reads.mock.calls.length;
    reads.mockRestore();
    // (its lamps' glow and the like may look at a few corners: not at the model's hundred thousand)
    expect(n).toBeLessThan(2000);
    for (const k of ["handleOutside", "handleInside", "standAt"] as const) expect(t.door![k].distanceTo(plain.door![k]), k).toBeLessThan(1e-4);
    expect(t.door!.pivot.position.distanceTo(plain.door!.pivot.position)).toBeLessThan(1e-4);
    expect(t.door!.top).toBeCloseTo(plain.door!.top!, 4);
    expect(c.handleOut!.distanceTo(cabin.handleOut!)).toBeLessThan(1e-4);
    expect(c.gripIn!.distanceTo(cabin.gripIn!)).toBeLessThan(1e-4);
    expect(c.cabin.roof).toBeCloseTo(cabin.cabin.roof, 4);
    expect(t.rim.out).toBeCloseTo(plain.rim.out, 4);
    plain.dispose(); t.dispose();
  }, 60000);
});
