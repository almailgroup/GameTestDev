// Reading a car model nobody has written rules for: which way it faces, how big it is, where its
// four wheels are (and which faces are each wheel's), its steering wheel, the driver's door, what
// each material is (paint, glass, the lamps, tyres, badges to take out), and where the driver sits.
// Everything from the model's own geometry and its materials' and nodes' names (in the common
// languages the modellers write them in); nothing runs from the model.
//
// It gives a car config of the shape tools/model-cars/cars.mjs's hand-written ones have (`role`,
// `refine`, `door`, `steer`, `wheels`, `eyes`, …) plus `frame` (how to turn and scale it), so the
// one build (build.mjs) makes both.

import { lampColour } from "./cars.mjs";
import { boundsOf, weldIds } from "./lib.mjs";

const lum = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

// ---- names ------------------------------------------------------------------------------------------

/** words in a material's or node's name that say what it is (English, Spanish, German, French, Italian) */
export const NAMES = {
  badge: /badge|logo|emblem|insignia|lettering|letters|decal|sticker|brand|manufacturerplate|emblema|schriftzug|monogram/i,
  plate: /licen[cs]e.?plate|licenseplate|number.?plate|plate_?(f|r|front|rear)|matricula|kennzeichen|plaque|\bplates?\b|chepai/i,
  glass: /glass|window|windshield|windscreen|vidrio|cristal|scheibe|vitre|vetro|ventana/i,
  lampGlass: /light.?glass|lglass|lamp.?glass|lens|head.?light.?glass|glass.?light|light_glass|red_glass|orange_glass|glass_orange|glass_amber|amber|red.?tint|clear_\d|plastic_clear/i,
  lamp: /light|lamp|emiss|faro|scheinwerfer|fanale|(^|[^a-z])led([^a-z]|$)|drl|indicator|blinker|turn.?signal|lbucket/i,
  tyre: /tyre|tire|rubber|reifen|pneu|neum|llanta_goma|side_tire/i,
  rim: /\brim|rims\b|_rim|rim_|wheel|felge|jante|cerchio|rueda|disk|disc|rotor|brake|break|calip+er|hub|lug/i,
  paint: /car.?paint|carpaint|paint|body.?color|bodycolor|lack|pintura|peinture|vernice/i,
  interior: /interior|cabin|seat|leather|cuero|dash|carpet|fabric|alcantara|stitch|costura|seatb|headliner|console|steering|wood|display|screen|hvac|speaker|floor/i,
  hidden: /engine|motor|chassis|suspension|exhaust|escape|underbody|undercarriage|frame_?rail|driveshaft|axle|differential/i,
  steer: /steer|volante|lenkrad|lenk|volant|sw_|steering/i,
  door: /door|puerta|porta|tuer|tür|portiere|portiere|dvere/i,
  front: /front|_f\b|\bf_|frente|vorn|avant|anteriore|delanter/i,
  left: /left|_l\b|\bl_|_lf\b|_fl\b|izq|links|gauche|sinistr/i,
};

/** a name's words, lower case ("Black_Paint" → black, paint; "RaptorINT_cloth" → raptor, int, cloth) */
export const wordsOf = s => s.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([A-Z])([A-Z][a-z])/g, "$1 $2").split(/[^A-Za-z]+/).filter(Boolean).map(w => w.toLowerCase());

/** a material named by nobody ("phong4SG1", "lambert2"): its node's name says what it is, if anything does */
const UNNAMED = /phong\d*(SG)?\d*$|lambert\d*|blinn\d*|initialShading/i;
export const nameOf = tag => { const [node, mat = ""] = tag.split("|"); return UNNAMED.test(mat) ? `${node.split("/").pop().replace(/[^/]*lod\dM_/, "M_")} ${mat}` : mat; };

/** is a material the cabin's, by its name? ("int" only as a word of its own: "paint" and "tint" end in it too) */
export const isInterior = mat => NAMES.interior.test(mat) || wordsOf(mat).includes("int");

// ---- loose pieces -----------------------------------------------------------------------------------

/**
 * Each primitive's loose pieces (triangles joined by corners in the same place): for each, its
 * primitive, its triangles (their first index's place in `I`), its bounds and its corners' count.
 */
export function pieces(prims) {
  const out = [];
  prims.forEach((p, pi) => {
    const n = p.P.length / 3;
    const id = weldIds(p.P, 1e5);
    const up = Int32Array.from({ length: n }, (_, i) => i);
    const find = i => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
    for (let t = 0; t < p.I.length; t += 3) {
      const a = find(id[p.I[t]]), b = find(id[p.I[t + 1]]), c = find(id[p.I[t + 2]]);
      up[b] = a; up[find(c)] = a;
    }
    const by = new Map();
    for (let t = 0; t < p.I.length; t += 3) {
      const r = find(id[p.I[t]]);
      let c = by.get(r);
      if (!c) by.set(r, c = { prim: pi, tris: [], lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] });
      c.tris.push(t);
      for (let k = 0; k < 3; k++) {
        const i = p.I[t + k];
        for (let a = 0; a < 3; a++) { const x = p.P[i * 3 + a]; if (x < c.lo[a]) c.lo[a] = x; if (x > c.hi[a]) c.hi[a] = x; }
      }
    }
    for (const c of by.values()) out.push(c);
  });
  return out;
}

const size = c => [c.hi[0] - c.lo[0], c.hi[1] - c.lo[1], c.hi[2] - c.lo[2]];
const mid = c => [(c.lo[0] + c.hi[0]) / 2, (c.lo[1] + c.hi[1]) / 2, (c.lo[2] + c.hi[2]) / 2];

// ---- the frame --------------------------------------------------------------------------------------

/**
 * Which way the model lies, from its wheels (the four round pieces touching the ground at its corners)
 * and its lamps (the red ones are at the back): returns the axis it's long along (0 x, 2 z) and the
 * sign its front is at, its bounds, and its wheels as found (in the model's own frame).
 */
export function findFrame(prims, comps, o = {}) {
  const all = boundsOf(prims);
  const H = all.hi[1] - all.lo[1];
  const long = o.long ?? (all.hi[0] - all.lo[0] > all.hi[2] - all.lo[2] ? 0 : 2), across = 2 - long;
  // the wheels: round in y and along the length, standing on the ground, out to the sides
  const ground = all.lo[1];
  const round = comps.filter(c => {
    const s = size(c), d = s[1], l = s[long], w = s[across];
    return d > H * 0.18 && d < H * 0.75 && l / d > 0.8 && l / d < 1.25 && w < d * 0.85 && c.lo[1] - ground < H * 0.06 && c.tris.length >= 24;
  });
  const wheels = groupWheels(round, long, across, all);
  // the front, by what's at each end: the red lamps and anything named for the back (rear, tail,
  // trunk) at the back; the engine, the grille and anything named for the front (front, head, hood)
  // at the front. Each says which end by the middle of what it names, along the length.
  const midL = (all.lo[long] + all.hi[long]) / 2, len = all.hi[long] - all.lo[long];
  const votes = [];
  const vote = (test, sign) => {
    let s = 0, w = 0;
    for (const p of prims) {
      const name = `${p.node.split("/").slice(-2).join("/")}|${p.mat.name}`;
      if (!test(name, p)) continue;
      const bb = boundsOf([p]), at = (bb.lo[long] + bb.hi[long]) / 2 - midL;
      // (a part right across the car says nothing: a lamp's centre at one end does)
      if (bb.hi[long] - bb.lo[long] > len * 0.6) continue;
      s += at * p.I.length; w += p.I.length;
    }
    if (w) votes.push(Math.sign(s / w) * sign);
  };
  const colourOf = p => lampColour(p.mat.base.slice(0, 3).map((x, i) => Math.min(1, x + p.mat.emissive[i])));
  vote((n, p) => (NAMES.lamp.test(n) || NAMES.lampGlass.test(n) || /red/i.test(n)) && (colourOf(p) === "red" || /red|tail/i.test(n)) && !/front|head/i.test(n), -1);
  vote(n => /rear|tail|trunk|boot|back|_rr?_|_b_|kofferraum|maletero|trasero/i.test(n) && !/front|mirror|seat|view/i.test(n), -1);
  vote(n => /front|head.?l|hood|bonnet|grill|radiator|_f_|_fr?_|delantero/i.test(n) && !/rear|back|seat/i.test(n), 1);
  vote(n => /engine|motor/i.test(n) && !/rear/i.test(n), 1);
  let front = o.front ?? Math.sign(votes.reduce((a, b) => a + b, 0));
  if (!front && wheels.length >= 4) {
    // (the longer overhang is usually the back's)
    const zs = wheels.map(w => w.c[long]), f = Math.max(...zs), b = Math.min(...zs);
    front = all.hi[long] - f < b - all.lo[long] ? 1 : -1;
  }
  return { all, long, across, front: front || 1, votes, wheels, ground, height: H };
}

/** round pieces into wheels: by which corner (side, end) each is at; each wheel the round pieces whose middle is inside the biggest's circle */
function groupWheels(round, long, across, all) {
  const mx = (all.lo[across] + all.hi[across]) / 2, ml = (all.lo[long] + all.hi[long]) / 2;
  const sorted = [...round].sort((a, b) => size(b)[1] - size(a)[1]);
  const wheels = [];
  for (const c of sorted) {
    const m = mid(c), s = size(c);
    const w = wheels.find(w => Math.hypot(m[1] - w.c[1], m[long] - w.c[long]) < w.r * 0.6 && Math.abs(m[across] - w.c[across]) < w.r * 1.2);
    if (w) { w.parts.push(c); for (let a = 0; a < 3; a++) { w.lo[a] = Math.min(w.lo[a], c.lo[a]); w.hi[a] = Math.max(w.hi[a], c.hi[a]); } continue; }
    // (only wheels the size of the biggest, roughly: not a spare on the back's door or a steering wheel's rim)
    if (wheels.length && s[1] < wheels[0].r * 2 * 0.8) continue;
    wheels.push({ c: m, r: s[1] / 2, parts: [c], lo: [...c.lo], hi: [...c.hi] });
  }
  for (const w of wheels) { w.c = mid(w); w.r = (w.hi[1] - w.lo[1]) / 2; w.side = Math.sign(w.c[across] - mx); w.end = Math.sign(w.c[long] - ml); }
  return wheels;
}

// ---- after the frame: in the vehicle's own (front +z, +x its left, y up, the tyres on y = 0) -------

/** The wheels' pieces in the vehicle frame (`comps` with their bounds there): four, or two (a motorbike), or more (a lorry). */
export function wheelsIn(comps, H) {
  const round = comps.filter(c => {
    const s = size(c), d = s[1];
    return d > H * 0.18 && d < H * 0.75 && s[2] / d > 0.8 && s[2] / d < 1.25 && s[0] < d * 0.85 && c.lo[1] < H * 0.06 && c.tris.length >= 24;
  });
  return groupWheels(round, 2, 0, boundsOfComps(comps));
}

/**
 * All of each wheel's loose pieces (`wheels`' `parts`, filled in): what's inside its cylinder and goes
 * round with it. A tyre or a rim made of one round piece is found by wheelsIn; a rim of separate
 * spokes, wheel nuts or a tread of separate blocks by there being several alike round the axle. What's
 * in there but doesn't turn (a brake caliper, a knuckle) is given back as `still`.
 */
export function wheelPieces(prims, comps, wheels) {
  const still = new Set();
  // (the materials that are the wheels' alone: most of their faces in one wheel or another)
  const share = new Map();
  for (const c of comps) {
    const m = mid(c), e = share.get(prims[c.prim].material) ?? share.set(prims[c.prim].material, [0, 0]).get(prims[c.prim].material);
    e[0] += c.tris.length;
    if (wheels.some(w => Math.hypot(m[1] - w.c[1], m[2] - w.c[2]) < w.r * 1.05 && Math.abs(m[0] - w.c[0]) < 0.3)) e[1] += c.tris.length;
  }
  const theirs = new Set([...share].filter(([m, [all, at]]) => m && at > all * 0.8 && wheels.some(w => w.parts.some(c => prims[c.prim].material === m))).map(([m]) => m));
  for (const w of wheels) {
    // (the tyre: the round pieces about as big across as the biggest: often its two walls apart, its tread between)
    const most = Math.max(...w.parts.map(c => size(c)[1])), walls = w.parts.filter(c => size(c)[1] > most * 0.93), r = most / 2;
    const tyre = { lo: [0, 1, 2].map(a => Math.min(...walls.map(c => c.lo[a]))), hi: [0, 1, 2].map(a => Math.max(...walls.map(c => c.hi[a]))) }, axle = mid(tyre);
    const inner = w.side > 0 ? tyre.lo[0] - 0.03 : -tyre.hi[0] - 0.03, outer = (w.side > 0 ? tyre.hi[0] : -tyre.lo[0]) + 0.08;
    const have = new Set(w.parts), inside = [];
    for (const c of comps) {
      if (have.has(c) || Math.abs(mid(c)[2] - axle[2]) > r * 1.1 || Math.abs(mid(c)[1] - axle[1]) > r * 1.1) continue;
      const x0 = w.side > 0 ? c.lo[0] : -c.hi[0], x1 = w.side > 0 ? c.hi[0] : -c.lo[0];
      if (x0 < inner || x1 > outer) continue;
      const p = prims[c.prim];
      let far = 0;
      for (const t of c.tris) for (let k = 0; k < 3; k++) { const i = p.I[t + k] * 3; far = Math.max(far, Math.hypot(p.P[i + 1] - axle[1], p.P[i + 2] - axle[2])); }
      if (far < r * (theirs.has(p.material) ? 1.15 : 1.1)) inside.push({ c, far, m: mid(c) });
    }
    const off = m => Math.hypot(m[1] - axle[1], m[2] - axle[2]);
    const mine = new Set(inside.filter(e => off(e.m) < r * 0.12 || theirs.has(prims[e.c.prim].material)).map(e => e.c));
    // (the ones off the axle: with others like them all round it, by how many triangles they have, then by how far out they are)
    for (const key of [e => `${prims[e.c.prim].mat.name}|${e.c.tris.length}`, e => `${prims[e.c.prim].mat.name}|${Math.round(off(e.m) / 0.02)}`]) {
      const sets = new Map();
      for (const e of inside) if (!mine.has(e.c)) (sets.get(key(e)) ?? sets.set(key(e), []).get(key(e))).push(e);
      for (const set of sets.values()) {
        const m = [0, 1, 2].map(a => set.reduce((s, e) => s + e.m[a], 0) / set.length);
        if (set.length >= 3 && off(m) < r * 0.2) for (const e of set) mine.add(e.c);
      }
    }
    // (and the odd ones out of a primitive that's nearly all the wheel's: a rim's loose insert; not a brake's)
    for (const p of new Set(inside.map(e => prims[e.c.prim]))) {
      if (/cal+iper|bra?ea?k/i.test(`${p.node.split("/").pop()} ${p.mat.name}`)) continue;
      const set = inside.filter(e => prims[e.c.prim] === p), sum = l => l.reduce((a, e) => a + e.c.tris.length, 0);
      if (sum(set.filter(e => mine.has(e.c))) > sum(set) * 0.6) for (const e of set) mine.add(e.c);
    }
    // (and little ones out in the rim's face: a valve, a cap's emblem)
    for (const e of inside) if (!mine.has(e.c) && Math.max(...size(e.c)) < 0.07 && Math.abs(e.m[0]) > Math.abs(axle[0])) mine.add(e.c);
    for (const e of inside) if (mine.has(e.c)) w.parts.push(e.c); else still.add(e.c);
    for (const c of w.parts) for (let a = 1; a < 3; a++) { w.lo[a] = Math.min(w.lo[a], c.lo[a]); w.hi[a] = Math.max(w.hi[a], c.hi[a]); }
    w.tyre = walls;
    // (its width the tyre's; its radius to the tread's blocks)
    w.lo[0] = tyre.lo[0]; w.hi[0] = tyre.hi[0];
    w.c = mid(w); w.r = (w.hi[1] - w.lo[1]) / 2;
  }
  return still;
}

function boundsOfComps(comps) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const c of comps) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], c.lo[a]); hi[a] = Math.max(hi[a], c.hi[a]); }
  return { lo, hi };
}

/**
 * The steering wheel: a flat round piece (its rim, or the whole wheel) 0.3–0.48 m across, in front of
 * a front seat, its face tilted up towards the driver: the candidates' best, by name and shape.
 * Returns its middle, radius and the pieces in it, or null.
 */
export function findSteer(prims, comps, box) {
  const L = box.hi[2] - box.lo[2], W = box.hi[0] - box.lo[0], H = box.hi[1];
  const inRegion = m => Math.abs(m[0]) > 0.18 && Math.abs(m[0]) < W * 0.4 && m[1] > H * 0.4 && m[1] < H * 0.8 && m[2] > box.lo[2] + L * 0.3 && m[2] < box.lo[2] + L * 0.8;
  const near = comps.filter(c => { const s = size(c); return Math.max(...s) < 0.55 && inRegion(mid(c)); });
  /** a set of pieces as the steering wheel: its score, or null if it isn't one */
  const judge = (set, named) => {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    let tris = 0;
    for (const c of set) { tris += c.tris.length; for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], c.lo[a]); hi[a] = Math.max(hi[a], c.hi[a]); } }
    const s = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]], m = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
    const d = Math.max(s[0], Math.hypot(s[1], s[2]));
    if (d < 0.27 || d > 0.52 || s[0] < 0.25 || tris < 30 || !inRegion(m)) return null;
    const list = set.map(c => ({ p: prims[c.prim], c }));
    // (flat, its face towards the driver: back, and a little up)
    const n = planeNormal(list);
    if (!n || Math.abs(n.normal[0]) > 0.3 || n.flat > 0.4 || n.normal[1] < 0.05 || n.normal[1] > 0.8) return null;
    const ring = ringness(list, n);
    if (ring.cover < 0.8 || ring.square < 0.75) return null;
    const score = (named ? 3 : 0) + (1 - n.flat) + ring.rim + ring.cover - Math.abs(d - 0.38) * 3 - (set.length > 1 ? 0.3 : 0);
    return { score, at: ring.centre, r: ring.r, normal: n.normal, comps: set, x: m[0] };
  };
  let best = null;
  const consider = (set, named) => { const j = judge(set, named); if (j && (!best || j.score > best.score)) best = j; };
  // one piece that's the wheel; the pieces named a steering wheel; the pieces round one that's part of a wheel (its rim's halves, the spokes, the hub)
  for (const c of near) consider([c], NAMES.steer.test(`${prims[c.prim].node}|${prims[c.prim].mat.name}`));
  const named = near.filter(c => NAMES.steer.test(prims[c.prim].node.split("/").slice(-2).join("/")));
  if (named.length) consider(named, true);
  if (!best) for (const c of near) {
    const m = mid(c);
    if (Math.max(...size(c)) < 0.08) continue;
    for (const r of [0.22, 0.26]) {
      const set = near.filter(o => o.lo.every((x, a) => Math.abs(x - m[a]) < r) && o.hi.every((x, a) => Math.abs(x - m[a]) < r));
      if (set.length > 1) consider(set, false);
    }
  }
  return best;
}

/** how ring-like a flat piece is: its middle (the box's in its plane), its rim's radius, the share of its corners out on the rim, how much of the way round they go (12 sectors), and how square its outline is */
function ringness(list, n) {
  const z = n.normal, x = Math.abs(z[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  const yl = Math.hypot(...y);
  for (let a = 0; a < 3; a++) y[a] /= yl;
  const xx = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]];
  const pts = [];
  let lo = [Infinity, Infinity], hi = [-Infinity, -Infinity], cz = 0;
  for (const { p, c } of list) for (const t of c.tris) for (let k = 0; k < 3; k++) {
    const i = p.I[t + k], q = [p.P[i * 3], p.P[i * 3 + 1], p.P[i * 3 + 2]];
    const u = q[0] * xx[0] + q[1] * xx[1] + q[2] * xx[2], v = q[0] * y[0] + q[1] * y[1] + q[2] * y[2];
    pts.push([u, v]); cz += q[0] * z[0] + q[1] * z[1] + q[2] * z[2];
    lo = [Math.min(lo[0], u), Math.min(lo[1], v)]; hi = [Math.max(hi[0], u), Math.max(hi[1], v)];
  }
  cz /= pts.length;
  const cu = (lo[0] + hi[0]) / 2, cv = (lo[1] + hi[1]) / 2, r = Math.max(hi[0] - lo[0], hi[1] - lo[1]) / 2;
  const sectors = new Set();
  let out = 0;
  for (const [u, v] of pts) {
    const d = Math.hypot(u - cu, v - cv);
    if (d > r * 0.7) { out++; sectors.add(Math.floor(((Math.atan2(v - cv, u - cu) + Math.PI) / (2 * Math.PI)) * 12) % 12); }
  }
  const square = Math.min(hi[0] - lo[0], hi[1] - lo[1]) / Math.max(hi[0] - lo[0], hi[1] - lo[1]);
  const centre = [0, 1, 2].map(a => cu * xx[a] + cv * y[a] + cz * z[a]);
  return { centre, r, rim: out / pts.length, cover: sectors.size / 12, square };
}

/** a piece's corners' plane: its normal (the spread's narrowest way, pointing backwards and up) and how flat it is (narrowest ÷ widest spread) */
function planeNormal(list) {
  const m = [0, 0, 0];
  let n = 0;
  for (const { p, c } of list) for (const t of c.tris) for (let k = 0; k < 3; k++) { const i = p.I[t + k]; m[0] += p.P[i * 3]; m[1] += p.P[i * 3 + 1]; m[2] += p.P[i * 3 + 2]; n++; }
  if (!n) return null;
  for (let a = 0; a < 3; a++) m[a] /= n;
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const { p, c } of list) for (const t of c.tris) for (let k = 0; k < 3; k++) {
    const i = p.I[t + k];
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) C[a][b] += (p.P[i * 3 + a] - m[a]) * (p.P[i * 3 + b] - m[b]);
  }
  const { vals, vecs } = eigen(C);
  const order = [0, 1, 2].sort((a, b) => vals[a] - vals[b]);
  let v = [vecs[0][order[0]], vecs[1][order[0]], vecs[2][order[0]]];
  if (v[2] > 0) v = v.map(x => -x);
  return { normal: v, flat: Math.sqrt(Math.max(0, vals[order[0]]) / Math.max(1e-12, vals[order[2]])) };
}

/** a symmetric 3×3 matrix's eigenvalues and eigenvectors (columns), by Jacobi rotations */
export function eigen(A) {
  const a = A.map(r => [...r]), V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let it = 0; it < 60; it++) {
    let p = 0, q = 1;
    for (const [i, j] of [[0, 1], [0, 2], [1, 2]]) if (Math.abs(a[i][j]) > Math.abs(a[p][q])) { p = i; q = j; }
    if (Math.abs(a[p][q]) < 1e-14) break;
    const th = 0.5 * Math.atan2(2 * a[p][q], a[q][q] - a[p][p]), c = Math.cos(th), s = Math.sin(th);
    for (let k = 0; k < 3; k++) { const x = a[k][p], y = a[k][q]; a[k][p] = c * x - s * y; a[k][q] = s * x + c * y; }
    for (let k = 0; k < 3; k++) { const x = a[p][k], y = a[q][k]; a[p][k] = c * x - s * y; a[q][k] = s * x + c * y; }
    for (let k = 0; k < 3; k++) { const x = V[k][p], y = V[k][q]; V[k][p] = c * x - s * y; V[k][q] = s * x + c * y; }
  }
  return { vals: [a[0][0], a[1][1], a[2][2]], vecs: V };
}

/**
 * The driver's door (front left, +x): the nodes named a front-left door if any; else the loose pieces
 * of the body's outside (paint, glass, trim) on the left between the front wheel's arch and the
 * B pillar, from the sill up, whose every corner is in that box: a door that's its own piece in the
 * model (most are, with their panel gaps). Returns { test(tag, c, comp) } or null.
 */
export function doorBox(box, wheels, steer) {
  const fl = wheels.find(w => w.side > 0 && w.end > 0);
  if (!fl) return null;
  const H = box.hi[1], halfW = (box.hi[0] - box.lo[0]) / 2;
  const z0 = fl.c[2] - fl.r - 0.02;
  // (a front door is 1.0–1.3 m long; the driver's hip about its back third)
  const hipZ = steer ? steer.at[2] - 0.5 : z0 - 0.8;
  const z1 = Math.min(z0 - 0.85, hipZ - 0.55);
  return { lo: [halfW * 0.45, fl.r * 0.7, Math.max(z1, z0 - 1.45)], hi: [halfW + 0.35, H - 0.02, z0 + 0.25] };
}

// ---- the materials' roles ---------------------------------------------------------------------------

/**
 * What each primitive is, from its material's and node's names and its material: the build's roles
 * ("paint", "glass", "lamp", "tyre", "rim", "interior", "hidden", "trim", "chrome", …; null: taken out).
 * `paintMat` is the name of the material that's the paint (named so, or the biggest coloured one outside).
 */
export function autoRole(tag, p, paintMat, scale = 1) {
  const [node, own = ""] = tag.split("|"), mat = nameOf(tag);
  const both = `${node} ${mat}`;
  if (isBadge(tag, p, scale)) return null;
  // (wholly clear: a game's lamps' glow, lit by switching to another material)
  if (p?.mat?.alpha === "BLEND" && p.mat.base[3] < 0.02) return null;
  if (NAMES.plate.test(mat) || /licen[cs]e.?plate|licenseplate|number.?plate/i.test(node)) return null;
  if (NAMES.hidden.test(mat) && !isInterior(mat) && own !== paintMat) return "hidden";
  if (NAMES.tyre.test(mat)) return "tyre";
  if (own === paintMat || own === mat && NAMES.paint.test(mat) && !/trim|black|plastic/i.test(mat)) return "paint";
  if (NAMES.lampGlass.test(both) || /light|lamp|faro/i.test(both) && NAMES.glass.test(both)) return p?.mat?.alpha === "BLEND" && lum(p.mat.base) > 0.5 && !/red|orange|amber/i.test(both) ? "lens-clear" : "lamp";
  if (NAMES.glass.test(mat) && !/surr|frame|mirror|opaque/i.test(mat)) return "glass";
  if (p?.mat?.alpha === "BLEND" && p.mat.base[3] < 0.6 && !isInterior(mat)) return "glass";
  if (NAMES.lamp.test(mat) || /emiss/i.test(mat)) return "lamp";
  if (/mirror/i.test(mat) && /glass|opaque|mirror$/i.test(mat)) return "mirror";
  if (isInterior(mat)) return "interior";
  // (chrome is grey: a bright metallic colour is a second paint, a two-tone's other half)
  if (p?.mat?.metal > 0.6 && lum(p.mat.base) > 0.3 && grey(p.mat.base)) return "chrome";
  return "auto";
}

/** the largest a badge's loose piece is (a letter, an emblem, a plaque), m */
const BADGE = 0.3;

/**
 * Is a primitive a maker's badge or lettering? By its material (one named a badge's: its decals and
 * plaques), or, where only its node is called one, by what it is: a sheet of see-through printed
 * decals, or loose pieces none of them bigger than a letter or an emblem, not of the body's paint,
 * its glass or a lamp. (A node's name alone says little: exporters name a whole tailgate after the
 * first of its materials, "…_M_Badge", and a bumper "…__logobump" after a picture on it.)
 */
export function isBadge(tag, p, scale = 1) {
  const [node, mat = ""] = tag.split("|");
  if (NAMES.badge.test(mat)) return true;
  if (!/badge|logo|emblem|lettering/i.test(node) || !p?.P) return false;
  if (/paint(?!.*(trim|black|plastic))/i.test(mat) || NAMES.glass.test(mat) || NAMES.lamp.test(mat) || NAMES.hidden.test(mat)) return false;
  if (p.mat.alpha === "BLEND") return !!p.mat.baseTex;
  return pieces([p]).every(c => Math.max(...size(c)) * scale < BADGE);
}

/** a colour with little hue in it */
const grey = c => Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]) < 0.15 * Math.max(c[0], c[1], c[2], 0.01);

/** the material that's the paint: of the ones named so the biggest, else the one covering most of the outside that's coloured (not near-black, not see-through) */
export function findPaint(prims) {
  const area = new Map(), named = new Map();
  for (const p of prims) {
    const m = p.mat, name = nameOf(`${p.node}|${m.name}`);
    if (NAMES.paint.test(name) && !/trim|black|plastic|normal/i.test(name)) { named.set(m.name, (named.get(m.name) ?? 0) + triArea(p)); continue; }
    if (m.alpha === "BLEND" || lum(m.base) < 0.04 || isInterior(name) || NAMES.hidden.test(name) || NAMES.glass.test(name) || NAMES.tyre.test(name)) continue;
    area.set(m.name, (area.get(m.name) ?? 0) + triArea(p));
  }
  let best = null, ba = 0;
  for (const [k, a] of named.size ? named : area) if (a > ba) { ba = a; best = k; }
  return best;
}

function triArea(p) {
  let s = 0;
  for (let t = 0; t < p.I.length; t += 3) {
    const a = p.I[t] * 3, b = p.I[t + 1] * 3, c = p.I[t + 2] * 3;
    const u = [p.P[b] - p.P[a], p.P[b + 1] - p.P[a + 1], p.P[b + 2] - p.P[a + 2]], v = [p.P[c] - p.P[a], p.P[c + 1] - p.P[a + 1], p.P[c + 2] - p.P[a + 2]];
    s += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
  }
  return s;
}

const srgb = c => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

/**
 * A lamp face's kind, by its colour where it is in its pictures (or its material's colour) and
 * where it is on the car (`H` high, `L` long): at the nose the headlamps (white) and the indicators
 * (amber, or red: nothing at the front shines red), at the back the tail lamps (red), the high stop
 * lamp, the reversing lamps (white) and the indicators; on the mirrors and along the sides the
 * repeaters; anything else (a camera's glass, a roof lamp, a cabin lamp) not a lamp the game lights.
 */
export function autoLamp({ role, c, e, b, mat, tag }, H, L) {
  if (role !== "lamp") return role === "lens-clear" ? "glass" : role;
  // (pictures are kept as they look, a material's own colour as light: made alike first)
  const base = mat.base.map(x => srgb(Math.min(1, x)));
  let col = e && Math.max(e[0], e[1], e[2]) > 0.2 ? lampColour(e) : null;
  if (!col && b) col = lampColour([b[0] * base[0], b[1] * base[1], b[2] * base[2]]);
  if (!col) col = lampColour(base.slice(0, 3));
  if (/red/i.test(tag)) col = "red";
  if (/orange|amber/i.test(tag)) col = "amber";
  const side = c[0] > 0 ? "indL" : "indR", dark = mat.alpha === "BLEND" ? "glass" : "housing", nose = c[2] > L / 2 - 1.05, tail = c[2] < 1.05 - L / 2;
  if (col === "amber") return side;
  if (nose) {
    if (col === "red") return side;
    if (col === "white") return c[1] > H * 0.3 ? "head" : "lens";
    return dark;
  }
  if (c[2] < 0 && Math.abs(c[0]) < 0.55 && c[1] > H * 0.62 && col === "red") return "brake";
  if (tail) {
    if (col === "red") return "tail";
    if (col === "white") return "reverse";
    return dark;
  }
  return col === "red" ? "reflector" : col === "white" ? "lens" : dark;
}

/**
 * Turn the primitives (in place) into the vehicle frame: the long way along z with the front +z,
 * centred across and along, the lowest of the tyres on y = 0, scaled by `k`, mirrored across if the
 * steering wheel was on the right (so the driver sits on the left, as in Kuwait). Normals too, and
 * the triangles' winding kept outwards.
 */
export function toVehicle(prims, f, k, mirror = false) {
  const c = [(f.all.lo[0] + f.all.hi[0]) / 2, f.ground, (f.all.lo[2] + f.all.hi[2]) / 2];
  const rot = (x, z) => f.long === 2 ? (f.front > 0 ? [x, z] : [-x, -z]) : (f.front > 0 ? [-z, x] : [z, -x]);
  for (const p of prims) {
    for (let i = 0; i < p.P.length; i += 3) {
      let [x, z] = rot(p.P[i] - c[0], p.P[i + 2] - c[2]);
      if (mirror) x = -x;
      p.P[i] = x * k; p.P[i + 1] = (p.P[i + 1] - c[1]) * k; p.P[i + 2] = z * k;
      let [nx, nz] = rot(p.N[i], p.N[i + 2]);
      if (mirror) nx = -nx;
      p.N[i] = nx; p.N[i + 2] = nz;
    }
    if (mirror) for (let i = 0; i < p.I.length; i += 3) { const s = p.I[i + 1]; p.I[i + 1] = p.I[i + 2]; p.I[i + 2] = s; }
  }
}
