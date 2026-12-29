/**
 * The streets as a driver may use them, for the phone's services (src/game/services/driveGraph.ts):
 * the real tiles' roads joined up from junction to junction, in one small file.
 *
 *   node tools/build-drive-graph.mjs            → public/assets/real/drive.bin
 *
 * Run it again whenever the street tiles are built afresh (tests/driveGraph.test.ts says when it's needed).
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "vite";

const dir = "public/assets/real/tiles/", out = "public/assets/real/drive.bin";
const vite = await createServer({ configFile: false, server: { middlewareMode: true, watch: null }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true } });
try {
  const { decodeTile } = await vite.ssrLoadModule("/src/world/real/tiles.ts"), { townRoads } = await vite.ssrLoadModule("/src/world/real/airfield/townRoads.ts"), { makeGraph, packGraph } = await vite.ssrLoadModule("/src/game/services/driveGraph.ts");
  const roads = [];
  for (const f of readdirSync(dir).filter(f => f.endsWith(".bin")).sort()) for (const r of townRoads(decodeTile(readFileSync(dir + f))).roads) { delete r.ys; roads.push(r); }
  const g = makeGraph(roads), b = packGraph(g);
  writeFileSync(out, b);
  console.log(`${roads.length} pieces of road, ${g.id.length} junctions, ${g.a.length} stretches, ${(b.length / 1e6).toFixed(2)} MB`);
} finally { await vite.close(); }
