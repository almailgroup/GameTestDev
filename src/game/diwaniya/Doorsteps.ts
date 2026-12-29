import * as THREE from "three";
import { rng } from "../../world/real/blocks/mesh";
import type { DoorInfo } from "../../world/real/interiors/RealInteriors";
import { tonight, type HomeTile, type House, type Tonight } from "./houses";
import { ShoePile, type Shoe } from "./shoes";
import type { FootMap, Solids } from "../../playground/crowd/footmap";

/**
 * The street's side of a gathering: from the street you see which houses have one tonight, by the door standing
 * open with the room's light in it, the light on the step, and the shoes left there, a few or a crowd of them. (The
 * cars along the wall are the guests' own evenings': blocks/life.ts; who comes and goes: Gatherings.ts.)
 *
 * A house further off than its inside's built has the lit doorway drawn over its shut door; the nearest are opened
 * a little before you come to them, and the real door's held open from then on.
 */
export interface DoorstepsWorld {
  scene: THREE.Object3D; mobile: boolean;
  tiles: () => Iterable<HomeTile>;
  doors: (x: number, z: number, r: number) => DoorInfo[];
  /** what's stood on at (x, z), looked for down from `y` */
  ground: (x: number, y: number, z: number) => number | null;
  hour: () => number;
  /** what the people walk round */
  foot: Pick<FootMap, "posts" | "remove">;
  /** could you see something come or go at (x, z)? */
  seen: (x: number, z: number) => boolean;
}
/** the signs are looked for this far off, m; the house itself opened from here, and how many at once */
const FAR = 130, OPENS = { near: [46, 27], n: [2, 1] } as const, EVERY = 0.4;
interface Step { house: House; full: number; d: number; /** 0 … 1: how far the light's up */ lit: number; shoes: number; open: boolean; spots: { x: number; y: number; z: number; yaw: number }[] | null; /** the shoes, as something passers-by keep off */ keep?: Solids | null }

export class Doorsteps {
  /** the gatherings on now within sight, nearest first */
  readonly now: Tonight[] = [];
  private readonly steps = new Map<string, Step>();
  private readonly glow: THREE.InstancedMesh;
  private readonly spill: THREE.InstancedMesh;
  private readonly pile: ShoePile;
  private wait = 0;
  private stale = false;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly v = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly c = new THREE.Color();
  /** somebody's come in or gone at a house: how many pairs are there, by its key (none given: by how full it is) */
  readonly pairs = new Map<string, number>();

  constructor(private readonly o: DoorstepsWorld) {
    const most = o.mobile ? 8 : 20, light = (map: THREE.Texture) => new THREE.MeshBasicMaterial({ map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const flat = new THREE.PlaneGeometry(1, 1).translate(0, 0, 0), lying = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
    const make = (g: THREE.BufferGeometry, m: THREE.Material, n: number, name: string): THREE.InstancedMesh => { const q = new THREE.InstancedMesh(g, m, n); q.setColorAt(0, this.c.set("#fff")); q.count = 0; q.visible = false; q.frustumCulled = false; q.name = name; q.renderOrder = 2; o.scene.add(q); return q; };
    this.glow = make(flat, light(doorway()), most, "diwaniyas' doorways");
    this.spill = make(lying, light(pool()), most * 2, "diwaniyas' light on the step");
    this.pile = new ShoePile(o.scene, o.mobile ? 24 : 48);
  }

  update(dt: number, you: { x: number; z: number }): void {
    if ((this.wait -= dt) <= 0) { this.wait = EVERY; this.look(you); }
    let moved = this.stale;
    for (const s of this.steps.values()) {
      const to = s.full > 0 ? 1 : 0;
      if (s.lit !== to) { s.lit += Math.sign(to - s.lit) * Math.min(Math.abs(to - s.lit), dt / 2.5); moved = true; }
    }
    if (moved) this.draw();
  }

  private look(you: { x: number; z: number }): void {
    const { o } = this, hour = o.hour();
    tonight(o.tiles(), you.x, you.z, FAR, hour, this.now);
    const on = new Set(this.now.map(t => t.house.key));
    for (const [key, s] of this.steps) if (!on.has(key)) { s.full = 0; if (s.lit <= 0 || Math.hypot(s.house.door.x - you.x, s.house.door.z - you.z) > FAR + 10) { this.steps.delete(key); this.mind(s, false); this.stale = true; } }
    const k = o.mobile ? 1 : 0;
    let opens = 0;
    for (const t of this.now) {
      let s = this.steps.get(t.house.key);
      if (!s) { this.steps.set(t.house.key, s = { house: t.house, full: t.full, d: t.d, lit: o.seen(t.house.door.x, t.house.door.z) ? 0 : 1, shoes: 0, open: false, spots: null }); this.stale = true; }
      s.full = t.full; s.d = t.d;
      // (its inside built and its doors held open, as you come up)
      let open = false;
      if (t.d < OPENS.near[k]! && opens < OPENS.n[k]!) { opens++; open = this.hold(t.house); }
      if (open !== s.open) { s.open = open; this.stale = true; }
      // (the shoes as they'd be, changed while nobody's looking: whoever comes or goes before your eyes sees to his own)
      const want = this.pairs.get(t.house.key) ?? Math.round(t.house.keeper.guests * t.full);
      if (want !== s.shoes && (this.pairs.has(t.house.key) || s.lit < 1 && !s.shoes || t.d > 45 || !o.seen(t.house.door.x, t.house.door.z))) { s.shoes = want; this.stale = true; }
    }
  }

  /** a house whose door isn't stood open to you: it's the women's evening */
  shuts: ((h: House) => boolean) | null = null;

  /** The house's door open, and its gate; true once there's a room to see behind it. */
  private hold(h: House): boolean {
    let open = false;
    const ways = [...(this.shuts?.(h) ? [] : [h.door]), ...(h.gate ? [h.gate] : [])];
    for (const w of ways) for (const d of this.o.doors(w.x + w.nx * 0.3, w.z + w.nz * 0.3, 0.6)) if (d.id.startsWith(`${h.key}_`)) { d.open(); if (w === h.door) open = d.isOpen; }
    return open;
  }

  /** Nobody passing walks over the shoes, nor in at the open door: who's a guest goes in by the room's own way (Room.clear). */
  private mind(s: Step, on: boolean): void {
    if (on === !!s.keep) return;
    if (on) s.keep = this.o.foot.posts([...s.spots!.map(p => ({ x: p.x, z: p.z, y: p.y, r: 0.13, h: 1 })), ...sill(s.house.door)]);
    else { this.o.foot.remove(s.keep!); s.keep = null; }
  }

  /** where the shoes go on its step: both sides of the way in, in rows out from the wall, and on the ground past it */
  private spotsOf(h: House): NonNullable<Step["spots"]> {
    const d = h.door, r = rng(h.keeper.seed * 13 + 5), out: NonNullable<Step["spots"]> = [], ux = -d.nz, uz = d.nx, face = Math.atan2(d.nx, d.nz);
    for (let row = 0; row < 5; row++) for (const side of r() < 0.5 ? [1, -1] : [-1, 1]) for (let col = 0; col < 3; col++) {
      if (col && r() < 0.22) continue;
      const o = 0.24 + row * 0.33 + (r() - 0.5) * 0.08, a = side * (0.56 + col * 0.27 + r() * 0.05), at = (da: number, db: number): number | null => this.o.ground(d.x + ux * (a + da) + d.nx * (o + db), d.y + 0.35, d.z + uz * (a + da) + d.nz * (o + db));
      const y = at(0, 0);
      // (all of the pair on the one level: not half off the edge of the step, nor on a pillar's foot)
      if (y === null || y > d.y + 0.1 || y < d.y - 1.1 || [[-0.11, 0], [0.11, 0], [0, 0.15], [0, -0.15]].some(([p, q]) => Math.abs((at(p!, q!) ?? 99) - y) > 0.025)) continue;
      // (kicked off as you go in: their toes to the door; a few turned round ready for going home, a few anyhow)
      const k = r();
      out.push({ x: d.x + ux * a + d.nx * o, y: y + 0.003, z: d.z + uz * a + d.nz * o, yaw: face + (k < 0.62 ? Math.PI : 0) + (r() - 0.5) * (k > 0.9 ? 2.2 : 0.4) });
    }
    return out;
  }

  private draw(): void {
    this.stale = false;
    let g = 0, l = 0;
    this.pile.clear();
    for (const s of [...this.steps.values()].sort((a, b) => a.d - b.d)) {
      const d = s.house.door, face = Math.atan2(d.nx, d.nz), k = s.lit, turn = this.q.setFromEuler(this.e.set(0, face, 0));
      if (!s.open && k > 0 && !this.shuts?.(s.house) && g < this.glow.instanceMatrix.count) {
        this.glow.setMatrixAt(g, this.m.compose(this.v.set(d.x + d.nx * 0.03, d.y + d.h / 2, d.z + d.nz * 0.03), turn, this.s.set(d.w / DOOR.w, d.h / DOOR.h, 1)));
        this.glow.setColorAt(g++, this.c.setScalar(k));
      }
      if (k > 0 && l + 1 < this.spill.instanceMatrix.count) {
        this.spill.setMatrixAt(l, this.m.compose(this.v.set(d.x + d.nx * 0.02, d.y + 0.012, d.z + d.nz * 0.02), turn, this.s.set(d.w * 1.12, 1, 1.05)));
        this.spill.setColorAt(l++, this.c.setScalar(k * 0.5));
      }
      if (s.d > 60 || k <= 0) { this.mind(s, false); continue; }
      const spots = s.spots ??= this.spotsOf(s.house);
      this.mind(s, true);
      const r = rng(s.house.keeper.seed * 29 + 3), { sort, women } = s.house.keeper, young = sort === "young" || sort === "club";
      for (let i = 0; i < Math.min(spots.length, s.shoes); i++) {
        const q = r(), kind: Shoe = women ? (q < 0.5 ? "sandals" : "shoes") : young ? (q < 0.4 ? "trainers" : q < 0.85 ? "sandals" : "shoes") : q < 0.84 ? "sandals" : q < 0.95 ? "shoes" : "trainers", at = spots[i]!;
        this.pile.put(kind, r(), at.x, at.y, at.z, at.yaw, (women ? 0.88 : 0.98) + r() * 0.08);
      }
    }
    for (const [m, n] of [[this.glow, g], [this.spill, l]] as const) { m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    this.pile.done();
  }

  /** The house you're at the door of (or in the yard of), if it's one with a gathering. */
  at(x: number, z: number, r: number): Tonight | null { return this.now.find(t => Math.hypot(t.house.door.x - x, t.house.door.z - z) < r) ?? null; }
}

/** across the doorway, as the passers-by see it: shut */
export function sill(d: House["door"]): { x: number; z: number; y: number; r: number; h: number }[] {
  const n = Math.ceil(d.w / 0.22) + 1;
  return Array.from({ length: n }, (_, i) => { const a = (i / (n - 1) - 0.5) * d.w; return { x: d.x - d.nz * a - d.nx * 0.12, z: d.z + d.nx * a - d.nz * 0.12, y: d.y, r: 0.12, h: 1.8 }; });
}

/** how much of the doorway's picture the door itself is: the rest is its light on the wall round it */
const DOOR = { w: 0.56, h: 0.8 } as const;
function paper(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] { const c = document.createElement("canvas"); c.width = w; c.height = h; return [c, c.getContext("2d")!]; }
function finish(c: HTMLCanvasElement): THREE.Texture { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
/** a lit room as it looks from across the street: its far wall, its seats along it, its carpet, the lamp; and the light round the doorway */
function doorway(): THREE.Texture {
  const W = 160, H = 224, [c, g] = paper(W, H), w = W * DOOR.w, h = H * DOOR.h, x = (W - w) / 2, y = (H - h) / 2;
  g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
  g.save(); g.filter = "blur(11px)"; g.fillStyle = "#4a3018"; g.fillRect(x + 2, y + 2, w - 4, h - 4); g.restore();
  const wall = g.createLinearGradient(0, y, 0, y + h * 0.66);
  wall.addColorStop(0, "#e9c58c"); wall.addColorStop(0.35, "#f4d7a2"); wall.addColorStop(1, "#c99a62");
  g.fillStyle = wall; g.fillRect(x, y, w, h);
  g.fillStyle = "#7a3a26"; g.fillRect(x, y + h * 0.56, w, h * 0.13);
  g.fillStyle = "#a8684a"; for (let k = 0; k < 5; k++) g.fillRect(x + 4 + k * w / 5, y + h * 0.53, w / 5 - 7, h * 0.07);
  const rug = g.createLinearGradient(0, y + h * 0.69, 0, y + h);
  rug.addColorStop(0, "#8c4a30"); rug.addColorStop(1, "#5c2c1d");
  g.fillStyle = rug; g.fillRect(x, y + h * 0.69, w, h * 0.31);
  g.fillStyle = "#b98a58"; g.fillRect(x + w * 0.12, y + h * 0.8, w * 0.76, 2);
  g.fillStyle = "#5b3a24"; g.fillRect(x + w * 0.3, y + h * 0.22, w * 0.4, h * 0.16); g.fillStyle = "#d9b884"; g.fillRect(x + w * 0.33, y + h * 0.24, w * 0.34, h * 0.12);
  // (the jambs in the half dark)
  g.fillStyle = "rgb(0 0 0 / 0.35)"; g.fillRect(x, y, 3, h); g.fillRect(x + w - 3, y, 3, h); g.fillRect(x, y, w, 3);
  return finish(c);
}
/** a doorway's light lying on the ground: bright at the sill (the picture's top), gone a little way out */
function pool(): THREE.Texture {
  const [c, g] = paper(64, 64), img = g.createImageData(64, 64);
  for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) { const u = Math.abs(i - 31.5) / 32, v = j / 63, k = Math.max(0, 1 - v) ** 1.2 * Math.max(0, 1 - Math.max(0, u - 0.55 + v * 0.1) / 0.45), at = (j * 64 + i) * 4; img.data[at] = 230 * k; img.data[at + 1] = 158 * k; img.data[at + 2] = 92 * k; img.data[at + 3] = 255; }
  g.putImageData(img, 0, 0);
  return finish(c);
}
