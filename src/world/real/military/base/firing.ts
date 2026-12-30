/**
 * The soldiers' rifle range inside Al-Bariq, out by the east fence: where it is, who shoots when, and when nobody does. Four stand at
 * the line under a roof and take turns at paper targets before a bank of earth, a range officer behind them. While anybody at all is
 * past the line (you, somebody of the crowd's, a car), the rifles are down and stay down. The plan's metres. Pure.
 */
import type { P2 } from "./layout";

/** its line's middle, and the way they shoot (the plan's +u: east, over nothing but the fence and the desert) */
export const FIRE = { u: 1256, v: 150, turn: Math.PI / 2, lanes: [-6, -2, 2, 6], far: 50, bank: 61, half: 17, high: 1.45 } as const;
/** a point of the range's own (across, out from the line) in the plan */
export const fireAt = (x: number, z: number): P2 => { const c = Math.cos(FIRE.turn), s = Math.sin(FIRE.turn); return [FIRE.u + x * c + z * s, FIRE.v - x * s + z * c]; };
/** ... and back */
export const fireOf = (u: number, v: number): P2 => { const c = Math.cos(FIRE.turn), s = Math.sin(FIRE.turn), a = u - FIRE.u, b = v - FIRE.v; return [a * c - b * s, a * s + b * c]; };
/** is somebody there where a rifle might point: past the line, between the banks and well to either side, and behind the far bank */
export const inLine = (u: number, v: number): boolean => { const [x, z] = fireOf(u, v); return z > 0.75 && z < 160 && Math.abs(x) < FIRE.half + 8 + z * 0.35; };

/** one man's turn, s: up by the first shot, five shots, down again before the next man's begins; then all wait */
export const TURN = { long: 15, shots: [2.4, 4.6, 6.5, 8.9, 11], down: 12.2, rest: 14 } as const;
export const CYCLE = FIRE.lanes.length * TURN.long + TURN.rest;
/** `t` s into it all: whose turn it is (-1: nobody's), is his rifle up, how many he's fired */
export function turnAt(t: number): { lane: number; up: boolean; fired: number } {
  const q = ((t % CYCLE) + CYCLE) % CYCLE, lane = Math.floor(q / TURN.long); if (lane >= FIRE.lanes.length) return { lane: -1, up: false, fired: 0 };
  const s = q - lane * TURN.long; return { lane, up: s > 0.5 && s < TURN.down, fired: TURN.shots.filter(a => a <= s).length };
}
