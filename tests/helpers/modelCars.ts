import { readFileSync } from "node:fs";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { MODEL_CARS, modelFromScene, setModelCarSource, type ModelCarName, type ModelSource } from "../../src/world/traffic/modelCars";

/** A full-size SUV's file (public/assets/vehicles/<name>.glb) read as the game reads it. */
export async function readModelCar(name: ModelCarName): Promise<ModelSource> {
  const buf = readFileSync(`public/assets/vehicles/${name}.glb`);
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const g = await loader.parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, "");
  return modelFromScene(name, g.scene);
}

/** Every one of them read and in use (as once the game has loaded them). */
export async function useModelCars(): Promise<Record<ModelCarName, ModelSource>> {
  const out = {} as Record<ModelCarName, ModelSource>;
  for (const n of MODEL_CARS) setModelCarSource(n, out[n] = await readModelCar(n));
  return out;
}
