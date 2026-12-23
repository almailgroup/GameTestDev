import * as THREE from "three";
import { newContact, type Vehicle } from "../../engine/vehicle/Vehicle";
import type { Ground } from "../../engine/vehicle/tyres";
import type { CrashCar } from "../../world/traffic/crash";
import { newTrail, RUBBER, TRACK, TyreMarks, type Trail } from "../../world/traffic/tyreMarks";
import { DUST, SMOKE, SPRAY, TyreDust } from "../../world/traffic/tyreDust";

/**
 * What the tyres of the cars being driven (and of any just crashed) do to the ground and the air, from
 * what the physics says each one's really doing (Vehicle.contact): rubber on tarmac where one slides,
 * tracks in sand and soft ground, dust, smoke, spray; and what's heard of them (`heard`). Rolling, on
 * tarmac, in the dry: nothing. The traffic near you raises dust too, off the road (`passing`). The marks and
 * the puffs are pooled (tyreMarks.ts, tyreDust.ts), and with the air nearly full of puffs fewer are thrown.
 */

/** a tread rubbing over tarmac slower than this leaves nothing, m/s; and smokes from this */
export const SLIDE_SHOWS = 0.8, SLIDE_SMOKES = 3;
/** ABS working this hard (of what the tyre has) leaves a faint mark, above this speed, m/s */
const ABS_SHOWS = 0.985, ABS_FAST = 6;
/** and from this speed a wisp of smoke, m/s */
const ABS_SMOKES = 13;

/** each soft ground: how deep a track is (0 … 1), the dust it gives (puffs a second for each 10 m/s), its colour */
const SOFT: Partial<Record<Ground, readonly [number, number, number]>> = {
  sand: [1, 17, 0xd8b27a], dirt: [0.5, 12, 0xc9a672], gravel: [0.28, 8, 0xbfae92], sabkha: [0.55, 4, 0xd9d3c6],
};

/** How dark a mark a tyre leaves now (0: none), and of which kind. Tested on its own. */
export function markOf(ground: Ground, slide: number, abs: number, speed: number, press: number, wet: number): { kind: number; dark: number } {
  const soft = SOFT[ground];
  if (soft) return { kind: TRACK, dark: speed > 0.25 ? Math.min(1, soft[0] * (0.55 + 0.45 * Math.min(1.6, press)) * (1 - 0.3 * wet)) : 0 };
  let dark = slide > SLIDE_SHOWS ? 0.25 + 0.7 * Math.min(1, (slide - SLIDE_SHOWS) / 6) : 0;
  if (abs > ABS_SHOWS && speed > ABS_FAST) dark = Math.max(dark, 0.28);
  // (a soaked road takes none)
  return { kind: RUBBER, dark: dark * Math.max(0, 1 - 1.6 * wet) * Math.min(1, 0.4 + 0.6 * press) };
}

/** what's heard of the tyres: how fast they're rolling, the hardest one's sliding on tarmac, how much of them's on loose ground (0 … 1), m/s; and where */
export interface Heard { speed: number; slide: number; loose: number; x: number; z: number }

interface Wheels { trails: Trail[]; owe: Float32Array }

export class TyreFx {
  readonly marks: TyreMarks;
  readonly dust: TyreDust;
  readonly heard: Heard = { speed: 0, slide: 0, loose: 0, x: 0, z: 0 };
  /** 0 dry … 1 soaked, and the wind on the ground, m/s */
  wet = 0;
  windX = 0;
  windZ = 0;
  private now = 0;
  private readonly of = new WeakMap<object, Wheels>();
  private readonly c = newContact();
  private readonly v = { x: 0, y: 0, z: 0 };
  private seed = 1;

  constructor(scene: THREE.Object3D, mobile: boolean) {
    this.marks = new TyreMarks(scene, mobile ? 700 : 2600);
    this.dust = new TyreDust(scene, mobile ? 90 : 260);
    this.few = mobile ? 0.45 : 1;
  }
  private readonly few: number;

  private rnd(): number {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  /** Start a frame (`dt`: the game's own time gone by). */
  begin(dt: number): void {
    this.now += dt;
    const h = this.heard;
    h.speed = h.slide = h.loose = 0;
  }

  private wheels(key: object, n: number): Wheels {
    let w = this.of.get(key);
    if (!w) this.of.set(key, w = { trails: Array.from({ length: n }, newTrail), owe: new Float32Array(n) });
    return w;
  }

  /** A car in the physics: each of its tyres now. `heard`: it's the one being driven. */
  car(live: Vehicle, dt: number, heard: boolean): void {
    const n = live.spec.wheels.length, w = this.wheels(live, n), v = live.velocity(this.v), sp = Math.hypot(v.x, v.z), c = this.c;
    let soft = 0, most = 0, down = 0;
    for (let i = 0; i < n; i++) {
      live.contact(i, c);
      const s = live.spec.wheels[i]!, a = live.spec.suspension[s.front ? "front" : "rear"];
      if (!c.on) { this.marks.lift(w.trails[i]!); continue; }
      down++;
      if (SOFT[c.ground]) soft++; else most = Math.max(most, c.slide * Math.min(1.3, c.load / a.load));
      this.tyre(w, i, dt, c.x, c.y, c.z, c.nx, c.ny, c.nz, v.x, v.z, sp, c.ground, c.slide, c.abs, c.load / a.load, s.width, s.radius, s.front);
    }
    if (heard) {
      const h = this.heard;
      h.speed = down ? sp : 0; h.slide = most; h.loose = down ? soft / down : 0; h.x = this.c.x; h.z = this.c.z;
    }
  }

  /** A crashed one, sliding on its own wheels (crash.ts). */
  wreck(cc: CrashCar, dt: number, ground: (x: number, y: number, z: number) => Ground): void {
    const n = cc.plan.wheels.length, w = this.wheels(cc, n), v = cc.velocity(this.v), sp = Math.hypot(v.x, v.z), c = this.c;
    for (let i = 0; i < n; i++) {
      if (sp < 0.4 || !cc.contact(i, c)) { this.marks.lift(w.trails[i]!); continue; }
      this.tyre(w, i, dt, c.x, c.y, c.z, c.nx, c.ny, c.nz, v.x, v.z, sp, ground(c.x, c.y, c.z), c.slide, c.abs, 1, 0.24, 0.36, i < 2);
    }
  }

  private tyre(w: Wheels, i: number, dt: number, x: number, y: number, z: number, nx: number, ny: number, nz: number, vx: number, vz: number, sp: number, ground: Ground, slide: number, abs: number, press: number, width: number, radius: number, front: boolean): void {
    const t = w.trails[i]!, m = markOf(ground, slide, abs, sp, press, this.wet);
    if (m.dark > 0.02 && sp > 0.2) {
      // (across the way it's going; as wide as its tread that way: a wheel sliding sideways drags a wider one)
      this.marks.lay(t, m.kind, x, y, z, vz / sp, -vx / sp, nx, ny, nz, width * 0.46, m.dark, this.now);
    } else if (m.dark > 0.02 && slide > SLIDE_SHOWS) {
      // (spinning on the spot: nothing to draw out)
      this.marks.lift(t);
    } else this.marks.lift(t);
    // what it throws up
    const soft = SOFT[ground];
    let rate = 0, kind = DUST, colour = 0xffffff, size = 0.3, life = 1.4, up = 0.5, back = 0.25;
    if (soft) {
      if (this.wet < 0.6 && (sp > 2 || slide > 1.5)) { rate = soft[1] * (Math.min(26, sp) + slide * 1.4) / 10 * (front ? 0.45 : 1) * (1 - this.wet); colour = soft[2]; size = 0.26 + Math.min(0.5, sp * 0.02 + slide * 0.03); life = 1.5 + this.rnd() * 1.4; up = 0.6 + Math.min(1.6, slide * 0.18); }
    } else if (this.wet > 0.3) {
      if (sp > 5) { rate = this.wet * Math.min(18, sp * 0.6) * (front ? 0.7 : 1); kind = SPRAY; colour = 0xc9d2da; size = 0.16 + sp * 0.007; life = 0.45 + this.rnd() * 0.3; up = 1 + sp * 0.05; back = 0.5; }
    } else if (slide > SLIDE_SMOKES) { rate = Math.min(34, (slide - SLIDE_SMOKES) * 4.2 + 5) * Math.min(1.2, press); kind = SMOKE; colour = 0xdfe0e3; size = 0.22 + Math.min(0.34, slide * 0.03); life = 1.3 + this.rnd() * 1.5; up = 0.4; back = 0.15; }
    // (braked as hard as they'll take, the anti-lock on and off: a wisp from each)
    else if (abs > ABS_SHOWS && sp > ABS_SMOKES) { rate = 7 * Math.min(1.2, press); kind = SMOKE; colour = 0xd9dadd; size = 0.16; life = 0.7 + this.rnd() * 0.6; up = 0.3; back = 0.1; }
    w.owe[i] = rate > 0 ? Math.min(3, w.owe[i]! + rate * this.few * this.room * dt) : 0;
    // (from behind the tyre, clear of it)
    const bx = sp > 0.5 ? -vx / sp * (radius * 0.8 + size * 0.5) : 0, bz = sp > 0.5 ? -vz / sp * (radius * 0.8 + size * 0.5) : 0;
    while (w.owe[i]! >= 1) {
      w.owe[i]!--;
      const a = this.rnd() - 0.5, b = this.rnd() - 0.5, k = this.rnd();
      this.dust.puff(kind, x + bx + a * width, y + radius * 0.25 * k + 0.04, z + bz + b * width, vx * (0.35 - back * k) + a * 1.4, up * (0.4 + 0.9 * k), vz * (0.35 - back * k) + b * 1.4, colour, size * (0.75 + 0.5 * k), life, this.now);
    }
  }

  /** how much of what's asked for may still be thrown, 0 … 1 */
  private get room(): number { return Math.min(1, Math.max(0, 1.05 - this.dust.full) * 3); }

  /** A car of the traffic's going by at `v` m/s, its rear wheels `back` m behind (x, y, z) and `half` m to each side, facing (hx, hz): off the road, it raises dust. */
  passing(ground: Ground, x: number, y: number, z: number, hx: number, hz: number, back: number, half: number, v: number, dt: number): void {
    const soft = SOFT[ground];
    if (!soft || this.wet > 0.6 || v < 2) return;
    let n = soft[1] * Math.min(26, v) / 10 * 1.6 * (1 - this.wet) * this.few * this.room * dt;
    for (; n > this.rnd(); n--) {
      const a = this.rnd() - 0.5, k = this.rnd(), s = a < 0 ? -half : half, b = back + 0.5;
      this.dust.puff(DUST, x - hx * b + hz * s, y + 0.06 + 0.1 * k, z - hz * b - hx * s, hx * v * (0.35 - 0.25 * k) + a, 0.5 + 0.7 * k, hz * v * (0.35 - 0.25 * k) - a, soft[2], (0.26 + Math.min(0.5, v * 0.02)) * (0.75 + 0.5 * k), 1.5 + 1.4 * this.rnd(), this.now);
    }
  }

  /** The frame's done: what's new goes to be drawn. */
  end(): void {
    this.marks.update(this.now);
    this.dust.update(this.now, this.windX, this.windZ);
  }

  dispose(): void {
    this.marks.dispose();
    this.dust.dispose();
  }
}
