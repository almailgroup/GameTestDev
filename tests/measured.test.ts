import { writeFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cabinOf } from "../src/playground/drive/DriverBody";
import data from "../src/world/traffic/measured.json";
import { MODELS } from "../src/world/traffic/catalog";
import { measuredOf, packMeasured } from "../src/world/traffic/measured";
import { fileMark, modelMade, setNearSource } from "../src/world/traffic/modelCars";
import { rimLook } from "../src/world/traffic/rimBlur";
import { buildRig } from "../src/world/traffic/vehicleRig";
import { vehicleKind } from "../src/world/traffic/vehicles";
import { readNear, useModelCars } from "./helpers/modelCars";

/**
 * What's kept of the close-up models' measures (world/traffic/measured.json) is what measuring them
 * gives, for every file there is. `MEASURE=write` writes it.
 */
const files = MODELS.filter(m => m.format === "model").flatMap(m => (["file", "phone"] as const).filter(w => m[w]).map(w => ({ id: m.id, which: w, mark: fileMark(m, w)! })));
const kept: Record<string, unknown> = {};

/** a model's file, measured (a source with no mark is) */
async function measured(id: string, phone: boolean, mark?: string) {
  setNearSource(id, { ...await readNear(id, phone), mark });
  const m = modelMade(id)!, kind = vehicleKind(id), rig = buildRig(kind, 0), c = cabinOf(rig, kind.category);
  const { hinge, handleOut, handleIn, standAt, doorTop, lamps } = m;
  const out = {
    hinge, handleOut, handleIn, standAt, doorTop, lamps, plates: m.plates.map(({ shape, end, x, y, z, tilt }) => ({ shape, end, x, y, z, tilt })),
    rim: rimLook(m.wheel, m.spots[0]!.radius), cabin: { cabin: c.cabin, handleOut: c.handleOut?.toArray() ?? null, gripIn: c.gripIn?.toArray() ?? null },
  };
  rig.dispose();
  setNearSource(id, null);
  return out;
}

describe("what's measured of the close-up models beforehand", () => {
  beforeAll(() => useModelCars());
  afterAll(() => {
    if (process.env.MEASURE === "write") writeFileSync("src/world/traffic/measured.json", `{\n${Object.entries(kept).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(",\n")}\n}\n`);
  });

  it.each(files)("$id's $which", async ({ id, which, mark }) => {
    const m = kept[mark] = packMeasured(await measured(id, which === "phone"));
    if (process.env.MEASURE === "write") return;
    expect(measuredOf(mark), "not in measured.json: MEASURE=write npx vitest run tests/measured.test.ts").not.toBeNull();
    expect((data as Record<string, unknown>)[mark]).toEqual(m);
    // (and a rig made by it is the same one)
    expect(packMeasured(await measured(id, which === "phone", mark))).toEqual(m);
  }, 120000);

  it("nothing's kept of files there no longer are", () => {
    if (process.env.MEASURE !== "write") expect(Object.keys(data).sort()).toEqual(files.map(f => f.mark).sort());
  });
});
