import { AIRLINER, type Airliner } from "../../../engine/flight/airliner";
import { TYPES, type PlaneType, type TypeId } from "./fleet";

/**
 * A type as the flight model takes it (engine/flight/airliner.ts): its own weights, wing, thrust, speeds, wheels and outline from the
 * table (fleet.ts), and how it answers the air as the DC-10 does, for its own wing's shape. Its flaps lift as much as
 * brings it in at the speed its makers give.
 */
const G = 9.81, KT = 0.514444, made = new Map<TypeId, Airliner>();
export function flownAs(id: TypeId): Airliner {
  let got = made.get(id); if (got) return got;
  if (id === "dc10") got = AIRLINER;
  else {
    const t: PlaneType = TYPES[id], A = AIRLINER, [length, span] = t.size, slim = span * span / t.area, was = A.span * A.span / A.area, usual = Math.round(t.empty + 0.41 * (t.takeoff - t.empty)), m = usual / A.usual;
    const slope = A.lift.slope * (slim / (slim + 2)) / (was / (was + 2)), full = A.flaps[4], needs = 2 * t.landing * G / (1.225 * t.area * (t.land / 1.3) ** 2), more = (needs - A.lift.zero - slope * (full.stall - 0.02)) / full.lift, up = (t.body[1] + t.body[2]) / 2 - 0.75, side = t.track / 2;
    const e = t.engines[0]!, w = t.wing.tip, P = t.tailplane;
    got = {
      ...A, empty: t.empty, landing: t.landing, takeoff: t.takeoff, usual, area: t.area, span, chord: t.area / span * 1.03, length, thrust: t.thrust,
      cg: { ahead: 0.088 * t.base, up }, thrustArm: -Math.min(1.3, (up - e.at[1]) * 0.6), lift: { ...A.lift, slope }, drag: { ...A.drag, induced: A.drag.induced * was / slim, wave: t.mach + 0.015 },
      flaps: A.flaps.map((f, i) => ({ ...f, lift: f.lift * more, most: i ? f.most * Math.min(1, t.land / 75) : t.most[0] * KT })), most: t.most[0] * KT, mach: t.most[1], gearMost: Math.min(270, t.most[0] - 60) * KT,
      legs: A.legs.map((l, i) => ({ ...l, k: l.k * m, c: l.c * m, x: Math.sign(l.x) * side, y: i ? 0 : -t.lean * t.base, z: i ? l.z : t.base })),
      body: [
        { name: "belly", x: 0, y: t.body[1], z: t.base * 0.45 }, { name: "belly", x: 0, y: t.body[1], z: -t.base * 0.27 }, { name: "nose", x: 0, y: t.body[1] + 1.6, z: t.nose - 1.8 }, { name: "tail", x: 0, y: t.tail[1], z: t.tail[2] },
        ...t.engines.map(q => ({ name: "engine", x: q.at[0], y: q.at[1] - q.r, z: q.at[2] - q.r * 1.2 })),
        ...[1, -1].flatMap(g => [{ name: "wing", x: g * w[0], y: w[1], z: w[2] }, { name: "wing", x: g * (w[0] + t.wing.root[0]) / 2, y: (w[1] + t.wing.root[1]) / 2 - 0.3, z: (w[2] + t.wing.root[2]) / 2 }, { name: "tailplane", x: g * P.span / 2, y: P.at[1], z: P.at[2] - 2 }]),
        { name: "fin", x: 0, y: t.fin[1], z: t.fin[2] },
      ],
    };
  }
  made.set(id, got); return got;
}
/** the edges of it that mustn't meet anything */
export function edgesOf(id: TypeId): (readonly [number, number, number])[] {
  const t: PlaneType = TYPES[id], w = t.wing.tip; return [[0, (t.body[1] + t.body[2]) / 2, t.nose - 0.3], [w[0], w[1], w[2]], [-w[0], w[1], w[2]], ...t.engines.filter(e => Math.abs(e.at[0]) > 1).map(e => e.at), t.fin, [0, t.tailplane.at[1], t.nose - t.size[0]]];
}
