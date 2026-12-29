import * as THREE from "three";
import { ENV } from "../../world/env/shared";

/**
 * What the player's plane leaves in the air: the white trails behind its engines high up in the cold, the thin threads
 * off its wingtips when it pulls hard or comes in slowly through damp air, and the puffs its wheels raise. The trails are
 * one drawing, the puffs another; neither's there when there's nothing to see.
 */
const TRAILS = 8, NODES = 90, PUFFS = 140;
type Spot = readonly [number, number, number];
/** where a plane leaves them (its frame): behind each engine (four at most), off its left wingtip and the end of its outer flaps, and how far its wheels are from its middle */
export interface TrailsFrom { engines: readonly Spot[]; tips: Spot; flaps: Spot; wheels: number; middle: number; /** how wide the engines' trails begin, against an airliner's */ thin?: number }
const clamp = THREE.MathUtils.clamp, AT = new THREE.Vector3(), LIGHT = new THREE.Color();

/** how thick each kind of trail is just now, 0 … 1 (pure): engines' by the cold up high, wingtips' by the lift asked of them and the damp */
export function trailStrength(height: number, thrust: number, g: number, speed: number, flaps: number, damp: number): { engines: number; tips: number; flaps: number } {
  const cold = clamp((height - 7200) / 1300, 0, 1);
  return { engines: cold * clamp(thrust * 3, 0, 1), tips: speed < 60 ? 0 : clamp((g - 1.55) * 1.3, 0, 1) * (0.45 + 0.55 * damp) + flaps * 0.5 * clamp((damp - 0.35) * 2, 0, 1) * clamp((1200 - height) / 600, 0, 1),
    // (off the ends of the flaps when they're well out, slow and heavy, in damp air)
    flaps: speed < 58 ? 0 : clamp((flaps - 0.55) * 3, 0, 1) * clamp((damp - 0.3) * 1.8, 0, 1) * clamp((1500 - height) / 700, 0, 1) * clamp(g * 0.9, 0, 1.3) };
}

/** the same for a fighter: thin threads off its wingtips once it's turned hard */
export function jetTrails(height: number, thrust: number, g: number, most: number, speed: number, damp: number): { engines: number; tips: number; flaps: number } {
  return { engines: clamp((height - 7200) / 1300, 0, 1) * clamp(thrust * 3, 0, 1), tips: speed < 80 ? 0 : clamp((g - 0.4 * most) / (0.35 * most), 0, 1) * (0.55 + 0.45 * damp) * (1 - clamp((height - 6000) / 4000, 0, 1)), flaps: 0 };
}

export class Vapour {
  readonly trails: THREE.Mesh; readonly puffs: THREE.Points;
  private readonly pos = new Float32Array(TRAILS * NODES * 2 * 3); private readonly dir = new Float32Array(TRAILS * NODES * 2 * 3); private readonly born = new Float32Array(TRAILS * NODES * 2 * 4);
  private readonly time = { value: 0 }; private readonly thin = { value: 1 }; private readonly lit = { value: new THREE.Color(1, 1, 1) };
  private seen = 0; private step = 0; private last = new THREE.Vector3(); private any = false; private at = 0; private readonly pp = new Float32Array(PUFFS * 3); private readonly pv = new Float32Array(PUFFS * 3); private readonly pd = new Float32Array(PUFFS * 4); private readonly pc = new Float32Array(PUFFS * 4); private until = 0;

  constructor(scene: THREE.Scene) {
    const g = new THREE.BufferGeometry(), ix: number[] = []; g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3)); g.setAttribute("aDir", new THREE.BufferAttribute(this.dir, 3)); g.setAttribute("aBorn", new THREE.BufferAttribute(this.born, 4)); // (side, born, strength, kind)
    for (let t = 0; t < TRAILS; t++) for (let n = 0; n < NODES; n++) { const a = (t * NODES + n) * 2; for (const q of [0, 1]) { this.born[(a + q) * 4] = q ? 1 : -1; this.born[(a + q) * 4 + 1] = -1e6; this.born[(a + q) * 4 + 3] = t < 4 ? 0 : t < 6 ? 1 : 0.8; } if (n + 1 < NODES) ix.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    g.setIndex(ix);
    this.trails = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: this.time, uLit: this.lit, uThin: this.thin }, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
      vertexShader: /* glsl */ `
        attribute vec3 aDir; attribute vec4 aBorn; uniform float uTime, uThin; varying float vA, vS;
        #include <fog_pars_vertex>
        void main() {
          float age = uTime - aBorn.y, tip = aBorn.w; vec3 eye = normalize(cameraPosition - position), s = cross(aDir, eye); s /= max(length(s), 1e-4);
          float w = mix(1.1 * uThin + 1.9 * mix(uThin, 1.0, 0.5) * sqrt(max(age, 0.0)), 0.10 + 0.22 * age, tip); vS = aBorn.x;
          vA = aBorn.z * mix(smoothstep(0.06, 0.5, age) * exp(-age / 14.0) * (1.0 - smoothstep(26.0, 34.0, age)), 0.55 * exp(-age / 0.7) * (1.0 - smoothstep(1.6, 2.2, age)), tip);
          vec4 mvPosition = viewMatrix * vec4(position + s * aBorn.x * w, 1.0); gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uLit; varying float vA, vS;
        #include <common>
        #include <fog_pars_fragment>
        void main() {
          float a = vA * (1.0 - vS * vS) * (1.0 - vS * vS); if (a < 0.004) discard; gl_FragColor = vec4(uLit * 1.45, a * 0.85);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    }));
    const p = new THREE.BufferGeometry(); p.setAttribute("position", new THREE.BufferAttribute(this.pp, 3)); p.setAttribute("aVel", new THREE.BufferAttribute(this.pv, 3)); p.setAttribute("aData", new THREE.BufferAttribute(this.pd, 4)); p.setAttribute("aCol", new THREE.BufferAttribute(this.pc, 4)); this.pd.fill(-1e6);
    this.puffs = new THREE.Points(p, new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: this.time, uLit: this.lit, uRes: { value: 900 } }, transparent: true, depthWrite: false, fog: true,
      vertexShader: /* glsl */ `
        attribute vec3 aVel; attribute vec4 aData, aCol; uniform float uTime, uRes; varying vec4 vC; varying float vSeed; /* (born, life, size, growth) */
        #include <fog_pars_vertex>
        void main() {
          float age = uTime - aData.x, k = age / max(aData.y, 0.01); vec3 at = position + aVel * (1.0 - exp(-age * 1.5)) / 1.5; vec4 mvPosition = viewMatrix * vec4(at, 1.0);
          bool on = k >= 0.0 && k < 1.0; gl_Position = on ? projectionMatrix * mvPosition : vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = on ? min(420.0, uRes * (aData.z + aData.w * sqrt(max(age, 0.0))) / max(1.0, -mvPosition.z)) : 0.0;
          vC = vec4(aCol.rgb, aCol.a * smoothstep(0.0, 0.08, k) * (1.0 - k) * (1.0 - k)); vSeed = fract(aData.x * 7.13) * 40.0;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uLit; varying vec4 vC; varying float vSeed;
        #include <common>
        #include <fog_pars_fragment>
        void main() {
          vec2 p = gl_PointCoord * 2.0 - 1.0; float r = dot(p, p), w = sin(p.x * 4.1 + vSeed) * sin(p.y * 3.7 - vSeed * 1.3) * 0.22; float a = vC.a * smoothstep(1.0, 0.1, r + w); if (a < 0.004) discard; gl_FragColor = vec4(vC.rgb * uLit, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    }));
    for (const m of [this.trails, this.puffs]) { m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; m.renderOrder = 6; scene.add(m); }
  }

  private readonly from = Array.from({ length: TRAILS }, () => new THREE.Vector3()); private engines = 0; private wheels: [number, number] = [5.1, -5.6];
  /** The plane they're off from now on. */
  fit(f: TrailsFrom): void {
    this.thin.value = f.thin ?? 1; this.engines = Math.min(4, f.engines.length); f.engines.slice(0, 4).forEach((e, i) => this.from[i]!.set(...e)); this.wheels = [f.middle + f.wheels, f.middle - f.wheels];
    for (const [i, p, s] of [[4, f.tips, 1], [5, f.tips, -1], [6, f.flaps, 1], [7, f.flaps, -1]] as const) this.from[i]!.set(f.middle + s * (p[0] - f.middle), p[1], p[2]);
  }
  /** Forgets the trails: it's been put somewhere else. */
  clear(): void { for (let i = 1; i < this.born.length; i += 4) this.born[i] = -1e6; this.any = false; this.trails.geometry.attributes.aBorn!.needsUpdate = true; }

  /** Nobody's flying: what was raised still settles. */
  rest(dt: number): void { this.trails.visible = false; this.any = false; this.time.value += dt; this.puffs.visible = this.time.value < this.until; }
  /** Each frame, `dt` on (0: paused). */
  update(dt: number, at: THREE.Vector3, rot: THREE.Quaternion, engines: number, tips: number, flaps = 0, lift = 0): void {
    this.time.value += dt; const now = this.time.value; LIGHT.copy(ENV.lightCol.value).multiplyScalar(0.26).add(ENV.lightSky.value).multiplyScalar(0.8); this.lit.value.copy(LIGHT);
    this.puffs.visible = now < this.until;
    if (engines > 0.01 || tips > 0.01 || flaps > 0.01) this.seen = now; const on = now - this.seen < 34 && this.seen > 0; this.trails.visible = on; if (!on || dt <= 0) return;
    if (this.any && this.last.distanceTo(at) > 1500) this.clear();
    this.step += dt; const add = !this.any || this.step > 0.09; if (add) this.step = 0; const fresh = !this.any; this.any = true;
    for (let t = 0; t < TRAILS; t++) {
      const s = t < 4 ? (t < this.engines ? engines : 0) : t < 6 ? tips : flaps, base = t * NODES * 2; AT.copy(this.from[t]!); AT.y += lift * (t < 4 ? 0 : t < 6 ? 1 : 0.45); AT.applyQuaternion(rot).add(at);
      if (fresh) for (let n = 0; n < NODES * 2; n++) AT.toArray(this.pos, (base + n) * 3);
      if (add) { this.pos.copyWithin((base + 2) * 3, base * 3, (base + (NODES - 1) * 2) * 3); this.dir.copyWithin((base + 2) * 3, base * 3, (base + (NODES - 1) * 2) * 3); this.born.copyWithin((base + 2) * 4, base * 4, (base + (NODES - 1) * 2) * 4); }
      // (the newest points follow the wing itself; the one before them says which way it runs)
      const o = base * 3, q = (base + 2) * 3, dx = AT.x - this.pos[q]!, dy = AT.y - this.pos[q + 1]!, dz = AT.z - this.pos[q + 2]!, l = Math.hypot(dx, dy, dz) || 1;
      for (const e of [0, 1]) { AT.toArray(this.pos, o + e * 3); this.dir[o + e * 3] = dx / l; this.dir[o + e * 3 + 1] = dy / l; this.dir[o + e * 3 + 2] = dz / l; const b = (base + e) * 4; this.born[b + 1] = now; this.born[b + 2] = s; }
    }
    this.last.copy(at); for (const k of ["position", "aDir", "aBorn"]) this.trails.geometry.attributes[k]!.needsUpdate = true;
  }

  /** A puff at (x, y, z). */
  puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, grow: number, life: number, r: number, g: number, b: number, a: number): void {
    const i = this.at; this.at = (i + 1) % PUFFS; this.pp.set([x, y, z], i * 3); this.pv.set([vx, vy, vz], i * 3); this.pd.set([this.time.value, life, size, grow], i * 4); this.pc.set([r, g, b, a], i * 4); this.until = Math.max(this.until, this.time.value + life);
    for (const k of ["position", "aVel", "aData", "aCol"]) this.puffs.geometry.attributes[k]!.needsUpdate = true;
  }
  resolution(h: number): void { (this.puffs.material as THREE.ShaderMaterial).uniforms.uRes!.value = h * 1.1; }

  /** the wheels touching: smoke off the tyres (or dust, off the paving) */
  touch(at: THREE.Vector3, rot: THREE.Quaternion, vel: THREE.Vector3, sink: number, soft: boolean, wet: number): void {
    const n = 9 + Math.round(Math.min(5, sink) * 4), [r, g, b] = soft ? [0.62, 0.5, 0.34] : [0.78, 0.78, 0.8];
    // (off each set of four, all at once and then trailing: little of the plane's own way on it, so it's left behind)
    for (const x of this.wheels) for (let i = 0; i < n; i++) { const late = i / n, k = 0.08 + Math.random() * 0.22; AT.set(x + (Math.random() - 0.5) * 2, 0.45, 1 - late * 7).applyQuaternion(rot).add(at); this.puff(AT.x, AT.y, AT.z, vel.x * k, 0.6 + Math.random() * 1.6, vel.z * k, 0.9, 2.6, 1.3 + Math.random() * 1.7, r!, g!, b!, (0.3 + 0.07 * Math.min(5, sink)) * (1 - 0.6 * wet)); }
  }
  /** rolling where it's soft, or through the wet: raised behind the wheels, so many a second */
  roll(dt: number, at: THREE.Vector3, rot: THREE.Quaternion, vel: THREE.Vector3, soft: number, wet: number): void {
    const v = Math.hypot(vel.x, vel.z); if (v < 8 || (soft < 0.1 && wet < 0.2)) return; this.due += dt * clamp(v / 4, 2, 14); 
    while (this.due > 1) { this.due -= 1; const dust = soft > 0.1; AT.set(this.wheels[Math.random() < 0.5 ? 0 : 1]! + (Math.random() - 0.5) * 3, 0.5, -3).applyQuaternion(rot).add(at); this.puff(AT.x, AT.y, AT.z, vel.x * 0.35, 1.2 + Math.random() * 2, vel.z * 0.35, 1.4, dust ? 3.4 : 1.6, dust ? 3.2 : 1, ...(dust ? [0.66, 0.53, 0.36] : [0.8, 0.84, 0.88]) as [number, number, number], dust ? 0.34 : 0.16 * wet); }
  }
  private due = 0;
  /** a hard end: a cloud of dust, or of water */
  burst(at: THREE.Vector3, vel: THREE.Vector3, sea: boolean): void {
    for (let i = 0; i < 46; i++) { const a = Math.random() * 6.283, d = Math.random() * 16, up = 2 + Math.random() * (sea ? 13 : 6); this.puff(at.x + Math.cos(a) * d, at.y + 1 + Math.random() * 3, at.z + Math.sin(a) * d, vel.x * 0.3 + Math.cos(a) * 7, up, vel.z * 0.3 + Math.sin(a) * 7, 4, sea ? 5 : 8, 2.6 + Math.random() * 2.6, ...(sea ? [0.88, 0.93, 0.96] : [0.6, 0.5, 0.37]) as [number, number, number], 0.42); }
  }
}
