/**
 * What the drill's missiles leave and give off, drawn: the trail of smoke, marched through as a volume where it hangs, drifting and
 * spreading; the ball of smoke where one bursts; and what shines: the motor's flame, the flashes, their light on the ground. All of
 * it's worked out in the shaders from when each bit was made, so nothing's sent to the card but the time.
 *
 * It's seen from much further than the world's drawn: what lies past the far plane is drawn just inside it, as big as it would be, and
 * hidden by as much haze as there is on the way up to it.
 */
import * as THREE from "three";
import { ENV } from "../../env/shared";
import { STEP, whereAt, type Flight } from "./drill";

const NEARER = /* glsl */ `
  uniform float uFar;
  #include <fog_pars_vertex>
  // (past the far plane: just inside it, where it'd be seen)
  vec4 seen(vec3 at) { vec4 v = viewMatrix * vec4(at, 1.0); float l = length(v.xyz); vFogDepth = l; vFogRay = at - cameraPosition; v.xyz *= min(1.0, uFar / l); return projectionMatrix * v; }`;
const HAZE = /* glsl */ `
  #include <common>
  #include <fog_pars_fragment>
  // how much of it the haze leaves: thick low down, thin above (fog3d.ts, but for the world's edge)
  float through(vec3 ray) {
    if (fogHeight.z < 0.5) return 1.0;
    float k = clamp(fogHeight.x * ray.y, -60.0, 60.0), g = abs(k) > 1e-3 ? (1.0 - exp(-k)) / k : 1.0 - 0.5 * k, tau = fogHeight.y * length(ray) * g;
    return exp(-tau * tau / (tau + 0.25));
  }
  float grain() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); }`;
const FIRE = "vec3(1.0, 0.45, 0.13)";
const shared = () => ({ ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uNoise: ENV.cloudNoise, uDir: ENV.lightDir, uSun: ENV.lightCol, uSky: ENV.lightSky, uFar: { value: 5000 } });

/** What a trail can be asked to be; as it comes it's the Patriot's. */
export interface TrailLook {
  /** how many times as wide (1), and as thick (1) */ width?: number; thick?: number;
  /** how long it hangs there, s (64) */ last?: number;
  /** how many pieces it's drawn in (320; on a phone 170) */ pieces?: number;
  /** the smoke's own colour, linear (nearly white) */ tint?: readonly [number, number, number];
  /** how long after its motor's out it still leaves a wisp, s (2.4) */ coast?: number;
  /** how far behind its middle its nozzle is, m (2.6) */ tail?: number;
}
const LASTS = 100;
/** how the air moves the smoke: a layer goes faster and another way than the one under it, and turns it over on itself, wide and slow, then smaller and quicker */
const CARRIED = /* glsl */ `
  vec3 carried(vec3 c, float s, float age) {
    float y = max(c.y, 0.0), a = 0.75 * sin(y / 610.0 + 0.4) + y / 5200.0, h = 0.7 + y / 2600.0 + 0.35 * sin(y / 270.0 + 2.0);
    vec3 w = vec3(uWind.x * cos(a) - uWind.z * sin(a), 0.0, uWind.x * sin(a) + uWind.z * cos(a)) * h;
    float g = smoothstep(0.0, 120.0, s);
    return w * age
      + vec3(sin(s * 0.0083 + 1.0), 0.45 * sin(s * 0.0131), cos(s * 0.0107)) * min(age * 0.62, 24.0) * g
      + vec3(cos(s * 0.0291 + 2.3), 0.8 * sin(s * 0.0337 + 0.6), sin(s * 0.0253)) * min(age * 0.34, 8.5) * g
      + vec3(sin(s * 0.081), 0.9 * cos(s * 0.093 + 1.7), sin(s * 0.0717 + 4.0)) * min(age * 0.4, 2.6) * g;
  }`;
export class Trail {
  readonly mesh: THREE.Mesh; private readonly u; private readonly head = { x: 0, y: 0, z: 0 }; private readonly n: number; private readonly lasts: number; private readonly coast: number;
  constructor(parent: THREE.Object3D, mobile: boolean, look: TrailLook = {}) {
    const N = this.n = look.pieces ?? (mobile ? 170 : 320), last = this.lasts = look.last ?? LASTS; this.coast = look.coast ?? 2.4;
    const n = (N + 1) * 2, g = new THREE.BufferGeometry(), ix: number[] = [], edge = new Float32Array(n);
    for (let i = 0; i <= N; i++) { edge[i * 2] = -1; edge[i * 2 + 1] = 1; if (i < N) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute("aDir", new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute("aWhen", new THREE.BufferAttribute(new Float32Array(n * 2), 2)); g.setAttribute("aEdge", new THREE.BufferAttribute(edge, 1)); g.setIndex(ix);
    this.u = { ...shared(), uKeep: { value: 1 }, uT: { value: 0 }, uHead: { value: new THREE.Vector4() }, uWay: { value: new THREE.Vector3(0, 1, 0) }, uWind: { value: new THREE.Vector3() }, uBurn: { value: 0 }, uOut: { value: new THREE.Vector2(9, 2.4) }, uTail: { value: look.tail ?? 2.6 }, uWide: { value: look.width ?? 1 }, uThick: { value: look.thick ?? 1 }, uTint: { value: new THREE.Vector3(...(look.tint ?? [0.97, 0.962, 0.95])) } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true, defines: { STEPS: mobile ? 7 : 16 },
      vertexShader: /* glsl */ `
        attribute vec3 aDir; attribute vec2 aWhen; attribute float aEdge; uniform float uT, uTail, uWide; uniform vec2 uOut; uniform vec4 uHead; uniform vec3 uWind, uWay;
        varying vec3 vC, vDir, vP; varying vec4 vK; varying vec2 vThin;
        ${NEARER}
        ${CARRIED}
        void main() {
          // (not flown yet: where it's got to)
          bool yet = aWhen.x > uT; vec3 c = yet ? uHead.xyz : position, d = yet ? uWay : aDir; float s = yet ? uHead.w : aWhen.y, born = yet ? uT : aWhen.x, age = max(0.0, uT - born);
          float off = length(c - uHead.xyz), up = 1.0 + max(c.y, 0.0) / 5200.0;
          vec3 to0 = carried(c, s, age), on = carried(c + d * 6.0, s + 6.0, max(0.0, age - 0.01)); c += to0; d = normalize(d * 6.0 + (on - to0));
          // out of the nozzle as wide as that is, blown out many times over within a second, and from then on by the air's own turning
          float r = (0.55 + 5.2 * (1.0 - exp(-age / 0.3)) + 10.0 * (1.0 - exp(-age / 6.0)) + 0.5 * age + 7.0 * exp(-s / 70.0) * (1.0 - exp(-age / 1.6))) * up * uWide;
          // (never as thick in one place as in the next: it swells and narrows, more as it ages)
          r *= 1.0 + min(1.0, age * 0.7) * (0.17 * sin(s * 0.047 + 1.3) + 0.13 * sin(s * 0.0193 + 4.0) + 0.1 * sin(s * 0.113 + 0.4) + 0.06 * sin(s * 0.271 + 2.2));
          vec3 to = cameraPosition - c, side = cross(d, to); float l = length(side); side = l > 1e-3 ? side / l : vec3(1.0, 0.0, 0.0);
          float wide = max(r, length(to) * 0.0013), weak = mix(1.0, 0.16, smoothstep(uOut.x - 0.3, uOut.x + 0.12, born)) * (1.0 - smoothstep(uOut.x + 0.3, uOut.x + uOut.y, born));
          vThin = vec2(pow(r / wide, 0.6), weak * (0.12 * smoothstep(uTail, uTail + 1.6, off) + 0.88 * smoothstep(uTail + 7.0, uTail + 24.0, off))); vC = c; vDir = d; vP = c + side * aEdge * wide * 1.2; vK = vec4(wide, age, s, max(0.0, off - uTail));
          gl_Position = seen(vP);
        }`,
      fragmentShader: /* glsl */ `
        precision highp sampler3D;
        uniform sampler3D uNoise; uniform vec3 uDir, uSun, uSky, uTint; uniform float uT, uBurn, uThick, uKeep; varying vec3 vC, vDir, vP; varying vec4 vK; varying vec2 vThin;
        ${HAZE}
        void main() {
          float R = vK.x, age = vK.y; vec3 rd = normalize(vP - cameraPosition), d = normalize(vDir), o = vP - vC;
          // the stretch of this line of sight inside the smoke, a round bar just here
          vec3 op = o - d * dot(o, d), rp = rd - d * dot(rd, d); float a = max(dot(rp, rp), 0.02), b = dot(op, rp), h = b * b - a * (dot(op, op) - R * R); if (h <= 0.0) discard;
          float half_ = min(sqrt(h) / a, 3.0 * R), mid = -b / a, st = 2.0 * half_ / float(STEPS), t = mid - half_ + st * (0.5 + 0.7 * (grain() - 0.5));
          vec3 e1 = normalize(cross(d, vec3(0.31, 0.13, 0.94))), e2 = cross(d, e1); float dot_ = length(vP - cameraPosition) * 0.0012 / R, coarse = smoothstep(0.16, 0.9, dot_), fine = max(coarse, smoothstep(0.03, 0.2, dot_));
          float torn = smoothstep(9.0, ${(last * 0.9).toFixed(1)}, age), old = exp(-age / ${(last * 0.5).toFixed(1)}) * (1.0 - smoothstep(${(last * 0.6).toFixed(1)}, ${last.toFixed(1)}, age));
          float thick = 13.0 * uThick * vThin.y * old * pow(1.0 / (1.0 + age * 0.13), 0.8) * smoothstep(0.0, 9.0, vK.z) / R, keep = 1.0; vec3 sum = vec3(0.0);
          float mu = dot(rd, uDir), fore = 0.32 / pow(1.36 - 1.2 * mu, 1.5), glow = uBurn * (exp(-vK.w / 8.0) * 3.2 + exp(-vK.w / 34.0) * 0.8), grown = smoothstep(6.0, 17.0, R), young = 1.0 - smoothstep(2.2, 6.0, R);
          for (int i = 0; i < STEPS; i++, t += st) {
            vec3 x = o + rd * t; float ax = dot(x, d); vec3 r = x - d * ax; float q = dot(r, r) / (R * R); if (q >= 1.0) continue;
            // (billows about as long as it's wide: small ones while it's young, and larger as it spreads)
            float along = vK.z + ax; vec3 e = vec3(dot(r, e1), dot(r, e2), 0.0) / R; along += 4.0 * sin(along * 0.043) + 9.0 * sin(along * 0.0137 + 2.0); vec3 n1 = vec3(e.xy * 0.33, along / 31.0 - age * 0.012), n0 = vec3(e.xy * 0.3 + 0.7, along / 9.5 - age * 0.05), n2 = vec3(e.yx * 0.34 + 0.4, along / 74.0 + age * 0.004);
            float big = mix(mix(smoothstep(0.36, 0.84, texture(uNoise, n1).r), smoothstep(0.36, 0.84, texture(uNoise, n2).r), grown), 0.6, coarse), small = mix(texture(uNoise, mix(n1, n2, grown) * 3.1 + 0.3).g, 0.6, fine);
            if (young > 0.01) big = mix(big, mix(smoothstep(0.36, 0.84, texture(uNoise, n0).r), 0.6, coarse), young);
            float full = 1.0 - q, m = max(0.0, full * (1.85 - 0.25 * torn) - (1.0 - big) * (1.2 + 0.4 * torn) - (1.0 - small) * (0.62 + 0.18 * torn)); if (m <= 0.0) continue;
            // (what's between it and the sun: more of the smoke, the further round it is from it)
            float in_ = max(0.0, 0.66 - 0.72 * dot(r, uDir) / R) * full + m * 0.5, lit = exp(-in_ * 2.5 * (0.25 + 0.75 * old)), a1 = 1.0 - exp(-m * thick * st), up = r.y / R;
            vec3 light = uSun * (0.98 * lit * (0.76 + fore) + 0.1) + uSky * (0.42 + 0.3 * lit + 0.16 * up) + uSun * vec3(1.0, 0.82, 0.6) * 0.05 * max(0.0, -up) + ${FIRE} * glow * (0.35 + full);
            sum += keep * a1 * light; keep *= 1.0 - a1; if (keep < 0.03) break;
          }
          float al = 1.0 - keep; if (al * vThin.x < 0.004) discard;
          gl_FragColor = vec4(sum / al * uTint, al * vThin.x * uKeep * through(vP - cameraPosition));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.name = "missile's trail"; this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 6; parent.add(this.mesh);
  }
  /** how much of it's still to be seen, 1 … 0 (it's let go a little at a time) */
  set keep(k: number) { this.u.uKeep.value = Math.max(0, Math.min(1, k)); }
  /** a new one, along the way `f` goes */
  lay(f: Flight): void {
    this.keep = 1;
    const N = this.n, g = this.mesh.geometry, P = g.getAttribute("position") as THREE.BufferAttribute, D = g.getAttribute("aDir") as THREE.BufferAttribute, W = g.getAttribute("aWhen") as THREE.BufferAttribute, a = { x: 0, y: 0, z: 0 }, b = { x: 0, y: 0, z: 0 }; let s = 0, px = f.from[0], py = f.from[1], pz = f.from[2];
    for (let i = 0; i <= N; i++) {
      const t = this.until(f) * (i / N) ** 1.3; whereAt(f, t, a); whereAt(f, Math.max(0, t - STEP), b); const c = whereAt(f, t + STEP, { x: 0, y: 0, z: 0 }), dx = c.x - b.x, dy = c.y - b.y, dz = c.z - b.z, l = Math.hypot(dx, dy, dz) || 1; s += Math.hypot(a.x - px, a.y - py, a.z - pz); px = a.x; py = a.y; pz = a.z;
      for (const e of [0, 1]) { P.setXYZ(i * 2 + e, a.x, a.y, a.z); D.setXYZ(i * 2 + e, dx / l, dy / l, dz / l); W.setXY(i * 2 + e, t, s); }
    }
    P.needsUpdate = D.needsUpdate = W.needsUpdate = true;
  }
  /** the last of it's left then, s after it was fired */
  private until(f: Flight): number { return Math.min(f.time, f.burn + this.coast); }
  /** `t` s after it was fired (it stopped at `end`) */
  update(f: Flight, t: number, end: number, windX: number, windZ: number, far: number): void {
    const until = this.until(f), N = this.n; this.mesh.visible = t >= 0 && t < until + this.lasts; if (!this.mesh.visible) return; const u = this.u, q = Math.min(t, until, end), h = whereAt(f, q, this.head), x = h.x, y = h.y, z = h.z; whereAt(f, Math.max(0, q - 0.05), h); u.uWay.value.set(x - h.x, y - h.y, z - h.z).normalize(); if (!u.uWay.value.lengthSq()) u.uWay.value.set(0, 1, 0);
    // (stopped short: the smoke goes no further than it did)
    const W = this.mesh.geometry.getAttribute("aWhen") as THREE.BufferAttribute; let k = 0; while (k < N && W.getX(k * 2) < q) k++;
    const p = Math.max(0, k - 1) * 2, w0 = W.getX(p), w1 = W.getX(k * 2), s0 = W.getY(p), s = s0 + (W.getY(k * 2) - s0) * (w1 > w0 ? Math.min(1, (q - w0) / (w1 - w0)) : 1); u.uHead.value.set(x, y, z, s); this.mesh.geometry.setDrawRange(0, Math.max(1, k) * 6);
    u.uT.value = t; u.uOut.value.set(f.burn, this.coast); u.uBurn.value = t < Math.min(f.burn, end) ? 1 : 0; u.uWind.value.set(windX, 0, windZ); u.uFar.value = far;
  }
  hide(): void { this.mesh.visible = false; }
}

/** the smoke where one's burst: thrown out in lobes, further one way than another; fire in its folds for a moment, sooty in the middle, thinner and paler outside */
const BALL = 48;
export class Burst {
  readonly mesh: THREE.Mesh; private readonly u; private was = Infinity;
  constructor(parent: THREE.Object3D, mobile: boolean) {
    this.u = { ...shared(), uKeep: { value: 1 }, uT: { value: 0 }, uAt: { value: new THREE.Vector3() }, uR: { value: 1 }, uCools: { value: 0.6 }, uSeed: { value: new THREE.Vector3() } };
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, fog: true, defines: { STEPS: mobile ? 12 : 40 },
      vertexShader: /* glsl */ `
        uniform vec3 uAt; uniform float uR; varying vec3 vP;
        ${NEARER}
        void main() { vec3 x = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), y = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); vP = uAt + (x * position.x + y * position.y) * uR * 1.08; gl_Position = seen(vP); }`,
      fragmentShader: /* glsl */ `
        precision highp sampler3D;
        uniform sampler3D uNoise; uniform vec3 uDir, uSun, uSky, uAt, uSeed; uniform float uT, uR, uCools, uKeep; varying vec3 vP;
        ${HAZE}
        void main() {
          vec3 rd = normalize(vP - cameraPosition), o = vP - uAt; float b = dot(o, rd), h = b * b - dot(o, o) + uR * uR; if (h <= 0.0) discard;
          float st = 2.0 * sqrt(h) / float(STEPS), t = -b - sqrt(h) + st * (0.5 + 0.7 * (grain() - 0.5)), keep = 1.0, hot = exp(-uT * uCools), torn = smoothstep(3.0, 30.0, uT), old = exp(-uT / 18.0) * (1.0 - smoothstep(${(BALL - 16).toFixed(1)}, ${BALL.toFixed(1)}, uT)); vec3 sum = vec3(0.0);
          float mu = dot(rd, uDir), fore = 0.32 / pow(1.36 - 1.2 * mu, 1.5), coarse = smoothstep(0.1, 0.6, length(vP - cameraPosition) * 0.0012 / uR);
          for (int i = 0; i < STEPS; i++, t += st) {
            vec3 x = (o + rd * t) / uR; float l = length(x); if (l >= 1.0) continue; vec3 w = x / max(l, 1e-3);
            // (how far it was thrown that way; billows, turning outward as it slows)
            float reach = 0.4 + 0.36 * smoothstep(0.38, 0.8, texture(uNoise, w * 0.31 + uSeed).r) + 0.26 * smoothstep(0.35, 0.85, texture(uNoise, w * 0.83 + uSeed.yzx).r); if (l >= reach) continue; float q = l / reach;
            vec3 n = x * 0.95 - w * log(1.0 + uT * 2.0) * 0.05 + uSeed.zxy; float big = smoothstep(0.36, 0.84, texture(uNoise, n).r), small = mix(texture(uNoise, n * 2.9 + 0.2).g, 0.6, coarse), m = max(0.0, (1.0 - q * q) * (2.3 - 0.6 * torn) - (1.0 - big) * (1.5 + 0.5 * torn) - (1.0 - small) * (0.75 + 0.25 * torn)); if (m <= 0.0) continue;
            float lit = exp(-(max(0.0, 0.62 - 0.75 * dot(x, uDir) / reach) * (1.0 - q * q) + m * 0.55) * 2.3 * (0.3 + 0.7 * old)), a1 = 1.0 - exp(-m * 19.0 * old * st / uR), soot = mix(0.2, 0.78, smoothstep(0.25, 1.0, q * 0.75 + 0.45 * torn));
            // (the fire's in the folds: where the smoke's thin over it, it shows; it goes out from the outside in)
            float fire = hot * smoothstep(0.62, 0.0, m * 0.3 + q * 0.34 + (1.0 - hot) * 0.36);
            sum += keep * a1 * ((uSun * (0.95 * lit * (0.75 + fore) + 0.1) + uSky * (0.42 + 0.34 * lit + 0.14 * w.y)) * soot * vec3(1.0, 0.975, 0.95) + mix(vec3(1.0, 0.16, 0.02), vec3(1.0, 0.62, 0.24), fire * fire) * fire * fire * (9.0 + 26.0 * exp(-uT * 9.0))); keep *= 1.0 - a1; if (keep < 0.03) break;
          }
          float al = 1.0 - keep; if (al < 0.004) discard;
          gl_FragColor = vec4(sum / al, al * uKeep * through(vP - cameraPosition));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.name = "missile's burst"; this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 6; parent.add(this.mesh);
  }
  /** `size`: how big a one (1: a Patriot's) */
  update(x: number, y: number, z: number, t: number, windX: number, windZ: number, far: number, size = 1, cools = 0.6): void {
    this.u.uCools.value = cools;
    // (each one a shape of its own)
    if (t < this.was) this.u.uSeed.value.set((x * 0.0137) % 1, (y * 0.0171) % 1, (z * 0.0119) % 1); this.was = t;
    this.mesh.visible = t >= 0 && t < BALL; if (!this.mesh.visible) return; const k = t * (0.7 + y / 3500);
    this.u.uAt.value.set(x + windX * k, y - Math.min(t * 0.4, 9) * size, z + windZ * k); this.u.uR.value = size * (22 + 225 * (1 - Math.exp(-t * 6.5)) + 42 * Math.sqrt(t)); this.u.uT.value = t; this.u.uFar.value = far;
  }
  set keep(k: number) { this.u.uKeep.value = Math.max(0, Math.min(1, k)); }
  hide(): void { this.mesh.visible = false; this.was = Infinity; this.keep = 1; }
}

/** What's left of it, falling: bits flung out of the burst, each drawing its own thread of smoke, glowing at first, slowed by the air and bent down by their weight. */
const FALLS = 13;
export class Bits {
  readonly mesh: THREE.Mesh; private readonly u;
  constructor(parent: THREE.Object3D, mobile: boolean) {
    const many = mobile ? 12 : 34, long = mobile ? 12 : 22, g = new THREE.BufferGeometry(), at: number[] = [], vel: number[] = [], ix: number[] = []; let s = 91; const r = () => (s = (s * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < many; i++) {
      const y = r() * 2 - 1, a = r() * 2 * Math.PI, h = Math.sqrt(1 - y * y), v = 40 + 190 * r() ** 1.6, w = [h * Math.cos(a) * v, y * v, h * Math.sin(a) * v, 0.3 + r() * 0.75];
      for (let k = 0; k <= long; k++) { const o = at.length / 3; at.push(-1, k / long, i, 1, k / long, i); vel.push(...w, ...w); if (k < long) ix.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    }
    g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3)); g.setAttribute("aVel", new THREE.Float32BufferAttribute(vel, 4)); g.setIndex(ix);
    this.u = { ...shared(), uT: { value: 0 }, uAt: { value: new THREE.Vector3() }, uWay: { value: new THREE.Vector3() }, uWind: { value: new THREE.Vector3() } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
      vertexShader: /* glsl */ `
        attribute vec4 aVel; uniform float uT; uniform vec3 uAt, uWay, uWind; varying vec3 vP, vQ; varying vec2 vA;
        ${NEARER}
        vec3 gone(float t) { float k = aVel.w, e = (1.0 - exp(-k * t)) / k; vec3 p = (aVel.xyz + uWay) * e; p.y -= 9.81 / k * (t - e); return p; }
        void main() {
          // from where it is back to where it was a little while ago
          float back = min(uT, 3.6) * position.y, t = max(0.0, uT - back); vec3 c = uAt + gone(t) + uWind * back, d = gone(t + 0.05) - gone(max(0.0, t - 0.05)), to = cameraPosition - c, side = normalize(cross(d, to) + vec3(1e-4, 0.0, 0.0));
          float r = 0.6 + 5.0 * back, w = max(r, length(to) * 0.0009); vA = vec2(r / w * (1.0 - smoothstep(0.55, 1.0, position.y)) * (1.0 - smoothstep(${(FALLS - 5).toFixed(1)}, ${FALLS.toFixed(1)}, uT)) * exp(-back * 0.7), exp(-back * 5.0) * exp(-uT * 0.75)); vQ = vec3(position.x, position.y * min(uT, 3.6) * 3.0, position.z * 7.31); vP = c + side * position.x * w; gl_Position = seen(vP);
        }`,
      fragmentShader: /* glsl */ `
        precision highp sampler3D;
        uniform sampler3D uNoise; uniform vec3 uSun, uSky; varying vec3 vP, vQ; varying vec2 vA;
        ${HAZE}
        void main() {
          float n = texture(uNoise, vec3(vQ.x * 0.12, vQ.y * 0.16, vQ.z * 0.21)).r, a = max(0.0, (1.0 - vQ.x * vQ.x) * 1.3 - (1.0 - n) * 0.9) * vA.x * 0.75, hot = vA.y * (1.0 - vQ.x * vQ.x); if (a + hot < 0.004) discard;
          a = max(a, min(1.0, hot)); gl_FragColor = vec4((uSun * 0.5 + uSky * 0.6) * 0.62 + ${FIRE} * hot * 7.0, a * through(vP - cameraPosition));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.name = "bits of a missile"; this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 6; parent.add(this.mesh);
  }
  /** `t` s after it burst at (x, y, z), going (vx, vy, vz) */
  update(x: number, y: number, z: number, vx: number, vy: number, vz: number, t: number, windX: number, windZ: number, far: number): void {
    this.mesh.visible = t >= 0 && t < FALLS; if (!this.mesh.visible) return; this.u.uAt.value.set(x, y, z); this.u.uWay.value.set(vx, vy, vz).multiplyScalar(0.12); this.u.uWind.value.set(windX, 0, windZ); this.u.uT.value = t; this.u.uFar.value = far;
  }
  hide(): void { this.mesh.visible = false; }
}

/** The sand itself round a launcher as one goes: grit and small stones jumping where the ground shakes, again and again, lower each time; and fine dust shaken loose, which hangs and drifts. Out to 90 m, the nearer the more. */
const JUMPS = 9;
export class Grit {
  readonly points: THREE.Points; private readonly u;
  constructor(parent: THREE.Object3D, mobile: boolean) {
    const n = mobile ? 700 : 3600, at: number[] = [], how: number[] = [], g = new THREE.BufferGeometry(); let s = 17; const r = () => (s = (s * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < n; i++) { const a = r() * 2 * Math.PI, d = 3 + 87 * r() ** 0.8; at.push(Math.cos(a) * d, 0, Math.sin(a) * d); how.push(r(), r(), r() < 0.35 ? 0 : 1, 0.4 + r()); }
    g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3)); g.setAttribute("aHow", new THREE.Float32BufferAttribute(how, 4));
    this.u = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uSun: ENV.lightCol, uSky: ENV.lightSky, uT: { value: 0 }, uWind: { value: new THREE.Vector3() }, uHigh: { value: 900 } };
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, fog: true,
      vertexShader: /* glsl */ `
        attribute vec4 aHow; uniform float uT, uHigh; uniform vec3 uWind; varying float vA, vDust;
        #include <fog_pars_vertex>
        void main() {
          float d = length(position.xz), near = exp(-d / 38.0), t = uT - d / 343.0 - aHow.x * 0.25; vDust = aHow.z; vec3 p = position, out_ = vec3(position.x, 0.0, position.z) / d; float px;
          if (aHow.z < 0.5) {
            // a stone: thrown up over and over while the ground shakes, each time less
            float shook = exp(-max(t, 0.0) * 0.55), one = 0.16 + 0.5 * aHow.y, k = floor(max(t, 0.0) / one), q = fract(max(t, 0.0) / one), v = (0.8 + 4.4 * fract(aHow.x * 17.0 + k * 0.618)) * near * exp(-k * one * 0.55);
            p.y += min(v * one * 2.0 * q * (1.0 - q), 4.9 * one * one * q * (1.0 - q)) + 0.015; p += out_ * v * 0.09 * (k + q); px = 0.022 + 0.045 * aHow.w * aHow.w; vA = step(0.0, t) * smoothstep(0.02, 0.09, shook * near + 0.02);
          } else {
            // dust: up off the sand, slowed, then away on the wind, spreading
            float q = max(t, 0.0), e = 1.0 - exp(-q * 1.7); p.y += (0.15 + 1.9 * aHow.y) * near * e + 0.05 * q * aHow.w; p += out_ * (1.0 + 5.0 * aHow.x) * near * e + uWind * 0.55 * q * smoothstep(0.0, 2.0, q); float haze = step(1.05, aHow.w);
            // (most of it grains you can make out, dancing; the rest too fine for that: a haze)
            p += vec3(sin(q * 5.0 + aHow.x * 40.0), 0.6 * sin(q * 6.1 + aHow.y * 40.0), cos(q * 4.6 + aHow.x * 70.0)) * 0.1 * e; px = mix(0.022 + 0.05 * fract(aHow.x * 31.0), (0.7 + 0.9 * fract(aHow.x * 31.0)) * (0.5 + 0.35 * q), haze); vA = step(0.0, t) * smoothstep(0.0, 0.3, q) * exp(-q * 0.36) * mix(0.25 + 0.75 * near, 0.03 + 0.2 * near, haze);
          }
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition; float size = px * uHigh * projectionMatrix[1][1] * 0.5 / max(0.5, -mvPosition.z); gl_PointSize = clamp(size, 1.0, 180.0); vA *= min(1.0, size * size + 0.15) * smoothstep(0.4, 2.2, -mvPosition.z); if (vA < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uSun, uSky; varying float vA, vDust;
        #include <common>
        #include <fog_pars_fragment>
        void main() {
          vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q); if (r > 1.0) discard;
          gl_FragColor = vec4((uSun * 0.75 + uSky * 0.7) * mix(vec3(0.2, 0.15, 0.1), vec3(0.86, 0.75, 0.58), vDust), vA * mix(1.0, (1.0 - r) * (1.0 - r), vDust));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    }));
    this.points.name = "grit"; this.points.frustumCulled = false; this.points.visible = false; this.points.renderOrder = 5; parent.add(this.points);
    this.points.onBeforeRender = q => { this.u.uHigh.value = q.getDrawingBufferSize(SIZE).y; };
  }
  /** `t` s after one went, from the launcher at (x, y, z) */
  update(x: number, y: number, z: number, t: number, windX: number, windZ: number): void { this.points.visible = t >= 0 && t < JUMPS; if (!this.points.visible) return; this.points.position.set(x, y, z); this.u.uT.value = t; this.u.uWind.value.set(windX, 0, windZ); }
  hide(): void { this.points.visible = false; }
}
const SIZE = new THREE.Vector2();

/** What shines: added to what's behind it, all in one go. A `ring` is the shock of a burst, a thin shell of air seen edge on; a `star` faces you; a `flame` lies along its way; a `pool` is light on the ground. */
export type Glow = "star" | "flame" | "pool" | "ring";
const MOST = 40;
export class Glows {
  readonly mesh: THREE.Mesh; private readonly at: THREE.InstancedBufferAttribute; private readonly way: THREE.InstancedBufferAttribute; private readonly col: THREE.InstancedBufferAttribute; private readonly g = new THREE.InstancedBufferGeometry(); private n = 0; private readonly u = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uFar: { value: 5000 }, uTime: { value: 0 } };
  constructor(parent: THREE.Object3D) {
    this.g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); this.g.setIndex([0, 1, 2, 0, 2, 3]);
    const a = (k: string) => { const b = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4); b.setUsage(THREE.DynamicDrawUsage); this.g.setAttribute(k, b); return b; }; this.at = a("iAt"); this.way = a("iWay"); this.col = a("iCol");
    this.mesh = new THREE.Mesh(this.g, new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
      vertexShader: /* glsl */ `
        attribute vec4 iAt, iWay, iCol; varying vec2 vQ; varying vec4 vCol; varying vec3 vP;
        ${NEARER}
        void main() {
          vQ = position.xy; vCol = iCol; vec3 to = cameraPosition - iAt.xyz; float far = length(to); vec3 x = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), y = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          if (iCol.w < 0.5 || iCol.w > 2.5) { float r = max(iAt.w, far * 0.0065); vCol.rgb *= iCol.w > 2.5 ? 1.0 : min(1.0, iAt.w / r * 4.0); vP = iAt.xyz + (x * position.x + y * position.y) * r; }
          else if (iCol.w < 1.5) { vec3 s = cross(iWay.xyz, to); s /= max(length(s), 1e-3); float w = max(iAt.w, far * 0.0009); vP = iAt.xyz + s * position.x * w - iWay.xyz * (position.y * 0.5 + 0.42) * iWay.w; }
          else vP = iAt.xyz + vec3(position.x, 0.0, position.y) * iAt.w;
          gl_Position = seen(vP);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vQ; varying vec4 vCol; varying vec3 vP; uniform float uTime;
        ${HAZE}
        void main() {
          float r = dot(vQ, vQ), a;
          if (vCol.w < 0.5) { if (r > 1.0) discard; float q = sqrt(r); a = (exp(-q * 7.0) * 0.55 + exp(-r * 90.0)) * (1.0 - q) * (1.0 - q); }
          else if (vCol.w < 1.5) {
            // the jet: squeezed and let out again and again as it leaves faster than sound, brightest where it's squeezed; then it frays out
            float t = vQ.y * 0.5 + 0.5, beat = cos(t * 34.0) * (1.0 - smoothstep(0.1, 0.6, t)), w = (0.36 + 0.2 * smoothstep(0.0, 0.3, t) - 0.38 * smoothstep(0.35, 1.0, t) - 0.1 * beat) * smoothstep(-0.02, 0.02, t);
            float x = vQ.x / max(w, 0.02), core = exp(-x * x * 5.0), hull = exp(-x * x * 1.7); a = 1.0;
            float torn = 0.72 + 0.28 * sin(t * 23.0 - uTime * 61.0 + sin(vQ.x * 3.0) * 1.5) * sin(t * 11.0 - uTime * 37.0), on = pow(1.0 - t, 1.25) * smoothstep(0.0, 0.015, t);
            vec3 c = vec3(1.0, 0.3, 0.05) * hull * 0.75 * torn + vec3(1.0, 0.58, 0.16) * core * 0.95 * torn + vec3(1.0, 0.9, 0.66) * exp(-x * x * 11.0) * (0.55 + 2.1 * max(0.0, beat)) * (1.0 - smoothstep(0.25, 0.8, t));
            gl_FragColor = vec4(c * vCol.r * on * a * through(vP - cameraPosition), 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            return;
          }
          else if (vCol.w > 2.5) { if (r > 1.0) discard; float q = sqrt(r); a = smoothstep(0.86, 0.985, q) * smoothstep(1.0, 0.985, q) + 0.05 * q * q; }
          else { if (r > 1.0) discard; a = pow(1.0 - r, 2.0) / (1.0 + 14.0 * r); }
          gl_FragColor = vec4(vCol.rgb * a * through(vP - cameraPosition), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.name = "missiles' light"; this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 7; parent.add(this.mesh);
  }
  begin(far: number): void { this.n = 0; this.u.uTime.value = performance.now() / 1000 % 1000; this.u.uFar.value = far; }
  add(kind: Glow, x: number, y: number, z: number, size: number, bright: number, warm = 0, way?: THREE.Vector3, long = 0): void {
    if (this.n >= MOST || bright < 0.004) return; const i = this.n++; this.at.setXYZW(i, x, y, z, size); if (way) this.way.setXYZW(i, way.x, way.y, way.z, long);
    this.col.setXYZW(i, bright, bright * (0.84 - 0.3 * warm), bright * (0.62 - 0.46 * warm), kind === "star" ? 0 : kind === "flame" ? 1 : kind === "pool" ? 2 : 3);
  }
  done(): void { this.mesh.visible = this.n > 0; this.g.instanceCount = this.n; if (this.n) this.at.needsUpdate = this.way.needsUpdate = this.col.needsUpdate = true; }
}

/**
 * A motor burning, seen from `off` m: its fuel's flame, long and pulsing, and hardly any glare about it; only from so far off that the
 * flame's too small to see is there a point of light in its place.
 */
export function burning(g: Glows, x: number, y: number, z: number, way: THREE.Vector3, wide: number, long: number, how: number, off: number, night: number): void {
  const away = THREE.MathUtils.smoothstep(off, 250, 1800);
  g.add("flame", x, y, z, wide, 2.3 * how, 0.5, way, long);
  if (night < 0.5) g.add("flame", x, y, z, wide * 0.8, 1.6 * how * (1 - night), 0.5, way, long * 0.8);
  g.add("star", x - way.x * 1.2, y - way.y * 1.2, z - way.z * 1.2, 1.6 + 4 * night + 9 * away, (0.35 + 0.25 * night + (1.7 + 1.6 * night) * away) * how, 0.6);
  if (night > 0.05) g.add("star", x - way.x * 4, y - way.y * 4, z - way.z * 4, 26 + 40 * away, 0.22 * night * how, 0.8);
}

/** The blow of a thing going off on the ground: a low wall of sand it tears up, running out every way as fast as the blow does, slower and thinner the further it's got; laid over the ground as it lies. */
export class Shock {
  static readonly LASTS = 7; readonly mesh: THREE.Mesh; private readonly u; private readonly n: number; of: unknown = null; done = true; private static readonly REACH = 620;
  constructor(parent: THREE.Object3D, mobile: boolean) {
    const N = this.n = mobile ? 48 : 96, g = new THREE.BufferGeometry(), at: number[] = [], ix: number[] = [], R = 5;
    for (let i = 0; i <= N; i++) for (let k = 0; k < R; k++) { at.push(i / N * 2 * Math.PI, k / (R - 1), 0); if (i < N && k < R - 1) { const a = i * R + k, b = a + R; ix.push(a, b, a + 1, b, b + 1, a + 1); } }
    g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3)); g.setAttribute("aHigh", new THREE.BufferAttribute(new Float32Array((N + 1) * R * 4), 4)); g.setIndex(ix);
    this.u = { ...shared(), uT: { value: 0 }, uAt: { value: new THREE.Vector3() }, uWind: { value: new THREE.Vector3() } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
      vertexShader: /* glsl */ `
        attribute vec4 aHigh; uniform vec3 uAt, uWind; uniform float uT; varying vec3 vP, vQ; varying float vA;
        ${NEARER}
        void main() {
          float r = ${Shock.REACH.toFixed(1)} * (1.0 - exp(-uT * 0.95)) + 14.0, k = r / ${Shock.REACH.toFixed(1)} * 4.0, up = position.y;
          float ground = k < 1.0 ? mix(uAt.y, aHigh.x, k) : k < 2.0 ? mix(aHigh.x, aHigh.y, k - 1.0) : k < 3.0 ? mix(aHigh.y, aHigh.z, k - 2.0) : mix(aHigh.z, aHigh.w, min(1.0, k - 3.0));
          // (it leans the way it runs, and curls back at the top)
          float high = (7.0 + 15.0 * (1.0 - exp(-uT * 1.6)) + 1.2 * uT) * (1.0 + 0.25 * sin(position.x * 9.0) + 0.15 * sin(position.x * 23.0 + 1.0)), out_ = r + high * (0.55 * sin(up * 2.6) - 0.75 * up * up);
          vec3 w = vec3(sin(position.x), 0.0, cos(position.x)); vP = vec3(uAt.x, ground - 2.5, uAt.z) + w * out_ + vec3(0.0, high * up, 0.0) + uWind * uT * 0.6; vQ = vec3(position.x * r * 0.03, up * high * 0.045, r * 0.012); vA = up; gl_Position = seen(vP);
        }`,
      fragmentShader: /* glsl */ `
        precision highp sampler3D;
        uniform sampler3D uNoise; uniform vec3 uSun, uSky; uniform float uT; varying vec3 vP, vQ; varying float vA;
        ${HAZE}
        void main() {
          float big = texture(uNoise, vQ * 0.32).r, small = texture(uNoise, vQ * 1.1 + 0.3).g, a = smoothstep(0.25, 0.8, big * 0.75 + small * 0.4 - vA * 0.55 + 0.12) * (1.0 - smoothstep(0.55, 1.0, vA));
          a *= 0.85 * exp(-uT * 0.42) * (1.0 - smoothstep(${(Shock.LASTS - 2).toFixed(1)}, ${Shock.LASTS.toFixed(1)}, uT)) * smoothstep(1.0, 9.0, length(vP - cameraPosition)); if (a < 0.004) discard;
          gl_FragColor = vec4((uSun * (0.45 + 0.6 * small) + uSky * 0.6) * vec3(0.9, 0.7, 0.48), a * through(vP - cameraPosition));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.name = "a blast's wave"; this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 5; parent.add(this.mesh);
  }
  /** a new one, from there, over that ground */
  lay(at: readonly [number, number, number], heightAt: (x: number, z: number) => number): void {
    const H = this.mesh.geometry.getAttribute("aHigh") as THREE.BufferAttribute, R = H.count / (this.n + 1); this.u.uAt.value.set(...at);
    for (let i = 0; i <= this.n; i++) { const t = i / this.n * 2 * Math.PI, h = [1, 2, 3, 4].map(k => { const r = Shock.REACH * k / 4, y = heightAt(at[0] + Math.sin(t) * r, at[2] + Math.cos(t) * r); return Number.isFinite(y) ? y : at[1]; }); for (let k = 0; k < R; k++) H.setXYZW(i * R + k, h[0]!, h[1]!, h[2]!, h[3]!); }
    H.needsUpdate = true; this.done = false;
  }
  update(t: number, far: number, windX: number, windZ: number): void { this.mesh.visible = t >= 0 && t < Shock.LASTS; this.done = t >= Shock.LASTS - 0.2; this.u.uT.value = t; this.u.uFar.value = far; this.u.uWind.value.set(windX, 0, windZ); }
  hide(): void { this.mesh.visible = false; this.done = true; this.of = null; }
}
