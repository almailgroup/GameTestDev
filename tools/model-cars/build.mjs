// Turns one raw model (a car from Sketchfab) into the game's files. See tools/build-model-cars.mjs.
//
// Two kinds of shape come out of one model:
//
// - the NEAR pieces, for the car you drive and the ones beside you: the model's own materials and
//   textures (paint, glass, chrome, the lamps, the cabin's leather and dials), its interior whole,
//   simplified only as far as a generous budget asks: `near.body` (with the cabin), `near.door` (the
//   driver's door, where it is on the car), `near.steer` (the steering wheel, in its own frame: its
//   rim in x-y, +z its column towards the driver), `near.wheel` (the front left wheel, in its own
//   frame: the axle along x, outside +x), `near.caliper` (that wheel's brake caliper, in the same
//   frame: it steers with the wheel but doesn't spin);
// - the TRAFFIC's: `lod.body`, `mid.body`, `far.body`: the outside only, coloured by corner (from the
//   materials and their pictures) and told face by face what each is (paint, glass, chrome, lamps:
//   src/world/traffic/carMesh.ts's PART), for the instanced car material, cheaper and cheaper.
//
// The makers' badges and lettering are left out (their own materials and meshes, and the loose
// pieces in a car's `logos` boxes), and so are its number plates, the engine, the suspension and
// every face no one sees (from outside, through the glass, or from the seats).

import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import { meshopt, prune, textureCompress, cloneDocument } from "@gltf-transform/functions";
import sharp from "sharp";
import { cross, norm, dropPieces, lin, io, readModel, texel, visible, boundsOf } from "./lib.mjs";
import { compareBodies, holesFrom, holesText, plugs, VIEWS } from "./compare.mjs";
import { packNear } from "./pack.mjs";
import { skin } from "./shell.mjs";
import { drawnWheel } from "./wheel.mjs";
import { cover } from "./cover.mjs";
import { cutOut, edge, pieceInside } from "./door.mjs";
import { autoLamp, autoRole, doorBox, findFrame, findPaint, findSteer, pieces, toVehicle, wheelPieces, wheelsIn, eigen } from "./auto.mjs";

/** what a face is: the numbers of src/world/traffic/carMesh.ts's PART */
export const PART = { BAKED: 0, PAINT: 1, GLASS: 2, HEAD: 3, DRL: 4, TAIL: 5, BRAKE: 6, REVERSE: 7, IND_L: 8, IND_R: 9, CHROME: 10, INTERIOR: 11, LENS: 12, SIGN: 13, STEEL: 14 };

const lum = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const hex = h => { const n = parseInt(h.slice(1), 16); return [lin(((n >> 16) & 255) / 255), lin(((n >> 8) & 255) / 255), lin((n & 255) / 255)]; };

/**
 * The traffic's looks for each role (`color`: a fixed colour; "sample": the material's colour times
 * its picture's at each corner; "base": the material's colour; "lamp": the picture's again, unlit:
 * neither black nor a white sheet), what face it is, its gloss and glow.
 */
const LOOKS = {
  paint: { part: PART.PAINT, color: "sample", gloss: 0.15 },
  glass: { part: PART.GLASS, color: "#10161a", gloss: 0.95 },
  // (a lamp's clear cover: glass close by; the traffic's bodies, whose glass is solid, go without, so the lamp shows)
  cover: { part: PART.GLASS, color: "#10161a", gloss: 0.95 },
  chrome: { part: PART.CHROME, color: "#c5c9cd", gloss: 0.8 },
  // (metal with a picture: as bright as the picture is there)
  metal: { part: PART.CHROME, color: "sample", gloss: 0.8 },
  darkchrome: { part: PART.CHROME, color: "#3a3d41", gloss: 0.8 },
  black: { part: PART.BAKED, color: "#121315", gloss: 0.65 },
  trim: { part: PART.BAKED, color: "#1a1b1d", gloss: 0.05 },
  under: { part: PART.BAKED, color: "#222324", gloss: 0 },
  hidden: { part: PART.BAKED, color: "#222324", gloss: 0 },
  auto: { part: PART.BAKED, color: "sample", gloss: 0.3 },
  interior: { part: PART.INTERIOR, color: "sample", gloss: 0.1 },
  wood: { part: PART.INTERIOR, color: "sample", gloss: 0.5 },
  screen: { part: PART.INTERIOR, color: "#0b0c0e", gloss: 0.9, glow: 0.25 },
  mirror: { part: PART.CHROME, color: "#d9dee2", gloss: 0.95 },
  lens: { part: PART.LENS, color: "#c9ced2", gloss: 0.8 },
  housing: { part: PART.CHROME, color: "#2a2c2f", gloss: 0.7 },
  tyre: { part: PART.BAKED, color: "#1b1c1e", gloss: 0.02 },
  sidewall: { part: PART.BAKED, color: "#17181a", gloss: 0.02 },
  rim: { part: PART.CHROME, color: "#b4b8bc", gloss: 0.6 },
  rimdark: { part: PART.CHROME, color: "#3b3e42", gloss: 0.6 },
  plate: { part: PART.BAKED, color: "#eceae4", gloss: 0.2 },
  head: { part: PART.HEAD, color: "lamp", gloss: 0.8 },
  drl: { part: PART.DRL, color: "lamp", gloss: 0.8 },
  tail: { part: PART.TAIL, color: "#a3121a", gloss: 0.8 },
  brake: { part: PART.BRAKE, color: "#a3121a", gloss: 0.8 },
  reverse: { part: PART.REVERSE, color: "lamp", gloss: 0.8 },
  indL: { part: PART.IND_L, color: "#d98a2a", gloss: 0.8 },
  indR: { part: PART.IND_R, color: "#d98a2a", gloss: 0.8 },
  redlens: { part: PART.TAIL, color: "#8e1016", gloss: 0.85 },
  tinted: { part: PART.CHROME, color: "base", gloss: 0.8 },
  inchrome: { part: PART.INTERIOR, color: "#8f9398", gloss: 0.7 },
  reflector: { part: PART.BAKED, color: "#6e0a10", gloss: 0.85 },
};
/** a tyre's wall, close by: plain rubber (no picture: they're where a tyre's maker, or a game, is written) */
const RUBBER = [0.0086, 0.0091, 0.0097];
/** the lamp roles: in the near pieces each its own material, lit by the game (its `extras.lamp`) */
const LAMPS = { head: "head", drl: "drl", tail: "tail", brake: "brake", reverse: "reverse", indL: "indL", indR: "indR", redlens: "tail" };

/**
 * The budgets: triangles in each near piece (a desktop's, a phone's: 0, left out: the front calipers would be two draws more) and in the traffic's three bodies.
 * `paint`, `cabin`: how much nearer its own shape than the rest the paint stays, and what's round the
 * driver (from the seat it's the whole screen).
 */
export const BUDGET = {
  near: { body: 200000, door: 16000, steer: 5000, wheel: 9000, caliper: 1200, paint: 0.35, cabin: 0.5 },
  phone: { body: 130000, door: 12000, steer: 5000, wheel: 8000, caliper: 0, paint: 0.35, cabin: 0.4 },
  lod: 30000, mid: 10000, far: 3200,
};

/** a primitive's tag, to match the car's rules against: its node's path, "|", its material's name */
export const tagOf = p => `${p.node}|${p.mat.name}`;

const PIECE = { DROP: 0, BODY: 1, DOOR: 2, STEER: 3, WHEEL: 4, WHEELS: 5, CALIPER: 6 };

/**
 * Build one car from its raw file, by `cfg` (a hand-written config from cars.mjs, or the automatic
 * one: auto.mjs; either way `role(tag, prim)`, and optionally `refine`, `logos`, `door`, `steer`,
 * `eyes`, `drop`, `front`). `cfg.length`: its real length, m. Returns the document to write (the
 * model's own, its old meshes replaced by the pieces), the numbers measured (extras) and stats.
 */
export async function buildCar(cfg, file, log = console.log) {
  const prims = await readModel(file, 1);
  const doc = prims.doc;
  const source = prims.reduce((a, p) => a + p.I.length / 3, 0);
  // ---- what each primitive is (null: left out), and duplicates (a configurator's other wheels and trims) out
  const paintMat = cfg.paintMat ?? findPaint(prims);
  if (cfg.whiteGlow) await whiteGlow(prims, cfg.whiteGlow);
  if (cfg.rings) await plainRings(prims, cfg.rings);
  const raw = boundsOf(prims), scale0 = cfg.length / Math.max(raw.hi[0] - raw.lo[0], raw.hi[2] - raw.lo[2]);
  for (const p of prims) {
    const tag = tagOf(p);
    const told = cfg.roles?.find(([re]) => re.test(tag));
    p.role = cfg.drop?.test(tag) ? null : told ? told[1] : cfg.role ? cfg.role(tag, p) : autoRole(tag, p, paintMat, scale0);
    if (p.role === undefined) p.role = autoRole(tag, p, paintMat, scale0);
    // (a rule's plain colour instead of its picture)
    if (told?.[2]) p.flat = told[2].map(x => lin(x / 255));
  }
  let kept = prims.filter(p => p.role);
  kept = dropDuplicates(kept, log);
  const opaque = opaqueOnes(cfg.plainGlass ? kept.filter(p => !cfg.plainGlass.test(p.mat.name)) : kept);
  if (!cfg.role) kept = plainPaint(kept, log, cfg.paintColour, cfg.whiteToo);

  // ---- the frame: the long way along z, the front +z, centred, the tyres on y = 0, at its real length
  let comps = pieces(kept);
  const f = findFrame(kept, comps, { front: cfg.front });
  if (f.wheels.length < 2) throw new Error(`${cfg.name}: no wheels found`);
  f.ground = Math.min(...f.wheels.map(w => w.lo[1]));
  const k = cfg.length / (f.all.hi[f.long] - f.all.lo[f.long]);
  toVehicle(kept, f, k);
  comps = pieces(kept);
  let box = boundsOf(kept);
  // (the driver on the left: a right-hand-drive model mirrored)
  // (a rule says where it is: `match` and which faces, or whole loose pieces round `at`)
  const told = !!cfg.steer?.at;
  let steer = told ? null : findSteer(kept, comps, box);
  // (`mirror`: a right-hand-drive one whose wheel is in too many pieces to be found; its hand-set places are as mirrored)
  if (cfg.mirror && !steer) steer = { at: [-1, 0, 0] };
  // (`rhd`: a rule's word that it's on the right, where it isn't found there, or is told)
  if (cfg.rhd || steer && steer.at[0] < 0) {
    log(`  the steering wheel's on the right: mirrored`);
    toVehicle(kept, { all: { lo: [0, 0, 0], hi: [0, 0, 0] }, ground: 0, long: 2, front: 1 }, 1, true);
    // (`words`: the materials whose pictures have words in them: a screen's, the buttons')
    if (cfg.words) unmirror(kept.filter(p => cfg.words.test(tagOf(p))));
    comps = pieces(kept);
    box = boundsOf(kept);
    steer = told ? null : findSteer(kept, comps, box);
  }

  // ---- the badges, out (the loose pieces in each box)
  // (or, for a badge printed in a picture (`tex`), where it is in the picture: painted over there with what's round it)
  let badges = 0;
  const masks = [];
  for (const b of cfg.logos ?? []) for (const p of kept) {
    if (!b.match.test(tagOf(p))) continue;
    if (b.tex) { const r = uvRect(p, b.box); if (r) { masks.push({ material: p.material, rect: r }); badges += r.tris; } }
    else badges += dropPieces(p, b.box);
  }
  // ---- a panel's gap drawn as a ribbon laid on it (`thin`: { match, to }): `to` times as wide, about the line in its picture's middle
  if (cfg.thin) for (const p of kept) if (cfg.thin.match.test(tagOf(p)) && p.UV) thinned(p, cfg.thin.to);
  // ---- faces that are another thing than the rest of their material, by where they are (`repaint`: { match, box, role, flat }; `dark`: only where its picture's darker than this;
  // `to`: only the ones that face this point; `print`: one of the pictures below laid over them, across the box as it's seen from `to`)
  const printed = new Map();
  for (const r of cfg.repaint ?? []) for (const p of kept.filter(p => r.match.test(tagOf(p)))) {
    const its = [], rest = [];
    for (let t = 0; t < p.I.length; t += 3) {
      const m = [0, 1, 2].map(a => (p.P[p.I[t] * 3 + a] + p.P[p.I[t + 1] * 3 + a] + p.P[p.I[t + 2] * 3 + a]) / 3);
      const dark = r.dark === undefined || !p.UV || !p.mat.baseTex || lum(texel(p.mat.baseTex, (p.UV[p.I[t] * 2] + p.UV[p.I[t + 1] * 2] + p.UV[p.I[t + 2] * 2]) / 3, (p.UV[p.I[t] * 2 + 1] + p.UV[p.I[t + 1] * 2 + 1] + p.UV[p.I[t + 2] * 2 + 1]) / 3)) < r.dark;
      (dark && inside(m, r.box) && (!r.to || faces(p, t, m, r)) ? its : rest).push(p.I[t], p.I[t + 1], p.I[t + 2]);
    }
    if (!its.length) continue;
    p.I = Uint32Array.from(rest);
    const q = { ...p, P: p.P.slice(), N: p.N.slice(), I: Uint32Array.from(its), role: r.role, keep: !!r.keep, flat: r.flat?.map(x => lin(x / 255)) };
    if (r.print) {
      if (!printed.has(r.print)) printed.set(r.print, await printOf(doc, r.print));
      // (from the driver's side of it: a dashboard's left is the car's; a card's left is its front on the left door, its back on the right one)
      // (`across: "top"`: a cushion's, seen from above, its front edge at the picture's foot)
      const side = r.across === "z", top = r.across === "top", [a0, a1] = side ? r.box.slice(4) : r.box, turn = side ? q.P[q.I[0] * 3] > 0 : true, UV = new Float32Array((q.P.length / 3) * 2);
      for (let i = 0; i < q.P.length / 3; i++) { const s = (q.P[i * 3 + (side ? 2 : 0)] - a0) / (a1 - a0); UV[i * 2] = clamp01(turn && !side || !turn && side ? 1 - s : s); UV[i * 2 + 1] = top ? clamp01((q.P[i * 3 + 2] - r.box[4]) / (r.box[5] - r.box[4])) : clamp01((r.box[3] - q.P[i * 3 + 1]) / (r.box[3] - r.box[2])); }
      Object.assign(q, printed.get(r.print), { UV, flat: undefined });
    }
    kept.push(q);
  }
  // ---- the marks a rule covers over (on the body, on every wheel's cap, on the steering wheel's boss)
  if (cfg.covers) {
    const tyres = wheelsIn(pieces(kept), box.hi[1]), at = cfg.steer?.at ? { at: cfg.steer.at, t: cfg.steer.tilt } : steer && { at: steer.at, t: Math.atan2(steer.normal[1], -steer.normal[2]) };
    for (const c of cfg.covers) {
      const spots = c.on === "wheel" ? tyres.map(w => ({ o: w.c, axes: [[0, 0, 1], [0, 1, 0], [Math.sign(w.c[0]), 0, 0]] }))
        : c.on === "steer" ? [{ o: at.at, axes: [[1, 0, 0], [0, Math.cos(at.t), Math.sin(at.t)], [0, Math.sin(at.t), -Math.cos(at.t)]] }] : [null];
      for (const spot of spots) { const { prim, gone } = cover(kept, c, { spot, pieces, tagOf }); kept.push(prim); badges += gone; }
    }
  }

  // ---- a picture laid over a blank screen (`panels`: { print, at: its middle, size: [w, h], tilt: how far it leans back, turn: how far to the driver, rad }), lit as a screen is, or not (`plain`: vents, buttons); `steer`: it's on the steering wheel
  for (const c of cfg.panels ?? []) {
    if (!printed.has(c.print)) printed.set(c.print, await printOf(doc, c.print, !c.plain));
    const { tilt = 0, turn = 0 } = c, [w, h] = c.size.map(x => x / 2), U = [-Math.cos(turn), 0, -Math.sin(turn)], N = [Math.sin(turn) * Math.cos(tilt), Math.sin(tilt), -Math.cos(turn) * Math.cos(tilt)], V = cross(N, U);
    const at = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([u, v]) => c.at.map((x, a) => x + U[a] * u * w + V[a] * v * h));
    kept.push({ ...kept[0], name: `panel ${c.print}`, node: `panel ${c.print}`, P: Float32Array.from(at.flat()), N: Float32Array.from([N, N, N, N].flat()), UV: Float32Array.from([0, 0, 1, 0, 1, 1, 0, 1]), I: Uint32Array.from([0, 2, 1, 0, 3, 2]), role: c.plain ? "interior" : "screen", keep: true, flat: undefined, isDoor: false, onSteer: !!c.steer, ...printed.get(c.print) });
  }

  // ---- a plain sheet where the model's open (`sheets`: { corners: four, going round, role, flat }), seen from both sides
  for (const c of cfg.sheets ?? []) {
    const [A, B, , D] = c.corners, n = norm(cross([0, 1, 2].map(a => B[a] - A[a]), [0, 1, 2].map(a => D[a] - A[a])));
    kept.push({ ...kept[0], name: "sheet", node: "sheet", material: null, mat: { ...kept[0].mat, name: "sheet", baseTex: null, mrTex: null, emTex: null, base: [1, 1, 1, 1] }, P: Float32Array.from([...c.corners, ...c.corners].flat()), N: Float32Array.from([n, n, n, n, ...Array(4).fill(n.map(x => -x))].flat()), UV: null, I: Uint32Array.from([0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6]), role: c.role, keep: true, flat: c.flat?.map(x => lin(x / 255)), isDoor: false });
  }

  // ---- the door's outline, where a rule draws one: the skins that run on past it cut along it
  const rule = cfg.door instanceof RegExp ? { match: cfg.door } : cfg.door ?? null;
  if (rule?.cut) kept.push(...cutOut(kept, rule, tagOf, log));
  // (and the ones printed in a picture: a screen's, a dial's)
  const paints = (cfg.paints ?? []).flatMap(q => [...new Set(kept.filter(p => q.match.test(tagOf(p))).map(p => p.material))].map(material => ({ ...q, material })));
  if (cfg.logos?.length || cfg.covers || cfg.repaint || cfg.panels || cfg.sheets || rule?.cut) {
    kept = kept.filter(p => p.I.length);
    comps = pieces(kept);
    // (the pieces are new: the steering wheel's found among them again)
    if (steer) steer = findSteer(kept, comps, box);
  }

  // ---- the wheels: four (or two, or more), the front left one apart
  const H = box.hi[1];
  const wheels = wheelsIn(comps, H);
  if (wheels.length < 2) throw new Error(`${cfg.name}: no wheels found in the vehicle frame`);
  const frontZ = Math.max(...wheels.map(w => w.c[2]));
  const fl = wheels.filter(w => w.c[2] > frontZ - 0.3).sort((a, b) => b.c[0] - a.c[0])[0];
  const still = wheelPieces(kept, comps, wheels), frontWheels = wheels.filter(w => w.c[2] > frontZ - 0.3);
  // (a tread of blocks stands a little below the tyre the ground was found by)
  const dig = Math.min(...wheels.map(w => w.lo[1]));
  if (Math.abs(dig) > 0.002) {
    for (const p of kept) for (let i = 1; i < p.P.length; i += 3) p.P[i] -= dig;
    for (const q of new Set([...comps, ...wheels])) { q.lo[1] -= dig; q.hi[1] -= dig; }
    for (const w of wheels) w.c[1] -= dig;
    if (steer) steer.at[1] -= dig;
  }
  const outline = rule?.outline?.map(([z, y]) => [z, y - dig]);
  const wheelOf = new Map();
  wheels.forEach(w => { for (const c of w.parts) wheelOf.set(c, w); });

  // ---- the door and the steering wheel: by the config's names, or found
  const db = rule ? null : doorBox(box, wheels, steer);
  // (`also`: { match, box }: a long loose piece that's the door's though it reaches past its line: a card's back edge; `out`: boxes of what isn't)
  const also = (c, tag) => c.hi[2] - c.lo[2] > 0.5 && rule.also?.some(r => r.match.test(tag) && [0, 1, 2].every(a => c.lo[a] >= r.box[a * 2] - (a === 1 ? dig : 0) && c.hi[a] <= r.box[a * 2 + 1] - (a === 1 ? dig : 0)));
  const inDoor = (p, c, tag) => p.isDoor || also(c, tag) || !rule.out?.some(r => [0, 1, 2].every(a => c.lo[a] >= r[a * 2] - (a === 1 ? dig : 0) && c.hi[a] <= r[a * 2 + 1] - (a === 1 ? dig : 0))) && (rule.match ? rule.match.test(tag) : c.lo[0] > (rule.x ?? 0.6) && p.role !== "hidden" && !rule.not?.test(tag) && pieceInside(p, c, outline, rule.slack));
  const inBox = (c, b) => c.lo.every((x, a) => x >= b.lo[a]) && c.hi.every((x, a) => x <= b.hi[a]);
  // (and all of the steering wheel found, not only the ring it was found by: its spokes, its boss, the other halves of its rim)
  const round = steer && { at: steer.at, r: Math.max(0.195, steer.r * 1.06), tilt: Math.atan2(steer.normal[1], -steer.normal[2]) };
  const steerComps = new Set([...(steer?.comps ?? []), ...(round ? comps.filter(c => atSteer(c, round)) : [])]);
  // (what of it reaches past the door's back edge or over its frame is drawn in to it: a door ends there, inside and out)
  const cross2 = (at, a, b, pick) => { let z = null; outline.forEach((q, i) => { const r = outline[(i + 1) % outline.length]; if (q[a] > at !== r[a] > at) { const v = q[b] + ((at - q[a]) / (r[a] - q[a])) * (r[b] - q[b]); z = z === null ? v : pick(z, v); } }); return z; };
  if (rule?.also) for (const c of comps) {
    const p = kept[c.prim];
    if (!also(c, tagOf(p))) continue;
    for (const t of c.tris) for (let k = 0; k < 3; k++) {
      const i = p.I[t + k] * 3, z = cross2(p.P[i + 1], 1, 0, Math.min);
      if (z !== null && p.P[i + 2] < z) p.P[i + 2] = z;
      const y = cross2(p.P[i + 2] + 1e-4, 0, 1, Math.max);
      if (y !== null) p.P[i + 1] = Math.min(p.P[i + 1], y - 0.014);
    }
  }
  const pieceOf = new Map();
  for (const c of comps) {
    const p = kept[c.prim], tag = tagOf(p);
    let pc = PIECE.BODY;
    if (p.onSteer) pc = PIECE.STEER;
    else if (wheelOf.has(c) || (cfg.wheels?.test(tag))) pc = wheelOf.get(c) === fl || (!wheelOf.has(c) && quadOf(c, frontZ) === "LF") ? PIECE.WHEEL : PIECE.WHEELS;
    else if ((p.role === "tyre" || p.role === "rim") && atWheel(c, wheels)) pc = quadOf(c, frontZ) === "LF" ? PIECE.WHEEL : PIECE.WHEELS;
    // (a front brake's caliper turns with the steering but not with the wheel: a piece of its own (the left one's, both sides'))
    else if (still.has(c) && frontWheels.some(w => atWheel(c, [w]))) pc = atWheel(c, [fl]) ? PIECE.CALIPER : PIECE.DROP;
    // (the steering wheel before the door: its rim's near half is as far out as a door's card)
    else if (!p.isDoor && steerComps.has(c)) pc = PIECE.STEER;
    else if (!p.isDoor && (cfg.steer?.match ? cfg.steer.match.test(tag) : told && atSteer(c, cfg.steer))) pc = PIECE.STEER;
    // (`notDoor`: boxes of small pieces of the car's that hang beside it: a belt's buckle on its pillar)
    else if ((rule ? inDoor(p, c, tag) : db && inBox(c, db) && p.role !== "hidden") && !cfg.notDoor?.some(b => [0, 1, 2].every(a => c.lo[a] >= b[a * 2] && c.hi[a] <= b[a * 2 + 1]))) pc = PIECE.DOOR;
    pieceOf.set(c, pc);
  }
  // (a door that's too small to be one isn't: no door, and getting in without one)
  let doorTris = comps.filter(c => pieceOf.get(c) === PIECE.DOOR);
  if (!rule) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const c of doorTris) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], c.lo[a]); hi[a] = Math.max(hi[a], c.hi[a]); }
    const paintIn = doorTris.some(c => kept[c.prim].role === "paint" && c.hi[2] - c.lo[2] > 0.6 && c.hi[1] - c.lo[1] > 0.35);
    if (!doorTris.length || hi[2] - lo[2] < 0.75 || hi[1] - lo[1] < 0.6 || !paintIn) {
      for (const c of doorTris) pieceOf.set(c, PIECE.BODY);
      doorTris = [];
    } else {
      // (what's round its skin only: a seat belt, a pillar's trim, a bracket under the sill reach out past it)
      const skins = doorTris.filter(c => kept[c.prim].role === "paint" && c.hi[2] - c.lo[2] > 0.5), b = [0, 1, 2].map(a => [Math.min(...skins.map(c => c.lo[a])), Math.max(...skins.map(c => c.hi[a]))]);
      // (and not what's further in than a door's card reaches: the seat's side, the dashboard's end)
      const wide = Math.max(...wheels.map(w => Math.max(Math.abs(w.lo[0]), Math.abs(w.hi[0])))), deep = c => c.hi[0] < wide - 0.35 || c.lo[0] < wide - 0.47 && c.lo[1] > b[1][0] + 0.65 && c.hi[2] > b[2][1] - 0.4;
      const past = c => deep(c) || c.lo[1] < b[1][0] - 0.03 || c.lo[2] < b[2][0] - 0.03 || c.hi[2] > b[2][1] + 0.05 || c.hi[1] > b[1][1] + 0.05 || c.hi[1] - c.lo[1] > 0.6 && c.hi[2] - c.lo[2] < 0.24 && c.hi[0] - c.lo[0] < 0.26 && c.lo[2] < b[2][0] + 0.2;
      const out = skins.length ? doorTris.filter(c => !skins.includes(c) && past(c)) : [];
      for (const c of out) pieceOf.set(c, PIECE.BODY);
      if (out.length) log(`  ${out.length} pieces round the door aren't its`);
      doorTris = doorTris.filter(c => !out.includes(c));
    }
  }

  // ---- every triangle: its piece and role (a lamp's by its colour and place)
  const tri = kept.map(p => ({ piece: new Uint8Array(p.I.length / 3), role: new Array(p.I.length / 3), comp: new Array(p.I.length / 3) }));
  for (const c of comps) for (const t of c.tris) { tri[c.prim].piece[t / 3] = pieceOf.get(c); tri[c.prim].comp[t / 3] = c; }
  // (a rule's own word on some loose pieces: what's wholly in its box, on either side with `both`)
  for (const r of cfg.parts ?? []) for (const c of comps) {
    const m = [0, 1, 2].map(a => (c.lo[a] + c.hi[a]) / 2), s = r.both && m[0] < 0 ? -1 : 1, x = [c.lo[0] * s, c.hi[0] * s].sort((a, b) => a - b), b = r.box;
    if (x[0] >= b[0] && x[1] <= b[1] && c.lo[1] >= b[2] - dig && c.hi[1] <= b[3] - dig && c.lo[2] >= b[4] && c.hi[2] <= b[5] && (!r.match || r.match.test(tagOf(kept[c.prim])))) c.role = r.role;
  }
  // (a lamp's cover, not a window made of the same clear material: low, at an end of the car, not tall)
  const atLamp = c => c.hi[1] < H * 0.8 && c.hi[1] - c.lo[1] < 0.45 && Math.max(c.hi[2], -c.lo[2]) > cfg.length * 0.32;
  // (`lampAs`: a car whose amber strips are its running lights in front, or whose tail lamps are nearer orange than red)
  const refine = cfg.refine ?? (o => { const r = autoLamp(o, H, cfg.length), as = cfg.lampAs; return as && (r === "indL" || r === "indR") ? (o.c[2] > 0 ? as.front : as.back) ?? r : r; });
  let steerTris = 0, heads = 0, tails = 0;
  const covers = [], glassFront = [], rearRed = [], glows = [];
  const walls = new Map(wheels.flatMap(w => w.tyre.map(c => [c, w])));
  kept.forEach((p, pi) => {
    const T = tri[pi], tag = tagOf(p);
    for (let t = 0; t < p.I.length; t += 3) {
      const ia = p.I[t], ib = p.I[t + 1], ic = p.I[t + 2];
      const c = [0, 1, 2].map(a => (p.P[ia * 3 + a] + p.P[ib * 3 + a] + p.P[ic * 3 + a]) / 3);
      // (rubber that's nowhere near a wheel: a door's or a window's seal)
      let role = p.role === "tyre" && T.piece[t / 3] !== PIECE.WHEEL && T.piece[t / 3] !== PIECE.WHEELS ? "trim" : p.role;
      if (role === "lamp" || role === "palette" || role === "lens-clear" || cfg.refine) {
        const uv = p.UV ? [(p.UV[ia * 2] + p.UV[ib * 2] + p.UV[ic * 2]) / 3, (p.UV[ia * 2 + 1] + p.UV[ib * 2 + 1] + p.UV[ic * 2 + 1]) / 3] : [0, 0];
        const e = p.mat.emisTex ? texel(p.mat.emisTex, uv[0], uv[1]) : null;
        const b = p.mat.baseTex ? texel(p.mat.baseTex, uv[0], uv[1]) : null;
        const mr = p.mat.mrTex ? texel(p.mat.mrTex, uv[0], uv[1]) : null;
        role = refine({ role, tag, c, e, b, mr, uv, mat: p.mat });
      }
      // ("chrome" by its material's factors, but its pictures say what's metal and how bright: a palette's black plastic isn't)
      if (role === "chrome" && !cfg.role && p.UV && (p.mat.baseTex || p.mat.mrTex)) {
        const u = (p.UV[ia * 2] + p.UV[ib * 2] + p.UV[ic * 2]) / 3, v = (p.UV[ia * 2 + 1] + p.UV[ib * 2 + 1] + p.UV[ic * 2 + 1]) / 3;
        const b = p.mat.baseTex ? texel(p.mat.baseTex, u, v) : [1, 1, 1], mr = p.mat.mrTex ? texel(p.mat.mrTex, u, v) : [0, 0.3, 1];
        role = mr[2] * p.mat.metal > 0.5 && lum([0, 1, 2].map(a => lin(b[a]) * p.mat.base[a])) > 0.12 ? "metal" : "auto";
      }
      const said = T.comp[t / 3].role, wall = walls.get(T.comp[t / 3]);
      // (`wall`: where the rubber starts, a share of the wheel's radius: a wheel and its tyre in one piece)
      if (wall) {
        const [y, z] = [c[1] - wall.c[1], c[2] - wall.c[2]], q = cross([0, 1, 2].map(a => p.P[ib * 3 + a] - p.P[ia * 3 + a]), [0, 1, 2].map(a => p.P[ic * 3 + a] - p.P[ia * 3 + a]));
        if (Math.hypot(y, z) < wall.r * 0.945 && Math.hypot(y, z) > wall.r * (cfg.wall ?? 0.5) && Math.abs(norm(q)[0]) > 0.4) role = "sidewall";
      }
      if (said !== undefined) role = said;
      if (!role) { T.piece[t / 3] = PIECE.DROP; continue; }
      if (role === "glass" && said === undefined && atLamp(T.comp[t / 3])) role = "cover";
      // (a hand-written config's steering wheel: what's within r of its middle, and within `depth` of its plane)
      if (T.piece[t / 3] === PIECE.STEER && cfg.steer?.match) {
        const a = cfg.steer.at, d = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        let ok = Math.hypot(...d) < cfg.steer.r;
        if (ok && cfg.steer.depth) { const tl = cfg.steer.tilt, along = d[1] * Math.sin(tl) - d[2] * Math.cos(tl); ok = along >= cfg.steer.depth[0] && along <= cfg.steer.depth[1]; }
        if (!ok) T.piece[t / 3] = PIECE.BODY;
      }
      if (T.piece[t / 3] === PIECE.BODY && cfg.doorBox && inside(c, cfg.doorBox) && cfg.doorBoxMatch.test(tag)) T.piece[t / 3] = PIECE.DOOR;
      if (T.piece[t / 3] === PIECE.STEER) steerTris++;
      T.role[t / 3] = role;
      // (what glows of itself at the car's ends is a lamp too, whatever its material's called: the strips behind a clear cover)
      if (!LAMPS[role] && role !== "reflector" && Math.max(...p.mat.emissive) > 0.01 && (T.piece[t / 3] === PIECE.BODY || T.piece[t / 3] === PIECE.DOOR)) {
        const e = p.mat.emisTex && p.UV ? texel(p.mat.emisTex, (p.UV[ia * 2] + p.UV[ib * 2] + p.UV[ic * 2]) / 3, (p.UV[ia * 2 + 1] + p.UV[ib * 2 + 1] + p.UV[ic * 2 + 1]) / 3) : [1, 1, 1];
        const kind = Math.max(...e) > 0.3 && autoLamp({ role: "lamp", tag, c, e, b: null, mat: p.mat }, H, cfg.length);
        // (white ones in front are the daytime running lights: on with the engine)
        if (LAMPS[kind] && (kind === "brake" || Math.abs(c[2]) > cfg.length / 2 - 1.05)) glows.push([pi, t / 3, kind === "head" ? "drl" : kind]);
      }
      if (role === "tail") tails++;
      // (red at the back at the lamps' height, out to the sides: a tail lamp's lens, if nothing else is the tail lamp)
      else if ((role === "glass" || role === "cover" || role === "auto") && c[2] < box.lo[2] + 0.6 && c[1] > 0.45 && c[1] < Math.min(1.7, H * 0.8) && Math.abs(c[0]) > 0.3
        && p.mat.base[0] > 0.08 && p.mat.base[0] > 2.5 * p.mat.base[1] && p.mat.base[0] > 2.5 * p.mat.base[2]) rearRed.push([pi, t / 3]);
      if (role === "head") heads++;
      // (clear glass in the nose at the lamps' height, out to the sides: a headlamp's cover, if nothing else is the headlamp;
      // a lamp's own cover first, else any glass there)
      else if ((role === "glass" || role === "cover") && c[2] > box.hi[2] - 0.6 && c[1] > 0.45 && c[1] < Math.min(1.35, H * 0.62) && Math.abs(c[0]) > 0.3) (p.role === "lamp" ? covers : glassFront).push([pi, t / 3]);
    }
  });
  // (a model whose headlamps are drawn only by their clear covers, the reflector behind dark in its picture: the covers light)
  if (!heads) for (const [pi, i] of covers.length ? covers : glassFront) tri[pi].role[i] = "head";
  if (!tails) for (const [pi, i] of rearRed) tri[pi].role[i] = "tail";
  for (const [pi, i, kind] of glows) if (!LAMPS[tri[pi].role[i]]) tri[pi].role[i] = kind;
  // (a face or two of an indicator in the middle of a headlamp is the headlamp's: a corner of its picture)
  const kinds = new Map();
  for (const T of tri) for (let i = 0; i < T.role.length; i++) { const r = LAMPS[T.role[i]]; if (r) { const k = kinds.get(T.comp[i]) ?? kinds.set(T.comp[i], {}).get(T.comp[i]); k[r] = (k[r] ?? 0) + 1; } }
  for (const T of tri) for (let i = 0; i < T.role.length; i++) { const r = LAMPS[T.role[i]], k = r && kinds.get(T.comp[i]); if (!k) continue; const [most, n] = Object.entries(k).sort((a, b) => b[1] - a[1])[0]; if (k[r] <= 3 && n > k[r] * 10) T.role[i] = most; }
  if (glows.length) log(`  ${glows.length} glowing faces at its ends, now lamps: ${[...new Set(glows.map(g => g[2]))].join(", ")}`);

  // ---- what's seen: from outside (through the glass) and from the seats, for the near pieces; from outside, the glass solid, for the traffic's
  const st = steerTris ? steerOf(kept, tri, cfg, steer) : null;
  const eyes = cfg.eyes ?? eyesFor(st, box);
  const soup = [], ref = [];
  kept.forEach((p, pi) => {
    const T = tri[pi];
    for (let t = 0; t < p.I.length; t += 3) {
      const pc = T.piece[t / 3];
      if (pc !== PIECE.BODY && pc !== PIECE.DOOR && pc !== PIECE.STEER) continue;
      for (let k = 0; k < 3; k++) { const i = p.I[t + k]; soup.push(p.P[i * 3], p.P[i * 3 + 1], p.P[i * 3 + 2]); }
      ref.push(pi, t);
    }
  });
  const S = Float32Array.from(soup), n = ref.length / 2;
  // (a lamp's or a reflector's coloured cover too: what's behind shows through it)
  const clear = Uint8Array.from({ length: n }, (_, i) => { const role = tri[ref[i * 2]].role[ref[i * 2 + 1] / 3]; const m = kept[ref[i * 2]].mat; return LOOKS[role]?.part === PART.GLASS || m.alpha === "BLEND" && (LAMPS[role] || m.base[3] < 0.9) ? 0 : 1; });
  log(`  seeing ${n} triangles…`);
  const seenNear = visible(S, n, { eyes, see: clear, res: 0.013 }).seen;
  const solid = Uint8Array.from({ length: n }, (_, i) => (tri[ref[i * 2]].role[ref[i * 2 + 1] / 3] === "cover" ? 0 : 1));
  // (only what the first look saw can be seen in the second: the same ways, with less glass to see through)
  const some = [];
  for (let i = 0; i < n; i++) if (seenNear[i]) some.push(i);
  const T9 = new Float32Array(some.length * 9), see = new Uint8Array(some.length), seenOut = new Uint8Array(n), shown = new Float32Array(n);
  some.forEach((i, k) => { T9.set(S.subarray(i * 9, i * 9 + 9), k * 9); see[k] = solid[i]; });
  const second = visible(T9, some.length, { res: cfg.fine ? 0.009 : 0.016, see });
  some.forEach((i, k) => { seenOut[i] = second.seen[k]; shown[i] = second.area[k]; });
  // (a loose piece called the cabin's by its material (a black shared with the seats, say) is still the
  // outside's where the outside shows it: more than the little that's glimpsed through a gap)
  const shows = new Set(), sums = new Map();
  for (let i = 0; i < n; i++) {
    const pi = ref[i * 2], t = ref[i * 2 + 1] / 3, c = tri[pi].comp[t], o = i * 9;
    let e = sums.get(c);
    if (!e) sums.set(c, e = [0, 0]);
    const u = [S[o + 3] - S[o], S[o + 4] - S[o + 1], S[o + 5] - S[o + 2]], w = [S[o + 6] - S[o], S[o + 7] - S[o + 1], S[o + 8] - S[o + 2]];
    const a = Math.hypot(...cross(u, w)) / 2;
    e[0] += a; e[1] += Math.min(a, shown[i]);
  }
  for (const [c, [a, s]] of sums) if (s > a * 0.12) shows.add(c);
  const near = kept.map(p => new Uint8Array(p.I.length / 3)), shell = kept.map(p => new Uint8Array(p.I.length / 3));
  for (let i = 0; i < n; i++) {
    const pi = ref[i * 2], t = ref[i * 2 + 1] / 3, pc = tri[pi].piece[t];
    // (what's right round the seats is seen, whatever the seeing says: a big face over the head spans the eye's six views and is in none)
    const o = i * 9, cx = (S[o] + S[o + 3] + S[o + 6]) / 3, cy = (S[o + 1] + S[o + 4] + S[o + 7]) / 3, cz = (S[o + 2] + S[o + 5] + S[o + 8]) / 3;
    const close = eyes.some(e => (e[0] - cx) ** 2 + (e[1] - cy) ** 2 + (e[2] - cz) ** 2 < 1.1 * 1.1);
    near[pi][t] = seenNear[i] || close || pc === PIECE.STEER || kept[pi].keep ? 1 : 0;
    const inside = LOOKS[tri[pi].role[t]]?.part === PART.INTERIOR, [area, some] = sums.get(tri[pi].comp[t]);
    // (what hardly shows is left out: a clip or a bolt, a face glimpsed at a slant; and the cabin, but where a good part of a face shows)
    shell[pi][t] = seenOut[i] && solid[i] && pc !== PIECE.STEER && some > 2e-4 && (shown[i] > 2e-4 || some > area * 0.05) && (!inside || shows.has(tri[pi].comp[t]) || shown[i] > 2e-3) && !cfg.nearOnly?.test(tagOf(kept[pi])) ? 1 : 0;
    if (inside && shell[pi][t]) tri[pi].role[t] = "auto";
  }
  // (and in the cabin what joins on to what's seen, a few faces further: a head leans, and past a ragged edge the body's paint would show)
  {
    const BITS = 1 << 24, on = new Uint8Array(BITS), cell = q => { let h = 0; for (let a = 0; a < 3; a++) h = Math.imul(h ^ Math.round(q[a] * 5000), 0x9e3779b1) ^ (h >>> 13); return (h >>> 0) % BITS; }, at = [];
    for (let i = 0; i < n; i++) {
      const o = i * 9;
      if (!eyes.some(e => (e[0] - S[o]) ** 2 + (e[1] - S[o + 1]) ** 2 + (e[2] - S[o + 2]) ** 2 < 1.8 * 1.8)) continue;
      // (the paint stays as it's seen: it's what mustn't show there)
      if (tri[ref[i * 2]].role[ref[i * 2 + 1] / 3] === "paint") continue;
      const c = [0, 3, 6].map(k => cell([S[o + k], S[o + k + 1], S[o + k + 2]]));
      if (near[ref[i * 2]][ref[i * 2 + 1] / 3]) for (const h of c) on[h] = 1; else at.push(i, ...c);
    }
    let more = 0;
    for (let ring = 0; ring < 6; ring++) {
      const add = [];
      for (let k = 0; k < at.length; k += 4) if (at[k] >= 0 && (on[at[k + 1]] || on[at[k + 2]] || on[at[k + 3]])) add.push(k);
      for (const k of add) { near[ref[at[k] * 2]][ref[at[k] * 2 + 1] / 3] = 1; at[k] = -1; more++; }
      for (const k of add) for (let c = 1; c < 4; c++) on[at[k + c]] = 1;
    }
    log(`  ${more} more round what's seen in the cabin`);
  }
  // (and the little ones in the skin that no line of sight happened to land on, their corners all on faces that are seen: holes, else, black specks along a panel's edge)
  {
    const at = new Map(), key = o => `${Math.round(S[o] * 5000)},${Math.round(S[o + 1] * 5000)},${Math.round(S[o + 2] * 5000)}`, small = [];
    const ids = new Uint32Array(n * 3);
    for (let i = 0; i < n * 3; i++) { const k = key(i * 3); let j = at.get(k); if (j === undefined) at.set(k, j = at.size); ids[i] = j; }
    const on = new Uint8Array(at.size);
    for (let i = 0; i < n; i++) {
      const o = i * 9, pi = ref[i * 2], t = ref[i * 2 + 1] / 3;
      if (near[pi][t]) { for (let k = 0; k < 3; k++) on[ids[i * 3 + k]] = 1; continue; }
      const u = [S[o + 3] - S[o], S[o + 4] - S[o + 1], S[o + 5] - S[o + 2]], w = [S[o + 6] - S[o], S[o + 7] - S[o + 1], S[o + 8] - S[o + 2]];
      if (Math.hypot(...cross(u, w)) < 6e-4) small.push(i);
    }
    let more = 0;
    for (const i of small) if (on[ids[i * 3]] && on[ids[i * 3 + 1]] && on[ids[i * 3 + 2]]) { near[ref[i * 2]][ref[i * 2 + 1] / 3] = 1; more++; }
    log(`  ${more} little ones among what's seen`);
    // (`fine`: a model cut into faces smaller than the lines of sight are apart. The traffic's skin has the ones round those it has too, a few faces out, piece by piece: speckled with holes, else)
    if (cfg.fine) {
      let ring = 0, put = 0; // (two faces out: further, and what lies hidden behind spends the budget)
      for (; ring < 2; ring++) {
        const has = new Set(), add = [];
        const comp = i => tri[ref[i * 2]].comp[ref[i * 2 + 1] / 3];
        for (let i = 0; i < n; i++) if (shell[ref[i * 2]][ref[i * 2 + 1] / 3]) for (let k = 0; k < 3; k++) has.add(comp(i) * 2 ** 24 + ids[i * 3 + k]);
        for (let i = 0; i < n; i++) {
          const pi = ref[i * 2], t = ref[i * 2 + 1] / 3;
          if (shell[pi][t] || !near[pi][t] || !solid[i] || tri[pi].piece[t] === PIECE.STEER || LOOKS[tri[pi].role[t]]?.part === PART.INTERIOR) continue;
          if ([0, 1, 2].some(k => has.has(comp(i) * 2 ** 24 + ids[i * 3 + k]))) add.push([pi, t]);
        }
        for (const [pi, t] of add) shell[pi][t] = 1;
        put += add.length;
        if (!add.length) break;
      }
      // (and the whole of a cover with a skirt)
      for (let i = 0; i < n; i++) { const pi = ref[i * 2], t = ref[i * 2 + 1] / 3; if (kept[pi].skirt && !shell[pi][t]) { shell[pi][t] = 1; put++; } }
      log(`  ${put} more in the traffic's skin, round what it had`);
    }
  }
  // (every wheel face is seen; the front left's kept)
  kept.forEach((p, pi) => { for (let t = 0; t < p.I.length / 3; t++) if (tri[pi].piece[t] === PIECE.WHEEL || tri[pi].piece[t] === PIECE.CALIPER) near[pi][t] = 1; });

  // ---- the near pieces: the model's own materials, simplified only to the budget
  const flC = fl.c;
  const steerT = st ? st.toFrame : null;
  const atHub = q => [q[0] - flC[0], q[1] - flC[1], q[2] - flC[2]];
  const groups = nearGroups(kept, tri, near, { [PIECE.WHEEL]: atHub, [PIECE.CALIPER]: atHub, [PIECE.STEER]: steerT });
  const nearOut = {};
  for (const [pc, name] of [[PIECE.BODY, "body"], [PIECE.DOOR, "door"], [PIECE.STEER, "steer"], [PIECE.WHEEL, "wheel"], [PIECE.CALIPER, "caliper"]]) {
    const list = groups.filter(g => g.piece === pc);
    if (!list.length) continue;
    nearOut[name] = list;
  }

  // ---- a cut door's edge, and the jamb of the opening it leaves
  if (outline && nearOut.door) {
    const flat = list => list.filter(g => g.kind !== "glass").flatMap(g => { const o = []; for (const i of g.I) o.push(g.P[i * 3], g.P[i * 3 + 1], g.P[i * 3 + 2]); return o; });
    const add = (name, e) => {
      const like = nearOut.door.find(g => g.kind === "paint") ?? nearOut.door[0];
      let UV = null;
      if (like.UV) {
        // (a picture's paint: the colour of the nearest bit of the door)
        UV = new Float32Array((e.P.length / 3) * 2);
        for (let i = 0; i < e.P.length; i += 3) {
          let best = 0, bd = Infinity;
          for (let k = 0; k < like.P.length; k += 3) { const d = (like.P[k] - e.P[i]) ** 2 + (like.P[k + 1] - e.P[i + 1]) ** 2 + (like.P[k + 2] - e.P[i + 2]) ** 2; if (d < bd) { bd = d; best = k; } }
          UV[(i / 3) * 2] = like.UV[(best / 3) * 2]; UV[(i / 3) * 2 + 1] = like.UV[(best / 3) * 2 + 1];
        }
      }
      nearOut[name].push({ piece: like.piece, material: like.material, mat: like.mat, kind: like.kind, flat: like.flat, P: e.P, N: e.N, UV, I: e.I });
    };
    // (the door's skin without its mirror: a loose piece out past the widest of it)
    let wide = 0;
    for (const g of nearOut.door) if (g.kind === "paint") for (let i = 0; i < g.P.length; i += 3) if (g.P[i + 1] > 0.45 && g.P[i + 1] < 0.95) wide = Math.max(wide, g.P[i]);
    const skins = wide ? nearOut.door.map(g => split(g, x => x < wide)[0]) : nearOut.door;
    if (rule.edge !== false) add("door", edge(rule.edge?.line ?? outline, flat(skins), { inset: 0.004, ...rule.edge }));
    if (rule.jamb !== false) add("body", edge(outline, flat(nearOut.body), { inset: -0.004, facing: -1, depth: 0.1, ...rule.jamb }));
  }

  // ---- the traffic's bodies: the outside, by corner, cheaper and cheaper
  const soupT = bakedTris(kept, tri, shell, cfg);
  const shapes = [...(nearOut.body ?? []), ...(nearOut.door ?? [])].map(g => ({ P: g.P, I: g.I, double: true }));
  const lod = bakedLod(soupT, cfg.lod ?? BUDGET.lod, cfg.name + " lod", [0.02, 0.035, 0.05, 0.08, 0.12], log, undefined, shapes);
  // (where it's still seen right through and the near one isn't: a dark square as far in as the near one has something)
  {
    const holes = plugs(shapes, [{ P: lod.P, I: lod.I }]);
    for (const k of ["P", "N", "C", "F", "I"]) if (holes.length && !Array.isArray(lod[k])) lod[k] = Array.from(lod[k]);
    for (const h of holes) {
      const o = lod.P.length / 3;
      for (const p of h.p) { lod.P.push(...p); lod.N.push(...h.n); lod.C.push(0.012, 0.012, 0.013); lod.F.push(PART.BAKED, 0.05, 0); }
      lod.I.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    if (holes.length) log(`  ${cfg.name} lod: seen right through in ${holes.length} places: plugged`);
  }
  // (the two cheaper ones from one closed skin round that: shell.mjs)
  const shape = unbake(lod);
  const mid = reshade(bakedLod(skin(shape, { size: 0.018, gap: 0.045 }), Math.min(BUDGET.mid, Math.round(lod.I.length / 3 * 0.5)), cfg.name + " mid", [0.01, 0.02, 0.04, 0.08, 0.15], log, SHAPE));
  const far = reshade(bakedLod(skin(shape, { size: 0.03, gap: 0.07 }), cfg.far ?? BUDGET.far, cfg.name + " far", [0.02, 0.04, 0.08, 0.15, 0.3], log, SHAPE));

  // ---- the numbers the game wants
  const r3 = x => Math.round(x * 1000) / 1000;
  const outer = box3(soupT.map(t => t.v.map(v => v.p)).flat());
  // (front left, front right, back left, back right: the order the driving pairs them in)
  wheels.sort((a, b) => (Math.abs(a.c[2] - b.c[2]) > 0.4 ? b.c[2] - a.c[2] : b.c[0] - a.c[0]));
  const spots = wheels.map(w => ({ x: r3(w.c[0]), y: r3(w.c[1]), z: r3(w.c[2]) }));
  const doorBounds = doorTris.length || rule ? box3(collect(kept, tri, near, PIECE.DOOR)) : null;
  const extras = {
    scale: Math.round(k * 1e5) / 1e5,
    size: { length: r3(outer.hi[2] - outer.lo[2]), width: r3(outer.hi[0] - outer.lo[0]), height: r3(outer.hi[1]) },
    wheels: spots,
    wheel: { radius: r3(fl.r), width: r3(fl.hi[0] - fl.lo[0]), outside: r3(fl.hi[0] - fl.c[0]), inside: r3(fl.lo[0] - fl.c[0]) },
    steer: st ? { at: st.at.map(r3), tilt: Math.round(st.tilt * 1e4) / 1e4, radius: r3(st.radius), own: true } : { ...guessSteer(box, wheels), own: false },
    door: doorBounds ? { lo: doorBounds.lo.map(r3), hi: doorBounds.hi.map(r3) } : null,
    axles: new Set(wheels.map(w => Math.round(w.c[2] * 2))).size,
    profile: profileOf(soupT, outer),
    badges,
  };
  // ---- their wheels: the front left one, by corner too, in its own frame, drawn again in rings (wheel.mjs)
  const wheelT = bakedTris(kept, tri, kept.map((p, pi) => Uint8Array.from(tri[pi].piece, x => (x === PIECE.WHEEL ? 1 : 0))), cfg);
  for (const t of wheelT) for (const v of t.v) v.p = [0, 1, 2].map(a => v.p[a] - flC[a]);
  const rolling = Object.fromEntries(["lod", "mid", "far"].map(level => [level, reshade(drawnWheel(wheelT, level), 0.6)]));
  // (are they all there: a headlamp each side of the nose, a tail lamp each side of the back?)
  for (const [name, m] of [["near", lod], ["middling", mid], ["far", far]]) for (const [what, part, end] of [["headlamp", PART.HEAD, 1], ["tail lamp", PART.TAIL, -1]]) for (const side of [1, -1]) {
    let a = 0;
    for (let t = 0; t < m.I.length; t += 3) {
      const [i, j, k] = [0, 1, 2].map(q => m.I[t + q] * 3), c = [0, 1, 2].map(q => (m.P[i + q] + m.P[j + q] + m.P[k + q]) / 3);
      if (m.F[i] !== part || c[0] * side < 0.2 || c[2] * end < cfg.length / 2 - 1.05) continue;
      a += Math.hypot(...cross([0, 1, 2].map(q => m.P[j + q] - m.P[i + q]), [0, 1, 2].map(q => m.P[k + q] - m.P[i + q]))) / 2;
    }
    if (a < 0.0015) { const text = `${cfg.name}: the ${name} traffic body has no ${what} on the ${side > 0 ? "left" : "right"} (${(a * 1e4).toFixed(0)} cm²)`; if (cfg.strict === false) log(`  ! ${text}`); else throw new Error(text); }
  }
  // (are they whole? each looked at beside the near pieces)
  for (const [name, m] of [["near", lod], ["middling", mid], ["far", far]]) log(`  the ${name} traffic body's holes: ${holesText(compareBodies(shapes, [m]))}`);
  return { doc, prims: kept, nearOut, lod, mid, far, rolling, extras, masks, paints, opaque, plainGlass: cfg.plainGlass, stats: { source, badges } };
}

/** the roof's line: the outside's highest point in each of 16 slices along the car, back to front, as shares of the highest (the classifier's: a pickup's bed, a van's flat roof) */
function profileOf(tris, outer) {
  const n = 16, top = new Array(n).fill(0), z0 = outer.lo[2], len = outer.hi[2] - outer.lo[2];
  for (const t of tris) for (const v of t.v) {
    const i = Math.min(n - 1, Math.max(0, Math.floor(((v.p[2] - z0) / len) * n)));
    top[i] = Math.max(top[i], v.p[1]);
  }
  const H = Math.max(...top);
  return top.map(h => Math.round((h / H) * 100) / 100);
}

/** the picture's square (u0 v0 u1 v1, 0–1) the faces of `p` in a box use (x0 x1 y0 y1 z0 z1) */
function uvRect(p, box) {
  if (!p.UV) return null;
  const r = [Infinity, Infinity, -Infinity, -Infinity];
  let tris = 0;
  for (let t = 0; t < p.I.length; t += 3) {
    const c = [0, 1, 2].map(a => (p.P[p.I[t] * 3 + a] + p.P[p.I[t + 1] * 3 + a] + p.P[p.I[t + 2] * 3 + a]) / 3);
    if (!inside(c, box)) continue;
    tris++;
    for (let k = 0; k < 3; k++) { const i = p.I[t + k], u = p.UV[i * 2], v = p.UV[i * 2 + 1]; r[0] = Math.min(r[0], u); r[1] = Math.min(r[1], v); r[2] = Math.max(r[2], u); r[3] = Math.max(r[3], v); }
  }
  return tris ? Object.assign(r, { tris }) : null;
}

/**
 * A mirrored model's words the right way round again: each loose piece's picture is turned back
 * across (within the piece's own part of it), along whichever of the picture's two ways runs level
 * across the piece, so a screen's text and a button's letters read as they did.
 */
function unmirror(prims) {
  for (const c of pieces(prims)) {
    const p = prims[c.prim];
    if (!p.UV) continue;
    const vs = new Set(), n = [0, 0, 0];
    for (const t of c.tris) {
      const [a, b, d] = [0, 1, 2].map(k => p.I[t + k]);
      for (const i of [a, b, d]) vs.add(i);
      const e = [0, 1, 2].map(k => p.P[b * 3 + k] - p.P[a * 3 + k]), g = [0, 1, 2].map(k => p.P[d * 3 + k] - p.P[a * 3 + k]), x = cross(e, g);
      for (let k = 0; k < 3; k++) n[k] += x[k];
    }
    // (level across the piece: square to its face and to upright; on a level face, across the car)
    const flatways = Math.hypot(n[0], n[2]) < 0.5 * Math.abs(n[1]), h = flatways ? [1, 0, 0] : norm([n[2], 0, -n[0]]);
    const m = [0, 0, 0], lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
    for (const i of vs) { m[0] += p.P[i * 3] * h[0] + p.P[i * 3 + 2] * h[2]; for (let a = 0; a < 2; a++) { const u = p.UV[i * 2 + a]; m[a + 1] += u; lo[a] = Math.min(lo[a], u); hi[a] = Math.max(hi[a], u); } }
    for (let a = 0; a < 3; a++) m[a] /= vs.size;
    const cov = [0, 0], spread = [0, 0];
    for (const i of vs) { const d = p.P[i * 3] * h[0] + p.P[i * 3 + 2] * h[2] - m[0]; for (let a = 0; a < 2; a++) { const u = p.UV[i * 2 + a] - m[a + 1]; cov[a] += d * u; spread[a] += u * u; } }
    const by = a => Math.abs(cov[a]) / Math.sqrt(spread[a] || 1e-12), a = by(0) >= by(1) ? 0 : 1;
    for (const i of vs) p.UV[i * 2 + a] = lo[a] + hi[a] - p.UV[i * 2 + a];
  }
}

const inside = (c, b) => c[0] >= b[0] && c[0] <= b[1] && c[1] >= b[2] && c[1] <= b[3] && c[2] >= b[4] && c[2] <= b[5];
/** is a loose piece part of the steering wheel a rule places (its middle within `r` of the wheel's and near its plane, and no bigger than it)? */
function atSteer(c, s) {
  const d = [0, 1, 2].map(a => (c.lo[a] + c.hi[a]) / 2 - s.at[a]), z = s.depth ?? [-0.07, 0.1], along = d[1] * Math.sin(s.tilt) - d[2] * Math.cos(s.tilt);
  const flat = Math.hypot(d[0], d[1] * Math.cos(s.tilt) + d[2] * Math.sin(s.tilt));
  return flat < s.r && along > z[0] && along < z[1] && Math.hypot(...[0, 1, 2].map(a => c.hi[a] - c.lo[a])) < s.r * 3 && [0, 2].every(a => c.hi[a] - s.at[a] < s.r * 1.1 && s.at[a] - c.lo[a] < s.r * 1.1);
}

/** is a loose piece inside one of the wheels (its middle within the wheel's circle, and about its width)? */
const atWheel = (c, wheels) => {
  const m = [0, 1, 2].map(a => (c.lo[a] + c.hi[a]) / 2);
  return wheels.some(w => Math.hypot(m[1] - w.c[1], m[2] - w.c[2]) < w.r && Math.abs(m[0] - w.c[0]) < Math.max(0.3, w.hi[0] - w.lo[0]));
};
const quadOf = (c, frontZ) => ((c.lo[0] + c.hi[0]) / 2 > 0 ? "L" : "R") + ((c.lo[2] + c.hi[2]) / 2 > frontZ - 0.6 ? "F" : "B");
function box3(pts) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of pts) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p[a]); hi[a] = Math.max(hi[a], p[a]); }
  return { lo, hi };
}
function collect(prims, tri, keep, pc) {
  const out = [];
  prims.forEach((p, pi) => { for (let t = 0; t < p.I.length; t += 3) if (tri[pi].piece[t / 3] === pc && keep[pi][t / 3]) for (let k = 0; k < 3; k++) { const i = p.I[t + k]; out.push([p.P[i * 3], p.P[i * 3 + 1], p.P[i * 3 + 2]]); } });
  return out;
}

/**
 * The materials marked see-through that aren't, on the car: their pictures' clear parts are the
 * blank space between the pieces laid out in them, and no face (or only a few wholly clear ones,
 * taken out here) uses it. Drawn as see-through they'd be cut out by the picture: far off, where a
 * picture's small copies run its pieces and the blanks together, a cabin would be full of holes.
 */
function opaqueOnes(prims) {
  const by = new Map();
  for (const p of prims) {
    if (p.flat || p.mat.alpha === "OPAQUE" || !p.mat.baseTex || !p.UV || p.mat.base[3] < 0.9) continue;
    const e = by.get(p.material) ?? by.set(p.material, { all: 0, clear: 0 }).get(p.material), out = [];
    for (let t = 0; t < p.I.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map(k => p.I[t + k]);
      let most = 0, clear = 0;
      for (const [x, y, z] of SPOTS) { const al = texel(p.mat.baseTex, x * p.UV[a * 2] + y * p.UV[b * 2] + z * p.UV[c * 2], x * p.UV[a * 2 + 1] + y * p.UV[b * 2 + 1] + z * p.UV[c * 2 + 1])[3]; most = Math.max(most, al); if (al < 0.5) clear++; }
      if (most < 0.1) continue;
      const u = [0, 1, 2].map(k => p.P[b * 3 + k] - p.P[a * 3 + k]), v = [0, 1, 2].map(k => p.P[c * 3 + k] - p.P[a * 3 + k]), area = Math.hypot(...cross(u, v));
      e.all += area; e.clear += area * clear / SPOTS.length;
      out.push(a, b, c);
    }
    p.I = Uint32Array.from(out);
  }
  return new Set([...by].filter(([, e]) => e.clear < e.all * 0.03).map(([m]) => m));
}
const SPOTS = [[0.34, 0.33, 0.33], [0.7, 0.15, 0.15], [0.15, 0.7, 0.15], [0.15, 0.15, 0.7], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5]];

/**
 * Paint that's a picture (a palette of colours, or the body's colour with stripes and a maker's
 * letters printed on it): the faces of the body's own colour, the one most of it has, made plain
 * paint of that colour (so the traffic can paint it another, and nothing's printed on it); the ones
 * a palette gives another colour are trim, and keep the picture.
 */
function plainPaint(prims, log, wanted = null, white = false) {
  const out = [], by = new Map();
  const colour = (p, t, w) => { const [a, b, c] = [0, 1, 2].map(k => p.I[t + k] * 2), x = texel(p.mat.baseTex, w[0] * p.UV[a] + w[1] * p.UV[b] + w[2] * p.UV[c], w[0] * p.UV[a + 1] + w[1] * p.UV[b + 1] + w[2] * p.UV[c + 1]); return x; };
  for (const p of prims) {
    if (p.role !== "paint" || !p.mat.baseTex || !p.UV) { out.push(p); continue; }
    (by.get(p.material) ?? by.set(p.material, []).get(p.material)).push(p);
  }
  for (const list of by.values()) {
    const area = new Map();
    for (const p of list) for (let t = 0; t < p.I.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map(k => p.I[t + k] * 3), A = Math.hypot(...cross([0, 1, 2].map(k => p.P[b + k] - p.P[a + k]), [0, 1, 2].map(k => p.P[c + k] - p.P[a + k])));
      for (const w of SPOTS.slice(0, 4)) { const x = colour(p, t, w), key = x.slice(0, 3).map(v => Math.round(v * 24)).join(","); const e = area.get(key) ?? area.set(key, [0, 0, 0, 0]).get(key); e[0] += A; for (let k = 0; k < 3; k++) e[k + 1] += A * x[k]; }
    }
    // (the one a rule names; else not black, if there's any other: a palette's black is its trim)
    const some = [...area.values()].sort((a, b) => b[0] - a[0]), off = x => Math.hypot(...[0, 1, 2].map(k => x[k + 1] / x[0] - wanted[k] / 255));
    const most = wanted ? some.filter(x => x[0] > some[0][0] * 0.02).sort((a, b) => off(a) - off(b))[0] : some.find(x => Math.max(x[1], x[2], x[3]) / x[0] > 0.18) ?? some[0], body = most.slice(1).map(x => x / most[0]);
    let painted = 0, trim = 0;
    for (const p of list) {
      const mine = [], rest = [];
      for (let t = 0; t < p.I.length; t += 3) {
        const off = SPOTS.slice(0, 4).map(w => { const x = colour(p, t, w); return Math.hypot(x[0] - body[0], x[1] - body[1], x[2] - body[2]); });
        // (all of a face another colour, and one that isn't an edge of something printed: a palette's)
        const other = Math.min(...off) > 0.12 && Math.max(...off) - Math.min(...off) < 0.05 && !printed(p, t) && !(white && Math.min(...colour(p, t, SPOTS[0]).slice(0, 3)) > 0.75);
        (other ? rest : mine).push(p.I[t], p.I[t + 1], p.I[t + 2]);
      }
      painted += mine.length / 3; trim += rest.length / 3;
      if (mine.length) out.push({ ...p, I: Uint32Array.from(mine), flat: body.map((x, k) => lin(x) * p.mat.base[k]) });
      // (its own corners: they're moved in place later)
      if (rest.length) out.push({ ...p, P: p.P.slice(), N: p.N.slice(), I: Uint32Array.from(rest), role: "auto" });
    }
    log(`  the paint's picture has ${some.slice(0, 6).map(x => `(${[1, 2, 3].map(k => Math.round(x[k] / x[0] * 255)).join(", ")})`).join(" ")}`);
    log(`  the paint's a picture: ${painted} triangles of its colour (${body.map(x => Math.round(x * 255)).join(", ")}), ${trim} others`);
  }
  return out;
}
/** does a face lie across a good part of the picture (a panel, with something printed there), not in one small patch of it (a palette's)? */
const printed = (p, t) => { const u = [0, 1, 2].map(k => p.UV[p.I[t + k] * 2]), v = [0, 1, 2].map(k => p.UV[p.I[t + k] * 2 + 1]); return Math.max(...u) - Math.min(...u) + Math.max(...v) - Math.min(...v) > 0.02; };

/** A configurator's model has its options stacked in one place (wheels, trims): of primitives with the same material, bounds and size, only the first. */
function dropDuplicates(prims, log) {
  const seen = new Map(), out = [];
  let gone = 0;
  for (const p of prims) {
    const b = boundsOf([p]);
    const key = `${p.mat.name}|${p.I.length}|${b.lo.map(x => Math.round(x * 200)).join(",")}|${b.hi.map(x => Math.round(x * 200)).join(",")}`;
    if (seen.has(key)) { gone += p.I.length / 3; continue; }
    seen.set(key, p);
    out.push(p);
  }
  if (gone) log(`  ${gone} triangles of duplicates out`);
  return out;
}

/** where the driver's eyes (and a passenger's, and the back seat's) are: from the steering wheel, or the car's size */
function eyesFor(st, box) {
  const H = box.hi[1];
  const at = st ? st.at : [0.4, H * 0.62, box.hi[2] * 0.12];
  const y = at[1] + 0.3, z = at[2] - 0.55;
  return [[at[0], y, z], [-at[0], y, z], [at[0], y - 0.02, z - 0.95], [-at[0], y - 0.02, z - 0.95]];
}

/** a steering wheel where none was found: where a driver's is, for the car's size (one is drawn there) */
function guessSteer(box, wheels) {
  const H = box.hi[1], fz = Math.max(...wheels.map(w => w.c[2]));
  const r3 = x => Math.round(x * 1000) / 1000;
  return { at: [r3(Math.min(0.42, (box.hi[0] - box.lo[0]) * 0.21)), r3(Math.max(0.85, Math.min(1.35, H * 0.62))), r3(fz - 1.0)], tilt: 0.42, radius: 0.185 };
}

/** The steering wheel's frame: its middle, the column's tilt and the rim's radius; and a function moving a point into the frame (rim in x-y, +z towards the driver). */
function steerOf(prims, tri, cfg, found) {
  const pts = collect(prims, tri, prims.map(p => new Uint8Array(p.I.length / 3).fill(1)), PIECE.STEER);
  const b = box3(pts);
  let centre = cfg.steer?.centre ?? (cfg.steer?.at && !cfg.role ? cfg.steer.at : null) ?? (found?.at ?? [(b.lo[0] + b.hi[0]) / 2, (b.lo[1] + b.hi[1]) / 2, (b.lo[2] + b.hi[2]) / 2]);
  let tilt = cfg.steer?.tilt;
  if (tilt === undefined && found) tilt = Math.atan2(found.normal[1], -found.normal[2]);
  if (tilt === undefined) {
    const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (const q of pts) for (let a = 0; a < 3; a++) for (let c = 0; c < 3; c++) C[a][c] += (q[a] - centre[a]) * (q[c] - centre[c]);
    const { vals, vecs } = eigen(C);
    const m = [0, 1, 2].sort((x, y) => vals[x] - vals[y])[0];
    const e = [vecs[0][m], vecs[1][m], vecs[2][m]], s = e[2] > 0 ? -1 : 1;
    tilt = Math.atan2(e[1] * s, -e[2] * s);
  }
  const axis = [0, Math.sin(tilt), -Math.cos(tilt)];
  const ds = pts.map(q => { const d = [q[0] - centre[0], q[1] - centre[1], q[2] - centre[2]], al = d[0] * axis[0] + d[1] * axis[1] + d[2] * axis[2]; return Math.hypot(d[0] - axis[0] * al, d[1] - axis[1] * al, d[2] - axis[2] * al); }).sort((x, y) => x - y);
  // (the rim's outside, less half its thickness)
  const radius = ds[Math.floor(ds.length * 0.985)] - (cfg.steer?.tube ?? 0.016);
  const zf = axis, xf = [1, 0, 0], yf = [zf[1] * xf[2] - zf[2] * xf[1], zf[2] * xf[0] - zf[0] * xf[2], zf[0] * xf[1] - zf[1] * xf[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  // (a wheel modelled too big: `scale`)
  const by = cfg.steer?.scale ?? 1;
  return {
    at: centre, tilt, radius: radius * by,
    toFrame: (q, nrm = false) => { const d = nrm ? q : [0, 1, 2].map(a => (q[a] - centre[a]) * by); return [dot(d, xf), dot(d, yf), dot(d, zf)]; },
  };
}

/** The near pieces' primitives: the kept triangles of each piece, by material and (for lamps, glass, paint) role; corners moved into the piece's frame. */
function nearGroups(prims, tri, keep, frames) {
  // (one group for each piece, material and kind of face: the model's many primitives of a material
  // drawn as one, so a car is a few dozen draw calls, not hundreds)
  const groups = new Map(), matIds = new Map();
  prims.forEach((p, pi) => {
    const T = tri[pi];
    let mid = matIds.get(p.material);
    if (mid === undefined) matIds.set(p.material, mid = matIds.size);
    for (let t = 0; t < p.I.length; t += 3) {
      const pc = T.piece[t / 3];
      if (!keep[pi][t / 3] || pc === PIECE.DROP || pc === PIECE.WHEELS) continue;
      const role = T.role[t / 3];
      const kind = LAMPS[role] ? `lamp:${LAMPS[role]}` : LOOKS[role]?.part === PART.GLASS || role === "lens" && p.mat.alpha === "BLEND" ? "glass" : role === "paint" ? "paint" : "";
      const rubber = role === "sidewall", flat = rubber ? RUBBER : p.flat, key = `${pc}|${mid}|${kind}|${rubber ? "rubber" : flat ? `flat ${flat.map(x => x.toFixed(4))}` : ""}`;
      let g = groups.get(key);
      if (!g) groups.set(key, g = { piece: pc, prim: p, kind, flat, rubber, I: [] });
      g.I.push(pi, p.I[t], pi, p.I[t + 1], pi, p.I[t + 2]);
    }
  });
  const out = [];
  for (const g of groups.values()) {
    const map = new Map(), P = [], N = [], UV = [], I = [];
    const frame = frames[g.piece];
    let hasUV = false;
    for (let k = 0; k < g.I.length; k += 2) {
      const p = prims[g.I[k]], i = g.I[k + 1], key = g.I[k] * 16777216 + i;
      let j = map.get(key);
      if (j === undefined) {
        j = P.length / 3;
        map.set(key, j);
        let q = [p.P[i * 3], p.P[i * 3 + 1], p.P[i * 3 + 2]], nn = [p.N[i * 3], p.N[i * 3 + 1], p.N[i * 3 + 2]];
        if (frame) { q = frame(q); if (g.piece === PIECE.STEER) nn = frame(nn, true); }
        P.push(...q); N.push(...nn);
        if (p.UV) { UV.push(p.UV[i * 2], p.UV[i * 2 + 1]); hasUV = true; } else UV.push(0, 0);
      }
      I.push(j);
    }
    const p = g.prim;
    out.push({ piece: g.piece, material: p.material, mat: p.mat, kind: g.kind, flat: g.flat, rubber: g.rubber, P: Float32Array.from(P), N: Float32Array.from(N), UV: hasUV ? Float32Array.from(UV) : null, I: Uint32Array.from(I) });
  }
  return out;
}

/** a group's normals and picture coordinates, five numbers a corner: what the simplifier keeps in line besides the shape */
function attributes(g) {
  const nv = g.P.length / 3, A = new Float32Array(nv * 5);
  for (let i = 0; i < nv; i++) { A[i * 5] = g.N[i * 3]; A[i * 5 + 1] = g.N[i * 3 + 1]; A[i * 5 + 2] = g.N[i * 3 + 2]; A[i * 5 + 3] = g.UV ? g.UV[i * 2] : 0; A[i * 5 + 4] = g.UV ? g.UV[i * 2 + 1] : 0; }
  return A;
}

/**
 * Simplify a near piece's groups together to about `target` triangles, keeping the pictures' seams and
 * the shading: every group as far off its own shape as every other, whatever that is for the target
 * (a flat panel made of thousands of faces gives up most of them, a grille's slats few), but the paint
 * (`paint`: big smooth panels, where a few faces show as dents) and what's round the driver (`cabin`,
 * where `inCabin` says) only that share of it.
 */
export function simplifyNear(list, target, { paint = 1, cabin = 1, inCabin = null } = {}) {
  const total = list.reduce((a, g) => a + g.I.length / 3, 0);
  if (total <= target) return list.map(g => ({ ...g }));
  // (corners at the same place with the same shading and picture, joined: a model exported face by face can't be simplified otherwise)
  let out = list.map(weld);
  if (cabin !== 1 && inCabin) out = out.flatMap(g => (g.kind === "paint" || g.kind === "glass" ? [g] : split(g, inCabin).map((q, i) => ({ ...q, cab: i === 0 })).filter(q => q.I.length)));
  // (a corner's shading a whole turn off counts as 15 mm out of place (as 4 cm on what mirrors the sky: paint, glass, chrome), a picture slid right across as a metre: the simplifier wants them as shares of the group's size)
  const gloss = g => g.kind === "paint" || g.kind === "glass" || (g.mat?.rough ?? 1) < 0.3 && g.mat.metal > 0.65 && !g.flat && !g.rubber;
  const kept = out.map(g => ({ g, A: attributes(g), size: Math.max(1e-3, MeshoptSimplifier.getScale(g.P, 3)), share: gloss(g) ? paint : g.cab ? cabin : 1 }));
  const at = (off, flags = []) => kept.map(({ g, A, size, share }) => (g.I.length < 36 ? g.I : MeshoptSimplifier.simplifyWithAttributes(g.I, g.P, 3, A, 5, (gloss(g) ? [0.04, 0.04, 0.04, 1, 1] : [0.015, 0.015, 0.015, 1, 1]).map(w => w / size), null, 0, off * share, ["ErrorAbsolute", ...flags])[0]));
  const count = l => l.reduce((a, I) => a + I.length / 3, 0);
  let best = null;
  for (const flags of [[], ["Permissive"]]) {
    // (how far off, m: halved in on; past 6 cm, faces joined across their hard edges and the pictures' seams instead)
    let lo = Math.log(1e-4), hi = Math.log(0.06), most = at(0.06, flags);
    best = most;
    if (count(most) > target) continue;
    for (let k = 0; k < 9; k++) { const mid = (lo + hi) / 2, its = at(Math.exp(mid), flags); if (count(its) > target) lo = mid; else { hi = mid; best = its; } }
    break;
  }
  out = out.map((g, i) => ({ ...g, I: best[i] }));
  // (a model that won't simplify so (a CAD model's thousands of loose pieces): what's still far over, by the sloppy simplifier)
  const left = out.reduce((a, g) => a + g.I.length / 3, 0);
  if (left > target * 1.12) {
    const ratio = target / left;
    out = out.map(g => {
      const n = g.I.length / 3;
      if (n < 200) return g;
      const [idx] = MeshoptSimplifier.simplifySloppy(g.I, g.P, 3, null, Math.max(60, Math.round(n * ratio)) * 3, 0.02);
      return idx.length ? { ...g, I: idx } : g;
    });
  }
  return out.map(g => (gloss(g) ? smoothed(compact(g)) : compact(g)));
}

/**
 * Paint's shading where it no longer goes with its faces (a corner kept from a fold, left in the middle
 * of a door that's now a few big faces): worked out again there from the faces round it that turn
 * little from each other.
 */
function smoothed(g) {
  const nt = g.I.length / 3, face = new Float32Array(nt * 3), at = new Map(), of = [];
  for (let t = 0; t < nt; t++) {
    const [a, b, c] = [0, 1, 2].map(k => g.I[t * 3 + k] * 3), P = g.P;
    face.set(cross([P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]]), t * 3);
    for (const i of [a, b, c]) { const key = `${Math.round(P[i] * 1e4)},${Math.round(P[i + 1] * 1e4)},${Math.round(P[i + 2] * 1e4)}`; const l = at.get(key) ?? at.set(key, []).get(key); l.push(t); of.push(l); }
  }
  // (some models' faces are wound the other way from their shading: which way each face's goes, by its corners, or where they don't agree by the whole group's)
  const side = new Float32Array(nt);
  let most = 0;
  for (let t = 0; t < nt; t++) {
    const u = norm([face[t * 3], face[t * 3 + 1], face[t * 3 + 2]]);
    let s = 0;
    for (let k = 0; k < 3; k++) { const i = g.I[t * 3 + k] * 3; s += (u[0] * g.N[i] + u[1] * g.N[i + 1] + u[2] * g.N[i + 2]) / (Math.hypot(g.N[i], g.N[i + 1], g.N[i + 2]) || 1); }
    side[t] = Number.isFinite(s) ? s : 0;
    most += side[t] * Math.hypot(face[t * 3], face[t * 3 + 1], face[t * 3 + 2]);
  }
  const P = [], N = [], UV = [], I = [], seen = new Map();
  for (let t = 0; t < nt; t++) {
    const big = Math.hypot(face[t * 3], face[t * 3 + 1], face[t * 3 + 2]) > 8e-4, way = Math.sign(Math.abs(side[t]) > 1.5 ? side[t] : most) || 1;
    const u = norm([face[t * 3], face[t * 3 + 1], face[t * 3 + 2]]);
    for (let k = 0; k < 3; k++) {
      const i = g.I[t * 3 + k], n = [0, 0, 0], was = [g.N[i * 3], g.N[i * 3 + 1], g.N[i * 3 + 2]], l = Math.hypot(...was) || 1;
      for (const s of of[t * 3 + k]) { const v = norm([face[s * 3], face[s * 3 + 1], face[s * 3 + 2]]); if (v[0] * u[0] + v[1] * u[1] + v[2] * u[2] >= 0.94) for (let a = 0; a < 3; a++) n[a] += face[s * 3 + a]; }
      // (a corner's own shading, as long as it's within twenty degrees of the face it shades; a sliver's whatever it is)
      let q = norm(n).map(x => x * way);
      const d = (u[0] * was[0] + u[1] * was[1] + u[2] * was[2]) / l * way;
      if (d > 0.94 || !Number.isFinite(d) || !Number.isFinite(q[0]) || !big && Math.abs(side[t]) <= 1.5) q = was;
      const key = `${i}|${q === was ? "" : q.map(x => Math.round(x * 40)).join(",")}`;
      let j = seen.get(key);
      if (j === undefined) { seen.set(key, j = P.length / 3); P.push(g.P[i * 3], g.P[i * 3 + 1], g.P[i * 3 + 2]); N.push(...q); if (g.UV) UV.push(g.UV[i * 2], g.UV[i * 2 + 1]); }
      I.push(j);
    }
  }
  return { ...g, P: Float32Array.from(P), N: Float32Array.from(N), UV: g.UV ? Float32Array.from(UV) : null, I: Uint32Array.from(I) };
}

/** a group's corners that are the same (place, shading, picture: to a tenth of a millimetre, a degree, a texel) made one */
function weld(g) {
  const key = new Map(), n = g.P.length / 3, map = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(g.P[i * 3] * 1e4)},${Math.round(g.P[i * 3 + 1] * 1e4)},${Math.round(g.P[i * 3 + 2] * 1e4)},${Math.round(g.N[i * 3] * 60)},${Math.round(g.N[i * 3 + 1] * 60)},${Math.round(g.N[i * 3 + 2] * 60)}${g.UV ? `,${Math.round(g.UV[i * 2] * 4096)},${Math.round(g.UV[i * 2 + 1] * 4096)}` : ""}`;
    let j = key.get(k);
    if (j === undefined) key.set(k, j = i);
    map[i] = j;
  }
  if (key.size === n) return g;
  return compact({ ...g, I: g.I.map(i => map[i]) });
}

/** what's round the driver, by where it is: the dashboard, the front seats and doors, the roof over them */
function cabinOf(car) {
  const w = Math.max(...car.wheels.map(q => Math.abs(q.x))) + car.wheel.width / 2 - 0.08, at = car.steer.at[2];
  return (x, y, z) => Math.abs(x) < w && y > 0.45 && y < car.size.height - 0.02 && z > at - 1.15 && z < at + 0.9;
}

/** a group's loose pieces whose middles are in a place (`where`: x, y, z → whether), and the rest of them */
function split(g, where) {
  const at = new Map(), parent = [], root = i => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; }, id = new Uint32Array(g.P.length / 3);
  for (let i = 0; i < id.length; i++) {
    const k = `${Math.round(g.P[i * 3] * 5e3)},${Math.round(g.P[i * 3 + 1] * 5e3)},${Math.round(g.P[i * 3 + 2] * 5e3)}`;
    let j = at.get(k);
    if (j === undefined) { at.set(k, j = parent.length); parent.push(j); }
    id[i] = j;
  }
  for (let t = 0; t < g.I.length; t += 3) { const a = root(id[g.I[t]]); parent[root(id[g.I[t + 1]])] = a; parent[root(id[g.I[t + 2]])] = a; }
  const box = new Map();
  for (const i of g.I) { const r = root(id[i]), b = box.get(r) ?? box.set(r, [9, 9, 9, -9, -9, -9]).get(r); for (let a = 0; a < 3; a++) { b[a] = Math.min(b[a], g.P[i * 3 + a]); b[a + 3] = Math.max(b[a + 3], g.P[i * 3 + a]); } }
  const its = [], others = [];
  for (let t = 0; t < g.I.length; t += 3) { const b = box.get(root(id[g.I[t]])); (where((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2) ? its : others).push(g.I[t], g.I[t + 1], g.I[t + 2]); }
  return [its, others].map(I => compact({ ...g, I: Uint32Array.from(I) }));
}

/** a group with only the corners its faces use */
function compact(g) {
  const map = new Int32Array(g.P.length / 3).fill(-1), P = [], N = [], UV = [], I = new Uint32Array(g.I.length);
  for (let k = 0; k < g.I.length; k++) {
    const i = g.I[k];
    if (map[i] < 0) {
      map[i] = P.length / 3;
      P.push(g.P[i * 3], g.P[i * 3 + 1], g.P[i * 3 + 2]); N.push(g.N[i * 3], g.N[i * 3 + 1], g.N[i * 3 + 2]);
      if (g.UV) UV.push(g.UV[i * 2], g.UV[i * 2 + 1]);
    }
    I[k] = map[i];
  }
  return { ...g, P: Float32Array.from(P), N: Float32Array.from(N), UV: g.UV ? Float32Array.from(UV) : null, I };
}

/** The kept outside's triangles, coloured by corner as the traffic's car material wants them. */
function bakedTris(prims, tri, keep, cfg) {
  const T = [];
  prims.forEach((p, pi) => {
    // (`farFlat`: [match, colour, box]: what its picture says little of by corner: a grille's mesh; only what's in the box, if there's one)
    const R = tri[pi], flats = (cfg.farFlat ?? []).filter(([re]) => re.test(tagOf(p))).map(([, c, box]) => ({ c: c.map(x => lin(x / 255)), box }));
    const flatAt = t => flats.find(f => !f.box || [0, 1, 2].every(a => { const m = (p.P[p.I[t] * 3 + a] + p.P[p.I[t + 1] * 3 + a] + p.P[p.I[t + 2] * 3 + a]) / 3; return m >= f.box[a * 2] && m <= f.box[a * 2 + 1]; }))?.c;
    for (let t = 0; t < p.I.length; t += 3) {
      if (!keep[pi][t / 3]) continue;
      const far = flatAt(t), role = far && !LAMPS[R.role[t / 3]] ? "auto" : R.role[t / 3], look = LOOKS[role] ?? LOOKS.auto;
      const corner = i => {
        let col;
        if (far) col = far;
        else if (p.flat && look.color !== "lamp" && look.color[0] !== "#") col = cfg.tint?.[role] ? cfg.tint[role](p.flat) : p.flat;
        else if (look.color === "sample" || look.color === "base" || look.color === "lamp") {
          const f = p.mat.base;
          let s = [1, 1, 1];
          if (look.color !== "base" && p.mat.baseTex && p.UV) { const x = texel(p.mat.baseTex, p.UV[i * 2], p.UV[i * 2 + 1]); s = [lin(x[0]), lin(x[1]), lin(x[2])]; }
          col = [f[0] * s[0], f[1] * s[1], f[2] * s[2]];
          // (metallic paint near is what it mirrors, darker and bluer than its colour in the sun)
          if (role === "paint") { const m = p.mat.metal * (p.mat.mrTex && p.UV ? texel(p.mat.mrTex, p.UV[i * 2], p.UV[i * 2 + 1])[2] : 1); col = col.map((x, k) => x * (1 - m * [0.5, 0.45, 0.38][k])); }
          if (look.color === "lamp") { const g = lum(col), to = Math.max(0.1, Math.min(0.42, g)); col = g > 0.01 ? col.map(x => (x * 0.3 + g * 0.7) * to / g) : [to, to, to]; }
          if (cfg.tint?.[role]) col = cfg.tint[role](col);
        } else col = hex((cfg.colors && cfg.colors[role]) || look.color);
        return { p: [p.P[i * 3], p.P[i * 3 + 1], p.P[i * 3 + 2]], n: [p.N[i * 3], p.N[i * 3 + 1], p.N[i * 3 + 2]], col };
      };
      T.push({ part: look.part, gloss: look.gloss ?? 0, glow: look.glow ?? 0, v: [corner(p.I[t]), corner(p.I[t + 1]), corner(p.I[t + 2])] });
    }
  });
  return T;
}

/** how much each counts in simplifying a skin: its shading and colours less than close by (its shading's worked out again after), its shape and what each face is the most */
const SHAPE = [0.5, 0.5, 0.5, 0.6, 0.6, 0.6, 4];

/** a lamp face's lamp: its kind, its side and its end ("" for a face that's no lamp) */
const lampKey = (part, P, I, t) => {
  if (part < PART.HEAD || part > PART.IND_R) return "";
  const x = P[I[t] * 3] + P[I[t + 1] * 3] + P[I[t + 2] * 3], z = P[I[t] * 3 + 2] + P[I[t + 1] * 3 + 2] + P[I[t + 2] * 3 + 2];
  return `${Object.keys(PART).find(k => PART[k] === part)} ${Math.abs(x) < 0.6 ? "middle" : x > 0 ? "left" : "right"} ${z > 0 ? "front" : "back"}`;
};
/** how much of each lamp a body has, m² */
function lampAreas({ P, F, I }) {
  const out = new Map();
  for (let t = 0; t < I.length; t += 3) {
    const key = lampKey(F[I[t] * 3], P, I, t);
    if (!key) continue;
    const [a, b, c] = [0, 1, 2].map(k => I[t + k] * 3), u = [0, 1, 2].map(k => P[b + k] - P[a + k]), v = [0, 1, 2].map(k => P[c + k] - P[a + k]);
    out.set(key, (out.get(key) ?? 0) + Math.hypot(...cross(u, v)) / 2);
  }
  return out;
}

/** a simplified body as coloured triangles again */
function unbake(m) {
  const out = [];
  for (let t = 0; t < m.I.length; t += 3) {
    const v = [0, 1, 2].map(k => { const i = m.I[t + k]; return { p: m.P.slice(i * 3, i * 3 + 3), n: m.N.slice(i * 3, i * 3 + 3), col: m.C.slice(i * 3, i * 3 + 3) }; }), i0 = m.I[t] * 3;
    out.push({ v, part: m.F[i0], gloss: m.F[i0 + 1], glow: m.F[i0 + 2] });
  }
  return out;
}

/** a ribbon (its picture's u 0 … 1 across it, the line at 0.5) made `to` times as wide about its line */
function thinned(p, to) {
  const at = i => `${Math.round(p.P[i * 3] * 5000)},${Math.round(p.P[i * 3 + 1] * 5000)},${Math.round(p.P[i * 3 + 2] * 5000)}`, line = new Map();
  for (let t = 0; t < p.I.length; t += 3) for (let k = 0; k < 3; k++) for (const [a, b] of [[p.I[t + k], p.I[t + (k + 1) % 3]], [p.I[t + (k + 1) % 3], p.I[t + k]]]) {
    if (Math.abs(p.UV[a * 2] - 0.5) > 0.4 && Math.abs(p.UV[b * 2] - 0.5) < 0.1 && Math.abs(p.UV[a * 2 + 1] - p.UV[b * 2 + 1]) < 0.1) line.set(at(a), [p.P[b * 3], p.P[b * 3 + 1], p.P[b * 3 + 2]]);
  }
  const P = p.P.slice();
  for (let i = 0; i < P.length / 3; i++) if (Math.abs(p.UV[i * 2] - 0.5) > 0.4) { const m = line.get(at(i)); if (m) for (let k = 0; k < 3; k++) P[i * 3 + k] = m[k] + (p.P[i * 3 + k] - m[k]) * to; }
  p.P = P;
}

/** the far level: the careful simplifier first; what's left over by a sloppy pass on the paint, the glass and the rest apart */
function bakedLod(tris, target, label, errors, log, weights, near) {
  // (as carefully as will do: each error in turn until it's within its budget; then a sloppy pass on what's left)
  // (an error that takes it far under (loose pieces pruned whole): the one before, brought down by the sloppy pass)
  const mesh = indexed(tris);
  const go = lock => {
    let first;
    for (const error of errors) {
      const m = simplifyBaked(mesh, target, label + (error === errors[0] ? "" : ` (error ${error})`), { prune: true, error, weights, lock }, log);
      const n = m.I.length / 3;
      if (n <= target * 1.1 && (n >= target * 0.75 || !first)) return { done: m };
      if (n <= target * 1.1) break;
      first = m;
    }
    return { first };
  };
  let { done, first } = go(null);
  if (done && weights) {
    // (a small lamp worn away: again, its corners held where they are)
    const was = lampAreas({ P: mesh.pos, F: mesh.F, I: mesh.I }), now = lampAreas(done), worn = new Set([...was].filter(([k, x]) => x > 5e-4 && (now.get(k) ?? 0) < x * 0.5).map(([k]) => k));
    if (worn.size) {
      // (a big one's by a third of its corners: all of them would be most of what there is to spend)
      const lock = new Uint8Array(mesh.pos.length / 3), its = new Map();
      for (let t = 0; t < mesh.I.length; t += 3) { const key = lampKey(mesh.F[mesh.I[t] * 3], mesh.pos, mesh.I, t); if (worn.has(key)) for (let k = 0; k < 3; k++) (its.get(key) ?? its.set(key, new Set()).get(key)).add(mesh.I[t + k]); }
      for (const set of its.values()) { let n = 0; for (const i of set) if (set.size < 40 || n++ % 3 === 0) lock[i] = 1; }
      log(`  ${label}: kept whole: ${[...worn].join(", ")}`);
      ({ done, first } = go(lock));
    }
  }
  if (done && near) {
    // (seen through, beside the near pieces: what's dark behind a grille's bars hardly shows from outside, and was left out)
    const r = compareBodies(near, [done]), put = Object.keys(r).filter(v => r[v].hole > WORN).map(v => `${v} ${backing(done, near, v)}`);
    if (put.length) log(`  ${label}: seen through from the ${put.join(", ")}: dark sheets behind`);
  }
  if (done) return done;
  const back = unbake(first);
  const groups = [t => t.part === PART.PAINT, t => t.part === PART.GLASS, t => t.part !== PART.PAINT && t.part !== PART.GLASS];
  const out = { P: [], N: [], C: [], F: [], I: [] };
  for (const g of groups) {
    const these = back.filter(g);
    if (!these.length) continue;
    const share = Math.max(12, Math.round(target * these.length / back.length));
    const m = simplifyBaked(these, share, label + " part", { sloppy: 0.03 }, () => {});
    const base = out.P.length / 3;
    out.P.push(...m.P); out.N.push(...m.N); out.C.push(...m.C); out.F.push(...m.F); out.I.push(...m.I.map(i => i + base));
  }
  log(`  ${label}: ${out.I.length / 3} triangles`);
  return unmix(out);
}

/** the share of a traffic body, from any one side, missing beside the near pieces that says it's seen through */
const WORN = 0.055;

/**
 * Dark sheets in a traffic body's holes from one side (compare.mjs), each as deep in as the near
 * pieces' furthest face round there: only where the body stands all round (a hole at its outline is
 * a piece gone, and a sheet there would hang in the air). Returns how many.
 */
function backing(m, near, view) {
  const h = holesFrom(near, [m], view), { axis, from, u, v } = VIEWS[view], end = from > 0 ? h.box.hi[axis] : h.box.lo[axis], dark = hex("#121315");
  let put = 0;
  for (let j = 1; j < h.nv - 1; j++) for (let i = 1; i < h.nu - 1; i++) {
    const k = j * h.nu + i;
    if (!h.far[k]) continue;
    let round = 0;
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) if ((x || y) && h.has[k + y * h.nu + x]) round++;
    if (round < 6) continue;
    const c = [0, 0, 0], q = (du, dv) => { c[u] = h.box.lo[u] + (i + 0.5 + du) * h.step; c[v] = h.box.lo[v] + (j + 0.5 + dv) * h.step; c[axis] = end - from * (h.far[k] + 0.02); return [...c]; };
    const o = m.P.length / 3, n = [0, 0, 0], corners = [q(-0.5, -0.5), q(0.5, -0.5), q(0.5, 0.5), q(-0.5, 0.5)];
    n[axis] = from;
    for (const p of corners) { m.P.push(...p); m.N.push(...n); m.C.push(...dark); m.F.push(PART.BAKED, 0.05, 0); }
    // (turned towards the looker)
    const g = cross([0, 1, 2].map(a => corners[1][a] - corners[0][a]), [0, 1, 2].map(a => corners[2][a] - corners[0][a]));
    if (g[axis] * from > 0) m.I.push(o, o + 1, o + 2, o, o + 2, o + 3); else m.I.push(o, o + 2, o + 1, o, o + 3, o + 2);
    put++;
  }
  return put;
}

/** a body whose faces each have corners of one kind (the sloppy simplifier joins across kinds: a corner of another kind copied as this one's) */
function unmix(m) {
  for (let t = 0; t < m.I.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map(k => m.F[m.I[t + k] * 3]);
    if (a === b && b === c) continue;
    const like = m.I[t + (b === c ? 1 : 0)];
    for (let k = 0; k < 3; k++) {
      const i = m.I[t + k];
      if (m.F[i * 3] === m.F[like * 3]) continue;
      m.I[t + k] = m.P.length / 3;
      for (let q = 0; q < 3; q++) { m.P.push(m.P[i * 3 + q]); m.N.push(m.N[i * 3 + q]); m.C.push(m.C[like * 3 + q]); m.F.push(m.F[like * 3 + q]); }
    }
  }
  return m;
}

/**
 * A much simplified body's shading worked out again from the faces it's left with: at each corner
 * the faces round it that turn less than `crease` from this one, the bigger ones counting more (the
 * model's own shading, taken from a few of its corners, leaves dark and light blotches on a door
 * that's now a few big faces).
 */
export function reshade(m, crease = 0.72) {
  const nt = m.I.length / 3, face = new Float32Array(nt * 3), at = new Map(), id = [];
  for (let t = 0; t < nt; t++) {
    const [a, b, c] = [0, 1, 2].map(k => m.I[t * 3 + k] * 3), P = m.P;
    face.set(cross([P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]]), t * 3);
    for (const i of [a, b, c]) {
      const key = `${Math.round(P[i] * 1e4)},${Math.round(P[i + 1] * 1e4)},${Math.round(P[i + 2] * 1e4)}`;
      let l = at.get(key);
      if (!l) at.set(key, l = []);
      l.push(t); id.push(l);
    }
  }
  const out = { P: [], N: [], C: [], F: [], I: [] }, seen = new Map();
  const unit = t => norm([face[t * 3], face[t * 3 + 1], face[t * 3 + 2]]);
  for (let t = 0; t < nt; t++) {
    const u = unit(t);
    for (let k = 0; k < 3; k++) {
      const i = m.I[t * 3 + k], n = [0, 0, 0];
      for (const s of id[t * 3 + k]) { const v = unit(s); if (v[0] * u[0] + v[1] * u[1] + v[2] * u[2] >= crease) for (let a = 0; a < 3; a++) n[a] += face[s * 3 + a]; }
      const q = norm(n), key = `${i}|${q.map(x => Math.round(x * 40)).join(",")}`;
      let j = seen.get(key);
      if (j === undefined) {
        seen.set(key, j = out.P.length / 3);
        out.P.push(m.P[i * 3], m.P[i * 3 + 1], m.P[i * 3 + 2]); out.N.push(...q); out.C.push(m.C[i * 3], m.C[i * 3 + 1], m.C[i * 3 + 2]); out.F.push(m.F[i * 3], m.F[i * 3 + 1], m.F[i * 3 + 2]);
      }
      out.I.push(j);
    }
  }
  return out;
}

/** Coloured triangles as an indexed mesh, the corners that are the same (place, shading, colour, kind) made one. */
function indexed(tris) {
  const map = new Map(), P = [], A = [], F = [], I = [], kinds = new Map();
  const q = (x, s) => Math.round(x * s);
  for (const t of tris) {
    const kk = `${t.part},${t.gloss},${t.glow}`;
    let kind = kinds.get(kk);
    if (kind === undefined) kinds.set(kk, kind = kinds.size);
    for (const v of t.v) {
      // (two whole numbers, not one long string: there are a million and more of these)
      const place = (q(v.p[0] + 8, 1e4) * 262144 + q(v.p[1] + 1, 1e4)) * 65536 + ((q(v.n[0], 15) + 15) * 32 + q(v.n[1], 15) + 15) * 64 + kind;
      const rest = (q(v.p[2] + 8, 1e4) * 32 + q(v.n[2], 15) + 15) * 262144 + (q(v.col[0], 63) * 64 + q(v.col[1], 63)) * 64 + q(v.col[2], 63);
      let m = map.get(place);
      if (!m) map.set(place, m = []);
      let i = -1;
      for (let k = 0; k < m.length; k += 2) if (m[k] === rest) { i = m[k + 1]; break; }
      if (i < 0) {
        i = P.length / 3;
        m.push(rest, i);
        P.push(v.p[0], v.p[1], v.p[2]);
        A.push(v.n[0] * 0.5, v.n[1] * 0.5, v.n[2] * 0.5, v.col[0], v.col[1], v.col[2], t.part === PART.GLASS ? 3 : t.part * 0.2);
        F.push(t.part, t.gloss, t.glow);
      }
      I.push(i);
    }
  }
  return { pos: Float32Array.from(P), attrs: Float32Array.from(A), F, I: Uint32Array.from(I) };
}

/** Coloured triangles (or a mesh `indexed` made of them) simplified to about `target` triangles. */
export function simplifyBaked(tris, target, label, o = {}, log = console.log) {
  const { pos, attrs, F, I } = Array.isArray(tris) ? indexed(tris) : tris;
  let idx = I;
  const before = idx.length / 3;
  if (before > target) {
    const flags = [...(o.prune ? ["Prune"] : [])], weights = o.weights ?? [1, 1, 1, 1.5, 1.5, 1.5, 4];
    if (o.sloppy) idx = MeshoptSimplifier.simplifySloppy(idx, pos, 3, null, target * 3, o.sloppy)[0];
    else idx = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, attrs, 7, weights, o.lock ?? null, target * 3, o.error ?? 0.2, flags)[0];
  }
  const remap = new Map(), pp = [], nn = [], cc = [], ff = [], ii = [];
  for (const i of idx) {
    let j = remap.get(i);
    if (j === undefined) {
      j = pp.length / 3;
      remap.set(i, j);
      pp.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      nn.push(attrs[i * 7] * 2, attrs[i * 7 + 1] * 2, attrs[i * 7 + 2] * 2);
      cc.push(attrs[i * 7 + 3], attrs[i * 7 + 4], attrs[i * 7 + 5]);
      ff.push(F[i * 3], F[i * 3 + 1], F[i * 3 + 2]);
    }
    ii.push(j);
  }
  log(`  ${label}: ${before} → ${ii.length / 3} triangles`);
  return { P: pp, N: nn, C: cc, F: ff, I: ii };
}

// ---- writing -------------------------------------------------------------------------------------

/**
 * Write a built car: the model's document with its old scene cleared and the pieces put in (the
 * near ones at `budget`'s triangles with their materials, the traffic's three by corner), every name
 * made plain (no maker's name in the file), the glass made see-through, the textures at most `tex`
 * px (WebP), meshopt-compressed. Returns the file's bytes and each piece's triangles.
 */
export async function writeCar(built, { budget = BUDGET.near, tex = 2048, extras = {}, part = "all", pack = null } = {}) {
  const doc = cloneDocument(built.doc);
  const root = doc.getRoot();
  // (the clone's materials, by the original's place in the list)
  const srcMats = built.doc.getRoot().listMaterials(), mats = root.listMaterials();
  const matOf = m => mats[srcMats.indexOf(m)];
  for (const s of root.listScenes()) s.dispose();
  for (const n of root.listNodes()) n.dispose();
  for (const m of root.listMeshes()) m.dispose();
  const buffer = root.listBuffers()[0] ?? doc.createBuffer();
  const scene = doc.createScene("car");
  root.setDefaultScene(scene);
  const variants = new Map();
  const matFor = (g) => {
    const base = g.material ? matOf(g.material) : null;
    const key = `${mats.indexOf(base)}|${g.kind}|${g.rubber ? "rubber" : g.flat ? `flat ${g.flat.map(x => x.toFixed(4))}` : ""}`;
    let m = variants.get(key);
    if (m) return m;
    m = base ? (g.kind || g.flat ? base.clone() : base) : doc.createMaterial("plain").setBaseColorFactor([0.5, 0.5, 0.5, 1]);
    const ex = { ...(m.getExtras() ?? {}) };
    if (g.kind === "glass") {
      // (glass: see-through, glossy, tinted as the model's is; no transmission pass)
      const c = m.getBaseColorFactor();
      // (`plainGlass`: one whose picture is clear all over but for its maker's name)
      if (built.plainGlass?.test(g.material?.getName() ?? "")) m.setBaseColorTexture(null);
      m.setAlphaMode("BLEND").setBaseColorFactor([Math.min(c[0], 0.35) * 0.4, Math.min(c[1], 0.35) * 0.4, Math.min(c[2], 0.35) * 0.4, 0.32]).setRoughnessFactor(0.05).setMetallicFactor(0.1);
      m.setExtension("KHR_materials_transmission", null);
      m.setExtension("KHR_materials_volume", null);
      ex.role = "glass";
    }
    if (g.flat) m.setBaseColorTexture(null).setNormalTexture(null).setBaseColorFactor([...g.flat, 1]).setAlphaMode("OPAQUE");
    // (a colour given to what was drawn as metal: leather or plastic, no mirror)
    if (g.flat && !g.kind && m.getMetallicFactor() > 0.5) m.setMetallicRoughnessTexture(null).setMetallicFactor(0).setRoughnessFactor(Math.max(0.55, m.getRoughnessFactor()));
    if (g.rubber) m.setNormalTexture(null).setMetallicRoughnessTexture(null).setMetallicFactor(0).setRoughnessFactor(0.9);
    if (g.kind.startsWith("lamp:")) {
      ex.role = "lamp"; ex.lamp = g.kind.slice(5);
      // (a red lamp's picture, nearer orange on some: red)
      if ((ex.lamp === "tail" || ex.lamp === "brake") && m.getBaseColorTexture()) { const c = m.getBaseColorFactor(); m.setBaseColorFactor([c[0], c[1] * 0.35, c[2] * 0.4, c[3]]); }
    }
    else if (g.kind === "paint") ex.role = "paint";
    m.setExtras(ex);
    variants.set(key, m);
    return m;
  };
  const tris = {};
  const addNear = (name, list) => {
    const mesh = doc.createMesh(name);
    let n = 0;
    for (const g of list) {
      if (!g.I.length) continue;
      const prim = doc.createPrimitive()
        .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(g.P).setBuffer(buffer))
        .setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(normalised(g.N)).setBuffer(buffer))
        .setIndices(doc.createAccessor().setType("SCALAR").setArray(g.P.length / 3 > 65535 ? Uint32Array.from(g.I) : Uint16Array.from(g.I)).setBuffer(buffer))
        .setMaterial(matFor(g));
      if (g.UV) prim.setAttribute("TEXCOORD_0", doc.createAccessor().setType("VEC2").setArray(g.UV).setBuffer(buffer));
      mesh.addPrimitive(prim);
      n += g.I.length / 3;
    }
    scene.addChild(doc.createNode(name).setMesh(mesh));
    tris[name] = n;
  };
  // (`part`: "near", the near pieces only (the file for driving and close by); "lods", the traffic's three only (no pictures); "all", both)
  if (part !== "lods") for (const [piece, list] of Object.entries(built.nearOut)) if (budget[piece] !== 0) addNear(`near.${piece}`, simplifyNear(list, budget[piece], { paint: BUDGET.near.paint, cabin: BUDGET.near.cabin, ...budget, inCabin: piece === "body" ? cabinOf(built.extras) : null }));
  const baked = doc.createMaterial("baked");
  const addBaked = (name, m) => {
    const nv = m.P.length / 3;
    const nor = new Float32Array(nv * 3), col = new Uint8Array(nv * 4), fx = new Uint8Array(nv * 4);
    for (let i = 0; i < nv; i++) {
      const l = Math.hypot(m.N[i * 3], m.N[i * 3 + 1], m.N[i * 3 + 2]) || 1;
      for (let a = 0; a < 3; a++) { nor[i * 3 + a] = m.N[i * 3 + a] / l; col[i * 4 + a] = Math.round(Math.max(0, Math.min(1, m.C[i * 3 + a])) * 255); }
      col[i * 4 + 3] = 255;
      fx[i * 4] = Math.round(Math.min(1, m.F[i * 3 + 2] * 0.5) * 255);
      fx[i * 4 + 1] = Math.round(Math.min(1, m.F[i * 3 + 1]) * 255);
      fx[i * 4 + 2] = m.F[i * 3];
    }
    const prim = doc.createPrimitive()
      .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(Float32Array.from(m.P)).setBuffer(buffer))
      .setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(nor).setBuffer(buffer))
      .setAttribute("COLOR_0", doc.createAccessor().setType("VEC4").setArray(col).setNormalized(true).setBuffer(buffer))
      .setAttribute("_FX", doc.createAccessor().setType("VEC4").setArray(fx).setBuffer(buffer))
      .setIndices(doc.createAccessor().setType("SCALAR").setArray(nv > 65535 ? Uint32Array.from(m.I) : Uint16Array.from(m.I)).setBuffer(buffer))
      .setMaterial(baked);
    scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
    tris[name] = m.I.length / 3;
  };
  if (part !== "near") {
    addBaked("lod.body", built.lod);
    addBaked("mid.body", built.mid);
    addBaked("far.body", built.far);
    for (const [level, m] of Object.entries(built.rolling)) addBaked(`${level}.wheel`, m);
  }
  await doc.transform(prune({ keepExtras: true }));
  if (part === "lods") {
    // (the traffic's file: nothing of the model's own left in it, not a picture or extension something left pointing at)
    for (const t of root.listTextures()) t.dispose();
    for (const m of root.listMaterials()) if (m !== baked) m.dispose();
    for (const e of root.listExtensionsUsed()) e.dispose();
  }
  // (plain names: no maker's name, model or part number left in the file)
  if (part !== "lods") for (const m of built.opaque ?? []) matOf(m)?.setAlphaMode("OPAQUE").setDoubleSided(true);
  for (const t of root.listTextures()) {
    // (a picture only solid materials use has no need of its clear parts, or of the darkness under them)
    const users = root.listMaterials().filter(m => m.getBaseColorTexture() === t);
    if (users.length && users.every(m => m.getAlphaMode() === "OPAQUE")) t.setImage(new Uint8Array(await sharp(Buffer.from(t.getImage())).removeAlpha().png().toBuffer())).setMimeType("image/png");
  }
  root.listMaterials().forEach((m, i) => m.setName(m === baked ? "baked" : `m${i}`));
  root.listTextures().forEach((t, i) => t.setName(`t${i}`).setURI(""));
  root.listMeshes().forEach(m => m.listPrimitives().forEach(p => p.setExtras({})));
  for (const m of root.listMaterials()) {
    // (no light let through by transmission (a costly extra pass): see-through by blending)
    m.setExtension("KHR_materials_transmission", null);
    m.setExtension("KHR_materials_volume", null);
    // (decals and stitching that blend: cut out, so they don't need sorting)
    if (m.getAlphaMode() === "BLEND" && (m.getExtras()?.role ?? "") !== "glass") {
      if (m.getBaseColorTexture()) m.setAlphaMode("MASK").setAlphaCutoff(0.5);
      else if (m.getBaseColorFactor()[3] > 0.9) m.setAlphaMode("OPAQUE");
    }
  }
  // (badges printed in the pictures: their squares painted over with the colour round them)
  for (const { material, rect } of part === "lods" ? [] : built.masks ?? []) {
    const m = matOf(material);
    if (!m) continue;
    for (const [tex, flat] of [[m.getBaseColorTexture(), null], [m.getNormalTexture(), [128, 128, 255]], [m.getEmissiveTexture(), [0, 0, 0]]]) {
      if (!tex) continue;
      tex.setImage(await maskImage(tex.getImage(), rect, flat)).setMimeType("image/png");
    }
  }
  // (a rule's own: a square of a picture (left, top, right, bottom, as shares of it) painted over: with what's round it, a colour, nothing at all, or a plain screen)
  for (const q of part === "lods" ? [] : built.paints ?? []) {
    const m = matOf(q.material);
    if (!m) continue;
    // (`bump`: only what's pressed into it, smoothed as what's round it)
    if (q.bump) { const t = m.getNormalTexture(); if (t) t.setImage(await maskImage(t.getImage(), q.rect, q.rect[2] - q.rect[0] >= 1 ? [128, 128, 255] : null)).setMimeType("image/png"); continue; }
    for (const [tex, flat] of [[m.getBaseColorTexture(), q.fill ?? null], [m.getNormalTexture(), [128, 128, 255]], [m.getEmissiveTexture(), q.fill ?? [0, 0, 0]]]) {
      if (!tex || !q.normal && flat?.[2] === 255 && flat[0] === 128) continue;
      // (`only: "glow"`: its glow's picture alone, the colours left as they are)
      if (q.only === "glow" && tex !== m.getEmissiveTexture()) continue;
      tex.setImage(await maskImage(tex.getImage(), q.rect, flat, q.art, q.clear, q.smooth, q.dim, q.grey)).setMimeType("image/png");
    }
  }
  // (a few materials, their pictures side by side: a few draw calls)
  if (pack && part === "near") {
    const r = await packNear(doc, { most: tex, ...pack, car: built.extras });
    console.log(`  ${tex <= 512 ? "phone's" : "near"} meshes: ${Object.entries(r.counts).map(([k, n]) => `${k.slice(5)} ${n}`).join(", ")}; atlas ${r.atlas?.join(" × ") ?? "none"}${r.scale < 1 ? ` (at ${r.scale.toFixed(2)})` : ""}${r.tiled ? `, ${r.tiled} that repeat` : ""}`);
    await doc.transform(prune({ keepExtras: true }));
  }
  const side = pack ? 4096 : tex;
  await doc.transform(textureCompress({ encoder: sharp, targetFormat: "webp", resize: [side, side], quality: 82, effort: 70 }));
  scene.setExtras({ ...built.extras, ...extras, triangles: tris });
  await MeshoptEncoder.ready;
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: "medium", quantizeNormal: 8, quantizeTexcoord: 14 }));
  const out = io.registerDependencies({ "meshopt.encoder": MeshoptEncoder });
  return { bin: await out.writeBinary(doc), tris };
}

/** what's drawn on a screen whose own showed its maker's name: a map with a route on it, the time and a few buttons (no words) */
const ART = {
  map: (w, h) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 320 180" preserveAspectRatio="none"><rect width="320" height="180" fill="#0d1319"/><g stroke="#27333d" stroke-width="5" fill="none"><path d="M0 40H320M0 96H320M0 150H320M52 0V180M118 0V180M190 0V180M262 0V180"/></g><g stroke="#394a57" stroke-width="9" fill="none"><path d="M-5 128C70 120 120 60 205 66S300 30 330 10"/></g><path d="M85 185V150H118V96H190V66L262 40" stroke="#2f8ee0" stroke-width="7" fill="none" stroke-linejoin="round"/><path d="M85 152l-9 16 9-5 9 5z" fill="#e8eef2"/><rect width="34" height="180" fill="#070a0d"/><g fill="#8b98a3"><circle cx="17" cy="24" r="6"/><rect x="11" y="50" width="12" height="12" rx="2"/><path d="M11 100l6-10 6 10z"/><circle cx="17" cy="132" r="6" fill="none" stroke="#8b98a3" stroke-width="2"/></g><rect x="236" y="8" width="76" height="26" rx="5" fill="#0a0e12" opacity=".85"/><g stroke="#e8eef2" stroke-width="2.6" fill="none"><path d="M250 14v14M258 14h8v14h-8zM276 14h8v7h-8v7h8M292 14v7h8M300 14v14"/></g></svg>`,
};
/** a round dial: its middle and size, how many marks, which are named, and where its needle points (degrees, from straight up) */
const dial = (x, y, r, n, names, needle) => {
  const at = (k, q) => { const a = (-130 + (260 * k) / n) * Math.PI / 180; return [x + Math.sin(a) * q, y - Math.cos(a) * q]; };
  const marks = Array.from({ length: n + 1 }, (_, k) => { const [a, b] = at(k, r * 0.95), [c, d] = at(k, r * (k % 2 ? 0.86 : 0.8)); return `<path d="M${a} ${b}L${c} ${d}"/>`; }).join("");
  const words = names.map((s, k) => { const [a, b] = at((k * n) / (names.length - 1), r * 0.62); return `<text x="${a}" y="${b + r * 0.08}">${s}</text>`; }).join("");
  const q = needle * Math.PI / 180;
  return `<circle cx="${x}" cy="${y}" r="${r * 1.07}" fill="#8d8d8a"/><circle cx="${x}" cy="${y}" r="${r}" fill="#0c0c0d"/><g stroke="#e8e6da" stroke-width="${Math.max(1.4, r * 0.035)}">${marks}</g><g fill="#e8e6da" font-family="sans-serif" font-size="${r * 0.25}" text-anchor="middle">${words}</g><path d="M${x - Math.sin(q) * r * 0.2} ${y + Math.cos(q) * r * 0.2}L${x + Math.sin(q) * r * 0.82} ${y - Math.cos(q) * r * 0.82}" stroke="#e2571e" stroke-width="${Math.max(2, r * 0.05)}"/><circle cx="${x}" cy="${y}" r="${r * 0.1}" fill="#26262a"/>`;
};
ART.map.size = [512, 288];
// what a driver's screen shows: the speed and the revs, a small map and the time between them
const DIALS = `<rect width="640" height="220" fill="#07090b"/>${dial(118, 112, 88, 12, [0, 40, 80, 120, 160, 200, 240], -130)}${dial(522, 112, 88, 14, [0, 1, 2, 3, 4, 5, 6, 7], -112)}<rect x="232" y="34" width="176" height="150" rx="8" fill="#0d1319"/><g stroke="#2b3a46" stroke-width="6" fill="none"><path d="M232 84H408M232 142H408M286 34V184M352 34V184"/></g><path d="M286 180V142H352V84L400 60" stroke="#2f8ee0" stroke-width="6" fill="none"/><path d="M286 126l-8 15 8-4 8 4z" fill="#e8eef2"/><text x="320" y="26" font-family="sans-serif" font-size="20" fill="#cfd8de" text-anchor="middle">10:24</text>`;
ART.dials = (w, h) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 640 220" preserveAspectRatio="none">${DIALS}</svg>`;
ART.dials.size = [768, 264];
// a tall screen in the middle: the map, and what's under it
ART.tall = (w, h) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 320 440" preserveAspectRatio="none"><rect width="320" height="440" fill="#0a0e12"/><svg x="8" y="8" width="304" height="250" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice">${ART.map(320, 180)}</svg><g fill="#18222b"><rect x="8" y="268" width="148" height="112" rx="8"/><rect x="164" y="268" width="148" height="112" rx="8"/></g><rect x="20" y="282" width="52" height="52" rx="5" fill="#3a6f9c"/><g stroke="#8b98a3" stroke-width="5"><path d="M84 294H142M84 312H124M20 352H142"/></g><path d="M20 352H80" stroke="#2f8ee0" stroke-width="5"/><circle cx="238" cy="324" r="34" fill="none" stroke="#33424e" stroke-width="8"/><path d="M214 348A34 34 0 1 1 262 300" stroke="#2f8ee0" stroke-width="8" fill="none"/><text x="238" y="333" font-family="sans-serif" font-size="26" fill="#e8eef2" text-anchor="middle">22</text><g fill="#8b98a3"><circle cx="48" cy="410" r="9"/><rect x="110" y="401" width="18" height="18" rx="3"/><path d="M190 419l10-18 10 18z"/><circle cx="272" cy="410" r="8" fill="none" stroke="#8b98a3" stroke-width="3"/></g></svg>`;
ART.tall.size = [384, 528];
// for a cabin that's only a shape: a seat's quilted leather, a door's card, a dashboard with its vents and buttons (its outer half over again on the
// other side), what's on a steering wheel's spokes; a round screen, a round dial, a round vent, a row of switches (`c`: the leather, `t`: its trim)
const svg = (w, h, W, H, inside) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${inside}</svg>`;
const STITCH = `fill="none" stroke="#fff" stroke-opacity="0.45" stroke-width="2.2" stroke-dasharray="7 4"`, SEAM = `fill="none" stroke="#000" stroke-opacity="0.5" stroke-width="5"`;
ART.seat = (w, h, c = "#6b4a35") => svg(w, h, 300, 400, `<rect width="300" height="400" fill="${c}"/><g fill="#000" opacity="0.13"><rect width="40" height="400"/><rect x="260" width="40" height="400"/></g>`
  + `<g fill="none" stroke="#000" stroke-opacity="0.32" stroke-width="3.5">${Array.from({ length: 15 }, (_, i) => `<path d="M70 ${i * 34 - 60}L230 ${i * 34 + 34}M230 ${i * 34 - 60}L70 ${i * 34 + 34}"/>`).join("")}</g><g fill="none" stroke="#fff" stroke-opacity="0.12" stroke-width="2">${Array.from({ length: 15 }, (_, i) => `<path d="M70 ${i * 34 - 57}L230 ${i * 34 + 37}M230 ${i * 34 - 57}L70 ${i * 34 + 37}"/>`).join("")}</g>`
  + `<path d="M66 0V400M234 0V400" ${SEAM}/><path d="M59 0V400M241 0V400M36 0V400M264 0V400" ${STITCH}/><path d="M66 0V400" stroke="#fff" stroke-opacity="0.1" stroke-width="2"/>`);
ART.seat.size = [256, 340];
ART.card = (w, h, c = "#6b4a35", t = "#4a2c18") => svg(w, h, 700, 340, `<rect width="700" height="340" fill="${c}"/><rect width="700" height="70" fill="#19191a"/><path d="M0 72H700" ${SEAM}/><path d="M0 80H700" ${STITCH}/><rect y="108" width="700" height="44" fill="${t}"/><path d="M0 107H700M0 153H700" stroke="#c9ccd0" stroke-width="3.5"/>`
  + `<rect x="95" y="112" width="120" height="34" rx="16" fill="#0d0d0e"/><path d="M104 128Q150 116 200 124" stroke="#d6d9dc" stroke-width="9" stroke-linecap="round" fill="none"/>`
  + `<path d="M160 196Q170 180 200 180H560Q590 182 592 214Q500 236 210 232Q164 230 160 196Z" fill="#1c1c1e"/><path d="M174 190H578" ${STITCH}/><g fill="#0b0b0c"><rect x="196" y="188" width="24" height="15" rx="3"/><rect x="226" y="188" width="24" height="15" rx="3"/><rect x="256" y="188" width="24" height="15" rx="3"/></g><g stroke="#8d9398" stroke-width="2"><path d="M202 195H214M232 195H244M262 195H274"/></g>`
  + `<circle cx="92" cy="268" r="50" fill="#101011"/><circle cx="92" cy="268" r="50" fill="none" stroke="#b9bdc1" stroke-width="3"/>${Array.from({ length: 6 }, (_, i) => `<circle cx="92" cy="268" r="${8 + i * 7}" fill="none" stroke="#2c2d2f" stroke-width="2.4" stroke-dasharray="3 3"/>`).join("")}<path d="M190 268H640V322H210Q190 318 190 268Z" fill="#000" opacity="0.35"/><path d="M182 260H648" ${STITCH}/>`);
ART.card.size = [560, 272];
const VENT = (x, y, rx, ry) => `<g transform="translate(${x} ${y}) scale(${rx / 50} ${ry / 50})"><circle r="50" fill="#c6c9cd"/><circle r="43" fill="#0c0c0d"/>${[-26, -13, 0, 13, 26].map(k => `<path d="M${-Math.sqrt(1700 - k * k)} ${k}H${Math.sqrt(1700 - k * k)}" stroke="#36383b" stroke-width="5"/>`).join("")}<circle r="10" fill="#9ea2a6"/></g>`;
ART.vent = (w, h) => svg(w, h, 110, 110, `<rect width="110" height="110" fill="#161617"/>${VENT(55, 55, 52, 52)}`);
ART.vent.size = [128, 128];
// (as it's seen by the driver, the car's whole width across, four vents in the middle and one at each end)
ART.dash = (w, h, c = "#6b4a35", t = "#4a2c18") => svg(w, h, 1660, 200, `<rect width="1660" height="200" fill="#1b1b1c"/><rect width="1660" height="100" fill="${t}"/><g fill="none" stroke="#000" stroke-opacity="0.35" stroke-width="3">${Array.from({ length: 9 }, (_, i) => `<path d="M0 ${8 + i * 11}C300 ${2 + i * 12} 520 ${20 + i * 9} 830 ${8 + i * 11}S1400 ${16 + i * 9} 1660 ${6 + i * 11}"/>`).join("")}</g><path d="M0 101H1660" stroke="#c9ccd0" stroke-width="4"/>`
  + [-210, -70, 70, 210].map(x => VENT(830 + x, 50, 44, 34)).join("") + VENT(100, 50, 44, 34) + VENT(1560, 50, 44, 34)
  + `<rect x="600" y="116" width="460" height="34" rx="6" fill="#0a0a0b"/><g fill="#c9ccd0">${Array.from({ length: 10 }, (_, i) => `<rect x="${618 + i * 44}" y="128" width="26" height="4" rx="2"/>`).join("")}</g><rect x="0" y="160" width="1660" height="40" fill="${c}"/><path d="M0 166H1660" ${STITCH}/>`);
ART.dash.size = [1280, 154];
ART.spoke = (w, h) => svg(w, h, 120, 80, `<rect width="120" height="80" rx="10" fill="#b9bdc1"/><rect x="5" y="5" width="110" height="70" rx="8" fill="#141415"/><path d="M60 8V72M8 40H112" stroke="#3a3c3f" stroke-width="3"/><g stroke="#dfe2e5" stroke-width="4" fill="none"><path d="M24 22H42M33 13V31M78 22H96M24 58H42M80 52L92 58L80 64"/></g>`);
ART.spoke.size = [120, 80];
ART.round = (w, h) => svg(w, h, 200, 200, `<rect width="200" height="200" fill="#141415"/><circle cx="100" cy="100" r="98" fill="#c3c6ca"/><circle cx="100" cy="100" r="90" fill="#08090a"/><clipPath id="r"><rect x="24" y="48" width="152" height="92" rx="4"/></clipPath><g clip-path="url(#r)"><svg x="22" y="46" width="158" height="96" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice">${ART.map(320, 180)}</svg></g><path d="M36 38A84 84 0 0 1 164 38" stroke="#d3322c" stroke-width="6" fill="none"/><g fill="#c9ccd0"><rect x="62" y="152" width="18" height="5"/><rect x="91" y="152" width="18" height="5"/><rect x="120" y="152" width="18" height="5"/></g><circle cx="100" cy="172" r="7" fill="#8b9096"/>`);
ART.round.size = [256, 256];
ART.dial = (w, h) => svg(w, h, 200, 200, `<rect width="200" height="200" fill="#141415"/><circle cx="100" cy="100" r="98" fill="#c3c6ca"/><circle cx="100" cy="100" r="89" fill="#0a0b0d"/>${Array.from({ length: 17 }, (_, i) => { const a = Math.PI * (0.75 + i * 1.5 / 16), q = i % 2 ? 76 : 70; return `<path d="M${100 + Math.cos(a) * q} ${100 + Math.sin(a) * q}L${100 + Math.cos(a) * 84} ${100 + Math.sin(a) * 84}" stroke="${i > 13 ? "#e23a30" : "#f2f4f5"}" stroke-width="${i % 2 ? 2 : 4}"/>` + (i % 2 ? "" : `<text x="${100 + Math.cos(a) * 56}" y="${106 + Math.sin(a) * 56}" font-family="sans-serif" font-size="17" fill="#f2f4f5" text-anchor="middle">${i / 2}</text>`); }).join("")}<path d="M100 100L62 138" stroke="#e8542a" stroke-width="5"/><circle cx="100" cy="100" r="11" fill="#2b2d30"/><rect x="72" y="132" width="56" height="24" rx="3" fill="#16324a"/>`);
ART.dial.size = [192, 192];
// the small screen between two real dials: the speed, how far it's gone, the fuel left
ART.trip = (w, h) => svg(w, h, 260, 200, `<rect width="260" height="200" rx="8" fill="#080b0e"/><g fill="#e9eef2" font-family="sans-serif" text-anchor="middle"><text x="130" y="92" font-size="76" font-weight="600">0</text><text x="130" y="122" font-size="21" fill="#94a2ad">km/h</text><text x="60" y="184" font-size="20" fill="#b9c4cc">36°</text><text x="196" y="184" font-size="20" fill="#b9c4cc">412 km</text></g><path d="M20 140H240" stroke="#2c3a44" stroke-width="2"/><rect x="20" y="150" width="220" height="7" rx="3" fill="#1c262d"/><rect x="20" y="150" width="142" height="7" rx="3" fill="#4aa3df"/>`);
ART.trip.size = [260, 200];
// a work van's middle: its radio, the heater's three knobs, a row of switches and a tray
ART.stack = (w, h) => svg(w, h, 460, 380, `<rect width="460" height="380" rx="14" fill="#1a1b1d"/><rect x="26" y="20" width="408" height="116" rx="8" fill="#0c0d0e" stroke="#3a3c40" stroke-width="3"/><rect x="112" y="38" width="236" height="50" rx="4" fill="#0f2a26"/><g fill="#7fe3c4" font-family="monospace" font-size="34"><text x="126" y="75">FM 99.7</text></g><g fill="#2b2d31" stroke="#55585e" stroke-width="2"><circle cx="68" cy="78" r="26"/><circle cx="392" cy="78" r="26"/>${Array.from({ length: 6 }, (_, i) => `<rect x="${112 + i * 40}" y="100" width="34" height="22" rx="3"/>`).join("")}</g>
<g fill="#26282b" stroke="#6a6d73" stroke-width="3">${[92, 230, 368].map(x => `<circle cx="${x}" cy="222" r="46"/>`).join("")}</g><g stroke="#e8e8e4" stroke-width="6" stroke-linecap="round"><path d="M92 222V184M230 222L256 194M368 222L342 194"/></g><g stroke="#9ba0a6" stroke-width="3">${[92, 230, 368].map(x => Array.from({ length: 9 }, (_, i) => { const a = (-120 + i * 30) * Math.PI / 180; return `<path d="M${x + Math.sin(a) * 52} ${222 - Math.cos(a) * 52}L${x + Math.sin(a) * 59} ${222 - Math.cos(a) * 59}"/>`; }).join("")).join("")}</g>
<g fill="#25272a" stroke="#4c4f55" stroke-width="2">${Array.from({ length: 5 }, (_, i) => `<rect x="${34 + i * 80}" y="304" width="70" height="38" rx="5"/>`).join("")}</g><path d="M66 322H80M146 322H160" stroke="#e0a13a" stroke-width="4"/>`);
ART.stack.size = [460, 380];
// a square air vent, its slats across
ART.slats = (w, h) => svg(w, h, 120, 160, `<rect width="120" height="160" rx="12" fill="#1f2023"/><rect x="9" y="9" width="102" height="142" rx="8" fill="#050506"/><g fill="#2f3135">${Array.from({ length: 7 }, (_, i) => `<path d="M9 ${18 + i * 19}H111V${28 + i * 19}H9Z"/>`).join("")}</g><g fill="#5b5e64">${Array.from({ length: 7 }, (_, i) => `<rect x="9" y="${18 + i * 19}" width="102" height="2"/>`).join("")}</g><rect x="52" y="74" width="16" height="16" rx="3" fill="#6b6e74"/>`);
ART.slats.size = [120, 160];
ART.keys = (w, h) => svg(w, h, 260, 90, `<rect width="260" height="90" rx="12" fill="#c3c6ca"/><rect x="5" y="5" width="250" height="80" rx="9" fill="#121213"/>${Array.from({ length: 5 }, (_, i) => `<rect x="${20 + i * 46}" y="22" width="34" height="46" rx="8" fill="${i === 2 ? "#a3231d" : "#a9adb2"}"/><rect x="${26 + i * 46}" y="28" width="22" height="16" rx="5" fill="#fff" opacity="0.35"/>`).join("")}`);
ART.keys.size = [208, 72];
// one glass right across: the driver's half, then the map
ART.wide = (w, h) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 1240 220" preserveAspectRatio="none"><rect width="1240" height="220" fill="#07090b"/>${DIALS}<svg x="680" y="14" width="540" height="192" viewBox="0 0 320 180" preserveAspectRatio="none">${ART.map(320, 180)}</svg></svg>`;
ART.wide.size = [1024, 182];
/** an air vent's slats */
const vent = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="#0d0d0e" stroke="#77736a" stroke-width="2"/>` + Array.from({ length: 5 }, (_, k) => `<path d="M${x + 5} ${y + (h * (k + 1)) / 6}H${x + w - 5}" stroke="#3a3936" stroke-width="3"/>`).join("");
// a pickup's dashboard of the seventies, from the driver's side: the dials in their silver panel, then the radio, the heater's levers and the glovebox's strip
ART.dash73 = (w, h) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 1600 200"><rect width="1600" height="200" fill="#4c3826"/>
<rect x="0" y="0" width="690" height="200" fill="#19191a"/><rect x="42" y="14" width="632" height="172" rx="10" fill="#a7a59f"/><g stroke="#b9b7b1" stroke-width="1">${Array.from({ length: 28 }, (_, k) => `<path d="M46 ${18 + k * 6}H670"/>`).join("")}</g>
${dial(210, 100, 74, 16, [0, 20, 40, 60, 80], -130)}${dial(505, 100, 74, 12, ["E", "1/2", "F"], 20)}${dial(326, 58, 32, 4, ["C", "H"], -20)}${dial(390, 58, 32, 4, ["L", "H"], 10)}${dial(326, 140, 32, 4, ["-", "+"], 0)}${dial(390, 140, 32, 4, ["0", "60"], -10)}
<g fill="#1b1b1c" stroke="#6d6b66" stroke-width="2"><circle cx="84" cy="60" r="15"/><circle cx="84" cy="140" r="15"/><circle cx="630" cy="60" r="15"/><circle cx="630" cy="140" r="15"/></g>
<rect x="705" y="112" width="895" height="88" fill="#a7a59f"/><g stroke="#b9b7b1" stroke-width="1">${Array.from({ length: 14 }, (_, k) => `<path d="M705 ${116 + k * 6}H1600"/>`).join("")}</g>
<rect x="725" y="122" width="190" height="68" rx="5" fill="#101011"/><rect x="765" y="130" width="110" height="22" rx="2" fill="#2b3a35"/><g stroke="#b8c4b0" stroke-width="1.5">${Array.from({ length: 12 }, (_, k) => `<path d="M${772 + k * 8.6} 134v${k % 3 ? 6 : 12}"/>`).join("")}</g><path d="M828 131v20" stroke="#e2571e" stroke-width="2"/><g fill="#c9c7c0"><circle cx="744" cy="156" r="11"/><circle cx="896" cy="156" r="11"/>${[0, 1, 2, 3, 4].map(k => `<rect x="${766 + k * 22}" y="162" width="18" height="18" rx="2"/>`).join("")}</g>
<rect x="935" y="122" width="150" height="68" rx="5" fill="#161617"/><g stroke="#55534e" stroke-width="3"><path d="M950 142H1070M950 170H1070"/></g><g fill="#d6d4cc"><rect x="985" y="134" width="7" height="16"/><rect x="1032" y="162" width="7" height="16"/></g>${vent(1440, 122, 140, 68)}<rect x="1112" y="124" width="306" height="64" rx="3" fill="#4c3826" stroke="#2c2017" stroke-width="2"/><circle cx="1265" cy="146" r="8" fill="#c9c7c0"/></svg>`;
ART.dash73.size = [1536, 192];
// a door's card in the same truck: a stitched upper half, a bright strip, the armrest, the crank and the latch, carpet at the foot (its front on the left)
ART.card73 = (w, h) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 600 400"><rect width="600" height="400" fill="#80644a"/>
<rect y="60" width="600" height="96" fill="#92704f"/><g stroke="#6d533c" stroke-width="2.5">${Array.from({ length: 24 }, (_, k) => `<path d="M${12 + k * 25} 64V152"/>`).join("")}</g><g fill="#a7a59f" stroke="#55534e"><rect x="0" y="52" width="600" height="8"/><rect x="0" y="156" width="600" height="8"/></g>
<rect x="190" y="182" width="270" height="44" rx="14" fill="#5b442f"/><rect x="196" y="182" width="258" height="20" rx="10" fill="#94724f"/><path d="M130 214l46 40" stroke="#c4c2bb" stroke-width="10" stroke-linecap="round"/><circle cx="130" cy="214" r="14" fill="#c4c2bb"/><circle cx="178" cy="256" r="11" fill="#19191a"/>
<rect x="96" y="104" width="62" height="16" rx="6" fill="#c4c2bb" stroke="#55534e"/><rect y="296" width="600" height="104" fill="#46362a"/><rect y="290" width="600" height="7" fill="#a7a59f"/><circle cx="80" cy="345" r="30" fill="#19191a" stroke="#6d6b66" stroke-width="3"/></svg>`;
ART.card73.size = [480, 320];

const clamp01 = x => Math.max(0, Math.min(1, x));

/** does a face's front look towards a rule's `to`? */
function faces(p, t, m, { to, across, print, lean = 0.8 }) {
  const [a, b, c] = [0, 1, 2].map(k => { const i = p.I[t + k] * 3; return [p.P[i], p.P[i + 1], p.P[i + 2]]; });
  const n = norm(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]));
  if ((to[0] - m[0]) * n[0] + (to[1] - m[1]) * n[1] + (to[2] - m[2]) * n[2] <= 0) return false;
  // (a print only on what stands square to it)
  return !print || Math.abs(n[across === "z" ? 0 : across === "top" ? 1 : 2]) > lean;
}

/** one of the pictures (`ART`) as a material of its own */
async function printOf(doc, name, lit = false) {
  // (its colours after its name: "seat #6b4a35")
  const [art, ...colours] = name.split(" "), [w, h] = ART[art].size, png = await sharp(Buffer.from(ART[art](w, h, ...colours))).png().toBuffer();
  const { data } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const material = doc.createMaterial(name).setBaseColorTexture(doc.createTexture(name).setImage(new Uint8Array(png)).setMimeType("image/png")).setMetallicFactor(0).setRoughnessFactor(lit ? 0.25 : 0.6);
  if (lit) material.setEmissiveTexture(material.getBaseColorTexture()).setEmissiveFactor([0.6, 0.6, 0.6]);
  const pic = { w, h, data };
  return { material, mat: { name, base: [1, 1, 1, 1], emissive: lit ? [0.6, 0.6, 0.6] : [0, 0, 0], metal: 0, rough: lit ? 0.25 : 0.6, alpha: "OPAQUE", baseTex: pic, emisTex: lit ? pic : null, mrTex: null } };
}

/** a picture with a square (u0 v0 u1 v1) filled: with `flat`, or the middle colour of a ring round it, or (`smooth`) shaded across from its four edges */
async function maskImage(bytes, [u0, v0, u1, v1], flat, art = null, clear = false, smooth = false, dim = 0, grey = null) {
  const img = sharp(Buffer.from(bytes));
  const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height, frac = x => x - Math.floor(x);
  const span = (a, b, n) => (b - a >= 1 ? [0, n - 1] : [Math.floor(frac(a) * n), Math.ceil((frac(a) + (b - a)) * n)]);
  const [x0, x1] = span(u0, u1, W), [y0, y1] = span(v0, v1, H);
  const pad = Math.max(2, Math.round((x1 - x0 + y1 - y0) * 0.08));
  // (`dim`: what's there kept, only darker: a screen too bright to read; each of its three colours by its own, if there are three; `grey`: its light and dark only, in this colour)
  if (dim || grey) {
    for (let y = y0; y <= Math.min(H - 1, y1); y++) for (let x = x0; x <= Math.min(W - 1, x1); x++) {
      const o = (y * W + x) * 4, l = 0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2];
      for (let a = 0; a < 3; a++) data[o + a] = Math.min(255, grey ? l * grey[a] : data[o + a] * (dim[a] ?? dim));
    }
    return sharp(data, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer();
  }
  let fill = flat;
  if (!fill) {
    const ring = [[], [], []];
    for (let y = y0 - pad; y <= y1 + pad; y++) for (let x = x0 - pad; x <= x1 + pad; x++) {
      if (x >= x0 && x <= x1 && y >= y0 && y <= y1) continue;
      const o = (((y % H) + H) % H * W + ((x % W) + W) % W) * 4;
      for (let a = 0; a < 3; a++) ring[a].push(data[o + a]);
    }
    fill = ring.map(r => r.sort((a, b) => a - b)[r.length >> 1] ?? 0);
  }
  // (the edges' colours, each the mean of a few of its neighbours along it: no streaks from one grain)
  const edge = (n, at) => Array.from({ length: n }, (_, i) => { const s = [0, 0, 0]; let m = 0; for (let d = -6; d <= 6; d++) if (i + d >= 0 && i + d < n) { const [x, y] = at(i + d), o = (((y % H) + H) % H * W + ((x % W) + W) % W) * 4; m++; for (let a = 0; a < 3; a++) s[a] += data[o + a]; } return s.map(v => v / m); });
  const sides = smooth && !flat ? { l: edge(y1 - y0 + 1, i => [x0 - 2, y0 + i]), r: edge(y1 - y0 + 1, i => [x1 + 2, y0 + i]), t: edge(x1 - x0 + 1, i => [x0 + i, y0 - 2]), b: edge(x1 - x0 + 1, i => [x0 + i, y1 + 2]) } : null;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const o = (((y % H) + H) % H * W + ((x % W) + W) % W) * 4;
    if (sides) {
      const w = [1 / (x - x0 + 1), 1 / (x1 - x + 1), 1 / (y - y0 + 1), 1 / (y1 - y + 1)], q = [sides.l[y - y0], sides.r[y - y0], sides.t[x - x0], sides.b[x - x0]], n = w[0] + w[1] + w[2] + w[3];
      fill = [0, 1, 2].map(a => (w[0] * q[0][a] + w[1] * q[1][a] + w[2] * q[2][a] + w[3] * q[3][a]) / n);
    }
    for (let a = 0; a < 3; a++) data[o + a] = fill[a];
    if (clear) data[o + 3] = 0;
  }
  if (art) {
    const w = x1 - x0, h = y1 - y0, over = await sharp(Buffer.from(ART[art](w, h))).ensureAlpha().raw().toBuffer();
    // (these pictures are upside down: the bottom row first)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = ((y0 + y) * W + x0 + x) * 4, k = ((h - 1 - y) * w + x) * 4, al = over[k + 3] / 255; for (let a = 0; a < 3; a++) data[o + a] = data[o + a] * (1 - al) + over[k + a] * al; }
  }
  return new Uint8Array(await sharp(data, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer());
}

function normalised(N) {
  const out = new Float32Array(N.length);
  for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; out[i] = N[i] / l; out[i + 1] = N[i + 1] / l; out[i + 2] = N[i + 2] / l; }
  return out;
}

/**
 * A glow drawn in a code's colours (a game's sheet: green for the headlamps' white, blue for the
 * reversing lamps'), in the materials `match` names: made white, as bright; red and amber are what
 * they say. Both the picture the atlas is laid from and the one the lamps are told by.
 */
async function whiteGlow(prims, match) {
  const coded = (d, i) => { const r = d[i], g = d[i + 1], b = d[i + 2]; return (g > 24 && g > r * 1.6 && g > b * 1.6) || (b > 24 && b > r * 1.6 && b > g * 1.6); };
  const white = d => { for (let i = 0; i < d.length; i += 4) if (coded(d, i)) d[i] = d[i + 1] = d[i + 2] = Math.max(d[i + 1], d[i + 2]); };
  const done = new Set();
  for (const p of prims) {
    const tex = p.material?.getEmissiveTexture();
    if (!tex || !p.mat.emisTex || done.has(tex) || !match.test(p.mat.name)) continue;
    done.add(tex);
    white(p.mat.emisTex.data);
    const { data, info } = await sharp(Buffer.from(tex.getImage())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    white(data);
    tex.setImage(await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer()).setMimeType("image/png");
  }
}

/**
 * A tyre's wall drawn as a ring in its picture, with its maker's name round it: `rings` ([{ match:
 * the material's name, at: the ring's middle, r: [from, to] }], as shares of the picture). Each
 * circle of it takes its own middle colour all the way round: the lettering goes, the wall's
 * shading from rim to tread stays. Both the picture the atlas is laid from and the one read here.
 */
async function plainRings(prims, rings) {
  const plain = (d, w, h, { at, r }) => {
    const rows = new Map(), cx = at[0] * w, cy = at[1] * h, bin = (x, y) => Math.round(Math.hypot((x + 0.5 - cx) / w, (y + 0.5 - cy) / h) * Math.max(w, h));
    const each = f => { for (let y = Math.max(0, Math.floor(cy - r[1] * h)); y < Math.min(h, Math.ceil(cy + r[1] * h)); y++) for (let x = Math.max(0, Math.floor(cx - r[1] * w)); x < Math.min(w, Math.ceil(cx + r[1] * w)); x++) { const q = Math.hypot((x + 0.5 - cx) / w, (y + 0.5 - cy) / h); if (q >= r[0] && q <= r[1]) f(bin(x, y), (y * w + x) * 4); } };
    each((b, i) => (rows.get(b) ?? rows.set(b, [[], [], []]).get(b)).forEach((a, k) => a.push(d[i + k])));
    const mid = new Map([...rows].map(([b, a]) => [b, a.map(v => v.sort((p, q) => p - q)[v.length >> 1])]));
    each((b, i) => { const m = mid.get(b); d[i] = m[0]; d[i + 1] = m[1]; d[i + 2] = m[2]; });
  };
  const done = new Set();
  for (const q of rings) for (const p of prims) {
    const tex = p.material?.getBaseColorTexture();
    if (!tex || !p.mat.baseTex || done.has(tex) || !q.match.test(p.mat.name)) continue;
    done.add(tex);
    plain(p.mat.baseTex.data, p.mat.baseTex.w, p.mat.baseTex.h, q);
    const { data, info } = await sharp(Buffer.from(tex.getImage())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    plain(data, info.width, info.height, q);
    tex.setImage(await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer()).setMimeType("image/png");
  }
}
