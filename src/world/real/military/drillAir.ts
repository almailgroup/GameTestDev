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
const FIRE = "vec3(1.0, 0.52, 0.2)";
const shared = () => ({ ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uNoise: ENV.cloudNoise, uDir: ENV.lightDir, uSun: ENV.lightCol, uSky: ENV.lightSky, uFar: { value: 5000 } });

/** how long a trail lasts, s, and how many pieces it's drawn in */
const LASTS = 64, PIECES = 150;
export class Trail {
  readonly mesh: THREE.Mesh; private readonly u; private readonly head = { x: 0, y: 0, z: 0 };
  constructor(parent: THREE.Object3D, mobile: boolean) {
    const n = (PIECES + 1) * 2, g = new THREE.BufferGeometry(), ix: number[] = [], edge = new Float32Array(n);
    for (let i = 0; i <= PIECES; i++) { edge[i * 2] = -1; edge[i * 2 + 1] = 1; if (i < PIECES) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute("aDir", new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute("aWhen", new THREE.BufferAttribute(new Float32Array(n * 2), 2)); g.setAttribute("aEdge", new THREE.BufferAttribute(edge, 1)); g.setIndex(ix);
    this.u = { ...shared(), uT: { value: 0 }, uHead: { value: new THREE.Vector4() }, uWay: { value: new THREE.Vector3(0, 1, 0) }, uWind: { value: new THREE.Vector3() }, uBurn: { value: 0 } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true, defines: { STEPS: mobile ? 5 : 9 },
      vertexShader: /* glsl */ `
        attribute vec3 aDir; attribute vec2 aWhen; attribute float aEdge; uniform float uT; uniform vec4 uHead; uniform vec3 uWind, uWay;
        varying vec3 vC, vDir, vP; varying vec4 vK; varying float vThin;
        ${NEARER}
        void main() {
          // (not flown yet: where it's got to)
          bool yet = aWhen.x > uT; vec3 c = yet ? uHead.xyz : position, d = yet ? uWay : aDir; float s = yet ? uHead.w : aWhen.y, age = yet ? 0.0 : uT - aWhen.x;
          float off = length(c - uHead.xyz);
          float bend = min(age * 0.55, 16.0) * smoothstep(0.0, 160.0, s);
          // carried by the wind, more of it higher up, and bent about by it
          c += uWind * age * (0.7 + c.y / 3500.0) + vec3(sin(s * 0.0093 + 1.0), 0.35 * sin(s * 0.0147), cos(s * 0.0117)) * bend;
          d = normalize(d + vec3(0.0093 * cos(s * 0.0093 + 1.0), 0.0051 * cos(s * 0.0147), -0.0117 * sin(s * 0.0117)) * bend);
          float r = (0.9 + 4.6 * (1.0 - exp(-age / 4.0)) + 0.26 * age) * (1.0 + max(c.y, 0.0) / 5000.0);
          vec3 to = cameraPosition - c, side = cross(d, to); float l = length(side); side = l > 1e-3 ? side / l : vec3(1.0, 0.0, 0.0);
          float wide = max(r, length(to) * 0.0007); vThin = r / wide; vC = c; vDir = d; vP = c + side * aEdge * wide * 1.2; vK = vec4(wide, age, s, off);
          gl_Position = seen(vP);
        }`,
      fragmentShader: /* glsl */ `
        precision highp sampler3D;
        uniform sampler3D uNoise; uniform vec3 uDir, uSun, uSky; uniform float uT, uBurn; varying vec3 vC, vDir, vP; varying vec4 vK; varying float vThin;
        ${HAZE}
        void main() {
          float R = vK.x, age = vK.y; vec3 rd = normalize(vP - cameraPosition), d = normalize(vDir), o = vP - vC;
          // the stretch of this line of sight inside the smoke, a round bar just here
          vec3 op = o - d * dot(o, d), rp = rd - d * dot(rd, d); float a = max(dot(rp, rp), 0.02), b = dot(op, rp), h = b * b - a * (dot(op, op) - R * R); if (h <= 0.0) discard;
          float half_ = min(sqrt(h) / a, 3.0 * R), mid = -b / a, st = 2.0 * half_ / float(STEPS), t = mid - half_ + st * grain();
          vec3 e1 = normalize(cross(d, vec3(0.31, 0.13, 0.94))), e2 = cross(d, e1); float dot_ = length(vP - cameraPosition) * 0.0012 / R, coarse = smoothstep(0.12, 0.7, dot_);
          float old = exp(-age / 24.0) * (1.0 - smoothstep(${(LASTS - 22).toFixed(1)}, ${LASTS.toFixed(1)}, age)), thick = 5.5 * old * pow(1.0 / (1.0 + age * 0.16), 0.8) * smoothstep(0.0, 26.0, vK.z) / R, keep = 1.0; vec3 sum = vec3(0.0);
          float mu = dot(rd, uDir), fore = 0.32 / pow(1.36 - 1.2 * mu, 1.5), glow = uBurn * exp(-vK.w / 22.0) * 7.0;
          for (int i = 0; i < STEPS; i++, t += st) {
            vec3 x = o + rd * t; float ax = dot(x, d); vec3 r = x - d * ax; float q = dot(r, r) / (R * R); if (q >= 1.0) continue;
            vec3 n = vec3(dot(r, e1) / R, dot(r, e2) / R, (vK.z + ax) / 7.5) * 0.24 + vec3(0.0, 0.0, uT * 0.004);
            float big = mix(smoothstep(0.38, 0.86, texture(uNoise, n).r), 0.6, coarse), small = mix(texture(uNoise, n * 2.7 + 0.3).g, 0.6, max(coarse, smoothstep(0.03, 0.2, dot_)));
            float full = 1.0 - q, m = max(0.0, full * 1.55 - (1.0 - big) * 0.95 - (1.0 - small) * 0.4); if (m <= 0.0) continue;
            // (what's between it and the sun: more of the smoke, the further round it is from it)
            float in_ = max(0.0, 0.62 - 0.62 * dot(r, uDir) / R) * full + m * 0.35, lit = exp(-in_ * 1.7 * old), a1 = 1.0 - exp(-m * thick * st);
            vec3 light = uSun * (0.85 * lit * (0.75 + fore) + 0.16) + uSky * (0.55 + 0.35 * lit) + ${FIRE} * glow;
            sum += keep * a1 * light; keep *= 1.0 - a1; if (keep < 0.03) break;
          }
          float al = 1.0 - keep; if (al * vThin < 0.004) discard;
          gl_FragColor = vec4(sum / al * vec3(0.95, 0.94, 0.925), al * vThin * through(vP - cameraPosition));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.name = "missile's trail"; this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 6; parent.add(this.mesh);
  }
  /** a new one, along the way `f` goes */
  lay(f: Flight): void {
    const g = this.mesh.geometry, P = g.getAttribute("position") as THREE.BufferAttribute, D = g.getAttribute("aDir") as THREE.BufferAttribute, W = g.getAttribute("aWhen") as THREE.BufferAttribute, a = { x: 0, y: 0, z: 0 }, b = { x: 0, y: 0, z: 0 }; let s = 0, px = f.from[0], py = f.from[1], pz = f.from[2];
    for (let i = 0; i <= PIECES; i++) {
      const t = f.burn * (i / PIECES) ** 1.15; whereAt(f, t, a); whereAt(f, Math.max(0, t - STEP), b); const c = whereAt(f, t + STEP, { x: 0, y: 0, z: 0 }), dx = c.x - b.x, dy = c.y - b.y, dz = c.z - b.z, l = Math.hypot(dx, dy, dz) || 1; s += Math.hypot(a.x - px, a.y - py, a.z - pz); px = a.x; py = a.y; pz = a.z;
      for (const e of [0, 1]) { P.setXYZ(i * 2 + e, a.x, a.y, a.z); D.setXYZ(i * 2 + e, dx / l, dy / l, dz / l); W.setXY(i * 2 + e, t, s); }
    }
    P.needsUpdate = D.needsUpdate = W.needsUpdate = true;
  }
  /** `t` s after it was fired (it stopped at `end`) */
  update(f: Flight, t: number, end: number, windX: number, windZ: number, far: number): void {
    this.mesh.visible = t >= 0 && t < f.burn + LASTS; if (!this.mesh.visible) return; const u = this.u, q = Math.min(t, f.burn, end), h = whereAt(f, q, this.head), x = h.x, y = h.y, z = h.z; whereAt(f, Math.max(0, q - 0.05), h); u.uWay.value.set(x - h.x, y - h.y, z - h.z).normalize(); if (!u.uWay.value.lengthSq()) u.uWay.value.set(0, 1, 0);
    // (stopped short: the smoke goes no further than it did)
    const W = this.mesh.geometry.getAttribute("aWhen") as THREE.BufferAttribute; let k = 0; while (k < PIECES && W.getX(k * 2) < q) k++; const s = W.getY(k * 2); u.uHead.value.set(x, y, z, s); this.mesh.geometry.setDrawRange(0, Math.max(1, k) * 6);
    u.uT.value = t; u.uBurn.value = t < Math.min(f.burn, end) ? 1 : 0; u.uWind.value.set(windX, 0, windZ); u.uFar.value = far;
  }
  hide(): void { this.mesh.visible = false; }
}

/** the smoke where one's burst */
const BALL = 44;
export class Burst {
  readonly mesh: THREE.Mesh; private readonly u;
  constructor(parent: THREE.Object3D, mobile: boolean) {
    this.u = { ...shared(), uT: { value: 0 }, uAt: { value: new THREE.Vector3() }, uR: { value: 1 } };
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, fog: true, defines: { STEPS: mobile ? 7 : 14 },
      vertexShader: /* glsl */ `
        uniform vec3 uAt; uniform float uR; varying vec3 vP;
        ${NEARER}
        void main() { vec3 x = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), y = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); vP = uAt + (x * position.x + y * position.y) * uR * 1.08; gl_Position = seen(vP); }`,
      fragmentShader: /* glsl */ `
        precision highp sampler3D;
        uniform sampler3D uNoise; uniform vec3 uDir, uSun, uSky, uAt; uniform float uT, uR; varying vec3 vP;
        ${HAZE}
        void main() {
          vec3 rd = normalize(vP - cameraPosition), o = vP - uAt; float b = dot(o, rd), h = b * b - dot(o, o) + uR * uR; if (h <= 0.0) discard;
          float st = 2.0 * sqrt(h) / float(STEPS), t = -b - sqrt(h) + st * grain(), keep = 1.0, hot = exp(-uT * 6.0), old = exp(-uT / 15.0) * (1.0 - smoothstep(${(BALL - 14).toFixed(1)}, ${BALL.toFixed(1)}, uT)); vec3 sum = vec3(0.0);
          float mu = dot(rd, uDir), fore = 0.32 / pow(1.36 - 1.2 * mu, 1.5), coarse = smoothstep(0.1, 0.6, length(vP - cameraPosition) * 0.0012 / uR);
          for (int i = 0; i < STEPS; i++, t += st) {
            vec3 x = (o + rd * t) / uR; float q = dot(x, x); if (q >= 1.0) continue; vec3 n = x * 0.34 - normalize(x + 1e-4) * uT * 0.004 + 0.17;
            float big = mix(smoothstep(0.38, 0.86, texture(uNoise, n).r), 0.6, coarse), small = mix(texture(uNoise, n * 2.9).g, 0.6, coarse), m = max(0.0, (1.0 - q) * 1.7 - (1.0 - big) * 1.25 - (1.0 - small) * 0.45); if (m <= 0.0) continue;
            float lit = exp(-(max(0.0, 0.6 - 0.6 * dot(x, uDir)) + m * 0.4) * 1.9 * old), a1 = 1.0 - exp(-m * 4.2 * old * st / uR);
            sum += keep * a1 * (uSun * (0.85 * lit * (0.75 + fore) + 0.14) + uSky * (0.55 + 0.35 * lit) + ${FIRE} * hot * 26.0 * (1.0 - q)); keep *= 1.0 - a1; if (keep < 0.03) break;
          }
          float al = 1.0 - keep; if (al < 0.004) discard;
          gl_FragColor = vec4(sum / al * vec3(0.8, 0.785, 0.77), al * through(vP - cameraPosition));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.name = "missile's burst"; this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 6; parent.add(this.mesh);
  }
  update(x: number, y: number, z: number, t: number, windX: number, windZ: number, far: number): void {
    this.mesh.visible = t >= 0 && t < BALL; if (!this.mesh.visible) return; const k = t * (0.7 + y / 3500);
    this.u.uAt.value.set(x + windX * k, y - Math.min(t * 0.4, 9), z + windZ * k); this.u.uR.value = 18 + 66 * (1 - Math.exp(-t * 7)) + 17 * Math.sqrt(t); this.u.uT.value = t; this.u.uFar.value = far;
  }
  hide(): void { this.mesh.visible = false; }
}

/** What shines: added to what's behind it, all in one go. A `star` faces you; a `flame` lies along its way; a `pool` is light on the ground. */
export type Glow = "star" | "flame" | "pool";
const MOST = 12;
export class Glows {
  readonly mesh: THREE.Mesh; private readonly at: THREE.InstancedBufferAttribute; private readonly way: THREE.InstancedBufferAttribute; private readonly col: THREE.InstancedBufferAttribute; private readonly g = new THREE.InstancedBufferGeometry(); private n = 0; private readonly u = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uFar: { value: 5000 } };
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
          if (iCol.w < 0.5) { float r = max(iAt.w, far * 0.0035); vCol.rgb *= min(1.0, iAt.w / r * 2.2); vP = iAt.xyz + (x * position.x + y * position.y) * r; }
          else if (iCol.w < 1.5) { vec3 s = cross(iWay.xyz, to); s /= max(length(s), 1e-3); float w = max(iAt.w, far * 0.0009); vP = iAt.xyz + s * position.x * w - iWay.xyz * (position.y * 0.5 + 0.42) * iWay.w; }
          else vP = iAt.xyz + vec3(position.x, 0.0, position.y) * iAt.w;
          gl_Position = seen(vP);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vQ; varying vec4 vCol; varying vec3 vP;
        ${HAZE}
        void main() {
          float r = dot(vQ, vQ), a;
          if (vCol.w < 0.5) { if (r > 1.0) discard; float q = sqrt(r); a = (exp(-q * 7.0) * 0.55 + exp(-r * 90.0)) * (1.0 - q) * (1.0 - q); }
          else if (vCol.w < 1.5) { float t = vQ.y * 0.5 + 0.5, w = mix(0.75, 0.12, t) * smoothstep(0.0, 0.1, t); a = exp(-pow(vQ.x / max(w, 0.01), 2.0) * 2.5) * (1.0 - t) * smoothstep(0.0, 0.05, t) * 1.6; }
          else { if (r > 1.0) discard; a = pow(1.0 - r, 2.0) / (1.0 + 14.0 * r); }
          gl_FragColor = vec4(vCol.rgb * a * through(vP - cameraPosition), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.name = "missiles' light"; this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 7; parent.add(this.mesh);
  }
  begin(far: number): void { this.n = 0; this.u.uFar.value = far; }
  add(kind: Glow, x: number, y: number, z: number, size: number, bright: number, warm = 0, way?: THREE.Vector3, long = 0): void {
    if (this.n >= MOST || bright < 0.004) return; const i = this.n++; this.at.setXYZW(i, x, y, z, size); if (way) this.way.setXYZW(i, way.x, way.y, way.z, long);
    this.col.setXYZW(i, bright, bright * (0.84 - 0.3 * warm), bright * (0.62 - 0.46 * warm), kind === "star" ? 0 : kind === "flame" ? 1 : 2);
  }
  done(): void { this.mesh.visible = this.n > 0; this.g.instanceCount = this.n; if (this.n) this.at.needsUpdate = this.way.needsUpdate = this.col.needsUpdate = true; }
}
