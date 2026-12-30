import * as THREE from "three";
import { Handover, Picture, type View } from "./Handover";

/**
 * The third-person camera: behind the player and a little over their right shoulder. You turn it
 * with the mouse or right stick; it follows the player smoothly (softer up and down, so stairs and
 * landings don't jolt it) and comes in closer instead of going through walls.
 */

export interface CameraSettings {
  /** metres behind */
  distance: number;
  /** metres to the right of the player's head (over the shoulder) */
  shoulder: number;
  /** how high it looks at, as a share of the player's height */
  height: number;
  /** field of view, degrees */
  fov: number;
  /** how quickly it catches up with the player (higher is tighter) */
  follow: number;
}

export const CAMERA: CameraSettings = { distance: 3.6, shoulder: 0.45, height: 0.9, fov: 55, follow: 10 };

/**
 * What the player's settings have to say to both cameras, this one and the driving one: how much a
 * knock shakes the view (0 … 1 of the game's own), whether speed widens it, and how wide it is to
 * start with (degrees on foot; the driving one goes by it too, a little wider).
 */
export const COMFORT = { shake: 1, widen: true, fov: CAMERA.fov };

const MIN_PITCH = -1.3, MAX_PITCH = 1.25;
/** it goes no lower behind the player than this; looking up further, it stays there and tilts up, to nearly overhead */
const LOWEST = -0.2;
/** `look`, turned up by `by` radians as seen from `pos` (as far off as it was, and never quite straight up) */
export function tiltUp(pos: THREE.Vector3, look: THREE.Vector3, by: number): void {
  if (by <= 0) return; const x = look.x - pos.x, y = look.y - pos.y, z = look.z - pos.z, flat = Math.hypot(x, z), far = Math.hypot(flat, y); if (flat < 1e-4) return;
  const e = Math.min(1.48, Math.atan2(y, flat) + by), k = Math.cos(e) * far / flat; look.set(pos.x + x * k, pos.y + Math.sin(e) * far, pos.z + z * k);
}
/** seen from the player's own eyes (EyeCam.ts) you can look nearly straight up and down */
export const EYE_PITCH = { least: -1.3, most: 1.5, level: 0.16 };

export class FollowCamera {
  /** radians: 0 looks along -z (the camera sits on the +z side) */
  yaw = 0;
  /** radians: positive looks down from above */
  pitch = 0.22;
  /** zoom multiplier on the distance */
  zoom = 1;
  /** looking from the player's own eyes: further up and down */
  eyes = false;
  /** 0 … 1: aiming (the left trigger) brings the camera in over the shoulder */
  aim = 0;
  private aimNow = 0;
  /** 0 … 1: stood well to the side of the view, a little more of it from above (fishing: what he's looking at isn't behind him) */
  apart = 0;
  private apartNow = 0;
  /**
   * A shot to move to instead of following (looking at the phone in your hand): where the camera
   * goes, what it looks at and its field of view. Set it each frame (it moves with the hand); null
   * eases back to following. `focusTime` is how long the move takes.
   */
  focus: { pos: THREE.Vector3; look: THREE.Vector3; fov: number; via?: THREE.Vector3 } | null = null;
  focusTime = 0.9;
  /** 0 … 1: a jolt (a punch landing), dying away; the camera shakes by its square */
  private trauma = 0;
  private shakeT = 0;
  /** 0 … 1: how far into the focus shot the camera is */
  focusK = 0;
  private readonly lastFocus = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 30, via: new THREE.Vector3(), hasVia: false };
  private readonly pivot = new THREE.Vector3();
  private placed = false;
  private readonly ray = new THREE.Raycaster();
  private readonly tmp = new THREE.Vector3();
  private readonly want = new THREE.Vector3();
  /**
   * How low the point it looks at is, 0 … 1: 1 while the body is down (lying, getting up), so it
   * looks at the body on the ground rather than over it. Set each frame.
   */
  down = 0;
  private downNow = 0;
  /**
   * How far along a ray (a unit vector) the first wall, floor or ceiling is, up to `far` m, or null: asked
   * instead of `update`'s `solids` where the world's own physics knows better (indoors, by a building).
   */
  probe: ((from: { x: number; y: number; z: number }, dir: { x: number; y: number; z: number }, far: number) => number | null) | null = null;
  /** 0 … 1: indoors, so it comes in close over the shoulder, a wider view (small rooms, low ceilings) */
  indoors = 0;
  private indoorsNow = 0;
  /** how much room it has behind the player, m (eased out again slowly, in at once) */
  private reachNow = Infinity;
  /** 0 … 1: how near the back of the player's head it is (1: he's in the way, best not drawn) */
  close = 0;
  /** radians: how far it has swung up over the player to stay out of a wall behind them */
  private lift = 0;
  /** taking over from another camera (out of a vehicle), and what it showed last */
  private readonly handover = new Handover();
  private readonly picture = new Picture();
  /** still being turned round as the last camera was (radians a second), dying away */
  private drift = 0;

  constructor(readonly camera: THREE.PerspectiveCamera, private readonly settings: CameraSettings = CAMERA) {}

  /** Come round behind someone going `heading`, nothing else turning it: gently as they go on ahead, and not while they back off from it (it'd never be behind them). */
  trail(dt: number, heading: number, going: boolean): void {
    this.drift = 0;
    const off = Math.atan2(Math.sin(heading + Math.PI - this.yaw), Math.cos(heading + Math.PI - this.yaw));
    this.yaw += off * (1 - Math.exp(-dt * (going ? 2.2 * Math.max(0, Math.cos(off) + 0.35) : 5)));
  }

  /** Turn by mouse or stick amounts. */
  turn(dx: number, dy: number): void {
    if (dx || dy) this.drift = 0;
    this.yaw -= dx;
    this.pitch = this.eyes ? THREE.MathUtils.clamp(this.pitch + dy, EYE_PITCH.least, EYE_PITCH.most)
      : THREE.MathUtils.clamp(this.pitch + dy, Math.min(this.pitch, MIN_PITCH), Math.max(this.pitch, MAX_PITCH));
  }

  zoomBy(steps: number): void {
    this.zoom = THREE.MathUtils.clamp(this.zoom * Math.pow(1.15, steps), 0.45, 4);
  }

  /** The next of three distances, for a controller: near, as it is, far, and round again. */
  zoomNext(): void { this.zoom = nextOf([0.7, 1, 1.6], this.zoom); }

  /** Jolt the camera (0 … 1): a punch landing, a hard fall. */
  shake(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  /** Forward and right on the ground, for moving relative to the camera. */
  basis(): { fx: number; fz: number; rx: number; rz: number } {
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    return { fx, fz, rx: -fz, rz: fx };
  }

  /** What it's showing (to hand over to another camera). */
  view(): View {
    return this.picture.view();
  }

  /** How it frames someone `personHeight` tall: how high it looks at, how far to the right of them, from how far, how wide. */
  framing(personHeight: number): { height: number; shoulder: number; distance: number; fov: number } {
    const s = this.settings;
    return { height: personHeight * s.height, shoulder: s.shoulder, distance: s.distance * this.zoom, fov: s.fov };
  }

  /** Carry on from what another camera shows: looking the same way, easing over to following. */
  takeOver(v: View, dur = 0.9): void {
    this.yaw = v.yaw - Math.PI;
    this.pitch = THREE.MathUtils.clamp(v.pitch, MIN_PITCH, MAX_PITCH);
    this.lift = 0;
    this.aimNow = this.aim;
    this.placed = false;
    this.drift = v.drift ?? 0;
    this.reachNow = Infinity;
    this.handover.start(v, dur);
  }

  /** Put the camera right behind someone facing `heading` (no smoothing). */
  snapBehind(target: THREE.Vector3, heading: number, personHeight: number): void {
    this.yaw = heading + Math.PI;
    this.pitch = 0.22;
    this.lift = 0;
    this.placed = false;
    this.handover.clear();
    this.drift = 0;
    this.reachNow = Infinity;
    this.picture.cut();
    this.update(0, target, personHeight, []);
  }

  /**
   * Follow `target` (the player's feet); `solids` are what the camera mustn't go through, and
   * `floor` the height of the ground at a point, or a deck's no higher than `fromY` (it stays above that: a bridge
   * overhead isn't ground).
   */
  update(dt: number, target: THREE.Vector3, personHeight: number, solids: THREE.Object3D[], floor?: (x: number, z: number, fromY?: number) => number): void {
    const s = this.settings;
    if (this.drift) {
      this.yaw += this.drift * dt;
      this.drift *= Math.exp(-dt * 4);
      if (Math.abs(this.drift) < 1e-3) this.drift = 0;
    }
    // (back from their eyes, looking further up or down than it can from here: it comes round to where it can)
    if (!this.eyes && dt > 0) this.pitch += (THREE.MathUtils.clamp(this.pitch, MIN_PITCH, MAX_PITCH) - this.pitch) * (1 - Math.exp(-dt * 10));
    this.aimNow += (this.aim - this.aimNow) * (dt > 0 ? 1 - Math.exp(-dt * 9) : 1);
    this.apartNow += (this.apart - this.apartNow) * (dt > 0 ? 1 - Math.exp(-dt * 2.6) : 1);
    this.downNow += (this.down - this.downNow) * (dt > 0 ? 1 - Math.exp(-dt * 4) : 1);
    // looks at the chest standing, at the body (a little above it) lying down
    const lookH = personHeight * (s.height + (0.32 - s.height) * this.downNow);
    const want = this.want.set(target.x, target.y + lookH + 0.32 * this.apartNow, target.z);
    if (!this.placed || dt <= 0) { this.pivot.copy(want); this.placed = true; }
    else {
      const h = 1 - Math.exp(-dt * s.follow), v = 1 - Math.exp(-dt * s.follow * 0.55);
      this.pivot.x += (want.x - this.pivot.x) * h;
      this.pivot.z += (want.z - this.pivot.z) * h;
      this.pivot.y += (want.y - this.pivot.y) * v;
      // never let it fall too far behind (a fall, a teleport)
      if (this.pivot.distanceTo(want) > 3) this.pivot.lerp(want, 0.5);
    }
    const { rx, rz } = this.basis();
    this.indoorsNow += (this.indoors - this.indoorsNow) * (dt > 0 ? 1 - Math.exp(-dt * 4) : 1);
    const probed = this.probe !== null;
    // closer in while the body is down, so it fills the view (and indoors, so a room does)
    const open = s.distance * this.zoom * (1 - 0.42 * this.aimNow) * (1 - 0.2 * this.downNow), dist = open + (Math.min(open, 1.35 + 0.35 * this.zoom) - open) * this.indoorsNow;
    // the point looked at sits over the shoulder (but never inside a wall beside the player)
    let shoulder = s.shoulder * (1 + 0.35 * this.aimNow) * (1 - this.downNow) + 0.75 * this.apartNow;
    if ((solids.length || probed) && shoulder > 0.01) {
      const hit = this.cast(this.pivot, A.set(rx, 0, rz), shoulder + 0.3, solids);
      if (hit !== null) shoulder = Math.max(0, hit - 0.3);
    }
    const look = this.tmp.set(this.pivot.x + rx * shoulder, this.pivot.y, this.pivot.z + rz * shoulder);
    // Keep out of walls the way a camera operator would: rather than come in to the back of the
    // player's head, swing up over them (looking down), and only then come in. A ring of rays (not
    // one) so the edges of the view don't go into the wall either.
    const place = (pitch: number, out: THREE.Vector3): number => {
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      const dir = B.set(Math.sin(this.yaw) * cp, sp, Math.cos(this.yaw) * cp);
      let reach = dist;
      if (solids.length || probed) {
        for (const [ox, oy] of RING) {
          const o = C.copy(look).addScaledVector(D.set(rx, 0, rz), ox * (probed ? 0.7 : 1)).add(D.set(0, oy, 0));
          const hit = this.cast(o, dir, dist + 0.3, solids);
          if (hit !== null) reach = Math.min(reach, hit - (probed ? 0.16 : 0.3));
        }
      }
      reach = Math.max(probed ? 0.12 : 0.35, reach);
      out.copy(look).addScaledVector(dir, reach);
      return reach / dist;
    };
    const pos = new THREE.Vector3();
    // (blocked or not is asked of where it would be with no lift: asked of where it is, lifted, the
    // answer is "room now", it comes down, is blocked again, and bobs up and down for ever)
    const orbit = Math.max(this.pitch, LOWEST), room = place(orbit, pos);
    // blocked: find how far up it has to swing to have room (a few tries), and ease there
    let want2 = 0;
    if (room < 0.75 && !(probed && this.indoors > 0.5)) {
      want2 = 1.1 - orbit;
      for (const up of [0.35, 0.6, 0.85]) {
        if (place(orbit + up, E) > 0.75) { want2 = up; break; }
      }
    }
    want2 = Math.max(0, Math.min(want2, 1.35 - orbit));
    this.lift += (want2 - this.lift) * (dt > 0 ? 1 - Math.exp(-dt * (want2 > this.lift ? 8 : 3)) : 1);
    const share = place(orbit + this.lift, pos);
    if (probed) {
      // (in at once, out again gently: walking past doorways and pillars doesn't make it jump)
      const now = share * dist;
      this.reachNow = now < this.reachNow || dt <= 0 ? now : Math.min(now, this.reachNow + dt * 2.2);
      pos.lerpVectors(look, pos, this.reachNow / Math.max(now, 1e-3));
    } else this.reachNow = Infinity;
    this.close = probed ? THREE.MathUtils.clamp((0.75 - Math.min(share * dist, this.reachNow)) / 0.25, 0, 1) : 0;
    pos.y = Math.max(pos.y, floor ? floor(pos.x, pos.z, this.pivot.y + 0.6) + 0.2 : 0.15);
    tiltUp(pos, look, orbit - this.pitch);
    let fov = s.fov * (1 - 0.06 * this.aimNow) + 9 * this.indoorsNow;
    if (this.handover.active) {
      this.close = 0;
      fov = this.handover.apply(dt, pos, look, fov, this.yaw + Math.PI);
      pos.y = Math.max(pos.y, floor ? floor(pos.x, pos.z, this.pivot.y + 0.6) + 0.2 : 0.15);
    }
    // easing into (or out of) a focus shot: smoothstep over `focusTime`
    if (this.focus) {
      this.lastFocus.pos.copy(this.focus.pos);
      this.lastFocus.look.copy(this.focus.look);
      this.lastFocus.fov = this.focus.fov;
      this.lastFocus.hasVia = !!this.focus.via;
      if (this.focus.via) this.lastFocus.via.copy(this.focus.via);
    }
    const into = this.focus ? 1 : 0;
    const step = dt > 0 ? dt / this.focusTime : 1;
    this.focusK = into > this.focusK ? Math.min(1, this.focusK + step) : Math.max(0, this.focusK - step);
    // (smootherstep: it eases out of following and into the shot, with no jolt at either end)
    const f = this.focusK, k = f * f * f * (f * (f * 6 - 15) + 10);
    if (k > 0) {
      // along a curve round `via` (over the shoulder, not through the head), or straight
      if (this.lastFocus.hasVia) {
        const a = E.copy(pos).lerp(this.lastFocus.via, k), b = D.copy(this.lastFocus.via).lerp(this.lastFocus.pos, k);
        pos.copy(a.lerp(b, k));
      } else pos.lerp(this.lastFocus.pos, k);
      look.lerp(this.lastFocus.look, k);
      fov += (this.lastFocus.fov - fov) * k;
    }
    if (Math.abs(this.camera.fov - fov) > 1e-3) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
    // a jolt: a quick, smooth wobble of where it looks (and a little of where it is)
    if (this.trauma > 0 && dt > 0) {
      this.shakeT += dt;
      const t = this.shakeT, a = this.trauma * this.trauma * (1 - k) * COMFORT.shake;
      const n = (f: number, o: number) => Math.sin(t * f + o) * 0.6 + Math.sin(t * f * 2.3 + o * 1.7) * 0.4;
      look.x += n(31, 0) * 0.045 * a; look.y += n(29, 2) * 0.045 * a; look.z += n(33, 4) * 0.045 * a;
      pos.y += n(27, 6) * 0.015 * a;
      this.trauma = Math.max(0, this.trauma - dt * 2.2);
    }
    this.camera.position.copy(pos);
    this.camera.lookAt(look);
    this.picture.note(dt, pos, look, fov, this.yaw + Math.PI);
  }

  /** distance along a ray to the first solid it meets (either side of a face), or null */
  private cast(from: THREE.Vector3, dir: THREE.Vector3, far: number, solids: THREE.Object3D[]): number | null {
    if (this.probe) return this.probe(from, dir, far);
    this.ray.set(from, dir);
    this.ray.far = far;
    const hit = this.ray.intersectObjects(solids, false)[0];
    return hit ? hit.distance : null;
  }
}

/** offsets (right, up) of the rays that keep the view out of walls */
const RING: [number, number][] = [[0, 0], [0.22, 0], [-0.22, 0], [0, 0.16], [0, -0.16]];
const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), D = new THREE.Vector3(), E = new THREE.Vector3();

/** the first of `steps` (small to large) over `v`, or the first of them again */
export function nextOf(steps: readonly number[], v: number): number { return steps.find(s => s > v * 1.04) ?? steps[0]!; }
