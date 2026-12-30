import * as THREE from "three";
import { LAYER_TRAFFIC, type Body, type BodyOptions, type Q4, type V3 } from "../../../engine/physics/PhysicsWorld";
import { ENV } from "../../env/shared";
import { SMOKE, TyreDust } from "../../traffic/tyreDust";
import { paintIndex, PAINTS, solidOf, TYPE_IDS, TYPES, type Airline, type TypeId } from "./fleet";
import { FIELD_BOX } from "./near";
import { Ops, standsOf, type Plane } from "./ops";
import { Apron } from "./Apron";
import { bareOf, loadFine, loadPaint, loadPlane, manyOf, paintOf, Pile, Rig, shades, SHADOW, type Lod, type PlaneModel } from "./planeModel";

/**
 * The planes at Kuwait International, drawn: where ops.ts says each one is, each its own type in its own airline's paint.
 * The few near you, and those in the air, one by one: the whole model with its gear, flaps, fans and tail moving. All the rest, standing or
 * taxiing far off, a type at a time in one draw, however many there are. Their lamps from as far as you can see; their
 * shadows; the smoke of their tyres as they meet the runway; and something solid to bump into beside you.
 *
 * What a type needs is fetched when one of it is first about: its coarse model and small paints near the airport, the fine ones
 * only close by.
 */
type Solids = { addBoxes(boxes: { size: V3; pos: V3; yaw: number }[], o?: BodyOptions): Body; moveKinematic(b: Body, pos: V3, rot: Q4, dt: number): void; remove(b: Body): void };
export interface PlanesOptions { scene: THREE.Scene; physics: Solids | null; mobile: boolean; heightAt(x: number, z: number): number; /** of the day, 0 … 24 */ hour?: () => number; base?: string; /** has an object's shaders made ready off the frame (`renderer.compileAsync`) */ compile?: (o: THREE.Object3D) => Promise<unknown> }
/** a plane as it's heard */
export interface PlaneHeard { id: number; x: number; y: number; z: number; thrust: number; speed: number; airborne: boolean }

/** how far off they're run and drawn from; one by one nearer than this (and on till a bit past it), the finest nearer than this; the middling level's reach (all m) */
const REACH = 14000, NEAR = 190, FINE = 170, MID = 520, SOLID = 80;
/** the most drawn whole at once; the most paints kept whole */
const MOST = { computer: 7, phone: 4 }, WHOLE = 4;
/** room kept for more than the airport's own: other players' */
const ROOM = 24;

export const LAMP_VERT = /* glsl */ `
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
export const LAMP_FRAG = /* glsl */ `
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

interface Shown { p: Plane; type: TypeId; at: THREE.Group; body: THREE.Group; mesh: THREE.SkinnedMesh; rig: Rig; paint: Paint; seen: number }
/** an airline's paint on a type, for those drawn whole */
interface Paint { type: TypeId; airline: Airline; skin: THREE.MeshStandardMaterial | null; half: THREE.Texture | null; whole: THREE.Texture | null; asked: boolean; last: number }
/** a type: its model, and all of it that stand far off */
interface Kind { model: PlaneModel; mid: THREE.InstancedMesh; far: THREE.InstancedMesh; spare: Shown[]; fine: "no" | "asked" | "here" }

const V = new THREE.Vector3(), W = new THREE.Vector3(), F = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, "YXZ"), M = new THREE.Matrix4(), ONE = new THREE.Vector3(1, 1, 1), BALL = new THREE.Sphere(), SEEN = new THREE.Frustum(), PV = new THREE.Matrix4();

export class Planes {
  readonly group = new THREE.Group();
  readonly stats = { planes: 0, near: 0, drawn: 0, ready: false };
  ops: Ops | null = null;
  private asked = false;
  private warmth = 0;
  private readonly kinds = new Map<TypeId, Kind | null>();
  private fetching = 0;
  private readonly shown = new Map<number, Shown>();
  private readonly paints = new Map<string, Paint>();
  private bare: THREE.MeshStandardMaterial | null = null;
  private many: THREE.MeshStandardMaterial | null = null;
  private pile: Pile | null = null;
  private shadeTex: THREE.DataArrayTexture | null = null;
  private shade: Flats | null = null;
  private pool: Flats | null = null;
  private lamps: THREE.Points | null = null;
  private smoke: TyreDust | null = null;
  private readonly solids = new Map<number, Body>();
  private readonly smoked = new Map<number, number>();
  private readonly u = { uScale: { value: 700 }, uDay: { value: 1 } };
  private readonly most: number;
  private time = 0;
  private readonly _heard: PlaneHeard[] = [];
  /** the bridges and the ground crew's vehicles round them */
  apron: Apron | null = null;
  /** the airport's going on (you're near enough to it) */
  running = false;
  /** the planes other players are flying, or have left standing (playing online): drawn like the rest, wherever they are */
  readonly guests: Plane[] = [];
  /** seen from its own flight deck: its outside isn't drawn */
  within: Plane | null = null;

  constructor(private readonly o: PlanesOptions) {
    this.most = o.mobile ? 48 : 58;
    this.group.name = "planes"; o.scene.add(this.group);
  }

  /** The planes with their engines running, for the sound. */
  get heard(): readonly PlaneHeard[] {
    this._heard.length = 0;
    if (this.stats.ready && this.group.visible) for (const p of this.everyone) if (p.thrust > 0.02 && p.stage !== "yours") this._heard.push({ id: p.id, x: p.x, y: p.y + 4, z: p.z, thrust: p.thrust, speed: p.speed, airborne: p.stage === "climb" || p.stage === "approach" });
    return this._heard;
  }

  private get everyone(): readonly Plane[] { return this.guests.length ? [...this.ops!.planes, ...this.guests] : this.ops!.planes; }

  /** Each frame: `dt` 0 while the game's paused; `bodies` whoever a taxiing plane should stop for (and might be walked into by). */
  update(dt: number, camera: THREE.PerspectiveCamera, viewHeight: number, bodies: readonly { x: number; z: number }[]): void {
    const eye = camera.position, away = Math.hypot(Math.max(FIELD_BOX.x0 - eye.x, eye.x - FIELD_BOX.x1, 0), Math.max(FIELD_BOX.z0 - eye.z, eye.z - FIELD_BOX.z1, 0));
    const mine = this.ops?.yours?.flown ? this.ops.yours.plane : null, far = away >= REACH;
    this.running = !far && this.warmth >= 900 && !!this.ops;
    this.group.visible = !far || !!mine || this.guests.length > 0;
    if (!this.group.visible) { for (const id of this.solids.keys()) this.unsolid(id); this.apron?.hide(); return; }
    if (!this.asked) { this.asked = true; this.set(); }
    // (a working day already under way when you first see it: a little of it worked through each frame)
    if (!this.ops) { this.ops = new Ops({ planes: this.most, busy: this.o.mobile ? 7 : 9, heightAt: (x, z) => this.o.heightAt(x, z) + 0.02, hour: this.o.hour?.() }); return; }
    this.ops.hour = this.o.hour?.() ?? 12;
    if (this.warmth < 900) { const end = performance.now() + 3; while (this.warmth < 900 && performance.now() < end) { this.ops.warm(5); this.warmth += 5; } return; }
    this.time += dt;
    if (!far) this.ops.update(dt, bodies); else if (mine) mine.touched += dt;
    this.stats.ready = true; this.stats.planes = this.ops.planes.length; this.stats.near = this.stats.drawn = 0;
    this.u.uScale.value = viewHeight / (2 * Math.tan(camera.fov * Math.PI / 360));
    this.u.uDay.value = 0.35 + 0.65 * ENV.night.value;
    camera.updateMatrixWorld(); SEEN.setFromProjectionMatrix(PV.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this.choose(eye, mine, far);
    if (!far) { this.apron ??= new Apron({ scene: this.group, physics: this.o.physics, mobile: this.o.mobile, heightAt: this.o.heightAt }); if (this.apron.build(this.o.compile)) this.apron.update(dt, this.ops, eye, SEEN, bodies); } else this.apron?.hide();
    for (const k of this.kinds.values()) if (k) k.mid.count = k.far.count = 0;
    this.shade!.clear(); this.pool!.clear();
    let lamp = 0;
    // (away from the airport there's only the one the player's flying)
    const guests = this.guests; for (const p of this.everyone) if (!far || p === mine || guests.includes(p)) lamp = this.pose(p, dt, eye, bodies, lamp); else this.unsolid(p.id);
    for (const k of this.kinds.values()) if (k) for (const m of [k.mid, k.far]) { m.visible = m.count > 0; if (m.count) { this.stats.drawn++; part(m.instanceMatrix, m.count * 16); part(m.geometry.getAttribute("aSheet") as THREE.InstancedBufferAttribute, m.count); } }
    this.shade!.done(); this.pool!.done();
    for (const id of this.solids.keys()) if (!this.everyone.some(p => p.id === id)) this.unsolid(id);
    const g = this.lamps!.geometry; g.setDrawRange(0, lamp);
    for (const n of ["position", "aLamp", "aAim"]) { const a = g.getAttribute(n) as THREE.BufferAttribute; part(a, lamp * a.itemSize); }
    this.smoke!.update(ENV.time.value, ENV.dust.value.x * 2.5, ENV.dust.value.y * 2.5);
    this.thin();
  }

  /** everything they share */
  private set(): void {
    const { mobile, base } = this.o;
    this.bare = bareOf(); this.pile = new Pile(PAINTS.length, mobile ? 512 : 1024, base); this.many = manyOf(this.pile);
    const g = new THREE.BufferGeometry(), n = (this.most + ROOM) * LAMPS;
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute("aLamp", new THREE.BufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute("aAim", new THREE.BufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({ vertexShader: LAMP_VERT, fragmentShader: LAMP_FRAG, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...this.u }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true });
    mat.uniforms.uScale = this.u.uScale; mat.uniforms.uDay = this.u.uDay;
    this.lamps = new THREE.Points(g, mat); this.lamps.frustumCulled = false; this.lamps.renderOrder = 7; this.lamps.name = "plane lamps"; this.group.add(this.lamps);
    this.smoke = new TyreDust(this.group, mobile ? 40 : 90); this.shadeTex = shades();
    this.shade = new Flats(this.most + ROOM, 2, { color: 0x000000 }, this.shadeTex); this.pool = new Flats(16, 3, { color: 0xfff0d8, map: beam(), blending: THREE.AdditiveBlending }, null);
    this.shade.mesh.name = "planes' shadows"; this.group.add(this.shade.mesh, this.pool.mesh);
    void this.o.compile?.(this.lamps).catch(() => { /* (made as it's drawn, then) */ });
  }

  /** the type's model, sent for the first time it's wanted (one at a time) */
  private kind(t: TypeId): Kind | null {
    const got = this.kinds.get(t); if (got !== undefined || this.fetching > 1) return got ?? null;
    this.kinds.set(t, null); this.fetching++;
    void loadPlane(t, this.o.base).then(async m => {
      const cast = !this.o.mobile, many = (l: Lod): THREE.InstancedMesh => {
        // (a geometry of its own, sharing the corners: the sheet each one's painted from goes with it)
        const g = new THREE.BufferGeometry(), full = l.full; for (const n of ["position", "normal", "uv", "color", "aSurf"]) g.setAttribute(n, full.getAttribute(n)); g.setIndex(full.getIndex()); g.boundingSphere = full.boundingSphere;
        g.setAttribute("aSheet", new THREE.InstancedBufferAttribute(new Float32Array(this.most + ROOM), 1).setUsage(THREE.DynamicDrawUsage));
        const q = new THREE.InstancedMesh(g, this.many!, this.most + ROOM); q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); q.count = 0; q.frustumCulled = false; q.name = `planes ${t}`; this.group.add(q); return q;
      };
      const k: Kind = { model: m, mid: many(m.mid), far: many(m.far), spare: [], fine: "no" }; k.mid.castShadow = cast; k.mid.receiveShadow = cast;
      (this.shadeTex!.image.data as Uint8Array).set(m.shade, TYPE_IDS.indexOf(t) * SHADOW * SHADOW); this.shadeTex!.needsUpdate = true;
      // (its shaders made off the frame: both ways of drawing it)
      const s = this.make(k); s.mesh.material = [paintOf(BLANK()), this.bare!]; k.far.count = 1;
      try { await Promise.all([this.o.compile?.(s.at), this.o.compile?.(k.far)]); } catch { /* (they'll be made as they're drawn, then) */ }
      k.far.count = 0; k.far.visible = k.mid.visible = false; s.at.visible = false; k.spare.push(s); this.kinds.set(t, k);
    }).catch(e => { console.warn(`the ${t} couldn't be loaded`, e); setTimeout(() => { this.kinds.delete(t); }, 8000); }).finally(() => { this.fetching--; });
    return null;
  }

  private paint(type: TypeId, airline: Airline): Paint {
    const key = `${type}-${airline}`; let p = this.paints.get(key); if (p) return p;
    this.paints.set(key, p = { type, airline, skin: null, half: null, whole: null, asked: true, last: this.time });
    const mine = p; void loadPaint(type, airline, false, this.o.base).then(t => { mine.half = t; mine.skin = paintOf(t); mine.asked = false; }).catch(() => { this.paints.delete(key); });
    return p;
  }
  /** paints nobody's worn a while let go; the whole ones, all but the last few seen */
  private thin(): void {
    let n = 0; for (const p of this.paints.values()) if (p.whole) n++;
    for (const [key, p] of this.paints) {
      if (p.whole && (this.time - p.last > 45 || (n > WHOLE && this.time - p.last > 1))) { p.skin!.map = p.half; p.whole.dispose(); p.whole = null; n--; }
      if (p.half && !p.asked && this.time - p.last > 120) { p.half.dispose(); p.skin!.dispose(); this.paints.delete(key); }
    }
  }

  /** which are drawn whole: the player's, those in the air or on the runway, and the nearest */
  private choose(eye: THREE.Vector3, mine: Plane | null, far: boolean): void {
    const list: { p: Plane; d: number }[] = [], room = this.o.mobile ? MOST.phone : MOST.computer;
    for (const p of this.everyone) {
      if (far && p !== mine && !this.guests.includes(p)) continue;
      const d = Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z), up = p.stage === "climb" || p.stage === "approach" || p.stage === "roll" || p.stage === "rollout";
      if (p === mine) list.push({ p, d: -1 }); else if (d < NEAR + (this.shown.has(p.id) ? 25 : 0)) list.push({ p, d }); else if (up && d < 6000) list.push({ p, d: 500 + d });
    }
    list.sort((a, b) => a.d - b.d); list.length = Math.min(list.length, room);
    for (const [id, s] of this.shown) if (!list.some(q => q.p === s.p) || s.p.stage === "gone") { s.at.visible = false; this.kinds.get(s.type)!.spare.push(s); this.shown.delete(id); }
    for (const { p } of list) {
      const t = this.paint(p.type, p.airline), k = this.kind(p.type); t.last = this.time;
      if (this.shown.has(p.id) || !k || !t.skin) continue;
      const s = k.spare.pop() ?? this.make(k); s.p = p; s.paint = t; s.mesh.material = [t.skin, this.bare!]; this.shown.set(p.id, s);
    }
  }
  private make(k: Kind): Shown {
    const m = k.model, at = new THREE.Group(), body = new THREE.Group(), rig = new Rig(m), mesh = new THREE.SkinnedMesh(m.mid.full, this.bare!);
    at.rotation.order = "YXZ"; body.position.z = -m.main; at.add(body); body.add(mesh); this.group.add(at);
    mesh.bindMode = THREE.DetachedBindMode; mesh.bind(rig.skeleton, new THREE.Matrix4()); mesh.boundingSphere = m.mid.full.boundingSphere!.clone(); mesh.castShadow = true; mesh.receiveShadow = !this.o.mobile;
    return { p: null as unknown as Plane, type: m.type, at, body, mesh, rig, paint: null as unknown as Paint, seen: 0 };
  }

  /** One plane, put where it is; its lamps from the `lamp`th place on. */
  private pose(p: Plane, dt: number, eye: THREE.Vector3, bodies: readonly { x: number; z: number }[], lamp: number): number {
    const d = Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z), k = this.kind(p.type), s = this.shown.get(p.id), t = TYPES[p.type];
    this.solid(p, dt, bodies);
    if (!k) return lamp;
    const m = k.model, sheet = paintIndex(p.type, p.airline);
    Q.setFromEuler(E.set(-p.pitch, p.yaw, p.roll));
    if (s) {
      const own = p === this.within; s.at.visible = !own; s.at.position.set(p.x, p.y, p.z); s.at.rotation.set(-p.pitch, p.yaw, p.roll); this.stats.near++;
      const close = !this.o.mobile && d < FINE, l = d > 1500 ? m.far : close && m.fine ? m.fine : m.mid, up = d < 1500 ? p.gear <= 0.001 : p.gear < 0.5;
      if (close && k.fine === "no") { k.fine = "asked"; void loadFine(p.type, this.o.base).then(f => { m.fine = f; k.fine = "here"; }).catch(() => { setTimeout(() => { k.fine = "no"; }, 5000); }); }
      s.rig.set(dt, p.gear, p.flaps, p.thrust < 0.01 ? 0 : 3 + p.thrust * 20, p.elevator, p.rudder);
      // (its wheels aren't drawn once they're put away; far off, not once they're half way)
      s.mesh.geometry = up ? l.clean : l.full;
      const q = s.paint; q.last = this.time;
      if (close && q.skin && !q.whole && !q.asked && d < 120) { q.asked = true; void loadPaint(p.type, p.airline, true, this.o.base).then(T => { q.whole = T; q.skin!.map = T; }).catch(() => { /* (the half one does) */ }).finally(() => { q.asked = false; }); }
    } else if (this.pile!.ready(sheet, p.type, p.airline)) {
      BALL.center.set(p.x, p.y + 6, p.z); BALL.radius = m.radius + 4;
      if (SEEN.intersectsSphere(BALL)) {
        const q = d < (this.o.mobile ? MID * 0.6 : MID) ? k.mid : k.far, i = q.count++; V.set(0, 0, -m.main).applyQuaternion(Q); q.setMatrixAt(i, M.compose(V.set(p.x + V.x, p.y + V.y, p.z + V.z), Q, ONE)); (q.geometry.getAttribute("aSheet") as THREE.BufferAttribute).setX(i, sheet);
      }
    } else return lamp;
    // the shadow: soft under it, and thrown along the ground by the sun (or the moon) as it climbs
    const L = ENV.lightDir.value, ground = this.o.heightAt(p.x, p.z), high = p.y - ground, sun = Math.max(0, L.y), long = (high + t.body[1] + 1) / Math.max(0.2, L.y), sx = p.x - L.x * long, sz = p.z - L.z * long;
    const day = 1 - ENV.night.value, dark = (0.5 * day * Math.min(1, sun * 3) + (high < 4 ? 0.12 : 0)) * (1 - THREE.MathUtils.smoothstep(high, 150, 600)) * (d < 2600 ? 1 : 0) * (s && d < 60 && high < 20 ? 0.45 : 1);
    if (dark > 0.02) this.shade!.put(sx, (high < 6 ? ground : this.o.heightAt(sx, sz)) + 0.07, sz, p.yaw, m.spread, m.spread, dark, TYPE_IDS.indexOf(p.type));
    // its landing lights on the ground ahead
    const pool = ENV.night.value * (p.landing ? 0.5 : p.speed > 0.4 && (p.stage === "out" || p.stage === "in" || p.stage === "yours") ? 0.22 : 0) * (1 - THREE.MathUtils.smoothstep(high, 8, 45)) * (d < 1800 ? 1 : 0);
    if (pool > 0.01) { const on = t.base + 48; this.pool!.put(p.x + Math.sin(p.yaw) * on, ground + 0.08, p.z + Math.cos(p.yaw) * on, p.yaw, 46, 90, pool, 0); }
    // rubber smoke as the main wheels meet the runway
    const was = this.smoked.get(p.id) ?? 1e9;
    if (p.touched < 0.5 && was > p.touched) {
      const now = ENV.time.value; this.smoked.set(p.id, 0);
      for (let i = 0; i < (this.o.mobile ? 12 : 30); i++) { const side = (i % 2 ? 1 : -1) * t.track / 2, q = (i >> 1) * 0.36; V.set(side + (Math.random() - 0.5) * 1.6, 0.4, q * 3 - 5).applyQuaternion(Q); this.smoke!.puff(SMOKE, p.x + V.x, p.y + 0.4, p.z + V.z, Math.sin(p.yaw) * 16, 1.2, Math.cos(p.yaw) * 16, 0xc9cbce, 1.5 + Math.random() * 1.1, 2.6 + Math.random() * 2.6, now); }
    } else if (p.touched > 5 && was < 1e9) this.smoked.delete(p.id);
    return this.light(p, m, lamp);
  }

  /** its lamps, from the `k`th place on (`Q`: how it's turned) */
  private light(p: Plane, m: PlaneModel, k: number): number {
    const g = this.lamps!.geometry, P = g.getAttribute("position").array as Float32Array, C = g.getAttribute("aLamp").array as Float32Array, A = g.getAttribute("aAim").array as Float32Array;
    if ((k + LAMPS) * 3 > P.length || p === this.within) return k;
    F.set(0, -0.05, 1).normalize().applyQuaternion(Q);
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
    if (p.landing) { put(L.landing, 1, 0.96, 0.88, 1.7, 1); put(W.copy(L.landing).setX(-L.landing.x), 1, 0.96, 0.88, 1.7, 1); }
    if (p.gear > 0.9 && (p.landing || (p.speed > 0.4 && p.stage !== "push"))) put(L.taxi, 1, 0.95, 0.85, 0.35 + 0.55 * night, 1);
    return k;
  }

  private solid(p: Plane, dt: number, bodies: readonly { x: number; z: number }[]): void {
    const w = this.o.physics; if (!w) return;
    let b = this.solids.get(p.id);
    const by = !(p.stage === "yours" && this.ops?.yours?.flown) && p.y - this.o.heightAt(p.x, p.z) < 12 && bodies.some(q => Math.hypot(q.x - p.x, q.z - p.z) < (b ? SOLID + 15 : SOLID));
    if (!by) { if (b) this.unsolid(p.id); return; }
    Q.setFromEuler(E.set(-p.pitch, p.yaw, p.roll));
    if (!b) { b = w.addBoxes(solidOf(p.type).map(([x, y, z, a, h, c, yaw]) => ({ pos: { x, y, z }, size: { x: a, y: h, z: c }, yaw })), { motion: "kinematic", layer: LAYER_TRAFFIC, friction: 0.5 }); this.solids.set(p.id, b); w.moveKinematic(b, p, Q, 1 / 60); }
    else if (dt > 0) w.moveKinematic(b, p, Q, Math.max(dt, 1 / 120));
  }
  private unsolid(id: number): void { const b = this.solids.get(id); if (b) { this.o.physics!.remove(b); this.solids.delete(id); } }

  /** a plane whose front door's near enough to (x, z) to get in at */
  boardable(x: number, z: number): Plane | null { return this.stats.ready && this.group.visible ? this.ops!.boardable(x, z) : null; }
  /** how it's drawn, for what's fixed to it (the flight deck, the wing's mist): its middle point's place and turn */
  drawn(p: Plane): THREE.Object3D | null { return this.shown.get(p.id)?.at ?? null; }
  /** its type's shape and bones, once they're here */
  modelOf(p: Plane): PlaneModel | null { return this.kind(p.type)?.model ?? null; }

  /** where planes stand, and how many are in: for the tools and the tests */
  get stands(): number { return standsOf().length; }
}
/** only the first `n` numbers of it sent again */
function part(a: THREE.BufferAttribute, n: number): void { a.clearUpdateRanges(); a.addUpdateRange(0, n); a.needsUpdate = true; }
let _blank: THREE.DataTexture | null = null;
const BLANK = (): THREE.DataTexture => { if (!_blank) { _blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); _blank.colorSpace = THREE.SRGBColorSpace; _blank.needsUpdate = true; } return _blank; };

/** Flat pictures on the ground, all of them one draw: each with how strong it is, and which sheet it's of (a pile's alpha), or all of one picture. */
class Flats {
  readonly mesh: THREE.InstancedMesh;
  private readonly how: THREE.InstancedBufferAttribute;
  private n = 0;
  constructor(private readonly most: number, order: number, o: THREE.MeshBasicMaterialParameters, pile: THREE.DataArrayTexture | null) {
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), uv = g.getAttribute("uv") as THREE.BufferAttribute, P = g.getAttribute("position");
    // (rotateX turns the picture's up to −z: the shadow's own up is +z)
    for (let i = 0; i < 4; i++) uv.setXY(i, P.getX(i) + 0.5, P.getZ(i) + 0.5);
    g.setAttribute("aHow", this.how = new THREE.InstancedBufferAttribute(new Float32Array(most * 2), 2).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, ...o });
    m.onBeforeCompile = sh => {
      if (pile) sh.uniforms.uPile = { value: pile };
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 aHow; varying vec4 vHow;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvHow = vec4(uv, aHow);");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec4 vHow;${pile ? " uniform mediump sampler2DArray uPile;" : ""}`).replace("#include <map_fragment>", `#include <map_fragment>\ndiffuseColor.a *= vHow.z${pile ? " * texture(uPile, vHow.xyw).r" : ""};`);
    };
    m.customProgramCacheKey = () => `flats-${!!pile}`;
    this.mesh = new THREE.InstancedMesh(g, m, most); this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.renderOrder = order; this.mesh.frustumCulled = false; this.mesh.visible = false;
  }
  clear(): void { this.n = 0; }
  put(x: number, y: number, z: number, yaw: number, wide: number, deep: number, strong: number, sheet: number): void {
    if (this.n >= this.most) return;
    Q2.setFromAxisAngle(UP, yaw); this.mesh.setMatrixAt(this.n, M.compose(V.set(x, y, z), Q2, W.set(wide, 1, deep))); this.how.setXY(this.n++, strong, sheet);
  }
  done(): void { this.mesh.count = this.n; this.mesh.visible = this.n > 0; if (this.n) { part(this.mesh.instanceMatrix, this.n * 16); part(this.how, this.n * 2); } }
}
const UP = new THREE.Vector3(0, 1, 0), Q2 = new THREE.Quaternion();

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
