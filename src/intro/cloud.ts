import { BASE, CUT, FOV, TOP } from "./flight";

/**
 * The cloud you fall through as the game opens: a real layer of it over Kuwait, marched through ray by ray. Its
 * tops come up from below, you go in, and it tears open underneath onto the game itself: from `CUT` on it's
 * the only thing drawn, see-through where there's none. Drawn small (cloud is soft) and laid over the picture.
 * No two openings have the same sky: where in the noise it lies and which way it's turned are drawn afresh (`seed`).
 */
const N = 64;

const VERT = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;
const FRAG = `#version 300 es
precision highp float; precision highp sampler3D;
uniform vec2 size; uniform float tall, h, veil, after, amount, steps, frame; uniform vec3 sun; uniform vec4 seed; uniform sampler3D vol;
out vec4 o;
const float TOP = ${TOP.toFixed(2)}, BASE = ${BASE.toFixed(2)};
// (this sky's own turn; and each size of the noise turned its own way and pushed about by the size above, so its repeats never line up)
mat2 own; const mat2 R1 = mat2(.78, .626, -.626, .78), R2 = mat2(.225, .974, -.974, .225), R3 = mat2(-.52, .854, -.854, -.52);
float remap(float x, float a, float b){ return clamp((x - a) / (b - a), 0., 1.); }
// how much cloud there is at p (km; under the camera is 0, 0), fine detail only where it's near enough to see
float cloud(vec3 p, float lod, bool fine){
  float z = (p.z - BASE) / (TOP - BASE); if (z <= 0. || z >= 1.) return 0.;
  // (heaped up where you go in, open sky further off; round tops, ragged feet)
  vec3 w = vec3(own * p.xy, p.z) + seed.xyz;
  float a = texture(vol, vec3(w.xy, w.z * 1.5) / 23., 0.).r, wide = texture(vol, vec3(R2 * w.xy, seed.z * 3.) / 83., 0.).r - .5;
  vec3 v = vec3(R1 * (w.xy + 2.6 * vec2(a - .5, wide)), w.z);
  float r2 = dot(p.xy, p.xy), heap = exp(-r2 / (7. + 14. * a)), b = texture(vol, v / 6.1, 0.).r;
  float cover = mix(.38 + .5 * wide, .68, heap) * smoothstep(-.03, mix(.16, .07, heap), z) * (1. - pow(z, mix(1.6, 4., heap)) * .9), d = remap(a * .62 + b * .38, 1. - cover, 1.12 - cover * .55);
  // its torn feet: scraps of it, fewer the lower
  if (p.z < 2.7 && r2 < 40. && h < 6.5) { float f = texture(vol, w / vec3(3.3, 3.3, 2.6), 0.).r * .5 + texture(vol, v / 1.21, 0.).r * .32 + texture(vol, w.yxz / .47, 0.).r * .18, k = mix(.60, .20, smoothstep(BASE, 2.3, p.z)); d = max(d, remap(f, k, k + .26) * smoothstep(6.5, 4.5, h) * smoothstep(2.7, 2.2, p.z) * smoothstep(40., 14., r2)); }
  if (d <= 0. || !fine) return d;
  // (drawn out up and down: it goes by fast)
  float in_ = smoothstep(9., 6.2, h); vec3 q = vec3(R3 * (v.xy + .5 * b), w.z * (1. - .45 * in_)); float e = textureLod(vol, q / 1.37, lod).g * .6 + textureLod(vol, vec3(R1 * q.xy, q.z) / .43, lod + 1.6).g * .4;
  // (never even all through: thin places and thick ones, to rush by when you're in it)
  return remap(d, (1. - e) * mix(.6, .32, z), 1.) * mix(1., .18 + 1.9 * e * e, in_);
}
void main(){
  own = mat2(cos(seed.w), sin(seed.w), -sin(seed.w), cos(seed.w));
  vec3 d = normalize(vec3((gl_FragCoord.xy - .5 * size) * tall, -1.));
  float down = -d.z, t0 = max(0., (h - TOP) / down), t1 = (h - BASE) / down, T = 1.; vec3 L = vec3(0);
  if (t1 > t0 && amount > 0.) {
    float n = steps, j = fract(52.9829189 * fract(dot(gl_FragCoord.xy + frame * 5.588, vec2(.06711056, .00583715)))), g = dot(d, sun);
    // (forward and back scattering: bright rims towards the sun)
    float ph = .75 * (1. - .30) / pow(1.30 + .30 - 1.095 * g, 1.5) + .42, inside = t0 <= 0. ? 2.1 : 1.25, was = t0;
    for (float i = 0.; i < n; i++) {
      // short steps first: near you is where it's seen best
      float t = t0 + (t1 - t0) * pow((i + j) / n, inside), dt = t - was; was = t;
      vec3 p = vec3(0, 0, h) + d * t; float lod = max(0., log2(t * tall * 64. / 1.37)), c = cloud(p, lod, true);
      if (c <= 0.) continue;
      c *= 6. * amount;
      float s = 0.; for (float k = 1.; k <= 3.; k++) s += cloud(p + sun * k * k * .13, lod, k < 2.) * (2. * k - 1.) * .13;
      float z = clamp((p.z - BASE) / (TOP - BASE), 0., 1.), light = exp(-s * 8.) * .60 + exp(-s * 2.) * .24 + exp(-s * .3) * .22;
      vec3 lit = vec3(3.1, 2.86, 2.5) * light * ph * (1. - .4 * exp(-c * .8)) + mix(vec3(.30, .35, .43), vec3(.40, .51, .70), z) * (.6 + .4 * exp(-s * 3.)); lit *= .66 + .5 * smoothstep(0., 7., c);
      float a = exp(-c * dt); L += T * (1. - a) * lit; T *= a;
      if (T < .012) { T = 0.; break; }
    }
  }
  float a = 1. - T; vec3 c = a > .001 ? L / a : vec3(.8);
  c = 1. - exp(-c * 1.25); c = mix(12.92 * c, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c));
  // its shadow on the ground
  float sh = 0.; if (after < .5 && T > .02) { vec3 q = vec3(0, 0, h) + d * (h / down); q += sun * (2.6 / sun.z); sh = smoothstep(.05, .7, cloud(q, 2., false)) * .42 * amount * T; }
  // all white as one picture changes for the other, its own light still in it
  // (it doesn't thin all at once: it tears where the next of it is thinnest)
  vec3 q = vec3(own * d.xy / down * max(h - .95, .04), .4) + seed.yzx * .1; float hole = clamp((texture(vol, q / 2.3 + .2, 0.).r * .5 + texture(vol, q / .83, 0.).r * .3 + texture(vol, q / .31, 0.).r * .2 - .5) * 1.7 + .5, 0., 1.), full = smoothstep(hole * .78, hole * .78 + .22, veil), w = a + (1. - a) * full;
  o = vec4(mix(c * a, mix(vec3(.80, .84, .89) + .13 * (1. - hole), c, a), full), w); o.a = max(w, 1. - (1. - w) * (1. - sh));
}`;
const NAMES = ["size", "tall", "h", "veil", "after", "amount", "steps", "frame", "sun", "seed", "vol"] as const;

/** noise that repeats every `N`: heaps with wisps between (red), and small billows to eat into their edges (green) */
export function* billows(n = N): Generator<void, Uint8Array> {
  const rnd = (x: number, y: number, z: number, s: number) => { let k = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(s, 1274126177); k = Math.imul(k ^ (k >>> 13), 1274126177); return ((k ^ (k >>> 16)) >>> 0) / 4294967296; };
  // each cell of a grid of `f` has a point: 1 at one, less the further from the nearest
  const grid = (f: number, s: number) => { const g = new Float32Array(f * f * f * 3); for (let z = 0, i = 0; z < f; z++) for (let y = 0; y < f; y++) for (let x = 0; x < f; x++, i += 3) { g[i] = rnd(x, y, z, s); g[i + 1] = rnd(x, y, z, s + 1); g[i + 2] = rnd(x, y, z, s + 2); } return g; };
  const cells = [4, 8, 16].map((f, i) => ({ f, g: grid(f, 11 + i * 7) })), soft = [3, 6, 12].map((f, i) => ({ f, g: grid(f, 71 + i * 7) }));
  const round = (c: { f: number; g: Float32Array }, x: number, y: number, z: number) => {
    const { f, g } = c, X = x * f, Y = y * f, Z = z * f, cx = Math.floor(X), cy = Math.floor(Y), cz = Math.floor(Z);
    let near = 9;
    for (let k = -1; k < 2; k++) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
      const o = 3 * ((((cz + k + f) % f) * f + ((cy + j + f) % f)) * f + ((cx + i + f) % f)), dx = cx + i + g[o]! - X, dy = cy + j + g[o + 1]! - Y, dz = cz + k + g[o + 2]! - Z, d = dx * dx + dy * dy + dz * dz;
      if (d < near) near = d;
    }
    return 1 - Math.min(1, Math.sqrt(near));
  };
  const smooth = (c: { f: number; g: Float32Array }, x: number, y: number, z: number) => {
    const { f, g } = c, X = x * f, Y = y * f, Z = z * f, cx = Math.floor(X), cy = Math.floor(Y), cz = Math.floor(Z), s = (t: number) => t * t * (3 - 2 * t), u = s(X - cx), v = s(Y - cy), w = s(Z - cz);
    const at = (i: number, j: number, k: number) => g[3 * ((((cz + k) % f) * f + ((cy + j) % f)) * f + ((cx + i) % f))]!, mix = (a: number, b: number, t: number) => a + (b - a) * t;
    return mix(mix(mix(at(0, 0, 0), at(1, 0, 0), u), mix(at(0, 1, 0), at(1, 1, 0), u), v), mix(mix(at(0, 0, 1), at(1, 0, 1), u), mix(at(0, 1, 1), at(1, 1, 1), u), v), w);
  };
  const a = new Float32Array(n * n * n), b = new Float32Array(n * n * n);
  for (let z = 0, i = 0; z < n; z++) {
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
      const p = x / n, q = y / n, r = z / n, w = cells.map(c => round(c, p, q, r)), s = soft.map(c => smooth(c, p, q, r));
      a[i] = (w[0]! * 0.6 + w[1]! * 0.28 + w[2]! * 0.12) * 0.55 + (s[0]! * 0.55 + s[1]! * 0.3 + s[2]! * 0.15) * 0.6;
      b[i] = w[1]! * 0.55 + w[2]! * 0.45;
    }
    yield;
  }
  const out = new Uint8Array(n * n * n * 2);
  // (evenly spread from none to all, so "this much of the sky covered" means it)
  for (const [k, v] of [a, b].entries()) { const o = Uint32Array.from(v, (_, i) => i).sort((i, j) => v[i]! - v[j]!); for (let i = 0; i < o.length; i++) out[o[i]! * 2 + k] = Math.round((i / o.length) * 255); }
  return out;
}

export class Cloud {
  private readonly prog: WebGLProgram;
  private readonly u: Record<(typeof NAMES)[number], WebGLUniformLocation | null>;
  private readonly noise: WebGLTexture;
  readonly picture: WebGLTexture;
  private readonly into: WebGLFramebuffer;
  private w = 0; private h = 0; private frame = 0;
  ready = false;
  /** how many of its picture's points are worked out: fewer where frames are slow to come */
  points = 230000;
  /** which sky it is: where in the noise it lies, km, and its turn, rad (drawn afresh each time the game's opened) */
  seed: readonly [number, number, number, number] = [Math.random() * 90, Math.random() * 90, Math.random() * 60, Math.random() * Math.PI * 2];

  constructor(private readonly gl: WebGL2RenderingContext) {
    const prog = this.prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s); }
    gl.bindAttribLocation(prog, 0, "p");
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(`the cloud's shader: ${gl.getProgramInfoLog(prog)} ${gl.getAttachedShaders(prog)?.map(s => gl.getShaderInfoLog(s)).join(" ")}`);
    this.u = Object.fromEntries(NAMES.map(n => [n, gl.getUniformLocation(prog, n)])) as typeof this.u;
    this.noise = gl.createTexture()!; this.picture = gl.createTexture()!; this.into = gl.createFramebuffer()!;
  }

  put(noise: Uint8Array): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_3D, this.noise);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RG8, N, N, N, 0, gl.RG, gl.UNSIGNED_BYTE, noise);
    gl.generateMipmap(gl.TEXTURE_3D);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    this.ready = true;
  }

  /** work it out for a picture of `w` × `h`, from `height` km up, `t` s into the way down (its own program and picture are left in use) */
  draw(w: number, h: number, height: number, t: number, amount: number, veil: number, sun: readonly [number, number, number]): void {
    const { gl, u } = this, k = Math.min(1, Math.sqrt(this.points / (w * h))), W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
    gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, this.picture);
    if (W !== this.w || H !== this.h) {
      this.w = W; this.h = H;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, a, b);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.into);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.picture, 0);
    } else gl.bindFramebuffer(gl.FRAMEBUFFER, this.into);
    gl.useProgram(this.prog);
    gl.viewport(0, 0, W, H);
    gl.uniform2f(u.size, W, H); gl.uniform1f(u.tall, 2 * Math.tan(FOV * Math.PI / 360) / H); gl.uniform1f(u.h, height);
    gl.uniform1f(u.veil, veil); gl.uniform1f(u.after, t >= CUT ? 1 : 0); gl.uniform1f(u.amount, amount); gl.uniform1f(u.steps, 40); gl.uniform1f(u.frame, this.frame = (this.frame + 1) % 64);
    gl.uniform3f(u.sun, ...sun); gl.uniform4f(u.seed, ...this.seed); gl.uniform1i(u.vol, 7);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  dispose(): void { const gl = this.gl; gl.deleteTexture(this.noise); gl.deleteTexture(this.picture); gl.deleteFramebuffer(this.into); gl.deleteProgram(this.prog); }
}
