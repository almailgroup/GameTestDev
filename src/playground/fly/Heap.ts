import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** What the flight deck is put together from (FlightDeck.ts): plain shapes, their colours in their corners, all of them one drawing. */
export const TINTS = { shell: 0xb9b7ad, dark: 0x33363a, panel: 0x8b9094, trim: 0x4b4f54, metal: 0x9a9da1, grey: 0x74777a, seat: 0x2b3440, sheep: 0xb7ab96, black: 0x1a1c1e, white: 0xdcdcd6, floor: 0x33353a, red: 0xb3261e, belt: 0x5b2a26, glass: 0x24302c, blind: 0x8d887a, amber: 0xd08a1e } as const;
export type Tint = keyof typeof TINTS;

/** shapes put together into one: each with its colour, how shiny, how much of the light gets to it */
export class Heap {
  /** `lite`: rounded corners and round things in fewer pieces (a phone's) */
  constructor(readonly lite = false) {}
  /** how many sides something round has */
  round(n: number): number { return this.lite ? Math.max(6, Math.round(n * 0.6)) : n; }
  private readonly all: THREE.BufferGeometry[] = [];
  private readonly col = new THREE.Color();
  add(g0: THREE.BufferGeometry, tint: Tint, o: { at?: readonly [number, number, number]; turn?: readonly [number, number, number]; gloss?: number; both?: boolean; ao?: number } = {}): this {
    const g = g0.index ? g0.toNonIndexed() : g0; for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k);
    if (o.turn || o.at) g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...(o.at ?? [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.turn ?? [0, 0, 0]), "YXZ")), new THREE.Vector3(1, 1, 1)));
    const n = g.getAttribute("position").count, c = new Float32Array(n * 4), p = g.getAttribute("position"); this.col.set(TINTS[tint]);
    for (let i = 0; i < n; i++) { const y = p.getY(i), deep = THREE.MathUtils.smoothstep(y, -1.32, -0.25) * 0.75 + 0.25, k = deep * (o.ao ?? 1); c[i * 4] = this.col.r * k; c[i * 4 + 1] = this.col.g * k; c[i * 4 + 2] = this.col.b * k; c[i * 4 + 3] = o.gloss ?? 0.15; }
    g.setAttribute("color", new THREE.BufferAttribute(c, 4)); g.clearGroups(); this.all.push(g); return this;
  }
  box(w: number, h: number, l: number, tint: Tint, at: readonly [number, number, number], o: { turn?: readonly [number, number, number]; r?: number; gloss?: number; ao?: number } = {}): this { return this.add(o.r === 0 || (this.lite && Math.max(w, h, l) < 0.06) ? new THREE.BoxGeometry(w, h, l) : new RoundedBoxGeometry(w, h, l, this.lite ? 1 : 2, Math.min(o.r ?? 0.012, w / 2.1, h / 2.1, l / 2.1)), tint, { ...o, at }); }
  rod(a: readonly [number, number, number], b: readonly [number, number, number], r: number, tint: Tint, o: { r2?: number; gloss?: number; sides?: number } = {}): this {
    const d = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)), g = new THREE.CylinderGeometry(o.r2 ?? r, r, d.length(), this.round(o.sides ?? 10)), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...a).addScaledVector(d, 0.5), q, new THREE.Vector3(1, 1, 1))); return this.add(g, tint, o);
  }
  tube(pts: readonly (readonly [number, number, number])[], r: number, tint: Tint, gloss = 0.3): this { return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), pts.length * (this.lite ? 3 : 5), r, this.lite ? 6 : 8), tint, { gloss }); }
  /** a skin between lines of points (each as long as the next), seen from inside (or, `flip`, the other way) */
  skin(rows: readonly (readonly [number, number, number])[][], tint: Tint, o: { flip?: boolean; gloss?: number; ao?: number } = {}): this {
    const v: number[] = [];
    for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i + 1 < rows[j]!.length; i++) { const a = rows[j]![i]!, b = rows[j]![i + 1]!, c = rows[j + 1]![i + 1]!, d = rows[j + 1]![i]!; v.push(...(o.flip ? [...a, ...c, ...b, ...a, ...d, ...c] : [...a, ...b, ...c, ...a, ...c, ...d])); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); return this.add(g, tint, o);
  }
  done(): THREE.BufferGeometry { const g = mergeGeometries(this.all)!; g.computeBoundingSphere(); this.all.length = 0; return g; }
}
