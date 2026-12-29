import type { CatalogModel } from "./catalog";

/**
 * The desert's own vehicles, hired out by some of the winter camps: a two-seat dune buggy and a quad bike. No maker's: drawn and
 * modelled for this game (their shapes: sandCars.ts; how they go: engine/vehicle/specs.ts), so they aren't in catalog.json, which
 * is written by a tool from the models it finds, and the traffic, the car parks and the car market never pick one. By id they're
 * found as any other (`catalogModel`, `vehicleKind`, `driveSpec`).
 */
export const BUGGY = "dune-buggy", QUAD = "quad-bike";

/** their paints: the first is the one they're made in */
const PAINT: Record<string, readonly string[]> = {
  [BUGGY]: ["#c4401c", "#2f6d8e", "#d9a21b", "#e9e4d6", "#3f7a49", "#7d2433"],
  [QUAD]: ["#a81f24", "#2a5fa5", "#e0b21e", "#2f8c52", "#1d1f22", "#e36a1c"],
};

const none = { engine: "petrol", drive: "4wd", springs: "coilover" } as const;

export const SAND_KINDS: readonly CatalogModel[] = [
  {
    id: BUGGY, file: "", format: "made", category: "sand", weight: 0, recolour: true, paints: PAINT[BUGGY]!, label: "dune buggy",
    specs: { ...none, kw: 108, nm: 152, kg: 760, wheelbase: 2.26, gears: [3.1, 2.05, 1.45, 1.06], reverse: 3.1, final: 5.6, to100: 6.2, top: 125, redline: 8200 },
    size: { length: 3.36, width: 1.78, height: 1.82 }, wheelbase: 2.26, wheel: { radius: 0.37, width: 0.29 },
    wheels: [[0.74, 1.2], [-0.74, 1.2], [0.74, -1.06], [-0.74, -1.06]], steer: { at: [0.35, 1.02, 0.22], own: true }, door: false,
  },
  {
    id: QUAD, file: "", format: "made", category: "sand", weight: 0, recolour: true, paints: PAINT[QUAD]!, saddle: true, label: "quad bike",
    specs: { ...none, kw: 34, nm: 58, kg: 285, wheelbase: 1.27, gears: [3.3, 2.15, 1.5, 1.14], reverse: 3.3, final: 6.4, to100: 9.5, top: 98, redline: 8600 },
    size: { length: 2.02, width: 1.18, height: 1.18 }, wheelbase: 1.27, wheel: { radius: 0.285, width: 0.25 },
    wheels: [[0.46, 0.65], [-0.46, 0.65], [0.46, -0.62], [-0.46, -0.62]], steer: { at: [0, 1.06, 0.3], own: true }, door: false,
  },
];
export const isSandKind = (id: string): boolean => id === BUGGY || id === QUAD;
