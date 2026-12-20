// Builds the full-size SUVs in public/assets/vehicles from their Sketchfab models (Ddiaz Design,
// CC BY-NC-SA 4.0: non-commercial only; the files made here are shared under the same licence).
//
//   node tools/build-model-cars.mjs <folder with the raw downloads, named <uid>.glb> [name …]
//
// For each car (tools/model-cars/cars.mjs says how its model's parts are read), this:
//
//   - puts it in the game's vehicle frame (metres, front +z, +x the vehicle's left, y up, tyres on
//     y = 0), centred, scaled evenly to its real length;
//   - leaves out what's never seen (the engine, the suspension, the brakes, faces hidden inside
//     the body: drawn from many directions, outside and from the seats, and kept only if seen);
//   - takes the maker's badges, lettering and logos out (their own meshes, and the loose pieces of
//     the chrome in the boxes where they sit), and doesn't use the pictures they're in: colours
//     are by corner, from the materials and, for the cabin, sampled from its pictures;
//   - tells each face what it is for the game's car material (paint, glass, chrome, the cabin,
//     and the lamps: headlamps, running lights, tail, reversing lamps, indicators, from the lamp
//     pictures' colours where each face is);
//   - cuts out the driver's door (the model's own), the steering wheel (in its own frame: its rim
//     in x-y, +z its column towards the driver), and one wheel (the front left: its own frame, the
//     axle along x, outside +x), and writes where the four wheels go;
//   - simplifies each (meshoptimizer) to the triangles in its budget: the near pieces for driving
//     and close by, and two cheaper bodies (outside only) for further off;
//   - writes it meshopt-compressed: public/assets/vehicles/<name>.glb.

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { MeshoptSimplifier } from "meshoptimizer";
import { CARS } from "./model-cars/cars.mjs";
import { buildCar, writeCar } from "./model-cars/build.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "../public/assets/vehicles");
const [src, ...only] = process.argv.slice(2);
if (!src) {
  console.error("usage: node tools/build-model-cars.mjs <folder with <uid>.glb downloads> [name …]");
  process.exit(1);
}
await MeshoptSimplifier.ready;
mkdirSync(out, { recursive: true });
for (const cfg of CARS) {
  if (only.length && !only.includes(cfg.name)) continue;
  const file = join(src, `${cfg.uid}.glb`);
  if (!existsSync(file)) { console.warn(`missing ${file}: ${cfg.name} not built`); continue; }
  console.log(`${cfg.name}:`);
  const built = await buildCar(cfg, file);
  const { bin, tris } = await writeCar(cfg.name, built);
  writeFileSync(join(out, `${cfg.name}.glb`), bin);
  console.log(`  ${(bin.length / 1024).toFixed(0)} KB, ${built.stats.badges} badge triangles out;`, JSON.stringify(tris), JSON.stringify(built.extras));
}
