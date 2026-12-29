import * as THREE from "three";
import { ENV } from "../../env/shared";

/**
 * What jets leave hanging in the air behind them, as ribbons turned to the eye: the thin white threads off their wingtips in a hard turn,
 * gone in a second or two, and the dark smoke a B-52's old engines trail, which spreads and thins for much longer. One drawing for all.
 */
export type ThreadKind = "tip" | "smoke";
const NODES = 40, EVERY: Record<ThreadKind, number> = { tip: 0.05, smoke: 0.26 };
interface Line { key: string; kind: ThreadKind; since: number; seen: number; last: THREE.Vector3; fresh: boolean }

export class Threads {
  readonly mesh: THREE.Mesh;
  private readonly pos: Float32Array; private readonly dir: Float32Array; private readonly born: Float32Array;
  private readonly lines: (Line | null)[]; private readonly by = new Map<string, number>();
  private readonly time = { value: 0 }; private changed = false; private until = -1;
  constructor(scene: THREE.Object3D, readonly most: number) {
    const n = most * NODES * 2; this.pos = new Float32Array(n * 3); this.dir = new Float32Array(n * 3); this.born = new Float32Array(n * 4); this.lines = Array.from({ length: most }, () => null);
    const g = new THREE.BufferGeometry(), ix: number[] = []; for (const [k, a, w] of [["position", this.pos, 3], ["aDir", this.dir, 3], ["aBorn", this.born, 4]] as const) g.setAttribute(k, new THREE.BufferAttribute(a, w).setUsage(THREE.DynamicDrawUsage));
    for (let l = 0; l < most; l++) for (let i = 0; i < NODES; i++) { const a = (l * NODES + i) * 2; for (const q of [0, 1]) { this.born[(a + q) * 4] = q ? 1 : -1; this.born[(a + q) * 4 + 1] = -1e6; } if (i < NODES - 1) ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(ix);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: this.time, uSun: ENV.lightCol, uSky: ENV.lightSky }, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
      // (aBorn: which edge, when, how thick, and whether it's smoke; never narrower than most of a dot of the picture, only fainter)
      vertexShader: /* glsl */ `
        attribute vec3 aDir; attribute vec4 aBorn; uniform float uTime; varying float vA, vS, vDark;
        #include <fog_pars_vertex>
        void main() {
          float age = max(uTime - aBorn.y, 0.0), dark = aBorn.w; vec3 to = cameraPosition - position, s = cross(aDir, normalize(to)); s /= max(length(s), 1e-4);
          float w = mix(0.05 + 0.16 * age, 0.55 + 1.5 * sqrt(age), dark), least = length(to) * 0.0009, wide = max(w, least); vS = aBorn.x; vDark = dark;
          vA = aBorn.z * (w / wide) * mix(smoothstep(0.0, 0.05, age) * exp(-age / 0.75) * (1.0 - smoothstep(1.3, 1.9, age)), smoothstep(0.0, 0.25, age) * exp(-age / 4.0) * (1.0 - smoothstep(7.5, 10.0, age)), dark);
          vec4 mvPosition = viewMatrix * vec4(position + s * aBorn.x * wide, 1.0); gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uSun, uSky; varying float vA, vS, vDark;
        #include <common>
        #include <fog_pars_fragment>
        void main() {
          float a = vA * (1.0 - vS * vS); a *= mix(0.85, 0.5, vDark); if (a < 0.004) discard;
          gl_FragColor = vec4((uSun * 0.5 + uSky) * mix(vec3(1.0), vec3(0.16, 0.145, 0.13), vDark), a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    }));
    this.mesh.name = "threads"; this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 6; this.mesh.castShadow = false; scene.add(this.mesh);
  }
  /** Once a frame, before the jets' own. */
  begin(dt: number): void { this.time.value += dt; this.changed = false; }
  /** One end of a wing, or an engine, where it is now, and how thick what it leaves is (0 … 1). */
  leave(key: string, kind: ThreadKind, at: THREE.Vector3, how: number, dt: number): void {
    if (dt <= 0) return; let i = this.by.get(key); const now = this.time.value;
    if (i === undefined) {
      if (how < 0.02) return; i = this.lines.findIndex(l => !l || now - l.seen > (l.kind === "tip" ? 2 : 10)); if (i < 0) return;
      const old = this.lines[i]; if (old) this.by.delete(old.key); this.lines[i] = { key, kind, since: 0, seen: now, last: new THREE.Vector3(), fresh: true }; this.by.set(key, i);
    }
    const l = this.lines[i]!, base = i * NODES * 2; if (how < 0.02 && now - l.seen > (kind === "tip" ? 2 : 10)) { this.lines[i] = null; this.by.delete(key); return; }
    if (how >= 0.02) { l.seen = now; this.until = Math.max(this.until, now + (kind === "tip" ? 2 : 10)); }
    // (put somewhere else: what it left isn't joined to where it is)
    if (l.fresh || l.last.distanceToSquared(at) > 200 * 200) { for (let n = 0; n < NODES * 2; n++) { at.toArray(this.pos, (base + n) * 3); this.born[(base + n) * 4 + 1] = -1e6; this.born[(base + n) * 4 + 2] = 0; } l.fresh = false; l.since = 1e9; }
    l.since += dt; l.last.copy(at);
    if (l.since >= EVERY[kind]) { l.since = 0; const end = base + (NODES - 1) * 2; this.pos.copyWithin((base + 2) * 3, base * 3, end * 3); this.dir.copyWithin((base + 2) * 3, base * 3, end * 3); this.born.copyWithin((base + 2) * 4, base * 4, end * 4); }
    const q = (base + 2) * 3, dx = at.x - this.pos[q]!, dy = at.y - this.pos[q + 1]!, dz = at.z - this.pos[q + 2]!, n = Math.hypot(dx, dy, dz) || 1;
    for (const e of [0, 1]) { const o = (base + e) * 3, b = (base + e) * 4; at.toArray(this.pos, o); this.dir[o] = dx / n; this.dir[o + 1] = dy / n; this.dir[o + 2] = dz / n; this.born[b] = e ? 1 : -1; this.born[b + 1] = now; this.born[b + 2] = how; this.born[b + 3] = kind === "smoke" ? 1 : 0; }
    this.changed = true;
  }
  done(): void { this.mesh.visible = this.time.value < this.until; if (this.changed && this.mesh.visible) for (const k of ["position", "aDir", "aBorn"]) (this.mesh.geometry.getAttribute(k) as THREE.BufferAttribute).needsUpdate = true; }
  dispose(): void { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
