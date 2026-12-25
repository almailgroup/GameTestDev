import * as THREE from "three";

/**
 * The phone's body, worked out in code: an outline with softly turning corners, a rounded metal frame
 * between two sheets of glass whose edges curve down to it, its buttons, and on the back an upright
 * island with three lenses of different sizes. Our own design: no maker's. Sizes in metres; x to the
 * right of the screen, y up it, z out of it.
 */
export const PHONE = {
  w: 0.0715, h: 0.147, d: 0.0079,
  /** its corners, about: they turn in slowly (see `outline`), so they're a little longer than a circle's */
  r: 0.0118,
  /** from the body's edge to the lit screen: the frame, and the black border inside it */
  rim: 0.0009, border: 0.0015,
};
/** the lit screen */
export const LIT = { w: PHONE.w - 2 * (PHONE.rim + PHONE.border), h: PHONE.h - 2 * (PHONE.rim + PHONE.border) };
/** a point of the screen's own (300 across), in metres; and the front camera's hole in it: how far down, how wide (points) */
export const PT = LIT.w / 300, HOLE = { y: 23, d: 19 };
/** how long the corners are, and how square: a superellipse's */
export const CORNER = { a: PHONE.r * 1.26, n: 2.4 };
/** on the back: the island (its middle and half its size), and the lenses on it (up it from its middle, how wide their rings are) */
export const ISLAND = { x: 0.0193, y: 0.0432, w: 0.0108, h: 0.0246, up: 0.0014 };
export const LENSES = [{ y: 0.0134, r: 0.0083 }, { y: -0.0035, r: 0.0070 }, { y: -0.0168, r: 0.0056 }] as const;
/** the side buttons: which side, how far up, half how long */
export const BUTTONS = [{ side: 1, y: 0.0205, half: 0.0084 }, { side: -1, y: 0.0315, half: 0.0052 }, { side: -1, y: 0.0185, half: 0.0052 }, { side: -1, y: 0.0445, half: 0.0026 }] as const;

/** what a piece of it is, for the shader */
export const PART = { frame: 0, back: 1, island: 2, ring: 3, lens: 4, flash: 5, sensor: 6, button: 7 } as const;

export interface Detail { /** along a corner */ corner: number; /** over a rounded edge */ round: number; /** round a lens */ lens: number; /** buttons, the lenses' rings, the island's own rounding */ small: boolean }
export const DETAIL = {
  close: { corner: 22, round: 6, lens: 48, small: true },
  phone: { corner: 9, round: 4, lens: 26, small: true },
  /** in a pocket, or across the street */
  far: { corner: 3, round: 1, lens: 8, small: false },
} as const satisfies Record<string, Detail>;

interface Point { x: number; y: number; nx: number; ny: number }

/** Round a box with slowly turning corners `a` long, from the right side's top, anticlockwise seen from the front. */
export function outline(w: number, h: number, a: number, n: number, seg: number): Point[] {
  const out: Point[] = [], X = w / 2 - a, Y = h / 2 - a;
  for (let q = 0; q < 4; q++) {
    const sx = q === 0 || q === 3 ? 1 : -1, sy = q < 2 ? 1 : -1;
    for (let i = 0; i <= seg; i++) {
      // (the angle eased, so the points are as close where it turns most)
      const t = (i / seg) * (Math.PI / 2), th = q % 2 ? Math.PI / 2 - t : t;
      const c = Math.cos(th), s = Math.sin(th), k = (c ** n + s ** n) ** (-1 / n), x = c * k, y = s * k;
      const gx = x ** (n - 1), gy = y ** (n - 1), l = Math.hypot(gx, gy);
      out.push({ x: sx * (X + a * x), y: sy * (Y + a * y), nx: (sx * gx) / l, ny: (sy * gy) / l });
    }
  }
  return out;
}

/** a ring of the section: how far in from the outline, how high, and which way it faces (out, up) */
type Step = readonly [inset: number, z: number, out: number, up: number];

class Maker {
  readonly pos: number[] = []; readonly nor: number[] = []; readonly uv: number[] = []; readonly part: number[] = []; readonly idx: number[] = [];
  private v(x: number, y: number, z: number, nx: number, ny: number, nz: number, part: number, u = 0, w = 0): number {
    const l = Math.hypot(nx, ny, nz) || 1;
    this.pos.push(x, y, z); this.nor.push(nx / l, ny / l, nz / l); this.uv.push(u, w); this.part.push(part);
    return this.part.length - 1;
  }
  /** A skin round an outline, by its section from front to back (`flip`: from back to front). */
  skin(o: readonly Point[], steps: readonly Step[], part: number, cx = 0, cy = 0, flip = false, uvBy = 0): number {
    const n = o.length, first = this.part.length;
    for (const [inset, z, out, up] of steps) for (const p of o) {
      const x = p.x - p.nx * inset, y = p.y - p.ny * inset;
      this.v(cx + x, cy + y, z, p.nx * out, p.ny * out, up, part, uvBy ? x / uvBy : 0, uvBy ? y / uvBy : 0);
    }
    for (let s = 0; s < steps.length - 1; s++) for (let i = 0; i < n; i++) {
      const a = first + s * n + i, b = first + s * n + ((i + 1) % n), c = a + n, d = b + n;
      // (the points two corners share make no face)
      if (Math.hypot(o[i]!.x - o[(i + 1) % n]!.x, o[i]!.y - o[(i + 1) % n]!.y) < 1e-7) continue;
      if (flip) this.idx.push(a, b, c, b, d, c); else this.idx.push(a, c, b, b, c, d);
    }
    return first + (steps.length - 1) * n;
  }
  /** Fill the ring that starts at `at` flat, facing up (or down). */
  lid(at: number, n: number, z: number, up: number, part: number, cx: number, cy: number): void {
    const m = this.v(cx, cy, z, 0, 0, up, part);
    for (let i = 0; i < n; i++) { const a = at + i, b = at + ((i + 1) % n); if (up > 0) this.idx.push(m, a, b); else this.idx.push(m, b, a); }
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("part", new THREE.Float32BufferAttribute(this.part, 1));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

/** a rounded edge from facing up (at the inner end) to facing out, `seg` steps: `w` across, `t` down */
function fillet(inset: number, z: number, w: number, t: number, seg: number, n = 2.3): Step[] {
  const out: Step[] = [];
  for (let i = 0; i <= seg; i++) {
    const th = (Math.PI / 2) * (1 - i / seg), c = Math.cos(th), s = Math.sin(th), k = (c ** n + s ** n) ** (-1 / n), x = c * k, y = s * k;
    out.push([inset - w * x, z - t + t * y, x ** (n - 1) / w, y ** (n - 1) / t]);
  }
  return out;
}
const mirrored = (s: readonly Step[]): Step[] => s.map(([a, z, o, u]) => [a, -z, o, -u] as const).reverse();

const HALF = PHONE.d / 2;
/** the front's (and the back's) sheet of glass: flat, then curving down to the frame */
function glass(seg: number, drop: number): Step[] {
  const out: Step[] = [], from = 0.0024, to = PHONE.rim;
  for (let i = 0; i <= seg; i++) { const t = i / seg; out.push([from + (to - from) * t, HALF - drop * t ** 2.4, (drop * 2.4 * t ** 1.4) / (from - to), 1]); }
  return out;
}

/** The front glass, on its own: its shader has the screen under it. */
export function frontGlass(d: Detail): THREE.BufferGeometry {
  const m = new Maker(), o = outline(PHONE.w, PHONE.h, CORNER.a, CORNER.n, d.corner), s = glass(Math.max(1, d.round - 1), 0.00032);
  const last = m.skin(o, s, 0);
  m.lid(last - (s.length - 1) * o.length, o.length, HALF, 1, 0, 0, 0);
  return m.build();
}

/** Everything else: the frame, the back, the buttons, the island and its lenses. */
export function phoneBody(d: Detail): THREE.BufferGeometry {
  const m = new Maker(), o = outline(PHONE.w, PHONE.h, CORNER.a, CORNER.n, d.corner);
  // the frame: a lip by the glass, round over the edge, flat along the side, and the same again
  const edge = fillet(0.0008, HALF - 0.00033, 0.0008, 0.0011, d.round);
  m.skin(o, d.small ? [[PHONE.rim, HALF - 0.0006, -0.3, 1], [0.0008, HALF - 0.00033, 0, 1], ...edge.slice(1), ...mirrored(edge).slice(0, -1), [0.0008, -HALF + 0.00033, 0, -1], [PHONE.rim, -HALF + 0.0006, -0.3, -1]] : [...edge, ...mirrored(edge)], PART.frame);
  // the back's glass
  const s = glass(Math.max(1, d.round - 2), 0.00034), b = mirrored(s);
  m.skin(o, b, PART.back);
  m.lid(m.part.length - o.length, o.length, -HALF, -1, PART.back, 0, 0);

  if (d.small) for (const q of BUTTONS) button(m, q.side, q.y, q.half, d);
  const top = -HALF - ISLAND.up, is = outline(ISLAND.w * 2, ISLAND.h * 2, ISLAND.w * 0.999, 2.12, Math.max(4, Math.round(d.lens / 4)));
  if (d.small) {
    const e = fillet(0, ISLAND.up, 0.0009, 0.0008, Math.max(2, d.round - 1)).map(([a, z, out, up]) => [a + 0.0009, -HALF - z, out, -up] as Step).reverse();
    // (a small foot where it rises out of the back)
    m.skin(is, [[-0.0007, -HALF, 0.15, -1], [-0.0002, -HALF - 0.00012, 0.6, -0.8], [0, -HALF - 0.0004, 1, -0.1], ...e], PART.island, ISLAND.x, ISLAND.y);
  } else m.skin(is, [[0, -HALF, 1, -0.2], [0.0006, top, 0.4, -1]], PART.island, ISLAND.x, ISLAND.y);
  m.lid(m.part.length - is.length, is.length, top, -1, PART.island, ISLAND.x, ISLAND.y);
  for (const l of LENSES) lens(m, ISLAND.x, ISLAND.y + l.y, l.r, top, d);
  if (d.small) {
    disc(m, ISLAND.x - 0.0164, ISLAND.y + 0.0134, 0.0031, -HALF - 0.00006, PART.flash, d.lens);
    disc(m, ISLAND.x - 0.0164, ISLAND.y + 0.0050, 0.0017, -HALF - 0.00006, PART.sensor, Math.round(d.lens / 2));
  }
  return m.build();
}

const circle = (r: number, seg: number): Point[] => Array.from({ length: seg }, (_, i) => { const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); return { x: c * r, y: s * r, nx: c, ny: s }; });
function disc(m: Maker, x: number, y: number, r: number, z: number, part: number, seg: number): void {
  const at = m.part.length;
  m.skin(circle(r, seg), [[0, z, 0, -1]], part, x, y, false, r);
  m.lid(at, seg, z, -1, part, x, y);
}
/** a lens: a metal ring standing on the island, rounded over, falling in to the glass, which is the shader's: the barrel under it is seen into */
function lens(m: Maker, x: number, y: number, r: number, z: number, d: Detail): void {
  const c = circle(r, d.lens), up = 0.00125;
  if (d.small) {
    const n = Math.max(2, d.round - 1), e = fillet(0.0005, up, 0.0005, 0.0005, n).map(([a, q, out, u]) => [a, z - q, out, -u] as Step).reverse();
    m.skin(c, [[0, z, 1, 0], ...e, [0.0008, z - up, 0, -1]], PART.ring, x, y);
    // (the bevel down to the glass, its own shine)
    m.skin(c, [[0.0008, z - up, -0.7, -0.7], [0.00125, z - up + 0.00042, -0.7, -0.7]], PART.ring, x, y);
    const g = r - 0.00125;
    m.skin(circle(g, d.lens), [[0, z - up + 0.0004, 0.25, -1], [g * 0.12, z - up + 0.00033, 0, -1]], PART.lens, x, y, false, g);
    m.lid(m.part.length - d.lens, d.lens, z - up + 0.00033, -1, PART.lens, x, y);
  } else {
    m.skin(c, [[0, z, 1, 0], [0.0004, z - up, 0.4, -1]], PART.ring, x, y);
    disc(m, x, y, r - 0.0011, z - up - 0.00002, PART.lens, d.lens);
  }
}
/** a button: a long rounded bar standing a little out of its slot in the side */
function button(m: Maker, side: number, y: number, half: number, d: Detail): void {
  const seg = Math.max(3, d.round), hw = 0.00132, out = 0.00042, o = outline(hw * 2, half * 2, hw * 0.999, 2, seg), first = m.part.length;
  const e = fillet(0, out, 0.0004, 0.00032, Math.max(2, seg - 2));
  m.skin(o, [...e.map(([a, z, u, v]) => [a + 0.0004, z, u, v] as Step), [0, -0.0004, 1, 0]], PART.button);
  m.lid(first, o.length, out, 1, PART.button, 0, 0);
  // stood on its side: its up is out of the phone's side, its length along it
  for (let i = first; i < m.part.length; i++) {
    const p = i * 3, x = m.pos[p]!, up = m.pos[p + 2]!, nx = m.nor[p]!, nu = m.nor[p + 2]!;
    m.pos[p] = side * (PHONE.w / 2 + up); m.pos[p + 1]! += y; m.pos[p + 2] = -side * x;
    m.nor[p] = side * nu; m.nor[p + 2] = -side * nx;
  }
}
