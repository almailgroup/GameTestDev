/**
 * The firing range, drawn (range.ts says where all of it is): the painted circles and the tracks laid on the desert, the old lorries,
 * carriers and tanks, the containers, the cloth panels and the bank behind them, the watching tower, and the fence round it all with
 * its warnings. Made as you come within nine kilometres, let go of nothing after, and not drawn from the city.
 *
 * What's shot at is instanced, a mesh a kind. The weapons find a thing by its id in range.ts's TARGETS:
 *   scorch(id, k)      black it (0 its own … 1 burnt out); it keeps it till the next call
 *   shift(id, …)       knock it: up, over, round, from where it stands; no numbers: back where it was
 *   place(id)          where its foot is, in the world
 */
import * as THREE from "three";
import { lit } from "../../env/shared";
import { Kit, rng, type KitSolid } from "../../kit/Kit";
import { roadTextures } from "../../kuwait/roadLook";
import type { PhysicsLike } from "../physicsStream";
import { BANK, OUTLINE, RANGE, RINGS, TARGETS, TOWER, TRACKS, type Target, type TargetKind } from "./range";

type Shot = Exclude<TargetKind, "circle">;
const PI = Math.PI, LOAD = 9000, SEEN = 11000, FENCE_SEEN = 1100, SMALL_SEEN = 5200;
const RUST = "#7a4a2c", OLD = "#6d6a4c", SAND = "#a08a62", DARK = "#2b2622";

/** what each is, about its own middle: the ground at 0, its front +z */
const MAKE: Record<Shot, (k: Kit) => void> = {
  tank: k => {
    // the hull: its nose and tail sloped
    const W = 1.05, prof: [number, number][] = [[-3.1, 0.75], [-3.0, 1.35], [2.0, 1.4], [3.2, 0.95], [2.7, 0.45], [-2.8, 0.45]];
    for (let i = 0; i < prof.length; i++) { const [a, b] = prof[i]!, [c, d] = prof[(i + 1) % prof.length]!; k.quad([-W, b, a], [W, b, a], [W, d, c], [-W, d, c], i === 4 ? DARK : OLD, { both: true }); }
    for (const s of [-1, 1]) {
      for (let i = 1; i < prof.length - 1; i++) k.tri([s * W, prof[0]![1], prof[0]![0]], [s * W, prof[i]![1], prof[i]![0]], [s * W, prof[i + 1]![1], prof[i + 1]![0]], RUST, { both: true });
      // the running gear: what's left of the tracks over wheels, a skirt bent off
      const loop: [number, number][] = [[-2.9, 0.12], [2.5, 0.12], [3.15, 0.55], [2.9, 0.98], [-2.9, 0.98], [-3.25, 0.55]];
      loop.forEach(([z, y], i) => { const [z1, y1] = loop[(i + 1) % loop.length]!; if (s > 0 && i === 3) return; k.beam(s * 1.36, y, z, s * 1.36, y1, z1, 0.09, "#3a2f26", { tall: 0.56 }); });
      for (let i = 0; i < 6; i++) if (s < 0 || i !== 2) { k.cyl(s * 1.36 - 0.2, 0.46, -2.25 + i * 0.86, 0.36, 0.4, i % 2 ? RUST : "#5d5540", { seg: 10, axis: "x" }); k.cyl(s * (1.36 + 0.21) - 0.02, 0.46, -2.25 + i * 0.86, 0.13, 0.06, DARK, { seg: 6, axis: "x" }); }
      k.box(s * 1.36, 1.12, -0.7, 0.62, 0.05, 4.4, OLD); k.box(s * 1.66, 0.78, -1.6, 0.03, 0.36, 1.5, RUST, { yaw: s * 0.06 });
    }
    // the turret, turned aside, its gun fallen; the hatch open, the engine's covers gone
    k.place(0, 1.4, 0.1, 0.55, () => {
      k.cyl(0, 0, 0, 1.24, 0.34, OLD, { seg: 12, top: 1.18 }); k.cyl(0, 0.34, 0, 1.18, 0.4, OLD, { seg: 12, top: 0.68 }); k.box(0, 0.12, 1.05, 0.7, 0.42, 0.5, RUST);
      k.beam(0, 0.34, 1.2, 0, 0.02, 4.4, 0.15, RUST); k.beam(0, 0.17, 2.7, 0, 0.09, 3.2, 0.22, OLD); k.cyl(0.38, 0.72, -0.2, 0.32, 0.06, DARK, { seg: 10 }); k.place(0.38, 0.76, -0.56, 0, () => k.box(0, 0, 0, 0.62, 0.62, 0.05, RUST)); k.box(-0.5, 0.62, -0.5, 0.3, 0.25, 0.4, OLD);
    });
    k.box(0, 1.37, -2.2, 1.5, 0.05, 1.1, DARK); for (const x of [-0.5, 0, 0.5]) k.box(x, 1.4, -2.2, 0.06, 0.04, 1.1, RUST);
  },
  carrier: k => {
    const W = 1.35, prof: [number, number][] = [[-2.8, 0.7], [-2.75, 1.85], [1.0, 1.95], [2.8, 1.1], [2.5, 0.6]];
    for (let i = 0; i < prof.length; i++) { const [a, b] = prof[i]!, [c, d] = prof[(i + 1) % prof.length]!; k.quad([-W * (b > 1.5 ? 0.82 : 1), b, a], [W * (b > 1.5 ? 0.82 : 1), b, a], [W * (d > 1.5 ? 0.82 : 1), d, c], [-W * (d > 1.5 ? 0.82 : 1), d, c], i === 4 ? DARK : SAND, { both: true }); }
    for (const s of [-1, 1]) {
      const at = ([z, y]: [number, number]): [number, number, number] => [s * W * (y > 1.5 ? 0.82 : 1), y, z];
      for (let i = 1; i < prof.length - 1; i++) k.tri(at(prof[0]!), at(prof[i]!), at(prof[i + 1]!), i === 2 ? SAND : "#8d7350", { both: true });
      for (let i = 0; i < 4; i++) { const down = s > 0 && i === 1; k.cyl(s * 1.22 - 0.18, down ? 0.3 : 0.48, -2.0 + i * 1.32, down ? 0.3 : 0.48, 0.36, down ? RUST : "#25211e", { seg: 11, axis: "x" }); k.cyl(s * 1.4 - 0.02, down ? 0.3 : 0.48, -2.0 + i * 1.32, 0.2, 0.05, RUST, { seg: 7, axis: "x" }); }
      k.box(s * 0.72, 1.9, -1.4, 0.7, 0.06, 1.1, DARK); k.box(s * 1.18, 1.3, 0.2, 0.06, 0.5, 0.7, DARK);
    }
    k.cyl(0.1, 1.95, 0.1, 0.5, 0.32, OLD, { seg: 9, top: 0.4 }); k.beam(0.1, 2.1, 0.4, 0.35, 1.95, 1.9, 0.07, RUST);
  },
  lorry: k => {
    k.box(0, 0.72, -0.5, 0.9, 0.22, 6.6, RUST); // (the frame)
    // the cab: posts, roof, no glass left in it; a bonnet, half off
    k.box(0, 0.94, 1.5, 2.3, 0.75, 1.5, OLD); k.box(0, 2.5, 1.45, 2.2, 0.08, 1.45, OLD); for (const s of [-1, 1]) for (const z of [0.8, 2.15]) k.beam(s * 1.08, 1.65, z, s * 1.04, 2.52, z - 0.05, 0.09, RUST);
    k.box(0, 1.68, 0.78, 2.2, 0.82, 0.05, RUST); k.box(0, 0.8, 2.85, 1.9, 0.82, 1.25, SAND); k.box(0, 0.86, 3.5, 1.5, 0.6, 0.04, DARK); for (const s of [-1, 1]) { k.box(s * 0.98, 0.9, 2.95, 0.36, 0.2, 1.1, OLD); k.cyl(s * 0.72, 1.24, 3.5, 0.13, 0.05, DARK, { seg: 8, axis: "z" }); }
    k.box(0, 0.6, 3.66, 2.3, 0.22, 0.16, RUST); k.box(-0.45, 1.36, 1.3, 0.5, 0.5, 0.12, DARK);
    // the bed, its sides, the hoops bare
    k.box(0, 1.02, -1.85, 2.4, 0.1, 4.2, "#6b5236"); k.box(-1.18, 1.12, -1.85, 0.05, 0.55, 4.2, OLD); k.place(1.22, 0.62, -1.85, 0, () => k.box(0, 0, 0, 0.05, 0.5, 4.0, RUST)); k.box(0, 1.12, 0.22, 2.4, 0.7, 0.05, OLD);
    for (const z of [-3.7, -2.3, -0.9]) { for (const s of [-1, 1]) k.beam(s * 1.16, 1.1, z, s * 1.12, 2.55, z, 0.05, RUST); k.beam(-1.12, 2.55, z, 0, 2.86, z, 0.05, RUST); if (z < -1) k.beam(0, 2.86, z, 1.12, 2.55, z, 0.05, RUST); }
    for (const [z, two] of [[2.75, 0], [-1.7, 1], [-3.0, 1]] as const) for (const s of [-1, 1]) { const flat = z > 0 && s < 0; k.cyl(s * 1.0 - (two ? 0.25 : 0.15), flat ? 0.36 : 0.5, z, flat ? 0.36 : 0.5, two ? 0.5 : 0.3, flat ? RUST : "#24211f", { seg: 11, axis: "x" }); k.cyl(s * (two ? 1.25 : 1.15) - 0.02, flat ? 0.36 : 0.5, z, 0.22, 0.05, RUST, { seg: 7, axis: "x" }); }
  },
  container: k => {
    const W = 1.22, H = 2.59, L = 3.03, C = "#8b8f8c";
    k.box(0, 0.12, 0, W * 2 - 0.1, 0.06, L * 2 - 0.1, DARK); k.box(0, H - 0.1, 0, W * 2 - 0.06, 0.06, L * 2 - 0.06, C);
    // ribs all along the sides and the back
    for (const s of [-1, 1]) { const n = 20; for (let i = 0; i < n; i++) { const z0 = -L + 0.1 + i * (2 * L - 0.2) / n, z1 = z0 + (2 * L - 0.2) / n, x0 = s * (W - (i % 2 ? 0.05 : 0)), x1 = s * (W - (i % 2 ? 0 : 0.05)); k.quad([x0, 0.15, z0], [x1, 0.15, z1], [x1, H - 0.08, z1], [x0, H - 0.08, z0], C, { both: true }); } }
    k.box(0, 0.15, -L + 0.05, 2 * W - 0.1, H - 0.25, 0.05, C); for (const s of [-1, 1]) { k.box(s * 0.58, 0.15, L - 0.05, 1.12, H - 0.25, 0.06, C); for (const q of [0.3, 0.8]) k.cyl(s * q, 0.2, L + 0.02, 0.025, H - 0.4, "#5c5f5d", { seg: 5 }); }
    for (const x of [-W + 0.06, W - 0.06]) { for (const z of [-L + 0.06, L - 0.06]) k.box(x, 0, z, 0.14, H, 0.14, "#6c706d"); for (const y of [0, H - 0.14]) k.box(x, y, 0, 0.12, 0.14, 2 * L, "#6c706d"); } for (const z of [-L + 0.06, L - 0.06]) for (const y of [0, H - 0.14]) k.box(0, y, z, 2 * W, 0.14, 0.12, "#6c706d");
  },
  panel: k => {
    // orange cloth with a white cross, laced between two poles, bellied by the wind; seen from either side
    const N = 6, at = (i: number, j: number): [number, number, number] => { const x = -2.8 + 5.6 * i / N, y = 0.55 + 5.2 * j / N; return [x, y - 0.12 * Math.sin(i / N * PI) * (j / N), 0.34 * Math.sin(i / N * PI) * Math.sin((0.25 + 0.6 * j / N) * PI)]; };
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) k.quad(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), i === 2 || i === 3 || j === 2 || j === 3 ? "#e9e4d6" : "#d8571f", { both: true });
    for (const s of [-1, 1]) { k.cyl(s * 3, -0.3, 0, 0.07, 6.4, "#6f6a5c", { seg: 7 }); k.beam(s * 3, 5.6, 0, s * 3.4, 0, -2.2, 0.03, "#4d4a42"); k.beam(s * 3, 5.6, 0, s * 3.4, 0, 2.2, 0.03, "#4d4a42"); for (let j = 0; j < 5; j++) k.beam(s * 2.8, 0.6 + j * 1.28, 0, s * 3, 0.7 + j * 1.28, 0, 0.02, "#ddd6c4"); }
  },
};
/** each kind's colours, by its number (what was there of its paint) */
const SHADE = [[1, 1, 1], [0.88, 0.9, 0.86], [1.08, 0.98, 0.86], [0.92, 0.84, 0.76]] as const, BOXES = [[0.55, 0.32, 0.22], [0.32, 0.42, 0.48], [0.74, 0.68, 0.5], [0.42, 0.44, 0.34]] as const;

/** rust, sand and holes over their own colours */
function wreckMaterial(): THREE.MeshStandardMaterial {
  const m = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.05 })), t = roadTextures(), before = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r); sh.uniforms.uRgPack = { value: t.pack };
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vRg; varying vec3 vRgN; varying float vRgI;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRg = position; vRgN = normal; vRgI = 0.0;\n#ifdef USE_INSTANCING\nvRgI = fract(instanceMatrix[3][0] * 0.137 + instanceMatrix[3][2] * 0.071);\n#endif");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D uRgPack; varying vec3 vRg; varying vec3 vRgN; varying float vRgI;")
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
        {
          vec3 n = abs(normalize(vRgN)); vec2 q = n.y > 0.7 ? vRg.xz : n.x > n.z ? vRg.zy : vRg.xy; q += vRgI * 7.0;
          float a = texture2D(uRgPack, q * 0.11).b, b = texture2D(uRgPack, q * 0.47 + 0.3).b, run = texture2D(uRgPack, vec2(q.x * 0.5, q.y * 0.05)).b;
          float px = max(fwidth(q.x), fwidth(q.y)), rust = smoothstep(0.42, 0.62, a * 0.55 + b * 0.3 + run * 0.2), white = step(0.6, min(diffuseColor.r, diffuseColor.b));
          vec3 col = diffuseColor.rgb;
          col = mix(col, vec3(0.17, 0.075, 0.035) * (0.6 + 1.0 * b), rust * 0.75 * (1.0 - 0.7 * white));
          col = mix(col, vec3(0.46, 0.35, 0.22), smoothstep(0.45, 0.95, normalize(vRgN).y) * smoothstep(0.38, 0.6, a) * 0.7);
          col = mix(col, vec3(0.46, 0.35, 0.22), (1.0 - smoothstep(0.0, 0.7, vRg.y)) * 0.55);
          // (shot through: dark round holes, the paint gone round each)
          vec2 c = q / 0.55, id = floor(c); vec2 h = fract(sin(vec2(dot(id, vec2(127.1, 311.7)), dot(id, vec2(269.5, 183.3)))) * 43758.5453); float d = length((fract(c) - 0.25 - 0.5 * h) * 0.55), on = step(0.72, fract(h.x * 13.7 + vRgI)) * (1.0 - smoothstep(0.02, 0.08, px));
          col = mix(col, vec3(0.2, 0.09, 0.045), on * (1.0 - smoothstep(0.035, 0.08, d))); col *= 1.0 - 0.92 * on * (1.0 - smoothstep(0.022, 0.034, d));
          diffuseColor.rgb = col;
        }`);
  };
  m.customProgramCacheKey = () => `${key.call(m)}|range-wreck`;
  return m;
}
/** what's laid on the sand: paint in rings (1), the worn tracks (0) */
function layMaterial(): THREE.MeshStandardMaterial {
  const m = lit(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, transparent: true, depthWrite: false })), t = roadTextures(), before = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r); sh.uniforms.uRgPack = { value: t.pack };
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 aLay; varying vec3 vLay; varying vec2 vLq;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvLay = aLay; vLq = position.xz;")
      .replace("#include <project_vertex>", "#include <project_vertex>\ngl_Position.z += 2.6 * (projectionMatrix[3][2] * 0.004 - 6e-7 * gl_Position.w);");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D uRgPack; varying vec3 vLay; varying vec2 vLq;")
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
        {
          float n = texture2D(uRgPack, vLq * 0.031).b, f = texture2D(uRgPack, vLq * 0.21 + 0.4).b, g = texture2D(uRgPack, vLq * 0.6).r; vec3 col; float a;
          if (vLay.z > 0.5) { col = (vLay.z > 1.5 ? vec3(0.52, 0.075, 0.04) : vec3(0.74, 0.72, 0.66)) * (0.8 + 0.4 * g); a = 0.93 * (1.0 - smoothstep(0.86, 1.0, abs(vLay.x) + 0.25 * (f - 0.5))) * (1.0 - 0.75 * smoothstep(0.5, 0.72, n * 0.6 + f * 0.4)); }
          else { float w = abs(vLay.x), rut = 1.0 - smoothstep(0.12, 0.3, abs(w - 0.52)); col = vec3(0.33, 0.245, 0.145) * (0.8 + 0.45 * g); a = (0.3 * (1.0 - smoothstep(0.6, 1.0, w + 0.4 * (n - 0.5))) + 0.42 * rut) * (0.55 + 0.8 * smoothstep(0.35, 0.6, n)); a *= smoothstep(0.0, 25.0, vLay.y); }
          diffuseColor = vec4(col, clamp(a, 0.0, 0.95));
        }`);
  };
  m.customProgramCacheKey = () => `${key.call(m)}|range-lay`;
  return m;
}

export interface RangeOptions { scene: THREE.Scene; physics: PhysicsLike | null; mobile: boolean; heightAt: (x: number, z: number) => number }

export class RangeGround {
  readonly group = new THREE.Group();
  readonly stats = { ready: false, triangles: 0, ms: 0, worst: 0 };
  private readonly shot = new Map<string, { t: Target; mesh: THREE.InstancedMesh; i: number; foot: THREE.Vector3; base: THREE.Matrix4; tint: THREE.Color }>();
  private readonly fences: { m: THREE.InstancedMesh; x: number; z: number; r: number }[] = [];
  private readonly solids = new Map<string, KitSolid[]>(); private readonly bodies = new Map<string, unknown>();
  private kit: Kit | null = null; private steps: Generator<void, void, unknown> | null = null; private asked = false;

  constructor(private readonly o: RangeOptions) { this.group.name = "firing range"; this.group.visible = false; this.group.matrixAutoUpdate = false; o.scene.add(this.group); }

  /** each frame: where you are, the camera, and what moves and needs what's solid by it */
  update(at: { x: number; z: number }, eye: THREE.Vector3, bodies: readonly { x: number; z: number }[]): void {
    const far = Math.hypot(eye.x - RANGE.x, eye.z - RANGE.z) - RANGE.reach, by = Math.hypot(at.x - RANGE.x, at.z - RANGE.z) - RANGE.reach;
    if (!this.asked && Math.min(far, by) < LOAD) { this.asked = true; this.steps = this.build(); }
    if (this.steps) { const t0 = performance.now(); do { if (this.steps.next().done) { this.steps = null; this.stats.ready = true; break; } } while (performance.now() - t0 < 1.5); const ms = performance.now() - t0; this.stats.ms += ms; this.stats.worst = Math.max(this.stats.worst, ms); }
    this.group.visible = this.asked && far < SEEN; if (!this.group.visible) return;
    for (const f of this.fences) f.m.visible = Math.hypot(f.x - eye.x, f.z - eye.z) - f.r < FENCE_SEEN;
    for (const { mesh, foot } of this.first.values()) mesh.visible = eye.distanceTo(foot) < SMALL_SEEN;
    this.kit?.update(eye);
    if (this.o.physics && by < 300) this.solidsBy(bodies); else if (this.bodies.size) for (const [k, b] of this.bodies) { this.o.physics!.remove(b as never); this.bodies.delete(k); }
  }
  private readonly first = new Map<string, { mesh: THREE.InstancedMesh; foot: THREE.Vector3 }>();

  // ---- for the weapons -------------------------------------------------------------------------------------
  /** where a target's foot is (null: not made yet, or none of that name) */
  place(id: string): THREE.Vector3 | null { return this.shot.get(id)?.foot ?? null; }
  scorch(id: string, k: number): void { const s = this.shot.get(id); if (!s) return; const q = 1 - 0.94 * Math.min(1, Math.max(0, k)); s.mesh.setColorAt(s.i, new THREE.Color(s.tint.r * q, s.tint.g * q, s.tint.b * q)); s.mesh.instanceColor!.needsUpdate = true; }
  /** `up` m, `roll` and `pitch` and `turn` rad, about its foot */
  shift(id: string, o: { up?: number; roll?: number; pitch?: number; turn?: number } = {}): void {
    const s = this.shot.get(id); if (!s) return;
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(o.pitch ?? 0, o.turn ?? 0, o.roll ?? 0)).setPosition(0, o.up ?? 0, 0);
    s.mesh.setMatrixAt(s.i, m.premultiply(s.base)); s.mesh.instanceMatrix.needsUpdate = true;
  }

  // ---- made ------------------------------------------------------------------------------------------------
  private readonly solid = (s: KitSolid): void => { const key = `${Math.floor(s.x / 64)},${Math.floor(s.z / 64)}`; (this.solids.get(key) ?? this.solids.set(key, []).get(key)!).push(s); };
  private *build(): Generator<void, void, unknown> {
    const h = this.o.heightAt, C = new THREE.Vector3(RANGE.x, h(RANGE.x, RANGE.z), RANGE.z);
    // ---- the circles and the tracks ----
    const pos: number[] = [], lay: number[] = [], ix: number[] = []; let n = 0;
    const strip = (pts: readonly (readonly [number, number])[], half: number, kind: number, closed: boolean): void => {
      let s = 0; const N = pts.length;
      for (let i = 0; i < N; i++) {
        const a = pts[closed ? (i + N - 1) % N : Math.max(0, i - 1)]!, b = pts[closed ? (i + 1) % N : Math.min(N - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l, p = pts[i]!;
        if (i) s += Math.hypot(p[0] - pts[i - 1]![0], p[1] - pts[i - 1]![1]);
        for (const e of [-1, 0, 1]) { const x = p[0] + nx * e * half, z = p[1] + nz * e * half; pos.push(x - C.x, h(x, z) + 0.05 - C.y, z - C.z); lay.push(e, s, kind); n++; }
        const o = n - 3, q = closed && i === N - 1 ? n - 3 * N : o + 3;
        if (i < N - 1 || closed) for (const e of [0, 1]) ix.push(o + e, q + e, o + e + 1, o + e + 1, q + e, q + e + 1);
      }
    };
    for (const t of TARGETS) if (t.kind === "circle") {
      RINGS.forEach((r, i) => { const m = Math.max(24, Math.round(r * 1.6)); strip(Array.from({ length: m }, (_, k) => [t.x + Math.sin(k / m * 2 * PI) * r, t.z + Math.cos(k / m * 2 * PI) * r] as const), i === 2 ? 3 : i ? 2.4 : 2, i === 1 ? 2 : 1, true); });
      for (let k = 0; k < 4; k++) { const a = t.yaw + k * PI / 2; strip(Array.from({ length: 13 }, (_, i) => { const r = 24 + i * 4.6; return [t.x + Math.sin(a) * r, t.z + Math.cos(a) * r] as const; }), 1.4, 1, false); }
      yield;
    }
    for (const t of TRACKS) {
      // (rounded off, a point every ten metres)
      const curve = new THREE.CatmullRomCurve3(t.pts.map(p => new THREE.Vector3(p[0], 0, p[1])), false, "centripetal"), m = Math.ceil(curve.getLength() / 10), line: [number, number][] = [];
      for (let i = 0; i <= m; i++) { const p = curve.getPointAt(i / m); line.push([p.x, p.z]); if (i % 40 === 39) yield; }
      strip(line, t.width / 2, 0, false); yield;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("aLay", new THREE.Float32BufferAttribute(lay, 3)); const up = new Int8Array(n * 3); for (let i = 0; i < n; i++) up[i * 3 + 1] = 127; g.setAttribute("normal", new THREE.BufferAttribute(up, 3, true)); g.setIndex(ix); g.computeBoundingSphere();
    // (whichever way round each came out, it's seen from above)
    const mat = layMaterial(); mat.side = THREE.DoubleSide; const ground = new THREE.Mesh(g, mat); ground.name = "firing range: paint"; ground.position.copy(C); ground.renderOrder = 1.6; ground.receiveShadow = true; this.add(ground); this.stats.triangles += ix.length / 3;
    yield;
    // ---- what's shot at ----
    const wreck = wreckMaterial(), r = rng(965), q = new THREE.Quaternion(), tilt = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), N = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    for (const kind of Object.keys(MAKE) as Shot[]) {
      const list = TARGETS.filter(t => t.kind === kind), geo = Kit.geometry(MAKE[kind]), mesh = new THREE.InstancedMesh(geo, wreck, list.length); mesh.name = `firing range: ${kind}`;
      list.forEach((t, i) => {
        // (it lies as the ground does, sunk a little; a container on another, as that one)
        const e = 1.6, y = h(t.x, t.z), foot = new THREE.Vector3(t.x, y - (t.up ? 0 : kind === "panel" ? 0 : 0.07) + (t.up ?? 0), t.z);
        N.set(h(t.x - e, t.z) - h(t.x + e, t.z), 2 * e, h(t.x, t.z - e) - h(t.x, t.z + e)).normalize(); if (kind === "panel") N.copy(Y);
        const base = new THREE.Matrix4().compose(foot, tilt.setFromUnitVectors(Y, N).multiply(q.setFromAxisAngle(Y, t.yaw)), one), s = (kind === "container" ? BOXES : kind === "panel" ? [[1, 1, 1]] as const : SHADE)[Math.floor(r() * (kind === "panel" ? 1 : 4))]!, tint = new THREE.Color(s[0], s[1], s[2]);
        mesh.setMatrixAt(i, base); mesh.setColorAt(i, tint); this.shot.set(t.id, { t, mesh, i, foot, base, tint });
        if (kind !== "panel") this.solid({ x: t.x, z: t.z, w: t.size[0], d: t.size[2], y0: foot.y - 0.3, y1: foot.y + t.size[1], yaw: t.yaw }); else for (const sd of [-1, 1]) this.solid({ x: t.x + Math.cos(t.yaw) * 3 * sd, z: t.z - Math.sin(t.yaw) * 3 * sd, w: 0.2, d: 0.2, y0: foot.y, y1: foot.y + 6, yaw: 0 });
      });
      mesh.computeBoundingSphere(); mesh.castShadow = !this.o.mobile; mesh.receiveShadow = true; this.first.set(kind, { mesh, foot: mesh.boundingSphere!.center.clone() }); this.add(mesh); this.stats.triangles += (geo.index?.count ?? 0) / 3 * list.length;
      yield;
    }
    yield* this.edge(h);
  }

  private *edge(h: (x: number, z: number) => number): Generator<void, void, unknown> {
    // ---- the bank behind the panels, the tower, the warnings on the fence ----
    const kit = new Kit("firing range: edge", this.solid, 600, [RANGE.x, RANGE.z]), r = rng(41);
    kit.place(BANK.x, 0, BANK.z, BANK.yaw, () => {
      const N = 38, prof: [number, number][] = [[-BANK.deep / 2, -0.3], [-5, 0.72], [-1.6, 1], [1.6, 0.98], [4.5, 0.6], [BANK.deep / 2, -0.3]], row = Array.from({ length: N + 1 }, (_, i) => { const x = (i / N - 0.5) * BANK.long, end = Math.min(1, Math.min(i, N - i) / 3), top = BANK.high * end * (0.9 + 0.2 * r()), p = kit.toWorld(x, 0, 0), y = h(p.x, p.z); return prof.map(([z, k]): [number, number, number] => [x, y + (k < 0 ? k : k * top), z * (0.3 + 0.7 * end) + (r() - 0.5) * 0.9]); });
      for (let i = 0; i < N; i++) for (let j = 0; j < prof.length - 1; j++) kit.quad(row[i]![j]!, row[i]![j + 1]!, row[i + 1]![j + 1]!, row[i + 1]![j]!, ["#d3b27a", "#c9a76f", "#d9ba84"][(i + j) % 3]!, { grain: "sand" });
      const p = kit.toWorld(0, 0, 0), y = h(p.x, p.z); kit.solid(0, 0, BANK.long - 8, 9, y - 1, y + BANK.high * 0.85);
    });
    yield;
    const ty = h(TOWER.x, TOWER.z);
    kit.place(TOWER.x, ty, TOWER.z, TOWER.yaw, () => {
      const S = "#7c7b6c", W = "#d9ccaa", H = 9;
      for (const x of [-1, 1]) for (const z of [-1, 1]) { kit.box(x * 1.9, -0.3, z * 1.9, 0.8, 0.6, 0.8, "#aaa28f"); kit.beam(x * 1.9, 0.2, z * 1.9, x * 1.5, H, z * 1.5, 0.2, S); }
      for (let q = 0; q < 3; q++) for (const [a, b] of [[-1, 1], [1, -1]] as const) { const y0 = 0.4 + q * 2.8, y1 = y0 + 2.8, w = (y: number) => 1.9 - 0.4 * y / H; for (const z of [-1, 1]) { kit.beam(a * w(y0), y0, z * w(y0), b * w(y1), y1, z * w(y1), 0.08, S); kit.beam(z * w(y0), y0, a * w(y0), z * w(y1), y1, b * w(y1), 0.08, S); } }
      kit.box(0, H, 0, 5, 0.18, 5, S); for (const s of [-1, 1]) { kit.box(s * 1.7, H + 0.18, 0, 0.1, 1.05, 3.5, W); kit.box(0, H + 0.18, s * 1.7, 3.3, 1.05, 0.1, W); for (const c of [-1, 1]) kit.box(s * 1.7, H + 0.18, c * 1.7, 0.12, 2.4, 0.12, S); }
      for (const s of [-1, 1]) { kit.box(s * 1.7, H + 1.23, 0, 0.04, 1.2, 3.4, "#24343b", { gloss: 0.9 }); kit.box(0, H + 1.23, s * 1.7, 3.4, 1.2, 0.04, "#24343b", { gloss: 0.9 }); } kit.box(0, H + 2.55, 0, 4.4, 0.16, 4.4, S);
      kit.lod(1); for (const s of [-1, 1]) for (const y of [H + 0.7, H + 1.2]) { kit.box(s * 2.45, y, 0, 0.05, 0.05, 4.9, S); kit.box(0, y, s * 2.45, 4.9, 0.05, 0.05, S); } for (const s of [-0.25, 0.25]) kit.beam(s, 0, 2.7, s, H + 1.1, 2.55, 0.05, S); for (let y = 0.35; y < H; y += 0.33) kit.box(0, y, 2.66, 0.5, 0.03, 0.03, S); kit.lod(0);
      kit.solid(0, 0, 4.4, 4.4, 0, H + 2.7);
      // (a hut by it, a mast with its red flag, the board)
      kit.place(9, 0, 1, 0, () => { kit.box(0, -0.2, 0, 6.2, 0.35, 4.2, "#aaa28f"); kit.box(0, 0.15, 0, 5.8, 2.7, 3.8, W); kit.box(0, 2.85, 0, 6.3, 0.14, 4.3, S); kit.box(-1.4, 0.15, 1.91, 0.95, 2.1, 0.05, "#5b6a5a"); kit.box(1.3, 1.15, 1.91, 1.5, 1, 0.05, "#24343b", { gloss: 0.8 }); kit.box(-3.05, 1.6, 0, 0.35, 0.6, 0.85, "#dedbd0"); kit.solid(0, 0, 6, 4, 0, 3); });
      kit.cyl(-6, 0, 0, 0.08, 12, "#c9ccca", { seg: 8, top: 0.05 }); for (let i = 0; i < 6; i++) { const w = (k: number) => 0.22 * Math.sin(k * 1.3) * k / 6; kit.quad([-5.95 + i * 0.42, 10.3, w(i)], [-5.53 + i * 0.42, 10.3, w(i + 1)], [-5.53 + i * 0.42, 11.8, w(i + 1)], [-5.95 + i * 0.42, 11.8, w(i)], "#c3261d", { both: true }); }
      kit.place(-1, 0, 9, 0, () => { for (const s of [-1, 1]) kit.box(s * 2.1, 0, 0, 0.14, 2.9, 0.14, S); kit.sign(0, 1.2, 0.1, 4.6, 1.7, { ar: RANGE.nameAr, en: RANGE.name, style: "plate", bg: "#2f4a34", fg: "#ffffff" }, { double: true }); });
    });
    yield;
    // ---- the fence: posts and three strands, a warning every so often ----
    const LONG = 24, geo = Kit.geometry(k => { for (const x of [-12, -4, 4]) k.box(x, -0.3, 0, 0.09, 1.65, 0.09, "#75664d"); for (const y of [0.45, 0.85, 1.25]) k.box(0, y, 0, LONG, 0.018, 0.018, "#6d6a62"); k.beam(-12, 1.2, 0, -10.8, -0.1, 0, 0.05, "#75664d"); }), m = new THREE.Matrix4(), X = new THREE.Vector3(), Yv = new THREE.Vector3(), Z = new THREE.Vector3(); let since = 0;
    for (let s = 0; s < OUTLINE.length; s++) {
      const a = OUTLINE[s]!, b = OUTLINE[(s + 1) % OUTLINE.length]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), all = Math.round(L / LONG), du = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
      for (let from = 0; from < all; from += 40) {
        const n = Math.min(40, all - from), mesh = new THREE.InstancedMesh(geo, Kit.material(), n);
        for (let i = 0; i < n; i++) {
          const at = (from + i) * L / all, x0 = a[0] + du * at, z0 = a[1] + dz * at, x1 = x0 + du * L / all, z1 = z0 + dz * L / all, y0 = h(x0, z0), y1 = h(x1, z1);
          X.set(x1 - x0, y1 - y0, z1 - z0).divideScalar(LONG); Z.set(-dz, 0, du); m.makeBasis(X, Yv.set(0, 1, 0), Z).setPosition((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); mesh.setMatrixAt(i, m);
          if (++since % 13 === 6) kit.place(x0, y0, z0, Math.atan2(dz, -du), () => { kit.lod(2); kit.sign(0, 0.75, 0.08, 1.15, 0.8, { ar: "خطر · ميدان رماية", en: "DANGER  FIRING RANGE", style: "plate", bg: "#b3261f", fg: "#ffffff" }, { double: true }); kit.lod(0); });
        }
        mesh.name = "firing range: fence"; mesh.computeBoundingSphere(); mesh.receiveShadow = true; this.fences.push({ m: mesh, x: mesh.boundingSphere!.center.x, z: mesh.boundingSphere!.center.z, r: mesh.boundingSphere!.radius }); this.add(mesh); yield;
      }
    }
    yield* kit.finishing(); if (this.o.mobile) kit.group.traverse(q => { q.castShadow = false; });
    this.kit = kit; this.group.add(kit.group); kit.group.updateMatrixWorld(true); this.stats.triangles += kit.triangles;
  }
  private add(o: THREE.Object3D): void { o.updateMatrix(); o.matrixAutoUpdate = false; o.raycast = () => {}; this.group.add(o); o.updateMatrixWorld(true); }
  private solidsBy(bodies: readonly { x: number; z: number }[]): void {
    const want = new Set<string>(); for (const b of bodies) { const i = Math.floor(b.x / 64), j = Math.floor(b.z / 64); for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) want.add(`${i + a},${j + c}`); }
    for (const [key, body] of this.bodies) if (!want.has(key)) { this.o.physics!.remove(body as never); this.bodies.delete(key); }
    for (const key of want) { const s = this.solids.get(key); if (!s || this.bodies.has(key)) continue; this.bodies.set(key, this.o.physics!.addBoxes(s.map(b => ({ size: { x: b.w, y: b.y1 - b.y0, z: b.d }, pos: { x: b.x, y: (b.y0 + b.y1) / 2, z: b.z }, yaw: b.yaw })))); return; }
  }
}
