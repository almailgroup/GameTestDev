import * as THREE from "three";
import type { Walker } from "./Crowd";
import { sendFirst } from "../../world/traffic/upload";

/**
 * What people have in their hands: shopping bags hanging from the left, a phone held up to read, a
 * coffee or a glass of tea in the right (world/life/Sip.ts has the hand; its cup's drawn here). Three
 * instanced shapes, placed each frame in the hands of whoever's near enough for theirs to have been
 * posed; none of them drawn when nobody has one.
 */

/** the bags: paper, the co-op's green and white, a shop's black, cream, rose, a sweet shop's gold */
const BAGS = ["#c9a676", "#e9ece4", "#2f8f52", "#1d1d20", "#efe4cc", "#c98a94", "#c8a24a", "#4d6f9a"].map(c => new THREE.Color(c));
const COFFEE = new THREE.Color("#f1ede4"), TEA = new THREE.Color("#a8461c");

export class Carried {
  readonly bags: THREE.InstancedMesh;
  readonly cups: THREE.InstancedMesh;
  readonly phones: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly s = new THREE.Vector3();
  private readonly p = new THREE.Vector3();

  constructor(scene: THREE.Scene, max: number) {
    // (a paper bag 26 by 30 by 11 cm, hanging by two cord handles from the origin)
    const bag = merge([box(0.26, 0.3, 0.11, 0, -0.33, 0), box(0.008, 0.18, 0.008, -0.06, -0.09, 0.03), box(0.008, 0.18, 0.008, 0.06, -0.09, 0.03), box(0.008, 0.18, 0.008, -0.06, -0.09, -0.03), box(0.008, 0.18, 0.008, 0.06, -0.09, -0.03)]);
    const cup = new THREE.CylinderGeometry(0.036, 0.026, 0.09, 8, 1, false).translate(0, 0.045, 0).toNonIndexed();
    this.bags = this.make(scene, bag, max, 0.8, "bags");
    this.cups = this.make(scene, cup, max, 0.45, "cups in hand");
    this.phones = this.make(scene, box(0.075, 0.155, 0.009, 0, 0, 0), max, 0.25, "phones");
    this.phones.setColorAt(0, new THREE.Color("#15161a"));
  }

  private make(scene: THREE.Scene, g: THREE.BufferGeometry, max: number, roughness: number, name: string): THREE.InstancedMesh {
    const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness, metalness: 0 }), Math.max(1, max));
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.setColorAt(0, COFFEE);
    m.frustumCulled = false;
    m.count = 0;
    m.visible = false;
    m.name = name;
    scene.add(m);
    return m;
  }

  update(people: Iterable<Walker>): void {
    let nb = 0, nc = 0, np = 0;
    const most = this.bags.instanceMatrix.count;
    for (const w of people) {
      if (w.away) { if (w.sip) w.sip.live = false; continue; }
      const h = w.manners;
      if (h?.live) {
        h.live = false;
        const k = w.c.scale;
        if (h.bagShown > 0.4 && nb < most) {
          // (it hangs straight down, turned as they are, swinging a little with the stride)
          this.e.set(Math.sin(w.v * 3 + h.hand.x * 2 + h.hand.z * 2) * 0.06 * Math.min(1, w.v), h.yaw + Math.PI / 2 + 0.15, 0, "YXZ");
          this.q.setFromEuler(this.e);
          this.p.copy(h.hand).y -= 0.075 * k;
          this.bags.setMatrixAt(nb, this.m.compose(this.p, this.q, this.s.setScalar(k)));
          this.bags.setColorAt(nb++, BAGS[Math.floor((w.bagHue ?? 0.3) * BAGS.length) % BAGS.length]!);
        }
        if (h.phoneShown > 0.5 && np < most) {
          // (in the palm, tipped back to be read)
          this.e.set(-0.75, h.yaw + Math.PI, 0, "YXZ");
          this.q.setFromEuler(this.e);
          const f = Math.sin(h.yaw), g = Math.cos(h.yaw);
          this.p.copy(h.hand).x += f * 0.035 - g * 0.045;
          this.p.z += g * 0.035 + f * 0.045; this.p.y += 0.085 * k;
          this.phones.setMatrixAt(np, this.m.compose(this.p, this.q, this.s.setScalar(1)));
          this.phones.setColorAt(np++, BAGS[3]!);
        }
      }
      const s = w.sip;
      if (s?.live) {
        s.live = false;
        if (s.shown && nc < most) {
          this.e.set(-s.tilt, s.yaw, 0, "YXZ");
          this.q.setFromEuler(this.e);
          this.cups.setMatrixAt(nc, this.m.compose(s.cup, this.q, this.s.setScalar(1)));
          this.cups.setColorAt(nc++, w.cup === "tea" ? TEA : COFFEE);
        }
      }
    }
    for (const [m, n] of [[this.bags, nb], [this.cups, nc], [this.phones, np]] as const) {
      m.count = n;
      m.visible = n > 0;
      if (!n) continue;
      sendFirst(m.instanceMatrix, n);
      if (m.instanceColor) sendFirst(m.instanceColor, n);
    }
  }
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
