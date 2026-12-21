/**
 * The Sheikh Jaber Al-Ahmad Al-Sabah Causeway's navigation span, out in Kuwait Bay (causeway.ts has
 * where and how high): the sail-shaped pylon in the median between the two carriageways, its curved
 * white concrete leg leaning back from the main span and the straighter yellow steel chord behind it,
 * braced together like a dhow's sail (no back stays: the truss holds it); eight pairs of stays down the
 * one central plane to cross-beams between the two decks over the 177 m main span; the pylon's pier
 * and the main span's far pier, round columns with flared heads like the causeway's own; the aviation
 * lights on the tip and the leg, and the sail lit at night.
 *
 * The decks themselves are the streets' (the street tiles lift them over the channel, build_streets.py
 * NAV_SPANS); this stands round them, clear of their asphalt. The site frame: u along the causeway from
 * the pylon over the main span (south-west), v across it (the Shuwaikh-bound carriageway at v ≈ +10.5, the Subiya-bound at v ≈ -11.3).
 */
import type { Kit, Shape } from "../kit/Kit";
import { deckAt, SPAN } from "./causeway";
import type { SiteCtx } from "./siteBuilders";

type V3 = [number, number, number];

const CONCRETE = "#e6e2da", CONCRETE_DARK = "#bdb8ae", YELLOW = "#e9c42a", CABLE = "#eef0f2", PIER = "#d8d3c9";

/** the curved white leg's centre line at p (0 its foot under the deck, 1 the tip), m over the sea */
function leg(p: number): [number, number] {
  return [17 - 59 * Math.pow(p, 1.6), 16 + 134 * p];
}
/** the yellow chord's centre line */
function chord(p: number): [number, number] {
  return [-23 - 19 * Math.pow(p, 1.15), 22 + 128 * p];
}

/**
 * a tapering member swept along a centre line in the u-y plane (v = 0): `at(p)` the centre, its depth
 * (in the plane) and width (across, v) from `d0`, `w0` at the foot to `d1`, `w1` at the top; `n` pieces
 */
function sweep(k: Kit, at: (p: number) => [number, number], y0: number, d0: number, d1: number, w0: number, w1: number, n: number, col: string, o?: Shape): void {
  const st: { a: V3; b: V3; w: number }[] = [];
  for (let i = 0; i <= n; i++) {
    const p = i / n, [u, y] = at(p), e = 1e-3, [u2, y2] = at(Math.min(1, p + e)), [u1, y1] = at(Math.max(0, p - e));
    const tu = u2 - u1, ty = y2 - y1, l = Math.hypot(tu, ty) || 1, nu = ty / l, ny = -tu / l;
    const d = (d0 + (d1 - d0) * p) / 2, w = (w0 + (w1 - w0) * p) / 2;
    st.push({ a: [u + nu * d, y + y0 + ny * d, 0], b: [u - nu * d, y + y0 - ny * d, 0], w });
  }
  const P = (q: V3, v: number): V3 => [q[0], q[1], v];
  for (let i = 0; i < n; i++) {
    const s0 = st[i]!, s1 = st[i + 1]!;
    // the front (to the main span), the back, and the two sides
    k.quad(P(s0.a, -s0.w), P(s1.a, -s1.w), P(s1.a, s1.w), P(s0.a, s0.w), col, o);
    k.quad(P(s0.b, s0.w), P(s1.b, s1.w), P(s1.b, -s1.w), P(s0.b, -s0.w), col, o);
    k.quad(P(s0.a, s0.w), P(s1.a, s1.w), P(s1.b, s1.w), P(s0.b, s0.w), col, o);
    k.quad(P(s0.b, -s0.w), P(s1.b, -s1.w), P(s1.a, -s1.w), P(s0.a, -s0.w), col, o);
  }
}

/** a round pier from the sea up to `top` (frame y), its head flared out to `head` m across */
function pier(k: Kit, u: number, v: number, sea: number, top: number, r: number, head: number): void {
  const flare = Math.min(4.5, (top - sea) * 0.3);
  k.cyl(u, sea - 1, v, r * 1.15, 2.2, CONCRETE_DARK, { seg: 12 });
  k.cyl(u, sea, v, r, top - sea - flare, PIER, { seg: 12 });
  k.cyl(u, top - flare, v, r, flare, PIER, { seg: 12, top: head / 2 });
}

export function causewaySpan(k: Kit, c: SiteCtx): void {
  const sea = c.sea, Y = (h: number) => h + sea;
  // the road surface over the frame's 0 at u (the streets' deck: road 0.05 over a 1.6 m slab)
  const road = (u: number) => Y(deckAt(u));
  const under = (u: number) => road(u) - 0.05 - 1.6;
  // (the decks' middles either side, as the street tiles have them: v > 0 the Shuwaikh-bound one)
  const VA = 10.5, VB = -11.3, HALF_W = 6.3, MID = (VA + VB) / 2, ACROSS = VA - VB + 2 * HALF_W;

  // ---- the massing: seen from the whole bay
  k.lod(0);
  // the pylon's footing: a pile cap round both its legs, just out of the water
  k.box(-4, sea - 1.5, 0, 56, 3.6, 34, CONCRETE_DARK);
  // the white leg (from its pier under the deck) and the yellow chord, to the shared tip
  // (floodlit after dark: the sail stands out over the bay)
  sweep(k, leg, sea, 7.5, 2.2, 5.0, 2.0, 16, CONCRETE, { night: 0.45 });
  sweep(k, chord, sea, 3.6, 1.6, 3.2, 1.6, 12, YELLOW, { night: 0.4 });
  // the leg's pier and the chord's below the deck
  pier(k, 17, 0, sea, Y(16) + 0.5, 3.4, 9);
  pier(k, -23, 0, sea, Y(22) + 0.5, 2.6, 7);
  // the main span's far pier: one under each deck
  for (const v of [VA, VB]) pier(k, SPAN.main, v, sea, under(SPAN.main), 2.4, 9);
  k.box(SPAN.main, under(SPAN.main) - 2.2, MID, 4, 2.2, ACROSS, CONCRETE_DARK);
  // the cross-beam under both decks at the pylon
  k.box(0, under(0) - 2.4, MID, 6, 2.4, ACROSS + 1, CONCRETE_DARK);

  // ---- the truss and the stays: within a few km
  k.lod(1);
  // the struts between the leg and the chord, level ones every so often and diagonals between (a Warren truss)
  const levels = 9, hb = 34, ht = 140;
  let prev: [V3, V3] | null = null;
  for (let i = 0; i <= levels; i++) {
    const h = hb + (ht - hb) * i / levels;
    const pl = (h - 16) / 134, pc = (h - 22) / 128;
    const [ul] = leg(pl), [uc] = chord(pc);
    const a: V3 = [ul - 1.5, Y(h), 0], b: V3 = [uc + 0.8, Y(h), 0];
    if (a[0] - b[0] < 1.5) break;
    k.beam(...a, ...b, 1.4, YELLOW, { tall: 1.1, night: 0.4 });
    if (prev) k.beam(...(i % 2 ? prev[0] : prev[1]), ...(i % 2 ? b : a), 1.1, YELLOW, { night: 0.4 });
    prev = [a, b];
  }
  // under the deck: the chord's foot braced to the leg's
  k.beam(-23, Y(24), 0, 15, Y(18), 0, 1.6, YELLOW, { tall: 1.4 });
  // the stays: eight pairs, the highest out to the farthest, anchored between the decks
  for (let i = 0; i < 8; i++) {
    const p = 0.45 + 0.065 * i, [ul, yl] = leg(p);
    const ua = 44 + i * 18.5, ya = road(ua) + 0.6;
    for (const v of [-0.7, 0.7]) k.beam(ul + 1.2, Y(yl), v, ua, ya, v, 0.32, CABLE, { night: 0.3 });
    // the cross-beam it's anchored to, between the two decks' girders (under the asphalt)
    k.box(ua, under(ua) - 1.4, MID, 2.2, 1.4, ACROSS - 1, CONCRETE_DARK);
    k.box(ua, under(ua) - 1.4, MID, 2.2, 2.0 + 1.4, VA - VB - 2 * HALF_W - 0.6, CONCRETE_DARK);
  }

  // ---- lights: the tip's beacons and the leg's, the sail washed in light after dark
  k.lod(0);
  const [tu, th] = leg(1);
  k.box(tu, Y(th) - 0.5, 0, 2.4, 1.2, 2.4, "#fff3d6", { crown: 0.9 });
  k.beacon(tu, Y(th) + 1.2, 0, 5);
  k.halo(tu, Y(th) - 2, 0, 26, "#fff0cc", 0.8);
  for (const p of [0.45, 0.72]) {
    const [u, h] = leg(p);
    for (const v of [-1.3, 1.3]) k.beacon(u, Y(h), v * 1.4, 3.4);
  }
  // the floodlit sail: a band of light up the leg's front face and the strobes up its back
  for (let i = 0; i < 10; i++) {
    const p = 0.12 + i * 0.088, [u, h] = leg(p);
    k.box(u + 2.6 - 1.4 * p, Y(h), 0, 0.3, 4, 1.4, "#fff8e8", { crown: 0.55 });
    const [uc, hc] = chord(p);
    k.sparkle(uc - 1.2, Y(hc), 0, 2.6);
  }

  // what a car or a boat can hit: the legs in the median, the piers in the water
  k.solid(8, 0, 12, 4.8, sea - 1, road(8) + 12, 0);
  k.solid(-23, 0, 6, 6, sea - 1, Y(22), 0);
  for (const v of [VA, VB]) k.solid(SPAN.main, v, 5, 5, sea - 1, under(SPAN.main), 0);
}
