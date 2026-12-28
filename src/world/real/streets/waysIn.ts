/**
 * What's painted across each way into a junction: a stop line and a zebra where there are lights, a stop line
 * or a give-way line on a side street that comes out on to a more important one (or on to a roundabout), and
 * at some of those a zebra too. The paint (paint.ts) and the people who cross (life/roads.ts) go by the same.
 */
import type { Arm, Junction } from "./layout";
import { hash } from "./style";

export interface WayIn { line: "stop" | "give" | null; zebra: boolean; lights: boolean }
const NOTHING: WayIn = { line: null, zebra: false, lights: false };

/** `sign`: the map has a stop or a give-way sign at the junction */
export function wayIn(j: Junction, arm: Arm, sign: "stop" | "give_way" | null = null): WayIn {
  const rd = arm.rd, service = rd.r.cls === "service";
  if (j.node.signals) return { line: "stop", zebra: rd.urban || !rd.st.fast, lights: true };
  if (service || rd.r.roundabout) return NOTHING;
  const own = hash(Math.imul(j.node.id, 7919) ^ rd.r.way), line = sign === "stop" ? "stop" : "give";
  if (j.arms.some(a => a.rd.r.roundabout)) return { line: "give", zebra: rd.urban && rd.st.rank >= 3.5 && own < 0.3, lights: false };
  // (a slip road's own end, running on into the road it joins, has its give-way line only where it comes in at an angle)
  if (rd.st.fast || j.arms.length < 3) return sign ? { ...NOTHING, line } : NOTHING;
  const others = j.arms.filter(a => a !== arm && a.rd !== rd && a.rd.r.cls !== "service"), best = Math.min(...others.map(a => a.rd.st.rank), 99);
  const minor = rd.st.rank > best + 0.4, stem = !arm.on && j.arms.some(b => b !== arm && b.on && b.on !== arm) && Math.abs(rd.st.rank - best) <= 0.4;
  if (minor && best <= 5) return { line: sign ? line : own < 0.35 ? "stop" : "give", zebra: rd.urban && rd.st.rank >= 4 && best <= 4.5 && hash(j.node.id ^ 0x77) < 0.3, lights: false };
  if ((minor || stem) && (sign || own < 0.4)) return { line, zebra: false, lights: false };
  return sign ? { ...NOTHING, line } : NOTHING;
}

/** how far from where a road's own asphalt begins its stop line and its zebra's middle are, m */
export const STOP_BACK = 0.6, STOP_BACK_ZEBRA = 5, ZEBRA_BACK = 2.4;
