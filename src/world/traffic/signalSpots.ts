import { PART, type LampSpot } from "./carMesh";

/** an indicator's own lamp counts as an end's when it's this far along the car (m): nearer the middle it's a mirror's repeater */
const END = 1.5;

/**
 * A vehicle's lamp spots with a turn signal at each of its four corners. Many models have amber
 * lamps at one end only (a pickup's rear signals are in its red lamps) and some have none: there
 * the signal flashes where the headlamp or the tail lamp is on that side, as it does on cars with
 * the two in one cluster. The model's own indicators are kept as they are; a side with no lamp to
 * borrow gets nothing.
 */
export function signalSpots(lamps: readonly LampSpot[]): LampSpot[] {
  const out = lamps.slice();
  for (const side of [1, -1]) {
    const part = side > 0 ? PART.IND_L : PART.IND_R;
    for (const end of [1, -1]) {
      if (lamps.some(l => l.part === part && l.p[2] * end > END)) continue;
      // (the outermost of that corner's lamps: the headlamp ahead, the tail lamp behind, or its brake lamp)
      let from: LampSpot | null = null;
      for (const want of end > 0 ? [PART.HEAD] : [PART.TAIL, PART.BRAKE]) {
        for (const l of lamps) if (l.part === want && l.p[0] * side > 0.05 && l.p[2] * end > 0 && (!from || l.p[0] * side > from.p[0] * side)) from = l;
        if (from) break;
      }
      if (from) out.push({ p: [from.p[0], from.p[1], from.p[2]], dir: [0, 0, end], size: 0.06, part });
    }
  }
  return out;
}
