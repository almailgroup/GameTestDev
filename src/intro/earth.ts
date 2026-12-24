import { cloudAt, EARTH, FOV, lookAt } from "./flight";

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
uniform vec2 size, middle; uniform float tall, h, time, cloud, dusk, k0, k1, k2, haveNight, haveClouds, away; uniform vec2 at; uniform vec3 sun;
uniform vec4 b0, b1, b2; uniform sampler2D day, night, clouds, n0, n1, n2;
out vec4 o;
const float R = ${EARTH.toFixed(1)}, PI = 3.14159265;
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float puffs(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.; a *= .5; } return s; }
vec3 lin(vec3 c){ return c * c * (c * .305 + .695); }
// one layer of stars: a cell of the sky may hold one
vec3 stars(vec3 d, float n, float often){
  vec3 a = abs(d); float m = max(a.x, max(a.y, a.z)); vec2 q; float f;
  if (m == a.x) { q = d.yz / a.x; f = d.x > 0. ? 1. : 2.; } else if (m == a.y) { q = d.xz / a.y; f = d.y > 0. ? 3. : 4.; } else { q = d.xy / a.z; f = d.z > 0. ? 5. : 6.; }
  q *= n; vec2 c = floor(q) + f * 157.; float r = hash(c); if (r > often) return vec3(0);
  vec2 w = vec2(hash(c + 3.1), hash(c + 8.7)) * .7 + .15; float px = n * tall * 1.05, g = length(fract(q) - w) / max(px, .01);
  float b = pow(hash(c + 1.7), 5.) * 1.5 + .12, tint = hash(c + 5.3);
  return mix(vec3(1., .82, .64), vec3(.7, .82, 1.), tint) * b * exp(-g * g) * (.85 + .15 * sin(time * (1. + 2. * tint) + r * 900.));
}
void near(inout vec3 c, sampler2D t, vec4 b, float k, vec2 d, vec2 gx, vec2 gy){
  if (k <= 0.) return;
  vec2 u = (d + b.xy) * b.z, e = min(u, 1. - u); float w = smoothstep(0., .09, min(e.x, e.y)) * k; if (w <= 0.) return;
  c = mix(c, lin(textureGrad(t, vec2(u.x, 1. - u.y), gx * b.z, gy * b.z).rgb), w);
}
void main(){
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
    vec2 drift = vec2(time * .00006, 0);
    // the clouds, and the shadow they throw a little way off
    float cl0 = high > 0. ? textureGrad(clouds, uv + drift, gx * k, gy * k).r : 0., cl1 = high > 0. ? textureGrad(clouds, uv + drift + sunHere.xy * vec2(-.0016, .0022), gx * k, gy * k).r : 0.;
    ground *= 1. - .55 * cl1 * high;
    col = pow(ground, vec3(1.12)) * lit * 1.42 * mix(vec3(1.25, .72, .45), vec3(1), smoothstep(-.02, .32, l));
    // the sun on the sea
    vec3 hv = normalize(sunHere - d); float g = max(dot(n, hv), 0.);
    col += sea * (pow(g, 220.) * .55 + pow(g, 26.) * .075) * vec3(1., .86, .66) * smoothstep(0., .2, l) * smoothstep(700., 4200., h);
    float dark = 1. - smoothstep(-.16, .06, l);
    col += haveNight * dark * lin(vec3(1., .74, .42)) * pow(textureGrad(night, uv, gx * k, gy * k).r, 1.35) * 2.1;
    col = mix(col, vec3(1.02, 1., .98) * (lit * 1.12 + .003) * mix(vec3(1.2, .7, .5), vec3(1), smoothstep(-.02, .3, l)), clamp(cl0 * 1.12, 0., 1.) * high * .94);
    // the air: thin straight down, thick and blue towards the edge
    float face = clamp(-dot(n, d), 0., 1.), air = pow(1. - face, 3.2) * smoothstep(20., 2500., h), day1 = smoothstep(-.22, .35, l);
    col = mix(col, mix(vec3(.55, .2, .08), vec3(.16, .42, 1.), smoothstep(-.1, .25, l)) * day1 * 1.15, clamp(air * .9 + .035 * day1, 0., .92));
  } else {
    col = (stars(world * d, 40., .07) * 1.3 + stars(world * d, 110., .05) * .6) * away;
    // a breath of the Milky Way
    vec3 w = world * d; float band = exp(-pow(dot(w, normalize(vec3(.45, .62, -.64))) * 3.4, 2.)); col += vec3(.009, .011, .018) * band * (.35 + puffs(w.xy * 5. + w.z * 3.)) * away + vec3(.0006, .0009, .0022);
  }
  // the glow round the edge
  if (b < 0.) { vec3 e = normalize(vec3(0, 0, R + h) + d * t0); float l = dot(e, sunHere), day1 = smoothstep(-.35, .35, l), m = max(miss, 0.);
    float glow = q > 0. ? 0. : exp(-m / 70.) * .95 + exp(-m / 330.) * .2; col += glow * day1 * mix(vec3(.7, .28, .12), vec3(.22, .5, 1.), smoothstep(-.15, .3, l)); }
  // the cloud you fall through: it comes up at you
  if (cloud > 0.) { vec2 w = s * (1.1 + dusk) ; float f = puffs(w * 2.6 + 3.) * .65 + puffs(w * 6. - dusk * 2.) * .35, a = smoothstep(1. - cloud * 1.25, 1.35 - cloud * 1.15, f + .1 * cloud); a = max(a, smoothstep(.72, 1., cloud) * .97);
    col = mix(col, mix(vec3(.60, .70, .82), vec3(.93, .95, .97), smoothstep(.25, .75, f)), a); }
  col = 1. - exp(-col * 1.25); col = mix(12.92 * col, 1.055 * pow(max(col, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, col));
  o = vec4(col + (hash(gl_FragCoord.xy + fract(time)) - .5) / 255., 1.);
}`;

const NAMES = ["size", "middle", "tall", "h", "time", "cloud", "dusk", "k0", "k1", "k2", "haveNight", "haveClouds", "away", "at", "sun", "b0", "b1", "b2", "day", "night", "clouds", "n0", "n1", "n2"] as const;
/** where the sun stands: east of the Gulf, so it's bright over the Middle East, and night still to the west, its cities lit */
const SUN = { lon: 88, lat: 14 };
/** each nearer picture comes in as the camera passes these heights, km: from, all there */
const NEAR_FROM = [[5200, 2600], [900, 420], [85, 38]] as const;

export type Canvas = HTMLCanvasElement | OffscreenCanvas;

export class Earth {
  private readonly gl: WebGL2RenderingContext;
  private readonly u: Record<(typeof NAMES)[number], WebGLUniformLocation | null>;
  private readonly tex: WebGLTexture[] = [];
  /** when each of day, night, clouds and the three nearer came in, s (they fade in) */
  private readonly came = [-1, -1, -1, -1, -1, -1];
  private gone = false;
  /** a first picture's in */
  get shown(): boolean { return this.came[0]! >= 0; }

  constructor(private readonly canvas: Canvas, private readonly job: EarthJob, private readonly onFirst: () => void) {
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" }) as WebGL2RenderingContext | null;
    if (!gl) throw new Error("no WebGL for the Earth");
    this.gl = gl;
    const prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s); }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(`the Earth's shader: ${gl.getProgramInfoLog(prog)} ${gl.getAttachedShaders(prog)?.map(s => gl.getShaderInfoLog(s)).join(" ")}`);
    gl.useProgram(prog);
    this.u = Object.fromEntries(NAMES.map(n => [n, gl.getUniformLocation(prog, n)])) as typeof this.u;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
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
    const rad = Math.PI / 180, since = (i: number) => (this.came[i]! < 0 ? 0 : Math.min(1, (waited - this.came[i]!) / 0.8));
    gl.viewport(0, 0, w, h);
    gl.uniform2f(u.size, w, h); gl.uniform2f(u.middle, l.x, l.y);
    gl.uniform1f(u.tall, 2 * Math.tan(FOV * rad / 2) / h);
    gl.uniform1f(u.h, l.height); gl.uniform1f(u.time, waited); gl.uniform1f(u.cloud, cloudAt(t)); gl.uniform1f(u.dusk, Math.max(0, 6 - Math.max(0, t)) * 0.8);
    gl.uniform2f(u.at, l.lon * rad, l.lat * rad);
    gl.uniform3f(u.sun, Math.cos(SUN.lat * rad) * Math.sin(SUN.lon * rad), Math.sin(SUN.lat * rad), Math.cos(SUN.lat * rad) * Math.cos(SUN.lon * rad));
    gl.uniform1f(u.haveNight, since(1)); gl.uniform1f(u.haveClouds, since(2));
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
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
