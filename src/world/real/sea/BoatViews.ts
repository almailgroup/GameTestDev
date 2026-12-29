import * as THREE from "three";
import type { BoatKind } from "../../../engine/boat/boats";
import { Kit } from "../../kit/Kit";
import { making, makingPart, shapeOf, type BoatShape } from "./models";
import type { ShapeJob, ShapeMade } from "./shapesWorker";

/** The boats as they're drawn: shapes made in a worker (where there's none, a piece at a time between frames) and shared by every boat of that kind and paint, a boat's own parts, and all their lamps in one draw. */
type Part = "helm" | "drive" | "glass" | "lid";
interface Kept { geo: THREE.BufferGeometry | null; users: number; seen: number }
export class BoatShapes {
  readonly material = Kit.material();
  readonly glass = new THREE.MeshStandardMaterial({ color: "#a9c3ca", transparent: true, opacity: 0.26, roughness: 0.06, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide });
  /** what keeps the sea out of a boat's inside: nothing drawn, only its depth, before the water's */
  readonly lid = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true, transparent: true, side: THREE.DoubleSide });
  private readonly kept = new Map<string, Kept>(); private readonly small = new Map<string, THREE.BufferGeometry | null>(); private going: { key: string; small: boolean; run: Generator<void, THREE.BufferGeometry, void> } | null = null; private readonly queue: ShapeJob[] = []; private clock = 0;
  /** the worker, there while there's something to make and a little after; what it's at; since when it's had nothing to do, s; and whether it's let us down */
  private hand: Worker | null = null; private readonly out = new Map<string, ShapeJob>(); private rest = 0; private lost = typeof Worker === "undefined";
  /** the hull in that detail, or null till it's made */
  hull(kind: BoatKind, look: number, fine: number): THREE.BufferGeometry | null {
    const key = `${kind}|${look}|${fine}`; let k = this.kept.get(key); if (!k) { this.kept.set(key, k = { geo: null, users: 0, seen: 0 }); this.queue.push({ key, part: null, kind, look, fine }); } k.seen = this.clock; return k.geo;
  }
  /** its smaller parts, all there? If not they're made too: a boat's only put in the world once they are */
  ready(kind: BoatKind, look: number): boolean { let all = true; for (const n of ["helm", "drive", "glass", "lid"] as const) if (!this.ask(n, kind, look)) all = false; return all; }
  part(name: Part, kind: BoatKind, look: number): THREE.BufferGeometry | null { const g = this.ask(name, kind, look); return g?.getAttribute("position") ? g : null; }
  private ask(name: Part, kind: BoatKind, look: number): THREE.BufferGeometry | null {
    const key = `${name}|${kind}|${name === "glass" || name === "lid" ? 0 : look}`, g = this.small.get(key); if (g !== undefined) return g; let made: THREE.BufferGeometry | null = null;
    if (name === "lid") { const s = shapeOf(kind), pos: number[] = [], idx: number[] = []; s.lid.forEach((l, i) => { pos.push(l.half, s.lidY, l.z, -l.half, s.lidY, l.z); if (i) { const a = i * 2; idx.push(a - 2, a - 1, a + 1, a - 2, a + 1, a); } }); made = new THREE.BufferGeometry(); if (pos.length) { made.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); made.setIndex(idx); } }
    else if (name === "drive" && !shapeOf(kind).drive || name === "glass" && kind === "dhow") made = new THREE.BufferGeometry(); else this.queue.unshift({ key, part: name, kind, look, fine: 1 });
    this.small.set(key, made); return made;
  }
  /** Go on making what's wanted (here, for `ms`, if there's no worker); and let go of what's not been asked for in a while. */
  work(ms: number, dt: number): void {
    this.clock += dt; if (!this.lost) this.send(dt); else for (const end = performance.now() + ms; performance.now() < end;) {
      if (!this.going) { const q = this.queue.shift(); if (!q) break; this.going = { key: q.key, small: !!q.part, run: q.part ? makingPart(q.part, q.kind, q.look) : making(q.kind, q.look, q.fine) }; }
      const r = this.going.run.next(); if (r.done) { this.keep(this.going.key, this.going.small, r.value); this.going = null; }
    }
    if (this.kept.size > 9) for (const [key, k] of this.kept) if (k.geo && this.clock - k.seen > 40) { k.geo.dispose(); this.kept.delete(key); break; }
  }
  private keep(key: string, small: boolean, g: THREE.BufferGeometry): void { if (small) this.small.set(key, g); else { const k = this.kept.get(key); if (k) k.geo = g; else g.dispose(); } }
  /** the next to the worker, one ahead of the one it's at; let go once there's been nothing for it for a while */
  private send(dt: number): void {
    if (!this.queue.length && !this.out.size) { if (this.hand && (this.rest += dt) > 25) { this.hand.terminate(); this.hand = null; } return; }
    this.rest += this.out.size ? dt : 0; if (this.out.size && this.rest > 20) { this.fail("no answer"); return; }
    if (this.queue.length && this.out.size < 2) try {
      if (!this.hand) { const w = this.hand = new Worker(new URL("./shapesWorker.ts", import.meta.url), { type: "module" }); w.onmessage = (e: MessageEvent<ShapeMade>) => this.made(e.data); w.onerror = e => { e.preventDefault?.(); this.fail(e.message); }; }
      const j = this.queue.shift()!; this.out.set(j.key, j); this.rest = 0; this.hand.postMessage(j);
    } catch (e) { this.fail(String(e)); }
  }
  private made(m: ShapeMade): void {
    const j = this.out.get(m.key); if (!j) return; this.rest = 0; if (m.error) { this.fail(m.error); return; } this.out.delete(m.key);
    const g = new THREE.BufferGeometry(); for (const s of m.streams!) g.setAttribute(s.name, new THREE.BufferAttribute(s.array as THREE.TypedArray, s.size, s.norm)); g.setIndex(new THREE.BufferAttribute(m.index!, 1)); const [x, y, z, r] = m.round!; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(x, y, z), r); this.keep(m.key, !!j.part, g);
  }
  /** it couldn't start, or fell over: what it had, and all after it, is made here */
  private fail(why: string): void { if (this.lost) return; console.warn("boats' shapes:", why); this.lost = true; this.hand?.terminate(); this.hand = null; this.queue.unshift(...this.out.values()); this.out.clear(); }
  get busy(): boolean { return !!this.going || this.queue.length > 0 || this.out.size > 0; }
  /** One shape a frame is drawn for the first time (the card's sent it then, a few hundred kB each): whether it may be this one's turn. */
  first(g: THREE.BufferGeometry): boolean { if (this.sent.has(g)) return true; if (!this.turn) return false; this.turn = false; this.sent.add(g); return true; }
  /** nothing new has been sent to the card this frame yet (the boats set it at its start) */
  turn = true; private readonly sent = new WeakSet<THREE.BufferGeometry>();
  /** a worker kept, to be let go of in time */
  get hired(): boolean { return !!this.hand; }
  /** one of everything, for the shaders to be made ready from */
  sample(): THREE.Group { const g = new THREE.Group(), b = new THREE.BoxGeometry(0.1, 0.1, 0.1); g.add(new THREE.Mesh(b, this.glass), new THREE.Mesh(b, this.lid)); return g; }
}

export class BoatDraw {
  readonly root = new THREE.Group(); readonly shape: BoatShape;
  private readonly near: THREE.Mesh; private readonly wheel = new THREE.Group(); private readonly turnsBy: THREE.Object3D; private readonly leg: THREE.Mesh | null = null; private readonly small: THREE.Object3D[] = []; private fine = -1;
  /** drawn yet (its shape's made) */
  get ready(): boolean { return this.fine >= 0; }
  constructor(private readonly shapes: BoatShapes, readonly kind: BoatKind, readonly look: number) {
    const s = this.shape = shapeOf(kind), m = shapes.material; this.near = new THREE.Mesh(new THREE.BufferGeometry(), m); this.near.castShadow = this.near.receiveShadow = true; this.near.visible = false; this.root.add(this.near);
    const w = new THREE.Mesh(shapes.part("helm", kind, look)!, m); w.castShadow = true; this.turnsBy = w; this.wheel.position.set(...s.wheel.at); this.wheel.rotation.x = s.wheel.tilt; this.wheel.add(w); this.small.push(this.wheel);
    const d = shapes.part("drive", kind, look); if (d && s.drive) { this.leg = new THREE.Mesh(d, m); this.leg.castShadow = true; this.leg.position.set(...s.drive.at); this.root.add(this.leg); }
    const lid = shapes.part("lid", kind, look); if (lid) { const l = new THREE.Mesh(lid, shapes.lid); l.renderOrder = 0.4; this.root.add(l); }
    const g = shapes.part("glass", kind, look); if (g) { const l = new THREE.Mesh(g, shapes.glass); l.renderOrder = 0.3; this.small.push(l); }
    this.root.add(...this.small); this.root.visible = false; this.root.name = kind;
  }
  /** as it is: where, how far from the eye, its wheel turned (rad, + left), its drive (−1 … 1) */
  set(at: THREE.Vector3, rot: THREE.Quaternion, far: number, wheel: number, steer: number, swing: number, coarse: number): void {
    this.near.frustumCulled = true; this.root.position.copy(at); this.root.quaternion.copy(rot); const want = far < (this.fine === 1 ? 52 : 44) ? 1 : coarse; const g = this.shapes.hull(this.kind, this.look, want); if (this.fine !== want && g && this.shapes.first(g)) { /* (drawn whichever way they look: not all sent at once as they turn to them) */ this.near.frustumCulled = false; this.near.geometry = g; this.fine = want; this.near.visible = true; } this.root.visible = this.fine >= 0;
    const close = far < 60; for (const o of this.small) o.visible = close; if (this.kind === "jetski") this.turnsBy.rotation.y = wheel; else this.turnsBy.rotation.z = -wheel; if (this.leg) this.leg.rotation.y = -steer * swing;
  }
  dispose(): void { this.root.removeFromParent(); }
}

/** Every lamp on every boat that's drawn, in one draw: its core and its glow, there when it's dark. */
export class Lamps {
  readonly points: THREE.Points; private readonly pos: THREE.BufferAttribute; private readonly col: THREE.BufferAttribute; private n = 0; private readonly most: number; private readonly u = { high: { value: 900 }, much: { value: 0 } };
  constructor(most: number) {
    this.most = most; const g = new THREE.BufferGeometry(); this.pos = new THREE.BufferAttribute(new Float32Array(most * 3), 3).setUsage(THREE.DynamicDrawUsage); this.col = new THREE.BufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute("position", this.pos); g.setAttribute("aCol", this.col);
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: "attribute vec4 aCol; uniform float high; varying vec3 vC; void main() { vC = aCol.rgb; vec4 v = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * v; gl_Position.z -= 0.0004 * gl_Position.w; gl_PointSize = clamp(aCol.a * high * projectionMatrix[1][1] * 0.5 / -v.z, 2.5, 220.0); }",
      fragmentShader: "uniform float much; varying vec3 vC; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; float a = pow(1.0 - r, 2.6) * 0.75 + smoothstep(0.2, 0.05, r) * 1.6; gl_FragColor = vec4(vC * a * much, 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}" }));
    this.points.frustumCulled = false; this.points.visible = false; this.points.renderOrder = 5; this.points.name = "boat lamps";
  }
  begin(): void { this.n = 0; }
  add(d: BoatDraw): void {
    for (const l of d.shape.lamps) { if (this.n >= this.most) return; V.set(...l.at).applyQuaternion(d.root.quaternion).add(d.root.position); const c = TINT[l.colour]; this.pos.setXYZ(this.n, V.x, V.y, V.z); this.col.setXYZW(this.n, c[0], c[1], c[2], l.size); this.n++; }
  }
  end(night: number, high: number): void { const on = Math.min(1, Math.max(0, (night - 0.25) / 0.4)); this.u.much.value = on; this.u.high.value = high; this.points.visible = on > 0.01 && this.n > 0; if (!this.points.visible) return; this.points.geometry.setDrawRange(0, this.n); this.pos.needsUpdate = true; this.col.needsUpdate = true; }
}
const V = new THREE.Vector3(), TINT = { red: [1, 0.07, 0.04], green: [0.05, 0.85, 0.3], white: [1, 0.94, 0.82], warm: [1, 0.62, 0.27] } as const;
