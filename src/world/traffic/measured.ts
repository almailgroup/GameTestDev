import type { LampSpot, V3 } from "./carMesh";
import type { PlateShape } from "./plates";
import type { RimLook } from "./rimBlur";
import type { Cabin } from "../../engine/animation/Boarding";
import data from "./measured.json";

/**
 * What's measured from a close-up model's shape (where its lamps, plates, door and handles are, what
 * its rims look like, its cabin), worked out beforehand for the files there are: it takes going over
 * 200,000 triangles half a dozen times, a tenth of a second and more on a phone the first time each
 * model came by. By the mark of the file's bytes (catalog.json `v`): a file that isn't in here, or has
 * changed since, is measured as it comes in (modelCars.ts `rigParts`, DriverBody.ts `cabinOf`).
 *
 * Written, and held to what's measured, by tests/measured.test.ts: after a model file or the measuring
 * has changed, `MEASURE=write npx vitest run tests/measured.test.ts`.
 */
export interface Measured {
  hinge: V3; handleOut: V3; handleIn: V3; standAt: V3; doorTop?: number;
  lamps: LampSpot[];
  plates: { shape: PlateShape; end: 1 | -1; x: number; y: number; z: number; tilt: number }[];
  rim: RimLook;
  cabin: { cabin: Cabin; handleOut: V3 | null; gripIn: V3 | null };
}

/** (no roof overhead: a number JSON hasn't got) */
const OPEN = "open";
/** as it's kept: to a hundredth of a millimetre */
export const packMeasured = (m: unknown): unknown => JSON.parse(JSON.stringify(m, (_, v: unknown) => (v === Infinity ? OPEN : typeof v === "number" ? +v.toFixed(5) : v)));
const unpack = (m: unknown): Measured => JSON.parse(JSON.stringify(m), (_, v: unknown) => (v === OPEN ? Infinity : v)) as Measured;

const kept = data as Record<string, unknown>;

/** what was measured of the file with this mark (null: nothing, it has to be measured) */
export const measuredOf = (mark: string | undefined): Measured | null => (mark && kept[mark] ? unpack(kept[mark]) : null);
