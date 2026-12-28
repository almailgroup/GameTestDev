/**
 * The speed cameras at work (real-size Kuwait): who's gone past one too fast (cameras.ts: you at the
 * wheel, and the traffic near you), its flash (cameraFlash.ts) and what it lights, its shutter, and for
 * you its picture (cameraPicture.ts) and the fine, kept for the visit.
 *
 * What the flash lights: the scene's lights are in every shader, so one more would have them all made
 * again. The driven car's spare beam (Drive.ts: dark when the car lights the road with its own lamps, as
 * all but a few do) is lent to it for its tenth of a second instead.
 */
import * as THREE from "three";
import { CameraFlashes } from "./cameraFlash";
import { CameraPicture } from "./cameraPicture";
import { CameraWatch, fineFor, SPEED_CAMERAS, type WatchingCamera } from "./cameras";
import { CAMERA } from "./signParts";

export interface AtTheWheel { x: number; y: number; z: number; yaw: number; speed: number; length: number; plate: string }

export interface SpeedCamerasOptions {
  scene: THREE.Scene;
  renderer: THREE.WebGLRenderer;
  stage: HTMLElement;
  /** the car the player's driving (null: on foot, a passenger, getting in or out), and its number for the visit */
  driven(): { id: number; car: AtTheWheel } | null;
  /** the traffic within r of a place (Traffic.near: its own list, used at once) */
  traffic(x: number, z: number, r: number): readonly { uid: number; x: number; y: number; z: number; speed: number }[];
  /** the beam it may borrow when it's dark */
  beam: THREE.SpotLight | null;
  sound(x: number, z: number): void;
  toast(text: string): void;
  hour(): number;
  /** 0 by day … 1 at night */
  night(): number;
  pictures(): boolean;
  gentle(): boolean;
}

/** looks at the traffic a second; how near you its cars are looked at, m; how long between two flashes of one camera at the traffic, and of any, s */
const LOOKS = 6, NEAR = 260, REST = 6, APART = 1.2;

export class SpeedCameras {
  /** the visit's fines */
  readonly fines = { count: 0, total: 0, last: null as { speed: number; limit: number; fine: number; road: string } | null };
  /** told of each of yours (the phone's fines) */
  onFine: ((f: { speed: number; limit: number; kwd: number; road: { en: string; ar: string }; plate: string; id: number }) => void) | null = null;
  /** flashes at the traffic so far */
  flashes = 0;
  readonly flash: CameraFlashes;
  readonly picture: CameraPicture;
  private readonly mine = new CameraWatch();
  private readonly theirs = new CameraWatch();
  private readonly near: WatchingCamera[] = [];
  private listWait = 0;
  private lookWait = 0;
  private who = -1;
  private readonly rested = new Map<number, number>();
  private now = 0;
  private lastFlash = -10;
  private lit: { from: THREE.Vector3; to: THREE.Vector3 } | null = null;
  private readonly from = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private readonly lent = { position: new THREE.Vector3(), target: new THREE.Vector3(), distance: 0, angle: 0, on: false };

  constructor(private readonly o: SpeedCamerasOptions) {
    this.flash = new CameraFlashes(o.scene);
    this.picture = new CameraPicture(o.renderer, o.scene, o.stage);
  }

  /** Once a frame, after the driving and the traffic have moved and before it's drawn. `dt` 0: paused. */
  update(dt: number, eye: { x: number; z: number }, away: boolean): void {
    this.now += dt;
    if ((this.listWait -= dt) <= 0) { this.listWait = 0.4; SPEED_CAMERAS.near(eye.x, eye.z, NEAR + 60, this.near); }
    this.giveBack();
    if (dt > 0) { this.watchMe(); this.watchTraffic(dt, eye); }
    this.light(this.flash.update(dt));
    this.picture.update(dt, away);
  }

  private watchMe(): void {
    const d = this.o.driven();
    if (!d || d.id !== this.who) { this.mine.forget(this.who); this.who = d?.id ?? -1; }
    if (!d) return;
    this.mine.begin();
    const { car } = d, c = this.mine.pass(d.id, car.x, car.y, car.z, Math.abs(car.speed), this.near);
    if (!c) return;
    const speed = Math.round(Math.abs(car.speed) * 3.6), fine = fineFor(speed, c.limit), f = this.fines;
    f.count++; f.total += fine; f.last = { speed, limit: c.limit, fine, road: c.road.en || c.road.ar };
    this.onFine?.({ speed, limit: c.limit, kwd: fine, road: c.road, plate: car.plate, id: d.id });
    this.fire(c, car.x, car.y + 0.8, car.z);
    // (the picture's drawn in this same frame, lit by the flash)
    if (this.o.pictures()) {
      this.light(1);
      this.picture.take({ camera: c, speed, fine, count: f.count, total: f.total, hour: this.o.hour(), car: { x: car.x, y: car.y, z: car.z, length: car.length, plate: car.plate } }, this.place(c, "lens"));
    } else this.o.toast(`Speed camera: ${speed} km/h in a ${c.limit} · KD ${fine}`);
  }

  private watchTraffic(dt: number, eye: { x: number; z: number }): void {
    if ((this.lookWait -= dt) > 0) return;
    this.lookWait = 1 / LOOKS;
    if (!this.near.length) return;
    this.theirs.begin();
    for (const v of this.o.traffic(eye.x, eye.z, NEAR)) {
      const c = this.theirs.pass(v.uid, v.x, v.y, v.z, v.speed, this.near);
      if (!c || this.now - (this.rested.get(c.id) ?? -REST) < REST || this.now - this.lastFlash < APART) continue;
      this.rested.set(c.id, this.now);
      this.flashes++;
      this.fire(c, v.x, v.y + 0.8, v.z);
    }
  }

  private fire(c: WatchingCamera, x: number, y: number, z: number): void {
    this.lastFlash = this.now;
    const at = this.place(c, "flash");
    this.flash.fire([at.x, at.y, at.z], -c.dirX, -c.dirZ, this.o.gentle());
    this.lit = { from: this.from.copy(at), to: this.to.set(x, y, z) };
    this.o.sound(c.x, c.z);
  }

  /** where a camera's lens or flash is, world */
  private place(c: WatchingCamera, what: "lens" | "flash"): THREE.Vector3 {
    const [, y, z] = CAMERA[c.kind][what];
    return new THREE.Vector3(c.x - c.dirX * z, c.y + y, c.z - c.dirZ * z);
  }

  /** the borrowed beam, as bright as the flash (none where flashes are to be gentle) */
  private light(k: number): void {
    const b = this.o.beam, l = this.lent;
    if (!b || !this.lit || this.o.gentle()) return;
    if (k < 0.02) { if (!l.on) this.lit = null; return; }
    if (!l.on) {
      // (in use: the car's own headlights, on one without lamps of its own)
      if (b.intensity > 0) return;
      l.on = true; l.distance = b.distance; l.angle = b.angle;
      l.position.copy(b.position); l.target.copy(b.target.position);
    }
    b.position.copy(this.lit.from);
    b.target.position.copy(this.lit.to);
    b.target.updateMatrixWorld();
    b.updateMatrixWorld();
    b.distance = 70; b.angle = 0.75;
    // (by day the sun all but drowns it)
    b.intensity = (260 + 520 * this.o.night()) * k;
  }

  private giveBack(): void {
    const b = this.o.beam, l = this.lent;
    if (!b || !l.on) return;
    l.on = false;
    b.intensity = 0; b.distance = l.distance; b.angle = l.angle;
    b.position.copy(l.position); b.target.position.copy(l.target);
    b.target.updateMatrixWorld();
  }
}

/** the cameras on the mini map (turned and scaled to world metres; `s`: pixels a metre): a little white camera on red, upright, its nose the way it looks */
export function drawCamerasMini(g: CanvasRenderingContext2D, x: number, z: number, reach: number, s: number): void {
  const r = 6.5 / s;
  for (const c of SPEED_CAMERAS.near(x, z, Math.min(reach, 600), MINI)) {
    g.save();
    g.translate(c.x, c.z);
    // (where it looks: a wedge towards its traffic)
    g.fillStyle = "rgb(214 48 49 / 0.35)";
    g.beginPath(); g.moveTo(0, 0);
    const a = Math.atan2(-c.dirZ, -c.dirX);
    g.arc(0, 0, r * 2.7, a - 0.5, a + 0.5); g.closePath(); g.fill();
    g.fillStyle = "#d63031"; g.strokeStyle = "#fff"; g.lineWidth = 1.3 / s;
    g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill(); g.stroke();
    // (upright on the turned map)
    const m = g.getTransform();
    g.rotate(-Math.atan2(m.b, m.a));
    g.fillStyle = "#fff";
    g.fillRect(-r * 0.58, -r * 0.34, r * 1.16, r * 0.78);
    g.fillRect(-r * 0.24, -r * 0.52, r * 0.48, r * 0.24);
    g.fillStyle = "#d63031";
    g.beginPath(); g.arc(0, r * 0.05, r * 0.24, 0, Math.PI * 2); g.fill();
    g.restore();
  }
}
const MINI: WatchingCamera[] = [];
