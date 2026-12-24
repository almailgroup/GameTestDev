import { billows, Cloud } from "./cloud";
import { cloudAt, CUT, EARTH, FOV, lookAt, veilAt } from "./flight";

/**
 * The Earth as the game opens. One shader works out, for every pixel, where its ray meets the ball: no mesh, so its edge is
 * perfectly round and it's right from space down to the city. The pictures are "Earth" by AirStudios' (day, night's
 * lights, clouds), and nearer Kuwait Sentinel-2's (tools/build-earth.py). WebGL by hand: it has to be there
 * before the game's own code is.
 */
export interface NearPicture { url: string; west: number; south: number; size: number }
export interface EarthJob {
  first: string; day: string; clouds: string; night: string; near: NearPicture[];
  lat: number; lon: number;
  /** the pictures no bigger than this, pixels (a phone's) */
  most: number;
}

const VERT = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;

const FRAG = `#version 300 es
precision highp float; precision highp sampler2D;
uniform vec2 size, middle; uniform float tall, h, time, cloud, after, k0, k1, k2, haveNight, haveClouds, away, roll; uniform vec2 at; uniform vec3 sun;
uniform vec4 b0, b1, b2; uniform sampler2D day, night, clouds, n0, n1, n2, veil;
out vec4 o;
const float R = ${EARTH.toFixed(1)}, PI = 3.14159265;
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 lin(vec3 c){ return c * c * (c * .305 + .695); }
// one layer of stars, on plain black: a cell of the sky may hold one, a round point whatever way it's seen
vec3 stars(vec3 d, float n, float often, float big){
  vec3 a = abs(d); float m = max(a.x, max(a.y, a.z)); vec2 q; float f;
  if (m == a.x) { q = d.yz / a.x; f = d.x > 0. ? 1. : 2.; } else if (m == a.y) { q = d.xz / a.y; f = d.y > 0. ? 3. : 4.; } else { q = d.xy / a.z; f = d.z > 0. ? 5. : 6.; }
  vec2 c = floor(q * n), k = c + f * 157.; float r = hash(k); if (r > often) return vec3(0);
  vec2 w = (c + vec2(hash(k + 3.1), hash(k + 8.7)) * .7 + .15) / n;
  vec3 e = f < 3. ? vec3(f < 2. ? 1. : -1., w) : f < 5. ? vec3(w.x, f < 4. ? 1. : -1., w.y) : vec3(w, f < 6. ? 1. : -1.);
  float b = pow(hash(k + 1.7), 7.), tint = hash(k + 5.3), z = size.y / 1000. * big * (.62 + .75 * b), g = length(d - normalize(e)) / tall / max(z, .5);
  // (never under half a pixel: fainter instead, or it'd blink as the sky turns)
  b *= min(1., z * z * 4.);
  return mix(vec3(1., .84, .68), vec3(.72, .84, 1.), tint) * (.16 + 2.4 * b) * (exp(-g * g) + b * .10 * exp(-g * .55)) * (.88 + .12 * sin(time * (.8 + 2. * tint) + r * 900.));
}
void near(inout vec3 c, sampler2D t, vec4 b, float k, vec2 d, vec2 gx, vec2 gy){
  if (k <= 0.) return;
  vec2 u = (d + b.xy) * b.z, e = min(u, 1. - u); float w = smoothstep(0., .09, min(e.x, e.y)) * k; if (w <= 0.) return;
  c = mix(c, lin(textureGrad(t, vec2(u.x, 1. - u.y), gx * b.z, gy * b.z).rgb), w);
}
void main(){
  vec4 v = vec4(0); if (cloud > 0.) { vec2 q = gl_FragCoord.xy / size, e = 1. / vec2(textureSize(veil, 0)); v = (texture(veil, q + e * vec2(.9, .4)) + texture(veil, q + e * vec2(-.4, .9)) + texture(veil, q + e * vec2(-.9, -.4)) + texture(veil, q + e * vec2(.4, -.9))) * .25; } float grain = (hash(gl_FragCoord.xy + fract(time)) - .5) / 255.;
  if (after > .5 || v.a > .997) { o = vec4(v.rgb + grain * v.a, v.a); return; }
  vec2 s = (gl_FragCoord.xy - .5 * size) / size.y - middle;
  // the ground under the camera is 0, x east, y north, z up
  vec3 d = normalize(vec3(s * tall * size.y, -1.));
  float sl = sin(at.y), cl = cos(at.y);
  vec3 east = vec3(cos(at.x), 0., -sin(at.x)), up = vec3(cl * sin(at.x), sl, cl * cos(at.x)), north = cross(up, east);
  mat3 world = mat3(east, north, up);
  float b = (R + h) * d.z, c = h * (2. * R + h), q = b * b - c;
  vec3 sunHere = transpose(world) * sun, col = vec3(0);
  // how near the ray comes to the middle, for the air round the edge
  float t0 = max(-b, 0.), miss = length(vec3(0, 0, R + h) + d * t0) - R;
  if (q > 0. && b < 0.) {
    float t = c / (-b + sqrt(q)); vec3 p = vec3(0, 0, h) + d * t, n = vec3(p.xy, R + p.z) / R;
    // where it is on the map, as so far from under the camera (exact close by, where whole degrees aren't)
    float rx = n.x, ry = n.z * cl - n.y * sl, rho = length(vec2(rx, ry));
    vec2 D = degrees(vec2(atan(rx, ry), atan(n.y - rx * rx / max(rho + ry, 1e-6) * sl, rho * cl + (n.y * cl + n.z * sl) * sl)));
    if (ry < 0. && rho + ry < .2) D.y = degrees(asin(clamp(n.y * cl + n.z * sl, -1., 1.)) - at.y);
    vec2 gx = dFdx(D), gy = dFdy(D);
    // (the map's seam: no jump in how fast it goes by)
    if (abs(gx.x) > 90.) gx.x -= sign(gx.x) * 360.; if (abs(gy.x) > 90.) gy.x -= sign(gy.x) * 360.;
    vec2 k = vec2(1. / 360., -1. / 180.), uv = vec2(.5, .5) + (degrees(at) + D) * k; uv.x = fract(uv.x);
    vec3 ground = lin(textureGrad(day, uv, gx * k, gy * k).rgb);
    float sea = smoothstep(.0, .05, ground.b - ground.r * 1.15);
    near(ground, n0, b0, k0, D, gx, gy); near(ground, n1, b1, k1, D, gx, gy); near(ground, n2, b2, k2, D, gx, gy);
    float l = dot(n, sunHere), lit = smoothstep(-.10, .28, l) * (.35 + .65 * max(l, 0.)), high = haveClouds * smoothstep(250., 1800., h);
    vec2 drift = vec2(time * .00006 + roll, 0);
    // the clouds, and the shadow they throw a little way off
    float cl0 = high > 0. ? textureGrad(clouds, uv + drift, gx * k, gy * k).r : 0., cl1 = high > 0. ? textureGrad(clouds, uv + drift + sunHere.xy * vec2(-.0016, .0022), gx * k, gy * k).r : 0.;
    ground *= 1. - .55 * cl1 * high;
    col = pow(ground, vec3(1.12)) * lit * 1.42;
    // the sun on the sea
    vec3 hv = normalize(sunHere - d); float g = max(dot(n, hv), 0.);
    col += sea * (pow(g, 220.) * .55 + pow(g, 26.) * .075) * vec3(1., .95, .88) * smoothstep(0., .2, l) * smoothstep(700., 4200., h);
    float dark = 1. - smoothstep(-.16, .06, l);
    col += haveNight * dark * lin(vec3(1., .74, .42)) * pow(textureGrad(night, uv, gx * k, gy * k).r, 1.35) * 2.1;
    col = mix(col, vec3(1.02, 1., .98) * (lit * 1.12 + .003), clamp(cl0 * 1.12, 0., 1.) * high * .94);
    // the air: thin straight down, thick and blue towards the edge
    float face = clamp(-dot(n, d), 0., 1.), air = pow(1. - face, 3.2) * smoothstep(20., 2500., h), day1 = smoothstep(-.05, .45, l);
    col = mix(col, vec3(.16, .42, 1.) * day1 * 1.15, clamp(air * .9 + .035 * day1, 0., .92));
  } else {
    vec3 w = world * d; col = (stars(w, 26., .05, .74) * 1.9 + stars(w, 60., .05, .56) * .8 + stars(w, 120., .045, .5) * .32 + stars(w, 200., .04, .5) * .14) * away;
  }
  // the glow round the edge
  if (b < 0.) { vec3 e = normalize(vec3(0, 0, R + h) + d * t0); float l = dot(e, sunHere), day1 = smoothstep(-.12, .5, l), m = max(miss, 0.);
    float glow = q > 0. ? 0. : exp(-m / 70.) * .95 + exp(-m / 330.) * .2; col += glow * day1 * vec3(.22, .5, 1.); }
  col = 1. - exp(-col * 1.25); col = mix(12.92 * col, 1.055 * pow(max(col, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, col));
  o = vec4(col * (1. - v.a) + v.rgb + grain, 1.);
}`;

const NAMES = ["size", "middle", "tall", "h", "time", "cloud", "after", "k0", "k1", "k2", "haveNight", "haveClouds", "away", "roll", "at", "sun", "b0", "b1", "b2", "day", "night", "clouds", "n0", "n1", "n2", "veil"] as const;
/** where the sun stands: east of the Gulf, so it's bright over the Middle East, and night still to the west, its cities lit */
const SUN = { lon: 88, lat: 14 };
/** each nearer picture comes in as the camera passes these heights, km: from, all there */
const NEAR_FROM = [[5200, 2600], [900, 420], [85, 38]] as const;

/** which way the sun is from a place: east, north, up */
export function toLocal(lon: number, lat: number): [number, number, number] {
  const r = Math.PI / 180, a = (SUN.lon - lon) * r, s = Math.sin(SUN.lat * r), c = Math.cos(SUN.lat * r), S = Math.sin(lat * r), C = Math.cos(lat * r);
  return [c * Math.sin(a), s * C - c * Math.cos(a) * S, s * S + c * Math.cos(a) * C];
}

export type Canvas = HTMLCanvasElement | OffscreenCanvas;

export class Earth {
  private readonly gl: WebGL2RenderingContext;
  private readonly u: Record<(typeof NAMES)[number], WebGLUniformLocation | null>;
  private readonly tex: WebGLTexture[] = [];
  /** when each of day, night, clouds and the three nearer came in, s (they fade in) */
  private readonly came = [-1, -1, -1, -1, -1, -1];
  private readonly prog: WebGLProgram;
  private cloud: Cloud | null = null;
  private last = 0; private slow = 0;
  private gone = false;
  /** how far round the world its weather's turned (a share of all the way): another sky each time the game's opened */
  roll = Math.random();
  /** a first picture's in */
  get shown(): boolean { return this.came[0]! >= 0; }

  constructor(private readonly canvas: Canvas, private readonly job: EarthJob, private readonly onFirst: () => void) {
    const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" }) as WebGL2RenderingContext | null;
    if (!gl) throw new Error("no WebGL for the Earth");
    this.gl = gl;
    const prog = this.prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s); }
    gl.bindAttribLocation(prog, 0, "p");
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(`the Earth's shader: ${gl.getProgramInfoLog(prog)} ${gl.getAttachedShaders(prog)?.map(s => gl.getShaderInfoLog(s)).join(" ")}`);
    gl.useProgram(prog);
    this.u = Object.fromEntries(NAMES.map(n => [n, gl.getUniformLocation(prog, n)])) as typeof this.u;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.uniform1i(this.u.veil, 6);
    ["day", "night", "clouds", "n0", "n1", "n2"].forEach((n, i) => {
      const t = gl.createTexture()!; this.tex.push(t);
      gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      gl.uniform1i(this.u[n as "day"], i);
    });
  }

  /** the pictures, one after another: a small Earth first, so there's one at once; what isn't there by its time is done without */
  async load(clock: () => number): Promise<void> {
    const get = async (i: number, url: string, one = false) => {
      try {
        const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} ${url}`);
        const blob = await r.blob(); let im = await createImageBitmap(blob);
        const k = this.job.most / Math.max(im.width, im.height);
        if (k < 1) { const s = await createImageBitmap(im, { resizeWidth: Math.round(im.width * k), resizeHeight: Math.round(im.height * k), resizeQuality: "high" }); im.close(); im = s; }
        if (!this.gone) this.put(i, im, one, clock());
        im.close();
      } catch (e) { console.warn("the Earth's picture", e); }
    };
    await get(0, this.job.first);
    this.onFirst();
    await get(2, this.job.clouds, true);
    await get(0, this.job.day);
    await get(1, this.job.night, true);
    for (const [i, n] of this.job.near.entries()) await get(3 + i, n.url);
    // the cloud over Kuwait, a slice of it at a time
    try {
      const c = new Cloud(this.gl), g = billows();
      for (let s = g.next(), i = 0; ; s = g.next(), i++) { if (s.done) { if (!this.gone) { c.put(s.value); this.cloud = c; } break; } if (i % 6 === 5) await new Promise(r => setTimeout(r)); }
    } catch (e) { console.warn(e); }
  }

  private put(i: number, im: ImageBitmap, one: boolean, now: number): void {
    const gl = this.gl, wrap = i < 3 ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, this.tex[i]!);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    if (one) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, im); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, im);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const af = gl.getExtension("EXT_texture_filter_anisotropic");
    if (af) gl.texParameteri(gl.TEXTURE_2D, af.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    if (this.came[i]! < 0) this.came[i] = now;
  }

  resize(w: number, h: number): void { if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; } }

  /** draw it, `waited` s after it opened and `t` s into the way down (0: waiting) */
  draw(waited: number, t: number): void {
    if (this.gone || !this.shown) return;
    const { gl, u, job } = this, w = this.canvas.width, h = this.canvas.height, l = lookAt(waited, t, w / h, job.lon, job.lat);
    const cloud = cloudAt(t, l.height), after = t >= CUT, sun = toLocal(l.lon, l.lat);
    if (cloud > 0 && this.cloud) {
      // (frames slow to come: the cloud's worked out more coarsely)
      const now = performance.now(), took = now - this.last; this.last = now;
      if (took > 21 && took < 400 && ++this.slow > 3) { this.slow = 0; this.cloud.points = Math.max(60000, this.cloud.points * 0.62); }
      this.cloud.draw(w, h, l.height, t, cloud, veilAt(t), sun);
      gl.useProgram(this.prog);
    }
    const rad = Math.PI / 180, since = (i: number) => (this.came[i]! < 0 ? 0 : Math.min(1, (waited - this.came[i]!) / 0.8));
    gl.viewport(0, 0, w, h);
    gl.uniform2f(u.size, w, h); gl.uniform2f(u.middle, l.x, l.y);
    gl.uniform1f(u.tall, 2 * Math.tan(FOV * rad / 2) / h);
    gl.uniform1f(u.h, l.height); gl.uniform1f(u.time, waited); gl.uniform1f(u.cloud, this.cloud ? cloud : 0); gl.uniform1f(u.after, after ? 1 : 0);
    gl.uniform2f(u.at, l.lon * rad, l.lat * rad);
    gl.uniform3f(u.sun, Math.cos(SUN.lat * rad) * Math.sin(SUN.lon * rad), Math.sin(SUN.lat * rad), Math.cos(SUN.lat * rad) * Math.cos(SUN.lon * rad));
    gl.uniform1f(u.haveNight, since(1)); gl.uniform1f(u.haveClouds, since(2));
    gl.uniform1f(u.roll, this.roll);
    gl.uniform1f(u.away, Math.min(1, waited / 1.5));
    job.near.forEach((n, i) => {
      const [a, b] = NEAR_FROM[i]!, k = Math.min(1, Math.max(0, (Math.log(a) - Math.log(l.height)) / (Math.log(a) - Math.log(b))));
      gl.uniform1f(u[`k${i}` as "k0"], k * since(3 + i));
      gl.uniform4f(u[`b${i}` as "b0"], l.lon - n.west, l.lat - n.south, 1 / n.size, 0);
    });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** the graphics card's memory back to the game */
  dispose(): void {
    if (this.gone) return;
    this.gone = true;
    for (const t of this.tex) this.gl.deleteTexture(t);
    this.cloud?.dispose();
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
