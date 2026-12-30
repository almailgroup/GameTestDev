import * as THREE from "three";
import type { FlightModel } from "../../engine/flight/FlightModel";
import { ENV } from "../../world/env/shared";
import type { Plane } from "../../world/real/airfield/ops";
import type { Planes } from "../../world/real/airfield/Planes";
import { bent, lineAt, STATIONS, steep, work, type Worked, type WingPlan } from "./Wing";

/**
 * The plane the player flies, from outside: the airport's own model of it with its wing made to work (Wing.ts), drawn in that
 * one's place while anyone's near enough to see. The gear, the flaps, the fans, the tail are the airport's, moved as it
 * moves them; the slats, the ailerons and the spoilers are turned here, the legs go in and out as they're loaded, the wing
 * bends with what it carries. And its lamps are lamps: they show on its own skin, and on the air ahead of it at night.
 */
export interface FlownFrom {
  geometry: THREE.BufferGeometry; bones: readonly { name: string }[]; /** as it moves them */ skeleton: THREE.Skeleton;
  /** painted, bare */ materials(): readonly THREE.MeshStandardMaterial[];
  /** its frame is this far behind the model's own (z) */ main: number;
  lamps: Record<"left" | "right" | "tail" | "top" | "belly" | "landing" | "taxi", THREE.Vector3>;
  /** behind each engine, where the hot air comes out: the place, how wide */ jets: readonly { at: THREE.Vector3; wide: number }[];
}
const D = Math.PI / 180, clamp = THREE.MathUtils.clamp, smooth = THREE.MathUtils.smoothstep;
const A = new THREE.Matrix4(), B = new THREE.Matrix4(), C = new THREE.Matrix4(), V = new THREE.Vector3();

/** How far each of the wing's parts is out (degrees; slats 0 … 1), for what's asked of them. Aileron + rolls right. (pure) */
export function wingSet(aileron: number, flaps: number, spoilers: number, airborne: boolean): { slats: number; /** its trailing edge down, on the left; the right's the other way */ aileron: number; inner: number; /** risen: left, right */ spoiler: [number, number] } {
  // (the one near the tip rests at speed, when the slats are in; the spoilers help a big roll along on the wing that goes down; standing, they rise further)
  const slats = clamp(flaps * 5, 0, 1), up = spoilers * (airborne ? 38 : 58), help = (s: number) => clamp((aileron * s - 0.12) / 0.88, 0, 1) * 26;
  return { slats, aileron: aileron * 20 * slats, inner: aileron * 17, spoiler: [Math.min(60, Math.max(up, up * 0.6 + help(-1))), Math.min(60, Math.max(up, up * 0.6 + help(1)))] };
}

/** The wing as a spring: how high its tips are, from how they were built (standing). Told what it lifts (1: all its own weight) and how it's shaken (g). */
export class Bend {
  at = 0; private v = 0;
  /** (1.35 times a second, dying away within two or three swings) */
  step(dt: number, lift: number, g: number, bend: number): number {
    const want = bend * (lift - 0.4 * (g - 1)), w = 8.5;
    for (let left = Math.min(dt, 0.1); left > 1e-6;) { const h = Math.min(left, 0.01); left -= h; this.v += ((want - this.at) * w * w - this.v * 2 * 0.16 * w) * h; this.at += this.v * h; }
    return this.at = clamp(this.at, -bend * 0.6, bend * 2.6);
  }
  still(lift: number, bend: number): void { this.at = bend * lift; this.v = 0; }
}

const LAMP = 11;
export class Flown {
  readonly group = new THREE.Group();
  /** the pieces drawn, once there's a plane to draw */
  mesh: THREE.SkinnedMesh | null = null;
  readonly bend = new Bend();
  private from: FlownFrom | null = null; private worked: Worked | null = null; private skeleton: THREE.Skeleton | null = null; private parts: THREE.Matrix4[] = [];
  private readonly mats: THREE.MeshStandardMaterial[] = []; private under: readonly THREE.Material[] = [];
  private readonly flex: [THREE.Matrix4[], THREE.Matrix4[]] = [[], []];
  private readonly lamps: THREE.Points; private readonly beams: THREE.Mesh; private readonly heat: THREE.Mesh;
  private readonly u = {
    /** each of its own lamps: where it is, and (below) its colour now, on its skin */
    uLampAt: { value: [0, 1, 2, 3, 4].map(() => new THREE.Vector3()) }, uLampCol: { value: [0, 1, 2, 3, 4].map(() => new THREE.Vector3()) }, uUnder: { value: 0 },
  };
  private readonly w = { uTime: { value: 0 }, uScale: { value: 900 }, uOn: { value: 0 }, uHeat: { value: 0 } };
  private lean = 0;

  constructor(scene: THREE.Scene, private readonly mobile: boolean) {
    this.group.name = "flown plane"; this.group.visible = false; scene.add(this.group);
    const p = new THREE.BufferGeometry(); p.setAttribute("position", new THREE.BufferAttribute(new Float32Array(LAMP * 3), 3)); p.setAttribute("aLamp", new THREE.BufferAttribute(new Float32Array(LAMP * 4), 4)); p.setAttribute("aAim", new THREE.BufferAttribute(new Float32Array(LAMP), 1));
    this.lamps = new THREE.Points(p, new THREE.ShaderMaterial({
      uniforms: this.w, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec4 aLamp; attribute float aAim; uniform float uScale; varying vec3 vCol;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; float k = 1.0, far = max(-mv.z, 0.1);
          if (aAim > 0.5) { vec3 to = normalize(-mv.xyz), ahead = normalize((modelViewMatrix * vec4(0.0, -0.06, 1.0, 0.0)).xyz); float c = dot(to, ahead); k = 0.06 * smoothstep(-0.1, 0.3, c) + 1.1 * pow(max(c, 0.0), 16.0); }
          float power = aLamp.w * k, s = (0.42 + 1.7 * power) * uScale / far; gl_Position.z -= 0.0006 * gl_Position.w;
          gl_PointSize = clamp(s, 2.6 + 3.0 * min(power, 1.6), 90.0); vCol = aLamp.rgb * power; if (power < 0.003) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vCol; void main() { vec2 c = gl_PointCoord * 2.0 - 1.0; float r = dot(c, c); if (r > 1.0) discard; gl_FragColor = vec4((vCol * exp(-r * 6.5) * 0.55 + (vCol * 0.7 + 0.3 * max(vCol.r, max(vCol.g, vCol.b))) * exp(-r * 34.0) * 2.2) * (1.0 - smoothstep(0.7, 1.0, r)), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.lamps.frustumCulled = false; this.lamps.renderOrder = 8; this.group.add(this.lamps);
    this.beams = this.shafts(true); this.heat = this.shafts(false);
  }

  /** Long soft shapes that always turn their breadth to the eye: the light in the air ahead of its lamps; the hot air behind its engines. */
  private shafts(light: boolean): THREE.Mesh {
    const g = new THREE.BufferGeometry(), n = 3, ROWS = light ? 2 : 6, a = new Float32Array(n * ROWS * 2 * 2), ix: number[] = [];
    for (let i = 0; i < n; i++) for (let r = 0; r < ROWS; r++) for (const s of [0, 1]) { const k = (i * ROWS + r) * 2 + s; a[k * 2] = s ? 1 : -1; a[k * 2 + 1] = r / (ROWS - 1); if (r + 1 < ROWS && !s) ix.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); }
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * ROWS * 2 * 3), 3)); g.setAttribute("aAcross", new THREE.BufferAttribute(a, 2)); g.setAttribute("aSize", new THREE.BufferAttribute(new Float32Array(n * ROWS * 2 * 4), 4)); g.setIndex(ix);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...this.w, uLit: { value: new THREE.Color() } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: light ? THREE.AdditiveBlending : THREE.NormalBlending, defines: light ? { BEAM: "" } : {},
      vertexShader: /* glsl */ `
        attribute vec2 aAcross; attribute vec4 aSize; varying vec2 vAt; varying float vSeed, vFace; /* (how wide at its start and end, how long, how strong) */
        void main() {
          #ifdef BEAM
            vec3 way = vec3(0.0, -0.075, 1.0);
          #else
            vec3 way = vec3(0.0, 0.01, -1.0);
          #endif
          vec4 a = modelViewMatrix * vec4(position + way * aSize.z * aAcross.y, 1.0); vec3 w = normalize((modelViewMatrix * vec4(way, 0.0)).xyz), s = cross(w, normalize(a.xyz)); vFace = length(s); s /= max(vFace, 1e-3);
          a.xyz += s * aAcross.x * mix(aSize.x, aSize.y, aAcross.y); vAt = aAcross; vSeed = aSize.w; gl_Position = projectionMatrix * a;
        }`,
      fragmentShader: light ? /* glsl */ `
        uniform float uOn; varying vec2 vAt; varying float vSeed, vFace;
        void main() { float e = 1.0 - vAt.x * vAt.x, a = uOn * vSeed * e * e * pow(1.0 - vAt.y, 2.2) * smoothstep(0.0, 0.03, vAt.y) * smoothstep(0.05, 0.4, vFace); if (a < 0.002) discard; gl_FragColor = vec4(vec3(1.0, 0.95, 0.86) * a, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` : /* glsl */ `
        uniform float uHeat, uTime; uniform vec3 uLit; varying vec2 vAt; varying float vSeed, vFace;
        float n1(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1, 0), vec2(127.1, 311.7)), dot(i + vec2(0, 1), vec2(127.1, 311.7)), dot(i + 1.0, vec2(127.1, 311.7)))) * 43758.5); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
        void main() {
          float t = mod(uTime, 512.0) * 9.0, e = 1.0 - vAt.x * vAt.x, w = n1(vec2(vAt.x * 5.0 + vSeed * 17.0, vAt.y * 9.0 - t)) * 0.6 + n1(vec2(vAt.x * 11.0 - vSeed * 9.0, vAt.y * 22.0 - t * 1.7)) * 0.4;
          float a = uHeat * e * smoothstep(0.0, 0.05, vAt.y) * pow(1.0 - vAt.y, 1.6) * (0.25 + 1.1 * abs(w - 0.5) * 2.0) * smoothstep(0.1, 0.5, vFace); if (a < 0.003) discard;
          gl_FragColor = vec4(uLit * (w > 0.5 ? 1.25 : 0.5), a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    m.frustumCulled = false; m.renderOrder = light ? 7 : 6; m.visible = false; m.name = light ? "landing beams" : "engine heat"; this.group.add(m); return m;
  }

  /** The plane it's to be: made at once (some tens of ms: while it's dark on the way in, or a better picture of it has come). */
  take(from: FlownFrom, plan: WingPlan): THREE.Object3D {
    this.drop(); this.from = from; const w = this.worked = work(from.geometry, from.bones, plan, this.mobile); this.plan = plan;
    const bones = w.ties.map(() => { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; return b; }); this.skeleton = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()));
    this.parts = [...from.bones, ...w.hinges].map(() => new THREE.Matrix4()); for (const s of this.flex) { s.length = 0; for (let i = 0; i < STATIONS; i++) s.push(new THREE.Matrix4()); }
    this.under = []; this.wear();
    const m = this.mesh = new THREE.SkinnedMesh(w.geometry, this.mats); m.bindMode = THREE.DetachedBindMode; m.bind(this.skeleton, new THREE.Matrix4()); m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 6, 0), 42); m.castShadow = true; m.receiveShadow = !this.mobile; m.position.z = -from.main; m.name = "flown"; this.group.add(m);
    const L = from.lamps, z = (v: THREE.Vector3) => { const o = v.clone(); o.z -= from.main; return o; }, P = this.lamps.geometry.getAttribute("position");
    [L.left, L.right, L.tail, L.top, L.belly, L.left, L.right, L.tail, L.landing, V.copy(L.landing).setX(2 * plan.middle - L.landing.x).clone(), L.taxi].forEach((v, i) => { const q = z(v); P.setXYZ(i, q.x, q.y, q.z); this.lamps.geometry.getAttribute("aAim").setX(i, i > 7 ? 1 : 0); });
    // (on its own skin: the places are the model's)
    [L.top, L.belly, L.left, L.right, L.tail].forEach((v, i) => this.u.uLampAt.value[i]!.copy(v)); this.u.uLampAt.value[0]!.y += 0.35; this.u.uLampAt.value[1]!.y -= 0.35;
    const lay = (mesh: THREE.Mesh, i: number, v: THREE.Vector3, s: [number, number, number, number]) => { const p = mesh.geometry.getAttribute("position"), z4 = mesh.geometry.getAttribute("aSize"), n = p.count / 3; for (let k = i * n; k < i * n + n; k++) { p.setXYZ(k, v.x, v.y, v.z); z4.setXYZW(k, ...s); } p.needsUpdate = z4.needsUpdate = true; };
    [8, 9, 10].forEach((k, i) => lay(this.beams, i, V.fromBufferAttribute(P, k), k === 10 ? [0.12, 3.6, 26, 0.5] : [0.2, 9, 75, 1]));
    for (let i = 0; i < 3; i++) { const j = from.jets[i]; lay(this.heat, i, j ? z(j.at) : V.set(0, 0, 0), j ? [j.wide, j.wide * 2.4, j.wide * 15, 0.2 + i * 0.3] : [0, 0, 0, 0]); }
    return m;
  }
  private plan: WingPlan | null = null;
  /** the airport's own paint, and its light at night, with this plane's lamps on it */
  private wear(): void {
    const theirs = this.from!.materials(); if (theirs.every((m, i) => m === this.under[i])) { theirs.forEach((m, i) => { const q = this.mats[i]!; if (q.map !== m.map) { q.map = m.map; q.needsUpdate = true; } }); return; }
    this.under = theirs; for (const m of this.mats.splice(0)) m.dispose();
    for (const t of theirs) {
      const m = new THREE.MeshStandardMaterial(); m.copy(t); m.userData = { envLit: true };
      m.onBeforeCompile = (sh, r) => {
        t.onBeforeCompile(sh, r); Object.assign(sh.uniforms, this.u);
        sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vOwnP, vOwnN;").replace("#include <project_vertex>", "#include <project_vertex>\nvOwnP = position; vOwnN = normal;");
        sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vOwnP, vOwnN; uniform vec3 uLampAt[5], uLampCol[5]; uniform float uUnder;").replace("#include <opaque_fragment>", /* glsl */ `
          { vec3 on = normalize(vOwnN), sum = vec3(0.0);
            for (int i = 0; i < 5; i++) { vec3 to = uLampAt[i] - vOwnP; float d2 = dot(to, to); sum += uLampCol[i] * (max(0.0, dot(on, to) / sqrt(d2 + 0.01)) * 0.85 + 0.15) / (0.35 + 0.16 * d2) * step(0.0, dot(on, to) + 0.4); }
            // (and what its own lamps throw back up off the ground)
            sum += vec3(1.0, 0.93, 0.82) * uUnder * max(0.0, -on.y) * smoothstep(-14.0, 14.0, vOwnP.z);
            outgoingLight += diffuseColor.rgb * sum; }
          #include <opaque_fragment>`);
      };
      const key = t.customProgramCacheKey(); m.customProgramCacheKey = () => `flown-${key}`; this.mats.push(m);
    }
    if (this.mesh) this.mesh.material = this.mats;
  }
  drop(): void { if (this.mesh) { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.skeleton!.dispose(); this.mesh = null; } this.from = null; this.worked = null; this.group.visible = false; }

  /** It's been put somewhere: standing, or flying straight on. */
  settle(flying: boolean): void { this.bend.still(flying ? 1 : 0, this.plan?.bend ?? 1); this.lean = 0; }
  /** how much higher the wingtips are than they were built */
  get tips(): number { return this.bend.at; }
  /** Each frame, `dt` on (0: paused), after the airport's planes have been moved: where it's drawn, and how. `seen`: from outside; `near`: how far off the eye is. */
  update(dt: number, at: THREE.Vector3, rot: THREE.Quaternion, m: FlightModel, o: { seen: boolean; near: number; lights: boolean; tall: number; fov: number }): void {
    const { from, worked, plan } = this; if (!from || !worked || !plan) return;
    // (the wing swings whether it's watched or not)
    const held = m.mass * 9.81, lift = clamp(m.lift / held, -0.5, 3); this.bend.step(dt, lift * (m.air > 5 ? 1 : 0), m.g, plan.bend); this.lean += (m.surfaces.aileron * (m.cas > 40 ? 1 : 0) - this.lean) * Math.min(1, dt * 4);
    this.group.visible = o.seen; if (!o.seen) return;
    this.group.position.copy(at); this.group.quaternion.copy(rot); this.wear();
    // ---- its parts ----
    const p = this.parts, n = from.bones.length, set = wingSet(m.surfaces.aileron, m.flapDeg / m.spec.flaps.at(-1)!.deg, m.spoilers, !m.grounded);
    for (let i = 0; i < n; i++) { p[i]!.copy(from.skeleton.bones[i]!.matrixWorld); const l = worked.legs[i]!; if (l >= 0) { const g = m.spec.legs[l]!; p[i]!.premultiply(A.makeTranslation(0, (m.legs[l]!.in - Math.min(m.spec.stroke, g.share * held / g.k)) * smooth(m.gear, 0.9, 1), 0)); } }
    worked.hinges.forEach((h, i) => {
      const { kind } = h.panel, s = h.side, q = p[n + i]!, down = kind === "slat" ? -24 * set.slats : kind === "aileron" ? set.aileron * s : kind === "inner" ? set.inner * s : -set.spoiler[s > 0 ? 0 : 1];
      q.makeTranslation(h.at.x, h.at.y, h.at.z).multiply(B.makeRotationAxis(h.axis, -s * down * D)).multiply(C.makeTranslation(-h.at.x, -h.at.y, -h.at.z));
      if (kind === "slat" && set.slats > 0) { const deep = (h.panel.front[0] - h.panel.back[0]) - 0.4; q.premultiply(A.makeTranslation(0, -0.2 * deep * set.slats, 0.42 * deep * set.slats)); }
    });
    // ---- the wing's bend, station by station ----
    this.flex.forEach((stations, w) => stations.forEach((q, i) => {
      const side = w ? -1 : 1, e = i / (STATIONS - 1), u = plan.root + (plan.tip - plan.root) * e, tip = this.bend.at + this.lean * 0.12 * plan.bend * side, x = plan.middle + side * u, y = lineAt(plan.under, u) + 0.35;
      q.makeTranslation(x, y + tip * bent(e), 0).multiply(B.makeRotationZ(side * Math.atan(tip * steep(e) / (plan.tip - plan.root)))).multiply(C.makeTranslation(-x, -y, 0));
    }));
    const bones = this.skeleton!.bones; worked.ties.forEach((t, i) => { const b = bones[i]!.matrixWorld; if (t.station < 0) b.copy(p[t.part]!); else b.multiplyMatrices(this.flex[t.side > 0 ? 0 : 1][t.station]!, p[t.part]!); });
    const bare = m.gear <= 0.001; this.mesh!.geometry.groups.forEach((g, i) => { g.count = worked.ranges[i]![bare ? 2 : 1]; });
    this.lit(m, o);
  }

  /** its lamps, each doing as the real ones do: red left and green right, white behind; the red ones top and bottom turn; the white ones at the tips flash twice; two in the wings' roots and one on the nose leg to land and taxi by */
  private lit(m: FlightModel, o: { near: number; lights: boolean; tall: number; fov: number }): void {
    const g = this.lamps.geometry, L = g.getAttribute("aLamp"), night = ENV.night.value, day = 0.3 + 0.7 * night, t = ENV.time.value, on = m.running, w = this.u.uLampCol.value; this.w.uTime.value = t; this.w.uScale.value = o.tall / (2 * Math.tan(o.fov * Math.PI / 360));
    const q = (t % 1.1), turn = on ? Math.exp(-(((q - 0.12) / 0.07) ** 2)) : 0, f = (t % 1.25), flash = on && (!m.grounded || m.speed > 25) ? Math.exp(-(((f - 0.1) / 0.03) ** 2)) + Math.exp(-(((f - 0.26) / 0.03) ** 2)) : 0, land = o.lights && on && (m.speed > 0.5 || !m.grounded) ? 1 : 0, taxi = land * smooth(m.gear, 0.85, 1), nav = on ? 1 : 0;
    const set = (i: number, r: number, gr: number, b: number, k: number) => L.setXYZW(i, r, gr, b, k * day); const P = g.getAttribute("position"), tip = this.bend.at, F = this.from!.lamps;
    for (const [i, side] of [[0, 1], [1, -1], [5, 1], [6, -1]] as const) { const v = side > 0 ? F.left : F.right; P.setY(i, v.y + tip + this.lean * 0.12 * this.plan!.bend * side); }
    set(0, 1, 0.07, 0.04, 0.5 * nav); set(1, 0.06, 1, 0.28, 0.5 * nav); set(2, 1, 0.95, 0.88, 0.4 * nav); set(3, 1, 0.06, 0.03, 1.1 * turn); set(4, 1, 0.06, 0.03, 1.1 * turn); set(5, 1, 1, 1, 1.9 * flash); set(6, 1, 1, 1, 1.9 * flash); set(7, 1, 1, 1, 1.2 * flash);
    set(8, 1, 0.96, 0.88, 1.7 * land); set(9, 1, 0.96, 0.88, 1.7 * land); set(10, 1, 0.95, 0.85, 1.1 * taxi); L.needsUpdate = P.needsUpdate = true; this.lamps.visible = on;
    // (on its skin; by day the sun drowns them)
    const k = 0.25 + 0.75 * night; w[0]!.set(1, 0.05, 0.03).multiplyScalar(1.5 * turn * k); w[1]!.copy(w[0]!); w[2]!.set(1, 0.07, 0.05).multiplyScalar(0.22 * nav * night).addScalar(1.6 * flash * k); w[3]!.set(0.06, 1, 0.3).multiplyScalar(0.18 * nav * night).addScalar(1.6 * flash * k); w[4]!.setScalar((0.18 * nav * night) + flash * k);
    this.u.uUnder.value = night * land * 0.05 * (1 - smooth(m.above, 4, 40));
    this.w.uOn.value = night * land * (0.15 + 0.2 * ENV.dust.value.z) * (0.6 + 0.4 * taxi); this.beams.visible = this.w.uOn.value > 0.004;
    this.w.uHeat.value = m.running ? (0.09 + 0.24 * clamp(m.engine, 0, 1)) * (1 - smooth(m.air, 60, 180) * 0.6) * (1 - smooth(o.near, 90, 220)) * (1 - 0.5 * night) : 0; this.heat.visible = this.w.uHeat.value > 0.004;
    ((this.heat.material as THREE.ShaderMaterial).uniforms.uLit!.value as THREE.Color).copy(ENV.lightCol.value).multiplyScalar(0.16).add(ENV.lightSky.value).multiplyScalar(0.62);
  }
}

/** The airport's drawing of a plane, for that: null while it isn't in yet. */
export function flownFrom(planes: Planes, p: Plane, mobile: boolean): FlownFrom | null {
  const near = planes.drawn(p)?.children[0]?.children[0] as THREE.SkinnedMesh | undefined, model = planes.modelOf(p), lod = mobile ? model?.mid : model?.fine, mats = near?.material as THREE.MeshStandardMaterial[] | undefined;
  if (!near || !model || !lod || !mats?.[0]?.isMeshStandardMaterial) return null;
  return { geometry: lod.full, bones: model.bones, skeleton: near.skeleton, materials: () => near.material as THREE.MeshStandardMaterial[], main: model.main, lamps: { ...model.lamps, landing: new THREE.Vector3(4.6, 4.2, 6), taxi: new THREE.Vector3(-0.25, 1.9, 19.7) }, jets: [{ at: new THREE.Vector3(7.98, 3.06, 1.6), wide: 0.75 }, { at: new THREE.Vector3(-8.48, 3.06, 1.6), wide: 0.75 }, { at: new THREE.Vector3(-0.25, 10.2, -27), wide: 0.75 }] };
}
