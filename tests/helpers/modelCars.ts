import { readFileSync } from "node:fs";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder as Decoder } from "meshoptimizer";
import { MODELS } from "../../src/world/traffic/catalog";
import { lodsFromScene, nearFromScene, setModelSource, setNearSource, type ModelSource, type NearSource } from "../../src/world/traffic/modelCars";
import { cyberFromScene, setCyberSource } from "../../src/world/traffic/cybertruck";

const DIR = "public/assets/vehicles";
const bufOf = (b: Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

async function parse(bytes: Uint8Array) {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  return loader.parseAsync(bufOf(bytes), "");
}

const model = (id: string) => {
  const m = MODELS.find(x => x.id === id);
  if (!m) throw new Error(`no ${id} in the catalog`);
  return m;
};

/** A model's traffic file (its three baked bodies) read as the game reads it. */
export async function readLods(id: string): Promise<ModelSource> {
  return lodsFromScene(id, (await parse(readFileSync(`${DIR}/${model(id).lods}`))).scene);
}

/**
 * A model's near file (its textured pieces) read as the game reads it, without its pictures
 * (Node has nothing to decode them with): the materials, extras and geometry as they are.
 */
export async function readNear(id: string, phone = false): Promise<NearSource> {
  const m = model(id);
  await Decoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": Decoder });
  const doc = await io.read(`${DIR}/${phone && m.phone ? m.phone : m.file}`);
  for (const t of doc.getRoot().listTextures()) t.dispose();
  for (const e of doc.getRoot().listExtensionsUsed()) if (/meshopt|texture_webp|texture_transform/.test(e.extensionName)) e.dispose();
  return nearFromScene(id, (await parse(await io.writeBinary(doc))).scene);
}

/** Every catalog model's traffic file read and in use (as once the game has loaded them); `near`: these ones' near files too. */
export async function useModelCars(near: readonly string[] = []): Promise<void> {
  for (const m of MODELS) {
    if (m.format === "cyber") setCyberSource(cyberFromScene((await parse(readFileSync(`${DIR}/${m.file}`))).scene));
    else setModelSource(m.id, await readLods(m.id));
  }
  for (const id of near) setNearSource(id, await readNear(id));
}
