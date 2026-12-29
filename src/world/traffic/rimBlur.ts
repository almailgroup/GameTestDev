import * as THREE from "three";
import { sendFirst } from "./upload";

/**
 * Fast wheels' spokes as the eye has them: a soft disc over each rim, in its own colour, coming in as
 * the spokes stop being seen one by one (tyreSquash.ts `spokeBlur`), so a wheel at speed is a blur and
 * never a still set of spokes under a moving car. All of them in one draw call; none, nothing's drawn.
 */

const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _c = new THREE.Color();

/** the rim's reach out of the tyre's middle, as a share of the tyre's radius: the disc covers it, soft at its edge */
const RIM = 0.74;

let shared: THREE.MeshStandardMaterial | null = null;
function material(): THREE.MeshStandardMaterial {
  if (shared) return shared;
  const m = shared = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.1, transparent: true, depthWrite: false });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float aBlur;\nattribute vec4 aFull;\nvarying vec3 vRim;\nvarying vec4 vFull;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvRim = vec3(position.xy, aBlur);\nvFull = aFull;")
      // (what shades it: asked a little way out from the wheel. Its side is nearly edge on to a high sun,
      // where the shadow map's coarse squares would speckle it with its own rim)
      .replace("#include <shadowmap_vertex>", "#ifdef USE_SHADOWMAP\nworldPosition.xyz += normalize((modelMatrix * instanceMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz) * 0.07;\n#endif\n#include <shadowmap_vertex>");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vRim;\nvarying vec4 vFull;").replace("#include <color_fragment>", `#include <color_fragment>
{
  // (as much of the rim's colour at each distance out as it has metal there: the rest is the dark behind)
  float r = length(vRim.xy), q = clamp(r / 0.9, 0.0, 1.0) * 4.0 - 0.5;
  float full = mix(mix(vFull.x, vFull.y, clamp(q, 0.0, 1.0)), mix(vFull.z, vFull.w, clamp(q - 2.0, 0.0, 1.0)), clamp(q - 1.0, 0.0, 1.0));
  // (faint rings, as anything on a spoke draws one)
  full *= 0.94 + 0.06 * sin(r * 61.0) * sin(r * 23.0 + 1.0);
  diffuseColor.rgb = mix(vec3(0.012), diffuseColor.rgb * 0.8, full);
  diffuseColor.a = vRim.z * 0.93 * (1.0 - smoothstep(0.9, 1.0, r));
}`);
  };
  m.customProgramCacheKey = () => "rim blur";
  return m;
}

/** what a rig's wheel looks like from the side: how far out its rim's face is (m, from its middle), its colour (linear), and how much of the way round is metal, not gap, in four rings from its hub to its edge (0 … 1) */
export interface RimLook { out: number; r: number; g: number; b: number; full: readonly [number, number, number, number] }
/** a plain five-spoke's */
export const SPOKED: RimLook["full"] = [0.95, 0.5, 0.42, 0.85];
const looks = new WeakMap<THREE.Object3D, RimLook>();

/** A near model's wheel, looked at once: its outermost face within the rim, and its mean colour there. `radius`: the tyre's. */
export function rimLook(source: THREE.Object3D, radius: number): RimLook {
  const had = looks.get(source);
  if (had) return had;
  let out = 0, r = 0, g = 0, b = 0, w = 0;
  let painted = 0, faced = 0;
  const faces: number[] = [], front = [0, 0, 0, 0], metal = [0, 0, 0, 0], reach = radius * RIM * 0.9, c1 = new THREE.Vector3(), c2 = new THREE.Vector3();
  const v = new THREE.Vector3(), inv = new THREE.Matrix4(), m4 = new THREE.Matrix4();
  source.updateWorldMatrix(true, true);
  inv.copy(source.matrixWorld).invert();
  source.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    m4.multiplyMatrices(inv, mesh.matrixWorld);
    const p = mesh.geometry.getAttribute("position"), n = mesh.geometry.getAttribute("normal"), col = mesh.geometry.getAttribute("color"), mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material], I = mesh.geometry.index;
    const surf = mesh.geometry.getAttribute("aSurf"), roots = !!surf;
    for (const gr of mesh.geometry.groups.length ? mesh.geometry.groups : [{ start: 0, count: I ? I.count : p.count, materialIndex: 0 }]) {
      const mat = mats[gr.materialIndex ?? 0] as THREE.MeshStandardMaterial;
      // (what its texture has isn't known here: a middling grey of its tint)
      const k = mat.map ? 0.45 : 1;
      for (let i = gr.start; i < gr.start + gr.count; i += 3) {
        const j = I ? I.getX(i) : i;
        v.fromBufferAttribute(p, j).applyMatrix4(m4);
        const from = Math.hypot(v.y, v.z);
        // (its lip may stand further out than its spokes: the disc goes over that too)
        if (from < radius * RIM) out = Math.max(out, v.x);
        if (from > radius * RIM * 0.9) continue;
        if (mat.map) painted++;
        // (its area seen from the side, in its ring)
        const j1 = I ? I.getX(i + 1) : i + 1, j2 = I ? I.getX(i + 2) : i + 2;
        c1.fromBufferAttribute(p, j1).applyMatrix4(m4); c2.fromBufferAttribute(p, j2).applyMatrix4(m4);
        const area = ((c1.y - v.y) * (c2.z - v.z) - (c1.z - v.z) * (c2.y - v.y)) / 2, x = (v.x + c1.x + c2.x) / 3;
        if (area > 0) { const k = Math.min(3, Math.floor((Math.hypot(v.y + c1.y + c2.y, v.z + c1.z + c2.z) / 3 / reach) * 4)); faces.push(k, x, area); front[k] = Math.max(front[k]!, x); }
        if (n && n.getX(j) < 0.4) continue;
        // (as much of it as it covers; the traffic's shapes keep their colours as square roots)
        const cr = col ? col.getX(j) : 1, cg = col ? col.getY(j) : 1, cb = col ? col.getZ(j) : 1, big = Math.max(1e-7, Math.abs(area));
        // (bare metal's as bright as what it mirrors, much of it the dark road: the disc, which is matt, is darker for that)
        const lit = k * (surf ? 1 - 0.5 * surf.getZ(j) : 1);
        r += mat.color.r * lit * (roots ? cr * cr : cr) * big; g += mat.color.g * lit * (roots ? cg * cg : cg) * big; b += mat.color.b * lit * (roots ? cb * cb : cb) * big; w += big; faced++;
      }
    }
  });
  // (only what's in front, in each ring: the brake and the barrel behind are the dark between the spokes)
  for (let i = 0; i < faces.length; i += 3) if (faces[i + 1]! > front[faces[i]!]! - 0.03) metal[faces[i]!]! += faces[i + 2]!;
  const ring = (k: number) => { const a = (reach * k) / 4, z = (reach * (k + 1)) / 4; return Math.max(0.12, Math.min(1, metal[k]! / (Math.PI * (z * z - a * a)))); };
  // (spokes painted in a picture on a plain disc: not to be told from its shape)
  const full: RimLook["full"] = metal.some(q => q > 0) && !(painted > faced / 2 && metal.every((_, k) => ring(k) > 0.8)) ? [ring(0), ring(1), ring(2), ring(3)] : SPOKED;
  const look = w ? { out, r: r / w, g: g / w, b: b / w, full } : { out, r: 0.2, g: 0.2, b: 0.2, full };
  looks.set(source, look);
  return look;
}

const shapes = new WeakMap<THREE.BufferGeometry, RimLook>();
const WHITE = new THREE.MeshBasicMaterial();
/** The same of a wheel that's a shape with its colours by corner (wheelShapes.ts). */
export function rimLookOf(g: THREE.BufferGeometry, radius: number): RimLook {
  let l = shapes.get(g);
  if (!l) shapes.set(g, l = rimLook(new THREE.Mesh(g, WHITE), radius));
  return l;
}

export class RimBlur {
  private mesh: THREE.InstancedMesh | null = null;
  private blur: THREE.InstancedBufferAttribute | null = null;
  private full: THREE.InstancedBufferAttribute | null = null;
  private n = 0;

  constructor(private readonly parent: THREE.Object3D, readonly max = 48) {}

  get count(): number { return this.n; }

  begin(): void { this.n = 0; }

  /** One wheel: its middle, its axle pointing out of the car (unit), how far out its rim's face is and the tyre's radius (m), how blurred it is (0 … 1), its colour (linear), and its metal by ring (`RimLook.full`). */
  add(x: number, y: number, z: number, ax: number, ay: number, az: number, out: number, radius: number, blur: number, r: number, g: number, b: number, full: RimLook["full"] = SPOKED): void {
    if (blur < 0.03 || this.n >= this.max) return;
    const mesh = this.mesh ??= this.make(), i = this.n++, a = mesh.instanceMatrix.array, o = i * 16, k = radius * RIM;
    _z.set(ax, ay, az);
    _x.set(-az, 0, ax).normalize();
    _y.crossVectors(_z, _x);
    a[o] = _x.x * k; a[o + 1] = _x.y * k; a[o + 2] = _x.z * k; a[o + 3] = 0;
    a[o + 4] = _y.x * k; a[o + 5] = _y.y * k; a[o + 6] = _y.z * k; a[o + 7] = 0;
    a[o + 8] = ax; a[o + 9] = ay; a[o + 10] = az; a[o + 11] = 0;
    const d = out + 0.008;
    a[o + 12] = x + ax * d; a[o + 13] = y + ay * d; a[o + 14] = z + az * d; a[o + 15] = 1;
    this.blur!.array[i] = Math.min(1, blur);
    const f = this.full!.array;
    f[i * 4] = full[0]; f[i * 4 + 1] = full[1]; f[i * 4 + 2] = full[2]; f[i * 4 + 3] = full[3];
    mesh.setColorAt(i, _c.setRGB(r, g, b));
  }

  end(): void {
    const mesh = this.mesh;
    if (!mesh) return;
    mesh.count = this.n;
    mesh.visible = this.n > 0;
    if (!this.n) return;
    for (const a of [mesh.instanceMatrix, this.blur!, this.full!]) sendFirst(a, this.n);
    if (mesh.instanceColor) sendFirst(mesh.instanceColor, this.n);
  }

  private make(): THREE.InstancedMesh {
    const g = new THREE.CircleGeometry(1, 28);
    this.blur = new THREE.InstancedBufferAttribute(new Float32Array(this.max), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("aBlur", this.blur);
    this.full = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("aFull", this.full);
    const m = new THREE.InstancedMesh(g, material(), this.max);
    m.name = "car rim blur";
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    m.receiveShadow = true;
    m.renderOrder = 1;
    this.parent.add(m);
    return m;
  }

  dispose(): void {
    if (!this.mesh) return;
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.dispose();
    this.mesh = null;
  }
}
