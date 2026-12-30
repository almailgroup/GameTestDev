import * as THREE from "three";
import type { FirstSight } from "../engine/core/firstSight";
import { FALL, landing, WAY } from "./flight";
import type { Opening } from "./opening";

const _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _m = new THREE.Matrix4(), _d = new THREE.Vector3(), _up = new THREE.Vector3();

/**
 * The end of the opening, from the game's side: what the camera will see on its way down is made ready behind the Earth,
 * then it comes down out of the cloud over where you stand, and round behind you as it lands.
 */
export class Arrival {
  /** where on the way down the camera's held while things are made ready, s; null: by the opening's clock */
  private held: number | null = null;
  private going = false;
  private waits = false;
  private done = false;
  /** the camera's on its way down (or trying the way out): the game has no hold of it */
  get aloft(): boolean { return this.held !== null || this.going; }
  /** the opening isn't over: the controls do nothing yet */
  get busy(): boolean { return !this.done; }
  /** nothing of the game can be seen, nor needs to be drawn */
  get hidden(): boolean { return (this.going || this.waits) && this.opening.covers; }
  /** all ready, and the player still choosing how to play: the game stands still */
  get waiting(): boolean { return this.waits; }

  constructor(private readonly opening: Opening, private readonly sight: FirstSight, private readonly stage: HTMLElement, private readonly calm = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches) {
    stage.classList.add("arriving");
  }

  /** the game runs: make it all ready to be seen, then go down to it */
  async begin(): Promise<void> {
    await this.sight.settled();
    if (this.opening.earthly && !this.calm) {
      // (from the ground up, what's seen from each height: the last one's where it comes in)
      for (const t of [WAY * 0.86, FALL + 0.6, FALL]) { this.held = t; await this.sight.settled(1500); }
      await this.chosen();
      this.held = null;
      this.going = true;
      await this.opening.fall(() => { this.going = false; });
    } else { await this.chosen(); await this.opening.fade(); }
    this.going = false;
    this.done = true;
    this.stage.classList.remove("arriving");
  }

  private async chosen(): Promise<void> {
    if (!this.opening.gate) return;
    this.waits = true;
    this.opening.status.textContent = "Ready";
    this.opening.el.classList.add("ready");
    await this.opening.gate;
    this.waits = false;
  }

  /** the camera as it is on the way down, given where it'll be when it's landed (as the game has just set it); `at`: the player */
  pose(camera: THREE.PerspectiveCamera, at: THREE.Vector3, tall: number): void {
    if (!this.aloft) return;
    const own = camera.position, look = _p.set(at.x, at.y + tall * 0.85, at.z);
    _d.subVectors(own, look);
    const far = Math.max(0.1, _d.length()), up0 = Math.asin(THREE.MathUtils.clamp(_d.y / far, -1, 1)), turn0 = Math.atan2(_d.x, _d.z);
    const l = landing(this.held ?? Math.max(FALL - 1, this.opening.t), up0), turn = turn0 * l.turned, off = far + l.off, ce = Math.cos(l.up);
    _d.set(Math.sin(turn) * ce, Math.sin(l.up), Math.cos(turn) * ce);
    // (straight down, the top of the picture's where it's turned to)
    _up.set(-Math.sin(turn) * Math.sin(l.up), ce, -Math.cos(turn) * Math.sin(l.up));
    _q.setFromRotationMatrix(_m.lookAt(_d, new THREE.Vector3(), _up));
    look.addScaledVector(_d, off);
    camera.position.lerpVectors(look, own, l.there);
    camera.quaternion.copy(_q.slerp(camera.quaternion, l.there));
  }
}
