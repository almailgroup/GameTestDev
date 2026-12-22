import { MeshoptSimplifier } from "three/examples/jsm/libs/meshopt_simplifier.module.js";
import { lighten, type Shape } from "./lighter";

/** Works out the near models' lighter shapes (lighter.ts), off the frame. */
self.onmessage = async (e: MessageEvent<Shape>) => {
  await MeshoptSimplifier.ready;
  const lists = lighten(e.data, MeshoptSimplifier);
  (self as unknown as Worker).postMessage(lists, lists.map(l => l.buffer as ArrayBuffer));
};
