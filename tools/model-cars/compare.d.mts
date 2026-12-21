export interface Shape { P: ArrayLike<number>; I: ArrayLike<number>; double?: boolean }
export type View = "front" | "rear" | "left" | "right" | "top";
export interface Difference { lines: number; hole: number; out: number }
export function compareBodies(near: readonly Shape[], body: readonly Shape[], o?: { step?: number; tol?: number }): Record<View, Difference>;
export function holesText(r: Record<View, Difference>): string;
