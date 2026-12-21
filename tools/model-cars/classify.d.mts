// Types for classify.mjs (the tests use it).
export declare const CATEGORIES: string[];
export interface Shape { length: number; width?: number; height: number; wheels?: number; profile?: number[] }
export interface Meta { name?: string; tags?: (string | { name: string })[]; categories?: (string | { name: string })[]; description?: string }
export declare function classify(meta: Meta, shape?: Shape | null): { category: string; score: Record<string, number>; why: string[]; sure: number };
