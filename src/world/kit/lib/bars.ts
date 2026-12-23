import type { Col, Kit, Shape } from "../Kit";

/** what's fixed to a wall facing +z (z: the wall's face), with nothing on the sides nobody sees */

/** a flat strip lying on the wall: a window's bar, a joint, a pane */
export function strip(k: Kit, x: number, y: number, z: number, w: number, h: number, col: Col, o?: Shape & { both?: boolean }): void {
  k.quad([x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z], col, o);
}

/** a pier or a fin standing out from the wall by `d`: its front and its two sides, and its top if `top` */
export function fin(k: Kit, x: number, y: number, z: number, w: number, h: number, d: number, col: Col, top = false): void {
  const a = x - w / 2, b = x + w / 2, f = z + d, t = y + h;
  k.quad([a, y, f], [b, y, f], [b, t, f], [a, t, f], col);
  k.quad([a, y, z], [a, y, f], [a, t, f], [a, t, z], col);
  k.quad([b, y, f], [b, y, z], [b, t, z], [b, t, f], col);
  if (top) k.quad([a, t, f], [b, t, f], [b, t, z], [a, t, z], col);
}
