/**
 * How the country and Kuwait City share one world. The city is built four times smaller than
 * real, about (15000, 0); the country's survey was drawn forty times smaller than real, so it's
 * laid ten times larger, with the city's own place on it at the city's centre. Heights over the
 * sea are stretched less (the land is very flat).
 */
export type P2 = [number, number];
/** the world is this many times the survey's size, and this many times its height over the sea */
export const SCALE = 10, RISE = 6;
/** the survey's point that lies at the city's centre, and that centre in the world */
export const FROM: P2 = [451.489, -434.6], AT: P2 = [15000, 0];
/** a point of the survey, in the world */
export const W = (x: number, z: number): P2 => [AT[0] + (x - FROM[0]) * SCALE, AT[1] + (z - FROM[1]) * SCALE];
/** a point of the world, on the survey */
export const S = (x: number, z: number): P2 => [FROM[0] + (x - AT[0]) / SCALE, FROM[1] + (z - AT[1]) / SCALE];
