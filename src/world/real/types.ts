/**
 * Real-size Kuwait: what the street tiles hold (built by tools/kuwait/build_streets.py from
 * OpenStreetMap, read by tiles.ts). All positions are world metres (see geo.ts); heights are metres
 * above the sea.
 *
 * Every road is cut into pieces that run from one node to the next: a node is wherever roads meet (a
 * junction), where a road ends, or where it crosses a tile's edge (then the next tile's piece starts at
 * exactly the same point). So a piece never has a junction part-way along it, and two pieces that
 * cross in plan without sharing a node pass one over the other (a bridge or a tunnel), never through.
 */

export type RoadClass =
  | "motorway" | "trunk" | "primary" | "secondary" | "tertiary" | "unclassified" | "residential" | "living_street"
  | "motorway_link" | "trunk_link" | "primary_link" | "secondary_link" | "tertiary_link"
  /** a car park's aisle, a driveway, a back lane: narrow, unmarked, no traffic, no lamps; it joins a street at its edge (streets/layout.ts) */
  | "service";

export interface TileRoad {
  /** the OpenStreetMap way it's part of */
  way: number;
  cls: RoadClass;
  name?: string;
  nameAr?: string;
  /** route number (30, 40, 6.5 …) */
  ref?: string;
  /** carriageway width, kerb to kerb, m */
  width: number;
  /** lanes in all (one-way: all in its direction) */
  lanes: number;
  /** traffic only runs from pts[0] towards the last point */
  oneWay: boolean;
  /** speed limit, m/s */
  speed: number;
  bridge: boolean;
  tunnel: boolean;
  /** OpenStreetMap's layer (0 on the ground; 1, 2 … over; -1 … under) */
  layer: number;
  /** part of a roundabout (traffic goes round anticlockwise, as in Kuwait: the points run that way) */
  roundabout: boolean;
  /** the centre line, x, z */
  pts: [number, number][];
  /** the road surface's height at each point (absolute) */
  ys: number[];
  /** the node at each end (ids are the same in every tile); a piece that runs on into the next tile ends at an "edge" node */
  a: number;
  b: number;
}

export type NodeKind = "junction" | "end" | "edge" | "roundabout";

export interface TileNode {
  id: number;
  x: number;
  z: number;
  y: number;
  kind: NodeKind;
  /** traffic lights stand here */
  signals: boolean;
  /** how many road pieces meet here, in all tiles */
  degree: number;
}

export type PointKind = "street_lamp" | "crossing" | "bus_stop" | "speed_camera" | "motorway_junction" | "turning_circle" | "stop" | "give_way";

/** a mapped thing beside or on a road */
export interface TilePoint {
  kind: PointKind;
  x: number;
  z: number;
  /** an exit's name or number, a bus stop's name */
  name?: string;
}

/** a mapped area: what's built there (see build_streets.py for the list) */
export interface TileArea {
  /** e.g. "residential", "commercial", "industrial", "retail", "farmland", "park", "mosque", "school", "fuel", "mall", "supermarket", "parking", "military", "cemetery", "stadium", "hospital", "market" */
  kind: string;
  name?: string;
  /** its outline (closed: the last point is not repeated), x, z; clipped to the tile */
  ring: [number, number][];
}

export interface RealTile {
  i: number;
  j: number;
  /** 0: all sea, 1: all land, 2: both (the coast runs through it) */
  ground: 0 | 1 | 2;
  /** the coastline's pieces in this tile: land on the left going along, sea on the right (as OpenStreetMap draws it) */
  coast: [number, number][][];
  roads: TileRoad[];
  /** the nodes that lie in this tile */
  nodes: TileNode[];
  points: TilePoint[];
  areas: TileArea[];
}

/** land outside Kuwait that's in the game too */
export interface RealRegion { id: string; name: string; nameAr: string; crossing: [number, number]; ring: [number, number][] }

/** public/assets/real/index.json */
export interface RealIndex {
  version: number;
  /** tile side, m (geo.ts TILE) */
  tile: number;
  origin: { lat: number; lon: number };
  /** the tiles there are: i, j, file size (bytes), road pieces */
  tiles: [number, number, number, number][];
  /** every tile's ground (tiles with no roads too): i, j, 0 sea / 1 land / 2 coast; tiles not listed are abroad or open sea */
  ground: [number, number, 0 | 1 | 2][];
  /** the coarse height grid (terrain.bin): int16 cm, row by row from (x0, z0), n × m cells of `cell` m */
  terrain: { x0: number; z0: number; cell: number; n: number; m: number };
  /** the borders the map draws, x, z: the first is Kuwait's, from the Saudi shore round to Umm Qasr (then Iraq's with Iran, by Basra) */
  borders: [number, number][][];
  /** where the ground you may go on ends, as lines nobody gets past: Kuwait's border but for the crossings at Abdali and Nuwaiseeb, and round Basra and Al Khafji (none: the borders) */
  limits?: [number, number][][];
  /** the land over the border that's built and open to go to (Basra, Al Khafji): its outline, and where the highway crosses into it */
  regions?: RealRegion[];
}
