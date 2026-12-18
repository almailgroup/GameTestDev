// Builds the game's Kuwait map from assets-src/maps/KuwaitMap.fbx (the country's flat outline):
//   public/assets/maps/kuwait.bin   heights and distance to the coast on a square grid
//   public/assets/maps/kuwait.json  the grid's layout, the coastline and the places on the map
// Run: npm run kuwait
//
// Scale: the real country shrunk 40 times (about 4.6 × 4.4 km in the game). The model's origin is
// Kuwait City and one of its units is about 0.68 km. The playground (the test course) is put in the
// desert south-west of the city, at the game's (0, 0), where the ground is flattened for it.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import * as THREE from "three";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";

const SHRINK = 40;
const M_PER_UNIT = 680 / SHRINK; // game metres per model unit
// real places: model units from lat/lon (origin Kuwait City, 29.375 N 47.98 E; north is -z)
const toUnits = (lat, lon) => ({ x: (lon - 47.98) * 142.8, z: -(lat - 29.375) * 163.1 });
// the playground's spot in the desert, south-west of the city
const HOME = toUnits(29.22, 47.8);
const toGame = u => ({ x: (u.x - HOME.x) * M_PER_UNIT, z: (u.z - HOME.z) * M_PER_UNIT });

const N = 1024;
const SIZE = 5200;
const SEA = -1; // sea level (the playground's ground is 0)

// --- the outline: the top face's boundary edges, in game metres
const buf = readFileSync("assets-src/maps/KuwaitMap.fbx");
const obj = new FBXLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), "");
obj.updateMatrixWorld(true);
let geo;
obj.traverse(o => { if (o.isMesh && !geo) geo = o.geometry.clone().applyMatrix4(o.matrixWorld); });
const pos = geo.attributes.position, index = geo.index;
const tri = i => (index ? index.getX(i) : i);
const key = (a, b) => `${a.toFixed(4)},${b.toFixed(4)}`;
const pts = new Map(), edges = new Map();
const count = index ? index.count : pos.count;
for (let t = 0; t < count; t += 3) {
  const ids = [tri(t), tri(t + 1), tri(t + 2)];
  if (ids.some(i => pos.getY(i) < 0.2)) continue; // top face only
  const ks = ids.map(i => { const k = key(pos.getX(i), pos.getZ(i)); pts.set(k, [pos.getX(i), pos.getZ(i)]); return k; });
  for (let e = 0; e < 3; e++) {
    const a = ks[e], b = ks[(e + 1) % 3];
    if (a === b) continue;
    const k = a < b ? `${a}|${b}` : `${b}|${a}`;
    edges.set(k, (edges.get(k) ?? 0) + 1);
  }
}
const seg = [];
for (const [k, n] of edges) if (n === 1) {
  const [a, b] = k.split("|").map(s => toGame({ x: pts.get(s)[0], z: pts.get(s)[1] }));
  seg.push([a.x, a.z, b.x, b.z]);
}
// chain the edges into loops (for drawing the map)
const byStart = new Map();
const kk = (x, z) => `${x.toFixed(2)},${z.toFixed(2)}`;
for (const s of seg) {
  for (const [p, q] of [[[s[0], s[1]], [s[2], s[3]]], [[s[2], s[3]], [s[0], s[1]]]]) {
    const k = kk(...p);
    if (!byStart.has(k)) byStart.set(k, []);
    byStart.get(k).push(q);
  }
}
const used = new Set(), loops = [];
for (const s of seg) {
  const e0 = kk(s[0], s[1]) + ">" + kk(s[2], s[3]);
  if (used.has(e0) || used.has(kk(s[2], s[3]) + ">" + kk(s[0], s[1]))) continue;
  const loop = [[s[0], s[1]]];
  let cur = [s[2], s[3]], prev = [s[0], s[1]];
  used.add(e0);
  for (let guard = 0; guard < 100000; guard++) {
    loop.push(cur);
    const next = (byStart.get(kk(...cur)) ?? []).find(q => !used.has(kk(...cur) + ">" + kk(...q)) && !used.has(kk(...q) + ">" + kk(...cur)) && kk(...q) !== kk(...prev));
    if (!next) break;
    used.add(kk(...cur) + ">" + kk(...next));
    prev = cur; cur = next;
    if (kk(...cur) === kk(...loop[0])) break;
  }
  if (loop.length > 3) loops.push(loop.map(([x, z]) => [Math.round(x * 10) / 10, Math.round(z * 10) / 10]));
}

// --- which of the outline is coast and which is the land border (with Iraq and Saudi Arabia): the
// mainland's outline between where the Iraqi border meets Khor Abdullah and where the Saudi border
// meets the sea at Nuwaiseeb is coast (the side Kuwait City is on); the rest of it is land border
loops.sort((a, b) => b.length - a.length);
const main = loops[0];
const nearest = (p) => { let bi = 0, bd = Infinity; main.forEach(([x, z], i) => { const d = Math.hypot(x - p.x, z - p.z); if (d < bd) { bd = d; bi = i; } }); return bi; };
const j1 = nearest(toGame(toUnits(30.03, 47.95))), j2 = nearest(toGame(toUnits(28.53, 48.42))), city = nearest(toGame(toUnits(29.38, 47.99)));
const [lo, hi] = [Math.min(j1, j2), Math.max(j1, j2)];
const cityInner = city >= lo && city <= hi;
const isBorder = i => ((i >= lo && i < hi) === cityInner ? false : true);
const outline = seg.slice(); // every edge, for telling inside from outside
seg.length = 0;
const border = [];
loops.forEach((loop, li) => {
  if (kk(...loop[0]) !== kk(...loop[loop.length - 1])) loop.push(loop[0]);
  for (let i = 0; i + 1 < loop.length; i++) {
    const b = li === 0 && isBorder(i);
    seg.push([loop[i][0], loop[i][1], loop[i + 1][0], loop[i + 1][1], b ? 1 : 0]);
    if (b) border.push(loop[i]);
  }
});

// --- the grid
let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
for (const s of seg) { minX = Math.min(minX, s[0], s[2]); maxX = Math.max(maxX, s[0], s[2]); minZ = Math.min(minZ, s[1], s[3]); maxZ = Math.max(maxZ, s[1], s[3]); }
const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
const x0 = Math.round(cx - SIZE / 2), z0 = Math.round(cz - SIZE / 2), cell = SIZE / (N - 1);

// signed distance to the coast (+ on land), by brute force over the edges, sped up with a coarse
// grid of which edges are near each block
const sdf = new Float32Array(N * N);
// outside the country, beyond the land border: Iraq and Saudi Arabia (desert, walled off for now)
const abroad = new Uint8Array(N * N);
const coastSeg = seg.filter(s => !s[4]), borderSeg = seg.filter(s => s[4]);
const B = 32, NB = Math.ceil(N / B);
const bsize = B * cell;
for (let bz = 0; bz < NB; bz++) for (let bx = 0; bx < NB; bx++) {
  const ax = x0 + bx * bsize, az = z0 + bz * bsize, mx = ax + bsize / 2, mz = az + bsize / 2;
  // nearest edge distance to the block's centre, then keep edges that could be nearest anywhere in it
  const half = bsize * 0.7072;
  const pick = (set) => { const ds = set.map(s => segDist(mx, mz, s)); const best = Math.min(Infinity, ...ds); return set.filter((_, i) => ds[i] <= best + 2 * half); };
  const nearC = pick(coastSeg), nearB = pick(borderSeg);
  for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) {
    const gx = bx * B + i, gz = bz * B + j;
    if (gx >= N || gz >= N) continue;
    const x = x0 + gx * cell, z = z0 + gz * cell;
    let dc = Infinity, db = Infinity;
    for (const s of nearC) dc = Math.min(dc, segDist(x, z, s));
    for (const s of nearB) db = Math.min(db, segDist(x, z, s));
    const k = gz * N + gx;
    if (inside(x + 1e-3, z + 1.37e-3)) sdf[k] = dc;
    else if (db < dc) { sdf[k] = dc; abroad[k] = db > 12 ? 1 : 0; }
    else sdf[k] = -dc;
  }
}
function segDist(x, z, s) {
  const dx = s[2] - s[0], dz = s[3] - s[1], l = dx * dx + dz * dz;
  const t = l > 0 ? Math.max(0, Math.min(1, ((x - s[0]) * dx + (z - s[1]) * dz) / l)) : 0;
  return Math.hypot(x - s[0] - dx * t, z - s[1] - dz * t);
}
function inside(x, z) {
  let c = false;
  for (const s of outline) if ((s[1] > z) !== (s[3] > z) && x < s[0] + ((z - s[1]) / (s[3] - s[1])) * (s[2] - s[0])) c = !c;
  return c;
}

// --- heights
const ss = (a, b, t) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
function hash(i, j) { const h = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return h - Math.floor(h); }
function noise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x, z) => 0.55 * noise(x, z) + 0.3 * noise(x * 2.1 + 5, z * 2.1 + 9) + 0.15 * noise(x * 4.3 + 17, z * 4.3 + 3);
// Jal Az-Zor: the ridge along the north side of Kuwait Bay, its steep face to the bay
const R0 = toGame(toUnits(29.5, 47.55)), R1 = toGame(toUnits(29.4, 47.92));
const cityA = toGame(toUnits(29.33, 48.02));
const height = new Int16Array(N * N), dist = new Int16Array(N * N), solid = new Int16Array(N * N);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const x = x0 + i * cell, z = z0 + j * cell, d = sdf[j * N + i];
  let h;
  if (d < 0) h = SEA - 0.1 - 18 * (1 - Math.exp(d / 250));
  else {
    // the beach, then the desert: a slow rise to the south-west, the ridge, and dunes away from towns
    h = SEA - 0.1 + 1.9 * ss(0, 50, d);
    const t = Math.max(0, Math.min(1, (-x * 0.7 + z * 0.7 + 1800) / 4200));
    const rx = R1.x - R0.x, rz = R1.z - R0.z, rl = Math.hypot(rx, rz);
    const along = ((x - R0.x) * rx + (z - R0.z) * rz) / rl, across = ((x - R0.x) * rz - (z - R0.z) * rx) / rl;
    const ridge = 7 * ss(-70, 70, -across) * Math.exp(-Math.max(0, -across - 70) / 1400) * ss(-150, 250, along) * ss(rl + 150, rl - 250, along);
    const town = ss(500, 1300, Math.hypot(x - cityA.x, z - cityA.z));
    const dunes = 2.2 * (fbm(x / 110, z / 75) - 0.5) * ss(300, 900, d) * town;
    h += ss(50, 450, d) * (9 * t * t + ridge + dunes);
  }
  // the playground: flat at 0
  h *= ss(190, 650, Math.hypot(x, z));
  height[j * N + i] = Math.round(h * 100);
  dist[j * N + i] = Math.max(-32767, Math.min(32767, Math.round(d * 2)));
  // what you stand on: the same, except a wall a little way out to sea (no swimming yet)
  solid[j * N + i] = d < -14 || abroad[j * N + i] ? height[j * N + i] + 600 : height[j * N + i];
}

// --- places (real coordinates, shrunk)
const PLACES = [
  ["Playground", null, null, "the test course"],
  ["Kuwait City", 29.372, 47.975], ["Salmiya", 29.334, 48.076],
  ["Hawalli", 29.332, 48.03], ["Jahra", 29.337, 47.66], ["Jal Az-Zor ridge", 29.46, 47.72],
  ["Ahmadi", 29.077, 48.084], ["Fahaheel", 29.083, 48.125], ["Wafra", 28.64, 47.93],
  ["Khiran", 28.66, 48.37], ["Abdali", 29.98, 47.75], ["Subiya", 29.56, 47.95],
  ["Failaka Island", 29.44, 48.33], ["Bubiyan Island", 29.8, 48.2],
];
const at = (x, z) => {
  const i = Math.round((x - x0) / cell), j = Math.round((z - z0) / cell);
  return i >= 0 && j >= 0 && i < N && j < N ? sdf[j * N + i] : -1;
};
const places = [];
for (const [name, lat, lon, note] of PLACES) {
  let p = lat === null ? { x: 0, z: 0 } : toGame(toUnits(lat, lon));
  // nudge onto land (a teleport mark has to stand somewhere)
  if (at(p.x, p.z) < 30) {
    let best = null;
    for (let r = 10; r < 600 && !best; r += 10) for (let a = 0; a < 32; a++) {
      const q = { x: p.x + r * Math.cos(a * Math.PI / 16), z: p.z + r * Math.sin(a * Math.PI / 16) };
      if (at(q.x, q.z) > 30) { best = q; break; }
    }
    if (!best) { console.warn("no land near", name); continue; }
    p = best;
  }
  places.push({ name, x: Math.round(p.x), z: Math.round(p.z), ...(note ? { note } : {}) });
}

mkdirSync("public/assets/maps", { recursive: true });
const out = Buffer.alloc(N * N * 2 * 3);
out.set(new Uint8Array(height.buffer), 0);
out.set(new Uint8Array(dist.buffer), N * N * 2);
out.set(new Uint8Array(solid.buffer), N * N * 4);
writeFileSync("public/assets/maps/kuwait.bin", out);
writeFileSync("public/assets/maps/kuwait.json", JSON.stringify({
  note: "built by tools/build-kuwait.mjs from assets-src/maps/KuwaitMap.fbx; heights and solid in cm, distance to the coast in half metres (+ on land)",
  n: N, x0, z0, cell, sea: SEA, shrink: SHRINK, layers: ["height", "coast", "solid"], places, coast: loops, border,
}));
console.log(`coast ${coastSeg.length} edges, land border ${borderSeg.length} edges`);
console.log(`grid ${N}² over ${SIZE} m from (${x0}, ${z0}), cell ${cell.toFixed(2)} m; ${seg.length} coast edges in ${loops.length} loops; land ${Math.round((maxX - minX))} × ${Math.round(maxZ - minZ)} m`);
console.log("places", places.map(p => `${p.name} (${p.x}, ${p.z})`).join("; "));
