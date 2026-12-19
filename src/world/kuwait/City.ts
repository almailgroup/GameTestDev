import * as THREE from "three";
import type { GroundProbe } from "../../engine/animation/FootIK";
import type { RayHit, RayProbe } from "../../engine/player/Mantle";
import type { PhysicsWorld } from "../../engine/physics/PhysicsWorld";
import type { KuwaitMap } from "./KuwaitMap";
import { facadeMaterial, lampGeometry, mergeAll, palmCrown, pavingTexture, sequinTexture, unitBox, worldMapped } from "./cityLook";

/** city.json, built by tools/kuwait/build_city.py from OpenStreetMap (game metres) */
export interface CityData {
  scale: number;
  rect: [number, number, number, number];
  /** class, width, one-way, and the line down its middle (x, z, x, z …) */
  roads: { k: string; w: number; o: number; p: number[] }[];
  /** lane-marking dashes: x0, z0, x1, z1 */
  dashes: number[][];
  /** x, z, frontage, depth, yaw, floors, style (0 render, 1 glass, 2 screens), colour */
  buildings: number[][];
  /** trees: x, z, kind (0 palm, 1 shade tree), only ever on sidewalks and medians */
  palms: number[][];
  /** x, z, which way its arm reaches (over the road), and 1 for a double lamp down a median */
  lamps: number[][];
  /**
   * The street surfaces (polygons: outline then holes, x, z, x, z …): the asphalt, the sidewalks,
   * and the plots behind them (raised to kerb height with the sidewalks); the kerbs (raised side on
   * the left of each line; first 1 for a median's kerb), and the raised ground's other edges.
   */
  surface?: { road: number[][][]; walk: number[][][]; lots: number[][][]; kerbs: number[][]; edges: number[][] };
  landmarks: Record<"towers" | "hamra" | "liberation" | "mosque" | "seif" | "safat" | "souq" | "assembly", [number, number]>;
}

export interface Spot { name: string; key: string; at: THREE.Vector3; heading: number }
/** a solid: a box turned about y (as three.js turns: its own x is (c, -s), its z is (s, c)) */
interface Solid { cx: number; cy: number; cz: number; hx: number; hy: number; hz: number; c: number; s: number }
interface Rect { x0: number; x1: number; z0: number; z1: number }
interface Block { x: number; z: number; w: number; d: number; yaw: number; base: number; top: number; style: number; color: string }

const FLOOR = 3.4;
const ROAD_Y = 0.02;
/** the sidewalks', medians' and plots' height: a 15 cm kerb above the road */
const KERB_Y = 0.17;
const PAVE_Y = KERB_Y;
/** how big a cell of the lookup grid of solids is, m */
const CELL = 16;
/** how far round the camera's target the camera's solids are kept, m */
const NEAR = 45;

/** building colours: sand, cream, stone, white, a little terracotta; and glass towers' tints */
const RENDER = ["#d8c4a0", "#e6d8bd", "#cdb38a", "#efe9dc", "#d2b48c", "#c9a77f", "#e9dfcc", "#bfa27a"];
const GLASS = ["#8fa3b3", "#9db0bd", "#7f95a6", "#88a0ad", "#a3b4be", "#7d909c", "#96a9b4", "#8a9aa6"];

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** a triangle facing up, into `out` */
function upTri(out: number[], y: number, ax: number, az: number, bx: number, bz: number, cx: number, cz: number): void {
  if ((bz - az) * (cx - ax) - (bx - ax) * (cz - az) < 0) out.push(ax, y, az, cx, y, cz, bx, y, bz);
  else out.push(ax, y, az, bx, y, bz, cx, y, cz);
}

function meshOf(pos: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Kuwait City, from OpenStreetMap at a quarter of its real size (tools/kuwait/build_city.py): its
 * real roads (the motorways, ring roads, Gulf Road and the main streets, at game widths, with lane
 * markings), buildings lining them (towers round Al Hamra, offices and flats further out, low houses
 * past the First Ring Road), palms along Gulf Road, street lamps, and the landmarks where they really
 * are: the Kuwait Towers, Al Hamra Tower, Liberation Tower, the Grand Mosque, Seif Palace, the
 * National Assembly and Safat Square, where you start and the crowd walks.
 *
 * It's also what the player and the crowd sense the world by: the ground under the feet, what's ahead
 * for climbing, and (near the camera) what the camera mustn't pass through.
 */
export class City {
  /** what the camera mustn't go through: the solids near the camera's target (see `update`) */
  readonly solids: THREE.Object3D[] = [];
  readonly spots: Spot[] = [];
  /** Safat Square: where the crowd walks */
  square: Rect = { x0: -22, x1: 22, z0: 3, z1: 26 };
  /** the flagpole's foot */
  readonly flagAt = new THREE.Vector3();
  private readonly group = new THREE.Group();
  private readonly boxes: Solid[] = [];
  private readonly cells = new Map<string, number[]>();
  private readonly proxies: THREE.Mesh[] = [];
  private readonly proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  private readonly proxyGeo = new THREE.BoxGeometry(1, 1, 1);
  private readonly lastFocus = new THREE.Vector3(Infinity, 0, 0);
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly palms: { x: number; y: number; z: number; h: number; kind: number }[] = [];
  /** the raised ground (sidewalks, medians, plots), for the feet: its triangles, by 8 m cell */
  private readonly raised = new Map<string, number[]>();
  private raisedTris: number[] = [];
  private readonly blocks: Block[] = [];

  static async load(scene: THREE.Scene, world: PhysicsWorld, map: KuwaitMap | null): Promise<City> {
    let data: CityData | null = null;
    try {
      data = await fetch(`${import.meta.env.BASE_URL}assets/maps/city.json`).then(r => r.json() as Promise<CityData>);
    } catch (e) {
      console.warn("no city", e);
    }
    return new City(scene, world, map, data);
  }

  private constructor(scene: THREE.Scene, private readonly world: PhysicsWorld, private readonly map: KuwaitMap | null, data: CityData | null) {
    this.group.name = "kuwait-city";
    scene.add(this.group);
    if (!data) {
      this.spots.push({ name: "Start", key: "1", at: new THREE.Vector3(0, 0, 0), heading: 0 });
      return;
    }
    const r = rng(965);
    this.streets(data);
    this.markings(data);
    this.buildings(data, r);
    this.landmarks(data, r);
    for (const [x, z, kind] of data.palms) this.palms.push({ x: x!, y: PAVE_Y, z: z!, h: kind === 1 ? 4 + r() * 1.5 : 6.5 + r() * 3, kind: kind ?? 0 });
    this.drawBlocks(this.blocks);
    this.drawTrees(r);
    this.drawLamps(data);
    this.placeSpots(data);
  }

  private ground0(x: number, z: number): number {
    return this.map ? this.map.heightAt(x, z) : 0;
  }

  private coast(x: number, z: number): number {
    return this.map ? this.map.coastAt(x, z) : 999;
  }

  private add<T extends THREE.Mesh>(m: T, cast = true): T {
    m.castShadow = cast;
    m.receiveShadow = true;
    this.group.add(m);
    return m;
  }

  // ---- the ground: pavement over the city's land, roads on it ---------------------------------

  /**
   * The streets: asphalt between raised sidewalks and medians (a 15 cm kerb, painted black and yellow
   * round the medians), and the plots behind the sidewalks at the same height; all of it solid to
   * walk on, so you step up onto a kerb and down off it.
   */
  private streets(d: CityData): void {
    const sf = d.surface;
    if (!sf) return;
    const flatMesh = (polys: number[][][], y: number): number[] => {
      const pos: number[] = [];
      const pts = (f: number[]) => { const out: THREE.Vector2[] = []; for (let i = 0; i < f.length; i += 2) out.push(new THREE.Vector2(f[i]!, f[i + 1]!)); return out; };
      for (const rings of polys) {
        const outer = pts(rings[0]!), holes = rings.slice(1).map(pts);
        const all = outer.concat(...holes);
        for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(outer, holes)) {
          const A = all[a!]!, B = all[b!]!, C = all[c!]!;
          upTri(pos, y, A.x, A.y, B.x, B.y, C.x, C.y);
        }
      }
      return pos;
    };
    const road = flatMesh(sf.road, ROAD_Y), walk = flatMesh(sf.walk, KERB_Y), lots = flatMesh(sf.lots, KERB_Y);
    this.add(new THREE.Mesh(meshOf(road), worldMapped(asphalt(), 1 / 8, { roughness: 0.92 })), false);
    this.add(new THREE.Mesh(meshOf(walk), worldMapped(pavingTexture([178, 172, 164], 32, "rgba(60,56,52,0.45)"), 0.5)), false);
    this.add(new THREE.Mesh(meshOf(lots), worldMapped(pavingTexture([206, 190, 160], 64, "rgba(110,92,70,0.25)"), 0.25)), false);

    // the kerbs: a face down to the road and a stone along the top (the raised side is on the left)
    const wall = (lines: number[][], y0: number, y1: number, cap: number) => {
      const pos: number[] = [], uv: number[] = [], top: number[] = [];
      for (const f of lines) {
        let u = 0;
        for (let i = 0; i + 3 < f.length; i += 2) {
          const ax = f[i]!, az = f[i + 1]!, bx = f[i + 2]!, bz = f[i + 3]!;
          const L = Math.hypot(bx - ax, bz - az);
          if (L < 1e-4) continue;
          pos.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y0, az, bx, y1, bz, ax, y1, az);
          uv.push(u, 0, u + L, 0, u + L, 1, u, 0, u + L, 1, u, 1);
          u += L;
          if (cap > 0) {
            const lx = (-(bz - az) / L) * cap, lz = ((bx - ax) / L) * cap;
            upTri(top, y1 + 0.003, ax, az, bx, bz, bx + lx, bz + lz);
            upTri(top, y1 + 0.003, ax, az, bx + lx, bz + lz, ax + lx, az + lz);
          }
        }
      }
      const g = meshOf(pos);
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      return { g, top, pos };
    };
    const walkKerbs = wall(sf.kerbs.filter(k => k[0] === 0).map(k => k.slice(1)), ROAD_Y - 0.02, KERB_Y, 0.25);
    const medianKerbs = wall(sf.kerbs.filter(k => k[0] === 1).map(k => k.slice(1)), ROAD_Y - 0.02, KERB_Y, 0.25);
    const edges = wall(sf.edges, -0.4, KERB_Y, 0);
    this.add(new THREE.Mesh(walkKerbs.g, new THREE.MeshStandardMaterial({ color: "#c9c6bf", roughness: 0.85, side: THREE.DoubleSide })), false);
    this.add(new THREE.Mesh(medianKerbs.g, new THREE.MeshStandardMaterial({ map: kerbStripes(), roughness: 0.8, side: THREE.DoubleSide })), false);
    this.add(new THREE.Mesh(edges.g, new THREE.MeshStandardMaterial({ color: "#bfb39c", roughness: 0.9, side: THREE.DoubleSide })), false);
    this.add(new THREE.Mesh(meshOf([...walkKerbs.top, ...medianKerbs.top]), new THREE.MeshStandardMaterial({ color: "#d6d3cc", roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -1 })), false);

    // solid: the raised ground and its kerbs (the road is the ground itself)
    const tops = [...walk, ...lots];
    this.world.addMesh([...tops, ...walkKerbs.pos, ...medianKerbs.pos, ...edges.pos], { friction: 0.8 });
    // and a lookup of the raised ground, for the feet
    this.raisedTris = tops;
    for (let t = 0; t < tops.length; t += 9) {
      const x0 = Math.min(tops[t]!, tops[t + 3]!, tops[t + 6]!), x1 = Math.max(tops[t]!, tops[t + 3]!, tops[t + 6]!);
      const z0 = Math.min(tops[t + 2]!, tops[t + 5]!, tops[t + 8]!), z1 = Math.max(tops[t + 2]!, tops[t + 5]!, tops[t + 8]!);
      for (let i = Math.floor(x0 / 8); i <= Math.floor(x1 / 8); i++) for (let j = Math.floor(z0 / 8); j <= Math.floor(z1 / 8); j++) {
        const key = `${i},${j}`;
        (this.raised.get(key) ?? this.raised.set(key, []).get(key)!).push(t);
      }
    }
  }

  /** whether (x, z) is on the raised ground (a sidewalk, a median or a plot) */
  private onRaised(x: number, z: number): boolean {
    const T = this.raisedTris;
    for (const t of this.raised.get(`${Math.floor(x / 8)},${Math.floor(z / 8)}`) ?? []) {
      const ax = T[t]!, az = T[t + 2]!, bx = T[t + 3]!, bz = T[t + 5]!, cx = T[t + 6]!, cz = T[t + 8]!;
      const d1 = (x - bx) * (az - bz) - (ax - bx) * (z - bz);
      const d2 = (x - cx) * (bz - cz) - (bx - cx) * (z - cz);
      const d3 = (x - ax) * (cz - az) - (cx - ax) * (z - az);
      if (!((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))) return true;
    }
    return false;
  }

  /** the top of the ground at (x, z): the terrain, or the raised ground over it */
  groundTop(x: number, z: number): number {
    const g = this.ground0(x, z);
    return this.onRaised(x, z) ? Math.max(g, KERB_Y) : g;
  }

  /** The road markings: white dashes down the lanes. */
  private markings(d: CityData): void {
    // lane markings: white dashes
    const mp: number[] = [], w = 0.16, y = ROAD_Y + 0.01;
    for (const [ax, az, bx, bz] of d.dashes) {
      const L = Math.hypot(bx! - ax!, bz! - az!) || 1, nx = (-(bz! - az!) / L) * w, nz = ((bx! - ax!) / L) * w;
      upTri(mp, y, ax! + nx, az! + nz, ax! - nx, az! - nz, bx! - nx, bz! - nz);
      upTri(mp, y, ax! + nx, az! + nz, bx! - nx, bz! - nz, bx! + nx, bz! + nz);
    }
    this.add(new THREE.Mesh(meshOf(mp), new THREE.MeshStandardMaterial({ color: "#e9e6dc", roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 })), false);
  }

  // ---- buildings ---------------------------------------------------------------------------------

  private buildings(d: CityData, r: () => number): void {
    const tanks: THREE.Matrix4[] = [], units: THREE.Matrix4[] = [];
    const q = new THREE.Quaternion();
    for (const [x, z, w, dd, yaw, floors, style, col] of d.buildings) {
      const b: Block = { x: x!, z: z!, w: w!, d: dd!, yaw: yaw!, base: 0, top: floors! * FLOOR + 1, style: style!, color: (style === 1 ? GLASS : RENDER)[col! % 8]! };
      this.blocks.push(b);
      this.solid(b.x, b.z, b.w, b.d, 0, b.top, b.yaw);
      if (b.style === 1 || b.top > 30) continue;
      // on low roofs: water tanks and air-conditioning units
      q.setFromAxisAngle(this.up, b.yaw);
      const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
      const at = (u: number, v: number) => new THREE.Vector3(b.x + u * c + v * s, b.top, b.z - u * s + v * c);
      for (let k = 0, n = 1 + Math.floor(r() * 3); k < n; k++) tanks.push(new THREE.Matrix4().compose(at((r() - 0.5) * (b.w - 4), (r() - 0.5) * (b.d - 4)), q, new THREE.Vector3(1, 1, 1)));
      for (let k = 0; k < 2; k++) units.push(new THREE.Matrix4().compose(at((r() - 0.5) * (b.w - 3), (r() - 0.5) * (b.d - 3)), q, new THREE.Vector3(1.1, 0.8, 0.8)));
    }
    const tankGeo = new THREE.CylinderGeometry(0.65, 0.65, 1.3, 14);
    tankGeo.translate(0, 0.65, 0);
    const tm = new THREE.InstancedMesh(tankGeo, new THREE.MeshStandardMaterial({ color: "#f1f0ea", roughness: 0.6 }), tanks.length);
    tanks.forEach((m, i) => tm.setMatrixAt(i, m));
    this.add(tm);
    const um = new THREE.InstancedMesh(unitBox(), new THREE.MeshStandardMaterial({ color: "#9aa0a4", roughness: 0.6, metalness: 0.3 }), units.length);
    units.forEach((m, i) => um.setMatrixAt(i, m));
    this.add(um);
  }

  /** Every building (and the stacked parts of the towers): one instanced box, the facade from the shader. */
  private drawBlocks(list: Block[]): void {
    const n = list.length;
    const geo = unitBox();
    const style = new Float32Array(n), top = new Float32Array(n), base = new Float32Array(n);
    const inst = new THREE.InstancedMesh(geo, facadeMaterial(), n);
    const m4 = new THREE.Matrix4(), c = new THREE.Color(), q = new THREE.Quaternion();
    list.forEach((b, i) => {
      q.setFromAxisAngle(this.up, b.yaw);
      m4.compose(new THREE.Vector3(b.x, b.base, b.z), q, new THREE.Vector3(b.w, b.top - b.base, b.d));
      inst.setMatrixAt(i, m4);
      inst.setColorAt(i, c.set(b.color));
      style[i] = b.style; top[i] = b.top; base[i] = b.base;
    });
    geo.setAttribute("aStyle", new THREE.InstancedBufferAttribute(style, 1));
    geo.setAttribute("aTop", new THREE.InstancedBufferAttribute(top, 1));
    geo.setAttribute("aBase", new THREE.InstancedBufferAttribute(base, 1));
    inst.computeBoundingSphere();
    this.add(inst);
  }

  // ---- landmarks ---------------------------------------------------------------------------------

  private landmarks(d: CityData, r: () => number): void {
    const L = d.landmarks;
    this.kuwaitTowers(L.towers[0], L.towers[1]);
    this.hamra(L.hamra[0], L.hamra[1]);
    this.liberation(L.liberation[0], L.liberation[1]);
    this.mosque(L.mosque[0], L.mosque[1]);
    this.seifPalace(L.seif[0], L.seif[1]);
    this.assembly(L.assembly[0], L.assembly[1]);
    this.safat(L.safat[0], L.safat[1], r);
  }

  private plaza(x: number, z: number, r: number, y = KERB_Y + 0.006): void {
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 64).rotateX(-Math.PI / 2), worldMapped(pavingTexture([214, 200, 172], 32, "rgba(120,100,76,0.4)"), 0.25));
    m.position.set(x, y, z);
    this.add(m, false);
  }

  /** Three needles, two of them carrying spheres covered in blue and green discs. */
  private kuwaitTowers(x: number, z: number): void {
    const white = new THREE.MeshStandardMaterial({ color: "#eef0f2", roughness: 0.5, metalness: 0.1 });
    const seq = new THREE.MeshStandardMaterial({ map: sequinTexture(), roughness: 0.35, metalness: 0.45 });
    const y0 = Math.max(this.ground0(x, z), 0);
    this.plaza(x, z, 30, y0 + KERB_Y + 0.006);
    const tower = (ox: number, oz: number, h: number, rb: number, rt: number, spheres: [number, number][]) => {
      const tx = x + ox, tz = z + oz;
      this.add(new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 24), white)).position.set(tx, y0 + h / 2, tz);
      for (const [at, rad] of spheres) this.add(new THREE.Mesh(new THREE.SphereGeometry(rad, 40, 28), seq)).position.set(tx, y0 + at, tz);
      this.solid(tx, tz, rb * 2, rb * 2, y0, y0 + h, 0);
    };
    tower(0, 0, 130, 3.4, 0.5, [[70, 13], [100, 7.5]]);
    tower(-12, 12, 100, 2.8, 0.45, [[56, 10.5]]);
    tower(13, 9, 62, 1.6, 0.25, []);
  }

  /** Al Hamra Tower: a tall tower of pale stone and glass, turning a little as it rises. */
  private hamra(x: number, z: number): void {
    const levels = 8, each = 9 * FLOOR;
    for (let k = 0; k < levels; k++) {
      const s = 30 - k * 1.6;
      this.blocks.push({ x, z, w: s, d: s, yaw: 0.35 + k * 0.06, base: k * each, top: (k + 1) * each, style: k % 2 ? 1 : 0, color: k % 2 ? "#9fb2bf" : "#ddd3c0" });
    }
    this.solid(x, z, 30, 30, 0, levels * each, 0.35);
  }

  /** Liberation Tower: a tall shaft with a viewing bulb, and its mast. */
  private liberation(x: number, z: number): void {
    const stone = new THREE.MeshStandardMaterial({ color: "#d9d4c8", roughness: 0.6 });
    const glass = new THREE.MeshStandardMaterial({ color: "#5d7686", roughness: 0.15, metalness: 0.6 });
    this.add(new THREE.Mesh(new THREE.CylinderGeometry(3.2, 8, 150, 6), stone)).position.set(x, 75, z);
    this.add(new THREE.Mesh(new THREE.CylinderGeometry(11, 7, 12, 24), glass)).position.set(x, 118, z);
    this.add(new THREE.Mesh(new THREE.CylinderGeometry(0.4, 1.2, 40, 8), stone)).position.set(x, 170, z);
    this.solid(x, z, 14, 14, 0, 150, 0);
  }

  /** The Grand Mosque: a big square hall under a dome, and its minaret. */
  private mosque(cx: number, cz: number): void {
    const s = 40, hall = 12;
    const stone = new THREE.MeshStandardMaterial({ color: "#efe6d2", roughness: 0.85 });
    this.add(new THREE.Mesh(new THREE.BoxGeometry(s, hall, s), stone)).position.set(cx, hall / 2, cz);
    this.solid(cx, cz, s, s, 0, hall, 0);
    const dark = new THREE.MeshStandardMaterial({ color: "#3b3328", roughness: 0.7 });
    for (let k = 0; k < 7; k++) for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const along = -s / 2 + 4 + k * ((s - 8) / 6);
      const body = this.add(new THREE.Mesh(new THREE.BoxGeometry(1.6, 3.2, 0.2), dark), false);
      body.position.set(cx + (nx ? nx * (s / 2 + 0.02) : along), 5, cz + (nz ? nz * (s / 2 + 0.02) : along));
      if (nx) body.rotation.y = Math.PI / 2;
    }
    const domeMat = new THREE.MeshStandardMaterial({ color: "#3f8f8c", roughness: 0.35, metalness: 0.35 });
    this.add(new THREE.Mesh(new THREE.CylinderGeometry(12, 12, 2.5, 40), stone)).position.set(cx, hall + 1.25, cz);
    const dome = this.add(new THREE.Mesh(new THREE.SphereGeometry(11.6, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), domeMat));
    dome.position.set(cx, hall + 2.5, cz);
    dome.scale.y = 1.15;
    this.add(new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.2, 3, 8), new THREE.MeshStandardMaterial({ color: "#d4a62a", metalness: 0.9, roughness: 0.3 }))).position.set(cx, hall + 2.5 + 11.6 * 1.15 + 1.4, cz);
    const mx = cx + s / 2 + 4, mz = cz - s / 2 - 4, mh = 44;
    this.add(new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2, mh, 20), stone)).position.set(mx, mh / 2, mz);
    this.add(new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.3, 0.8, 20), stone)).position.set(mx, mh - 9, mz);
    this.add(new THREE.Mesh(new THREE.ConeGeometry(1.7, 5.5, 20), domeMat)).position.set(mx, mh + 2.75, mz);
    this.solid(mx, mz, 4, 4, 0, mh, 0);
  }

  /** Seif Palace: low white wings round a courtyard, and its clock tower with a golden dome. */
  private seifPalace(x: number, z: number): void {
    const white = new THREE.MeshStandardMaterial({ color: "#f1ede4", roughness: 0.8 });
    for (const [ox, oz, w, d] of [[0, -16, 50, 10], [0, 16, 50, 10], [-20, 0, 10, 22], [20, 0, 10, 22]] as const) {
      this.add(new THREE.Mesh(new THREE.BoxGeometry(w, 8, d), white)).position.set(x + ox, 4, z + oz);
      this.solid(x + ox, z + oz, w, d, 0, 8, 0);
    }
    this.add(new THREE.Mesh(new THREE.BoxGeometry(6, 26, 6), white)).position.set(x + 20, 13, z - 16);
    this.solid(x + 20, z - 16, 6, 6, 0, 26, 0);
    const gold = new THREE.MeshStandardMaterial({ color: "#d8ad3a", metalness: 0.85, roughness: 0.3 });
    this.add(new THREE.Mesh(new THREE.SphereGeometry(3.4, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), gold)).position.set(x + 20, 26, z - 16);
    this.add(new THREE.Mesh(new THREE.CircleGeometry(1.6, 24), new THREE.MeshStandardMaterial({ color: "#20242a" })), false).position.set(x + 20, 22, z - 16 + 3.02);
  }

  /** The National Assembly: a long white building under a sweeping roof. */
  private assembly(x: number, z: number): void {
    const white = new THREE.MeshStandardMaterial({ color: "#f3f1ec", roughness: 0.7, side: THREE.DoubleSide });
    this.add(new THREE.Mesh(new THREE.BoxGeometry(56, 10, 30), white)).position.set(x, 5, z);
    this.solid(x, z, 56, 30, 0, 10, 0);
    const roof = this.add(new THREE.Mesh(new THREE.CylinderGeometry(20, 20, 62, 32, 1, true, Math.PI * 0.15, Math.PI * 0.7), white));
    roof.rotation.z = Math.PI / 2;
    roof.position.set(x, 1, z);
  }

  /** Safat Square: paving, palms in planters round it, benches, the flag in the middle. */
  private safat(x: number, z: number, r: () => number): void {
    const R = 24;
    this.plaza(x, z, R);
    // (everything stands on the paving, a step above the ground it's laid on)
    const g = this.groundTop(x, z);
    this.flagAt.set(x, g, z);
    const planter = new THREE.MeshStandardMaterial({ color: "#cdbb98", roughness: 0.9 });
    const bench = new THREE.MeshStandardMaterial({ color: "#7a5a3a", roughness: 0.8 });
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      const px = x + Math.cos(a) * (R - 2.5), pz = z + Math.sin(a) * (R - 2.5);
      this.add(new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.55, 2.4), planter)).position.set(px, g + 0.275, pz);
      this.solid(px, pz, 2.4, 2.4, 0, g + 0.55, 0);
      this.palms.push({ x: px, y: g + 0.55, z: pz, h: 6.5 + r() * 2.5, kind: 0 });
      const b = ((k + 0.5) / 10) * Math.PI * 2, bx = x + Math.cos(b) * (R - 3), bz = z + Math.sin(b) * (R - 3);
      const m = this.add(new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.45, 0.6), bench));
      m.position.set(bx, g + 0.225, bz);
      m.rotation.y = -b + Math.PI / 2;
      this.solid(bx, bz, 2.2, 0.6, 0, g + 0.45, m.rotation.y);
    }
    const s = R - 6;
    this.square = { x0: x - s, x1: x + s, z0: z - s, z1: z + s };
  }

  // ---- trees and lamps ---------------------------------------------------------------------------

  private drawTrees(r: () => number): void {
    const m4 = new THREE.Matrix4(), c = new THREE.Color(), q = new THREE.Quaternion();
    const palms = this.palms.filter(p => p.kind !== 1), shade = this.palms.filter(p => p.kind === 1);
    if (palms.length) {
      const trunkGeo = new THREE.CylinderGeometry(0.17, 0.27, 1, 8);
      trunkGeo.translate(0, 0.5, 0);
      const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: "#8b6b47", roughness: 0.95 }), palms.length);
      const crowns = new THREE.InstancedMesh(palmCrown(), new THREE.MeshStandardMaterial({ color: "#4f7a32", roughness: 0.8, side: THREE.DoubleSide }), palms.length);
      palms.forEach((p, i) => {
        trunks.setMatrixAt(i, m4.compose(new THREE.Vector3(p.x, p.y, p.z), q.identity(), new THREE.Vector3(1, p.h, 1)));
        crowns.setMatrixAt(i, m4.compose(new THREE.Vector3(p.x, p.y + p.h, p.z), q.setFromAxisAngle(this.up, r() * Math.PI * 2), new THREE.Vector3(1, 1, 1).multiplyScalar(0.85 + r() * 0.3)));
        crowns.setColorAt(i, c.setHSL(0.26 + r() * 0.04, 0.42, 0.26 + r() * 0.08));
      });
      this.add(trunks);
      this.add(crowns);
    }
    if (shade.length) {
      // shade trees (conocarpus, as along Kuwait's streets): a short trunk and a dense rounded crown
      const trunkGeo = new THREE.CylinderGeometry(0.1, 0.16, 1, 7);
      trunkGeo.translate(0, 0.5, 0);
      const crownGeo = new THREE.IcosahedronGeometry(1, 1);
      const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: "#6e5a44", roughness: 0.95 }), shade.length);
      const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.9, flatShading: true }), shade.length);
      shade.forEach((p, i) => {
        const stem = p.h * 0.4, w = 1.3 + r() * 0.4;
        trunks.setMatrixAt(i, m4.compose(new THREE.Vector3(p.x, p.y, p.z), q.identity(), new THREE.Vector3(1, stem + 0.6, 1)));
        crowns.setMatrixAt(i, m4.compose(new THREE.Vector3(p.x, p.y + stem + (p.h - stem) / 2, p.z), q.setFromAxisAngle(this.up, r() * 6.28), new THREE.Vector3(w, (p.h - stem) / 2, w)));
        crowns.setColorAt(i, c.setHSL(0.24 + r() * 0.05, 0.38, 0.24 + r() * 0.07));
      });
      this.add(trunks);
      this.add(crowns);
    }
  }

  private drawLamps(d: CityData): void {
    if (!d.lamps.length) return;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
    const mat = new THREE.MeshStandardMaterial({ color: "#c8ccd0", roughness: 0.4, metalness: 0.6, side: THREE.DoubleSide });
    const single = d.lamps.filter(l => !l[4]), double = d.lamps.filter(l => l[4]);
    const mirrored = lampGeometry().scale(-1, 1, 1);
    const pair = mergeAll([lampGeometry(), mirrored]);
    for (const [list, geo] of [[single, lampGeometry()], [double, pair]] as const) {
      if (!list.length) continue;
      const m = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach(([x, z, dx, dz], i) => m.setMatrixAt(i, m4.compose(new THREE.Vector3(x!, PAVE_Y, z!), q.setFromAxisAngle(this.up, Math.atan2(-dz!, dx!)), one)));
      this.add(m);
    }
  }

  // ---- places ------------------------------------------------------------------------------------

  private placeSpots(d: CityData): void {
    const L = d.landmarks;
    const S = (name: string, x: number, y: number, z: number, heading: number) => this.spots.push({ name, key: String(this.spots.length + 1), at: new THREE.Vector3(x, Math.max(y, this.groundTop(x, z) + 0.02), z), heading });
    // A clear point on the ground about r m from (x, z), facing it (heading 0 faces +z): one with the
    // place in plain view (nothing in the way until `size` m from its middle) and room behind for the
    // camera, so you don't arrive nose to a wall with the camera swung up over your head.
    const near = (x: number, z: number, r: number, size = 0) => {
      const dir = new THREE.Vector3(), from = new THREE.Vector3();
      let best: { x: number; z: number; h: number } | null = null, bestScore = -Infinity;
      for (const rr of [r, r + 5, r + 10, r - 4]) for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2 + 0.3;
        const px = x + Math.sin(a) * rr, pz = z + Math.cos(a) * rr;
        if (this.coast(px, pz) <= 6 || this.inside(px, 1, pz)) continue;
        from.set(px, this.groundTop(px, pz) + 1.5, pz);
        const sight = this.sense(from, dir.set(-Math.sin(a), 0, -Math.cos(a)), rr)?.distance ?? rr;
        const back = this.sense(from, dir.set(Math.sin(a), 0, Math.cos(a)), 6)?.distance ?? 6;
        const seen = sight >= rr - size - 0.5;
        // (the first that has both wins; otherwise the most open one)
        const score = (seen ? 100 : (sight / rr) * 10) + Math.min(back, 6) - (rr === r ? 0 : 1);
        if (score > bestScore) { bestScore = score; best = { x: px, z: pz, h: a + Math.PI }; }
        if (seen && back >= 6) return best!;
      }
      return best ?? { x, z: z + r, h: Math.PI };
    };
    let p = near(L.safat[0], L.safat[1], 14);
    S("Safat Square", p.x, 0.04, p.z, p.h);
    p = near(L.towers[0], L.towers[1], 45, 4);
    S("Kuwait Towers", p.x, 0.05, p.z, p.h);
    // Gulf Road: on a wide road near the shore, along from the towers
    let best: [number, number, number] | null = null, bestScore = -Infinity;
    for (const road of d.roads) {
      if (road.w < 8) continue;
      for (let i = 0; i + 3 < road.p.length; i += 2) {
        const x = road.p[i]!, z = road.p[i + 1]!, c = this.coast(x, z);
        const score = -Math.abs(c - 35) - Math.abs(Math.hypot(x - L.towers[0], z - L.towers[1]) - 200) * 0.2;
        if (c > 15 && score > bestScore) { bestScore = score; best = [x, z, Math.atan2(road.p[i + 2]! - x, road.p[i + 3]! - z)]; }
      }
    }
    if (best) S("Gulf Road", best[0], 0.05, best[1], best[2]);
    p = near(L.souq[0], L.souq[1], 10); S("Souq Al-Mubarakiya", p.x, 0.04, p.z, p.h);
    p = near(L.hamra[0], L.hamra[1], 40, 22); S("Al Hamra Tower", p.x, 0.04, p.z, p.h);
    p = near(L.liberation[0], L.liberation[1], 30, 10); S("Liberation Tower", p.x, 0.04, p.z, p.h);
    p = near(L.mosque[0], L.mosque[1], 42, 29); S("Grand Mosque", p.x, 0.04, p.z, p.h);
    // a rooftop two or three floors up, near the square, to jump down from
    const roof = this.blocks
      .filter(b => b.base === 0 && b.style !== 1 && b.top > 7 && b.top < 12)
      .sort((a, b) => Math.hypot(a.x - L.safat[0], a.z - L.safat[1]) - Math.hypot(b.x - L.safat[0], b.z - L.safat[1]))[0];
    if (roof) S(`Rooftop (${Math.round(roof.top)} m)`, roof.x, roof.top, roof.z, 0);
  }

  // ---- solids ------------------------------------------------------------------------------------

  /** A solid box `w` × `d` (along its own x and z, turned by `yaw`) from y0 to y1, in the physics too. */
  private solid(x: number, z: number, w: number, d: number, y0: number, y1: number, yaw: number): void {
    const half = (y1 - y0) / 2;
    const q = new THREE.Quaternion().setFromAxisAngle(this.up, yaw);
    this.world.addBox({ x: w, y: y1 - y0, z: d }, { x, y: y0 + half, z }, { friction: 0.8, rotation: { x: q.x, y: q.y, z: q.z, w: q.w } });
    const k = this.boxes.length;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    this.boxes.push({ cx: x, cy: y0 + half, cz: z, hx: w / 2, hy: half, hz: d / 2, c, s });
    const ex = Math.abs(c) * w / 2 + Math.abs(s) * d / 2, ez = Math.abs(s) * w / 2 + Math.abs(c) * d / 2;
    for (let i = Math.floor((x - ex) / CELL); i <= Math.floor((x + ex) / CELL); i++) for (let j = Math.floor((z - ez) / CELL); j <= Math.floor((z + ez) / CELL); j++) {
      const key = `${i},${j}`;
      (this.cells.get(key) ?? this.cells.set(key, []).get(key)!).push(k);
    }
  }

  /** the solids whose cells touch the box (x0, z0) … (x1, z1) */
  private near(x0: number, z0: number, x1: number, z1: number): Set<number> {
    const out = new Set<number>();
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
      for (const k of this.cells.get(`${i},${j}`) ?? []) out.add(k);
    }
    return out;
  }

  /** (x, y, z) in box b's own frame */
  private toLocal(b: Solid, x: number, y: number, z: number): [number, number, number] {
    const dx = x - b.cx, dz = z - b.cz;
    return [dx * b.c - dz * b.s, y - b.cy, dx * b.s + dz * b.c];
  }

  /** inside (or within 1 m of the sides of) any solid */
  private inside(x: number, y: number, z: number): boolean {
    for (const k of this.near(x - 1, z - 1, x + 1, z + 1)) {
      const b = this.boxes[k]!, [lx, ly, lz] = this.toLocal(b, x, y, z);
      if (Math.abs(lx) <= b.hx + 1 && Math.abs(ly) <= b.hy && Math.abs(lz) <= b.hz + 1) return true;
    }
    return false;
  }

  // ---- what the player and the crowd sense -------------------------------------------------------

  /** Keep the camera's solids to those near `focus` (call each frame; it only redoes them now and then). */
  update(focus?: THREE.Vector3): void {
    if (!focus || focus.distanceToSquared(this.lastFocus) < 16) return;
    this.lastFocus.copy(focus);
    this.solids.length = 0;
    let i = 0;
    for (const k of this.near(focus.x - NEAR, focus.z - NEAR, focus.x + NEAR, focus.z + NEAR)) {
      const b = this.boxes[k]!;
      const m = this.proxies[i] ?? (this.proxies[i] = new THREE.Mesh(this.proxyGeo, this.proxyMat));
      m.position.set(b.cx, b.cy, b.cz);
      m.rotation.set(0, Math.atan2(b.s, b.c), 0);
      m.scale.set(b.hx * 2, b.hy * 2, b.hz * 2);
      m.updateMatrixWorld(true);
      this.solids.push(m);
      i++;
    }
  }

  /** There are no loose props in the city yet (punches land on people only). */
  punch(_fist: THREE.Vector3, _j: THREE.Vector3): string | null { return null; }
  resetProps(): void {}

  /** The first solid (or the ground) along a ray: for finding ledges to climb. */
  readonly sense: RayProbe = (from, dir, far) => {
    const to = from.clone().addScaledVector(dir, far);
    let best: RayHit | null = null;
    for (const k of this.near(Math.min(from.x, to.x), Math.min(from.z, to.z), Math.max(from.x, to.x), Math.max(from.z, to.z))) {
      const b = this.boxes[k]!;
      const o = this.toLocal(b, from.x, from.y, from.z);
      const d = [dir.x * b.c - dir.z * b.s, dir.y, dir.x * b.s + dir.z * b.c];
      const h = [b.hx, b.hy, b.hz];
      let t0 = 0, t1 = far, axis = -1, sign = 1, ok = true;
      for (let a = 0; a < 3 && ok; a++) {
        if (Math.abs(d[a]!) < 1e-9) { if (Math.abs(o[a]!) > h[a]!) ok = false; continue; }
        let ta = (-h[a]! - o[a]!) / d[a]!, tb = (h[a]! - o[a]!) / d[a]!, s = -1;
        if (ta > tb) { [ta, tb] = [tb, ta]; s = 1; }
        if (ta > t0) { t0 = ta; axis = a; sign = s; }
        t1 = Math.min(t1, tb);
        if (t0 > t1) ok = false;
      }
      if (!ok || axis < 0 || (best && t0 >= best.distance)) continue;
      const nl = [0, 0, 0];
      nl[axis] = sign;
      const normal = new THREE.Vector3(nl[0]! * b.c + nl[2]! * b.s, nl[1]!, -nl[0]! * b.s + nl[2]! * b.c);
      best = { point: from.clone().addScaledVector(dir, t0), normal, distance: t0 };
    }
    const gy = this.groundTop(from.x, from.z);
    if (dir.y < -1e-6 && from.y >= gy) {
      const t = (gy - from.y) / dir.y;
      if (t <= far && (!best || t < best.distance)) best = { point: from.clone().addScaledVector(dir, t), normal: this.up.clone(), distance: t };
    }
    return best;
  };

  /** The floor under a point, for the feet: the highest solid's top below `fromY`, or the ground. */
  readonly ground: GroundProbe = (x, z, fromY, down) => {
    let y = -Infinity;
    for (const k of this.near(x, z, x, z)) {
      const b = this.boxes[k]!, [lx, , lz] = this.toLocal(b, x, 0, z);
      if (Math.abs(lx) > b.hx || Math.abs(lz) > b.hz) continue;
      const top = b.cy + b.hy;
      if (top <= fromY + 1e-3 && top >= fromY - down && top > y) y = top;
    }
    const g0 = this.ground0(x, z), gy = this.groundTop(x, z);
    if (y > -Infinity && y >= gy) return { y, normal: this.up.clone() };
    if (fromY >= gy && fromY - down <= gy) return { y: gy, normal: gy > g0 || !this.map ? this.up.clone() : this.map.normalAt(x, z) };
    return null;
  };
}

/** asphalt: dark grey with a little grain (world-mapped on the roads) */
function asphalt(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#3a3b3d";
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 6000; i++) {
    const v = 40 + Math.random() * 40;
    g.fillStyle = `rgba(${v},${v},${v + 3},0.5)`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 1.5, 1.5);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** a median's kerb: black and yellow blocks along it (u in metres along the kerb) */
function kerbStripes(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 16;
  const g = c.getContext("2d")!;
  g.fillStyle = "#e2b70f";
  g.fillRect(0, 0, 64, 16);
  g.fillStyle = "#1d1d1f";
  g.fillRect(64, 0, 64, 16);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / 2, 1);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
