import * as THREE from "three";
import type { BodyParams } from "../../../engine/character/params";

/**
 * People aboard a boat too far off to make out: whoever's aboard close by, in a few plain strokes, the same height in the same clothes; stood,
 * sat, or with their arms out to a wheel. All of them, whichever way they are, in one draw.
 */
export type Stance = "stand" | "sit" | "helm" | "astride" | "swim";
type P3 = [number, number, number];
interface Ring { at: P3; rx: number; rz: number }
/** the same rings stood, sat and reaching: [stood, sat, reaching (the arms')] */
type Limb = { n: number; part: number; rings: readonly [Ring, Ring, Ring][]; cap?: boolean };
const R = (x: number, y: number, z: number, rx: number, rz = rx): Ring => ({ at: [x, y, z], rx, rz }), same = (r: Ring): [Ring, Ring, Ring] => { const s = R(r.at[0], r.at[1] - 0.45, r.at[2] - 0.16, r.rx, r.rz); return [r, s, r]; };
const CLOTH = 0, SKIN = 1, HEAD = 2, LEGS = 3;

function build(): THREE.BufferGeometry {
  const limbs: Limb[] = [
    { n: 9, part: CLOTH, cap: true, rings: [[0.86, 0.175, 0.125], [1.0, 0.165, 0.12], [1.14, 0.165, 0.12], [1.32, 0.2, 0.125], [1.43, 0.185, 0.105], [1.49, 0.075, 0.07]].map(([y, a, b]) => same(R(0, y!, 0, a!, b!))) },
    { n: 6, part: SKIN, rings: [same(R(0, 1.46, 0.01, 0.055)), same(R(0, 1.56, 0.015, 0.06))] },
    { n: 8, part: SKIN, cap: true, rings: [[1.53, 0.045, 0.05, 0.03], [1.57, 0.07, 0.085, 0.02], [1.63, 0.082, 0.1, 0.012], [1.69, 0.08, 0.1, 0.005], [1.735, 0.05, 0.07, 0]].map(([y, a, b, z]) => same(R(0, y!, z!, a!, b!))) },
    // (a headcloth to the shoulders, a scarf, a cap or hair: over the crown and down behind)
    { n: 9, part: HEAD, cap: true, rings: [[1.44, 0.15, 0.075, -0.075], [1.55, 0.112, 0.085, -0.045], [1.64, 0.098, 0.1, -0.022], [1.71, 0.09, 0.107, -0.002], [1.76, 0.045, 0.06, 0]].map(([y, a, b, z]) => same(R(0, y!, z!, a!, b!))) },
  ];
  for (const s of [-1, 1]) {
    limbs.push({ n: 6, part: LEGS, cap: true, rings: [[R(s * 0.085, 0.9, 0, 0.1, 0.115), R(s * 0.09, 0.47, -0.16, 0.1), R(s * 0.085, 0.9, 0, 0.1)], [R(s * 0.09, 0.48, 0.01, 0.085, 0.095), R(s * 0.12, 0.49, 0.26, 0.085), R(s * 0.09, 0.48, 0.01, 0.085)], [R(s * 0.095, 0.1, -0.01, 0.075, 0.09), R(s * 0.11, 0.1, 0.27, 0.07), R(s * 0.095, 0.1, -0.01, 0.075)], [R(s * 0.1, 0.0, 0.04, 0.05, 0.13), R(s * 0.11, 0.0, 0.33, 0.05, 0.13), R(s * 0.1, 0.0, 0.04, 0.05, 0.13)]] });
    const arm = (p: P3, q: P3, h: P3, rr: number): [Ring, Ring, Ring] => [R(...p, rr), R(...q, rr), R(...h, rr)];
    limbs.push({ n: 5, part: CLOTH, rings: [arm([s * 0.18, 1.43, 0], [s * 0.18, 0.98, -0.16], [s * 0.18, 1.43, 0], 0.062), arm([s * 0.235, 1.15, -0.02], [s * 0.24, 0.73, -0.12], [s * 0.24, 1.2, 0.14], 0.05), arm([s * 0.235, 0.93, 0.07], [s * 0.15, 0.6, 0.1], [s * 0.15, 1.16, 0.38], 0.042)] }, { n: 5, part: SKIN, cap: true, rings: [arm([s * 0.235, 0.94, 0.065], [s * 0.15, 0.605, 0.09], [s * 0.15, 1.16, 0.37], 0.034), arm([s * 0.225, 0.8, 0.1], [s * 0.12, 0.56, 0.2], [s * 0.13, 1.17, 0.49], 0.03)] });
  }
  const pos: [number[], number[], number[]] = [[], [], []], part: number[] = [], idx: number[] = [];
  for (const l of limbs) {
    const base = part.length, N = l.n; for (const trio of l.rings) for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI * 2; for (const k of [0, 1, 2] as const) { const q = trio[k]; /* (a thigh lies along z sat down: its rings stand up) */ const lie = k === 1 && l.part === LEGS && q !== l.rings[2]![1] && q !== l.rings[3]![1]; if (lie) pos[k].push(q.at[0] + Math.cos(a) * q.rx, q.at[1] + Math.sin(a) * q.rz, q.at[2]); else pos[k].push(q.at[0] + Math.cos(a) * q.rx, q.at[1], q.at[2] + Math.sin(a) * q.rz); } part.push(l.part); }
    const up = l.rings[1]![0].at[1] > l.rings[0]![0].at[1]; for (let r = 1; r < l.rings.length; r++) for (let i = 0; i < N; i++) { const a = base + r * (N + 1) + i, b = a - (N + 1); if (up) idx.push(a, a + 1, b, a + 1, b + 1, b); else idx.push(a, b, a + 1, a + 1, b, b + 1); }
    if (l.cap) { const r = base + (l.rings.length - 1) * (N + 1); for (let i = 1; i < N - 1; i++) if (up) idx.push(r, r + i + 1, r + i); else idx.push(r, r + i, r + i + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setIndex(idx); g.setAttribute("aPart", new THREE.Float32BufferAttribute(part, 1));
  for (const [k, n] of [[2, "aHelm"], [1, "aSat"], [0, "position"]] as const) { const q = new THREE.BufferGeometry(); q.setIndex(idx); q.setAttribute("position", new THREE.Float32BufferAttribute(pos[k], 3)); q.computeVertexNormals(); g.setAttribute(n, q.getAttribute("position")); if (k === 0) g.setAttribute("normal", q.getAttribute("normal")); else if (k === 1) g.setAttribute("aSatN", q.getAttribute("normal")); } return g;
}

/** what's seen of somebody from far off */
export interface Seen { tall: number; cloth: THREE.Color; legs: THREE.Color; head: THREE.Color; skin: THREE.Color }
export function seenOf(p: BodyParams): Seen {
  const s = p.look.wear?.paint.slots, c = (h: string | undefined, or: string) => new THREE.Color(h ?? or), top = s?.over?.colour ?? s?.top?.colour, robe = /dishdasha|abaya|galabeya|dress|daraa|niqab/.test(p.look.wear?.dress ?? "dishdasha");
  return { tall: p.height / 172, cloth: c(top, "#dddad2"), legs: c(robe ? top : s?.low?.colour, "#33373d"), head: c(s?.head?.colour, p.look.wear?.paint.hair ?? "#1d1815"), skin: c(s?.skin?.colour, "#a98160") };
}

export class Figures {
  readonly mesh: THREE.InstancedMesh; private readonly how: THREE.InstancedBufferAttribute; private readonly A: THREE.InstancedBufferAttribute; private readonly B: THREE.InstancedBufferAttribute; private readonly C: THREE.InstancedBufferAttribute; private n = 0;
  constructor(private readonly most: number) {
    const g = build(), four = () => new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute; g.setAttribute("aHow", this.how = four()); g.setAttribute("aCloth", this.A = four()); g.setAttribute("aHead", this.B = four()); g.setAttribute("aLegs", this.C = four());
    const m = new THREE.MeshStandardMaterial({ roughness: 0.9 }); m.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float aPart; attribute vec3 aSat, aSatN, aHelm, aHow, aCloth, aHead, aLegs; varying vec3 vTint;")
        // aHow: sat 0 … 1, arms out to a wheel 0 … 1, how dark the skin (its red; the rest goes with it)
        .replace("#include <beginnormal_vertex>", "vec3 objectNormal = mix(normal, aSatN, aHow.x);").replace("#include <begin_vertex>", "vec3 transformed = mix(position, aSat, aHow.x) + (aHelm - position) * aHow.y; vec3 skin = vec3(aHow.z, aHow.z * (0.42 + 0.22 * aHow.z), aHow.z * (0.2 + 0.24 * aHow.z)); vTint = aPart < 0.5 ? aCloth : aPart < 1.5 ? skin : aPart < 2.5 ? aHead : aLegs;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vTint;").replace("#include <color_fragment>", "diffuseColor.rgb *= vTint;");
    }; m.customProgramCacheKey = () => "sea-figures";
    this.mesh = new THREE.InstancedMesh(g, m, most); this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.name = "people afar at sea";
  }
  begin(): void { this.n = 0; }
  /** `at`: the floor under them (sat: under the hips' front, as a seated person's own frame has it) */
  add(s: Seen, stance: Stance, at: THREE.Vector3, rot: THREE.Quaternion): void {
    if (this.n >= this.most) return; const i = this.n++; this.mesh.setMatrixAt(i, M.compose(at, rot, V.setScalar(s.tall))); this.how.setXYZ(i, stance === "sit" || stance === "astride" ? 1 : 0, stance === "helm" || stance === "astride" ? 1 : 0, s.skin.r); this.A.setXYZ(i, s.cloth.r, s.cloth.g, s.cloth.b); this.B.setXYZ(i, s.head.r, s.head.g, s.head.b); this.C.setXYZ(i, s.legs.r, s.legs.g, s.legs.b);
  }
  end(): void {
    this.mesh.visible = this.n > 0; this.mesh.count = this.n; if (!this.n) return; for (const a of [this.mesh.instanceMatrix, this.how, this.A, this.B, this.C]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * a.itemSize); a.needsUpdate = true; }
  }
}
const M = new THREE.Matrix4(), V = new THREE.Vector3();
