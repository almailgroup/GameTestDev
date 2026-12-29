import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Walker } from "./Crowd";
import { phoneIn, phoneShape, phoneStuff } from "../../engine/animation/phone";
import { sendFirst } from "../../world/traffic/upload";

/**
 * What people have in their hands: shopping bags hanging from the left, a phone held up to read or to
 * the ear, a coffee or a glass of tea in the right (world/life/Sip.ts has the hand; its cup's drawn here),
 * prayer beads run through the fingers (engine/animation/Bearing.ts has that hand, and the phone's). Five
 * instanced shapes (a paper bag and a thin plastic one), placed each frame in the hands of whoever's near enough for theirs to have been
 * posed; none of them drawn when nobody has one.
 */

/** the bags: paper, the co-op's green and white, a shop's black, cream, rose, a sweet shop's gold */
const BAGS = ["#c9a676", "#e9ece4", "#2f8f52", "#1d1d20", "#efe4cc", "#c98a94", "#c8a24a", "#4d6f9a"].map(c => new THREE.Color(c));
/** the plastic ones: white, a grocery's yellow and blue, black, clear green, pink */
const THIN = ["#f2f2ee", "#e8d27a", "#3d6fb0", "#26262a", "#9fcf9b", "#e0a0b4"].map(c => new THREE.Color(c));
/** the children's: dyed cotton */
const CLOTH = ["#b3293c", "#1f7a80", "#e0a132", "#5c3a86", "#2f7d4a", "#d0587c"].map(c => new THREE.Color(c));
const COFFEE = new THREE.Color("#f1ede4"), TEA = new THREE.Color("#a8461c"), WATER = new THREE.Color("#d3e8f0");
/** the beads: amber, black, turquoise, sandalwood, bone, green jade */
const BEADS = ["#c8872a", "#17171a", "#2f8c8a", "#7a4a2a", "#e6dcc4", "#3f7a4a"].map(c => new THREE.Color(c));

export class Carried {
  readonly bags: THREE.InstancedMesh;
  readonly thin: THREE.InstancedMesh;
  /** the children's, of cloth, for Gergean */
  readonly cloth: THREE.InstancedMesh;
  readonly cups: THREE.InstancedMesh;
  /** the little coffee cups and the finger glasses of tea (the camps', the diwaniyas') */
  readonly finjans: THREE.InstancedMesh;
  readonly glasses: THREE.InstancedMesh;
  readonly phones: THREE.InstancedMesh;
  readonly beads: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private readonly p = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly s = new THREE.Vector3();

  constructor(scene: THREE.Scene, max: number) {
    const cup = new THREE.CylinderGeometry(0.036, 0.026, 0.09, 8, 1, false).translate(0, 0.045, 0).toNonIndexed();
    this.bags = this.make(scene, tote(), max, 0.8, "bags");
    this.thin = this.make(scene, plastic(), max, 0.42, "thin bags");
    this.cloth = this.make(scene, pouch(), Math.min(max, 12), 0.9, "children's cloth bags");
    (this.cloth.material as THREE.MeshStandardMaterial).vertexColors = true;
    this.cups = this.make(scene, cup, max, 0.45, "cups in hand");
    this.finjans = this.make(scene, finjan(), Math.min(max, 24), new THREE.MeshStandardMaterial({ roughness: 0.3, vertexColors: true }), "finjans in hand");
    this.glasses = this.make(scene, istikan(), Math.min(max, 24), new THREE.MeshStandardMaterial({ roughness: 0.12, vertexColors: true }), "tea glasses in hand");
    this.phones = this.make(scene, phoneShape(), max, phoneStuff(), "phones");
    // (a string of beads hanging in a loop from the origin, 12 cm long, the big one and its tassel at the bottom)
    const string: THREE.BufferGeometry[] = [];
    // (round, and each against the next: with gaps between them they were diamonds in the air)
    const bead = (r: number, x: number, y: number) => new THREE.SphereGeometry(r, 6, 4).translate(x, y, 0).toNonIndexed(), way = (a: number) => new THREE.Vector2(Math.sin(a) * 0.017 * (1 - 0.5 * Math.cos(a)), -0.052 + Math.cos(a) * 0.046);
    const line = Array.from({ length: 241 }, (_, i) => way((i / 240) * Math.PI * 2)), gone = [0];
    for (let i = 1; i <= 240; i++) gone.push(gone[i - 1]! + line[i]!.distanceTo(line[i - 1]!));
    for (let i = 0, k = 0; i < 24; i++) { while (gone[k]! < ((i + 0.5) / 24) * gone[240]!) k++; string.push(bead(0.0051, line[k]!.x, line[k]!.y)); }
    string.push(bead(0.008, 0, -0.106), box(0.005, 0.04, 0.005, 0, -0.132, 0));
    this.beads = this.make(scene, merge(string), max, 0.35, "prayer beads");
  }

  private make(scene: THREE.Scene, g: THREE.BufferGeometry, max: number, stuff: number | THREE.Material, name: string): THREE.InstancedMesh {
    // (how rough it is, each then with a colour of its own; or a material whole)
    const m = new THREE.InstancedMesh(g, typeof stuff === "number" ? new THREE.MeshStandardMaterial({ roughness: stuff, metalness: 0 }) : stuff, Math.max(1, max));
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (typeof stuff === "number") m.setColorAt(0, COFFEE);
    m.frustumCulled = false;
    m.count = 0;
    m.visible = false;
    m.name = name;
    scene.add(m);
    return m;
  }

  update(people: Iterable<Walker>): void {
    let nb = 0, nt = 0, nc = 0, np = 0, nk = 0, nf = 0, ng = 0, no = 0;
    const most = this.bags.instanceMatrix.count;
    for (const w of people) {
      if (w.away) { if (w.sip) w.sip.live = false; continue; }
      const h = w.manners;
      if (h?.live) {
        h.live = false;
        const k = w.c.scale;
        if (h.bagShown > 0.4 && nb < most && nt < most) {
          // (it hangs straight down, turned as they are, swinging a little with the stride)
          this.e.set(Math.sin(w.v * 3 + h.hand.x * 2 + h.hand.z * 2) * 0.06 * Math.min(1, w.v), h.yaw + Math.PI / 2 + 0.15, 0, "YXZ");
          this.q.setFromEuler(this.e);
          if (w.cloth) {
            if (no < this.cloth.instanceMatrix.count) { this.cloth.setMatrixAt(no, this.m.compose(h.hand, this.q, this.s.setScalar(0.82))); this.cloth.setColorAt(no++, CLOTH[Math.floor((w.bagHue ?? 0) * CLOTH.length) % CLOTH.length]!); }
            continue;
          }
          // (a paper one or a plastic one, no two the same size, the full ones the fuller; the handles in the fingers' hook)
          const hue = w.bagHue ?? 0.3, own = (hue * 97) % 1, slack = own < 0.42, full = 0.75 + 0.5 * h.load, m = slack ? this.thin : this.bags, i = slack ? nt++ : nb++;
          m.setMatrixAt(i, this.m.compose(h.hand, this.q, this.s.set((0.85 + 0.3 * ((own * 7) % 1)) * k, (0.88 + 0.22 * ((own * 13) % 1)) * k, full * k)));
          m.setColorAt(i, slack ? THIN[Math.floor(hue * THIN.length) % THIN.length]! : BAGS[Math.floor(hue * BAGS.length) % BAGS.length]!);
        }
      }
      const b = w.bearing;
      if (b?.live) {
        b.live = false;
        if (b.phoneShown > 0.5 && np < most) {
          // (in the hand as it ended up, read or at the ear)
          const hand = w.c.bone("hand_l");
          if (hand) { phoneIn(hand, w.c.scale, this.p, this.q); this.phones.setMatrixAt(np++, this.m.compose(this.p, this.q, this.s.setScalar(1))); }
        }
        if (b.beadsShown > 0.5 && nk < most) {
          // (they hang straight down, and swing a little as the hand moves)
          this.e.set(Math.sin(w.v * 2.6 + b.beads.x * 3 + b.beads.z * 3) * 0.12 * Math.min(1, w.v), w.heading, 0, "YXZ");
          this.beads.setMatrixAt(nk, this.m.compose(b.beads, this.q.setFromEuler(this.e), this.s.setScalar(w.c.scale)));
          this.beads.setColorAt(nk++, BEADS[(w.seed >>> 4) % BEADS.length]!);
        }
      }
      const s = w.sip;
      if (s?.live) {
        s.live = false;
        if (w.cup === "gahwa" || w.cup === "chai") {
          const m = w.cup === "gahwa" ? this.finjans : this.glasses, i = w.cup === "gahwa" ? nf : ng;
          if (s.weight > 0.3 && !w.empty && i < m.instanceMatrix.count) {
            this.e.set(-s.tilt, s.yaw, s.roll, "YXZ");
            this.p.copy(s.cup).y += w.cup === "gahwa" ? 0.02 : 0.012;
            m.setMatrixAt(i, this.m.compose(this.p, this.q.setFromEuler(this.e), this.s.setScalar(1)));
            if (w.cup === "gahwa") nf++; else ng++;
          }
        } else if (s.shown && nc < most) {
          this.e.set(-s.tilt, s.yaw, 0, "YXZ");
          this.q.setFromEuler(this.e);
          this.cups.setMatrixAt(nc, this.m.compose(s.cup, this.q, this.s.setScalar(1)));
          this.cups.setColorAt(nc++, w.cup === "tea" ? TEA : w.cup === "water" ? WATER : COFFEE);
        }
      }
    }
    for (const [m, n] of [[this.bags, nb], [this.thin, nt], [this.cloth, no], [this.cups, nc], [this.finjans, nf], [this.glasses, ng], [this.phones, np], [this.beads, nk]] as const) {
      m.count = n;
      m.visible = n > 0;
      if (!n) continue;
      sendFirst(m.instanceMatrix, n);
      if (m.instanceColor) sendFirst(m.instanceColor, n);
    }
  }
}

/** Cord or strap from place to place, `r` thick (three-sided). */
function cord(at: readonly (readonly [number, number, number])[], r: number, flat = 1): THREE.BufferGeometry {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(at.map(p => new THREE.Vector3(...p))), 9, r, 3, false).scale(1, 1, flat).toNonIndexed();
}
/** A shape from rings one below the other: [height, half width, half depth, how far it's pinched in at the sides]. */
function rings(list: readonly (readonly [number, number, number, number])[], soft = false): THREE.BufferGeometry {
  // (eight round: the corners, and the middle of each side, which folds in)
  const ring = ([y, w, d, inward]: readonly [number, number, number, number]) => [[w, d], [0, d * (soft ? 1.12 : 1)], [-w, d], [-w + inward, 0], [-w, -d], [0, -d * (soft ? 1.12 : 1)], [w, -d], [w - inward, 0]].map(([x, z]) => [x!, y, z!] as const);
  const p: number[] = [], uv: number[] = [], add = (...v: (readonly [number, number, number])[]) => { for (const q of v) { p.push(...q); uv.push(q[0] + 0.5, q[1] + 1); } };
  for (let i = 0; i + 1 < list.length; i++) {
    const a = ring(list[i]!), b = ring(list[i + 1]!);
    for (let k = 0; k < 8; k++) { const n = (k + 1) % 8; add(a[k]!, a[n]!, b[k]!, a[n]!, b[n]!, b[k]!); }
  }
  const last = ring(list[list.length - 1]!), y = list[list.length - 1]![0];
  for (let k = 0; k < 8; k++) add(last[k]!, last[(k + 1) % 8]!, [0, y - 0.004, 0]);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  // (soft all over, or each side its own flat face)
  if (!soft) { g.computeVertexNormals(); return g; }
  const whole = mergeVertices(g.deleteAttribute("uv"), 1e-4);
  whole.computeVertexNormals();
  const out = whole.toNonIndexed();
  out.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return out;
}
/** A paper shopping bag, 27 by 31 by 11 cm, its sides folded in toward the top, what's in it a hand's breadth down; two cords, their tops at the origin. */
function tote(): THREE.BufferGeometry {
  const y = -0.17, half = (z: number) => cord([[-0.062, y - 0.03, z * 0.05], [-0.056, y + 0.05, z * 0.036], [-0.036, -0.012, z * 0.008], [0, 0, z * 0.004], [0.036, -0.012, z * 0.008], [0.056, y + 0.05, z * 0.036], [0.062, y - 0.03, z * 0.05]], 0.0028);
  return merge([rings([[y - 0.075, 0.13, 0.049, 0.026], [y, 0.132, 0.049, 0.032], [y, 0.134, 0.051, 0.032], [y - 0.2, 0.134, 0.054, 0.004], [y - 0.31, 0.134, 0.055, 0]]), half(1), half(-1)]);
}
/** A child's cloth bag, a drawstring one 19 by 24 cm: full below, gathered at the neck, a woven band round it, its two cords' tops at the origin. */
function pouch(): THREE.BufferGeometry {
  const loop = (z: number) => cord([[-0.028, -0.115, z * 0.012], [-0.022, -0.05, z * 0.01], [0, 0, z * 0.004], [0.022, -0.05, z * 0.01], [0.028, -0.115, z * 0.012]], 0.0035);
  const parts = [rings([[-0.092, 0.05, 0.03, 0.006], [-0.118, 0.024, 0.017, 0], [-0.15, 0.062, 0.036, 0.004], [-0.185, 0.083, 0.047, 0]], true), rings([[-0.185, 0.084, 0.048, 0], [-0.222, 0.0945, 0.0545, 0]], true), rings([[-0.222, 0.094, 0.054, 0], [-0.28, 0.097, 0.056, 0], [-0.322, 0.082, 0.047, 0], [-0.342, 0.045, 0.026, 0]], true), loop(1), loop(-1)];
  // (dyed all over but for the band and the cords, which are cream; the middle ring darkens into the gathers)
  const own = [1, 2.6, 1, 2.2, 2.2], n = parts.map(p => p.getAttribute("position").count), g = merge(parts), c = new Float32Array(g.getAttribute("position").count * 3), y = g.getAttribute("position");
  for (let i = 0, k = 0, end = n[0]!; i < y.count; i++) { while (i >= end) end += n[++k]!; const v = own[k]! * (k === 0 && y.getY(i) < -0.105 && y.getY(i) > -0.13 ? 0.6 : 1); c.set([v, v, v], i * 3); }
  g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  return g;
}
/** A thin plastic bag, half full: it bellies out below and gathers into two loops at the fingers. */
function plastic(): THREE.BufferGeometry {
  const loop = (z: number) => cord([[-0.075, -0.15, z * 0.02], [-0.05, -0.07, z * 0.015], [-0.02, -0.008, z * 0.006], [0, 0, z * 0.004], [0.02, -0.008, z * 0.006], [0.05, -0.07, z * 0.015], [0.075, -0.15, z * 0.02]], 0.011, 0.5);
  return merge([rings([[-0.125, 0.085, 0.012, 0.012], [-0.17, 0.092, 0.034, 0.02], [-0.24, 0.112, 0.062, 0.012], [-0.32, 0.128, 0.078, 0], [-0.38, 0.115, 0.074, 0], [-0.415, 0.07, 0.045, 0]], true), loop(1), loop(-1)]);
}

function box(w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  return new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed();
}
function merge(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "uv"]) {
    const parts = list.map(l => l.getAttribute(name).array as Float32Array), out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    g.setAttribute(name, new THREE.BufferAttribute(out, name === "uv" ? 2 : 3));
  }
  for (const l of list) l.dispose();
  return g;
}
/** turned round its height: [radius, height, its colour] from the foot up and down the inside */
function turned(list: readonly (readonly [number, number, string])[], n: number): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(list.map(p => new THREE.Vector2(p[0], p[1])), n), col = new Float32Array(g.getAttribute("position").count * 3), c = new THREE.Color();
  for (let i = 0; i <= n; i++) for (let j = 0; j < list.length; j++) c.set(list[j]![2]).toArray(col, (i * list.length + j) * 3);
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return g;
}
/** the little white cup with no handle, a gold line round it, a third full; its foot at the origin */
function finjan(): THREE.BufferGeometry {
  const w = "#f4f1ea", o = "#b98a3a", in1 = "#8a5a22";
  return turned([[0, 0, w], [0.013, 0, w], [0.0145, 0.004, w], [0.022, 0.016, w], [0.0268, 0.031, w], [0.0272, 0.033, o], [0.0282, 0.037, o], [0.0285, 0.039, w], [0.0295, 0.046, w], [0.028, 0.0465, w], [0.0245, 0.0265, w], [0.0243, 0.026, in1], [0, 0.026, in1]], 14);
}
/** the finger glass of tea: waisted, the tea showing red through it, clear at the lip with a gold line */
function istikan(): THREE.BufferGeometry {
  const t = "#7a2a0e", d = "#5a1c08", g = "#dfe6e4", o = "#c79a3a";
  return turned([[0, 0, g], [0.02, 0, g], [0.0215, 0.003, g], [0.025, 0.012, t], [0.024, 0.026, t], [0.0205, 0.038, d], [0.0225, 0.052, t], [0.0228, 0.054, g], [0.0258, 0.067, g], [0.0262, 0.0685, o], [0.0265, 0.07, o], [0.0235, 0.0562, g], [0.0232, 0.056, t], [0, 0.056, t]], 14);
}
