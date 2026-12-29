import type * as THREE from "three";
import type { Figure } from "./people/build";

/**
 * Somebody with their shoes off, as in a mosque: the pieces of what they wear that are left at the door, and the
 * same person made without them. Everybody's skin has its feet; what they wear on them is a piece of its own.
 */
const ON_FEET = /^(sandals|slides|shoes|oxford|monk|sneakers|boots|flats|loafers)_/;

/** what of these pieces is worn on the feet */
export const shoesIn = (parts: readonly string[]): string[] => parts.filter(n => ON_FEET.test(n));
export const unshod = <F extends Figure>(f: F): F => ({ ...f, parts: f.parts.filter(n => !ON_FEET.test(n)) });

/** a bare sole is this far over the ground its shoes would stand on, in the model as made, m; and it comes down by that much between the shin and the ankle */
const SOLE = 0.023, FROM = 0.34, TO = 0.13;
/** Stand a barefoot person's mesh on the ground: the feet come down by a shoe's sole (the legs' bones and the whole of the rest stay as they are). */
export function toGround(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y >= FROM || y <= 0) continue;
    const k = Math.min(1, (FROM - y) / (FROM - TO));
    p.setY(i, Math.max(0.001, y - SOLE * k * k * (3 - 2 * k)));
  }
  return g;
}
