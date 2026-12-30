/**
 * The fences round Al-Bariq and round its weapons store: two lines of posts, rails and chain link with a coil of razor wire along
 * the top, a patrol road between them and the desert. One length of it, 12 m, drawn over and over (instanced, in stretches let go
 * by themselves); the link and the wire are worked out in the shader, thin wires close by, a grey veil further off.
 */
import * as THREE from "three";
import { lit } from "../../../env/shared";
import { Kit, type KitSolid } from "../../../kit/Kit";
import { BASE, GATE, toWorldUV, type P2 } from "./layout";

const LONG = 12, HIGH = 2.9, PER = 28;
/** each fence: its corners round, its openings [u, v, how wide] */
export const FENCES: { id: string; pts: P2[]; gaps: [number, number, number][] }[] = (() => {
  const ring = (u0: number, v0: number, u1: number, v1: number): P2[] => [[u0, v0], [u1, v0], [u1, v1], [u0, v1], [u0, v0]], { hu, hv } = BASE;
  return [
    { id: "outer", pts: ring(-hu, -hv, hu, hv), gaps: [[GATE.u, hv, 17]] },
    { id: "inner", pts: ring(-hu + 22, -hv + 22, hu - 22, hv - 22), gaps: [[GATE.u, hv - 22, 17]] },
    { id: "store", pts: ring(1108, 536, 1642, 1152), gaps: [[1130, 536, 12], [1375, 1152, 10]] },
  ];
})();
/** a fence as its lengths: middle, half-length, turn (its x along it) */
export function* lengths(): Generator<{ u: number; v: number; half: number; turn: number; id: string }> {
  for (const f of FENCES) for (let i = 1; i < f.pts.length; i++) {
    const [a, b] = f.pts[i - 1]!, [c, d] = f.pts[i]!, L = Math.hypot(c - a, d - b), du = (c - a) / L, dv = (d - b) / L, cuts: [number, number][] = [];
    for (const [u, v, w] of f.gaps) { const s = (u - a) * du + (v - b) * dv; if (Math.abs((u - a) * dv - (v - b) * du) < 1 && s > 0 && s < L) cuts.push([s - w / 2, s + w / 2]); }
    let from = 0;
    for (const [s, e] of [...cuts.sort((p, q) => p[0] - q[0]), [L, L] as [number, number]]) {
      const n = Math.max(1, Math.round((s - from) / LONG)), l = (s - from) / n;
      for (let k = 0; k < n; k++) { const m = from + l * (k + 0.5); yield { u: a + du * m, v: b + dv * m, half: l / 2, turn: Math.atan2(-dv, du), id: f.id }; }
      from = e;
    }
  }
}

let mesh: THREE.MeshStandardMaterial | null = null;
/** the link and the wire: uv in metres along and up; past 10 up it's the coil's */
function linkMaterial(): THREE.MeshStandardMaterial {
  if (mesh) return mesh;
  const m = mesh = new THREE.MeshStandardMaterial({ color: "#9aa1a3", roughness: 0.6, metalness: 0.2, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  m.name = "air base: chain link";
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vLk;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvLk = uv;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vLk;").replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
      {
        float px = max(length(dFdx(vLk)), length(dFdy(vLk))), a;
        if (vLk.y < 9.0) {
          vec2 d = vec2(vLk.x + vLk.y, vLk.x - vLk.y) / 0.085, f = abs(fract(d) - 0.5); float e = 0.5 - max(f.x, f.y), w = 0.0042 / 0.085, p = px / 0.085;
          a = mix((1.0 - smoothstep(w, w + max(p, 0.02), e)) * min(1.0, 0.02 / max(px, 0.0001) * 0.5 + 0.35), 0.17, smoothstep(0.35, 1.1, p));
        } else {
          // the coil: rings 70 cm across, one every 24 cm, leaning past one another
          float y = (vLk.y - 10.0) - 0.36, x = vLk.x / 0.24, w = max(px * 0.8, 0.008); a = 0.0;
          for (float i = -2.0; i <= 2.0; i++) { float c = (floor(x) + i + 0.5) * 0.24, r = length(vec2((vLk.x - c) * 1.25 + y * 0.15, y)); a = max(a, 1.0 - smoothstep(w * 0.4, w * 1.4, abs(r - 0.33))); }
          a = mix(a * min(1.0, 0.012 / px + 0.25), 0.26 * (1.0 - smoothstep(0.30, 0.37, abs(y))), smoothstep(0.02, 0.07, px));
          diffuseColor.rgb *= 1.15;
        }
        diffuseColor.a = a;
        if (a < 0.02) discard;
      }`);
  };
  m.customProgramCacheKey = () => "bariq-link";
  return lit(m);
}
/** one length, 12 m along x: kerb, posts, rails, the arms that hold the wire */
function post(): THREE.BufferGeometry {
  return Kit.geometry(k => {
    const G = "#8b9294", h = LONG / 2;
    k.box(0, -0.3, 0, LONG, 0.52, 0.22, "#aaa28f");
    for (let x = -h; x < h - 0.1; x += 3) {
      k.box(x, 0, 0, 0.07, HIGH, 0.07, G);
      for (const s of [-1, 1]) k.beam(x, HIGH, 0, x, HIGH + 0.42, s * 0.34, 0.045, G);
    }
    for (const y of [0.3, HIGH / 2, HIGH - 0.04]) k.box(0, y, 0, LONG, 0.045, 0.045, G);
    for (const [y, z] of [[HIGH + 0.12, -0.1], [HIGH + 0.12, 0.1], [HIGH + 0.4, -0.33], [HIGH + 0.4, 0.33]] as const) k.box(0, y, z, LONG, 0.012, 0.012, "#777e80");
    // (a brace now and then)
    k.beam(-h, 1.9, 0, -h + 1.4, 0.3, 0, 0.045, G);
  });
}
function link(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), h = LONG / 2, pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  const sheet = (y0: number, z0: number, y1: number, z1: number, v0: number, v1: number): void => { const o = pos.length / 3; pos.push(-h, y0, z0, h, y0, z0, h, y1, z1, -h, y1, z1); for (let k = 0; k < 4; k++) nor.push(0, 0.3, 0.954); uv.push(0, v0, LONG, v0, LONG, v1, 0, v1); idx.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  sheet(0.2, 0, HIGH, 0, 0.2, HIGH);
  sheet(HIGH + 0.08, -0.3, HIGH + 0.62, 0.3, 10, 10.72); sheet(HIGH + 0.08, 0.3, HIGH + 0.62, -0.3, 10, 10.72);
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
}

export class Fence {
  readonly group = new THREE.Group();
  private readonly parts: { posts: THREE.InstancedMesh; link: THREE.InstancedMesh; x: number; z: number; r: number }[] = [];
  constructor(private readonly mobile: boolean) { this.group.name = "air base: fences"; }

  *build(solid: (s: KitSolid) => void): Generator<void, void, unknown> {
    const P = post(), L = link(), at = [...lengths()], m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1);
    yield;
    for (let i = 0; i < at.length;) {
      let n = 1; while (n < PER && at[i + n] && at[i + n]!.turn === at[i]!.turn && at[i + n]!.id === at[i]!.id) n++;
      const posts = new THREE.InstancedMesh(P, Kit.material(), n), net = new THREE.InstancedMesh(L, linkMaterial(), n);
      const [cx, cz] = toWorldUV((at[i]!.u + at[i + n - 1]!.u) / 2, (at[i]!.v + at[i + n - 1]!.v) / 2);
      for (let k = 0; k < n; k++) {
        const o = at[i + k]!, [x, z] = toWorldUV(o.u, o.v), yaw = o.turn + BASE.yaw;
        m.compose(p.set(x - cx, 0, z - cz), q.setFromAxisAngle(up, yaw), s.set(o.half * 2 / LONG, 1, 1));
        posts.setMatrixAt(k, m); net.setMatrixAt(k, m);
        solid({ x, z, w: o.half * 2, d: 0.18, y0: BASE.y - 0.5, y1: BASE.y + HIGH + 0.5, yaw, piece: 0 });
      }
      for (const o of [posts, net]) { o.position.set(cx, BASE.y, cz); o.updateMatrix(); o.matrixAutoUpdate = false; o.computeBoundingSphere(); o.receiveShadow = true; this.group.add(o); o.updateMatrixWorld(true); }
      posts.name = "air base: fence"; net.name = "air base: link"; net.renderOrder = 3; posts.castShadow = !this.mobile;
      this.parts.push({ posts, link: net, x: cx, z: cz, r: n * LONG / 2 });
      i += n;
      yield;
    }
  }
  update(eye: THREE.Vector3): void {
    const far = this.mobile ? 700 : 1300;
    for (const p of this.parts) { const d = Math.hypot(p.x - eye.x, p.z - eye.z) - p.r; p.posts.visible = d < far; p.link.visible = d < far * 0.6; }
  }
}
