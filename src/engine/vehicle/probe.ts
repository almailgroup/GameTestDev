import type JoltNS from "jolt-physics/wasm-compat";
import { LAYER_FEET, LAYER_SIGHT, LAYER_WHEEL, type PhysicsWorld, type V3 } from "../physics/PhysicsWorld";

/**
 * Questions put to the static world (the ground, the kerbs, the causeway's deck, the buildings and
 * walls), the way a vehicle's wheels see it: what's under a point, how far a ray gets, and whether
 * a box would fit somewhere. One set of Jolt objects, made once and used again (no garbage).
 */
export class StaticProbe {
  private readonly J;
  private readonly q: JoltNS.NarrowPhaseQuery;
  private readonly bp: JoltNS.DefaultBroadPhaseLayerFilter;
  private readonly obj: JoltNS.DefaultObjectLayerFilter;
  private readonly bodyFilter: JoltNS.BodyFilter;
  private readonly shapeFilter: JoltNS.ShapeFilter;
  private readonly ray: JoltNS.RRayCast;
  private readonly raySettings: JoltNS.RayCastSettings;
  private readonly hit: JoltNS.CastRayClosestHitCollisionCollector;
  private readonly collide: JoltNS.CollideShapeSettings;
  private readonly any: JoltNS.CollideShapeAnyHitCollisionCollector;
  private readonly zero: JoltNS.RVec3;
  private readonly one: JoltNS.Vec3;
  private readonly half: JoltNS.Vec3;
  private readonly at: JoltNS.RVec3;
  private readonly rot: JoltNS.Quat;

  /** `feet`: without the drawn streets' own surfaces (LAYER_ROAD: there only round the cars); "sight": nor the clear glass (LAYER_GLASS) */
  constructor(world: PhysicsWorld, feet: boolean | "sight" = false) {
    const J = (this.J = world.J), layer = feet === "sight" ? LAYER_SIGHT : feet ? LAYER_FEET : LAYER_WHEEL;
    this.q = world.system.GetNarrowPhaseQuery();
    this.bp = new J.DefaultBroadPhaseLayerFilter(world.jolt.GetObjectVsBroadPhaseLayerFilter(), layer);
    this.obj = new J.DefaultObjectLayerFilter(world.jolt.GetObjectLayerPairFilter(), layer);
    this.bodyFilter = new J.BodyFilter();
    this.shapeFilter = new J.ShapeFilter();
    this.ray = new J.RRayCast();
    this.raySettings = new J.RayCastSettings();
    this.hit = new J.CastRayClosestHitCollisionCollector();
    this.collide = new J.CollideShapeSettings();
    this.any = new J.CollideShapeAnyHitCollisionCollector();
    this.zero = new J.RVec3(0, 0, 0);
    this.one = new J.Vec3(1, 1, 1);
    this.half = new J.Vec3(1, 1, 1);
    this.at = new J.RVec3(0, 0, 0);
    this.rot = new J.Quat(0, 0, 0, 1);
  }

  /**
   * How far along the ray from `from` in `dir` (a unit vector) the first static thing is, up to
   * `far` m; null if nothing's there.
   */
  cast(from: V3, dir: V3, far: number): number | null {
    this.ray.mOrigin.Set(from.x, from.y, from.z);
    this.ray.mDirection.Set(dir.x * far, dir.y * far, dir.z * far);
    this.hit.Reset();
    this.q.CastRay(this.ray, this.raySettings, this.hit, this.bp, this.obj, this.bodyFilter, this.shapeFilter);
    return this.hit.HadHit() ? this.hit.mHit.mFraction * far : null;
  }

  /** The top of whatever's under (x, z), looking down from `fromY` for `down` m: its height, or null. */
  groundY(x: number, fromY: number, z: number, down: number): number | null {
    const d = this.cast({ x, y: fromY, z }, DOWN, down);
    return d === null ? null : fromY - d;
  }

  /**
   * Would a box (full size `w` × `h` × `l`, its middle at `c`, turned `yaw` about the upright) touch
   * anything static?
   */
  boxHits(c: V3, w: number, h: number, l: number, yaw: number): boolean {
    const J = this.J;
    this.half.Set(w / 2, h / 2, l / 2);
    const shape = new J.BoxShape(this.half, Math.min(0.05, w / 4, h / 4, l / 4));
    shape.AddRef();
    this.at.Set(c.x, c.y, c.z);
    this.rot.Set(0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2));
    const m = J.RMat44.prototype.sRotationTranslation(this.rot, this.at);
    this.any.Reset();
    this.q.CollideShape(shape, this.one, m, this.collide, this.zero, this.any, this.bp, this.obj, this.bodyFilter, this.shapeFilter);
    shape.Release();
    return this.any.HadHit();
  }

  dispose(): void {
    const J = this.J;
    for (const o of [this.bp, this.obj, this.bodyFilter, this.shapeFilter, this.ray, this.raySettings, this.hit, this.collide, this.any, this.zero, this.one, this.half, this.at, this.rot]) J.destroy(o);
  }
}

const DOWN: V3 = { x: 0, y: -1, z: 0 };
