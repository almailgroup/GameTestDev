/**
 * A Patriot launcher that moves: the model's own triangles, sorted into what stands, what turns, what's lifted and the two halves of
 * its rams (patriotParts.ts). One of them, put in the place of whichever launcher's at its drill; the other four stay whole.
 */
import * as THREE from "three";
import { partsOf, SAM, SAM_PARTS, type SamPart } from "./patriotParts";

const PIVOT: Record<SamPart, readonly [y: number, z: number]> = { F: [0, 0], T: [0, SAM.turn], L: SAM.pin, B: SAM.low, R: SAM.high };
const AX = new THREE.Vector3(), M4 = new THREE.Matrix4();
export class SamRig {
  readonly group = new THREE.Group(); ready = false;
  private readonly turn = new THREE.Group(); private readonly on: Record<SamPart, THREE.Object3D>; private readonly holes: THREE.Mesh[]; private steps: Generator<void, void> | null = null;
  constructor(private readonly mobile: boolean) {
    this.group.matrixAutoUpdate = false; this.group.name = "patriot at its drill"; this.turn.position.z = SAM.turn;
    const g = () => { const o = new THREE.Group(); this.turn.add(o); return o; }; this.on = { F: this.group, T: this.turn, L: g(), B: g(), R: g() }; this.group.add(this.turn);
    for (const k of ["L", "B", "R"] as const) this.on[k].position.set(0, PIVOT[k][0], PIVOT[k][1] - SAM.turn);
    // (a tube that's been fired: its lid gone, and dark inside)
    const dark = new THREE.MeshStandardMaterial({ color: "#080706", roughness: 1, metalness: 0 }), sq = new THREE.PlaneGeometry(SAM.mouth[0] * 2, SAM.mouth[1] * 2).translate(0, -SAM.mouth[1], 0);
    this.holes = SAM.mouths.map(([x, y, z]) => { const m = new THREE.Mesh(sq, dark), c = Math.cos(SAM.stands), s = Math.sin(SAM.stands); m.rotation.x = -SAM.stands; m.position.set(x, y - SAM.pin[0] + s * 0.03 + c * SAM.mouth[1], z - SAM.pin[1] + c * 0.03 - s * SAM.mouth[1]); m.visible = false; this.on.L.add(m); return m; });
  }
  /** Build it from the model (any of the five's), a lump of it a frame; true once it's there. */
  build(model: THREE.Object3D): boolean {
    if (this.ready) return true; this.steps ??= this.sort(model); if (this.steps.next().done) { this.ready = true; this.steps = null; } return this.ready;
  }
  private *sort(model: THREE.Object3D): Generator<void, void> {
    const lumps: THREE.Mesh[] = []; model.traverse(o => { if (o instanceof THREE.Mesh) lumps.push(o); }); model.updateMatrixWorld(true);
    const root = model.matrixWorld.clone().invert(), M = new THREE.Matrix4(), N = new THREE.Matrix3(), p = new THREE.Vector3(), all = new Map<string, { m: THREE.Material; part: SamPart; at: number[]; n: number[]; uv: number[]; ix: number[] }>();
    for (const [i, l] of lumps.entries()) {
      const g = l.geometry as THREE.BufferGeometry, P = g.getAttribute("position"), D = g.getAttribute("normal"), U = g.getAttribute("uv"), X = g.index!, m = l.material as THREE.Material; M.multiplyMatrices(root, l.matrixWorld); N.getNormalMatrix(M);
      const seen = new Map<string, number>();
      for (const [part, from, n] of partsOf(SAM_PARTS[i]!)) {
        const key = `${part}${m.uuid}`; let o = all.get(key); if (!o) all.set(key, o = { m, part, at: [], n: [], uv: [], ix: [] }); const [y, z] = PIVOT[part];
        for (let k = from * 3; k < (from + n) * 3; k++) {
          const v = X.getX(k), q = `${part}${v}`; let j = seen.get(q);
          if (j === undefined) { j = o.at.length / 3; seen.set(q, j); p.fromBufferAttribute(P, v).applyMatrix4(M); o.at.push(p.x, p.y - y, p.z - z); p.fromBufferAttribute(D, v).applyMatrix3(N).normalize(); o.n.push(p.x, p.y, p.z); o.uv.push(U.getX(v), U.getY(v)); }
          o.ix.push(j);
        }
      }
      yield;
    }
    for (const o of all.values()) {
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(o.at, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(o.n, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(o.uv, 2)); g.setIndex(o.ix);
      const mesh = new THREE.Mesh(g, o.m); mesh.castShadow = !this.mobile; mesh.receiveShadow = true; this.on[o.part].add(mesh);
    }
  }
  /** Where it stands, the whole of it tipped by `rock` rad about its jacks, across the way its tubes point (`aim`). */
  stand(m: THREE.Matrix4, aim: number, rock: number): void {
    AX.set(Math.cos(aim), 0, -Math.sin(aim)); this.group.matrix.copy(m); if (rock) this.group.matrix.multiply(M4.makeTranslation(0, 0, SAM.turn)).multiply(M4.makeRotationAxis(AX, -rock)).multiply(M4.makeTranslation(0, 0, -SAM.turn));
  }
  /** Turned by `aim`, its tubes `up` from the level; how much of each tube's mouth is open (1: it's been fired). */
  pose(aim: number, up: number, open: (tube: number) => number): void {
    const t = up - SAM.stands, c = Math.cos(t), s = Math.sin(t), [py, pz] = SAM.pin, [ly, lz] = SAM.low, dy = SAM.high[0] - py, dz = SAM.high[1] - pz, y = py + dy * c + dz * s, z = pz + dz * c - dy * s;
    this.turn.rotation.y = aim; this.on.L.rotation.x = -t;
    // the rams: a barrel from the bed, its rod out of it up to the tubes' frame, in one line
    const lean = Math.atan2(y - ly, z - lz) - Math.atan2(SAM.high[0] - ly, SAM.high[1] - lz); this.on.B.rotation.x = this.on.R.rotation.x = -lean; this.on.R.position.set(0, y, z - SAM.turn);
    this.holes.forEach((h, i) => { const k = open(i); h.visible = k > 0.01; h.scale.y = Math.max(0.01, k); });
  }
}
