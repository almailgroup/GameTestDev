// Types for specs.mjs (the tests use it).
export interface Real { make: string | null; model: string | null; label: string; kw: number; nm: number; kg: number; gears: number[]; reverse: number; final: number; to100: number; top: number; drive: string; engine: string; redline: number; springs: string; known: boolean; handling?: Handling; wheelbase?: number; length?: number }
export declare const TYPICAL: Record<string, Omit<Real, "make" | "model" | "known">>;
export declare function lookUp(meta: { name?: string; tags?: (string | { name: string })[] }, category: string): Real;
export interface Handling {
  says?: string; front: number; cg: number; circle: number; turns: number; rear?: number; slack?: number; tyre: string; tyreR?: number; pad: number; stop: number; under: number; spare: number;
  cd: number; area: number; split: number; centre: string; frontDiff: string; rearDiff: string; solidFront?: boolean;
  springs: { front: number[]; rear: number[]; roll: number; damp: number; anti: number; bypass?: number };
  shift: number; stall: number; lag: number; launch?: number; slip: number; esc: number; nm: number;
  real?: { to60: number; quarter: number[]; top: number; est: string[] };
}
