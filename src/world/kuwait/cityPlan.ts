/**
 * Where Kuwait City sits on the map (game metres, the map's own coordinates), shared by the map
 * (which flattens the ground there to street level) and the city (which builds on it).
 *
 * The map is Kuwait shrunk 40 times, but people and buildings are full size, so the city is a
 * game-scale Kuwait City: a street grid on the headland where the real city stands, the corniche
 * (Gulf Road) round its shore, and the square in the middle.
 */
export const CITY = {
  /** the flattened area (the ground in it is at `ground`) */
  x0: 170, x1: 720, z0: -480, z1: -60,
  /** how far (m) outside the area the ground blends back into the desert */
  blend: 40,
  /** street level, m (the sea is at -1) */
  ground: 0,
};

/** The street grid: a road every `pitch` m from (x0, z0), `road` m wide; blocks between. */
export const GRID = {
  x0: 254, z0: -446, pitch: 72, road: 16,
  /** the grid's columns and rows of blocks (block a is east of road a) */
  cols: [-1, 0, 1, 2, 3, 4, 5] as const,
  rows: [0, 1, 2, 3, 4, 5] as const,
  /** the block that's the square (Safat Square), and the one with the mosque */
  square: [3, 2] as const,
  mosque: [1, 3] as const,
  /** downtown, where the towers are */
  downtown: { x: 470, z: -300, r: 115 },
};

/** How far (m) from the shore the corniche road runs (its middle). */
export const CORNICHE = 24;
