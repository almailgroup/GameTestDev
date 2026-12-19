/**
 * The roads traffic drives on: the same list the city's streets are laid from.
 * Points are x, z in the world (metres); traffic keeps to the right of the centre line, as in Kuwait.
 */
export interface Road {
  /** the centre line */
  pts: [number, number][];
  /** the whole carriageway's width, m (both directions, unless one-way) */
  width: number;
  /** lanes each way (or in all, if one-way) */
  lanes: number;
  oneWay: boolean;
  kind: "highway" | "main" | "street" | "track";
  /** how fast traffic goes on it, m/s */
  speed: number;
  /** the road surface's height, m (flat roads); bridges give a height per point instead */
  y?: number;
  ys?: number[];
  name?: string;
}
