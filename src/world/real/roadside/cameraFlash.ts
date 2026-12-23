/**
 * A speed camera's flash as it's seen: a glare on its lens and flash lamp (a card turned to the eye, added
 * to what's behind it), two at most at once, and nothing drawn between flashes. What it lights is
 * speedCameras.ts's business (a light the scene has already).
 */
import * as THREE from "three";
import type { V3 } from "./signMesh";

/** how long a flash lasts, s; the second one's start (two in all: well under what's safe for eyes a flicker upsets) */
export const FLASH_FOR = 0.42, SECOND = 0.13;

/** how bright `t` seconds after it's set off, 0 … 1: two sharp flashes; or (`gentle`) one low glow that comes up and fades */
export function flashAt(t: number, gentle: boolean): number {
  if (t < 0 || t >= FLASH_FOR) return 0;
  if (gentle) return 0.16 * Math.sin(Math.PI * t / FLASH_FOR) ** 2;
  const one = (u: number) => (u < 0 ? 0 : u < 0.02 ? 1 : Math.exp(-(u - 0.02) / 0.026));
  return Math.min(1, Math.max(0.8 * one(t), one(t - SECOND)));
}

interface Lit { mesh: THREE.Mesh; at: THREE.Vector3; way: THREE.Vector3; t: number; gentle: boolean; on: { value: number } }

export class CameraFlashes {
  private readonly all: Lit[] = [];
  private readonly geometry = new THREE.PlaneGeometry(2, 2);

  constructor(scene: THREE.Scene) {
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 30);
    for (let i = 0; i < 2; i++) {
      const on = { value: 0 };
      const mat = new THREE.ShaderMaterial({
        uniforms: { uOn: on, uWay: { value: new THREE.Vector3(0, 0, 1) } },
        vertexShader: /* glsl */ `
          uniform vec3 uWay; uniform float uOn; varying vec2 vP; varying float vK;
          void main() {
            vec3 at = modelMatrix[3].xyz, to = cameraPosition - at; float d = length(to); to /= d;
            vK = uOn * smoothstep(-0.05, 0.5, dot(uWay, to));
            // (as big again far off as a bright light looks; in front of the camera's own head)
            vec4 v = viewMatrix * vec4(at + to * 0.3, 1.0);
            v.xy += position.xy * (0.9 + d * 0.045) * (0.6 + 0.4 * uOn);
            vP = position.xy;
            gl_Position = projectionMatrix * v;
          }`,
        fragmentShader: /* glsl */ `
          varying vec2 vP; varying float vK;
          void main() {
            float r = length(vP), a = 0.0;
            a += exp(-r * r * 90.0) * 2.4 + exp(-r * r * 9.0) * 0.32;
            a += exp(-abs(vP.y) * 46.0) * exp(-abs(vP.x) * 3.4) * 0.6 + exp(-abs(vP.x) * 60.0) * exp(-abs(vP.y) * 6.0) * 0.35;
            a *= vK * (1.0 - smoothstep(0.75, 1.0, r));
            gl_FragColor = vec4(vec3(0.86, 0.93, 1.0) * a, 1.0);
          }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
      });
      const mesh = new THREE.Mesh(this.geometry, mat);
      mesh.name = "speed camera flash";
      mesh.renderOrder = 40;
      mesh.raycast = () => {};
      // (drawn dark for the first frames: its shader's made while the world is, not at the first flash)
      const l: Lit = { mesh, at: mesh.position, way: mat.uniforms.uWay!.value as THREE.Vector3, t: -1, gentle: false, on };
      scene.add(mesh);
      this.all.push(l);
    }
  }

  private warm = 4;

  /** set one off at `at`, facing (dx, dz) */
  fire(at: V3, dx: number, dz: number, gentle: boolean): void {
    const l = this.all.find(q => q.t < 0) ?? this.all.reduce((a, b) => (a.t > b.t ? a : b));
    l.at.set(at[0], at[1], at[2]);
    l.way.set(dx, 0, dz);
    l.t = 0;
    l.gentle = gentle;
  }

  /** once a frame; how bright the brightest is (0: none) */
  update(dt: number): number {
    let most = 0;
    if (this.warm > 0) this.warm--;
    for (const l of this.all) {
      if (l.t < 0) { l.mesh.visible = this.warm > 0; continue; }
      const k = flashAt(l.t, l.gentle);
      l.on.value = k;
      l.mesh.visible = true;
      most = Math.max(most, k);
      l.t += dt;
      // (seen once at least, however slow the frames are)
      if (l.t >= FLASH_FOR) { l.t = -1; }
    }
    return most;
  }
}
