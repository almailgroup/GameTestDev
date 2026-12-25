import type { ServiceClock } from "./clock";
import type { Money } from "./money";
import type { Notices } from "./notices";
import type { Places } from "./places";
import type { Roads } from "./roads";
import type { ServiceSave } from "./save";
import type { ServicesWorld } from "./world";

/** What every service is given. */
export interface Shared {
  world: ServicesWorld;
  clock: ServiceClock;
  save: ServiceSave;
  notices: Notices;
  money: Money;
  roads: Roads;
  places: Places;
  /** 0 … 1 */
  random: () => number;
}

/**
 * A service: `version` grows whenever what it shows has changed (a screen looks at it and draws
 * again), its state is plain data, its actions return null or, in words, why not.
 */
export abstract class Service {
  version = 0;
  constructor(protected readonly s: Shared) {}
  /** a few times a second at most, `dt` real seconds since the last */
  tick(_dt: number): void { /* most have nothing to do till they're asked */ }
  protected changed(): void { this.version++; this.s.save.touch(); }
}

/** The same number for the same words and seed, 0 … 1: what's on offer today is the same whenever it's looked at. */
export function luckOf(...of: (string | number)[]): number {
  let h = 2166136261;
  for (const c of of.join("|")) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h ^= h >>> 13; h = Math.imul(h, 1540483477); h ^= h >>> 15; h = Math.imul(h, 0x45d9f3b); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export const pickOf = <A>(from: readonly A[], ...of: (string | number)[]): A => from[Math.min(from.length - 1, Math.floor(luckOf(...of) * from.length))]!;
