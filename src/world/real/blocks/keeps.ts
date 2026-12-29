import { layoutStorey } from "../interiors/layout";
import { keepsFrom, mayKeep } from "../diwaniyas/keepers";
import { FLAG } from "./decode";
import { ringArea } from "./mesh";
import { gatesOf, type Plan } from "./plan";

/** a majlis smaller than this isn't one to have the street in, m² */
const LEAST = 21;
const found = new WeakMap<Plan, number>();

/** The number a house's diwaniya goes by (diwaniyas/keepers.ts), 0 if it keeps none: the same wherever its plan's asked. */
export function keepsOf(p: Plan): number {
  let n = found.get(p);
  if (n === undefined) found.set(p, n = work(p));
  return n;
}
function work(p: Plan): number {
  const own = p.kind === "diwaniya";
  if (!p.enter || (!own && p.kind !== "villa") || p.b.flags & (FLAG.EMPTY | FLAG.SITE)) return 0;
  // (the house of one with a room of its own for it has that; one with no gate for people to come in by, none)
  if (!own && (p.b.flags & FLAG.DIWANIYA || !mayKeep(p.b.seed, p.nth) || !p.lot || !gatesOf(p)?.door)) return 0;
  const m = layoutStorey(p, 0)?.rooms.find(r => r.kind === "majlis"), area = m ? ringArea(m.poly) : 0;
  return area < LEAST ? 0 : keepsFrom(p.b.seed, p.nth, own, area);
}
