import * as THREE from "three";
import { beforeShadows, SHADOW_ONLY } from "../env/shadowPass";
import { lampDark } from "./carGlow";
import { PART } from "./carMesh";
import { STANDING } from "./tyreSquash";
import { sendFirst } from "./upload";
import type { VehicleRig } from "./vehicleRig";
import type { CarLods } from "./vehicles";
import { wheelGeometry, wheelMatrix } from "./wheels";

/**
 * The shadows of every vehicle: the traffic's, the parked ones', the ones to drive. Each casts its
 * model's middling shape and plain wheels (about 11,000 triangles, a phone 3,700; a rig with its cabin has
 * 230,000, and its shadow, a corner every few centimetres, looks the same), one instanced mesh a model, and only those
 * the sun's shadow map takes in: it reaches 45 m round the player, the traffic half a kilometre.
 *
 * Whoever draws vehicles puts a source in `sources`: asked just before the shadow map is drawn, it
 * adds each of its vehicles (`add`, or `rig` for one drawn as a rig).
 */
type How = "" | "see-through" | "bare";
interface Hull { mesh: THREE.InstancedMesh; n: number }
/** one model's plain shape: its corners, and its faces with the glass first and the wheels last */
interface Shape { position: THREE.BufferAttribute; index: THREE.BufferAttribute; glass: number; wheels: number; radius: number; mid: number }

/** at night, a car this near what the map's round is cast wherever it is: the headlamps' beam has it too, m */
const BEAM = 55;

const shapes = new WeakMap<THREE.BufferGeometry, Shape>();

/** cast by the middling shape rather than the plainest (a computer): it lies closer to the car's own, whose sides it shades too */
export const HULLS = { fine: true };

/** A model's plain shape (made the first time). */
function shapeOf(l: CarLods): Shape {
  const last = l.geometries.length - 1, close = l.geometries[last - 1], body = HULLS.fine && close?.index && close.index.count <= 36000 ? close : l.geometries[last]!;
  let s = shapes.get(body);
  if (s) return s;
  const P = body.getAttribute("position"), I = body.index!, part = body.getAttribute("aPart");
  const pos: number[] = Array.from(P.array as ArrayLike<number>), glass: number[] = [], rest: number[] = [], wheels: number[] = [];
  for (let t = 0; t < I.count; t += 3) (part && part.getX(I.getX(t)) === PART.GLASS ? glass : rest).push(I.getX(t), I.getX(t + 1), I.getX(t + 2));
  const m = new THREE.Matrix4(), v = new THREE.Vector3(), still = new THREE.Matrix4().elements;
  for (const w of l.wheels) {
    const g = wheelGeometry(w.style, "far");
    if (!g) continue;
    const p = g.getAttribute("position"), ix = g.index!, from = pos.length / 3;
    wheelMatrix(m.elements, 0, still, 0, w, w.radius - STANDING, 0, 0);
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m); pos.push(v.x, v.y, v.z); }
    for (let i = 0; i < ix.count; i++) wheels.push(from + ix.getX(i));
  }
  const ball = body.boundingSphere ?? (body.computeBoundingSphere(), body.boundingSphere!), all = [...glass, ...rest, ...wheels];
  s = {
    position: new THREE.BufferAttribute(new Float32Array(pos), 3), index: new THREE.BufferAttribute(pos.length / 3 > 65535 ? new Uint32Array(all) : new Uint16Array(all), 1),
    glass: glass.length, wheels: wheels.length, radius: ball.radius + Math.abs(ball.center.z), mid: ball.center.y,
  };
  shapes.set(body, s);
  return s;
}

/** (both sides of each face: the body is a shell with no floor, as carMaterial.ts casts it) */
const MATERIAL = new THREE.MeshBasicMaterial();
MATERIAL.shadowSide = THREE.DoubleSide;

const made = new WeakMap<THREE.Object3D, CarShadows>();

export class CarShadows {
  /** whoever draws vehicles: asked for them before the shadow map's drawn */
  readonly sources = new Set<(s: CarShadows) => void>();
  private readonly hulls = new Map<string, Hull>();
  private readonly ball = new THREE.Sphere();
  /** what the map's round (the player) */
  readonly at = new THREE.Vector3();
  private view: THREE.Frustum | null = null;
  private lit = false;

  /** The vehicles' shadows in a scene (one for all of them). */
  static in(scene: THREE.Object3D): CarShadows {
    let s = made.get(scene);
    if (!s) made.set(scene, s = new CarShadows(scene));
    return s;
  }

  private constructor(private readonly scene: THREE.Object3D) {
    beforeShadows(scene, (view, at) => this.fill(view, at));
  }

  /** how many are cast now, and their triangles */
  get stats(): { cars: number; triangles: number } {
    let cars = 0, triangles = 0;
    for (const h of this.hulls.values()) { cars += h.mesh.count; triangles += h.mesh.count * h.mesh.geometry.drawRange.count / 3; }
    return { cars, triangles };
  }

  private fill(view: THREE.Frustum, at: THREE.Vector3): void {
    this.view = view;
    this.at.copy(at);
    this.lit = lampDark() > 0.04;
    for (const h of this.hulls.values()) h.n = 0;
    for (const ask of this.sources) ask(this);
    for (const h of this.hulls.values()) {
      h.mesh.count = h.n;
      h.mesh.visible = h.n > 0;
      if (!h.n) continue;
      sendFirst(h.mesh.instanceMatrix, h.n);
    }
  }

  /** One vehicle: its shapes, and where it is (its matrix, column-major, at `o`). `how`: the sun shines in through its windows; it's up on blocks without its wheels. */
  add(l: CarLods, m: ArrayLike<number>, o: number, how: How = ""): void {
    const s = shapeOf(l), b = this.ball, x = m[o + 12]!, y = m[o + 13]!, z = m[o + 14]!;
    b.center.set(x, y + s.mid, z);
    b.radius = s.radius;
    if (!this.view!.intersectsSphere(b) && !(this.lit && (x - this.at.x) ** 2 + (z - this.at.z) ** 2 < BEAM * BEAM)) return;
    const h = this.hull(l.key, s, how), a = h.mesh.instanceMatrix.array, i = h.n++ * 16;
    for (let k = 0; k < 16; k++) a[i + k] = m[o + k]!;
  }

  /** One drawn as a rig: its plain shape, unless its door's open (then all of it, as it stands). */
  rig(l: CarLods, rig: VehicleRig, how: How = ""): void {
    const open = Math.abs(rig.door?.pivot.rotation.y ?? 0) > 0.01;
    rig.ownShadow = open;
    if (!open && rig.root.visible) this.add(l, rig.root.matrixWorld.elements, 0, how);
  }

  /** the mesh a model's are cast with, with room for one more */
  private hull(id: string, s: Shape, how: How): Hull {
    const key = how ? `${id} ${how}` : id;
    let h = this.hulls.get(key);
    if (h && h.n < h.mesh.instanceMatrix.count) return h;
    const g = new THREE.BufferGeometry(), size = h ? h.n * 2 : 8;
    g.setAttribute("position", s.position);
    g.setIndex(s.index);
    const from = how === "see-through" ? s.glass : 0;
    g.setDrawRange(from, s.index.count - from - (how === "bare" ? s.wheels : 0));
    const mesh = new THREE.InstancedMesh(g, MATERIAL, size);
    mesh.name = `car shadows ${key}`;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.layers.set(SHADOW_ONLY);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.raycast = () => {};
    mesh.count = 0;
    if (h) {
      mesh.instanceMatrix.array.set(h.mesh.instanceMatrix.array);
      this.scene.remove(h.mesh);
      h.mesh.geometry.dispose();
      h.mesh.dispose();
      h.mesh = mesh;
    } else this.hulls.set(key, h = { mesh, n: 0 });
    this.scene.add(mesh);
    return h;
  }
}
