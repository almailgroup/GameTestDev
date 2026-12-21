import { Kit, rng, type Shape } from "../Kit";
import { parked } from "../../traffic/vehicles";

/**
 * Kuwait's commercial buildings: the co-operative society complex of every residential district,
 * fuel stations, coffee shops, shawarma stands, drive-thrus, shop rows, the brutalist downtown
 * souq-and-car-park blocks, the mega mall, the waterfront souk-mall, an alley of the old market
 * with its grill seating, and the downtown bus hub. Every piece fills its lot centred on the
 * origin with the street on +z.
 */

type Rnd = () => number;

const TAU = Math.PI * 2, HALF = Math.PI / 2;
const pick = <T>(r: Rnd, list: readonly T[]): T => list[Math.floor(r() * list.length) % list.length]!;
/** a whole number from a seed, to choose a variant with */
const index = (seed: number, n: number): number => ((Math.floor(seed) % n) + n) % n;

const ASPHALT = "#4a4a4c", LINE = "#e4e0d2", YELLOW = "#e2b93b", KERB = "#b5afa2", PAVE = "#c8bfad",
  CONCRETE = "#b9b2a4", CREAM = "#efe6d2", SAND = "#dcc9a3", BEIGE = "#d8c8a8", STONE = "#f1ece0",
  GALV = "#aab0b4", STEEL = "#5a6066", DARK = "#2b2d31", GLASS = "#bfdcee", GLASS_OFF = "#42586a",
  WARM = "#ffd9a0", COOL = "#e4f0ff", WOOD = "#8a6242", TRUNK = "#8b7355", WHITE = "#f4f3ee";

// ---- small shared parts ----------------------------------------------------------------------------

/** A flat patch of paving or paint on the ground: centre x, z; width, depth; at height y. */
function ground(k: Kit, x: number, z: number, w: number, d: number, col: string, y = 0.02, o?: Shape): void {
  k.quad([x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2], [x + w / 2, y, z - d / 2], [x - w / 2, y, z - d / 2], col, o);
}

/** A flat patch facing down (a ceiling light, the underside of a canopy). */
function under(k: Kit, x: number, z: number, w: number, d: number, y: number, col: string, o?: Shape): void {
  k.quad([x - w / 2, y, z - d / 2], [x + w / 2, y, z - d / 2], [x + w / 2, y, z + d / 2], [x - w / 2, y, z + d / 2], col, o);
}

/** An upright flat panel (a pane of glass, a poster, a door): base centre x, y, z; facing +z turned by yaw. */
function face(k: Kit, x: number, y: number, z: number, w: number, h: number, yaw: number, col: string, o?: Shape & { both?: boolean }): void {
  const rx = Math.cos(yaw) * w / 2, rz = -Math.sin(yaw) * w / 2;
  k.quad([x - rx, y, z - rz], [x + rx, y, z + rz], [x + rx, y + h, z + rz], [x - rx, y + h, z - rz], col, o);
}

/** A pane of shop glass: lit after dark (cool shop light, or warm), or a dark one. */
function glass(k: Kit, x: number, y: number, z: number, w: number, h: number, yaw: number, lit: boolean, warm = false): void {
  if (lit) face(k, x, y, z, w, h, yaw, warm ? "#f0dcb4" : GLASS, { night: warm ? 0.5 : 0.42, gloss: 0.6 });
  else face(k, x, y, z, w, h, yaw, GLASS_OFF, { gloss: 0.85 });
}

/** A painted arrow on the ground, pointing along +z turned by yaw. */
function arrow(k: Kit, x: number, z: number, yaw: number, col = LINE, len = 3): void {
  k.place(x, 0.05, z, yaw, () => {
    ground(k, 0, -len * 0.2, 0.3, len * 0.6, col, 0);
    k.tri([-0.6, 0, len * 0.1], [0, 0, len * 0.5], [0.6, 0, len * 0.1], col);
  });
}

/** A row of painted parking bays: n side by side along x, each bw wide and len long, centred on x, z. */
function bays(k: Kit, x: number, z: number, n: number, bw: number, len: number, col = LINE): void {
  for (let i = 0; i <= n; i++) ground(k, x + (i - n / 2) * bw, z, 0.12, len, col, 0.05);
}

/**
 * Cars in a row of bays (as `bays` paints them: n along x, bw wide, centred on x, z), nose to +z
 * (`nose` 1) or −z, about `full` of them taken: the kinds and looks of the city's parking (mostly
 * white 4×4s, then saloons, pickups and vans), drawn as the traffic's own (see `parked`). `skip`: a
 * bay left for something else.
 */
function parkIn(k: Kit, x: number, z: number, n: number, bw: number, nose: 1 | -1, full: number, r: Rnd, skip = -1): void {
  for (let i = 0; i < n; i++) {
    if (r() > full || i === skip) continue;
    // (some of the 4×4s full-size SUVs in the Land Cruiser 300's style: mostly white, as Kuwait's are)
    const q = r(), kind = q < 0.07 ? "lc300" : q < 0.48 ? "suv" : q < 0.74 ? "sedan" : q < 0.92 ? "pickup" : "van";
    const v = r() < 0.55 ? 0 : Math.floor(r() * (kind === "sedan" ? 5 : kind === "van" ? 3 : 6));
    const variant = kind === "lc300" ? Math.min(v, 3) : v;
    k.place(x + (i - (n - 1) / 2) * bw + (r() - 0.5) * 0.25, 0, z + (r() - 0.5) * 0.3, (nose > 0 ? 0 : Math.PI) + (r() - 0.5) * 0.06, () => parked(k, kind, variant));
  }
}

/** A car-park light mast with one or two arms along x. */
function mast(k: Kit, x: number, z: number, h = 9, arms = 2, yaw = 0): void {
  k.place(x, 0, z, yaw, () => {
    k.lod(1);
    k.cyl(0, 0, 0, 0.12, h, GALV, { seg: 5, caps: false, top: 0.07 });
    for (let s = arms === 2 ? -1 : 1; s <= 1; s += 2) {
      k.beam(0, h - 0.15, 0, s * 1.3, h + 0.08, 0, 0.09, GALV);
      k.box(s * 1.5, h, 0, 0.9, 0.13, 0.36, "#fff3d0", { night: 1 });
    }
  });
}

/** A date palm (or, close by, a fan palm: `kind`), h to the crown. */
function palm(k: Kit, x: number, z: number, h: number, r: Rnd, lod: 1 | 2 = 1, kind: "date" | "fan" = "date"): void {
  k.place(x, 0, z, r() * TAU, () => k.tree(kind, 0, 0, h, lod, () => {
    k.lod(lod);
    k.cyl(0, 0, 0, 0.24, h, TRUNK, { seg: 5, top: 0.16, caps: false });
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU, c = Math.cos(a), s = Math.sin(a), L = 2.2 + r() * 0.7, tip = i % 2 ? 0.7 : -0.6;
      const px = -s * 0.42, pz = c * 0.42;
      k.quad([-px, h, -pz], [px, h, pz], [c * L + px * 0.25, h + tip, s * L + pz * 0.25], [c * L - px * 0.25, h + tip, s * L - pz * 0.25],
        i % 2 ? "#6a8740" : "#51702f", { both: true });
    }
  }));
}

/** A palm in a square concrete planter (the planter is solid): a fan palm close by, one in three. */
function planterPalm(k: Kit, x: number, z: number, h: number, r: Rnd): void {
  k.lod(1);
  k.box(x, 0, z, 1.5, 0.5, 1.5, CONCRETE);
  ground(k, x, z, 1.2, 1.2, "#7a6a4f", 0.51);
  k.solid(x, z, 1.5, 1.5, 0, 0.5);
  palm(k, x, z, h, r, 1, Math.abs(Math.round(x * 7 + z * 3)) % 3 === 0 ? "fan" : "date");
}

/** A clipped shrub in a pot or a bed. */
function shrub(k: Kit, x: number, y: number, z: number, s: number, col = "#5d7a3c"): void {
  k.ball(x, y + s * 0.55, z, s * 0.6, col, { seg: 5, squash: 0.9 });
}

/** A light chair, its seat facing +z turned by yaw. */
function chair(k: Kit, x: number, z: number, yaw: number, col: string): void {
  k.place(x, 0, z, yaw, () => {
    k.box(0, 0.42, 0, 0.44, 0.05, 0.44, col);
    face(k, 0, 0.47, -0.2, 0.44, 0.42, 0, col, { both: true });
    for (const [lx, lz] of [[-0.19, -0.19], [0.19, -0.19], [-0.19, 0.19], [0.19, 0.19]] as const)
      k.quad([lx - 0.03, 0, lz - 0.03], [lx + 0.03, 0, lz + 0.03], [lx + 0.03, 0.42, lz + 0.03], [lx - 0.03, 0.42, lz - 0.03], col, { both: true });
  });
}

/** A small table on one leg: square or (round) eight-sided top. */
function table(k: Kit, x: number, z: number, s: number, top: string, round = false, h = 0.74): void {
  if (round) k.cyl(x, h - 0.04, z, s / 2, 0.04, top, { seg: 8 });
  else k.box(x, h - 0.04, z, s, 0.04, s, top);
  k.cyl(x, 0.03, z, 0.035, h - 0.07, STEEL, { seg: 4, caps: false });
  k.box(x, 0, z, s * 0.5, 0.03, s * 0.5, STEEL);
}

/** A sun parasol: a pole and a shallow cone of cloth, seen from below too. */
function parasol(k: Kit, x: number, z: number, rad: number, col: string, h = 2.4): void {
  k.cyl(x, 0, z, 0.03, h + 0.3, "#d8d8d4", { seg: 4, caps: false });
  const n = 6;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * TAU, a1 = ((i + 1) / n) * TAU;
    k.tri([x + Math.cos(a1) * rad, h, z + Math.sin(a1) * rad], [x + Math.cos(a0) * rad, h, z + Math.sin(a0) * rad], [x, h + rad * 0.3, z], col, { both: true });
  }
}

/** The outdoor half of a split air conditioner, its fan facing +z turned by yaw. */
function acUnit(k: Kit, x: number, y: number, z: number, yaw = 0): void {
  k.place(x, y, z, yaw, () => k.prop("ac", 0, 0, 0, 0, [0.85, 0.6, 0.32], 0, () => {
    k.box(0, 0, 0, 0.85, 0.6, 0.32, "#d6d3c8");
    face(k, -0.12, 0.08, 0.165, 0.46, 0.46, 0, "#5b5f62");
  }));
}

/** A string of festoon bulbs slung between two points. */
function festoon(k: Kit, ax: number, ay: number, az: number, bx: number, by: number, bz: number, n: number, col = "#ffd28a"): void {
  const sag = Math.hypot(bx - ax, bz - az) * 0.06;
  const at = (t: number): [number, number, number] => [ax + (bx - ax) * t, ay + (by - ay) * t - sag * 4 * t * (1 - t), az + (bz - az) * t];
  const m = at(0.5);
  k.beam(ax, ay, az, m[0], m[1], m[2], 0.025, DARK);
  k.beam(m[0], m[1], m[2], bx, by, bz, 0.025, DARK);
  for (let i = 0; i < n; i++) {
    const p = at((i + 0.5) / n);
    k.cyl(p[0], p[1] - 0.16, p[2], 0.07, 0.14, col, { seg: 3, caps: false, night: 1 });
  }
}

// ---- shop kinds (the lit sign boxes are all 3:1, so one shop's sign is one picture everywhere) -------

interface Shop { ar: string; en: string; bg: string; fg: string }
const SHOPS = {
  bakery: { ar: "مخبز", en: "Bakery", bg: "#a8641c", fg: "#fff4d6" },
  pharmacy: { ar: "صيدلية", en: "Pharmacy", bg: "#f4f7f2", fg: "#0a8a4a" },
  laundry: { ar: "مصبغة", en: "Laundry", bg: "#1a8fb5", fg: "#ffffff" },
  barber: { ar: "صالون حلاقة", en: "Barber", bg: "#20242c", fg: "#ffffff" },
  tailor: { ar: "خياط", en: "Tailor", bg: "#6a4a2a", fg: "#fff1d0" },
  mobile: { ar: "هواتف", en: "Mobile Phones", bg: "#0d5fa8", fg: "#ffffff" },
  optics: { ar: "بصريات", en: "Optics", bg: "#f4f1e8", fg: "#1c4f9c" },
  electronics: { ar: "إلكترونيات", en: "Electronics", bg: "#14161c", fg: "#35c2ff" },
  bank: { ar: "بنك", en: "Bank", bg: "#0b2f5e", fg: "#ffffff" },
  restaurant: { ar: "مطعم", en: "Restaurant", bg: "#b3261e", fg: "#ffffff" },
  sweets: { ar: "حلويات", en: "Sweets", bg: "#6b2d5c", fg: "#ffe9b0" },
  exchange: { ar: "صرافة", en: "Exchange", bg: "#0f6b3c", fg: "#ffd84a" },
  abaya: { ar: "خياط عبايات", en: "Abaya Tailor", bg: "#1b1b1f", fg: "#d9b25a" },
  perfumes: { ar: "عطور", en: "Perfumes", bg: "#3a2a18", fg: "#e8c66a" },
  parts: { ar: "قطع غيار", en: "Spare Parts", bg: "#f2c62a", fg: "#15171a" },
  juice: { ar: "عصير طازج", en: "Fresh Juice", bg: "#f08a1c", fg: "#ffffff" },
  baqala: { ar: "بقالة", en: "Baqala", bg: "#c8102e", fg: "#ffffff" },
} satisfies Record<string, Shop>;

/** A shop's lit sign box, w wide (and a third as high). */
function shopSign(k: Kit, x: number, y: number, z: number, w: number, s: Shop, o?: Parameters<Kit["sign"]>[6]): void {
  k.sign(x, y, z, w, w / 3, { ar: s.ar, en: s.en, style: "shop", bg: s.bg, fg: s.fg }, o);
}

// ---- the co-operative society ----------------------------------------------------------------------

const COOPS = [
  { ar: "جمعية الروضة التعاونية", en: "Rawda Co-operative Society", col: "#1d6b46" },
  { ar: "جمعية السالمية التعاونية", en: "Salmiya Co-operative Society", col: "#1f4f8f" },
  { ar: "جمعية الجابرية التعاونية", en: "Jabriya Co-operative Society", col: "#a3312b" },
  { ar: "جمعية الفحيحيل التعاونية", en: "Fahaheel Co-operative Society", col: "#1f4f8f" },
  { ar: "جمعية الجهراء التعاونية", en: "Jahra Co-operative Society", col: "#1d6b46" },
  { ar: "جمعية حولي التعاونية", en: "Hawalli Co-operative Society", col: "#a3312b" },
] as const;

/** A bay of nested supermarket trolleys between two rails, under a little roof; it runs along z. */
function trolleyBay(k: Kit, x: number, z: number, col: string): void {
  k.place(x, 0, z, 0, () => {
    k.lod(1);
    face(k, 0, 2.2, 0, 2.3, 0.01, 0, col);
    k.quad([-1.15, 2.2, 2.4], [1.15, 2.2, 2.4], [1.15, 2.35, -2.4], [-1.15, 2.35, -2.4], "#9cc0d8", { both: true, gloss: 0.5 });
    k.lod(2);
    for (const s of [-1, 1]) {
      k.beam(s * 1.1, 0.9, -2.3, s * 1.1, 0.9, 2.3, 0.06, col);
      for (const pz of [-2.3, 2.3]) k.cyl(s * 1.1, 0, pz, 0.04, 2.3, col, { seg: 4, caps: false });
    }
    for (let i = 0; i < 4; i++) {
      k.box(0, 0.45, -1.8 + i * 0.5, 0.6, 0.5, 0.85, GALV);
      k.box(0, 1.0, -1.35 + i * 0.5, 0.62, 0.05, 0.06, "#c8242b");
    }
  });
}

/**
 * The Co-operative Society complex (Al-Jamiya) that anchors a residential district, lot about 90 × 60 m:
 * the co-op supermarket hall with its tall entrance portal in the middle, a single-storey strip of
 * neighbourhood shops under an arcade on either side (bakery, pharmacy, laundry, barber, tailor, mobile
 * phones, optics, electronics, bank), a drive-up cash machine lane and the car park in front.
 * The seed chooses the district's name and the society's colour.
 */
export function coopComplex(k: Kit, w: number, d: number, seed: number): void {
  const r = rng(seed), co = COOPS[index(seed, COOPS.length)]!;
  const hw = Math.min(40, w * 0.45), hd = Math.min(28, d * 0.47), hh = 8;
  const zb = -d / 2 + 1, zf = zb + hd, hz = zb + hd / 2;
  const ww = w / 2 - 1 - hw / 2, wd = Math.min(12, hd - 6), wh = 4.6, zs = zf - 4.5, cd = 3.6;
  const pw = 13, ph = hh + 2.6, pz = zf + 1;

  // -- the massing
  k.lod(0);
  ground(k, 0, (zs + d / 2) / 2, w - 0.6, d / 2 - zs - 0.3, ASPHALT);
  k.box(0, 0, hz, hw, hh, hd, CREAM);
  k.box(0, 0, pz, pw, ph, 3, co.col);
  k.solid(0, hz, hw, hd, 0, hh);
  k.solid(0, pz, pw, 3, 0, ph);
  for (const s of [-1, 1]) {
    const x = s * (hw / 2 + ww / 2);
    k.box(x, 0, zs - wd / 2, ww, wh, wd, BEIGE);
    k.box(x, 3.3, zs + cd / 2, ww, 1.3, cd, STONE);
    k.solid(x, zs - wd / 2, ww, wd, 0, wh);
  }

  // -- the supermarket hall
  k.lod(1);
  k.box(0, 0, zf + 2.5, hw, 0.17, 5, PAVE);
  k.box(0, hh, hz, hw + 0.3, 0.5, hd + 0.3, STONE);
  k.box(0, 5.1, zf + 0.1, hw + 0.1, 0.6, 0.2, co.col);
  face(k, 0, 0.17, pz + 1.51, 7.4, 6.4, 0, "#30404c", { gloss: 0.8 });
  glass(k, 0, 0.17, pz + 1.52, 4.4, 3, 0, true);
  k.box(0, 3.2, pz + 1.9, 8.4, 0.25, 1.2, STONE);
  k.sign(0, ph - 2.7, pz + 1.59, 11, 2.2, { ar: co.ar, en: co.en, style: "shop", bg: "#f6f3ea", fg: co.col });
  const side = (hw - pw) / 2, panes = Math.max(2, Math.round(side / 3.4)), pane = (side - 1) / panes;
  for (const s of [-1, 1]) {
    for (let i = 0; i < panes; i++) glass(k, s * (pw / 2 + 0.5 + (i + 0.5) * pane), 0.5, zf + 0.02, pane - 0.25, 3.9, 0, true);
    k.sign(s * (pw / 2 + side / 2), 5.9, zf + 0.09, 4.8, 1.6, { ar: "سوق مركزي", en: "Supermarket", style: "shop", bg: "#f6f3ea", fg: "#2b2d31" });
    k.box(s * (pw / 2 + 0.2), 0, zf + 0.15, 0.4, hh, 0.3, STONE);
    k.box(s * (hw / 2 - 0.2), 0, zf + 0.15, 0.4, hh, 0.3, STONE);
  }
  // roof plant and the water tank
  for (let i = 0; i < 5; i++) k.box(-hw / 2 + 5 + i * (hw - 10) / 4, hh + 0.5, hz - hd * 0.2 + (i % 2) * 5, 2.6, 1.5, 1.6, GALV);
  k.prop("tank", hw / 2 - 4, hh + 0.5, zb + 4, 0, [3, 2.6, 3], 0, () => k.cyl(hw / 2 - 4, hh + 0.5, zb + 4, 1.5, 2.4, WHITE, { seg: 8 }));
  k.lod(2);
  for (const s of [-1, 1]) {
    for (let i = 0; i < panes; i++) {
      const x = s * (pw / 2 + 0.5 + (i + 0.5) * pane);
      face(k, x, 2.6, zf + 0.04, pane * 0.6, 1.2, 0, pick(r, ["#d8232a", "#f2c62a", "#1f6fb8", "#f08a1c"]), { night: 0.4 });
      under(k, x, zf + 1.2, 1.6, 0.3, 4.95, COOL, { night: 1 });
    }
    // trolleys parked against the wall
    k.box(s * (pw / 2 + side * 0.55), 0.62, zf + 0.9, side * 0.5, 0.5, 0.6, GALV);
    k.box(s * (pw / 2 + side * 0.55), 1.15, zf + 1.22, side * 0.5, 0.05, 0.05, "#c8242b");
  }
  for (const s of [-1, 1]) k.box(s * 2.2, 0.17, pz + 1.56, 0.08, 3, 0.08, STEEL);
  under(k, 0, pz + 1.9, 6, 0.5, 3.19, COOL, { night: 1 });

  // -- the strip of shops under its arcade
  const left: (keyof typeof SHOPS)[] = ["pharmacy", "bakery", "laundry", "barber", "tailor"];
  const right: (keyof typeof SHOPS)[] = ["mobile", "optics", "electronics", "bank"];
  for (const s of [-1, 1]) {
    const units = s < 0 ? left : right, uw = ww / units.length;
    k.lod(1);
    k.box(s * (hw / 2 + ww / 2), 0, zs + 2.6, ww, 0.17, 5.2, PAVE);
    for (let i = 0; i <= units.length; i++) k.box(s * (hw / 2 + Math.min(ww - 0.25, Math.max(0.25, i * uw))), 0.17, zs + cd - 0.25, 0.4, 3.13, 0.4, STONE);
    units.forEach((kind, i) => {
      const x = s * (hw / 2 + (i + 0.5) * uw), shop = SHOPS[kind];
      k.lod(1);
      shopSign(k, x, 3.37, zs + cd + 0.09, Math.min(3.5, uw - 0.6), shop);
      if (kind === "bakery") {
        // the khabbaz: an open hatch, the tannoor glowing inside, stacks of flat bread on the sill
        k.box(x, 0.95, zs + 0.02, uw - 1.6, 1.5, 0.1, "#2a1c12");
        k.cyl(x - 0.5, 1.75, zs + 0.08, 0.42, 0.04, "#b98b5e", { axis: "z", seg: 8 });
        k.cyl(x - 0.5, 1.75, zs + 0.1, 0.3, 0.04, "#ff8a2a", { axis: "z", seg: 8, always: 0.8 });
        k.box(x, 0.85, zs + 0.3, uw - 1.4, 0.1, 0.6, STONE);
        k.lod(2);
        for (let j = 0; j < 3; j++) k.cyl(x + 0.3 + j * 0.5, 0.95, zs + 0.35, 0.2, 0.06 + j * 0.05, "#e2c48a", { seg: 6 });
        face(k, x + uw / 2 - 0.9, 0.17, zs + 0.03, 0.9, 2.1, 0, "#6b5540");
      } else {
        const lit = kind === "bank" ? false : r() < 0.85;
        glass(k, x - 0.55, 0.45, zs + 0.03, uw - 2.1, 2.55, 0, lit);
        glass(k, x + uw / 2 - 1, 0.17, zs + 0.03, 1, 2.2, 0, lit);
        k.lod(2);
        k.box(x + uw / 2 - 1.55, 0.17, zs + 0.05, 0.07, 2.85, 0.07, STEEL);
        k.box(x + uw / 2 - 0.62, 1.1, zs + 0.08, 0.04, 0.4, 0.04, GALV);
      }
      k.lod(2);
      under(k, x, zs + cd / 2, 1.2, 0.25, 3.29, COOL, { night: 1 });
      acUnit(k, x, wh, zs - 2 - r() * 3, r() < 0.5 ? 0 : HALF);
      if (kind === "pharmacy") {
        k.lod(1);
        k.place(x + uw / 2 - 0.5, 4.75, zs + cd + 0.1, 0, () => {
          k.box(0, 0.35, 0, 1.1, 0.4, 0.12, "#19c24a", { night: 1 });
          k.box(0, 0, 0, 0.4, 1.1, 0.12, "#19c24a", { night: 1 });
        });
      } else if (kind === "barber") {
        for (let j = 0; j < 4; j++) k.cyl(x - uw / 2 + 0.4, 1.2 + j * 0.25, zs + 0.3, 0.1, 0.25, ["#d8232a", "#f4f3ee", "#1f4f8f", "#f4f3ee"][j]!, { seg: 6, caps: j === 3, night: 0.5 });
      } else if (kind === "tailor") {
        // a dishdasha on a stand in the window
        k.cyl(x - 0.6, 0.3, zs + 0.5, 0.3, 1.2, "#f1efe8", { seg: 6, top: 0.2 });
        k.ball(x - 0.6, 1.62, zs + 0.5, 0.12, "#d9d2c0", { seg: 4 });
      } else if (kind === "laundry") {
        for (let j = 0; j < 4; j++) face(k, x - 1.3 + j * 0.45, 1.2, zs + 0.06, 0.36, 1.1, 0, pick(r, ["#f1efe8", "#9fb8d8", "#e9e2c8", "#c9c9cf"]));
      } else if (kind === "mobile" || kind === "electronics" || kind === "optics") {
        for (let j = 0; j < 3; j++) face(k, x - 1.5 + j * 0.9, 1.6, zs + 0.06, 0.7, 1, 0, pick(r, ["#e8483a", "#2a7fd0", "#f2c62a", "#23b08a", "#8a4fd0"]), { night: 0.5 });
      } else if (kind === "bank") {
        // the cash machine in the wall
        k.box(x - uw / 2 + 0.9, 0.17, zs + 0.12, 1.1, 2.3, 0.24, SHOPS.bank.bg);
        face(k, x - uw / 2 + 0.9, 1.25, zs + 0.25, 0.5, 0.4, 0, "#9fd0ff", { night: 1 });
      }
    });
  }

  // -- the car park
  const p0 = zf + 5, edge = d / 2 - 0.5, x0 = -w / 2 + 7, x1 = w / 2 - 12;
  const n1 = Math.floor((x1 - x0) / 2.6), mid = (x0 + x1) / 2, rowA = p0 + 2.6, rowB = p0 + 16.4;
  const double = rowB + 5.2 < edge - 2.6;
  k.lod(2);
  // (the middle of the first row is left open for the crossing in front of the doors)
  const gap = Math.ceil(5 / 2.6), half = Math.floor((n1 - 2 * gap) / 2);
  for (const s of [-1, 1]) bays(k, s * (gap * 2.6 + half * 1.3), rowA, half, 2.6, 5);
  // (the shoppers' cars, nose in: their own numbers, so the rest of the complex is as it was)
  const rc = rng(seed * 31 + 7);
  // (not the bay by the crossing: the trolleys are there)
  for (const s of [-1, 1]) parkIn(k, s * (gap * 2.6 + half * 1.3), rowA, half, 2.6, -1, 0.6, rc, s > 0 ? 0 : half - 1);
  for (let i = -3; i <= 3; i++) ground(k, i * 1.1, p0 + 5.6, 0.55, 5.8, LINE, 0.05);
  if (double) {
    bays(k, mid, rowB - 2.6, n1, 2.6, 5.1);
    bays(k, mid, rowB + 2.6, n1, 2.6, 5.1);
    parkIn(k, mid, rowB - 2.6, n1, 2.6, 1, 0.45, rc);
    parkIn(k, mid, rowB + 2.6, n1, 2.6, -1, 0.35, rc);
    ground(k, mid, rowB, n1 * 2.6, 0.12, LINE, 0.05);
    arrow(k, x0 - 3, rowB, Math.PI);
    arrow(k, mid - 8, p0 + 8.2, HALF);
    arrow(k, mid + 8, edge - 1.4, -HALF);
  }
  for (const s of [-1, 1]) {
    trolleyBay(k, s * (gap * 2.6 + 1.3), rowA, co.col);
    planterPalm(k, s * 5.2, zf + 4.2, 6.5 + r() * 1.5, r);
    planterPalm(k, s * (gap * 2.6 + half * 2.6 + 1.2), rowA, 6 + r() * 2, r);
    if (double) {
      planterPalm(k, mid + s * (n1 * 1.3 + 1.2), rowB, 6 + r() * 2, r);
      mast(k, mid + s * n1 * 0.65, rowB, 10, 2, HALF);
    }
    mast(k, s * (hw / 2 + ww * 0.5), zs + 7, 8, 1, -HALF);
  }
  if (double) mast(k, mid, rowB, 10, 2, HALF);
  k.lod(1);
  k.box(mid, 0, edge - 0.3, x1 - x0, 0.17, 0.6, KERB);

  // -- the drive-up cash machines: a canopied island beside its own lane
  const ax = w / 2 - 7.4, az = Math.min(edge - 7, zs + cd + 11);
  k.lod(0);
  k.box(ax + 1.6, 4.1, az, 6.4, 0.5, 9, SHOPS.bank.bg);
  k.lod(1);
  k.box(ax, 0, az, 1.3, 0.2, 10, KERB);
  for (const s of [-1, 1]) {
    k.box(ax, 0.2, az + s * 4, 0.35, 3.9, 0.35, STONE);
    k.box(ax + 0.1, 0.2, az + s * 1.8, 1, 2.1, 1.1, WHITE);
    k.box(ax + 0.1, 2.3, az + s * 1.8, 1.06, 0.3, 1.16, SHOPS.bank.bg);
    face(k, ax + 0.61, 1.15, az + s * 1.8, 0.5, 0.42, HALF, "#9fd0ff", { night: 1 });
    k.solid(ax + 0.1, az + s * 1.8, 1, 1.1, 0, 2.6);
  }
  k.sign(ax + 1.6, 4.15, az + 4.59, 3.2, 0.4, { ar: "صراف آلي", en: "ATM Drive-Thru", style: "shop", bg: SHOPS.bank.bg, fg: "#ffffff" });
  under(k, ax + 1.6, az, 5.6, 8, 4.09, COOL, { night: 0.8 });
  k.lod(2);
  for (const s of [-1, 0, 1]) arrow(k, ax + 2.9, az + s * 6.5, Math.PI, YELLOW, 2.4);
  ground(k, ax + 4.8, az, 0.12, 16, YELLOW, 0.05);
}

// ---- fuel ------------------------------------------------------------------------------------------

/** three invented fuel brands, in the liveries the country's three fuel companies wear */
const FUEL = [
  { ar: "وقود البوم", en: "BOOM Fuel", main: "#0a4ea1", trim: "#d8232a", body: "#f4f4f0" },
  { ar: "وقود السدرة", en: "SIDRA Fuel", main: "#0f8a43", trim: "#f6c915", body: "#f4f4f0" },
  { ar: "وقود نجمة", en: "NAJMA Fuel", main: "#d21f2b", trim: "#14254f", body: "#f6f3ee" },
] as const;
const GRADES = [
  { ar: "ممتاز ٩١", en: "Premium 91 · 0.085", fg: "#ffd84a" },
  { ar: "خصوصي ٩٥", en: "Super 95 · 0.105", fg: "#7dff9a" },
  { ar: "ألترا ٩٨", en: "Ultra 98 · 0.215", fg: "#ff8a7a" },
] as const;

/**
 * A fuel station, lot about 44 × 32 m: the big lit canopy over three pump islands, a price totem at the
 * kerb, the mini market behind, a roll-over car wash tunnel and an air and water point.
 * `brand` 0, 1, 2: the three liveries (blue-white-red, green-yellow, red-white-navy).
 */
export function gasStation(k: Kit, w: number, d: number, brand: number): void {
  const b = FUEL[index(brand, 3)]!;
  const cw = Math.min(24, w * 0.55), cd = Math.min(16, d * 0.5), ch = 5.4, cx = -w * 0.09, cz = d / 2 - 3 - cd / 2;
  const sw = Math.min(16, w * 0.36), sd = 6.5, sh = 4, sx = -w / 2 + 1.5 + sw / 2, sz = -d / 2 + 1 + sd / 2;
  const tw = 6, tl = Math.min(14, d * 0.45), tx = w / 2 - 2 - tw / 2, tz = -d / 2 + 1 + tl / 2, th = 4.2;
  const px = -w / 2 + 2.2, pzz = d / 2 - 2.2;
  const name = { ar: b.ar, en: b.en, style: "shop" as const, bg: b.main, fg: "#ffffff" };

  // -- the massing: forecourt, canopy (its lit underside and the pad it lights), store, wash tunnel, totem
  k.lod(0);
  ground(k, 0, 0, w - 0.4, d - 0.4, ASPHALT);
  ground(k, cx, cz, cw + 2, cd + 2, "#c4c1b8", 0.04, { night: 0.32 });
  for (const yaw of [0, HALF, Math.PI, -HALF]) {
    const flat = yaw === 0 || yaw === Math.PI;
    face(k, cx + Math.sin(yaw) * (flat ? cd : cw) / 2, ch, cz + Math.cos(yaw) * (flat ? cd : cw) / 2, flat ? cw : cd, 1, yaw, b.main, { night: 0.5 });
  }
  ground(k, cx, cz, cw, cd, WHITE, ch + 1);
  under(k, cx, cz, cw, cd, ch, "#f4f8ff", { night: 1 });
  k.box(sx, 0, sz, sw, sh, sd, b.body);
  k.solid(sx, sz, sw, sd, 0, sh);
  for (const s of [-1, 1]) {
    k.box(tx + s * (tw / 2 - 0.15), 0, tz, 0.3, th, tl, b.body);
    k.solid(tx + s * (tw / 2 - 0.15), tz, 0.3, tl, 0, th);
  }
  k.box(tx, th, tz, tw, 0.5, tl, b.main);
  k.box(px, 0, pzz, 0.6, 7.6, 2.4, b.body);
  k.solid(px, pzz, 0.6, 2.4, 0, 7.6);

  // -- canopy
  k.lod(1);
  for (const yaw of [0, HALF, Math.PI, -HALF]) {
    const along = yaw === 0 || yaw === Math.PI ? cw : cd, out = (yaw === 0 || yaw === Math.PI ? cd : cw) / 2 + 0.01;
    const fx = cx + Math.sin(yaw) * out, fz = cz + Math.cos(yaw) * out;
    face(k, fx, ch, fz, along, 0.14, yaw, b.trim, { night: 0.7 });
    face(k, fx, ch + 0.86, fz, along, 0.14, yaw, "#ffffff", { night: 0.9 });
    if (yaw !== Math.PI) k.sign(fx + Math.sin(yaw) * 0.08, ch + 0.14, fz + Math.cos(yaw) * 0.08, 2.9, 0.72, name, { yaw });
  }
  const rows = [-1, 0, 1].map(i => cz + i * Math.min(5.2, cd / 3.1));
  for (const z of rows) {
    // an island: kerb, two columns, two pumps
    k.lod(1);
    k.box(cx, 0, z, 10.4, 0.17, 1.3, KERB, { night: 0.25 });
    for (const s of [-1, 1]) {
      k.box(cx + s * 4.5, 0.17, z, 0.5, ch - 0.17, 0.5, WHITE, { night: 0.3 });
      k.box(cx + s * 4.5, 0.17, z, 0.56, 1.1, 0.56, b.main, { night: 0.3 });
      k.solid(cx + s * 4.5, z, 0.5, 0.5, 0, ch);
      const x = cx + s * 2.2;
      k.box(x, 0.17, z, 1.05, 1.65, 0.55, b.body, { night: 0.3 });
      k.box(x, 1.82, z, 1.1, 0.28, 0.6, b.main, { night: 0.35 });
      k.box(x, 0.17, z, 1.08, 0.3, 0.58, b.trim, { night: 0.3 });
      k.solid(x, z, 1.05, 0.55, 0, 2.1);
      for (const f of [0, Math.PI]) face(k, x - 0.1 * Math.cos(f), 1.2, z + Math.cos(f) * 0.285, 0.5, 0.36, f, "#bfe2ff", { night: 1 });
      k.lod(2);
      for (const f of [-1, 1]) {
        k.box(x + f * 0.56, 0.9, z, 0.07, 0.5, 0.3, DARK);
        k.beam(x + f * 0.56, 0.95, z, x + f * 0.62, 1.9, z, 0.04, DARK);
      }
      k.cyl(cx + s * 5.05, 0, z, 0.09, 1, YELLOW, { seg: 5 });
      k.lod(1);
    }
    k.lod(2);
    for (const s of [-1.5, 1.5]) k.box(cx + s * 4, ch - 0.09, z, 1.2, 0.08, 1.2, "#ffffff", { night: 1 });
    k.box(cx, 0.17, z, 0.5, 0.9, 0.5, "#3c6e47");
  }
  for (const z of [rows[0]! - 2.6, (rows[0]! + rows[1]!) / 2, (rows[1]! + rows[2]!) / 2, rows[2]! + 2.6]) arrow(k, cx - cw / 2 + 2.5, z, HALF, LINE, 2.6);

  // -- price totem (read from along the street)
  k.lod(1);
  k.box(px, 5.9, pzz, 0.66, 1.7, 2.5, b.main, { night: 0.5 });
  for (const s of [-1, 1]) {
    const yaw = s * HALF, x = px + s * 0.39;
    k.sign(x, 6.45, pzz, 2.2, 0.55, name, { yaw });
    GRADES.forEach((g, i) => k.sign(x, 4.9 - i * 0.82, pzz, 2.16, 0.72, { ar: g.ar, en: g.en, style: "neon", fg: g.fg }, { yaw }));
    face(k, px + s * 0.31, 5.72, pzz, 2.4, 0.1, yaw, b.trim, { night: 0.7 });
  }

  // -- the mini market
  const zs = sz + sd / 2, sp = Math.max(3, Math.round(sw / 3.2)), pw = (sw - 1) / sp;
  k.box(sx, sh - 0.9, zs + 0.2, sw + 0.3, 0.9, 0.5, b.main, { night: 0.35 });
  k.box(sx, 0, zs + 1, sw + 1, 0.17, 2, PAVE);
  for (let i = 0; i < sp; i++) glass(k, sx - sw / 2 + 0.5 + (i + 0.5) * pw, 0.35, zs + 0.02, pw - 0.18, 2.6, 0, true);
  k.sign(sx, sh - 0.85, zs + 0.54, 3.2, 0.8, { ar: "ميني ماركت", en: "Mini Market", style: "shop", bg: "#f6f6f2", fg: b.main });
  face(k, sx, 0.17, zs + 0.03, 1.7, 2.4, 0, "#d9ecf8", { night: 0.8, gloss: 0.6 });
  k.lod(2);
  for (let i = 0; i < sp; i++) under(k, sx - sw / 2 + 0.5 + (i + 0.5) * pw, zs + 0.25, 1.4, 0.2, sh - 0.91, COOL, { night: 1 });
  k.box(sx - sw / 2 + 1.5, 0.17, zs + 0.5, 1.8, 0.95, 0.8, WHITE);
  k.box(sx - sw / 2 + 1.5, 1.12, zs + 0.5, 1.84, 0.08, 0.84, "#2a7fd0");
  k.box(sx + sw / 2 - 1.2, 0.17, zs + 0.45, 0.9, 1.9, 0.7, "#c8242b", { night: 0.3 });
  face(k, sx + sw / 2 - 1.2, 0.5, zs + 0.81, 0.7, 1.4, 0, "#ffe0d8", { night: 0.8 });
  acUnit(k, sx - 3, sh, sz, 0);
  acUnit(k, sx + 2, sh, sz - 1, HALF);

  // -- the car wash
  const zt = tz + tl / 2;
  k.lod(1);
  k.box(tx, th - 0.9, zt + 0.1, tw, 1.4, 0.2, b.main);
  k.sign(tx, th - 0.75, zt + 0.29, 4.4, 1.1, { ar: "غسيل سيارات", en: "Car Wash", style: "shop", bg: "#1479c9", fg: "#ffffff" });
  under(k, tx, tz, tw - 1.2, tl - 1, th - 0.01, "#eaf4ff", { night: 0.7 });
  // the roll-over machine: a yellow gantry with two upright brushes and one across
  const gz = zt - 3;
  for (const s of [-1, 1]) {
    k.box(tx + s * 2.2, 0, gz, 0.35, 3.5, 1.2, YELLOW);
    k.cyl(tx + s * 1.45, 0.3, gz + 0.1, 0.5, 2.5, s < 0 ? "#2a6fd1" : "#d8343a", { seg: 8 });
  }
  k.box(tx, 3.2, gz, 4.75, 0.45, 1.2, YELLOW);
  k.cyl(tx - 1.6, 2.75, gz - 0.9, 0.45, 3.2, "#2a6fd1", { axis: "x", seg: 8 });
  k.lod(2);
  for (const s of [-1, 1]) {
    k.box(tx + s * 1.9, 0, tz, 0.1, 0.1, tl - 0.4, STEEL);
    for (let i = 0; i < 4; i++) face(k, tx + s * (tw / 2 - 0.15), 0.1 + i * 0.5, zt + 0.01, 0.3, 0.25, 0, i % 2 ? DARK : YELLOW);
  }
  arrow(k, tx, zt + 3, Math.PI, LINE, 2.4);

  // -- air and water, the way in and the way out, a planted kerb along the street
  const ax = Math.min(w / 2 - 3, cx + cw / 2 + 4), az = cz + 2;
  k.lod(1);
  k.box(ax, 0, az, 1.6, 0.17, 1.2, KERB);
  k.box(ax, 0.17, az, 0.5, 1.4, 0.36, "#1f6fb8");
  k.sign(ax, 2.1, az, 1, 0.5, { ar: "هواء · ماء", en: "Air · Water", style: "plate" }, { yaw: -HALF, double: true });
  k.lod(2);
  k.cyl(ax, 0, az, 0.04, 2.1, GALV, { seg: 4, caps: false });
  k.cyl(ax - 0.1, 1.15, az + 0.19, 0.2, 0.08, "#c8242b", { axis: "z", seg: 6 });
  k.beam(ax + 0.2, 1, az + 0.2, ax + 0.55, 0.2, az + 0.4, 0.04, DARK);
  arrow(k, -w / 2 + 6, d / 2 - 2.2, Math.PI, LINE, 2.8);
  arrow(k, w / 2 - 6, d / 2 - 2.2, 0, LINE, 2.8);
  k.lod(1);
  const bed = Math.max(4, w - 26);
  k.box(1, 0, d / 2 - 0.7, bed, 0.2, 1, KERB);
  k.lod(2);
  for (let i = 0; i < 4; i++) shrub(k, 1 + (i - 1.5) * bed / 4, 0.15, d / 2 - 0.7, 0.8);
}

// ---- coffee, shawarma, drive-thru ------------------------------------------------------------------

const CAFES = [
  { ar: "قهوة ركوة", en: "Rakwa Coffee", fg: "#ffb36b" },
  { ar: "محمصة حبّة", en: "Habba Roasters", fg: "#ff7fb6" },
  { ar: "قهوة مزاج", en: "Mazaj Coffee", fg: "#8fe3ff" },
] as const;

/**
 * A specialty coffee shop, lot about 12 × 10 m: a minimalist box of fair-faced concrete, timber slats
 * and black steel with a wall of glass and a neon script sign, and tables on the pavement in front
 * under festoon lights or parasols. The seed chooses the name, the seating and which side the timber is.
 */
export function coffeeShop(k: Kit, w: number, d: number, seed: number): void {
  const r = rng(seed), cafe = CAFES[index(seed, CAFES.length)]!;
  const bw = w - 1, bd = Math.max(5, d - 4.4), bh = 4.2, bz = -d / 2 + 0.3 + bd / 2, zf = bz + bd / 2, m = r() < 0.5 ? -1 : 1;
  const gw = bw * 0.62, gx = -m * (bw / 2 - gw / 2 - 0.3), tx = m * (bw / 2 - (bw - gw - 0.3) / 2), tw = bw - gw - 0.9;
  k.lod(0);
  k.box(0, 0, bz, bw, bh, bd, CONCRETE);
  k.solid(0, bz, bw, bd, 0, bh);

  k.lod(1);
  k.box(0, bh, bz, bw + 0.1, 0.12, bd + 0.1, DARK);
  // the glass wall in its black steel frame, the door at its end
  k.box(gx, 0.1, zf + 0.04, gw + 0.2, 3.25, 0.1, "#1d1f22");
  const panes = 3, pw = (gw - 1.3) / panes;
  for (let i = 0; i < panes; i++) glass(k, gx - m * (gw / 2 - (i + 0.5) * pw - 0.05), 0.25, zf + 0.1, pw - 0.12, 2.95, 0, true, true);
  glass(k, gx + m * (gw / 2 - 0.6), 0.2, zf + 0.1, 1.05, 2.4, 0, true, true);
  k.box(gx, 3.35, zf + 0.85, gw + 0.6, 0.1, 1.7, "#1d1f22");
  k.sign(gx, 3.5, zf + 0.09, 3, 0.75, { ar: cafe.ar, en: cafe.en, style: "neon", fg: cafe.fg });
  // the timber-slat end with the take-away hatch
  k.box(tx, 0.1, zf + 0.05, tw, bh - 0.3, 0.1, WOOD);
  face(k, tx, 1.15, zf + 0.11, Math.min(1.5, tw - 0.6), 1, 0, "#f0dcb4", { night: 0.7, gloss: 0.5 });
  k.box(tx, 1.05, zf + 0.25, Math.min(1.7, tw - 0.4), 0.06, 0.4, "#1d1f22");
  // a side window
  face(k, -m * (bw / 2 + 0.01), 1, bz + bd * 0.15, bd * 0.4, 1.9, -m * HALF, "#f0dcb4", { night: 0.45, gloss: 0.6 });
  // the terrace: a strip of deck, steel planters towards the street
  const tz = (zf + d / 2 - 0.3) / 2, td = d / 2 - 0.3 - zf;
  k.box(0, 0, tz, bw, 0.1, td, "#a58a68");
  const beds = Math.max(2, Math.round(bw / 4));
  for (let i = 0; i < beds; i++) {
    const x = -bw / 2 + (i + 0.5) * bw / beds;
    k.box(x, 0.1, d / 2 - 0.65, bw / beds - 1.3, 0.6, 0.5, "#26282b");
    k.box(x, 0.7, d / 2 - 0.65, bw / beds - 1.4, 0.45, 0.4, "#58763a");
  }

  k.lod(2);
  const slats = Math.round(tw / 0.22);
  for (let i = 0; i < slats; i += 2) face(k, tx - tw / 2 + (i + 0.5) * tw / slats, 0.1, zf + 0.105, tw / slats * 0.7, bh - 0.3, 0, "#6f4c31");
  for (let i = 0; i <= panes; i++) k.box(gx - m * (gw / 2 - i * pw), 0.2, zf + 0.11, 0.06, 3.05, 0.05, "#1d1f22");
  under(k, gx, zf + 0.9, gw - 0.6, 0.25, 3.34, WARM, { night: 1 });
  acUnit(k, m * 1, bh + 0.12, bz - 1, 0);
  acUnit(k, m * 2.2, bh + 0.12, bz - 1, 0);
  // a bench against the glass, an A-board by the door
  k.box(gx - m * 0.6, 0.1, zf + 0.5, gw * 0.45, 0.42, 0.45, "#9a7650");
  for (const s of [-1, 1]) face(k, gx + m * (gw / 2 + 0.2) + s * 0.14, 0.1, zf + 1.3, 0.6, 0.95, s * 0.25, "#22252a", { both: true });
  // tables for two
  const seats = Math.max(2, Math.min(4, Math.floor(bw / 3))), cover = r() < 0.5;
  const chairCol = pick(r, ["#26282b", "#c9a26a", "#e8e4d8"]);
  for (let i = 0; i < seats; i++) {
    const x = -bw / 2 + (i + 0.5) * bw / seats + (r() - 0.5) * 0.4, z = tz + 0.35 + (r() - 0.5) * 0.3;
    table(k, x, z, 0.7, "#d9d2c2", true);
    chair(k, x - 0.65, z, HALF + (r() - 0.5) * 0.5, chairCol);
    chair(k, x + 0.65, z, -HALF + (r() - 0.5) * 0.5, chairCol);
    if (cover) parasol(k, x, z + 0.02, 1.25, i % 2 ? "#e9e2d0" : "#2f4f47");
  }
  if (!cover) {
    for (const s of [-1, 1]) {
      const x = s * (bw / 2 - 0.3);
      k.cyl(x, 0, d / 2 - 0.5, 0.04, 3.1, "#1d1f22", { seg: 4, caps: false });
      festoon(k, s * (bw / 2 - 0.5), 3.6, zf + 0.1, x, 3.1, d / 2 - 0.5, 5);
    }
    festoon(k, -bw / 2 + 0.3, 3.1, d / 2 - 0.5, bw / 2 - 0.3, 3.1, d / 2 - 0.5, 9);
  }
}

/**
 * A shawarma and falafel stand, about 5 × 3 m (with its awning and two standing tables, 5.6 × 5 m):
 * an open counter under a lit sign, the upright spits turning before their glowing burners, a lit
 * menu, the fruit for fresh juice piled at one end. The seed chooses the colours and the awning.
 */
export function shawarmaStand(k: Kit, seed: number): void {
  const r = rng(seed);
  const body = pick(r, [WHITE, CREAM, "#e7e2d6"]), trim = pick(r, ["#b3261e", "#1d6b46", "#a8641c"]);
  k.lod(0);
  k.box(0, 0, -1.4, 5, 2.9, 0.2, body);
  for (const s of [-1, 1]) k.box(s * 2.42, 0, -0.2, 0.16, 2.9, 2.2, body);
  k.box(0, 2.9, 0.15, 5.4, 0.22, 3.5, body);
  k.box(0, 0, 1.2, 5, 1.02, 0.6, trim);
  k.solid(0, 0, 5, 3, 0, 3.1);

  k.lod(1);
  k.box(0, 1.02, 1.2, 5.1, 0.05, 0.7, "#c9ccce", { gloss: 0.6 });
  k.box(0, 3.12, 1.75, 5.4, 1.15, 0.14, trim);
  k.sign(0, 3.2, 1.9, 3, 1, { ar: "شاورما", en: "Shawarma", style: "shop", bg: "#b3261e", fg: "#ffe9a8" });
  // the lit menu along the back
  k.sign(-1.55, 1.95, -1.28, 1.5, 0.5, { ar: "فلافل", en: "Falafel", style: "shop", bg: "#1d6b46", fg: "#ffffff" });
  shopSign(k, 1.55, 1.95, -1.28, 1.5, SHOPS.juice);
  face(k, 0, 1.85, -1.28, 1.4, 0.75, 0, "#fff4dc", { night: 0.8 });
  face(k, 0, 1.05, -1.295, 4.68, 1.84, 0, body, { night: 0.35 });
  // the spits: lamb and chicken, each before its burner
  for (const [x, meat] of [[-1.7, "#8f4f26"], [-0.75, "#d1a05e"]] as const) {
    k.box(x, 1.07, 0.35, 0.7, 0.06, 0.6, GALV);
    k.box(x, 1.13, 0.05, 0.6, 1.05, 0.1, "#ff6a1e", { always: 0.75 });
    k.cyl(x, 1.2, 0.4, 0.17, 0.85, meat, { seg: 7, top: 0.27, always: 0.12 });
    k.cyl(x, 1.13, 0.4, 0.02, 1.2, GALV, { seg: 3, caps: false });
  }
  // fruit for the juice
  k.box(1.5, 1.07, 0.95, 1.7, 0.16, 0.5, WOOD);
  k.box(1.5, 1.07, 0.5, 1.7, 0.42, 0.45, WOOD);
  const fruit = ["#f08a1c", "#c8242b", "#f2c62a", "#7fb23a"];
  for (let i = 0; i < 4; i++) k.ball(1.05 + (i % 2) * 0.85, i < 2 ? 1.23 : 1.49, i < 2 ? 0.97 : 0.5, 0.36, fruit[i]!, { seg: 5, to: 0.5, squash: 0.7, night: 0.25 });
  under(k, 0, 0.6, 4.4, 0.3, 2.89, WARM, { night: 1 });

  k.lod(2);
  // the awning, in stripes
  if (r() < 0.8) for (let i = 0; i < 6; i++) {
    const x0 = -2.7 + i * 0.9;
    k.quad([x0, 2.5, 2.75], [x0 + 0.9, 2.5, 2.75], [x0 + 0.9, 2.92, 1.85], [x0, 2.92, 1.85], i % 2 ? WHITE : trim, { both: true });
  }
  // falafel in their tray, the fryer, squeezed juice in jars
  k.box(0.1, 1.07, 0.75, 0.6, 0.1, 0.4, GALV);
  for (let i = 0; i < 2; i++) k.box(-0.05 + i * 0.3, 1.17, 0.75, 0.2, 0.08, 0.26, "#6e4a1f");
  k.box(0.1, 1.07, 0.25, 0.5, 0.3, 0.4, "#8d9499");
  for (let i = 0; i < 3; i++) k.cyl(0.7 + i * 0.3, 1.07, 1.28, 0.09, 0.3, ["#f39a2b", "#c0283a", "#e9d04a"][i]!, { seg: 5, gloss: 0.7, night: 0.3, caps: false });
  // a net of oranges, the gas bottle round the side
  k.ball(2.15, 2.3, 1.1, 0.25, "#f08a1c", { seg: 5, squash: 1.4 });
  k.cyl(2.75, 0, -0.6, 0.18, 0.95, "#4a78a8", { seg: 6 });
  // two tables to eat standing at
  for (const s of [-1, 1]) {
    const x = s * (1.3 + r() * 0.5), z = 2.9 + r() * 0.5;
    table(k, x, z, 0.75, "#d9d6cc", true, 1.1);
    k.cyl(x + 0.15, 1.1, z - 0.1, 0.05, 0.16, "#c8242b", { seg: 4 });
  }
}

const DRIVE = [
  { ar: "زاد برجر", en: "ZAD Burger", bg: "#c8102e", fg: "#ffd84a", wall: "#f3efe6" },
  { ar: "دجاج لهب", en: "LAHAB Chicken", bg: "#f08a1c", fg: "#ffffff", wall: "#f1ece0" },
] as const;

/**
 * A late-night drive-thru restaurant, lot about 30 × 24 m: a fast-food box under a backlit fascia, a
 * kerbed lane wrapping it (in on the right, round the back, the pick-up window on the left), lit menu
 * boards, a tall pylon sign at the kerb, and in front the numbered bays where trays are brought out
 * to the cars. The seed chooses the brand.
 */
export function driveThru(k: Kit, w: number, d: number, seed: number): void {
  const r = rng(seed), br = DRIVE[index(seed, DRIVE.length)]!;
  const bw = Math.min(11, w * 0.37), bd = Math.min(7.5, d * 0.31), bh = 4.4, lw = 3.6;
  const bz = -d / 2 + 0.9 + lw + 0.5 + bd / 2, zf = bz + bd / 2, zb = bz - bd / 2;
  const lx = bw / 2 + 0.5 + lw / 2, ox = bw / 2 + 0.5 + lw + 0.15, oz = zb - 0.5 - lw - 0.15, lz = zb - 0.5 - lw / 2;
  const px = w / 2 - 2.2, pz = d / 2 - 2.4, ph = 9.5;
  const name = { ar: br.ar, en: br.en, style: "shop" as const, bg: br.bg, fg: br.fg };

  k.lod(0);
  ground(k, 0, 0, w - 0.4, d - 0.4, ASPHALT);
  ground(k, 0, (oz + zf + 6.5) / 2, ox * 2 - 0.3, zf + 6.5 - oz, "#6a6a6c", 0.04, { night: 0.3 });
  k.box(0, 0, bz, bw, bh - 1.1, bd, br.wall);
  for (const yaw of [0, HALF, Math.PI, -HALF]) {
    const flat = yaw === 0 || yaw === Math.PI;
    face(k, Math.sin(yaw) * (bw / 2 + 0.2), bh - 1.1, bz + Math.cos(yaw) * (bd / 2 + 0.2), (flat ? bw : bd) + 0.4, 1.1, yaw, br.bg, { night: 0.55 });
  }
  ground(k, 0, bz, bw + 0.4, bd + 0.4, "#d9d6cc", bh);
  under(k, 0, bz, bw + 0.4, bd + 0.4, bh - 1.1, br.bg);
  k.solid(0, bz, bw, bd, 0, bh);
  k.box(px, 0, pz, 0.5, ph - 2.2, 0.5, "#d9d6cc");
  k.box(px, ph - 2.2, pz, 0.7, 2.2, 3.9, br.bg, { night: 0.55 });
  k.solid(px, pz, 0.5, 0.5, 0, ph);

  // -- the building
  k.lod(1);
  k.box(0, 0, bz, bw + 1, 0.17, bd + 1, PAVE);
  k.box(0, 0, bz, bw + 0.06, 0.9, bd + 0.06, br.bg);
  k.sign(0, bh - 1.05, zf + 0.29, 3, 1, name);
  for (const s of [-1, 1]) k.sign(s * (bw / 2 + 0.29), bh - 1.05, bz, 3, 1, name, { yaw: s * HALF });
  // glazed front with the door and, beside it, the hatch the trays come out of
  const gw = bw * 0.5;
  for (let i = 0; i < 3; i++) glass(k, -bw / 2 + 0.6 + (i + 0.5) * gw / 3, 0.95, zf + 0.02, gw / 3 - 0.12, 2.2, 0, true);
  glass(k, 0.9, 0.17, zf + 0.02, 1.2, 2.5, 0, true);
  k.box(bw / 2 - 1.7, 1, zf + 0.25, 1.8, 0.08, 0.5, GALV, { gloss: 0.5 });
  face(k, bw / 2 - 1.7, 1.08, zf + 0.02, 1.5, 1.1, 0, "#fff0d0", { night: 0.9 });
  k.box(bw / 2 - 1.7, 2.3, zf + 0.4, 2.1, 0.1, 0.8, br.bg);
  // the pick-up window on the driver's side of the lane
  k.box(-bw / 2 - 0.25, 0.95, bz + 0.6, 0.5, 1.5, 1.7, br.wall);
  face(k, -bw / 2 - 0.51, 1.15, bz + 0.6, 1.3, 1.05, -HALF, "#fff0d0", { night: 0.9 });
  k.box(-bw / 2 - 0.5, 2.55, bz + 0.6, 1.1, 0.1, 2.3, br.bg);
  k.sign(-bw / 2 - 0.26, 2.7, bz + 0.6, 1.8, 0.6, { ar: "استلام الطلبات", en: "Pick-Up", style: "shop", bg: "#f6f3ea", fg: br.bg }, { yaw: -HALF });
  // a shade over the tray bays, lit from below
  const nb = Math.max(2, Math.min(5, Math.floor((ox * 2 - 1) / 2.8))), by = zf + 0.9;
  k.box(0, 3.1, by + 1.9, nb * 2.8 + 0.6, 0.18, 3.6, br.bg);
  under(k, 0, by + 1.9, nb * 2.8, 3, 3.09, "#fff6e0", { night: 0.9 });
  for (const s of [-1, 1]) k.box(s * nb * 1.4, 0, by + 0.5, 0.22, 3.1, 0.22, "#d9d6cc");
  // the lane: its outer kerb, the way in under a height bar, menu boards, and the verge
  k.box(ox + 0.15, 0, (oz + zf + 1) / 2, 0.3, 0.2, zf + 1 - oz, YELLOW);
  k.box(-ox - 0.15, 0, (oz + zf + 1) / 2, 0.3, 0.2, zf + 1 - oz, YELLOW);
  k.box(0, 0, oz - 0.15, ox * 2 + 0.6, 0.2, 0.3, YELLOW);
  const ez = zf + 2.2;
  for (const s of [-1, 1]) k.box(lx + s * (lw / 2 + 0.05), 0, ez, 0.2, 3.3, 0.2, "#d9d6cc");
  k.box(lx, 3, ez, lw + 0.5, 0.9, 0.3, br.bg, { night: 0.4 });
  k.sign(lx, 3.02, ez + 0.24, 2.55, 0.85, { ar: "طلبات السيارات", en: "Drive-Thru", style: "shop", bg: br.bg, fg: br.fg });
  for (const [z, big] of [[bz + 1.2, 1], [bz + 3.8, 0]] as const) k.place(lx - lw / 2 - 0.15, 0, z, 0.9, () => {
    k.box(0, 0, 0, 0.16, 1, 0.16, DARK);
    k.box(0, 1, 0, big ? 1.9 : 1.2, 1.5, 0.2, DARK);
    face(k, 0, 1.08, 0.105, big ? 1.75 : 1.05, 1.34, 0, "#fff3d6", { night: 0.9 });
    k.lod(2);
    for (let i = 0; i < (big ? 6 : 2); i++) face(k, (big ? -0.58 + (i % 3) * 0.58 : 0), 1.2 + Math.floor(i / 3) * 0.62 + (big ? 0 : i * 0.6), 0.11, 0.42, 0.42, 0, pick(r, ["#c8502a", "#e8b03a", "#7a3b1e", "#d8232a", "#5a8a3a"]), { night: 0.6 });
    k.lod(1);
  });
  k.sign(lx - lw / 2 - 0.15, 2.55, bz + 1.2, 1.5, 0.5, { ar: "اطلب هنا", en: "Order Here", style: "shop", bg: br.bg, fg: br.fg }, { yaw: 0.9 });
  // -- the pylon
  for (const s of [-1, 1]) {
    k.sign(px + s * 0.44, ph - 1.75, pz, 3.6, 1.2, name, { yaw: s * HALF });
    k.sign(px + s * 0.36, ph - 3.15, pz, 2.4, 0.8, { ar: "٢٤ ساعة", en: "Open 24 Hours", style: "neon", fg: "#ffe14a" }, { yaw: s * HALF });
  }

  k.lod(2);
  // tray bays with their numbers
  bays(k, 0, by + 2.9, nb, 2.8, 5.2);
  for (let i = 0; i < nb; i++) {
    const x = (i - (nb - 1) / 2) * 2.8;
    k.cyl(x - 1.4, 0, by + 0.35, 0.04, 2.1, GALV, { seg: 4, caps: false });
    k.sign(x - 1.4, 1.5, by + 0.4, 0.6, 0.6, { en: String(i + 1), style: "shop", bg: br.bg, fg: br.fg });
  }
  arrow(k, lx, zf - 1, Math.PI, YELLOW, 2.6);
  arrow(k, lx - 1.5, lz, -HALF, YELLOW, 2.6);
  arrow(k, -lx, zb + 1, 0, YELLOW, 2.6);
  arrow(k, -lx, zf + 4, 0, YELLOW, 2.6);
  under(k, -bw / 2 - 0.5, bz + 0.6, 0.8, 1.6, 2.54, COOL, { night: 1 });
  for (let i = 0; i < 3; i++) under(k, -bw / 2 + 1 + i * (bw - 2) / 2, zf + 0.35, 1.2, 0.25, bh - 1.11, COOL, { night: 1 });
  acUnit(k, -1.5, bh, bz - 1, 0);
  acUnit(k, 0.5, bh, bz - 1, 0);
  k.cyl(2.5, bh, bz - 1.5, 0.3, 0.9, GALV, { seg: 6 });
  // a little planting on the sandy verges
  for (const s of [-1, 1]) {
    const vx = s * (ox + (w / 2 - ox) / 2 - 0.3);
    if (w / 2 - ox > 2.2) {
      k.lod(1);
      ground(k, s * (ox + 0.3 + (w / 2 - ox - 0.6) / 2), (oz + zf) / 2, w / 2 - ox - 0.6, zf - oz, "#cdb88c", 0.05);
      k.lod(2);
      if (w / 2 - ox > 4.5) {
        palm(k, vx, oz + 3 + r() * 2, 5 + r() * 2, r, 2);
        if (s < 0) palm(k, vx, zf + 3, 5 + r() * 2, r, 2);
      }
      for (let i = 0; i < 2; i++) shrub(k, vx + (r() - 0.5), 0, bz + i * 3 - 1, 0.9);
    }
  }
}

// ---- a row of shops --------------------------------------------------------------------------------

const ROW_KINDS: (keyof typeof SHOPS)[] = ["restaurant", "sweets", "mobile", "exchange", "abaya", "perfumes", "parts", "juice", "baqala", "laundry", "barber", "tailor"];

/** What a shop of some kind puts out on the pavement, in front of its door at the origin. */
function goods(k: Kit, kind: keyof typeof SHOPS, r: Rnd): void {
  const side = r() < 0.5 ? -1 : 1;
  if (kind === "restaurant") {
    table(k, side * 1.6, 1, 0.75, "#e9e4d6");
    chair(k, side * 1.6 - 0.65, 1, HALF, "#e9e6dc");
    chair(k, side * 1.6 + 0.65, 1, -HALF, "#e9e6dc");
    k.box(-side * 2, 0, 0.6, 0.6, 1.5, 0.5, "#8d9499");
  } else if (kind === "sweets") {
    k.box(side * 1.6, 0, 0.6, 1.6, 0.9, 0.6, "#7a5234");
    k.box(side * 1.6, 0.9, 0.6, 1.6, 0.5, 0.6, "#cfe2ea", { gloss: 0.8, night: 0.4 });
    for (let i = 0; i < 3; i++) k.box(side * 1.6 - 0.5 + i * 0.5, 0.95, 0.6, 0.4, 0.1, 0.4, pick(r, ["#e2a23a", "#c9733a", "#e9d8a0", "#7fb23a"]));
  } else if (kind === "mobile" || kind === "exchange") {
    for (const s of [-1, 1]) face(k, side * 1.9 + s * 0.13, 0, 1.1, 0.6, 1, s * 0.25, kind === "mobile" ? "#0d5fa8" : "#0f6b3c", { both: true });
    k.box(-side * 1.8, 0, 0.45, 0.7, 1.7, 0.4, kind === "mobile" ? "#e8483a" : "#1b1d22", { night: 0.5 });
    k.box(-side * 1.8, 1.9, 0.3, 1.4, 0.22, 0.1, kind === "mobile" ? "#35c2ff" : "#ff3b30", { night: 1 });
  } else if (kind === "abaya" || kind === "tailor") {
    for (let i = 0; i < 2; i++) {
      const x = side * (1.2 + i * 0.9), col = kind === "abaya" ? "#18181c" : i ? "#f1efe8" : "#d8d2c2";
      k.cyl(x, 0.15, 0.7, 0.34, 1.35, col, { seg: 6, top: 0.2 });
      k.ball(x, 1.63, 0.7, 0.12, kind === "abaya" ? "#18181c" : "#d9d2c0", { seg: 4 });
    }
  } else if (kind === "perfumes") {
    k.box(side * 1.6, 0, 0.55, 1.3, 0.8, 0.5, "#3a2a18");
    k.box(side * 1.6, 0.8, 0.55, 1.3, 0.7, 0.5, "#e6d6a8", { gloss: 0.8, night: 0.5 });
    k.cyl(-side * 1.9, 0, 0.7, 0.16, 0.5, "#b08d3c", { seg: 4, top: 0.07, gloss: 0.6 });
    k.cyl(-side * 1.9, 0.5, 0.7, 0.07, 0.3, "#b08d3c", { seg: 4, top: 0.2, gloss: 0.6 });
  } else if (kind === "parts") {
    for (let i = 0; i < 2; i++) k.cyl(side * (1.3 + i * 0.75), 0, 0.7 + i * 0.3, 0.33, 0.7 + i * 0.25, "#222326", { seg: 8 });
    k.cyl(-side * 1.8, 0, 0.6, 0.29, 0.88, "#2a5f9c", { seg: 8 });
    k.box(-side * 1.1, 0, 0.6, 0.6, 0.45, 0.5, "#b08a5a");
  } else if (kind === "juice") {
    k.box(side * 1.6, 0, 0.7, 1.8, 0.85, 0.7, "#f08a1c");
    for (let i = 0; i < 3; i++) k.ball(side * 1.6 - 0.58 + i * 0.58, 0.85, 0.7, 0.27, ["#f08a1c", "#c8242b", "#f2c62a"][i]!, { seg: 6, to: 0.5, squash: 0.8 });
    parasol(k, side * 1.6, 0.9, 1.2, "#f6ead0");
  } else if (kind === "baqala") {
    for (let i = 0; i < 3; i++) k.box(side * 1.5 + (i % 2) * 0.1, i * 0.32, 0.6, 0.8, 0.3, 0.55, i % 2 ? "#9fc8e8" : "#7fb6de");
    k.box(-side * 1.7, 0, 0.55, 1.2, 0.9, 0.65, WHITE);
    k.box(-side * 1.7, 0.9, 0.55, 1.22, 0.07, 0.67, "#d8232a");
    k.cyl(side * 2.4, 0, 0.5, 0.17, 0.9, "#4a78a8", { seg: 6 });
  } else if (kind === "laundry") {
    k.beam(side * 0.9, 1.6, 0.8, side * 2.5, 1.6, 0.8, 0.04, GALV);
    for (const x of [0.9, 2.5]) k.cyl(side * x, 0, 0.8, 0.03, 1.6, GALV, { seg: 4, caps: false });
    for (let i = 0; i < 4; i++) face(k, side * (1.15 + i * 0.36), 0.6, 0.8, 0.3, 1, HALF, pick(r, ["#f1efe8", "#9fb8d8", "#e9e2c8", "#c9c9cf"]), { both: true });
  } else if (kind === "barber") {
    for (let j = 0; j < 4; j++) k.cyl(side * 1.2, 1.1 + j * 0.25, 0.25, 0.1, 0.25, ["#d8232a", "#f4f3ee", "#1f4f8f", "#f4f3ee"][j]!, { seg: 6, caps: j === 3, night: 0.5 });
    k.box(-side * 1.7, 0, 0.6, 1.3, 0.45, 0.4, "#7a5234");
  }
}

/**
 * A row of n ground-floor shops for a commercial strip: each 6 m wide, 9 m deep and 4.2 m high under
 * one parapet (4.9 m), the row centred on the origin, fronts on +z at z = 4.5. Big lit sign boxes,
 * some shutters down, air conditioners over the doors, goods out on the pavement (to z = 7.5).
 * The seed chooses the trades, which are shut, the colours.
 */
export function shopRow(k: Kit, n: number, seed: number): void {
  const r = rng(seed), W = n * 6, zf = 4.5;
  const wall = pick(r, [CREAM, BEIGE, SAND, "#d9d2c4"]);
  k.lod(0);
  k.box(0, 0, 0, W, 4.9, 9, wall);
  k.solid(0, 0, W, 9, 0, 4.9);
  let at = Math.floor(r() * ROW_KINDS.length);
  for (let i = 0; i < n; i++) {
    at = (at + 1 + Math.floor(r() * 4)) % ROW_KINDS.length;
    const kind = ROW_KINDS[at]!, shop = SHOPS[kind], shut = r() < 0.22, lit = !shut && r() < 0.85, door = r() < 0.5 ? -1 : 1;
    k.place(-W / 2 + 6 * i + 3, 0, zf, 0, () => {
      k.lod(1);
      shopSign(k, 0, 2.72, 0.09, 4.2 + Math.floor(r() * 3) * 0.45, shop, shut ? { night: 0.35 } : undefined);
      k.box(-3, 0, 0.08, 0.36, 4.2, 0.16, STONE);
      if (i === n - 1) k.box(3, 0, 0.08, 0.36, 4.2, 0.16, STONE);
      if (shut) face(k, 0, 0.12, 0.02, 5.2, 2.5, 0, "#9aa0a3");
      else {
        glass(k, -door * 0.75, 0.5, 0.02, 3.6, 2.1, 0, lit);
        glass(k, door * 1.95, 0.12, 0.02, 1.2, 2.45, 0, lit);
      }
      if (!shut && r() < 0.3) k.quad([-2.7, 2.2, 1.2], [2.7, 2.2, 1.2], [2.7, 2.68, 0.05], [-2.7, 2.68, 0.05], pick(r, ["#b3261e", "#1d6b46", "#274a7f", "#d9c9a0"]), { both: true });
      k.lod(2);
      k.box(0, 0, 0.25, 5.4, 0.12, 0.5, KERB);
      acUnit(k, door * 1.9 + (r() - 0.5), 4.15, 0.2, 0);
      if (shut) for (let j = 0; j < 4; j++) face(k, 0, 0.6 + j * 0.55, 0.03, 5.2, 0.05, 0, "#70767a");
      else {
        k.box(door * 1.27, 0.12, 0.04, 0.08, 2.5, 0.06, STEEL);
        if (lit && r() < 0.5) k.sign(-door * 0.9, 1.75, 0.05, 1.2, 0.6, { ar: "مفتوح", en: "OPEN", style: "neon", fg: r() < 0.5 ? "#ff4fa0" : "#35e0ff" });
        else if (lit) for (let j = 0; j < 3; j++) face(k, -door * 0.75 - 1.2 + j * 1.2, 1.2, 0.04, 0.9, 1.1, 0, pick(r, ["#e8483a", "#2a7fd0", "#f2c62a", "#23b08a", "#f1efe8"]), { night: 0.4 });
        goods(k, kind, r);
      }
    });
  }
  // on the roof: water tanks, a dish or two
  k.lod(1);
  for (let i = 0; i < n; i += 2) k.box(-W / 2 + 6 * i + 2 + r() * 3, 4.9, -2.5 + r() * 2, 1.3, 1.3, 1.3, WHITE);
}

// ---- old-Kuwait motifs the big souqs share -----------------------------------------------------------

/** A badgir (wind tower): a square shaft with tall slots near its top on every side. `massing`: seen from afar too. */
function windTower(k: Kit, x: number, z: number, s: number, h: number, col: string, massing: boolean): void {
  k.place(x, 0, z, 0, () => {
    k.lod(massing ? 0 : 1);
    k.box(0, 0, 0, s, h, s, col);
    k.solid(0, 0, s, s, 0, h);
    k.lod(1);
    k.box(0, h, 0, s + 0.5, 0.35, s + 0.5, col);
    for (const yaw of [0, HALF, Math.PI, -HALF]) for (let i = -1; i <= 1; i++) {
      const o = i * s * 0.28;
      face(k, Math.sin(yaw) * (s / 2 + 0.02) + Math.cos(yaw) * o, h * 0.63, Math.cos(yaw) * (s / 2 + 0.02) - Math.sin(yaw) * o, s * 0.16, h * 0.3, yaw, "#3a2c20");
    }
    k.lod(2);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(sx * (s / 2 + 0.05), h + 0.35, sz * (s / 2 + 0.05), 0.4, 0.5, 0.4, col);
  });
}

/** A row of chandal pole ends (the mangrove roof poles of the old houses) sticking out of a wall that faces +z turned by yaw. */
function chandal(k: Kit, x: number, y: number, z: number, len: number, yaw: number, step = 1.7): void {
  k.place(x, y, z, yaw, () => {
    const n = Math.max(1, Math.floor(len / step));
    for (let i = 0; i < n; i++) k.cyl(-len / 2 + (i + 0.5) * len / n, 0, -0.05, 0.08, 0.5, "#5a3e28", { axis: "z", seg: 3, caps: false });
  });
}

/** A tall niche or opening with a pointed head, on a wall facing +z turned by yaw. */
function niche(k: Kit, x: number, y: number, z: number, w: number, h: number, yaw: number, col: string, o?: Shape): void {
  face(k, x, y, z, w, h, yaw, col, o);
  const rx = Math.cos(yaw) * w / 2, rz = -Math.sin(yaw) * w / 2;
  k.tri([x - rx, y + h, z - rz], [x + rx, y + h, z + rz], [x, y + h + w * 0.5, z], col, o);
}

// ---- the brutalist souq ----------------------------------------------------------------------------

/**
 * A 1970s brutalist souq of downtown Kuwait City, lot about 70 × 45 m: two floors of shops behind an
 * arcade of chunky columns, six open parking decks above between deep concrete spandrels, a ramp drum
 * at the right-hand end, stair cores with slit windows, and on the roof an office slab or water tanks.
 * The seed chooses the concrete, the shops and the stains; odd seeds have the office slab, even ones the tanks;
 * `name` goes on the sign over the arcade.
 */
export function brutalistSouq(k: Kit, w: number, d: number, seed: number, name: { ar: string; en: string } = { ar: "سوق المدينة", en: "Souq Al-Madina" }): void {
  const r = rng(seed);
  const conc = pick(r, ["#b9b2a4", "#b3ab9b", "#c0b7a6"]), dark = "#201f1e", stain = "#948d80";
  const R = Math.min(8, d * 0.2, w * 0.12), X0 = -w / 2 + 1, X1 = w / 2 - 2 - 2 * R, bw = X1 - X0, bx = (X0 + X1) / 2;
  const zB = -d / 2 + 1, zF = d / 2 - 2.5, bd = zF - zB, bz = (zB + zF) / 2, ar = 4, zR = zF - ar;
  const yR = 7.6, decks = 5, top = yR + decks * 3 + 1.1;
  const office = index(seed, 2) === 1;

  // -- the massing: a dark core, the spandrel bands round it, the ramp drum
  k.lod(0);
  k.box(bx, 0, (zB + 0.6 + zR) / 2, bw - 1.2, top - 0.3, zR - zB - 0.6, dark);
  k.solid(bx, (zB + zR) / 2, bw, zR - zB, 0, top);
  k.solid(bx, zF - ar / 2, bw, ar, yR - 0.4, top);
  for (let i = 0; i <= decks; i++) k.box(bx, yR - 0.4 + i * 3, bz, bw, 1.5, bd, conc);
  const dx = X1 + 1 + R, dz = bz - bd * 0.12, dh = top - 1.2;
  k.cyl(dx, 0, dz, R, dh, conc, { seg: 8, caps: false });
  for (let i = 1; i < 7; i++) {
    const a0 = (i / 8) * TAU, a1 = ((i + 1) / 8) * TAU;
    k.tri([dx + R, dh, dz], [dx + Math.cos(a1) * R, dh, dz + Math.sin(a1) * R], [dx + Math.cos(a0) * R, dh, dz + Math.sin(a0) * R], conc);
  }
  k.solid(dx, dz, R * 1.7, R * 1.7, 0, dh);
  if (office) {
    k.box(bx - bw * 0.12, top, bz - 1, bw * 0.45, 7.2, bd * 0.42, conc);
    k.solid(bx - bw * 0.12, bz - 1, bw * 0.45, bd * 0.42, top, top + 7.2);
  }

  // -- shops on two floors behind the arcade
  k.lod(1);
  face(k, bx, 0, zR + 0.01, bw - 1.2, yR - 0.4, 0, conc);
  face(k, bx, 0, zB + 0.59, bw - 1.2, yR - 0.4, Math.PI, conc);
  face(k, X0 + 0.59, 0, (zB + zR) / 2, zR - zB, yR - 0.4, -HALF, conc);
  face(k, X1 - 0.59, 0, (zB + zR) / 2, zR - zB, yR - 0.4, HALF, conc);
  k.box(bx, 3.8, zF - ar / 2 + 0.1, bw, 0.5, ar - 0.2, conc);
  k.box(bx, 4.3, zF - 0.5, bw, 1, 0.3, conc);
  const nb = Math.max(3, Math.round(bw / 7)), bay = bw / nb;
  for (let i = 0; i <= nb; i++) {
    const x = Math.min(X1 - 0.55, Math.max(X0 + 0.55, X0 + i * bay));
    k.lod(1);
    k.box(x, 0, zF - 0.55, 1.1, yR - 0.4, 1.1, conc);
    k.solid(x, zF - 0.55, 1.1, 1.1, 0, yR - 0.4);
  }
  for (let i = 0; i < nb; i++) {
    const x = X0 + (i + 0.5) * bay;
    for (let f = 0; f < 2; f++) {
      const y = f ? 4.3 : 0, shop = SHOPS[pick(r, ROW_KINDS)], open = r() < 0.75;
      k.lod(1);
      shopSign(k, x, y + 2.5, zR + 0.1, Math.min(3.3, bay - 1.6), shop, open ? undefined : { night: 0.3 });
      if (open) glass(k, x, y + 0.25, zR + 0.03, bay - 1.8, 2.1, 0, true);
      else face(k, x, y + 0.25, zR + 0.03, bay - 1.8, 2.1, 0, "#8d9296");
    }
    k.lod(2);
    under(k, x, zF - ar / 2, 1.4, 0.25, 3.79, COOL, { night: 1 });
  }

  // -- the parking decks: dark between the bands, columns, strip lights, streaks down the concrete
  for (let i = 0; i < decks; i++) {
    const y = yR + 1.1 + i * 3;
    k.lod(1);
    for (const [fz, yaw] of [[zR + 0.02, 0], [zB + 0.58, Math.PI]] as const) for (let j = 0; j <= nb; j++) {
      const x = Math.min(X1 - 1, Math.max(X0 + 1, X0 + j * bay));
      if (yaw === 0) k.box(x, y, zF - 0.6, 0.9, 1.5, 0.9, conc);
      else face(k, x, y, fz, 0.9, 1.5, yaw, conc);
      if (j < nb && r() < 0.8) face(k, x + bay / 2, y + 1.3, yaw === 0 ? zF - 0.5 : zB + 0.58, 1.8, 0.12, yaw, "#eaf4ff", { night: 0.9 });
    }
    // (the lit soffit of the deck above, seen from the street)
    under(k, bx, zF - ar / 2 - 0.2, bw - 0.6, ar - 0.4, y + 1.49, "#c9cfd0", { night: 0.22 });
  }
  k.lod(2);
  for (let i = 0; i < Math.round(bw * 0.9); i++) {
    const front = r() < 0.6, x = X0 + 0.5 + r() * (bw - 1), lev = Math.floor(r() * (decks + 1)), wd = 0.15 + r() * 0.4, len = 0.5 + r() * 0.95;
    face(k, x, yR - 0.4 + lev * 3 + 1.5 - len, front ? zF + 0.01 : zB - 0.01, wd, len, front ? 0 : Math.PI, stain);
  }

  // -- stair and lift cores with slit windows; the expressed ramps on the end wall
  for (const [x, z, yaw] of [[X0 + bw * 0.22, zF + 0.6, 0], [X0 + bw * 0.7, zB + 0.4, Math.PI]] as const) {
    k.lod(1);
    k.box(x, 0, z, 5.2, top + 3, 3.4, conc);
    k.solid(x, z, 5.2, 3.4, 0, top + 3);
    const out = yaw === 0 ? 1.71 : -1.71;
    for (let i = 0; i < 7; i++) for (const s of [-1, 1]) {
      if (i === 0 && s > 0) continue;
      const lit = r() < 0.4;
      face(k, x + s * 1.3, 1.2 + i * 3.25, z + out, 0.35, 2.1, yaw, lit ? WARM : "#26282c", lit ? { night: 0.6 } : undefined);
    }
    if (yaw === 0) face(k, x + 1.3, 0, z + out, 1.3, 2.3, 0, "#4a4038");
  }
  k.lod(1);
  for (let i = 0; i < decks; i++) {
    const a = (i % 2 ? 1 : -1) * bd * 0.32;
    k.beam(X0 - 0.25, yR + 0.35 + i * 3, bz + a, X0 - 0.25, yR + 3.35 + i * 3, bz - a, 0.5, conc, { tall: 1.3 });
  }
  // the drum: dark slots at every deck, the bridge to the decks, the way in
  for (let i = 0; i < decks; i++) k.cyl(dx, yR + 1.2 + i * 3, dz, R + 0.03, 1.2, dark, { seg: 8, caps: false });
  k.box(X1 + 1, 0, dz, 2.4, dh - 0.5, R * 1.1, conc);
  face(k, dx, 0.1, dz + R * 0.925 + 0.02, R * 0.6, 3.2, 0, dark);
  k.sign(dx, 3.6, dz + R * 0.925 + 0.1, 2.4, 1.2, { ar: "مواقف", en: "Parking", style: "street" });
  k.sign(bx + bw * 0.2, yR + decks * 3 - 0.3, zF + 0.09, 7, 1.4, { ...name, style: "shop", bg: "#d9d2c0", fg: "#3a2f25" }, { night: 0.5 });

  // -- the roof
  if (office) {
    const ox = bx - bw * 0.12, ow = bw * 0.45, od = bd * 0.42;
    for (let i = 0; i < 2; i++) for (const s of [-1, 1]) {
      face(k, ox, top + 1.2 + i * 3.3, bz - 1 + s * (od / 2 + 0.02), ow - 1.6, 1.5, s > 0 ? 0 : Math.PI, GLASS_OFF, { gloss: 0.8 });
      for (let j = 0; j < 4; j++) if (r() < 0.4) face(k, ox - ow / 2 + 2.5 + j * (ow - 5) / 3, top + 1.2 + i * 3.3, bz - 1 + s * (od / 2 + 0.03), 2.2, 1.5, s > 0 ? 0 : Math.PI, WARM, { night: 0.5 });
    }
  } else {
    for (let i = 0; i < 4; i++) k.cyl(bx - bw * 0.3 + i * 3.4, top, bz - 2 + (i % 2) * 3.2, 1.4, 2.6, WHITE, { seg: 8 });
    k.box(bx + bw * 0.1, top, bz, 6, 2.6, 4, conc);
  }
  k.lod(2);
  arrow(k, dx, dz + R + 3, Math.PI, LINE, 2.6);
  for (let i = 0; i < 3; i++) acUnit(k, bx + bw * 0.25 + i * 1.3, top, bz + 3, 0);
}

// ---- the mega mall ---------------------------------------------------------------------------------

const SKY = "#cfe3ee";

/**
 * An expansive glass-and-stone mega mall ("Dana Walk"), lot about 180 × 110 m: long stone-clad blocks
 * along an indoor street under one continuous glass vault, a cross street under a ridge skylight
 * leading from the grand glazed entrance to a glass dome, a traditional souk-like district with wind
 * towers on the left and a modern one on the right, a multi-storey car park wing at the left end and
 * a palm-lined drop-off along the street. The seed chooses which windows are lit and small things.
 */
export function megaMall(k: Kit, w: number, d: number, seed: number): void {
  const r = rng(seed);
  const zB = -d / 2 + 2, zF = d / 2 - 26;
  const pwid = Math.min(32, w * 0.18), px = -w / 2 + 2 + pwid / 2, pd = zF - 6 - zB, pz = zB + pd / 2, ph = 16.6;
  const mx0 = -w / 2 + 2 + pwid + 0.5, mx1 = w / 2 - 2, mw = mx1 - mx0, mcx = (mx0 + mx1) / 2;
  const sw = 14, zs = (zB + zF) / 2 - 2, xc = mx0 + mw * 0.42, cw = 12;
  const fd = zF - (zs + sw / 2), fz = zF - fd / 2, bd = zs - sw / 2 - zB, bz = zB + bd / 2;
  const lw = xc - cw / 2 - mx0, lx = mx0 + lw / 2, rw = mx1 - (xc + cw / 2), rx = mx1 - rw / 2;
  const hS = 11, hM = 15, hB = 13.5, hSp = 12, eh = 17, ew = 22;
  const xb = mx0 + mw * 0.55, sandWall = "#dcc9a3", glow = { night: 0.45, gloss: 0.7 };

  // -- the massing
  k.lod(0);
  ground(k, 0, (zF + d / 2) / 2 - 0.15, w - 0.6, d / 2 - zF - 0.3, PAVE, 0.02, { night: 0.1 });
  const blocks: [number, number, number, number, number, string][] = [
    [lx, fz, lw, fd, hS, sandWall], [rx, fz, rw, fd, hM, STONE],
    [(mx0 + xb) / 2, bz, xb - mx0, bd, hB, BEIGE], [(xb + mx1) / 2, bz, mx1 - xb, bd, hB + 4.5, "#e6ddc8"],
    [mcx, zs, mw, sw, hSp, "#cfc6b0"], [xc, fz, cw, fd, hSp - 2, "#cfc6b0"],
  ];
  for (const [x, z, bw, bdp, h, col] of blocks) {
    k.box(x, 0, z, bw, h, bdp, col);
    k.solid(x, z, bw, bdp, 0, h);
  }
  k.cyl(mx0 + 3, hSp - 1.5, zs, 7.5, mw - 6, SKY, { axis: "x", seg: 8, ...glow });
  k.roof(xc, hSp - 2, fz - 1, cw, 4.5, fd - 8, SKY, glow);
  k.ball(xc, hSp, zs, 9.5, SKY, { seg: 6, to: 0.5, ...glow });
  k.box(xc, 0, zF + 1, ew, eh, 8, STONE);
  k.solid(xc, zF + 1, ew, 8, 0, eh);
  k.box(px, 0, pz, pwid, ph, pd, CONCRETE);
  k.solid(px, pz, pwid, pd, 0, ph);
  windTower(k, mx0 + 4.5, zF - 4, 5.2, 19, sandWall, true);
  windTower(k, xc - cw / 2 - 12, zF - 4, 5.2, 19, sandWall, true);

  // -- the grand entrance
  const ez = zF + 5;
  k.lod(1);
  face(k, xc, 0.4, ez + 0.02, ew - 5, 12.2, 0, SKY, { night: 0.55, gloss: 0.7 });
  k.sign(xc, 13.2, ez + 0.09, 15, 3, { ar: "ممشى الدانة", en: "DANA WALK", style: "shop", bg: "#f6f1e4", fg: "#8a6a2a" });
  for (let i = -2; i <= 2; i++) k.box(xc + i * (ew - 5) / 4, 0.4, ez + 0.1, 0.25, 12.2, 0.2, "#8d8778");
  k.box(xc, 7, ez + 5.2, ew + 8, 0.55, 10.4, WHITE);
  under(k, xc, ez + 5.2, ew + 6, 9, 6.99, "#fff6e0", { night: 0.7 });
  for (const sx of [-1, 1]) for (const sz of [0.32, 1]) k.box(xc + sx * (ew / 2 + 2.5), 0, ez + sz * 9.4, 0.6, 7, 0.6, STONE);
  k.cyl(xc, hSp, zs, 9.7, 1.2, STONE, { seg: 6, caps: false });
  // ribs along the vault
  const ribs = Math.floor((mw - 6) / 12);
  for (let i = 0; i <= ribs; i++) k.cyl(mx0 + 3 + i * (mw - 6.4) / ribs, hSp - 1.5, zs, 7.6, 0.4, "#8d949a", { axis: "x", seg: 8, caps: false });

  // -- the modern district: glass bays between stone fins, shop windows at the ground, a screen
  const m0 = xc + ew / 2, mlen = mx1 - m0, mb = Math.max(2, Math.round(mlen / 13)), mbw = mlen / mb, screen = Math.floor(r() * mb);
  for (let i = 0; i <= mb; i++) k.box(Math.min(mx1 - 0.4, m0 + 0.4 + i * (mlen - 0.8) / mb), 0, zF + 0.3, 0.8, hM + 0.6, 0.9, WHITE);
  k.box(m0 + mlen / 2, 4, zF + 0.9, mlen, 0.3, 1.8, "#8d8778");
  for (let i = 0; i < mb; i++) {
    const x = m0 + (i + 0.5) * mbw;
    k.lod(1);
    glass(k, x, 0.5, zF + 0.03, mbw - 1.6, 3.2, 0, true);
    if (i === screen) face(k, x, 5, zF + 0.05, mbw - 2.4, 8.4, 0, "#2f6fd0", { night: 0.9 });
    else face(k, x, 4.8, zF + 0.03, mbw - 1.6, 9, 0, r() < 0.6 ? SKY : "#56707e", r() < 0.6 ? glow : { gloss: 0.85 });
    k.lod(2);
    if (i === screen) for (let j = 0; j < 3; j++) face(k, x - (mbw - 2.4) * 0.3 + j * (mbw - 2.4) * 0.3, 6 + j * 1.6, zF + 0.07, (mbw - 2.4) * 0.3, 2.6, 0, ["#ff5a7a", "#ffd24a", "#f4f4f4"][j]!, { night: 0.9 });
    under(k, x, zF + 0.9, 2, 0.3, 3.99, COOL, { night: 1 });
  }
  k.lod(1);
  face(k, mx1 + 0.02, 5, fz, fd * 0.5, 7, HALF, "#d85a3a", { night: 0.5 });

  // -- the souk district: pointed openings, shuttered windows, a row of pole ends under the parapet
  const s1 = xc - ew / 2, slen = s1 - mx0, sb = Math.max(2, Math.round(slen / 6.5)), sbw = slen / sb;
  k.box(mx0 + slen / 2, hS, zF - 0.2, slen, 0.6, 0.8, sandWall);
  for (let i = 0; i < sb; i++) {
    const x = mx0 + (i + 0.5) * sbw;
    if (Math.abs(x - (mx0 + 4.5)) < 4.2 || Math.abs(x - (xc - cw / 2 - 12)) < 4.2) continue;
    const lit = r() < 0.7;
    k.lod(1);
    niche(k, x, 0.2, zF + 0.03, 3.4, 4, 0, lit ? "#ecd29a" : "#3a2c20", lit ? { night: 0.45 } : undefined);
    face(k, x, 7, zF + 0.03, 1.7, 2.1, 0, WOOD);
    k.lod(2);
    if (r() < 0.5) face(k, x, 7.2, zF + 0.05, 1.1, 1.7, 0, WARM, { night: 0.5 });
    k.box(x, 5.2, zF + 0.5, 0.3, 0.45, 0.3, "#ffc477", { night: 1 });
  }
  k.lod(2);
  chandal(k, mx0 + slen / 2, 9.9, zF, slen - 1, 0);

  // -- the car park wing
  const pf = pz + pd / 2;
  for (let i = 0; i < 5; i++) {
    const y0 = i * 3.2 + (i ? 1.3 : 0.15), gh = (i + 1) * 3.2 - 0.4 - y0;
    k.lod(1);
    face(k, px, y0, pf + 0.02, pwid - 1.4, gh, 0, "#2e2c2a");
    face(k, px, y0, pz - pd / 2 - 0.02, pwid - 1.4, gh, Math.PI, "#2e2c2a");
    face(k, px - pwid / 2 - 0.02, y0, pz, pd - 1.4, gh, -HALF, "#2e2c2a");
    for (let j = 0; j < 4; j++) {
      face(k, px - pwid / 2 + 4 + j * (pwid - 8) / 3, y0 + gh - 0.3, pf + 0.04, 1.8, 0.1, 0, "#eaf4ff", { night: 0.9 });
      face(k, px - pwid / 2 - 0.04, y0 + gh - 0.3, pz - pd / 2 + 6 + j * (pd - 12) / 3, 1.8, 0.1, -HALF, "#eaf4ff", { night: 0.9 });
    }
  }
  k.lod(1);
  k.beam(px - pwid / 2 + 3, 0.3, pf + 0.4, px + pwid / 2 - 3, 3.5, pf + 0.4, 0.6, CONCRETE, { tall: 1.2 });
  k.sign(px, ph - 2.6, pf + 0.1, 10, 2, { ar: "ممشى الدانة", en: "DANA WALK", style: "shop", bg: "#f6f1e4", fg: "#8a6a2a" });
  k.sign(px + pwid / 2 - 3, 4.2, pf + 0.12, 2.4, 1.2, { ar: "مواقف", en: "Parking", style: "street" });
  // skylights over the side streets of the back blocks, a lit hoarding on the tall one, roof plant
  for (const x of [mx0 + (xb - mx0) * 0.3, mx0 + (xb - mx0) * 0.72]) k.roof(x, hB, bz, 7, 2.6, bd - 8, SKY, glow);
  k.roof((xb + mx1) / 2, hB + 4.5, bz, 8, 2.8, bd - 8, SKY, glow);
  face(k, (xb + mx1) / 2, hB - 2, zB - 0.02, (mx1 - xb) * 0.4, 5, Math.PI, "#2f6fd0", { night: 0.6 });
  face(k, mx1 + 0.02, 6, bz, bd * 0.5, 9, HALF, "#e9e2d0", { night: 0.35 });
  for (let i = 0; i < 8; i++) k.box(mx0 + 10 + i * (mw - 20) / 7, i * (mw - 20) / 7 + 10 > xb - mx0 ? hB + 4.5 : hB, bz + (i % 2 ? -1 : 1) * bd * 0.34, 4, 2, 3, GALV);

  // -- the drop-off: a road along the street behind a planted island, palms, lights, a fountain
  const rz = d / 2 - 8.5;
  ground(k, 0, rz, w - 2, 8, ASPHALT, 0.04);
  k.box(0, 0, d / 2 - 2.6, w - 8, 0.2, 3.2, KERB);
  ground(k, 0, d / 2 - 2.6, w - 8.6, 2.6, "#b9a67c", 0.21);
  const np = Math.floor((w - 12) / 12);
  for (let i = 0; i <= np; i++) {
    const x = -w / 2 + 6 + i * (w - 12) / np;
    palm(k, x, d / 2 - 2.6, 7 + r() * 2.5, r);
    if (Math.abs(x - xc) > ew / 2 + 6) palm(k, x + 3, rz - 6.3, 6.5 + r() * 2.5, r);
    if (i % 3 === 1 && x + 9 < w / 2) mast(k, x + 6, d / 2 - 2.6, 9, 2, 0);
  }
  const fx = m0 + mlen * 0.5, fzz = zF + 9;
  k.lod(1);
  k.cyl(fx, 0, fzz, 5, 0.5, STONE, { seg: 8 });
  k.cyl(fx, 0.2, fzz, 4.5, 0.32, "#5fa8c0", { seg: 8, gloss: 0.9 });
  k.cyl(fx, 0.5, fzz, 0.5, 1.6, STONE, { seg: 6, top: 0.9 });
  k.lod(2);
  for (let i = -2; i <= 2; i++) ground(k, xc + i * 1.2, rz, 0.6, 7, LINE, 0.07);
  for (const s of [-1, 1]) {
    arrow(k, xc + s * 30, rz - 2, -HALF, LINE, 3);
    arrow(k, xc + s * 30, rz + 2, HALF, LINE, 3);
    for (let i = 0; i < 4; i++) k.cyl(xc + s * (ew / 2 + 4.5 + i * 2.2), 0, rz - 4.4, 0.12, 0.9, STEEL, { seg: 5 });
  }
  for (let i = -1; i <= 1; i++) glass(k, xc + i * 3.4, 0.4, ez + 0.05, 2.4, 2.6, 0, true);
  arrow(k, px + pwid / 2 - 3, pf + 5, Math.PI, LINE, 3);
}

// ---- the waterfront souk-mall ----------------------------------------------------------------------

const EATS: Shop[] = [
  SHOPS.restaurant, SHOPS.juice, SHOPS.sweets,
  { ar: "مطعم أسماك", en: "Seafood", bg: "#12507a", fg: "#ffffff" },
  { ar: "مقهى", en: "Café", bg: "#3a2a18", fg: "#f3e2b8" },
  { ar: "مشويات", en: "Grills", bg: "#7a1f16", fg: "#ffd84a" },
  { ar: "آيس كريم", en: "Ice Cream", bg: "#f6d7e2", fg: "#b0306a" },
];

/** A lamp of the promenade: a post with a glowing globe. */
function globeLamp(k: Kit, x: number, z: number, h = 4): void {
  k.lod(1);
  k.cyl(x, 0, z, 0.07, h, "#3c4044", { seg: 4, caps: false });
  k.box(x, h, z, 0.4, 0.45, 0.4, "#ffe2b0", { night: 1 });
}

/**
 * A waterfront souk-mall ("Souq Al-Marsa"), lot about 140 × 70 m with the sea on −z and the street on
 * +z: low sand-coloured halls with wind towers and pitched skylights either side of a glazed atrium,
 * and behind them a crescent of restaurants with terraces and parasols curving round a promenade and
 * a marina basin with pontoons (the basin fills the lot's last 11 m on −z). The seed chooses the
 * restaurants, the wall colour and which fronts are lit.
 */
export function waterfrontMall(k: Kit, w: number, d: number, seed: number): void {
  const r = rng(seed), wall = pick(r, [SAND, "#e2d2ae", "#d6c29a"]);
  const zQ = -d / 2 + 11, zm = zQ + 19, R = Math.max(50, w * 0.6), segW = 12.4, step = 2 * Math.asin(segW / (2 * R));
  const n = w < 100 ? 5 : 7, cz = zm - R;
  const zh0 = zm + 9, zh1 = d / 2 - 9, hd = zh1 - zh0, hz = (zh0 + zh1) / 2, hh = 9, aw = 18, ah = 13;
  const hx0 = -w / 2 + 2, hl = -aw / 2 - hx0, glow = { night: 0.45, gloss: 0.7 };

  // -- the massing: quay paving, the basin, the halls with their skylights, the atrium, the crescent
  k.lod(0);
  ground(k, 0, (zQ + d / 2) / 2, w - 0.4, d / 2 - zQ - 0.2, "#d8cfb8");
  ground(k, 0, (zQ - d / 2) / 2, w - 0.4, zQ + d / 2, "#2c6878", 0.03, { gloss: 0.9 });
  for (const s of [-1, 1]) {
    const x = s * (aw / 2 + hl / 2);
    k.box(x, 0, hz, hl, hh, hd, wall);
    k.solid(x, hz, hl, hd, 0, hh);
    k.roof(x, hh, hz, Math.min(9, hd * 0.4), 3, hl - 10, SKY, { yaw: HALF, ...glow });
    windTower(k, s * (aw / 2 + 3), zh1 - 2.5, 4.6, 17, wall, true);
    windTower(k, s * (w / 2 - 6), zh0 + 4, 4.2, 15, wall, false);
  }
  k.box(0, 0, hz + 0.75, aw, ah, hd + 2.5, wall);
  k.solid(0, hz + 0.75, aw, hd + 2.5, 0, ah);
  k.roof(0, ah, hz + 0.75, aw, 5, hd + 2.5, SKY, glow);
  const eats: Shop[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i - (n - 1) / 2) * step, eat = pick(r, EATS.filter(e => e !== eats[i - 1]));
    eats.push(eat);
    k.place(R * Math.sin(t), 0, cz + R * Math.cos(t), t + Math.PI, () => {
      // a restaurant of the crescent, its terrace towards the water
      const lit = r() < 0.85, cloth = pick(r, ["#f1ead8", "#2f5f6a", "#a8442e", "#e9d9a8"]);
      k.lod(0);
      k.box(0, 0, 0, segW + 0.2, 5.5, 9, i % 2 ? wall : STONE);
      k.solid(0, 0, segW, 9, 0, 5.5);
      k.lod(1);
      k.box(0, 0, 7, segW - 0.8, 0.15, 5, "#bfae8c", { night: 0.18 });
      for (let j = -1; j <= 1; j++) glass(k, j * 3.6, 0.4, 4.52, 3.2, 2.8, 0, lit, true);
      shopSign(k, 0, 3.75, 4.6, 4.5, eat);
      k.quad([-segW / 2 + 0.6, 3, 6.4], [segW / 2 - 0.6, 3, 6.4], [segW / 2 - 0.6, 3.5, 4.52], [-segW / 2 + 0.6, 3.5, 4.52], cloth, { both: true });
      for (const s of [-1, 1]) {
        parasol(k, s * 3, 8, 1.7, cloth, 2.5);
        k.lod(2);
        table(k, s * 3, 8, 0.8, "#e4ddcc");
        chair(k, s * 3 - s * 0.75, 8, s * HALF, "#6a4a30");
        k.box(s * (segW / 2 - 0.9), 0.15, 9.2, 1, 0.75, 0.45, "#58763a");
        k.lod(1);
      }
      k.lod(2);
      face(k, -2, 0, -4.52, 1.1, 2.1, Math.PI, "#6b5540");
      acUnit(k, 2, 5.5, -2, Math.PI);
      under(k, 0, 5.4, segW - 2, 0.25, 3.2, WARM, { night: 1 });
    });
  }

  // -- the halls: pointed openings, wooden shutters, pole ends, lanterns
  const nbay = Math.max(2, Math.round((hl - 8) / 6.5)), bayW = (hl - 8) / nbay;
  for (const s of [-1, 1]) {
    k.lod(1);
    k.box(s * (aw / 2 + hl / 2), hh, hz, hl + 0.4, 0.5, hd + 0.4, wall);
    for (const [fz, yaw] of [[zh1 + 0.03, 0], [zh0 - 0.03, Math.PI]] as const) {
      for (let i = 0; i < nbay; i++) {
        const x = s * (aw / 2 + 6.5 + (i + 0.5) * bayW), lit = r() < 0.65;
        k.lod(1);
        niche(k, x, 0.2, fz, 3.4, 3.9, yaw, lit ? "#ecd29a" : "#3a2c20", lit ? { night: 0.45 } : undefined);
        k.lod(2);
        face(k, x, 6, fz, 1.5, 1.6, yaw, WOOD);
        if (yaw === 0 && i % 2 === 0) k.box(x, 5.1, fz + 0.4, 0.28, 0.42, 0.28, "#ffc477", { night: 1 });
      }
      k.lod(2);
      chandal(k, s * (aw / 2 + 6.5 + (hl - 8) / 2), 8, fz, hl - 9, yaw, 3);
    }
  }
  // the atrium: glass to the street and to the sea under the name
  k.lod(1);
  for (const [fz, yaw] of [[zh1 + 2.02, 0], [zh0 - 0.52, Math.PI]] as const) {
    face(k, 0, 0.4, fz, aw - 5, 9, yaw, SKY, { night: 0.55, gloss: 0.7 });
    for (let i = -1; i <= 1; i++) k.box(i * (aw - 5) / 4, 0.4, fz + (yaw ? -0.06 : 0.06), 0.22, 9, 0.16, "#7d6a4c");
    k.sign(0, 9.9, fz + (yaw ? -0.08 : 0.08), 12, 2.4, { ar: "سوق المرسى", en: "Souq Al-Marsa", style: "shop", bg: "#efe6d2", fg: "#6a4a2a" }, { yaw });
  }

  // -- the street side: a lay-by, palms, lamps
  const lz = d / 2 - 3.2;
  ground(k, 0, lz, w - 6, 5.4, ASPHALT, 0.04);
  const np = Math.max(2, Math.floor((w - 16) / 13));
  for (let i = 0; i <= np; i++) {
    const x = -w / 2 + 8 + i * (w - 16) / np;
    if (Math.abs(x) > aw / 2 + 1) palm(k, x, zh1 + 2.6, 6.5 + r() * 2, r);
    if (i % 2) mast(k, x + 5, zh1 + 2.6, 8, 1, -HALF);
  }
  k.lod(2);
  for (let i = -2; i <= 2; i++) ground(k, i * 1.2, lz, 0.6, 5, LINE, 0.07);
  for (const s of [-1, 1]) arrow(k, s * w * 0.3, lz, -HALF, LINE, 3);

  // -- the promenade and the marina: quay edge, globe lamps, a rail, pontoons on piles
  k.lod(1);
  k.box(0, 0, zQ + 0.2, w - 0.4, 0.45, 0.7, STONE);
  const nl = Math.max(3, Math.floor(w / 16));
  for (let i = 0; i <= nl; i++) globeLamp(k, -w / 2 + 4 + i * (w - 8) / nl, zQ + 1.6);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) palm(k, s * Math.min(w / 2 - 4, R * Math.sin(step * n / 2) + 7 + i * 6), zm - 3 + i * 3, 6 + r() * 2.5, r);
  const piers = [-w * 0.27, 0, w * 0.27];
  for (const x of piers) k.place(x, 0, zQ, 0, () => {
    const len = 9.6;
    k.lod(1);
    k.box(0, 0.12, -len / 2, 2.2, 0.32, len, "#a8906a");
    for (const s of [-1, 1]) k.box(s * 3.2, 0.12, s > 0 ? -3.2 : -7.6, 4.4, 0.28, 1.1, "#a8906a");
    k.lod(2);
    for (const s of [-1, 1]) for (const z of [-0.6, -9.2]) k.cyl(s * 1.25, 0, z, 0.16, 1.7, "#4a3f35", { seg: 5, top: 0.12 });
    k.box(0, 0.45, -len + 0.5, 0.4, 0.5, 0.4, "#c8242b");
  });
  k.lod(2);
  let x0 = -w / 2 + 1;
  for (const x of [...piers, w / 2 + 0.3]) {
    k.beam(x0, 1.35, zQ + 0.25, x - 1.3, 1.35, zQ + 0.25, 0.06, GALV);
    for (let p = x0; p < x - 1.2; p += 9) k.cyl(p, 0.45, zQ + 0.25, 0.04, 0.9, GALV, { seg: 3, caps: false });
    x0 = x + 1.3;
  }
}

// ---- the old market --------------------------------------------------------------------------------

const STALLS = [
  { kind: "spices", ar: "بهارات", en: "Spices" },
  { kind: "perfumes", ar: "عطور", en: "Perfumes" },
  { kind: "dates", ar: "تمور", en: "Dates" },
  { kind: "fabrics", ar: "أقمشة", en: "Fabrics" },
  { kind: "sadu", ar: "سدو", en: "Sadu" },
  { kind: "brass", ar: "نحاسيات", en: "Brassware" },
] as const;

/** What an old-market stall of some kind sells, laid out behind its front edge (z = 0) across sw metres. */
function wares(k: Kit, kind: (typeof STALLS)[number]["kind"], sw: number, r: Rnd): void {
  const cw = sw - 0.9;
  if (kind === "spices") {
    // heaps of turmeric, paprika, sumac and cumin on the board, a sack by the front, black dried limes
    k.box(0, 0, -0.7, cw, 0.8, 0.9, "#7a5a3a");
    const cols = ["#e0a81e", "#b8321e", "#7a2434", "#c9b458"];
    for (let i = 0; i < 3; i++) k.cyl(-cw / 2 + 0.45 + i * (cw - 0.9) / 2, 0.8, -0.7, 0.3, 0.32, cols[(i + Math.floor(r() * 4)) % 4]!, { seg: 5, top: 0, caps: false });
    k.cyl(cw / 2 - 0.1, 0, 0.1, 0.27, 0.55, "#b89a6a", { seg: 5, caps: false });
    k.cyl(cw / 2 - 0.1, 0.5, 0.1, 0.25, 0.22, pick(r, cols), { seg: 5, top: 0, caps: false });
    k.box(-cw / 2 + 0.3, 0, 0.05, 0.6, 0.3, 0.45, "#3a3228");
  } else if (kind === "perfumes") {
    // gold-capped bottles of oud on a glass case, shelves behind, an incense burner
    k.box(0, 0, -0.6, cw, 0.9, 0.6, "#3a2a18");
    k.box(0, 0.9, -0.6, cw, 0.03, 0.6, "#d9e6ea", { gloss: 0.8 });
    k.box(0, 1.5, -2.75, cw, 0.06, 0.4, "#5a3c22");
    for (let i = 0; i < 4; i++) {
      const x = -cw / 2 + 0.4 + i * (cw - 0.8) / 3, up = i % 2 ? 1.56 : 0.93, z = i % 2 ? -2.75 : -0.6;
      k.cyl(x, up, z, 0.07, 0.2, i % 2 ? "#8a4a1e" : "#c9952e", { seg: 4, top: 0.03, gloss: 0.7, caps: false });
    }
    k.cyl(cw / 2 - 0.3, 0.93, -0.55, 0.05, 0.12, "#b08d3c", { seg: 4, top: 0.11, gloss: 0.6, caps: false });
    k.cyl(cw / 2 - 0.3, 1.05, -0.55, 0.12, 0.14, "#b08d3c", { seg: 4, gloss: 0.6, caps: false });
  } else if (kind === "dates") {
    // trays of dates and sweets, boxes stacked for giving
    k.box(0, 0, -0.7, cw, 0.8, 0.9, "#8a6a48");
    for (let i = 0; i < 3; i++) k.box(-cw / 2 + 0.5 + i * (cw - 1) / 2, 0.8, -0.7, 0.75, 0.1 + (i % 2) * 0.06, 0.7, ["#4a2c1a", "#7a4a22", "#c9953a"][i]!);
    for (let i = 0; i < 2; i++) k.box(-cw / 2 + 0.4 + i * 0.1, i * 0.25, 0.05, 0.6, 0.25, 0.4, i ? "#b08a4a" : "#7a2434");
  } else if (kind === "fabrics") {
    // bolts of dishdasha cloth standing in the front, lengths hanging at the back
    k.box(0, 0, -0.8, cw, 0.75, 0.8, "#8a7458");
    const cloth = ["#f1efe8", "#e2dccb", "#c9c9cf", "#9fa8b4", "#2f3f5a", "#d8cfb4"];
    for (let i = 0; i < 4; i++) k.cyl(-cw / 2 + 0.3 + i * (cw - 0.6) / 3, 0.75, -0.8 + (i % 2) * 0.15, 0.13, 0.9, cloth[i]!, { seg: 4 });
    for (let i = 0; i < 2; i++) face(k, (i - 0.5) * cw * 0.5, 0.9, -2.9, cw * 0.4, 1.9, 0, cloth[4 - i * 3]!);
  } else if (kind === "sadu") {
    // sadu weaving in red, black and white hung on the back wall, cushions in front
    for (let i = 0; i < 5; i++) face(k, 0, 0.9 + i * 0.36, -2.9, cw * 0.8, 0.36, 0, ["#a3221e", "#16161a", "#f1efe8", "#a3221e", "#d9772a"][i]!);
    k.box(0, 0, -0.7, cw, 0.5, 0.9, "#7a5a3a");
    for (let i = 0; i < 2; i++) k.box(-cw / 2 + 0.5 + i * (cw - 1), 0.5, -0.7, 0.8, 0.22, 0.6, i ? "#a3221e" : "#16161a");
    k.cyl(-0.4, 0.5, -0.5, 0.16, 0.8, "#a3221e", { seg: 5, axis: "x" });
  } else {
    // brass: dallah coffee pots on the board, a tray on the wall
    k.box(0, 0, -0.7, cw, 0.8, 0.9, "#5a4632");
    for (let i = 0; i < 3; i++) {
      const x = -cw / 2 + 0.5 + i * (cw - 1) / 2, s = 0.8 + (i % 2) * 0.5;
      k.cyl(x, 0.8, -0.7, 0.14 * s, 0.26 * s, "#c9a23a", { seg: 5, top: 0.07 * s, gloss: 0.7, caps: false });
      k.cyl(x, 0.8 + 0.26 * s, -0.7, 0.09 * s, 0.16 * s, "#c9a23a", { seg: 5, top: 0, gloss: 0.7, caps: false });
      k.tri([x + 0.1 * s, 0.9, -0.7], [x + 0.3 * s, 0.8 + 0.3 * s, -0.7], [x + 0.08 * s, 0.8 + 0.2 * s, -0.7], "#c9a23a", { both: true });
    }
    k.cyl(0, 1.9, -2.92, 0.42, 0.04, "#c9a23a", { seg: 8, axis: "z", gloss: 0.7 });
  }
}

/**
 * One alley of the old market (Souk Al-Mubarakiya): a 4 m paved walkway along x, `length` long, under
 * a timber-and-sheet roof on posts that lets strips of sun through, warm lanterns hanging down the
 * middle, and open-fronted stalls on both sides (about 3.5 m wide, 3 m deep): spices, perfumes and
 * oud, dates, cloth, sadu weaving, brassware. 10 m deep in all (z ±5), centred on the walkway, which
 * stays open end to end. The seed chooses the trades and the lights.
 */
export function souqAlley(k: Kit, length: number, seed: number): void {
  const r = rng(seed), L = length, n = Math.max(1, Math.round(L / 3.5)), sw = L / n;
  const sheet = pick(r, ["#8f8a7c", "#9a9488", "#857a68"]), timber = "#6b4a30", plaster = pick(r, ["#d8c8a8", "#dccfb4", "#cfbf9e"]);
  // (its talk, heard along the walkway)
  for (const x of [-L / 4, L / 4]) k.sound("chatter", x, 1.6, 0);

  // -- backs and roofs
  k.lod(0);
  ground(k, 0, 0, L, 4, "#b3a892", 0.02, { night: 0.12 });
  for (const s of [-1, 1]) {
    face(k, 0, 0, s * 5, L, 3.3, s > 0 ? Math.PI : 0, plaster, { both: true });
    k.quad([-L / 2, 3.3, s * 5], [L / 2, 3.3, s * 5], [L / 2, 3.0, s * 1.9], [-L / 2, 3.0, s * 1.9], sheet, { both: true });
    k.solid(0, s * 5.05, L, 0.2, 0, 3.3);
  }
  const nbay = Math.max(1, Math.round(L / 9)), bl = L / nbay;
  for (let i = 0; i < nbay; i++) {
    const x0 = -L / 2 + i * bl + 0.7, x1 = x0 + bl - 1.4;
    for (const s of [-1, 1]) k.quad([x0, 4.15, s * 2.3], [x1, 4.15, s * 2.3], [x1, 4.85, s * 0.45], [x0, 4.85, s * 0.45], i % 2 ? timber : sheet, { both: true });
  }

  // -- posts, ties and lanterns
  k.lod(1);
  for (let i = 0; i <= n; i++) for (const s of [-1, 1]) {
    const x = Math.min(L / 2 - 0.1, Math.max(-L / 2 + 0.1, -L / 2 + i * sw));
    k.cyl(x, 0, s * 2, 0.09, 4.2, timber, { seg: 4, caps: false });
    face(k, x, 0, s * 3.5, 3, 3.1, HALF, plaster, { both: true, night: 0.16 });
    k.solid(x, s * 3.5, 0.15, 3, 0, 3.1);
  }
  k.lod(2);
  for (let i = 0; i <= nbay; i++) {
    const x = Math.min(L / 2 - 0.15, Math.max(-L / 2 + 0.15, -L / 2 + i * bl));
    k.cyl(x, 4.15, -2.3, 0.08, 4.6, timber, { seg: 3, axis: "z", caps: false });
  }
  const nl = Math.max(1, Math.round(L / 4.5));
  for (let i = 0; i < nl; i++) {
    const x = -L / 2 + (i + 0.5) * L / nl;
    k.cyl(x, 3.55, 0, 0.015, 1.3, DARK, { seg: 3, caps: false });
    k.box(x, 3.15, 0, 0.26, 0.4, 0.26, "#ffc477", { night: 1 });
  }

  // -- the stalls
  let at = Math.floor(r() * STALLS.length);
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
    at = (at + 1 + Math.floor(r() * 3)) % STALLS.length;
    const st = STALLS[at]!;
    k.place(-L / 2 + (i + 0.5) * sw, 0, s * 2, s > 0 ? Math.PI : 0, () => {
      k.lod(1);
      k.box(0, 2.5, -0.15, sw - 0.3, 0.5, 0.3, "#70767a");
      k.sign(0, 2.42, 0.09, 1.8, 0.6, { ar: st.ar, en: st.en, style: "shop", bg: "#5a3c22", fg: "#f3e2b8" }, { night: 0.55 });
      face(k, 0, 0.1, -2.96, sw - 0.3, 2.9, 0, "#dcc9a0", { night: 0.26 });
      k.lod(2);
      under(k, 0, -1.2, 0.8, 0.2, 2.98, WARM, { night: 1 });
      wares(k, st.kind, sw, r);
    });
  }
}

/**
 * Outdoor grill restaurant seating as in Mubarakiya, about 12 × 10 m: plastic tables with checked
 * cloths and chairs, a charcoal grill with glowing coals under its smoke hood, the kebab counter, a
 * tea samovar cart, festoon lights overhead on poles. The seed chooses colours and how full the tables are.
 */
export function grillSeating(k: Kit, seed: number): void {
  const r = rng(seed), check = pick(r, ["#c8242b", "#1d6b46", "#1f4f8f"]);
  k.lod(0);
  ground(k, 0, 0, 12, 10, "#b8ad98", 0.02, { night: 0.14 });
  // the kebab counter
  k.box(-2.6, 0, -4.2, 4.4, 1, 0.8, "#e9e4d6");
  k.solid(-2.6, -4.2, 4.4, 0.8, 0, 1);
  k.lod(1);
  k.box(-2.6, 1, -4.2, 4.4, 0.5, 0.75, "#cfe2ea", { gloss: 0.8, night: 0.4 });
  k.box(-2.6, 0.1, -3.79, 4.4, 0.25, 0.02, check);
  for (const s of [-1, 1]) k.cyl(-2.6 + s * 1.9, 0, -4.7, 0.05, 3.4, STEEL, { seg: 4, caps: false });
  shopSign(k, -2.6, 2.4, -4.66, 3, EATS[5]!);
  // the charcoal grill: a trough of coals on legs, skewers across it, the hood and its flue
  k.box(2.4, 0.75, -4.2, 2.6, 0.27, 0.6, "#2f3033");
  k.sound("grill", 2.4, 1, -4.2);
  k.solid(2.4, -4.2, 2.6, 0.6, 0, 1.02);
  ground(k, 2.4, -4.2, 2.4, 0.44, "#ff5a1e", 1.025, { always: 0.38 });
  for (const s of [-1, 1]) k.box(2.4 + s * 1.15, 0, -4.2, 0.08, 0.75, 0.5, "#2f3033");
  k.roof(2.4, 2.05, -4.2, 1.1, 0.6, 2.9, GALV, { yaw: HALF });
  k.cyl(2.4, 2.6, -4.2, 0.16, 1.7, GALV, { seg: 5, caps: false });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cyl(2.4 + sx * 1.4, 0, -4.2 + sz * 0.5, 0.03, 2.05, STEEL, { seg: 3, caps: false });
  k.lod(2);
  for (let i = 0; i < 4; i++) k.box(1.5 + i * 0.6, 1.03, -4.2, 0.07, 0.05, 0.8, i % 2 ? "#7a3b1e" : "#9a5a2a");
  for (let i = 0; i < 3; i++) k.box(-3.9 + i * 1.3, 1.05, -4.2, 0.9, 0.12, 0.5, ["#8f3a2a", "#c9a15a", "#5a8a3a"][i]!);
  k.box(4.3, 0, -4.3, 0.7, 0.6, 0.5, "#3a3228");

  // tables in two rows, each with its checked cloth and a few chairs
  for (let i = 0; i < 6; i++) {
    const x = (i % 3 - 1) * 3.7 + (r() - 0.5) * 0.5, z = (i < 3 ? -1.4 : 1.7) + (r() - 0.5) * 0.5, seat = pick(r, ["#f1efe8", "#f1efe8", "#c8242b", "#2f6f4a"]);
    k.place(x, 0, z, (r() - 0.5) * 0.3, () => {
      k.lod(1);
      k.box(0, 0.7, 0, 0.95, 0.04, 0.95, "#f4f1e8");
      for (const c of [-1, 1]) ground(k, c * 0.235, c * 0.235, 0.46, 0.46, check, 0.745);
      k.cyl(0, 0, 0, 0.05, 0.7, "#d9d6cc", { seg: 4, caps: false });
      k.lod(2);
      k.box(0, 0, 0, 0.5, 0.03, 0.5, "#d9d6cc");
      const seats = 2 + Math.floor(r() * 2.6);
      for (let j = 0; j < seats; j++) {
        const q = seats === 2 ? j * Math.PI : j * HALF;
        chair(k, Math.sin(q) * 0.85, Math.cos(q) * 0.85, q + Math.PI + (r() - 0.5) * 0.4, seat);
      }
    });
  }

  // festoons on poles; the samovar cart
  k.lod(1);
  const poles: [number, number][] = [[-5.6, -3], [5.6, -3], [-5.6, 4.6], [5.6, 4.6]];
  for (const [x, z] of poles) k.cyl(x, 0, z, 0.05, 3.6, STEEL, { seg: 4, caps: false });
  festoon(k, -5.6, 3.6, -3, 5.6, 3.6, -3, 6);
  festoon(k, -5.6, 3.6, 4.6, 5.6, 3.6, 4.6, 6);
  festoon(k, -5.6, 3.6, -3, 5.6, 3.6, 4.6, 6);
  festoon(k, 5.6, 3.6, -3, -5.6, 3.6, 4.6, 6);
  k.place(4.7, 0, 3.6, -0.5, () => {
    k.lod(1);
    k.box(0, 0.3, 0, 1.3, 0.6, 0.75, "#2f6f4a");
    k.solid(0, 0, 1.3, 0.75, 0, 0.9);
    k.cyl(-0.3, 0.9, 0, 0.2, 0.5, "#c9a23a", { seg: 6, gloss: 0.7 });
    k.cyl(-0.3, 1.4, 0, 0.07, 0.4, "#c9a23a", { seg: 4, gloss: 0.7, caps: false });
    k.lod(2);
    for (const s of [-1, 1]) k.cyl(0.25, 0.28, s * 0.4 - 0.03, 0.28, 0.06, "#3a3228", { seg: 6, axis: "z" });
    k.box(-0.3, 1.8, 0, 0.22, 0.16, 0.22, "#f1efe8");
    k.box(0.3, 0.9, 0, 0.5, 0.03, 0.4, "#c9ccce", { gloss: 0.6 });
    for (let i = 0; i < 3; i++) k.cyl(0.15 + i * 0.15, 0.93, 0.05, 0.035, 0.09, "#b5651e", { seg: 3, caps: false, gloss: 0.7 });
    k.beam(0.65, 0.9, 0, 1.1, 1, 0, 0.05, STEEL);
  });
}

// ---- the bus hub -----------------------------------------------------------------------------------

const ROUTES = [["١٣", "13"], ["١٥", "15"], ["٢١", "21"], ["٣٨", "38"], ["٦٦", "66"], ["١٠١", "101"], ["١٠٢", "102"], ["٩٩٩", "999"]] as const;

/** A painted stripe on the ground from one point to another. */
function stripe(k: Kit, ax: number, az: number, bx: number, bz: number, wd: number, col: string): void {
  const L = Math.hypot(bx - ax, bz - az) || 1, px = -(bz - az) / L * wd / 2, pz = (bx - ax) / L * wd / 2;
  k.quad([ax + px, 0.05, az + pz], [bx + px, 0.05, bz + pz], [bx - px, 0.05, bz - pz], [ax - px, 0.05, az - pz], col);
}

/**
 * The crowded downtown bus hub, lot about 90 × 50 m: a raised concourse along the back with saw-tooth
 * bus bays (6 to 8, buses nosing in towards −x) under long butterfly shade canopies, a route board at
 * every bay, the ticket office, a kiosk for snacks and phone cards, benches and queue rails, the big
 * station sign, and a taxi rank along the street. The seed chooses the route numbers and colours.
 */
export function busHub(k: Kit, w: number, d: number, seed: number): void {
  const r = rng(seed), livery = pick(r, ["#1c4f9c", "#0f6b3c", "#1f6f8a"]);
  const zb = -d / 2 + 1, zE = zb + Math.min(15, d * 0.3), cdp = zE - zb, cz = (zb + zE) / 2;
  const nb = Math.max(3, Math.min(8, Math.round((w - 6) / 11.7))), bl = (w - 7.5) / nb, x00 = -w / 2 + 3;
  const roof = "#e2e4e0";

  k.lod(0);
  ground(k, 0, 0, w - 0.4, d - 0.4, ASPHALT);
  k.box(0, 0, cz, w - 3, 0.17, cdp, PAVE, { night: 0.2 });
  // two long butterfly canopies: over the bays, and over the waiting concourse
  const cans: [number, number][] = [[zE - 4.6, zE + 2.4], [zb + 0.6, zE - 5.8]];
  /** one wing of a canopy: a sheet between two edges (its underside when `drop` lowers it a little) */
  const wing = (za: number, ya: number, zc: number, yc: number, o: Shape & { both?: boolean }, drop = 0) =>
    k.quad([-w / 2 + 2.5, ya - drop, za], [w / 2 - 2.5, ya - drop, za], [w / 2 - 2.5, yc - drop, zc], [-w / 2 + 2.5, yc - drop, zc], roof, o);
  for (const [z0, z1] of cans) {
    wing(z0, 4.95, (z0 + z1) / 2, 4.2, { both: true });
    wing((z0 + z1) / 2, 4.2, z1, 4.95, { both: true });
  }
  const ox = -w * 0.2, oz = zb + 2.6, sx = w * 0.24, sz = zb + 2.2;
  k.box(ox, 0.17, oz, 9, 3.4, 4.4, CREAM);
  k.solid(ox, oz, 9, 4.4, 0, 3.6);
  k.box(sx, 0.17, sz, 5, 3, 3.4, WHITE);
  k.solid(sx, sz, 5, 3.4, 0, 3.2);

  // -- the canopies' columns and beams
  k.lod(1);
  for (const [z0, z1] of cans) {
    const m = (z0 + z1) / 2;
    k.box(0, 3.95, m, w - 5, 0.28, 0.3, "#8d949a");
    for (let i = 0; i <= nb; i++) {
      const x = -w / 2 + 4 + i * (w - 8) / nb;
      k.box(x, 0.17, m, 0.3, 3.8, 0.3, "#8d949a");
      k.beam(x, 4.22, z0 + 0.2, x, 4.22, z1 - 0.2, 0.14, "#8d949a");
    }
    under(k, 0, m, w - 6, 0.5, 3.94, COOL, { night: 0.9 });
    wing(z0, 4.95, m, 4.2, { night: 0.3 }, 0.03);
    wing(m, 4.2, z1, 4.95, { night: 0.3 }, 0.03);
  }
  k.box(0, 0, zb - 0.3, w - 1, 2.2, 0.25, CONCRETE);
  k.solid(0, zb - 0.3, w - 1, 0.25, 0, 2.2);

  // -- the saw-tooth bays, a route board at each
  const used = Math.floor(r() * ROUTES.length);
  for (let i = 0; i < nb; i++) {
    const x0 = x00 + i * bl, a: [number, number] = [x0 + 1.5, zE], ap: [number, number] = [x0 + bl, zE + 3.2], c: [number, number] = [x0 + bl + 1.5, zE];
    k.lod(1);
    k.tri([a[0], 0.17, a[1]], [ap[0], 0.17, ap[1]], [c[0], 0.17, c[1]], PAVE);
    k.quad([a[0], 0, a[1]], [ap[0], 0, ap[1]], [ap[0], 0.17, ap[1]], [a[0], 0.17, a[1]], YELLOW);
    k.quad([ap[0], 0, ap[1]], [c[0], 0, c[1]], [c[0], 0.17, c[1]], [ap[0], 0.17, ap[1]], YELLOW);
    const route = ROUTES[(used + i) % ROUTES.length]!, bx = x0 + bl * 0.45, bz = zE + 0.4;
    k.cyl(bx, 0.17, bz, 0.05, 3, STEEL, { seg: 4, caps: false });
    k.sign(bx, 2.5, bz, 1.05, 0.7, { ar: `خط ${route[0]}`, en: `Route ${route[1]}`, style: "shop", bg: livery, fg: "#ffffff" }, { yaw: HALF, double: true, night: 0.6 });
    k.lod(2);
    // the bay's outer line, a queue rail, a bench, a timetable
    stripe(k, a[0] + 0.9, a[1] + 3.1, ap[0] + 0.9, ap[1] + 3.1, 0.15, YELLOW);
    k.beam(x0 + bl * 0.62, 1.2, zE - 0.4, x0 + bl * 0.62, 1.2, zE - 3.4, 0.05, GALV);
    for (const z of [zE - 0.4, zE - 3.4]) k.cyl(x0 + bl * 0.62, 0.17, z, 0.035, 1.03, GALV, { seg: 3, caps: false });
    k.box(x0 + bl * 0.3, 0.55, zE - 6.4, 2.2, 0.07, 0.5, "#7a8a94");
    face(k, x0 + bl * 0.3, 0.62, zE - 6.63, 2.2, 0.45, 0, "#7a8a94", { both: true });
    for (const s of [-1, 1]) k.box(x0 + bl * 0.3 + s * 0.9, 0.17, zE - 6.4, 0.07, 0.38, 0.45, STEEL);
    if (i % 2 === 0) {
      k.box(x0 + bl * 0.82, 0.17, zE - 2, 0.9, 1.9, 0.14, STEEL);
      face(k, x0 + bl * 0.82, 0.9, zE - 1.92, 0.76, 1.05, 0, "#f1f4f6", { night: 0.7 });
      k.cyl(x0 + bl * 0.9, 0.17, zE - 5, 0.25, 0.8, "#3c6e47", { seg: 6 });
    }
  }
  k.lod(2);
  arrow(k, w / 2 - 5, zE + 8, -HALF, LINE, 3.4);
  arrow(k, 0, zE + 8, -HALF, LINE, 3.4);
  arrow(k, -w / 2 + 5, zE + 8, -HALF, LINE, 3.4);

  // -- the big sign, over the middle of the bays
  k.lod(1);
  for (const s of [-1, 1]) k.box(s * 6.4, 4.2, zE + 2.2, 0.25, 1.4, 0.25, "#8d949a");
  k.box(0, 5.4, zE + 2.15, 14.6, 3.2, 0.25, livery);
  k.sign(0, 5.6, zE + 2.37, 14, 2.8, { ar: "محطة الباصات", en: "Bus Station", style: "shop", bg: livery, fg: "#ffffff" });

  // -- the ticket office and the kiosk
  const of = oz + 2.2;
  k.box(ox, 3.57, oz + 0.3, 9.6, 0.18, 5.4, livery);
  for (let i = 0; i < 3; i++) glass(k, ox - 3 + i * 3, 1.25, of + 0.02, 2.2, 1.4, 0, i < 2 || r() < 0.5);
  k.box(ox, 1.17, of + 0.2, 8.4, 0.07, 0.4, GALV);
  k.sign(ox, 2.75, of + 0.09, 2.4, 0.8, { ar: "تذاكر", en: "Tickets", style: "shop", bg: livery, fg: "#ffffff" });
  const sf = sz + 1.7;
  k.box(sx, 3.17, sz + 0.5, 5.6, 0.14, 4.6, "#c8102e");
  k.box(sx, 1.05, sf + 0.02, 3.8, 1.45, 0.06, "#3a2c20");
  face(k, sx, 1.12, sf + 0.06, 3.6, 1.3, 0, "#fff0d0", { night: 0.6 });
  k.box(sx, 1.02, sf + 0.25, 4.2, 0.06, 0.5, GALV);
  k.sign(sx, 2.55, sf + 0.09, 1.8, 0.6, { ar: "مرطبات · بطاقات هاتف", en: "Snacks · Phone Cards", style: "shop", bg: "#c8102e", fg: "#ffffff" });
  k.lod(2);
  for (let i = 0; i < 5; i++) face(k, sx - 1.4 + i * 0.7, 1.9, sf + 0.07, 0.5, 0.42, 0, pick(r, ["#e8483a", "#2a7fd0", "#f2c62a", "#23b08a", "#f08a1c"]), { night: 0.5 });
  k.box(sx + 3.1, 0.17, sf - 0.3, 0.9, 1.9, 0.7, "#c8242b", { night: 0.3 });
  face(k, sx + 3.1, 0.5, sf + 0.06, 0.7, 1.4, 0, "#ffe0d8", { night: 0.8 });
  for (let i = 0; i < 3; i++) k.box(sx - 3.1, 0.17 + i * 0.32, sf - 0.2, 0.8, 0.3, 0.55, i % 2 ? "#9fc8e8" : "#7fb6de");
  for (let i = 0; i < 2; i++) acUnit(k, ox - 2 + i * 3, 3.75, oz - 0.5, 0);
  acUnit(k, sx, 3.31, sz - 0.4, 0);

  // -- the taxi rank along the street, lights over the apron
  const tz = d / 2 - 3, tn = Math.max(3, Math.min(6, Math.floor(w / 15))), tx = w * 0.16;
  k.lod(1);
  k.box(tx, 0, tz - 2.3, tn * 6 + 4, 0.17, 0.9, KERB);
  k.cyl(tx - tn * 3 - 1, 0.17, tz - 2.3, 0.06, 3.2, STEEL, { seg: 4, caps: false });
  k.sign(tx - tn * 3 - 1, 2.6, tz - 2.3, 2.1, 0.7, { ar: "موقف تاكسي", en: "Taxi", style: "plate" }, { yaw: HALF, double: true });
  for (const x of [-w * 0.33, 0, w * 0.33]) mast(k, x, tz - 2.3, 10, 2, 0);
  mast(k, -w / 2 + 2, zE + 9, 10, 1, 0);
  mast(k, w / 2 - 2, zE + 9, 10, 1, Math.PI);
  k.lod(2);
  for (let i = 0; i <= tn; i++) ground(k, tx - tn * 3 + i * 6, tz, 0.14, 2.6, YELLOW, 0.05);
  ground(k, tx, tz - 1.3, tn * 6, 0.14, YELLOW, 0.05);
  ground(k, tx, tz + 1.3, tn * 6, 0.14, YELLOW, 0.05);
  for (let i = 0; i < 4; i++) k.cyl(tx + tn * 3 + 1 - i * (tn * 2), 0.17, tz - 2.3, 0.1, 0.8, YELLOW, { seg: 5 });
}

export const CATALOG: Record<string, (k: Kit) => void> = {
  coopComplex: k => coopComplex(k, 90, 60, 1),
  coopComplexB: k => coopComplex(k, 80, 54, 2),
  gasStation0: k => gasStation(k, 44, 32, 0),
  gasStation1: k => gasStation(k, 44, 32, 1),
  gasStation2: k => gasStation(k, 44, 32, 2),
  coffeeShop: k => coffeeShop(k, 12, 10, 1),
  coffeeShopB: k => coffeeShop(k, 12, 10, 2),
  shawarmaStand: k => shawarmaStand(k, 1),
  driveThru: k => driveThru(k, 30, 24, 0),
  driveThruB: k => driveThru(k, 30, 24, 1),
  shopRow: k => shopRow(k, 6, 3),
  shopRow10: k => shopRow(k, 10, 8),
  brutalistSouq: k => brutalistSouq(k, 70, 45, 1),
  brutalistSouqB: k => brutalistSouq(k, 70, 45, 2),
  megaMall: k => megaMall(k, 180, 110, 1),
  waterfrontMall: k => waterfrontMall(k, 140, 70, 1),
  souqAlley: k => souqAlley(k, 28, 1),
  souqAlley10: k => souqAlley(k, 10, 2),
  grillSeating: k => grillSeating(k, 1),
  busHub: k => busHub(k, 90, 50, 1),
};
