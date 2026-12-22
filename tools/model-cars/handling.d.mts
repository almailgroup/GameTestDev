// Types for handling.mjs (the tests use it).
import type { Handling } from "./specs.mjs";
export declare const HANDLING: Record<string, Handling>;
export declare const TYPICAL_HANDLING: Record<string, Handling>;
export declare function forGame(h: Handling): Partial<Handling>;
export declare function handlingOf(model: string | null, category: string, drive?: string): Handling | undefined;
