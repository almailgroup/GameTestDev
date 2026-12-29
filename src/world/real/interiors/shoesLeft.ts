import * as THREE from "three";
import type { Character } from "../../../engine/character/Character";
import type { PeopleKit } from "../../../engine/character/people/kit";
import { paintOf, figureOf, wearOf } from "../../../engine/character/people/look";
import { shoesIn } from "../../../engine/character/unshod";
import type { RealInteriors } from "./RealInteriors";
import type { Visits } from "./visits";

/**
 * The shoes on a mosque's racks: whoever goes in to pray leaves the pair he came in on a free shelf by the door
 * (visits.ts, CityLife.ts), and you do too, on your way past the racks to the carpet, and have them back going out.
 * They're the very shoes: the piece of the people's kit each has on, drawn once a kind for all who came in such.
 */

/** how near a rack you are when yours come off, or go on, m; how far off a pair's drawn, m; most pairs of a kind */
const REACH = 1.05, SEEN = 45, MOST = 40;
/** from where somebody stands at a rack to the middle of its shelf, m; and half the way between a pair's two shoes */
const IN = 0.53, HALF = 0.058;

interface Pair { piece: string; colour: THREE.Color; at: THREE.Matrix4; x: number; z: number }
interface Kind { mesh: THREE.InstancedMesh; n: number; ready: boolean }

/** a pair of shoes as they stand on a shelf: its two brought together, soles down, middle over the origin, toes to +z */
export function pairOf(kit: PeopleKit, name: string): THREE.BufferGeometry | null {
  if (!kit.has(name)) return null;
  const p = kit.piece(name), ix = p.lods[Math.max(0, p.lods.length - 2)]!, use = new Map<number, number>(), pos: number[] = [], index: number[] = [];
  for (const i of ix) { let k = use.get(i); if (k === undefined) { use.set(i, (k = use.size)); pos.push(p.pos[i * 3]!, p.pos[i * 3 + 1]!, p.pos[i * 3 + 2]!); } index.push(k); }
  const box = [new THREE.Box3(), new THREE.Box3()], v = new THREE.Vector3();
  for (let k = 0; k < pos.length; k += 3) box[pos[k]! > 0 ? 1 : 0]!.expandByPoint(v.set(pos[k]!, pos[k + 1]!, pos[k + 2]!));
  for (let k = 0; k < pos.length; k += 3) { const s = pos[k]! > 0 ? 1 : 0, b = box[s]!; pos[k] = pos[k]! - (b.min.x + b.max.x) / 2 + (s ? HALF : -HALF); pos[k + 1] = pos[k + 1]! - b.min.y; pos[k + 2] = pos[k + 2]! - (b.min.z + b.max.z) / 2; }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export class ShoesLeft {
  private readonly pairs = new Map<unknown, Pair>();
  private readonly kinds = new Map<string, Kind | null>();
  private kit: PeopleKit | null = null;
  /** plain leather and cloth, seen from inside as well */
  private readonly material = new THREE.MeshStandardMaterial({ roughness: 0.62, side: THREE.DoubleSide });
  private late = false;
  /** you: on your way in or out (null: not in a mosque), and where your own pair is */
  private way: "in" | "out" | null = null;
  private shelf: { x: number; y: number; z: number; yaw: number; up: number } | null = null;
  private readonly here = new THREE.Vector3();

  constructor(private readonly scene: THREE.Scene, private readonly o: { rooms: RealInteriors; visits: Visits; kit: () => PeopleKit | null; /** makes an object's shaders ready off the frame */ compile: (o: THREE.Object3D) => Promise<unknown>; you: () => { character: Character; free: boolean } }) {}

  /** somebody's pair, left at (x, y, z) before him as he faced `yaw` at the rack; null: he has them on again */
  readonly left = (who: { c: Character }, at: { x: number; y: number; z: number; yaw: number } | null): void => this.set(who, who.c, at);

  private set(who: unknown, c: Character, at: { x: number; y: number; z: number; yaw: number } | null): void {
    this.late = true;
    const w = c.params.look && !c.params.mannequin ? wearOf(c.params) : null, piece = w && shoesIn(figureOf(c.params, w).parts)[0];
    if (!at || !piece) { this.pairs.delete(who); return; }
    const x = at.x + Math.sin(at.yaw) * IN, z = at.z + Math.cos(at.yaw) * IN, colour = new THREE.Color(paintOf(c.params.look, w!, c.params.sex).slots.shoe?.colour ?? "#3a2a20");
    this.pairs.set(who, { piece, colour, x, z, at: new THREE.Matrix4().makeRotationY(at.yaw).setPosition(x, at.y, z) });
  }

  private kindOf(name: string): Kind | null {
    let k = this.kinds.get(name);
    if (k !== undefined) return k;
    // (a phone's crowd has fewer kinds than you've to choose from: sandals then)
    const g = this.kit && (pairOf(this.kit, name) ?? pairOf(this.kit, "sandals_m"));
    if (!g) k = null;
    else {
      const mesh = new THREE.InstancedMesh(g, this.material, MOST);
      mesh.name = `shoes left: ${name}`; mesh.count = 0; mesh.frustumCulled = false; mesh.visible = false; mesh.receiveShadow = true;
      mesh.setColorAt(0, new THREE.Color());
      const mine: Kind = (k = { mesh, n: 0, ready: false });
      void this.o.compile(mesh).catch(() => {}).then(() => { this.scene.add(mesh); mine.ready = this.late = true; });
    }
    this.kinds.set(name, k);
    return k;
  }

  /** `at`: where you are */
  update(at: THREE.Vector3): void {
    this.yours(at);
    if (!this.late && at.distanceToSquared(this.here) < 64) return;
    const kit = this.o.kit();
    if (!kit && this.pairs.size) return;
    this.kit = kit;
    this.late = false; this.here.copy(at);
    for (const k of this.kinds.values()) if (k) k.n = 0;
    for (const p of this.pairs.values()) {
      if (Math.hypot(p.x - at.x, p.z - at.z) > SEEN) continue;
      const k = this.kindOf(p.piece);
      if (!k || k.n >= MOST) continue;
      k.mesh.setMatrixAt(k.n, p.at); k.mesh.setColorAt(k.n++, p.colour);
    }
    for (const k of this.kinds.values()) if (k) { k.mesh.count = k.n; k.mesh.visible = k.ready && k.n > 0; k.mesh.instanceMatrix.needsUpdate = true; if (k.mesh.instanceColor) k.mesh.instanceColor.needsUpdate = true; }
  }

  /** your own: off by the racks as you go in to the carpet (at the latest as you step on it), on again as you come back past them */
  private yours(at: THREE.Vector3): void {
    const { character: c, free } = this.o.you(), inn = free && (this.way || c.barefoot || this.o.rooms.inside?.kind === "mosque") ? this.o.rooms.roomAt(at.x, at.y + 0.1, at.z) : null, room = inn?.building === "mosque" ? inn.kind : null;
    if (room === null) { if (this.way || c.barefoot) { this.way = null; if (c.feet(false, true)) this.back(); else this.way = "out"; } return; }
    if (room === "prayer") { this.way = "out"; if (c.barefoot) c.feet(false, false); else this.take(c, at, 5); return; }
    this.way ??= "in";
    if (room !== "vestibule") return;
    if (this.way === "in") {
      if (c.barefoot) return;
      if (this.o.rooms.spotsNear(at.x, at.z, REACH, ["shoes"]).length) this.take(c, at, REACH); else c.feet(true, false);
    } else if (c.barefoot && (this.shelf ? Math.hypot(this.shelf.x - at.x, this.shelf.z - at.z) < REACH : this.o.rooms.spotsNear(at.x, at.z, REACH, ["shoes"]).length > 0)) { if (c.feet(false, true)) this.back(); }
  }
  private take(c: Character, at: THREE.Vector3, r: number): void {
    if (!c.feet(true, true)) return;
    const s = (this.shelf ??= this.o.visits.shelve(at.x, at.y, at.z, r));
    this.set(this, c, s && { x: s.x, y: s.y + s.up, z: s.z, yaw: s.yaw });
  }
  private back(): void { this.pairs.delete(this); this.late = true; if (this.shelf) this.o.visits.unshelve(this.shelf); this.shelf = null; }
}
