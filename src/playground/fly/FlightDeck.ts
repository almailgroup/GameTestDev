import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { ENV } from "../../world/env/shared";
import { Displays, SCREENS, SHEET, type Told } from "./Displays";

/**
 * The flight deck, seen from the captain's seat: the windows' posts and the shell round them, the glareshield with the
 * autopilot's strip in its edge, five screens, the pedestal with three throttles, the flaps' and the spoilers' levers,
 * the gear's lever, two yokes that move, two seats, the overhead panel with its rows of switches. Its own work, all of
 * it, in one shape with its colours in the corners, and three small ones that move.
 *
 * Lit by its windows: the sky's light from ahead and above, less the further down and back; the sun only where its rays
 * really come in through a pane, so the patches slide over the panels as the plane turns; and at night the screens and
 * a low warm light over the panel.
 *
 * It isn't in the world's scene: it's drawn over the world by itself, with the captain (engine/core/innerView.ts).
 */
/** the middle of it, in the plane's frame: on its middle line, level with the pilots' eyes */
export const DECK = new THREE.Vector3(-0.25, 6.95, 27.42);
/** the windows' foot and head, round from the front's middle to behind the seats: [x, z] (left side; the right's its mirror) */
const FOOT: readonly [number, number][] = [[0, 1.24], [0.93, 0.98], [1.36, 0.3], [1.52, -0.55], [1.54, -1.5]], HEAD: readonly [number, number][] = [[0, 0.83], [0.74, 0.66], [1.13, 0.12], [1.28, -0.6], [1.3, -1.5]];
const SILL = -0.33, TOP = 0.42; export const FLOOR = -1.22;
/** the captain's seat: across, the top of its cushion, its middle (the first officer's is its mirror) */
export const SEAT = { x: 0.53, top: -0.753, z: 0.03 } as const;
const C = { shell: 0xb9b7ad, dark: 0x33363a, panel: 0x8b9094, trim: 0x4b4f54, metal: 0x9a9da1, grey: 0x74777a, seat: 0x2b3440, sheep: 0xb7ab96, black: 0x1a1c1e, white: 0xdcdcd6, floor: 0x33353a, red: 0xb3261e, amber: 0xd08a1e } as const;
type Tint = keyof typeof C;

/** shapes put together into one: each with its colour, how shiny, how much of the light gets to it */
class Heap {
  private readonly all: THREE.BufferGeometry[] = [];
  private readonly col = new THREE.Color();
  add(g0: THREE.BufferGeometry, tint: Tint, o: { at?: readonly [number, number, number]; turn?: readonly [number, number, number]; gloss?: number; both?: boolean; ao?: number } = {}): this {
    const g = g0.index ? g0.toNonIndexed() : g0; for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k);
    if (o.turn || o.at) g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...(o.at ?? [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.turn ?? [0, 0, 0]), "YXZ")), new THREE.Vector3(1, 1, 1)));
    const n = g.getAttribute("position").count, c = new Float32Array(n * 4), p = g.getAttribute("position"); this.col.set(C[tint]);
    for (let i = 0; i < n; i++) { const y = p.getY(i), deep = THREE.MathUtils.smoothstep(y, FLOOR - 0.1, -0.25) * 0.75 + 0.25, k = deep * (o.ao ?? 1); c[i * 4] = this.col.r * k; c[i * 4 + 1] = this.col.g * k; c[i * 4 + 2] = this.col.b * k; c[i * 4 + 3] = o.gloss ?? 0.15; }
    g.setAttribute("color", new THREE.BufferAttribute(c, 4)); g.clearGroups(); this.all.push(g); return this;
  }
  box(w: number, h: number, l: number, tint: Tint, at: readonly [number, number, number], o: { turn?: readonly [number, number, number]; r?: number; gloss?: number; ao?: number } = {}): this { return this.add(o.r === 0 ? new THREE.BoxGeometry(w, h, l) : new RoundedBoxGeometry(w, h, l, 2, Math.min(o.r ?? 0.012, w / 2.1, h / 2.1, l / 2.1)), tint, { ...o, at }); }
  rod(a: readonly [number, number, number], b: readonly [number, number, number], r: number, tint: Tint, o: { r2?: number; gloss?: number; sides?: number } = {}): this {
    const d = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)), g = new THREE.CylinderGeometry(o.r2 ?? r, r, d.length(), o.sides ?? 10), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...a).addScaledVector(d, 0.5), q, new THREE.Vector3(1, 1, 1))); return this.add(g, tint, o);
  }
  tube(pts: readonly (readonly [number, number, number])[], r: number, tint: Tint, gloss = 0.3): this { return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), pts.length * 5, r, 8), tint, { gloss }); }
  /** a skin between lines of points (each as long as the next), seen from inside (or, `flip`, the other way) */
  skin(rows: readonly (readonly [number, number, number])[][], tint: Tint, o: { flip?: boolean; gloss?: number; ao?: number } = {}): this {
    const v: number[] = [];
    for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i + 1 < rows[j]!.length; i++) { const a = rows[j]![i]!, b = rows[j]![i + 1]!, c = rows[j + 1]![i + 1]!, d = rows[j + 1]![i]!; v.push(...(o.flip ? [...a, ...c, ...b, ...a, ...d, ...c] : [...a, ...b, ...c, ...a, ...c, ...d])); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); return this.add(g, tint, o);
  }
  done(): THREE.BufferGeometry { const g = mergeGeometries(this.all)!; g.computeBoundingSphere(); this.all.length = 0; return g; }
}


export class FlightDeck {
  readonly group = new THREE.Group();
  readonly displays: Displays;
  private readonly yokes: THREE.Group[] = [];
  private readonly wheels: THREE.Mesh[] = [];
  private readonly throttles: THREE.Mesh[] = [];
  private readonly flap: THREE.Mesh; private readonly spoil: THREE.Mesh; private readonly gear: THREE.Mesh;
  private readonly u = {
    uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() }, uSky: { value: new THREE.Color() }, uGlow: { value: 0 }, uEye: { value: new THREE.Vector3() }, uPic: { value: null as THREE.Texture | null }, uShown: { value: 1 },
  };
  private readonly mats: THREE.ShaderMaterial[] = [];
  private readonly shown = { pitch: 0, roll: 0, lever: 0, flap: 0, spoil: 0, gear: 1 };

  constructor(displays: Displays) {
    this.displays = displays; this.u.uPic.value = displays.texture; this.group.name = "flight deck";
    const solid = this.solid(), h = new Heap();
    this.shell(h); this.panel(h); this.pedestal(h); this.overhead(h); this.seat(h, 0.53); this.seat(h, -0.53);
    this.mesh(h.done(), solid, this.group);
    // ---- the screens: one shape, each corner told where on the picture it is ----
    const pos: number[] = [], uv: number[] = [], put = (r: readonly [number, number, number, number], c: THREE.Vector3, right: THREE.Vector3, up: THREE.Vector3) => { for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] as const) { pos.push(c.x + right.x * a + up.x * b, c.y + right.y * a + up.y * b, c.z + right.z * a + up.z * b); uv.push((r[0] + (a + 1) / 2 * r[2]) / SHEET.w, 1 - (r[1] + (1 - b) / 2 * r[3]) / SHEET.h); } };
    const lean = new THREE.Euler(-PANEL_LEAN, 0, 0), right = new THREE.Vector3(-1, 0, 0), up = new THREE.Vector3(0, 1, 0).applyEuler(lean), out = new THREE.Vector3(0, 0, -0.006).applyEuler(lean);
    for (const [x, r, w, H] of FACES) put(r, facing(x, 0).add(out), right.clone().multiplyScalar(w / 2), up.clone().multiplyScalar(H / 2));
    put(SCREENS.strip, new THREE.Vector3(0, STRIP.y, STRIP.z - 0.0115), right.clone().multiplyScalar(0.41), new THREE.Vector3(0, 0.0352, 0));
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); this.mesh(g, this.screen(), this.group);
    // ---- what moves ----
    const wheel = yokeWheel(), column = new Heap().rod([0, 0, 0], [0, 0.73, -0.085], 0.03, "grey", { gloss: 0.35, sides: 12 }).add(new THREE.CylinderGeometry(0.06, 0.075, 0.1, 14), "dark", { at: [0, 0.02, 0] }).done();
    for (const x of [0.53, -0.53]) { const y = new THREE.Group(); y.position.set(x, FLOOR + 0.03, 0.55); this.mesh(column, solid, y); const w = this.mesh(wheel, solid, y); w.position.set(0, 0.765, -0.118); this.yokes.push(y); this.wheels.push(w); this.group.add(y); }
    const lever = new Heap().box(0.012, 0.19, 0.02, "metal", [0, 0.095, 0], { gloss: 0.6 }).add(new THREE.CapsuleGeometry(0.0165, 0.034, 4, 10), "white", { at: [0, 0.2, 0], turn: [0, 0, Math.PI / 2], gloss: 0.4 }).done();
    for (const x of [0.052, 0, -0.052]) { const m = this.mesh(lever, solid, this.group); m.position.set(x, -0.72, 0.33); this.throttles.push(m); }
    this.flap = this.mesh(new Heap().box(0.01, 0.13, 0.016, "metal", [0, 0.065, 0], { gloss: 0.6 }).box(0.045, 0.022, 0.035, "white", [0, 0.14, 0], { gloss: 0.4 }).done(), solid, this.group); this.flap.position.set(-0.125, -0.7, 0.2);
    this.spoil = this.mesh(new Heap().box(0.01, 0.13, 0.016, "metal", [0, 0.065, 0], { gloss: 0.6 }).box(0.022, 0.05, 0.022, "dark", [0, 0.145, 0], { gloss: 0.4 }).done(), solid, this.group); this.spoil.position.set(0.125, -0.7, 0.2);
    this.gear = this.mesh(new Heap().rod([0, 0, 0], [0, 0, -0.085], 0.008, "metal", { gloss: 0.6 }).add(new THREE.CylinderGeometry(0.027, 0.027, 0.02, 18), "white", { at: [0, 0, -0.09], turn: [0, 0, Math.PI / 2], gloss: 0.3 }).done(), solid, this.group); this.gear.position.copy(facing(-0.4, -0.02));
    for (const m of this.mats) m.fog = false;
  }
  /** the captain's yoke, for the hands; and where the throttles' heads are now (the deck's frame) */
  get yoke(): THREE.Mesh { return this.wheels[0]!; }
  knob(out: THREE.Vector3): THREE.Vector3 { const a = this.throttles[1]!.rotation.x; return out.set(0.01, -0.72 + Math.cos(a) * 0.2, 0.33 + Math.sin(a) * 0.2); }
  /** 0 … 1: how much of the sun comes in through the windows to a place on the deck (as the shader has it for every point of it) */
  sunAt(p: THREE.Vector3): number { return sunIn(this.u.uSun.value, p); }
  private mesh(g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D): THREE.Mesh { const q = new THREE.Mesh(g, m); q.frustumCulled = false; q.castShadow = q.receiveShadow = false; to.add(q); return q; }

  // ---- how it's shaded -----------------------------------------------------------------------------------------
  private solid(): THREE.ShaderMaterial {
    const m = new THREE.ShaderMaterial({
      uniforms: this.u, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec4 color; uniform mat4 uDeck; varying vec4 vC; varying vec3 vP, vN;
        void main() {
          vC = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); vP = (uDeck * mv).xyz; vN = mat3(uDeck) * (mat3(modelViewMatrix) * normal);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec4 vC; varying vec3 vP, vN; uniform vec3 uSun, uSunCol, uSky, uEye; uniform float uGlow;
        /** how much of the sun comes in to here: along its ray to the shell, and whether that's glass there */
        float sunIn(vec3 p) {
          if (uSun.y < 0.0 && uSun.z < 0.0) return 0.0;
          vec2 r = vec2(1.45, 1.55), o = (p.xz - vec2(0.0, -0.42)) / r, d = uSun.xz / r; float a = dot(d, d) + 1e-5, b = dot(o, d), c = dot(o, o) - 1.0, q = b * b - a * c; if (q < 0.0) return 0.0;
          float t = (-b + sqrt(q)) / a; vec3 h = p + uSun * t; float ang = atan(abs(h.x), h.z + 0.42);
          float band = smoothstep(${(SILL - 0.02).toFixed(2)}, ${(SILL + 0.03).toFixed(2)}, h.y) * (1.0 - smoothstep(${(TOP - 0.05).toFixed(2)}, ${(TOP + 0.02).toFixed(2)}, h.y));
          float post = smoothstep(0.02, 0.05, ang) * smoothstep(0.03, 0.06, abs(ang - 0.66)) * smoothstep(0.03, 0.06, abs(ang - 1.27)) * (1.0 - smoothstep(1.72, 1.8, ang));
          return band * post;
        }
        void main() {
          vec3 n = normalize(gl_FrontFacing ? vN : -vN), v = normalize(uEye - vP), base = vC.rgb;
          float sky = 0.24 + 0.30 * max(0.0, dot(n, normalize(vec3(0.0, 0.55, 0.85)))) + 0.10 * max(0.0, n.y) + 0.10 * abs(n.x), sun = max(0.0, dot(n, uSun)) * sunIn(vP + n * 0.01);
          vec3 h = normalize(uSun + v); float shine = vC.a * pow(max(0.0, dot(n, h)), 60.0) * step(0.001, sun), rim = vC.a * 0.22 * pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 4.0);
          vec3 inside = uSky * 3.4 + uSunCol * 0.15; // (as the eye has it once it's used to indoors)
          vec3 c = base * (inside * sky + uSunCol * sun * 0.85) + uSunCol * shine * 0.7 + uSky * rim * 0.5;
          // by night: the panels' own low light, from under the glareshield and over the seats
          float near = exp(-length((vP - vec3(0.0, -0.4, 0.66)) * vec3(0.55, 1.0, 1.0)) * 2.4);
          c += uGlow * base * (vec3(1.0, 0.66, 0.36) * near * 0.26 + vec3(0.5, 0.62, 0.8) * 0.010 + vec3(0.45, 0.6, 0.8) * 0.05 * max(0.0, dot(n, normalize(vec3(0.0, -0.45, 0.72) - vP))) * exp(-length(vP - vec3(0.0, -0.45, 0.8)) * 1.3));
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    (m.uniforms as Record<string, THREE.IUniform>).uDeck = this.deck; this.mats.push(m);
    // (from the eye to the deck, not by way of the map's middle: far out on it single precision is too coarse for the edges of the sun)
    m.onBeforeRender = (_r, _s, cam) => { this.deck.value.copy(this.group.matrixWorld).invert().multiply(cam.matrixWorld); };
    return m;
  }
  private readonly deck = { value: new THREE.Matrix4() };
  private screen(): THREE.ShaderMaterial {
    const m = new THREE.ShaderMaterial({
      uniforms: { ...this.u, uDeck: this.deck }, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `varying vec2 vUv; uniform sampler2D uPic; uniform float uShown; uniform vec3 uSky; void main() { gl_FragColor = vec4(texture2D(uPic, vUv).rgb * uShown + uSky * 0.006, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    });
    this.mats.push(m); return m;
  }

  // ---- what it's made of -----------------------------------------------------------------------------------------
  private shell(h: Heap): void {
    const both = (rows: [number, number, number][][], tint: Tint, o: { gloss?: number; ao?: number } = {}) => { h.skin(rows, tint, o); h.skin(rows.map(r => r.map(([x, y, z]) => [-x, y, z] as [number, number, number])), tint, { ...o, flip: true }); };
    const ring = (r: readonly [number, number][], y: number, k = 1): [number, number, number][] => r.map(([x, z]) => [x * k, y, z * k]);
    // under the windows to the floor, a ledge along the foot; over them, in to the overhead panel
    both([ring(FOOT, SILL), ring(FOOT, SILL - 0.05, 0.965), ring(FOOT, -0.62, 1.0), ring(FOOT, FLOOR, 0.96)], "shell", { ao: 0.9 });
    both([[...ring(HEAD, TOP)], ring(HEAD, TOP + 0.09, 0.9), [[0, 0.6, 0.42], [0.36, 0.61, 0.4], [0.62, 0.62, 0.1], [0.72, 0.62, -0.6], [0.72, 0.62, -1.5]]], "shell", { ao: 0.86 });
    h.skin([[[-0.8, 0.62, 0.42], [-0.8, 0.62, -1.5]], [[0.8, 0.62, 0.42], [0.8, 0.62, -1.5]]], "shell", { ao: 0.7 });
    // the back wall with its door, the floor
    h.box(3.2, 2, 0.05, "shell", [0, -0.3, -1.52], { ao: 0.6 }).box(0.66, 1.72, 0.03, "grey", [0, -0.36, -1.48], { ao: 0.6 }).box(0.03, 0.12, 0.05, "metal", [-0.26, -0.4, -1.45], { gloss: 0.6 }); h.box(3.2, 0.04, 3, "floor", [0, FLOOR, -0.2], { r: 0 });
    // the posts between the panes: each a stout slanted bar with its dark seal
    const post = (i: number, w: number) => { for (const s of i ? [1, -1] : [1]) { const a = [FOOT[i]![0] * s, SILL - 0.02, FOOT[i]![1]] as const, b = [HEAD[i]![0] * s, TOP + 0.03, HEAD[i]![1]] as const; const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), g = new RoundedBoxGeometry(w, d.length() + 0.04, 0.05, 2, 0.014), yaw = Math.atan2(-a[0], -a[2]) , up = d.clone().normalize(), fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)); fwd.addScaledVector(up, -fwd.dot(up)).normalize(); const m = new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, fwd), up, fwd).setPosition((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); g.applyMatrix4(m); h.add(g, "shell", { ao: 0.62 }); const q = new RoundedBoxGeometry(w + 0.056, d.length() + 0.04, 0.022, 1, 0.006); q.applyMatrix4(m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, -0.022))); h.add(q, "dark"); } };
    post(0, 0.055); post(1, 0.085); post(2, 0.1); post(3, 0.12);
    // the frames along their feet and heads
    for (let i = 0; i < 4; i++) for (const s of [1, -1]) { h.rod([FOOT[i]![0] * s, SILL + 0.005, FOOT[i]![1]], [FOOT[i + 1]![0] * s, SILL + 0.005, FOOT[i + 1]![1]], 0.026, "dark", { sides: 6 }); h.rod([HEAD[i]![0] * s, TOP, HEAD[i]![1]], [HEAD[i + 1]![0] * s, TOP, HEAD[i + 1]![1]], 0.03, "dark", { sides: 6 }); }
    // (behind the last pane there's wall)
    both([ring(HEAD.slice(3), TOP), ring(FOOT.slice(3), SILL)], "shell", { ao: 0.8 });
    // the pilots' side desks, each with its little wheel for the nose gear; a lamp on a stalk; sun visors up out of the way
    for (const s of [1, -1]) { h.box(0.36, 0.05, 1.3, "trim", [1.27 * s, -0.64, -0.25], { gloss: 0.25 }).box(0.34, 0.54, 1.3, "shell", [1.29 * s, -0.93, -0.25], { ao: 0.8 }); h.add(new THREE.TorusGeometry(0.062, 0.011, 8, 24), "black", { at: [1.17 * s, -0.575, 0.24], turn: [Math.PI / 2 - 0.35, 0, 0], gloss: 0.5 }).rod([1.17 * s, -0.63, 0.22], [1.17 * s, -0.575, 0.24], 0.012, "metal"); h.box(0.36, 0.012, 0.11, "dark", [0.42 * s, 0.445, 0.6], { turn: [-0.5, 0.2 * s, 0], gloss: 0.5 }); h.tube([[0.98 * s, 0.4, 0.3], [0.93 * s, 0.33, 0.32], [0.9 * s, 0.29, 0.37]], 0.006, "dark"); h.add(new THREE.ConeGeometry(0.02, 0.045, 10), "dark", { at: [0.9 * s, 0.275, 0.385], turn: [0.6, 0, 0] }); }
    // the compass, up on the middle post
    h.box(0.07, 0.06, 0.06, "black", [0, 0.33, 0.83], { gloss: 0.5 }).box(0.05, 0.024, 0.01, "white", [0, 0.33, 0.797], { r: 0 });
  }

  private panel(h: Heap): void {
    // the glareshield: from the windows' foot back over the panel, a soft rounded lip, and the autopilot's strip in it
    const top = (x: number, k: number): [number, number, number] => { const f = Math.abs(x) / 1.2, front = 1.22 - 0.3 * f ** 1.6; return [x, SILL + 0.03 + 0.035 * Math.sin(k * Math.PI / 2) - 0.012 * f, front + (0.755 + 0.05 * f - front) * k]; };
    const xs = Array.from({ length: 25 }, (_, i) => -1.2 + i * 0.1), rows = [0, 0.3, 0.6, 0.85, 1].map(k => xs.map(x => top(x, k))), lip = rows.at(-1)!;
    rows.push(lip.map(([x, y, z]) => [x, y - 0.008, z - 0.016]), lip.map(([x, y, z]) => [x, y - 0.026, z - 0.022]), lip.map(([x, y, z]) => [x, y - 0.045, z - 0.012]), lip.map(([x, y, z]) => [x, y - 0.05, z + 0.12]));
    h.skin(rows, "dark", { flip: true, gloss: 0.05 });
    h.box(0.9, 0.092, 0.06, "trim", [0, STRIP.y, STRIP.z + 0.02], { r: 0.008, gloss: 0.2 });
    for (const s of [1, -1]) for (const [x, c] of [[0.56, "red"], [0.62, "amber"]] as const) h.box(0.042, 0.03, 0.012, c, [x * s, STRIP.y - 0.004, STRIP.z + 0.002], { gloss: 0.5 });
    // the panel itself, leaning back, a dark frame proud of it round every screen
    h.box(2.5, 0.56, 0.03, "panel", facing(0, -0.03, 0.02).toArray() as [number, number, number], { turn: [-PANEL_LEAN, 0, 0], gloss: 0.12 });
    for (const [x, , w, H] of FACES) { const f = (dx: number, dy: number, W: number, Q: number) => h.box(W, Q, 0.022, "black", facing(x + dx, dy, -0.001).toArray() as [number, number, number], { turn: [-PANEL_LEAN, 0, 0], r: 0.005, gloss: 0.3 }); f(0, H / 2 + 0.008, w + 0.034, 0.017); f(0, -H / 2 - 0.008, w + 0.034, 0.017); f(w / 2 + 0.008, 0, 0.017, H); f(-w / 2 - 0.008, 0, 0.017, H); }
    // the spare dials, and rows of small lit knobs
    for (const s of [1, -1]) {
      for (const [x, y, r] of [[0.745, 0.055, 0.036], [0.745, -0.045, 0.036], [0.84, 0.055, 0.036], [0.84, -0.045, 0.036]] as const) { const at = facing(x * s, y, -0.003).toArray() as [number, number, number]; h.add(new THREE.CylinderGeometry(r, r, 0.012, 24), "black", { at, turn: [Math.PI / 2 - PANEL_LEAN, 0, 0], gloss: 0.6 }).add(new THREE.TorusGeometry(r, 0.004, 6, 24), "metal", { at: facing(x * s, y, -0.009).toArray() as [number, number, number], turn: [-PANEL_LEAN, 0, 0], gloss: 0.5 }); const a = 0.6 + x * 5 + y * 9; h.box(0.003, r * 0.8, 0.002, "white", facing(x * s + Math.sin(a) * r * 0.35, y + Math.cos(a) * r * 0.35, -0.0105).toArray() as [number, number, number], { turn: [-PANEL_LEAN, 0, a * 1], r: 0 }); for (let k = 0; k < 8; k++) { const q = k / 8 * Math.PI * 2; h.box(0.0025, 0.007, 0.0015, "white", facing(x * s + Math.sin(q) * r * 0.8, y + Math.cos(q) * r * 0.8, -0.0102).toArray() as [number, number, number], { turn: [-PANEL_LEAN, 0, q], r: 0 }); } }
      for (let k = 0; k < 5; k++) h.add(new THREE.CylinderGeometry(0.008, 0.009, 0.014, 12), "grey", { at: facing((0.18 + k * 0.105) * s, -0.158, -0.004).toArray() as [number, number, number], turn: [Math.PI / 2 - PANEL_LEAN, 0, 0], gloss: 0.35 });
    }
    // where the gear's lever goes up and down
    h.box(0.05, 0.13, 0.008, "black", facing(-0.4, 0, 0.0).toArray() as [number, number, number], { turn: [-PANEL_LEAN, 0, 0], r: 0.004 });
    // the rudder pedals, down in the dark
    for (const s of [1, -1]) for (const x of [0.41, 0.65]) h.box(0.1, 0.16, 0.025, "metal", [x * s, FLOOR + 0.16, 0.98], { turn: [-0.5, 0, 0], ao: 0.6 });
  }

  private pedestal(h: Heap): void {
    h.box(0.36, 0.6, 1.02, "trim", [0, -1.0, 0.16], { r: 0.02, ao: 0.85 }).box(0.33, 0.02, 0.98, "panel", [0, -0.7, 0.16], { gloss: 0.12 });
    // the throttles' hump with its slots, the levers' too
    h.add(new THREE.CylinderGeometry(0.115, 0.115, 0.2, 28, 1, false, 0, Math.PI), "trim", { at: [0, -0.725, 0.33], turn: [0, 0, Math.PI / 2], gloss: 0.2 });
    for (const x of [0.052, 0, -0.052]) h.add(new THREE.TorusGeometry(0.1155, 0.004, 4, 20, Math.PI * 0.72), "black", { at: [x, -0.725, 0.33], turn: [0, Math.PI / 2, 0], ao: 0.4 });
    for (const x of [0.125, -0.125]) h.box(0.014, 0.004, 0.2, "black", [x, -0.688, 0.2], { r: 0 });
    // the trim wheels either side, the radios behind, each a block with its small window and two knobs
    for (const s of [1, -1]) h.add(new THREE.CylinderGeometry(0.105, 0.105, 0.016, 30), "black", { at: [0.193 * s, -0.75, 0.33], turn: [0, 0, Math.PI / 2], gloss: 0.4 }).add(new THREE.TorusGeometry(0.105, 0.003, 4, 30), "white", { at: [0.202 * s, -0.75, 0.33], turn: [0, Math.PI / 2, 0] });
    for (let k = 0; k < 4; k++) for (const s of [1, -1]) { const z = 0.03 - k * 0.09; h.box(0.145, 0.012, 0.078, "trim", [0.08 * s, -0.686, z], { gloss: 0.25 }).box(0.08, 0.004, 0.024, k % 2 ? "amber" : "black", [0.08 * s, -0.678, z + 0.016], { r: 0, gloss: 0.5, ao: k % 2 ? 0.5 : 1 }); for (const d of [-0.045, 0.045]) h.add(new THREE.CylinderGeometry(0.01, 0.012, 0.018, 12), "metal", { at: [0.08 * s + d, -0.672, z - 0.02], gloss: 0.5 }); }
  }

  private overhead(h: Heap): void {
    // leaning down toward the front, its rows of switches: blocks with toggles and small lit squares
    const at = (x: number, z: number, d = 0): [number, number, number] => [x, 0.545 + (0.32 - z) * 0.12 - d, z]; h.box(0.74, 0.04, 0.92, "panel", at(0, -0.14, -0.022), { turn: [0.12, 0, 0], gloss: 0.12 });
    let n = 7; const rnd = () => (n = n * 16807 % 2147483647) / 2147483647;
    for (let j = 0; j < 5; j++) for (let i = 0; i < 4; i++) { const x = -0.267 + i * 0.178, z = 0.22 - j * 0.178; h.box(0.166, 0.008, 0.166, "trim", at(x, z, 0.001), { turn: [0.12, 0, 0], r: 0.004, gloss: 0.2 }); const kind = rnd(); for (let b = 0; b < 3; b++) for (let a = 0; a < 4; a++) { const u = x - 0.056 + a * 0.0373, v = z + 0.05 - b * 0.05; if (kind < 0.55 ? b === 0 : b < 2) h.box(0.022, 0.006, 0.017, rnd() < 0.08 ? "amber" : rnd() < 0.5 ? "grey" : "white", at(u, v, 0.007), { r: 0, gloss: 0.4, ao: 0.7 }); else if (kind < 0.3) h.add(new THREE.CylinderGeometry(0.0115, 0.0125, 0.02, 10), "black", { at: at(u, v, 0.014), gloss: 0.5 }); else { h.add(new THREE.CylinderGeometry(0.0055, 0.0065, 0.004, 8), "metal", { at: at(u, v, 0.006), gloss: 0.5 }); h.rod(at(u, v, 0.006), at(u, v + (rnd() < 0.7 ? 0.007 : -0.007), 0.026), 0.0022, "metal", { r2: 0.0034, gloss: 0.7, sides: 6 }); } } }
  }

  private seat(h: Heap, x: number): void {
    const z = SEAT.z, y = -0.84;
    h.box(0.16, 0.34, 0.3, "metal", [x, FLOOR + 0.18, z], { gloss: 0.3, ao: 0.7 }).box(0.5, 0.12, 0.5, "seat", [x, y, z], { r: 0.045, turn: [-0.06, 0, 0] }).box(0.46, 0.05, 0.42, "sheep", [x, y + 0.062, z + 0.01], { r: 0.024, turn: [-0.06, 0, 0], gloss: 0 });
    h.box(0.49, 0.72, 0.11, "seat", [x, y + 0.4, z - 0.29], { r: 0.05, turn: [-0.16, 0, 0] }).box(0.42, 0.6, 0.05, "sheep", [x, y + 0.39, z - 0.232], { r: 0.024, turn: [-0.16, 0, 0], gloss: 0 }).box(0.27, 0.17, 0.09, "seat", [x, y + 0.86, z - 0.375], { r: 0.04, turn: [-0.16, 0, 0] });
    for (const s of [1, -1]) h.box(0.055, 0.04, 0.33, "dark", [x + 0.275 * s, y + 0.2, z - 0.06], { r: 0.018, gloss: 0.25 }).box(0.03, 0.17, 0.05, "metal", [x + 0.275 * s, y + 0.1, z - 0.18], { gloss: 0.3 });
  }

  // ---- each frame it's in sight ------------------------------------------------------------------------------------
  /** `plane`: its drawn place (at `at`, turned `rot`); the camera's place in the world; what to show; the hands' own moves. */
  update(dt: number, at: THREE.Vector3, rot: THREE.Quaternion, eye: THREE.Vector3, s: Told, hands: { pitch: number; roll: number; flaps: number; gearDown: boolean }): void {
    const g = this.group; g.position.copy(DECK).applyQuaternion(rot).add(at); g.quaternion.copy(rot); g.updateMatrixWorld(true);
    Q.copy(rot).invert(); this.u.uSun.value.copy(ENV.lightDir.value).applyQuaternion(Q).normalize(); this.u.uSunCol.value.copy(ENV.lightCol.value); this.u.uSky.value.copy(ENV.lightSky.value); this.u.uEye.value.copy(eye).sub(g.position).applyQuaternion(Q);
    this.u.uGlow.value = ENV.night.value; this.u.uShown.value = 0.95 - 0.55 * ENV.night.value;
    const k = 1 - Math.exp(-dt * 9), h = this.shown; h.pitch += (hands.pitch - h.pitch) * k; h.roll += (hands.roll - h.roll) * k; h.lever += (s.lever - h.lever) * k; h.flap += (hands.flaps / 4 - h.flap) * Math.min(1, dt * 5); h.spoil += (s.spoilers - h.spoil) * k; h.gear += ((hands.gearDown ? 1 : 0) - h.gear) * Math.min(1, dt * 6);
    for (const y of this.yokes) y.rotation.x = -h.pitch * 0.13; for (const w of this.wheels) w.rotation.z = h.roll * 1.05;
    for (const t of this.throttles) t.rotation.x = -0.55 + h.lever * 1.15; this.flap.rotation.x = 0.5 - h.flap * 1.0; this.spoil.rotation.x = 0.5 - h.spoil * 1.0; this.gear.rotation.x = (h.gear - 0.5) * 1.0;
    g.updateMatrixWorld(true); this.displays.update(dt, s);
  }
}
const Q = new THREE.Quaternion();
/** the panel leans back at the top by this; the middle of it, and a point on it `x` across, `y` up it, `d` behind its face */
const PANEL_LEAN = -0.16;
function facing(x: number, y: number, d = 0): THREE.Vector3 { return new THREE.Vector3(0, y, d).applyEuler(new THREE.Euler(-PANEL_LEAN, 0, 0)).add(new THREE.Vector3(x, -0.505, 0.795)); }
const STRIP = { y: -0.318, z: 0.725 } as const;
/** the screens on it: across, which part of the picture, wide, high (m) */
const FACES: readonly [number, readonly [number, number, number, number], number, number][] = [[0.56, SCREENS.flight, 0.235, 0.235], [0.295, SCREENS.map, 0.235, 0.235], [0, SCREENS.engines, 0.214, 0.235], [-0.295, SCREENS.map, 0.235, 0.235], [-0.56, SCREENS.flight, 0.235, 0.235]];

/** The shader's `sunIn`: from `p` on the deck toward the sun, to the shell round it: whether that's glass there. */
export function sunIn(sun: THREE.Vector3, p: THREE.Vector3): number {
  if (sun.y < 0 && sun.z < 0) return 0;
  const step = THREE.MathUtils.smoothstep, ox = p.x / 1.45, oz = (p.z + 0.42) / 1.55, dx = sun.x / 1.45, dz = sun.z / 1.55, a = dx * dx + dz * dz + 1e-5, b = ox * dx + oz * dz, q = b * b - a * (ox * ox + oz * oz - 1); if (q < 0) return 0;
  const t = (-b + Math.sqrt(q)) / a, y = p.y + sun.y * t, ang = Math.atan2(Math.abs(p.x + sun.x * t), p.z + sun.z * t + 0.42);
  return step(y, SILL - 0.02, SILL + 0.03) * (1 - step(y, TOP - 0.05, TOP + 0.02)) * step(ang, 0.02, 0.05) * step(Math.abs(ang - 0.66), 0.03, 0.06) * step(Math.abs(ang - 1.27), 0.03, 0.06) * (1 - step(ang, 1.72, 1.8));
}

/** The yoke's wheel: a hub, two arms, and the two horns the hands take. */
export function yokeWheel(): THREE.BufferGeometry {
  const h = new Heap(); h.box(0.13, 0.075, 0.05, "dark", [0, 0, 0], { r: 0.02, gloss: 0.35 }).box(0.05, 0.05, 0.012, "metal", [0, 0, -0.03], { r: 0.005, gloss: 0.6 });
  for (const s of [1, -1]) { h.tube([[0.05 * s, 0, 0], [0.12 * s, -0.012, 0], [0.172 * s, 0.004, -0.004]], 0.0155, "dark", 0.35); h.tube([[0.168 * s, -0.034, 0], [0.18 * s, 0.01, -0.006], [0.182 * s, 0.07, -0.014], [0.16 * s, 0.118, -0.018]], 0.0165, "black", 0.3); h.add(new THREE.SphereGeometry(0.0168, 10, 8), "black", { at: [0.16 * s, 0.118, -0.018] }).add(new THREE.SphereGeometry(0.0166, 10, 8), "black", { at: [0.168 * s, -0.034, 0] }).box(0.012, 0.014, 0.012, s > 0 ? "red" : "metal", [0.163 * s, 0.112, -0.036], { gloss: 0.5 }); }
  return h.done();
}
