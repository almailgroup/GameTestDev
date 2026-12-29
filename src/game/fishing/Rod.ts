import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * The rod with its reel, bent by what pulls at its tip (and by its own swing); the line out through its rings to the float or the fish; and
 * the float. The rod's a telescopic one: it goes in a bag, and draws out to its length. As made it lies along +z from the reel's seat, up +y,
 * the crank to its left (+x).
 */
export const ROD = { butt: -0.34, tip: 2.36, crank: new THREE.Vector3(0.034, -0.088, -0.004), arm: 0.052, knob: 0.05 } as const;
const RINGS = [[0.52, 0.017, 0.05], [0.93, 0.012, 0.036], [1.28, 0.009, 0.027], [1.58, 0.0072, 0.02], [1.84, 0.006, 0.015], [2.08, 0.005, 0.012], [ROD.tip, 0.0042, 0.006]] as const;
const STIFF = 0.24, N = 26, clamp = THREE.MathUtils.clamp;
const radius = (z: number): number => (z < 0.25 ? 0.0072 : 0.0072 - 0.0056 * ((z - 0.25) / (ROD.tip - 0.25)) ** 0.85);

function paint(g: THREE.BufferGeometry, hex: string): THREE.BufferGeometry { const c = new THREE.Color(hex), n = g.getAttribute("position").count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute("color", new THREE.BufferAttribute(a, 3)); g.deleteAttribute("uv"); return g.index ? g.toNonIndexed() : g; }
const turned = (prof: readonly (readonly [r: number, z: number])[], hex: string, seg = 10): THREE.BufferGeometry => paint(new THREE.LatheGeometry(prof.map(([r, z]) => new THREE.Vector2(r, z)), seg).rotateX(Math.PI / 2), hex);

function rodGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [], blank: [number, number][] = []; for (let i = 0; i <= N; i++) { const z = -0.06 + (ROD.tip + 0.06) * (i / N); blank.push([radius(z), z]); }
  parts.push(turned(blank.slice(0, 9), "#1c2a33", 8), turned(blank.slice(8), "#26343d", 6));
  // (the butt, the seat with its two bands, the fore grip: cork and black)
  parts.push(turned([[0, ROD.butt], [0.013, ROD.butt], [0.0155, ROD.butt + 0.012], [0.0155, ROD.butt + 0.03], [0.0132, ROD.butt + 0.04], [0.0132, -0.09], [0.0125, -0.078]], "#8a6a45", 12), turned([[0.0128, -0.08], [0.0132, -0.06], [0.0132, 0.06], [0.012, 0.075]], "#17191b", 12), turned([[0.0148, -0.072], [0.0148, -0.055]], "#9aa1a6", 12), turned([[0.0148, 0.05], [0.0148, 0.066]], "#9aa1a6", 12), turned([[0.012, 0.075], [0.0142, 0.09], [0.0135, 0.2], [0.009, 0.235]], "#8a6a45", 12));
  for (const [z, r, drop] of RINGS) {
    parts.push(paint(new THREE.TorusGeometry(r, Math.max(0.0008, r * 0.13), 5, 12).translate(0, -drop - radius(z), z), "#b9bfc4")); const h = drop - r; if (h > 0.004) parts.push(paint(new THREE.CylinderGeometry(0.0011, 0.0014, h, 5).translate(0, -radius(z) - h / 2, z), "#8d9499"));
    parts.push(turned([[radius(z) + 0.0012, z - 0.014], [radius(z) + 0.0016, z], [radius(z) + 0.0012, z + 0.014]], "#a3261f", 7));
  }
  // the reel under the seat: its foot and stem, the body, the spool with its line, the rotor and its wire
  parts.push(paint(new THREE.BoxGeometry(0.012, 0.004, 0.09).translate(0, -0.015, 0), "#2b2f33"), paint(new THREE.BoxGeometry(0.009, 0.06, 0.02).translate(0, -0.044, -0.004), "#2b2f33"), paint(new THREE.SphereGeometry(0.026, 14, 10).scale(0.95, 1, 1.2).translate(0, ROD.crank.y, -0.008), "#2f3539"), paint(new THREE.CylinderGeometry(0.012, 0.014, 0.022, 12).rotateZ(-Math.PI / 2).translate(0.026, ROD.crank.y, ROD.crank.z), "#8f969b"));
  const y = ROD.crank.y, spool: [number, number][] = [[0, 0.02], [0.026, 0.021], [0.027, 0.032], [0.02, 0.034]]; parts.push(turned(spool, "#3d454a", 16).translate(0, y, 0), turned([[0.0212, 0.034], [0.0218, 0.045], [0.0212, 0.056]], "#cfe0cc", 16).translate(0, y, 0), turned([[0.0205, 0.056], [0.0245, 0.058], [0.0245, 0.063], [0.013, 0.067], [0.012, 0.075], [0, 0.076]], "#a9b0b5", 16).translate(0, y, 0), paint(new THREE.TorusGeometry(0.031, 0.0011, 5, 14, Math.PI).rotateY(Math.PI / 2).translate(0, y, 0.044), "#c9ced2"));
  const g = mergeGeometries(parts)!; g.computeVertexNormals(); return g;
}
function crankGeometry(): THREE.BufferGeometry { const a = ROD.arm, g = mergeGeometries([paint(new THREE.CylinderGeometry(0.0052, 0.0052, 0.022, 8).rotateZ(Math.PI / 2).translate(0.009, 0, 0), "#aab1b6"), paint(new THREE.BoxGeometry(0.0055, a, 0.009).translate(0.018, -a / 2, 0), "#aab1b6"), paint(new THREE.CylinderGeometry(0.0125, 0.0105, 0.034, 10).rotateZ(-Math.PI / 2).translate(ROD.knob - 0.006, -a, 0), "#1a1c1e")])!; g.computeVertexNormals(); return g; }
function floatGeometry(): THREE.BufferGeometry { const y = (p: readonly (readonly [number, number])[], hex: string) => turned(p, hex, 12).rotateX(-Math.PI / 2); const g = mergeGeometries([y([[0, -0.075], [0.0035, -0.07], [0.0035, -0.04], [0.012, -0.03], [0.021, -0.006], [0.0225, 0.003]], "#f2efe6"), y([[0.0225, 0.003], [0.0205, 0.014], [0.013, 0.028], [0.0045, 0.036]], "#d8401f"), y([[0.0045, 0.036], [0.003, 0.04], [0.003, 0.085]], "#f0ede2"), y([[0.0036, 0.085], [0.0042, 0.09], [0.0036, 0.108], [0, 0.11]], "#ff6a2a")])!; g.computeVertexNormals(); return g; }

const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), Q = new THREE.Quaternion(), T = new THREE.Vector3(), E = new THREE.Vector3(), SIDE = new THREE.Vector3();
const LINE = 34;
export class Rod {
  readonly root = new THREE.Group(); readonly rod: THREE.Mesh; readonly crank: THREE.Mesh; readonly float: THREE.Mesh; readonly line: THREE.Mesh;
  /** 0 … 1: drawn out to its length */
  out = 0;
  /** the crank's turn, rad */
  turn = 0;
  readonly tip = new THREE.Vector3();
  private readonly made: Float32Array; private readonly madeN: Float32Array;
  /** along the blank: how far it's turned by then, and where it is, square to the pull and along it */
  private readonly ang = new Float32Array(N + 1); private readonly up = new Float32Array(N + 1); private readonly on = new Float32Array(N + 1);
  private readonly pull = new THREE.Vector3(); private readonly rate = new THREE.Vector3(); private readonly wasTip = new THREE.Vector3(); private readonly tipV = new THREE.Vector3(); private started = false; private readonly bent = new THREE.Vector3(9, 9, 9); private bentBy = -1; private bentOut = -1;
  private readonly glow: { value: number } = { value: 0 }; private readonly lineColor = new THREE.Color();
  constructor(scene: THREE.Object3D) {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.15 }), g = rodGeometry(); this.made = (g.getAttribute("position").array as Float32Array).slice(); this.madeN = (g.getAttribute("normal").array as Float32Array).slice(); this.rod = new THREE.Mesh(g, m); this.crank = new THREE.Mesh(crankGeometry(), m); this.crank.position.copy(ROD.crank); this.rod.add(this.crank);
    const fm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }); fm.onBeforeCompile = s => { s.uniforms.uGlow = this.glow; s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying float vTop;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvTop = step(0.084, position.y);"); s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vTop; uniform float uGlow;").replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.32, 0.08) * uGlow * step(0.5, vTop);"); }; this.float = new THREE.Mesh(floatGeometry(), fm);
    const lg = new THREE.BufferGeometry(), idx: number[] = []; lg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(LINE * 6), 3).setUsage(THREE.DynamicDrawUsage)); for (let i = 0; i + 1 < LINE; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); lg.setIndex(idx); this.line = new THREE.Mesh(lg, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false })); this.line.renderOrder = 3;
    for (const o of [this.rod, this.crank, this.float, this.line]) o.frustumCulled = false; this.rod.castShadow = true; this.root.add(this.rod, this.float, this.line); this.root.name = "fishing rod"; scene.add(this.root);
  }
  /** Where a place on it is in the world (`p` of the rod's own frame, on its stiff part). */
  place(p: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 { return out.copy(p).applyQuaternion(this.rod.quaternion).add(this.rod.position); }
  /** the middle of the crank's knob, in the world */
  knob(out: THREE.Vector3): THREE.Vector3 { const a = this.turn; return this.place(A.set(ROD.crank.x + ROD.knob - 0.006, ROD.crank.y - Math.cos(a) * ROD.arm, ROD.crank.z - Math.sin(a) * ROD.arm), out); }
  begin(): void { this.started = false; this.pull.set(0, 0, 0); this.rate.set(0, 0, 0); this.out = 0; }

  /** Held so, with `load` N at its tip toward `to`; `dt` on. */
  hold(at: THREE.Vector3, q: THREE.Quaternion, to: THREE.Vector3, load: number, dt: number): void {
    this.rod.position.copy(at); this.rod.quaternion.copy(q); const reach = this.reach(ROD.tip);
    // what pulls at the tip: the line, the rod's own weight, and its unwillingness to be swung (all through a spring: it springs back and shivers)
    B.set(0, 0, reach).applyQuaternion(q).add(at); if (!this.started) { this.started = true; this.wasTip.copy(B); this.tipV.set(0, 0, 0); this.tip.copy(B); }
    T.subVectors(to, this.tip); const d = T.length(); if (d > 0.01) T.multiplyScalar(load / d); T.y -= 0.35;
    if (dt > 0) { A.subVectors(B, this.wasTip).divideScalar(dt); this.wasTip.copy(B); C.copy(A).sub(this.tipV).divideScalar(Math.max(dt, 1 / 60)); this.tipV.lerp(A, Math.min(1, dt * 30)); C.clampLength(0, 260); T.addScaledVector(C, -0.06 * this.out); const n = Math.max(1, Math.ceil(dt * 240)), h = dt / n; for (let i = 0; i < n; i++) { this.rate.addScaledVector(A.subVectors(T, this.pull), 620 * h).multiplyScalar(Math.exp(-13 * h)); this.pull.addScaledVector(this.rate, h); } this.pull.clampLength(0, 75); }
    this.bend(); this.crank.rotation.x = this.turn;
  }
  /** how far along it lies what's made at `z`, drawn out so far: the butt and the reel are always there, the rest slides out of them */
  private reach(z: number): number { return z <= 0.24 ? z : 0.24 + (z - 0.24) * (0.09 + 0.91 * this.out); }
  private bend(): void {
    // (in its own frame: the way it's pulled over, and how far round toward the pull there is to go)
    const l = A.copy(this.pull).applyQuaternion(Q.copy(this.rod.quaternion).invert()), f = l.length(); if (Math.abs(this.bentBy - f) < 0.004 && this.bentOut === this.out && l.distanceToSquared(this.bent) < 1e-4) { this.tipAt(); return; } this.bent.copy(l); this.bentBy = f; this.bentOut = this.out;
    const side = Math.hypot(l.x, l.y), most = Math.atan2(side, l.z), ex = side > 1e-6 ? l.x / side : 0, ey = side > 1e-6 ? l.y / side : -1; E.set(ex, ey, 0); let y = 0, z = 0.24; this.ang[0] = 0; this.up[0] = 0; this.on[0] = 0.24; const step = (this.reach(ROD.tip) - 0.24) / N;
    for (let i = 1; i <= N; i++) { const s = i / N, soft = 0.12 * s + 0.88 * s * s * (1.35 - 0.35 * s), a = most > 1e-4 ? most * 0.97 * (1 - Math.exp((-f * STIFF * 0.42 * soft * Math.sin(Math.min(most, 1.571)) ** 0.5 * this.out) / most)) : 0, m = (this.ang[i - 1]! + a) / 2; y += Math.sin(m) * step; z += Math.cos(m) * step; this.ang[i] = a; this.up[i] = y; this.on[i] = z; }
    const g = this.rod.geometry, p = g.getAttribute("position") as THREE.BufferAttribute, n = g.getAttribute("normal") as THREE.BufferAttribute, P = p.array as Float32Array, R = n.array as Float32Array, made = this.made, mn = this.madeN;
    for (let i = 0; i < made.length; i += 3) {
      const x0 = made[i]!, y0 = made[i + 1]!, z0 = made[i + 2]!; if (z0 <= 0.24) { continue; } const u = ((z0 - 0.24) / (ROD.tip - 0.24)) * N, k = Math.min(N - 1, u | 0), w = u - k, a = this.ang[k]! + (this.ang[k + 1]! - this.ang[k]!) * w, h = this.up[k]! + (this.up[k + 1]! - this.up[k]!) * w, o = this.on[k]! + (this.on[k + 1]! - this.on[k]!) * w, c = Math.cos(a), s = Math.sin(a);
      const e = x0 * ex + y0 * ey, q = e * (c - 1); P[i] = x0 + q * ex + h * ex; P[i + 1] = y0 + q * ey + h * ey; P[i + 2] = o - e * s; const nx = mn[i]!, ny = mn[i + 1]!, nz = mn[i + 2]!, ne = nx * ex + ny * ey, nq = ne * (c - 1) + nz * s; R[i] = nx + nq * ex; R[i + 1] = ny + nq * ey; R[i + 2] = nz * c - ne * s;
    }
    p.needsUpdate = n.needsUpdate = true; this.tipAt();
  }
  /** a place on the bent blank, `z` as made, `drop` under it */
  private along(z: number, drop: number, out: THREE.Vector3): THREE.Vector3 { const u = clamp((z - 0.24) / (ROD.tip - 0.24), 0, 1) * N, k = Math.min(N - 1, u | 0), w = u - k, a = this.ang[k]! + (this.ang[k + 1]! - this.ang[k]!) * w, h = this.up[k]! + (this.up[k + 1]! - this.up[k]!) * w, o = this.on[k]! + (this.on[k + 1]! - this.on[k]!) * w, e = -drop * E.y, q = e * (Math.cos(a) - 1); return this.place(out.set((h + q) * E.x, -drop + (h + q) * E.y, o - e * Math.sin(a)), out); }
  private tipAt(): void { this.along(ROD.tip, 0.008, this.tip); }

  /** The line: off the reel, through the rings, and out to `end`, `slack` m longer than the straight of it, lying on what's `top` there. */
  draw(end: THREE.Vector3, slack: number, top: ((x: number, z: number) => number) | null, camera: THREE.PerspectiveCamera, tall: number, light: number, strain: number): void {
    const p = this.line.geometry.getAttribute("position") as THREE.BufferAttribute, P = p.array as Float32Array, n0 = RINGS.length + 1, px = (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, tall), eye = camera.position; const sag = this.sag(end, slack); let last = B;
    const point = (i: number, out: THREE.Vector3): THREE.Vector3 => { if (i === 0) return this.place(out.set(0.004, ROD.crank.y + 0.021, 0.046), out); if (i < n0) { const r = RINGS[i - 1]!; return this.along(r[0], r[2] + radius(r[0]), out); } const u = (i - n0 + 1) / (LINE - n0); out.lerpVectors(this.tip, end, u); out.y -= sag * 4 * u * (1 - u); if (top && u < 0.999) out.y = Math.max(out.y, top(out.x, out.z) + 0.012); return out; };
    for (let i = 0; i < LINE; i++) { point(i, A); if (i + 1 < LINE) { point(i + 1, C); T.subVectors(C, A); } else T.subVectors(A, last); SIDE.subVectors(eye, A); const far = SIDE.length(); SIDE.cross(T).normalize().multiplyScalar(Math.max(0.0004, far * px * 0.62)); P[i * 6] = A.x - SIDE.x; P[i * 6 + 1] = A.y - SIDE.y; P[i * 6 + 2] = A.z - SIDE.z; P[i * 6 + 3] = A.x + SIDE.x; P[i * 6 + 4] = A.y + SIDE.y; P[i * 6 + 5] = A.z + SIDE.z; last = B.copy(A); }
    p.needsUpdate = true; const m = this.line.material as THREE.MeshBasicMaterial; m.color.copy(this.lineColor.setRGB(0.86, 0.92, 0.9).multiplyScalar(0.1 + 0.9 * light)); if (strain > 0.01) m.color.lerp(this.lineColor.setRGB(1, 0.24, 0.1).multiplyScalar(0.35 + 0.65 * light), strain * 0.85); m.opacity = 0.62 + 0.3 * strain;
  }
  private sag(end: THREE.Vector3, slack: number): number { return Math.min(3.5, Math.sqrt(Math.max(0, 0.375 * this.tip.distanceTo(end) * slack))); }
  /** the point of it `far` m short of its end */
  short(end: THREE.Vector3, slack: number, far: number, out: THREE.Vector3): THREE.Vector3 { const d = this.tip.distanceTo(end), u = clamp(1 - far / Math.max(d, 0.01), 0.55, 1); out.lerpVectors(this.tip, end, u); out.y -= this.sag(end, slack) * 4 * u * (1 - u); return out; }
  /** The float at `at`, leaning `lean` toward (x, z); as big as it takes to be seen from there. */
  drop(at: THREE.Vector3, leanX: number, leanZ: number, camera: THREE.PerspectiveCamera, night: number, floats: boolean): void { const far = camera.position.distanceTo(at), k = floats ? clamp(far / 6, 1, 6) : 1; this.float.position.copy(at); this.float.rotation.set(leanZ, 0, -leanX); this.float.scale.setScalar(k); this.glow.value = 0.15 + 3.2 * night; }
  set shown(on: boolean) { this.root.visible = on; }
  dispose(): void { this.root.removeFromParent(); for (const m of [this.rod, this.crank, this.float, this.line]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }
}
