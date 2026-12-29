/**
 * The plants in Terminal 2: the city's own tree models (public/assets/trees, credited there), in the halls' light.
 * The plan says what grows where (Draft.green); those in halls that can be seen, before the camera and near
 * enough, are put into one instanced draw a model and fineness each frame.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { lit } from "../../env/shared";
import { LIGHT_HEAD, lightOf } from "./Bodies";
import type { Green, GreenKind, Hall } from "./draft";
import { glassOf, MID, toWorld, TURN } from "./frame";

const FRONT = { line: glassOf(1).line };
const FILE: Record<GreenKind, string> = { palm: "date-palm-adult", young: "date-palm-juvenile", fan: "date-palm-infant", fig: "fig", hedge: "willow-hedge", flower: "hibiscus" };
interface Model { mesh: [THREE.InstancedMesh, THREE.InstancedMesh]; h: number }
interface One { kind: GreenKind; hall: Hall; x: number; y: number; z: number; s: number; h: number; yaw: number; out: number }

export class Greens {
  readonly group = new THREE.Group();
  readonly stats = { drawn: 0, triangles: 0 };
  private readonly models = new Map<GreenKind, Model>();
  private readonly all: One[];
  private readonly near: { g: One; d: number }[] = [];
  private gone = false;
  private readonly ball = new THREE.Sphere(); private readonly m = new THREE.Matrix4(); private readonly q = new THREE.Quaternion(); private readonly p = new THREE.Vector3(); private readonly s = new THREE.Vector3();

  constructor(greens: readonly Green[], private readonly mobile: boolean, base = `${import.meta.env.BASE_URL}assets/trees/`) {
    this.group.name = "terminal greens";
    this.all = greens.map(g => { const w = toWorld(g.u, g.v), f = FRONT.line.near([g.u, g.v]); return { kind: g.kind, hall: g.hall, x: w[0] - MID[0], y: g.y, z: w[1] - MID[1], s: 1, h: g.h, yaw: g.yaw + TURN, out: g.hall === "land" && g.v > FRONT.line.p(f.a)[1] && f.d > 0.5 && g.v > 160 ? 1 : 0 }; });
    void this.load(base);
  }
  private async load(base: string): Promise<void> {
    const l = new GLTFLoader(); l.setMeshoptDecoder(MeshoptDecoder);
    for (const kind of new Set(this.all.map(g => g.kind))) {
      try {
        const from = `${base}${FILE[kind]}.glb`, got = await l.loadAsync(from).catch(() => new Promise(r => setTimeout(r, 4000)).then(() => l.loadAsync(from))); if (this.gone) return;
        const many = this.all.filter(g => g.kind === kind).length, made: THREE.InstancedMesh[] = []; let h = 1, mat: THREE.Material | null = null;
        for (const name of ["lod0", "lod1"]) {
          let e: THREE.Mesh | null = null; got.scene.updateMatrixWorld(true); (got.scene.getObjectByName(name) ?? got.scene).traverse(c => { if (!e && (c as THREE.Mesh).isMesh) e = c as THREE.Mesh; });
          const src = e as THREE.Mesh | null; if (!src) continue;
          const g = src.geometry, pos = g.getAttribute("position"), out = new Float32Array(pos.count * 3), v = new THREE.Vector3(); for (let i = 0; i < pos.count; i++) v.fromBufferAttribute(pos, i).applyMatrix4(src.matrixWorld).toArray(out, i * 3);
          g.setAttribute("position", new THREE.BufferAttribute(out, 3)); g.computeBoundingBox(); if (!made.length) h = Math.max(0.3, g.boundingBox!.max.y);
          mat ??= leafy(src.material as THREE.MeshStandardMaterial);
          const n = made.length || this.mobile ? many : Math.min(many, 5), i = new THREE.InstancedMesh(g, mat, n); i.name = `terminal ${kind} ${name}`; i.count = 0; i.visible = false; i.frustumCulled = false; i.castShadow = false; i.receiveShadow = false; i.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          g.setAttribute("iOut", new THREE.InstancedBufferAttribute(new Float32Array(n), 1)); made.push(i);
        }
        if (made.length === 1) made.push(made[0]!);
        for (const g of this.all) if (g.kind === kind) g.s = g.h / h;
        this.models.set(kind, { mesh: made as [THREE.InstancedMesh, THREE.InstancedMesh], h }); this.group.add(...new Set(made));
      } catch (e) { console.warn("terminal greens", kind, e); }
    }
  }
  update(camera: THREE.Camera, frustum: THREE.Frustum, halls: ReadonlySet<Hall>): void {
    const c = camera.position, reach = this.mobile ? 46 : 92, near = this.near; near.length = 0; let tris = 0;
    for (const g of this.all) {
      if (!halls.has(g.hall)) continue; const d = Math.hypot(g.x + MID[0] - c.x, g.z + MID[1] - c.z); if (d > reach) continue;
      this.ball.center.set(g.x + MID[0], g.y + g.h * 0.55, g.z + MID[1]); this.ball.radius = g.h * 0.75; if (frustum.intersectsSphere(this.ball)) near.push({ g, d });
    }
    near.sort((a, b) => a.d - b.d);
    // (so many at most: the furthest of them grown small, so the next one along doesn't jump in)
    const most = this.mobile ? 10 : 22, far = near.length > most ? near[most]!.d : reach; if (near.length > most) near.length = most;
    for (const m of this.models.values()) for (const e of m.mesh) e.count = 0;
    let fine = this.mobile ? 0 : 2; this.stats.drawn = 0;
    for (const { g, d } of near) {
      const m = this.models.get(g.kind); if (!m) continue;
      let e = m.mesh[1]; if (fine > 0 && d < 11 && m.mesh[0] !== e && m.mesh[0].count < m.mesh[0].instanceMatrix.count) { fine--; e = m.mesh[0]; }
      const k = Math.min(1, (far - d) / 9), s = g.s * (0.35 + 0.65 * k); if (e.count >= e.instanceMatrix.count) continue;
      e.setMatrixAt(e.count, this.m.compose(this.p.set(g.x, g.y, g.z), this.q.setFromAxisAngle(UP, g.yaw), this.s.set(s, s, s))); (e.geometry.attributes.iOut!.array as Float32Array)[e.count] = g.out; e.count++; this.stats.drawn++;
    }
    for (const m of this.models.values()) for (const e of new Set(m.mesh)) { e.visible = e.count > 0; if (e.count) { e.instanceMatrix.needsUpdate = true; e.geometry.attributes.iOut!.needsUpdate = true; tris += e.count * (e.geometry.index!.count / 3); } }
    this.stats.triangles = tris;
  }
  dispose(): void { this.gone = true; for (const m of this.models.values()) for (const e of new Set(m.mesh)) { e.geometry.dispose(); (e.material as THREE.MeshStandardMaterial).map?.dispose(); (e.material as THREE.Material).dispose(); e.dispose(); } this.group.removeFromParent(); }
}
const UP = new THREE.Vector3(0, 1, 0);
/** a model's own leaves in the halls' light (before the doors, in the sun's) */
function leafy(src: THREE.MeshStandardMaterial): THREE.Material {
  const m = lit(new THREE.MeshStandardMaterial({ map: src.map, alphaTest: src.alphaTest || 0.5, side: THREE.DoubleSide, roughness: 0.85, metalness: 0, vertexColors: src.vertexColors, color: src.color })), was = m.onBeforeCompile;
  m.alphaToCoverage = true;
  m.onBeforeCompile = (sh, r) => {
    was.call(m, sh, r); lightOf(sh.uniforms);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float iOut; varying float vOut;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvOut = iOut;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\nvarying float vOut;\n${LIGHT_HEAD}`)
      .replace("#include <opaque_fragment>", "outgoingLight = mix(hallLight(normalize(transformDirectionByInverseViewMatrix(normal, viewMatrix) + vec3(0.0, 0.7, 0.0))) * diffuseColor.rgb * 0.92, outgoingLight, vOut);\n#include <opaque_fragment>");
  };
  m.customProgramCacheKey = () => "terminal greens 1";
  return m;
}
