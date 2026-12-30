import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { ENV } from "../../world/env/shared";
import { Displays, SCREENS, SHEET, type Told } from "./Displays";
import { Heap, type Tint } from "./Heap";
import { Legends } from "./Legends";
import { DECKS, FACES, facing, FLOOR, GEAR, lever, LEVERS, mainPanel, overhead, pedestal, SEAT, STRIP, throttlesAt, type DeckKind } from "./Panels";

/**
 * The flight deck, seen from the captain's seat: the windows' posts and the shell round them, the glareshield with the
 * autopilot's strip in its edge, the screens and dials, the pedestal, the board overhead (Panels.ts), two yokes (or, in some,
 * a stick by each window) that move, a throttle for each engine and the flaps', the spoilers' and the gear's levers, two
 * seats, visors and blinds. Its own work, all of it: one shape with its colours in the corners, one with everything that's
 * written on it (Legends.ts), one of the screens, and the small ones that move.
 *
 * Lit by its windows: the sky's light from ahead and above, less the further down and back; the sun only where its rays
 * really come in through a pane, so the patches slide over the panels as the plane turns. From dusk by its own lamps:
 * a warm wash from under the glareshield, a faint one on the pedestal, and every name and scale lit from behind.
 *
 * It isn't in the world's scene: it's drawn over the world by itself, with the captain (engine/core/innerView.ts).
 */
/** the middle of it, in the plane's frame: on its middle line, level with the pilots' eyes */
export const DECK = new THREE.Vector3(-0.25, 6.95, 27.42);
/** the windows' foot and head, round from the front's middle to behind the seats: [x, z] (left side; the right's its mirror) */
const FOOT: readonly [number, number][] = [[0, 1.24], [0.93, 0.98], [1.36, 0.3], [1.52, -0.55], [1.54, -1.5]], HEAD: readonly [number, number][] = [[0, 0.83], [0.74, 0.66], [1.13, 0.12], [1.28, -0.6], [1.3, -1.5]];
const SILL = -0.33, TOP = 0.42;
export { FLOOR, SEAT };
export class FlightDeck {
  readonly group = new THREE.Group();
  readonly displays: Displays;
  private readonly yokes: THREE.Group[] = [];
  private readonly wheels: THREE.Mesh[] = [];
  private readonly throttles: THREE.Mesh[] = []; private readonly backs: THREE.Mesh[] = []; private readonly trims: THREE.Mesh[] = [];
  private readonly flap: THREE.Mesh; private readonly spoil: THREE.Mesh; private readonly gear: THREE.Mesh;
  private readonly u = {
    uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() }, uSky: { value: new THREE.Color() }, uGlow: { value: 0 }, uEye: { value: new THREE.Vector3() }, uShown: { value: 1 },
  };
  private readonly mats: THREE.ShaderMaterial[] = [];
  private readonly shown = { pitch: 0, roll: 0, lever: 0, back: 0, flap: 0, spoil: 0, gear: 1, trim: 0 };

  /** `lite`: a phone's, with fewer pieces to its curves and smaller pictures */
  constructor(displays: Displays, readonly kind: DeckKind = DECKS.dc10, lite = false) {
    this.displays = displays; this.group.name = "flight deck";
    const solid = this.shaded(null), h = new Heap(lite), l = new Legends(lite ? 0.5 : 1), heap = () => new Heap(lite);
    this.shell(h); mainPanel(h, l, SILL); pedestal(h, l, kind); overhead(h, l); this.seat(h, 0.53); this.seat(h, -0.53); if (kind.stick) this.desk(h);
    this.mesh(h.done(), solid, this.group); this.mesh(l.done(), this.shaded(l.texture), this.group);
    // ---- the screens: one shape, each corner told where on the picture it is ----
    const pos: number[] = [], uv: number[] = [], put = (r: readonly [number, number, number, number], c: THREE.Vector3, right: THREE.Vector3, up: THREE.Vector3) => { for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] as const) { pos.push(c.x + right.x * a + up.x * b, c.y + right.y * a + up.y * b, c.z + right.z * a + up.z * b); uv.push((r[0] + (a + 1) / 2 * r[2]) / SHEET.w, 1 - (r[1] + (1 - b) / 2 * r[3]) / SHEET.h); } };
    const right = new THREE.Vector3(-1, 0, 0), up = facing(0, 1).sub(facing(0, 0)), out = facing(0, 0, -0.006).sub(facing(0, 0));
    for (const f of FACES) put(f.part, facing(f.x, f.y).add(out), right.clone().multiplyScalar(f.w / 2), up.clone().multiplyScalar(f.h / 2));
    put(SCREENS.strip, new THREE.Vector3(0, STRIP.y, STRIP.z - 0.0115), right.clone().multiplyScalar(STRIP.wide / 2), new THREE.Vector3(0, STRIP.high / 2, 0));
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); this.mesh(g, this.screen(displays.texture), this.group);
    // ---- what moves ----
    if (kind.stick) { const stick = sideStick(); for (const s of [1, -1]) { const y = new THREE.Group(); y.position.set(STICK.x * s, STICK.y, STICK.z); this.wheels.push(this.mesh(stick, solid, y)); this.yokes.push(y); this.group.add(y); } }
    else {
      const wheel = yokeWheel(), column = heap().rod([0, 0, 0], [0, 0.73, -0.085], 0.03, "grey", { gloss: 0.35, sides: 12 }).add(new THREE.CylinderGeometry(0.06, 0.075, 0.1, h.round(14)), "dark", { at: [0, 0.02, 0] }).done();
      for (const x of [0.53, -0.53]) { const y = new THREE.Group(); y.position.set(x, FLOOR + 0.03, 0.55); this.mesh(column, solid, y); const w = this.mesh(wheel, solid, y); w.position.set(0, 0.765, -0.118); this.yokes.push(y); this.wheels.push(w); this.group.add(y); }
    }
    // (each throttle with its own small lever for reverse, on its front)
    const at = throttlesAt(kind.engines), gap = Math.abs(at[0]! - at[1]!), arm = heap(), back = heap().box(0.008, 0.07, 0.01, "metal", [0, 0.03, 0], { gloss: 0.6 }).box(gap * 0.6, 0.014, 0.016, "black", [0, 0.068, 0], { r: 0.005, gloss: 0.35 }).done();
    if (kind.stick) arm.box(gap * 0.5, 0.2, 0.024, "grey", [0, 0.09, 0], { r: 0.006, gloss: 0.4 }).box(gap * 0.86, 0.03, 0.046, "white", [0, 0.2, 0], { r: 0.01, gloss: 0.35 }).box(0.008, 0.008, 0.012, "red", [0, 0.2, -0.024], { r: 0 });
    else arm.box(0.012, 0.19, 0.02, "metal", [0, 0.095, 0], { gloss: 0.6 }).add(new THREE.CapsuleGeometry(0.0165, Math.max(0.012, gap * 0.92 - 0.033), 4, h.round(12)), "white", { at: [0, 0.2, 0], turn: [0, 0, Math.PI / 2], gloss: 0.4 });
    const throttle = arm.done(); for (const x of at) { const m = this.mesh(throttle, solid, this.group); m.position.set(x, LEVERS.y, LEVERS.z); this.throttles.push(m); const b = this.mesh(back, solid, m); b.position.set(0, 0.125, 0.018); this.backs.push(b); }
    this.flap = this.mesh(heap().box(0.01, 0.13, 0.016, "metal", [0, 0.065, 0], { gloss: 0.6 }).box(0.045, 0.022, 0.035, "white", [0, 0.14, 0], { gloss: 0.4 }).done(), solid, this.group); this.flap.position.set(...LEVERS.flap);
    this.spoil = this.mesh(heap().box(0.01, 0.13, 0.016, "metal", [0, 0.065, 0], { gloss: 0.6 }).box(0.022, 0.05, 0.022, "dark", [0, 0.145, 0], { gloss: 0.4 }).done(), solid, this.group); this.spoil.position.set(...LEVERS.spoil);
    this.gear = this.mesh(heap().rod([0, 0, 0], [0, 0, -0.06], 0.007, "metal", { gloss: 0.6 }).add(new THREE.CylinderGeometry(0.0225, 0.0225, 0.016, h.round(20)), "white", { at: [0, 0, -0.064], turn: [0, 0, Math.PI / 2], gloss: 0.3 }).add(new THREE.CylinderGeometry(0.012, 0.012, 0.018, h.round(14)), "grey", { at: [0, 0, -0.064], turn: [0, 0, Math.PI / 2], gloss: 0.4 }).done(), solid, this.group); this.gear.position.copy(facing(GEAR.x, GEAR.y));
    // (the trim's two wheels, with a white mark to see them turn by)
    const trim = heap().add(new THREE.CylinderGeometry(0.105, 0.105, 0.014, h.round(34)), "black", { turn: [0, 0, Math.PI / 2], gloss: 0.4 }).add(new THREE.TorusGeometry(0.105, 0.0035, 5, h.round(34)), "dark", { at: [0, 0, 0], turn: [0, Math.PI / 2, 0], gloss: 0.4 }).box(0.0152, 0.03, 0.008, "white", [0, 0.09, 0], { r: 0 }).box(0.0152, 0.03, 0.008, "white", [0, -0.09, 0], { r: 0 }).done();
    if (!kind.stick) for (const s of [1, -1]) { const m = this.mesh(trim, solid, this.group); m.position.set(0.189 * s, -0.75, 0.33); this.trims.push(m); }
    for (const m of this.mats) m.fog = false;
  }
  /** the captain's yoke, for the hands; and where the throttles' heads are now (the deck's frame) */
  get yoke(): THREE.Mesh { return this.wheels[0]!; }
  knob(out: THREE.Vector3): THREE.Vector3 { const a = this.throttles[0]!.rotation.x; return out.set(0.01, LEVERS.y + Math.cos(a) * 0.2, LEVERS.z + Math.sin(a) * 0.2); }
  /** 0 … 1: how much of the sun comes in through the windows to a place on the deck (as the shader has it for every point of it) */
  sunAt(p: THREE.Vector3): number { return sunIn(this.u.uSun.value, p); }
  private mesh(g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D): THREE.Mesh { const q = new THREE.Mesh(g, m); q.frustumCulled = false; q.castShadow = q.receiveShadow = false; to.add(q); return q; }

  // ---- how it's shaded -----------------------------------------------------------------------------------------
  /** `art`: the picture its faces carry (Legends.ts), or null: its corners' own colours */
  private shaded(art: THREE.Texture | null): THREE.ShaderMaterial {
    const m = new THREE.ShaderMaterial({
      uniforms: { ...this.u, uDeck: this.deck, uArt: { value: art } }, side: art ? THREE.FrontSide : THREE.DoubleSide, defines: art ? { ART: "" } : {}, polygonOffset: !!art, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      vertexShader: /* glsl */ `
        uniform mat4 uDeck; varying vec3 vP, vN;
        #ifdef ART
          attribute float aLit; varying vec3 vUv;
        #else
          attribute vec4 color; varying vec4 vC;
        #endif
        void main() {
          #ifdef ART
            vUv = vec3(uv, aLit);
          #else
            vC = color;
          #endif
          vec4 mv = modelViewMatrix * vec4(position, 1.0); vP = (uDeck * mv).xyz; vN = mat3(uDeck) * (mat3(modelViewMatrix) * normal);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vP, vN; uniform vec3 uSun, uSunCol, uSky, uEye; uniform float uGlow, uShown;
        #ifdef ART
          varying vec3 vUv; uniform sampler2D uArt;
        #else
          varying vec4 vC;
        #endif
        /** how much of the sun comes in to here: along its ray to the shell, and whether that's glass there */
        float sunIn(vec3 p) {
          if (uSun.y < 0.0 && uSun.z < 0.0) return 0.0;
          vec2 r = vec2(1.45, 1.55), o = (p.xz - vec2(0.0, -0.42)) / r, d = uSun.xz / r; float a = dot(d, d) + 1e-5, b = dot(o, d), c = dot(o, o) - 1.0, q = b * b - a * c; if (q < 0.0) return 0.0;
          float t = (-b + sqrt(q)) / a; vec3 h = p + uSun * t; float ang = atan(abs(h.x), h.z + 0.42);
          float band = smoothstep(${(SILL - 0.02).toFixed(2)}, ${(SILL + 0.03).toFixed(2)}, h.y) * (1.0 - smoothstep(${(TOP - 0.05).toFixed(2)}, ${(TOP + 0.02).toFixed(2)}, h.y));
          float bar = smoothstep(0.02, 0.05, ang) * smoothstep(0.03, 0.06, abs(ang - 0.66)) * smoothstep(0.03, 0.06, abs(ang - 1.27)) * (1.0 - smoothstep(1.72, 1.8, ang));
          return band * bar;
        }
        void main() {
          #ifdef ART
            vec4 vC = vec4(texture2D(uArt, vUv.xy).rgb, 0.12);
            if (vUv.z > 0.5) { gl_FragColor = vec4(vC.rgb * uShown * 0.85 + uSky * 0.006, 1.0); } else {
          #else
            {
          #endif
          vec3 n = normalize(gl_FrontFacing ? vN : -vN), v = normalize(uEye - vP), base = vC.rgb;
          // (under the glareshield it's dim: the sky's light comes over its lip)
          float under = mix(1.0, 0.5 + 0.5 * smoothstep(-0.36, -0.62, vP.y), smoothstep(0.70, 0.76, vP.z) * step(vP.y, -0.352));
          float sky = (0.24 + 0.30 * max(0.0, dot(n, normalize(vec3(0.0, 0.55, 0.85)))) + 0.10 * max(0.0, n.y) + 0.10 * abs(n.x)) * under, sun = max(0.0, dot(n, uSun)) * sunIn(vP + n * 0.01);
          vec3 h = normalize(uSun + v); float shine = vC.a * pow(max(0.0, dot(n, h)), 60.0) * step(0.001, sun), rim = vC.a * 0.22 * pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 4.0);
          vec3 inside = uSky * 3.4 + uSunCol * 0.15; // (as the eye has it once it's used to indoors)
          vec3 c = base * (inside * sky + uSunCol * sun * 0.85) + uSunCol * shine * 0.7 + uSky * rim * 0.5;
          // after dark: a warm wash down the panel from under the glareshield; a fainter one over the pedestal and the seats, from the board overhead; the screens' own light
          vec3 tilt = normalize(vec3(0.0, -0.45, 0.72) - vP);
          float wash = smoothstep(0.52, 0.72, vP.z) * exp(-max(0.0, -0.36 - vP.y) * 3.4) * step(vP.y, -0.352) * (0.35 + 0.65 * max(0.0, -n.z)), low = exp(-dot(vP.xz - vec2(0.0, 0.12), vP.xz - vec2(0.0, 0.12)) * 2.2) * (0.25 + 0.75 * max(0.0, n.y));
          c += uGlow * base * (vec3(1.0, 0.70, 0.42) * (wash * 0.44 + low * 0.10 * step(vP.y, 0.4)) + vec3(0.78, 0.72, 0.68) * 0.026 + vec3(0.45, 0.6, 0.8) * 0.06 * max(0.0, dot(n, tilt)) * exp(-length(vP - vec3(0.0, -0.45, 0.8)) * 1.3));
          #ifdef ART
            c += uGlow * base * vec3(1.0, 0.84, 0.62) * smoothstep(0.34, 0.62, max(base.r, max(base.g, base.b))) * 0.52;
          #endif
          gl_FragColor = vec4(c, 1.0);
          }
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mats.push(m);
    // (from the eye to the deck, not by way of the map's middle: far out on it single precision is too coarse for the edges of the sun)
    m.onBeforeRender = (_r, _s, cam) => { this.deck.value.copy(this.group.matrixWorld).invert().multiply(cam.matrixWorld); };
    return m;
  }
  private readonly deck = { value: new THREE.Matrix4() };
  private screen(picture: THREE.Texture): THREE.ShaderMaterial {
    const m = new THREE.ShaderMaterial({
      uniforms: { ...this.u, uPic: { value: picture } }, side: THREE.DoubleSide,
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
    for (const s of [1, -1]) { h.box(0.36, 0.05, 1.3, "trim", [1.27 * s, -0.64, -0.25], { gloss: 0.25 }).box(0.34, 0.54, 1.3, "shell", [1.29 * s, -0.93, -0.25], { ao: 0.8 }); h.add(new THREE.TorusGeometry(0.062, 0.011, 8, 24), "black", { at: [1.17 * s, -0.575, 0.24], turn: [Math.PI / 2 - 0.35, 0, 0], gloss: 0.5 }).rod([1.17 * s, -0.63, 0.22], [1.17 * s, -0.575, 0.24], 0.012, "metal"); h.tube([[0.98 * s, 0.4, 0.3], [0.93 * s, 0.33, 0.32], [0.9 * s, 0.29, 0.37]], 0.006, "dark"); h.add(new THREE.ConeGeometry(0.02, 0.045, 10), "dark", { at: [0.9 * s, 0.275, 0.385], turn: [0.6, 0, 0] }); }
    // a smoked visor for each front pane, folded up under its rail; a blind rolled up over each side pane, a hand's breadth of it down
    const along = (i: number, y: number, k: number, s: number): [number, number, number] => { const a = HEAD[i]!, b = HEAD[i + 1]!; return [(a[0] + (b[0] - a[0]) * k) * 0.965 * s, y, (a[1] + (b[1] - a[1]) * k) * 0.965]; };
    for (const s of [1, -1]) {
      h.rod(along(0, 0.402, 0.12, s), along(0, 0.402, 0.94, s), 0.007, "metal", { gloss: 0.6, sides: 8 }).box(0.44, 0.085, 0.006, "glass", [along(0, 0, 0.6, s)[0], 0.372, along(0, 0, 0.6, s)[2] - 0.045], { turn: [0.95, 0.225 * s, 0], r: 0.003, gloss: 0.8 });
      for (const i of [1, 2]) { const a = along(i, 0.375, 0.1, s), b = along(i, 0.375, 0.9, s); h.rod(a, b, 0.016, "grey", { gloss: 0.25 }); h.skin([[a, b], [[a[0], 0.3, a[2]], [b[0], 0.3, b[2]]]], "blind", { flip: s < 0, ao: 0.9 }).rod([a[0], 0.3, a[2]], [b[0], 0.3, b[2]], 0.006, "dark"); }
      // the wipers outside, lying along the foot of the glass; the crank and the catch of the pane that opens
      h.rod([0.1 * s, SILL + 0.045, 1.235], [0.78 * s, SILL + 0.06, 1.06], 0.007, "black", { sides: 6 }).rod([0.62 * s, SILL + 0.02, 1.15], [0.44 * s, SILL + 0.075, 1.165], 0.008, "dark", { sides: 6 });
      h.add(new THREE.CylinderGeometry(0.02, 0.022, 0.02, h.round(16)), "dark", { at: [1.2 * s, SILL - 0.075, 0.5], turn: [0, 0.6 * s, Math.PI / 2], gloss: 0.4 }).rod([1.18 * s, SILL - 0.075, 0.49], [1.17 * s, SILL - 0.02, 0.46], 0.006, "metal", { gloss: 0.6 }).add(new THREE.SphereGeometry(0.012, h.round(10), h.round(8)), "black", { at: [1.168 * s, SILL - 0.015, 0.457], gloss: 0.4 });
      // on the wall by each of them: the mask's box, a headset on its hook, a net with the charts, a cup in its ring
      h.box(0.05, 0.13, 0.17, "dark", [1.42 * s, -0.5, -0.32], { r: 0.012, gloss: 0.3 }).box(0.052, 0.03, 0.06, "red", [1.418 * s, -0.46, -0.32], { r: 0.004, gloss: 0.35 }).add(new THREE.TorusGeometry(0.075, 0.009, 6, h.round(20), Math.PI), "black", { at: [1.36 * s, -0.48, -0.62], turn: [0, Math.PI / 2, 0], gloss: 0.35 });
      for (const d of [-0.075, 0.075]) h.add(new THREE.SphereGeometry(0.03, h.round(12), h.round(8)), "black", { at: [1.35 * s, -0.49, -0.62 + d], gloss: 0.3 });
      h.box(0.03, 0.2, 0.3, "trim", [1.38 * s, -0.74, 0.3], { r: 0.008 }).box(0.012, 0.23, 0.22, "white", [1.363 * s, -0.69, 0.31], { r: 0, turn: [0.08, 0, 0], ao: 0.8 });
      if (!this.kind.stick) h.add(new THREE.TorusGeometry(0.038, 0.004, 6, h.round(20)), "metal", { at: [1.17 * s, -0.6, -0.02], turn: [Math.PI / 2, 0, 0], gloss: 0.6 }).add(new THREE.CylinderGeometry(0.035, 0.028, 0.085, h.round(16)), "white", { at: [1.17 * s, -0.607, -0.02], gloss: 0.3 });
    }
    // behind: the door's frame and its peephole, a folded seat, cupboards either side; rivets of light along the ceiling's edge
    h.box(0.76, 0.05, 0.05, "trim", [0, 0.52, -1.47], {}).box(0.05, 1.75, 0.05, "trim", [0.37, -0.36, -1.47]).box(0.05, 1.75, 0.05, "trim", [-0.37, -0.36, -1.47]).add(new THREE.CylinderGeometry(0.014, 0.014, 0.02, 12), "black", { at: [0, 0.24, -1.46], turn: [Math.PI / 2, 0, 0], gloss: 0.7 });
    h.box(0.42, 0.5, 0.1, "seat", [0.78, -0.55, -1.4], { r: 0.04 }).box(0.42, 0.16, 0.08, "seat", [0.78, -0.16, -1.42], { r: 0.04 }).box(0.5, 1.1, 0.14, "trim", [-0.82, -0.65, -1.42], { r: 0.012, gloss: 0.2 }).box(0.44, 0.48, 0.02, "panel", [-0.82, -0.4, -1.345], { r: 0.006 }).box(0.44, 0.48, 0.02, "panel", [-0.82, -0.92, -1.345], { r: 0.006 });
    // the compass, up on the middle post
    h.box(0.07, 0.06, 0.06, "black", [0, 0.33, 0.83], { gloss: 0.5 }).box(0.05, 0.024, 0.01, "white", [0, 0.33, 0.797], { r: 0 });
  }

  private seat(h: Heap, x: number): void {
    const z = SEAT.z, y = -0.84, o = Math.sign(x);
    // on its rails: the pillar, the pan with its rolled front, the sheepskin over both
    for (const s of [1, -1]) h.box(0.035, 0.03, 0.8, "metal", [x + 0.17 * s, FLOOR + 0.035, z + 0.02], { r: 0, gloss: 0.4, ao: 0.7 });
    h.box(0.3, 0.05, 0.34, "dark", [x, FLOOR + 0.075, z], { ao: 0.7 }).box(0.16, 0.3, 0.26, "metal", [x, FLOOR + 0.22, z], { gloss: 0.3, ao: 0.7 }).box(0.5, 0.11, 0.48, "seat", [x, y, z], { r: 0.045, turn: [-0.06, 0, 0] }).box(0.46, 0.05, 0.42, "sheep", [x, y + 0.062, z + 0.01], { r: 0.024, turn: [-0.06, 0, 0], gloss: 0 });
    for (const s of [1, -1]) h.box(0.07, 0.06, 0.44, "seat", [x + 0.225 * s, y + 0.055, z], { r: 0.028, turn: [-0.06, 0, 0] });
    h.box(0.49, 0.72, 0.1, "seat", [x, y + 0.4, z - 0.295], { r: 0.05, turn: [-0.16, 0, 0] }).box(0.4, 0.6, 0.05, "sheep", [x, y + 0.39, z - 0.235], { r: 0.024, turn: [-0.16, 0, 0], gloss: 0 }).box(0.27, 0.17, 0.09, "seat", [x, y + 0.87, z - 0.378], { r: 0.04, turn: [-0.16, 0, 0] }).box(0.22, 0.13, 0.03, "sheep", [x, y + 0.87, z - 0.328], { r: 0.014, turn: [-0.16, 0, 0], gloss: 0 });
    for (const s of [1, -1]) { h.box(0.065, 0.045, 0.34, "dark", [x + 0.285 * s, y + 0.2, z - 0.06], { r: 0.02, gloss: 0.25 }).box(0.03, 0.17, 0.05, "metal", [x + 0.285 * s, y + 0.1, z - 0.18], { gloss: 0.3 }).rod([x + 0.07 * s, y + 0.79, z - 0.36], [x + 0.07 * s, y + 0.72, z - 0.35], 0.008, "metal", { gloss: 0.6 }); if (o < 0) h.box(0.042, 0.5, 0.006, "belt", [x + 0.1 * s, y + 0.44, z - 0.198], { turn: [-0.16, 0, 0], r: 0 }); }
    if (o < 0) h.add(new THREE.CylinderGeometry(0.032, 0.032, 0.02, h.round(18)), "metal", { at: [x, y + 0.115, z + 0.08], gloss: 0.6 });
  }

  /** a stick's own desk by each window: the armrest behind it, its boot; and a table in the panel where a yoke would be */
  private desk(h: Heap): void {
    for (const s of [1, -1]) { h.box(0.2, 0.16, 0.34, "trim", [STICK.x * s, STICK.y - 0.085, STICK.z - 0.03], { r: 0.02, gloss: 0.2 }).add(new THREE.CylinderGeometry(0.034, 0.05, 0.03, h.round(18)), "black", { at: [STICK.x * s, STICK.y + 0.01, STICK.z] }).box(0.09, 0.05, 0.28, "dark", [STICK.x * s, STICK.y + 0.045, STICK.z - 0.3], { r: 0.024, gloss: 0.2 }); h.box(0.42, 0.02, 0.05, "grey", facing(0.53 * s, -0.215, -0.02).toArray() as [number, number, number], { r: 0.008, gloss: 0.3 }); }
  }

  private readonly where = DECK.clone();
  /** Where the captain's eyes are in this plane. */
  place(eye: readonly [number, number, number]): void { this.where.set(eye[0] - SEAT.x, eye[1], eye[2]); }
  dispose(): void { const seen = new Set<{ dispose(): void }>(this.mats); this.group.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) seen.add(m.geometry); }); for (const m of this.mats) for (const u of Object.values(m.uniforms)) if ((u.value as THREE.Texture | null)?.isTexture) seen.add(u.value as THREE.Texture); for (const x of seen) x.dispose(); }

  // ---- each frame it's in sight ------------------------------------------------------------------------------------
  /** `plane`: its drawn place (at `at`, turned `rot`); the camera's place in the world; what to show; the hands' own moves. */
  update(dt: number, at: THREE.Vector3, rot: THREE.Quaternion, eye: THREE.Vector3, s: Told, hands: { pitch: number; roll: number; flaps: number; gearDown: boolean; /** the tailplane's trim, −1 … 1 */ trim: number }): void {
    const g = this.group; g.position.copy(this.where).applyQuaternion(rot).add(at); g.quaternion.copy(rot); g.updateMatrixWorld(true);
    Q.copy(rot).invert(); this.u.uSun.value.copy(ENV.lightDir.value).applyQuaternion(Q).normalize(); this.u.uSunCol.value.copy(ENV.lightCol.value); this.u.uSky.value.copy(ENV.lightSky.value); this.u.uEye.value.copy(eye).sub(g.position).applyQuaternion(Q);
    const dusk = this.u.uGlow.value = THREE.MathUtils.smoothstep(ENV.night.value, 0.04, 0.55); this.u.uShown.value = 0.95 - 0.38 * dusk;
    const k = 1 - Math.exp(-dt * 9), h = this.shown; h.pitch += (hands.pitch - h.pitch) * k; h.roll += (hands.roll - h.roll) * k; h.lever += (s.lever - h.lever) * k; h.flap += (hands.flaps / 4 - h.flap) * Math.min(1, dt * 5); h.spoil += (s.spoilers - h.spoil) * k; h.gear += ((hands.gearDown ? 1 : 0) - h.gear) * Math.min(1, dt * 6); h.back += ((s.reverse ? 1 : 0) - h.back) * Math.min(1, dt * 5); h.trim += (hands.trim - h.trim) * Math.min(1, dt * 4);
    if (this.kind.stick) for (const y of this.yokes) y.rotation.set(-h.pitch * 0.26, 0, h.roll * 0.3); else { for (const y of this.yokes) y.rotation.x = -h.pitch * 0.13; for (const w of this.wheels) w.rotation.z = h.roll * 1.05; }
    for (const t of this.throttles) t.rotation.x = lever(h.lever); for (const b of this.backs) b.rotation.x = 0.35 - h.back * 1.25; this.flap.rotation.x = 0.5 - h.flap * 1.0; this.spoil.rotation.x = 0.5 - h.spoil * 1.0; this.gear.rotation.x = (h.gear - 0.5) * 1.0; for (const t of this.trims) t.rotation.x = h.trim * 9;
    g.updateMatrixWorld(true); this.displays.update(dt, s);
  }
}
const Q = new THREE.Quaternion();
/** a stick by the window: where it stands */
export const STICK = { x: 1.06, y: -0.55, z: 0.3 } as const;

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

/** The stick by the window: a grip shaped to the left hand (mirrored for the other seat, near enough), its trigger and its button. */
export function sideStick(): THREE.BufferGeometry {
  return new Heap().rod([0, 0, 0], [0, 0.05, 0], 0.012, "metal", { gloss: 0.5 }).tube([[0, 0.035, 0], [0, 0.09, -0.004], [0, 0.135, 0.002], [0, 0.165, 0.008]], 0.019, "black", 0.3).add(new THREE.SphereGeometry(0.0205, 14, 10), "black", { at: [0, 0.168, 0.009], gloss: 0.3 }).add(new THREE.CylinderGeometry(0.006, 0.006, 0.006, 10), "red", { at: [0, 0.188, 0.004], turn: [-0.3, 0, 0], gloss: 0.4 }).box(0.01, 0.026, 0.01, "metal", [0, 0.135, 0.023], { gloss: 0.4 }).done();
}
