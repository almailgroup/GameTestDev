/**
 * The terminal's people solid to you: a few capsules, lent to whoever's nearest, moving with them, so you go round them
 * as they go round you. One you've been pressed against for a moment lets you by (a queue's no trap).
 */
import { LAYER_GHOST, LAYER_PEOPLE, type PhysicsWorld } from "../../../engine/physics/PhysicsWorld";
import type { Soul } from "./folk";
import { toWorld } from "./frame";

const HOW_MANY = 10, REACH = 5, TOUCH = 0.62;
type Cap = { body: ReturnType<PhysicsWorld["addBox"]>; who: Soul | null; pressed: number; thin: boolean };
export class Solids {
  private readonly caps: Cap[] = []; private wait = 0; private readonly near: Soul[] = [];
  constructor(private readonly physics: PhysicsWorld) {}
  /** `u`, `v`, `y`: where you are */
  step(dt: number, souls: readonly Soul[], u: number, v: number, y: number): void {
    if (dt <= 0) return;
    if (!this.caps.length) for (let k = 0; k < HOW_MANY; k++) this.caps.push({ body: this.physics.addStandingCapsule(0.21, 1.6, { x: 0, y: -300 - k * 3, z: 0 }, { motion: "kinematic", layer: LAYER_GHOST }), who: null, pressed: 0, thin: true });
    const far = (p: Soul): number => Math.hypot(p.u - u, p.v - v);
    if ((this.wait -= dt) <= 0) {
      this.wait = 0.15; const N = this.near; N.length = 0;
      for (const p of souls) if (p.on && p.sat <= 0 && Math.abs(p.y - y) < 1.5 && far(p) < REACH) N.push(p);
      N.sort((a, b) => far(a) - far(b)); N.length = Math.min(N.length, HOW_MANY);
      for (const c of this.caps) if (c.who && !N.includes(c.who)) { c.who = null; this.thin(c, true); this.physics.teleport(c.body, { x: 0, y: -300, z: 0 }); }
      for (const p of N) if (!this.caps.some(c => c.who === p)) { const c = this.caps.find(q => !q.who); if (!c) break; c.who = p; c.pressed = 0; const w = toWorld(p.u, p.v); this.physics.teleport(c.body, { x: w[0], y: p.y, z: w[1] }); this.thin(c, far(p) < TOUCH); }
    }
    for (const c of this.caps) {
      const p = c.who; if (!p) continue;
      const d = far(p); c.pressed = d < TOUCH ? c.pressed + dt : Math.max(0, c.pressed - dt * 2);
      if (!c.thin && c.pressed > 1.1) this.thin(c, true); else if (c.thin && d > TOUCH + 0.16) { c.pressed = 0; this.thin(c, false); }
      const w = toWorld(p.u, p.v); this.physics.moveKinematic(c.body, { x: w[0], y: p.y, z: w[1] }, { x: 0, y: 0, z: 0, w: 1 }, dt);
    }
  }
  private thin(c: Cap, on: boolean): void { if (c.thin !== on) { c.thin = on; this.physics.setLayer(c.body, on ? LAYER_GHOST : LAYER_PEOPLE); } }
  /** how many are solid now */
  get count(): number { return this.caps.reduce((n, c) => n + (c.who && !c.thin ? 1 : 0), 0); }
  dispose(): void { for (const c of this.caps) this.physics.remove(c.body); this.caps.length = 0; }
}
