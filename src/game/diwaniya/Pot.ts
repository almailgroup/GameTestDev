import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Character } from "../../engine/character/Character";
import { gripAt, handsOf } from "../../engine/animation/Hands";
import { orientHand, reach } from "../../engine/animation/Seated";

/**
 * The coffee pot, or the teapot, in the left hand of whoever goes round with it: carried by its handle before him,
 * and tipped over a cup held out (his own or a guest's) till it's filled. The arm's laid over whatever the body's
 * doing, as a sip is (world/life/Sip.ts); the pot's drawn in the fist as it ends up.
 */
const F = new THREE.Vector3(), L = new THREE.Vector3(), T = new THREE.Vector3(), A = new THREE.Vector3(), D = new THREE.Vector3(), POLE = new THREE.Vector3(), PALM = new THREE.Vector3(), FING = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler();
const BONES = ["upperarm_l", "lowerarm_l", "hand_l", ...["index", "middle", "ring", "pinky", "thumb"].flatMap(f => [1, 2, 3].map(j => `${f}_0${j}_l`))];
const ease = (t: number): number => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
/** the beak's tip from the middle of the handle: ahead, up */
const BEAK = { dallah: [0.212, 0.062], teapot: [0.225, 0.02] } as const;
export type PotKind = keyof typeof BEAK;

export class Pot {
  readonly group = new THREE.Group();
  private readonly pots: Record<PotKind, THREE.Mesh>;
  private readonly stream: THREE.Mesh;
  private readonly was = new Map<THREE.Object3D, THREE.Quaternion>();
  private c: Character | null = null;
  kind: PotKind = "dallah";
  /** has he got it; and what he's pouring into, if he is (its rim, world) */
  on = false;
  into: THREE.Vector3 | null = null;
  /** bent down to somebody who's sitting (0 … 1: on the floor) */
  stoop = 0;
  private bend = 0;
  private weight = 0;
  private tip = 0;

  constructor(scene: THREE.Object3D) {
    const brass = new THREE.MeshStandardMaterial({ color: "#c9a04a", roughness: 0.26, metalness: 0.75, vertexColors: true }), steel = new THREE.MeshStandardMaterial({ color: "#dfe3e6", roughness: 0.22, metalness: 0.7, vertexColors: true });
    this.pots = { dallah: new THREE.Mesh(dallah(), brass), teapot: new THREE.Mesh(teapot(), steel) };
    this.stream = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0014, 1, 6).translate(0, -0.5, 0), new THREE.MeshStandardMaterial({ color: "#8a5a24", roughness: 0.2, transparent: true, opacity: 0.85 }));
    this.group.name = "the pot going round";
    for (const m of [...Object.values(this.pots), this.stream]) { m.visible = false; m.castShadow = m !== this.stream; this.group.add(m); }
    scene.add(this.group);
  }
  /** Into this one's hand. */
  give(c: Character): void { if (this.c !== c) { this.undo(); this.c = c; this.weight = 0; this.tip = 0; this.bend = 0; this.was.clear(); } }
  get full(): boolean { return this.tip > 0.96; }

  undo(): void { for (const [b, q] of this.was) b.quaternion.copy(q); this.was.clear(); }

  /** The back, before the arms are put to the cup and the pot. */
  before(dt: number, yaw: number): void {
    const c = this.c;
    if (!c) return;
    this.bend += (this.stoop - this.bend) * (1 - Math.exp(-dt / 0.28));
    if (this.bend < 0.004) return;
    // (the head stays up, looking at him)
    D.set(Math.cos(yaw), 0, -Math.sin(yaw));
    for (const [n, a] of [["spine_01", 0.2], ["spine_02", 0.22], ["spine_03", 0.2], ["neck_01", -0.16], ["Head", -0.14]] as const) {
      const b = c.bone(n);
      if (!b?.parent) continue;
      this.was.set(b, b.quaternion.clone());
      b.parent.getWorldQuaternion(Q); T.copy(D).applyQuaternion(Q.invert());
      b.quaternion.premultiply(Q.setFromAxisAngle(T, a * this.bend));
    }
    c.bone("spine_01")?.updateWorldMatrix(true, true);
  }
  apply(dt: number, yaw: number): void {
    const c = this.c;
    if (!c) return;
    this.weight = Math.max(0, Math.min(1, this.weight + (this.on ? dt : -dt) / 0.45));
    this.tip = Math.max(0, Math.min(1, this.tip + (this.into ? dt : -dt) / 0.6));
    const up = c.bone("upperarm_l"), lo = c.bone("lowerarm_l"), hand = c.bone("hand_l"), hips = c.bone("spine_01"), pot = this.pots[this.kind];
    if (this.weight <= 0 || !up || !lo || !hand || !hips) { this.hide(); return; }
    for (const n of BONES) { const b = c.bone(n); if (b) this.was.set(b, b.quaternion.clone()); }
    const s = c.scale, tip = ease(this.tip), k = ease(this.weight);
    F.set(Math.sin(yaw), 0, Math.cos(yaw)); L.set(F.z, 0, -F.x);
    // before him, a little to the left, at the belt; over the cup, its beak at the rim
    hips.getWorldPosition(A).addScaledVector(F, 0.27 * s).addScaledVector(L, 0.2 * s).y += 0.06 * s;
    let turn = yaw - 0.12;
    if (this.into && tip > 0 || this.tip > 0 && this.last) {
      if (this.into) (this.last ??= new THREE.Vector3()).copy(this.into);
      up.getWorldPosition(D); D.subVectors(this.last!, D).setY(0).normalize();
      // (from his left, across to it)
      D.addScaledVector(L, -0.55).normalize();
      const [z, y] = BEAK[this.kind], a = 0.62;
      T.copy(this.last!).addScaledVector(D, -(z * Math.cos(a) + y * Math.sin(a) + 0.006)).y += 0.05 + z * Math.sin(a) - y * Math.cos(a);
      A.lerp(T, tip);
      const to = Math.atan2(D.x, D.z); turn += Math.atan2(Math.sin(to - turn), Math.cos(to - turn)) * tip;
    } else this.last = null;
    // (the wrist, for the handle to come where it's wanted: the fist's own way round it)
    FING.set(Math.sin(turn), -0.12, Math.cos(turn)); PALM.set(-Math.cos(turn), 0, Math.sin(turn));
    POLE.copy(L).multiplyScalar(0.75).addScaledVector(F, -0.35).y = -0.9;
    T.copy(A).addScaledVector(FING, -0.095 * s).addScaledVector(PALM, -0.028 * s);
    reach(up, lo, hand, T, POLE);
    orientHand(hand, "l", FING, PALM);
    handsOf(c).unwring(0);
    handsOf(c).pose(0, "handle", 1);
    if (k < 0.999) for (const [b, q] of this.was) if (b.name !== "Head" && !/spine|neck/.test(b.name)) b.quaternion.slerpQuaternions(q, Q.copy(b.quaternion), k);
    up.updateMatrixWorld(true);
    hand.updateWorldMatrix(true, false);
    gripAt(hand, true, "handle", s, pot.position);
    pot.quaternion.setFromEuler(E.set(0.62 * tip, turn, 0, "YXZ"));
    for (const m of Object.values(this.pots)) m.visible = m === pot && k > 0.5;
    // the thread of it, from the beak down into the cup
    const run = this.into && this.tip > 0.9;
    this.stream.visible = !!run;
    if (run) { const [z, y] = BEAK[this.kind]; pot.updateMatrixWorld(true); T.set(0, y, z).applyMatrix4(pot.matrixWorld); this.stream.position.copy(T); this.stream.scale.set(1, Math.max(0.01, T.y - this.into!.y + 0.02), 1); (this.stream.material as THREE.MeshStandardMaterial).color.set(this.kind === "dallah" ? "#a8762c" : "#8a3411"); }
  }
  private last: THREE.Vector3 | null = null;
  hide(): void { this.stream.visible = false; for (const m of Object.values(this.pots)) m.visible = false; }
}

const tint = (g: THREE.BufferGeometry, k: number): THREE.BufferGeometry => { const n = g.getAttribute("position").count; g.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(k), 3)); return g; };
const lathe = (p: readonly (readonly [number, number])[], n: number, z: number, k = 1): THREE.BufferGeometry => tint(new THREE.LatheGeometry(p.map(q => new THREE.Vector2(q[0], q[1])), n).translate(0, 0, z), k);
const tube = (p: readonly (readonly [number, number, number])[], r: number, k = 1, n = 10, m = 6): THREE.BufferGeometry => tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p.map(q => new THREE.Vector3(...q))), n, r, m, false), k);
/** The dallah: a waisted brass pot, its lid a spire, the long beak curving out and down, the handle at the back; the middle of that is where it's held. */
function dallah(): THREE.BufferGeometry {
  const z = 0.088, y = -0.092;
  const beak: THREE.BufferGeometry[] = [];
  // (a trough of a beak, wide at the pot and a point at the end)
  const at = [[0.03, 0.128, 0.026], [0.062, 0.146, 0.021], [0.094, 0.154, 0.014], [0.116, 0.151, 0.008], [0.126, 0.144, 0.004]] as const;
  beak.push(tube(at.map(q => [0, y + q[1], z + q[0]] as const), 0.0085, 1, 12, 7), tube([[0, y + 0.1, z + 0.036], [0, y + 0.126, z + 0.062], [0, y + 0.142, z + 0.092]], 0.006, 0.9, 6, 5));
  const g = [
    lathe([[0, 0], [0.043, 0], [0.047, 0.006], [0.054, 0.03], [0.053, 0.05], [0.04, 0.078], [0.028, 0.1], [0.027, 0.112], [0.034, 0.134], [0.036, 0.142]].map(p => [p[0]!, p[1]! + y] as const), 20, z),
    lathe([[0.037, 0.142], [0.036, 0.148], [0.026, 0.16], [0.012, 0.172], [0.006, 0.182], [0.008, 0.188], [0.004, 0.196], [0.0015, 0.212], [0, 0.213]].map(p => [p[0]!, p[1]! + y] as const), 16, z),
    lathe([[0.0285, 0.104], [0.031, 0.107], [0.0285, 0.11]].map(p => [p[0]!, p[1]! + y] as const), 16, z, 0.7),
    ...beak,
    tube([[0, y + 0.134, z - 0.032], [0, y + 0.142, z - 0.066], [0, y + 0.12, z - 0.088], [0, y + 0.08, z - 0.087], [0, y + 0.046, z - 0.07], [0, y + 0.034, z - 0.05]], 0.0062, 0.85, 14, 6),
  ];
  return whole(g);
}
/** The teapot off the coals: round, blue enamel or steel, a short straight spout. */
function teapot(): THREE.BufferGeometry {
  const z = 0.1, y = -0.062;
  return whole([
    lathe([[0, 0], [0.05, 0], [0.062, 0.014], [0.068, 0.04], [0.062, 0.07], [0.044, 0.094], [0.036, 0.1]].map(p => [p[0]!, p[1]! + y] as const), 20, z),
    lathe([[0.038, 0.1], [0.034, 0.107], [0.014, 0.115], [0.005, 0.118], [0.009, 0.126], [0.006, 0.134], [0, 0.135]].map(p => [p[0]!, p[1]! + y] as const), 14, z),
    tube([[0, y + 0.03, z + 0.058], [0, y + 0.05, z + 0.092], [0, y + 0.078, z + 0.116], [0, y + 0.084, z + 0.126]], 0.0085, 0.95, 8, 7),
    tube([[0, y + 0.092, z - 0.046], [0, y + 0.1, z - 0.084], [0, y + 0.078, z - 0.101], [0, y + 0.04, z - 0.098], [0, y + 0.018, z - 0.066]], 0.0065, 0.4, 14, 6),
  ]);
}
function whole(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(list.map(q => { const n = q.index ? q.toNonIndexed() : q; n.deleteAttribute("uv"); return n; }), false)!;
  for (const q of list) q.dispose();
  return g;
}
