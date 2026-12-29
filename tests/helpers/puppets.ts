import * as THREE from "three";
import { Crowd } from "../../src/playground/crowd/Crowd";
import { CityLife, type LifeProbes } from "../../src/playground/crowd/CityLife";
import { FootMap } from "../../src/playground/crowd/footmap";
import type { Look } from "../../src/engine/character/params";
import type { RayProbe } from "../../src/engine/player/Mantle";
import type { Road } from "../../src/world/traffic/roads";

/**
 * People without bodies: the game's own crowd and its director, moving points about (no skeletons,
 * no clips: they turn and speed up as people do, and that's all), so whole streets of them can be
 * watched for minutes in a moment.
 */

export function seeded(n: number): () => number {
  let a = n >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** just enough of a Character to be moved */
function puppet(seed: number) {
  const r = seeded(seed);
  r();
  const sex = r() < 0.42 ? "female" : "male", height = Math.round((sex === "female" ? 163 : 176) + (r() - 0.5) * 20);
  const nothing = () => {};
  return {
    root: new THREE.Group(), body: new THREE.Group(), params: { sex, height, weight: r() * 0.6 - 0.2, muscle: 0.2, look: {} as Look }, mass: 72, scale: height / 175, playing: "",
    barefoot: false, feet(bare: boolean, now: boolean) { if (now) this.barefoot = bare; return this.barefoot === bare; },
    pickables: [], boneMap: new Map(), bone: () => undefined, clip: () => undefined, clipLength: () => 0, speedOf: () => 1.95, strideOf: () => 0,
    wear(look: Look) { this.params.look = look; },
    apply(p: { look: Look }) { Object.assign(this.params, structuredClone(p)); },
    play: nothing, playAt: nothing, playPaced: nothing, update: nothing, dispose: nothing, cullTo: () => true, footContact: (o: unknown) => o,
  };
}

export interface Street { crowd: Crowd; life: CityLife; camera: THREE.PerspectiveCamera; me: THREE.Vector3; step(dt: number, hour?: number): void }

/** `n` people and their director, in a world `probes` says all about; you at `me`, the camera at `eye` from there, looking past you. */
export function street(n: number, probes: Partial<LifeProbes> & { foot?: FootMap }, seed = 1, me = new THREE.Vector3(), eye = new THREE.Vector3(-1.5, 2.4, -4.5)): Street {
  const rnd = seeded(seed), floor = probes.floor ?? (() => 0), up = new THREE.Vector3(0, 1, 0);
  const crowd = new Crowd(new THREE.Scene(), { clips: new Map(), bodies: { male: { scene: new THREE.Object3D() } } } as never);
  const life = new CityLife(crowd, {
    ground: (x, z, y, down) => { const f = floor(x, z); return y >= f && y - down <= f ? { y: f, normal: up } : null; },
    // (as much as there is to learn, at once: the same however busy the machine is)
    sense: () => null, floor, random: rnd, haste: Infinity, ...probes,
  });
  const pick = seeded(seed * 31 + 7);
  for (let k = 0; k < n; k++) crowd.adopt(puppet(Math.floor(pick() * 2 ** 31)) as never, Math.floor(pick() * 2 ** 31));
  // (only once they're all in: `adopt` takes the place of whoever's away)
  for (const w of crowd.people) crowd.park(w);
  const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 4000);
  camera.position.copy(me).add(eye);
  camera.lookAt(me);
  camera.updateMatrixWorld(true);
  crowd.avoid.copy(me);
  const old = Math.random;
  return {
    crowd, life, camera, me,
    step(dt, hour = 18) {
      // (the crowd's own chance too: the same run every time)
      Math.random = rnd;
      try { crowd.avoid.copy(me); crowd.update(dt, camera); life.update(dt, me, camera, hour); } finally { Math.random = old; }
    },
  };
}

/** The first thing solid along a ray, by the people's map (everything on it taken for 2.4 m high). */
export function senseOf(foot: FootMap, floor: (x: number, z: number) => number = () => 0): RayProbe {
  const up = new THREE.Vector3(0, 1, 0);
  return (from, dir, far) => {
    for (let d = 0; d <= far; d += 0.2) {
      const x = from.x + dir.x * d, y = from.y + dir.y * d, z = from.z + dir.z * d;
      if (y < floor(x, z) + 2.4 && foot.gap(x, z) < 0.04) return { point: new THREE.Vector3(x, y, z), normal: up, distance: d };
    }
    return null;
  };
}

export const road = (pts: [number, number][], kind: Road["kind"] = "street", width = 7, more: Partial<Road> = {}): Road => ({ pts, width, lanes: 1, oneWay: false, kind, speed: 12, ...more });
