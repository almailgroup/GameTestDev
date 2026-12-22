/**
 * Kuwait's wild landmarks and its islands, on their real plans (the satellite picture for where each
 * thing stands, OpenStreetMap for the outlines; docs/places.md and docs/heritage.md say what's what):
 *
 * - the Jahra Pools Reserve: its pools (wildLand.ts) with their muddy, salty edges, the bird hides
 *   on the water and the tracks to them, the waders; the visitors' yard by the motorway;
 * - Kubbar Island: its light tower, the keepers' hut, the helipad and the tracks between them, the coral
 *   reef showing through the water along its south-east shore, the boats at anchor, the terns;
 * - Failaka's, in siteFailaka.ts (in the same table here).
 *
 * The reeds, the salt bushes and the tamarisks round them aren't drawn here: flora/plan.ts plants them.
 */
import { Faces } from "./siteEarth";
import { rng, type Kit } from "../kit/Kit";
import { plantSkyLight } from "../env/skySpots";
import { sitePoint, type P2 } from "./sites";
import type { SiteCtx } from "./siteBuilders";
import { coot, tern, wader, WADERS, type Wader } from "./birds";
import { hang, lamp, tree } from "./siteBuildersExtra";
import { band, blend, linear, raise, sheet, sheetSteps, solidPlan, track } from "./siteShapes";
import { launch } from "./boats";
import { pond } from "./siteWater";
import { FAILAKA_BUILDERS } from "./siteFailaka";
import { DITCH, DITCH_HALF, dug, HIDE_TRACKS, inRing, KUBBAR_TRACKS, POOL_ISLETS, POOLS, RESERVE, ringEdge, ringOf, SALT_HALF, SALT_PAN, TRACK_HALF, type Ring } from "./wildLand";

type Steps = Generator<void, void, unknown>;
const TAU = Math.PI * 2;
const TIMBER = "#8a6f52", TIMBER_DARK = "#5f4a36", CREAM = "#e8dcc2", CREAM_DARK = "#d6c8a8", ROOF_GREY = "#8f948f", MUD_WET = "#5d5340", MUD_DRY = "#a08c69", SALT = "#ddd6c4", SAND = "#cdb98f", SAND_EDGE = "#c2ab80", STONE = "#a89f8d";

// ---- the pools -------------------------------------------------------------------------------------

/** how deep the water lies over the ground as it's drawn, m: wading depth, so what stands in it stands on the bottom */
const DEEP = 0.16;
/** how high the water stands at a point of the frame: over the bottom as it was before it was dug (wildLand.ts) */
const level = (c: SiteCtx, u: number, v: number): number => c.ground(u, v) + dug(...sitePoint(c.site, u, v)) + DEEP;

/** a pool's water in the middle of it, by name: the big one milky green, the southern ones dark, the lagoon pale over its salt */
const WATERS: Record<string, string> = { main: "#7d8c7c", south: "#4a5c5c", west: "#4d5e59", dark: "#465857", lagoon: "#93a59c", far: "#53645f" };

/** one of the reserve's pools, (u, v) the reserve's own origin in this frame: its water, wet mud round it and the salt that dries on its north shore */
function* pool(k: Kit, c: SiteCtx, name: string, u: number, v: number): Steps {
  const own = (r: readonly P2[]) => r.map(([x, z]) => [x + u, z + v] as P2);
  const ring = own(POOLS[name]!), edge = ringOf(ring), holes = name === "main" ? POOL_ISLETS.map(own) : [], isles = holes.map(ringOf);
  const deep = linear(WATERS[name] ?? "#4a5b56"), shallow = blend(deep, linear(MUD_WET), 0.55), big = edge.x1 - edge.x0 > 60;
  yield;
  k.lod(0); k.skin(pond());
  yield* sheetSteps(k, ring, holes, big ? 13 : 8, (x, z) => {
    let d = ringEdge(edge, x, z);
    for (const h of isles) d = Math.min(d, ringEdge(h, x, z));
    const t = Math.min(1, d / 11), w = 0.5 + 0.5 * Math.sin(x * 0.05 + Math.sin(z * 0.07) * 1.7) * Math.sin(z * 0.043 + 1.3);
    return { y: level(c, x, z), col: blend(blend(shallow, deep, t), [0.36, 0.42, 0.34], 0.12 * w * t), gloss: 0.12 + 0.62 * t };
  });
  k.skin(null);
  yield;
  // the mud: wet and dark at the water's edge, dry and pale farther up; white with salt here and there on the north shore
  const wet = linear(MUD_WET), dry = linear(MUD_DRY), salt = linear(SALT), cz = (edge.z0 + edge.z1) / 2, turn = shoelace(ring) > 0 ? 1 : -1;
  // (its dry edge ragged: tongues of mud running out into the reeds; along, the ring once round comes back to where it began)
  const line = (r: readonly P2[], s: number, out: number, salted: boolean) => {
    const round = r.reduce((n, p, i) => { const q = r[(i + 1) % r.length]!; return n + Math.hypot(q[0] - p[0], q[1] - p[1]); }, 0), f = (m: number) => Math.round(round / m) * TAU / round;
    const a1 = f(23), a2 = f(9.7), a3 = f(4.9);
    band(k, r, true, s * 0.02, s * out, (x, z, t, along) => {
      const north = salted && z < cz ? Math.max(0, Math.sin(along * 0.07 + 1) * 1.4 - 0.55) : 0;
      return { y: t ? c.ground(x, z) + 0.03 : level(c, x, z), col: t ? blend(dry, salt, Math.min(0.5, north)) : blend(wet, salt, Math.min(0.75, north)), gloss: t ? 0 : 0.45 };
    }, along => 0.75 + 0.3 * Math.sin(along * a1 + 1) + 0.22 * Math.sin(along * a2 + 2) + 0.16 * Math.sin(along * a3));
  };
  line(big ? fine([...ring, ring[0]!], 2.6).slice(0, -1) : ring, turn, big ? 4 : 2.6, true);
  for (const h of holes) line(h, shoelace(h) > 0 ? -1 : 1, 2.5, false);
}
/** (+: the ring runs clockwise seen from above, its outside on the left) */
function shoelace(r: readonly P2[]): number {
  let s = 0;
  r.forEach((a, i) => { const b = r[(i + 1) % r.length]!; s += a[0] * b[1] - b[0] * a[1]; });
  return s;
}

/**
 * Sedge and young reeds along a pool's edge where it's kept open for the view, within `r` m of (x, z): in
 * tufts, thick in places and thin in others, from a stride out in the water to a few up the mud, none on `keep`
 */
function* sedge(k: Kit, c: SiteCtx, ring: readonly P2[], x: number, z: number, r: number, seed: number, keep: (x: number, z: number) => boolean): Steps {
  const q = rng(seed), out = shoelace(ring) > 0 ? 1 : -1, shore = fine([...ring, ring[0]!], 1.1), root = linear("#59602f"), tips = [linear("#8d8d4b"), linear("#a59a62"), linear("#76803f")];
  let blade = new Faces(), had = 0;
  k.skin(null);
  for (let i = 1; i < shore.length; i++) {
    const a = shore[i - 1]!, b = shore[i]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, away = Math.hypot(b[0] - x, b[1] - z);
    if (away > r) continue;
    const nx = (b[1] - a[1]) / L * out, nz = -(b[0] - a[0]) / L * out, thick = 0.5 + 0.5 * Math.sin(i * 0.37 + seed) + 0.35 * Math.sin(i * 0.91);
    for (let n = Math.floor(thick * 5 + q()); n > 0; n--) {
      const w = -0.8 + q() * (0.4 + 0.6 * q()) * 5.4, u = b[0] + nx * w + (q() - 0.5), v = b[1] + nz * w + (q() - 0.5);
      if (keep(u, v)) continue;
      const y = c.ground(u, v), tall = (0.35 + q() * 0.5) * (away > r * 0.55 ? 1.5 : 1), tip = tips[Math.floor(q() * 3)]!;
      for (let j = 0, m = 5 + Math.floor(q() * 3); j < m; j++) {
        const e = q() * TAU, o = q() * 0.2, h = tall * (0.7 + q() * 0.5), lean = 0.06 + q() * 0.32, t = 0.012 + q() * 0.01, cx = -Math.sin(e) * t, cz = Math.cos(e) * t, bu = u + Math.cos(e) * o, bv = v + Math.sin(e) * o, X = bu + Math.cos(e) * lean, Z = bv + Math.sin(e) * lean, sd = j % 2 ? 1 : -1;
        blade.quad([bu - cx, y - 0.05, bv - cz], [bu + cx, y - 0.05, bv + cz], [X + cx * 0.3, y + h, Z + cz * 0.3], [X - cx * 0.3, y + h, Z - cz * 0.3], root, root, tip, tip, Math.cos(e) * sd, 0.2 * sd, Math.sin(e) * sd, 0);
      }
      if (++had % 24 === 0) { blade.put(k, 1); blade = new Faces(); yield; }
    }
  }
  blade.put(k, 1);
}

/** is (x, z) in the box round (cx, cz), turned by `yaw`, `w` and `d` its half width and depth? */
function inBox(x: number, z: number, cx: number, cz: number, yaw: number, w: number, d: number): boolean {
  const u = x - cx, v = z - cz, S = Math.sin(yaw), C = Math.cos(yaw);
  return Math.abs(u * C - v * S) < w && Math.abs(u * S + v * C) < d;
}

/** a flock standing about in the shallows round (x, z) within r: `n` birds of a kind, a yard or two apart, on the bottom; clear of `keep` */
function* flock(k: Kit, c: SiteCtx, water: readonly Ring[], b: Wader, x: number, z: number, r: number, n: number, seed: number, far: boolean, near = 0.6): Steps {
  const q = rng(seed), had: P2[] = [];
  for (let i = 0, tries = 0; i < n && tries < n * 14; tries++) {
    const a = q() * TAU, d = Math.sqrt(q()) * r, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
    if (!water.some(w => inRing(w, px, pz) && ringEdge(w, px, pz) > near) || had.some(p => Math.hypot(p[0] - px, p[1] - pz) < 0.55 + b.body)) continue;
    had.push([px, pz]);
    const s = 0.9 + q() * 0.2, yaw = q() * TAU, id = seed + i++;
    // (none wades in deeper than its legs let it: over that depth it's stood a little up the slope of the bottom)
    k.place(px, Math.max(c.ground(px, pz), level(c, px, pz) - b.leg * 0.62), pz, yaw, () => wader(k, b, id, far), s);
    if (i % 12 === 11) yield;
  }
}
/** coots and ducks afloat round (x, z) */
function afloat(k: Kit, c: SiteCtx, water: readonly Ring[], x: number, z: number, r: number, n: number, seed: number): void {
  const q = rng(seed);
  for (let i = 0; i < n; i++) {
    const a = q() * TAU, d = Math.sqrt(q()) * r, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
    if (water.some(w => inRing(w, px, pz) && ringEdge(w, px, pz) > 1.5)) k.place(px, level(c, px, pz), pz, q() * TAU, () => coot(k, seed + i, q() < 0.35), 0.95 + q() * 0.2);
  }
}

// ---- the hides -------------------------------------------------------------------------------------

/**
 * The hide out on the water: six-sided, on posts, a boarded wall round it chest high with the slots to
 * watch from over it, a low grey roof; its entrance and the railed walkway to it along the frame's +z,
 * down to the track `len` m off, `drop` m below the deck (y = 0 is the deck).
 */
function waterHide(k: Kit, c: SiteCtx, len: number, down: number): void {
  const R = 3.1, side = R, ap = R * Math.cos(Math.PI / 6), at = (i: number, r = R): P2 => [Math.sin((i + 0.5) * TAU / 6) * r, Math.cos((i + 0.5) * TAU / 6) * r];
  k.lod(0);
  // the deck, and the walkway down to the track (its last metres sloping)
  k.cyl(0, -0.22, 0, R + 0.25, 0.22, "#a18b6b", { seg: 6 });
  const flatTo = Math.max(ap + 0.5, len - 3.2), W = 1.9;
  // (boards across it, each a shade of its own, on two bearers; short of the deck's own edge)
  const along = (z: number) => z <= flatTo ? 0 : -down * (z - flatTo) / (len - flatTo), edge = (R + 0.25) * Math.cos(Math.PI / 6) + 0.012, n = Math.round((len - edge) / 0.21), B = ["#a99373", "#9c8666", "#b39d7c", "#937d5f", "#a68f6e"], q = rng(83);
  for (let i = 0; i < n; i++) {
    const z0 = edge + (len - edge) * i / n, z1 = edge + (len - edge) * (i + 1) / n - 0.012, y0 = along(z0), y1 = along(z1), e = W / 2 + (q() - 0.5) * 0.05, col = B[Math.floor(q() * 5)]!;
    k.quad([-e, y1, z1], [e, y1, z1], [e, y0, z0], [-e, y0, z0], col);
    for (const s of [-1, 1]) k.quad(s > 0 ? [e, y1 - 0.05, z1] : [-e, y0 - 0.05, z0], s > 0 ? [e, y0 - 0.05, z0] : [-e, y1 - 0.05, z1], s > 0 ? [e, y0, z0] : [-e, y1, z1], s > 0 ? [e, y1, z1] : [-e, y0, z0], TIMBER_DARK);
  }
  for (const s of [-1, 1]) { k.box(s * (W / 2 - 0.3), -0.24, (ap + flatTo) / 2, 0.12, 0.18, flatTo - ap, TIMBER_DARK); k.beam(s * (W / 2 - 0.3), -0.15, flatTo, s * (W / 2 - 0.3), -down - 0.13, len, 0.12, TIMBER_DARK, { tall: 0.18 }); }
  for (let i = 0; i < 4; i++) k.solid(0, flatTo + (len - flatTo) * (i + 0.5) / 4, W, (len - flatTo) / 4 + 0.02, -down - 0.5, -down * (i + 1) / 5);
  k.solid(0, (ap + flatTo) / 2, W, flatTo - ap + 0.3, -1.4, 0);
  for (const a of [0, TAU / 6, TAU / 3]) k.solid(0, 0, side, ap * 2, -1.4, 0, a);
  // posts down through the water to the mud
  k.lod(1);
  for (let i = 0; i < 6; i++) { const [x, z] = at(i, R - 0.1); k.cyl(x, -1.5, z, 0.11, 4.15, TIMBER, { seg: 5, caps: false }); }
  const posts = Math.max(2, Math.round((len - ap - 0.5) / 1.6));
  for (let i = 0; i <= posts; i++) for (const s of [-1, 1]) { const z = ap + 0.4 + (len - ap - 0.5) * i / posts; k.cyl(s * (W / 2 - 0.05), -1.5, z, 0.07, 2.52 + along(z), TIMBER, { seg: 5, caps: false }); }
  // the walls (all but the entrance side): boards to 1.05 m, the slots, boards again under the eaves
  for (let i = 0; i < 6; i++) {
    const m = (i + 1) * TAU / 6;
    k.place(Math.sin(m) * ap, 0, Math.cos(m) * ap, m, () => {
      if (i === 5) return;
      k.lod(0);
      k.box(0, 0, 0, side, 1.08, 0.09, TIMBER);
      k.box(0, 1.72, 0, side, 0.78, 0.09, TIMBER);
      k.solid(0, 0, side, 0.16, 0, 2.5);
      k.lod(2);
      for (const y of [0.27, 0.54, 0.81, 2.0, 2.25]) k.box(0, y, 0.05, side, 0.02, 0.02, TIMBER_DARK);
      k.box(0, 1.08, -0.12, side - 0.3, 0.05, 0.3, "#a58a68");
      for (const x of [-0.95, 0, 0.95]) k.box(x, 1.13, 0, 0.07, 0.6, 0.08, TIMBER_DARK);
      if (i === 1 || i === 3) { k.box(0, 0.42, -0.75, side - 0.9, 0.06, 0.36, "#a58a68"); for (const x of [-0.9, 0.9]) k.box(x, 0, -0.75, 0.08, 0.42, 0.3, TIMBER_DARK); }
    });
  }
  // the roof, its eaves well out
  k.lod(0);
  for (let i = 0; i < 6; i++) {
    const [ax, az] = at(i, R + 0.75), [bx, bz] = at(i + 1, R + 0.75);
    k.tri([ax, 2.5, az], [bx, 2.5, bz], [0, 3.45, 0], i % 2 ? ROOF_GREY : "#878c88");
    k.tri([bx, 2.44, bz], [ax, 2.44, az], [0, 3.2, 0], TIMBER_DARK);
    k.quad([ax, 2.44, az], [bx, 2.44, bz], [bx, 2.5, bz], [ax, 2.5, az], TIMBER_DARK);
  }
  k.solid(0, 0, R * 1.7, R * 1.7, 2.5, 3.0);
  // the walkway's rails
  k.lod(1);
  for (const s of [-1, 1]) {
    for (const y of [0.32, 0.64, 0.97]) { k.box(s * (W / 2 - 0.05), y, (ap + flatTo) / 2 + 0.1, 0.07, 0.07, flatTo - ap - 0.2, TIMBER); k.beam(s * (W / 2 - 0.05), y + 0.035, flatTo, s * (W / 2 - 0.05), y + 0.035 - down, len - 0.08, 0.07, TIMBER); }
    k.solid(s * (W / 2 - 0.05), (ap + flatTo) / 2 + 0.1, 0.1, flatTo - ap - 0.2, 0, 1.05);
    for (let i = 0; i < 3; i++) k.solid(s * (W / 2 - 0.05), flatTo + (len - flatTo) * (i + 0.5) / 3, 0.1, (len - flatTo) / 3, -down - 0.4, 1.05 - down * (i + 0.5) / 3);
  }
  lamp(k, c.life, -W / 2 - 0.35, len - 0.4, 2.6, -down - 0.05, TIMBER_DARK);
  hang(k, c.life, "browse", 0, 0.2, Math.PI, 3, 1.6);
}

/**
 * One of the reserve's longer hides: a curved cream screen on a stony mound at the water's end of its own
 * track, the bow of it towards the water (the frame's +z), its flat cream roof over a floor open behind.
 */
function screenHide(k: Kit, c: SiteCtx, ground: (x: number, z: number) => number): void {
  const N = 6, w = 2.5, turn = 0.13, R = w / 2 / Math.tan(turn / 2), D = 4.2, H = 2.75;
  const each = (f: (i: number) => void) => { for (let i = 0; i < N; i++) { const a = (i - (N - 1) / 2) * turn; k.place(Math.sin(a) * R, 0, Math.cos(a) * R - R, a, () => f(i)); } };
  each(i => {
    k.lod(0);
    k.box(0, -0.8, -D / 2 + 0.15, w + 0.28, 0.8 + 0.09, D, "#8c7c62");
    // (its floor's boards, running to the screen)
    for (let j = 0; j < 9; j++) { const p = w + 0.28, x = -p / 2 + p * (j + 0.5) / 9; k.box(x, 0.08 + (i % 2) * 0.006, -D / 2 + 0.15, p / 9 - 0.02, 0.025, D - 0.04, ["#b09a78", "#a28b69", "#b8a382", "#99835f"][(i * 5 + j * 3) % 4]!); }
    k.box(0, H, -D / 2 + 0.3, w + 0.36, 0.28, D + 1.1, CREAM);
    k.solid(0, -D / 2 + 0.15, w + 0.2, D, -0.8, 0.1);
    k.solid(0, -D / 2 + 0.3, w + 0.2, D + 1, H, H + 0.28);
    // the screen: solid to 1 m, the long slot, solid to the roof
    k.box(0, 0.1, 0, w + 0.03, 0.95, 0.22, CREAM);
    k.box(0, 1.55, 0, w + 0.03, H - 1.55, 0.22, CREAM);
    k.solid(0, 0, w + 0.03, 0.24, 0, H);
    if (i === 0 || i === N - 1) { const s = i ? 1 : -1; k.box(s * (w / 2 - 0.05), 0.1, -1.3, 0.2, H - 0.1, 2.6, CREAM_DARK); k.solid(s * (w / 2 - 0.05), -1.3, 0.22, 2.6, 0, H); }
    k.lod(1);
    k.box(-w / 2, 0.1, -D + 0.35, 0.16, H - 0.1, 0.16, CREAM_DARK);
    if (i === N - 1) k.box(w / 2, 0.1, -D + 0.35, 0.16, H - 0.1, 0.16, CREAM_DARK);
    // (the screen's cladding: boards on both faces of it, with the frame's posts; the beam under the roof)
    k.lod(1);
    for (const f of [-1, 1]) {
      for (const [y0, y1] of [[0.14, 1.03], [1.58, H - 0.02]] as const) for (let y = y0, j = 0; y < y1 - 0.05; y += 0.19, j++) k.box(0, y, f * 0.118, w - 0.02, Math.min(0.172, y1 - y), 0.03, ["#e6d9bd", "#d9caa9", "#e0d2b3", "#d2c29f"][(i * 3 + j * 2 + (f > 0 ? 1 : 0)) % 4]!);
      k.box(-w / 2, 0.1, f * 0.15, 0.11, H - 0.1, 0.05, CREAM_DARK);
    }
    k.box(0, H - 0.16, -D + 0.35, w + 0.1, 0.16, 0.14, TIMBER);
    k.lod(2);
    for (let z = -D + 0.7; z < -0.4; z += 0.62) k.box(0, H - 0.1, z, w + 0.1, 0.1, 0.08, TIMBER);
    k.box(0, 1.05, -0.05, w, 0.06, 0.5, "#a58a68");
    k.box(w / 2, 1.1, 0, 0.1, 0.45, 0.2, CREAM_DARK);
    if (i % 2) { k.box(0, 0.5, -0.95, 1.8, 0.07, 0.36, "#a58a68"); for (const x of [-0.7, 0.7]) k.box(x, 0.1, -0.95, 0.08, 0.4, 0.3, TIMBER_DARK); }
  });
  // the stones round the mound's toe, on the water's side
  const q = rng(41);
  k.lod(1);
  for (let i = 0; i < 26; i++) {
    const a = -1.5 + 3 * i / 25, r = 9.6 + q() * 1.8, x = Math.sin(a) * r, z = Math.cos(a) * r - 6.5, s = 0.45 + q() * 0.55;
    k.place(x, ground(x, z), z, q() * TAU, () => k.ball(0, s * 0.12, 0, s, i % 3 ? STONE : "#97907f", { seg: 5, squash: 0.62 }));
  }
  lamp(k, c.life, -8.4, -4.6, 3, 0, "#6b6f70");
  hang(k, c.life, "browse", 0, -1.3, 0, 4, 2.2, 0.1);
}

/** one of the open six-seater carts the reserve's visitors are driven round in */
function tourCart(k: Kit): void {
  k.lod(1);
  k.box(0, 0.32, 0, 1.25, 0.28, 3.5, "#f2f1ec");
  k.box(0, 0.6, 1.5, 1.2, 0.35, 0.5, "#f2f1ec");
  k.box(0, 1.92, -0.1, 1.35, 0.07, 3.2, "#e9e7de");
  for (const x of [-0.58, 0.58]) for (const z of [-1.55, 1.3]) k.box(x, 0.6, z, 0.05, 1.32, 0.05, "#3a3d40");
  for (const z of [-1.2, -0.2, 0.8]) { k.box(0, 0.6, z, 1.15, 0.2, 0.5, "#6e5a44"); k.box(0, 0.8, z - 0.24, 1.15, 0.42, 0.08, "#6e5a44"); }
  k.lod(2);
  for (const x of [-0.56, 0.56]) for (const z of [-1.2, 1.25]) k.cyl(x - 0.09, 0.24, z, 0.24, 0.18, "#1f2022", { axis: "x", seg: 9 });
  k.quad([-0.55, 0.98, 1.4], [0.55, 0.98, 1.4], [0.55, 1.75, 1.28], [-0.55, 1.75, 1.28], "#a9c3cc", { both: true, gloss: 0.7 });
  k.solid(0, 0, 1.3, 3.5, 0, 1.95);
}

/** a board of the reserve's (its birds), its face along +z */
function board(k: Kit, ar: string, en: string): void {
  k.lod(1);
  for (const x of [-0.75, 0.75]) k.box(x, 0, 0, 0.1, 1.75, 0.1, TIMBER_DARK);
  k.sign(0, 0.85, 0.06, 1.7, 0.85, { ar, en, style: "plate", bg: "#2f5a45", fg: "#f4efe0" }, { night: 0.2, double: true });
  k.solid(0, 0, 1.7, 0.14, 0, 1.75);
}

/** the main pool and the hide on it, the two dark pools across the track */
export function* reserveMain(k: Kit, c: SiteCtx): Steps {
  const g = (x: number, z: number) => c.ground(x, z), water = ["main", "west", "dark"].map(n => ringOf(POOLS[n]!));
  yield* pool(k, c, "main", 0, 0);
  yield* pool(k, c, "west", 0, 0);
  yield* pool(k, c, "dark", 0, 0);
  // the hide, its walkway to the track's edge
  const hx = -0.5, hz = -1.5, yaw = 0.511, len = 6.8, ex = hx + Math.sin(yaw) * len, ez = hz + Math.cos(yaw) * len;
  const deck = Math.max(level(c, hx, hz), level(c, hx - 3, hz - 3), level(c, hx + 3, hz)) + 0.42;
  k.place(hx, deck, hz, yaw, () => waterHide(k, c, len, deck - g(ex, ez) - 0.04));
  yield;
  // (not under the hide, on its walkway or before the board)
  yield* sedge(k, c, POOLS.main!, 0, 0, 42, 977, (x, z) => Math.hypot(x - hx, z - hz) < 3.8 || inBox(x, z, (hx + ex) / 2, (hz + ez) / 2, yaw, 1.3, len / 2 + 0.8) || Math.hypot(x - 13.6, z + 5.6) < 1.8);
  k.place(13.6, g(13.6, -5.6), -5.6, 0.95, () => board(k, "طيور المحمية", "Birds of the Reserve"));
  hang(k, c.life, "chat", 7.4, 4, 2.4, 2, 1.4, g(7.4, 4));
  yield;
  // the flamingos, a loose crowd of them out from the hide and more up the pool's north arm
  const F = WADERS.flamingo;
  yield* flock(k, c, water, F, -22, -46, 17, 26, 11, true, 3);
  yield;
  yield* flock(k, c, water, F, 8, -84, 15, 14, 71, true, 3);
  yield* flock(k, c, water, WADERS.young, -30, -58, 14, 7, 211, true, 3);
  yield;
  yield* flock(k, c, water, F, 74, -190, 20, 16, 131, true, 2);
  yield* flock(k, c, water, F, -110, 20, 22, 12, 171, true, 3);
  yield;
  // herons and egrets along the reeds' edges, stilts in the mud by the hide, coots and ducks out on the open water
  yield* flock(k, c, water, WADERS.heron, -58, 26, 16, 3, 301, true, 0.4);
  yield* flock(k, c, water, WADERS.heron, 40, -62, 14, 3, 321, true, 0.4);
  yield* flock(k, c, water, WADERS.egret, 10, -16, 12, 4, 341, true, 0.4);
  yield* flock(k, c, water, WADERS.egret, -150, -20, 20, 5, 361, true, 0.4);
  yield* flock(k, c, water, WADERS.stilt, 12, -20, 13, 9, 401, false, 0.3);
  yield* flock(k, c, water, WADERS.stilt, -20, 8, 10, 7, 431, false, 0.3);
  yield;
  afloat(k, c, water, -14, -24, 20, 16, 501);
  afloat(k, c, water, -80, -50, 30, 14, 541);
  afloat(k, c, water, -120, 195, 30, 12, 571);
  yield* flock(k, c, water, WADERS.heron, -225, 250, 30, 3, 601, true, 0.5);
}

/** a line with a point at least every `step` m along it */
function fine(l: readonly P2[], step: number): P2[] {
  const out: P2[] = [l[0]!];
  for (let i = 1; i < l.length; i++) {
    const a = l[i - 1]!, b = l[i]!, n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let j = 1; j <= n; j++) out.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]);
  }
  return out;
}
/** a sandy track on a low bank, `lift` m over the ground, its sides sloping off; run down to the ground over the first and last `from`, `to` m (0: not) */
function* bank(k: Kit, c: SiteCtx, line: readonly P2[], lift: number, from: number, to: number): Steps {
  const l = fine(line, 6), at: number[] = [0];
  for (let i = 1; i < l.length; i++) at.push(at[i - 1]! + Math.hypot(l[i]![0] - l[i - 1]![0], l[i]![1] - l[i - 1]![1]));
  const L = at[at.length - 1]!, up = (s: number) => 0.05 + (lift - 0.05) * Math.min(1, from ? s / from : 1, to ? (L - s) / to : 1);
  const A = linear(SAND), B = linear(SAND_EDGE), M = linear(MUD_DRY), h = TRACK_HALF;
  k.lod(0);
  // (the crown, a strip between the wheels' ruts a touch paler; the shoulders)
  const ruts = blend(A, B, 0.7);
  for (const s of [-1, 1]) {
    band(k, l, false, 0, s * h * 0.5, (x, z, t, d) => ({ y: c.ground(x, z) + up(d) + (t ? 0 : 0.03), col: t ? ruts : A }));
    band(k, l, false, s * h * 0.5, s * h, (x, z, _t, d) => ({ y: c.ground(x, z) + up(d), col: _t ? A : ruts }));
    band(k, l, false, s * h, s * (h + 1.5), (x, z, t, d) => ({ y: c.ground(x, z) + (t ? -0.03 : up(d)), col: t ? M : B }), d => 0.85 + 0.2 * Math.sin(d * 0.23) + 0.15 * Math.sin(d * 0.61));
  }
  yield;
  for (let i = 0; i + 1 < l.length; i++) {
    const a = l[i]!, b = l[i + 1]!, x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2, y = c.ground(x, z), u = up((at[i]! + at[i + 1]!) / 2), d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (u < 0.1) continue;
    k.place(x, y, z, Math.atan2(b[0] - a[0], b[1] - a[1]), () => { k.solid(0, 0, h * 2, d + 0.1, -0.4, u); k.solid(0, 0, h * 2 + 1.5, d + 0.1, -0.4, u * 0.5); });
  }
}

/** the southern pools, the two curved hides on their mounds and the sandy tracks to them */
export function* reserveSouth(k: Kit, c: SiteCtx): Steps {
  const u = RESERVE[0] - c.site.x, v = RESERVE[1] - c.site.z, g = (x: number, z: number) => c.ground(x + u, z + v);
  const water = ["south", "reedy", "deep"].map(n => ringOf(POOLS[n]!.map(([x, z]) => [x + u, z + v] as P2)));
  yield* pool(k, c, "south", u, v);
  yield* pool(k, c, "reedy", u, v);
  yield* pool(k, c, "deep", u, v);
  // (the tracks' lower ends start on the reserve's own round)
  k.lod(0);
  const own = (t: readonly P2[]) => t.map(([x, z]) => [x + u, z + v] as P2);
  for (const t of HIDE_TRACKS.slice(0, 2)) { track(k, c, own(t), TRACK_HALF * 2, SAND, SAND_EDGE); yield; }
  // the pair of banks down the height of the beds and the branch off them to the east hide; the ditch between them, the salt along them
  for (const [i, t] of HIDE_TRACKS.slice(2).entries()) { yield* bank(k, c, own(t), [0.32, 0.36, 0.26, 0.22][i]!, i < 2 ? 14 : 0, 14); yield; }
  k.lod(0);
  const wet = linear(MUD_WET), dry = linear(MUD_DRY), salt = linear(SALT), pan = own(fine(SALT_PAN, 6)), cut = own(fine(DITCH, 6)), ooze = linear("#4a4f45");
  for (const s of [-1, 1]) {
    band(k, cut, false, s * 0.8, s * (DITCH_HALF + 0.7), (x, z, t, l) => ({ y: c.ground(x, z) + (t ? 0.02 : 0.07), col: t ? blend(dry, salt, 0.35 + 0.3 * Math.sin(l * 0.11)) : wet, gloss: t ? 0 : 0.5 }), l => 0.8 + 0.25 * Math.sin(l * 0.31) + 0.15 * Math.sin(l * 0.83));
    band(k, pan, false, 0, s * 4, (x, z, t, l) => ({ y: c.ground(x, z) + 0.06, col: t ? blend(salt, dry, 0.12 + 0.12 * Math.sin(l * 0.09)) : salt }));
    band(k, pan, false, s * 4, s * SALT_HALF, (x, z, t, l) => ({ y: c.ground(x, z) + (t ? 0.02 : 0.06), col: t ? dry : blend(salt, dry, 0.12 + 0.12 * Math.sin(l * 0.09)) }), l => 0.8 + 0.35 * Math.sin(l * 0.13) + 0.2 * Math.sin(l * 0.37));
  }
  band(k, cut, false, -0.8, 0.8, (x, z) => ({ y: c.ground(x, z) + 0.07, col: ooze, gloss: 0.85 }));
  yield;
  // the hides: the west one looks north-east up the pool, the east one north-west over it
  const hides: readonly [number, number, number][] = [[-197, 409, 2.8], [20, 441, -2.4]];
  for (const [x, z, yaw] of hides) {
    const y = Math.max(g(x, z), g(x + 5, z), g(x - 5, z), g(x, z + 5), g(x, z - 5)) + 0.12;
    // (a turning place of packed sand behind it)
    const bx = x - Math.sin(yaw) * 9, bz = z - Math.cos(yaw) * 9;
    k.lod(0);
    sheet(k, Array.from({ length: 14 }, (_, i) => { const a = i / 14 * TAU, r = 9 + Math.sin(i * 2.4) * 0.8; return [bx + u + Math.sin(a) * r, bz + v + Math.cos(a) * r] as P2; }), [], 5, (px, pz) => ({ y: c.ground(px, pz) + 0.08, col: linear(SAND) }));
    k.place(x + u, y, z + v, yaw, () => {
      screenHide(k, c, (px, pz) => { const a = x + u + px * Math.cos(yaw) + pz * Math.sin(yaw), b = z + v - px * Math.sin(yaw) + pz * Math.cos(yaw); return c.ground(a, b) - y; });
    });
    k.place(bx + u + 3, g(bx + 3, bz + 2), bz + v + 2, yaw + 1.9, () => tourCart(k));
    yield;
  }
  yield* flock(k, c, water, WADERS.flamingo, -120 + u, 372 + v, 22, 14, 811, true, 3);
  yield* flock(k, c, water, WADERS.heron, -160 + u, 380 + v, 26, 4, 841, true, 0.5);
  yield;
  yield* flock(k, c, water, WADERS.egret, -4 + u, 425 + v, 22, 6, 861, true, 0.5);
  yield* flock(k, c, water, WADERS.stilt, 4 + u, 436 + v, 14, 8, 881, false, 0.4);
  yield;
  afloat(k, c, water, -130 + u, 345 + v, 28, 18, 901);
  afloat(k, c, water, 10 + u, 200 + v, 26, 12, 931);
}

/** the eastern pools and the salt lagoon towards the bay, where the great flocks of flamingos stand; the second hide on the water */
export function* reserveEast(k: Kit, c: SiteCtx): Steps {
  const u = RESERVE[0] - c.site.x, v = RESERVE[1] - c.site.z, g = (x: number, z: number) => c.ground(x + u, z + v), names = ["east1", "east2", "east3", "east4", "lagoon"];
  const water = names.map(n => ringOf(POOLS[n]!.map(([x, z]) => [x + u, z + v] as P2)));
  for (const n of names) yield* pool(k, c, n, u, v);
  const hx = 466.5, hz = 81, tx = 460.5, tz = 64.5, yaw = Math.atan2(tx - hx, tz - hz), len = Math.hypot(tx - hx, tz - hz);
  const deck = Math.max(level(c, hx + u, hz + v), g(tx, tz) - 0.04, level(c, hx + 3 + u, hz + 3 + v)) + 0.42;
  k.place(hx + u, deck, hz + v, yaw, () => waterHide(k, c, len, deck - g(tx, tz) - 0.04));
  yield;
  for (const [x, z, r, n, s] of [[900, 210, 34, 34, 1], [960, 235, 30, 30, 2], [1010, 270, 26, 22, 3], [1070, 335, 22, 14, 4]] as const) { yield* flock(k, c, water, WADERS.flamingo, x + u, z + v, r, n, 1000 + s * 100, true, 4); yield; }
  yield* flock(k, c, water, WADERS.young, 930 + u, 260 + v, 26, 10, 1501, true, 3);
  yield* flock(k, c, water, WADERS.stilt, 480 + u, 88 + v, 14, 8, 1531, false, 0.4);
  yield* flock(k, c, water, WADERS.heron, 372 + u, 5 + v, 14, 2, 1551, true, 0.5);
}

// ---- the visitors' yard ----------------------------------------------------------------------------

/** a car shade: `n` white stretched canopies in a row along x, each `w` across, over bays `d` deep, on cantilevered posts at the back (−z) */
export function carShades(k: Kit, n: number, w: number, d: number): void {
  for (let i = 0; i < n; i++) k.place((i - (n - 1) / 2) * w, 0, 0, 0, () => {
    k.lod(0);
    const a = w / 2 - 0.12, m = 3.05, e = 2.45, b = d / 2;
    k.quad([-a, e, b], [0, m, b * 0.8], [0, m, -b * 0.8], [-a, e, -b], "#eef0ee", { both: true });
    k.quad([0, m, b * 0.8], [a, e, b], [a, e, -b], [0, m, -b * 0.8], "#e6e9e8", { both: true });
    k.lod(1);
    for (const x of [-a, a]) { k.box(x, 0, -b + 0.2, 0.14, 2.5, 0.14, "#9aa0a3"); k.beam(x, 2.42, -b + 0.2, x, 2.42, b, 0.09, "#9aa0a3"); k.solid(x, -b + 0.2, 0.2, 0.2, 0, 2.5); }
  });
}

/** the visitor centre's outline, the fence and the gate between them (its own metres, from OpenStreetMap) */
const CENTRE: P2[] = [[-10.3, 1.9], [8.6, 7.9], [14.4, 5.4], [16.4, 14.4], [25.1, 11.1], [19.4, -7.9], [23.7, -9.2], [20.6, -15.4], [9.6, -11.8], [-7.1, -15.2], [-9.6, -6.1], [-15.3, -5.7], [-15.2, -9], [-23, -5.2], [-20.7, 4.3]];

/**
 * The visitor centre at the reserve's gate: a low cream building of blocks at angles to each other, a
 * skylight over its hall, its door on the yard to the north; the walled yard, the shaded cars, the gate.
 */
export function* reserveCentre(k: Kit, c: SiteCtx): Steps {
  const g = (x: number, z: number) => c.ground(x, z), base = Math.max(...CENTRE.map(p => g(...p))) + 0.12, low = Math.min(...CENTRE.map(p => g(...p))) - 0.4, H = 4.1;
  yield* pool(k, c, "far", RESERVE[0] - c.site.x, RESERVE[1] - c.site.z);
  // the yard's concrete, over the lie of the land
  k.lod(0);
  const yard: P2[] = [[-19.4, -40], [5.5, -36.4], [27.8, -30.6], [39.1, -27.4], [38.7, -1.4], [35.9, 1.2], [32.9, 6], [31.9, 8.9], [29.9, 18.4], [25, 17], [0, 12.6], [-29, 7]];
  sheet(k, yard, [], 7, (x, z) => ({ y: g(x, z) + 0.07, col: linear("#b9b8ae") }));
  yield;
  raise(k, CENTRE, low, base - low + H, CREAM, "#d9cfba", 0.55);
  solidPlan(k, CENTRE, low, base + H + 0.5, 1.6);
  yield;
  // a darker plinth and a string course round it, windows in the longer walls, the door with its canopy
  CENTRE.forEach((a, i) => {
    const b = CENTRE[(i + 1) % CENTRE.length]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 3) return;
    // (the ring runs with its inside on the left: +z of this frame is out)
    k.place((a[0] + b[0]) / 2, base, (a[1] + b[1]) / 2, Math.atan2(-(b[1] - a[1]), b[0] - a[0]), () => {
      k.lod(1);
      k.box(0, -0.4, 0.04, L, 0.95, 0.1, "#b7a684");
      k.box(0, H - 0.5, 0.04, L, 0.22, 0.1, "#c9b991");
      if (i === 8) return;
      const n = Math.max(1, Math.floor((L - 1.4) / 2.6));
      for (let j = 0; j < n; j++) {
        const x = (j - (n - 1) / 2) * 2.6;
        k.box(x, 1.0, 0.03, 1.3, 1.6, 0.06, "#35454d", { gloss: 0.75, night: 0.45 });
        k.lod(2);
        k.box(x, 0.92, 0.08, 1.5, 0.09, 0.2, "#c9b991"); k.box(x, 2.6, 0.08, 1.5, 0.12, 0.26, "#c9b991"); k.box(x, 1.0, 0.07, 0.05, 1.6, 0.04, "#d8d4c8");
        k.lod(1);
      }
    });
  });
  // (the door in the north front's corner)
  k.place(1.2, base, -13.5, Math.PI - 0.2, () => {
    k.lod(1);
    k.box(0, 0, 0.08, 2.6, 2.5, 0.12, "#2f3d44", { gloss: 0.7, night: 0.6 });
    k.box(0, 0, 0.16, 0.08, 2.5, 0.06, "#c9ccce");
    k.lod(0);
    k.box(0, 2.75, 1.3, 5, 0.25, 2.8, "#d5c7a6"); k.solid(0, 1.3, 5, 2.8, 2.75, 3);
    for (const x of [-2.2, 2.2]) { k.box(x, -0.4, 2.4, 0.4, 3.15, 0.4, CREAM_DARK); k.solid(x, 2.4, 0.4, 0.4, -0.4, 2.75); }
    k.box(0, -0.5, 1.5, 5.4, 0.42, 3.2, "#cfc8b8"); k.solid(0, 1.5, 5.4, 3.2, -0.6, -0.08);
    k.lod(1);
    k.sign(0, 3.1, 1.6, 4.8, 0.8, { ar: "محمية الجهراء الطبيعية", en: "Jahra Nature Reserve", style: "plate", bg: "#2f5a45", fg: "#f4efe0" }, { night: 0.7, double: true });
    k.box(0, 3, 1.6, 0.12, 0.2, 0.1, "#6b6f70");
    lamp(k, c.life, 3.4, 3.2, 3.2, -0.3);
    hang(k, c.life, "chat", -1, 4.6, 0, 3, 1.8, -0.3);
    hang(k, c.life, "browse", 0, 3.4, Math.PI, 2, 1.4, -0.2);
  });
  yield;
  // the skylight and the plant on the roof
  k.lod(1);
  k.place(-1.7, base + H, -0.4, -0.12, () => { k.box(0, 0, 0, 6.4, 0.5, 5, "#cfc6b2"); k.roof(0, 0.5, 0, 6, 1.1, 4.6, "#5b7a86", { gloss: 0.8, night: 0.4 }); });
  for (const [x, z] of [[12, -8.5], [14.6, -8.9], [19.5, 4], [-17, -1.5]] as const) k.prop("ac", x, base + H, z, 0.2, [1, 0.9, 0.9], 3, () => k.box(x, base + H, z, 1, 0.9, 0.9, "#c6cacb"));
  // the yard's wall: solid along the back and the west, a railing on a plinth along the road
  const fence = (pts: readonly P2[], rail: boolean) => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, az] = pts[i]!, [bx, bz] = pts[i + 1]!, L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 5));
      for (let j = 0; j < n; j++) {
        const p: P2 = [ax + (bx - ax) * j / n, az + (bz - az) * j / n], q: P2 = [ax + (bx - ax) * (j + 1) / n, az + (bz - az) * (j + 1) / n], y = Math.min(g(...p), g(...q)) - 0.15, l = L / n;
        k.place((p[0] + q[0]) / 2, y, (p[1] + q[1]) / 2, Math.atan2(-(bz - az), bx - ax), () => {
          k.lod(0);
          k.box(0, 0, 0, l, rail ? 0.7 : 2.1, 0.22, CREAM_DARK);
          k.box(-l / 2, 0, 0, 0.4, 2.3, 0.4, CREAM);
          k.solid(0, 0, l, 0.24, 0, 2.2);
          if (!rail) return;
          k.lod(1);
          k.box(0, 2.0, 0, l, 0.06, 0.06, "#4a5a50"); k.box(0, 0.85, 0, l, 0.05, 0.05, "#4a5a50");
          k.lod(2);
          for (let x = -l / 2 + 0.35; x < l / 2 - 0.2; x += 0.32) k.box(x, 0.7, 0, 0.035, 1.42, 0.035, "#4a5a50");
        });
      }
    }
  };
  fence([[-19.5, -40.6], [5.6, -36.9], [27.9, -31], [39.2, -27.8]], false);
  fence([[-19.5, -40.6], [-24.5, -15.7], [-29.7, 7.6]], false);
  yield;
  fence([[-29.7, 7.6], [0, 13.2], [25.1, 17.6], [29.8, 18.6]], true);
  yield;
  // the shades: four by the building, the reserve's carts under two of them
  k.place(28.9, g(28.9, 1.4), 1.4, -Math.PI / 2 - 0.26, () => {
    carShades(k, 3, 4.9, 5.6);
    k.place(-4.9, 0.05, 0.3, 0.1, () => tourCart(k)); k.place(0.2, 0.05, 0.3, 0, () => tourCart(k));
  });
  // the red-roofed bench house against the north wall
  k.place(-6.4, g(-6.4, -37.4), -37.2, -0.17, () => {
    k.lod(0);
    k.quad([-7.6, 2.7, 1.9], [7.6, 2.7, 1.9], [7.6, 3.2, -1.7], [-7.6, 3.2, -1.7], "#a8453b", { both: true });
    k.lod(1);
    for (const x of [-7.2, -2.4, 2.4, 7.2]) { k.box(x, 0, 1.7, 0.12, 2.72, 0.12, "#6e6a60"); k.solid(x, 1.7, 0.16, 0.16, 0, 2.7); }
    for (const x of [-4.8, 0, 4.8]) k.box(x, 0.35, -0.9, 3.4, 0.1, 0.5, "#a58a68");
    hang(k, c.life, "sit", 0, 0.3, 0, 4, 1.8);
  });
  for (const [x, z] of [[-22, -22], [8, -33], [36, -24], [-10, 9.6], [22, 14]] as const) lamp(k, c.life, x, z, 4.2, g(x, z), "#4a5a50");
  for (const [x, z, s] of [[33, -27.5, 5], [8, -34.2, 6], [-17.5, -35, 7]] as const) tree(k, x, z, s, "tamarisk", g(x, z));
  // the gatehouse, on its own island between the way in and the way out, its arms up
  k.place(42.2, g(42.2, 15), 15, 0.06, () => {
    k.lod(0);
    k.box(0, -0.3, 0, 3.6, 0.45, 13, "#c9c3b4"); k.solid(0, 0, 3.6, 13, -0.4, 0.15);
    k.box(0, 0.15, 0.6, 2.5, 3, 5.4, "#c79a80"); k.solid(0, 0.6, 2.5, 5.4, 0, 3.15);
    k.box(0, 3.15, 0.6, 4.4, 0.35, 7.4, "#b0826a"); k.solid(0, 0.6, 4.4, 7.4, 3.15, 3.5);
    k.lod(1);
    for (const s of [-1, 1]) {
      k.box(s * 1.27, 1.15, 0.6, 0.06, 1.2, 3.4, "#35454d", { gloss: 0.75, night: 0.6 });
      k.box(s * 1.55, 0.15, 4.4, 0.35, 1.05, 0.35, "#d9b23a"); k.solid(s * 1.55, 4.4, 0.35, 0.35, 0, 1.2);
      for (let i = 0; i < 6; i++) k.box(s * 1.8, 1.0 + i * 0.5, 4.4, 0.1, 0.5, 0.08, i % 2 ? "#c23a2e" : "#f2f0ea");
    }
    k.sign(0, 2.3, 3.36, 2.2, 0.7, { ar: "المدخل", en: "Entrance", style: "plate", bg: "#2f5a45", fg: "#f4efe0" }, { night: 0.6 });
    lamp(k, c.life, 0, -5.4, 4.4, 0.15, "#4a5a50");
  });
}

/** the long building beside the yard under its ochre roof, its green garden, the reserve's two tunnel sheds and the green-roofed store behind it */
export function* reserveLodge(k: Kit, c: SiteCtx): Steps {
  const g = (x: number, z: number) => c.ground(x, z), W = 15.4, L = 29.6, yaw = -0.483, y = Math.max(g(0, -17), g(13, -10), g(0, 15), g(-13, 9), g(0, 0)) + 0.12;
  k.place(0.1, y, -0.7, yaw, () => {
    k.lod(0);
    k.box(0, -0.7, 0, W, 4, L, "#e2d6bd"); k.solid(0, 0, W, L, -0.7, 3.3);
    k.roof(0, 3.3, 0, W + 1.4, 1.5, L + 1.2, "#c9923f", { gable: "#e2d6bd" }); k.solid(0, 0, W, L, 3.3, 3.8);
    k.lod(1);
    k.box(0, 4.55, -2, 0.5, 0.45, 9, "#b07d33");
    for (const s of [-1, 1]) {
      k.box(s * (W / 2 + 0.03), -0.7, 0, 0.08, 1.0, L, "#b7a684");
      for (let i = 0; i < 8; i++) {
        const z = -L / 2 + 2.2 + i * 3.6;
        if (i === 3) { k.box(s * (W / 2 + 0.04), 0, z, 0.08, 2.4, 1.5, "#5d4632"); continue; }
        k.box(s * (W / 2 + 0.04), 1.1, z, 0.08, 1.3, 1.6, "#35454d", { gloss: 0.75, night: 0.45 });
        k.box(s * (W / 2 + 0.08), 1.0, z, 0.2, 0.1, 1.8, "#cbbd9c");
      }
      k.box(s * (W / 2 + 0.55), 0.28, -L / 2 + 2.2 + 3 * 3.6, 1.1, 0.02, 2, "#cfc8b8"); k.box(s * (W / 2 + 0.55), -0.8, -L / 2 + 2.2 + 3 * 3.6, 1.1, 0.72, 2, "#cfc8b8"); k.solid(s * (W / 2 + 0.55), -L / 2 + 2.2 + 3 * 3.6, 1.1, 2, -0.8, -0.08);
    }
  });
  yield;
  // the garden on its west side, watered and green
  k.lod(0);
  sheet(k, [[-24, -21], [-9, -21], [-15, 7.5], [-22, 5]], [], 5, (x, z) => ({ y: g(x, z) + 0.06, col: linear("#7d9150") }));
  for (const [x, z, s, kind] of [[-21, -18, 1, "shade"], [-14, -19, 2, "tamarisk"], [-20, -9, 3, "garden"], [-17, -1, 4, "shade"], [-21, 2, 5, "tamarisk"], [9, -23, 6, "tamarisk"], [17, -20, 7, "shade"], [18, -9, 8, "tamarisk"], [9, 13, 9, "tamarisk"]] as const) tree(k, x, z, s, kind, g(x, z));
  yield;
  k.place(-15.5, g(-15.5, -9), -9, 0.4, () => {
    k.lod(1);
    for (const [x, z] of [[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]] as const) { k.box(x, 0, z, 0.1, 2.3, 0.1, TIMBER_DARK); k.solid(x, z, 0.12, 0.12, 0, 2.3); }
    for (let i = 0; i < 4; i++) { const a = [[-2, -2], [2, -2], [2, 2], [-2, 2]][i]!, b = [[2, -2], [2, 2], [-2, 2], [-2, -2]][i]!; k.tri([b[0]!, 2.3, b[1]!], [a[0]!, 2.3, a[1]!], [0, 3.3, 0], "#a8553f", { both: true }); }
    hang(k, c.life, "sit", 0, 0, 0, 3, 1);
  });
  k.place(-10.4, g(-10.4, 25.5), 25.5, 2.99, () => { carShades(k, 3, 5.4, 5.6); k.place(0, 0.05, 0.2, 0.05, () => tourCart(k)); });
  yield;
  // the tunnel sheds: white and green sheeting over hoops, side by side; the green-roofed store
  const shed = (x: number, z: number, w: number, l: number, h: number, a: string, b: string) => k.place(x, Math.min(g(x - 10, z), g(x + 10, z), g(x, z)) - 0.1, z, -0.4, () => {
    k.lod(0);
    const n = 9, at = (i: number): P2 => { const t = Math.PI * i / n; return [-Math.cos(t) * w / 2, Math.pow(Math.sin(t), 0.8) * h]; };
    for (let i = 0; i < n; i++) {
      const [p, q] = at(i), [r, s] = at(i + 1);
      k.quad([-l / 2, q, p], [l / 2, q, p], [l / 2, s, r], [-l / 2, s, r], i < n / 2 ? a : b, { both: true });
      for (const e of [-1, 1]) k.tri([e * l / 2, q, p], [e * l / 2, 0, 0], [e * l / 2, s, r], "#c9c8bd", { both: true });
    }
    k.solid(0, 0, l, w, 0, h * 0.8); k.solid(0, 0, l, w * 0.6, h * 0.8, h);
    k.lod(1);
    k.box(-l / 2 - 0.04, 0, 0, 0.08, 2.7, 2.6, "#8f9488");
  });
  shed(17.2, -72.8, 9.6, 33, 4.6, "#dcdcd2", "#c9cabf");
  shed(13.2, -62.4, 9.4, 31, 4.4, "#3f6a62", "#2f5a55");
  k.place(13.7, g(13.7, -44) - 0.05, -43.8, -0.4, () => { k.lod(0); k.box(0, -0.2, 0, 17.6, 3, 11, "#d9d2c0"); k.solid(0, 0, 17.6, 11, -0.2, 2.8); k.place(0, 2.8, 0, Math.PI / 2, () => k.roof(0, 0, 0, 12, 1.5, 18.6, "#4c7a55", { gable: "#d9d2c0" })); k.lod(1); k.box(-3, 0, 5.53, 2.4, 2.3, 0.08, "#6b6f6a"); });
  // the water tank behind them, round and white
  k.lod(0);
  k.cyl(9.2, g(9.2, -86.5) - 0.2, -86.5, 3.3, 2.4, "#e9e9e2", { seg: 16 }); k.solid(9.2, -86.5, 5, 5, -0.5, 2.2 + g(9.2, -86.5));
  for (const [x, z] of [[-22, 12], [-24, -24], [-6, -40], [-3, -70]] as const) lamp(k, c.life, x, z, 4.2, g(x, z), "#4a5a50");
}

// ---- Kubbar Island -----------------------------------------------------------------------------------

/** a line with its corners rounded off, its ends where they were */
function curved(l: readonly P2[], times = 2): P2[] {
  let p = l.map(q => [q[0], q[1]] as P2);
  for (let n = 0; n < times; n++) p = [p[0]!, ...p.slice(1).flatMap((b, i) => { const a = p[i]!; return [[a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]] as P2[]; }), p[p.length - 1]!];
  return p;
}
/** the shore along the reef, from the north-east round to the south-west (metres from the light tower, +z south); the reef's outer edge, the same way */
const REEF_SHORE: readonly P2[] = [[209, -83], [205, -52], [212, -18], [223, 15], [226, 36], [213, 56], [190, 82], [148, 121], [101, 163], [75, 180], [44, 190], [7, 192], [-34, 190], [-65, 182], [-89, 176]];
const REEF_EDGE: readonly P2[] = curved([[222, -86], [230, -56], [246, -24], [257, 6], [264, 44], [240, 74], [206, 94], [184, 119], [153, 147], [134, 178], [107, 206], [75, 224], [38, 229], [10, 228], [-12, 220], [-43, 229], [-68, 222], [-92, 192]]);
/** the boats at anchor (x, z, heading, length, kind) */
const KUBBAR_BOATS: readonly [number, number, number, number, "open" | "cabin"][] = [
  [-235, -22, 2.4, 9.5, "open"], [-228, 108, 0.35, 11, "cabin"], [-198, 178, 0.1, 9, "open"], [-206, 206, 2.6, 8, "open"], [-133, 236, 0.05, 13.5, "cabin"], [250, -152, 1.5, 9, "open"], [-244, 62, 0.7, 8.5, "open"], [-251, 14, 0.5, 15, "cabin"], [-172, 243, 0.4, 10, "open"],
];

const lineDist = (l: readonly P2[], x: number, z: number) => {
  let best = Infinity;
  for (let i = 0; i + 1 < l.length; i++) {
    const a = l[i]!, b = l[i + 1]!, ex = b[0] - a[0], ez = b[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez)));
    best = Math.min(best, Math.hypot(x - a[0] - t * ex, z - a[1] - t * ez));
  }
  return best;
};
const ripple = (x: number, z: number) => 0.5 + 0.25 * Math.sin(x * 0.21 + Math.sin(z * 0.13) * 2.1) + 0.25 * Math.sin(z * 0.29 + Math.sin(x * 0.17 + 1) * 1.8);

/** Kubbar: everything on it stands on the ground the terrain has for it (its shore is the map's own); 0 is the sea */
function* kubbar(k: Kit, c: SiteCtx): Steps {
  const g = c.ground, q = rng(965);
  // the light: a square steel tower on four splayed legs, banded black and white, its gallery and lantern
  const y0 = g(0, 0) - 0.15, H = 24, foot = 5.2, top = 1.35, N = 7;
  k.place(0, y0, 0, 0.7, () => {
    const half = (y: number) => foot + (top - foot) * Math.pow(y / H, 0.82), P = (i: number, s: number, t: number): [number, number, number] => { const y = H * i / N, h = half(y); return [s * h, y, t * h]; };
    k.lod(0);
    for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      k.box(s * foot, -0.4, t * foot, 1.3, 0.85, 1.3, "#b9b2a2");
      k.solid(s * foot, t * foot, 1.3, 1.3, -0.4, 0.45);
      for (let i = 0; i < N; i++) { const a = P(i, s, t), b = P(i + 1, s, t); k.beam(a[0], a[1] + (i ? 0 : 0.3), a[2], b[0], b[1], b[2], 0.26 - i * 0.012, i % 2 ? "#26282b" : "#eceae2"); }
      for (let y = 0; y < 3; y++) { const h = half(y + 0.5); k.solid(s * h, t * h, 0.4, 0.4, y, y + 1); }
    }
    for (let i = 1; i <= N; i++) {
      const col = i % 2 ? "#eceae2" : "#26282b";
      for (const [s, t, s2, t2] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]] as const) {
        const a = P(i, s, t), b = P(i, s2, t2);
        k.lod(0);
        k.beam(...a, ...b, 0.16, col);
        k.lod(1);
        const d = P(i - 1, s, t), e = P(i - 1, s2, t2), lift = i === 1 ? 0.3 : 0;
        k.beam(d[0], d[1] + lift, d[2], ...b, 0.1, col); k.beam(e[0], e[1] + lift, e[2], ...a, 0.1, col);
      }
    }
    // the daymark's boards on its upper bays: a white one over a black, on each side
    k.lod(0);
    for (const [i, col] of [[5, "#f0eee6"], [4, "#232528"]] as const) for (let s = 0; s < 4; s++) k.place(0, 0, 0, s * TAU / 4, () => {
      const a = half(H * i / N) + 0.1, b = half(H * (i + 1) / N) + 0.1, y = H * i / N + 0.25, y1 = H * (i + 1) / N - 0.25;
      for (let n = 0; n < 5; n++) { const p = y + (y1 - y) * n / 5, r = y + (y1 - y) * (n + 0.72) / 5, w = (t: number) => a + (b - a) * (t - y) / (y1 - y); k.quad([-w(p) * 0.92, p, w(p)], [w(p) * 0.92, p, w(p)], [w(r) * 0.92, r, w(r)], [-w(r) * 0.92, r, w(r)], col, { both: true }); }
    });
    // the ladder up one side
    k.lod(2);
    for (const s of [-0.2, 0.2]) k.beam(s, 0, foot - 0.2, s, H, top - 0.2, 0.05, "#9aa0a2");
    for (let y = 0.5; y < H - 0.3; y += 0.55) k.box(0, y, foot - 0.2 + (top - foot) * y / H, 0.4, 0.04, 0.04, "#9aa0a2");
    // the gallery, the lantern room and its cap, the solar panels
    k.lod(0);
    k.box(0, H, 0, 4.2, 0.18, 4.2, "#3a3d41");
    k.cyl(0, H + 0.18, 0, 0.95, 0.9, "#eceae2", { seg: 10 });
    k.cyl(0, H + 1.08, 0, 0.8, 1.15, "#cfe0e4", { seg: 10, caps: false, gloss: 0.9, night: 0.9 });
    k.cyl(0, H + 2.23, 0, 1.0, 0.75, "#2b2e32", { seg: 10, top: 0.12 });
    k.lod(1);
    for (const s of [-1, 1]) { for (const y of [0.55, 1.05]) { k.box(0, H + 0.18 + y, s * 2.04, 4.2, 0.05, 0.05, "#d8dadb"); k.box(s * 2.04, H + 0.18 + y, 0, 0.05, 0.05, 4.2, "#d8dadb"); } for (const x of [-2.04, 0, 2.04]) k.box(x, H + 0.18, s * 2.04, 0.05, 1.1, 0.05, "#d8dadb"); }
    k.quad([-1.7, H + 0.6, 2.2], [1.7, H + 0.6, 2.2], [1.7, H + 1.7, 1.75], [-1.7, H + 1.7, 1.75], "#1f2d4a", { both: true, gloss: 0.6 });
    // (the light itself, as the lists of lights have it: white, two flashes every ten seconds)
    { const w = k.toWorld(0, H + 1.65, 0); plantSkyLight({ x: w.x, y: w.y, z: w.z, kind: 4, size: 9, r: 1.5, g: 1.42, b: 1.25, owner: k.group, period: 10, phase: 0.2 }); }
  });
  yield;
  // the keepers' hut at its foot (a rusty tin roof), the equipment box, the fence that's left, a pole with its lamp
  k.place(-13.5, g(-13.5, 6) - 0.1, 6, 0.7, () => {
    k.lod(0);
    k.box(0, 0, 0, 5.6, 2.7, 4.6, "#d2c6ae"); k.solid(0, 0, 5.6, 4.6, 0, 2.7);
    k.roof(0, 2.7, 0, 5, 0.55, 6.1, "#a56b4e", { gable: "#d2c6ae" });
    k.lod(1);
    k.box(-0.8, 0.05, 2.33, 1.0, 2.05, 0.08, "#5d6a6e"); k.box(1.5, 1.1, 2.33, 1.0, 0.9, 0.08, "#2e3a40", { gloss: 0.6 }); k.box(1.5, 1.05, 2.36, 1.2, 0.08, 0.12, "#c2b69e");
    k.box(0, 0, 3.1, 6, 0.1, 1.5, "#c3bba8"); k.solid(0, 3.1, 6, 1.5, -0.2, 0.1);
  });
  k.place(-3.4, g(-3.4, -8) - 0.05, -8, 0.7, () => { k.lod(1); k.box(0, 0, 0, 2.6, 1.9, 2.2, "#dcd9cf"); k.solid(0, 0, 2.6, 2.2, 0, 1.9); k.box(0, 1.9, 0, 2.8, 0.1, 2.4, "#b9b4a8"); });
  lamp(k, c.life, -10.5, 11.5, 3.6, g(-10.5, 11.5), "#6d7276");
  hang(k, c.life, "sit", -13, 10.6, Math.PI + 0.7, 2, 1, g(-13, 10.6) + 0.1);
  // the helipad: a pale square slab of nine, its H and circle worn
  k.place(35.5, Math.max(g(35.5, 123.6), g(28, 118), g(43, 130), g(30, 131), g(42, 117)) + 0.06, 123.6, 0.4, () => {
    k.lod(0);
    k.box(0, -0.7, 0, 18, 0.7, 18, "#cfc7b5"); k.solid(0, 0, 18, 18, -0.7, 0);
    k.lod(1);
    for (const s of [-3, 3]) { k.box(s, 0.004, 0, 0.12, 0.012, 18, "#b3aa97"); k.box(0, 0.02, s, 18, 0.008, 0.12, "#b3aa97"); }
    for (const x of [-1.5, 1.5]) k.box(x, 0.03, 0, 0.55, 0.012, 4.6, "#efece2"); k.box(0, 0.036, 0, 2.6, 0.012, 0.6, "#efece2");
    for (let i = 0; i < 28; i += 1) { if (i % 9 === 4) continue; const a = i / 28 * TAU, b = (i + 1) / 28 * TAU, p = (t: number, r: number): [number, number, number] => [Math.cos(t) * r, 0.045, Math.sin(t) * r]; k.quad(p(b, 6), p(b, 6.4), p(a, 6.4), p(a, 6), "#e8e2d2", { both: true }); }
  });
  for (const t of KUBBAR_TRACKS) track(k, c, t, 3.4, "#d8c6a2", "#cfba92", 0.045);
  yield;
  // the reef: a shallow shelf of coral along the south-east shore, brown and olive with sand between, its edge dropping away
  const ring: P2[] = [...REEF_SHORE.map(([x, z]) => { const l = Math.hypot(x, z); return [x + x / l * 1.5, z + z / l * 1.5] as P2; }), ...[...REEF_EDGE].reverse()];
  const sand = linear("#cdbd8f"), olive = linear("#5f5a30"), brown = linear("#4a3a24"), dark = linear("#3d3825"), floor = linear("#9c9470");
  const shelf = (x: number, z: number) => { const d = lineDist(REEF_SHORE, x, z); return Math.max(g(x, z) + 0.06, -0.35 - d * 0.022 - 0.3 * ripple(x * 1.7, z * 1.7)); };
  // (it thins out to sand at both its ends)
  const tip = [[REEF_SHORE[0]!, REEF_EDGE[0]!], [REEF_SHORE[REEF_SHORE.length - 1]!, REEF_EDGE[REEF_EDGE.length - 1]!]], ends = (x: number, z: number) => Math.min(...tip.map(l => lineDist(l, x, z)));
  k.lod(0);
  yield* sheetSteps(k, ring, [], 6.5, (x, z) => {
    const d = lineDist(REEF_SHORE, x, z), e = lineDist(REEF_EDGE, x, z), n = ripple(x, z), t = Math.min(1, d / 9) * Math.min(1, 0.35 + n), f = Math.min(1, ends(x, z) / 34);
    return { y: shelf(x, z), col: blend(sand, e < 1 ? dark : blend(blend(sand, olive, t), brown, Math.max(0, n * 1.6 - 0.75) * Math.min(1, d / 14)), f) };
  });
  yield;
  band(k, REEF_EDGE, false, 0, 9, (x, z, t) => ({ y: t ? Math.max(g(x, z) + 0.05, -8) : shelf(x, z), col: t ? floor : blend(sand, dark, Math.min(1, ends(x, z) / 34)) }));
  // coral heads over it, and patches of their own off the other shores
  k.lod(1);
  for (let i = 0, n = 0; i < 700 && n < 130; i++) {
    const x = -90 + q() * 355, z = -85 + q() * 315, d = lineDist(REEF_SHORE, x, z);
    if (d < 5 || ends(x, z) < 14 || lineDist(REEF_EDGE, x, z) < 2 || !inPlan(ring, x, z)) continue;
    const s = 0.5 + q() * 1.1;
    if (n % 40 === 39) yield;
    // (under the water, all of them)
    k.ball(x, Math.min(shelf(x, z) - 0.15, -0.3 - s * 0.6), z, s, ["#6e6234", "#574527", "#7b6a3f", "#6a5a63", "#4d4a2a"][n % 5]!, { seg: 6, to: 0.5, squash: 0.45 + q() * 0.3 });
    n++;
  }
  yield;
  for (const [x, z, r] of [[-214, -66, 11], [-126, -190, 13], [22, -226, 14], [112, -208, 10], [-212, 136, 9], [-222, -30, 7], [66, -222, 8], [-90, -210, 8]] as const) {
    // (rounded, its coral thickest in the middle and thinning out to the sand)
    const a0 = q() * TAU, out = (a: number) => r * (1 + 0.16 * Math.sin(a * 3 + a0) + 0.1 * Math.sin(a * 5 + a0 * 2)), n = 26, rings = [0, 0.35, 0.65, 0.88, 1.08];
    k.lod(0);
    const at = (i: number, j: number): [[number, number, number], [number, number, number]] => { const a = i / n * TAU, d = out(a) * rings[j]!, u = x + Math.cos(a) * d * 1.45, v = z + Math.sin(a) * d, t = [1, 0.95, 0.8, 0.35, 0][j]! * (0.6 + 0.5 * ripple(u * 3, v * 3)); return [[u, g(u, v) + (j === 4 ? 0.03 : 0.12 + 0.35 * t), v], blend(floor, blend(olive, brown, ripple(u * 2, v * 2)), Math.min(1, t))]; };
    const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [], stride = n + 1;
    for (let j = 0; j < 5; j++) for (let i = 0; i <= n; i++) { const [p, c2] = at(i, j); pos.push(...p); nor.push(0, 1, 0); col.push(...c2); }
    for (let j = 0; j < 4; j++) for (let i = 0; i < n; i++) { const a = j * stride + i, b = a + 1, d = a + stride, e = d + 1; if (j) idx.push(a, b, d); idx.push(b, e, d); }
    k.mesh(pos, nor, col, new Float32Array(pos.length / 3 * 2), idx);
    yield;
  }
  // the boats at anchor off the landing beaches
  for (const [i, [x, z, a, L, kind]] of KUBBAR_BOATS.entries()) { k.place(x, 0.02, z, a, () => launch(k, L, kind, i + 3)); if (i % 2) yield; }
  yield;
  // the day's visitors on the beach by the boats: umbrellas, mats and a cool box
  for (const [i, [x, z]] of ([[-176, 44], [-172, 92], [-158, 126], [-176, 12]] as const).entries()) k.place(x, g(x, z), z, i * 1.3, () => {
    k.lod(1);
    k.cyl(0, 0, 0, 0.035, 2.15, "#e9e6de", { seg: 5, caps: false });
    for (let n = 0; n < 8; n++) { const a = n / 8 * TAU, b = (n + 1) / 8 * TAU; k.tri([Math.cos(b) * 1.35, 1.85, Math.sin(b) * 1.35], [Math.cos(a) * 1.35, 1.85, Math.sin(a) * 1.35], [0, 2.3, 0], n % 2 ? "#f1ece0" : ["#2f7fb8", "#c8453a", "#e0a33a", "#3a8f7a"][i]!, { both: true }); }
    k.solid(0, 0, 0.12, 0.12, 0, 2.2);
    k.lod(2);
    k.box(1.0, 0.01, 0.4, 1.7, 0.025, 2.1, ["#a83a3a", "#3f6a8a", "#8a6a3a", "#4a7a5a"][i]!); k.box(-0.9, 0, 0.8, 0.62, 0.38, 0.4, "#2f6fae"); k.box(-0.9, 0.38, 0.8, 0.64, 0.06, 0.42, "#f1f1ee");
    hang(k, c.life, "sit", 1.1, 0.4, -Math.PI / 2, 3, 1);
  });
  yield;
  // the terns, over the bushes' edge and in lines along the wet sand; gulls among them
  const birds = (x: number, z: number, r: number, n: number, seed: number, gulls: number) => {
    const b = rng(seed);
    for (let i = 0; i < n; i++) { const a = b() * TAU, d = Math.sqrt(b()) * r, u = x + Math.cos(a) * d * 1.8, v = z + Math.sin(a) * d; if (g(u, v) > 0.25) k.place(u, g(u, v), v, 2.4 + (b() - 0.5) * 1.6, () => tern(k, seed + i, b() < gulls)); }
  };
  birds(-30, -165, 16, 30, 11, 0.05); birds(70, -140, 15, 26, 47, 0); birds(-120, -100, 12, 16, 83, 0.1);
  yield;
  birds(170, -120, 9, 18, 121, 0.3); birds(-60, 60, 9, 12, 163, 0); birds(-168, 150, 7, 9, 203, 0.7);
}
const inPlan = (r: readonly P2[], x: number, z: number) => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i]!, b = r[j]!; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; }
  return c;
};

/** the builders, by sites.ts's `build` keys */
export const NATURE_BUILDERS: Record<string, (k: Kit, c: SiteCtx) => void | Steps> = {
  reserve: reserveMain, reserveSouth, reserveEast, reserveCentre, reserveLodge,
  kubbar,
  ...FAILAKA_BUILDERS,
};
