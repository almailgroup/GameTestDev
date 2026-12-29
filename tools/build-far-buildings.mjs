/**
 * Every building of the country as a plain box, for the towns seen from the air (src/world/real/far/FarTowns.ts):
 * where it is, its size, turn and height, and the colours its walls and roof have when it's drawn near.
 *
 *   node tools/build-far-buildings.mjs          → public/assets/far/far-towns.bin
 *
 * Run it again when the buildings' tiles, their styles or the landmarks' places change. Written gzipped; inside,
 * little-endian: u32 magic · u16 tiles · u16 0 · u32 boxes · 32 walls' and 16 roofs' colours (r, g, b each) · the tiles
 * (i16 i, i16 j, u16 low ones, u16 tall ones) · the boxes, 8 bytes each, a plane a byte. See FarTowns.ts `decodeTowns`.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { createServer } from "vite";

const dir = "public/assets/real/", out = "public/assets/far/far-towns.bin";
const vite = await createServer({ configFile: false, server: { middlewareMode: true, watch: null }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true } });
try {
  const load = p => vite.ssrLoadModule(p);
  const [T, D, W, M, S, N, F] = await Promise.all(["tiles", "blocks/decode", "blocks/draw", "blocks/mesh", "sites", "airfield/near", "far/towns"].map(n => load(`/src/world/real/${n}.ts`)));
  const index = JSON.parse(readFileSync(`${dir}index.json`, "utf8")), grid = T.TerrainGrid.fromBytes(index.terrain, readFileSync(`${dir}terrain.bin`)), sites = S.allSites(T.decodeOverview(readFileSync(`${dir}overview.bin`)).roads, index.borders);
  const have = new Set(readdirSync(`${dir}tiles`)), skip = new Set(["park", "yard", "canopy", "greenhouse", "fuel"]), flat = new Set(["villa", "mosque", "coop", "baqala", "warehouse", "workshop", "hangar", "shed", "farm", "diwaniya", "tank"]);
  const tiles = [], walls = new Map(), roofs = new Map(), add = (m, c) => m.set(c, (m.get(c) ?? 0) + 1);
  for (const f of readdirSync(`${dir}buildings`).filter(f => f.endsWith(".bin")).sort()) {
    let bt = D.decodeBuildings(readFileSync(`${dir}buildings/${f}`)); const { i, j } = bt, clear = S.suppression(sites, i, j, N.fieldRects(i, j));
    if (clear) bt = { ...bt, buildings: S.keepClear(bt.buildings, S.unpackPolys(clear)).kept };
    const roads = have.has(`${i}_${j}.bin`) ? T.decodeTile(readFileSync(`${dir}tiles/${i}_${j}.bin`)).roads.filter(r => r.cls !== "service") : undefined;
    const plans = W.planTile({ i, j }, bt, { ground: (x, z) => grid.heightAt(x, z), mobile: false }, W.roadFinder({ i, j, roads })), low = [], tall = [];
    for (const { b, ring, plan: p } of plans) {
      if (ring.length < 3 || skip.has(b.kind)) continue;
      const r = M.minRect(ring); if (r.a * r.b * 4 < 42) continue;
      const h = p ? p.top + p.para - p.f0 : W.buildingHeight(b), wall = p ? p.look.high.col : "#d9d6cc", roof = p ? p.look.roof : "#cfccc4"; add(walls, wall); add(roofs, roof);
      // (an outline that fills little of its rectangle, an L or a court: as much roof as it has)
      let A = 0; ring.forEach(([x, z], k) => { const [u, v] = ring[(k + 1) % ring.length]; A += x * v - u * z; }); const k = Math.sqrt(Math.min(1, Math.abs(A) / 2 / (r.a * r.b * 4)) ** 0.8);
      (h >= 15 && !flat.has(b.kind) ? tall : low).push({ x: r.x, z: r.z, a: r.a * k, b: r.b * k, turn: Math.atan2(r.uz, r.ux), h, wall, roof });
    }
    const big = (p, q) => q.a * q.b * q.h - p.a * p.b * p.h; low.sort(big); tall.sort(big); if (low.length + tall.length) tiles.push({ i, j, low, tall });
  }
  tiles.sort((a, b) => a.j - b.j || a.i - b.i);
  // (the colours there are most of, and the rest by the nearest of them)
  const rgb = c => [1, 3, 5].map(q => parseInt(c.slice(q, q + 2), 16)), some = (m, n) => { const all = [...m].sort((a, b) => b[1] - a[1]), l = []; for (const [c] of all) if (l.length < n && l.every(q => Math.hypot(...rgb(q).map((v, k) => v - rgb(c)[k])) > 9)) l.push(c); while (l.length < n) l.push(l[0]); return l; };
  const W32 = some(walls, 32), R16 = some(roofs, 16), near = (l, c) => { let b = 0, d = 1e9; l.forEach((q, k) => { const e = Math.hypot(...rgb(q).map((v, n) => v - rgb(c)[n])); if (e < d) { d = e; b = k; } }); return b; };
  const half = v => Math.round(v * 2) / 2, bytes = F.encodeTowns({ walls: W32.flatMap(rgb), roofs: R16.flatMap(rgb), tiles: tiles.map(t => ({ i: t.i, j: t.j, low: t.low.length, tall: t.tall.length })), boxes: tiles.flatMap(t => [...t.low, ...t.tall]).map(b => ({ ...b, x: half(b.x), z: half(b.z), a: half(b.a), b: half(b.b), wall: near(W32, b.wall), roof: near(R16, b.roof) })) }), z = gzipSync(bytes, { level: 9 });
  writeFileSync(out, z); console.log(`${tiles.length} tiles, ${tiles.reduce((n, t) => n + t.low.length, 0)} low, ${tiles.reduce((n, t) => n + t.tall.length, 0)} tall, ${walls.size} wall and ${roofs.size} roof colours, ${(bytes.length / 1e6).toFixed(2)} MB, gzipped ${(z.length / 1e6).toFixed(2)}`);
} finally { await vite.close(); }
