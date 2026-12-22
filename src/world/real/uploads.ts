/**
 * New geometry on its way to the graphics card, so much a frame. A tile's streets and buildings, or a
 * landmark, are megabytes; three.js sends all of a geometry's arrays in the frame it first comes
 * across it, and that's a frame lost, on a phone above all. So a new geometry is kept out of the
 * scene at first, its arrays taken off it and given back a few at a time, on a stand-in that's never
 * drawn (three.js sends what an object in sight has before it looks whether its material shows);
 * once they're all over there it's handed back whole, to be shown. (Its index goes when it's first
 * drawn: a seventh of it or so.)
 */
import * as THREE from "three";

interface Job {
  geos: { geo: THREE.BufferGeometry; left: [string, THREE.BufferAttribute][] }[];
  done: () => void;
  /** one of them let go of on the way: nobody's waiting any more */
  off: boolean;
}

export class Uploads {
  readonly stats = { waiting: 0, frameKB: 0, maxKB: 0 };
  private readonly jobs: Job[] = [];
  private readonly stands: THREE.Mesh[] = [];
  private readonly none = new THREE.BufferGeometry();
  private readonly never = new THREE.MeshBasicMaterial({ visible: false });
  private readonly group = new THREE.Group();

  constructor(scene: THREE.Object3D) {
    this.group.name = "uploads";
    this.group.matrixAutoUpdate = false;
    scene.add(this.group);
  }

  /** send these geometries over; `done` once they're there (never, if one's disposed of before that) */
  add(geos: readonly THREE.BufferGeometry[], done: () => void): void {
    const job: Job = { geos: geos.map(geo => ({ geo, left: Object.entries(geo.attributes) as [string, THREE.BufferAttribute][] })), done, off: false };
    for (const { geo, left } of job.geos) {
      for (const [name] of left) geo.deleteAttribute(name);
      geo.addEventListener("dispose", () => { job.off = true; for (const s of this.stands) if (s.geometry === geo) { s.visible = false; s.geometry = this.none; } });
    }
    this.jobs.push(job);
  }

  /** (each frame, before it's drawn) what was sent last frame is there: on with the next, `budget` bytes of it (one array at least) */
  update(budget: number): void {
    for (const s of this.stands) { s.visible = false; s.geometry = this.none; }
    let bytes = 0, stand = 0;
    while (this.jobs.length) {
      const job = this.jobs[0]!;
      if (job.off) { this.jobs.shift(); continue; }
      while (job.geos.length && !job.geos[0]!.left.length) job.geos.shift();
      if (!job.geos.length) {
        // (its last arrays went in an earlier frame: it's all there. This frame's, not yet)
        if (stand) break;
        this.jobs.shift();
        job.done();
        continue;
      }
      if (stand && bytes >= budget) break;
      const g = job.geos[0]!, m = this.stands[stand] ?? this.stand();
      stand++;
      m.geometry = g.geo;
      m.visible = true;
      do {
        const [name, a] = g.left.shift()!;
        g.geo.setAttribute(name, a);
        bytes += a.array.byteLength;
      } while (g.left.length && bytes < budget);
      // (the stand-in keeps it in the scene till the frame's drawn)
      if (g.left.length) break;
      if (job.geos.length === 1) break;
      job.geos.shift();
    }
    this.stats.waiting = this.jobs.length;
    this.stats.frameKB = bytes / 1024;
    this.stats.maxKB = Math.max(this.stats.maxKB, this.stats.frameKB);
  }

  private stand(): THREE.Mesh {
    const m = new THREE.Mesh(this.none, this.never);
    m.frustumCulled = false;
    m.matrixAutoUpdate = false;
    this.stands.push(m);
    this.group.add(m);
    return m;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.jobs.length = 0;
    this.never.dispose();
  }
}
