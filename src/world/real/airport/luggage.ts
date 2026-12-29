/**
 * What the terminal's people have with them: cases on wheels, backpacks, trolleys with bags on them, phones,
 * boards with a name, and the soft dark under everybody's feet. One shape each, drawn as often as it's needed.
 */
import * as THREE from "three";
import { LIGHT_HEAD, lightOf } from "./Bodies";
import { LIT, PHONE } from "../../../engine/phone/body";
import { rng } from "./folk";

/** boxes with their edges taken off, wheels and bars, put together as one shape; `tint`: how much of the colour each part takes (the rest's its own) */
class Shape {
  readonly pos: number[] = []; readonly nor: number[] = []; readonly col: number[] = []; readonly idx: number[] = [];
  private face(p: readonly number[][], n: readonly number[], c: readonly number[]): void { const k = this.pos.length / 3; for (const q of p) { this.pos.push(q[0]!, q[1]!, q[2]!); this.nor.push(n[0]!, n[1]!, n[2]!); this.col.push(...c); } for (let i = 2; i < p.length; i++) this.idx.push(k, k + i - 1, k + i); }
  /** a box about (x, y, z), w across, h high, d deep, its upright edges and rims cut off by `r` */
  box(x: number, y: number, z: number, w: number, h: number, d: number, c: string, tint = 0, r = 0): this {
    const C = new THREE.Color(c), q = [C.r, C.g, C.b, tint], a = w / 2, b = h / 2, e = d / 2;
    const ring = (y0: number, k: number): number[][] => { const A = a - k, E = e - k, s = Math.max(0.0005, r * 0.9); return [[A, y0, -E + s], [A, y0, E - s], [A - s, y0, E], [-A + s, y0, E], [-A, y0, E - s], [-A, y0, -E + s], [-A + s, y0, -E], [A - s, y0, -E]].map(p => [x + p[0]!, y + p[1]!, z + p[2]!]); };
    if (!r) { const P = (i: number, j: number, k: number): number[] => [x + i * a, y + j * b, z + k * e]; for (const s of [1, -1]) { const f = (l: number[][]): number[][] => s > 0 ? l : l.reverse(); this.face(f([P(s, -1, -1 * s * s), P(s, 1, -1), P(s, 1, 1), P(s, -1, 1)]), [s, 0, 0], q); this.face(f([P(-1, s, -1), P(-1, s, 1), P(1, s, 1), P(1, s, -1)]), [0, s, 0], q); this.face(f([P(-1, -1, s), P(1, -1, s), P(1, 1, s), P(-1, 1, s)]), [0, 0, s], q); } return this; }
    const rows = [ring(-b, r), ring(-b + r, 0), ring(b - r, 0), ring(b, r)];
    for (let j = 0; j < 3; j++) for (let i = 0; i < 8; i++) { const i1 = (i + 1) % 8, A = rows[j]![i]!, B = rows[j]![i1]!, D = rows[j + 1]![i1]!, E = rows[j + 1]![i]!; const u = [B[0]! - A[0]!, B[1]! - A[1]!, B[2]! - A[2]!], v = [E[0]! - A[0]!, E[1]! - A[1]!, E[2]! - A[2]!], n = [v[1]! * u[2]! - v[2]! * u[1]!, v[2]! * u[0]! - v[0]! * u[2]!, v[0]! * u[1]! - v[1]! * u[0]!], l = Math.hypot(n[0]!, n[1]!, n[2]!) || 1, m = (A[0]! + D[0]!) / 2 - x, o = (A[2]! + D[2]!) / 2 - z, s = n[0]! * m + n[2]! * o < 0 ? -1 : 1; this.face(s > 0 ? [A, E, D, B] : [A, B, D, E], [n[0]! / l * s, n[1]! / l * s, n[2]! / l * s], q); }
    this.face([...rows[3]!].reverse(), [0, 1, 0], q); this.face(rows[0]!, [0, -1, 0], q);
    return this;
  }
  /** round, about the upright middle: its outline as [how far out, how high], from below and inwards */
  turned(line: readonly (readonly [number, number])[], n: number, c: string, tint = 0): this {
    const C = new THREE.Color(c); for (let i = 0; i + 1 < line.length; i++) {
      const [r0, y0] = line[i]!, [r1, y1] = line[i + 1]!, l = Math.hypot(r1 - r0, y1 - y0) || 1, out = (y1 - y0) / l, up = (r0 - r1) / l, k = this.pos.length / 3;
      for (let q = 0; q <= n; q++) { const a = q / n * Math.PI * 2, x = Math.sin(a), z = Math.cos(a); for (const [r, y] of [[r0, y0], [r1, y1]] as const) { this.pos.push(x * r, y, z * r); this.nor.push(x * out, up, z * out); this.col.push(C.r, C.g, C.b, tint); } if (q < n) this.idx.push(k + q * 2, k + q * 2 + 2, k + q * 2 + 3, k + q * 2, k + q * 2 + 3, k + q * 2 + 1); }
    }
    return this;
  }
  done(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute("aCol", new THREE.Float32BufferAttribute(this.col, 4)); g.setIndex(this.idx); return g;
  }
}
const GREY = "#3a3d42", STEEL = "#a9adb0", RUBBER = "#17181a";
/** a case standing on its wheels at (0, 0, 0), its handle drawn up over its back (−z) */
const caseShape = (): THREE.BufferGeometry => {
  const s = new Shape(); s.box(0, 0.36, 0, 0.42, 0.62, 0.25, "#ffffff", 1, 0.035);
  for (const y of [0.2, 0.36, 0.52]) s.box(0, y, 0.127, 0.3, 0.018, 0.008, "#d8d8d8", 0.85);
  for (const x of [-0.17, 0.17]) for (const z of [-0.08, 0.08]) s.box(x, 0.028, z, 0.03, 0.056, 0.05, RUBBER);
  for (const x of [-0.09, 0.09]) s.box(x, 0.84, -0.1, 0.014, 0.36, 0.014, STEEL); s.box(0, 1.02, -0.1, 0.21, 0.03, 0.026, GREY);
  s.box(0, 0.69, 0, 0.14, 0.02, 0.03, GREY); return s.done();
};
/** one lying down on a belt, no handle out */
const lyingShape = (): THREE.BufferGeometry => { const s = new Shape(); s.box(0, 0.13, 0, 0.42, 0.25, 0.64, "#ffffff", 1, 0.035).box(0, 0.262, 0.12, 0.3, 0.008, 0.018, "#d8d8d8", 0.85).box(0, 0.262, -0.06, 0.3, 0.008, 0.018, "#d8d8d8", 0.85).box(0.05, 0.27, 0.25, 0.06, 0.012, 0.1, "#f3f1ea"); for (const x of [-0.17, 0.17]) s.box(x, 0.13, 0.335, 0.03, 0.09, 0.05, RUBBER); return s.done(); };
/** on somebody's back: its middle at (0, 0, 0), the back at +z */
const packShape = (): THREE.BufferGeometry => new Shape().box(0, 0, -0.09, 0.3, 0.44, 0.17, "#ffffff", 1, 0.05).box(0, -0.08, -0.195, 0.22, 0.2, 0.06, "#cfcfcf", 0.8, 0.025).box(-0.105, 0.02, 0.0, 0.05, 0.42, 0.02, GREY).box(0.105, 0.02, 0.0, 0.05, 0.42, 0.02, GREY).box(0, 0.235, -0.05, 0.06, 0.03, 0.02, GREY).done();
/** pushed from (0, 0, 0), its bar at 1.03 m, the load before it (+z) */
const trolleyShape = (): THREE.BufferGeometry => {
  const s = new Shape(); s.box(0, 1.03, 0.36, 0.56, 0.035, 0.035, RUBBER, 0, 0.012);
  for (const x of [-0.26, 0.26]) { s.box(x, 0.62, 0.4, 0.028, 0.82, 0.028, STEEL); s.box(x * 0.94, 0.19, 0.83, 0.028, 0.028, 0.9, STEEL); }
  s.box(0, 0.6, 0.41, 0.5, 0.02, 0.02, STEEL); s.box(0, 0.18, 0.85, 0.5, 0.02, 0.86, STEEL); s.box(0, 0.86, 0.42, 0.5, 0.15, 0.012, "#1f6f78");
  for (const [x, z] of [[-0.24, 0.46], [0.24, 0.46], [0, 1.2]] as const) s.box(x, 0.08, z, 0.04, 0.16, 0.16, RUBBER, 0, 0.03);
  s.box(0, 0.33, 0.8, 0.46, 0.27, 0.68, "#ffffff", 1, 0.035).box(0.02, 0.59, 0.79, 0.44, 0.24, 0.6, "#8d8f94", 0.45, 0.035).box(-0.04, 0.83, 0.72, 0.36, 0.23, 0.42, "#c9b08a", 0.25, 0.07); return s.done();
};
/** a cleaner's cart, pushed from (0, 0, 0): a bucket and mop before, a yellow sack behind, sprays and cloths on its shelf */
const cartShape = (): THREE.BufferGeometry => { const s = new Shape(); s.box(0, 1.03, 0.36, 0.5, 0.035, 0.035, GREY, 0, 0.012).box(0, 0.2, 0.84, 0.5, 0.05, 1.0, GREY).box(0, 0.62, 0.58, 0.46, 0.7, 0.4, "#d9a92c", 0, 0.05).box(0, 0.985, 0.58, 0.49, 0.03, 0.43, GREY).box(0, 0.36, 1.08, 0.4, 0.3, 0.42, "#1f6f78", 0, 0.03).box(0, 0.6, 1.02, 0.3, 0.12, 0.16, "#d9a92c", 0, 0.02).box(0.12, 0.95, 1.12, 0.03, 1.2, 0.03, STEEL).box(0.12, 0.44, 1.12, 0.12, 0.12, 0.16, "#d8d8d8", 0, 0.02).box(-0.18, 0.78, 0.86, 0.12, 0.2, 0.14, "#7fb6bd", 0, 0.02).box(0.02, 0.74, 0.86, 0.09, 0.22, 0.09, "#f3f1ea", 0, 0.02); for (const x of [-0.24, 0.24]) for (const z of [0.42, 1.26]) s.box(x, 0.08, z, 0.04, 0.16, 0.16, RUBBER, 0, 0.03); return s.done(); };
/** a tray with a plate, a bowl and a napkin on it; a cup, held at (0, 0, 0) (`CUP` over what it stands on); and its saucer */
const trayShape = (): THREE.BufferGeometry => new Shape().box(0, 0.006, 0, 0.27, 0.012, 0.21, "#7a4a2c", 0, 0).box(-0.035, 0.02, 0.0, 0.15, 0.014, 0.15, "#f6f2ea", 0, 0.004).box(-0.035, 0.038, 0.0, 0.095, 0.03, 0.09, "#c98a3c", 0, 0.01).box(-0.05, 0.055, 0.02, 0.04, 0.012, 0.04, "#6f8f3c").box(0.09, 0.017, -0.045, 0.06, 0.008, 0.09, "#ffffff").box(0.09, 0.023, -0.045, 0.012, 0.004, 0.085, STEEL).done();
export const CUP = 0.055;
const saucerShape = (): THREE.BufferGeometry => new Shape().box(0, 0.006, 0, 0.13, 0.01, 0.13, "#f6f2ea", 0, 0.003).done();
const cupShape = (): THREE.BufferGeometry => new Shape().turned([[0, -0.045], [0.025, -0.045], [0.028, -0.041], [0.036, 0.045], [0.033, 0.045], [0.031, 0.036]], 14, "#ffffff", 0.35).turned([[0.032, 0.037], [0, 0.037]], 14, "#3a2416").done();
const phoneShape = (): THREE.BufferGeometry => new Shape().box(0, 0, 0, PHONE.w, PHONE.h, PHONE.d, "#16181b", 0, 0).box(0, 0, PHONE.d / 2 + 0.0002, LIT.w, LIT.h, 0.0005, "#9fc4d6").done();
const plateShape = (): THREE.BufferGeometry => { const g = new THREE.PlaneGeometry(0.46, 0.3), n = g.attributes.position!.count; g.setAttribute("aCol", new THREE.Float32BufferAttribute(new Array(n * 4).fill(0).map((_, i) => i % 4 === 3 ? 0 : 1), 4)); return g; };

/** lit as the halls are, each one its own colour (instanceColor) where the shape says so */
function material(map: THREE.Texture | null = null): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.55, map, side: map ? THREE.DoubleSide : THREE.FrontSide });
  m.customProgramCacheKey = () => `terminal bags ${!!map}`;
  m.onBeforeCompile = sh => {
    lightOf(sh.uniforms);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 aCol; varying vec3 vOwn;" + (map ? " attribute float aTile;" : ""))
      .replace("#include <uv_vertex>", map ? "#include <uv_vertex>\nvMapUv = vec2(uv.x, (uv.y + 11.0 - aTile) / 12.0);" : "#include <uv_vertex>")
      .replace("#include <color_vertex>", "vOwn = aCol.rgb;\n#ifdef USE_INSTANCING_COLOR\nvOwn *= mix(vec3(1.0), instanceColor, aCol.a);\n#endif");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vOwn;\n${LIGHT_HEAD}`).replace("#include <color_fragment>", "diffuseColor.rgb *= vOwn;")
      .replace("#include <opaque_fragment>", "outgoingLight = hallLight(transformDirectionByInverseViewMatrix(normal, viewMatrix)) * diffuseColor.rgb + (reflectedLight.directDiffuse * 0.4 + reflectedLight.directSpecular * 0.4 + reflectedLight.indirectSpecular * 0.25);\n#include <opaque_fragment>");
  };
  return m;
}
const CASES = ["#1f2a3d", "#2b2d31", "#7b1f2b", "#8f9397", "#c8a24a", "#1f6f78", "#3a4f3a", "#b9bcc0", "#5b3a2c", "#c4562f", "#4d5f86", "#d9d4c7", "#6b4a72", "#23262b"], PACKS = ["#23262b", "#3b4a5c", "#5c6b4f", "#7a2f2f", "#c79a3a", "#4a4e55", "#2f6f73"];
export const caseColour = (seed: number): THREE.Color => new THREE.Color(CASES[Math.floor(rng(seed ^ 0x77)() * CASES.length)]!);
export const packColour = (seed: number): THREE.Color => new THREE.Color(PACKS[Math.floor(rng(seed ^ 0x79)() * PACKS.length)]!);

/** the names on the boards, one under another */
function namesTile(names: readonly string[], todo: (() => void)[]): THREE.Texture {
  const c = document.createElement("canvas"); c.width = 256; c.height = 1920; const g = c.getContext("2d")!;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  for (let k = 0; k < 12; k++) todo.push(() => {
    const y = k * 160, n = names[k % names.length]!, ar = /[\u0600-\u06ff]/.test(n); g.fillStyle = k % 3 === 0 ? "#f4f1e8" : k % 3 === 1 ? "#ffffff" : "#efe9da"; g.fillRect(0, y, 256, 160);
    g.fillStyle = k % 2 ? "#1d6a70" : "#7c2f3a"; g.fillRect(0, y + 146, 256, 14); g.fillStyle = "#15181b"; g.textAlign = "center"; g.textBaseline = "middle"; g.direction = ar ? "rtl" : "ltr";
    let s = 46; do { g.font = `700 ${s}px "Segoe UI", "Noto Sans Arabic", Arial, sans-serif`; s -= 2; } while (g.measureText(n).width > 236 && s > 14); g.fillText(n, 128, y + 74); if (k === 11) t.needsUpdate = true;
  });
  return t;
}
function soft(): THREE.Texture {
  const n = 32, a = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) { const x = (i % n + 0.5) / n * 2 - 1, y = (Math.floor(i / n) + 0.5) / n * 2 - 1, d = Math.max(0, 1 - Math.hypot(x, y)); a[i * 4 + 3] = 255 * d * d * (3 - 2 * d); } const t = new THREE.DataTexture(a, n, n); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

export type Thing = "case" | "lying" | "pack" | "trolley" | "phone" | "board" | "cart" | "tray" | "cup" | "saucer" | "dark";
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3();
export class Luggage {
  readonly group = new THREE.Group();
  private readonly of = new Map<Thing, THREE.InstancedMesh>();
  private readonly mats: THREE.Material[] = [];
  triangles = 0;
  /** the boards' names still to be written, one a frame */
  private readonly todo: (() => void)[] = [];
  constructor(names: readonly string[], many: Record<Thing, number>) {
    this.group.name = "terminal luggage"; const m = material(); this.mats.push(m);
    const add = (k: Thing, g: THREE.BufferGeometry, mat: THREE.Material, colour: boolean): THREE.InstancedMesh => {
      const e = new THREE.InstancedMesh(g, mat, many[k]); e.name = `terminal ${k}`; e.count = 0; e.frustumCulled = false; e.castShadow = e.receiveShadow = false; e.instanceMatrix.setUsage(THREE.DynamicDrawUsage); e.visible = false;
      if (colour) { e.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(many[k] * 3).fill(1), 3); e.instanceColor.setUsage(THREE.DynamicDrawUsage); } this.of.set(k, e); this.group.add(e); return e;
    };
    add("case", caseShape(), m, true); add("lying", lyingShape(), m, true); add("pack", packShape(), m, true); add("trolley", trolleyShape(), m, true); add("phone", phoneShape(), m, true); add("cart", cartShape(), m, true); add("tray", trayShape(), m, true); add("cup", cupShape(), m, true); add("saucer", saucerShape(), m, false);
    const names_ = material(namesTile(names, this.todo)); names_.roughness = 0.8; this.mats.push(names_); const b = add("board", plateShape(), names_, false); b.geometry.setAttribute("aTile", new THREE.InstancedBufferAttribute(new Float32Array(many.board), 1));
    const dark = new THREE.MeshBasicMaterial({ color: 0x0c0a08, map: soft(), transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); this.mats.push(dark);
    const q = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), d = add("dark", q, dark, false); d.renderOrder = 1;
  }
  begin(): void { this.todo.shift()?.(); for (const e of this.of.values()) e.count = 0; }
  /** one of them, there: turned by `yaw`, tipped forward by `pitch`, over by `roll` */
  put(k: Thing, x: number, y: number, z: number, yaw: number, pitch = 0, roll = 0, sx = 1, sy = sx, sz = sx, colour: THREE.Color | null = null, tile = 0): void {
    const e = this.of.get(k)!; if (e.count >= e.instanceMatrix.count) return;
    M.compose(P.set(x, y, z), Q.setFromEuler(E.set(pitch, yaw, roll, "YXZ")), S.set(sx, sy, sz)); e.setMatrixAt(e.count, M); if (e.instanceColor && colour) e.setColorAt(e.count, colour); if (k === "board") (e.geometry.attributes.aTile!.array as Float32Array)[e.count] = tile; e.count++;
  }
  /** the same, turned any way */
  lay(k: Thing, at: THREE.Vector3, turn: THREE.Quaternion, size = 1, colour: THREE.Color | null = null): void { const e = this.of.get(k)!; if (e.count >= e.instanceMatrix.count) return; e.setMatrixAt(e.count, M.compose(at, turn, S.setScalar(size))); if (e.instanceColor && colour) e.setColorAt(e.count, colour); e.count++; }
  end(): void { this.triangles = 0; for (const [k, e] of this.of) { e.visible = e.count > 0; if (!e.count) continue; e.instanceMatrix.needsUpdate = true; if (e.instanceColor) e.instanceColor.needsUpdate = true; if (k === "board") e.geometry.attributes.aTile!.needsUpdate = true; this.triangles += e.count * (e.geometry.index!.count / 3); } }
  dispose(): void { for (const e of this.of.values()) { e.geometry.dispose(); e.dispose(); } for (const m of this.mats) { (m as THREE.MeshBasicMaterial).map?.dispose(); m.dispose(); } this.group.removeFromParent(); }
}
