import * as THREE from "three";
import { lit } from "../env/shared";
import { hideNearTrees, plantTree, TREE_OFFSET_SCALE, type TreeKind } from "../env/treeSpots";
import { placeProp, PROP_KINDS, type PropKind } from "../env/propSpots";
import { plantFlag } from "../env/flagSpots";
import { parkCar } from "../env/carSpots";
import { ROAD_SIGN_STRIP, ROAD_SIGNS, signOutline, signUV, type RoadSignId } from "./roadSigns";

import { placeSound, type SoundKind } from "../env/soundSpots";
import { plantSkyLight } from "../env/skySpots";
import { sparkleSeed } from "../real/sparkle";

/**
 * The building kit: everything the world is furnished with (villas, shops, signs, lamps, tents,
 * pylons…) is put together from a few plain shapes in flat colours, and the Kit joins them into a
 * few meshes per patch of ground, so a district of thousands of things draws in a handful of calls,
 * patch by patch as the camera sees them.
 *
 * How to build with it:
 *
 *   kit.place(x, y, z, yaw, () => {          // a thing's own frame: +x right, +y up, +z its front
 *     kit.box(0, 0, 0, 8, 3.2, 6, "#e6d8bd"); // centre x, base y, centre z, then width, height, depth
 *     kit.lod(2);                            // small detail from here on: only drawn close by
 *     kit.cyl(2, 3.2, 1, 0.6, 1.3, "#f1f0ea");
 *     kit.solid(0, 0, 8, 6, 0, 3.2);         // what you can't walk through (and can stand on)
 *   });
 *
 * - **Frames nest**: `place` inside `place` is relative to the outer one. Yaw turns as three.js does
 *   (positive yaw turns +z towards +x).
 * - **Levels of detail** (`lod`): 0 the massing (always drawn), 1 middling things (to 420 m),
 *   2 small things (to 150 m). `place` restores the level it started with.
 * - **Glow** (`glow` on any shape): `night` lights it after dark (lamps, windows, signs); `always`
 *   keeps it lit (a flame); `crown` is a tower's LED strips and crown lights, on by the clock from
 *   18:00 to 05:30 (ENV.crown). **Gloss** makes it glass or polished metal.
 * - **Sky lights** (`beacon`, `halo`): a tower's blinking red aviation beacons and the soft glow
 *   round its lit crown, written down for the sky-lights layer (env/SkyLights).
 * - **Signs** carry Arabic over English, drawn into one shared picture. Kuwait's real road signs
 *   (`roadSign`: stop, give way, the speed limits…) are pictures baked into a strip along its bottom.
 * - **Trees** (`tree`): drawn in plain shapes like everything else, and written down for the tree
 *   layer (env/Trees), which draws the real tree models over the near ones.
 * - **Props** (`prop`): the same for small things (scrub, rocks, camels, water tanks, dishes, AC
 *   units, dumpsters, barriers…): the prop layer (env/Props) draws real models over the near ones.
 * - **Parked vehicles** (`vehicle`): written down only; the parked-car layer (traffic/ParkedCars)
 *   draws them as the traffic's own models, so every car on the map looks the same.
 */

export type Col = THREE.ColorRepresentation;

export interface Shape {
  /** lit at night (0 … 1: how bright), in its own colour */
  night?: number;
  /** always lit (0 … 1) */
  always?: number;
  /** a tower's crown light (0 … 1): lit from 18:00 to 05:30, crisp and bright */
  crown?: number;
  /** (with `crown`) an LED crown that shifts slowly through the city's colours (gold, white, the flag's green and red) instead of its own */
  shift?: boolean;
  /** 0 … 1: glass, polished metal */
  gloss?: number;
  /** turn the shape about its own upright axis, radians */
  yaw?: number;
  /** what it's made of, drawn into its colour by the shader for whoever's close by (no gloss; the ground's cast no shadow) */
  grain?: Grain;
}

/** what a surface is made of (env/shared.ts: GRAIN_GLSL): ground (grass, pavers, slabs, sand), or walls (brick, blocks of cut stone), or plain stone and concrete, or a clipped hedge; and the number its corners carry for it */
export type Grain = "grass" | "pave" | "slab" | "sand" | "brick" | "ashlar" | "stone" | "leaf";
const GRAIN_CODE: Record<Grain, number> = { grass: 1 / 8, pave: 2 / 8, slab: 3 / 8, sand: 4 / 8, brick: 5 / 8, ashlar: 6 / 8, stone: 7 / 8, leaf: 1 };

/** (`piece`: which outermost `place` it was made in, so a checker can tell one building from the next) */
export interface KitSolid { x: number; z: number; w: number; d: number; y0: number; y1: number; yaw: number; piece?: number }

export type SignStyle = "highway" | "street" | "shop" | "neon" | "plate";
export interface SignText {
  /** Arabic, on top */
  ar?: string;
  /** English, below */
  en?: string;
  style?: SignStyle;
  /** background and lettering, for shop / neon / plate signs */
  bg?: string;
  fg?: string;
}

/** a sign whose place in the shared picture isn't known yet: `faces` faces of 4 corners, from number `at` of its mesh's uv */
export interface KitSign { text: SignText; aspect: number; at: number; faces: number }

/** one of a kit's meshes as plain arrays (a worker hands a landmark's over: real/sitesBuilder.ts) */
export interface KitPart {
  cell: string;
  lod: number;
  /** "m": the plain ones, "s": the signs' faces, "c": the crown lights, "g" and "w": the ground and the walls with a grain, "x" and a name: a skin's (Kit.SKINS) */
  kind: "m" | "s" | "c" | "g" | "w" | `x${string}`;
  pos: Float32Array;
  nor: Int8Array;
  col: Uint8Array;
  fx: Uint8Array;
  uv: Float32Array | null;
  tree: Int16Array | null;
  idx: Uint32Array | Uint16Array;
  /** its bounds: x, y, z least, then most; and how far its farthest corner is from their middle */
  box: [number, number, number, number, number, number];
  radius: number;
  signs: KitSign[];
}

const CELL = 96;
/** how far each level of detail is drawn, m */
export const LOD_RANGE = [Infinity, 420, 150];

/** numbers written down one after another in an array of their own kind, made bigger as it fills */
class Nums<A extends Float32Array | Uint32Array> {
  n = 0;
  constructor(public a: A) {}
  push(...v: number[]): void {
    if (this.n + v.length > this.a.length) this.a = grown(this.a, (this.n + v.length) * 2);
    for (let i = 0; i < v.length; i++) this.a[this.n++] = v[i]!;
  }
  get length(): number { return this.n; }
}
function grown<A extends Float32Array | Uint32Array | Int16Array | Int8Array | Uint8Array>(a: A, n: number): A {
  const b = new (a.constructor as new (n: number) => A)(n);
  b.set(a);
  return b;
}

/**
 * What's been made for one mesh, in the kinds of numbers the graphics card gets (a landmark's are
 * hundreds of thousands: lists of plain numbers, turned into these at the end, were a frame's work).
 */
class Bucket {
  /** the corners so far, and how many there's room for */
  n = 0;
  room = 64;
  pos = new Float32Array(64 * 3);
  nor = new Int8Array(64 * 3);
  col = new Uint8Array(64 * 3);
  fx = new Uint8Array(64 * 2);
  readonly uv = new Nums(new Float32Array(0));
  readonly idx = new Nums(new Uint32Array(96));
  /** per corner: the offset to its tree's foot and 0, or 0, 0, 0, 1 for no tree's (null: no trees) */
  tree: Int16Array | null = null;
  readonly signs: KitSign[] = [];

  /** room for `k` more corners */
  more(k: number): void {
    if (this.n + k <= this.room) return;
    const m = this.room = Math.max(this.room * 2, this.n + k);
    this.pos = grown(this.pos, m * 3); this.nor = grown(this.nor, m * 3); this.col = grown(this.col, m * 3); this.fx = grown(this.fx, m * 2);
    if (this.tree) this.tree = grown(this.tree, m * 4);
  }
}
/** -1 … 1, and 0 … 1, as a byte */
const snorm = (v: number): number => Math.round(Math.max(-1, Math.min(1, v)) * 127);
const unorm = (v: number): number => Math.round(Math.max(0, Math.min(1, v)) * 255);
const NOWHERE: [number, number, number, number] = [0, 0, 0, 0];
const treeOffset = (v: number): number => Math.max(-32767, Math.min(32767, Math.round(v * TREE_OFFSET_SCALE)));

/** a frame: where its origin is (world), its turn, and `k` how much bigger than the world's metres its own are (1 but for `place`'s scale) */
interface Frame { x: number; y: number; z: number; c: number; s: number; yaw: number; k: number }

const _c = new THREE.Color();
/** colours by their names (`paint`) */
const COLOURS = new Map<string, THREE.Color>();

/** the pictures of all the signs, in one texture */
class SignAtlas {
  readonly canvas = document.createElement("canvas");
  readonly texture: THREE.CanvasTexture;
  private readonly g: CanvasRenderingContext2D;
  private readonly made = new Map<string, [number, number, number, number]>();
  private x = 0;
  private y = 0;
  private row = 0;
  /**
   * 2048 wide and 4096 high: the city's and the country's shop fronts, street names, plaques and
   * gantries filled a 2048 square (the later signs all fell back to the first one's picture), and
   * a non-square power-of-two picture is fine in WebGL 2
   */
  static readonly W = 2048;
  static readonly H = 4096;
  /** signs that didn't fit (each then shows the first sign's picture); 0 is how it should stay */
  static overflow = 0;
  /** lines too long for their sign even in its smallest letters (each is then squeezed to fit): none is how it should stay */
  static readonly tight: string[] = [];

  constructor() {
    this.canvas.width = SignAtlas.W;
    this.canvas.height = SignAtlas.H;
    this.g = this.canvas.getContext("2d")!;
    this.g.fillStyle = "#1b6b3a";
    this.g.fillRect(0, 0, SignAtlas.W, SignAtlas.H);
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    // the road signs' strip along the bottom: plain grey until its picture comes
    const top = SignAtlas.H - ROAD_SIGN_STRIP.h;
    this.g.fillStyle = "#c9cdd0";
    this.g.fillRect(0, top, SignAtlas.W, ROAD_SIGN_STRIP.h);
    if (typeof Image !== "undefined") {
      const img = new Image();
      img.onload = () => { this.g.drawImage(img, 0, top, ROAD_SIGN_STRIP.w, ROAD_SIGN_STRIP.h); this.texture.needsUpdate = true; this.whole = true; };
      img.onerror = () => { this.whole = true; };
      img.src = `${import.meta.env.BASE_URL}assets/signs/${ROAD_SIGN_STRIP.file}`;
    } else this.whole = true;
  }

  /** the road signs' strip is in it (or isn't coming): it can go to the graphics card */
  private whole = false;
  /** the part drawn on since the graphics card last got it (x0, y0, x1, y1, px), where only that's sent */
  private fresh: [number, number, number, number] | null = null;
  private partly = false;
  private drawing = false;
  private piece: THREE.CanvasTexture | null = null;

  /**
   * (each frame, before it's drawn, if at all) Send the graphics card the new signs alone: the whole
   * picture's 32 MB, and a landmark's signs are drawn over several frames. They go together, once
   * there's been a frame without another.
   */
  send(renderer: THREE.WebGLRenderer): void {
    this.partly = true;
    if (this.drawing) { this.drawing = false; return; }
    const f = this.fresh, there = renderer.properties.has(this.texture) && (renderer.properties.get(this.texture) as { __version?: number }).__version === this.texture.version;
    this.fresh = null;
    // all of it, as soon as it's whole: under the loading screen, not in the middle of a drive as the first sign comes into view
    if (!there) { if (this.whole) renderer.initTexture(this.texture); return; }
    if (!f) return;
    const p = this.piece ??= new THREE.CanvasTexture(document.createElement("canvas")), c = p.image, w = f[2] - f[0], h = f[3] - f[1];
    c.width = w; c.height = h;
    c.getContext("2d")!.drawImage(this.canvas, f[0], f[1], w, h, 0, 0, w, h);
    renderer.copyTextureToTexture(p, this.texture, null, new THREE.Vector2(f[0], SignAtlas.H - f[3]));
  }

  /** how far down the picture the signs reach (px) */
  get used(): number { return this.y + this.row; }

  /** the sign's place in the picture: u0, v0, u1, v1 */
  rect(t: SignText, aspect: number): [number, number, number, number] {
    const style = t.style ?? "shop";
    const key = `${style}|${t.ar ?? ""}|${t.en ?? ""}|${t.bg ?? ""}|${t.fg ?? ""}|${aspect.toFixed(1)}`;
    const had = this.made.get(key);
    if (had) return had;
    const S = SignAtlas.W, SH = SignAtlas.H;
    // (56 px high, 96 for a gantry: sharp enough at the distances they're read from, and every sign
    // of the city and the country fits with room to spare)
    const h = style === "highway" ? 96 : 56, w = Math.max(28, Math.min(560, Math.round(h * aspect)));
    if (this.x + w + 2 > S) { this.x = 0; this.y += this.row + 2; this.row = 0; }
    // (full: later signs share the last one's picture rather than fail)
    if (this.y + h + 2 > SH - ROAD_SIGN_STRIP.h) {
      if (SignAtlas.overflow++ === 0) console.warn("sign picture full: later signs share the first one's");
      return this.made.values().next().value ?? [0, 0, 0.1, 0.05];
    }
    const x = this.x + 1, y = this.y + 1, g = this.g;
    this.x += w + 2;
    this.row = Math.max(this.row, h);
    const bg = t.bg ?? ({ highway: "#12683a", street: "#1c4f9c", shop: "#f4f1e8", neon: "#14161c", plate: "#f2c62a" } as const)[style];
    const fg = t.fg ?? ({ highway: "#ffffff", street: "#ffffff", shop: "#1c2733", neon: "#ff4fa0", plate: "#15171a" } as const)[style];
    g.save();
    g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.fillStyle = bg;
    g.fillRect(x, y, w, h);
    if (style === "highway" || style === "street" || style === "plate") {
      g.strokeStyle = fg; g.lineWidth = style === "highway" ? 4 : 3;
      g.strokeRect(x + 4, y + 4, w - 8, h - 8);
    }
    if (style === "neon") { g.shadowColor = fg; g.shadowBlur = 10; }
    g.fillStyle = fg;
    g.textAlign = "center";
    g.textBaseline = "middle";
    const both = !!t.ar && !!t.en;
    const line = (text: string, cy: number, px: number, arabic: boolean) => {
      g.direction = arabic ? "rtl" : "ltr";
      let size = px;
      const font = (s: number) => `${arabic ? "700" : "600"} ${s}px ${arabic ? '"Noto Kufi Arabic", "Noto Sans Arabic", "Geeza Pro", "Segoe UI", Tahoma, Arial' : '"Helvetica Neue", Arial'}, sans-serif`;
      g.font = font(size);
      const wide = g.measureText(text).width;
      if (wide > w - 16) { size = Math.max(9, Math.floor(size * (w - 16) / wide)); g.font = font(size); if (g.measureText(text).width > w - 10) SignAtlas.tight.push(text); }
      g.fillText(text, x + w / 2, cy, w - 10);
    };
    if (t.ar) line(t.ar, y + (both ? h * 0.32 : h * 0.5), both ? h * 0.36 : h * 0.5, true);
    if (t.en) line(t.en, y + (both ? h * 0.72 : h * 0.52), both ? h * 0.27 : h * 0.42, false);
    g.restore();
    const r: [number, number, number, number] = [x / S, 1 - (y + h) / SH, (x + w) / S, 1 - y / SH];
    this.made.set(key, r);
    if (this.partly) {
      const f = this.fresh ??= [x, y, x + w, y + h];
      f[0] = Math.min(f[0], x); f[1] = Math.min(f[1], y); f[2] = Math.max(f[2], x + w); f[3] = Math.max(f[3], y + h);
      this.drawing = true;
    } else this.texture.needsUpdate = true;
    return r;
  }
}

let sharedAtlas: SignAtlas | null = null;
let sharedMat: THREE.MeshStandardMaterial | null = null;
let sharedTreeMat: THREE.MeshStandardMaterial | null = null;
let sharedSignMat: THREE.MeshStandardMaterial | null = null;
let sharedCrownMat: THREE.MeshStandardMaterial | null = null;
let sharedGrainMat: THREE.MeshStandardMaterial | null = null;
let sharedDepthMat: THREE.MeshDepthMaterial | null = null;

export class Kit {
  readonly group = new THREE.Group();
  /** triangles made (for the readout) */
  triangles = 0;
  private readonly buckets = new Map<string, Bucket>();
  private readonly meshes: { mesh: THREE.Mesh; lod: number; x: number; z: number }[] = [];
  private f: Frame = { x: 0, y: 0, z: 0, c: 1, s: 0, yaw: 0, k: 1 };
  private level = 0;
  /** the material of its own what's being drawn is in (null: the Kit's plain one), and those used so far by name */
  private skinned: THREE.Material | null = null;
  private readonly skins = new Map<string, THREE.Material>();
  private cellKey = "0,0";
  private cur!: Bucket;
  /** the current patch and level's bucket, and its crown lights' (made when first wanted) */
  private main!: Bucket;
  private crownB: Bucket | null = null;
  private groundB: Bucket | null = null;
  private wallB: Bucket | null = null;
  private r = 1; private g = 1; private b = 1; private fxG = 0; private fxS = 0;
  private built = false;
  /** the foot of the tree being drawn (world), if any */
  private treeAt: [number, number, number] | null = null;
  /** the foot of the prop being drawn (world) and its range, if any */
  private propAt: [number, number, number, number] | null = null;
  /** whether `tree` writes trees down (not for shapes made on their own) */
  private planting = true;

  /**
   * `onSolid`: called for every `solid` (in world terms), to make it part of the world's physics.
   * `cell`: the size of a patch of ground, m. `origin`: where the meshes' own (0, 0) is in the world
   * (their corners are written relative to it, and the group is placed there: a piece built far from
   * the world's origin keeps a float's precision); everything else (frames, solids, the spots written
   * down) stays in world terms.
   */
  constructor(name: string, private readonly onSolid: ((s: KitSolid) => void) | null = null, private readonly cell = CELL, private readonly origin: readonly [number, number] = [0, 0]) {
    this.group.name = name;
    this.pick();
  }

  /** The material everything but the signs is drawn with (flat colours, glow and gloss by vertex). */
  static material(): THREE.MeshStandardMaterial {
    return sharedMat ??= lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0 }), { kit: true });
  }

  /**
   * The same, for the meshes holding trees (they, and only they, carry `aTree`): a tree the tree
   * layer draws close by is hidden here. (Only these run that test: a mesh without the attribute
   * can't be trusted to read it as "no tree".)
   */
  private static treeMaterial(): THREE.MeshStandardMaterial {
    return sharedTreeMat ??= lit(hideNearTrees(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0 }), "kit"), { kit: true });
  }

  /** the shadows of meshes holding trees: none from the trees the tree layer draws instead */
  private static depthMaterial(): THREE.MeshDepthMaterial {
    return sharedDepthMat ??= hideNearTrees(new THREE.MeshDepthMaterial(), "kit");
  }

  /** false in a worker, which has no picture to draw signs in: they're written down (KitPart.signs), for the page to fill in as it makes the meshes */
  static pictures = true;
  /** the skins there are, by name: a material can't be sent from a worker, so the page finds it here (`steps`: what's to be worked out before it's drawn, a step at a time) */
  static readonly SKINS = new Map<string, { material: () => THREE.Material; steps?: () => Generator<void, void, unknown> }>();

  /** the signs' picture brought up to date on the graphics card (each frame; without this, all of it goes with every new sign) */
  static sendSigns(renderer: THREE.WebGLRenderer): void { Kit.atlas().send(renderer); }
  private static atlas(): SignAtlas { return sharedAtlas ??= new SignAtlas(); }

  /** how full the sign picture is: rows used (px, of the room above the road signs), signs that didn't fit, and the lines too long for their own sign */
  static signRoom(): { used: number; room: number; overflow: number; tight: readonly string[] } {
    return { used: sharedAtlas?.used ?? 0, room: SignAtlas.H - ROAD_SIGN_STRIP.h, overflow: SignAtlas.overflow, tight: SignAtlas.tight };
  }

  /** the crown lights' material: the Kit's, its glow lit by the clock (ENV.crown) */
  private static crownMaterial(): THREE.MeshStandardMaterial {
    return sharedCrownMat ??= lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0 }), { kit: true, crown: true });
  }

  /** surfaces with their grain: made when a builder first asks for one (`Shape.grain`) */
  private static grainMaterial(): THREE.MeshStandardMaterial {
    return sharedGrainMat ??= lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 }), { kit: true, grain: true });
  }
  private static signMaterial(): THREE.MeshStandardMaterial {
    if (sharedSignMat) return sharedSignMat;
    const map = Kit.atlas().texture;
    return sharedSignMat = lit(new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.6, metalness: 0 }), { kit: true });
  }

  /**
   * A shape made on its own (not in the world's patches), with the Kit's attributes: for things that
   * move or repeat (vehicles, instanced props). Draw it with `Kit.material()`.
   */
  static geometry(build: (k: Kit) => void): THREE.BufferGeometry {
    const k = new Kit("geometry", null, 1e9);
    k.planting = false;
    build(k);
    const b = k.buckets.get("0,0|0|m") ?? new Bucket();
    for (const [key, o] of k.buckets) {
      if (o === b || !key.endsWith("|m")) continue;
      const base = b.n;
      b.more(o.n);
      b.pos.set(o.pos.subarray(0, o.n * 3), base * 3);
      b.nor.set(o.nor.subarray(0, o.n * 3), base * 3);
      b.col.set(o.col.subarray(0, o.n * 3), base * 3);
      b.fx.set(o.fx.subarray(0, o.n * 2), base * 2);
      b.n += o.n;
      for (let i = 0; i < o.idx.n; i++) b.idx.push(o.idx.a[i]! + base);
    }
    return Kit.toGeometry(Kit.partOf(b, "0,0|0|m"));
  }

  // ---- frames ------------------------------------------------------------------------------------

  /**
   * Build inside a frame at (x, y, z), turned by yaw, relative to the frame you're in; `scale`: its own
   * metres are this many of the frame's (everything in it, and its solids and spots, grows with it).
   */
  place(x: number, y: number, z: number, yaw: number, build: () => void, scale = 1): void {
    const was = this.f, lod = this.level, skin = this.skinned;
    // (x · 1 is x exactly: unscaled frames come out as they always have)
    const X = x * was.k, Y = y * was.k, Z = z * was.k;
    const wx = was.x + X * was.c + Z * was.s, wz = was.z - X * was.s + Z * was.c;
    const a = was.yaw + yaw;
    this.f = { x: wx, y: was.y + Y, z: wz, c: Math.cos(a), s: Math.sin(a), yaw: a, k: was.k * scale };
    // (a thing stays in the patch its outermost frame is in, so it's drawn or not as a whole)
    const top = was.x === 0 && was.z === 0 && was.yaw === 0 && was.y === 0 && was.k === 1 && this.depth === 0;
    if (top) this.cellKey = `${Math.floor(wx / this.cell)},${Math.floor(wz / this.cell)}`;
    if (top) this.piece++;
    this.depth++;
    this.pick();
    try { build(); }
    finally {
      this.depth--;
      this.f = was;
      this.level = lod;
      this.skinned = skin;
      if (top) this.cellKey = "0,0";
      this.pick();
    }
  }
  /**
   * `place`, a step at a time, for what's too big to build in one go: `steps` is run on to its next
   * `yield` in the frame each time the generator returned here is stepped (the level of detail it had
   * got to carried over from step to step, so the result is what running it all in one `place` makes).
   */
  *steps(x: number, y: number, z: number, yaw: number, steps: Iterator<unknown>, scale = 1): Generator<void, void, unknown> {
    let level: 0 | 1 | 2 | null = null, done = false, skin: THREE.Material | null = null;
    for (;;) {
      this.place(x, y, z, yaw, () => {
        if (level !== null) this.lod(level);
        if (skin) this.skin(skin);
        done = !!steps.next().done;
        level = this.level as 0 | 1 | 2;
        skin = this.skinned;
      }, scale);
      if (done) return;
      yield;
    }
  }
  /**
   * What follows goes in a patch of its own, by where (x, z) of the current frame is, until the next
   * `patch` or the outermost frame's end: for a site hundreds of metres across built in one frame, whose
   * far end is drawn or not, and its small things let go, by themselves.
   */
  patch(x: number, z: number, size = 200): void {
    const w = this.toWorld(x, 0, z);
    this.cellKey = `p${Math.floor(w.x / size)},${Math.floor(w.z / size)}`;
    this.pick();
  }
  private depth = 0;
  /** how many outermost frames have been opened */
  piece = 0;

  /**
   * A tree whose foot is at (x, 0, z) of the current frame: `build` draws its plain shape (in this
   * frame, as usual), which is what's seen from afar, or everywhere if the tree models can't be
   * had. It's written down for the tree layer, which draws the real model in its place close by.
   * `h`: palms, the height to the crown; other trees, overall. `seed` picks its model and turn.
   */
  tree(kind: TreeKind, x: number, z: number, h: number, seed: number, build: () => void): void {
    if (!this.planting || this.treeAt) { build(); return; }
    const w = this.toWorld(x, 0, z);
    // (where it stands is in its seed: the same builder's trees, street after street, still differ)
    const s = (Math.imul(Math.round(w.x * 10), 73856093) ^ Math.imul(Math.round(w.z * 10), 19349663) ^ Math.imul(seed | 0, 83492791)) >>> 0;
    plantTree({ kind, x: w.x, y: w.y, z: w.z, h: h * this.f.k, yaw: (s % 6283) / 1000, seed: s, owner: this.group });
    this.treeAt = [w.x, w.y, w.z];
    if (this.skinned) this.pick();
    try { build(); }
    finally { this.treeAt = null; if (this.skinned) this.pick(); }
  }

  /**
   * A prop whose foot is at (x, y, z) of the current frame, its front turned by `yaw` from the
   * frame's +z: `build` draws its plain shape (in this frame, as usual), seen from afar, or
   * everywhere if the prop models can't be had; `null` for one that has no plain shape (seen only
   * close by). It's written down for the prop layer, which draws the real model in its place close
   * by, fitted to `size`: across, high, deep (m; a 0 keeps the model's own proportion; a number is
   * the height alone). `seed` picks its model, `paint` is the colour of its painted parts.
   */
  prop(kind: PropKind, x: number, y: number, z: number, yaw: number, size: number | [number, number, number], seed: number, build: (() => void) | null, paint?: string): void {
    if (!this.planting || this.treeAt || this.propAt) { build?.(); return; }
    const w = this.toWorld(x, y, z), k = this.f.k, [sw, sh, sd] = typeof size === "number" ? [0, size * k, 0] : [size[0] * k, size[1] * k, size[2] * k];
    const s = (Math.imul(Math.round(w.x * 10), 73856093) ^ Math.imul(Math.round(w.z * 10), 19349663) ^ Math.imul(seed | 0, 83492791)) >>> 0;
    placeProp({ kind, x: w.x, y: w.y, z: w.z, yaw: this.f.yaw + yaw, w: sw, h: sh, d: sd, seed: s, owner: this.group, ...(paint ? { paint } : null) });
    if (!build) return;
    this.propAt = [w.x, w.y, w.z, PROP_KINDS[kind].range];
    if (this.skinned) this.pick();
    try { build(); }
    finally { this.propAt = null; if (this.skinned) this.pick(); }
  }

  /**
   * A flag of Kuwait flying from a pole whose axis is at (x, z) of the current frame, the top of the
   * flag's hoist at height y: `len` long along the fly (half as high), its hoist `off` from the axis
   * (the pole's radius). It's written down for the flag layer, which draws it waving downwind in the
   * same wind as Safat's flag; the builder draws only the pole.
   */
  flag(x: number, y: number, z: number, len: number, off = 0.05): void {
    if (!this.planting) return;
    const w = this.toWorld(x, y, z);
    plantFlag({ x: w.x, y: w.y, z: w.z, off: off * this.f.k, len: len * this.f.k, owner: this.group });
  }

  /**
   * A parked vehicle standing at (x, y, z) of the current frame (the middle of its footprint, its
   * wheels on the ground), its nose turned by `yaw` from the frame's +z: a model's id and which of
   * its looks (traffic/vehicles.ts: `parked` picks them by category). It's written down for the
   * parked-car layer (traffic/ParkedCars), which draws it as the traffic draws that model, once the
   * model has loaded; the builder adds its `solid`. `paint`: its own colour, not the look's; `bare`:
   * no wheels on it (up on blocks). Nothing when not planting (a shape made on its own).
   */
  vehicle(id: string, variant: number, x: number, y: number, z: number, yaw: number, o: { paint?: string; bare?: boolean } = {}): void {
    if (!this.planting) return;
    const w = this.toWorld(x, y, z);
    parkCar({ kind: id, variant, paint: o.paint ?? null, bare: !!o.bare, x: w.x, y: w.y, z: w.z, yaw: this.f.yaw + yaw, owner: this.group });
  }

  /**
   * A lamp's light at (x, y, z) of the current frame (the middle of its bulb's glowing face), written
   * into `out` for the night lights: its glow, its pool on the ground and its real light then sit on
   * the bulb the builder drew, wherever and however the lamp was placed.
   */
  lampLight(out: [number, number, number][] | null | undefined, x: number, y: number, z: number): void {
    if (!this.planting || !out) return;
    const w = this.toWorld(x, y, z);
    out.push([w.x, w.y, w.z]);
  }

  /** Something heard at (x, y, z) of the current frame (a fire pit, a generator, a souq's talk): written down for the soundscape. */
  sound(kind: SoundKind, x: number, y: number, z: number): void {
    if (!this.planting) return;
    const w = this.toWorld(x, y, z);
    placeSound({ kind, x: w.x, y: w.y, z: w.z });
  }

  /**
   * An aviation beacon at (x, y, z) of the current frame: a small lamp (lit by the clock) and,
   * written down for the sky-lights layer, its glow, `size` m round. Each beacon has a colour of its
   * own from the skyline's palette and a rhythm and a phase of its own (flashing or slowly breathing),
   * picked by where it stands, so the far skyline twinkles and a beacon is the same on every visit.
   */
  beacon(x: number, y: number, z: number, size = 3.2): void {
    const w = this.toWorld(x, y, z), h = beaconHash(w.x, w.y, w.z), [col, r, g, b] = beaconColour(h);
    this.box(x, y - 0.35, z, 0.7, 0.7, 0.7, col, { crown: 1 });
    if (!this.planting) return;
    // (a third breathe slowly, 2.4 … 4.4 s; the rest flash, every 0.9 … 2.3 s)
    const u = (h >>> 8 & 255) / 255, slow = (h >>> 16 & 255) < 86, period = slow ? 2.4 + 2 * u : 0.9 + 1.4 * u;
    plantSkyLight({ x: w.x, y: w.y, z: w.z, kind: 0, size: size * this.f.k, r, g, b, owner: this.group, period: slow ? -period : period, phase: (h >>> 24) / 255 });
  }

  /**
   * A soft glow round a lit crown at (x, y, z) of the current frame, `size` m round, in a colour
   * (drawn by the sky-lights layer after dark, a halo that bloom would give, at no cost of a pass);
   * `shift`: it shifts slowly through the city's colours, with an LED crown (`Shape.shift`) under it.
   */
  halo(x: number, y: number, z: number, size: number, color: Col, k = 1, shift = false): void {
    if (!this.planting) return;
    const w = this.toWorld(x, y, z);
    _c.set(color);
    plantSkyLight({ x: w.x, y: w.y, z: w.z, kind: shift ? 2 : 1, size: size * this.f.k, r: _c.r * k, g: _c.g * k, b: _c.b * k, owner: this.group });
  }

  /**
   * One of a facade's sparkle strobes at (x, y, z) of the current frame (just off the glass): a tiny
   * white point that flashes at random in the night's sparkle bursts (real/sparkle.ts), drawn by
   * the sky-lights layer with the beacons, in the same one draw.
   */
  sparkle(x: number, y: number, z: number, size = 2.2): void {
    if (!this.planting) return;
    const w = this.toWorld(x, y, z);
    plantSkyLight({ x: w.x, y: w.y, z: w.z, kind: 3, size: size * this.f.k, r: 1, g: 0.97, b: 0.92, owner: this.group, phase: sparkleSeed(w.x, w.y, w.z) });
  }

  /** The level of detail of what follows: 0 massing, 1 middling, 2 small. */
  lod(level: 0 | 1 | 2): void {
    this.level = level;
    this.pick();
  }

  /**
   * What follows is drawn in a material of its own (by its `name`: rubble and mud plaster, say), and not
   * in the Kit's plain one; null: the plain one again. `place` puts back the one it started with, as it
   * does the level of detail. It gets the Kit's own attributes (colour, `aFx`: glow and gloss, to do with
   * as it likes) in the place's own metres. Each skin costs a draw at each level it's used at. Signs, crown
   * lights, trees and props keep their own.
   */
  skin(m: THREE.Material | null): void {
    if (m) this.skins.set(m.name, m);
    this.skinned = m;
    this.pick();
  }

  /** A point of the current frame, in the world. */
  toWorld(x: number, y: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
    const f = this.f, X = x * f.k, Z = z * f.k;
    return out.set(f.x + X * f.c + Z * f.s, f.y + y * f.k, f.z - X * f.s + Z * f.c);
  }

  /** the current frame's turn, in the world */
  get yaw(): number { return this.f.yaw; }
  /** how many world metres the current frame's metre is */
  get scale(): number { return this.f.k; }

  private pick(signs = false): Bucket {
    const b = this.bucket(signs ? "s" : "m");
    if (!signs) { this.cur = this.main = b; this.crownB = this.groundB = this.wallB = null; }
    return b;
  }

  private bucket(kind: "m" | "s" | "c" | "g" | "w"): Bucket {
    const skin = kind === "m" && this.skinned && !this.treeAt && !this.propAt ? this.skinned.name : "";
    const key = skin ? `${this.cellKey}|${this.level}|x${skin}` : `${this.cellKey}|${this.level}|${kind}`;
    let b = this.buckets.get(key);
    if (!b) this.buckets.set(key, b = new Bucket());
    return b;
  }

  /** where what has a grain goes: the ground's in a mesh of its own, so it's not drawn into the sun's shadows */
  private grained(g: Grain): Bucket {
    return GRAIN_CODE[g] <= 0.5 ? this.groundB ??= this.bucket("g") : this.wallB ??= this.bucket("w");
  }

  private paint(color: Col, o?: Shape): void {
    // (the few hundred colours there are, read once each: reading them took a tenth of a landmark's building)
    let c = typeof color === "string" ? COLOURS.get(color) : undefined;
    if (!c) { c = new THREE.Color(color); if (typeof color === "string") COLOURS.set(color, c); }
    this.r = c.r; this.g = c.g; this.b = c.b;
    // (a crown light goes in a mesh of its own: its material lights by the clock)
    if (o?.crown) { this.cur = this.crownB ??= this.bucket("c"); this.fxG = 0.5 * Math.min(1, o.crown); }
    else { this.cur = this.main; this.fxG = o?.always ? 0.5 + 0.5 * Math.min(1, o.always) : o?.night ? 0.5 * Math.min(1, o.night) : 0; }
    // (a tree's or a prop's plain shape goes without: only the main mesh hides it where its model's drawn)
    if (o?.grain && !this.treeAt && !this.propAt) { this.cur = this.grained(o.grain); this.fxS = GRAIN_CODE[o.grain]; return; }
    this.fxS = o?.crown ? (o.shift ? 1 : Math.min(o.gloss ?? 0, 0.98)) : o?.gloss ?? 0;
  }

  /** a corner, in the current frame, into bucket `b` */
  private vert(b: Bucket, x: number, y: number, z: number, nx: number, ny: number, nz: number): number {
    const f = this.f, X = x * f.k, Z = z * f.k, i = b.n;
    const px = f.x + X * f.c + Z * f.s - this.origin[0], py = f.y + y * f.k, pz = f.z - X * f.s + Z * f.c - this.origin[1];
    b.more(1);
    b.n++;
    const { pos, nor, col, fx } = b, k = i * 3;
    pos[k] = px; pos[k + 1] = py; pos[k + 2] = pz;
    nor[k] = snorm(nx * f.c + nz * f.s); nor[k + 1] = snorm(ny); nor[k + 2] = snorm(-nx * f.s + nz * f.c);
    col[k] = unorm(this.r); col[k + 1] = unorm(this.g); col[k + 2] = unorm(this.b);
    fx[i * 2] = unorm(this.fxG); fx[i * 2 + 1] = unorm(this.fxS);
    const t = this.treeAt ?? this.propAt;
    if (t || b.tree) {
      // (the first tree in a bucket: the corners before it are no tree's. The flag is 0 for a tree,
      // a prop's range for a prop: a mesh without the attribute at all reads it as (0, 0, 0, 1), neither)
      if (!b.tree) { b.tree = new Int16Array(b.room * 4); for (let q = 0; q < i; q++) b.tree[q * 4 + 3] = 1; }
      const T = b.tree, q = i * 4;
      // (its foot is in the world's metres, the corners in the mesh's own, from `origin`)
      if (t) { T[q] = treeOffset(t[0] - this.origin[0] - px); T[q + 1] = treeOffset(t[1] - py); T[q + 2] = treeOffset(t[2] - this.origin[1] - pz); T[q + 3] = Math.max(-32767, Math.min(32767, Math.round(t[3] ?? 0))); }
      else { T[q] = T[q + 1] = T[q + 2] = 0; T[q + 3] = 1; }
    }
    return i;
  }

  // ---- shapes ------------------------------------------------------------------------------------

  /** A flat four-sided face through four corners (anticlockwise seen from its front). */
  quad(a: [number, number, number], b: [number, number, number], c: [number, number, number], d: [number, number, number], color: Col, o?: Shape & { both?: boolean }): void {
    this.paint(color, o);
    // (the normal by the diagonals: sound even when one side has shrunk to a point)
    const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const B = this.cur;
    const i = this.vert(B, a[0], a[1], a[2], nx, ny, nz);
    this.vert(B, b[0], b[1], b[2], nx, ny, nz); this.vert(B, c[0], c[1], c[2], nx, ny, nz); this.vert(B, d[0], d[1], d[2], nx, ny, nz);
    B.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    if (o?.both) {
      const j = this.vert(B, ...a, -nx, -ny, -nz);
      this.vert(B, ...b, -nx, -ny, -nz); this.vert(B, ...c, -nx, -ny, -nz); this.vert(B, ...d, -nx, -ny, -nz);
      B.idx.push(j, j + 2, j + 1, j, j + 3, j + 2);
    }
  }

  /**
   * Triangles made elsewhere (a vehicle's smooth body: traffic/carMesh.ts), into the current frame:
   * the corners' positions and normals (3 each), colours (linear, 0 … 1), glow and gloss (2 each,
   * as the Kit keeps them), and three corners for each triangle.
   */
  mesh(pos: ArrayLike<number>, nor: ArrayLike<number>, col: ArrayLike<number>, fx: ArrayLike<number>, idx: ArrayLike<number>, grain?: Grain): void {
    if (this.treeAt || this.propAt) grain = undefined;
    const B = this.cur = grain ? this.grained(grain) : this.main, n = pos.length / 3;
    let first = -1;
    for (let i = 0; i < n; i++) {
      this.r = col[i * 3]!; this.g = col[i * 3 + 1]!; this.b = col[i * 3 + 2]!;
      this.fxG = fx[i * 2]!; this.fxS = grain ? GRAIN_CODE[grain] : fx[i * 2 + 1]!;
      const v = this.vert(B, pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!, nor[i * 3]!, nor[i * 3 + 1]!, nor[i * 3 + 2]!);
      if (first < 0) first = v;
    }
    for (let i = 0; i < idx.length; i++) B.idx.push(first + idx[i]!);
  }

  /** A triangle (anticlockwise seen from its front). */
  tri(a: [number, number, number], b: [number, number, number], c: [number, number, number], color: Col, o?: Shape & { both?: boolean }): void {
    this.paint(color, o);
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const B = this.cur;
    const i = this.vert(B, ...a, nx, ny, nz);
    this.vert(B, ...b, nx, ny, nz); this.vert(B, ...c, nx, ny, nz);
    B.idx.push(i, i + 1, i + 2);
    if (o?.both) {
      const j = this.vert(B, ...a, -nx, -ny, -nz);
      this.vert(B, ...b, -nx, -ny, -nz); this.vert(B, ...c, -nx, -ny, -nz);
      B.idx.push(j, j + 2, j + 1);
    }
  }

  /** A box: centre x, base y, centre z; width (x), height, depth (z). */
  box(x: number, y: number, z: number, w: number, h: number, d: number, color: Col, o?: Shape & { /** it stands on something: its underside isn't drawn */ sat?: boolean }): void {
    if (o?.yaw) { const { yaw, ...rest } = o; this.place(x, y, z, yaw, () => this.box(0, 0, 0, w, h, d, color, rest)); return; }
    if (o?.grain === "leaf" && w > 0.3 && d > 0.3 && h > 0.25) { this.clipped(x, y, z, w, h, d, color, o); return; }
    const x0 = x - w / 2, x1 = x + w / 2, y1 = y + h, z0 = z - d / 2, z1 = z + d / 2;
    this.quad([x0, y, z1], [x1, y, z1], [x1, y1, z1], [x0, y1, z1], color, o);
    this.quad([x1, y, z0], [x0, y, z0], [x0, y1, z0], [x1, y1, z0], color, o);
    this.quad([x1, y, z1], [x1, y, z0], [x1, y1, z0], [x1, y1, z1], color, o);
    this.quad([x0, y, z0], [x0, y, z1], [x0, y1, z1], [x0, y1, z0], color, o);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], color, o);
    if (!o?.sat) this.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], color, o);
  }

  /** A clipped hedge or a bed of planting: a box as the shears leave one, its top edges and its corners taken off (no underside: it grows there). */
  private clipped(x: number, y: number, z: number, w: number, h: number, d: number, color: Col, o: Shape): void {
    const e = Math.min(0.18, w * 0.24, d * 0.24, h * 0.32), f = e * 0.8, hw = w / 2, hd = d / 2, y0 = y + h - e, y1 = y + h;
    // (a row's: square at its ends, where the next one meets it)
    if (Math.min(w, d) < 1.6) {
      const at = (yy: number, i: number): [number, number, number][] => [[-hw + i, yy, hd - i], [hw - i, yy, hd - i], [hw - i, yy, -hd + i], [-hw + i, yy, -hd + i]];
      const A = at(y, 0), B = at(y0, 0), C = at(y1, e).map(p => [p[0] + x, p[1], p[2] + z] as [number, number, number]);
      for (const r of [A, B]) for (const p of r) { p[0] += x; p[2] += z; }
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(A[i]!, A[j]!, B[j]!, B[i]!, color, o); this.quad(B[i]!, B[j]!, C[j]!, C[i]!, color, o); }
      this.quad(C[0]!, C[1]!, C[2]!, C[3]!, color, o);
      return;
    }
    // (eight round the sides, the same eight drawn in for the top)
    const ring = (yy: number, i: number, c: number): [number, number, number][] => [[-hw + i + c, hd - i], [hw - i - c, hd - i], [hw - i, hd - i - c], [hw - i, -hd + i + c], [hw - i - c, -hd + i], [-hw + i + c, -hd + i], [-hw + i, -hd + i + c], [-hw + i, hd - i - c]].map(([a, b]) => [x + a!, yy, z + b!]);
    const A = ring(y, 0, f), B = ring(y0, 0, f), C = ring(y1, e, f * 0.6);
    for (let i = 0; i < 8; i++) { const j = (i + 1) % 8; this.quad(A[i]!, A[j]!, B[j]!, B[i]!, color, o); this.quad(B[i]!, B[j]!, C[j]!, C[i]!, color, o); }
    this.quad(C[0]!, C[1]!, C[2]!, C[7]!, color, o); this.quad(C[7]!, C[2]!, C[3]!, C[6]!, color, o); this.quad(C[6]!, C[3]!, C[4]!, C[5]!, color, o);
  }

  /** A box stretched from one point to another, `thick` across (a pole, an arm, a pipe, a cable). */
  beam(ax: number, ay: number, az: number, bx: number, by: number, bz: number, thick: number, color: Col, o?: Shape & { tall?: number }): void {
    const dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.hypot(dx, dy, dz);
    if (L < 1e-5) return;
    const ux = dx / L, uy = dy / L, uz = dz / L;
    // two directions square to it
    let sx = -uz, sy = 0, sz = ux;
    const sl = Math.hypot(sx, sz);
    if (sl < 1e-4) { sx = 1; sz = 0; } else { sx /= sl; sz /= sl; }
    const tx = uy * sz - uz * sy, ty = uz * sx - ux * sz, tz = ux * sy - uy * sx;
    const hw = thick / 2, ht = (o?.tall ?? thick) / 2;
    const p = (end: number, i: number, j: number): [number, number, number] => [
      ax + dx * end + sx * hw * i + tx * ht * j, ay + dy * end + sy * hw * i + ty * ht * j, az + dz * end + sz * hw * i + tz * ht * j];
    this.quad(p(0, -1, -1), p(1, -1, -1), p(1, -1, 1), p(0, -1, 1), color, o);
    this.quad(p(0, 1, 1), p(1, 1, 1), p(1, 1, -1), p(0, 1, -1), color, o);
    this.quad(p(0, -1, 1), p(1, -1, 1), p(1, 1, 1), p(0, 1, 1), color, o);
    this.quad(p(0, 1, -1), p(1, 1, -1), p(1, -1, -1), p(0, -1, -1), color, o);
    this.quad(p(0, -1, -1), p(0, -1, 1), p(0, 1, 1), p(0, 1, -1), color, o);
    this.quad(p(1, -1, 1), p(1, -1, -1), p(1, 1, -1), p(1, 1, 1), color, o);
  }

  /**
   * An upright cylinder (or a cone, with `top`): centre x, base y, centre z; radius, height.
   * `seg` sides (8); `axis` "x" or "z" lays it on its side (then x, y, z is the middle of one end).
   */
  cyl(x: number, y: number, z: number, r: number, h: number, color: Col, o?: Shape & { top?: number; seg?: number; axis?: "x" | "y" | "z"; caps?: boolean; smooth?: boolean }): void {
    this.paint(color, o);
    const n = o?.seg ?? 8, rt = o?.top ?? r, axis = o?.axis ?? "y", B = this.cur;
    const smooth = o?.smooth ?? n >= 10;
    const at = (a: number, rad: number, up: number): [number, number, number] => {
      const cx = Math.cos(a) * rad, cz = Math.sin(a) * rad;
      return axis === "y" ? [x + cx, y + up, z + cz] : axis === "x" ? [x + up, y + cz, z + cx] : [x + cx, y + cz, z + up];
    };
    const dir = (cx: number, cy: number, cz: number): [number, number, number] => axis === "y" ? [cx, cy, cz] : axis === "x" ? [cy, cz, cx] : [cx, cz, cy];
    const slope = (r - rt) / (h || 1);
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2, am = (a0 + a1) / 2;
      const nrm = (a: number) => { const l = Math.hypot(1, slope); return dir(Math.cos(a) / l, slope / l, Math.sin(a) / l); };
      const n0 = smooth ? nrm(a0) : nrm(am), n1 = smooth ? nrm(a1) : nrm(am);
      const k = this.vert(B, ...at(a0, r, 0), ...n0);
      this.vert(B, ...at(a1, r, 0), ...n1); this.vert(B, ...at(a1, rt, h), ...n1); this.vert(B, ...at(a0, rt, h), ...n0);
      // (wound so the outside is the front whichever way it lies)
      if (axis !== "z") B.idx.push(k, k + 2, k + 1, k, k + 3, k + 2); else B.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
    if (o?.caps === false) return;
    for (const [up, rad, s] of [[h, rt, 1], [0, r, -1]] as const) {
      if (rad < 1e-4) continue;
      const nn = dir(0, s, 0);
      const c = this.vert(B, ...at(0, 0, up), ...nn);
      for (let i = 0; i <= n; i++) this.vert(B, ...at((i / n) * Math.PI * 2, rad, up), ...nn);
      for (let i = 0; i < n; i++) {
        const flip = (s > 0) === (axis !== "z");
        if (flip) B.idx.push(c, c + 2 + i, c + 1 + i); else B.idx.push(c, c + 1 + i, c + 2 + i);
      }
    }
  }

  /**
   * A ball, or part of one: centre x, y, z; radius. `from`/`to`: the slice kept, from the top (0) to
   * the bottom (1), so `to: 0.5` is a dome. `squash` stretches its height.
   */
  ball(x: number, y: number, z: number, r: number, color: Col, o?: Shape & { seg?: number; from?: number; to?: number; squash?: number }): void {
    this.paint(color, o);
    const n = o?.seg ?? 12, rows = Math.max(3, Math.round(n / 2)), k = o?.squash ?? 1, B = this.cur;
    const t0 = (o?.from ?? 0) * Math.PI, t1 = (o?.to ?? 1) * Math.PI;
    const base = B.n;
    for (let j = 0; j <= rows; j++) {
      const t = t0 + (t1 - t0) * (j / rows), st = Math.sin(t), ct = Math.cos(t);
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2, nx = Math.cos(a) * st, nz = Math.sin(a) * st;
        const nl = Math.hypot(nx, ct / k, nz) || 1;
        this.vert(B, x + nx * r, y + ct * r * k, z + nz * r, nx / nl, ct / k / nl, nz / nl);
      }
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) {
      const a = base + j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
      // (at a pole a face has shrunk to three corners: its other half has no area)
      if (j > 0 || t0 > 1e-6) B.idx.push(a, b, c);
      if (j < rows - 1 || t1 < Math.PI - 1e-6) B.idx.push(b, d, c);
    }
  }

  /**
   * A ridged roof (or a wedge): centre x, base y, centre z; width, height of the ridge, depth. The
   * ridge runs along z; `lean` 0 … 1 moves it to one side (1: a lean-to, a ramp).
   */
  roof(x: number, y: number, z: number, w: number, h: number, d: number, color: Col, o?: Shape & { lean?: number; gable?: Col }): void {
    if (o?.yaw) { const { yaw, ...rest } = o; this.place(x, y, z, yaw, () => this.roof(0, 0, 0, w, h, d, color, rest)); return; }
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, rx = x + (o?.lean ?? 0) * w / 2;
    this.quad([x0, y, z1], [rx, y + h, z1], [rx, y + h, z0], [x0, y, z0], color, o);
    this.quad([x1, y, z0], [rx, y + h, z0], [rx, y + h, z1], [x1, y, z1], color, o);
    const g = o?.gable ?? color;
    this.tri([x0, y, z1], [x1, y, z1], [rx, y + h, z1], g, o);
    this.tri([x1, y, z0], [x0, y, z0], [rx, y + h, z0], g, o);
    this.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], color, o);
  }

  /**
   * A sign: centre x, base y, centre z; width, height; facing +z of the frame (turn it with
   * `yaw`). Lit signs glow at night (`night`, 0.9 unless given for shop and neon signs).
   * `double`: readable from behind too. The board is `thick` deep (0.08).
   */
  sign(x: number, y: number, z: number, w: number, h: number, text: SignText, o?: Shape & { double?: boolean; thick?: number }): void {
    if (o?.yaw) { const { yaw, ...rest } = o; this.place(x, y, z, yaw, () => this.sign(0, 0, 0, w, h, text, rest)); return; }
    const style = text.style ?? "shop", t = o?.thick ?? 0.08;
    const night = o?.night ?? (style === "shop" || style === "neon" ? 0.9 : style === "highway" || style === "street" ? 0.12 : 0);
    const [u0, v0, u1, v1] = Kit.pictures ? Kit.atlas().rect(text, w / h) : NOWHERE;
    // the board behind the picture
    this.box(x, y, z - t / 2 - 0.005, w, h, t, style === "highway" ? "#5c6468" : "#3a3d42");
    const B = this.pick(true);
    if (!Kit.pictures) B.signs.push({ text, aspect: w / h, at: B.uv.n, faces: o?.double ? 2 : 1 });
    this.r = this.g = this.b = 1;
    this.fxG = o?.always ? 0.5 + 0.5 * o.always : 0.5 * Math.min(1, night);
    this.fxS = 0;
    const face = (zz: number, flip: boolean) => {
      const s = flip ? -1 : 1;
      const i = this.vert(B, x - (w / 2) * s, y, zz, 0, 0, s);
      this.vert(B, x + (w / 2) * s, y, zz, 0, 0, s); this.vert(B, x + (w / 2) * s, y + h, zz, 0, 0, s); this.vert(B, x - (w / 2) * s, y + h, zz, 0, 0, s);
      B.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
      B.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    };
    face(z + 0.004, false);
    if (o?.double) face(z - t - 0.014, true);
  }

  /**
   * One of Kuwait's real road signs (see kit/roadSigns): bottom middle at (x, y, z), facing +z, its
   * real size (times `scale`), in its own shape, with a grey metal back plate. Lit a little at
   * night (`night`, 0.12: a reflective face in the headlights).
   */
  roadSign(id: RoadSignId, x: number, y: number, z: number, o?: Shape & { scale?: number }): void {
    if (o?.yaw) { const { yaw, ...rest } = o; this.place(x, y, z, yaw, () => this.roadSign(id, 0, 0, 0, rest)); return; }
    const s = ROAD_SIGNS[id], k = o?.scale ?? 1, w = s.w * k, h = s.h * k, T = 0.02;
    const out = signOutline(s.shape, w, h), n = out.length;
    const [u0, v0, u1, v1] = signUV(id, SignAtlas.W, SignAtlas.H);
    // (a hair inside its outline: the picture's edge never shows what's beside it in the strip)
    const cy = s.shape === "triangle" ? h / 3 : s.shape === "give-way" ? h * 2 / 3 : h / 2;
    const pin = (p: [number, number]): [number, number] => [p[0] * 0.985, cy + (p[1] - cy) * 0.985];
    const B = this.pick(true);
    this.r = this.g = this.b = 1;
    this.fxG = o?.always ? 0.5 + 0.5 * o.always : 0.5 * Math.min(1, o?.night ?? 0.12);
    this.fxS = 0;
    const c = this.vert(B, x, y + cy, z + 0.002, 0, 0, 1);
    B.uv.push(u0 + (u1 - u0) * 0.5, v0 + (v1 - v0) * (cy / h));
    for (const p of out) {
      const [px, py] = pin(p);
      this.vert(B, x + px, y + py, z + 0.002, 0, 0, 1);
      B.uv.push(u0 + (u1 - u0) * (px / w + 0.5), v0 + (v1 - v0) * (py / h));
    }
    for (let i = 0; i < n; i++) B.idx.push(c, c + 1 + i, c + 1 + ((i + 1) % n));
    // the plate: its back and its edge, grey metal
    this.paint("#9ea5a9", { gloss: 0.15 });
    const M = this.cur, b = this.vert(M, x, y + cy, z - T, 0, 0, -1);
    for (const [px, py] of out) this.vert(M, x + px, y + py, z - T, 0, 0, -1);
    for (let i = 0; i < n; i++) M.idx.push(b, b + 1 + ((i + 1) % n), b + 1 + i);
    for (let i = 0; i < n; i++) {
      const [ax, ay] = out[i]!, [bx, by] = out[(i + 1) % n]!;
      this.quad([x + ax, y + ay, z - T], [x + bx, y + by, z - T], [x + bx, y + by, z], [x + ax, y + ay, z], "#9ea5a9");
    }
  }

  /**
   * Something solid, in the current frame: centre x, z; width, depth; from y0 up to y1. You can't
   * walk through it, you can stand on it, and the camera stays out of it.
   */
  solid(x: number, z: number, w: number, d: number, y0: number, y1: number, yaw = 0): void {
    if (!this.onSolid) return;
    const f = this.f, X = x * f.k, Z = z * f.k;
    this.onSolid({ x: f.x + X * f.c + Z * f.s, z: f.z - X * f.s + Z * f.c, w: w * f.k, d: d * f.k, y0: f.y + y0 * f.k, y1: f.y + y1 * f.k, yaw: f.yaw + yaw, piece: this.piece });
  }

  // ---- drawing -----------------------------------------------------------------------------------

  private static partOf(b: Bucket, key: string): KitPart {
    const n = b.n, [cell, lod, kind] = key.split("|") as [string, string, KitPart["kind"]], idx = b.idx.a.subarray(0, b.idx.n), pos = b.pos.slice(0, n * 3);
    return {
      cell, lod: Number(lod), kind, pos, nor: b.nor.slice(0, n * 3), col: b.col.slice(0, n * 3), fx: b.fx.slice(0, n * 2), uv: kind === "s" ? b.uv.a.slice(0, b.uv.n) : null,
      tree: b.tree ? b.tree.slice(0, n * 4) : null, idx: n > 65535 ? idx.slice() : new Uint16Array(idx), ...bounds(pos), signs: b.signs,
    };
  }

  private static toGeometry(p: KitPart): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(p.pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(p.nor, 3, true));
    g.setAttribute("color", new THREE.BufferAttribute(p.col, 3, true));
    g.setAttribute("aFx", new THREE.BufferAttribute(p.fx, 2, true));
    if (p.uv) g.setAttribute("uv", new THREE.BufferAttribute(p.uv, 2));
    if (p.tree) g.setAttribute("aTree", new THREE.BufferAttribute(p.tree, 4));
    g.setIndex(new THREE.BufferAttribute(p.idx, 1));
    g.boundingBox = new THREE.Box3(new THREE.Vector3(p.box[0], p.box[1], p.box[2]), new THREE.Vector3(p.box[3], p.box[4], p.box[5]));
    g.boundingSphere = new THREE.Sphere(g.boundingBox.getCenter(new THREE.Vector3()), p.radius);
    return g;
  }

  /** everything made so far as plain arrays, a mesh at a time (in place of `build`: a worker's kit) */
  *parts(): Generator<KitPart, void, unknown> {
    this.built = true;
    for (const [key, b] of this.buckets) if (b.idx.n) yield Kit.partOf(b, key);
    this.buckets.clear();
  }

  /** Join everything made so far into meshes (call once, when the building's done). */
  build(): THREE.Group {
    const steps = this.finishing();
    while (!steps.next().done);
    return this.group;
  }

  /** `build`, a step at a time (a mesh each, or a few signs' lettering), for what's too big to finish in one frame; `parts`: the meshes made in a worker, in place of its own */
  *finishing(parts?: Iterable<KitPart>): Generator<void, void, unknown> {
    if (this.built) return;
    this.group.position.set(this.origin[0], 0, this.origin[1]);
    for (const p of parts ?? this.parts()) {
      // (the signs written down in a worker: lettered here, and their corners told where)
      for (let k = 0; k < p.signs.length; k++) {
        const s = p.signs[k]!, [u0, v0, u1, v1] = Kit.atlas().rect(s.text, s.aspect);
        for (let f = 0, a = s.at; f < s.faces; f++, a += 8) p.uv!.set([u0, v0, u1, v0, u1, v1, u0, v1], a);
        if (k % 3 === 2) yield;
      }
      // (a skin a worker's builder asked for by name: got here, with whatever's to be made for it first)
      let own: THREE.Material | undefined;
      if (p.kind[0] === "x") {
        const name = p.kind.slice(1), known = Kit.SKINS.get(name);
        if (parts && known?.steps) yield* known.steps();
        own = this.skins.get(name) ?? known?.material();
      }
      const g = Kit.toGeometry(p);
      const mesh = new THREE.Mesh(g, own ?? (p.kind === "s" ? Kit.signMaterial() : p.kind === "c" ? Kit.crownMaterial() : p.kind === "g" || p.kind === "w" ? Kit.grainMaterial() : p.tree ? Kit.treeMaterial() : Kit.material()));
      mesh.castShadow = (own ? !own.transparent : p.kind === "m" || p.kind === "w") && p.lod < 2;
      mesh.receiveShadow = true;
      mesh.name = `${this.group.name} ${p.cell} lod${p.lod}${p.kind}`;
      if (p.tree) mesh.customDepthMaterial = Kit.depthMaterial();
      this.group.add(mesh);
      this.triangles += p.idx.length / 3;
      const c = g.boundingSphere!.center;
      this.meshes.push({ mesh, lod: p.lod, x: c.x + this.origin[0], z: c.z + this.origin[1] });
      yield;
    }
    this.built = true;
  }

  /** Draw only what's near enough to see at its level of detail (call each frame). */
  update(eye: THREE.Vector3): void {
    for (const m of this.meshes) {
      if (m.lod === 0) continue;
      const far = LOD_RANGE[m.lod]! + m.mesh.geometry.boundingSphere!.radius;
      m.mesh.visible = (m.x - eye.x) ** 2 + (m.z - eye.z) ** 2 < far * far;
    }
  }
}

/** the corners' box and how far they reach from its middle (what three.js makes of them, in one plain pass each) */
function bounds(a: Float32Array): Pick<KitPart, "box" | "radius"> {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, r2 = 0;
  for (let i = 0; i < a.length; i += 3) {
    const x = a[i]!, y = a[i + 1]!, z = a[i + 2]!;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  const cx = (x0 + x1) * 0.5, cy = (y0 + y1) * 0.5, cz = (z0 + z1) * 0.5;
  for (let i = 0; i < a.length; i += 3) { const x = cx - a[i]!, y = cy - a[i + 1]!, z = cz - a[i + 2]!, d = x * x + y * y + z * z; if (d > r2) r2 = d; }
  return { box: [x0, y0, z0, x1, y1, z1], radius: Math.sqrt(r2) };
}

/** A repeatable random number source (0 … 1), from a seed. */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** a beacon's own number, from where it stands (to a tenth of a metre): its colour, rhythm and phase */
function beaconHash(x: number, y: number, z: number): number {
  let h = Math.imul(Math.round(x * 10), 0x9e3779b1) ^ Math.imul(Math.round(y * 10), 0x85ebca77) ^ Math.imul(Math.round(z * 10), 0xc2b2ae3d);
  h = Math.imul(h ^ h >>> 15, 0x2c1b3c6d); h = Math.imul(h ^ h >>> 12, 0x297a2d39);
  return (h ^ h >>> 15) >>> 0;
}

/**
 * The skyline's beacon colours, and how often each comes up (of 100): the aviation red most, then
 * warm gold and white, the flag's green, a soft blue and a violet, all bright enough to read far off.
 */
const BEACON_PALETTE: [Col, number][] = [["#ff3a26", 28], ["#ffc04d", 20], ["#fff4e2", 18], ["#3ee07f", 16], ["#86b8ff", 10], ["#bb8cff", 8]];
const BEACON_LINEAR = BEACON_PALETTE.map(([c, n]) => { const k = new THREE.Color(c); return [c, k.r, k.g, k.b, n] as const; });
function beaconColour(h: number): [Col, number, number, number] {
  let t = h % 100;
  for (const [c, r, g, b, n] of BEACON_LINEAR) { if (t < n) return [c, r, g, b]; t -= n; }
  const [c, r, g, b] = BEACON_LINEAR[0]!;
  return [c, r, g, b];
}
