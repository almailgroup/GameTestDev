import { readFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder as Decoder } from "meshoptimizer";
import type { CharacterAssets } from "../../src/engine/character/assets";
import type { Character } from "../../src/engine/character/Character";
import { OFFSET, type Cloak } from "../../src/engine/character/people/cloak";
import { PeopleKit } from "../../src/engine/character/people/kit";
import { kitHas } from "../../src/engine/character/people/look";
import { standKit } from "../../src/engine/character/people/stand";

const bufOf = (b: Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

/** The skeleton the game's people stand on. (The mannequin's hands lie another way round at rest: on it, these people's hands stick out.) */
async function maleScene(): Promise<THREE.Object3D> {
  await Decoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": Decoder }), doc = await io.read("public/assets/characters/body-male.glb");
  for (const t of doc.getRoot().listTextures()) t.dispose();
  for (const e of doc.getRoot().listExtensionsUsed()) if (/meshopt|texture/.test(e.extensionName)) e.dispose();
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const { scene } = await loader.parseAsync(bufOf(await io.writeBinary(doc)), "");
  scene.updateMatrixWorld(true);
  return scene;
}

/** The game's own people (their clothes, and the robes that hang), over what `assets` has. */
export async function withPeople(assets: CharacterAssets): Promise<CharacterAssets> {
  await MeshoptDecoder.ready;
  const f = readFileSync("public/assets/characters/people/people.bin"), blank = new THREE.Texture(), male = await maleScene();
  const kit = PeopleKit.read(bufOf(f), { colour: blank, normal: blank, mask: blank } as never);
  // (as in the game: the newer pieces are worn, a wide abaya among them)
  kitHas(n => kit.wears(n));
  return { ...assets, people: { kit, finest: 0, m: standKit(kit, "m", male), f: standKit(kit, "f", male) } } as unknown as CharacterAssets;
}

/**
 * How much of somebody's hands their robe hides: the skirt as it's drawn (each of its points laid on the net as the
 * shader does it), and from each point of a hand a ray straight away from the hips. One that meets the cloth began
 * inside it.
 */
export class RobeOverHands {
  private readonly inside: { person: { cloak: Cloak }; meshes: THREE.SkinnedMesh[] };
  private readonly mesh: THREE.SkinnedMesh;
  /** the skirt's points, its triangles, and each hand's points (left, right) */
  private readonly skirt: number[] = [];
  private readonly tris: number[] = [];
  private readonly hands: [number[], number[]] = [[], []];
  private readonly at: Float32Array;

  constructor(private readonly c: Character) {
    this.inside = c as unknown as RobeOverHands["inside"];
    c.finest = 0;
    c.showDetail(0);
    const mesh = this.mesh = this.inside.meshes[0]!, g = mesh.geometry, H = g.attributes.aHang!, B = g.attributes.skinIndex!, W = g.attributes.skinWeight!, ix = g.index!.array, names = mesh.skeleton.bones.map(b => b.name);
    this.at = new Float32Array(g.attributes.position!.count * 3);
    const hung = new Set<number>(), seen = new Set<number>();
    for (let t = 0; t < ix.length; t += 3) {
      const [a, b, d] = [ix[t]!, ix[t + 1]!, ix[t + 2]!];
      if (H.getZ(a) > 0.5 && H.getZ(b) > 0.5 && H.getZ(d) > 0.5) { this.tris.push(a, b, d); hung.add(a).add(b).add(d); }
      for (const i of [a, b, d]) {
        if (seen.has(i) || H.getZ(i) > 0) continue;
        seen.add(i);
        let k = 0;
        for (let q = 1; q < 4; q++) if (W.getComponent(i, q) > W.getComponent(i, k)) k = q;
        const n = names[B.getComponent(i, k)]!, s = /^(hand|thumb|index|middle|ring|pinky)_.*?([lr])$/.exec(n);
        if (s) this.hands[s[2] === "l" ? 0 : 1].push(i);
      }
    }
    this.skirt.push(...hung);
  }

  /** the skirt's points, in the mesh's own space, off the net's picture */
  private lay(): void {
    const g = this.mesh.geometry, H = g.attributes.aHang!, O = g.attributes.aOff!, { cols, rows } = this.inside.person.cloak.drape, px = this.inside.person.cloak.picture.image.data as Float32Array, w = cols + 1;
    const v = (i: number, j: number, o: THREE.Vector3) => o.fromArray(px, (j * w + i) * 4);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3(), out = new THREE.Vector3(), round = new THREE.Vector3(), down = new THREE.Vector3(), t = new THREE.Vector3();
    for (const p of this.skirt) {
      const gx = H.getX(p) * cols, gy = H.getY(p) * (rows - 1), i = Math.min(Math.floor(gx), cols - 1), j = Math.min(Math.floor(gy), rows - 2), fx = gx - i, fy = gy - j;
      v(i, j + rows, a); v(i + 1, j + rows, b); v(i, j + 1 + rows, c); v(i + 1, j + 1 + rows, d);
      out.copy(a.lerp(b, fx).lerp(c.lerp(d, fx), fy)).normalize();
      v(i, j, a); v(i + 1, j, b); v(i, j + 1, c); v(i + 1, j + 1, d);
      round.copy(b).sub(a).lerp(t.copy(d).sub(c), fy);
      round.addScaledVector(out, -round.dot(out)).normalize();
      down.crossVectors(out, round);
      a.lerp(b, fx).lerp(c.lerp(d, fx), fy).addScaledVector(round, O.getX(p) * OFFSET).addScaledVector(out, O.getY(p) * OFFSET).addScaledVector(down, O.getZ(p) * OFFSET);
      a.toArray(this.at, p * 3);
    }
  }

  /** Once a frame, as the game draws them: the robe hangs on. */
  frame(): void {
    this.c.root.updateMatrixWorld(true);
    this.mesh.skeleton.update();
  }

  /** The share (0 … 1) of the left and the right hand that's inside the robe just now, and how deep the deepest of it is, m. */
  hidden(): { share: [number, number]; deep: [number, number] } {
    this.lay();
    const T = this.tris, P = this.at, v = new THREE.Vector3(), hip = new THREE.Vector3().setFromMatrixPosition(this.c.bone("pelvis")!.matrixWorld).applyMatrix4(this.mesh.matrixWorld.clone().invert());
    const share: [number, number] = [0, 0], deep: [number, number] = [0, 0], size = this.mesh.getWorldScale(new THREE.Vector3()).x;
    for (const s of [0, 1] as const) {
      let n = 0;
      for (const i of this.hands[s]) {
        this.mesh.getVertexPosition(i, v);
        let dx = v.x - hip.x, dz = v.z - hip.z;
        const l = Math.hypot(dx, dz) || 1;
        dx /= l; dz /= l;
        // (level, so each triangle is a line where it crosses the hand's height)
        let far = 0;
        for (let t = 0; t < T.length; t += 3) {
          const a = T[t]! * 3, b = T[t + 1]! * 3, c = T[t + 2]! * 3, ya = P[a + 1]! - v.y, yb = P[b + 1]! - v.y, yc = P[c + 1]! - v.y;
          if ((ya > 0) === (yb > 0) && (yb > 0) === (yc > 0)) continue;
          let ux = 0, uz = 0, wx = 0, wz = 0, k = 0;
          for (const [p, q, yp, yq] of [[a, b, ya, yb], [b, c, yb, yc], [c, a, yc, ya]] as const) {
            if ((yp > 0) === (yq > 0)) continue;
            const f = yp / (yp - yq), x = P[p]! + (P[q]! - P[p]!) * f - v.x, z = P[p + 2]! + (P[q + 2]! - P[p + 2]!) * f - v.z;
            if (k++) { wx = x; wz = z; } else { ux = x; uz = z; }
          }
          // (across the ray's way, and along it)
          const cu = ux * dz - uz * dx, cw = wx * dz - wz * dx;
          if ((cu > 0) === (cw > 0)) continue;
          const f = cu / (cu - cw), along = (ux + (wx - ux) * f) * dx + (uz + (wz - uz) * f) * dz;
          if (along > far) far = along;
        }
        if (far > 0) { n++; deep[s] = Math.max(deep[s], far * size); }
      }
      share[s] = n / Math.max(1, this.hands[s].length);
    }
    return { share, deep };
  }

  /** The share (0 … 1) of the left and the right hand with cloth more than `by` m over it: of somebody sitting, whose hands lie on their robe. */
  under(by = 0): [number, number] {
    this.lay();
    const T = this.tris, P = this.at, v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), up = new THREE.Ray(v, new THREE.Vector3(0, 1, 0)), hit = new THREE.Vector3();
    return this.hands.map(hand => hand.filter(i => {
      this.mesh.getVertexPosition(i, v);
      for (let t = 0; t < T.length; t += 3) if (up.intersectTriangle(a.fromArray(P, T[t]! * 3), b.fromArray(P, T[t + 1]! * 3), c.fromArray(P, T[t + 2]! * 3), false, hit) && hit.y - v.y > by) return true;
      return false;
    }).length / Math.max(1, hand.length)) as [number, number];
  }
}
