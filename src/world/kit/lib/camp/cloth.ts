import * as THREE from "three";
import { ENV, lit } from "../../../env/shared";
import { Kit } from "../../Kit";
import { paintWeave, SIDE, WEAVE, WEAVES, type Weave } from "./weaves";

/**
 * A camp's cloth and iron: one skin of the Kit's for all of it (canvas, Sadu, carpets, cushions, corrugated iron …), so a
 * whole camp's is a mesh or two; and a second one for its chain-link, which you see through.
 *
 * Every corner carries, in the few bytes the Kit keeps for one: where it is on its own piece of cloth (across and up it, 0 … 1:
 * the colour's red and green), which weave and which dye (its blue), how many times the picture goes across the piece and up it
 * (the gloss's place), and how brightly the lamps by it light it after dark, which is worked out as the camp's built
 * (the glow's place). See-through canvas has the sun on its other side in it, too.
 */
export type V3 = readonly [number, number, number];

/** the dyes, by number (sRGB): what a neutral weave's coloured with */
export const DYES = ["#ffffff", "#f3ecdb", "#e4d7b8", "#d8c49a", "#e0ab4c", "#8a2a2c", "#b9342c", "#3a3330", "#5c7c62", "#33503f", "#3f6d8c", "#b9c1c4", "#a9c3cd", "#8a6748", "#7d8488", "#c98a5a"] as const;
export const DYE = { plain: 0, white: 1, cream: 2, sand: 3, yellow: 4, wine: 5, red: 6, black: 7, green: 8, forest: 9, blue: 10, grey: 11, sky: 12, brown: 13, steel: 14, clay: 15 } as const;
export type Dye = keyof typeof DYE;

// ---- the skin ------------------------------------------------------------------------------------------------------------

const TEX = { value: null as THREE.DataArrayTexture | null };
let bytes: Uint8Array | null = null;
/** the pictures, one a step (each a couple of milliseconds); they're made once */
function* steps(): Generator<void, void, unknown> {
  if (TEX.value) return;
  const b = (bytes ??= new Uint8Array(WEAVES * SIDE * SIDE * 4));
  for (const n of Object.keys(WEAVE) as Weave[]) {
    if (TEX.value) return;
    if (b[(WEAVE[n] * SIDE * SIDE + SIDE * SIDE / 2 + SIDE / 2) * 4] === 0) paintWeave(n, b);
    yield;
  }
  const t = new THREE.DataArrayTexture(b, SIDE, SIDE, WEAVES);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  // (the card has them now: ours can go)
  t.onUpdate = () => { bytes = null; t.image.data = null as never; t.onUpdate = null; };
  TEX.value = t;
}

function clothMaterial(name: string, wire: boolean): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, transparent: wire, depthWrite: !wire, side: wire ? THREE.DoubleSide : THREE.FrontSide });
  m.name = name;
  m.defines = { ...m.defines, CAMP_CLOTH: 1 };
  m.onBeforeCompile = sh => {
    if (!TEX.value) for (const s = steps(); !s.next().done;);
    sh.uniforms.campTex = TEX;
    sh.uniforms.campDye = { value: DYES.map(c => new THREE.Color(c)) };
    sh.uniforms.uCampSun = ENV.lightCol; sh.uniforms.uCampSky = ENV.lightSky;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 color;\nattribute vec2 aFx;\nvarying vec3 vWeave;\nflat varying vec4 vPiece;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        { float code = floor(aFx.y * 255.0 + 0.5), kind = floor(color.b * 255.0 + 0.5), up = mod(code, 8.0);
          vWeave = vec3(color.rg, aFx.x);
          vPiece = vec4(max(1.0, floor(code / 8.0)), up < 0.5 ? 0.5 : up, floor(kind / 16.0), mod(kind, 16.0)); }`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
        precision highp sampler2DArray;
        uniform sampler2DArray campTex;
        uniform vec3 campDye[16];
        uniform vec3 uCampSun, uCampSky;
        varying vec3 vWeave;
        flat varying vec4 vPiece;
        float campRise = 0.5;`)
      .replace("#include <color_fragment>", `
        { vec4 t = texture(campTex, vec3(vWeave.xy * vPiece.xy, vPiece.z));
          campRise = t.a;
          diffuseColor.rgb = t.rgb * campDye[int(vPiece.w + 0.5)];
          ${wire ? "diffuseColor.a = t.a; if (t.a < 0.02) discard;" : ""} }`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        if (vPiece.z > 10.5 && vPiece.z < 12.5) roughnessFactor = 0.55;`)
      .replace("#include <normal_fragment_maps>", wire ? "#include <normal_fragment_maps>" : `#include <normal_fragment_maps>
        { // (what stands proud catches the light: near by only)
          float near = 1.0 - smoothstep(10.0, 34.0, length(vViewPosition));
          if (near > 0.0) {
            vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx);
            float det = dot(sx, r1) * faceDirection, deep = vPiece.z > 10.5 && vPiece.z < 11.5 ? 0.02 : 0.007;
            vec2 dh = clamp(vec2(dFdx(campRise), dFdy(campRise)), -0.35, 0.35) * deep * near;
            normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2));
          } }`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        { // the lamps by it, after dark
          totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.70, 0.40) * vWeave.z * vWeave.z * 2.4 * uEnvNight;
          // canvas and shade net let the day through from the other side
          if (vPiece.z < 0.5 || vPiece.z > 12.5) totalEmissiveRadiance += diffuseColor.rgb * (uCampSun * 0.07 + uCampSky * 0.10) * vec3(1.0, 0.92, 0.76); }`);
  };
  m.customProgramCacheKey = () => name;
  return lit(m);
}
let cloth: THREE.MeshStandardMaterial | null = null, link: THREE.MeshStandardMaterial | null = null;
Kit.SKINS.set("camp", { material: () => (cloth ??= clothMaterial("camp", false)), steps });
Kit.SKINS.set("camplink", { material: () => (link ??= clothMaterial("camplink", true)), steps });

// ---- cutting it out --------------------------------------------------------------------------------------------------------

/** a lamp near the cloth: where, and how strong (1: a bare bulb a metre off) */
export type Lamp = readonly [x: number, y: number, z: number, k: number];

export interface Piece {
  weave: Weave;
  dye?: Dye;
  /** how many times the picture goes across it (1 … 31) and up it (0.5, 1 … 7) */
  across?: number;
  up?: number;
  /** its light after dark: 0 … 1 all over, and what the lamps near it give it (`Cloth.lamps`), so many times (less than 0: through it, from its other side) */
  glow?: number;
  lamps?: number;
  /** seen from behind as well */
  both?: boolean;
}

const unit = (v: number) => Math.min(1, Math.max(0, v));

export class Cloth {
  /** the lamps that light what's cut from here on */
  lamps: readonly Lamp[] = [];
  private pos: number[] = []; private nor: number[] = []; private col: number[] = []; private fx: number[] = []; private idx: number[] = [];
  constructor(private readonly k: Kit) {}

  /** how brightly the lamps light a spot there that faces (nx, ny, nz) */
  light(x: number, y: number, z: number, nx: number, ny: number, nz: number): number {
    let e = 0;
    for (const [lx, ly, lz, k] of this.lamps) {
      const dx = lx - x, dy = ly - y, dz = lz - z, d2 = dx * dx + dy * dy + dz * dz + 0.15, d = Math.sqrt(d2);
      e += k * (0.25 + 0.75 * Math.max(0, (dx * nx + dy * ny + dz * nz) / d)) / d2;
    }
    // (the shader squares it)
    return Math.sqrt(unit(e * 0.55));
  }

  /**
   * A piece of cloth `nu` × `nv` patches, `at(u, v)` giving its corners (u across, v up, 0 … 1); its outside is the side
   * from which u goes right as v goes up. Its creases are smooth.
   */
  sheet(p: Piece, nu: number, nv: number, at: (u: number, v: number) => V3): void {
    const grid: V3[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) grid.push(at(i / nu, j / nv));
    const G = (i: number, j: number) => grid[j * (nu + 1) + i]!;
    const code = (Math.min(31, Math.max(1, Math.round(p.across ?? 1))) * 8 + ((p.up ?? 1) < 0.75 ? 0 : Math.min(7, Math.round(p.up ?? 1)))) / 255, kind = (WEAVE[p.weave] * 16 + DYE[p.dye ?? "plain"]) / 255;
    for (const back of p.both ? [false, true] : [false]) {
      const base = this.pos.length / 3, s = back ? -1 : 1;
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        const c = G(i, j), l = G(Math.max(0, i - 1), j), r = G(Math.min(nu, i + 1), j), d = G(i, Math.max(0, j - 1)), t = G(i, Math.min(nv, j + 1));
        const ax = r[0] - l[0], ay = r[1] - l[1], az = r[2] - l[2], bx = t[0] - d[0], by = t[1] - d[1], bz = t[2] - d[2];
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        const q = Math.hypot(nx, ny, nz);
        if (q > 1e-9) { nx *= s / q; ny *= s / q; nz *= s / q; } else { nx = 0; ny = s; nz = 0; }
        const o = back ? -0.012 : 0;
        this.pos.push(c[0] + nx * -o, c[1] + ny * -o, c[2] + nz * -o);
        this.nor.push(nx, ny, nz);
        this.col.push(i / nu, j / nv, kind);
        this.fx.push(unit((p.glow ?? 0) + (p.lamps ? this.light(c[0], c[1], c[2], nx * Math.sign(p.lamps), ny * Math.sign(p.lamps), nz * Math.sign(p.lamps)) * Math.abs(p.lamps) : 0)), code);
      }
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
        const a = base + j * (nu + 1) + i, b = a + 1, e = a + nu + 1, f = e + 1;
        if (back) this.idx.push(a, f, b, a, e, f); else this.idx.push(a, b, f, a, f, e);
      }
    }
  }

  /** a flat four-cornered piece: from its bottom left, round (as you look at its outside) */
  quad(p: Piece, a: V3, b: V3, c: V3, d: V3, nu = 1, nv = 1): void {
    this.sheet(p, nu, nv, (u, v) => {
      const m = (i: 0 | 1 | 2) => (a[i] * (1 - u) + b[i] * u) * (1 - v) + (d[i] * (1 - u) + c[i] * u) * v;
      return [m(0), m(1), m(2)];
    });
  }

  /** a rug: its middle, turned `yaw`, `w` along its pattern and `d` across, a finger thick */
  rug(p: Piece, x: number, y: number, z: number, w: number, d: number, yaw = 0, nu = 1, nv = 1): void {
    const c = Math.cos(yaw), s = Math.sin(yaw), at = (u: number, v: number): V3 => [x + u * c + v * s, y, z - u * s + v * c];
    this.quad(p, at(-w / 2, d / 2), at(w / 2, d / 2), at(w / 2, -d / 2), at(-w / 2, -d / 2), nu, nv);
  }

  /** a stuffed block (a mattress, a cushion, an arm rest): its foot's middle, turned `yaw`; `puff`: how much its top swells, m */
  block(p: Piece, x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0, puff = 0.03, lean = 0): void {
    const c = Math.cos(yaw), s = Math.sin(yaw), at = (u: number, v: number, t: number): V3 => { const q = v - lean * t; return [x + u * c + q * s, y + t, z - u * s + q * c]; };
    const e = Math.min(0.05, h * 0.3, d * 0.3, w * 0.3), W = w / 2, D = d / 2, side = { ...p, up: Math.max(0.5, Math.round(h / d)), across: p.across };
    const n = puff > 0 ? 2 : 1, top = (u: number, v: number) => h + puff * (1 - (2 * u - 1) ** 2) * (1 - (2 * v - 1) ** 2);
    this.sheet(p, n, n, (u, v) => at(-W + e + (w - 2 * e) * u, D - e - (d - 2 * e) * v, top(u, v)));
    for (const [ax, az, bx, bz, ex, ez] of [[-W, D, W, D, 0, -1], [W, D, W, -D, -1, 0], [W, -D, -W, -D, 0, 1], [-W, -D, -W, D, 1, 0]] as const) {
      const along = Math.abs(bx - ax) > Math.abs(bz - az) ? 1 : 0, sx = Math.sign(bx - ax), sz = Math.sign(bz - az), q = { ...side, across: along ? p.across : 1 };
      this.sheet(q, 1, 2, (u, v) => { const k = v === 1 ? e : 0, t = v === 0 ? 0 : v === 1 ? h : h - e; return at(ax + (bx - ax) * u + sx * (u ? -k : k) + ex * k, az + (bz - az) * u + sz * (u ? -k : k) + ez * k, t); });
    }
  }

  /** a round pillow or a bolster lying along its own x */
  roll(p: Piece, x: number, y: number, z: number, r: number, len: number, yaw = 0, n = 8): void {
    const c = Math.cos(yaw), s = Math.sin(yaw), at = (u: number, a: number, k: number): V3 => { const v = Math.cos(a) * r * k; return [x + u * c + v * s, y + r + Math.sin(a) * r * k, z - u * s + v * c]; };
    this.sheet(p, 3, n, (u, v) => at((u - 0.5) * len, v * Math.PI * 2, u === 0 || u === 1 ? 0.82 : 1));
    for (const e of [-1, 1]) this.sheet({ ...p, across: 1, up: 0.5 }, n, 1, (u, v) => at(e * (len / 2 + 0.02 * v), -e * u * Math.PI * 2, 0.82 * (1 - v)));
  }

  /** all that's cut so far, into the Kit at a level of detail (see-through wire apart) */
  put(lod: 0 | 1 | 2, skin: "camp" | "camplink" = "camp"): void {
    if (!this.idx.length) return;
    this.k.lod(lod);
    this.k.skin(Kit.SKINS.get(skin)!.material());
    this.k.mesh(this.pos, this.nor, this.col, this.fx, this.idx);
    this.k.skin(null);
    this.pos = []; this.nor = []; this.col = []; this.fx = []; this.idx = [];
  }
}
