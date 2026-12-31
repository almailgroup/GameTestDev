import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { LEFT } from "../src/engine/core/cells";
import { FirstSight } from "../src/engine/core/firstSight";

/** What's new to see is drawn once its shader's made, and not waited for (engine/core/firstSight.ts). */

/** the renderer's part in it: asked to compile, a program's ready when we say; what's drawn is noted */
function game() {
  const programs = new Map<THREE.Material, { currentProgram: { isReady(): boolean } }>(), drawn: THREE.Object3D[] = [], sent: THREE.Texture[] = [], shapes: THREE.BufferGeometry[] = [];
  const slow = new Set<THREE.Material>();
  let target: THREE.WebGLRenderTarget | null = null, asked = 0;
  const camera = new THREE.PerspectiveCamera(), scene = new THREE.Scene();
  const r = {
    properties: { get: (m: THREE.Material) => programs.get(m) ?? {} },
    compile(what: THREE.Object3D, _c: THREE.Camera, of: THREE.Scene) {
      expect(of).toBe(scene);
      asked++;
      const mats = new Set<THREE.Material>();
      what.traverse(o => { for (const m of [(o as THREE.Mesh).material].flat()) if (m) { mats.add(m); if (!programs.has(m)) programs.set(m, { currentProgram: { isReady: () => !slow.has(m) } }); } });
      return mats;
    },
    initTexture: (t: THREE.Texture) => { sent.push(t); },
    getRenderTarget: () => target,
    setRenderTarget: (t: THREE.WebGLRenderTarget | null) => { target = t; },
    renderBufferDirect(_c: THREE.Camera, _s: THREE.Scene | null, _g: THREE.BufferGeometry, m: THREE.Material, o: THREE.Object3D) { if (!programs.has(m)) throw new Error("waited for a shader"); drawn.push(o); },
    render(s: THREE.Scene, c: THREE.Camera) {
      s.updateMatrixWorld();
      s.onBeforeRender(r as never, s, c, null as never, null as never, null as never);
      s.traverseVisible(o => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        if (Array.isArray(mesh.material) && !mesh.material.length) { expect(target).not.toBeNull(); shapes.push(mesh.geometry); return; }
        for (const m of [mesh.material].flat()) r.renderBufferDirect(c, s, mesh.geometry, m, o);
      });
    },
  };
  const sight = new FirstSight(r as unknown as THREE.WebGLRenderer, scene);
  const frame = () => { drawn.length = 0; r.render(scene, camera); return [...drawn]; };
  return { scene, sight, frame, slow, sent, shapes, get asked() { return asked; } };
}
const mesh = (m: THREE.Material | THREE.Material[] = new THREE.MeshStandardMaterial()) => new THREE.Mesh(new THREE.BufferGeometry(), m);

describe("the first sight of a thing", () => {
  it("says what it left out, so that its other pieces aren't drawn from another mesh's shape", () => {
    const g = game(), a = mesh();
    g.scene.add(a); g.slow.add(a.material as THREE.Material); g.frame();
    expect(LEFT.out).toBe(a);
    g.slow.clear();
    for (let i = 0; i < 4; i++) g.frame();
    expect(g.frame()).toEqual([a]);
    expect(LEFT.out).toBeNull();
  });
  it("leaves it out while its shader's made, and draws the rest", () => {
    const g = game(), a = mesh(), b = mesh();
    g.scene.add(a);
    expect(g.frame()).toEqual([a]);
    g.slow.add(b.material as THREE.Material);
    g.scene.add(b);
    for (let i = 0; i < 3; i++) expect(g.frame()).toEqual([a]);
    expect(g.sight.pending).toBe(1);
    g.slow.clear();
    expect(g.frame()).toEqual([a, b]);
    expect(g.sight.pending).toBe(0);
  });

  it("draws it that very frame when its kind of shader's been made before, and asks once for each material", () => {
    const g = game(), a = mesh(), b = mesh([new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial()]);
    g.scene.add(a, b);
    expect(g.frame()).toEqual([a, b, b]);
    const n = g.asked;
    for (let i = 0; i < 5; i++) g.frame();
    expect(g.asked).toBe(n);
    // (hidden: not till it shows)
    const c = mesh();
    c.visible = false;
    g.scene.add(c);
    g.frame();
    expect(g.asked).toBe(n);
    c.visible = true;
    expect(g.frame()).toContain(c);
  });

  it("knows a material however many there have been", () => {
    const g = game();
    for (let i = 0; i < 5000; i++) new THREE.Material();
    const a = mesh();
    g.scene.add(a);
    expect(g.frame()).toEqual([a]);
    const n = g.asked;
    g.frame();
    expect(g.asked).toBe(n);
  });

  it("has a thing to come ready before it's shown: its shaders, its pictures, its shapes", async () => {
    const g = game(), map = new THREE.Texture(), own = new THREE.MeshStandardMaterial({ map }), car = new THREE.Group().add(mesh(own), mesh(own));
    g.slow.add(own);
    let ready = false;
    void g.sight.ready([car]).then(() => { ready = true; });
    for (let i = 0; i < 5; i++) { g.frame(); await Promise.resolve(); }
    expect(g.sent).toEqual([map]);
    expect(g.shapes.length).toBe(2);
    expect(ready).toBe(false);
    g.slow.clear();
    g.frame();
    await Promise.resolve();
    await Promise.resolve();
    expect(ready).toBe(true);
    g.scene.add(car);
    expect(g.frame().length).toBe(2);
  });

  it("does the work that goes with it a step at a time, all of it, before saying it's ready; and says so if it fails", async () => {
    const g = game(), did: number[] = [];
    let ready = false, failed = "";
    void g.sight.ready([mesh()], (function* () { for (let k = 0; k < 5; k++) { did.push(k); yield; } })()).then(() => { ready = true; });
    for (let i = 0; i < 20 && !ready; i++) { g.frame(); await Promise.resolve(); await Promise.resolve(); }
    expect(did).toEqual([0, 1, 2, 3, 4]);
    expect(ready).toBe(true);
    void g.sight.ready([], (function* () { yield; throw new Error("no"); })()).catch((e: Error) => { failed = e.message; });
    for (let i = 0; i < 5; i++) { g.frame(); await Promise.resolve(); await Promise.resolve(); }
    expect(failed).toBe("no");
  });

  it("says when all that's shown is there (for the loading screen)", async () => {
    const g = game(), a = mesh();
    g.slow.add(a.material as THREE.Material);
    g.scene.add(a);
    let done = false;
    void g.sight.settled().then(() => { done = true; });
    for (let i = 0; i < 10; i++) g.frame();
    await Promise.resolve();
    expect(done).toBe(false);
    g.slow.clear();
    for (let i = 0; i < 10; i++) g.frame();
    await Promise.resolve();
    expect(done).toBe(true);
  });
});
