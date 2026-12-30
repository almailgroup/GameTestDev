import * as THREE from "three";
import { ENV } from "../../env/shared";

/**
 * What's seen where something's come down: the flash, the ball of fire that goes dark, the dust thrown out along the sand, the smoke that
 * stands and leans with the wind, the mark left on the ground, which fades; the smoke a missile draws behind it, and the lines the cannon's
 * shells make. Soft pictures turned to the eye, all of them one drawing; the marks another, the lines a third. None of it drawn when
 * there's nothing.
 */
const LINES = 24, V = new THREE.Vector3();
const GLOW = 2, FIRE = 1, SMOKE = 0;
export class Blasts {
  readonly group = new THREE.Group();
  private readonly n: number; private readonly marks: number;
  private readonly puffs: THREE.Mesh; private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly at: THREE.InstancedBufferAttribute; private readonly vel: THREE.InstancedBufferAttribute; private readonly life: THREE.InstancedBufferAttribute; private readonly look: THREE.InstancedBufferAttribute;
  private readonly time = { value: 0 }; private readonly wind = { value: new THREE.Vector2() }; private next = 0; private until = -1; private changed = false;
  private readonly scars: THREE.InstancedMesh; private readonly scarBorn: THREE.InstancedBufferAttribute; private scar = 0; private scarred = -1;
  private readonly lines: THREE.Mesh; private readonly lp = new Float32Array(LINES * 4 * 3); private readonly ld = new Float32Array(LINES * 4 * 3); private drawn = 0;
  private readonly burning: { x: number; y: number; z: number; until: number; next: number; k: number }[] = [];

  constructor(scene: THREE.Object3D, private readonly mobile: boolean) {
    this.n = mobile ? 220 : 700; this.marks = mobile ? 12 : 30; const n = this.n, g = this.geo;
    g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const a = (k: string, w: number): THREE.InstancedBufferAttribute => { const q = new THREE.InstancedBufferAttribute(new Float32Array(n * w), w); q.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, q); return q; };
    this.at = a("aAt", 4); this.vel = a("aVel", 4); this.life = a("aLife", 4); this.look = a("aLook", 4); for (let i = 0; i < n; i++) this.at.setW(i, -1e6); g.instanceCount = n;
    this.puffs = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: this.time, uWind: this.wind, uSun: ENV.lightCol, uSky: ENV.lightSky, uDir: ENV.lightDir }, transparent: true, depthWrite: false, fog: true,
      // (aAt: where and when; aVel: how it sets off, and how it's slowed; aLife: how long, how big, how much bigger, how it rises; aLook: its colour, or how hot, and whether it's fire)
      vertexShader: /* glsl */ `
        attribute vec4 aAt, aVel, aLife, aLook; uniform float uTime; uniform vec2 uWind; varying vec2 vP; varying vec4 vC; varying float vK, vHot, vSeed; varying vec3 vR, vU;
        #include <fog_pars_vertex>
        void main() {
          float age = uTime - aAt.w, k = age / max(aLife.x, 0.01); vP = position.xy; vK = k; vHot = floor(aLook.w); vSeed = fract(aAt.w * 7.31 + aAt.x * 0.37 + aAt.z * 0.61) * 60.0;
          if (k < 0.0 || k >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          vec3 at = aAt.xyz + aVel.xyz * (1.0 - exp(-age * aVel.w)) / max(aVel.w, 0.01); at.y += aLife.w * age; at.xz += uWind * age * (1.0 - min(1.0, vHot)) * smoothstep(0.0, 4.0, age);
          float r = aLife.y + aLife.z * (1.0 - exp(-age * 3.0 / aLife.x)); vec4 mv = viewMatrix * vec4(at, 1.0);
          float turn = vSeed + (fract(vSeed * 3.7) - 0.5) * age * 0.35, c = cos(turn), s = sin(turn); vec2 q = vec2(position.x * c - position.y * s, position.x * s + position.y * c); mv.xy += q * r;
          // (a glow lies over the ground, not cut by it: drawn a good way nearer along the same line)
          float far = length(mv.xyz); if (vHot > 1.5) mv.xyz *= clamp(1.0 - r * 1.1 / far, 0.2, 0.35);
          // (up close it thins away rather than filling the eye)
          vC = vec4(aLook.rgb, fract(aLook.w)); vC.a *= smoothstep(r * 0.4, r * 1.6, far); vR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); vU = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); vP = position.xy; vec4 mvPosition = mv; gl_Position = projectionMatrix * mv;
          vR = vR * c + vU * s; vU = cross(vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]), vR);
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uSun, uSky, uDir; varying vec2 vP; varying vec4 vC; varying float vK, vHot, vSeed; varying vec3 vR, vU;
        #include <common>
        #include <fog_pars_fragment>
        float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          float r = length(vP); if (r > 1.0) discard; if (vHot > 1.5) {
            // what a fire lights round it by night
            float dark = 1.0 - smoothstep(0.03, 0.3, dot(uSky + uSun * max(0.0, uDir.y), vec3(0.33))), g = (1.0 - r) * (1.0 - r); gl_FragColor = vec4(vec3(1.0, 0.42, 0.12) * 1.3, g * vC.a * dark * (1.0 - vK) * smoothstep(0.0, 0.1, vK + 0.05));
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            return;
          }
          vec2 q = vP * 2.1 + vSeed; float n = vn(q) * 0.55 + vn(q * 2.3 + 7.0) * 0.3 + vn(q * 5.1 - 3.0) * 0.15;
          float body = smoothstep(0.0, 0.42, 1.0 - r - (1.0 - n) * 0.62); if (body < 0.01) discard;
          if (vHot > 0.5) {
            // from white through orange to the dark of its own smoke, the middle the last to go
            float heat = clamp((1.15 - vK * 1.25) * (0.55 + n * 0.8) - r * 0.35, 0.0, 1.2); heat = mix(heat, 1.15 - r * 0.7, step(1.5, vC.r)); // (a flame that stays lit)
            vec3 c = mix(vec3(0.05, 0.03, 0.022), vec3(1.0, 0.24, 0.035), smoothstep(0.12, 0.5, heat)); c = mix(c, vec3(1.0, 0.72, 0.32), smoothstep(0.5, 0.95, heat));
            gl_FragColor = vec4(c * mix(uSun * 0.3 + uSky * 0.6, vec3(3.4), smoothstep(0.15, 0.6, heat)), vC.a * body * (1.0 - smoothstep(0.65, 1.0, vK)));
          } else {
            // round, as far as the light goes: the side towards the sun lighter
            vec3 up = normalize(vR * vP.x + vU * vP.y + cross(vR, vU) * 0.7 * sqrt(max(0.0, 1.0 - r * r)) + (n - 0.5) * 0.8); float lit = 0.35 + 0.65 * clamp(dot(up, uDir) * 0.6 + 0.4, 0.0, 1.0);
            gl_FragColor = vec4(vC.rgb * (uSun * 0.55 * lit + uSky * (0.75 + 0.25 * up.y)), vC.a * body * smoothstep(0.0, 0.04, vK) * pow(1.0 - vK, 1.4));
          }
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    }));
    this.puffs.name = "blasts"; this.puffs.frustumCulled = false; this.puffs.renderOrder = 6; this.puffs.visible = false;

    const flat = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2); this.scarBorn = new THREE.InstancedBufferAttribute(new Float32Array(this.marks).fill(-1e6), 1); flat.setAttribute("aBorn", this.scarBorn);
    this.scars = new THREE.InstancedMesh(flat, new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: this.time, uSun: ENV.lightCol, uSky: ENV.lightSky, uDir: ENV.lightDir }, transparent: true, depthWrite: false, fog: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -12,
      vertexShader: /* glsl */ `
        attribute float aBorn; uniform float uTime; varying vec2 vP; varying float vA, vSeed;
        #include <fog_pars_vertex>
        void main() { vP = position.xz; vA = smoothstep(0.0, 0.3, uTime - aBorn) * (1.0 - smoothstep(110.0, 170.0, uTime - aBorn)); vSeed = fract(aBorn * 3.17) * 40.0; vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uSun, uSky, uDir; varying vec2 vP; varying float vA, vSeed;
        #include <common>
        #include <fog_pars_fragment>
        float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          // burnt in the middle, a lip of turned sand round the hole, and what was thrown out in streaks
          float r = length(vP), n = vn(vP * 7.0 + vSeed), ray = vn(vec2(atan(vP.y, vP.x) * 5.0 + vSeed, 1.5)); if (r > 1.0) discard;
          float hole = 1.0 - smoothstep(0.2, 0.3, r + (n - 0.5) * 0.06), lip = smoothstep(0.2, 0.29, r) * (1.0 - smoothstep(0.3, 0.42, r + (n - 0.5) * 0.1)), soot = (1.0 - smoothstep(0.22, 0.45 + 0.5 * ray, r)) * (0.55 + 0.45 * n);
          float side = dot(normalize(vP + 1e-4), uDir.xz); vec3 c = mix(vec3(0.05, 0.043, 0.037), vec3(0.36, 0.28, 0.19) * (1.0 + 0.7 * side), lip * 0.85); c = mix(c, vec3(0.08, 0.066, 0.052) * (1.0 - 0.6 * side), hole * 0.6);
          gl_FragColor = vec4(c * (uSun * 0.55 * max(0.15, uDir.y) + uSky), vA * max(max(hole * 0.92, lip * 0.8), soot * 0.72));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    }), this.marks); this.scars.name = "craters"; this.scars.frustumCulled = false; this.scars.renderOrder = 2; this.scars.visible = false;

    const lg = new THREE.BufferGeometry(), ix: number[] = [], end: number[] = []; for (let i = 0; i < LINES; i++) { const o = i * 4; ix.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); end.push(-1, 0, 1, 0, -1, 1, 1, 1); }
    lg.setAttribute("position", new THREE.BufferAttribute(this.lp, 3).setUsage(THREE.DynamicDrawUsage)); lg.setAttribute("aDir", new THREE.BufferAttribute(this.ld, 3).setUsage(THREE.DynamicDrawUsage)); lg.setAttribute("aEnd", new THREE.Float32BufferAttribute(end, 2)); lg.setIndex(ix);
    this.lines = new THREE.Mesh(lg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `attribute vec3 aDir; attribute vec2 aEnd; varying vec2 vE; void main() { vec3 to = cameraPosition - position, s = cross(aDir, normalize(to)); s /= max(length(s), 1e-3); vE = aEnd; gl_Position = projectionMatrix * viewMatrix * vec4(position + s * aEnd.x * max(0.022, length(to) * 0.0011), 1.0); }`,
      fragmentShader: /* glsl */ `varying vec2 vE; void main() { gl_FragColor = vec4(vec3(1.0, 0.55, 0.18) * 2.2, (1.0 - vE.x * vE.x) * vE.y * 0.8);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    })); this.lines.name = "shells"; this.lines.frustumCulled = false; this.lines.renderOrder = 7; this.lines.visible = false;
    this.group.name = "blasts"; for (const m of [this.puffs, this.scars, this.lines]) { m.castShadow = m.receiveShadow = false; m.raycast = () => {}; this.group.add(m); } scene.add(this.group);
  }
  /** everything here that has a shader to make */
  get things(): THREE.Object3D[] { return [this.puffs, this.scars, this.lines]; }

  private puff(kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, drag: number, life: number, size: number, grow: number, rise: number, c: readonly [number, number, number], a: number, late = 0): void {
    const i = this.next, t = this.time.value + late; this.next = (i + 1) % this.n; this.at.setXYZW(i, x, y, z, t); this.vel.setXYZW(i, vx, vy, vz, drag); this.life.setXYZW(i, life, size, grow, rise); this.look.setXYZW(i, ...c, kind + Math.min(0.99, a)); this.until = Math.max(this.until, t + life); this.changed = true;
  }
  /** `k`: 1 a bomb's, less for less; `burns`: something there was hit, and burns on for a while */
  blast(x: number, y: number, z: number, k: number, burns: boolean): void {
    const m = this.mobile ? 0.45 : 1, r = Math.random, R = 9 * k, many = (n: number) => Math.max(1, Math.round(n * m * Math.min(1, 0.4 + k * 0.6)));
    this.puff(FIRE, x, y + R * 0.5, z, 0, 0, 0, 1, 0.16, R * 1.9, R * 0.8, 0, [1, 1, 1], 0.95); this.puff(GLOW, x, y + R * 0.4, z, 0, 0, 0, 1, 1.5 + k * 0.5, R * 7, 0, 0, [1, 1, 1], 0.6);
    for (let i = many(12); i--;) { const a = r() * 6.28, u = 0.25 + r() * 0.9, s = R * (2.2 + r() * 2.4); this.puff(FIRE, x, y + R * 0.3, z, Math.cos(a) * s, u * s * 1.1, Math.sin(a) * s, 3.2, 0.5 + r() * 0.55 * (0.5 + k), R * (0.3 + r() * 0.25), R * 0.6, 3 * k, [1, 1, 1], 0.9); }
    // (the smoke over it, dark first; the sand flung up and out, low and wide)
    for (let i = many(20); i--;) { const a = r() * 6.28, s = R * (0.5 + r() * 1.5), g = 0.1 + r() * 0.09; this.puff(SMOKE, x, y + R * 0.4, z, Math.cos(a) * s, R * (1.2 + r() * 3.2), Math.sin(a) * s, 1.3, 11 + r() * 13 * (0.5 + k * 0.5), R * (0.45 + r() * 0.4), R * (1.3 + r()), 1.1 + r() * 1.7, [g * 1.12, g, g * 0.9], 0.62, 0.05 + r() * 0.3); }
    for (let i = many(20); i--;) { const a = r() * 6.28, s = R * (2.4 + r() * 3.4), g = 0.75 + r() * 0.35; this.puff(SMOKE, x + Math.cos(a) * R * 0.3, y + 0.6 * k, z + Math.sin(a) * R * 0.3, Math.cos(a) * s, R * (0.2 + r() * 0.7), Math.sin(a) * s, 1.7, 4 + r() * 6 * (0.4 + k), R * (0.35 + r() * 0.3), R * (0.8 + r() * 0.8), 0.25, [0.6 * g, 0.47 * g, 0.32 * g], 0.5); }
    if (burns) { if (this.burning.length > 5) this.burning.shift(); this.burning.push({ x, y: y + 1.2, z, until: this.time.value + 26, next: this.time.value + 0.8, k: Math.max(0.5, k) }); }
  }
  /** what a few shells raise where they come down */
  spit(x: number, y: number, z: number, metal: boolean, big: number): void {
    const r = Math.random, g = 0.8 + r() * 0.3; if (metal) this.puff(FIRE, x, y, z, 0, 1, 0, 2, 0.12, 0.5 * big, 0.5, 0, [1, 1, 1], 0.9);
    for (let i = this.mobile ? 1 : 2; i--;) this.puff(SMOKE, x + (r() - 0.5) * 1.5, y + 0.2, z + (r() - 0.5) * 1.5, (r() - 0.5) * 4, 4 + r() * 6 * big, (r() - 0.5) * 4, 2.4, 1.6 + r() * 1.8, 0.5 * big, 2.2 * big, 0.2, metal ? [0.2, 0.18, 0.16] : [0.6 * g, 0.47 * g, 0.32 * g], 0.5);
  }
  /** the cannon's, at its muzzle */
  flash(x: number, y: number, z: number, r: number, v: { x: number; y: number; z: number }): void { this.puff(FIRE, x, y, z, v.x, v.y, v.z, 0.01, 0.035, r * (0.7 + Math.random() * 0.6), 0.1, 0, [2, 1, 1], 0.9); }
  /** a missile's: its flame just now, and what it leaves on its way from `a` to `b` */
  trail(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, lit: boolean): void {
    if (!lit) return; const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), n = Math.max(1, Math.min(this.mobile ? 2 : 5, Math.round(d / (this.mobile ? 8 : 2.6)))); this.puff(FIRE, b.x, b.y, b.z, 0, 0, 0, 1, 0.045, 0.5, 0.1, 0, [2, 1, 1], 0.95);
    for (let i = 0; i < n; i++) { const k = (i + Math.random()) / n; this.puff(SMOKE, a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k, 0, 0, 0, 1, 3.4 + Math.random() * 2, 0.45, 2.4, 0.1, [0.82, 0.82, 0.84], 0.42); }
  }
  /** a mark on the ground, r m out to where the last of it goes, lying as the ground does there */
  crater(x: number, y: number, z: number, r: number, slope: { x: number; z: number }): void {
    const i = this.scar; this.scar = (i + 1) % this.marks; Q.setFromUnitVectors(UP, V.set(-slope.x, 1, -slope.z).normalize()).multiply(Q2.setFromAxisAngle(UP, Math.random() * 6.28)); this.scars.setMatrixAt(i, M.compose(V.set(x, y + 0.06, z), Q, S.set(r, 1, r))); this.scars.instanceMatrix.needsUpdate = true; this.scarBorn.setX(i, this.time.value); this.scarBorn.needsUpdate = true; this.scarred = this.time.value + 170;
  }
  /** the shells in the air, once a frame: `line` for each, from its tail to its nose */
  begin(): void { this.drawn = 0; }
  line(x: number, y: number, z: number, dx: number, dy: number, dz: number, long: number): void {
    if (this.drawn >= LINES) return; const o = this.drawn++ * 12; for (let e = 0; e < 4; e++) { const k = e < 2 ? -long : 0, q = o + e * 3; this.lp[q] = x + dx * k; this.lp[q + 1] = y + dy * k; this.lp[q + 2] = z + dz * k; this.ld[q] = dx; this.ld[q + 1] = dy; this.ld[q + 2] = dz; }
  }
  update(dt: number): void {
    const t = this.time.value += dt; this.wind.value.set(ENV.dust.value.x, ENV.dust.value.y).multiplyScalar(2.2);
    for (let i = this.burning.length; i--;) { const b = this.burning[i]!; if (t > b.until) { this.burning.splice(i, 1); continue; } if (t < b.next) continue; const left = (b.until - t) / 26, r = Math.random, g = 0.07 + r() * 0.05; b.next = t + (this.mobile ? 0.5 : 0.22);
      this.puff(FIRE, b.x + (r() - 0.5) * 2, b.y, b.z + (r() - 0.5) * 2, 0, 2, 0, 1, 0.5 + r() * 0.3, 0.9 * b.k * (0.5 + left), 0.8, 1.5, [1, 1, 1], 0.75 * Math.min(1, left * 2)); this.puff(GLOW, b.x, b.y + 1, b.z, 0, 0, 0, 1, 0.9, 13 * b.k * (0.85 + r() * 0.3), 0, 0, [1, 1, 1], 0.26 * Math.min(1, left * 2)); this.puff(SMOKE, b.x + (r() - 0.5), b.y + 1.5, b.z + (r() - 0.5), (r() - 0.5), 2.4, (r() - 0.5), 0.6, 9 + r() * 5, 1.3 * b.k, 7 * b.k, 2.6 + r(), [g * 1.1, g, g * 0.92], 0.55 * Math.min(1, left * 2)); }
    if (this.changed) { this.changed = false; for (const a of [this.at, this.vel, this.life, this.look]) a.needsUpdate = true; }
    this.puffs.visible = t < this.until; this.scars.visible = t < this.scarred; this.lines.visible = this.drawn > 0;
    if (this.drawn) { const g = this.lines.geometry; g.setDrawRange(0, this.drawn * 6); g.getAttribute("position").needsUpdate = g.getAttribute("aDir").needsUpdate = true; }
  }
  dispose(): void { this.group.removeFromParent(); for (const m of [this.puffs, this.scars, this.lines]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } this.scars.dispose(); }
}
const Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), M = new THREE.Matrix4(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
