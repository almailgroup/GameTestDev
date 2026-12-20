/**
 * Real-world reference ranges for the suspension (docs/suspension.md has the sources): what the
 * road tests are held to, and the shaded bands on the report's graphs.
 */

/** a vehicle class: the game's vehicle (name, variant) and the ranges a real one of its kind falls in */
export interface RefClass {
  key: string;
  name: string;
  variant: number;
  label: string;
  /** ride frequency, Hz (street cars 1.0–1.5: Penske; passenger cars 0.5–1.5: OptimumG) */
  hz: [number, number];
  /** roll gradient, deg/g (OptimumG "Bar Talk": SUVs 4–8, most passenger cars 3–6) */
  roll: [number, number];
  /** what the roll band is: the class's own, or the nearest published one */
  rollNote: string;
  /** low-speed damping ratio averaged over bump and rebound (passenger cars ~0.25 for comfort … ~0.5 firm; OptimumG) */
  zeta: [number, number];
}

const ROAD_HZ: [number, number] = [1.0, 1.5];
const ZETA: [number, number] = [0.25, 0.5];

export const CLASSES: RefClass[] = [
  { key: "suv-0", name: "suv", variant: 0, label: "Full-size SUV", hz: ROAD_HZ, roll: [4, 8], rollNote: "SUV", zeta: ZETA },
  { key: "suv-1", name: "suv", variant: 1, label: "Old SUV", hz: ROAD_HZ, roll: [4, 8], rollNote: "SUV", zeta: ZETA },
  { key: "pickup-0", name: "pickup", variant: 0, label: "Crew-cab pickup", hz: [1.0, 1.7], roll: [4, 8], rollNote: "SUV (nearest)", zeta: ZETA },
  { key: "pickup-1", name: "pickup", variant: 1, label: "Work pickup", hz: [1.0, 1.7], roll: [4, 8], rollNote: "SUV (nearest)", zeta: ZETA },
  { key: "sedan-0", name: "sedan", variant: 0, label: "Saloon / taxi", hz: ROAD_HZ, roll: [3, 6], rollNote: "passenger car", zeta: ZETA },
  { key: "quad-0", name: "quad", variant: 0, label: "Quad (ATV)", hz: [1.2, 2.0], roll: [4, 8], rollNote: "SUV (nearest)", zeta: ZETA },
  { key: "buggy-0", name: "buggy", variant: 0, label: "Dune buggy (long travel)", hz: [1.0, 1.5], roll: [4, 8], rollNote: "SUV (nearest)", zeta: ZETA },
];

/** anti-dive / anti-lift of road suspensions: 0 … about 50 % (Altair MotionView notes; US 6,945,541) */
export const ANTI: [number, number] = [0, 0.5];
