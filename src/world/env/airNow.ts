import type { Environment } from "./Environment";
import { ENV } from "./shared";

const air = { wet: 0, windX: 0, windZ: 0 };
/** The weather down on the road: how wet it is (0 … 1), and the wind there, m/s (a fraction of the clouds' own). The same object each time. */
export function airNow(env: Environment): { wet: number; windX: number; windZ: number } {
  air.wet = ENV.wet.value;
  air.windX = env.now.windX * env.now.wind * 0.13;
  air.windZ = env.now.windZ * env.now.wind * 0.13;
  return air;
}
