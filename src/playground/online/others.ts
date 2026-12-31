import * as THREE from "three";
import { newSample, seatedScript, type BoardScript } from "../../engine/animation/Boarding";
import { SteeringHands } from "../../engine/animation/Seated";
import type { CharacterAssets } from "../../engine/character/assets";
import { Character } from "../../engine/character/Character";
import { playerBody, PLAYER_SEED } from "../../engine/character/people/player";
import { contactShade } from "../crowd/ContactShade";
import { loadNear } from "../../world/traffic/modelCars";
import { standRig } from "../../world/traffic/stance";
import { buildRig, type VehicleRig } from "../../world/traffic/vehicleRig";
import type { MateCar } from "../../world/traffic/Traffic";
import { VEHICLES, type VehicleKind } from "../../world/traffic/vehicles";
import { cabinOf, DriverBody, personOf, STAND_CLIP, type CabinParts } from "../drive/DriverBody";
import type { BoatSpec } from "../../engine/boat/boats";
import type { BoatShape } from "../../world/real/sea/models";
import { Skipper, type Going } from "../sea/Skipper";
import type { GroundProbe } from "../../engine/animation/FootIK";
import { MateWalk } from "./mateWalk";
import { readLook } from "./look";
import type { Mate, OnlineSession } from "./session";
import { LAMP, MODE, nameHash, type Told } from "./wire";

/** The other players, as they're seen: walking about in what they wear, at the wheel of what they drive, their names over them. */
/** the boat somebody's at the helm of, as it's drawn */
export type HelmOf = (m: Mate) => { spec: BoatSpec; shape: BoatShape; at: THREE.Vector3; rot: THREE.Quaternion; steer: number; ahead: number; lent: { turned: number } } | null;
interface Seen { skipper: { of: BoatShape; it: Skipper } | null; hoot: number; m: Mate; now: Told | null; far: number; look: string; body: Character | null; walk: MateWalk | null; driver: { body: DriverBody; hands: SteeringHands; seated: BoardScript | null } | null; car: { key: string; rig: VehicleRig; parts: CabinParts; kind: VehicleKind; wheel: number; roll: number } | null; asked: string; tag: HTMLElement; words: string; clip: number; at: number }
const GOING: Going = { ahead: 0, turning: 0, heave: 0, push: 0, planing: 0, steer: 0, heel: 0 };
const Q = new THREE.Quaternion(), P = new THREE.Vector3(), M = new THREE.Matrix4(), BALL = new THREE.Sphere(new THREE.Vector3(), 1.6), LOCK = 0.6;
/** how many of them are made as fine as the player himself (cloth on his net), and how far off their cloth still moves and their feet are put down one by one, m */
const FINE = 6, CLOTH = 24, FEET = 60, LIFTS = [0, 0, 0, 0];

export class Others {
  private readonly all = new Map<number, Seen>(); private readonly clips = new Map<number, string>(); private readonly kinds = new Map<number, VehicleKind>(VEHICLES.map(k => [nameHash(k.name), k]));
  private readonly layer = document.createElement("div"); private readonly frustum = new THREE.Frustum(); private readonly sample = newSample(); private readonly near: number;
  constructor(private readonly o: { scene: THREE.Scene; stage: HTMLElement; assets: CharacterAssets; phone: boolean; session: OnlineSession; helm?: HelmOf; horn?: (x: number, z: number) => void; ground: GroundProbe; driving?: () => boolean }) {
    for (const n of o.assets.clips.keys()) this.clips.set(nameHash(n), n);
    this.near = o.phone ? 70 : 160; this.layer.className = "name-tags"; o.stage.append(this.layer);
  }
  /** where each is now, for the map and the list */
  get places(): { id: number; name: string; ping: number; x: number; y: number; z: number; mode: number }[] { return [...this.all.values()].flatMap(s => s.now ? [{ id: s.m.id, name: s.m.name, ping: s.m.ping, x: s.now.x, y: s.now.y, z: s.now.z, mode: s.now.mode }] : []); }

  /** those at the wheel, for the traffic to keep clear of */
  get driving(): MateCar[] {
    const out: MateCar[] = [];
    for (const s of this.all.values()) {
      const t = s.now, kind = t && t.mode === MODE.car ? this.kinds.get(t.what) : undefined; if (!t || !kind) continue;
      const d = P.set(0, 0, 1).applyQuaternion(Q.set(...t.q)), l = Math.hypot(d.x, d.z) || 1;
      out.push({ id: s.m.id, kind, variant: t.variant < kind.variants ? t.variant : 0, x: t.x, y: t.y, z: t.z, hx: d.x / l, hz: d.z / l, slope: Math.max(-1, Math.min(1, d.y / l)), speed: (t.v[0] * d.x + t.v[2] * d.z) / l, braking: !!(t.lamps & LAMP.brake), ind: t.lamps & LAMP.left ? t.lamps & LAMP.right ? 2 : 1 : t.lamps & LAMP.right ? -1 : 0 });
    }
    return out;
  }
  /** whose headlamps light the road: the nearest's, while the player's own don't (the world has one pair of beams) */
  private lit: Seen | null = null;
  /**
   * What time it is for them, ms: on by the frame's own time, and slowly to the clock's. Where in a frame the clock's read
   * moves about by a millisecond or two: at 165 frames a second that's a third of a step more or less, and they juddered.
   */
  private clock = NaN;
  update(frame: number, camera: THREE.PerspectiveCamera, hidden: boolean): void {
    const mates = this.o.session.mates, real = performance.now(), was = this.clock, off = real - was - frame * 1000; let made = false;
    this.clock = Math.abs(off) < 60 ? was + frame * 1000 + off * Math.min(1, frame * 1.5) : real;
    // (after a stutter as long as it was, not as long as the game takes it for: a robe swung by a whole second's walk in a tenth of one flew up)
    const now = this.clock, dt = frame > 0 && was > 0 ? Math.max(0, now - was) / 1000 : frame;
    for (const [id, s] of this.all) if (mates.get(id) !== s.m) { this.strip(s); s.tag.remove(); this.all.delete(id); }
    camera.updateMatrixWorld(); this.frustum.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this.layer.hidden = hidden; const W = this.o.stage.clientWidth, H = this.o.stage.clientHeight;
    this.lit = null; if (!this.o.driving?.()) { let near = 60; for (const s of this.all.values()) if (s.car && s.now?.mode === MODE.car && s.far < near) { near = s.far; this.lit = s; } }
    for (const m of mates.values()) {
      let s = this.all.get(m.id);
      if (!s) { const tag = document.createElement("span"); tag.hidden = true; this.layer.append(tag); s = { skipper: null, hoot: 0, m, now: null, far: Infinity, look: "", body: null, walk: null, driver: null, car: null, asked: "", tag, words: "", clip: 0, at: 0 }; this.all.set(m.id, s); }
      const t = s.now = m.track.at(now); if (!t) continue;
      s.far = camera.position.distanceTo(P.set(t.x, t.y, t.z));
      if (t.mode === MODE.car && t.lamps & LAMP.horn && s.far < 400) { if ((s.hoot -= dt) <= 0) { s.hoot = 0.5; this.o.horn?.(t.x, t.z); } } else s.hoot = 0;
      if (s.far > this.near * 1.15 || t.mode === MODE.away || t.mode === MODE.plane) this.strip(s);
      else { if (s.far < this.near && !made && dt > 0) made = this.make(s, t); this.pose(s, t, dt, camera); }
      this.name(s, t, camera, W, H, hidden);
    }
  }
  /** A body or a car for them, one a frame: true if one was made. */
  private make(s: Seen, t: Told): boolean {
    if (!s.body || s.look !== s.m.look) {
      const { wears, style } = readLook(s.m.look), p = playerBody(wears, PLAYER_SEED, false, style); s.look = s.m.look;
      if (s.body) s.body.apply(p); else { const c = s.body = new Character(this.o.assets, p); if (!this.o.phone && [...this.all.values()].filter(q => q.body?.finest === 0).length < FINE) { c.finest = 0; c.sent = true; } s.walk = new MateWalk(c, this.o.ground); c.whenKitCame = () => { c.apply(c.params); s.driver = null; }; this.o.scene.add(c.root); contactShade(this.o.scene).others.push(this.shade(s)); }
      s.driver = null; s.skipper = null; s.clip = 0; return true;
    }
    const kind = t.mode === MODE.car ? this.kinds.get(t.what) : undefined, key = kind ? `${kind.name}/${t.variant}` : "";
    if (s.car && s.car.key !== key) this.noCar(s);
    if (!kind || s.car) return false;
    if (s.asked !== key) { s.asked = key; void loadNear(kind.name); return false; }
    let rig: VehicleRig; try { rig = buildRig(kind, t.variant); } catch { return false; }
    rig.root.name = `player ${kind.name}`; rig.ownShadow = true; rig.root.traverse(o => { if ((o as THREE.Mesh).isMesh) { o.castShadow = o.name !== "number plates"; o.receiveShadow = true; } });
    this.o.scene.add(rig.root); s.car = { key, rig, parts: cabinOf(rig, kind.category), kind, wheel: 0, roll: 0 }; if (s.driver) s.driver.seated = null; return true;
  }
  private readonly shades = new Map<Seen, { root: THREE.Object3D; onFoot: () => boolean; up: () => number }>();
  private shade(s: Seen): { root: THREE.Object3D; onFoot: () => boolean; up: () => number } { const it = { root: s.body!.root as THREE.Object3D, onFoot: () => !!s.body?.root.visible && s.now?.mode === MODE.foot, up: () => 0 }; this.shades.set(s, it); return it; }

  private pose(s: Seen, t: Told, dt: number, camera: THREE.Camera): void {
    const c = s.body, car = s.car, v = Math.hypot(t.v[0], t.v[2]);
    if (car) {
      car.rig.root.visible = t.mode === MODE.car;
      if (t.mode === MODE.car) {
        const r = car.rig, ahead = P.set(0, 0, 1).applyQuaternion(r.root.quaternion.set(...t.q)), fwd = t.v[0] * ahead.x + t.v[2] * ahead.z; r.root.position.set(t.x, t.y, t.z); r.detail(camera.position); r.root.updateMatrixWorld(true);
        car.roll = (car.roll + fwd / Math.max(0.2, r.tyres[0]?.hub.value.w ?? 0.35) * dt) % (Math.PI * 2); r.wheels.forEach((w, i) => { w.rotation.x = car.roll; w.rotation.y = i < 2 ? t.steer * LOCK : 0; }); standRig(r, 0, null, undefined, 0, 0, s.far < FEET ? this.lifts(r) : null);
        car.wheel += (t.steer * r.steering.lockAngle - car.wheel) * (1 - Math.exp(-dt * 10)); r.steering.set(car.wheel);
        const l = t.lamps, on = (b: number) => (l & b ? 1 : 0); if (dt > 0) r.lights.set({ head: on(LAMP.head), brake: on(LAMP.brake), reverse: on(LAMP.reverse), flash: on(LAMP.flash), indicator: on(LAMP.left) && on(LAMP.right) ? 2 : on(LAMP.left) ? 1 : on(LAMP.right) ? -1 : 0, drl: 1, beams: this.lit === s }, dt);
      }
    }
    if (!c) return;
    if (t.mode === MODE.car) {
      if (!car) { c.root.visible = false; return; }
      if (!s.driver) this.measure(s);
      const d = s.driver!; c.root.visible = true; d.seated ??= seatedScript(car.parts.cabin, personOf(c)); d.hands.bar = car.parts.cabin.style === "straddle"; d.hands.update(car.wheel, Math.max(dt, 1e-3), v);
      d.body.pose(Math.max(dt, 1e-3), car.rig, car.parts, d.seated.sample(1, this.sample), { wheel: car.wheel, hands: d.hands, throttle: t.lamps & LAMP.brake ? 0 : Math.min(0.5, v / 20), brake: t.lamps & LAMP.brake ? 0.6 : 0, look: 0 }); s.clip = 0; return;
    }
    if (t.mode === MODE.boat) {
      const h = this.o.helm?.(s.m); if (!h) { c.root.visible = false; return; } s.driver = null; const step = Math.max(dt, 1e-3);
      if (s.skipper?.of !== h.shape) { c.root.position.set(0, -1000, 0); c.root.quaternion.identity(); c.body.position.set(0, 0, 0); c.body.quaternion.identity(); c.cullTo(null); c.play(STAND_CLIP, 0); c.update(1 / 60); const it = new Skipper(c, h.spec, h.shape); it.atHelm(); s.skipper = { of: h.shape, it }; }
      const k = s.skipper.it, g = GOING; g.steer = h.steer; g.ahead = h.ahead; c.root.visible = true; k.place(h.at, h.rot); k.update(step, g); h.lent.turned = k.turned; s.clip = 0; return;
    }
    s.skipper = null;
    if (s.clip === 0) { c.body.position.set(0, 0, 0); c.body.quaternion.identity(); }
    c.root.visible = true; c.root.position.set(t.x, t.y, t.z); c.root.quaternion.set(...t.q);
    const name = this.clips.get(t.what) ?? STAND_CLIP, len = c.clipLength(name) || 1;
    // (on by its own time, and gently to where they say it is: a jump only where theirs jumped)
    s.at += dt; let off = t.at - s.at; if (Math.abs(off) > len / 2) off -= Math.sign(off) * len; const jump = s.clip !== t.what || Math.abs(off) > 0.25;
    s.at = jump ? t.at : s.at + off * Math.min(1, dt * 6); c.playAt(name, ((s.at % len) + len) % len, s.clip === 0 ? 0 : 0.18, jump); s.clip = t.what || 1;
    BALL.center.set(t.x, t.y + 1, t.z); c.robeStill = c.finest === 0 && s.far > CLOTH;
    s.walk!.before(); c.cullTo(this.frustum); c.update(dt); s.walk!.after(dt, name, t.v[0], t.v[2], s.far < FEET && this.frustum.intersectsSphere(BALL));
  }
  /** how far each wheel goes up or down on its spring to be on the ground: only the body's place is sent, leant as it is */
  private lifts(r: VehicleRig): readonly number[] {
    r.wheels.forEach((w, i) => { P.set(w.position.x, 0, w.position.z).applyMatrix4(r.root.matrixWorld); const g = this.o.ground(P.x, P.z, P.y + 0.6, 1.2); LIFTS[i] = Math.max(-0.12, Math.min(0.12, g ? g.y - P.y : -0.12)); }); return LIFTS;
  }
  /** how big they are at the wheel: measured standing, as the traffic's drivers are */
  private measure(s: Seen): void {
    const c = s.body!; c.root.position.set(0, -1000, 0); c.root.quaternion.identity(); c.body.position.set(0, 0, 0); c.body.quaternion.identity(); c.cullTo(null); c.play(STAND_CLIP, 0); c.update(1 / 60);
    const body = new DriverBody(c); body.calibrate(); s.driver = { body, hands: new SteeringHands(), seated: null };
  }
  /** how far off a name's still over them, m: a plane's as far as one looks for it */
  private reach(t: Told): number { return t.mode === MODE.plane ? 9000 : t.mode === MODE.boat ? 3000 : 1500; }
  private name(s: Seen, t: Told, camera: THREE.Camera, W: number, H: number, hidden: boolean): void {
    const up = t.mode === MODE.foot ? 2.05 : t.mode === MODE.plane ? 7 : t.mode === MODE.boat ? 3.4 : (s.car?.kind.height ?? 1.8) + 0.35, on = !hidden && s.far < this.reach(t) && P.set(t.x, t.y + up, t.z).project(camera).z < 1 && Math.abs(P.x) < 1.1 && Math.abs(P.y) < 1.1;
    if (s.tag.hidden === on) s.tag.hidden = !on; if (!on) return;
    const words = s.far > 60 ? `${s.m.name}  ${s.far < 1000 ? `${Math.round(s.far / 10) * 10} m` : `${(s.far / 1000).toFixed(1)} km`}` : s.m.name; if (words !== s.words) s.tag.textContent = s.words = words;
    s.tag.style.transform = `translate(${((P.x + 1) / 2 * W).toFixed(1)}px, ${((1 - P.y) / 2 * H).toFixed(1)}px) translate(-50%, -100%) scale(${Math.max(0.78, Math.min(1, 1.1 - s.far / 200)).toFixed(3)})`;
  }
  private noCar(s: Seen): void { if (!s.car) return; s.car.rig.root.removeFromParent(); s.car.rig.dispose(); s.car = null; s.asked = ""; }
  private strip(s: Seen): void {
    this.noCar(s); if (!s.body) return; const it = this.shades.get(s), all = contactShade(this.o.scene).others; if (it) { const i = all.indexOf(it as never); if (i >= 0) all.splice(i, 1); this.shades.delete(s); }
    s.body.root.removeFromParent(); s.body.dispose(); s.body = null; s.walk = null; s.driver = null; s.skipper = null; s.clip = 0;
  }
}
