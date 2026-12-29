import type { BoatKind } from "../../../engine/boat/boats";

/**
 * Where the boats that can be taken out lie: beside the piers of the real marinas and harbours, each found by feeling along the map's own
 * piers for one with the water to float it, its deck beside the boat's rail, nothing that's drawn there in its way (the marinas' own yachts), 18 m clear ahead and a way out to the open sea; and off the beaches with no pier, in
 * water that's waded. (tests/moorings.test.ts tries every one against the ground, the piers and the bed as the game has them.)
 */
export interface Float { /** the pier's edge there, the way out from it, the pier's deck over the sea */ x: number; z: number; yaw: number; top: number }
export interface Berth {
  id: string; place: string; kind: BoatKind; /** which paint */ look: number; x: number; z: number; yaw: number;
  /** a jet ski lies too low for a pier: its own dock, steps down to it from the pier's edge */ float?: Float;
  /** off a beach: got to through the water */ wade?: boolean;
}
/** a float's dock, out from the pier's edge: from, to; along it, half; its deck over the sea; how far out the jet ski's middle is */
export const DOCK = { from: 1.4, to: 3.2, half: 1.7, top: 0.5, ski: 3.95 };
const ski = (id: string, place: string, look: number, x: number, z: number, yaw: number, top: number): Berth => ({ id, place, kind: "jetski", look, x: x + Math.sin(yaw) * DOCK.ski, z: z + Math.cos(yaw) * DOCK.ski, yaw: yaw + Math.PI / 2, float: { x, z, yaw, top } });

export const BERTHS: readonly Berth[] = [
  // Souq Sharq's marina
  { id: "sharq-speed", place: "Souq Sharq", kind: "speedboat", look: 0, x: 593.26, z: -1622.69, yaw: 2.185 },
  { id: "sharq-skiff", place: "Souq Sharq", kind: "skiff", look: 0, x: 608.75, z: -1651.25, yaw: 0.524 },
  ski("sharq-ski", "Souq Sharq", 3, 577.33, -1599.06, 4.875, 1.6),
  { id: "sharq-dhow", place: "Souq Sharq", kind: "dhow", look: 0, x: 529.13, z: -1700.77, yaw: 5.32 },
  // Marina Crescent
  { id: "crescent-speed", place: "Marina Crescent", kind: "speedboat", look: 1, x: 8442.05, z: 3344.2, yaw: 1.359 },
  ski("crescent-ski", "Marina Crescent", 1, 8462.07, 3288.63, 6.09, 1.6),
  // the yacht club
  { id: "yacht-speed", place: "Yacht Club", kind: "speedboat", look: 2, x: 7528.75, z: 3430, yaw: 5.76 },
  { id: "yacht-skiff", place: "Yacht Club", kind: "skiff", look: 1, x: 7511.25, z: 3458.75, yaw: 2.618 },
  ski("yacht-ski", "Yacht Club", 2, 7548.66, 3400.38, 4.189, 1.6),
  // the sea club at Ras Al-Ard
  { id: "ard-speed", place: "Ras Al-Ard Sea Club", kind: "speedboat", look: 3, x: 11940, z: 2487.5, yaw: 3.84 },
  { id: "ard-skiff", place: "Ras Al-Ard Sea Club", kind: "skiff", look: 2, x: 11932.5, z: 2495, yaw: 3.84 },
  // Fahaheel: Al Kout's marina, and the fishing harbour below it
  { id: "kout-speed", place: "Al Kout, Fahaheel", kind: "speedboat", look: 1, x: 16125.48, z: 32059.47, yaw: 2.057 },
  { id: "kout-skiff", place: "Al Kout, Fahaheel", kind: "skiff", look: 0, x: 16076.26, z: 32068.64, yaw: 3.618 },
  ski("kout-ski", "Al Kout, Fahaheel", 0, 16022.51, 32121.32, 5.03, 1.6),
  { id: "fahaheel-dhow", place: "Fahaheel's harbour", kind: "dhow", look: 1, x: 16305, z: 32355, yaw: 2.094 },
  // Failaka's harbour
  { id: "failaka-dhow", place: "Failaka", kind: "dhow", look: 1, x: 28480, z: -6391.25, yaw: 5.411 },
  { id: "failaka-skiff", place: "Failaka", kind: "skiff", look: 3, x: 28456.25, z: -6353.75, yaw: 2.269 },
  ski("failaka-ski", "Failaka", 1, 28463.46, -6373.45, 3.84, 1.65),
  // Kubbar: off the sand, on a short line
  { id: "kubbar-speed", place: "Kubbar", kind: "speedboat", look: 2, x: 50095.9, z: 33021.4, yaw: 3.403, wade: true },
  { id: "kubbar-ski", place: "Kubbar", kind: "jetski", look: 2, x: 50044.1, z: 33058, yaw: 3.665, wade: true },
  // the inlet at Khiran
  { id: "khiran-speed", place: "Khiran", kind: "speedboat", look: 3, x: 39999.2, z: 81570, yaw: 1.31, wade: true },
  { id: "khiran-ski", place: "Khiran", kind: "jetski", look: 1, x: 39992, z: 81590, yaw: 1.31, wade: true },
];
