/**
 * Al-Bariq Air Base (قاعدة البارق الجوية), what of it isn't a building: its pavement and lights (Pavement.ts), its fences
 * (Fence.ts), the lamps' bodies, the signs by the taxiways, the windsocks, the watchtowers and the floodlights round it (edge.ts),
 * what's on its racks and in its launchers' places (Arms.ts).
 * The buildings are sites, made in the sites' worker as you come near (sites.ts and the builders here). Its plan's layout.ts, for the jets field.ts.
 *
 * Nothing of it is loaded, made or drawn until you're within a few kilometres.
 */
import * as THREE from "three";
import type { PhysicsLike } from "../../physicsStream";
import type { SiteLamps } from "../../RealSites";
import { Kit, type KitSolid } from "../../../kit/Kit";
import { Arms } from "./Arms";
import { edge } from "./edge";
import { Fence } from "./Fence";
import { baseOut } from "./ground";
import { BASE } from "./layout";
import { Pavement } from "./Pavement";

/** the making's reach and the drawing's, m from the fence */
const LOAD = 4500, SEEN = 9000;

export interface BaseOptions {
  scene: THREE.Scene;
  physics: PhysicsLike | null;
  lamps: SiteLamps | null;
  mobile: boolean;
}

export class Base {
  readonly group = new THREE.Group();
  readonly pavement = new Pavement();
  readonly fence: Fence;
  readonly arms: Arms;
  readonly stats = { ready: false, solids: 0, triangles: 0, ms: 0, worst: 0 };
  private steps: Generator<void, void, unknown> | null = null;
  private asked = false;
  private kit: Kit | null = null;
  private readonly solids = new Map<string, KitSolid[]>();
  private readonly bodies = new Map<string, unknown>();

  constructor(private readonly o: BaseOptions) {
    this.fence = new Fence(o.mobile); this.arms = new Arms(o.mobile);
    this.group.name = "air base"; this.group.matrixAutoUpdate = false; this.group.visible = false;
    this.group.add(this.pavement.group, this.fence.group, this.arms.group);
    o.scene.add(this.group);
  }

  /** each frame: `at` where you are, `bodies` what moves and needs what's solid by it */
  update(at: { x: number; z: number }, camera: THREE.PerspectiveCamera, viewHeight: number, bodies: readonly { x: number; z: number }[]): void {
    const eye = camera.position, d = Math.hypot(eye.x - BASE.x, eye.z - BASE.z) - 2400, by = Math.hypot(at.x - BASE.x, at.z - BASE.z) - 2400;
    if (!this.asked && Math.min(d, by) < LOAD) { this.asked = true; this.steps = this.build(); }
    if (this.steps) {
      const t0 = performance.now();
      do { if (this.steps.next().done) { this.steps = null; this.stats.ready = true; break; } } while (performance.now() - t0 < 2);
      const ms = performance.now() - t0; this.stats.ms += ms; this.stats.worst = Math.max(this.stats.worst, ms);
    }
    this.group.visible = this.asked && d < Math.min(SEEN, camera.far);
    if (!this.group.visible) return;
    this.pavement.update(camera, viewHeight); this.fence.update(eye); this.arms.update(eye); this.kit?.update(eye);
    if (this.o.physics && baseOut(at.x, at.z) < 200) this.solidsBy(bodies);
  }

  private readonly solid = (s: KitSolid): void => {
    const key = `${Math.floor(s.x / 64)},${Math.floor(s.z / 64)}`;
    (this.solids.get(key) ?? this.solids.set(key, []).get(key)!).push(s); this.stats.solids++;
  };
  private *build(): Generator<void, void, unknown> {
    yield* this.pavement.build();
    yield* this.fence.build(this.solid); Arms.solids(this.solid);
    const kit = new Kit("air base: edge", this.solid, 400, [BASE.x, BASE.z]), lamps: number[] = [], floods: number[] = [], aimed: number[] = [];
    yield* edge(kit, this.pavement.fieldLights, lamps, floods, aimed);
    yield* kit.finishing();
    this.o.lamps?.addGroup("air base", lamps, () => BASE.y, "post"); this.o.lamps?.addGroup("air base floods", floods, () => BASE.y, "mast"); this.o.lamps?.addGroup("air base floodlit", aimed, () => BASE.y, "mast", false); // (light on the concrete, no lamp hanging there)
    if (this.o.mobile) kit.group.traverse(m => { m.castShadow = false; });
    this.kit = kit; this.group.add(kit.group); kit.group.updateMatrixWorld(true);
    this.stats.triangles = kit.triangles;
  }

  private solidsBy(bodies: readonly { x: number; z: number }[]): void {
    const want = new Set<string>();
    for (const b of bodies) { const i = Math.floor(b.x / 64), j = Math.floor(b.z / 64); for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) want.add(`${i + a},${j + c}`); }
    for (const [key, body] of this.bodies) if (!want.has(key)) { this.o.physics!.remove(body as never); this.bodies.delete(key); }
    for (const key of want) {
      const s = this.solids.get(key);
      if (!s || this.bodies.has(key)) continue;
      this.bodies.set(key, this.o.physics!.addBoxes(s.map(b => ({ size: { x: b.w, y: b.y1 - b.y0, z: b.d }, pos: { x: b.x, y: (b.y0 + b.y1) / 2, z: b.z }, yaw: b.yaw }))));
      return;
    }
  }
}
