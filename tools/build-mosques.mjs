/**
 * Where every mosque in the country stands, for the call to prayer (src/engine/audio/CallToPrayer.ts): it carries
 * over a kilometre, a good deal further than the buildings about you are drawn in full.
 *
 *   node tools/build-mosques.mjs          → public/assets/real/mosques.json
 *
 * Run it again when the buildings' tiles or the landmarks' places change. A flat list: x, z, x, z … in whole
 * metres of the world (geo.ts), from north to south.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "vite";

const dir = "public/assets/real/", out = `${dir}mosques.json`;
const vite = await createServer({ configFile: false, server: { middlewareMode: true, watch: null }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true } });
try {
  const [T, D, S, N] = await Promise.all(["tiles", "blocks/decode", "sites", "airfield/near"].map(n => vite.ssrLoadModule(`/src/world/real/${n}.ts`)));
  const sites = S.allSites(T.decodeOverview(readFileSync(`${dir}overview.bin`)).roads, JSON.parse(readFileSync(`${dir}index.json`, "utf8")).borders);
  const at = [];
  for (const f of readdirSync(`${dir}buildings`).filter(f => f.endsWith(".bin")).sort()) {
    const { i, j, buildings } = D.decodeBuildings(readFileSync(`${dir}buildings/${f}`)), clear = S.suppression(sites, i, j, N.fieldRects(i, j));
    for (const b of clear ? S.keepClear(buildings, S.unpackPolys(clear)).kept : buildings) {
      if (b.kind !== "mosque" || b.ring.length < 3 || b.flags & 128) continue;
      let x = 0, z = 0; for (const [a, c] of b.ring) { x += a / b.ring.length; z += c / b.ring.length; }
      at.push([Math.round(x), Math.round(z)]);
    }
  }
  // (and the Grand Mosque, one of the landmarks)
  for (const s of sites) if (s.id === "mosque") at.push([Math.round(s.x), Math.round(s.z)]);
  // (one mapped in two parts is one mosque)
  const one = at.sort((a, b) => a[1] - b[1] || a[0] - b[0]).filter((p, k) => !at.slice(0, k).some(q => Math.hypot(p[0] - q[0], p[1] - q[1]) < 45));
  writeFileSync(out, `[${one.flat().join(",")}]\n`);
  console.log(`${one.length} mosques (${at.length} buildings) → ${out}`);
} finally { await vite.close(); }
