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
  /**
   * The nodes at its start and its end, if the roads come as a graph (the real-size world's: every
   * piece runs from one node to the next, ids the same in every tile). Given, traffic turns from one
   * road onto another only where they share a node (a flyover passing over a junction is never
   * joined to it); not given, wherever one's end comes near another (the small world's roads).
   */
  a?: number;
  b?: number;
  /** part of a roundabout: whoever's on it goes first, and those coming onto it wait for a gap */
  ring?: boolean;
  /** a lane between buildings, a car park's aisle: nobody drives through, but people walk along it */
  lane?: boolean;
  /** how much of the usual traffic is on it (1): a road few drive has less */
  share?: number;
  /** its start (0) and end (1) run on into ground not loaded yet (a tile's edge): traffic there drives off rather than turning round */
  open?: [boolean, boolean];
}
