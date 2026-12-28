import * as THREE from "three";
import { ENV } from "../env/shared";

/**
 * What the cars mirror: the sky as it is now (its blue overhead, the haze at the horizon, the low
 * sun's glow in it), a line of town along the horizon, the road below; and at night the city's glow,
 * lit windows and a street's lamps going by overhead. One small picture all round, drawn by the
 * graphics card itself and softened for duller surfaces by three.js (its PMREM), shared by the cars
 * close by, the traffic, the parked cars and their wheels: a car looks the same whichever of them
 * draws it. It's drawn again only when the sky has changed enough to see, and never more often than
 * every couple of seconds.
 */

/** the picture's side, dots: a computer's and a phone's */
const SIDE = { desktop: 128, phone: 64 } as const;
/** the least time between two drawings, s */
const EVERY = 2.5;

export const CAR_ENV = {
  horizon: { value: new THREE.Color("#c9d3dc") },
  ground: { value: new THREE.Color("#6a5f4e") },
};

let target: THREE.WebGLCubeRenderTarget | null = null, camera: THREE.CubeCamera | null = null, scene: THREE.Scene | null = null;

/** The picture the cars' materials mirror (the same one always; empty until it's first drawn). */
export function carEnvMap(): THREE.CubeTexture {
  target ??= new THREE.WebGLCubeRenderTarget(SIDE.desktop, { type: THREE.HalfFloatType, generateMipmaps: false, depthBuffer: false });
  return target.texture as THREE.CubeTexture;
}

const LOOK = {
  uZenith: { value: new THREE.Color() }, uHorizon: CAR_ENV.horizon, uGround: CAR_ENV.ground,
  uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() }, uNight: { value: 0 },
};

function make(): THREE.Scene {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthTest: false, depthWrite: false, toneMapped: false, uniforms: LOOK,
    vertexShader: "varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: /* glsl */ `
      varying vec3 vD;
      uniform vec3 uZenith, uHorizon, uGround, uSun, uSunCol; uniform float uNight;
      float hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
      void main() {
        vec3 d = normalize(vD);
        float day = 1.0 - uNight;
        // the sky
        vec3 c = mix(uHorizon, uZenith, pow(clamp(d.y, 0.0, 1.0), 0.5));
        float s = max(0.0, dot(d, uSun));
        c += uSunCol * (0.32 * pow(s, 10.0) + 1.1 * pow(s, 90.0)) * day;
        c += vec3(0.05, 0.032, 0.016) * uNight * exp(-max(d.y, 0.0) * 5.0);
        // the town along the horizon: house fronts of all heights, those the sun's behind you for the brighter
        float way = atan(d.x, d.z) * 5.7296, at = floor(way), h = hash(at), h2 = hash(at + 40.0);
        float top = 0.05 + 0.17 * h * h2 + (h > 0.8 ? 0.06 : 0.0);
        float edge = smoothstep(top + 0.012, top - 0.012, d.y);
        float faced = 0.55 + 0.45 * clamp(-dot(normalize(vec3(d.x, 0.0001, d.z)), uSun), -0.6, 1.0);
        vec3 front = mix(vec3(0.62, 0.55, 0.44), vec3(0.42, 0.40, 0.38), h2) * mix(0.75, 1.0, h) * faced;
        front *= 1.0 - 0.25 * step(0.5, fract(d.y * 60.0)) * step(0.35, fract(way * 4.0));
        front = front * day + vec3(1.0, 0.72, 0.4) * 0.16 * uNight * step(0.62, hash(floor(way * 4.0) + 17.0 * floor(d.y * 48.0)));
        c = mix(c, front, edge * 0.88);
        // the road and the pavements
        if (d.y < 0.0) {
          vec3 road = mix(uGround, uGround * 0.55, smoothstep(0.1, 0.45, -d.y)) * (0.35 + 0.65 * day);
          c = mix(c, road, smoothstep(0.0, 0.05, -d.y));
        }
        // a street's lamps, both sides, at night
        if (uNight > 0.02 && d.y > 0.05) {
          vec2 q = vec2(abs(d.x), d.z) / d.y;
          float along = fract(q.y / 2.4) - 0.5;
          float lamp = smoothstep(0.24, 0.1, length(vec2((q.x - 1.1) * 0.7, along * 2.4))) * smoothstep(9.0, 3.0, abs(q.y));
          c += vec3(1.0, 0.82, 0.58) * 3.4 * lamp * uNight;
        }
        gl_FragColor = vec4(c, 1.0);
      }`,
  })));
  return s;
}

const was = { zenith: new THREE.Color(-9, 0, 0), horizon: new THREE.Color(), sun: new THREE.Vector3(), night: 0, at: -Infinity };
const apart = (a: THREE.Color, b: THREE.Color): number => Math.max(Math.abs(a.r - b.r), Math.abs(a.g - b.g), Math.abs(a.b - b.b)) / (0.02 + Math.max(a.r, a.g, a.b, b.r, b.g, b.b));

/** Keep the mirrored sky with the world's (call once a frame, before it's drawn; `now` in seconds). Returns whether it was drawn again. */
export function drawCarSky(renderer: THREE.WebGLRenderer, phone: boolean, now = performance.now() / 1000): boolean {
  if (now - was.at < EVERY) return false;
  const sky = ENV.skyColor.value, night = ENV.night.value, hor = CAR_ENV.horizon.value;
  if (was.at > -Infinity && apart(sky, was.zenith) < 0.03 && apart(hor, was.horizon) < 0.03 && Math.abs(night - was.night) < 0.02 && was.sun.dot(ENV.lightDir.value) > 0.9985) return false;
  was.at = now;
  was.zenith.copy(sky); was.horizon.copy(hor); was.night = night; was.sun.copy(ENV.lightDir.value);
  const map = carEnvMap();
  if (!camera) {
    if (phone) target!.setSize(SIDE.phone, SIDE.phone);
    scene = make();
    camera = new THREE.CubeCamera(0.1, 10, target!);
  }
  LOOK.uZenith.value.copy(sky);
  LOOK.uNight.value = night;
  LOOK.uSun.value.copy(ENV.lightDir.value);
  LOOK.uSunCol.value.copy(ENV.lightCol.value);
  camera.update(renderer, scene!);
  map.needsPMREMUpdate = true;
  return true;
}

/** Keep the reflected sky's horizon and ground with the world's haze (call once a frame with the fog's colour). */
export function syncCarSky(fog: THREE.Color | null | undefined): void {
  if (!fog) return;
  CAR_ENV.horizon.value.copy(fog);
  CAR_ENV.ground.value.copy(fog).multiply(GROUND_TINT);
}
const GROUND_TINT = new THREE.Color(0.4, 0.36, 0.3);

/** the traffic's glass is worked out, not looked through: how much of what's behind it comes through, as bright as it looks close by */
