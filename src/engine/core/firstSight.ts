import { LEFT } from "./cells";
import * as THREE from "three";
import { walkShown } from "./sceneWalk";

/** what's known of a material (0: never seen) */
const SHOWN = 1, COMING = 2;

/**
 * Nothing stops the game the first time it's seen. A material's shader takes the browser from a few
 * milliseconds to a good part of a second to make, and three.js waits for it where it's first drawn:
 * the picture stood still each time something of a new kind came by. Here, a material nobody has seen
 * yet has its shader made on the side, and what wears it is left out of the picture till it's ready:
 * nearly always it was made before (another of its kind), and then it's drawn at once.
 *
 * `ready` does the same for something about to come (a car's close-up model), its pictures and shapes
 * sent to the graphics card too, a little a frame.
 */
export class FirstSight {
  /** by a material's number: 0, SHOWN or COMING */
  private state = new Uint8Array(4096);
  /** what wears a material not asked for yet, and the materials whose shaders are being made */
  private readonly fresh: THREE.Object3D[] = [];
  private readonly coming: THREE.Material[] = [];
  /** what's to be sent, a little a frame, and who waits for shaders */
  private readonly jobs: ((camera: THREE.Camera) => void)[] = [];
  private readonly waits: { mats: Set<THREE.Material>; done: () => void }[] = [];
  private readonly settling: { until: number; calm: number; done: () => void }[] = [];
  /** how long a frame may spend on it, ms (more while there's a crowd of it: the world just opened, or you've been set down elsewhere) */
  private readonly budget = 4;
  readonly stats = { materials: 0, late: 0 };

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly scene: THREE.Scene) {
    walkShown(scene, this.see);
    const before = scene.onBeforeRender;
    scene.onBeforeRender = (r, s, camera, ...rest) => {
      before.call(scene, r, s, camera, ...rest);
      this.work(camera);
    };
    const draw = renderer.renderBufferDirect;
    renderer.renderBufferDirect = (camera, of, geometry, material, object, group) => {
      if (this.coming.length + this.fresh.length > 0 && of === scene && this.state[material.id] === COMING) { this.stats.late++; LEFT.out = object; return; }
      LEFT.out = null;
      draw.call(renderer, camera, of, geometry, material, object, group);
    };
  }

  /** shaders still on their way */
  get pending(): number { return this.fresh.length + this.coming.length; }

  /** (everything that's shown comes by here every frame) */
  private readonly see = (o: THREE.Object3D): void => {
    const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    if (m === undefined) return;
    if (!Array.isArray(m)) { if (!this.state[m.id]) { this.mark(m); this.fresh.push(o); } return; }
    let any = false;
    for (const x of m) if (x && !this.state[x.id]) { this.mark(x); any = true; }
    if (any) this.fresh.push(o);
  };

  private mark(m: THREE.Material): void {
    if (m.id >= this.state.length) { const more = new Uint8Array(Math.max(m.id + 1, this.state.length * 2)); more.set(this.state); this.state = more; }
    this.state[m.id] = COMING;
    this.stats.materials++;
  }

  /** have these things' shaders asked for */
  private ask(list: readonly THREE.Object3D[], camera: THREE.Camera): Set<THREE.Material> {
    // (just these, not what's inside them: that comes by itself)
    const these = { traverse: (f: (o: THREE.Object3D) => void) => list.forEach(f), traverseVisible: () => {} };
    return this.renderer.compile(these as unknown as THREE.Object3D, camera, this.scene);
  }

  private isReady(m: THREE.Material): boolean {
    const p = (this.renderer.properties.get(m) as { currentProgram?: { isReady(): boolean } }).currentProgram;
    return !p || p.isReady();
  }

  private work(camera: THREE.Camera): void {
    if (this.fresh.length || this.jobs.length) {
      const t0 = performance.now(), most = Math.max(this.budget, (this.fresh.length + this.jobs.length) / 4);
      // (one at a time while there are few: each may be a shader put together from nothing, several ms)
      while (this.fresh.length && performance.now() - t0 < most) for (const m of this.ask(this.fresh.splice(0, this.fresh.length > 40 ? 8 : 1), camera)) if (this.state[m.id] === COMING) this.coming.push(m);
      while (this.jobs.length && performance.now() - t0 < most) this.jobs.shift()!(camera);
    }
    for (let i = this.coming.length - 1; i >= 0; i--) if (this.isReady(this.coming[i]!)) { this.state[this.coming[i]!.id] = SHOWN; this.coming[i] = this.coming[this.coming.length - 1]!; this.coming.pop(); }
    for (let i = this.waits.length - 1; i >= 0; i--) {
      const w = this.waits[i]!;
      for (const m of w.mats) if (this.isReady(m)) w.mats.delete(m);
      if (!w.mats.size) { this.waits.splice(i, 1); w.done(); }
    }
    for (let i = this.settling.length - 1; i >= 0; i--) {
      const w = this.settling[i]!;
      // (a few frames running: what's shown brings more along)
      w.calm = this.pending ? 0 : w.calm + 1;
      if (w.calm > 5 || performance.now() > w.until) { this.settling.splice(i, 1); w.done(); }
    }
  }

  /** Resolves once everything that's shown has its shaders (or after `most` ms of trying): for taking the loading screen away. */
  settled(most = 6000): Promise<void> {
    return new Promise(done => { this.settling.push({ until: performance.now() + most, calm: 0, done }); });
  }

  /** Have these things (and all in them) made ready to be drawn, a little a frame, and some `work` of theirs done, a step at a time: resolves once they are. */
  ready(things: readonly THREE.Object3D[], work?: Iterator<unknown>): Promise<void> {
    const wears = new Map<THREE.Material, THREE.Object3D>(), pictures = new Set<THREE.Texture>(), shapes = new Set<THREE.BufferGeometry>();
    for (const t of things) t.traverse(o => {
      const mesh = o as THREE.Mesh;
      if (!mesh.material) return;
      shapes.add(mesh.geometry);
      for (const m of [mesh.material].flat()) {
        if (wears.has(m)) continue;
        wears.set(m, o);
        for (const v of Object.values(m)) if ((v as THREE.Texture | null)?.isTexture) pictures.add(v as THREE.Texture);
      }
    });
    return new Promise((done, failed) => {
      const mats = new Set<THREE.Material>();
      for (const o of new Set(wears.values())) this.jobs.push(camera => { for (const m of this.ask([o], camera)) mats.add(m); });
      for (const p of pictures) this.jobs.push(() => this.renderer.initTexture(p));
      for (const g of shapes) this.jobs.push(() => this.send(g));
      const step = () => {
        try { if (work && !work.next().done) { this.jobs.unshift(step); return; } } catch (e) { failed(e); return; }
        this.waits.push({ mats, done });
      };
      this.jobs.push(step);
    });
  }

  private readonly nowhere = new THREE.WebGLRenderTarget(1, 1);
  private readonly stage = new THREE.Scene();
  private readonly eye = new THREE.PerspectiveCamera();

  /** a shape sent to the card: "drawn" with no material at all, which draws nothing but has it sent */
  private send(g: THREE.BufferGeometry): void {
    const r = this.renderer, was = r.getRenderTarget(), mesh = new THREE.Mesh(g, []);
    mesh.frustumCulled = false;
    this.stage.add(mesh);
    r.setRenderTarget(this.nowhere);
    r.render(this.stage, this.eye);
    r.setRenderTarget(was);
    this.stage.remove(mesh);
  }
}
