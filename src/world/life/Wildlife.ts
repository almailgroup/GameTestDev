import * as THREE from "three";
import { SIGHT } from "../../engine/core/sight";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { sendFirst } from "../traffic/upload";
import { rng } from "../kit/Kit";
import { animalMaterial, camelShape, catShape, gullShape, POSE, sheepShape, withAnim } from "./animals";

/**
 * The city's and the desert's animals: stray cats lounging round the dumpsters and the co-ops' car
 * parks, gulls wheeling over the sea and standing about on the sea wall by Souq Sharq, Green Island
 * and along the Corniche, and herds of camels and sheep grazing outside the ezbas' pens in the desert.
 *
 * Each place they live (a den, a colony, a pen) wakes when the player comes near enough to see it
 * and its animals turn up there out of sight (or too far off to notice); far behind, they go. Each
 * kind is one instanced mesh, its moves in the shader (animals.ts); here each animal only decides
 * where to go next and what to do there, as a small state machine: a cat lies in a loaf a while,
 * gets up, stretches, ambles off and lies down again (and runs from you if you come too close); a
 * gull stands about, takes off, circles over the water and comes back down; camels wander and stand,
 * sheep graze nose down and drift on. Wherever an animal stands is dry land, off the roads, and
 * clear of walls (`ok`); only gulls in the air go out over the sea.
 */

export type P2 = [number, number];
export type Kind = "cat" | "gull" | "camel" | "sheep";

/** what the animals ask of the world where they live */
export interface Ground {
  /** may an animal stand here (dry land, off the roads, not in a wall or a pen)? */
  ok(x: number, z: number): boolean;
  /** the ground's height */
  floor(x: number, z: number): number;
  /** the sea's level, for gulls over the water */
  sea?: number;
}

/** where animals live: `n` of each kind round (x, z) within `r`; gulls `over` the sea there */
export interface Den {
  kind: "strays" | "gulls" | "herd";
  x: number;
  z: number;
  r: number;
  ground: Ground;
  cats?: number;
  gulls?: number;
  camels?: number;
  sheep?: number;
  /** gulls: the middle of the water they circle over */
  over?: P2;
  /** stay out of this circle (an ezba's pens: they're outside its fence) */
  keepOut?: [number, number, number];
  seed: number;
}

/** how near the player each kind of place wakes (m), desktop and phone */
const WAKE: Record<Den["kind"], [number, number]> = { strays: [85, 60], gulls: [320, 220], herd: [480, 320] };
/** the most of each kind about at once, desktop and phone */
const MAX: Record<Kind, [number, number]> = { cat: [28, 14], gull: [40, 20], camel: [28, 14], sheep: [56, 28] };
/** drawn within this of the camera, m */
const DRAW: Record<Kind, number> = { cat: 85, gull: 320, camel: 480, sheep: 300 };

interface Beast {
  kind: Kind;
  den: Den;
  x: number; y: number; z: number; yaw: number;
  tx: number; tz: number;
  v: number;
  state: "rest" | "walk" | "flee" | "graze" | "fly" | "land" | "stretch";
  until: number;
  pose: number; posed: number;
  walk: number;
  phase: number;
  tint: THREE.Color;
  flap: number;
  /** a gull's circle: its middle, radius, height, angle and which way round */
  cx: number; cz: number; rad: number; alt: number; ang: number; turn: number;
  /** where its height was last found (finding it is a ray down: only when it's moved) */
  fx?: number; fz?: number;
  /** a gull in the air: the ground's height it circles over */
  fy?: number;
  /** coming in to land: the spot's height */
  gy?: number;
}

/**
 * A point within `r` of (x, z) where `ok` holds (a few tries, nearer the middle first), or null.
 * `rnd`: the random numbers to use.
 */
export function pickGround(x: number, z: number, r: number, ok: (x: number, z: number) => boolean, rnd: () => number, tries = 10): P2 | null {
  for (let i = 0; i < tries; i++) {
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * r * Math.min(1, 0.4 + i / tries), px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d;
    if (ok(px, pz)) return [px, pz];
  }
  return null;
}

/** Can an animal walk straight from a to b, every metre of the way being somewhere it may stand? */
export function walkable(ax: number, az: number, bx: number, bz: number, ok: (x: number, z: number) => boolean, step = 0.5): boolean {
  const l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(l / step));
  for (let i = 1; i <= n; i++) if (!ok(ax + (bx - ax) * i / n, az + (bz - az) * i / n)) return false;
  return true;
}

const COATS: Record<Kind, string[]> = {
  cat: ["#d98c3f", "#e0a060", "#2b2724", "#f2efe8", "#8f8a84", "#b07a4a", "#c9b9a2", "#5a4e45"],
  gull: ["#ffffff", "#f6f6f2", "#eeeeea"],
  camel: ["#c9a877", "#b8935f", "#d8bf94", "#c2a070", "#8a6a48", "#e3d8c0"],
  sheep: ["#efe8d6", "#e6dcc4", "#f4efe2", "#8a6a4c", "#2c2623", "#ded3bb"],
};

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _up = new THREE.Vector3(0, 1, 0);
const _frustum = new THREE.Frustum(), _pv = new THREE.Matrix4(), _sphere = new THREE.Sphere(), _eye = new THREE.Vector3();

interface Herd { mesh: THREE.InstancedMesh; anim: THREE.InstancedBufferAttribute; scale: number }

export class Wildlife {
  readonly group = new THREE.Group();
  private readonly dens: Den[] = [];
  private readonly awake = new Map<Den, Beast[]>();
  private readonly beasts: Beast[] = [];
  private readonly count: Record<Kind, number> = { cat: 0, gull: 0, camel: 0, sheep: 0 };
  private readonly max: Record<Kind, number>;
  private readonly meshes = {} as Record<Kind, Herd>;
  private readonly mobile: boolean;
  private time = 0;
  private cursor = 0;
  private readonly rnd: () => number;
  /** how many of each are about, and drawn, last frame */
  readonly stats = { cats: 0, gulls: 0, camels: 0, sheep: 0, drawn: 0, calls: 0 };

  constructor(scene: THREE.Scene | null, o: { mobile?: boolean; models?: boolean; seed?: number } = {}) {
    this.mobile = !!o.mobile;
    this.rnd = rng(o.seed ?? 4242);
    this.max = { cat: MAX.cat[this.mobile ? 1 : 0], gull: MAX.gull[this.mobile ? 1 : 0], camel: MAX.camel[this.mobile ? 1 : 0], sheep: MAX.sheep[this.mobile ? 1 : 0] };
    this.group.name = "wildlife";
    const make = (kind: Kind, g: THREE.BufferGeometry, mat: THREE.Material, scale = 1): Herd => {
      const n = this.max[kind], anim = withAnim(g, n), mesh = new THREE.InstancedMesh(g, mat, n);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setColorAt(0, new THREE.Color());
      mesh.frustumCulled = false;
      mesh.castShadow = kind !== "gull";
      mesh.receiveShadow = true;
      mesh.count = 0;
      mesh.name = `wildlife ${kind}`;
      this.group.add(mesh);
      return { mesh, anim, scale };
    };
    this.meshes.cat = make("cat", catShape(), animalMaterial({ hip: 0.17, stride: 0.55, cadence: 1.6, stretch: 0.55 }));
    this.meshes.gull = make("gull", gullShape(), animalMaterial({ hip: 0.12, stride: 0.4, cadence: 2.2, both: true }));
    this.meshes.sheep = make("sheep", sheepShape(), animalMaterial({ hip: 0.38, stride: 0.45, cadence: 1.3 }));
    this.meshes.camel = make("camel", camelShape(), animalMaterial({ hip: 1.2, stride: 0.35, cadence: 0.75, pace: true }));
    scene?.add(this.group);
    if (o.models !== false && scene) void this.loadCamel();
  }

  /** the real camel (the pens' prop model), when it's in: drawn in place of the plain one */
  private async loadCamel(): Promise<void> {
    try {
      const loader = new GLTFLoader();
      loader.setMeshoptDecoder(MeshoptDecoder);
      const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}assets/props/camel.glb`);
      let mesh: THREE.Mesh | null = null;
      for (const name of ["lod1", "lod0"]) {
        gltf.scene.getObjectByName(name)?.traverse(c => { if (!mesh && (c as THREE.Mesh).isMesh) mesh = c as THREE.Mesh; });
        if (mesh) break;
      }
      if (!mesh) return;
      const m = mesh as THREE.Mesh;
      m.updateWorldMatrix(true, false);
      // (its positions are stored as small integers, scaled by its node: out to plain metres first)
      const g = m.geometry.clone(), pos = g.getAttribute("position"), out = new Float32Array(pos.count * 3), v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).toArray(out, i * 3);
      g.setAttribute("position", new THREE.BufferAttribute(out, 3));
      g.deleteAttribute("normal");
      g.computeVertexNormals();
      g.computeBoundingBox();
      // (to metres: 2.1 m at the hump, its feet at 0, centred)
      const b = g.boundingBox!, k = 2.1 / (b.max.y - b.min.y);
      g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2).scale(k, k, k);
      g.computeBoundingBox();
      const len = g.boundingBox!.max.z, map = ((m.material as THREE.MeshStandardMaterial).map) ?? null;
      const old = this.meshes.camel, mat = animalMaterial({ hip: 1.15, stride: 0.32, cadence: 0.75, pace: true, byHeight: { front: len * 0.45, head: 1.55 }, map });
      const fresh = new THREE.InstancedMesh(g, mat, this.max.camel);
      g.setAttribute("aAnim", old.anim);
      fresh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      fresh.setColorAt(0, new THREE.Color());
      fresh.frustumCulled = false;
      fresh.castShadow = true;
      fresh.receiveShadow = true;
      fresh.count = 0;
      fresh.name = "wildlife camel";
      this.group.remove(old.mesh);
      this.group.add(fresh);
      this.meshes.camel = { mesh: fresh, anim: old.anim, scale: 1 };
    } catch (e) {
      console.warn("wildlife: no camel model, the plain one stays", e);
    }
  }

  /** A place animals live. */
  add(d: Den): void {
    this.dens.push(d);
  }

  /** every animal about now (for tests): kind, where, whether it's in the air */
  list(): { kind: Kind; x: number; z: number; y: number; flying: boolean; den: Den }[] {
    return this.beasts.map(b => ({ kind: b.kind, x: b.x, z: b.z, y: b.y, flying: b.state === "fly" || b.state === "land", den: b.den }));
  }

  /** Move them all on by `dt`, waking the places near `focus` (the player); `camera` for what's in view. */
  update(dt: number, focus: THREE.Vector3, camera: THREE.Camera | null): void {
    this.time += dt;
    if (camera) {
      camera.getWorldPosition(_eye);
      _pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      _frustum.setFromProjectionMatrix(_pv);
    } else _eye.copy(focus);
    const seen = (x: number, y: number, z: number, r: number) => { if (!camera) return false; _sphere.center.set(x, y, z); _sphere.radius = r; return _frustum.intersectsSphere(_sphere); };
    // a few places a frame: wake those come near, put to sleep those left behind
    for (let k = Math.min(this.dens.length, 24); k > 0; k--) {
      const d = this.dens[this.cursor++ % this.dens.length]!;
      const wake = WAKE[d.kind][this.mobile ? 1 : 0], dist = Math.hypot(d.x - focus.x, d.z - focus.z);
      const on = this.awake.get(d);
      if (!on && dist < wake) this.wake(d, focus, seen);
      else if (on && dist > wake + 40) this.sleep(d);
    }
    for (const b of this.beasts) this.step(b, dt, focus);
    this.draw();
  }

  private wake(d: Den, focus: THREE.Vector3, seen: (x: number, y: number, z: number, r: number) => boolean): void {
    const rnd = rng(d.seed), list: Beast[] = [];
    const want: [Kind, number][] = [["cat", d.cats ?? 0], ["gull", d.gulls ?? 0], ["camel", d.camels ?? 0], ["sheep", d.sheep ?? 0]];
    // (not while it's in view close by: they'd appear out of nothing)
    const near = Math.hypot(d.x - focus.x, d.z - focus.z) < (d.kind === "strays" ? 50 : 140);
    if (near && seen(d.x, d.ground.floor(d.x, d.z), d.z, d.r)) return;
    for (const [kind, n] of want) for (let i = 0; i < n && this.count[kind] < this.max[kind]; i++) {
      const at = pickGround(d.x, d.z, d.r, (x, z) => this.may(d, x, z), rnd, 14);
      if (!at) continue;
      const coats = COATS[kind], b: Beast = {
        kind, den: d, x: at[0], z: at[1], y: d.ground.floor(at[0], at[1]), yaw: rnd() * Math.PI * 2, tx: at[0], tz: at[1], v: 0,
        state: "rest", until: this.time + rnd() * 20, pose: 0, posed: 0, walk: 0, phase: rnd(), tint: new THREE.Color(coats[Math.floor(rnd() * coats.length)]!),
        flap: 0, cx: d.over?.[0] ?? d.x, cz: d.over?.[1] ?? d.z, rad: 10 + rnd() * 26, alt: 7 + rnd() * 16, ang: rnd() * 6.28, turn: rnd() < 0.5 ? 1 : -1,
      };
      if (kind === "cat") b.pose = b.posed = rnd() < 0.6 ? POSE.lie : POSE.stand;
      if (kind === "sheep") b.pose = b.posed = rnd() < 0.6 ? POSE.low : POSE.stand;
      // (a share of the gulls are up already)
      if (kind === "gull" && rnd() < 0.45) this.takeOff(b);
      list.push(b);
      this.beasts.push(b);
      this.count[kind]++;
    }
    this.awake.set(d, list);
  }

  private sleep(d: Den): void {
    const list = this.awake.get(d) ?? [];
    for (const b of list) { this.beasts.splice(this.beasts.indexOf(b), 1); this.count[b.kind]--; }
    this.awake.delete(d);
  }

  /** may an animal of this place stand at (x, z)? */
  private may(d: Den, x: number, z: number): boolean {
    if (d.keepOut && Math.hypot(x - d.keepOut[0], z - d.keepOut[1]) < d.keepOut[2]) return false;
    return d.ground.ok(x, z);
  }

  private takeOff(b: Beast): void {
    b.state = "fly";
    b.fy = b.den.ground.floor(b.cx, b.cz);
    b.until = this.time + 18 + this.rnd() * 40;
    b.posed = POSE.fly;
    b.v = 8 + this.rnd() * 2;
  }

  /** Somewhere to go next near its place, a straight walk from where it is; false if nowhere. */
  private wander(b: Beast, r: number, around: P2 = [b.den.x, b.den.z]): boolean {
    const d = b.den, ok = (x: number, z: number) => this.may(d, x, z);
    const to = pickGround(around[0], around[1], r, ok, this.rnd, 8);
    if (!to || !walkable(b.x, b.z, to[0], to[1], ok)) return false;
    b.tx = to[0]; b.tz = to[1];
    return true;
  }

  private step(b: Beast, dt: number, focus: THREE.Vector3): void {
    const now = this.time, rnd = this.rnd, d = b.den;
    if (b.kind === "gull" && (b.state === "fly" || b.state === "land")) { this.fly(b, dt); return; }
    // (a cat runs from you if you come close; the herds walk off a little)
    const pd = Math.hypot(b.x - focus.x, b.z - focus.z), shy = b.kind === "cat" ? 3.2 : b.kind === "gull" ? 4 : b.kind === "sheep" ? 4 : 0;
    if (shy && pd < shy && b.state !== "flee") {
      if (b.kind === "gull") { this.takeOff(b); b.cx = d.over?.[0] ?? b.x; b.cz = d.over?.[1] ?? b.z; return; }
      const ax = (b.x - focus.x) / (pd || 1), az = (b.z - focus.z) / (pd || 1);
      const ok = (x: number, z: number) => this.may(d, x, z);
      for (const turn of [0, 0.7, -0.7, 1.4, -1.4]) {
        const c = Math.cos(turn), s = Math.sin(turn), dx = ax * c - az * s, dz = ax * s + az * c, far = b.kind === "cat" ? 7 : 5;
        const tx = b.x + dx * far, tz = b.z + dz * far;
        if (ok(tx, tz) && walkable(b.x, b.z, tx, tz, ok)) { b.tx = tx; b.tz = tz; b.state = "flee"; b.posed = POSE.stand; b.v = b.kind === "cat" ? 2.6 : 1.4; break; }
      }
    }
    if (b.state === "walk" || b.state === "flee") {
      const dx = b.tx - b.x, dz = b.tz - b.z, l = Math.hypot(dx, dz);
      if (l < 0.15) {
        b.state = b.kind === "sheep" ? "graze" : "rest";
        b.until = now + (b.kind === "cat" ? 15 + rnd() * 45 : b.kind === "sheep" ? 6 + rnd() * 18 : b.kind === "gull" ? 10 + rnd() * 30 : 12 + rnd() * 35);
        b.posed = b.kind === "cat" ? (rnd() < 0.7 ? POSE.lie : POSE.stand) : b.kind === "sheep" ? POSE.low : POSE.stand;
        b.v = 0;
      } else {
        const want = Math.atan2(dx, dz);
        b.yaw += wrap(want - b.yaw) * Math.min(1, dt * (b.state === "flee" ? 8 : 3));
        // (straight along the way that was looked at when it was chosen, see `wander`: slower while still turning to it)
        const go = Math.min(l, b.v * dt * (0.25 + 0.75 * Math.max(0, Math.cos(wrap(want - b.yaw)))));
        b.x += dx / l * go; b.z += dz / l * go;
      }
    } else if (b.state === "stretch") {
      if (now > b.until) { b.state = "walk"; b.posed = POSE.stand; }
    } else if (now > b.until) {
      // done resting (or grazing): up, a stretch (cats), and off somewhere near
      if (b.kind === "gull" && rnd() < 0.55) { this.takeOff(b); return; }
      const r = b.kind === "cat" ? 6 : b.kind === "gull" ? 4 : b.kind === "sheep" ? d.r * 0.45 : d.r;
      // (sheep keep together: towards the flock's middle as often as not)
      const around: P2 | undefined = b.kind === "sheep" ? this.middle(d) : undefined;
      if (this.wander(b, r, around)) {
        b.v = b.kind === "cat" ? 0.45 : b.kind === "gull" ? 0.35 : b.kind === "sheep" ? 0.42 : 0.6;
        if (b.kind === "cat" && b.pose > 0.5 && rnd() < 0.6) { b.state = "stretch"; b.posed = POSE.low; b.until = now + 2.4; }
        else { b.state = "walk"; b.posed = POSE.stand; }
      } else b.until = now + 3 + rnd() * 5;
    }
    if (b.x !== b.fx || b.z !== b.fz) { b.y = d.ground.floor(b.x, b.z); b.fx = b.x; b.fz = b.z; }
    const k = Math.min(1, dt * 1.6);
    b.pose += (b.posed - b.pose) * k;
    b.walk += ((b.state === "walk" || b.state === "flee" ? Math.min(1.4, b.v / (b.kind === "cat" ? 0.45 : 0.5)) : 0) - b.walk) * Math.min(1, dt * 4);
  }

  /** the middle of a place's flock (sheep) */
  private middle(d: Den): P2 {
    const list = this.awake.get(d) ?? [];
    let x = 0, z = 0, n = 0;
    for (const o of list) if (o.kind === "sheep") { x += o.x; z += o.z; n++; }
    return n ? [x / n, z / n] : [d.x, d.z];
  }

  /** A gull in the air: round and round over the water, now and then a glide; then down again on the wall. */
  private fly(b: Beast, dt: number): void {
    const d = b.den, sea = d.ground.sea ?? -Infinity;
    if (b.state === "fly") {
      b.ang += b.turn * b.v / b.rad * dt;
      const tx = b.cx + Math.sin(b.ang) * b.rad, tz = b.cz + Math.cos(b.ang) * b.rad;
      // (over the water, or the wall it came from: no need to look)
      const ty = Math.max(b.fy ?? sea, sea) + b.alt + Math.sin(b.ang * 2.3 + b.phase * 6) * 1.5;
      b.yaw = Math.atan2(tx - b.x, tz - b.z) || b.yaw;
      const k = Math.min(1, dt * 1.2);
      b.x += (tx - b.x) * k; b.z += (tz - b.z) * k; b.y += (ty - b.y) * Math.min(1, dt * 0.8);
      // (flapping and gliding by turns)
      b.flap += ((Math.sin(this.time * 0.35 + b.phase * 20) > -0.2 ? 1 : 0.05) - b.flap) * Math.min(1, dt * 2);
      if (this.time > b.until) {
        const to = pickGround(d.x, d.z, d.r, (x, z) => this.may(d, x, z), this.rnd, 8);
        if (to) { b.state = "land"; b.tx = to[0]; b.tz = to[1]; b.gy = undefined; } else b.until = this.time + 10;
      }
    } else {
      // coming in to land: straight at the spot, down to it
      const gy = b.gy ??= d.ground.floor(b.tx, b.tz), dx = b.tx - b.x, dz = b.tz - b.z, l = Math.hypot(dx, dz), go = Math.min(l, 7 * dt);
      if (l > 1e-3) { b.yaw = Math.atan2(dx, dz); b.x += dx / l * go; b.z += dz / l * go; }
      b.y += (gy + Math.min(b.alt, l * 0.35) - b.y) * Math.min(1, dt * 2.5);
      b.flap += (0.8 - b.flap) * Math.min(1, dt * 3);
      if (l < 0.2) { b.state = "rest"; b.until = this.time + 15 + this.rnd() * 40; b.posed = POSE.stand; b.y = gy; b.flap = 0; b.x = b.tx; b.z = b.tz; }
    }
    b.pose += (b.posed - b.pose) * Math.min(1, dt * 2);
    b.walk = 0;
  }

  private draw(): void {
    const fill: Record<Kind, number> = { cat: 0, gull: 0, camel: 0, sheep: 0 };
    let drawn = 0;
    for (const b of this.beasts) {
      const h = this.meshes[b.kind], n = fill[b.kind];
      const d2 = (b.x - _eye.x) ** 2 + (b.z - _eye.z) ** 2, far = DRAW[b.kind] * (this.mobile ? 0.7 : 1);
      if (d2 > far * far || n >= h.mesh.instanceMatrix.count) continue;
      _sphere.center.set(b.x, b.y + 1, b.z);
      _sphere.radius = b.kind === "camel" ? 2.5 : 1.2;
      if (!_frustum.intersectsSphere(_sphere) || SIGHT.far(_sphere)) continue;
      // (a gull banks into its turn)
      if (b.kind === "gull" && b.state === "fly") _q.setFromEuler(new THREE.Euler(0, b.yaw, -b.turn * 0.35, "YXZ"));
      else _q.setFromAxisAngle(_up, b.yaw);
      _m.compose(_p.set(b.x, b.y, b.z), _q, _s.setScalar(h.scale * (b.kind === "sheep" ? 0.9 + b.phase * 0.2 : b.kind === "camel" ? 0.92 + b.phase * 0.14 : 1)));
      h.mesh.setMatrixAt(n, _m);
      h.mesh.setColorAt(n, b.tint);
      h.anim.setXYZW(n, b.phase, b.walk, b.pose, b.flap);
      fill[b.kind] = n + 1;
      drawn++;
    }
    let calls = 0;
    for (const kind of Object.keys(fill) as Kind[]) {
      const h = this.meshes[kind];
      h.mesh.count = fill[kind];
      h.mesh.visible = fill[kind] > 0;
      if (!h.mesh.visible) continue;
      calls++;
      sendFirst(h.mesh.instanceMatrix, h.mesh.count);
      if (h.mesh.instanceColor) sendFirst(h.mesh.instanceColor, h.mesh.count);
      sendFirst(h.anim, h.mesh.count);
    }
    Object.assign(this.stats, { cats: this.count.cat, gulls: this.count.gull, camels: this.count.camel, sheep: this.count.sheep, drawn, calls });
  }
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
