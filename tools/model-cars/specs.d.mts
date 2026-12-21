// Types for specs.mjs (the tests use it).
export interface Real { make: string | null; model: string | null; label: string; kw: number; nm: number; kg: number; gears: number[]; reverse: number; final: number; to100: number; top: number; drive: string; engine: string; redline: number; springs: string; known: boolean; wheelbase?: number; length?: number }
export declare const TYPICAL: Record<string, Omit<Real, "make" | "model" | "known">>;
export declare function lookUp(meta: { name?: string; tags?: (string | { name: string })[] }, category: string): Real;
