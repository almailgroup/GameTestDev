import * as THREE from "three";
import { SKY } from "../kuwait/water";
import { CLOUD_QUALITY, Clouds, COVER_GLSL, type CloudQuality } from "./Clouds";
import { makeCloudNoise, makeWeatherMap } from "./noise";
import { FOG, onScreen } from "./fog3d";
import "./lightLoop";
import { isMainView, mainViewSize } from "../../engine/core/pipeline";
import { ENV } from "./shared";
import { shadowsOf } from "./shadowPass";
import { SKY_GLSL, skyColour, sunThrough, type Air } from "./sky";

export type WeatherName = "clear" | "few" | "partly" | "cloudy" | "overcast" | "winter" | "storm" | "mist" | "haze" | "toz";

/** What a kind of weather is made of (numbers blend from one weather to the next). */
interface Weather {
  /** how much of the sky is cloud, 0 … 1 */
  cover: number;
  /** the cloud layer: its base, m; its thickness, m; density; wispiness (0 heaped … 1 thin and combed) */
  base: number; thick: number; density: number; wisp: number;
  /** which way the clouds travel (x east, z south), and how fast, m/s */
  windX: number; windZ: number; wind: number;
  /** dust and haze in the air (see sky.ts) */
  mie: number;
  /** how far you can see, against a clear day */
  vis: number;
  /** how high the haze reaches: its density falls by e every this many metres up */
  hazeH: number;
  /** how much the sun's dimmed, 0 … 1 */
  mute: number;
  /** how dark the clouds' undersides, 0 … 1 */
  under: number;
  /** wet ground 0 … 1; blowing dust 0 … 1 */
  wet: number; dust: number;
  /** how dark a cloud's shadow on the ground, 0 … 1 */
  shadow: number;
  /** rain falling, thunder and lightning, and fog lying on the ground, 0 … 1 each */
  rain: number; storm: number; mist: number;
}

const S = Math.SQRT1_2;
/** (what most of it shares) */
const FAIR: Weather = { cover: 0.07, base: 5200, thick: 520, density: 0.3, wisp: 1, windX: S, windZ: S, wind: 16, mie: 3.2, vis: 1, hazeH: 650, mute: 0, under: 0.1, wet: 0, dust: 0, shadow: 0.3, rain: 0, storm: 0, mist: 0 };
/**
 * Kuwait's weather, from the clearest to the thickest:
 * - clear: the arid summer: almost no cloud, thin high wisps, a pale dusty horizon;
 * - few, partly, cloudy: heaps of fair-weather cloud, more and more of them, their shadows going over the ground;
 * - overcast: a grey lid from edge to edge, soft flat light, dry;
 * - winter: a cool winter rain front: thick low cloud travelling north-west, wet roads, steady rain;
 * - storm: a thunderstorm: dark towering cloud, driving rain, lightning;
 * - mist: a winter morning's fog: white, near and still;
 * - haze: dust hanging in the air: a pale sun, the far side of town gone;
 * - toz: a dust storm: fast amber-brown cloud, thick low-lying dust, a muted sun, dust blowing over the roads.
 */
export const WEATHER: Record<WeatherName, Weather> = {
  clear: FAIR,
  few: { ...FAIR, cover: 0.2, base: 1500, thick: 620, density: 0.8, wisp: 0.6, wind: 9, mie: 2.2, vis: 1.15, under: 0.18, shadow: 0.4 },
  partly: { ...FAIR, cover: 0.36, base: 1300, thick: 850, density: 0.95, wisp: 0.4, wind: 10, mie: 1.9, vis: 1.15, under: 0.28, mute: 0.05, shadow: 0.5 },
  cloudy: { ...FAIR, cover: 0.54, base: 1100, thick: 900, density: 1, wisp: 0.2, wind: 11, mie: 1.8, vis: 1, under: 0.4, mute: 0.25, shadow: 0.5 },
  overcast: { ...FAIR, cover: 0.82, base: 900, thick: 700, density: 1, wisp: 0, wind: 8, mie: 1.8, vis: 0.7, hazeH: 480, under: 0.42, mute: 0.62, shadow: 0.3 },
  winter: { ...FAIR, cover: 0.72, base: 620, thick: 900, density: 1, wisp: 0, windX: -S, windZ: -S, wind: 11, mie: 1.4, vis: 0.8, hazeH: 420, mute: 0.5, under: 0.55, wet: 0.85, shadow: 0.5, rain: 0.5 },
  storm: { ...FAIR, cover: 0.86, base: 560, thick: 1500, density: 1, wisp: 0, windX: -S, windZ: -S, wind: 20, mie: 1.6, vis: 0.42, hazeH: 420, mute: 0.8, under: 0.85, wet: 1, shadow: 0.25, rain: 1, storm: 1 },
  mist: { ...FAIR, cover: 0.3, base: 900, thick: 400, density: 0.6, wisp: 0.4, wind: 2, mie: 5, vis: 0.045, hazeH: 90, mute: 0.45, under: 0.15, wet: 0.3, shadow: 0.1, mist: 1 },
  haze: { ...FAIR, cover: 0.1, wind: 9, mie: 7, vis: 0.32, hazeH: 420, mute: 0.3, dust: 0.3, shadow: 0.2 },
  toz: { ...FAIR, cover: 0.9, base: 160, thick: 620, density: 0.55, wisp: 0.25, wind: 34, mie: 13, vis: 0.13, hazeH: 240, mute: 0.72, under: 0.2, dust: 1, shadow: 0.25 },
};
export const WEATHER_NAMES: Record<WeatherName, string> = {
  clear: "Clear summer", few: "A few clouds", partly: "Partly cloudy", cloudy: "Cloudy", overcast: "Overcast",
  winter: "Winter rain", storm: "Thunderstorm", mist: "Fog", haze: "Dusty haze", toz: "Dust storm (toz)",
};
/** Weather to dress warmly in: nobody's in the shade of a wall from the sun, windows are up. */
export const isCool = (w: WeatherName): boolean => w === "winter" || w === "storm" || w === "overcast" || w === "mist";

/** Kuwait's latitude */
const LAT = 29.3 * Math.PI / 180;
const SHADOW = 45;
/** the sky's north pole (x east, z south) */
const POLE = new THREE.Vector3(0, Math.sin(LAT), -Math.cos(LAT));
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const AMBER = new THREE.Color(0.80, 0.56, 0.30), DUST_TINT = new THREE.Color(1.0, 0.72, 0.42), WHITE = new THREE.Color(1, 1, 1);

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = p.xyww;
  }`;

/** how big the moon's drawn: this many degrees from its middle to its edge (a real one's a quarter: a big moon reads as the eye remembers it) */
const MOON_SIZE = 1.25;

const SKY_FRAG = /* glsl */ `
  #define MOON_SIN ${Math.sin(MOON_SIZE * Math.PI / 180).toFixed(6)}
  uniform vec3 uSunDir, uMoonDir, uFogCol, uSkyAmb, uNightCol, uSunDisc, uGlow, uCityDir, uFlatCol, uCamPos, uFogSun, uFogSunDir;
  uniform float uSunE, uMoonE, uStars, uHazeK, uHazeMix, uTime, uCloudMix, uMoonUp, uMoonSee;
  uniform vec3 uMoonX, uMoonY, uMoonCol;
  uniform sampler2D uMoonTex;
  uniform sampler2D uClouds, uWeatherTex;
  uniform vec4 uCloudMap, uSlab;
  uniform vec2 uRes;
  uniform float uMeet;
  varying vec3 vDir;
  ${SKY_GLSL}
  ${COVER_GLSL}
  float hash31(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  void main() {
    vec3 d = normalize(vDir);
    vec3 dd = normalize(vec3(d.x, max(d.y, 0.0), d.z));
    // the air, lit by the sun and (faintly) by the moon, and by its own glow
    vec3 c = vec3(0.0);
    if (uSunE > 0.0) c += skyScatter(dd, uSunDir, uSunE);
    if (uMoonE > 0.0) c += skyScatter(dd, uMoonDir, uMoonE) * vec3(0.8, 0.88, 1.0);
    c += uSkyAmb * (0.45 + 0.55 * dd.y) + uNightCol * (1.0 - 0.45 * dd.y);
    // the moon's face: its near side, turned as the sky turns it, lit from where the sun really is
    float mm = dot(d, uMoonDir), face = 0.0;
    vec2 mq = vec2(dot(d, uMoonX), dot(d, uMoonY)) / MOON_SIN;
    float mr = dot(mq, mq);
    vec3 moonLit = vec3(0.0);
    if (uMoonSee > 0.001 && mm > 0.0 && mr < 1.0) {
      vec3 t = texture2D(uMoonTex, mq * 0.4925 + 0.5).rgb;
      vec2 s = mq + (t.gb - 0.5) * 1.6;
      vec3 n = normalize(uMoonX * s.x + uMoonY * s.y - uMoonDir * sqrt(1.0 - mr));
      face = (1.0 - smoothstep(0.96, 1.0, mr)) * uMoonSee;
      moonLit = uMoonCol * (t.r * (0.012 + smoothstep(-0.02, 0.5, dot(n, uSunDir))));
    }
    // stars, on clear nights: few, as over a lit-up city and its dust
    if (uStars > 0.01 && d.y > 0.0) {
      vec3 sp = d * 190.0, cell = floor(sp);
      float h = hash31(cell);
      vec3 off = vec3(hash31(cell + 7.1), hash31(cell + 13.7), hash31(cell + 29.3)) - 0.5;
      float m = smoothstep(0.16, 0.0, length(fract(sp) - 0.5 - off * 0.6));
      float tw = 0.75 + 0.25 * sin(uTime * (2.0 + h * 4.0) + h * 90.0);
      c += vec3(0.9, 0.95, 1.0) * step(0.972, h) * m * tw * (0.6 + 2.4 * fract(h * 57.0)) * uStars * smoothstep(0.02, 0.3, d.y) * (1.0 - face);
    }
    // the horizon's dust haze: the sky sinks into the fog's own colour, so far ground fades into it
    float hb = exp(-max(d.y, 0.0) * uHazeK);
    // (glowing towards the sun as the haze over the ground does: see fog3d.ts)
    float fm = max(dot(d, uFogSunDir), 0.0), f2 = fm * fm, f4 = f2 * f2;
    c = mix(c, uFogCol + uFogSun * (0.3 * f2 + 0.7 * f4 * f4), hb * uHazeMix);
    // (from high up the haze below runs right to the horizon: the two are the same there)
    if (uMeet > 0.0) c = mix(c, uFogCol + uFogSun * (0.3 * f2 + 0.7 * f4 * f4), uMeet * exp(-max(d.y, 0.0) * 22.0));
    // the lights of the city on the low sky at night
    c += uGlow * exp(-max(d.y, 0.0) * 7.0) * (0.45 + 0.55 * max(0.0, dot(normalize(d.xz + 1e-5), uCityDir.xz)) * uCityDir.y + 0.55 * (1.0 - uCityDir.y));
    // the sun's and the moon's discs
    float veil = 1.0 - 0.8 * hb * uHazeMix;
    float mu = dot(d, uSunDir);
    c += uSunDisc * (smoothstep(0.99962, 0.99988, mu) + pow(max(mu, 0.0), 420.0) * 0.06) * veil;
    c += (moonLit * face + uMoonCol * uMoonUp * pow(max(mm, 0.0), 900.0) * 0.1) * veil;
    // the clouds: the picture marched for the game's camera, or (for any other eye) a flat layer
    vec4 cl = vec4(0.0);
    if (uCloudMix > 0.5) cl = texture2D(uClouds, gl_FragCoord.xy / uRes);
    else if (d.y > 0.02) {
      float t = (uSlab.x + uSlab.y * 0.4 - uCamPos.y) / d.y;
      vec2 xz = uCamPos.xz + d.xz * t;
      float a = cloudCover(xz) * smoothstep(0.3, 0.7, texture2D(uWeatherTex, xz / 1700.0).r + 0.25 * uCloudMap.w) * uSlab.z;
      a *= exp(-pow(t / 16000.0, 2.0));
      cl = vec4(uFlatCol * a, a);
    }
    // (and the clouds are lost in it there)
    if (uMeet > 0.0) cl *= 1.0 - uMeet * exp(-max(d.y, 0.0) * 45.0);
    c = c * (1.0 - cl.a) + cl.rgb;
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/** The moon's near side (R how bright, G and B its slopes: baked from a globe of it; plain grey till it's come, and in the tests). */
function moonFace(): THREE.Texture {
  const grey = new THREE.DataTexture(new Uint8Array([150, 128, 128, 255]), 1, 1);
  grey.needsUpdate = true;
  if (typeof document === "undefined") return grey;
  const t = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}assets/sky/moon.webp`);
  t.anisotropy = 4;
  return t;
}

/**
 * The sky, the light and the weather, all from one number: `timeOfDay`, 0 … 24 hours.
 * It turns the sun and the moon, colours the sky by how their light scatters in the air, tints the
 * clouds, lights the world (sun by day, moon by night), sets the haze, and tells every material how
 * much night there is (`ENV.night`), so lamps, signs, windows and headlights come on at dusk and go
 * off at dawn.
 */
export class Environment {
  /** the hour, 0 … 24 */
  timeOfDay = 13.5;
  /** how many real minutes a whole day takes (0: time stands still) */
  dayMinutes = 48;
  weather: WeatherName = "clear";
  /** the weather as it is this moment (it eases from one kind to the next) */
  readonly now: Weather = { ...WEATHER.clear };
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  readonly clouds: Clouds;
  /** flying a plane they stay as they are, over them and in them (the far ground lays them over the land: real/far/FarGround.ts) */
  overClouds = false;
  /** 0 … 1: seen from so high that the land's haze meets the sky at the horizon */
  set meet(k: number) { this.uniforms.uMeet.value = k; }
  /** the picture of them the camera's sky is drawn with (null: none) */
  get cloudPicture(): THREE.Texture | null { return this.uniforms.uClouds.value as THREE.Texture | null; }
  /** how low they begin, m */
  get cloudBase(): number { return this.now.base; }
  readonly sky: THREE.Mesh;
  /** where the sun and the moon stand */
  readonly sunDir = new THREE.Vector3(0, 1, 0);
  readonly moonDir = new THREE.Vector3(0, -1, 0);
  /** a flash of lightning, 1 … 0, and called as one strikes, so far off (m) */
  flash = 0;
  onLightning: ((far: number) => void) | null = null;
  /** lightning only glows (the player's setting) */
  gentle = false;
  private strike = 6;
  /** 0 by day … 1 at night */
  night = 0;
  /** the haze on (it eases out and in): off, only the drawn world's far edge fades */
  fogOn = true;
  /** the haze's heights against the real world's (the small map's are lower) */
  hazeScale = 1;
  /** the middle of the city, whose lights glow on the night sky; within the first of these (m) it's all round you, by the second it's off on the horizon */
  readonly city = new THREE.Vector3(14950, 0, 100);
  readonly cityReach: [number, number] = [900, 2600];
  /** how bright the city's glow on the night sky and in its haze */
  cityGlow = 1;
  private readonly air: Air = { rayleigh: 1, mie: 3, mieTint: new THREE.Color(1, 1, 1), g: 0.76 };
  private readonly fog: THREE.FogExp2;
  private readonly uniforms;
  private readonly lightDir = new THREE.Vector3();
  private readonly wind = new THREE.Vector3();
  private readonly c1 = new THREE.Color();
  private readonly c2 = new THREE.Color();
  private readonly zenith = new THREE.Color();
  private readonly horizon = new THREE.Color();
  private readonly through = new THREE.Color();
  private readonly size = new THREE.Vector2();
  private readonly toward = new THREE.Color();
  private readonly fogLight = new THREE.Color();
  /** how much of the haze there is, 0 … 1 (eases to `fogOn`) */
  private fogK = 1;
  private fogStarted = false;

  constructor(scene: THREE.Scene, private readonly renderer: THREE.WebGLRenderer, private readonly camera: THREE.PerspectiveCamera, quality?: CloudQuality) {
    ENV.weatherTex.value = makeWeatherMap();
    // (a software renderer gets the cheapest clouds)
    const gl = renderer.getContext(), info = gl.getExtension("WEBGL_debug_renderer_info");
    const soft = /swiftshader|llvmpipe|software/i.test(String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : ""));
    this.clouds = new Clouds((ENV.cloudNoise.value = makeCloudNoise()), quality ?? (soft ? CLOUD_QUALITY.low : CLOUD_QUALITY.medium));

    this.fog = new THREE.FogExp2(0xc9d8e6, 0.0005);
    scene.fog = this.fog;
    scene.background = this.fog.color;
    this.hemi = new THREE.HemisphereLight("#e8f1ff", "#a08f70", 1.1);
    this.sun = new THREE.DirectionalLight("#fff4e0", 2.5);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const s = this.sun.shadow.camera;
    s.left = -SHADOW; s.right = SHADOW; s.top = SHADOW; s.bottom = -SHADOW; s.near = 1; s.far = 320;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.03;
    scene.add(this.hemi, this.sun, this.sun.target);
    shadowsOf(scene, this.sun);

    this.uniforms = {
      uSunDir: { value: this.sunDir }, uMoonDir: { value: this.moonDir }, uFogCol: { value: this.fog.color },
      uSkyAmb: { value: new THREE.Color() }, uNightCol: { value: new THREE.Color() }, uSunDisc: { value: new THREE.Color() },
      uGlow: { value: new THREE.Color() }, uCityDir: { value: new THREE.Vector3(1, 0, 0) }, uFlatCol: { value: new THREE.Color() },
      uCamPos: { value: new THREE.Vector3() },
      uSunE: { value: 22 }, uMoonE: { value: 0 }, uStars: { value: 0 }, uHazeK: { value: 9 }, uHazeMix: { value: 1 }, uTime: ENV.time,
      uCloudMix: { value: 0 }, uMoonUp: { value: 0 }, uMoonSee: { value: 0 }, uMoonTex: { value: moonFace() },
      uMoonX: { value: new THREE.Vector3(1, 0, 0) }, uMoonY: { value: new THREE.Vector3(0, 1, 0) }, uMoonCol: { value: new THREE.Color(1, 1, 1) },
      uClouds: { value: null as THREE.Texture | null }, uWeatherTex: ENV.weatherTex, uCloudMap: ENV.cloudMap, uSlab: this.clouds.uniforms.uSlab,
      uRes: { value: new THREE.Vector2(1, 1) }, uMeet: { value: 0 },
      uFogSun: { value: new THREE.Color() }, uFogSunDir: FOG.fogSunDir,
      uAir: { value: new THREE.Vector4(1, 3, 0.76, 0) }, uMieTint: { value: this.air.mieTint },
    };
    const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: this.uniforms, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat);
    this.sky.scale.setScalar(8000);
    this.sky.frustumCulled = false;
    // last of everything solid: only where nothing stands in front of it (first, it filled every pixel, and most of that was painted over)
    this.sky.renderOrder = 50;
    this.sky.name = "sky";
    // the marched clouds are the game camera's view: any other eye (the phone's lens) gets the flat layer
    this.sky.onBeforeRender = (_r, _s, cam) => {
      this.sky.position.copy(cam.position);
      this.sky.updateMatrixWorld();
      this.uniforms.uCloudMix.value = cam === this.camera && this.uniforms.uClouds.value && isMainView(renderer) ? 1 : 0;
      this.uniforms.uCamPos.value.copy(cam.position);
    };
    scene.add(this.sky);
  }

  /** The hour as a clock shows it. */
  get clock(): string {
    const m = Math.floor(this.timeOfDay * 60) % 1440;
    return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  }

  /** the sun's day: its tilt (degrees), the hour it's highest, and when it rises and sets. Near an equinox till it's told the date's (world/life/prayer.ts `TODAY`) */
  sunDay: { tilt: number; noon: number; rise: number; set: number } = { tilt: 2, noon: 11.85, rise: 5.78, set: 17.92 };

  /** where a light that circles the sky stands, `hours` after its high point */
  private circle(hours: number, tilt: number, out: THREE.Vector3): THREE.Vector3 {
    const h = hours / 24 * Math.PI * 2;
    // east is +x, south is +z
    return out.set(-Math.cos(tilt) * Math.sin(h), Math.sin(LAT) * Math.sin(tilt) + Math.cos(LAT) * Math.cos(tilt) * Math.cos(h),
      -(Math.cos(LAT) * Math.sin(tilt) - Math.sin(LAT) * Math.cos(tilt) * Math.cos(h))).normalize();
  }

  /** the sky's colour along a direction, from both lights */
  private skyAt(dy: number, toSun: number, sunE: number, moonE: number, out: THREE.Color): THREE.Color {
    const sy = this.sunDir.y, my = this.moonDir.y;
    skyColour(dy, toSun * Math.sqrt(Math.max(0, 1 - sy * sy)) * Math.sqrt(1 - dy * dy) + sy * dy, sy, sunE, this.air, out);
    skyColour(dy, my * dy, my, moonE, this.air, this.c2);
    return out.add(this.c2);
  }

  /**
   * Move time on and set everything by it. `focus`: where the sun's shadows are kept (the player);
   * `reach`: how far you can see through the haze on a clear day at the ground, m; `edge`: how far
   * the world's drawn (flat, round `edgeAt`, the eye unless said), m: it fades out before that, haze or none.
   */
  update(dt: number, focus: THREE.Vector3, reach: number, edge = Infinity, edgeAt?: { x: number; z: number }): void {
    if (this.dayMinutes > 0) this.timeOfDay = (this.timeOfDay + dt * 24 / (this.dayMinutes * 60)) % 24;
    this.timeOfDay = ((this.timeOfDay % 24) + 24) % 24;
    const w = this.now, to = WEATHER[this.weather], k = 1 - Math.exp(-dt / 5);
    for (const key of Object.keys(w) as (keyof Weather)[]) w[key] += (to[key] - w[key]) * k;
    const wl = Math.hypot(w.windX, w.windZ) || 1;

    // ---- the sun and the moon -------------------------------------------------------------------
    const { noon, tilt, rise, set } = this.sunDay;
    const sun = this.circle(this.timeOfDay - noon, tilt * Math.PI / 180, this.sunDir);
    const moon = this.circle(this.timeOfDay - noon + 12.9, -0.2, this.moonDir);
    const day = smooth(-0.1, 0.1, sun.y);
    this.night = 1 - smooth(-0.12, 0.12, sun.y);
    const moonUp = smooth(-0.05, 0.12, moon.y) * (1 - day);
    this.air.mie = w.mie;
    this.air.mieTint.copy(WHITE).lerp(DUST_TINT, w.dust);
    const sunE = 22 * smooth(-0.16, 0.02, sun.y) * (1 - 0.35 * w.mute), moonE = 0.2 * moonUp;

    // ---- the sky's colours -----------------------------------------------------------------------
    const u = this.uniforms;
    const twilight = smooth(-0.3, 0.15, sun.y);
    // the moods of the day: the golden hour (the sun low, the haze gold), and the dusk after it
    // (the sun just down: the sky deep blue going violet), less of both through dust or cloud
    const clearAir = (1 - 0.7 * w.dust) * (1 - 0.5 * w.cover);
    const gold = smooth(-0.01, 0.07, sun.y) * (1 - smooth(0.16, 0.42, sun.y)) * clearAir;
    const dusk = smooth(-0.24, -0.06, sun.y) * (1 - smooth(-0.05, 0.04, sun.y)) * clearAir;
    u.uSkyAmb.value.setRGB(0.022, 0.04, 0.085).multiplyScalar(twilight * (1 - 0.5 * w.mute))
      .add(this.c1.setRGB(0.026, 0.01, 0.05).multiplyScalar(dusk));
    u.uNightCol.value.setRGB(0.0035, 0.0055, 0.015).multiplyScalar(1 - day);
    const zen = this.skyAt(1, 0, sunE, moonE, this.zenith);
    zen.r += u.uSkyAmb.value.r + u.uNightCol.value.r * 0.55; zen.g += u.uSkyAmb.value.g + u.uNightCol.value.g * 0.55; zen.b += u.uSkyAmb.value.b + u.uNightCol.value.b * 0.55;
    // the horizon all round: a little towards the sun, a little away, mostly to the sides
    const hor = this.horizon.setRGB(0, 0, 0);
    for (const [toSun, share] of [[0.9, 0.2], [-0.9, 0.2], [0, 0.6]] as const) {
      this.skyAt(0.035, toSun, sunE, moonE, this.c1);
      hor.r += this.c1.r * share; hor.g += this.c1.g * share; hor.b += this.c1.b * share;
    }
    hor.r += u.uSkyAmb.value.r * 0.45 + u.uNightCol.value.r; hor.g += u.uSkyAmb.value.g * 0.45 + u.uNightCol.value.g; hor.b += u.uSkyAmb.value.b * 0.45 + u.uNightCol.value.b;
    // the haze is dust: paler and sandier than the air behind it
    const luma = 0.2126 * hor.r + 0.7152 * hor.g + 0.0722 * hor.b;
    const fog = this.fog.color.copy(hor).lerp(this.c1.setRGB(luma * 1.04, luma * 0.99, luma * 0.9), 0.4);
    // (a dust storm is amber all through; an overcast sky is grey)
    fog.lerp(this.c1.copy(AMBER).multiplyScalar(0.05 + 1.0 * day * (1 - 0.35 * w.mute)), w.dust * 0.92);
    // (the golden hour's haze: dusty gold over the Gulf; the dusk's: blue-violet)
    const fl = 0.2126 * fog.r + 0.7152 * fog.g + 0.0722 * fog.b;
    fog.lerp(this.c1.setRGB(fl * 1.14, fl * 0.97, fl * 0.74), gold * 0.32);
    // (how much of the day rain cloud lets down, and a thunderstorm's: the sky, the haze and the light on the ground go dark together)
    const gloom = 1 - 0.5 * w.rain - 0.17 * w.storm;
    fog.multiplyScalar(gloom);
    fog.lerp(this.c1.setRGB(fl * 0.85, fl * 0.82, fl * 1.45), dusk * 0.4);
    // (wet air's white, not sandy)
    fog.lerp(this.c1.setRGB(fl * 1.04, fl * 1.06, fl * 1.1), Math.max(w.mist, w.wet * 0.6) * 0.85);
    this.lightning(dt, w.storm);
    if (this.flash > 0) fog.add(this.c1.setRGB(0.5, 0.56, 0.75).multiplyScalar(this.flash * 0.4));
    const top = Math.max(fog.r, fog.g, fog.b);
    if (top > 1.15) fog.multiplyScalar(1.15 / top);
    u.uSunE.value = sunE;
    u.uMoonE.value = moonE;
    u.uMoonUp.value = moonUp * (1 - w.dust) * (1 - 0.6 * w.cover);
    // (up in the evening sky already, pale, and gone behind thick cloud or dust; low down it's the colour the air leaves it)
    u.uMoonSee.value = smooth(-0.03, 0.03, moon.y) * (1 - 0.75 * smooth(-0.05, 0.3, sun.y)) * (1 - w.dust) * (1 - 0.6 * w.cover) * (1 - w.mist);
    // (its north towards the sky's own)
    u.uMoonX.value.crossVectors(POLE, moon).normalize().negate();
    u.uMoonY.value.crossVectors(u.uMoonX.value, moon).normalize();
    const mt = sunThrough(Math.max(moon.y, 0.02), this.air, this.c1), mw = Math.max(mt.r, 1e-3);
    u.uMoonCol.value.setRGB(1, 0.35 + 0.63 * mt.g / mw, 0.15 + 0.8 * mt.b / mw).multiplyScalar(1.15);
    u.uStars.value = (1 - smooth(-0.22, -0.06, sun.y)) * (1 - w.dust) * Math.max(0, 1 - w.cover * 1.2);
    u.uHazeK.value = 10 / (1 + 2.2 * w.dust + 0.5 * w.cover + 7 * w.mist);
    u.uHazeMix.value = 1;
    u.uAir.value.set(this.air.rayleigh, this.air.mie, this.air.g, 0);
    const through = sunThrough(sun.y, this.air, this.through);
    u.uSunDisc.value.copy(through).multiplyScalar(46 * smooth(-0.03, 0.02, sun.y) * (1 - w.mute));

    // ---- the city's lights on the night sky ----------------------------------------------------
    const cx = this.city.x - this.camera.position.x, cz = this.city.z - this.camera.position.z, cd = Math.hypot(cx, cz);
    const inside = 1 - smooth(this.cityReach[0], this.cityReach[1], cd);
    u.uCityDir.value.set(cx / (cd || 1), 1 - inside, cz / (cd || 1));
    const glow = this.night * this.cityGlow * (0.3 + 0.7 * inside) / (1 + cd / 30000) * (1 + 1.5 * w.cover);
    u.uGlow.value.setRGB(0.085, 0.052, 0.024).multiplyScalar(glow);

    // ---- the light ---------------------------------------------------------------------------------
    const overcast = smooth(0.35, 0.8, w.cover);
    const sunPower = 2.7 * Math.pow(0.2126 * through.r + 0.7152 * through.g + 0.0722 * through.b, 0.55) * smooth(-0.01, 0.1, sun.y) * (1 - w.mute);
    const moonPower = 0.32 * moonUp * (1 - 0.7 * overcast) * (1 - w.dust);
    const bySun = sunPower >= moonPower;
    this.lightDir.copy(bySun ? sun : moon);
    // (a light on the horizon would throw shadows without end)
    if (this.lightDir.y < 0.1) { this.lightDir.y = 0.1; this.lightDir.normalize(); }
    if (bySun) {
      const m = Math.max(through.r, through.g, through.b, 1e-3);
      this.sun.color.setRGB(through.r / m, Math.min(1, through.g / m * 1.02), through.b / m);
      this.sun.intensity = sunPower;
    } else {
      this.sun.color.setRGB(0.62, 0.72, 1);
      this.sun.intensity = moonPower;
    }
    this.sun.position.copy(focus).addScaledVector(this.lightDir, 160);
    this.sun.target.position.copy(focus);
    // the sky's own light: its colour, less of it at night and more under cloud
    const zm = Math.max(zen.r + hor.r, zen.g + hor.g, zen.b + hor.b, 1e-4);
    this.hemi.color.setRGB((zen.r + hor.r) / zm, (zen.g + hor.g) / zm, (zen.b + hor.b) / zm).lerp(this.c1.setRGB(0.55, 0.66, 1), 1 - day).lerp(this.c1.setRGB(1, 0.8, 0.55), w.dust * 0.7 * day).lerp(this.c1.setRGB(1, 0.82, 0.6), gold * 0.35);
    this.hemi.groundColor.setRGB(0.63, 0.56, 0.44).lerp(this.c1.setRGB(0.5, 0.36, 0.22), this.night * inside);
    this.hemi.intensity = (0.2 + 0.95 * day) * (1 + 0.3 * overcast * day) * (1 - 0.3 * w.dust) * gloom + 0.1 * this.night * inside + this.flash * 1.5;

    // (what hangs in the air; at night never quite dark, by the lamps of the road)
    ENV.lightDir.value.copy(this.lightDir);
    ENV.lightCol.value.copy(this.sun.color).multiplyScalar(this.sun.intensity / Math.PI);
    ENV.lightSky.value.copy(this.hemi.color).multiplyScalar(this.hemi.intensity * 0.85 / Math.PI).add(this.c1.setRGB(0.075, 0.06, 0.042).multiplyScalar(this.night));

    // ---- the clouds ------------------------------------------------------------------------------
    const cu = this.clouds.uniforms;
    const speed = w.wind * dt;
    this.wind.x -= (w.windX / wl) * speed; this.wind.z -= (w.windZ / wl) * speed;
    this.wind.y += dt * 4;
    ENV.cloudMap.value.x -= (w.windX / wl) * speed * ENV.cloudMap.value.z;
    ENV.cloudMap.value.y -= (w.windZ / wl) * speed * ENV.cloudMap.value.z;
    ENV.cloudMap.value.w = w.cover;
    cu.uSlab.value.set(w.base, w.thick, w.density, w.wisp);
    // (the slab's noise drifts a little faster than the map, so the clouds churn as they go)
    cu.uWind.value.set(this.wind.x * 1.15, this.wind.y, this.wind.z * 1.15);
    cu.uLightDir.value.copy(bySun ? sun : moon);
    if (cu.uLightDir.value.y < 0.03) { cu.uLightDir.value.y = 0.03; cu.uLightDir.value.normalize(); }
    if (bySun) cu.uLightCol.value.copy(through).multiplyScalar(4.4 * smooth(-0.08, 0.06, sun.y) * (1 - 0.6 * w.mute) * gloom);
    else cu.uLightCol.value.setRGB(0.05, 0.06, 0.09).multiplyScalar(moonUp);
    cu.uAmbTop.value.copy(zen).multiplyScalar(1.5).add(this.c1.copy(hor).multiplyScalar(0.5)).multiplyScalar(gloom);
    // undersides: the sky's light less what the cloud above takes, a little bounced off the sand, and at night the city's glow
    cu.uAmbBot.value.copy(zen).multiplyScalar(0.7).add(this.c1.copy(hor).multiplyScalar(0.45)).multiplyScalar((1 - w.under * 0.75) * gloom)
      .add(this.c1.setRGB(0.5, 0.42, 0.3).multiplyScalar(0.12 * sunPower / 2.7))
      .add(this.c1.setRGB(0.11, 0.065, 0.03).multiplyScalar(this.night * (0.15 + 0.85 * inside)));
    if (this.flash > 0) cu.uAmbBot.value.add(this.c1.setRGB(0.75, 0.82, 1.1).multiplyScalar(this.flash));
    cu.uTint.value.copy(WHITE).lerp(this.c1.setRGB(0.93, 0.66, 0.38), w.dust);
    cu.uHaze.value.copy(fog);
    cu.uHazeDist.value = 26000 * Math.min(1, w.vis * 1.4);
    // (from above the clouds, flying over the map, they'd hide the ground: they thin out on the way up)
    cu.uFade.value = this.overClouds ? 1 : 1 - smooth(w.base - 420, w.base - 60, this.camera.position.y);
    u.uFlatCol.value.copy(cu.uLightCol.value).multiplyScalar(0.5).add(cu.uAmbTop.value).multiply(cu.uTint.value);
    mainViewSize(this.renderer, this.size);
    u.uRes.value.copy(this.size);

    // ---- what the world's materials hear of it ------------------------------------------------------
    ENV.night.value = this.night;
    // (the towers' crown lights and beacons: on as the sun's down, off a quarter of an hour before it's up)
    const hr = this.timeOfDay;
    ENV.crown.value = hr >= 12 ? smooth(set - 0.08, set + 0.08, hr) : 1 - smooth(rise - 0.44, rise - 0.28, hr);
    // (and their glow on the clouds' undersides over the city: less of it through dust)
    ENV.skylineGlow.value.w = ENV.crown.value * (1 - 0.5 * w.dust);
    ENV.time.value += dt;
    ENV.wet.value = w.wet;
    ENV.dust.value.set(w.windX / wl, w.windZ / wl, w.dust);
    ENV.heat.value = smooth(0.62, 0.86, sun.y) * (1 - w.wet) * (1 - overcast) * (1 - w.dust);
    ENV.skyColor.value.copy(zen).lerp(hor, 0.5);
    const lift = (w.base + w.thick * 0.5) / Math.max(sun.y, 0.2);
    ENV.cloudShadow.value.set(sun.x * lift, sun.z * lift, w.shadow * day * Math.min(1, w.density * 1.4) * (bySun ? 1 : 0));
    this.haze(dt, reach, edge, edgeAt ?? this.camera.position, sunE, moonE, moonUp);
    // the sea takes its light from the same sky
    SKY.sun.copy(this.lightDir);
    SKY.top.copy(zen);
    SKY.horizon.copy(fog);
    SKY.sunColor.copy(this.sun.color).multiplyScalar(this.sun.intensity * 0.54);
  }

  /** Lightning, now and then: a stroke or two, gone in a blink (or, gently, one soft glow). */
  private lightning(dt: number, storm: number): void {
    this.flash *= Math.exp(-dt * (this.gentle ? 2.2 : 9));
    if (this.flash < 0.004) this.flash = 0;
    if (storm < 0.6 || (this.strike -= dt) > 0) return;
    if (this.again) { this.again = false; this.flash = Math.max(this.flash, 0.7); this.strike = 5 + Math.random() * 14; return; }
    const far = 500 + Math.random() * 4500, near = 1 - far / 7000;
    this.flash = this.gentle ? 0.22 * near : near;
    this.again = !this.gentle && Math.random() < 0.6;
    this.strike = this.again ? 0.12 + Math.random() * 0.12 : 5 + Math.random() * 14;
    this.onLightning?.(far);
  }
  private again = false;

  /**
   * The haze (fog3d.ts): how thick it is at the eye and how fast it thins with height, by the
   * weather; its colour as the screen shows it, with the city's glow at night; its glow towards the
   * sun (a low sun's most: dawn and dusk) or the moon; and where the drawn world's edge fades out.
   */
  private haze(dt: number, reach: number, edge: number, edgeAt: { x: number; z: number }, sunE: number, moonE: number, moonUp: number): void {
    const w = this.now, u = this.uniforms, fog = this.fog.color;
    this.fogK = this.fogStarted ? this.fogK + ((this.fogOn ? 1 : 0) - this.fogK) * (1 - Math.exp(-dt / 0.35)) : this.fogOn ? 1 : 0;
    this.fogStarted = true;
    // density: at the ground, a clear day's `reach` is the distance the haze hides all but 2 % of
    // (meteorological visibility); a dust storm's much shorter
    const sigma0 = 3.9 * (1 + 0.3 * w.dust) / (Math.max(60, reach) * w.vis);
    const k = 1 / (w.hazeH * this.hazeScale);
    const eye = Math.max(-50, this.camera.position.y);
    FOG.fogHeight.value.set(k, sigma0 * Math.exp(-k * eye) * this.fogK, 1, 0);
    // (three.js's own fog, for anything drawn without this one: about as thick)
    this.fog.density = this.fogK * 2.2 / (Math.max(60, reach) * w.vis);
    // the far edge: the last quarter of the way out
    const e1 = Number.isFinite(edge) ? edge : 1e9;
    FOG.fogEdge.value.set(edgeAt.x, edgeAt.z, e1 * 0.75, e1);
    // the glow towards the light: what the horizon's sky has towards it more than all round
    const low = this.sunDir.y > -0.06;
    const light = this.fogLight;
    if (low) {
      this.skyAt(0.035, 1, sunE, moonE, this.toward);
      const amb = u.uSkyAmb.value, nc = u.uNightCol.value;
      this.toward.r += amb.r * 0.45 + nc.r; this.toward.g += amb.g * 0.45 + nc.g; this.toward.b += amb.b * 0.45 + nc.b;
      light.setRGB(Math.max(0, this.toward.r - this.horizon.r), Math.max(0, this.toward.g - this.horizon.g), Math.max(0, this.toward.b - this.horizon.b));
      light.multiplyScalar(0.55 * (1 - 0.5 * w.mute));
      FOG.fogSunDir.value.copy(this.sunDir);
    } else {
      // (the moon's silver at night, unless the dust or the cloud hides it)
      light.setRGB(0.012, 0.016, 0.026).multiplyScalar(moonUp * (1 - w.dust) * (1 - 0.6 * w.cover));
      FOG.fogSunDir.value.copy(this.moonDir);
    }
    const lm = 0.2126 * light.r + 0.7152 * light.g + 0.0722 * light.b;
    if (lm > 0.9) light.multiplyScalar(0.9 / lm);
    u.uFogSun.value.copy(light);
    // as the screen shows them (the sky's tone mapped, and the fog's laid on after the tone mapping)
    const tm = this.renderer.toneMapping, ex = this.renderer.toneMappingExposure;
    const g = u.uGlow.value, tone = FOG.fogTone.value.setRGB(fog.r + g.r * 0.5, fog.g + g.g * 0.5, fog.b + g.b * 0.5);
    const lit = FOG.fogSunCol.value.copy(tone).add(light);
    onScreen(tone, tm, ex);
    onScreen(lit, tm, ex);
    lit.setRGB(Math.max(0, lit.r - tone.r), Math.max(0, lit.g - tone.g), Math.max(0, lit.b - tone.b));
  }

  /** Draw the clouds for this frame (before the scene is drawn). */
  render(dt = 1 / 60): void {
    if (this.now.cover < 0.01 || this.clouds.uniforms.uFade.value <= 0) { this.uniforms.uClouds.value = null; return; }
    this.clouds.render(this.renderer, this.camera, dt);
    this.uniforms.uClouds.value = this.clouds.texture;
  }
}
