/**
 * Real-size Kuwait's outskirts' infrastructure: a tile's file read back (tools/kuwait/build_infra.py
 * writes them, from OpenStreetMap: © OpenStreetMap contributors, ODbL), and the shapes both sides agree
 * on (where a pylon's wires hang, how a span sags). Pure: no three.js (the flora's worker reads the
 * ground the trees keep off from here too).
 *
 * The format (little-endian; positions are int16 of 1/16 m from the tile's corner, angles uint16 of a
 * turn, sizes uint16 of 1/10 m):
 *   header (32 bytes): magic "RKI1", version 1, i, j (int16), then the counts (uint16): pylons, spans,
 *     walls, props, pipes, kept polygons, kept segments
 *   pylon (10): x, z, yaw, kind, height (m), flags (1: an aviation light), 0
 *   span (18): a.x, a.z, b.x, b.z, a.yaw, b.yaw, a.kind, b.kind, a.height, b.height, sag (1/4 m), flags (1: marker balls)
 *   wall (10): a.x, a.z, b.x, b.z, kind, height (1/10 m)
 *   prop (14): kind, 0, x, z, yaw, a, b, c
 *   pipe (12): a.x, a.z, b.x, b.z, radius (cm), pipes side by side, flags (1: a buried, 2: b buried), 0
 *   kept polygon: n (uint8), n × (x, z)
 *   kept segment (8): a.x, a.z, b.x, b.z
 */
import { TILE } from "../geo";
import { scrubPlot } from "../wildLand";

export const INFRA_MAGIC = 0x31494b52;

/** a pylon's kind: steel lattice by the line's voltage, a concrete pole, a substation's gantry */
export const enum PylonKind { L400 = 0, L275 = 1, L132 = 2, Pole = 3, Gantry = 4 }
export const PYLON_KINDS = 5;
/** a wall's kind: a farm's block wall, a substation's fence (concrete posts, mesh), chain-link */
export const enum WallKind { Farm = 0, Fence = 1, Chain = 2 }
/** a prop's kind (its a, b, c are sizes, m, as the kind says) */
export const enum PropKind {
  /** a fenced wellhead, its Christmas tree */
  Well = 0,
  /** a beam pump on its well */
  Pump = 1,
  /** a storage tank: a its radius, c its height */
  Tank = 2,
  /** a flare stack: c its height */
  Flare = 3,
  /** a transformer: a long, b wide, c high */
  Transformer = 4,
  /** a row of a substation's gantries: a long, c high */
  GantryRow = 5,
  /** a substation's control building: a, b, c */
  Control = 6,
  /** a power station's turbine hall: a long, b wide, c high */
  Hall = 7,
  /** a stack: a its radius, c its height */
  Stack = 8,
  /** a plastic greenhouse tunnel: a long, b wide, c high */
  Greenhouse = 9,
  /** a farm shed: a, b, c */
  Shed = 10,
  /** a farmhouse: a, b, c */
  Farmhouse = 11,
  /** a gate in a wall: a wide, b high, c 1 a farm's (else a yard's) */
  Gate = 12,
  /** a centre-pivot irrigation rig: a its reach */
  Pivot = 13,
  /** a sprinkler line: a long */
  Sprinkler = 14,
  /** a row of solar panels: a long, b deep, c high */
  Solar = 15,
  /** a separator vessel on its saddles: a long, b its radius */
  Vessel = 16,
  /** where a vehicle belongs (a: 0 car, 1 pickup, 2 truck): left empty, for the game's vehicle catalog */
  Spot = 17,
}
export const PROP_KINDS = 18;
export const SPOT_CATEGORY = ["car", "pickup", "truck"] as const;

export interface Pylon { x: number; z: number; yaw: number; kind: PylonKind; h: number; flags: number }
export interface Span { ax: number; az: number; bx: number; bz: number; ayaw: number; byaw: number; akind: PylonKind; bkind: PylonKind; ah: number; bh: number; sag: number; flags: number }
export interface Wall { ax: number; az: number; bx: number; bz: number; kind: WallKind; h: number }
export interface Prop { kind: PropKind; x: number; z: number; yaw: number; a: number; b: number; c: number }
export interface Pipe { ax: number; az: number; bx: number; bz: number; r: number; n: number; flags: number }

export interface InfraTile {
  i: number;
  j: number;
  pylons: Pylon[];
  spans: Span[];
  walls: Wall[];
  props: Prop[];
  pipes: Pipe[];
  /** the ground the trees keep off (world x, z rings) */
  keep: [number, number][][];
  /** and the lines they keep a little off (the walls): ax, az, bx, bz each */
  segs: Float32Array;
}

function view(bytes: ArrayBuffer | ArrayBufferView): DataView {
  return bytes instanceof ArrayBuffer ? new DataView(bytes) : new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

/** a tile's infrastructure from its file's bytes */
export function decodeInfra(bytes: ArrayBuffer | ArrayBufferView): InfraTile {
  const dv = view(bytes);
  if (dv.getUint32(0, true) !== INFRA_MAGIC) throw new Error("not an infrastructure tile");
  if (dv.getUint16(4, true) !== 1) throw new Error("unknown infrastructure tile version");
  const i = dv.getInt16(6, true), j = dv.getInt16(8, true), ox = i * TILE, oz = j * TILE;
  const [np, ns, nw, npr, npi, nk, nsg] = [10, 12, 14, 16, 18, 20, 22].map(o => dv.getUint16(o, true)) as [number, number, number, number, number, number, number];
  let o = 32;
  const X = (k: number) => ox + dv.getInt16(o + k, true) / 16, Z = (k: number) => oz + dv.getInt16(o + k, true) / 16;
  const A = (k: number) => dv.getUint16(o + k, true) / 65536 * Math.PI * 2;
  const pylons: Pylon[] = [], spans: Span[] = [], walls: Wall[] = [], props: Prop[] = [], pipes: Pipe[] = [], keep: [number, number][][] = [];
  for (let k = 0; k < np; k++, o += 10) pylons.push({ x: X(0), z: Z(2), yaw: A(4), kind: dv.getUint8(o + 6), h: dv.getUint8(o + 7), flags: dv.getUint8(o + 8) });
  for (let k = 0; k < ns; k++, o += 18) spans.push({
    ax: X(0), az: Z(2), bx: X(4), bz: Z(6), ayaw: A(8), byaw: A(10), akind: dv.getUint8(o + 12), bkind: dv.getUint8(o + 13),
    ah: dv.getUint8(o + 14), bh: dv.getUint8(o + 15), sag: dv.getUint8(o + 16) / 4, flags: dv.getUint8(o + 17),
  });
  for (let k = 0; k < nw; k++, o += 10) walls.push({ ax: X(0), az: Z(2), bx: X(4), bz: Z(6), kind: dv.getUint8(o + 8), h: dv.getUint8(o + 9) / 10 });
  for (let k = 0; k < npr; k++, o += 14) props.push({ kind: dv.getUint8(o), x: X(2), z: Z(4), yaw: A(6), a: dv.getUint16(o + 8, true) / 10, b: dv.getUint16(o + 10, true) / 10, c: dv.getUint16(o + 12, true) / 10 });
  for (let k = 0; k < npi; k++, o += 12) pipes.push({ ax: X(0), az: Z(2), bx: X(4), bz: Z(6), r: dv.getUint8(o + 8) / 100, n: dv.getUint8(o + 9), flags: dv.getUint8(o + 10) });
  for (let k = 0; k < nk; k++) {
    const n = dv.getUint8(o++), ring: [number, number][] = [];
    for (let q = 0; q < n; q++, o += 4) ring.push([X(0), Z(2)]);
    keep.push(ring);
  }
  const segs = new Float32Array(nsg * 4);
  for (let k = 0; k < nsg; k++, o += 8) segs.set([X(0), Z(2), X(4), Z(6)], k * 4);
  if (o !== dv.byteLength) throw new Error(`infrastructure tile ${i}_${j}: ${dv.byteLength - o} bytes left over`);
  // (the plot by Failaka's temple the tool took for a farm: a chain fence round scrub, no house, shed or pickup on it)
  for (const w of walls) if (scrubPlot((w.ax + w.bx) / 2, (w.az + w.bz) / 2, 3)) { w.kind = WallKind.Chain; w.h = 1.4; }
  for (let k = props.length - 1; k >= 0; k--) if (scrubPlot(props[k]!.x, props[k]!.z, 3)) props.splice(k, 1);
  return { i, j, pylons, spans, walls, props, pipes, keep, segs };
}

/** the tiles there are (infra/index.json) */
export interface InfraIndex { version: number; tiles: [number, number, number][]; stats: Record<string, number> }

// ---- the pylons' shapes (the tool's `attach`, the same) ------------------------------------------------

/** a pylon kind's height as built (before any body extension), m */
export const PYLON_H = [52, 46, 38, 11, 16] as const;

/**
 * Where a pylon's wires hang: its conductors (local x across the line, y up from its foot), lowest
 * first; and its earth wire's (null: none).
 */
export function attachPoints(kind: PylonKind, h: number): { wires: [number, number][]; earth: [number, number] | null } {
  if (kind <= PylonKind.L132) {
    const wires: [number, number][] = [];
    for (const [fy, fh] of [[0.62, 0.17], [0.75, 0.21], [0.88, 0.15]] as const) for (const s of [-1, 1]) wires.push([s * fh * h, fy * h - 0.06 * h]);
    return { wires, earth: [0, h] };
  }
  if (kind === PylonKind.Pole) return { wires: [[-1.3, h - 0.35], [1.3, h - 0.35], [0, h + 0.25]], earth: null };
  return { wires: [-5, -3, -1, 1, 3, 5].map(x => [x, h - 1.5] as [number, number]), earth: [0, h + 1] };
}

/** the height of a wire at t (0 … 1) along a span from ya to yb, sagging `sag` at its middle (a parabola) */
export function wireY(ya: number, yb: number, sag: number, t: number): number {
  return ya + (yb - ya) * t - 4 * sag * t * (1 - t);
}

/**
 * A span's wires, each as its two ends in the world (a x, y, z; b x, y, z), given the pylons' feet's
 * heights. The far pylon's arms are matched to the near one's (turned half round, its sides swap).
 */
export function spanWires(s: Span, ya: number, yb: number): { a: [number, number, number]; b: [number, number, number]; earth: boolean }[] {
  const pa = attachPoints(s.akind, s.ah), pb = attachPoints(s.bkind, s.bh);
  // (each pylon's local x across the line, in the world: (cos yaw, −sin yaw))
  const cax = Math.cos(s.ayaw), caz = -Math.sin(s.ayaw), cbx0 = Math.cos(s.byaw), cbz0 = -Math.sin(s.byaw);
  const flip = cax * cbx0 + caz * cbz0 < 0 ? -1 : 1, cbx = cbx0 * flip, cbz = cbz0 * flip;
  const n = Math.min(pa.wires.length, pb.wires.length), out: { a: [number, number, number]; b: [number, number, number]; earth: boolean }[] = [];
  for (let k = 0; k < n; k++) {
    const [xa, ha] = pa.wires[k]!, [xb, hb] = pb.wires[k]!;
    out.push({ a: [s.ax + cax * xa, ya + ha, s.az + caz * xa], b: [s.bx + cbx * xb, yb + hb, s.bz + cbz * xb], earth: false });
  }
  if (pa.earth && pb.earth) out.push({ a: [s.ax, ya + pa.earth[1], s.az], b: [s.bx, yb + pb.earth[1], s.bz], earth: true });
  return out;
}
