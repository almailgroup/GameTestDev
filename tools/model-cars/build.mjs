// Turns one raw model (a car from Sketchfab) into the game's files. See tools/build-model-cars.mjs.
//
// Two kinds of shape come out of one model:
//
// - the NEAR pieces, for the car you drive and the ones beside you: the model's own materials and
//   textures (paint, glass, chrome, the lamps, the cabin's leather and dials), its interior whole,
//   simplified only as far as a generous budget asks: `near.body` (with the cabin), `near.door` (the
//   driver's door, where it is on the car), `near.steer` (the steering wheel, in its own frame: its
//   rim in x-y, +z its column towards the driver), `near.wheel` (the front left wheel, in its own
//   frame: the axle along x, outside +x);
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
import { dropPieces, lin, io, readModel, texel, visible, boundsOf } from "./lib.mjs";
import { autoLamp, autoRole, doorBox, findFrame, findPaint, findSteer, pieces, toVehicle, wheelsIn, eigen } from "./auto.mjs";

/** what a face is: the numbers of src/world/traffic/carMesh.ts's PART */
export const PART = { BAKED: 0, PAINT: 1, GLASS: 2, HEAD: 3, DRL: 4, TAIL: 5, BRAKE: 6, REVERSE: 7, IND_L: 8, IND_R: 9, CHROME: 10, INTERIOR: 11, LENS: 12, SIGN: 13, STEEL: 14 };

const hex = h => { const n = parseInt(h.slice(1), 16); return [lin(((n >> 16) & 255) / 255), lin(((n >> 8) & 255) / 255), lin((n & 255) / 255)]; };

/**
 * The traffic's looks for each role (`color`: a fixed colour; "sample": the material's colour times
 * its picture's at each corner; "base": the material's colour), what face it is, its gloss and glow.
 */
const LOOKS = {
  paint: { part: PART.PAINT, color: "sample", gloss: 0.15 },
  glass: { part: PART.GLASS, color: "#10161a", gloss: 0.95 },
  chrome: { part: PART.CHROME, color: "#c5c9cd", gloss: 0.8 },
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
  rim: { part: PART.CHROME, color: "#b4b8bc", gloss: 0.6 },
  rimdark: { part: PART.CHROME, color: "#3b3e42", gloss: 0.6 },
  plate: { part: PART.BAKED, color: "#eceae4", gloss: 0.2 },
  head: { part: PART.HEAD, color: "#f4f2ec", gloss: 0.8 },
  drl: { part: PART.DRL, color: "#eef2f4", gloss: 0.8 },
  tail: { part: PART.TAIL, color: "#a3121a", gloss: 0.8 },
  brake: { part: PART.BRAKE, color: "#a3121a", gloss: 0.8 },
  reverse: { part: PART.REVERSE, color: "#dfe3e6", gloss: 0.8 },
  indL: { part: PART.IND_L, color: "#d98a2a", gloss: 0.8 },
  indR: { part: PART.IND_R, color: "#d98a2a", gloss: 0.8 },
  redlens: { part: PART.TAIL, color: "#8e1016", gloss: 0.85 },
  tinted: { part: PART.CHROME, color: "base", gloss: 0.8 },
  inchrome: { part: PART.INTERIOR, color: "#8f9398", gloss: 0.7 },
  reflector: { part: PART.BAKED, color: "#6e0a10", gloss: 0.85 },
};
/** the lamp roles: in the near pieces each its own material, lit by the game (its `extras.lamp`) */
const LAMPS = { head: "head", drl: "drl", tail: "tail", brake: "brake", reverse: "reverse", indL: "indL", indR: "indR", redlens: "tail" };

/** the budgets: triangles in each near piece (a desktop's, a phone's) and in the traffic's three bodies */
export const BUDGET = {
  near: { body: 200000, door: 16000, steer: 5000, wheel: 9000 },
  phone: { body: 60000, door: 6000, steer: 2000, wheel: 2500 },
  lod: 30000, mid: 10000, far: 3200,
};

/** a primitive's tag, to match the car's rules against: its node's path, "|", its material's name */
export const tagOf = p => `${p.node}|${p.mat.name}`;

const PIECE = { DROP: 0, BODY: 1, DOOR: 2, STEER: 3, WHEEL: 4, WHEELS: 5 };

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
  for (const p of prims) {
    const tag = tagOf(p);
    p.role = cfg.drop?.test(tag) ? null : cfg.role ? cfg.role(tag, p) : autoRole(tag, p, paintMat);
    if (p.role === undefined) p.role = autoRole(tag, p, paintMat);
  }
  let kept = prims.filter(p => p.role);
  kept = dropDuplicates(kept, log);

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
  let steer = cfg.steer?.match ? null : findSteer(kept, comps, box);
  if (steer && steer.at[0] < 0 && !cfg.steer?.match) {
    log(`  the steering wheel's on the right: mirrored`);
    toVehicle(kept, { all: { lo: [0, 0, 0], hi: [0, 0, 0] }, ground: 0, long: 2, front: 1 }, 1, true);
    comps = pieces(kept);
    box = boundsOf(kept);
    steer = findSteer(kept, comps, box);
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
  if (cfg.logos?.length) {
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
  const wheelOf = new Map();
  wheels.forEach(w => { for (const c of w.parts) wheelOf.set(c, w); });

  // ---- the door and the steering wheel: by the config's names, or found
  const db = cfg.door ? null : doorBox(box, wheels, steer);
  const inBox = (c, b) => c.lo.every((x, a) => x >= b.lo[a]) && c.hi.every((x, a) => x <= b.hi[a]);
  const steerComps = new Set(steer?.comps ?? []);
  const pieceOf = new Map();
  for (const c of comps) {
    const p = kept[c.prim], tag = tagOf(p);
    let pc = PIECE.BODY;
    if (wheelOf.has(c) || (cfg.wheels?.test(tag))) pc = wheelOf.get(c) === fl || (!wheelOf.has(c) && quadOf(c, frontZ) === "LF") ? PIECE.WHEEL : PIECE.WHEELS;
    else if (p.role === "tyre" || p.role === "rim") pc = quadOf(c, frontZ) === "LF" ? PIECE.WHEEL : PIECE.WHEELS;
    else if (cfg.door ? cfg.door.test(tag) : db && inBox(c, db) && p.role !== "hidden") pc = PIECE.DOOR;
    else if (steerComps.has(c)) pc = PIECE.STEER;
    else if (cfg.steer?.match?.test(tag)) pc = PIECE.STEER;
    pieceOf.set(c, pc);
  }
  // (a door that's too small to be one isn't: no door, and getting in without one)
  let doorTris = comps.filter(c => pieceOf.get(c) === PIECE.DOOR);
  if (!cfg.door) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const c of doorTris) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], c.lo[a]); hi[a] = Math.max(hi[a], c.hi[a]); }
    const paintIn = doorTris.some(c => kept[c.prim].role === "paint" && c.hi[2] - c.lo[2] > 0.6 && c.hi[1] - c.lo[1] > 0.35);
    if (!doorTris.length || hi[2] - lo[2] < 0.75 || hi[1] - lo[1] < 0.6 || !paintIn) {
      for (const c of doorTris) pieceOf.set(c, PIECE.BODY);
      doorTris = [];
    }
  }

  // ---- every triangle: its piece and role (a lamp's by its colour and place)
  const tri = kept.map(p => ({ piece: new Uint8Array(p.I.length / 3), role: new Array(p.I.length / 3) }));
  for (const c of comps) for (const t of c.tris) tri[c.prim].piece[t / 3] = pieceOf.get(c);
  const refine = cfg.refine ?? (o => autoLamp(o, H));
  let steerTris = 0, heads = 0, tails = 0;
  const covers = [], glassFront = [], rearRed = [];
  kept.forEach((p, pi) => {
    const T = tri[pi], tag = tagOf(p);
    for (let t = 0; t < p.I.length; t += 3) {
      const ia = p.I[t], ib = p.I[t + 1], ic = p.I[t + 2];
      const c = [0, 1, 2].map(a => (p.P[ia * 3 + a] + p.P[ib * 3 + a] + p.P[ic * 3 + a]) / 3);
      let role = p.role;
      if (role === "lamp" || role === "palette" || role === "lens-clear" || cfg.refine) {
        const uv = p.UV ? [(p.UV[ia * 2] + p.UV[ib * 2] + p.UV[ic * 2]) / 3, (p.UV[ia * 2 + 1] + p.UV[ib * 2 + 1] + p.UV[ic * 2 + 1]) / 3] : [0, 0];
        const e = p.mat.emisTex ? texel(p.mat.emisTex, uv[0], uv[1]) : null;
        const b = p.mat.baseTex ? texel(p.mat.baseTex, uv[0], uv[1]) : null;
        const mr = p.mat.mrTex ? texel(p.mat.mrTex, uv[0], uv[1]) : null;
        role = refine({ role, tag, c, e, b, mr, uv, mat: p.mat });
      }
      if (!role) { T.piece[t / 3] = PIECE.DROP; continue; }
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
      if (role === "tail") tails++;
      // (red at the back at the lamps' height, out to the sides: a tail lamp's lens, if nothing else is the tail lamp)
      else if ((role === "glass" || role === "auto") && c[2] < box.lo[2] + 0.6 && c[1] > 0.45 && c[1] < Math.min(1.7, H * 0.8) && Math.abs(c[0]) > 0.3
        && p.mat.base[0] > 0.08 && p.mat.base[0] > 2.5 * p.mat.base[1] && p.mat.base[0] > 2.5 * p.mat.base[2]) rearRed.push([pi, t / 3]);
      if (role === "head") heads++;
      // (clear glass in the nose at the lamps' height, out to the sides: a headlamp's cover, if nothing else is the headlamp;
      // a lamp's own cover first, else any glass there)
      else if (role === "glass" && c[2] > box.hi[2] - 0.6 && c[1] > 0.45 && c[1] < Math.min(1.35, H * 0.62) && Math.abs(c[0]) > 0.3) (p.role === "lamp" ? covers : glassFront).push([pi, t / 3]);
    }
  });
  // (a model whose headlamps are drawn only by their clear covers, the reflector behind dark in its picture: the covers light)
  if (!heads) for (const [pi, i] of covers.length ? covers : glassFront) tri[pi].role[i] = "head";
  if (!tails) for (const [pi, i] of rearRed) tri[pi].role[i] = "tail";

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
  const clear = Uint8Array.from({ length: n }, (_, i) => (LOOKS[tri[ref[i * 2]].role[ref[i * 2 + 1] / 3]]?.part === PART.GLASS ? 0 : 1));
  log(`  seeing ${n} triangles…`);
  const seenNear = visible(S, n, { eyes, see: clear, res: 0.01 });
  const seenOut = visible(S, n, { res: 0.014 });
  const near = kept.map(p => new Uint8Array(p.I.length / 3)), shell = kept.map(p => new Uint8Array(p.I.length / 3));
  for (let i = 0; i < n; i++) {
    const pi = ref[i * 2], t = ref[i * 2 + 1] / 3, pc = tri[pi].piece[t];
    // (what's right round the seats is seen, whatever the seeing says: a big face over the head spans the eye's six views and is in none)
    const o = i * 9, cx = (S[o] + S[o + 3] + S[o + 6]) / 3, cy = (S[o + 1] + S[o + 4] + S[o + 7]) / 3, cz = (S[o + 2] + S[o + 5] + S[o + 8]) / 3;
    const close = eyes.some(e => (e[0] - cx) ** 2 + (e[1] - cy) ** 2 + (e[2] - cz) ** 2 < 1.1 * 1.1);
    near[pi][t] = seenNear[i] || close || pc === PIECE.STEER ? 1 : 0;
    shell[pi][t] = seenOut[i] && pc !== PIECE.STEER && LOOKS[tri[pi].role[t]]?.part !== PART.INTERIOR ? 1 : 0;
  }
  // (every wheel face is seen; the front left's kept)
  kept.forEach((p, pi) => { for (let t = 0; t < p.I.length / 3; t++) if (tri[pi].piece[t] === PIECE.WHEEL) near[pi][t] = 1; });

  // ---- the near pieces: the model's own materials, simplified only to the budget
  const flC = fl.c;
  const steerT = st ? st.toFrame : null;
  const groups = nearGroups(kept, tri, near, { [PIECE.WHEEL]: q => [q[0] - flC[0], q[1] - flC[1], q[2] - flC[2]], [PIECE.STEER]: steerT });
  const nearOut = {};
  for (const [pc, name] of [[PIECE.BODY, "body"], [PIECE.DOOR, "door"], [PIECE.STEER, "steer"], [PIECE.WHEEL, "wheel"]]) {
    const list = groups.filter(g => g.piece === pc);
    if (!list.length) continue;
    nearOut[name] = list;
  }

  // ---- the traffic's bodies: the outside, by corner, cheaper and cheaper
  const soupT = bakedTris(kept, tri, shell, cfg);
  const lod = bakedLod(soupT, BUDGET.lod, cfg.name + " lod", [0.02, 0.035, 0.05, 0.08, 0.12], log);
  const mid = bakedLod(soupT, BUDGET.mid, cfg.name + " mid", [0.04, 0.06, 0.08, 0.12, 0.25], log);
  const far = bakedLod(soupT, BUDGET.far, cfg.name + " far (careful)", [0.1], log);

  // ---- the numbers the game wants
  const r3 = x => Math.round(x * 1000) / 1000;
  const outer = box3(soupT.map(t => t.v.map(v => v.p)).flat());
  const spots = wheels.map(w => ({ x: r3(w.c[0]), y: r3(w.c[1]), z: r3(w.c[2]) }));
  const doorBounds = doorTris.length || cfg.door ? box3(collect(kept, tri, near, PIECE.DOOR)) : null;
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
  return { doc, prims: kept, nearOut, lod, mid, far, extras, masks, stats: { source, badges } };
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

const inside = (c, b) => c[0] >= b[0] && c[0] <= b[1] && c[1] >= b[2] && c[1] <= b[3] && c[2] >= b[4] && c[2] <= b[5];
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
  let centre = cfg.steer?.centre ?? (found?.at ?? [(b.lo[0] + b.hi[0]) / 2, (b.lo[1] + b.hi[1]) / 2, (b.lo[2] + b.hi[2]) / 2]);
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
  const radius = found ? found.r - (cfg.steer?.tube ?? 0.016) : ds[Math.floor(ds.length * 0.985)] - (cfg.steer?.tube ?? 0.016);
  const zf = axis, xf = [1, 0, 0], yf = [zf[1] * xf[2] - zf[2] * xf[1], zf[2] * xf[0] - zf[0] * xf[2], zf[0] * xf[1] - zf[1] * xf[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return {
    at: centre, tilt, radius,
    toFrame: (q, nrm = false) => { const d = nrm ? q : [q[0] - centre[0], q[1] - centre[1], q[2] - centre[2]]; return [dot(d, xf), dot(d, yf), dot(d, zf)]; },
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
      const key = `${pc}|${mid}|${kind}`;
      let g = groups.get(key);
      if (!g) groups.set(key, g = { piece: pc, prim: p, kind, I: [] });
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
    out.push({ piece: g.piece, material: p.material, mat: p.mat, kind: g.kind, P: Float32Array.from(P), N: Float32Array.from(N), UV: hasUV ? Float32Array.from(UV) : null, I: Uint32Array.from(I) });
  }
  return out;
}

/**
 * Simplify a near piece's groups together to about `target` triangles (each by the same share; small
 * ones left alone), keeping the pictures' seams and the shading; allowing more error until it's
 * near enough the target.
 */
export function simplifyNear(list, target) {
  const total = list.reduce((a, g) => a + g.I.length / 3, 0);
  if (total <= target) return list.map(g => ({ ...g }));
  // (corners at the same place with the same shading and picture, joined: a model exported face by face can't be simplified otherwise)
  let out = list.map(weld);
  for (const error of [0.01, 0.025, 0.06, 0.15, 0.3, 0.6]) {
    const now = out.reduce((a, g) => a + g.I.length / 3, 0);
    if (now <= target * 1.1) break;
    const ratio = target / now;
    out = out.map(g => {
      const n = g.I.length / 3;
      if (n < 40) return { ...g };
      const nv = g.P.length / 3, A = new Float32Array(nv * 5);
      for (let i = 0; i < nv; i++) { A[i * 5] = g.N[i * 3]; A[i * 5 + 1] = g.N[i * 3 + 1]; A[i * 5 + 2] = g.N[i * 3 + 2]; A[i * 5 + 3] = g.UV ? g.UV[i * 2] : 0; A[i * 5 + 4] = g.UV ? g.UV[i * 2 + 1] : 0; }
      const want = Math.max(24, Math.round(n * ratio)) * 3;
      const [idx] = MeshoptSimplifier.simplifyWithAttributes(g.I, g.P, 3, A, 5, [0.5, 0.5, 0.5, 1.5, 1.5], null, want, error, []);
      return { ...g, I: idx };
    });
  }
  // (a model that won't simplify so (a CAD model's thousands of loose pieces): what's still far over, by the sloppy simplifier)
  const left = out.reduce((a, g) => a + g.I.length / 3, 0);
  if (left > target * 1.3) {
    const ratio = target / left;
    out = out.map(g => {
      const n = g.I.length / 3;
      if (n < 200) return g;
      const [idx] = MeshoptSimplifier.simplifySloppy(g.I, g.P, 3, null, Math.max(60, Math.round(n * ratio)) * 3, 0.02);
      return idx.length ? { ...g, I: idx } : g;
    });
  }
  return out.map(compact);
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
    const R = tri[pi];
    for (let t = 0; t < p.I.length; t += 3) {
      if (!keep[pi][t / 3]) continue;
      const role = R.role[t / 3], look = LOOKS[role] ?? LOOKS.auto;
      const corner = i => {
        let col;
        if (look.color === "sample" || look.color === "base") {
          const f = p.mat.base;
          let s = [1, 1, 1];
          if (look.color === "sample" && p.mat.baseTex && p.UV) { const x = texel(p.mat.baseTex, p.UV[i * 2], p.UV[i * 2 + 1]); s = [lin(x[0]), lin(x[1]), lin(x[2])]; }
          col = [f[0] * s[0], f[1] * s[1], f[2] * s[2]];
          if (cfg.tint?.[role]) col = cfg.tint[role](col);
        } else col = hex((cfg.colors && cfg.colors[role]) || look.color);
        return { p: [p.P[i * 3], p.P[i * 3 + 1], p.P[i * 3 + 2]], n: [p.N[i * 3], p.N[i * 3 + 1], p.N[i * 3 + 2]], col };
      };
      T.push({ part: look.part, gloss: look.gloss ?? 0, glow: look.glow ?? 0, v: [corner(p.I[t]), corner(p.I[t + 1]), corner(p.I[t + 2])] });
    }
  });
  return T;
}

/** the far level: the careful simplifier first; what's left over by a sloppy pass on the paint, the glass and the rest apart */
function bakedLod(tris, target, label, errors, log) {
  // (as carefully as will do: each error in turn until it's within its budget; then a sloppy pass on what's left)
  // (an error that takes it far under (loose pieces pruned whole): the one before, brought down by the sloppy pass)
  let first;
  for (const error of errors) {
    const m = simplifyBaked(tris, target, label + (error === errors[0] ? "" : ` (error ${error})`), { prune: true, error }, log);
    const n = m.I.length / 3;
    if (n <= target * 1.15 && (n >= target * 0.75 || !first)) return m;
    if (n <= target * 1.15) break;
    first = m;
  }
  const back = [];
  for (let t = 0; t < first.I.length; t += 3) {
    const v = [0, 1, 2].map(k => { const i = first.I[t + k]; return { p: first.P.slice(i * 3, i * 3 + 3), n: first.N.slice(i * 3, i * 3 + 3), col: first.C.slice(i * 3, i * 3 + 3) }; });
    const i0 = first.I[t];
    back.push({ v, part: first.F[i0 * 3], gloss: first.F[i0 * 3 + 1], glow: first.F[i0 * 3 + 2] });
  }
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
  return out;
}

/** Weld coloured triangles into an indexed mesh and simplify it to about `target` triangles. */
export function simplifyBaked(tris, target, label, o = {}, log = console.log) {
  const map = new Map(), P = [], A = [], F = [], I = [];
  const q = (x, s) => Math.round(x * s);
  for (const t of tris) for (const v of t.v) {
    const key = `${q(v.p[0], 1e4)},${q(v.p[1], 1e4)},${q(v.p[2], 1e4)}|${q(v.n[0], 50)},${q(v.n[1], 50)},${q(v.n[2], 50)}|${q(v.col[0], 255)},${q(v.col[1], 255)},${q(v.col[2], 255)}|${t.part},${t.gloss},${t.glow}`;
    let i = map.get(key);
    if (i === undefined) {
      i = P.length / 3;
      map.set(key, i);
      P.push(...v.p);
      A.push(v.n[0] * 0.5, v.n[1] * 0.5, v.n[2] * 0.5, v.col[0], v.col[1], v.col[2], t.part === PART.GLASS ? 3 : t.part * 0.2);
      F.push(t.part, t.gloss, t.glow);
    }
    I.push(i);
  }
  const pos = Float32Array.from(P), attrs = Float32Array.from(A);
  let idx = Uint32Array.from(I);
  const before = idx.length / 3;
  if (before > target) {
    const flags = [...(o.prune ? ["Prune"] : [])];
    if (o.sloppy) idx = MeshoptSimplifier.simplifySloppy(idx, pos, 3, null, target * 3, o.sloppy)[0];
    else idx = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, attrs, 7, [1, 1, 1, 1.5, 1.5, 1.5, 4], null, target * 3, o.error ?? 0.2, flags)[0];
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
export async function writeCar(built, { budget = BUDGET.near, tex = 2048, extras = {}, part = "all" } = {}) {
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
    const key = `${mats.indexOf(base)}|${g.kind}`;
    let m = variants.get(key);
    if (m) return m;
    m = base ? (g.kind ? base.clone() : base) : doc.createMaterial("plain").setBaseColorFactor([0.5, 0.5, 0.5, 1]);
    const ex = { ...(m.getExtras() ?? {}) };
    if (g.kind === "glass") {
      // (glass: see-through, glossy, tinted as the model's is; no transmission pass)
      const c = m.getBaseColorFactor();
      m.setAlphaMode("BLEND").setBaseColorFactor([Math.min(c[0], 0.35) * 0.4, Math.min(c[1], 0.35) * 0.4, Math.min(c[2], 0.35) * 0.4, 0.32]).setRoughnessFactor(0.05).setMetallicFactor(0.1);
      m.setExtension("KHR_materials_transmission", null);
      m.setExtension("KHR_materials_volume", null);
      ex.role = "glass";
    } else if (g.kind.startsWith("lamp:")) { ex.role = "lamp"; ex.lamp = g.kind.slice(5); }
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
  if (part !== "lods") for (const [piece, list] of Object.entries(built.nearOut)) addNear(`near.${piece}`, simplifyNear(list, budget[piece]));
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
  }
  await doc.transform(prune({ keepExtras: true }));
  if (part === "lods") {
    // (the traffic's file: nothing of the model's own left in it, not a picture or extension something left pointing at)
    for (const t of root.listTextures()) t.dispose();
    for (const m of root.listMaterials()) if (m !== baked) m.dispose();
    for (const e of root.listExtensionsUsed()) e.dispose();
  }
  // (plain names: no maker's name, model or part number left in the file)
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
  await doc.transform(textureCompress({ encoder: sharp, targetFormat: "webp", resize: [tex, tex], quality: 82, effort: 70 }));
  scene.setExtras({ ...built.extras, ...extras, triangles: tris });
  await MeshoptEncoder.ready;
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: "medium", quantizeNormal: 8, quantizeTexcoord: 14 }));
  const out = io.registerDependencies({ "meshopt.encoder": MeshoptEncoder });
  return { bin: await out.writeBinary(doc), tris };
}

/** a picture with a square (u0 v0 u1 v1) filled: with `flat`, or the middle colour of a ring round it */
async function maskImage(bytes, [u0, v0, u1, v1], flat) {
  const img = sharp(Buffer.from(bytes));
  const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height, frac = x => x - Math.floor(x);
  const span = (a, b, n) => (b - a >= 1 ? [0, n - 1] : [Math.floor(frac(a) * n), Math.ceil((frac(a) + (b - a)) * n)]);
  const [x0, x1] = span(u0, u1, W), [y0, y1] = span(v0, v1, H);
  const pad = Math.max(2, Math.round((x1 - x0 + y1 - y0) * 0.08));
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
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const o = (((y % H) + H) % H * W + ((x % W) + W) % W) * 4;
    for (let a = 0; a < 3; a++) data[o + a] = fill[a];
  }
  return new Uint8Array(await sharp(data, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer());
}

function normalised(N) {
  const out = new Float32Array(N.length);
  for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; out[i] = N[i] / l; out[i + 1] = N[i + 1] / l; out[i + 2] = N[i + 2] / l; }
  return out;
}
