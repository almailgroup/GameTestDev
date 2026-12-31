import * as THREE from "three";
import { LAYER_TRAFFIC, type Body, type BodyOptions, type Q4, type V3 } from "../../../engine/physics/PhysicsWorld";
import { ENV } from "../../env/shared";
import { SMOKE, TyreDust } from "../../traffic/tyreDust";
import { LAMP_FRAG, LAMP_VERT } from "../airfield/Planes";
import type { FlownJet, JetStand, StoodJet } from "../../../playground/fly/hangar";
import { Burners } from "./Burner";
import { Condensation, makesCloud, wrung } from "./Condensation";
import { Threads } from "./Threads";
import { ALERT, slotOf, STRIKERS, type Slot } from "./warPlan";
import { crewOf } from "./crew";
import { FIELD, STANDS, type MilStand } from "./base/field";
import { AT_REST, Jet, loadJet, loadWeapons, type JetModel, type JetPose } from "./jetModel";
import { LOADS, OPENS, SORTIES, STANDING, type Sortie } from "./program";
import { along, fly, moment, taxiIn, taxiOut, WAYS, when, type Moment, type Taxi, type Track } from "./sortie";
import { JETS, type JetId, type WeaponId } from "./types";

/**
 * The air force, alive: every aircraft of Al-Bariq, at its stand or on its sortie (program.ts says when, sortie.ts how it flies). A pair
 * starts up, taxies out one behind the other, stands side by side on the runway, goes with its burners lit, joins up and keeps watch over
 * the city; comes home, spreads out, lands one after the other and rolls back in. Whoever's in the way on the ground is waited for.
 *
 * Drawn near with all its parts, further off as one skin; its lamps and the fire of its burners from as far as can be seen; its shadow;
 * something solid to walk into. `nearest`, `take` and `give` are for whoever wants to fly one.
 */
type Solids = { addBoxes(boxes: { size: V3; pos: V3; yaw: number }[], o?: BodyOptions): Body; moveKinematic(b: Body, pos: V3, rot: Q4, dt: number): void; remove(b: Body): void };
export interface AirForceOptions { scene: THREE.Scene; physics: Solids | null; mobile: boolean; heightAt(x: number, z: number): number; compile?(o: THREE.Object3D): Promise<unknown>; /** how damp the air is, 0 … 1 */ damp?(): number }
/** a jet as it's heard (engine/audio/JetSound.ts) */
export interface JetHeard { id: number; type: JetId; x: number; y: number; z: number; vx: number; vy: number; vz: number; fx: number; fy: number; fz: number; thrust: number; burner: number; airborne: boolean }

type Stage = "stand" | "start" | "out" | "line" | "air" | "in" | "stop" | "yours" | "away";
export interface Craft {
  readonly n: number; readonly id: JetId; readonly stand: MilStand; stage: Stage; at: Moment; canopy: number; /** engines turning, 0 … 1 */ spin: number;
  jet: Jet | null; stores: THREE.Object3D | null; body: Body | null; vx: number; vy: number; vz: number; landed: number; crew: THREE.Object3D | null; level: "near" | "mid" | "far" | null; /** where it belongs, and is */ home: boolean; back: number; /** another player has it (playing online) */ lent: boolean; /** one of the strike's: only here while it's flying one */ war?: number; /** what it's wringing out of the air (Condensation.ts) */ mist: { wings: number; ropes: number; cone: number };
}
/** a strike's flight (War.ts): whose clock it goes by, and what's still under its wings */
export interface StrikeFlight { key: number; id: JetId; /** which of its kind's flights */ flight: number; jets: 1 | 2; track: Track; /** s since it rolled (under 0: on alert at the runway's end) */ readonly age: number; /** its bombs are gone */ readonly light: boolean }
/** another player's jet, as he told of it */
export interface Lent { flown: boolean; x: number; y: number; z: number; q: [number, number, number, number]; v: [number, number, number]; thrust: number; burner: number; gear: number; g: number; running: boolean; ground: boolean }
/** the shelters whose doors are always shut */
const SHUT = ["S5", "S7", "S2", "S8", "S11"];
const NOBODY: readonly { x: number; z: number }[] = [];
interface Flight { plan: Sortie; crafts: Craft[]; track: Track; out: Taxi[]; back: Taxi[]; done: boolean[]; /** when the first comes up to the runway */ enter: number; /** when each sets off, and when all are on the runway */ go: number[]; line: number; t: number; pace: number; wait: number[]; every: number; war?: StrikeFlight }

/** how far off each way of drawing it reaches, m; and how far they're drawn at all */
const NEAR = 170, MID = 1300, REACH = 30000, SOLID = 60, LAMPS = 9, SPOOL = 26, APART = 9;
const V = new THREE.Vector3(), F = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, "YXZ"), A = moment(), POSE: JetPose = { ...AT_REST };
const clamp = THREE.MathUtils.clamp, ease = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };

export class AirForce implements JetStand {
  readonly group = new THREE.Group();
  readonly crafts: Craft[] = [];
  readonly stats = { ready: false, near: 0, drawn: 0, up: 0 };
  private readonly flights: Flight[] = [];
  private readonly models = new Map<JetId, JetModel | null>();
  private clock = OPENS; private time = 0;
  private arms: Map<WeaponId, THREE.Object3D> | null = null; private armsAsked = false;
  private readonly burners: Burners; private readonly smoke: TyreDust; private readonly clouds: Condensation; private readonly threads: Threads; private damp = 0.3;
  private readonly lamps: THREE.Points; private readonly u = { uScale: { value: 700 }, uDay: { value: 1 } };
  private readonly shades = new Map<Craft, THREE.Mesh>(); private readonly dark = new Map<JetId, THREE.Texture>();
  private readonly _heard: JetHeard[] = [];
  /** the player's own, as he's flying it (Fly.ts), and its fire: that hangs on the jet itself, which from the cockpit is drawn by itself over the world */
  private flown: FlownJet | null = null; private mine: Burners | null = null; private haze: Condensation | null = null;

  constructor(private readonly o: AirForceOptions) {
    this.group.name = "jets"; o.scene.add(this.group);
    const stand = (name: string) => STANDS.find(s => s.name === name)!, add = (id: JetId, name: string) => { const s = stand(name), at = moment(); this.crafts.push({ n: this.crafts.length + 1, id, stand: s, stage: "stand", at, canopy: 0, spin: 0, jet: null, stores: null, body: null, vx: 0, vy: 0, vz: 0, landed: 1e9, crew: null, level: null, home: true, back: 0, lent: false, mist: { wings: 0, ropes: 0, cone: 0 } }); this.park(this.crafts[this.crafts.length - 1]!); };
    for (const s of SORTIES) for (const n of s.stands) add(s.id, n);
    for (const s of STANDING) add(s.id, s.stand);
    // (the strike's: put away behind the doors of the shelters nobody's in)
    let put = 0; for (const s of STRIKERS) for (let f = 0; f < s.flights; f++) for (let j = 0; j < s.jets; j++) { add(s.id, s.id === "b52" ? "H1" : SHUT[put++ % SHUT.length]!); const c = this.crafts.at(-1)!; c.war = f; c.home = false; c.stage = "away"; }
    // (one of a kind with its canopy left up, here and there)
    for (const c of this.crafts) if (JETS[c.id].size[0] < 20 && c.n % 3 === 1 && c.war === undefined) c.canopy = 1;
    this.burners = new Burners(this.group, o.mobile ? 6 : 12, o.mobile); this.smoke = new TyreDust(this.group, o.mobile ? 30 : 70); this.clouds = new Condensation(this.group, o.mobile ? 2 : 4, o.mobile); this.threads = new Threads(this.group, 16);
    const g = new THREE.BufferGeometry(), n = this.crafts.length * LAMPS;
    for (const [k, w] of [["position", 3], ["aLamp", 4], ["aAim", 4]] as const) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * w), w).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({ vertexShader: LAMP_VERT, fragmentShader: LAMP_FRAG, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog) }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true });
    mat.uniforms.uScale = this.u.uScale; mat.uniforms.uDay = this.u.uDay; this.lamps = new THREE.Points(g, mat); this.lamps.frustumCulled = false; this.lamps.renderOrder = 7; this.lamps.name = "jets' lamps"; this.group.add(this.lamps);
  }

  // ---- playing online: the same for everybody -----------------------------------------------------------------------------------------
  /** the time everybody has, s (null: your own). By it alone the sorties go: nobody on the ground is waited for, or some would be behind the others */
  time_: (() => number) | null = null; private shared = false;
  /** all of them where they belong, those that fly started again from where they ought to be */
  private afresh(): void { for (const f of this.flights) for (const c of f.crafts) if (c.home && !c.lent && c.stage !== "yours") this.park(c); for (const c of this.crafts) if (c.war !== undefined && c.stage !== "away") { this.drop(c); c.stage = "away"; } this.flights.length = 0; this.flown_.clear(); }

  // ---- the war (War.ts) ----
  /** no patrols go up meanwhile: the runway's the strikes' */
  atWar = false;
  /** Fly it, from wherever it's got to: asked each frame, it's begun the first time. */
  strike(s: StrikeFlight): void {
    if (this.flights.some(f => f.war === s) || s.age < -ALERT) return; const crafts = this.crafts.filter(c => c.id === s.id && c.war === s.flight).slice(0, s.jets); if (crafts.length < s.jets || crafts.some(c => c.stage !== "away")) return;
    const heavy = s.id === "b52", pair = s.jets > 1, plan: Sortie = { id: s.id, stands: [], ways: [], first: 0, every: 1 }, out = crafts.map((_, i) => taxiOut(heavy ? "H1" : "C1", 0, heavy, pair ? (i ? APART : -APART) : 0));
    this.flights.push({ war: s, enter: 0, plan, crafts, track: s.track, out, back: crafts.map(c => taxiIn(c.stand.name, heavy)), go: out.map(w => ALERT - 7 - w.time), line: ALERT, t: s.age + ALERT, pace: 1, wait: crafts.map(() => 0), done: crafts.map(() => false), every: 0 });
    for (const c of crafts) { this.unarm(c); c.landed = 1e9; }
  }
  /** one of a strike's jets, where it is now */
  striking(s: StrikeFlight, i = 0): Craft | null { const f = this.flights.find(q => q.war === s), c = f?.crafts[i]; return c && c.stage !== "away" ? c : null; }
  /** when the others have the runway, s from now */
  get slots(): Slot[] { return this.flights.filter(f => !f.war).map(f => { const s = slotOf(f.track, f.t - f.line, f.crafts.length); return { up: [Math.min(s.up[0], f.enter - f.t), s.up[1]], down: s.down }; }); }

  /** Craft `n` is another player's: `s`, how he's flying it; or where he's left it standing; or it's just not here. */
  lend(n: number, s: Lent | null, dt = 0): void {
    const c = this.crafts.find(q => q.n === n); if (!c || c.stage === "yours") return; c.lent = true; c.home = false; c.back = 1e9; if (!s) { if (c.stage !== "away") { this.drop(c); c.stage = "away"; } return; }
    const a = c.at, was = c.stage; E.setFromQuaternion(Q.set(...s.q), "YXZ"); const yaw = E.y, roll = E.z, k = dt > 0 ? 1 - Math.exp(-dt * 5) : 1, turn = Math.atan2(Math.sin(yaw - a.yaw), Math.cos(yaw - a.yaw));
    a.x = s.x; a.y = s.y; a.z = s.z; a.pitch = -E.x; a.roll = roll; if (dt > 0) a.rate += (turn / dt - a.rate) * k; a.yaw = yaw; a.speed = Math.hypot(...s.v); a.thrust = s.thrust; a.burner = s.burner; a.gear = s.gear; a.g = s.g; a.flap = s.gear > 0.5 && s.running ? 0.5 : 0; [c.vx, c.vy, c.vz] = s.v;
    c.spin = s.running ? 1 : 0; c.canopy = s.flown ? Math.max(0, c.canopy - dt / 2.6) : 1; c.stage = !s.flown ? "stand" : s.ground ? "line" : "air"; if (was === "air" && c.stage === "line") c.landed = 0; else c.landed += dt;
  }
  /** nobody else's any more: back where it belongs */
  unlend(n: number): void { const c = this.crafts.find(q => q.n === n); if (!c?.lent) return; c.lent = false; this.drop(c); this.park(c); }
  /** those you've had out of their stands: as they are now, for the others */
  get yours(): readonly Craft[] { return this.crafts.filter(c => !c.home && !c.lent && c.war === undefined); }

  // ---- what they do ------------------------------------------------------------------------------------------------------------------
  private park(c: Craft): void { const s = c.stand; c.home = true; Object.assign(c.at, { x: s.x, y: FIELD.top, z: s.z, yaw: s.yaw, pitch: 0, roll: 0, speed: 0, thrust: 0, burner: 0, gear: 1, flap: 0, g: 1, rate: 0 }); c.stage = "stand"; c.vx = c.vy = c.vz = 0; c.spin = 0; }
  /** a sortie's flight, worked out once, away from the game's own thread (a fifth of a second's work, which would be seen as a stutter); null till it's done */
  private track(plan: Sortie): Track | null {
    const key = plan.id; if (this.tracks.has(key)) return this.tracks.get(key)!; this.tracks.set(key, null);
    if (typeof Worker === "undefined") { const t = fly(plan.id, plan.ways); this.tracks.set(key, t); return t; }
    if (!this.worker) { this.worker = new Worker(new URL("./sortieWorker.ts", import.meta.url), { type: "module" }); this.worker.onmessage = (e: MessageEvent<{ id: JetId; track: Track }>) => { this.tracks.set(e.data.id, e.data.track); if ([...this.tracks.values()].every(Boolean) && this.tracks.size === new Set(SORTIES.map(q => q.id)).size) { this.worker?.terminate(); this.worker = null; } }; }
    this.worker.postMessage({ id: plan.id, ways: plan.ways }); return null;
  }
  private readonly flown_ = new Map<Sortie, number>();
  private readonly tracks = new Map<JetId, Track | null>(); private worker: Worker | null = null;
  /** the sorties that ought to be under way by the clock, each started where it should have got to */
  private launch(): void {
    if (this.atWar) return;
    for (const plan of SORTIES) {
      const track = this.track(plan); if (!track) continue; const k = Math.floor((this.clock - plan.first) / plan.every); if (k < 0 || this.flown_.get(plan) === k) continue;
      if (this.flights.some(f => f.plan === plan)) continue;
      const since = this.clock - plan.first - k * plan.every, crafts = this.crafts.filter(c => c.id === plan.id && plan.stands.includes(c.stand.name) && c.stage === "stand" && c.home && !c.lent); if (!crafts.length) continue;
      const heavy = crafts[0]!.stand.size === "heavy", pair = crafts.length > 1, out = crafts.map((c, i) => taxiOut(c.stand.name, c.stand.yaw, heavy, pair ? (i ? APART : -APART) : 0)), longest = Math.max(...out.map((w, i) => w.time - i * 9));
      // (each sets off so as to be at the runway nine seconds behind the one ahead)
      const go = out.map((w, i) => SPOOL + longest + i * 9 - w.time), line = SPOOL + longest + (out.length - 1) * 9 + 7;
      // (too late to be worth it: next time, then)
      if (since > line + 60 * 75) continue;
      if (since > line + track.time + 400) continue;
      this.flown_.set(plan, k); const enter = Math.min(...out.map((w, i) => go[i]! + w.time - 42));
      this.flights.push({ enter, plan, crafts, track, out, back: crafts.map(c => taxiIn(c.stand.name, heavy)), go, line, t: since, pace: 1, wait: crafts.map(() => 0), done: crafts.map(() => false), every: k }); return;
    }
  }
  /** how far behind the leader each is, s: tucked in on the way round, strung out to land */
  private behind(f: Flight, i: number, t: number): number { if (!i) return 0; const near = 13 / Math.max(60, WAYS[f.plan.id].patrol) * ease((t - f.track.off - 4) / 14); return near + 15 * ease((t - (f.track.on - 170)) / 110); }
  /** somebody else on the runway, or about to land on it */
  private busy(f: Flight): boolean { return this.flights.some(g => { if (g === f) return false; const last = g.crafts.length > 1 ? 15 : 0, u = g.t - g.line; return (g.t > g.enter + 2 && u < g.track.off + 12) || (u > g.track.on - 75 && u < g.track.time + last + 22); }); }
  private fly(f: Flight, dt: number, bodies: readonly { x: number; z: number }[]): boolean {
    // someone in front of one that's taxiing out: they all wait
    if (this.shared || f.war) bodies = NOBODY; const going = f.crafts.filter(c => c.stage === "out" && this.blocked(c, bodies)).length > 0; const held = going || Math.abs(f.t - f.enter) < 2 && this.busy(f); f.pace += ((held ? 0 : 1) - f.pace) * Math.min(1, dt * 1.4); if (held && f.pace < 0.02) f.pace = 0;
    f.t += dt * (f.t < f.line ? f.pace : 1); if (f.war) f.t = f.war.age + ALERT; else if (this.shared) f.t = this.clock - f.plan.first - f.every * f.plan.every; let left = 0;
    f.crafts.forEach((c, i) => {
      if (f.done[i]) return; if (c.lent) { f.done[i] = true; return; } left++;
      const px = c.at.x, py = c.at.y, pz = c.at.z, t = f.t, u = t - f.line; let jump = false;
      if (t < f.go[i]!) { this.sit(c); c.stage = "start"; const k = t - (f.go[i]! - SPOOL); c.canopy = 1 - ease((k - 4) / 6); if (k < 0) c.canopy = 1; c.spin = ease((k - 2) / 18); c.at.thrust = 0.08 * c.spin; }
      else if (t < f.line) { along(f.out[i]!, t - f.go[i]!, c.at); c.stage = t - f.go[i]! >= f.out[i]!.time ? "line" : "out"; c.spin = 1; c.canopy = 0; c.at.flap = 0.5 * ease((t - f.go[i]! - 20) / 8);
        // (the last seconds before it goes: the power comes up against the brakes)
        if (f.line - t < 3) { const k = ease((3 - (f.line - t)) / 2.2); c.at.thrust = 0.09 + 0.75 * k; if (WAYS[c.id].burner) c.at.burner = ease((1.1 - (f.line - t)) / 0.8); } }
      else {
        const late = this.behind(f, i, u), q = u - late, over = q - f.track.time - f.wait[i]!;
        if (q < f.track.time) {
          when(f.track, q, A); Object.assign(c.at, A); c.stage = "air"; c.spin = 1; c.canopy = 0;
          // side by side on the runway, then one off the other's wing, a little below; behind one another to land
          const tuck = ease((q - f.track.off - 3) / 12), apart = 1 - ease((u - (f.track.on - 185)) / 60), wide = JETS[c.id].size[0] * 0.5 + (c.id === "a10" ? 16 : 9), off = f.crafts.length < 2 ? 0 : i ? THREE.MathUtils.lerp(APART, wide, tuck) * apart : -APART * (1 - tuck);
          if (off) { const a = c.at, rx = -Math.cos(a.yaw), rz = Math.sin(a.yaw), tilt = tuck * 0.7; a.x += rx * off * Math.cos(a.roll * tilt); a.z += rz * off * Math.cos(a.roll * tilt); a.y += (i ? -off * Math.sin(a.roll * tilt) - 1.6 * tuck * apart : 0); if (a.y < FIELD.top) a.y = FIELD.top;
            // (holding formation's never perfectly still)
            if (i) { const w = tuck * apart, s = (this.shared ? this.clock % 1e4 : this.time) + i * 40; a.x += rx * w * 0.5 * Math.sin(s * 0.7); a.z += rz * w * 0.5 * Math.sin(s * 0.7); a.y += w * 0.35 * Math.sin(s * 0.9 + 1); a.roll += w * 0.018 * Math.sin(s * 0.8); } }
        } else if (over < f.back[i]!.time) {
          if (over > 2 && this.blocked(c, bodies)) f.wait[i]! += dt;
          const b = f.back[i]!; when(f.track, f.track.time, A);
          // (its landing ends a few metres from where its way in begins: made up so gently that it isn't seen)
          const k = 1 - ease(over / clamp(Math.hypot(A.x - b.x[0]!, A.z - b.z[0]!) * 0.8, 6, 20)); along(b, over, c.at); if (k > 0) { c.at.x += (A.x - b.x[0]!) * k; c.at.z += (A.z - b.z[0]!) * k; if (over <= 0.3) c.at.speed = A.speed; } c.stage = "in"; c.canopy = 0; c.at.flap = 1 - ease(over / 10);
        } else {
          if (f.war) { this.drop(c); c.stage = "away"; c.spin = 0; c.vx = c.vy = c.vz = 0; f.done[i] = true; left--; return; }
          const k = over - f.back[i]!.time; along(f.back[i]!, f.back[i]!.time, c.at); c.stage = "stop"; c.at.speed = 0; c.spin = 1 - ease((k - 5) / 16); c.at.thrust = 0.09 * c.spin; c.canopy = ease((k - 9) / 6);
          // (those that are put away tail first by a tug, or a hand's breadth off their mark: settled once nobody's watching, or a little at a time)
          if (k > 30) { this.park(c); c.canopy = 1; left--; jump = f.done[i] = true; }
        }
      }
      if (dt > 0 && !jump) { const vx = (c.at.x - px) / dt, vy = (c.at.y - py) / dt, vz = (c.at.z - pz) / dt; if (vx * vx + vy * vy + vz * vz < 1e6) { c.vx = vx; c.vy = vy; c.vz = vz; } } else if (jump) c.vx = c.vy = c.vz = 0;
      c.landed = c.stage === "air" ? (A.gear > 0.9 && u - this.behind(f, i, u) > f.track.on ? u - this.behind(f, i, u) - f.track.on : 1e9) : c.landed;
    });
    return left > 0;
  }
  private sit(c: Craft): void { const s = c.stand; c.at.x = s.x; c.at.z = s.z; c.at.y = FIELD.top; c.at.yaw = s.yaw; c.at.pitch = c.at.roll = c.at.speed = c.at.burner = c.at.flap = 0; c.at.gear = 1; }
  private blocked(c: Craft, bodies: readonly { x: number; z: number }[]): boolean {
    const nose = JETS[c.id].size[2] * 0.6, half = JETS[c.id].size[0] / 2 + 1, s = Math.sin(c.at.yaw), k = Math.cos(c.at.yaw);
    return bodies.some(b => { const dx = b.x - c.at.x, dz = b.z - c.at.z, f = dx * s + dz * k, l = Math.abs(dx * k - dz * s); return f > 0 && f < nose + 16 && l < (f < nose * 0.5 ? half : 5); });
  }

  // ---- each frame ----------------------------------------------------------------------------------------------------------------------
  /** `dt`: 0 while the game's paused; `bodies`: whoever a taxiing jet should stop for, and might be walked into by */
  update(dt: number, camera: THREE.PerspectiveCamera, viewHeight: number, bodies: readonly { x: number; z: number }[], flown: FlownJet | null = null): void {
    if (this.time_) { const t = OPENS + this.time_(), by = t - this.clock; if (!this.shared || by < 0 || by > 20) { if (!this.shared || Math.abs(by) > 1) { this.afresh(); this.clock = t; dt = 0; } else dt = 0; } else dt = by; this.shared = true; } else if (this.shared) { this.shared = false; this.clock %= SORTIES[0]!.every * 12; this.clock += OPENS; this.afresh(); }
    this.flown = flown; this.time += dt; this.clock += dt; const eye = camera.position; if (dt > 0 || !this.flights.length) this.launch();
    for (let i = this.flights.length; i--;) if (!this.fly(this.flights[i]!, dt, bodies)) this.flights.splice(i, 1);
    this.u.uScale.value = viewHeight / (2 * Math.tan(camera.fov * Math.PI / 360)); this.u.uDay.value = 0.35 + 0.65 * ENV.night.value;
    this.stats.near = this.stats.drawn = this.stats.up = 0; let k = 0; this.burners.begin(); this.clouds.begin(); this.threads.begin(dt); this.damp = this.o.damp?.() ?? 0.3;
    // (the closest one has its pictures at their sharpest, on a computer)
    let close: Craft | null = null, least = 45; if (!this.o.mobile) for (const c of this.crafts) { const d = Math.hypot(c.at.x - eye.x, c.at.y - eye.y, c.at.z - eye.z); if (d < least) { least = d; close = c; } }
    for (const c of this.crafts) if (!c.home && !c.lent && c.war === undefined && c.stage !== "yours") { c.back -= dt; if (c.back < 0 && Math.hypot(c.at.x - eye.x, c.at.z - eye.z) > 900 && Math.hypot(c.stand.x - eye.x, c.stand.z - eye.z) > 500) { this.drop(c); this.park(c); } }
    for (const f of this.flights) if (f.war) for (const c of f.crafts) if (c.stores) for (const o of c.stores.children) if (/^(jdam|paveway|maverick)/.test(o.name)) o.visible = !f.war.light;
    for (const c of this.crafts) k = this.draw(c, dt, eye, bodies, c === close || c.stage === "yours", k);
    this.burners.done(); this.clouds.done(); this.threads.done(); this.stats.ready = true;
    const g = this.lamps.geometry; g.setDrawRange(0, k); this.lamps.visible = k > 0; if (k) for (const n of ["position", "aLamp", "aAim"]) { const a = g.getAttribute(n) as THREE.BufferAttribute; a.clearUpdateRanges(); a.addUpdateRange(0, k * a.itemSize); a.needsUpdate = true; }
    this.smoke.update(ENV.time.value, ENV.dust.value.x * 2.5, ENV.dust.value.y * 2.5);
  }
  private model(id: JetId): JetModel | null { const m = this.models.get(id); if (m !== undefined) return m; this.models.set(id, null); void loadJet(id).then(q => { this.models.set(id, q); this.shadow(q); }, () => { setTimeout(() => this.models.delete(id), 8000); }); return null; }

  private draw(c: Craft, dt: number, eye: THREE.Vector3, bodies: readonly { x: number; z: number }[], sharp: boolean, k: number): number {
    if (c.stage === "yours") return this.own(c, k); const a = c.at, d = Math.hypot(a.x - eye.x, a.y - eye.y, a.z - eye.z), up = c.stage === "air", big = JETS[c.id].size[2] / 16, reach = up ? REACH : 5200 * big, shut = c.stand.shelter && !c.stand.open && c.stage === "stand";
    const shade = this.shades.get(c); if (d > reach || shut || c.stage === "away") { if (c.jet) { c.jet.root.visible = false; if (shade) shade.visible = false; if (d > reach * 1.3) this.drop(c); } this.unsolid(c); return k; }
    if (up) this.stats.up++;
    if (!c.jet) { const m = this.model(c.id); if (!m) return k; c.jet = new Jet(m); c.jet.root.rotation.order = "YXZ"; this.group.add(c.jet.root); }
    const j = c.jet; this.stats.drawn++; j.root.visible = true; j.root.position.set(a.x, a.y, a.z); j.root.rotation.set(-a.pitch, a.yaw, a.roll);
    // (a little past the edge before it's drawn less well again, so as not to flicker between the two)
    const nr = NEAR * Math.min(2, big) * (this.o.mobile ? 0.5 : 1), l = d < nr * (c.level === "near" ? 1.12 : 1) ? "near" : d < MID * big * (c.level === "mid" ? 1.1 : 1) ? "mid" : "far"; c.level = l; j.level(l, sharp && !this.o.mobile ? "sharp" : "half");
    POSE.gear = a.gear; POSE.canopy = c.canopy; POSE.flap = a.flap; POSE.pitch = clamp((a.g - 1) * 0.14 + (a.speed > 30 && a.speed < 95 && a.pitch > 0.03 ? 0.4 : 0), -1, 1); POSE.roll = clamp(-a.rate * 1.6, -1, 1); POSE.yaw = clamp(-a.rate * 0.35, -1, 1); j.pose(POSE);
    if (l === "near") { this.stats.near++; this.arm(c); } if (c.stores) c.stores.visible = l === "near";
    const manned = c.stage !== "stand" && l !== "far" && d < 260 * big; if (manned && !c.crew) j.root.add(c.crew = crewOf(c.id)); if (c.crew) c.crew.visible = manned;
    Q.setFromEuler(E.set(-a.pitch, a.yaw, a.roll)); const T = JETS[c.id];
    if (a.burner > 0.01 || (l === "near" && a.thrust > 0.25)) T.nozzles.forEach((n, i) => this.burners.add(V.set(...n.at).applyQuaternion(Q).add(j.root.position), Q, n.r, a.thrust, T.figures.burner ? a.burner : 0, c.n * 0.31 + i * 0.17));
    // (the cloud its turning wrings from the air; the threads off its wingtips; an old bomber's smoke)
    this.mist(c, up ? a.g : 1, Math.hypot(c.vx, c.vy, c.vz), dt); if (up && d < 3500) this.clouds.add(c.id, j.root.position, Q, c.mist, c.n * 0.31);
    if (up && d < 7000 && makesCloud(c.id)) for (const s of [1, -1]) this.threads.leave(`${c.n}${s}`, "tip", V.set(T.lamps.tip[0] * s, T.lamps.tip[1], T.lamps.tip[2] - 0.7).applyQuaternion(Q).add(j.root.position), c.mist.ropes * 0.9, dt);
    if (c.id === "b52" && up && d < 16000) T.nozzles.forEach((n, i) => { if (i % 2) return; const m = T.nozzles[i + 1] ?? n; this.threads.leave(`${c.n}e${i}`, "smoke", V.set((n.at[0] + m.at[0]) / 2, n.at[1], n.at[2] - 3).applyQuaternion(Q).add(j.root.position), clamp((a.thrust - 0.12) * 1.3, 0, 1) * (1 - 0.6 * clamp(a.y / 5000, 0, 1)), dt); });
    this.under(c, d); this.solid(c, dt, bodies);
    if (c.landed < 0.4 && c.stage === "air") for (let i = 0; i < (this.o.mobile ? 3 : 6); i++) { const s = i % 2 ? 1 : -1; V.set(T.wheels.main[0] * s + (Math.random() - 0.5) * 0.6, 0.3, -1 - Math.random() * 3).applyQuaternion(Q).add(j.root.position); this.smoke.puff(SMOKE, V.x, V.y, V.z, a.speed * 0.12 * Math.sin(a.yaw), 0.6, a.speed * 0.12 * Math.cos(a.yaw), 0xd4d3d0, 0.8, 2.4, ENV.time.value); }
    return this.light(c, k);
  }
  /** the player's: where he's flown it to; it's placed and posed by him, its fire, lamps, shadow and crew are from here */
  private own(c: Craft, k: number): number {
    const f = this.flown, j = c.jet; if (!f || !j) return k; const a = c.at, T = JETS[c.id]; a.x = f.at.x; a.y = f.at.y; a.z = f.at.z; E.setFromQuaternion(f.rot); a.yaw = E.y; a.pitch = -E.x; a.roll = E.z; a.speed = f.vel.length(); a.thrust = f.thrust; a.burner = f.burner; a.gear = f.gear;
    c.vx = f.vel.x; c.vy = f.vel.y; c.vz = f.vel.z; c.spin = f.running ? 1 : 0; c.level = "near"; this.arm(c); if (c.stores) c.stores.visible = true; if (!c.crew) j.root.add(c.crew = crewOf(c.id)); c.crew.visible = !f.inside;
    const m = this.mine ??= new Burners(j.root, 4, this.o.mobile); if (m.group.parent !== j.root) j.root.add(m.group); m.begin(); T.nozzles.forEach((n, i) => m.add(V.set(...n.at), STILL, n.r, f.running ? a.thrust : 0, T.figures.burner ? a.burner : 0, i * 0.17)); m.done();
    // (its cloud hangs on it too)
    this.mist(c, f.onGround ? 1 : f.g, f.air, f.dt, f.mach); const h = this.haze ??= new Condensation(j.root, 1, this.o.mobile); if (h.group.parent !== j.root) j.root.add(h.group); h.begin(); h.add(c.id, ZERO, STILL, c.mist, c.n * 0.31, f.rot); h.done();
    Q.copy(f.rot); this.under(c, 0); return this.light(c, k, !f.lights, f.onGround);
  }
  /** what it wrings from the air just now: come up quickly, gone a little slower */
  private mist(c: Craft, g: number, air: number, dt: number, mach = air / (347 - 0.0039 * c.at.y)): void {
    const m = c.mist; if (!makesCloud(c.id)) return; wrung(g, air, mach, c.at.y, this.damp, MIST); if (dt <= 0) return;
    for (const k of ["wings", "ropes", "cone"] as const) m[k] += (MIST[k] - m[k]) * (1 - Math.exp(-dt * (MIST[k] > m[k] ? 7 : 4)));
  }
  /** what hangs under it */
  private arm(c: Craft): void {
    if (c.stores) return; if (!this.arms) { if (!this.armsAsked) { this.armsAsked = true; void loadWeapons().then(m => { this.arms = m; }, () => { this.armsAsked = false; }); } return; }
    const g = c.stores = new THREE.Group(); g.name = "stores"; const T = JETS[c.id], box = new THREE.Box3(), load = LOADS[c.id];
    // (those standing in the shelters are bare, or half of them)
    if (c.stage !== "stand" || !c.stand.shelter || c.n % 2) T.pylons.forEach((p, i) => { const w = load[i]; if (!w) return; const m = this.arms!.get(w); if (!m) return; box.setFromObject(m); for (const s of [1, -1]) { const o = m.clone(); o.name = w; o.position.set(p.at[0] * s, p.at[1] - (box.max.y - m.position.y), p.at[2]); g.add(o); } });
    c.jet!.root.add(g);
  }
  /** its lamps: the left red, the right green, the tail white; the beacon; the strobe; the landing light; and, from miles off, its burner */
  private light(c: Craft, k: number, dim = false, down = c.stage !== "air"): number {
    const T = JETS[c.id], a = c.at, g = this.lamps.geometry, P = g.getAttribute("position").array as Float32Array, C = g.getAttribute("aLamp").array as Float32Array, D = g.getAttribute("aAim").array as Float32Array, night = ENV.night.value, on = c.spin > 0.3; if (!on) return k;
    const put = (at: readonly [number, number, number], side: number, r: number, gr: number, b: number, w: number, aim = 0) => { if (w <= 0.003 || (k + 1) * 3 > P.length) return; V.set(at[0] * side, at[1], at[2]).applyQuaternion(Q); P[k * 3] = a.x + V.x; P[k * 3 + 1] = a.y + V.y; P[k * 3 + 2] = a.z + V.z; C[k * 4] = r; C[k * 4 + 1] = gr; C[k * 4 + 2] = b; C[k * 4 + 3] = w; F.set(0, aim > 0 ? -0.05 : 0, aim).normalize().applyQuaternion(Q); D[k * 4] = F.x; D[k * 4 + 1] = F.y; D[k * 4 + 2] = F.z; D[k * 4 + 3] = aim ? 1 : 0; k++; };
    const t = ENV.time.value + c.n * 0.43, q = t % 1.2, flash = Math.exp(-(((q - 0.1) / 0.03) ** 2)) + Math.exp(-(((q - 0.28) / 0.03) ** 2)), up = !down;
    put(T.lamps.tip, 1, 1, 0.08, 0.05, 0.08 + 0.36 * night); put(T.lamps.tip, -1, 0.08, 1, 0.3, 0.08 + 0.36 * night); put(T.lamps.tail, 1, 1, 0.95, 0.88, 0.08 + 0.25 * night); put(T.lamps.top, 1, 1, up ? 0.9 : 0.08, up ? 0.8 : 0.04, flash * (0.5 + 0.9 * night));
    if (!dim && a.gear > 0.9 && (a.speed > 0.4 || c.stage === "line")) put(T.lamps.land, 1, 1, 0.95, 0.86, (up ? 1.6 : 0.4 + 0.6 * night), 1);
    if (a.burner > 0.01 && T.figures.burner) { const n = T.nozzles, x = n.length > 1 ? 0 : n[0]!.at[0]; put([x, n[0]!.at[1], n[0]!.at[2] - 1.5], 1, 1, 0.55, 0.26, a.burner * (0.7 + 1.5 * night), -1); put([x, n[0]!.at[1], n[0]!.at[2] - 1.5], 1, 1, 0.5, 0.24, a.burner * (0.12 + 0.55 * night)); }
    return k;
  }
  /** the dark under it, in its own shape */
  private under(c: Craft, d: number): void {
    let s = this.shades.get(c); const tex = this.dark.get(c.id); if (!tex) return;
    if (!s) { s = new THREE.Mesh(FLAT(), new THREE.MeshBasicMaterial({ color: 0, map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); s.renderOrder = 2; const w = Math.max(...JETS[c.id].size) * 1.25; s.scale.set(w, 1, w); this.shades.set(c, s); this.group.add(s); }
    const a = c.at, L = ENV.lightDir.value, ground = c.stage === "stand" ? a.y : Math.abs(a.x - FIELD.x) + Math.abs(a.z - FIELD.z) < 4000 && Math.abs(a.y - FIELD.top) < 0.5 ? FIELD.top : this.o.heightAt(a.x, a.z), high = Math.max(0, a.y - ground), long = (high + 1.5) / Math.max(0.25, L.y), x = a.x - L.x * long, z = a.z - L.z * long;
    const dark = (0.42 * (1 - ENV.night.value) * Math.min(1, Math.max(0, L.y) * 3) + (high < 4 ? 0.16 : 0)) * (1 - THREE.MathUtils.smoothstep(high, 120, 500)) * (d < 2600 ? 1 : 0) * (d < 60 && high < 20 ? 0.35 : 1) * (c.stand.shade && c.stage === "stand" ? 0.35 : 1);
    s.visible = dark > 0.02; if (!s.visible) return; s.position.set(x, (high < 6 ? ground : this.o.heightAt(x, z)) + 0.05, z); s.rotation.y = a.yaw; (s.material as THREE.MeshBasicMaterial).opacity = dark;
  }
  private shadow(m: JetModel): void {
    if (typeof document === "undefined") return; const N2 = 256, cv = document.createElement("canvas"); cv.width = cv.height = N2; const x = cv.getContext("2d")!, w = Math.max(...JETS[m.id].size) * 1.25, g = m.far.farDown, p = g.getAttribute("position"), ix = g.getIndex()!, M4 = m.far.place.farDown!, pt: [number, number][] = [];
    for (let i = 0; i < p.count; i++) { V.fromBufferAttribute(p, i).applyMatrix4(M4); pt.push([(V.x / w + 0.5) * N2, (0.5 - V.z / w) * N2]); }
    x.filter = "blur(2px)"; x.fillStyle = "#fff"; x.beginPath(); for (let i = 0; i < ix.count; i += 3) { const [a, b, c] = [pt[ix.getX(i)]!, pt[ix.getX(i + 1)]!, pt[ix.getX(i + 2)]!]; if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0) { x.moveTo(...a); x.lineTo(...c); x.lineTo(...b); } else { x.moveTo(...a); x.lineTo(...b); x.lineTo(...c); } } x.fill();
    const t = new THREE.CanvasTexture(cv); t.anisotropy = 4; this.dark.set(m.id, t);
  }

  // ---- something solid -------------------------------------------------------------------------------------------------------------------
  private solid(c: Craft, dt: number, bodies: readonly { x: number; z: number }[]): void {
    const w = this.o.physics, a = c.at; if (!w) return; const reach = SOLID + JETS[c.id].size[2] / 2, by = (c.stage === "stand" || a.y < FIELD.top + 6) && bodies.some(b => Math.hypot(b.x - a.x, b.z - a.z) < (c.body ? reach + 15 : reach));
    if (!by) { this.unsolid(c); return; } Q2.setFromEuler(E.set(-a.pitch, a.yaw, a.roll));
    if (!c.body) { c.body = w.addBoxes(boxesOf(c.id), { motion: "kinematic", layer: LAYER_TRAFFIC, friction: 0.5 }); w.moveKinematic(c.body, a, Q2, 1 / 120); } else if (dt > 0 && c.stage !== "stand") w.moveKinematic(c.body, a, Q2, Math.max(dt, 1 / 120));
  }
  private unsolid(c: Craft): void { if (c.body) { this.o.physics!.remove(c.body); c.body = null; } }
  private drop(c: Craft): void { this.unsolid(c); if (c.jet) { c.jet.dispose(); c.jet = null; c.stores = null; c.crew = null; } const s = this.shades.get(c); if (s) { s.removeFromParent(); (s.material as THREE.Material).dispose(); this.shades.delete(c); } }

  // ---- for the sound, the map, and whoever wants to fly one --------------------------------------------------------------------------------
  get heard(): readonly JetHeard[] {
    this._heard.length = 0;
    for (const c of this.crafts) if (c.spin > 0.02 && c.stage !== "yours" && c.stage !== "away") { const a = c.at; F.set(0, 0, 1).applyEuler(E.set(-a.pitch, a.yaw, a.roll)); this._heard.push({ id: c.n, type: c.id, x: a.x, y: a.y + 2, z: a.z, vx: c.vx, vy: c.vy, vz: c.vz, fx: F.x, fy: F.y, fz: F.z, thrust: a.thrust, burner: JETS[c.id].figures.burner ? a.burner : 0, airborne: c.stage === "air" && a.y > FIELD.top + 1 }); }
    return this._heard;
  }
  /** one that's standing still with its engines off, whose nose (where its ladder goes) is near enough to (x, z) to climb in */
  nearest(x: number, z: number, reach = 7): StoodJet | null {
    let best: Craft | null = null, least = reach; for (const c of this.crafts) { if (c.stage !== "stand" || c.lent || !c.jet || (c.home && c.stand.shelter && !c.stand.open)) continue; const e = JETS[c.id].eye, big = JETS[c.id].size[0] > 30, s = Math.sin(c.at.yaw), k = Math.cos(c.at.yaw), f = big ? e[2] - 4 : e[2], d = Math.max(0, Math.hypot(x - c.at.x - s * f, z - c.at.z - k * f) - (big ? 4 : 1)); if (d < least) { least = d; best = c; } }
    if (!best) return null; let s = this.stood.get(best); if (!s || s.jet !== best.jet) this.stood.set(best, s = { id: best.id, jet: best.jet!, x: 0, y: 0, z: 0, yaw: 0 }); s.x = best.at.x; s.y = best.at.y; s.z = best.at.z; s.yaw = best.at.yaw; return s;
  }
  private readonly stood = new Map<Craft, StoodJet>();
  private whose(j: StoodJet): Craft | null { for (const [c, s] of this.stood) if (s === j) return c; return null; }
  take(j: StoodJet): void { const c = this.whose(j); if (!c) return; this.unsolid(c); c.stage = "yours"; c.home = false; c.spin = 0;
    // (whoever flies it has it armed, though it stood bare in its shelter; one landed out in the open keeps what it had left)
    if (c.stores && !c.stores.children.length) this.unarm(c); }
  /** nothing under it, till it's next looked at: then all it carries */
  private unarm(c: Craft): void { c.stores?.removeFromParent(); c.stores = null; if (c.jet) delete c.jet.root.userData.rounds; }
  give(j: StoodJet, gone: boolean): void {
    const c = this.whose(j); if (!c) return; this.stood.delete(c); if (this.mine) { this.mine.dispose(); this.mine = null; } this.haze?.dispose(); this.haze = null; c.mist.wings = c.mist.ropes = c.mist.cone = 0;
    if (gone) { this.drop(c); c.stage = "away"; c.back = 240; return; }
    Object.assign(c.at, { x: j.x, y: j.y, z: j.z, yaw: j.yaw, pitch: 0, roll: 0, speed: 0, thrust: 0, burner: 0, gear: 1, flap: 0, g: 1, rate: 0 }); c.vx = c.vy = c.vz = c.spin = 0; c.canopy = 1; c.stage = "stand"; c.back = 180;
    // (back on a stand it's filled up again)
    if (STANDS.some(s => Math.hypot(s.x - j.x, s.z - j.z) < 45)) this.unarm(c);
  }
  dispose(): void { for (const c of this.crafts) this.drop(c); this.worker?.terminate(); this.burners.dispose(); this.mine?.dispose(); this.clouds.dispose(); this.haze?.dispose(); this.threads.dispose(); this.group.removeFromParent(); }
}
const Q2 = new THREE.Quaternion(), STILL = new THREE.Quaternion(), ZERO = new THREE.Vector3(), MIST = { wings: 0, ropes: 0, cone: 0 };
let flat: THREE.BufferGeometry | null = null;
/** a sheet on the ground, its picture's up towards +z */
function FLAT(): THREE.BufferGeometry { if (flat) return flat; flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); const uv = flat.getAttribute("uv") as THREE.BufferAttribute, p = flat.getAttribute("position"); for (let i = 0; i < 4; i++) uv.setXY(i, p.getX(i) + 0.5, p.getZ(i) + 0.5); return flat; }
/** its body, wings, tail and legs, as boxes */
function boxesOf(id: JetId): { size: V3; pos: V3; yaw: number }[] {
  const T = JETS[id], [span, high, long] = T.size, big = span > 30, w = big ? 5.2 : id === "f16" ? 1.6 : 2.6, y = T.eye[1] - (big ? 0.4 : 1.1), h = big ? 4.6 : 1.5, mid = T.nozzles.length > 2 ? -1 : T.eye[2] + (big ? 2 : 3) - long / 2, box = (x: number, a: number, z: number, sx: number, sy: number, sz: number, yaw = 0) => ({ pos: { x, y: a, z }, size: { x: sx, y: sy, z: sz }, yaw });
  const wing = big ? 0.6 : id === "a10" ? 0 : 0.45, wy = big ? T.pylons[0]?.at[1] ?? 4.2 : T.pylons[0]!.at[1] + 0.15, t = T.wheels;
  return [box(0, y, mid, w, h, long * 0.94), box(span * 0.26, wy + (big ? 0.6 : 0), -span * 0.1 * (wing ? 1 : 0), span * 0.46, 0.35, long * 0.16, wing), box(-span * 0.26, wy + (big ? 0.6 : 0), -span * 0.1 * (wing ? 1 : 0), span * 0.46, 0.35, long * 0.16, -wing),
    box(0, high * 0.72, mid - long * 0.4, big ? 1 : w, high * 0.5, long * 0.14), box(t.main[0], 0.8, t.main[2], 0.6, 1.6, 0.9), box(-t.main[0], 0.8, t.main[2], 0.6, 1.6, 0.9), box(t.nose[0], 0.8, t.nose[2], 0.5, 1.6, 0.7)];
}
