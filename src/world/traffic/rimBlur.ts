import * as THREE from "three";

/**
 * Fast wheels' spokes as the eye has them: a soft disc over each rim, in its own colour, coming in as
 * the spokes stop being seen one by one (tyreSquash.ts `spokeBlur`), so a wheel at speed is a blur and
 * never a still set of spokes under a moving car. All of them in one draw call; none, nothing's drawn.
 */

const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _c = new THREE.Color();

/** the rim's reach out of the tyre's middle, as a share of the tyre's radius: the disc covers it, soft at its edge */
const RIM = 0.66;

let shared: THREE.MeshStandardMaterial | null = null;
function material(): THREE.MeshStandardMaterial {
  if (shared) return shared;
  const m = shared = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.1, transparent: true, depthWrite: false });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float aBlur;\nvarying vec3 vRim;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvRim = vec3(position.xy, aBlur);");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vRim;").replace("#include <color_fragment>", `#include <color_fragment>
{
  // (the hub's solid, the spokes' part darker the further out they thin, a brighter ring where they join the rim)
  float r = length(vRim.xy);
  diffuseColor.rgb *= mix(1.0, 0.5, smoothstep(0.12, 0.6, r)) + 0.35 * smoothstep(0.7, 0.86, r);
  diffuseColor.a = vRim.z * (1.0 - smoothstep(0.86, 1.0, r)) * mix(1.0, 0.86, smoothstep(0.1, 0.6, r));
}`);
  };
  m.customProgramCacheKey = () => "rim blur";
  return m;
}

/** what a rig's wheel looks like from the side: how far out its rim's face is (m, from its middle), and its colour (linear) */
export interface RimLook { out: number; r: number; g: number; b: number }
const looks = new WeakMap<THREE.Object3D, RimLook>();

/** A near model's wheel, looked at once: its outermost face within the rim, and its mean colour there. `radius`: the tyre's. */
export function rimLook(source: THREE.Object3D, radius: number): RimLook {
  const had = looks.get(source);
  if (had) return had;
  let out = 0, r = 0, g = 0, b = 0, w = 0;
  const v = new THREE.Vector3(), inv = new THREE.Matrix4(), m4 = new THREE.Matrix4();
  source.updateWorldMatrix(true, true);
  inv.copy(source.matrixWorld).invert();
  source.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    m4.multiplyMatrices(inv, mesh.matrixWorld);
    const p = mesh.geometry.getAttribute("position"), n = mesh.geometry.getAttribute("normal"), col = mesh.geometry.getAttribute("color"), mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material], I = mesh.geometry.index;
    for (const gr of mesh.geometry.groups.length ? mesh.geometry.groups : [{ start: 0, count: I ? I.count : p.count, materialIndex: 0 }]) {
      const mat = mats[gr.materialIndex ?? 0] as THREE.MeshStandardMaterial;
      // (what its texture has isn't known here: a middling grey of its tint)
      const k = mat.map ? 0.45 : 1;
      for (let i = gr.start; i < gr.start + gr.count; i += 3) {
        const j = I ? I.getX(i) : i;
        v.fromBufferAttribute(p, j).applyMatrix4(m4);
        if (Math.hypot(v.y, v.z) > radius * 0.58) continue;
        out = Math.max(out, v.x);
        if (n && n.getX(j) < 0.4) continue;
        r += mat.color.r * k * (col ? col.getX(j) : 1); g += mat.color.g * k * (col ? col.getY(j) : 1); b += mat.color.b * k * (col ? col.getZ(j) : 1); w++;
      }
    }
  });
  const look = w ? { out, r: r / w, g: g / w, b: b / w } : { out, r: 0.2, g: 0.2, b: 0.2 };
  looks.set(source, look);
  return look;
}

export class RimBlur {
  private mesh: THREE.InstancedMesh | null = null;
  private blur: THREE.InstancedBufferAttribute | null = null;
  private n = 0;

  constructor(private readonly parent: THREE.Object3D, readonly max = 48) {}

  get count(): number { return this.n; }

  begin(): void { this.n = 0; }

  /** One wheel: its middle, its axle pointing out of the car (unit), how far out its rim's face is and the tyre's radius (m), how blurred it is (0 … 1), its colour (linear). */
  add(x: number, y: number, z: number, ax: number, ay: number, az: number, out: number, radius: number, blur: number, r: number, g: number, b: number): void {
    if (blur < 0.03 || this.n >= this.max) return;
    const mesh = this.mesh ??= this.make(), i = this.n++, a = mesh.instanceMatrix.array, o = i * 16, k = radius * RIM;
    _z.set(ax, ay, az);
    _x.set(-az, 0, ax).normalize();
    _y.crossVectors(_z, _x);
    a[o] = _x.x * k; a[o + 1] = _x.y * k; a[o + 2] = _x.z * k; a[o + 3] = 0;
    a[o + 4] = _y.x * k; a[o + 5] = _y.y * k; a[o + 6] = _y.z * k; a[o + 7] = 0;
    a[o + 8] = ax; a[o + 9] = ay; a[o + 10] = az; a[o + 11] = 0;
    const d = out + 0.004;
    a[o + 12] = x + ax * d; a[o + 13] = y + ay * d; a[o + 14] = z + az * d; a[o + 15] = 1;
    this.blur!.array[i] = Math.min(1, blur);
    mesh.setColorAt(i, _c.setRGB(r, g, b));
  }

  end(): void {
    const mesh = this.mesh;
    if (!mesh) return;
    mesh.count = this.n;
    mesh.visible = this.n > 0;
    if (!this.n) return;
    mesh.instanceMatrix.needsUpdate = true;
    this.blur!.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  private make(): THREE.InstancedMesh {
    const g = new THREE.CircleGeometry(1, 28);
    this.blur = new THREE.InstancedBufferAttribute(new Float32Array(this.max), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("aBlur", this.blur);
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
