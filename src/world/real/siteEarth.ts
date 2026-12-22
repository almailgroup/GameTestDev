/**
 * Rubble stone and mud plaster, for what the Kit's flat colours can't say: Failaka's ruins (siteRuins.ts)
 * and its mud village (siteFailaka.ts). One material (a Kit `skin`): over each thing's own colour it lays
 * a pattern worked out here, no picture: field stones in their mortar, each its own shade and standing
 * proud of the joints; or plaster, mottled and streaked by the rain, cracked, fallen off here and there
 * from the stones behind it.
 *
 * The pattern's a block of space (a 3D texture, repeating every 2.4 × 1.6 × 2.4 m), not a sheet laid on
 * faces: whichever way a wall runs or a stone lies the stones carry on round its corners, with no seams.
 * It's filled in a slice at a time (`earthSteps`: some 80 ms of work in all, once), before the first site
 * that wants it.
 */
import * as THREE from "three";
import { lit } from "../env/shared";
import { Kit } from "../kit/Kit";
import type { V3 } from "./siteShapes";

/** what a face is made of (the Kit's `gloss` for the shapes drawn in this skin; its `night`, 0 … 1: how worn a plaster is) */
export const EARTH = {
  /** field stones and mortar */
  rubble: 0,
  /** mud plaster over them */
  plaster: 0.5,
  /** one stone, one timber: its own colour, with a grain */
  plain: 0.75,
  /** trodden mud: a floor, a roof */
  floor: 1,
} as const;

const NX = 80, NY = 64, NZ = 80, SIZE = [2.4, 1.6, 2.4] as const, CX = 8, CY = 8, CZ = 8;

const hash = (n: number): number => { let t = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d); t = Math.imul(t ^ (t >>> 12), 0x297a2d39); return ((t ^ (t >>> 15)) >>> 0) / 4294967296; };

/** a smooth noise on the block, `a` × `b` × `c` knots, repeating */
function lattice(a: number, b: number, c: number, salt: number): (x: number, y: number, z: number) => number {
  const v = new Float32Array(a * b * c);
  for (let i = 0; i < v.length; i++) v[i] = hash(i * 7919 + salt);
  const s = (t: number) => t * t * (3 - 2 * t);
  return (x, y, z) => {
    const fx = x * a, fy = y * b, fz = z * c, i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz), u = s(fx - i), w = s(fy - j), t = s(fz - k), i0 = i % a, i1 = (i + 1) % a, j0 = (j % b) * a, j1 = ((j + 1) % b) * a, k0 = (k % c) * a * b, k1 = ((k + 1) % c) * a * b;
    const p = (v[i0 + j0 + k0]! * (1 - u) + v[i1 + j0 + k0]! * u) * (1 - w) + (v[i0 + j1 + k0]! * (1 - u) + v[i1 + j1 + k0]! * u) * w, q = (v[i0 + j0 + k1]! * (1 - u) + v[i1 + j0 + k1]! * u) * (1 - w) + (v[i0 + j1 + k1]! * (1 - u) + v[i1 + j1 + k1]! * u) * w;
    return p * (1 - t) + q * t;
  };
}

/** the block, slice by slice into `d`: r each stone's own shade, g how far from its edge (the joints 0), b a cloudy noise, a a fine grain */
function* fill(d: Uint8Array): Generator<void, void, unknown> {
  // (a stone's middle somewhere in each cell)
  const n = CX * CY * CZ, px = new Float32Array(n), py = new Float32Array(n), pz = new Float32Array(n), tone = new Float32Array(n);
  for (let i = 0; i < n; i++) { px[i] = 0.12 + 0.76 * hash(i * 4 + 1); py[i] = 0.16 + 0.68 * hash(i * 4 + 2); pz[i] = 0.12 + 0.76 * hash(i * 4 + 3); tone[i] = hash(i * 4 + 4); }
  const cloud = lattice(5, 4, 5, 11), cloud2 = lattice(12, 9, 12, 23), grain = lattice(38, 30, 38, 37);
  yield;
  for (let z = 0; z < NZ; z++) {
    const fz = (z + 0.5) / NZ * CZ, k = Math.floor(fz);
    for (let y = 0; y < NY; y++) {
      if (y === NY / 2) yield;
      const fy = (y + 0.5) / NY * CY, j = Math.floor(fy);
      for (let x = 0; x < NX; x++) {
        const fx = (x + 0.5) / NX * CX, i = Math.floor(fx);
        let f1 = 9, f2 = 9, own = 0;
        for (let c = -1; c <= 1; c++) {
          const ck = ((k + c + CZ) % CZ) * CX * CY, oz = k + c - fz;
          for (let b = -1; b <= 1; b++) {
            const cj = ((j + b + CY) % CY) * CX + ck, oy = j + b - fy;
            for (let a = -1; a <= 1; a++) {
              const id = ((i + a + CX) % CX) + cj, dx = i + a - fx + px[id]!, dy = oy + py[id]!, dz = oz + pz[id]!, e = dx * dx + dy * dy + dz * dz;
              if (e < f1) { f2 = f1; f1 = e; own = id; } else if (e < f2) f2 = e;
            }
          }
        }
        const o = (z * NY + y) * NX + x, X = (x + 0.5) / NX, Y = (y + 0.5) / NY, Z = (z + 0.5) / NZ;
        d[o * 4] = tone[own]! * 255;
        d[o * 4 + 1] = Math.min(1, (Math.sqrt(f2) - Math.sqrt(f1)) * 1.6) * 255;
        d[o * 4 + 2] = (0.65 * cloud(X, Y, Z) + 0.35 * cloud2(X, Y, Z)) * 255;
        d[o * 4 + 3] = grain(X, Y, Z) * 255;
      }
    }
    yield;
  }
}

function volume(d: Uint8Array, x: number, y: number, z: number): THREE.Data3DTexture {
  const t = new THREE.Data3DTexture(d, x, y, z);
  t.format = THREE.RGBAFormat;
  t.type = THREE.UnsignedByteType;
  t.colorSpace = THREE.NoColorSpace;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

const TEX: THREE.IUniform<THREE.Data3DTexture | null> = { value: null };
let making: Generator<void, void, unknown> | null = null, made = false;

/** fill the pattern in, a slice a step, if it hasn't been (a builder that draws in this skin goes through this first) */
export function* earthSteps(): Generator<void, void, unknown> {
  // (in a worker there's nothing to draw it with: the page works it out, Kit.SKINS)
  if (made || !Kit.pictures) return;
  if (!making) making = (function* () { const d = new Uint8Array(NX * NY * NZ * 4); yield* fill(d); TEX.value = volume(d, NX, NY, NZ); made = true; })();
  while (!making.next().done) yield;
}

Kit.SKINS.set("earth", { material: () => earth(), steps: earthSteps });

const f = (v: number) => v.toFixed(5);
const PARS = /* glsl */ `
  precision highp sampler3D;
  uniform sampler3D earthTex;
  varying vec3 vEarth;
  varying vec2 vWear;
  float earthBare = 0.0, earthJoint = 1.0, earthGrain = 0.5;
  // (a stone stands proud of its joints; its face not quite flat)
  float earthRise(vec3 q) { float g = texture(earthTex, q).g; return smoothstep(0.02, 0.36, g) + 0.35 * g; }`;
const COLOUR = /* glsl */ `
  {
    vec3 q = vEarth * vec3(${f(1 / SIZE[0])}, ${f(1 / SIZE[1])}, ${f(1 / SIZE[2])});
    vec4 st = texture(earthTex, q), big = texture(earthTex, q * vec3(0.31, 0.27, 0.31) + 0.37);
    earthGrain = texture(earthTex, q * 2.7 + 0.11).a;
    float worn = clamp(vWear.x * 2.0, 0.0, 1.0), k = vWear.y;
    float plaster = smoothstep(0.3, 0.4, k) * (1.0 - smoothstep(0.6, 0.66, k)), plain = smoothstep(0.66, 0.7, k) * (1.0 - smoothstep(0.85, 0.9, k)), level = smoothstep(0.9, 0.95, k);
    // where the plaster's gone the stones show
    float lost = smoothstep(0.985, 1.035, big.b * 0.7 + big.a * 0.1 + st.b * 0.22 + worn * 0.36);
    earthBare = 1.0 - plaster - plain - level + plaster * lost;
    earthJoint = smoothstep(0.02, 0.3, st.g);
    vec3 own = diffuseColor.rgb;
    // the stones: each a shade of its own, some greyer, some redder
    vec3 stone = mix(own, vec3(0.42, 0.34, 0.23), 0.55 * plaster) * mix(0.62, 1.22, st.r) * (0.84 + 0.32 * earthGrain);
    float hue = fract(st.r * 7.3);
    stone *= mix(vec3(0.95, 1.0, 1.08), vec3(1.07, 0.99, 0.88), hue);
    stone = mix(own * vec3(0.44, 0.40, 0.35), stone, earthJoint);
    // the plaster: clouded, streaked down by the rain, hair cracks, a dark lip round what's fallen
    float streak = texture(earthTex, q * vec3(2.3, 0.13, 2.3) + 0.6).b;
    vec3 coat = own * (0.80 + 0.36 * big.b) * (0.93 + 0.14 * earthGrain) * (1.0 - 0.3 * worn * smoothstep(0.55, 0.8, streak));
    float hair = (1.0 - smoothstep(0.0, 0.05, big.g)) * smoothstep(0.35, 0.6, big.a + worn * 0.3);
    coat *= 1.0 - 0.4 * hair;
    coat *= 1.0 - 0.45 * lost * (1.0 - lost) * 4.0 * plaster;
    vec3 grit = own * (0.80 + 0.4 * earthGrain) * (0.9 + 0.2 * st.b), mud = own * (0.84 + 0.3 * st.b) * (0.93 + 0.14 * earthGrain);
    diffuseColor.rgb = mix(coat * plaster + grit * plain + mud * level, stone, earthBare);
  }`;
const RELIEF = /* glsl */ `
  #include <normal_fragment_maps>
  {
    float ed = length(vViewPosition), near = 1.0 - smoothstep(14.0, 45.0, ed);
    if (near > 0.0) {
      vec3 s = vec3(${f(1 / SIZE[0])}, ${f(1 / SIZE[1])}, ${f(1 / SIZE[2])}), q = vEarth * s;
      vec3 qx = dFdx(vEarth) * s, qy = dFdy(vEarth) * s;
      float h0 = earthRise(q);
      vec2 dh = vec2(earthRise(q + qx) - h0, earthRise(q + qy) - h0) * 0.028 * earthBare;
      dh += vec2(dFdx(earthGrain), dFdy(earthGrain)) * 0.006;
      vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx);
      float det = dot(sx, r1) * faceDirection;
      vec3 g = sign(det) * (dh.x * r1 + dh.y * r2);
      normal = normalize(abs(det) * normal - g * near);
    }
  }`;

let mat: THREE.MeshStandardMaterial | null = null;
/** the skin itself (one for the whole world) */
export function earth(): THREE.MeshStandardMaterial {
  if (mat) return mat;
  mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0 });
  mat.name = "earth";
  mat.onBeforeCompile = sh => {
    // (drawn before the pattern's there: one grey texel)
    TEX.value ??= volume(new Uint8Array([128, 255, 110, 128]), 1, 1, 1);
    sh.uniforms.earthTex = TEX;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 aFx;\nvarying vec3 vEarth;\nvarying vec2 vWear;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvEarth = position; vWear = aFx;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\n${PARS}`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${COLOUR}`)
      .replace("#include <normal_fragment_maps>", RELIEF);
  };
  mat.customProgramCacheKey = () => "earth";
  return lit(mat);
}

/** faces on their way into the Kit: flat ones, a colour at each corner */
export class Faces {
  pos: number[] = []; nor: number[] = []; col: number[] = []; fx: number[] = []; idx: number[] = [];
  /** a quad of a kind (EARTH), `wear` 0 … 1 (a plaster's), turned to face the way (ox, oy, oz) points */
  quad(a: V3, b: V3, c: V3, d: V3, ca: V3, cb: V3, cc: V3, cd: V3, ox: number, oy: number, oz: number, kind: number, wear = 0): void {
    const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-6) return;
    const back = nx * ox + ny * oy + nz * oz < 0, s = back ? -1 / l : 1 / l, i = this.pos.length / 3;
    nx *= s; ny *= s; nz *= s;
    this.pos.push(...a, ...b, ...c, ...d); this.col.push(...ca, ...cb, ...cc, ...cd);
    for (let k = 0; k < 4; k++) { this.nor.push(nx, ny, nz); this.fx.push(wear / 2, kind); }
    if (back) this.idx.push(i, i + 2, i + 1, i, i + 3, i + 2); else this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** into the Kit at a level of detail */
  put(k: Kit, lod: 0 | 1 | 2): void {
    if (!this.idx.length) return;
    k.lod(lod);
    k.mesh(this.pos, this.nor, this.col, this.fx, this.idx);
    this.pos = []; this.nor = []; this.col = []; this.fx = []; this.idx = [];
  }
}
