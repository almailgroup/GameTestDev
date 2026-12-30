import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { JETS, type JetId } from "./types";

/**
 * Whoever's flying it, as seen through its glass: a helmet with its dark visor and mask, the shoulders in olive with the harness over
 * them, the arms forward to the stick and the throttle. Made once; everybody shares it. (Never seen closer than from beside the jet.)
 */
const SEATS: Partial<Record<JetId, readonly (readonly [x: number, y: number, z: number])[]>> = { f15: [[0, 0, 0], [0, 0.12, -1.75]], f18: [[0, 0, 0], [0, 0.12, -1.6]], b52: [[0, 0, 0], [-1.1, 0, 0]], e767: [[0, 0, 0], [-1.0, 0, 0]] };
let made: { body: THREE.BufferGeometry; visor: THREE.BufferGeometry; cloth: THREE.Material; dark: THREE.Material } | null = null;
function parts() {
  if (made) return made; const all: THREE.BufferGeometry[] = [], C = new THREE.Color(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), way = new THREE.Vector3();
  const add = (g: THREE.BufferGeometry, colour: string, at: readonly number[], scale: readonly number[] = [1, 1, 1], q = Q.identity()) => { const n = g.getAttribute("position").count, c = new Float32Array(n * 3); C.set(colour); for (let i = 0; i < n; i++) C.toArray(c, i * 3); g.setAttribute("color", new THREE.BufferAttribute(c, 3)); g.applyMatrix4(M.compose(P.set(at[0]!, at[1]!, at[2]!), q, S.set(scale[0]!, scale[1]!, scale[2]!))); all.push(g); };
  const limb = (a: readonly number[], b: readonly number[], r: number, colour: string) => { way.set(b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!); const l = way.length(); add(new THREE.CapsuleGeometry(r, l, 3, 8), colour, [(a[0]! + b[0]!) / 2, (a[1]! + b[1]!) / 2, (a[2]! + b[2]!) / 2], [1, 1, 1], new THREE.Quaternion().setFromUnitVectors(up, way.normalize())); };
  // (0, 0, 0: between the eyes; ahead +z)
  add(new THREE.SphereGeometry(0.148, 18, 12), "#b9bdb8", [0, 0.035, -0.075], [0.96, 1.02, 1.08]); add(new THREE.BoxGeometry(0.05, 0.05, 0.26), "#7d827c", [0, 0.165, -0.05]);
  add(new THREE.SphereGeometry(0.06, 10, 8), "#2a2d2b", [0, -0.085, 0.055], [0.9, 1.05, 0.95]); limb([0.02, -0.13, 0.08], [0.1, -0.34, 0.12], 0.018, "#2a2d2b");
  limb([0, -0.14, -0.09], [0, -0.22, -0.09], 0.06, "#8a6d55"); add(new THREE.CapsuleGeometry(0.17, 0.3, 4, 12), "#59604a", [0, -0.47, -0.09], [1.14, 1, 0.72]);
  for (const s of [1, -1]) { limb([0.2 * s, -0.27, -0.09], [0.27 * s, -0.5, 0.06], 0.058, "#59604a"); limb([0.27 * s, -0.5, 0.06], [0.2 * s, -0.56, 0.32], 0.045, "#59604a"); add(new THREE.SphereGeometry(0.05, 8, 6), "#6d6a52", [0.19 * s, -0.555, 0.37]); add(new THREE.BoxGeometry(0.045, 0.34, 0.02), "#2e332c", [0.085 * s, -0.42, 0.045]); }
  add(new THREE.BoxGeometry(0.42, 0.95, 0.12), "#3a3d3a", [0, -0.35, -0.29]); add(new THREE.BoxGeometry(0.3, 0.2, 0.12), "#31332f", [0, 0.06, -0.31]);
  const visor = new THREE.SphereGeometry(0.153, 16, 8, Math.PI * 0.12, Math.PI * 0.76, Math.PI * 0.34, Math.PI * 0.27); visor.applyMatrix4(M.compose(P.set(0, 0.035, -0.07), Q.identity(), S.set(0.96, 1.02, 1.08)));
  return made = { body: mergeGeometries(all.map(g => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute("uv"); return q; }))!, visor, cloth: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }), dark: new THREE.MeshStandardMaterial({ color: "#0c0e12", roughness: 0.12, metalness: 0.4, side: THREE.DoubleSide }) };
}
export function crewOf(id: JetId): THREE.Group {
  const g = new THREE.Group(), m = parts(), e = JETS[id].eye; g.name = "crew";
  for (const [x, y, z] of SEATS[id] ?? [[0, 0, 0]]) { const one = new THREE.Group(); one.position.set(e[0] + x, e[1] + y - 0.03, e[2] + z); one.add(new THREE.Mesh(m.body, m.cloth), new THREE.Mesh(m.visor, m.dark)); g.add(one); }
  return g;
}
