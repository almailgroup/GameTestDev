/** The pleasure boats about Kubbar and in Failaka's harbour, drawn with the Kit (no maker's shape or badge). */
import { rng, type Kit } from "../kit/Kit";

/**
 * A pleasure boat at anchor, bow to +x, the water at the frame's 0: a white fibreglass hull with its
 * flared bow and a stripe in the owner's colour, a console under a shade top (or a cabin with its dark
 * windows and a flying bridge), seats, the outboards, the anchor's line off the bow.
 */
export function launch(k: Kit, L: number, kind: "open" | "cabin", seed: number, ashore = false): void {
  const r = rng(seed * 31 + 7), B = L * 0.145, trim = ["#1f4f8a", "#b3322e", "#2a7f86", "#22262c", "#d08a2c"][Math.floor(r() * 5)]!, WHITE = "#f3f3ef", DECK = "#d9d2c2";
  // (each section: how far along, the deck's and the chine's half widths, the keel's, the chine's and the rail's heights)
  const S: [number, number, number, number, number, number][] = [[-0.5, 0.94, 0.82, -0.42, -0.12, 0.72], [-0.2, 1, 0.86, -0.46, -0.12, 0.76], [0.1, 0.97, 0.78, -0.44, -0.05, 0.86], [0.3, 0.74, 0.46, -0.32, 0.08, 0.99], [0.42, 0.42, 0.18, -0.05, 0.3, 1.1], [0.5, 0.05, 0.02, 0.55, 0.65, 1.18]], hs = 0.7 + L * 0.035;
  const at = (i: number, side: number) => { const s = S[i]!, x = s[0] * L; return { deck: [x, s[5] * hs, side * s[1] * B] as [number, number, number], band: [x, (s[5] - 0.16) * hs, side * (s[1] * 0.985) * B] as [number, number, number], chine: [x, s[4] * hs, side * s[2] * B] as [number, number, number], keel: [x, s[3] * hs, 0] as [number, number, number], in: [x, s[5] * hs, side * Math.max(0, s[1] * B - 0.16)] as [number, number, number] }; };
  k.lod(0);
  for (let i = 0; i + 1 < S.length; i++) for (const side of [1, -1]) {
    const a = at(i, side), b = at(i + 1, side), q = (p0: [number, number, number], p1: [number, number, number], p2: [number, number, number], p3: [number, number, number], c: string) => side > 0 ? k.quad(p0, p1, p2, p3, c) : k.quad(p1, p0, p3, p2, c);
    q(a.keel, b.keel, b.chine, a.chine, "#e2e4e2"); q(a.chine, b.chine, b.band, a.band, WHITE); q(a.band, b.band, b.deck, a.deck, trim); q(a.deck, b.deck, b.in, a.in, WHITE);
  }
  const s0 = at(0, 1), s1 = at(0, -1), floor = 0.3 * hs, x0 = -L * 0.49, x1 = kind === "open" ? L * 0.2 : L * 0.02;
  k.quad(s1.chine, s0.chine, s0.deck, s1.deck, WHITE); k.tri(s1.chine, s0.keel, s0.chine, "#e2e4e2");
  // the cockpit's floor and sides, the foredeck
  k.quad([x0, floor, B * 0.84], [x1, floor, B * 0.84], [x1, floor, -B * 0.84], [x0, floor, -B * 0.84], DECK);
  for (const side of [1, -1]) for (let i = 0; i + 1 < S.length; i++) {
    const a = at(i, side).in, b = at(i + 1, side).in, end = Math.min(b[0], x1);
    if (a[0] < x1) { const t = (end - a[0]) / (b[0] - a[0]), e: [number, number, number] = [end, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; k.quad(side > 0 ? e : a, side > 0 ? a : e, side > 0 ? [a[0], floor, a[2]] : [e[0], floor, e[2]], side > 0 ? [e[0], floor, e[2]] : [a[0], floor, a[2]], "#e6e3da", { both: true }); }
  }
  const fy = S[3]![5] * hs, fz = S[3]![1] * B - 0.16, mz = (S[2]![1] + (S[3]![1] - S[2]![1]) * Math.max(0, (x1 / L - 0.1) / 0.2)) * B - 0.18, my = 0.9 * hs;
  k.quad([x1, floor, mz], [x1, floor, -mz], [x1, my, -mz], [x1, my, mz], "#e6e3da", { both: true });
  k.quad([x1, my, mz], [L * 0.3, fy, fz], [L * 0.3, fy, -fz], [x1, my, -mz], WHITE);
  k.tri([L * 0.3, fy, fz], [L * 0.49, S[5]![5] * hs - 0.02, 0], [L * 0.3, fy, -fz], WHITE);
  k.solid(-L * 0.08, 0, L * 0.84, B * 1.9, -0.4, floor); k.solid(L * 0.2, 0, L * 0.3, B * 1.3, floor, my);
  for (const s of [-1, 1]) k.solid(-L * 0.15, s * B * 0.93, L * 0.66, 0.2, floor, my);
  if (kind === "open") {
    // the console and its screen, the shade top on its four poles, the leaning seat, the bench aft
    k.box(-L * 0.04, floor, 0, L * 0.09, 0.95, B * 0.75, WHITE); k.solid(-L * 0.04, 0, L * 0.09, B * 0.75, floor, floor + 1);
    k.lod(1);
    k.quad([L * 0.005, floor + 0.95, B * 0.36], [L * 0.005, floor + 0.95, -B * 0.36], [-L * 0.03, floor + 1.4, -B * 0.32], [-L * 0.03, floor + 1.4, B * 0.32], "#3d5563", { both: true, gloss: 0.8 });
    for (const [px, s] of [[-L * 0.13, 1], [-L * 0.13, -1], [L * 0.01, 1], [L * 0.01, -1]] as const) k.beam(px, floor, s * B * 0.45, px - 0.05, floor + 2.0, s * B * 0.5, 0.05, "#cfd3d5");
    k.box(-L * 0.07, floor + 2.0, 0, L * 0.24, 0.07, B * 1.25, trim);
    k.box(-L * 0.15, floor, 0, L * 0.05, 0.8, B * 0.7, "#ece7da");
  } else {
    // the cabin, its raked windows, the bridge over it
    const h = 1.25 + L * 0.03, cz = B * 0.74, a = -L * 0.2, b = x1 + 0.02;
    k.box((a + b) / 2, floor, 0, b - a, h, cz * 2, WHITE); k.solid((a + b) / 2, 0, b - a, cz * 2, floor, floor + h);
    k.quad([b, floor + h * 0.45, cz * 0.96], [b, floor + h * 0.45, -cz * 0.96], [b, floor + h, -cz * 0.8], [b, floor + h, cz * 0.8], WHITE);
    k.quad([b + L * 0.1, my + 0.1, cz * 0.8], [b + L * 0.1, my + 0.1, -cz * 0.8], [b, floor + h - 0.05, -cz * 0.86], [b, floor + h - 0.05, cz * 0.86], "#24333c", { gloss: 0.85, both: true });
    for (const s of [-1, 1]) k.tri([b, my, s * cz * 0.9], [b + L * 0.1, my + 0.1, s * cz * 0.8], [b, floor + h - 0.05, s * cz * 0.86], WHITE, { both: true });
    k.lod(1);
    for (const s of [-1, 1]) k.box((a + b) / 2 + 0.05, floor + h * 0.48, s * (cz + 0.012), (b - a) * 0.8, h * 0.34, 0.03, "#24333c", { gloss: 0.85 });
    k.box((a + b) / 2 - L * 0.03, floor + h, 0, (b - a) * 1.25, 0.09, cz * 2.15, WHITE);
    if (L > 12) { k.box((a + b) / 2, floor + h + 0.09, 0, (b - a) * 0.6, 0.6, cz * 1.5, WHITE); for (const s of [-1, 1]) for (const t of [-0.28, 0.24]) k.beam((a + b) / 2 + t * (b - a) * 1.6, floor + h, s * cz * 0.8, (a + b) / 2 + t * (b - a) * 1.5, floor + h + 1.95, s * cz * 0.75, 0.05, "#cfd3d5"); k.box((a + b) / 2 - 0.1, floor + h + 1.95, 0, (b - a) * 0.95, 0.07, cz * 1.8, trim); }
    k.lod(2);
    k.cyl(a - 0.2, floor + h, 0, 0.02, 1.9, "#e8e8e8", { seg: 3 });
  }
  k.lod(1);
  k.box(x0 + 0.45, floor, 0, 0.6, 0.42, B * 1.5, "#ece7da");
  // the outboards; the rail round the bow; the line down to the anchor
  for (const z of L > 8.6 ? [-0.38, 0.38] : [0]) { k.box(-L * 0.5 - 0.32, 0.62 * hs, z, 0.55, 0.55, 0.36, "#33373c"); k.box(-L * 0.5 - 0.3, -0.55, z, 0.2, 0.62 * hs + 0.55, 0.16, "#33373c"); }
  k.lod(2);
  for (const s of [-1, 1]) { const a = at(3, s).deck, b = at(4, s).deck, c = at(5, s).deck, up = 0.42; k.beam(a[0], a[1] + up, a[2] * 0.95, b[0], b[1] + up, b[2] * 0.95, 0.035, "#d5d8da"); k.beam(b[0], b[1] + up, b[2] * 0.95, c[0], c[1] + up * 0.8, c[2], 0.035, "#d5d8da"); for (const p of [a, b]) k.beam(p[0], p[1], p[2] * 0.95, p[0], p[1] + up, p[2] * 0.95, 0.03, "#d5d8da"); }
  if (!ashore) k.beam(L * 0.49, 1.0 * hs, 0, L * 0.49 + 5, -1.4, 0.3, 0.03, "#d8cfb4");
}
