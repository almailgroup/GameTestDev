import * as THREE from "three";
import type { Controls, Input } from "../../engine/core/Input";
import type { KuwaitMap } from "./KuwaitMap";

/**
 * Hover mode: a free camera to fly over the map at any height, while your character waits where
 * it is. O (or Y on the map screen) starts and ends it.
 *
 * - Keyboard: WASD flies, Space or E rises, C or Q sinks, Shift is faster, the mouse looks (drag, or
 *   mouse look), the scroll wheel sets the speed, Enter lands you below the camera.
 * - Controller: the left stick flies, the right stick looks, RT rises, LT sinks, LS (pressed) is
 *   faster, A lands you below the camera, B ends it.
 */
export class HoverCam {
  active = false;
  readonly pos = new THREE.Vector3();
  yaw = 0;
  pitch = -0.35;
  /** cruising speed, m/s (the wheel changes it) */
  speed = 40;
  private vel = new THREE.Vector3();

  /** the map it flies over (the area you're in) */
  constructor(public map: KuwaitMap) {}

  /** start from where the camera is now, looking the way it looks */
  start(camera: THREE.Camera): void {
    this.active = true;
    this.pos.copy(camera.position);
    const d = camera.getWorldDirection(new THREE.Vector3());
    this.yaw = Math.atan2(d.x, d.z);
    this.pitch = Math.asin(THREE.MathUtils.clamp(d.y, -1, 1));
    // lift up off the ground a little, so the start shows the map
    this.pos.y = Math.max(this.pos.y, this.map.heightAt(this.pos.x, this.pos.z) + 25);
    this.vel.set(0, 0, 0);
  }

  stop(): void { this.active = false; }

  /** fly for a frame (the controls are the frame's own, already read) */
  update(dt: number, ctl: Controls, input: Input): void {
    this.yaw -= ctl.lookX;
    this.pitch = THREE.MathUtils.clamp(this.pitch - ctl.lookY, -1.5, 1.2);
    const quicker = (input.padTapped("RB") ? 1 : 0) - (input.padTapped("LB") ? 1 : 0);
    if (quicker) this.speed = THREE.MathUtils.clamp(this.speed * (quicker > 0 ? 1.6 : 1 / 1.6), 5, 400);
    if (ctl.zoom) this.speed = THREE.MathUtils.clamp(this.speed * Math.exp(-ctl.zoom * 0.25), 5, 400);
    const fast = input.keyHeld("ShiftLeft") || input.keyHeld("ShiftRight") || input.padHeld("LS") ? 4 : 1;
    const up = (input.keyHeld("Space") || input.keyHeld("KeyE") ? 1 : 0) - (input.keyHeld("KeyC") || input.keyHeld("KeyQ") ? 1 : 0)
      + input.padValue("RT") - input.padValue("LT");
    // flat forward and right, so W keeps your height and only rising or sinking changes it
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const want = new THREE.Vector3(fx * ctl.moveY - fz * ctl.moveX, THREE.MathUtils.clamp(up, -1, 1), fz * ctl.moveY + fx * ctl.moveX)
      .multiplyScalar(this.speed * fast);
    // higher up, the same push covers more ground (the map looks the same speed going by)
    const lift = 1 + Math.max(0, this.pos.y - 30) / 120;
    want.x *= lift; want.z *= lift;
    // ease into and out of the motion
    this.vel.lerp(want, 1 - Math.exp(-dt * 4));
    this.pos.addScaledVector(this.vel, dt);
    const m = this.map.info;
    this.pos.x = THREE.MathUtils.clamp(this.pos.x, m.x0, m.x0 + this.map.size);
    this.pos.z = THREE.MathUtils.clamp(this.pos.z, m.z0, m.z0 + this.map.size);
    const ground = Math.max(this.map.heightAt(this.pos.x, this.pos.z), m.sea);
    this.pos.y = THREE.MathUtils.clamp(this.pos.y, ground + 1.5, 2500);
  }

  /** put the camera where the hover camera is */
  apply(camera: THREE.PerspectiveCamera): void {
    camera.position.copy(this.pos);
    const cp = Math.cos(this.pitch);
    camera.lookAt(this.pos.x + Math.sin(this.yaw) * cp, this.pos.y + Math.sin(this.pitch), this.pos.z + Math.cos(this.yaw) * cp);
  }

  /** where you'd land if you came down here: on Kuwait's dry land, or null */
  landing(): THREE.Vector3 | null {
    const { x, z } = this.pos;
    if (this.map.coastAt(x, z) < 6 || this.map.abroadAt(x, z)) return null;
    return new THREE.Vector3(x, this.map.heightAt(x, z) + 0.02, z);
  }
}
