/**
 * Real-size Kuwait: where things are. One world metre is one real metre. The origin is Safat Square,
 * in the old town of Kuwait City; x runs east and z south (as in the rest of the game), on a flat
 * local projection with the same metres per degree as the game's survey (tools/kuwait/build_kuwait.py).
 * Kuwait reaches about 90 km from the origin, where a float32 still has its centimetre: fine for
 * drawing (every tile's mesh is placed at its own corner) and for the physics.
 */
export const ORIGIN = { lat: 29.3727, lon: 47.9758 } as const;
/** metres per degree of longitude and of latitude (the survey's own) */
export const M_PER_LON = 97078.75140714366, M_PER_LAT = 110600;

/** a latitude and longitude, in the world: [x, z] (metres) */
export function toWorld(lat: number, lon: number): [number, number] {
  return [(lon - ORIGIN.lon) * M_PER_LON, -(lat - ORIGIN.lat) * M_PER_LAT];
}
/** a point of the world, as [lat, lon] */
export function toLatLon(x: number, z: number): [number, number] {
  return [ORIGIN.lat - z / M_PER_LAT, ORIGIN.lon + x / M_PER_LON];
}

/** the side of a tile, m: tile (i, j) holds x in [i·TILE, (i+1)·TILE) and z in [j·TILE, (j+1)·TILE) */
export const TILE = 1000;
export const tileOf = (x: number, z: number): [number, number] => [Math.floor(x / TILE), Math.floor(z / TILE)];
export const tileKey = (i: number, j: number): string => `${i}_${j}`;
