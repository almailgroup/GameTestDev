/**
 * What goes round and back and forth in the terminal: the moving stairs' steps, the sliding doors, and the
 * stairs and walks underfoot (they carry whoever stands on them: a body that's moved on and put back each step
 * of the physics has a speed, and people go with what they stand on).
 */
import * as THREE from "three";
import type { V3 } from "../../../engine/physics/PhysicsWorld";
import type { Mover, Slider } from "./draft";
import { FLAT, frameOf, lengthOf, rise, RUN, STEP_L } from "./escalator";
import { toWorld, TURN } from "./frame";

const stepShader = (sh: { vertexShader: string; fragmentShader: string }): void => {
  sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vSP; varying vec3 vSN;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvSP = position; vSN = normal;");
  sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vSP; varying vec3 vSN;")
    // (its treads' grooves, a yellow edge; lit as the hall's lamps light it)
    .replace("#include <color_fragment>", `#include <color_fragment>
      { float w = fwidth(vSP.z) * 60.0, gr = mix(0.5 + 0.5 * cos(vSP.z * 377.0), 0.5, clamp(w * 3.0, 0.0, 1.0)); diffuseColor.rgb = vec3(0.17, 0.18, 0.19) * (0.7 + 0.6 * gr);
        if (vSN.y > 0.5 && (abs(vSP.x) > 0.175 || abs(vSP.z) > ${(0.5 - 0.03).toFixed(3)})) diffuseColor.rgb = vec3(0.75, 0.55, 0.08); }`)
    .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.94, 0.84) * (vSN.y > 0.5 ? 0.75 : 0.42);");
};

export class Steps {
  readonly mesh: THREE.InstancedMesh;
  private readonly l: { m: Mover; n: number; L: number; at: number; mat: THREE.Matrix4 }[] = [];
  private t = 0;
  private readonly q = new THREE.Matrix4(); private readonly p = new THREE.Matrix4();
  constructor(movers: readonly Mover[]) {
    let n = 0;
    for (const m of movers) if (m.run && m.ya !== m.yb) { const f = frameOf(m), k = Math.floor(f.L / STEP_L), w = toWorld(f.u, f.v), o = toWorld(0, 0); this.l.push({ m, n: k, L: f.L, at: n, mat: new THREE.Matrix4().makeRotationY(f.yaw + TURN).setPosition(w[0] - o[0], m.ya, w[1] - o[1]) }); n += k; }
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff }); mat.onBeforeCompile = stepShader; mat.customProgramCacheKey = () => "airportSteps";
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(STEP_L, 0.22, 1).translate(0, -0.11, 0), mat, Math.max(1, n));
    this.mesh.name = "airport steps"; this.mesh.frustumCulled = false;
  }
  update(dt: number, near: (u: number, v: number) => boolean): void {
    this.t += dt * RUN;
    let any = false;
    for (const e of this.l) {
      if (!near(e.m.a[0], e.m.a[1])) continue;
      any = true;
      for (let k = 0; k < e.n; k++) {
        const L = e.L - 0.7, s = 0.35 + (((k + (this.t / STEP_L) * e.m.run) / e.n) % 1 + 1) % 1 * L, y = rise(e.m, s);
        this.p.makeTranslation(s, y + (s < 0.6 || s > e.L - 0.6 ? 0.005 : 0.01), 0); this.p.elements[10] = e.m.w; this.mesh.setMatrixAt(e.at + k, this.q.multiplyMatrices(e.mat, this.p));
      }
    }
    this.mesh.visible = any;
    if (any) this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose(): void { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); }
}

/** the doorways' glass leaves, that slide aside for whoever comes */
export class SlidingDoors {
  readonly mesh: THREE.InstancedMesh;
  readonly open: number[];
  private readonly mat = new THREE.Matrix4(); private readonly fr: { base: THREE.Matrix4; u: number; v: number; w: number }[];
  constructor(l: readonly Slider[]) {
    this.open = l.map(() => 0);
    const o = toWorld(0, 0), leaf = new THREE.BufferGeometry(), pos: number[] = [], col: number[] = [], idx: number[] = [];
    // (a leaf 1.75 m wide: a frame round clear glass, two bands across it at the eyes' height)
    const box = (x0: number, x1: number, y0: number, y1: number, z: number, c: number[]): void => { for (const s of [1, -1]) { const a = pos.length / 3; for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as const) { pos.push(x, y, s * z); col.push(...c); } if (s > 0) idx.push(a, a + 1, a + 2, a, a + 2, a + 3); else idx.push(a, a + 2, a + 1, a, a + 3, a + 2); } };
    const F = [0.62, 0.64, 0.64, 1], W = 1.75, H = l[0]?.h ?? 3.3;
    box(0, W, 0.02, 0.14, 0.03, F); box(0, W, H - 0.12, H - 0.01, 0.03, F); box(0, 0.06, 0.02, H, 0.03, F); box(W - 0.06, W, 0.02, H, 0.03, F); box(0.06, W - 0.06, 0.14, H - 0.12, 0.004, [0.55, 0.68, 0.7, 0.13]); box(0.06, W - 0.06, 1.42, 1.5, 0.006, [0.95, 0.72, 0.24, 0.8]);
    leaf.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); leaf.setAttribute("color", new THREE.Float32BufferAttribute(col, 4)); leaf.setIndex(idx);
    this.mesh = new THREE.InstancedMesh(leaf, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }), l.length * 4);
    this.mesh.name = "airport doors"; this.mesh.renderOrder = 2; this.mesh.frustumCulled = false;
    this.fr = l.map(s => { const w = toWorld(s.u, s.v); return { base: new THREE.Matrix4().makeRotationY(s.yaw + TURN).setPosition(w[0] - o[0], s.y, w[1] - o[1]), u: s.u, v: s.v, w: s.w }; });
    this.set();
  }
  private set(): void {
    const p = new THREE.Matrix4();
    this.fr.forEach((f, k) => { const o = this.open[k]!; [[-3.5 - 0 * o, 0], [-1.75 - 1.65 * o, 0.07], [0 + 1.65 * o, 0.07], [1.75, 0]].forEach(([x, z], j) => { p.makeTranslation(x!, 0, z!); this.mesh.setMatrixAt(k * 4 + j, this.mat.multiplyMatrices(f.base, p)); }); });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  /** `by`: is somebody coming to it, or in it? */
  update(dt: number, by: (u: number, v: number) => boolean): boolean {
    let moved = false, started = false;
    this.fr.forEach((f, k) => { const to = by(f.u, f.v) ? 1 : 0, was = this.open[k]!; if (was === to) return; const v = Math.min(1, Math.max(0, was + Math.sign(to - was) * dt / 0.9)); if (was === 0 && to) started = true; this.open[k] = v; moved = true; });
    if (moved) this.set();
    return started;
  }
  dispose(): void { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); }
}

type Phys = { addBox(size: V3, pos: V3, o: object): unknown; moveKinematic(body: never, pos: V3, rot: Q, dt: number): void; teleport(body: never, pos: V3, rot?: Q): void; remove(body: never): void };
interface Q { x: number; y: number; z: number; w: number }
/** what the moving stairs and walks are underfoot */
export class Carriers {
  private readonly l: { body: unknown; at: V3; rot: Q; v: V3; u: number; w: number; on: boolean }[] = [];
  constructor(private readonly physics: Phys, movers: readonly Mover[], layer: number) {
    const e = new THREE.Quaternion(), a = new THREE.Euler(0, 0, 0, "YXZ");
    for (const m of movers) {
      const f = frameOf(m), L = lengthOf(m), H = m.yb - m.ya, dir = [(m.b[0] - m.a[0]) / L, (m.b[1] - m.a[1]) / L] as const, seg: [number, number][] = H ? [[0, FLAT + 0.45], [FLAT + 0.45, L - FLAT - 0.45], [L - FLAT - 0.45, L]] : [[0, L]];
      for (const [s0, s1] of seg) {
        const y0 = rise(m, s0), y1 = rise(m, s1), l = s1 - s0, len = Math.hypot(l, y1 - y0), up = Math.atan2(y1 - y0, l), mid = toWorld(m.a[0] + dir[0] * (s0 + s1) / 2, m.a[1] + dir[1] * (s0 + s1) / 2);
        a.set(0, f.yaw + TURN, up); e.setFromEuler(a);
        const rot = { x: e.x, y: e.y, z: e.z, w: e.w }, n = new THREE.Vector3(0, 1, 0).applyQuaternion(e), x = new THREE.Vector3(1, 0, 0).applyQuaternion(e), T = 0.3, top = 0.015;
        const at = { x: mid[0] - n.x * T / 2, y: m.ya + (y0 + y1) / 2 + top - n.y * T / 2, z: mid[1] - n.z * T / 2 }, q = RUN * m.run;
        const body = physics.addBox({ x: len + 0.06, y: T, z: m.w }, at, { friction: 0.9, layer, rotation: rot, motion: m.run ? "kinematic" : "static" });
        this.l.push({ body, at, rot, v: { x: x.x * q, y: x.y * q, z: x.z * q }, u: at.x, w: at.z, on: false });
      }
    }
  }
  fixedStep(dt: number, at: V3): void {
    for (const e of this.l) {
      if (!e.v.x && !e.v.z) continue;
      const near = Math.hypot(e.u - at.x, e.w - at.z) < 16 && Math.abs(e.at.y - at.y) < 8;
      if (!near) { if (e.on) { this.physics.teleport(e.body as never, e.at, e.rot); e.on = false; } continue; }
      e.on = true; this.physics.teleport(e.body as never, e.at, e.rot);
      this.physics.moveKinematic(e.body as never, { x: e.at.x + e.v.x * dt, y: e.at.y + e.v.y * dt, z: e.at.z + e.v.z * dt }, e.rot, dt);
    }
  }
  dispose(): void { for (const e of this.l) this.physics.remove(e.body as never); this.l.length = 0; }
}
