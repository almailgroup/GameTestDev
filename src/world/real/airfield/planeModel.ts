import * as THREE from "three";
import { lit } from "../../env/shared";
import { fetchRetry } from "../fetchRetry";
import type { Airline } from "./ops";

/**
 * The airliner itself (public/assets/planes/dc10.bin, made by tools/build-planes.mjs from "DC-10-30 FedEx"
 * by mudkipz321, CC BY 4.0): three levels of detail, one part of each painted by an airline's picture and
 * the rest by its own colours; every corner tied to one bone, so gear, flaps, fans and tail move without
 * another draw. The file's own frame: nose +z, left wing +x, wheels at y 0.
 */
interface BoneInfo { name: "plane" | "gear" | "fan" | "flap" | "elevator" | "rudder"; side?: number; point?: number[]; axis?: number[] }
interface Header { bones: BoneInfo[]; poses: number; scale: number; lods: { verts: number; index: number; ranges: [number, number, number][] }[]; nose: number[]; main: number[] }
export interface PlaneModel {
  bones: BoneInfo[];
  /** the gear's bones' places and turns at each of `poses` steps from up to down: [bone][step] × 7 */
  pose: Float32Array; poses: number;
  /** each level with its gear, and without it (a part's triangles that are the gear's come last) */
  lods: { full: THREE.BufferGeometry; clean: THREE.BufferGeometry }[];
  /** where its lamps go: wing tips, tail, top and bottom of the body */
  lamps: { left: THREE.Vector3; right: THREE.Vector3; tail: THREE.Vector3; top: THREE.Vector3; belly: THREE.Vector3 };
  /** the soft shadow it throws from straight above (alpha), over SHADE m square */
  shade: THREE.DataTexture;
  main: number;
}
export const SHADE = 72, MAGIC = 0x504c4e31;

export function decodePlane(bytes: ArrayBuffer): PlaneModel {
  const [magic, text] = new Uint32Array(bytes, 0, 2);
  if (magic !== MAGIC) throw new Error("not a plane");
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 8, text))) as Header;
  let o = 8 + text!;
  const take = <T>(make: new (b: ArrayBuffer, o: number, n: number) => T, n: number, size: number): T => { const a = new make(bytes, o, n); o += Math.ceil(n * size / 4) * 4; return a; };
  const gears = head.bones.filter(b => b.name === "gear").length, pose = take(Float32Array, gears * head.poses * 7, 4);
  const sphere = new THREE.Sphere(new THREE.Vector3(0, 6, 0), 36), k = 32767 * head.scale;
  const lods = head.lods.map(l => {
    const n = l.verts, pos = take(Int16Array, n * 4, 2), nor = take(Int8Array, n * 4, 1), uv = take(Uint16Array, n * 2, 2), col = take(Uint8Array, n * 4, 1), surf = take(Uint8Array, n * 4, 1);
    const index = n > 65535 ? take(Uint32Array, l.index, 4) : take(Uint16Array, l.index, 2), skin = new Uint8Array(n * 4), one = new Uint8Array(n * 4);
    // (the file's tenths of a millimetre are kept as they are: a corner's place is a fraction of ±k m, scaled up by the mesh)
    const p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { skin[i * 4] = surf[i * 4 + 3]!; one[i * 4] = 255; for (let q = 0; q < 3; q++) p[i * 3 + q] = pos[i * 4 + q]! / 32767 * k; }
    const make = (clean: boolean) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", P); g.setAttribute("normal", N); g.setAttribute("uv", U); g.setAttribute("color", C); g.setAttribute("aSurf", S); g.setAttribute("skinIndex", B); g.setAttribute("skinWeight", W);
      g.setIndex(I); l.ranges.forEach(([from, all, bare], m) => g.addGroup(from, clean ? bare : all, m)); g.boundingSphere = sphere;
      return g;
    };
    const P = new THREE.BufferAttribute(p, 3), N = new THREE.BufferAttribute(nor, 4, true), U = new THREE.BufferAttribute(uv, 2, true), C = new THREE.BufferAttribute(col, 4, true), S = new THREE.BufferAttribute(surf, 4, true), B = new THREE.BufferAttribute(skin, 4), W = new THREE.BufferAttribute(one, 4, true), I = new THREE.BufferAttribute(index, 1);
    return { full: make(false), clean: make(true) };
  });
  // the lamps' places, off the finest level's fixed parts; and the shadow, off the coarsest
  const g = lods.at(-1)!.clean, P = lods[0]!.clean.getAttribute("position"), S = lods[0]!.clean.getAttribute("aSurf"), v = new THREE.Vector3(), lamps = { left: new THREE.Vector3(-99, 0, 0), right: new THREE.Vector3(99, 0, 0), tail: new THREE.Vector3(0, 0, 99), top: new THREE.Vector3(0, -99, 2), belly: new THREE.Vector3(0, 99, 2) };
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i);
    if (v.x > lamps.left.x) lamps.left.copy(v); if (v.x < lamps.right.x) lamps.right.copy(v); if (v.z < lamps.tail.z) lamps.tail.copy(v);
    if (Math.round(S.getW(i) * 255) === 0 && Math.abs(v.x + 0.25) < 0.9 && v.z > -8 && v.z < 13) { if (v.y > lamps.top.y) lamps.top.set(v.x, v.y + 0.12, v.z); if (v.y < lamps.belly.y && v.y > 2) lamps.belly.set(v.x, v.y - 0.12, v.z); }
  }
  return { bones: head.bones, pose, poses: head.poses, lods, lamps, shade: shadow(g), main: head.main[0]! };
}

/** its outline from above, filled and blurred */
function shadow(g: THREE.BufferGeometry): THREE.DataTexture {
  const N = 128, P = g.getAttribute("position"), I = g.getIndex()!, a = new Float32Array(N * N), at = (i: number): [number, number] => [(P.getX(i) / SHADE + 0.5) * N, (P.getZ(i) / SHADE + 0.5) * N];
  for (const r of g.groups) for (let t = r.start; t < r.start + r.count; t += 3) {
    const [ax, ay] = at(I.getX(t)), [bx, by] = at(I.getX(t + 1)), [cx, cy] = at(I.getX(t + 2)), d = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (Math.abs(d) < 1e-6) continue;
    for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))); y <= Math.min(N - 1, Math.max(ay, by, cy)); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx))); x <= Math.min(N - 1, Math.max(ax, bx, cx)); x++) {
      const u = ((x + 0.5 - ax) * (cy - ay) - (y + 0.5 - ay) * (cx - ax)) / d, w = ((bx - ax) * (y + 0.5 - ay) - (by - ay) * (x + 0.5 - ax)) / d;
      if (u >= 0 && w >= 0 && u + w <= 1) a[y * N + x] = 1;
    }
  }
  const b = new Float32Array(N * N);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0; for (let q = -1; q <= 1; q++) s += a[y * N + Math.min(N - 1, Math.max(0, x + q))]!; b[y * N + x] = s / 3; }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0; for (let q = -1; q <= 1; q++) s += b[Math.min(N - 1, Math.max(0, y + q)) * N + x]!; a[y * N + x] = s / 3; }
  }
  const px = new Uint8Array(N * N * 4); for (let i = 0; i < N * N; i++) px[i * 4 + 3] = Math.round(a[i]! * 255);
  const t = new THREE.DataTexture(px, N, N); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

const url = (base: string | undefined, f: string) => `${base ?? import.meta.env.BASE_URL}assets/planes/${f}`;
export async function loadPlane(base?: string): Promise<PlaneModel> { return decodePlane(await (await fetchRetry(url(base, "dc10.bin"))).arrayBuffer()); }
export function loadPaint(airline: Airline, near: boolean, base?: string): Promise<THREE.Texture> {
  return new THREE.TextureLoader().loadAsync(url(base, `${airline}${near ? "" : "-far"}.webp`)).then(t => { t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = near ? 8 : 4; t.needsUpdate = true; return t; });
}

/** a plane's gloss and metal, corner by corner; the sky in it; and (painted by an airline) its windows and its tail lit at night */
function finish<T extends THREE.MeshStandardMaterial>(m: T, windows: boolean): T {
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 aSurf; varying vec2 vSurf;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvSurf = aSurf.xy;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vSurf;")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = clamp(vSurf.x, 0.12, 1.0);")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = vSurf.y * 0.35;")
      .replace("#include <emissivemap_fragment>", windows ? /* glsl */ `#include <emissivemap_fragment>
        {
          // (the picture's own layout, in its pixels: the left side, under it the right the other way about)
          vec2 px = vMapUv * 2048.0;
          if (px.y < 1380.0) {
            bool right = px.y >= 690.0; vec2 q = vec2(right ? 2048.0 - px.x : px.x, right ? px.y - 690.0 : px.y), wide = fwidth(px);
            float n = floor((q.x - 226.0) / 18.5 + 0.5), dx = abs(q.x - 226.0 - n * 18.5), row = 1.0 - smoothstep(6.2, 6.8 + wide.y, abs(q.y - 449.0));
            float one = (1.0 - smoothstep(4.0, 4.4 + wide.x, dx)), many = 0.48, dark = 1.0 - smoothstep(0.05, 0.16, max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)));
            float far = smoothstep(4.0, 12.0, wide.x), on = step(0.22, fract(sin(n * 12.9898 + (right ? 7.0 : 0.0)) * 43758.5453));
            if (n > -0.5 && n < 69.5) totalEmissiveRadiance += vec3(1.0, 0.84, 0.6) * uEnvNight * row * mix(one * on * dark, many * 0.36 * step(0.02, dark + far), far) * 1.1;
            // the fin, lit from the tailplane so its airline's seen
            totalEmissiveRadiance += diffuseColor.rgb * uEnvNight * 0.34 * smoothstep(1560.0, 1700.0, q.x) * (1.0 - smoothstep(180.0, 420.0, q.y));
          }
          totalEmissiveRadiance += diffuseColor.rgb * uEnvNight * 0.035;
        }` : "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uEnvNight * 0.03;")
      .replace("#include <aomap_fragment>", /* glsl */ `#include <aomap_fragment>
        {
          vec3 vd = normalize(vViewPosition), rr = inverseTransformDirection(reflect(-vd, normal), viewMatrix);
          float f = pow(1.0 - clamp(dot(normal, vd), 0.0, 1.0), 5.0), g = (1.0 - vSurf.x) * (1.0 - vSurf.x);
          vec3 sky = envMirror(rr);
          reflectedLight.indirectSpecular += sky * mix(vec3(0.04 + 0.55 * f), diffuseColor.rgb * 0.85, vSurf.y) * g;
        }`);
  };
  m.customProgramCacheKey = () => `plane-${windows}`;
  return lit(m);
}
export const paintOf = (map: THREE.Texture): THREE.MeshStandardMaterial => finish(new THREE.MeshStandardMaterial({ map }), true);
export const bareOf = (): THREE.MeshStandardMaterial => finish(new THREE.MeshStandardMaterial({ vertexColors: true }), false);

const T = new THREE.Vector3(), R = new THREE.Quaternion(), T2 = new THREE.Vector3(), R2 = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1), M = new THREE.Matrix4(), A = new THREE.Vector3();
/** One plane's moving parts: its bones, put where its gear, flaps, fans, elevators and rudder are. */
export class Rig {
  readonly skeleton: THREE.Skeleton;
  private gear = -1;
  private flaps = -1;
  private spin = 0;
  constructor(private readonly model: PlaneModel) {
    const bones = model.bones.map(() => { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; return b; });
    this.skeleton = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()));
  }
  private hinge(i: number, angle: number, back = 0, down = 0): void {
    const b = this.model.bones[i]!, m = this.skeleton.bones[i]!.matrixWorld;
    T.fromArray(b.point!); m.makeTranslation(T.x, T.y - down, T.z - back).multiply(M.makeRotationAxis(A.fromArray(b.axis!), angle)).multiply(M.makeTranslation(-T.x, -T.y, -T.z));
  }
  /** gear 0 up … 1 down; flaps 0 … 1; how fast the fans turn (rad/s); elevator and rudder −1 … 1 */
  set(dt: number, gear: number, flaps: number, fan: number, elevator: number, rudder: number): void {
    const { bones, pose, poses } = this.model;
    if (gear !== this.gear) {
      this.gear = gear;
      const at = gear * (poses - 1), k = Math.min(poses - 2, Math.floor(at)), f = at - k;
      let g = 0;
      for (let i = 0; i < bones.length; i++) if (bones[i]!.name === "gear") {
        const o = (g++ * poses + k) * 7; T.fromArray(pose, o); R.fromArray(pose, o + 3); T2.fromArray(pose, o + 7); R2.fromArray(pose, o + 10);
        this.skeleton.bones[i]!.matrixWorld.compose(T.lerp(T2, f), R.slerp(R2, f), ONE);
      }
    }
    this.spin = (this.spin + fan * dt) % (Math.PI * 2);
    for (let i = 0; i < bones.length; i++) {
      const b = bones[i]!;
      if (b.name === "fan") this.hinge(i, this.spin);
      else if (b.name === "flap") { if (flaps !== this.flaps) this.hinge(i, -flaps * 0.62, flaps * 0.55, flaps * 0.12); }
      else if (b.name === "elevator") this.hinge(i, elevator * 0.35);
      else if (b.name === "rudder") this.hinge(i, rudder * 0.35);
    }
    this.flaps = flaps;
  }
}
