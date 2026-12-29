import * as THREE from "three";
import { LAYER_TRAFFIC, type Body, type BodyOptions, type Q4, type V3 } from "../../../engine/physics/PhysicsWorld";
import { ENV } from "../../env/shared";
import { SMOKE, TyreDust } from "../../traffic/tyreDust";
import { FIELD_BOX } from "./near";
import { BASE, Ops, standsOf, type Airline, type Plane } from "./ops";
import { bareOf, loadPaint, loadPlane, paintOf, Rig, SHADE, type PlaneModel } from "./planeModel";

/**
 * The planes at Kuwait International, drawn: where ops.ts says each one is. Near, the whole model with its
 * gear, flaps, fans and tail moving; farther, coarser ones; its lamps from as far as you can see; its shadow;
 * the smoke of its tyres as they meet the runway; and something solid to bump into beside you.
 */
type Solids = { addBoxes(boxes: { size: V3; pos: V3; yaw: number }[], o?: BodyOptions): Body; moveKinematic(b: Body, pos: V3, rot: Q4, dt: number): void; remove(b: Body): void };
export interface PlanesOptions { scene: THREE.Scene; physics: Solids | null; mobile: boolean; heightAt(x: number, z: number): number; base?: string; /** has an object's shaders made ready off the frame (`renderer.compileAsync`) */ compile?: (o: THREE.Object3D) => Promise<unknown> }
/** a plane as it's heard */
export interface PlaneHeard { id: number; x: number; y: number; z: number; thrust: number; speed: number; airborne: boolean }

/** how far off they're run and drawn from (m), and each level's reach */
const REACH = 14000, NEAR = 170, MID = 900, FINE = 380, SOLID = 70;
/** its body, wings, engines and wheels, as boxes: middle, size, turn */
const BOXES: [number, number, number, number, number, number, number][] = [
  [-0.25, 5.4, 1, 5.4, 5.2, 48, 0], [12, 4.9, -5.5, 24, 0.7, 6, 0.62], [-12.5, 4.9, -5.5, 24, 0.7, 6, -0.62], [8, 3.05, 5.6, 2.9, 2.8, 6.6, 0], [-8.5, 3.05, 5.6, 2.9, 2.8, 6.6, 0],
  [5, 1.2, -2.9, 2, 2.6, 3.2, 0], [-5.5, 1.2, -2.9, 2, 2.6, 3.2, 0], [-0.25, 1.3, 19.3, 0.9, 2.6, 1.4, 0], [-0.25, 10.4, -21, 2.6, 4, 9, 0], [-0.25, 7, -22.5, 20, 0.5, 4.5, 0],
];

const LAMP_VERT = /* glsl */ `
attribute vec4 aLamp;
attribute vec4 aAim;
uniform float uScale;
varying vec3 vCol;
varying float vHard;
#include <fog_pars_vertex>
void main() {
  vec4 mvPosition = viewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  float depth = max(-mvPosition.z, 0.1);
  // (aimed ones: bright down their beam, dim from the side, out from behind)
  float k = 1.0;
  if (aAim.w > 0.5) { float c = dot(normalize(cameraPosition - position), aAim.xyz); k = 0.05 * smoothstep(-0.1, 0.25, c) + pow(max(c, 0.0), 14.0) * 1.3; }
  float power = aLamp.w * k, s = (0.5 + 1.6 * power) * uScale / depth;
  gl_Position.z -= 0.0006 * gl_Position.w;
  gl_PointSize = power <= 0.003 ? 0.0 : clamp(s, 2.4 + 3.6 * min(power, 1.6), 64.0);
  vCol = aLamp.rgb * power * clamp(0.5 + s * 0.4, 0.5, 1.0);
  vHard = clamp(power, 0.0, 1.0);
  if (power <= 0.003) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  #include <fog_vertex>
}`;
const LAMP_FRAG = /* glsl */ `
uniform float uDay;
varying vec3 vCol;
varying float vHard;
#include <fog_pars_fragment>
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0; float r2 = dot(c, c);
  if (r2 > 1.0) discard;
  float f = 0.0;
#ifdef USE_FOG
  f = fogAmount() * 0.75;
#endif
  gl_FragColor = vec4((vCol * exp(-r2 * 4.0) * uDay + vec3(0.8) * vCol * exp(-r2 * 26.0)) * 1.7 * (1.0 - f) * (1.0 - smoothstep(0.7, 1.0, r2)), 1.0);
}`;
/** each plane's lamps: left red, right green, tail white; beacons; strobes; landing lights at the wings' roots and on the nose gear */
const LAMPS = 12;

interface Shown {
  p: Plane; at: THREE.Group; body: THREE.Group; near: THREE.SkinnedMesh; mid: THREE.SkinnedMesh; far: THREE.Mesh; rig: Rig; shade: THREE.Mesh; pool: THREE.Mesh; airline: Airline; body3: Body | null; smoked: number; gearUp: boolean;
}
interface Paint { skin: THREE.MeshStandardMaterial; far: THREE.MeshStandardMaterial; small: THREE.Texture; big: THREE.Texture | null; asked: boolean; last: number }

const V = new THREE.Vector3(), W = new THREE.Vector3(), F = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, "YXZ");

export class Planes {
  readonly group = new THREE.Group();
  readonly stats = { planes: 0, near: 0, ready: false };
  ops: Ops | null = null;
  private model: PlaneModel | null = null;
  private asked = false;
  private warmth = 0;
  private readonly shown = new Map<number, Shown>();
  private readonly spare: Shown[] = [];
  private readonly paints = new Map<Airline, Paint | null>();
  private bare: { skin: THREE.MeshStandardMaterial; far: THREE.MeshStandardMaterial } | null = null;
  private lamps: THREE.Points | null = null;
  private smoke: TyreDust | null = null;
  private readonly u = { uScale: { value: 700 }, uDay: { value: 1 } };
  private readonly most: number;
  private time = 0;
  private readonly _heard: PlaneHeard[] = [];
  /** the one the player flies, drawn by whoever flies it (playground/fly/Flown.ts), or seen from its own flight deck: not drawn here, nor its lamps */
  within: Plane | null = null;

  constructor(private readonly o: PlanesOptions) {
    this.most = o.mobile ? 9 : 14;
    this.group.name = "planes"; o.scene.add(this.group);
  }

  /** The planes with their engines running, for the sound. */
  get heard(): readonly PlaneHeard[] {
    this._heard.length = 0;
    if (this.stats.ready) for (const { p } of this.shown.values()) if (p.thrust > 0.02 && p.stage !== "yours") this._heard.push({ id: p.id, x: p.x, y: p.y + 4, z: p.z, thrust: p.thrust, speed: p.speed, airborne: p.stage === "climb" || p.stage === "approach" });
    return this._heard;
  }

  /** Each frame: `dt` 0 while the game's paused; `bodies` whoever a taxiing plane should stop for (and might be walked into by). */
  update(dt: number, camera: THREE.PerspectiveCamera, viewHeight: number, bodies: readonly { x: number; z: number }[]): void {
    const eye = camera.position, away = Math.hypot(Math.max(FIELD_BOX.x0 - eye.x, eye.x - FIELD_BOX.x1, 0), Math.max(FIELD_BOX.z0 - eye.z, eye.z - FIELD_BOX.z1, 0));
    const mine = this.ops?.yours?.flown ? this.ops.yours.plane : null, far = away >= REACH;
    this.group.visible = !far || !!mine;
    if (!this.group.visible) { for (const s of this.shown.values()) this.unsolid(s); return; }
    if (!this.asked) { this.asked = true; void loadPlane(this.o.base).then(async m => { await this.set(m); this.model = m; }).catch(e => { console.warn("the planes couldn't be loaded", e); }); }
    if (!this.model) return;
    // (a working day already under way when you first see it: a little of it worked through each frame)
    if (!this.ops) { this.ops = new Ops({ planes: this.most, busy: this.o.mobile ? 5 : 7, heightAt: (x, z) => this.o.heightAt(x, z) + 0.02 }); return; }
    if (this.warmth < 900) { const end = performance.now() + 3; while (this.warmth < 900 && performance.now() < end) { this.ops.warm(5); this.warmth += 5; } return; }
    this.time += dt;
    if (!far) this.ops.update(dt, bodies); else if (mine) mine.touched += dt;
    this.stats.ready = true;
    for (const p of this.ops.planes) if (!this.shown.has(p.id)) this.show(p);
    for (const [id, s] of this.shown) if (s.p.stage === "gone") this.hide(id, s);
    this.stats.planes = this.shown.size; this.stats.near = 0;
    this.u.uScale.value = viewHeight / (2 * Math.tan(camera.fov * Math.PI / 360));
    this.u.uDay.value = 0.35 + 0.65 * ENV.night.value;
    let k = 0;
    // (away from the airport there's only the one the player's flying)
    for (const s of this.shown.values()) { const here = !far || s.p === mine; s.at.visible = here; if (here) { this.pose(s, dt, eye, bodies); k = this.light(s, k); } else { s.shade.visible = s.pool.visible = false; this.unsolid(s); } }
    const g = this.lamps!.geometry; g.setDrawRange(0, k);
    for (const n of ["position", "aLamp", "aAim"]) { const a = g.getAttribute(n) as THREE.BufferAttribute; a.clearUpdateRanges(); a.addUpdateRange(0, k * a.itemSize); a.needsUpdate = true; }
    this.smoke!.update(ENV.time.value, ENV.dust.value.x * 2.5, ENV.dust.value.y * 2.5);
  }

  /** everything they share; and one made, dressed and its shaders readied, to be the first shown */
  private async set(m: PlaneModel): Promise<void> {
    this.bare = { skin: bareOf(), far: bareOf() };
    const g = new THREE.BufferGeometry(), n = (this.most + 8) * LAMPS;
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute("aLamp", new THREE.BufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute("aAim", new THREE.BufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({ vertexShader: LAMP_VERT, fragmentShader: LAMP_FRAG, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...this.u }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true });
    mat.uniforms.uScale = this.u.uScale; mat.uniforms.uDay = this.u.uDay;
    this.lamps = new THREE.Points(g, mat); this.lamps.frustumCulled = false; this.lamps.renderOrder = 7; this.lamps.name = "plane lamps"; this.group.add(this.lamps);
    this.smoke = new TyreDust(this.group, this.o.mobile ? 40 : 90);
    const t = await loadPaint("kuwait", false, this.o.base), p: Paint = { skin: paintOf(t), far: paintOf(t), small: t, big: null, asked: false, last: 0 }, s = this.make(m);
    this.paints.set("kuwait", p); this.dress(s, p); s.at.removeFromParent(); s.near.visible = s.mid.visible = s.far.visible = s.shade.visible = s.pool.visible = true;
    try { await this.o.compile?.(s.at); await this.o.compile?.(this.lamps); } catch { /* (they'll be made as they're drawn, then) */ }
    s.shade.visible = s.pool.visible = s.at.visible = false; this.group.add(s.at); this.spare.push(s);
  }

  private paint(a: Airline): Paint | null {
    const got = this.paints.get(a); if (got !== undefined) return got;
    this.paints.set(a, null);
    void loadPaint(a, false, this.o.base).then(t => { const p: Paint = { skin: paintOf(t), far: paintOf(t), small: t, big: null, asked: false, last: 0 }; this.paints.set(a, p); for (const s of this.shown.values()) if (s.airline === a) this.dress(s, p); })
      .catch(() => { this.paints.delete(a); });
    return null;
  }
  private dress(s: Shown, p: Paint): void { s.near.material = s.mid.material = [p.skin, this.bare!.skin]; s.far.material = [p.far, this.bare!.far]; s.body.visible = true; }

  private show(p: Plane): void {
    const m = this.model!, s = this.spare.pop() ?? this.make(m);
    s.p = p; s.airline = p.airline; s.smoked = 1e9; s.body.visible = false; s.at.visible = true; s.gearUp = false;
    const paint = this.paint(p.airline); if (paint) this.dress(s, paint);
    this.shown.set(p.id, s);
  }
  private hide(id: number, s: Shown): void { this.unsolid(s); s.at.visible = s.shade.visible = s.pool.visible = false; this.shown.delete(id); this.spare.push(s); }

  private make(m: PlaneModel): Shown {
    const at = new THREE.Group(), body = new THREE.Group(), rig = new Rig(m), none = new THREE.MeshBasicMaterial({ visible: false });
    at.rotation.order = "YXZ"; body.position.z = -m.main; at.add(body);
    const skin = (l: number): THREE.SkinnedMesh => {
      const q = new THREE.SkinnedMesh(m.lods[l]!.full, [none, none]);
      q.bindMode = THREE.DetachedBindMode; q.bind(rig.skeleton, new THREE.Matrix4()); q.boundingSphere = m.lods[l]!.full.boundingSphere!.clone(); q.castShadow = !this.o.mobile || l > 0; q.receiveShadow = l === 0 && !this.o.mobile; body.add(q);
      return q;
    };
    const near = skin(this.o.mobile ? 1 : 0), mid = skin(1), far = new THREE.Mesh(m.lods[2]!.full, [none, none]); body.add(far);
    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    // (rotateX turns the picture's up to −z: the shadow's own up is +z)
    const uv = flat.getAttribute("uv") as THREE.BufferAttribute, P = flat.getAttribute("position"); for (let i = 0; i < 4; i++) uv.setXY(i, P.getX(i) + 0.5, P.getZ(i) + 0.5);
    const quad = (o: THREE.MeshBasicMaterialParameters, order: number): THREE.Mesh => { const q = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, ...o })); q.renderOrder = order; q.visible = false; this.group.add(q); return q; };
    const shade = quad({ color: 0x000000, map: m.shade }, 2), pool = quad({ color: 0xfff0d8, map: beam(), blending: THREE.AdditiveBlending }, 3);
    shade.scale.set(SHADE, 1, SHADE); pool.scale.set(46, 1, 90);
    this.group.add(at);
    return { p: null as unknown as Plane, at, body, near, mid, far, rig, shade, pool, airline: "fedex", body3: null, smoked: 1e9, gearUp: false };
  }

  private pose(s: Shown, dt: number, eye: THREE.Vector3, bodies: readonly { x: number; z: number }[]): void {
    const { p } = s, d = Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z), m = this.model!;
    s.at.position.set(p.x, p.y, p.z); s.at.rotation.set(-p.pitch, p.yaw, p.roll);
    const l = d < NEAR ? 0 : d < MID ? 1 : 2;
    const out = p !== this.within; s.near.visible = out && l === 0; s.mid.visible = out && l === 1; s.far.visible = out && l === 2;
    if (l < 2) { this.stats.near++; s.rig.set(dt, p.gear, p.flaps, p.thrust < 0.01 ? 0 : 3 + p.thrust * 20, p.elevator, p.rudder); }
    // (its wheels aren't drawn once they're put away; far off, not once they're half way)
    const up = l < 2 ? p.gear <= 0.001 : p.gear < 0.5, n = this.o.mobile ? 1 : 0;
    s.near.geometry = up ? m.lods[n]!.clean : m.lods[n]!.full; s.mid.geometry = up ? m.lods[1]!.clean : m.lods[1]!.full; s.far.geometry = up ? m.lods[2]!.clean : m.lods[2]!.full;
    const paint = this.paints.get(s.airline);
    if (paint) {
      if (d < FINE) { paint.last = this.time; if (!paint.asked) { paint.asked = true; void loadPaint(s.airline, true, this.o.base).then(t => { paint.big = t; paint.skin.map = t; }).catch(() => { paint.asked = false; }); } }
      else if (paint.big && this.time - paint.last > 60) { paint.skin.map = paint.small; paint.big.dispose(); paint.big = null; paint.asked = false; }
    }
    // the shadow: soft under it, and thrown along the ground by the sun (or the moon) as it climbs
    const L = ENV.lightDir.value, ground = this.o.heightAt(p.x, p.z), high = p.y - ground, sun = Math.max(0, L.y), long = (high + 3.5) / Math.max(0.2, L.y), sx = p.x + Math.sin(p.yaw) * 2.87 - L.x * long, sz = p.z + Math.cos(p.yaw) * 2.87 - L.z * long;
    const day = 1 - ENV.night.value, dark = (0.5 * day * Math.min(1, sun * 3) + (high < 4 ? 0.12 : 0)) * (1 - THREE.MathUtils.smoothstep(high, 150, 600)) * (d < 2600 ? 1 : 0) * (d < 45 && high < 20 ? 0.45 : 1);
    s.shade.visible = dark > 0.02 && s.body.visible;
    if (s.shade.visible) { s.shade.position.set(sx, (high < 6 ? ground : this.o.heightAt(sx, sz)) + 0.07, sz); s.shade.rotation.y = p.yaw; (s.shade.material as THREE.MeshBasicMaterial).opacity = dark; }
    // its landing lights on the ground ahead
    const pool = ENV.night.value * (p.landing ? 0.5 : p.speed > 0.4 && (p.stage === "out" || p.stage === "in" || p.stage === "yours") ? 0.22 : 0) * (1 - THREE.MathUtils.smoothstep(high, 8, 45)) * (d < 1800 ? 1 : 0);
    s.pool.visible = pool > 0.01;
    if (s.pool.visible) { const on = BASE + 48; s.pool.position.set(p.x + Math.sin(p.yaw) * on, ground + 0.08, p.z + Math.cos(p.yaw) * on); s.pool.rotation.y = p.yaw; (s.pool.material as THREE.MeshBasicMaterial).opacity = pool; }
    // rubber smoke as the main wheels meet the runway
    if (p.touched < 0.5 && s.smoked > p.touched) {
      const now = ENV.time.value; s.smoked = 0;
      for (let i = 0; i < (this.o.mobile ? 12 : 30); i++) { const side = i % 2 ? 5.2 : -5.6, q = (i >> 1) * 0.36; V.set(side + (Math.random() - 0.5) * 1.6, 0.4, 2.87 + q * 3 - 5).applyEuler(s.at.rotation); this.smoke!.puff(SMOKE, p.x + V.x, p.y + 0.4, p.z + V.z, Math.sin(p.yaw) * 16, 1.2, Math.cos(p.yaw) * 16, 0xc9cbce, 1.5 + Math.random() * 1.1, 2.6 + Math.random() * 2.6, now); }
    } else if (p.touched > 5) s.smoked = 1e9;
    this.solid(s, dt, bodies);
  }

  /** its lamps, from the `k`th place on */
  private light(s: Shown, k: number): number {
    const { p } = s, m = this.model!, g = this.lamps!.geometry, P = g.getAttribute("position").array as Float32Array, C = g.getAttribute("aLamp").array as Float32Array, A = g.getAttribute("aAim").array as Float32Array;
    if (!s.body.visible || (k + LAMPS) * 3 > P.length || p === this.within) return k;
    Q.setFromEuler(E.set(-p.pitch, p.yaw, p.roll)); F.set(0, -0.05, 1).normalize().applyQuaternion(Q);
    const put = (at: THREE.Vector3, r: number, gr: number, b: number, w: number, aim: 0 | 1 | -1 = 0) => {
      if (w <= 0.003) return;
      V.copy(at); V.z -= m.main; V.applyQuaternion(Q);
      P[k * 3] = p.x + V.x; P[k * 3 + 1] = p.y + V.y; P[k * 3 + 2] = p.z + V.z; C[k * 4] = r; C[k * 4 + 1] = gr; C[k * 4 + 2] = b; C[k * 4 + 3] = w;
      A[k * 4] = F.x * aim; A[k * 4 + 1] = F.y * aim; A[k * 4 + 2] = F.z * aim; A[k * 4 + 3] = aim ? 1 : 0; k++;
    };
    const night = ENV.night.value, t = ENV.time.value + p.id * 0.37, on = (p.stage !== "parked" && p.stage !== "yours") || p.thrust > 0.02, L = m.lamps;
    if (on) { put(L.left, 1, 0.08, 0.05, 0.1 + 0.4 * night); put(L.right, 0.08, 1, 0.3, 0.1 + 0.4 * night); put(L.tail, 1, 0.95, 0.88, 0.1 + 0.3 * night); }
    if (p.beacon) { const q = t % 1.1, w = Math.exp(-(((q - 0.12) / 0.07) ** 2)) * (0.5 + 0.6 * night); put(L.top, 1, 0.06, 0.03, w); put(L.belly, 1, 0.06, 0.03, w); }
    if (p.strobe) { const q = t % 1.25, w = (Math.exp(-(((q - 0.1) / 0.028) ** 2)) + Math.exp(-(((q - 0.26) / 0.028) ** 2))) * (0.9 + 0.9 * night); put(L.left, 1, 1, 1, w); put(L.right, 1, 1, 1, w); }
    if (p.landing) { put(W.set(4.6, 4.2, 6), 1, 0.96, 0.88, 1.7, 1); put(W.set(-5.1, 4.2, 6), 1, 0.96, 0.88, 1.7, 1); }
    if (p.gear > 0.9 && (p.landing || (p.speed > 0.4 && p.stage !== "push"))) put(W.set(-0.25, 1.9, 19.7), 1, 0.95, 0.85, 0.35 + 0.55 * night, 1);
    return k;
  }

  private solid(s: Shown, dt: number, bodies: readonly { x: number; z: number }[]): void {
    const w = this.o.physics, { p } = s; if (!w) return;
    const by = !(p.stage === "yours" && this.ops?.yours?.flown) && p.y - this.o.heightAt(p.x, p.z) < 12 && bodies.some(b => Math.hypot(b.x - p.x, b.z - p.z) < (s.body3 ? SOLID + 15 : SOLID));
    if (!by) { this.unsolid(s); return; }
    Q.setFromEuler(E.set(-p.pitch, p.yaw, p.roll));
    if (!s.body3) { s.body3 = w.addBoxes(BOXES.map(([x, y, z, a, b, c, yaw]) => ({ pos: { x, y, z: z + 2.87 }, size: { x: a, y: b, z: c }, yaw })), { motion: "kinematic", layer: LAYER_TRAFFIC, friction: 0.5 }); w.moveKinematic(s.body3, p, Q, 1 / 60); }
    else if (dt > 0) w.moveKinematic(s.body3, p, Q, Math.max(dt, 1 / 120));
  }
  private unsolid(s: Shown): void { if (s.body3) { this.o.physics!.remove(s.body3); s.body3 = null; } }

  /** a plane whose front door's near enough to (x, z) to get in at */
  boardable(x: number, z: number): Plane | null { return this.stats.ready && this.group.visible ? this.ops!.boardable(x, z) : null; }
  /** how it's drawn, for what's fixed to it (the flight deck, the wing's mist): its middle point's place and turn */
  drawn(p: Plane): THREE.Object3D | null { return this.shown.get(p.id)?.at ?? null; }

  /** where planes stand, and how many are in: for the tools and the tests */
  get stands(): number { return standsOf().length; }
}

let _beam: THREE.DataTexture | null = null;
/** the pool of light a plane's lamps throw ahead: brightest near the middle, fading out along and across */
function beam(): THREE.DataTexture {
  if (_beam) return _beam;
  const N = 64, px = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const a = (x + 0.5) / N * 2 - 1, b = (y + 0.5) / N, wide = 0.25 + 0.7 * b, k = Math.exp(-((a / wide) ** 2) * 2.2) * Math.min(1, b * 5) * (1 - b) ** 1.6 * (1 - a * a), o = (y * N + x) * 4;
    px[o] = px[o + 1] = px[o + 2] = 255; px[o + 3] = Math.round(Math.min(1, k * 1.5) * 255);
  }
  _beam = new THREE.DataTexture(px, N, N); _beam.magFilter = _beam.minFilter = THREE.LinearFilter; _beam.needsUpdate = true;
  return _beam;
}
