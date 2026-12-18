/**
 * The CSS `matrix3d` that maps a `w` × `h` box (its top-left at 0, 0) onto any four points on the
 * page: top-left, top-right, bottom-right, bottom-left, in pixels. Used to pin the phone's screen (a
 * page of HTML) onto the 3D phone, in perspective. Null if the four points are degenerate.
 *
 * (Heckbert's square-to-quad projective map, scaled from the unit square to the box.)
 */
export function quadMatrix(w: number, h: number, q: readonly { x: number; y: number }[]): number[] | null {
  const [p0, p1, p2, p3] = q;
  if (!p0 || !p1 || !p2 || !p3) return null;
  const dx1 = p1.x - p2.x, dx2 = p3.x - p2.x, dx3 = p0.x - p1.x + p2.x - p3.x;
  const dy1 = p1.y - p2.y, dy2 = p3.y - p2.y, dy3 = p0.y - p1.y + p2.y - p3.y;
  let a: number, b: number, c: number, d: number, e: number, f: number, g: number, k: number;
  if (Math.abs(dx3) < 1e-9 && Math.abs(dy3) < 1e-9) {
    // a parallelogram: no perspective
    a = p1.x - p0.x; b = p2.x - p1.x; c = p0.x;
    d = p1.y - p0.y; e = p2.y - p1.y; f = p0.y;
    g = 0; k = 0;
  } else {
    const den = dx1 * dy2 - dx2 * dy1;
    if (Math.abs(den) < 1e-12) return null;
    g = (dx3 * dy2 - dx2 * dy3) / den;
    k = (dx1 * dy3 - dx3 * dy1) / den;
    a = p1.x - p0.x + g * p1.x; b = p3.x - p0.x + k * p3.x; c = p0.x;
    d = p1.y - p0.y + g * p1.y; e = p3.y - p0.y + k * p3.y; f = p0.y;
  }
  // from the unit square to the box
  a /= w; d /= w; g /= w;
  b /= h; e /= h; k /= h;
  // column-major, as CSS wants it
  return [a, d, 0, g, b, e, 0, k, 0, 0, 1, 0, c, f, 0, 1];
}

/** Where `matrix3d` puts the box's point (x, y): for checking. */
export function applyQuad(m: number[], x: number, y: number): { x: number; y: number } {
  const X = m[0]! * x + m[4]! * y + m[12]!, Y = m[1]! * x + m[5]! * y + m[13]!, W = m[3]! * x + m[7]! * y + m[15]!;
  return { x: X / W, y: Y / W };
}
