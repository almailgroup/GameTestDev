import * as THREE from "three";
import type { Input } from "../../engine/core/Input";
import { options } from "../../engine/core/options";
import type { CarScreen, Dash } from "../ui/CarScreen";
import type { Drive } from "./Drive";

const V = new THREE.Vector3(), D: Dash = { x: 0, y: 0, perMetre: 0 };

/** Where the middle of the dash is on the picture, from the driver's seat (null: not from there, or behind you). */
export function dashOnPicture(drive: Pick<Drive, "dashAt">, camera: THREE.PerspectiveCamera, w: number, h: number): Dash | null {
  if (!drive.dashAt(V)) return null;
  V.applyMatrix4(camera.matrixWorldInverse);
  const far = -V.z;
  if (far < 0.15) return null;
  D.perMetre = h / (2 * Math.tan(camera.fov * Math.PI / 360) * far);
  D.x = w / 2 + V.x * D.perMetre; D.y = h / 2 - V.y * D.perMetre;
  return D;
}

/** Each frame, once the camera's placed: the car's screen (U, up on the D-pad, or a phone's button brings it up). */
export function runCarScreen(screen: CarScreen, drive: Drive, camera: THREE.PerspectiveCamera, input: Input, going: boolean, phone: boolean): void {
  const on = options.get("gameplay.carScreen"), driving = drive.driving;
  if (driving && going && on && (input.tapped("KeyU") || input.padTapped("Up"))) screen.toggle();
  screen.volume(options.get("sound.on") ? options.get("sound.volume") : 0);
  screen.update({ driving, going, on, phone, dash: driving && going ? dashOnPicture(drive, camera, window.innerWidth, window.innerHeight) : null });
}
